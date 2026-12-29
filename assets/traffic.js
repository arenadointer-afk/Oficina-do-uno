// Living Brazilian Neighborhood NPCs & Traffic System — Full GTA Interactivity
// Features: Carros, Motos, Bicicletas, Pessoas & Crianças
// - Hit NPC -> knocked down flat onto ground with dust + thud, recovers after ~7s
// - Hit cyclist/moto -> rider knocked off & falls flat, bike falls on its side on the road!
// - Press E near ANY car, moto, or bicycle (moving OR fallen) -> pull rider/driver out and ride/drive it!
(function () {
  'use strict';

  function createTrafficSystem(scene, tex) {
    var root = new THREE.Group();
    scene.add(root);

    var vehicles = []; // cars, motos, bikes
    var peds = [];     // adults & kids (plus temporarily ejected drivers/riders!)

    var darkMat = new THREE.MeshStandardMaterial({ color: 0x191b1e, roughness: 0.90 });
    var glassMat = new THREE.MeshStandardMaterial({ color: 0x182530, roughness: 0.14, metalness: 0.35 });
    var chromeMat = new THREE.MeshStandardMaterial({ color: 0xcbd1d8, roughness: 0.25, metalness: 0.85 });
    var headMat = new THREE.MeshBasicMaterial({ color: 0xffe8b0 });
    var tailMat = new THREE.MeshBasicMaterial({ color: 0xe02828 });
    var skinPalette = [0xc8926e, 0x8f5b3a, 0xe0b494, 0x6b4027, 0xb87d56];
    var shirtPalette = [0xd64545, 0x2e6fb8, 0xe6b41e, 0x2f855a, 0xe8edf2, 0x7a3e8c, 0xd96b27, 0x258796];
    var pantsPalette = [0x1f2d42, 0x2c2f34, 0x5c4738, 0x3b4e3c, 0x1f2937];
    var carColors = [0xdbe0e6, 0x8e969e, 0x243b5a, 0x8f2222, 0x2b503c, 0xdba81c, 0x30343a];

    var aoGeo = new THREE.PlaneGeometry(1, 1);
    var aoMat = new THREE.MeshBasicMaterial({
      map: tex.contactShadow, transparent: true, opacity: 0.58, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1,
    });

    function addAo(parent, sx, sz) {
      var m = new THREE.Mesh(aoGeo, aoMat);
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.025;
      m.scale.set(sx, sz, 1);
      parent.add(m);
    }

    function pick(arr) {
      return arr[Math.floor(Math.random() * arr.length)];
    }

    // === 1. Traffic Car Builder ===
    function makeTrafficCar(color, isPickup) {
      var g = new THREE.Group();
      addAo(g, 2.25, 4.4);
      var paint = new THREE.MeshStandardMaterial({ color: color, roughness: 0.34, metalness: 0.42 });

      var body = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.54, 3.85), paint);
      body.position.y = 0.58; body.castShadow = true; body.receiveShadow = true; g.add(body);

      var cabLen = isPickup ? 1.35 : 2.05;
      var cabZ = isPickup ? -0.35 : 0.18;
      var cab = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.56, cabLen), paint);
      cab.position.set(0, 1.12, cabZ); cab.castShadow = true; g.add(cab);

      var win = new THREE.Mesh(new THREE.BoxGeometry(1.50, 0.38, cabLen - 0.16), glassMat);
      win.position.set(0, 1.13, cabZ); g.add(win);
      var fWin = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.38, cabLen + 0.03), glassMat);
      fWin.position.set(0, 1.13, cabZ); g.add(fWin);

      var fb = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.18, 0.14), darkMat);
      fb.position.set(0, 0.36, -1.94); g.add(fb);
      var rb = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.18, 0.14), darkMat);
      rb.position.set(0, 0.36, 1.94); g.add(rb);

      for (var sx = -1; sx <= 1; sx += 2) {
        var hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.05), headMat);
        hl.position.set(sx * 0.54, 0.62, -1.94); g.add(hl);
        var tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.05), tailMat);
        tl.position.set(sx * 0.54, 0.64, 1.94); g.add(tl);
      }

      var wheels = [];
      var wGeo = new THREE.CylinderGeometry(0.30, 0.30, 0.20, 12);
      var rimGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.215, 8);
      var coords = [[-0.78, -1.22], [0.78, -1.22], [-0.78, 1.22], [0.78, 1.22]];
      for (var i = 0; i < coords.length; i++) {
        var wg = new THREE.Group();
        wg.position.set(coords[i][0], 0.30, coords[i][1]);
        var t = new THREE.Mesh(wGeo, darkMat); t.rotation.z = Math.PI / 2; wg.add(t);
        var r = new THREE.Mesh(rimGeo, chromeMat); r.rotation.z = Math.PI / 2; wg.add(r);
        g.add(wg); wheels.push(wg);
      }
      root.add(g);
      return { g: g, bikeBody: g, wheels: wheels, riderGroup: null, radius: 1.55 };
    }

    // === 2. Motorcycle + Detachable Helmeted Rider ===
    function makeMoto(color) {
      var g = new THREE.Group();
      addAo(g, 0.85, 2.2);
      var bikeBody = new THREE.Group();
      g.add(bikeBody);

      var bodyMat = new THREE.MeshStandardMaterial({ color: color, roughness: 0.35, metalness: 0.5 });
      var jacket = new THREE.MeshStandardMaterial({ color: pick([0x1f2428, 0x7c2020, 0x243b5a]), roughness: 0.78 });
      var helmet = new THREE.MeshStandardMaterial({ color: pick([0xe6e8ea, 0x1a1c1f, 0xd63636, 0x2455a4]), roughness: 0.25, metalness: 0.3 });

      var frame = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 1.38), bodyMat);
      frame.position.set(0, 0.62, 0); frame.castShadow = true; bikeBody.add(frame);
      var tank = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.50), bodyMat);
      tank.position.set(0, 0.82, -0.18); bikeBody.add(tank);
      var bar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.05, 0.05), chromeMat);
      bar.position.set(0, 0.96, -0.48); bikeBody.add(bar);
      var hl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.06), headMat);
      hl.position.set(0, 0.86, -0.72); bikeBody.add(hl);
      var tl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.05), tailMat);
      tl.position.set(0, 0.72, 0.74); bikeBody.add(tl);

      var wheels = [];
      var wGeo = new THREE.CylinderGeometry(0.29, 0.29, 0.11, 12);
      for (var wz = -0.64; wz <= 0.64; wz += 1.28) {
        var wg = new THREE.Group();
        wg.position.set(0, 0.29, wz);
        var t = new THREE.Mesh(wGeo, darkMat); t.rotation.z = Math.PI / 2; wg.add(t);
        bikeBody.add(wg); wheels.push(wg);
      }

      var riderGroup = new THREE.Group();
      var torso = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.50, 0.22), jacket);
      torso.position.set(0, 1.12, 0.14); torso.rotation.x = -0.24; torso.castShadow = true; riderGroup.add(torso);
      var head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), helmet);
      head.position.set(0, 1.48, 0.04); head.castShadow = true; riderGroup.add(head);
      for (var s = -1; s <= 1; s += 2) {
        var arm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.44, 0.09), jacket);
        arm.position.set(s * 0.21, 1.09, -0.18); arm.rotation.x = 1.12; riderGroup.add(arm);
        var leg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.44, 0.11), darkMat);
        leg.position.set(s * 0.18, 0.68, 0.02); leg.rotation.x = 0.65; riderGroup.add(leg);
      }
      bikeBody.add(riderGroup);
      root.add(g);
      return { g: g, bikeBody: bikeBody, wheels: wheels, riderGroup: riderGroup, radius: 0.78 };
    }

    // === 3. Bicycle + Detachable Pedaling Cyclist ===
    function makeBicycle(color) {
      var g = new THREE.Group();
      addAo(g, 0.72, 1.85);
      var bikeBody = new THREE.Group();
      g.add(bikeBody);

      var frameMat = new THREE.MeshStandardMaterial({ color: color, roughness: 0.4, metalness: 0.45 });
      var shirt = new THREE.MeshStandardMaterial({ color: pick(shirtPalette), roughness: 0.8 });
      var pants = new THREE.MeshStandardMaterial({ color: pick(pantsPalette), roughness: 0.88 });
      var skin = new THREE.MeshStandardMaterial({ color: pick(skinPalette), roughness: 0.65 });

      var topTube = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.92), frameMat);
      topTube.position.set(0, 0.76, 0); bikeBody.add(topTube);
      var seatTube = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.50, 0.06), frameMat);
      seatTube.position.set(0, 0.62, 0.22); bikeBody.add(seatTube);
      var bar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.04, 0.04), chromeMat);
      bar.position.set(0, 0.94, -0.44); bikeBody.add(bar);

      var wheels = [];
      var tGeo = new THREE.TorusGeometry(0.30, 0.032, 6, 14);
      for (var wz = -0.54; wz <= 0.54; wz += 1.08) {
        var wg = new THREE.Group();
        wg.position.set(0, 0.30, wz);
        var t = new THREE.Mesh(tGeo, darkMat); t.rotation.y = Math.PI / 2; wg.add(t);
        var spoke = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.58, 0.02), chromeMat);
        wg.add(spoke);
        bikeBody.add(wg); wheels.push(wg);
      }

      var riderGroup = new THREE.Group();
      var torso = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.46, 0.19), shirt);
      torso.position.set(0, 1.15, 0.14); torso.rotation.x = 0.28; torso.castShadow = true; riderGroup.add(torso);
      var head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), skin);
      head.position.set(0, 1.48, 0.03); riderGroup.add(head);

      var legs = [];
      for (var s = -1; s <= 1; s += 2) {
        var lp = new THREE.Group();
        lp.position.set(s * 0.11, 0.88, 0.22);
        var leg = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.52, 0.095), pants);
        leg.position.y = -0.24; lp.add(leg);
        riderGroup.add(lp); legs.push(lp);
      }
      bikeBody.add(riderGroup);
      root.add(g);
      return { g: g, bikeBody: bikeBody, wheels: wheels, legs: legs, riderGroup: riderGroup, radius: 0.62 };
    }

    // === 4. Pedestrian (Adult or Child) ===
    function makePedestrian(isChild) {
      var g = new THREE.Group();
      var sc = isChild ? 0.68 : (0.94 + Math.random() * 0.12);
      addAo(g, 0.9 * sc, 0.9 * sc);
      var rig = new THREE.Group();
      rig.scale.setScalar(sc);
      g.add(rig);

      var skin = new THREE.MeshStandardMaterial({ color: pick(skinPalette), roughness: 0.68 });
      var shirt = new THREE.MeshStandardMaterial({ color: pick(isChild ? [0xef4444, 0xf59e0b, 0x3b82f6, 0x22c55e, 0xec4899] : shirtPalette), roughness: 0.85 });
      var pants = new THREE.MeshStandardMaterial({ color: pick(pantsPalette), roughness: 0.9 });
      var hair = new THREE.MeshStandardMaterial({ color: pick([0x1c1512, 0x3d281a, 0x5c3e26, 0x0f0e0d]), roughness: 0.92 });

      var chest = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.48, 0.22), shirt);
      chest.position.y = 1.18; chest.castShadow = true; rig.add(chest);
      var head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 8), skin);
      head.position.y = 1.58; head.castShadow = true; rig.add(head);
      var hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.142, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.56), hair);
      hairCap.position.y = 1.60; rig.add(hairCap);

      var arms = [], legs = [];
      for (var s = -1; s <= 1; s += 2) {
        var ap = new THREE.Group(); ap.position.set(s * 0.23, 1.38, 0);
        var am = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.48, 0.10), shirt);
        am.position.y = -0.22; ap.add(am); rig.add(ap); arms.push(ap);

        var lp = new THREE.Group(); lp.position.set(s * 0.10, 0.92, 0);
        var lm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.86, 0.13), pants);
        lm.position.y = -0.43; lm.castShadow = true; lp.add(lm); rig.add(lp); legs.push(lp);
      }
      root.add(g);
      return { g: g, rig: rig, arms: arms, legs: legs, isChild: isChild, radius: isChild ? 0.30 : 0.38 };
    }

    function spawnFallenPed(x, z, vx, vz, yaw, isChild, fx, sound) {
      // Reuse a temp fallen ped slot (cap pool growth cleanly at 28 peds!)
      var target;
      if (peds.length < 24) {
        var built = makePedestrian(isChild);
        target = {
          g: built.g, rig: built.rig, arms: built.arms, legs: built.legs,
          isChild: isChild, radius: built.radius,
          speed: isChild ? 2.2 : 1.35, phase: 0,
          x: x, z: z, dir: 1, yaw: yaw || 0,
          fallen: true, fallTimer: 7.5, vx: vx, vz: vz, fallAngle: 0,
          temp: true,
        };
        peds.push(target);
      } else {
        target = peds[0];
        target.x = x; target.z = z; target.yaw = yaw || 0;
        target.fallen = true; target.fallTimer = 7.5; target.vx = vx; target.vz = vz;
      }
      if (fx) fx.emitDustBurst(x, 0.1, z, 6);
      if (sound && sound.playPedHit) sound.playPedHit();
      return target;
    }

    // === 4B. Gas Station Attendant (Frentista NPC) ===
    var attendants = {}; // stationId -> attendant object
    function makeAttendant(station) {
      var g = new THREE.Group();
      addAo(g, 0.95, 0.95);
      var rig = new THREE.Group();
      g.add(rig);

      var skin = new THREE.MeshStandardMaterial({ color: 0xc28e6b, roughness: 0.65 });
      var shirt = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.78 }); // Posto Sol blue uniform
      var stripe = new THREE.MeshBasicMaterial({ color: 0xf5b922 });
      var pants = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.88 });
      var capMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.72 });

      var chest = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.50, 0.23), shirt);
      chest.position.y = 1.18; chest.castShadow = true; rig.add(chest);
      var band = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.08, 0.24), stripe);
      band.position.y = 1.16; rig.add(band);
      var head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 8), skin);
      head.position.y = 1.58; head.castShadow = true; rig.add(head);
      var cap = new THREE.Mesh(new THREE.SphereGeometry(0.142, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.54), capMat);
      cap.position.y = 1.60; rig.add(cap);
      var visor = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.11), capMat);
      visor.position.set(0, 1.60, -0.14); rig.add(visor);

      var arms = [], legs = [];
      for (var s = -1; s <= 1; s += 2) {
        var ap = new THREE.Group(); ap.position.set(s * 0.24, 1.38, 0);
        var am = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.48, 0.105), shirt);
        am.position.y = -0.22; ap.add(am); rig.add(ap); arms.push(ap);

        var lp = new THREE.Group(); lp.position.set(s * 0.105, 0.92, 0);
        var lm = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.86, 0.135), pants);
        lm.position.y = -0.43; lm.castShadow = true; lp.add(lm); rig.add(lp); legs.push(lp);
      }
      // Small fuel nozzle / tool held in right hand when servicing
      var prop = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.24), new THREE.MeshStandardMaterial({ color: 0xe63946, roughness: 0.45 }));
      prop.position.set(0, -0.44, -0.12);
      prop.visible = false;
      arms[1].add(prop);

      root.add(g);
      return {
        id: station.id,
        g: g, rig: rig, arms: arms, legs: legs, prop: prop,
        homeX: station.x, homeZ: station.z + 1.15,
        x: station.x, z: station.z + 1.15, yaw: 0,
        phase: 0,
        mode: 'idle', // idle | toTarget | working | returnHome
        targetX: station.x, targetZ: station.z + 1.15,
        lookX: station.x, lookZ: station.z,
        timer: 0,
        serviceKind: null,
        onComplete: null,
      };
    }

    function syncAttendants(stations) {
      if (!stations) return;
      var activeIds = {};
      for (var i = 0; i < stations.length; i++) {
        var st = stations[i];
        activeIds[st.id] = true;
        if (!attendants[st.id]) {
          attendants[st.id] = makeAttendant(st);
        }
      }
      var ids = Object.keys(attendants);
      for (var k = 0; k < ids.length; k++) {
        if (!activeIds[ids[k]]) {
          root.remove(attendants[ids[k]].g);
          delete attendants[ids[k]];
        }
      }
    }

    function requestAttendantService(vx, vz, serviceKind, onComplete) {
      var best = null, bestD = 16;
      var ids = Object.keys(attendants);
      for (var i = 0; i < ids.length; i++) {
        var a = attendants[ids[i]];
        var d = Math.hypot(a.homeX - vx, a.homeZ - vz);
        if (d < bestD) { bestD = d; best = a; }
      }
      if (!best) {
        if (onComplete) onComplete();
        return false;
      }
      // Position attendant slightly beside the vehicle (never inside it!)
      var dx = best.homeX - vx, dz = best.homeZ - vz;
      var dist = Math.hypot(dx, dz) || 1;
      best.targetX = vx + (dx / dist) * 1.45;
      best.targetZ = vz + (dz / dist) * 1.45;
      best.lookX = vx; best.lookZ = vz;
      best.mode = 'toTarget';
      best.serviceKind = serviceKind;
      best.timer = serviceKind === 'fuel' ? 1.85 : 1.55;
      best.onComplete = onComplete;
      best.prop.material.color.setHex(serviceKind === 'oil' ? 0xf59e0b : serviceKind === 'air' ? 0x38bdf8 : 0xdc2626);
      best.prop.visible = true;
      return true;
    }

    function placeOnLane(v, refX, refZ, focusYaw, focusSpeed, initial) {
      v.fallen = false;
      v.fallAngle = 0;
      v.hasRider = v.kind !== 'car';
      v.hasDriver = v.kind === 'car';
      v.parked = false;
      v.playerDriven = false;
      if (v.riderGroup) v.riderGroup.visible = true;
      v.bikeBody.rotation.z = 0;
      v.bikeBody.position.y = 0;

      // Bias spawn far ahead into sunset fog when moving fast (prevents jarring pop-in!)
      var fYaw = focusYaw || 0;
      var fSp = Math.abs(focusSpeed || 0);
      var fwdX = -Math.sin(fYaw), fwdZ = -Math.cos(fYaw);
      var minSafe = initial ? 22 : (fSp > 6 ? 76 : 64);
      var farBias = initial ? 0 : (fSp > 6 ? 88 : 68);
      var bestX = refX + fwdX * 86, bestZ = refZ + fwdZ * 86, bestAxis = 'x', bestDir = 1, bestYaw = -Math.PI / 2;

      for (var tries = 0; tries < 10; tries++) {
        var anchorX = refX + fwdX * farBias * (initial ? 0 : 0.72);
        var anchorZ = refZ + fwdZ * farBias * (initial ? 0 : 0.72);
        var axis = Math.random() < 0.55 ? 'x' : 'z';
        var dir = Math.random() < 0.5 ? 1 : -1;
        var tx, tz, ty;
        if (axis === 'x') {
          var m = Math.round((anchorZ - 2) / 32) + Math.floor((Math.random() - 0.5) * 2.4);
          var rz = 2 + m * 32;
          var laneOffset = v.kind === 'bike' ? 5.6 : 3.4;
          tx = anchorX + (Math.random() - 0.5) * (initial ? 110 : 120);
          tz = rz + (dir > 0 ? laneOffset : -laneOffset);
          ty = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        } else {
          var k = Math.round((anchorX + 22) / 64);
          var rx = -22 + k * 64;
          var laneOffsetZ = v.kind === 'bike' ? 5.6 : 3.4;
          tx = rx + (dir > 0 ? -laneOffsetZ : laneOffsetZ);
          tz = anchorZ + (Math.random() - 0.5) * (initial ? 110 : 120);
          ty = dir > 0 ? Math.PI : 0;
        }
        if (Math.hypot(tx - refX, tz - refZ) >= minSafe) {
          bestX = tx; bestZ = tz; bestAxis = axis; bestDir = dir; bestYaw = ty;
          break;
        }
        bestX = tx; bestZ = tz; bestAxis = axis; bestDir = dir; bestYaw = ty;
      }

      v.x = bestX; v.z = bestZ; v.axis = bestAxis; v.dir = bestDir; v.yaw = bestYaw;
      v.curSpeed = v.baseSpeed;
    }

    function spawnVehicles() {
      var specs = [
        { kind: 'car', speed: 8.5, pickup: false },
        { kind: 'car', speed: 9.8, pickup: true },
        { kind: 'car', speed: 7.8, pickup: false },
        { kind: 'car', speed: 10.4, pickup: false },
        { kind: 'car', speed: 8.2, pickup: true },
        { kind: 'moto', speed: 11.2 },
        { kind: 'moto', speed: 12.0 },
        { kind: 'moto', speed: 10.5 },
        { kind: 'bike', speed: 4.1 },
        { kind: 'bike', speed: 4.3 },
        { kind: 'bike', speed: 3.8 },
        { kind: 'bike', speed: 4.5 },
      ];
      for (var i = 0; i < specs.length; i++) {
        var sp = specs[i];
        var built = sp.kind === 'car'
          ? makeTrafficCar(carColors[i % carColors.length], sp.pickup)
          : sp.kind === 'moto'
            ? makeMoto(pick([0xb91c1c, 0x1d4ed8, 0x1f2937, 0xd97706]))
            : makeBicycle(pick([0x16a34a, 0x2563eb, 0xdc2626, 0xf59e0b]));
        var v = {
          kind: sp.kind,
          g: built.g,
          bikeBody: built.bikeBody,
          wheels: built.wheels,
          legs: built.legs || null,
          riderGroup: built.riderGroup || null,
          radius: built.radius,
          baseSpeed: sp.speed,
          curSpeed: sp.speed,
          wheelAng: 0,
          phase: Math.random() * 6,
          x: 0, z: 0, yaw: 0, axis: 'x', dir: 1,
          hasRider: sp.kind !== 'car',
          hasDriver: sp.kind === 'car',
          fallen: false,
          fallAngle: 0,
          parked: false,
          playerDriven: false,
          // Service vitals per vehicle type (moto = fuel+oil+psi, car = fuel+oil+psi, bike = psi only!)
          fuel: sp.kind === 'moto' ? 8.5 : (sp.kind === 'car' ? 28 : 0),
          maxFuel: sp.kind === 'moto' ? 14 : (sp.kind === 'car' ? 45 : 0),
          oil: sp.kind === 'bike' ? 0 : 64,
          psi: sp.kind === 'bike' ? 28 : 24,
          maxPsi: sp.kind === 'bike' ? 45 : (sp.kind === 'moto' ? 32 : 30),
        };
        placeOnLane(v, 0, -2, 0, 0, true);
        vehicles.push(v);
      }
    }

    function placePedOnSidewalk(p, refX, refZ, focusYaw, focusSpeed, initial) {
      p.fallen = false; p.fallTimer = 0; p.fallAngle = 0; p.vx = 0; p.vz = 0;
      p.rig.rotation.x = 0; p.rig.position.y = 0;
      var fYaw = focusYaw || 0;
      var fSp = Math.abs(focusSpeed || 0);
      var fwdX = -Math.sin(fYaw), fwdZ = -Math.cos(fYaw);
      var anchorX = refX + (initial ? 0 : fwdX * (fSp > 5 ? 62 : 46));
      var anchorZ = refZ + (initial ? 0 : fwdZ * (fSp > 5 ? 62 : 46));
      var minSafe = initial ? 8 : 50;
      for (var tries = 0; tries < 8; tries++) {
        var m = Math.round((anchorZ - 2) / 32) + Math.floor((Math.random() - 0.5) * 2.2);
        var side = Math.random() < 0.5 ? 8.3 : -8.3;
        var tz = 2 + m * 32 + side + (Math.random() - 0.5) * 1.1;
        var tx = anchorX + (Math.random() - 0.5) * (initial ? 78 : 88);
        if (Math.abs(tx) < 9.5 && tz > -22 && tz < -7) tx += (tx >= 0 ? 12 : -12);
        p.x = tx; p.z = tz;
        if (Math.hypot(tx - refX, tz - refZ) >= minSafe) break;
      }
      p.dir = Math.random() < 0.5 ? 1 : -1;
      p.yaw = p.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
    }

    function spawnPeds() {
      var totalAdults = 9;
      var totalKids = 6;
      for (var i = 0; i < totalAdults + totalKids; i++) {
        var isChild = i >= totalAdults;
        var built = makePedestrian(isChild);
        var p = {
          g: built.g, rig: built.rig, arms: built.arms, legs: built.legs,
          isChild: isChild, radius: built.radius,
          speed: isChild ? (2.1 + Math.random() * 1.1) : (1.15 + Math.random() * 0.55),
          phase: Math.random() * 6,
          x: 0, z: 0, dir: 1, yaw: 0,
          fallen: false, fallTimer: 0, fallAngle: 0, vx: 0, vz: 0,
        };
        placePedOnSidewalk(p, 4, 2, 0, 0, true);
        peds.push(p);
      }
    }

    spawnVehicles();
    spawnPeds();

    function knockDownPed(pd, pushX, pushZ, fx, sound) {
      if (pd.fallen) return;
      pd.fallen = true;
      pd.fallTimer = 7.5;
      pd.vx = pushX;
      pd.vz = pushZ;
      if (fx) fx.emitDustBurst(pd.x, 0.2, pd.z, 5);
      if (sound && sound.playPedHit) sound.playPedHit();
    }

    function knockDownTwoWheeler(v, hitX, hitZ, speed, fx, sound) {
      if (v.fallen) return;
      v.fallen = true;
      v.parked = true;
      v.curSpeed = 0;
      var dx = v.x - hitX, dz = v.z - hitZ;
      var d = Math.hypot(dx, dz) || 1;
      var nx = dx / d, nz = dz / d;
      if (v.hasRider) {
        v.hasRider = false;
        if (v.riderGroup) v.riderGroup.visible = false;
        spawnFallenPed(
          v.x + nx * 1.0, v.z + nz * 1.0,
          nx * Math.max(3.5, speed * 0.55), nz * Math.max(3.5, speed * 0.55),
          v.yaw, false, fx, sound
        );
      }
      if (fx) fx.emitCrash(v.x, 0.2, v.z, 0.55);
      if (sound && sound.playBikeCrash) sound.playBikeCrash();
    }

    function update(dt, focusX, focusZ, focusYaw, focusSpeed, playerPos, mechState, world, fx, sound) {
      if (world && world.getGasStations) syncAttendants(world.getGasStations());

      // Update uniformed gas station attendants (frentistas)
      var attIds = Object.keys(attendants);
      for (var ai = 0; ai < attIds.length; ai++) {
        var a = attendants[attIds[ai]];
        var distToTgt = Math.hypot(a.targetX - a.x, a.targetZ - a.z);
        if (a.mode === 'toTarget' || a.mode === 'returnHome') {
          var tx = a.mode === 'toTarget' ? a.targetX : a.homeX;
          var tz = a.mode === 'toTarget' ? a.targetZ : a.homeZ;
          var dxA = tx - a.x, dzA = tz - a.z;
          var dA = Math.hypot(dxA, dzA);
          if (dA > 0.25) {
            var sp = 2.6;
            a.x += (dxA / dA) * Math.min(dA, sp * dt);
            a.z += (dzA / dA) * Math.min(dA, sp * dt);
            a.yaw = Math.atan2(-dxA, -dzA);
            a.phase += dt * 7.5;
            var swA = Math.sin(a.phase) * 0.45;
            a.legs[0].rotation.x = swA; a.legs[1].rotation.x = -swA;
            a.arms[0].rotation.x = -swA * 0.7; a.arms[1].rotation.x = a.mode === 'toTarget' ? 0.55 : swA * 0.7;
          } else {
            if (a.mode === 'toTarget') {
              a.mode = 'working';
              a.yaw = Math.atan2(-(a.lookX - a.x), -(a.lookZ - a.z));
            } else {
              a.mode = 'idle';
              a.yaw = 0;
              a.prop.visible = false;
              a.legs[0].rotation.x = 0; a.legs[1].rotation.x = 0;
              a.arms[0].rotation.x = 0; a.arms[1].rotation.x = 0;
            }
          }
        } else if (a.mode === 'working') {
          a.timer -= dt;
          a.phase += dt * 8.0;
          a.legs[0].rotation.x *= 0.85; a.legs[1].rotation.x *= 0.85;
          a.arms[1].rotation.x = 0.95 + Math.sin(a.phase) * 0.28;
          a.arms[0].rotation.x = 0.55 - Math.sin(a.phase * 0.8) * 0.14;
          if (a.timer <= 0) {
            var cb = a.onComplete;
            a.onComplete = null;
            if (cb) cb();
            a.mode = 'returnHome';
            a.targetX = a.homeX; a.targetZ = a.homeZ;
          }
        } else {
          a.phase += dt * 1.4;
          a.arms[0].rotation.x = Math.sin(a.phase) * 0.04;
          a.arms[1].rotation.x = -Math.sin(a.phase) * 0.04;
        }
        a.g.position.set(a.x, world.groundY(a.x, a.z), a.z);
        a.g.rotation.y = a.yaw;
        void distToTgt;
      }

      for (var i = 0; i < vehicles.length; i++) {
        var v = vehicles[i];
        if (v.playerDriven) continue; // Controlled directly by player in game.js!

        // Animate falling bike/moto tipping flat onto its side!
        if (v.fallen) {
          v.fallAngle += (1.42 - v.fallAngle) * Math.min(1, dt * 8);
          v.bikeBody.rotation.z = v.fallAngle;
          v.bikeBody.position.y = v.fallAngle * 0.14;
        } else {
          v.fallAngle += (0 - v.fallAngle) * Math.min(1, dt * 10);
          v.bikeBody.rotation.z = v.fallAngle;
          v.bikeBody.position.y = 0;
        }

        // Generous recycle radius beyond sunset fog so vehicles glide out of haze instead of popping!
        if (!v.parked && !v.fallen && (Math.abs(v.x - focusX) > 122 || Math.abs(v.z - focusZ) > 122)) {
          placeOnLane(v, focusX, focusZ, focusYaw, focusSpeed, false);
        }
        if (v.parked && (Math.abs(v.x - focusX) > 145 || Math.abs(v.z - focusZ) > 145)) {
          placeOnLane(v, focusX, focusZ, focusYaw, focusSpeed, false);
        }

        if (!v.parked && !v.fallen) {
          var blocked = false;
          var fxv = v.axis === 'x' ? v.dir : 0;
          var fzv = v.axis === 'z' ? v.dir : 0;
          var dxU = playerPos.x - v.x, dzU = playerPos.z - v.z;
          var fwdU = dxU * fxv + dzU * fzv;
          var latU = Math.abs(dxU * fzv - dzU * fxv);
          if (fwdU > 0 && fwdU < (v.kind === 'car' ? 9.5 : 6.0) && latU < 2.6) blocked = true;

          if (!blocked && mechState.visible) {
            var dxM = mechState.x - v.x, dzM = mechState.z - v.z;
            var fwdM = dxM * fxv + dzM * fzv;
            var latM = Math.abs(dxM * fzv - dzM * fxv);
            if (fwdM > 0 && fwdM < 7.0 && latM < 2.2) blocked = true;
          }

          if (!blocked) {
            for (var j = 0; j < vehicles.length; j++) {
              if (i === j) continue;
              var o = vehicles[j];
              var dxO = o.x - v.x, dzO = o.z - v.z;
              var fwdO = dxO * fxv + dzO * fzv;
              var latO = Math.abs(dxO * fzv - dzO * fxv);
              if (fwdO > 0 && fwdO < 8.5 && latO < 2.0) { blocked = true; break; }
            }
          }

          var tgtSp = blocked ? 0 : v.baseSpeed;
          v.curSpeed += (tgtSp - v.curSpeed) * Math.min(1, dt * (blocked ? 5.5 : 2.2));
          v.x += fxv * v.curSpeed * dt;
          v.z += fzv * v.curSpeed * dt;
          v.wheelAng -= (v.curSpeed / 0.30) * dt;

          for (var wi = 0; wi < v.wheels.length; wi++) {
            v.wheels[wi].rotation.x = v.wheelAng;
          }
          if (v.legs && v.curSpeed > 0.2) {
            v.phase += dt * v.curSpeed * 2.1;
            v.legs[0].rotation.x = Math.sin(v.phase) * 0.65;
            v.legs[1].rotation.x = -Math.sin(v.phase) * 0.65;
          }
        }

        v.g.position.set(v.x, world.groundY(v.x, v.z), v.z);
        v.g.rotation.y = v.yaw;
      }

      // Update pedestrians & fallen NPCs
      for (var p = 0; p < peds.length; p++) {
        var pd = peds[p];
        if (!pd.fallen && (Math.abs(pd.x - focusX) > 96 || Math.abs(pd.z - focusZ) > 96)) {
          placePedOnSidewalk(pd, focusX, focusZ, focusYaw, focusSpeed, false);
        }

        if (pd.fallen) {
          pd.fallTimer -= dt;
          pd.x += pd.vx * dt;
          pd.z += pd.vz * dt;
          pd.vx *= Math.exp(-5.5 * dt);
          pd.vz *= Math.exp(-5.5 * dt);
          pd.fallAngle += (1.52 - pd.fallAngle) * Math.min(1, dt * 10);
          pd.rig.rotation.x = -pd.fallAngle;
          pd.rig.position.y = pd.fallAngle * 0.14;
          pd.g.position.set(pd.x, world.groundY(pd.x, pd.z), pd.z);
          pd.g.rotation.y = pd.yaw;
          if (pd.fallTimer <= 0) {
            pd.fallen = false;
            pd.rig.rotation.x = 0;
            pd.rig.position.y = 0;
          }
          continue;
        }

        pd.fallAngle *= Math.exp(-8 * dt);
        pd.rig.rotation.x = -pd.fallAngle;
        pd.rig.position.y = 0;

        var nx = pd.x + pd.dir * pd.speed * dt;
        if (Math.hypot(nx - playerPos.x, pd.z - playerPos.z) < 2.5) {
          pd.dir *= -1;
          pd.yaw = pd.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        } else {
          pd.x = nx;
        }

        pd.phase += dt * (pd.isChild ? 8.2 : 5.4);
        var sw = Math.sin(pd.phase) * (pd.isChild ? 0.62 : 0.44);
        pd.legs[0].rotation.x = sw;
        pd.legs[1].rotation.x = -sw;
        pd.arms[0].rotation.x = -sw * 0.8;
        pd.arms[1].rotation.x = sw * 0.8;

        var py = world.groundY(pd.x, pd.z);
        pd.g.position.set(pd.x, py + Math.abs(Math.sin(pd.phase)) * (pd.isChild ? 0.04 : 0.02), pd.z);
        pd.g.rotation.y = pd.yaw;
      }
      void fx; void sound;
    }

    function collideAll(x, z, r) {
      var rx = x, rz = z, hit = false;
      for (var i = 0; i < vehicles.length; i++) {
        var v = vehicles[i];
        if (v.playerDriven) continue;
        var minD = r + (v.fallen ? v.radius * 0.5 : v.radius);
        var dx = rx - v.x, dz = rz - v.z;
        var d2 = dx * dx + dz * dz;
        if (d2 < minD * minD) {
          hit = true;
          var d = d2 > 1e-6 ? Math.sqrt(d2) : 0.01;
          rx += (dx / d) * (minD - d);
          rz += (dz / d) * (minD - d);
        }
      }
      for (var j = 0; j < peds.length; j++) {
        var pd = peds[j];
        if (pd.fallen) continue;
        var minP = r + pd.radius;
        var dxP = rx - pd.x, dzP = rz - pd.z;
        var d2P = dxP * dxP + dzP * dzP;
        if (d2P < minP * minP) {
          hit = true;
          var dP = d2P > 1e-6 ? Math.sqrt(d2P) : 0.01;
          rx += (dxP / dP) * (minP - dP);
          rz += (dzP / dP) * (minP - dP);
        }
      }
      return { x: rx, z: rz, hit: hit };
    }

    // Impact solver for driven vehicles (Uno-S OR hijacked car/bike/moto!)
    function collideVehicles(x, z, r, speed, excludeV, fx, sound) {
      var rx = x, rz = z, hit = false, hardHit = false;
      var absSp = Math.abs(speed || 0);
      for (var i = 0; i < vehicles.length; i++) {
        var v = vehicles[i];
        if (v === excludeV || v.playerDriven) continue;
        var minD = r + v.radius * (v.fallen ? 0.45 : 0.88);
        var dx = rx - v.x, dz = rz - v.z;
        var d2 = dx * dx + dz * dz;
        if (d2 < minD * minD) {
          var d = d2 > 1e-6 ? Math.sqrt(d2) : 0.01;
          var nx = dx / d, nz = dz / d;
          if ((v.kind === 'bike' || v.kind === 'moto') && absSp > 1.8 && !v.fallen) {
            knockDownTwoWheeler(v, rx, rz, absSp, fx, sound);
            hit = true;
          } else {
            hit = true;
            hardHit = v.kind === 'car';
            var pen = minD - d;
            rx += nx * pen * 0.82;
            rz += nz * pen * 0.82;
            v.curSpeed = 0;
            v.x -= nx * pen * 0.18;
            v.z -= nz * pen * 0.18;
          }
        }
      }
      // Check NPC knockdowns!
      for (var j = 0; j < peds.length; j++) {
        var pd = peds[j];
        if (pd.fallen) continue;
        var dxP = pd.x - rx, dzP = pd.z - rz;
        var d2P = dxP * dxP + dzP * dzP;
        var minP = r + pd.radius + 0.18;
        if (d2P < minP * minP) {
          var dP = d2P > 1e-6 ? Math.sqrt(d2P) : 0.01;
          var px = dxP / dP, pz = dzP / dP;
          if (absSp > 1.6) {
            knockDownPed(pd, px * Math.max(4.0, absSp * 0.72), pz * Math.max(4.0, absSp * 0.72), fx, sound);
          } else {
            pd.x = rx + px * minP;
            pd.z = rz + pz * minP;
          }
        }
      }
      return { x: rx, z: rz, hit: hit, hardHit: hardHit };
    }

    function findNearestRideable(x, z, maxDist) {
      var best = null, bestD = maxDist || 3.9;
      for (var i = 0; i < vehicles.length; i++) {
        var v = vehicles[i];
        var d = Math.hypot(v.x - x, v.z - z);
        if (d < bestD) { bestD = d; best = v; }
      }
      return best;
    }

    function hijackVehicle(v, fx, sound) {
      if (!v) return null;
      // Pull driver/rider out onto the road & knock them down!
      if (v.hasRider || v.hasDriver) {
        var sideX = Math.cos(v.yaw) * -1.45;
        var sideZ = -Math.sin(v.yaw) * -1.45;
        spawnFallenPed(
          v.x + sideX, v.z + sideZ,
          sideX * 2.2, sideZ * 2.2,
          v.yaw + Math.PI / 2, false, fx, sound
        );
      }
      v.hasRider = false;
      v.hasDriver = false;
      v.fallen = false;
      v.fallAngle = 0;
      v.bikeBody.rotation.z = 0;
      v.bikeBody.position.y = 0;
      v.parked = true;
      v.playerDriven = true;
      if (v.riderGroup) v.riderGroup.visible = false;
      return v;
    }

    function releaseVehicle(v) {
      if (!v) return;
      v.playerDriven = false;
      v.parked = true;
      v.curSpeed = 0;
    }

    return {
      update: update,
      collideAll: collideAll,
      collideVehicles: collideVehicles,
      findNearestRideable: findNearestRideable,
      hijackVehicle: hijackVehicle,
      releaseVehicle: releaseVehicle,
      requestAttendantService: requestAttendantService,
      getVehicles: function () { return vehicles; },
      getCounts: function () { return { vehicles: vehicles.length, peds: peds.length, attendants: Object.keys(attendants).length }; },
    };
  }

  window.createTrafficSystem = createTrafficSystem;
})();
