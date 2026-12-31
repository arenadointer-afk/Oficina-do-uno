// Pooled FX System — Tire Skid Marks, Burnout Smoke, Impact Sparks, Dust Debris & Camera Shake
// Shared materials, adaptive mobile pool sizing & O(1) active-counter early-exits.
(function () {
  'use strict';

  function createEffects(scene, tex) {
    var root = new THREE.Group();
    scene.add(root);

    var perf = window.__UNO_PERF || {};
    var isFast = !!(perf.isMobile || perf.isLowMidMobile || perf.isSoftwareGl);

    // === 1. Tire Skid Marks Ring Buffer (4 shared opacity-tier materials instead of 180 clones!) ===
    var MAX_SKIDS = isFast ? 110 : 160;
    var skidGeo = new THREE.PlaneGeometry(0.24, 0.78);
    var skidTiers = [0.28, 0.44, 0.60, 0.78];
    var skidMats = [];
    for (var st = 0; st < skidTiers.length; st++) {
      skidMats.push(new THREE.MeshBasicMaterial({
        color: 0x101113,
        transparent: true,
        opacity: skidTiers[st],
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }));
    }
    var skids = [];
    var skidIdx = 0;
    for (var i = 0; i < MAX_SKIDS; i++) {
      var sm = new THREE.Mesh(skidGeo, skidMats[2]);
      sm.rotation.x = -Math.PI / 2;
      sm.visible = false;
      root.add(sm);
      skids.push(sm);
    }

    function addSkid(x, y, z, yaw, width, length, alpha) {
      var m = skids[skidIdx];
      skidIdx = (skidIdx + 1) % MAX_SKIDS;
      m.position.set(x, (y || 0) + 0.022, z);
      m.rotation.set(-Math.PI / 2, 0, yaw);
      m.scale.set((width || 0.24) / 0.24, (length || 0.78) / 0.78, 1);
      var a = Math.min(0.85, Math.max(0.18, alpha || 0.58));
      var tier = a < 0.36 ? 0 : a < 0.52 ? 1 : a < 0.69 ? 2 : 3;
      if (m.material !== skidMats[tier]) m.material = skidMats[tier];
      m.visible = true;
    }

    // === 1B. Dark Oil Leak Puddle Pool (shared material) ===
    var MAX_OILS = isFast ? 30 : 48;
    var oilGeo = new THREE.CircleGeometry(0.28, 10);
    var oilMatBase = new THREE.MeshBasicMaterial({
      color: 0x0b0a09,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -3,
    });
    var oils = [];
    var oilIdx = 0;
    for (var oi = 0; oi < MAX_OILS; oi++) {
      var om = new THREE.Mesh(oilGeo, oilMatBase);
      om.rotation.x = -Math.PI / 2;
      om.visible = false;
      root.add(om);
      oils.push(om);
    }

    function addOilDrop(x, y, z, scale) {
      var om = oils[oilIdx];
      oilIdx = (oilIdx + 1) % MAX_OILS;
      var sc = scale || (0.65 + Math.random() * 0.75);
      om.position.set(x, (y || 0) + 0.026, z);
      om.scale.set(sc * (0.85 + Math.random() * 0.35), sc * (0.85 + Math.random() * 0.35), 1);
      om.visible = true;
    }

    // === 1C. Crimson Blood Puddle Pool ===
    var MAX_BLOOD = isFast ? 20 : 36;
    var bloodGeo = new THREE.CircleGeometry(0.32, 10);
    var bloodPools = [];
    var bloodIdx = 0;
    var activeBlood = 0;
    for (var bi = 0; bi < MAX_BLOOD; bi++) {
      var bm = new THREE.Mesh(bloodGeo, new THREE.MeshBasicMaterial({
        color: bi % 2 === 0 ? 0x7f1d1d : 0x991b1b,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -4,
      }));
      bm.rotation.x = -Math.PI / 2;
      bm.visible = false;
      root.add(bm);
      bloodPools.push({ m: bm, active: false, life: 0, maxLife: 24.0, s0: 0.35, s1: 1.0 });
    }
    function spawnBloodPool(x, y, z, scale) {
      var b = bloodPools[bloodIdx];
      bloodIdx = (bloodIdx + 1) % MAX_BLOOD;
      if (!b.active) activeBlood++;
      var sc = scale || 1.0;
      b.m.position.set(x, (y || 0) + 0.032, z);
      b.m.rotation.z = Math.random() * Math.PI * 2;
      b.s0 = 0.25 * sc;
      b.s1 = (0.95 + Math.random() * 0.65) * sc;
      b.m.scale.set(b.s0, b.s0 * (0.8 + Math.random() * 0.4), 1);
      b.m.material.opacity = 0.82;
      b.m.visible = true;
      b.active = true;
      b.life = 0;
      b.maxLife = 22.0 + Math.random() * 8.0;
    }

    // === 2. Tire Smoke / Launch Dust Sprite Pool ===
    var MAX_SMOKE = isFast ? 30 : 44;
    var smokePool = [];
    var smokeIdx = 0;
    var activeSmoke = 0;
    for (var s = 0; s < MAX_SMOKE; s++) {
      var sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: tex.smokePuff,
        color: 0xd9d4cc,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }));
      sp.visible = false;
      root.add(sp);
      smokePool.push({
        sp: sp, active: false, life: 0, maxLife: 1,
        vx: 0, vy: 0, vz: 0, s0: 0.3, s1: 1.5, a0: 0.5,
      });
    }

    function spawnSmoke(x, y, z, vx, vy, vz, colorHex, s0, s1, alpha, life) {
      var p = smokePool[smokeIdx];
      smokeIdx = (smokeIdx + 1) % MAX_SMOKE;
      if (!p.active) activeSmoke++;
      p.active = true;
      p.life = 0;
      p.maxLife = life || (0.65 + Math.random() * 0.35);
      p.vx = vx; p.vy = vy; p.vz = vz;
      p.s0 = s0 || 0.32;
      p.s1 = s1 || 1.65;
      p.a0 = alpha || 0.45;
      p.sp.material.color.setHex(colorHex || 0xd6d1c8);
      p.sp.material.opacity = p.a0;
      p.sp.position.set(x, y, z);
      p.sp.scale.setScalar(p.s0);
      p.sp.visible = true;
    }

    // === 3. Metallic Impact Sparks Pool (bright additive orange/yellow bursts!) ===
    var MAX_SPARKS = isFast ? 22 : 36;
    var sparkGeo = new THREE.BoxGeometry(0.055, 0.055, 0.28);
    var sparks = [];
    var sparkIdx = 0;
    var activeSparks = 0;
    for (var k = 0; k < MAX_SPARKS; k++) {
      var mesh = new THREE.Mesh(sparkGeo, new THREE.MeshBasicMaterial({
        color: k % 2 === 0 ? 0xffd268 : 0xff7b28,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 1,
        depthWrite: false,
      }));
      mesh.visible = false;
      root.add(mesh);
      sparks.push({ m: mesh, active: false, life: 0, maxLife: 0.35, vx: 0, vy: 0, vz: 0 });
    }

    function spawnSparks(x, y, z, count, speedScale) {
      var n = Math.min(isFast ? 10 : 14, count || 8);
      var sp = speedScale || 1;
      for (var i = 0; i < n; i++) {
        var pk = sparks[sparkIdx];
        sparkIdx = (sparkIdx + 1) % MAX_SPARKS;
        if (!pk.active) activeSparks++;
        pk.active = true;
        pk.life = 0;
        pk.maxLife = 0.24 + Math.random() * 0.24;
        var a = Math.random() * Math.PI * 2;
        var hSp = (2.8 + Math.random() * 5.2) * sp;
        pk.vx = Math.cos(a) * hSp;
        pk.vz = Math.sin(a) * hSp;
        pk.vy = (2.2 + Math.random() * 4.5) * sp;
        pk.m.position.set(x, y, z);
        pk.m.material.opacity = 1.0;
        pk.m.visible = true;
      }
    }

    // === 4. Screen Shake State ===
    var shakeMag = 0;
    function addShake(amount) {
      shakeMag = Math.min(0.62, Math.max(shakeMag, amount));
    }

    function emitCrash(x, y, z, intensity) {
      var k = Math.min(1.5, Math.max(0.25, intensity || 0.6));
      spawnSparks(x, y + 0.55, z, Math.round(5 + k * 8), 0.7 + k * 0.6);
      var smokeN = isFast ? Math.round(2 + k * 2.5) : Math.round(3 + k * 4);
      for (var i = 0; i < smokeN; i++) {
        spawnSmoke(
          x + (Math.random() - 0.5) * 0.9,
          y + 0.35 + Math.random() * 0.4,
          z + (Math.random() - 0.5) * 0.9,
          (Math.random() - 0.5) * 2.4,
          0.9 + Math.random() * 1.4,
          (Math.random() - 0.5) * 2.4,
          0x9e8b76,
          0.35, 1.35 + k * 0.5, 0.48, 0.6 + Math.random() * 0.35
        );
      }
      addShake(0.14 + k * 0.28);
    }

    function emitDustBurst(x, y, z, count) {
      var n = isFast ? Math.min(4, count || 4) : (count || 5);
      for (var i = 0; i < n; i++) {
        spawnSmoke(
          x + (Math.random() - 0.5) * 0.6,
          y + 0.25,
          z + (Math.random() - 0.5) * 0.6,
          (Math.random() - 0.5) * 1.8,
          0.7 + Math.random() * 0.9,
          (Math.random() - 0.5) * 1.8,
          0xa6947f,
          0.26, 1.05, 0.42, 0.5 + Math.random() * 0.3
        );
      }
    }

    // === 5. Pooled Bullet Tracers & Muzzle Flashes ===
    var MAX_TRACERS = isFast ? 12 : 24;
    var tracerGeo = new THREE.BoxGeometry(0.036, 0.036, 1.0);
    var tracers = [];
    var tracerIdx = 0;
    var activeTracers = 0;
    for (var ti = 0; ti < MAX_TRACERS; ti++) {
      var tm = new THREE.Mesh(tracerGeo, new THREE.MeshBasicMaterial({
        color: 0xffe066, blending: THREE.AdditiveBlending, transparent: true, opacity: 1, depthWrite: false,
      }));
      tm.visible = false;
      root.add(tm);
      tracers.push({ m: tm, active: false, life: 0, maxLife: 0.09 });
    }
    var _trStart = new THREE.Vector3();
    var _trEnd = new THREE.Vector3();
    var _trMid = new THREE.Vector3();
    function spawnTracer(x0, y0, z0, x1, y1, z1, colorHex) {
      _trStart.set(x0, y0, z0);
      _trEnd.set(x1, y1, z1);
      var dist = _trStart.distanceTo(_trEnd);
      if (dist < 0.05) return;
      var t = tracers[tracerIdx];
      tracerIdx = (tracerIdx + 1) % MAX_TRACERS;
      if (!t.active) activeTracers++;
      _trMid.copy(_trStart).add(_trEnd).multiplyScalar(0.5);
      t.m.position.copy(_trMid);
      t.m.scale.set(1, 1, dist);
      t.m.lookAt(_trEnd);
      t.m.material.color.setHex(colorHex || 0xffe066);
      t.m.material.opacity = 0.95;
      t.m.visible = true;
      t.active = true;
      t.life = 0;
      t.maxLife = 0.095;
    }

    var MAX_FLASH = isFast ? 6 : 12;
    var flashGeo = new THREE.OctahedronGeometry(0.16, 0);
    var flashes = [];
    var flashIdx = 0;
    var activeFlashes = 0;
    for (var fi = 0; fi < MAX_FLASH; fi++) {
      var fm = new THREE.Mesh(flashGeo, new THREE.MeshBasicMaterial({
        color: 0xfff099, blending: THREE.AdditiveBlending, transparent: true, opacity: 1, depthWrite: false,
      }));
      fm.visible = false;
      root.add(fm);
      flashes.push({ m: fm, active: false, life: 0, maxLife: 0.06, s0: 1 });
    }
    function spawnMuzzleFlash(x, y, z, scale) {
      var f = flashes[flashIdx];
      flashIdx = (flashIdx + 1) % MAX_FLASH;
      if (!f.active) activeFlashes++;
      f.m.position.set(x, y, z);
      f.m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      f.s0 = scale || 1.0;
      f.m.scale.setScalar(f.s0);
      f.m.material.opacity = 1;
      f.m.visible = true;
      f.active = true;
      f.life = 0;
      f.maxLife = 0.065;
    }

    function emitImpact(x, y, z, colorHex, count) {
      var n = isFast ? Math.min(4, count || 4) : (count || 5);
      for (var i = 0; i < n; i++) {
        spawnSmoke(
          x + (Math.random() - 0.5) * 0.25,
          y + (Math.random() - 0.5) * 0.25,
          z + (Math.random() - 0.5) * 0.25,
          (Math.random() - 0.5) * 2.4,
          0.4 + Math.random() * 1.4,
          (Math.random() - 0.5) * 2.4,
          colorHex || 0xb91c1c,
          0.14, 0.45, 0.72, 0.28 + Math.random() * 0.16
        );
      }
    }

    function spawnBloodSpurt(x, y, z, dx, dz, count) {
      var n = isFast ? Math.min(5, count || 6) : (count || 8);
      var l = Math.hypot(dx || 0, dz || 0) || 1;
      var vxB = (dx || 0) / l, vzB = (dz || 0) / l;
      for (var i = 0; i < n; i++) {
        var col = i % 3 === 0 ? 0xdc2626 : (i % 2 === 0 ? 0x991b1b : 0x7f1d1d);
        spawnSmoke(
          x + (Math.random() - 0.5) * 0.18,
          y + (Math.random() - 0.5) * 0.20,
          z + (Math.random() - 0.5) * 0.18,
          vxB * (1.2 + Math.random() * 2.4) + (Math.random() - 0.5) * 1.6,
          0.6 + Math.random() * 1.8,
          vzB * (1.2 + Math.random() * 2.4) + (Math.random() - 0.5) * 1.6,
          col, 0.10, 0.28, 0.90, 0.34 + Math.random() * 0.22
        );
      }
    }

    function spawnFirePuff(x, y, z, scale) {
      var sc = scale || 1.0;
      var col = Math.random() < 0.35 ? 0xfef08a : (Math.random() < 0.65 ? 0xf97316 : 0xdc2626);
      spawnSmoke(
        x + (Math.random() - 0.5) * 0.32 * sc,
        y + Math.random() * 0.15,
        z + (Math.random() - 0.5) * 0.32 * sc,
        (Math.random() - 0.5) * 0.55,
        1.8 + Math.random() * 1.8,
        (Math.random() - 0.5) * 0.55,
        col, 0.32 * sc, 0.85 * sc, 0.92, 0.32 + Math.random() * 0.22
      );
    }

    function emitExplosion(x, y, z) {
      var fireN = isFast ? 8 : 12;
      var smokeN = isFast ? 7 : 10;
      for (var i = 0; i < fireN; i++) {
        spawnFirePuff(x + (Math.random() - 0.5) * 1.3, y + 0.3 + Math.random() * 0.8, z + (Math.random() - 0.5) * 1.3, 1.9 + Math.random() * 0.9);
      }
      for (var j = 0; j < smokeN; j++) {
        spawnSmoke(
          x + (Math.random() - 0.5) * 1.4,
          y + 0.5 + Math.random() * 0.8,
          z + (Math.random() - 0.5) * 1.4,
          (Math.random() - 0.5) * 2.8,
          2.6 + Math.random() * 2.8,
          (Math.random() - 0.5) * 2.8,
          0x1c1917, 0.8, 2.8, 0.85, 1.5 + Math.random() * 0.9
        );
      }
      spawnSparks(x, y + 0.6, z, 14, 1.35);
      spawnMuzzleFlash(x, y + 0.9, z, 4.8);
      addShake(0.62);
    }

    function update(dt) {
      if (activeSmoke > 0) {
        var damp = Math.exp(-1.8 * dt);
        for (var i = 0; i < smokePool.length; i++) {
          var p = smokePool[i];
          if (!p.active) continue;
          p.life += dt;
          if (p.life >= p.maxLife) {
            p.active = false;
            p.sp.visible = false;
            activeSmoke--;
            continue;
          }
          var t = p.life / p.maxLife;
          p.sp.position.x += p.vx * dt;
          p.sp.position.y += p.vy * dt;
          p.sp.position.z += p.vz * dt;
          p.vx *= damp;
          p.vz *= damp;
          p.sp.scale.setScalar(p.s0 + (p.s1 - p.s0) * t);
          p.sp.material.opacity = (1 - t) * p.a0;
        }
      }

      if (activeSparks > 0) {
        for (var k = 0; k < sparks.length; k++) {
          var pk = sparks[k];
          if (!pk.active) continue;
          pk.life += dt;
          if (pk.life >= pk.maxLife) {
            pk.active = false;
            pk.m.visible = false;
            activeSparks--;
            continue;
          }
          pk.vy -= 14.5 * dt;
          pk.m.position.x += pk.vx * dt;
          pk.m.position.y += pk.vy * dt;
          pk.m.position.z += pk.vz * dt;
          if (pk.m.position.y < 0.04) {
            pk.m.position.y = 0.04;
            pk.vy *= -0.35;
            pk.vx *= 0.6; pk.vz *= 0.6;
          }
          pk.m.lookAt(pk.m.position.x + pk.vx, pk.m.position.y + pk.vy, pk.m.position.z + pk.vz);
          pk.m.material.opacity = 1 - (pk.life / pk.maxLife);
        }
      }

      if (activeTracers > 0) {
        for (var ti = 0; ti < tracers.length; ti++) {
          var tr = tracers[ti];
          if (!tr.active) continue;
          tr.life += dt;
          if (tr.life >= tr.maxLife) {
            tr.active = false;
            tr.m.visible = false;
            activeTracers--;
            continue;
          }
          tr.m.material.opacity = (1 - tr.life / tr.maxLife) * 0.92;
        }
      }

      if (activeFlashes > 0) {
        for (var fi = 0; fi < flashes.length; fi++) {
          var fl = flashes[fi];
          if (!fl.active) continue;
          fl.life += dt;
          if (fl.life >= fl.maxLife) {
            fl.active = false;
            fl.m.visible = false;
            activeFlashes--;
            continue;
          }
          var ft = fl.life / fl.maxLife;
          fl.m.scale.setScalar(fl.s0 * (1 + ft * 0.75));
          fl.m.material.opacity = 1 - ft;
        }
      }

      if (activeBlood > 0) {
        for (var bi2 = 0; bi2 < bloodPools.length; bi2++) {
          var bp = bloodPools[bi2];
          if (!bp.active) continue;
          bp.life += dt;
          if (bp.life >= bp.maxLife) {
            bp.active = false;
            bp.m.visible = false;
            activeBlood--;
            continue;
          }
          var bt = bp.life / bp.maxLife;
          var curS = bp.s0 + (bp.s1 - bp.s0) * Math.min(1, bp.life / 1.8);
          bp.m.scale.set(curS, curS * 0.92, 1);
          bp.m.material.opacity = bt > 0.72 ? (1 - (bt - 0.72) / 0.28) * 0.82 : 0.82;
        }
      }

      if (shakeMag > 0) {
        shakeMag *= Math.exp(-10.5 * dt);
        if (shakeMag < 0.005) shakeMag = 0;
      }
    }

    return {
      addSkid: addSkid,
      addOilDrop: addOilDrop,
      spawnBloodPool: spawnBloodPool,
      spawnBloodSpurt: spawnBloodSpurt,
      spawnFirePuff: spawnFirePuff,
      emitExplosion: emitExplosion,
      spawnSmoke: spawnSmoke,
      spawnSparks: spawnSparks,
      emitCrash: emitCrash,
      emitDustBurst: emitDustBurst,
      spawnTracer: spawnTracer,
      spawnMuzzleFlash: spawnMuzzleFlash,
      emitImpact: emitImpact,
      addShake: addShake,
      getShake: function () { return shakeMag; },
      update: update,
    };
  }

  window.createEffects = createEffects;
})();
