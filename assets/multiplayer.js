// Real-Time WebSocket Multiplayer — Shared Online World, Carona, PvP Combat & Groups
// Refactored for low jitter, compact delta batching, zero per-frame allocations & WebView efficiency.
(function () {
  'use strict';

  var DEFAULT_NAME_KEY = 'oficina_uno_mp_name_v1';
  var SERVER_URL_KEY = 'oficina_uno_mp_server_v1';
  var ROOM_KEY = 'oficina_uno_mp_room_v1';

  var MAX_CLIENT_BUFFERED_BYTES = 32768;
  var SEND_ACTIVE_MS = 65;   // ~15 Hz while moving / driving
  var SEND_IDLE_MS = 880;    // ~1.1 Hz heartbeat when completely stationary
  var MAX_EXTRAP_SEC = 0.14; // Tight dead-reckoning cap prevents rubber-band snaps

  function lerpAngle(a, b, t) {
    var d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }

  function r2(v) { return Math.round((v || 0) * 100) / 100; }
  function r3(v) { return Math.round((v || 0) * 1000) / 1000; }

  function sanitizeRoom(raw) {
    return String(raw || '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 24);
  }

  function createMultiplayer(scene, tex, callbacks) {
    var cb = callbacks || {};
    var root = new THREE.Group();
    scene.add(root);

    var perf = window.__UNO_PERF || {};
    var isFast = !!(perf.isMobile || perf.isSoftwareGl ||
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches));
    var glbLodDistSq = isFast ? (36 * 36) : (55 * 55);
    var tagDistSq = isFast ? (48 * 48) : (64 * 64);

    // === Shared Primitive Geometries & Static Materials (zero duplicate GPU buffers) ===
    var shared = {
      aoGeo: new THREE.PlaneGeometry(1.05, 1.05),
      aoMat: new THREE.MeshBasicMaterial({
        map: tex.contactShadow, transparent: true, opacity: 0.56,
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
      }),
      chestGeo: new THREE.BoxGeometry(0.38, 0.50, 0.23),
      teeGeo: new THREE.BoxGeometry(0.22, 0.16, 0.24),
      headGeo: new THREE.SphereGeometry(0.132, 10, 8),
      capGeo: new THREE.SphereGeometry(0.138, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.54),
      visorGeo: new THREE.BoxGeometry(0.165, 0.022, 0.11),
      armGeo: new THREE.BoxGeometry(0.105, 0.48, 0.105),
      legGeo: new THREE.BoxGeometry(0.125, 0.78, 0.135),
      bootGeo: new THREE.BoxGeometry(0.13, 0.11, 0.20),
      gunGeo: new THREE.BoxGeometry(0.052, 0.08, 0.30),
      glbGunGeo: new THREE.BoxGeometry(0.055, 0.085, 0.32),
      skinMat: new THREE.MeshStandardMaterial({ color: 0xc28e6b, roughness: 0.62 }),
      bootMat: new THREE.MeshStandardMaterial({ color: 0x1a1816, roughness: 0.55 }),
      gunMat: new THREE.MeshStandardMaterial({ color: 0x1f242c, roughness: 0.34, metalness: 0.82 }),

      chassisGeo: new THREE.BoxGeometry(1.58, 0.62, 3.45),
      cabinGeo: new THREE.BoxGeometry(1.42, 0.56, 1.85),
      glassGeo: new THREE.BoxGeometry(1.45, 0.40, 1.56),
      hlGeo: new THREE.BoxGeometry(0.32, 0.16, 0.08),
      tlGeo: new THREE.BoxGeometry(0.30, 0.16, 0.08),
      tireGeo: new THREE.CylinderGeometry(0.30, 0.30, 0.22, 10),
      rimGeo: new THREE.CylinderGeometry(0.18, 0.18, 0.24, 8),
      glassMat: isFast
        ? new THREE.MeshStandardMaterial({
            color: 0x1e293b, roughness: 0.12, metalness: 0.42,
            transparent: true, opacity: 0.62,
          })
        : new THREE.MeshPhysicalMaterial({
            color: 0x1e293b, roughness: 0.06, metalness: 0.45,
            clearcoat: 1.0, transparent: true, opacity: 0.62,
          }),
      wheelMat: new THREE.MeshStandardMaterial({ color: 0x151618, roughness: 0.92, metalness: 0.0 }),
      rimMat: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.30, metalness: 0.85 }),
      hlMat: new THREE.MeshStandardMaterial({ color: 0xfff4d6, emissive: 0xffe4a3, emissiveIntensity: 1.65, roughness: 0.15 }),
      tlMat: new THREE.MeshStandardMaterial({ color: 0x7f1d1d, emissive: 0xef4444, emissiveIntensity: 1.35, roughness: 0.20 }),
    };

    var ws = null;
    var connected = false;
    var selfId = null;
    var selfName = '';
    var savedName = '';
    var currentRoom = '';
    var customServerUrl = '';
    try { savedName = localStorage.getItem(DEFAULT_NAME_KEY) || ''; } catch (_e) {}
    try {
      var qp = new URLSearchParams(window.location.search);
      currentRoom = sanitizeRoom(qp.get('room') || localStorage.getItem(ROOM_KEY) || '');
      var qSrv = (qp.get('server') || '').trim();
      if (qSrv) {
        customServerUrl = normalizeServerInput(qSrv);
        if (customServerUrl) localStorage.setItem(SERVER_URL_KEY, customServerUrl);
      } else {
        customServerUrl = normalizeServerInput(localStorage.getItem(SERVER_URL_KEY) || '');
      }
    } catch (_e) {}

    var selfGroupId = null;
    var ridingDriverId = null;
    var ridingSeat = -1;
    var reconnectDelay = 1500;
    var reconnectTimer = 0;
    var pingTimer = 0;
    var rttMs = 0;
    var lastSendAt = 0;
    var disposed = false;

    var remotes = {};      // id -> remote object
    var remoteList = [];   // cached dense array — avoids Object.keys() every frame!

    // Reusable TX state buffer (zero per-tick heap allocations)
    var _txOutfit = { overall: 0x20354f, shirt: 0x5c646d, cap: 0x7c1c22 };
    var _txBuf = {
      type: 'player:update',
      x: 0, y: 0, z: 0, yaw: 0, speed: 0,
      crouching: false, airborne: false, weapon: null, dead: false,
      driving: false, vehicleKind: null, vehicleModel: null, vehicleColor: 0x5E1418,
      vehX: 0, vehY: 0, vehZ: 0, vehYaw: 0, vehSpeed: 0,
      outfit: _txOutfit,
    };
    var _lastTxHash = '';

    // Seat offsets inside driver's car (local coords: -Z is forward)
    var CAR_SEATS = [
      { lx:  0.38, ly: 0.42, lz: -0.18 }, // front-right passenger (carona!)
      { lx: -0.38, ly: 0.44, lz:  0.58 }, // rear-left
      { lx:  0.38, ly: 0.44, lz:  0.58 }, // rear-right
    ];
    var MOTO_SEAT = { lx: 0.0, ly: 0.46, lz: 0.48 };

    function rebuildRemoteList() {
      remoteList.length = 0;
      for (var k in remotes) {
        if (Object.prototype.hasOwnProperty.call(remotes, k)) remoteList.push(remotes[k]);
      }
    }

    function makeNameTag(name, health, inGroup) {
      var canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 68;
      var ctx = canvas.getContext('2d');
      var texMap = new THREE.CanvasTexture(canvas);
      var mat = new THREE.SpriteMaterial({
        map: texMap,
        transparent: true,
        depthWrite: false,
      });
      var spr = new THREE.Sprite(mat);
      spr.scale.set(1.75, 0.46, 1);
      spr.position.set(0, 2.22, 0);
      var tag = { spr: spr, mat: mat, tex: texMap, canvas: canvas, ctx: ctx, lastKey: '' };
      updateNameTag(tag, name, health, inGroup);
      return tag;
    }

    function updateNameTag(tag, name, health, inGroup) {
      var hp = Math.max(0, Math.min(100, Math.round(health == null ? 100 : health)));
      var key = String(name) + '|' + hp + '|' + (inGroup ? 1 : 0);
      if (tag.lastKey === key) return;
      tag.lastKey = key;
      var ctx = tag.ctx;
      ctx.clearRect(0, 0, 256, 68);
      ctx.fillStyle = 'rgba(18, 13, 11, 0.78)';
      ctx.strokeStyle = inGroup ? '#4ade80' : 'rgba(242, 183, 5, 0.85)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(14, 8, 228, 52, 12);
      else ctx.rect(14, 8, 228, 52);
      ctx.fill();
      ctx.stroke();

      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = inGroup ? '#bbf7d0' : '#fff7ed';
      ctx.fillText((inGroup ? '★ ' : '') + String(name || 'Piloto').slice(0, 14), 128, 28);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fillRect(36, 46, 184, 7);
      ctx.fillStyle = hp > 45 ? '#22c55e' : hp > 20 ? '#f59e0b' : '#ef4444';
      ctx.fillRect(36, 46, Math.round(184 * (hp / 100)), 7);
      tag.tex.needsUpdate = true;
    }

    function makeRemoteAvatar(outfit) {
      var g = new THREE.Group();
      var ao = new THREE.Mesh(shared.aoGeo, shared.aoMat);
      ao.rotation.x = -Math.PI / 2;
      ao.position.y = 0.025;
      g.add(ao);

      var rig = new THREE.Group();
      g.add(rig);
      var ov = (outfit && outfit.overall != null) ? outfit.overall : 0x20354f;
      var sh = (outfit && outfit.shirt != null) ? outfit.shirt : 0x5c646d;
      var cp = (outfit && outfit.cap != null) ? outfit.cap : 0x7c1c22;
      var overallMat = new THREE.MeshStandardMaterial({ color: ov, roughness: 0.82 });
      var shirtMat = new THREE.MeshStandardMaterial({ color: sh, roughness: 0.86 });
      var capMat = new THREE.MeshStandardMaterial({ color: cp, roughness: 0.72 });

      var chest = new THREE.Mesh(shared.chestGeo, overallMat);
      chest.position.y = 1.16; chest.castShadow = !isFast; rig.add(chest);
      var tee = new THREE.Mesh(shared.teeGeo, shirtMat);
      tee.position.y = 1.30; rig.add(tee);
      var head = new THREE.Mesh(shared.headGeo, shared.skinMat);
      head.position.y = 1.56; head.castShadow = !isFast; rig.add(head);
      var cap = new THREE.Mesh(shared.capGeo, capMat);
      cap.position.y = 1.58; rig.add(cap);
      var visor = new THREE.Mesh(shared.visorGeo, capMat);
      visor.position.set(0, 1.58, -0.14); rig.add(visor);

      var arms = [], legs = [];
      for (var s = -1; s <= 1; s += 2) {
        var ap = new THREE.Group(); ap.position.set(s * 0.24, 1.36, 0);
        var am = new THREE.Mesh(shared.armGeo, shirtMat);
        am.position.y = -0.22; ap.add(am); rig.add(ap); arms.push(ap);

        var lp = new THREE.Group(); lp.position.set(s * 0.105, 0.90, 0);
        var lm = new THREE.Mesh(shared.legGeo, overallMat);
        lm.position.y = -0.39; lm.castShadow = !isFast; lp.add(lm);
        var boot = new THREE.Mesh(shared.bootGeo, shared.bootMat);
        boot.position.set(0, -0.82, -0.03); lp.add(boot);
        rig.add(lp); legs.push(lp);
      }

      var gun = new THREE.Mesh(shared.gunGeo, shared.gunMat);
      gun.position.set(0, -0.44, -0.14);
      gun.visible = false;
      arms[1].add(gun);

      var glbGun = new THREE.Mesh(shared.glbGunGeo, shared.gunMat);
      glbGun.position.set(0.24, 1.24, -0.38);
      glbGun.visible = false;
      g.add(glbGun);

      var av = {
        g: g, rig: rig, arms: arms, legs: legs, gun: gun, glbGun: glbGun, ao: ao,
        overallMat: overallMat, shirtMat: shirtMat, capMat: capMat,
        glbRig: null,
        pendingOutfit: outfit ? { overall: outfit.overall, shirt: outfit.shirt, cap: outfit.cap } : null,
        lastOutfitKey: ov + '|' + sh + '|' + cp,
        useGlbLod: true,
      };

      function applyAvatarOutfit(o) {
        if (!o) return;
        var key = o.overall + '|' + o.shirt + '|' + o.cap;
        if (av.glbRig && av.lastOutfitKey === key) return;
        av.lastOutfitKey = key;
        av.pendingOutfit = o;
        if (o.overall != null) av.overallMat.color.setHex(o.overall);
        if (o.shirt != null) av.shirtMat.color.setHex(o.shirt);
        if (o.cap != null) av.capMat.color.setHex(o.cap);
        if (av.glbRig && av.glbRig.outfitMats) {
          if (o.shirt != null && av.glbRig.outfitMats.top && av.glbRig.outfitMats.top.color) {
            av.glbRig.outfitMats.top.color.setHex(o.shirt).lerp(new THREE.Color(0xffffff), 0.35);
          }
          if (o.overall != null && av.glbRig.outfitMats.bottom && av.glbRig.outfitMats.bottom.color) {
            av.glbRig.outfitMats.bottom.color.setHex(o.overall).lerp(new THREE.Color(0xffffff), 0.25);
          }
        }
      }
      av.applyOutfit = applyAvatarOutfit;

      function attachGlbScene(glbScene) {
        if (disposed || av.glbRig || !window.buildAutoSkinnedGlb || !glbScene) return;
        try {
          // Skip 36k hidden teeth/eyelash verts, disable remote shadows & share non-outfit mats
          av.glbRig = window.buildAutoSkinnedGlb(glbScene, {
            disableShadow: true,
            shareNonOutfitMats: true,
          });
          av.g.add(av.glbRig.holder);
          av.rig.visible = false;
          av.gun.visible = false;
          av.lastOutfitKey = '';
          if (av.pendingOutfit) applyAvatarOutfit(av.pendingOutfit);
        } catch (err) {
          console.warn('[MP] Falha ao clonar player.glb:', err);
        }
      }

      if (window._sharedPlayerGlbScene) {
        attachGlbScene(window._sharedPlayerGlbScene);
      } else {
        window._playerGlbWaiters = window._playerGlbWaiters || [];
        window._playerGlbWaiters.push(attachGlbScene);
      }

      return av;
    }

    function makeRemoteVehicle() {
      var vg = new THREE.Group();
      var bodyMat = isFast
        ? new THREE.MeshStandardMaterial({
            color: 0x5E1418, roughness: 0.25, metalness: 0.56, envMapIntensity: 0.95,
          })
        : new THREE.MeshPhysicalMaterial({
            color: 0x5E1418, roughness: 0.22, metalness: 0.60,
            clearcoat: 1.0, clearcoatRoughness: 0.095, envMapIntensity: 1.32,
          });

      var chassis = new THREE.Mesh(shared.chassisGeo, bodyMat);
      chassis.position.y = 0.62; chassis.castShadow = !isFast; vg.add(chassis);
      var cabin = new THREE.Mesh(shared.cabinGeo, bodyMat);
      cabin.position.set(0, 1.18, 0.18); cabin.castShadow = !isFast; vg.add(cabin);
      var glass = new THREE.Mesh(shared.glassGeo, shared.glassMat);
      glass.position.set(0, 1.18, 0.16); vg.add(glass);
      var hlL = new THREE.Mesh(shared.hlGeo, shared.hlMat); hlL.position.set(-0.52, 0.66, -1.73); vg.add(hlL);
      var hlR = new THREE.Mesh(shared.hlGeo, shared.hlMat); hlR.position.set(0.52, 0.66, -1.73); vg.add(hlR);
      var tlL = new THREE.Mesh(shared.tlGeo, shared.tlMat); tlL.position.set(-0.52, 0.66, 1.73); vg.add(tlL);
      var tlR = new THREE.Mesh(shared.tlGeo, shared.tlMat); tlR.position.set(0.52, 0.66, 1.73); vg.add(tlR);

      var wheels = [];
      var wp = [[-0.78, 0.30, -1.14], [0.78, 0.30, -1.14], [-0.78, 0.30, 1.14], [0.78, 0.30, 1.14]];
      for (var i = 0; i < 4; i++) {
        var wg = new THREE.Group();
        wg.position.set(wp[i][0], wp[i][1], wp[i][2]);
        var t = new THREE.Mesh(shared.tireGeo, shared.wheelMat);
        t.rotation.z = Math.PI / 2; wg.add(t);
        var rm = new THREE.Mesh(shared.rimGeo, shared.rimMat);
        rm.rotation.z = Math.PI / 2; wg.add(rm);
        vg.add(wg); wheels.push(wg);
      }

      vg.visible = false;
      return { g: vg, bodyMat: bodyMat, wheels: wheels, wheelAng: 0, lastColor: 0x5E1418 };
    }

    function applyCompactDelta(r, delta, serverT) {
      var nowMs = performance.now();
      var pktDt;
      if (serverT && r.lastServerT) {
        pktDt = Math.max(0.03, Math.min(0.45, (serverT - r.lastServerT) / 1000));
      } else {
        pktDt = Math.max(0.03, Math.min(0.45, (nowMs - (r.lastNetAt || nowMs)) / 1000));
      }
      var d = r.data;
      var ema = 0.45; // Smooth velocity filter curbs mobile Wi-Fi jitter spikes

      if (delta.x != null && d.x != null) {
        var instVx = Math.max(-28, Math.min(28, (delta.x - d.x) / pktDt));
        r.netVx += (instVx - r.netVx) * ema;
      }
      if (delta.z != null && d.z != null) {
        var instVz = Math.max(-28, Math.min(28, (delta.z - d.z) / pktDt));
        r.netVz += (instVz - r.netVz) * ema;
      }

      var isDriving = delta.driving != null ? !!delta.driving : !!d.driving;
      var tvx = isDriving && delta.vehX != null ? delta.vehX : (delta.x != null ? delta.x : d.vehX);
      var tvz = isDriving && delta.vehZ != null ? delta.vehZ : (delta.z != null ? delta.z : d.vehZ);
      if (tvx != null && d.vehX != null) {
        var instVvX = Math.max(-42, Math.min(42, (tvx - d.vehX) / pktDt));
        r.netVvX += (instVvX - r.netVvX) * ema;
      }
      if (tvz != null && d.vehZ != null) {
        var instVvZ = Math.max(-42, Math.min(42, (tvz - d.vehZ) / pktDt));
        r.netVvZ += (instVvZ - r.netVvZ) * ema;
      }

      r.lastNetAt = nowMs;
      if (serverT) r.lastServerT = serverT;

      if (delta.x != null) d.x = delta.x;
      if (delta.y != null) d.y = delta.y;
      if (delta.z != null) d.z = delta.z;
      if (delta.yaw != null) d.yaw = delta.yaw;
      if (delta.speed != null) d.speed = delta.speed;
      if (delta.crouching != null) d.crouching = !!delta.crouching;
      if (delta.airborne != null) d.airborne = !!delta.airborne;
      if (delta.dead != null) d.dead = !!delta.dead;
      if (delta.driving != null) d.driving = !!delta.driving;
      // Compact batches omit weapon when null unless meta is included
      if (delta.weapon !== undefined) d.weapon = delta.weapon || null;
      else if (delta.type == null) d.weapon = null;

      if (d.driving) {
        if (delta.vehX != null) d.vehX = delta.vehX;
        if (delta.vehY != null) d.vehY = delta.vehY;
        if (delta.vehZ != null) d.vehZ = delta.vehZ;
        if (delta.vehYaw != null) d.vehYaw = delta.vehYaw;
        if (delta.vehSpeed != null) d.vehSpeed = delta.vehSpeed;
        if (delta.vehicleKind !== undefined) d.vehicleKind = delta.vehicleKind;
        if (delta.vehicleModel !== undefined) d.vehicleModel = delta.vehicleModel;
        if (delta.vehicleColor != null) d.vehicleColor = delta.vehicleColor;
      } else {
        d.vehX = d.x; d.vehY = d.y; d.vehZ = d.z; d.vehYaw = d.yaw; d.vehSpeed = 0;
        if (delta.vehicleKind !== undefined) d.vehicleKind = delta.vehicleKind;
        if (delta.vehicleModel !== undefined) d.vehicleModel = delta.vehicleModel;
        if (delta.vehicleColor != null) d.vehicleColor = delta.vehicleColor;
      }

      if (delta.outfit) {
        d.outfit = delta.outfit;
        r.av.applyOutfit(delta.outfit);
      }
      if (d.driving && d.vehicleColor != null && r.rv.lastColor !== d.vehicleColor) {
        r.rv.lastColor = d.vehicleColor;
        r.rv.bodyMat.color.setHex(d.vehicleColor);
      }
    }

    function upsertRemote(data, serverT, isCompact) {
      if (!data || !data.id || data.id === selfId) return;
      var r = remotes[data.id];
      if (!r) {
        var av = makeRemoteAvatar(data.outfit);
        var tag = makeNameTag(data.name, data.health, selfGroupId && data.groupId === selfGroupId);
        av.g.add(tag.spr);
        var rv = makeRemoteVehicle();
        root.add(av.g);
        root.add(rv.g);
        r = {
          id: data.id,
          data: {
            id: data.id,
            name: data.name || 'Piloto',
            x: data.x || 0, y: data.y || 0, z: data.z || 0, yaw: data.yaw || 0,
            speed: data.speed || 0,
            crouching: !!data.crouching,
            airborne: !!data.airborne,
            weapon: data.weapon || null,
            health: data.health != null ? data.health : 100,
            dead: !!data.dead,
            driving: !!data.driving,
            vehicleKind: data.vehicleKind || null,
            vehicleModel: data.vehicleModel || null,
            vehicleColor: data.vehicleColor != null ? data.vehicleColor : 0x5E1418,
            vehX: data.vehX != null ? data.vehX : (data.x || 0),
            vehY: data.vehY != null ? data.vehY : (data.y || 0),
            vehZ: data.vehZ != null ? data.vehZ : (data.z || 0),
            vehYaw: data.vehYaw != null ? data.vehYaw : (data.yaw || 0),
            vehSpeed: data.vehSpeed || 0,
            outfit: data.outfit || { overall: 0x20354f, shirt: 0x5c646d, cap: 0x7c1c22 },
            rideDriverId: data.rideDriverId || null,
            rideSeat: data.rideSeat != null ? data.rideSeat : -1,
            groupId: data.groupId || null,
          },
          av: av,
          rv: rv,
          tag: tag,
          x: data.x || 0, y: data.y || 0, z: data.z || 0, yaw: data.yaw || 0,
          vx: data.vehX != null ? data.vehX : (data.x || 0),
          vy: data.vehY != null ? data.vehY : (data.y || 0),
          vz: data.vehZ != null ? data.vehZ : (data.z || 0),
          vyaw: data.vehYaw != null ? data.vehYaw : (data.yaw || 0),
          phase: 0,
          actionT: 0,
          actionKind: null,
          fallAngle: 0,
          poseMode: '',
          netVx: 0, netVz: 0, netVvX: 0, netVvZ: 0,
          lastNetAt: performance.now(),
          lastServerT: serverT || 0,
          _shOn: true,
          _shMeshes: null,
        };
        if (r.data.driving && r.data.vehicleColor != null) {
          rv.lastColor = r.data.vehicleColor;
          rv.bodyMat.color.setHex(r.data.vehicleColor);
        }
        remotes[data.id] = r;
        rebuildRemoteList();
      } else if (isCompact) {
        applyCompactDelta(r, data, serverT);
      } else {
        // Full state payload (player:state / player:joined fallback)
        applyCompactDelta(r, data, serverT);
        if (data.name) r.data.name = data.name;
        if (data.health != null) r.data.health = data.health;
        if (data.rideDriverId !== undefined) r.data.rideDriverId = data.rideDriverId;
        if (data.rideSeat !== undefined) r.data.rideSeat = data.rideSeat;
        if (data.groupId !== undefined) r.data.groupId = data.groupId;
        var inGrp = !!(selfGroupId && r.data.groupId === selfGroupId);
        updateNameTag(r.tag, r.data.name, r.data.health, inGrp);
      }
    }

    function disposeRemote(r) {
      root.remove(r.av.g);
      root.remove(r.rv.g);
      if (r.tag) {
        if (r.tag.tex) r.tag.tex.dispose();
        if (r.tag.mat) r.tag.mat.dispose();
      }
      if (r.av.overallMat) r.av.overallMat.dispose();
      if (r.av.shirtMat) r.av.shirtMat.dispose();
      if (r.av.capMat) r.av.capMat.dispose();
      if (r.av.glbRig && r.av.glbRig.outfitMats) {
        if (r.av.glbRig.outfitMats.top && r.av.glbRig.outfitMats.top.dispose) r.av.glbRig.outfitMats.top.dispose();
        if (r.av.glbRig.outfitMats.bottom && r.av.glbRig.outfitMats.bottom.dispose) r.av.glbRig.outfitMats.bottom.dispose();
      }
      if (r.rv.bodyMat) r.rv.bodyMat.dispose();
    }

    function removeRemote(id) {
      var r = remotes[id];
      if (!r) return;
      disposeRemote(r);
      delete remotes[id];
      rebuildRemoteList();
      if (ridingDriverId === id) {
        ridingDriverId = null;
        ridingSeat = -1;
        if (cb.onRideChanged) cb.onRideChanged(null, -1);
      }
    }

    function clearAllRemotes() {
      for (var i = 0; i < remoteList.length; i++) {
        disposeRemote(remoteList[i]);
      }
      remotes = {};
      remoteList.length = 0;
    }

    function normalizeServerInput(raw) {
      var s = String(raw || '').trim();
      if (!s) return '';
      if (/^wss?:\/\//i.test(s)) return s.replace(/\/+$/, '');
      if (/^https?:\/\//i.test(s)) return s.replace(/\/+$/, '');
      // Bare IP or host[:port] (e.g., 192.168.0.10 or 192.168.0.10:3000)
      var clean = s.replace(/\/+$/, '');
      if (!/:\d+$/.test(clean) && clean.indexOf('/') < 0) clean += ':3000';
      return 'http://' + clean;
    }

    function getWsUrl() {
      var custom = customServerUrl;
      var base;
      if (custom) {
        if (/^wss?:\/\//i.test(custom)) {
          base = custom.indexOf('/ws') >= 0 ? custom : (custom.replace(/\/+$/, '') + '/ws');
        } else {
          base = custom.replace(/^http/i, 'ws').replace(/\/+$/, '') + '/ws';
        }
      } else {
        var proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        base = proto + '//' + window.location.host + '/ws';
      }
      if (currentRoom) {
        base += (base.indexOf('?') >= 0 ? '&' : '?') + 'room=' + encodeURIComponent(currentRoom);
      }
      return base;
    }

    function getShareUrl() {
      var base = customServerUrl
        ? customServerUrl.replace(/^ws/i, 'http').replace(/\/ws$/i, '')
        : (window.location.origin || '');
      if (!base) return '';
      var qs = [];
      if (currentRoom) qs.push('room=' + encodeURIComponent(currentRoom));
      return base + (qs.length ? ('/?' + qs.join('&')) : '');
    }

    function send(payload, checkBackpressure) {
      if (!ws || ws.readyState !== 1) return false;
      if (checkBackpressure && ws.bufferedAmount > MAX_CLIENT_BUFFERED_BYTES) return false;
      try {
        ws.send(JSON.stringify(payload));
        return true;
      } catch (_e) {
        return false;
      }
    }

    function stopPingLoop() {
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = 0;
      }
    }

    function startPingLoop() {
      stopPingLoop();
      pingTimer = setInterval(function () {
        if (!connected || document.hidden) return;
        send({ type: 'net:ping', c: Math.round(performance.now()) }, true);
      }, 10000);
    }

    function connect() {
      if (disposed || !window.WebSocket) return;
      if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
      var url;
      try { url = getWsUrl(); } catch (_e) { return; }
      if (!url || url.indexOf('://') < 0 || url.indexOf('file://') >= 0) return;

      try {
        ws = new WebSocket(url);
      } catch (_e) {
        scheduleReconnect();
        return;
      }

      ws.onopen = function () {
        connected = true;
        reconnectDelay = 1500;
        _lastTxHash = '';
        startPingLoop();
        if (cb.onStatusChange) cb.onStatusChange(getStatus());
      };

      ws.onmessage = function (ev) {
        var msg;
        try { msg = JSON.parse(ev.data); } catch (_e) { return; }
        if (!msg || !msg.type) return;

        if (msg.type === 'net:pong') {
          var sample = Math.max(0, Math.round(performance.now() - (msg.c || 0)));
          if (sample < 5000) rttMs = rttMs ? Math.round(rttMs * 0.7 + sample * 0.3) : sample;
          return;
        }

        if (msg.type === 'player:batch') {
          var arr = msg.players;
          if (!arr) return;
          var st = msg.t || 0;
          for (var bi = 0; bi < arr.length; bi++) {
            upsertRemote(arr[bi], st, true);
          }
          return;
        }

        if (msg.type === 'welcome') {
          selfId = msg.id;
          selfName = savedName || msg.name || 'Piloto';
          if (msg.room) currentRoom = msg.room;
          if (savedName) send({ type: 'player:rename', name: savedName });
          clearAllRemotes();
          var list = msg.players || [];
          for (var i = 0; i < list.length; i++) upsertRemote(list[i], msg.t || 0, false);
          if (cb.onStatusChange) cb.onStatusChange(getStatus());
          if (cb.onPlayersChange) cb.onPlayersChange();
          return;
        }

        if (msg.type === 'player:joined') {
          upsertRemote(msg.player, 0, false);
          if (cb.onNotify && msg.player && msg.player.name) cb.onNotify(msg.player.name + ' entrou no mundo online!');
          if (cb.onStatusChange) cb.onStatusChange(getStatus());
          if (cb.onPlayersChange) cb.onPlayersChange();
          return;
        }

        if (msg.type === 'player:left') {
          var leaving = remotes[msg.id];
          if (leaving && cb.onNotify) cb.onNotify(leaving.data.name + ' saiu do jogo.');
          removeRemote(msg.id);
          if (cb.onStatusChange) cb.onStatusChange(getStatus());
          if (cb.onPlayersChange) cb.onPlayersChange();
          return;
        }

        if (msg.type === 'player:state') {
          upsertRemote(msg.player, msg.t || 0, false);
          return;
        }

        if (msg.type === 'player:renamed') {
          if (msg.id === selfId) {
            selfName = msg.name;
          } else if (remotes[msg.id]) {
            var rn = remotes[msg.id];
            rn.data.name = msg.name;
            updateNameTag(rn.tag, msg.name, rn.data.health, !!(selfGroupId && rn.data.groupId === selfGroupId));
          }
          if (cb.onPlayersChange) cb.onPlayersChange();
          return;
        }

        if (msg.type === 'player:health') {
          var rh = remotes[msg.id];
          if (rh) {
            rh.data.health = msg.health;
            rh.data.dead = !!msg.dead;
            updateNameTag(rh.tag, rh.data.name, msg.health, !!(selfGroupId && rh.data.groupId === selfGroupId));
          }
          return;
        }

        if (msg.type === 'player:ride:state') {
          if (msg.playerId === selfId) {
            ridingDriverId = msg.driverId || null;
            ridingSeat = msg.seat != null ? msg.seat : -1;
            if (cb.onRideChanged) cb.onRideChanged(ridingDriverId, ridingSeat);
          } else if (remotes[msg.playerId]) {
            remotes[msg.playerId].data.rideDriverId = msg.driverId || null;
            remotes[msg.playerId].data.rideSeat = msg.seat != null ? msg.seat : -1;
          }
          if (cb.onPlayersChange) cb.onPlayersChange();
          return;
        }

        if (msg.type === 'player:group:state') {
          if (msg.id === selfId) {
            selfGroupId = msg.groupId || null;
            for (var gi = 0; gi < remoteList.length; gi++) {
              var rm = remoteList[gi];
              updateNameTag(rm.tag, rm.data.name, rm.data.health, !!(selfGroupId && rm.data.groupId === selfGroupId));
            }
          } else if (remotes[msg.id]) {
            var rg = remotes[msg.id];
            rg.data.groupId = msg.groupId || null;
            updateNameTag(rg.tag, rg.data.name, rg.data.health, !!(selfGroupId && rg.data.groupId === selfGroupId));
          }
          if (cb.onPlayersChange) cb.onPlayersChange();
          return;
        }

        if (msg.type === 'player:action') {
          var ar = remotes[msg.id];
          if (ar) {
            ar.actionKind = msg.action;
            ar.actionT = 0.30;
          }
          return;
        }

        if (msg.type === 'player:shot_fx') {
          if (cb.onRemoteShotFx) cb.onRemoteShotFx(msg);
          return;
        }

        if (msg.type === 'player:damage') {
          if (msg.targetId === selfId) {
            if (cb.onLocalDamaged) cb.onLocalDamaged(msg);
          } else if (remotes[msg.targetId]) {
            var rt = remotes[msg.targetId];
            rt.data.health = msg.health;
            rt.data.dead = !!msg.dead;
            updateNameTag(rt.tag, rt.data.name, msg.health, !!(selfGroupId && rt.data.groupId === selfGroupId));
            if (cb.onRemoteHitFx) cb.onRemoteHitFx(rt, msg);
          }
          return;
        }

        if (msg.type === 'player:chat') {
          if (cb.onChat) cb.onChat(msg);
          return;
        }

        if (msg.type === 'system:notice') {
          if (cb.onNotify && msg.text) cb.onNotify(msg.text);
        }
      };

      ws.onclose = function () {
        connected = false;
        stopPingLoop();
        ws = null;
        if (ridingDriverId) {
          ridingDriverId = null;
          ridingSeat = -1;
          if (cb.onRideChanged) cb.onRideChanged(null, -1);
        }
        if (cb.onStatusChange) cb.onStatusChange(getStatus());
        scheduleReconnect();
      };

      ws.onerror = function () {
        // Closed cleanly by onclose
      };
    }

    function scheduleReconnect() {
      if (disposed || reconnectTimer) return;
      reconnectTimer = setTimeout(function () {
        reconnectTimer = 0;
        reconnectDelay = Math.min(10000, reconnectDelay * 1.6);
        connect();
      }, reconnectDelay);
    }

    function onVisibilityChange() {
      if (!document.hidden && !connected && !disposed) {
        reconnectDelay = 1200;
        connect();
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange);

    function sendState(stateObj, force) {
      if (!connected || !stateObj) return;
      if (!force && document.hidden) return;
      var now = performance.now();
      var minDt = force ? 0 : SEND_ACTIVE_MS;
      if (!force && now - lastSendAt < minDt) return;

      var x = r2(stateObj.x);
      var y = r2(stateObj.y);
      var z = r2(stateObj.z);
      var yaw = r3(stateObj.yaw);
      var speed = r2(stateObj.speed);
      var driving = !!stateObj.driving;
      var vx = driving ? r2(stateObj.vehX) : x;
      var vy = driving ? r2(stateObj.vehY) : y;
      var vz = driving ? r2(stateObj.vehZ) : z;
      var vyaw = driving ? r3(stateObj.vehYaw) : yaw;
      var vspeed = driving ? r2(stateObj.vehSpeed) : 0;
      var o = stateObj.outfit || _txOutfit;
      var hash = x + ',' + y + ',' + z + ',' + yaw + ',' + (stateObj.crouching ? 1 : 0) + ',' +
        (stateObj.airborne ? 1 : 0) + ',' + (stateObj.weapon || '') + ',' + (stateObj.dead ? 1 : 0) + ',' +
        (driving ? 1 : 0) + ',' + (driving ? (vx + ',' + vy + ',' + vz + ',' + vyaw + ',' + (stateObj.vehicleModel || '') + ',' + (stateObj.vehicleColor || 0)) : '') +
        ',' + o.overall + ',' + o.shirt + ',' + o.cap;

      if (!force && hash === _lastTxHash && (now - lastSendAt < SEND_IDLE_MS)) return;

      _txBuf.x = x; _txBuf.y = y; _txBuf.z = z; _txBuf.yaw = yaw; _txBuf.speed = speed;
      _txBuf.crouching = !!stateObj.crouching;
      _txBuf.airborne = !!stateObj.airborne;
      _txBuf.weapon = stateObj.weapon || null;
      _txBuf.dead = !!stateObj.dead;
      _txBuf.driving = driving;
      _txBuf.vehicleKind = driving ? (stateObj.vehicleKind || null) : null;
      _txBuf.vehicleModel = driving ? (stateObj.vehicleModel || null) : null;
      _txBuf.vehicleColor = stateObj.vehicleColor != null ? stateObj.vehicleColor : 0x5E1418;
      _txBuf.vehX = vx; _txBuf.vehY = vy; _txBuf.vehZ = vz; _txBuf.vehYaw = vyaw; _txBuf.vehSpeed = vspeed;
      _txOutfit.overall = o.overall != null ? o.overall : _txOutfit.overall;
      _txOutfit.shirt = o.shirt != null ? o.shirt : _txOutfit.shirt;
      _txOutfit.cap = o.cap != null ? o.cap : _txOutfit.cap;

      if (send(_txBuf, !force)) {
        lastSendAt = now;
        _lastTxHash = hash;
      }
    }

    function applySeatedPose(av, isDriving) {
      if (av.glbRig) {
        var b = av.glbRig.bones;
        av.glbRig.holder.rotation.x = 0;
        av.glbRig.holder.position.y = 0;
        b.hips.position.y = 0.62;
        b.spine.rotation.x = -0.06; b.spine.rotation.y = 0; b.spine.rotation.z = 0;
        b.head.rotation.x = 0.04;
        b.lThigh.rotation.x = -1.28; b.rThigh.rotation.x = -1.28;
        b.lShin.rotation.x = 1.38; b.rShin.rotation.x = 1.38;
        if (isDriving) {
          b.lArm.rotation.x = -0.95; b.rArm.rotation.x = -0.95;
          b.lArm.rotation.z = -1.08; b.rArm.rotation.z = 1.08;
          b.lFore.rotation.y = -0.45; b.rFore.rotation.y = 0.45;
        } else {
          b.lArm.rotation.x = -0.62; b.rArm.rotation.x = -0.62;
          b.lArm.rotation.z = -1.18; b.rArm.rotation.z = 1.18;
          b.lFore.rotation.y = -0.65; b.rFore.rotation.y = 0.65;
        }
      } else {
        av.legs[0].rotation.x = 1.1; av.legs[1].rotation.x = 1.1;
        av.arms[0].rotation.x = isDriving ? 0.8 : 0.6;
        av.arms[1].rotation.x = isDriving ? 0.8 : 0.6;
      }
    }

    function update(dt, localDriverCar) {
      var n = remoteList.length;
      if (n === 0) return;

      var nowMs = performance.now();
      var clampedDt = dt < 0.1 ? dt : 0.1;
      var k = 1 - Math.exp(-11.5 * clampedDt);
      var refX = localDriverCar ? localDriverCar.x : (window.__camRefX || 0);
      var refZ = localDriverCar ? localDriverCar.z : (window.__camRefZ || 0);

      for (var i = 0; i < n; i++) {
        var r = remoteList[i];
        var d = r.data;
        if (r.actionT > 0) r.actionT = Math.max(0, r.actionT - dt);

        var rdxRef = (d.driving ? r.vx : r.x) - refX;
        var rdzRef = (d.driving ? r.vz : r.z) - refZ;
        var distSq = rdxRef * rdxRef + rdzRef * rdzRef;

        // Distance LOD: hide distant nameplates & swap heavy player.glb to low-poly fallback
        r.tag.spr.visible = distSq < tagDistSq;
        if (r.av.glbRig) {
          var wantGlb = distSq < glbLodDistSq;
          if (r.av.useGlbLod !== wantGlb) {
            r.av.useGlbLod = wantGlb;
            r.av.glbRig.holder.visible = wantGlb;
            r.av.rig.visible = !wantGlb;
            r.poseMode = '';
          }
        }

        // Passenger riding inside a car!
        if (d.rideDriverId) {
          var seat = d.rideSeat >= 0 ? d.rideSeat : 0;
          var hostX = 0, hostY = 0, hostZ = 0, hostYaw = 0, hostIsMoto = false;
          var foundHost = false;
          if (d.rideDriverId === selfId && localDriverCar) {
            hostX = localDriverCar.x; hostY = localDriverCar.y || 0; hostZ = localDriverCar.z; hostYaw = localDriverCar.yaw || 0;
            hostIsMoto = localDriverCar.kind === 'moto';
            foundHost = true;
          } else if (remotes[d.rideDriverId]) {
            var hd = remotes[d.rideDriverId];
            hostX = hd.vx; hostY = hd.vy; hostZ = hd.vz; hostYaw = hd.vyaw;
            hostIsMoto = hd.data.vehicleKind === 'moto';
            foundHost = true;
          }
          if (foundHost) {
            var so = hostIsMoto ? MOTO_SEAT : (CAR_SEATS[seat] || CAR_SEATS[0]);
            var cY = Math.cos(hostYaw), sY = Math.sin(hostYaw);
            r.x = hostX + so.lx * cY + so.lz * sY;
            r.y = hostY + so.ly;
            r.z = hostZ - so.lx * sY + so.lz * cY;
            r.yaw = hostYaw;
            r.rv.g.visible = false;
            r.av.g.visible = true;
            r.av.ao.visible = false;
            r.av.g.position.set(r.x, r.y, r.z);
            r.av.g.rotation.y = r.yaw;
            r.av.glbGun.visible = false;
            r.av.gun.visible = false;
            if (r.poseMode !== 'seat') {
              r.poseMode = 'seat';
              applySeatedPose(r.av, false);
            }
            continue;
          }
        }

        // Smooth jitter-resistant interpolation + damped dead-reckoning
        var ageSec = Math.max(0, (nowMs - (r.lastNetAt || nowMs)) / 1000);
        var lead = ageSec < MAX_EXTRAP_SEC ? ageSec : MAX_EXTRAP_SEC;
        var staleFade = ageSec > MAX_EXTRAP_SEC ? Math.max(0, 1 - (ageSec - MAX_EXTRAP_SEC) * 3.2) : 1;

        var tx = d.x + (r.netVx || 0) * lead * staleFade;
        var tz = d.z + (r.netVz || 0) * lead * staleFade;
        var jumpDistSq = (tx - r.x) * (tx - r.x) + (tz - r.z) * (tz - r.z);
        if (jumpDistSq > 784) {
          r.x = d.x; r.y = d.y; r.z = d.z; r.yaw = d.yaw || 0;
        } else {
          r.x += (tx - r.x) * k;
          r.y += (d.y - r.y) * k;
          r.z += (tz - r.z) * k;
          r.yaw = lerpAngle(r.yaw, d.yaw || 0, k);
        }

        var rawVx = d.vehX != null ? d.vehX : d.x;
        var rawVy = d.vehY != null ? d.vehY : d.y;
        var rawVz = d.vehZ != null ? d.vehZ : d.z;
        var tvxP = rawVx + (r.netVvX || 0) * lead * staleFade;
        var tvzP = rawVz + (r.netVvZ || 0) * lead * staleFade;
        var vJumpSq = (tvxP - r.vx) * (tvxP - r.vx) + (tvzP - r.vz) * (tvzP - r.vz);
        if (vJumpSq > 784) {
          r.vx = rawVx; r.vy = rawVy; r.vz = rawVz; r.vyaw = d.vehYaw != null ? d.vehYaw : (d.yaw || 0);
        } else {
          r.vx += (tvxP - r.vx) * k;
          r.vy += (rawVy - r.vy) * k;
          r.vz += (tvzP - r.vz) * k;
          r.vyaw = lerpAngle(r.vyaw, d.vehYaw != null ? d.vehYaw : (d.yaw || 0), k);
        }

        if (d.driving) {
          var isBike = d.vehicleKind === 'bike';
          var isMoto = d.vehicleKind === 'moto';
          r.rv.g.visible = !isBike && !isMoto;
          if (r.rv.g.visible) {
            r.rv.g.position.set(r.vx, r.vy, r.vz);
            r.rv.g.rotation.y = r.vyaw;
            r.rv.wheelAng -= ((d.vehSpeed || 0) / 0.30) * dt;
            for (var w = 0; w < 4; w++) r.rv.wheels[w].rotation.x = r.rv.wheelAng;
          }
          r.av.g.visible = true;
          r.av.ao.visible = false;
          r.av.rig.rotation.x = 0;
          r.av.g.position.set(r.vx, r.vy + 0.42, r.vz);
          r.av.g.rotation.y = r.vyaw;
          r.av.gun.visible = false;
          r.av.glbGun.visible = false;
          if (r.poseMode !== 'drive') {
            r.poseMode = 'drive';
            applySeatedPose(r.av, true);
          }
        } else {
          r.rv.g.visible = false;
          r.av.g.visible = true;
          r.av.ao.visible = true;
          r.av.g.position.set(r.x, r.y, r.z);
          r.av.g.rotation.y = r.yaw;

          if (d.dead) {
            r.poseMode = 'dead';
            r.fallAngle += (1.52 - r.fallAngle) * Math.min(1, dt * 10);
            r.av.gun.visible = false;
            r.av.glbGun.visible = false;
            if (r.av.glbRig && r.av.useGlbLod) {
              r.av.glbRig.holder.rotation.x = r.fallAngle;
              r.av.glbRig.holder.position.y = r.fallAngle * 0.14;
            } else {
              r.av.rig.rotation.x = -r.fallAngle;
              r.av.rig.position.y = r.fallAngle * 0.14;
            }
            continue;
          }

          r.poseMode = 'foot';
          r.fallAngle *= Math.exp(-8 * dt);
          var sp = Math.abs(d.speed || 0);
          var cAmt = d.crouching ? 1 : 0;
          var runRatio = Math.min(1, Math.max(0, (sp - 2.2) / 5.5));
          if (sp > 0.3) r.phase += dt * (5.2 + Math.min(1, sp / 9) * 6.5);
          else r.phase += dt * 1.8;
          var s = Math.sin(r.phase);

          if (r.av.glbRig && r.av.useGlbLod) {
            var b = r.av.glbRig.bones;
            var bk = Math.min(1, dt * 13);
            r.av.glbRig.holder.rotation.x = r.fallAngle;
            r.av.glbRig.holder.position.y = r.fallAngle * 0.14;
            var hipsY = 0.98 - cAmt * 0.30 + (sp > 0.3 ? Math.abs(s) * (0.03 + runRatio * 0.025) : s * 0.01);
            var spineX = cAmt * 0.30 + (sp > 0.3 ? runRatio * 0.16 : 0);
            var spineY = 0;
            var lThighX = -cAmt * 0.58, rThighX = -cAmt * 0.58;
            var lShinX = cAmt * 0.88, rShinX = cAmt * 0.88;
            var lArmX = 0, rArmX = 0, lArmZ = -1.46, rArmZ = 1.46;
            var lForeY = -0.14, rForeY = 0.14;

            if (sp > 0.3) {
              var amp = (0.28 + runRatio * 0.34) * (cAmt ? 0.72 : 1.0);
              lThighX = -s * amp - cAmt * 0.50;
              rThighX = s * amp - cAmt * 0.50;
              var lSw = Math.max(0, Math.sin(r.phase - 1.15));
              var rSw = Math.max(0, Math.sin(r.phase + Math.PI - 1.15));
              lShinX = 0.06 + lSw * (0.38 + runRatio * 0.36) + cAmt * 0.72;
              rShinX = 0.06 + rSw * (0.38 + runRatio * 0.36) + cAmt * 0.72;
              var armAmp = 0.26 + runRatio * 0.34;
              lArmX = s * armAmp;
              rArmX = -s * armAmp;
              lForeY = -(0.18 + Math.max(0, -s) * 0.24 + runRatio * 0.38);
              rForeY = (0.18 + Math.max(0, s) * 0.24 + runRatio * 0.38);
              spineY = -s * (0.055 + runRatio * 0.055);
            }
            if (d.weapon) {
              rArmX = -1.46; rForeY = 0.05;
              if (d.weapon === 'shotgun' || d.weapon === 'smg') {
                lArmX = -1.24; lArmZ = -0.35; lForeY = -0.52;
              }
            } else if (r.actionT > 0) {
              var envG = Math.sin((r.actionT / 0.30) * Math.PI);
              rArmX = rArmX + (-1.52 - rArmX) * envG;
              if (r.actionKind === 'push') lArmX = lArmX + (-1.42 - lArmX) * envG;
              else spineY = spineY + (0.36 - spineY) * envG;
            }
            b.hips.position.y += (hipsY - b.hips.position.y) * bk;
            b.spine.rotation.x += (spineX - b.spine.rotation.x) * bk;
            b.spine.rotation.y += (spineY - b.spine.rotation.y) * bk;
            b.head.rotation.x += (-spineX * 0.45 - b.head.rotation.x) * bk;
            b.lThigh.rotation.x += (lThighX - b.lThigh.rotation.x) * bk;
            b.rThigh.rotation.x += (rThighX - b.rThigh.rotation.x) * bk;
            b.lShin.rotation.x += (lShinX - b.lShin.rotation.x) * bk;
            b.rShin.rotation.x += (rShinX - b.rShin.rotation.x) * bk;
            b.lArm.rotation.x += (lArmX - b.lArm.rotation.x) * bk;
            b.rArm.rotation.x += (rArmX - b.rArm.rotation.x) * bk;
            b.lArm.rotation.z += (lArmZ - b.lArm.rotation.z) * bk;
            b.rArm.rotation.z += (rArmZ - b.rArm.rotation.z) * bk;
            b.lFore.rotation.y += (lForeY - b.lFore.rotation.y) * bk;
            b.rFore.rotation.y += (rForeY - b.rFore.rotation.y) * bk;

            r.av.gun.visible = false;
            r.av.glbGun.visible = !!d.weapon;
            r.av.glbGun.position.y = cAmt ? 0.96 : 1.24;
          } else {
            r.av.rig.rotation.x = -r.fallAngle;
            r.av.rig.position.y = d.crouching ? -0.22 : 0;
            if (sp > 0.3) {
              var sw = s * 0.52;
              r.av.legs[0].rotation.x = sw;
              r.av.legs[1].rotation.x = -sw;
              r.av.arms[0].rotation.x = -sw * 0.72;
              r.av.arms[1].rotation.x = d.weapon ? 1.46 : sw * 0.72;
            } else {
              r.av.legs[0].rotation.x *= 0.82;
              r.av.legs[1].rotation.x *= 0.82;
              r.av.arms[0].rotation.x *= 0.82;
              r.av.arms[1].rotation.x = d.weapon ? 1.46 : (r.av.arms[1].rotation.x * 0.82);
            }
            if (r.actionT > 0) {
              var env = Math.sin((r.actionT / 0.30) * Math.PI);
              r.av.arms[1].rotation.x = 1.55 * env;
              if (r.actionKind === 'push') r.av.arms[0].rotation.x = 1.55 * env;
            }
            r.av.gun.visible = !!d.weapon;
            r.av.glbGun.visible = false;
          }
        }
      }
    }

    function getPassengerWorldPose() {
      if (!ridingDriverId || !remotes[ridingDriverId]) return null;
      var hd = remotes[ridingDriverId];
      if (!hd.data.driving) return null;
      var isMoto = hd.data.vehicleKind === 'moto';
      var so = isMoto ? MOTO_SEAT : (CAR_SEATS[ridingSeat] || CAR_SEATS[0]);
      var cY = Math.cos(hd.vyaw), sY = Math.sin(hd.vyaw);
      return {
        x: hd.vx + so.lx * cY + so.lz * sY,
        y: hd.vy + so.ly,
        z: hd.vz - so.lx * sY + so.lz * cY,
        yaw: hd.vyaw,
        carX: hd.vx,
        carY: hd.vy,
        carZ: hd.vz,
        carSpeed: hd.data.vehSpeed || 0,
        driverName: hd.data.name,
      };
    }

    function getNearestRemoteCar(x, z, maxDist) {
      var best = null, bestD = maxDist || 4.8;
      for (var i = 0; i < remoteList.length; i++) {
        var r = remoteList[i];
        if (!r.data.driving || r.data.dead || r.data.vehicleKind === 'bike') continue;
        var d = Math.hypot(r.vx - x, r.vz - z);
        if (d < bestD) { bestD = d; best = r; }
      }
      return best;
    }

    function getNearestPlayer(x, z, maxDist) {
      var best = null, bestD = maxDist || 2.6;
      for (var i = 0; i < remoteList.length; i++) {
        var r = remoteList[i];
        if (r.data.dead || r.data.rideDriverId) continue;
        var d = Math.hypot(r.x - x, r.z - z);
        if (d < bestD) { bestD = d; best = r; }
      }
      return best;
    }

    function findShotTarget(origin, dirX, dirZ, maxRange) {
      var len = Math.hypot(dirX, dirZ) || 1;
      var rx = dirX / len, rz = dirZ / len;
      var bestT = maxRange || 34;
      var bestR = null;
      for (var i = 0; i < remoteList.length; i++) {
        var r = remoteList[i];
        if (r.data.dead) continue;
        var tx = r.data.driving ? r.vx : r.x;
        var tz = r.data.driving ? r.vz : r.z;
        var dx = tx - origin.x, dz = tz - origin.z;
        var proj = dx * rx + dz * rz;
        if (proj < 0.25 || proj > bestT) continue;
        var perp = Math.abs(dx * rz - dz * rx);
        if (perp < (r.data.driving ? 1.3 : 0.72)) {
          bestT = proj; bestR = r;
        }
      }
      return bestR ? { player: bestR, dist: bestT } : null;
    }

    function getPlayers() {
      return remoteList;
    }

    function getStatus() {
      return {
        connected: connected,
        onlineCount: connected ? (1 + remoteList.length) : 1,
        selfId: selfId,
        selfName: selfName || savedName || 'Você',
        room: currentRoom || 'mundo-principal',
        serverUrl: customServerUrl,
        wsUrl: getWsUrl(),
        rttMs: rttMs,
        ridingDriverId: ridingDriverId,
        ridingSeat: ridingSeat,
        groupId: selfGroupId,
      };
    }

    function reconnectFresh() {
      if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = 0; }
      reconnectDelay = 1500;
      if (ws) {
        try { ws.close(); } catch (_e) {}
        ws = null;
      }
      connected = false;
      clearAllRemotes();
      if (cb.onStatusChange) cb.onStatusChange(getStatus());
      connect();
    }

    function setRoom(roomName) {
      var clean = sanitizeRoom(roomName);
      if (clean === currentRoom) return;
      currentRoom = clean;
      try {
        if (clean) localStorage.setItem(ROOM_KEY, clean);
        else localStorage.removeItem(ROOM_KEY);
      } catch (_e) {}
      reconnectFresh();
    }

    function setServerUrl(rawUrl) {
      var norm = normalizeServerInput(rawUrl);
      customServerUrl = norm;
      try {
        if (norm) localStorage.setItem(SERVER_URL_KEY, norm);
        else localStorage.removeItem(SERVER_URL_KEY);
      } catch (_e) {}
      reconnectFresh();
      return norm;
    }

    function dispose() {
      disposed = true;
      stopPingLoop();
      if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = 0; }
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (ws) {
        try { ws.close(); } catch (_e) {}
        ws = null;
      }
      clearAllRemotes();
      scene.remove(root);
    }

    // Start connecting immediately on load
    connect();

    return {
      connect: connect,
      dispose: dispose,
      setRoom: setRoom,
      setServerUrl: setServerUrl,
      getServerUrl: function () { return customServerUrl; },
      getShareUrl: getShareUrl,
      update: update,
      sendState: sendState,
      getStatus: getStatus,
      getPlayers: getPlayers,
      getNearestRemoteCar: getNearestRemoteCar,
      getNearestPlayer: getNearestPlayer,
      getPassengerWorldPose: getPassengerWorldPose,
      isPassenger: function () { return !!ridingDriverId; },
      requestRide: function (driverId) { return send({ type: 'player:ride:request', driverId: driverId }); },
      leaveRide: function () { return send({ type: 'player:ride:leave' }); },
      joinGroupWith: function (targetId) { return send({ type: 'player:group:join', targetId: targetId }); },
      leaveGroup: function () { return send({ type: 'player:group:leave' }); },
      sendPunch: function (targetId) { return send({ type: 'player:punch', targetId: targetId }); },
      sendPush: function (targetId) { return send({ type: 'player:push', targetId: targetId }); },
      sendShoot: function (weapon, x0, y0, z0, x1, y1, z1, targetId) {
        return send({
          type: 'player:shoot', weapon: weapon,
          x0: r2(x0), y0: r2(y0), z0: r2(z0),
          x1: r2(x1), y1: r2(y1), z1: r2(z1),
          targetId: targetId || null,
        });
      },
      sendChat: function (text) { return send({ type: 'player:chat', text: text }); },
      sendRespawn: function () { return send({ type: 'player:respawn' }); },
      setPlayerName: function (name) {
        savedName = String(name || '').trim().slice(0, 16);
        try { localStorage.setItem(DEFAULT_NAME_KEY, savedName); } catch (_e) {}
        if (savedName) selfName = savedName;
        return send({ type: 'player:rename', name: savedName });
      },
      findShotTarget: findShotTarget,
    };
  }

  window.createMultiplayer = createMultiplayer;
})();
