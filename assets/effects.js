// Pooled FX System — Tire Skid Marks, Burnout Smoke, Impact Sparks, Dust Debris & Camera Shake
// Zero per-frame allocation (ring-buffered pools) for silky smooth FPS on mobile & desktop!
(function () {
  'use strict';

  function createEffects(scene, tex) {
    var root = new THREE.Group();
    scene.add(root);

    // === 1. Tire Skid Marks Ring Buffer (180 dark rubber quads flush on asphalt) ===
    var MAX_SKIDS = 180;
    var skidGeo = new THREE.PlaneGeometry(0.24, 0.78);
    var skidMatBase = new THREE.MeshBasicMaterial({
      color: 0x101113,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    var skids = [];
    var skidIdx = 0;
    for (var i = 0; i < MAX_SKIDS; i++) {
      var sm = new THREE.Mesh(skidGeo, skidMatBase.clone());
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
      m.material.opacity = Math.min(0.85, Math.max(0.18, alpha || 0.58));
      m.visible = true;
    }

    // === 1B. Dark Oil Leak Puddle Pool (48 flat glossy quads flush on road) ===
    var MAX_OILS = 48;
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

    // === 2. Tire Smoke / Launch Dust Sprite Pool ===
    var MAX_SMOKE = 48;
    var smokePool = [];
    var smokeIdx = 0;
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
    var MAX_SPARKS = 40;
    var sparkGeo = new THREE.BoxGeometry(0.055, 0.055, 0.28);
    var sparkMatA = new THREE.MeshBasicMaterial({ color: 0xffd268, blending: THREE.AdditiveBlending, transparent: true, opacity: 1 });
    var sparkMatB = new THREE.MeshBasicMaterial({ color: 0xff7b28, blending: THREE.AdditiveBlending, transparent: true, opacity: 1 });
    var sparks = [];
    var sparkIdx = 0;
    for (var k = 0; k < MAX_SPARKS; k++) {
      var mesh = new THREE.Mesh(sparkGeo, k % 2 === 0 ? sparkMatA.clone() : sparkMatB.clone());
      mesh.visible = false;
      root.add(mesh);
      sparks.push({ m: mesh, active: false, life: 0, maxLife: 0.35, vx: 0, vy: 0, vz: 0 });
    }

    function spawnSparks(x, y, z, count, speedScale) {
      var n = Math.min(14, count || 8);
      var sp = speedScale || 1;
      for (var i = 0; i < n; i++) {
        var pk = sparks[sparkIdx];
        sparkIdx = (sparkIdx + 1) % MAX_SPARKS;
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
      spawnSparks(x, y + 0.55, z, Math.round(5 + k * 9), 0.7 + k * 0.6);
      for (var i = 0; i < Math.round(3 + k * 4); i++) {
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
      var n = count || 5;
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

    function update(dt) {
      // Smoke update
      for (var i = 0; i < smokePool.length; i++) {
        var p = smokePool[i];
        if (!p.active) continue;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          p.sp.visible = false;
          continue;
        }
        var t = p.life / p.maxLife;
        p.sp.position.x += p.vx * dt;
        p.sp.position.y += p.vy * dt;
        p.sp.position.z += p.vz * dt;
        p.vx *= Math.exp(-1.8 * dt);
        p.vz *= Math.exp(-1.8 * dt);
        p.sp.scale.setScalar(p.s0 + (p.s1 - p.s0) * t);
        p.sp.material.opacity = (1 - t) * p.a0;
      }

      // Sparks update (gravity + orientation along velocity)
      for (var k = 0; k < sparks.length; k++) {
        var pk = sparks[k];
        if (!pk.active) continue;
        pk.life += dt;
        if (pk.life >= pk.maxLife) {
          pk.active = false;
          pk.m.visible = false;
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

      shakeMag *= Math.exp(-10.5 * dt);
      if (shakeMag < 0.005) shakeMag = 0;
    }

    return {
      addSkid: addSkid,
      addOilDrop: addOilDrop,
      spawnSmoke: spawnSmoke,
      spawnSparks: spawnSparks,
      emitCrash: emitCrash,
      emitDustBurst: emitDustBurst,
      addShake: addShake,
      getShake: function () { return shakeMag; },
      update: update,
    };
  }

  window.createEffects = createEffects;
})();
