// Real-Time WebSocket Multiplayer — Shared Online World, Carona, PvP Combat & Groups
(function () {
  'use strict';

  var DEFAULT_NAME_KEY = 'oficina_uno_mp_name_v1';
  var SERVER_URL_KEY = 'oficina_uno_mp_server_v1';

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerpAngle(a, b, t) {
    var d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }

  function createMultiplayer(scene, tex, callbacks) {
    var cb = callbacks || {};
    var root = new THREE.Group();
    scene.add(root);

    var ws = null;
    var connected = false;
    var selfId = null;
    var selfName = '';
    var savedName = '';
    try { savedName = localStorage.getItem(DEFAULT_NAME_KEY) || ''; } catch (_e) {}

    var selfGroupId = null;
    var ridingDriverId = null;
    var ridingSeat = -1;
    var reconnectDelay = 1500;
    var reconnectTimer = 0;
    var lastSendAt = 0;
    var disposed = false;

    var remotes = {}; // id -> remote object

    // Seat offsets inside driver's car (local coords: -Z is forward)
    var CAR_SEATS = [
      { lx:  0.38, ly: 0.42, lz: -0.18 }, // front-right passenger (carona!)
      { lx: -0.38, ly: 0.44, lz:  0.58 }, // rear-left
      { lx:  0.38, ly: 0.44, lz:  0.58 }, // rear-right
    ];
    var MOTO_SEAT = { lx: 0.0, ly: 0.46, lz: 0.48 };

    function makeNameTag(name, health, inGroup) {
      var canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 68;
      var ctx = canvas.getContext('2d');
      var spr = new THREE.Sprite(new THREE.SpriteMaterial({
        map: new THREE.CanvasTexture(canvas),
        transparent: true,
        depthWrite: false,
      }));
      spr.scale.set(1.75, 0.46, 1);
      spr.position.set(0, 2.22, 0);
      var tag = { spr: spr, canvas: canvas, ctx: ctx, lastKey: '' };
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
      ctx.roundRect ? ctx.roundRect(14, 8, 228, 52, 12) : ctx.rect(14, 8, 228, 52);
      ctx.fill();
      ctx.stroke();

      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = inGroup ? '#bbf7d0' : '#fff7ed';
      ctx.fillText((inGroup ? '★ ' : '') + String(name || 'Piloto').slice(0, 14), 128, 28);

      // Health bar inside nameplate
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fillRect(36, 46, 184, 7);
      ctx.fillStyle = hp > 45 ? '#22c55e' : hp > 20 ? '#f59e0b' : '#ef4444';
      ctx.fillRect(36, 46, Math.round(184 * (hp / 100)), 7);
      tag.spr.material.map.needsUpdate = true;
    }

    function makeRemoteAvatar(outfit) {
      var g = new THREE.Group();
      var ao = new THREE.Mesh(
        new THREE.PlaneGeometry(1.05, 1.05),
        new THREE.MeshBasicMaterial({
          map: tex.contactShadow, transparent: true, opacity: 0.56,
          depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
        })
      );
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
      var skinMat = new THREE.MeshStandardMaterial({ color: 0xc28e6b, roughness: 0.62 });
      var bootMat = new THREE.MeshStandardMaterial({ color: 0x1a1816, roughness: 0.55 });
      var gunMat = new THREE.MeshStandardMaterial({ color: 0x1f242c, roughness: 0.34, metalness: 0.82 });

      var chest = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.50, 0.23), overallMat);
      chest.position.y = 1.16; chest.castShadow = true; rig.add(chest);
      var tee = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.24), shirtMat);
      tee.position.y = 1.30; rig.add(tee);
      var head = new THREE.Mesh(new THREE.SphereGeometry(0.132, 10, 8), skinMat);
      head.position.y = 1.56; head.castShadow = true; rig.add(head);
      var cap = new THREE.Mesh(new THREE.SphereGeometry(0.138, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.54), capMat);
      cap.position.y = 1.58; rig.add(cap);
      var visor = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.022, 0.11), capMat);
      visor.position.set(0, 1.58, -0.14); rig.add(visor);

      var arms = [], legs = [];
      for (var s = -1; s <= 1; s += 2) {
        var ap = new THREE.Group(); ap.position.set(s * 0.24, 1.36, 0);
        var am = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.48, 0.105), shirtMat);
        am.position.y = -0.22; ap.add(am); rig.add(ap); arms.push(ap);

        var lp = new THREE.Group(); lp.position.set(s * 0.105, 0.90, 0);
        var lm = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.78, 0.135), overallMat);
        lm.position.y = -0.39; lm.castShadow = true; lp.add(lm);
        var boot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.11, 0.20), bootMat);
        boot.position.set(0, -0.82, -0.03); lp.add(boot);
        rig.add(lp); legs.push(lp);
      }

      var gun = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.08, 0.30), gunMat);
      gun.position.set(0, -0.44, -0.14);
      gun.visible = false;
      arms[1].add(gun);

      // Root-mounted gun aligned with auto-skinned player.glb right hand
      var glbGun = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, 0.32), gunMat);
      glbGun.position.set(0.24, 1.24, -0.38);
      glbGun.visible = false;
      g.add(glbGun);

      var av = {
        g: g, rig: rig, arms: arms, legs: legs, gun: gun, glbGun: glbGun, ao: ao,
        overallMat: overallMat, shirtMat: shirtMat, capMat: capMat,
        glbRig: null,
        pendingOutfit: outfit ? { overall: outfit.overall, shirt: outfit.shirt, cap: outfit.cap } : null,
      };

      function applyAvatarOutfit(o) {
        if (!o) return;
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
        if (av.glbRig || !window.buildAutoSkinnedGlb || !glbScene) return;
        try {
          av.glbRig = window.buildAutoSkinnedGlb(glbScene);
          av.g.add(av.glbRig.holder);
          av.rig.visible = false;
          av.gun.visible = false;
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
      var _mpPerf = window.__UNO_PERF || {};
      var _mpFast = !!(_mpPerf.isMobile || _mpPerf.isSoftwareGl ||
        /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
        (window.matchMedia && window.matchMedia('(pointer: coarse)').matches));
      var vg = new THREE.Group();
      var bodyMat = _mpFast
        ? new THREE.MeshStandardMaterial({
            color: 0x5E1418,
            roughness: 0.25,
            metalness: 0.56,
            envMapIntensity: 0.95,
          })
        : new THREE.MeshPhysicalMaterial({
            color: 0x5E1418,
            roughness: 0.22,
            metalness: 0.60,
            clearcoat: 1.0,
            clearcoatRoughness: 0.095,
            envMapIntensity: 1.32,
          });
      var glassMat = _mpFast
        ? new THREE.MeshStandardMaterial({
            color: 0x1e293b,
            roughness: 0.12,
            metalness: 0.42,
            transparent: true,
            opacity: 0.62,
          })
        : new THREE.MeshPhysicalMaterial({
            color: 0x1e293b,
            roughness: 0.06,
            metalness: 0.45,
            clearcoat: 1.0,
            transparent: true,
            opacity: 0.62,
          });
      var wheelMat = new THREE.MeshStandardMaterial({ color: 0x151618, roughness: 0.92, metalness: 0.0 });
      var rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.30, metalness: 0.85 });
      var hlMat = new THREE.MeshStandardMaterial({ color: 0xfff4d6, emissive: 0xffe4a3, emissiveIntensity: 1.65, roughness: 0.15 });
      var tlMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, emissive: 0xef4444, emissiveIntensity: 1.35, roughness: 0.20 });

      var chassis = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.62, 3.45), bodyMat);
      chassis.position.y = 0.62; chassis.castShadow = true; vg.add(chassis);
      var cabin = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.56, 1.85), bodyMat);
      cabin.position.set(0, 1.18, 0.18); cabin.castShadow = true; vg.add(cabin);
      var glass = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.40, 1.56), glassMat);
      glass.position.set(0, 1.18, 0.16); vg.add(glass);
      var hlL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), hlMat); hlL.position.set(-0.52, 0.66, -1.73); vg.add(hlL);
      var hlR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), hlMat); hlR.position.set(0.52, 0.66, -1.73); vg.add(hlR);
      var tlL = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.16, 0.08), tlMat); tlL.position.set(-0.52, 0.66, 1.73); vg.add(tlL);
      var tlR = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.16, 0.08), tlMat); tlR.position.set(0.52, 0.66, 1.73); vg.add(tlR);

      var wheels = [];
      [[-0.78, 0.30, -1.14], [0.78, 0.30, -1.14], [-0.78, 0.30, 1.14], [0.78, 0.30, 1.14]].forEach(function (p) {
        var wg = new THREE.Group(); wg.position.set(p[0], p[1], p[2]);
        var t = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.30, 0.22, 12), wheelMat);
        t.rotation.z = Math.PI / 2; wg.add(t);
        var rm = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.24, 8), rimMat);
        rm.rotation.z = Math.PI / 2; wg.add(rm);
        vg.add(wg); wheels.push(wg);
      });

      vg.visible = false;
      return { g: vg, bodyMat: bodyMat, cabin: cabin, glass: glass, wheels: wheels, wheelAng: 0 };
    }

    function upsertRemote(data) {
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
          data: Object.assign({}, data),
          av: av,
          rv: rv,
          tag: tag,
          x: data.x || 0, y: data.y || 0, z: data.z || 0, yaw: data.yaw || 0,
          vx: data.vehX || data.x || 0, vy: data.vehY || data.y || 0, vz: data.vehZ || data.z || 0, vyaw: data.vehYaw || data.yaw || 0,
          phase: 0,
          actionT: 0,
          actionKind: null,
          fallAngle: 0,
          netVx: 0, netVz: 0, netVvX: 0, netVvZ: 0,
          lastNetAt: performance.now(),
          _shOn: true, _shMeshes: null,
        };
        remotes[data.id] = r;
      } else {
        var nowMs = performance.now();
        var pktDt = Math.max(0.03, Math.min(0.45, (nowMs - (r.lastNetAt || nowMs)) / 1000));
        if (data.x != null && r.data.x != null) {
          r.netVx = Math.max(-28, Math.min(28, (data.x - r.data.x) / pktDt));
        }
        if (data.z != null && r.data.z != null) {
          r.netVz = Math.max(-28, Math.min(28, (data.z - r.data.z) / pktDt));
        }
        var tvx = data.vehX != null ? data.vehX : data.x;
        var tvz = data.vehZ != null ? data.vehZ : data.z;
        var pvx = r.data.vehX != null ? r.data.vehX : r.data.x;
        var pvz = r.data.vehZ != null ? r.data.vehZ : r.data.z;
        if (tvx != null && pvx != null) {
          r.netVvX = Math.max(-42, Math.min(42, (tvx - pvx) / pktDt));
        }
        if (tvz != null && pvz != null) {
          r.netVvZ = Math.max(-42, Math.min(42, (tvz - pvz) / pktDt));
        }
        r.lastNetAt = nowMs;
        Object.assign(r.data, data);
        if (data.outfit) {
          r.av.applyOutfit(data.outfit);
        }
      }
      var inGrp = !!(selfGroupId && r.data.groupId === selfGroupId);
      updateNameTag(r.tag, r.data.name, r.data.health, inGrp);
      if (r.data.driving && r.data.vehicleColor != null) {
        r.rv.bodyMat.color.setHex(r.data.vehicleColor);
      }
    }

    function removeRemote(id) {
      var r = remotes[id];
      if (!r) return;
      root.remove(r.av.g);
      root.remove(r.rv.g);
      delete remotes[id];
      if (ridingDriverId === id) {
        ridingDriverId = null;
        ridingSeat = -1;
        if (cb.onRideChanged) cb.onRideChanged(null, -1);
      }
    }

    function clearAllRemotes() {
      var ids = Object.keys(remotes);
      for (var i = 0; i < ids.length; i++) removeRemote(ids[i]);
    }

    function getWsUrl() {
      var custom = '';
      try { custom = localStorage.getItem(SERVER_URL_KEY) || ''; } catch (_e) {}
      if (custom) {
        if (/^wss?:\/\//i.test(custom)) return custom;
        return custom.replace(/^http/i, 'ws').replace(/\/+$/, '') + '/ws';
      }
      var proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return proto + '//' + window.location.host + '/ws';
    }

    function send(payload) {
      if (!ws || ws.readyState !== 1) return false;
      try {
        ws.send(JSON.stringify(payload));
        return true;
      } catch (_e) {
        return false;
      }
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
        if (cb.onStatusChange) cb.onStatusChange(getStatus());
      };

      ws.onmessage = function (ev) {
        var msg;
        try { msg = JSON.parse(ev.data); } catch (_e) { return; }
        if (!msg || !msg.type) return;

        if (msg.type === 'welcome') {
          selfId = msg.id;
          selfName = savedName || msg.name || 'Piloto';
          if (savedName) send({ type: 'player:rename', name: savedName });
          clearAllRemotes();
          var list = msg.players || [];
          for (var i = 0; i < list.length; i++) upsertRemote(list[i]);
          if (cb.onStatusChange) cb.onStatusChange(getStatus());
          if (cb.onPlayersChange) cb.onPlayersChange();
          return;
        }

        if (msg.type === 'player:joined') {
          upsertRemote(msg.player);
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
          upsertRemote(msg.player);
          return;
        }

        if (msg.type === 'player:renamed') {
          if (msg.id === selfId) {
            selfName = msg.name;
          } else if (remotes[msg.id]) {
            remotes[msg.id].data.name = msg.name;
            updateNameTag(remotes[msg.id].tag, msg.name, remotes[msg.id].data.health, !!(selfGroupId && remotes[msg.id].data.groupId === selfGroupId));
          }
          if (cb.onPlayersChange) cb.onPlayersChange();
          return;
        }

        if (msg.type === 'player:health') {
          if (remotes[msg.id]) {
            remotes[msg.id].data.health = msg.health;
            remotes[msg.id].data.dead = !!msg.dead;
            updateNameTag(remotes[msg.id].tag, remotes[msg.id].data.name, msg.health, !!(selfGroupId && remotes[msg.id].data.groupId === selfGroupId));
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
            // Refresh all nameplate borders
            Object.keys(remotes).forEach(function (rid) {
              var rm = remotes[rid];
              updateNameTag(rm.tag, rm.data.name, rm.data.health, !!(selfGroupId && rm.data.groupId === selfGroupId));
            });
          } else if (remotes[msg.id]) {
            remotes[msg.id].data.groupId = msg.groupId || null;
            updateNameTag(remotes[msg.id].tag, remotes[msg.id].data.name, remotes[msg.id].data.health, !!(selfGroupId && remotes[msg.id].data.groupId === selfGroupId));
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
            remotes[msg.targetId].data.health = msg.health;
            remotes[msg.targetId].data.dead = !!msg.dead;
            updateNameTag(remotes[msg.targetId].tag, remotes[msg.targetId].data.name, msg.health, !!(selfGroupId && remotes[msg.targetId].data.groupId === selfGroupId));
            if (cb.onRemoteHitFx) cb.onRemoteHitFx(remotes[msg.targetId], msg);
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

    function sendState(stateObj, force) {
      if (!connected) return;
      var now = performance.now();
      if (!force && now - lastSendAt < 65) return; // ~15Hz smooth sync
      lastSendAt = now;
      send(Object.assign({ type: 'player:update' }, stateObj));
    }

    function update(dt, localDriverCar) {
      var ids = Object.keys(remotes);
      var nowMs = performance.now();
      var k = 1 - Math.exp(-12.5 * Math.min(dt, 0.1));
      var refX = localDriverCar ? localDriverCar.x : (window.__camRefX || 0);
      var refZ = localDriverCar ? localDriverCar.z : (window.__camRefZ || 0);
      var shDistSq = 36 * 36;
      for (var i = 0; i < ids.length; i++) {
        var r = remotes[ids[i]];
        var d = r.data;
        if (r.actionT > 0) r.actionT = Math.max(0, r.actionT - dt);

        // Distance-based shadow LOD culling for remote vehicles/players (skipped when fast/no-shadows)
        if (!(window.__UNO_PERF && (window.__UNO_PERF.isMobile || window.__UNO_PERF.isSoftwareGl))) {
          var rdxRef = r.x - refX, rdzRef = r.z - refZ;
          var shOn = (rdxRef * rdxRef + rdzRef * rdzRef) < shDistSq;
          if (r._shOn !== shOn) {
            r._shOn = shOn;
            if (!r._shMeshes) {
              r._shMeshes = [];
              r.av.g.traverse(function (ch) { if (ch.isMesh && ch.castShadow) r._shMeshes.push(ch); });
              r.rv.g.traverse(function (ch) { if (ch.isMesh && ch.castShadow) r._shMeshes.push(ch); });
            }
            for (var sm = 0; sm < r._shMeshes.length; sm++) r._shMeshes[sm].castShadow = shOn;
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
            var sx = hostX + so.lx * cY + so.lz * sY;
            var sz = hostZ - so.lx * sY + so.lz * cY;
            r.x = sx; r.y = hostY + so.ly; r.z = sz; r.yaw = hostYaw;
            r.rv.g.visible = false;
            r.av.g.visible = true;
            r.av.ao.visible = false;
            r.av.g.position.set(r.x, r.y, r.z);
            r.av.g.rotation.y = r.yaw;
            r.av.glbGun.visible = false;
            if (r.av.glbRig) {
              var pb = r.av.glbRig.bones;
              r.av.glbRig.holder.rotation.x = 0;
              r.av.glbRig.holder.position.y = 0;
              pb.hips.position.y = 0.62;
              pb.spine.rotation.x = -0.06; pb.spine.rotation.y = 0; pb.spine.rotation.z = 0;
              pb.head.rotation.x = 0.04;
              pb.lThigh.rotation.x = -1.28; pb.rThigh.rotation.x = -1.28;
              pb.lShin.rotation.x = 1.38; pb.rShin.rotation.x = 1.38;
              pb.lArm.rotation.x = -0.62; pb.rArm.rotation.x = -0.62;
              pb.lArm.rotation.z = -1.18; pb.rArm.rotation.z = 1.18;
              pb.lFore.rotation.y = -0.65; pb.rFore.rotation.y = 0.65;
            } else {
              r.av.legs[0].rotation.x = 1.1; r.av.legs[1].rotation.x = 1.1;
              r.av.arms[0].rotation.x = 0.6; r.av.arms[1].rotation.x = 0.6;
            }
            continue;
          }
        }

        // Smooth exponential interpolation + capped velocity dead-reckoning (zero teleport stutter!)
        var lead = Math.min(0.16, Math.max(0, (nowMs - (r.lastNetAt || nowMs)) / 1000));
        var tx = d.x + (r.netVx || 0) * lead;
        var tz = d.z + (r.netVz || 0) * lead;
        var jumpDistSq = (tx - r.x) * (tx - r.x) + (tz - r.z) * (tz - r.z);
        if (jumpDistSq > 28 * 28) {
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
        var tvxP = rawVx + (r.netVvX || 0) * lead;
        var tvzP = rawVz + (r.netVvZ || 0) * lead;
        var vJumpSq = (tvxP - r.vx) * (tvxP - r.vx) + (tvzP - r.vz) * (tvzP - r.vz);
        if (vJumpSq > 28 * 28) {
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
          r.rv.g.position.set(r.vx, r.vy, r.vz);
          r.rv.g.rotation.y = r.vyaw;
          r.rv.wheelAng -= ((d.vehSpeed || 0) / 0.30) * dt;
          for (var w = 0; w < r.rv.wheels.length; w++) r.rv.wheels[w].rotation.x = r.rv.wheelAng;

          // Keep avatar name tag visible right above the car roof!
          r.av.g.visible = true;
          r.av.ao.visible = false;
          r.av.rig.rotation.x = 0;
          r.av.g.position.set(r.vx, r.vy + 0.42, r.vz);
          r.av.g.rotation.y = r.vyaw;
          r.av.gun.visible = false;
          r.av.glbGun.visible = false;
          if (r.av.glbRig) {
            var db = r.av.glbRig.bones;
            r.av.glbRig.holder.rotation.x = 0;
            r.av.glbRig.holder.position.y = 0;
            db.hips.position.y = 0.62;
            db.spine.rotation.x = -0.06; db.spine.rotation.y = 0; db.spine.rotation.z = 0;
            db.head.rotation.x = 0.04;
            db.lThigh.rotation.x = -1.28; db.rThigh.rotation.x = -1.28;
            db.lShin.rotation.x = 1.38; db.rShin.rotation.x = 1.38;
            db.lArm.rotation.x = -0.95; db.rArm.rotation.x = -0.95;
            db.lArm.rotation.z = -1.08; db.rArm.rotation.z = 1.08;
            db.lFore.rotation.y = -0.45; db.rFore.rotation.y = 0.45;
          } else {
            r.av.legs[0].rotation.x = 1.1; r.av.legs[1].rotation.x = 1.1;
            r.av.arms[0].rotation.x = 0.8; r.av.arms[1].rotation.x = 0.8;
          }
        } else {
          r.rv.g.visible = false;
          r.av.g.visible = true;
          r.av.ao.visible = true;
          r.av.g.position.set(r.x, r.y, r.z);
          r.av.g.rotation.y = r.yaw;

          if (d.dead) {
            r.fallAngle += (1.52 - r.fallAngle) * Math.min(1, dt * 10);
            r.av.gun.visible = false;
            r.av.glbGun.visible = false;
            if (r.av.glbRig) {
              r.av.glbRig.holder.rotation.x = r.fallAngle;
              r.av.glbRig.holder.position.y = r.fallAngle * 0.14;
            } else {
              r.av.rig.rotation.x = -r.fallAngle;
              r.av.rig.position.y = r.fallAngle * 0.14;
            }
            continue;
          }
          r.fallAngle *= Math.exp(-8 * dt);
          var sp = Math.abs(d.speed || 0);
          var cAmt = d.crouching ? 1 : 0;
          var runRatio = Math.min(1, Math.max(0, (sp - 2.2) / 5.5));
          if (sp > 0.3) r.phase += dt * (5.2 + Math.min(1, sp / 9) * 6.5);
          else r.phase += dt * 1.8;
          var s = Math.sin(r.phase);

          if (r.av.glbRig) {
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
      var ids = Object.keys(remotes);
      for (var i = 0; i < ids.length; i++) {
        var r = remotes[ids[i]];
        if (!r.data.driving || r.data.dead || r.data.vehicleKind === 'bike') continue;
        var d = Math.hypot(r.vx - x, r.vz - z);
        if (d < bestD) { bestD = d; best = r; }
      }
      return best;
    }

    function getNearestPlayer(x, z, maxDist) {
      var best = null, bestD = maxDist || 2.6;
      var ids = Object.keys(remotes);
      for (var i = 0; i < ids.length; i++) {
        var r = remotes[ids[i]];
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
      var ids = Object.keys(remotes);
      for (var i = 0; i < ids.length; i++) {
        var r = remotes[ids[i]];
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
      var out = [];
      var ids = Object.keys(remotes);
      for (var i = 0; i < ids.length; i++) out.push(remotes[ids[i]]);
      return out;
    }

    function getStatus() {
      return {
        connected: connected,
        onlineCount: connected ? (1 + Object.keys(remotes).length) : 1,
        selfId: selfId,
        selfName: selfName || savedName || 'Você',
        ridingDriverId: ridingDriverId,
        ridingSeat: ridingSeat,
        groupId: selfGroupId,
      };
    }

    // Start connecting immediately on load
    connect();

    return {
      connect: connect,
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
        return send({ type: 'player:shoot', weapon: weapon, x0: x0, y0: y0, z0: z0, x1: x1, y1: y1, z1: z1, targetId: targetId || null });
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
