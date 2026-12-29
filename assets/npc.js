(function (global) {
  'use strict';

  function createAttendant(scene, opts) {
    opts = opts || {};
    const shirtHex = opts.shirtColor || 0x164488;
    const stripeHex = opts.stripeColor || 0xf4c414;
    const skinHex = opts.skinColor || 0xc89672;
    const hairHex = opts.hairColor || 0x221a14;
    const isMechanic = !!opts.mechanic;

    const root = new THREE.Group();
    root.position.set(opts.x || 0, opts.y || 0, opts.z || 0);
    scene.add(root);

    const mat = (col, rough, metal) => new THREE.MeshStandardMaterial({
      color: col,
      roughness: rough !== undefined ? rough : 0.72,
      metalness: metal || 0
    });

    const skinMat = mat(skinHex, 0.65);
    const shirtMat = mat(shirtHex, 0.78);
    const stripeMat = mat(stripeHex, 0.55);
    const pantsMat = mat(isMechanic ? 0x2a2e36 : 0x1d2638, 0.86);
    const bootMat = mat(0x18181a, 0.55, 0.12);
    const hairMat = mat(hairHex, 0.88);
    const reflMat = mat(0xdce65a, 0.35, 0.15);
    const beltMat = mat(0x1c1814, 0.6);
    const metalMat = mat(0xcfd5dc, 0.25, 0.85);
    const hoseMat = mat(0x141518, 0.88, 0.05);

    const add = (geo, m, x, y, z, parent) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      (parent || root).add(o);
      return o;
    };

    // Soft grounded shadow under feet
    const footShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.32, 16),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.34, depthWrite: false })
    );
    footShadow.rotation.x = -Math.PI / 2;
    footShadow.position.y = 0.012;
    root.add(footShadow);

    // === LEGS (hip pivots) ===
    const makeLeg = side => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.105, 0.88, 0);
      root.add(hip);
      add(new THREE.CylinderGeometry(0.088, 0.072, 0.42, 10), pantsMat, 0, -0.21, 0, hip);
      const knee = new THREE.Group();
      knee.position.set(0, -0.42, 0);
      hip.add(knee);
      add(new THREE.CylinderGeometry(0.07, 0.055, 0.4, 10), pantsMat, 0, -0.2, 0, knee);
      // Boot
      add(new THREE.BoxGeometry(0.11, 0.075, 0.22), bootMat, 0, -0.42, 0.045, knee);
      add(new THREE.BoxGeometry(0.1, 0.06, 0.11), bootMat, 0, -0.39, -0.01, knee);
      return { hip, knee };
    };
    const legL = makeLeg(-1);
    const legR = makeLeg(1);

    // === PELVIS & TORSO ===
    const torso = new THREE.Group();
    torso.position.set(0, 0.89, 0);
    root.add(torso);

    add(new THREE.BoxGeometry(0.34, 0.12, 0.21), pantsMat, 0, 0.04, 0, torso);
    // Belt + chrome buckle
    add(new THREE.BoxGeometry(0.355, 0.045, 0.225), beltMat, 0, 0.1, 0, torso);
    add(new THREE.BoxGeometry(0.07, 0.048, 0.02), metalMat, 0, 0.1, 0.115, torso);

    // Chest / Uniform Polo Shirt
    add(new THREE.BoxGeometry(0.38, 0.48, 0.22), shirtMat, 0, 0.35, 0, torso);
    // Reflective / yellow horizontal uniform band (classic Brazilian frentista!)
    add(new THREE.BoxGeometry(0.388, 0.055, 0.228), stripeMat, 0, 0.4, 0, torso);
    add(new THREE.BoxGeometry(0.388, 0.022, 0.228), reflMat, 0, 0.24, 0, torso);
    // Shirt collar & small chest patch
    add(new THREE.CylinderGeometry(0.095, 0.11, 0.06, 12), stripeMat, 0, 0.59, 0, torso);
    add(new THREE.BoxGeometry(0.08, 0.045, 0.015), mat(0xffffff, 0.6), 0.11, 0.47, 0.115, torso);

    // === HEAD & CAP ===
    const head = new THREE.Group();
    head.position.set(0, 0.63, 0);
    torso.add(head);

    add(new THREE.CylinderGeometry(0.062, 0.068, 0.09, 10), skinMat, 0, 0.03, 0, head);
    // Cranium + subtle jaw
    const skull = add(new THREE.SphereGeometry(0.115, 14, 12), skinMat, 0, 0.17, 0, head);
    skull.scale.set(0.92, 1.08, 0.96);
    // Nose & ears
    add(new THREE.BoxGeometry(0.028, 0.042, 0.036), skinMat, 0, 0.165, 0.11, head);
    add(new THREE.SphereGeometry(0.026, 8, 6), skinMat, -0.105, 0.17, -0.01, head);
    add(new THREE.SphereGeometry(0.026, 8, 6), skinMat, 0.105, 0.17, -0.01, head);
    // Eyes & eyebrows
    const eyeMat = mat(0x181512, 0.2);
    add(new THREE.SphereGeometry(0.013, 6, 6), eyeMat, -0.038, 0.19, 0.098, head);
    add(new THREE.SphereGeometry(0.013, 6, 6), eyeMat, 0.038, 0.19, 0.098, head);
    add(new THREE.BoxGeometry(0.034, 0.008, 0.012), hairMat, -0.038, 0.212, 0.098, head);
    add(new THREE.BoxGeometry(0.034, 0.008, 0.012), hairMat, 0.038, 0.212, 0.098, head);
    // Short back/side hair
    add(new THREE.SphereGeometry(0.116, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat, 0, 0.195, -0.012, head);
    // Uniform cap + visor
    add(new THREE.CylinderGeometry(0.118, 0.116, 0.075, 14), shirtMat, 0, 0.255, 0, head);
    add(new THREE.BoxGeometry(0.18, 0.014, 0.12), stripeMat, 0, 0.228, 0.115, head).rotation.x = 0.12;

    // === ARMS (shoulder + elbow pivots) ===
    const makeArm = side => {
      const sh = new THREE.Group();
      sh.position.set(side * 0.24, 0.52, 0);
      torso.add(sh);
      add(new THREE.CylinderGeometry(0.056, 0.05, 0.18, 9), shirtMat, 0, -0.07, 0, sh);
      const el = new THREE.Group();
      el.position.set(0, -0.22, 0);
      sh.add(el);
      add(new THREE.CylinderGeometry(0.044, 0.038, 0.26, 9), skinMat, 0, -0.12, 0, el);
      add(new THREE.SphereGeometry(0.042, 8, 6), skinMat, 0, -0.27, 0, el);
      return { sh, el };
    };
    const armL = makeArm(-1);
    const armR = makeArm(1);

    // Held Fuel Nozzle prop (visible only while fueling!)
    const nozzle = new THREE.Group();
    nozzle.position.set(0, -0.28, 0.06);
    nozzle.visible = false;
    add(new THREE.BoxGeometry(0.05, 0.11, 0.16), mat(0xc81e1e, 0.4, 0.2), 0, 0, 0.02, nozzle);
    const spout = add(new THREE.CylinderGeometry(0.012, 0.016, 0.19, 8), metalMat, 0, 0.02, 0.16, nozzle);
    spout.rotation.x = Math.PI / 2;
    armR.el.add(nozzle);

    // Held Oil Bottle prop (visible during ramp oil change!)
    const oilCan = new THREE.Group();
    oilCan.position.set(0, -0.29, 0.05);
    oilCan.visible = false;
    add(new THREE.BoxGeometry(0.09, 0.16, 0.06), mat(0xedc218, 0.4), 0, 0, 0, oilCan);
    add(new THREE.CylinderGeometry(0.018, 0.018, 0.06, 8), mat(0xcc1f1f, 0.4), 0.015, 0.1, 0, oilCan);
    armR.el.add(oilCan);

    // Held Wrench prop
    const wrench = new THREE.Group();
    wrench.position.set(0, -0.28, 0.07);
    wrench.visible = false;
    add(new THREE.BoxGeometry(0.02, 0.015, 0.22), metalMat, 0, 0, 0.05, wrench);
    armR.el.add(wrench);

    // Dynamic rubber hose from fuel pump to nozzle!
    const hosePts = new Float32Array(13 * 3);
    const hoseGeo = new THREE.BufferGeometry();
    hoseGeo.setAttribute('position', new THREE.BufferAttribute(hosePts, 3));
    const hoseLine = new THREE.Line(hoseGeo, new THREE.LineBasicMaterial({ color: 0x111214 }));
    hoseLine.visible = false;
    hoseLine.frustumCulled = false;
    scene.add(hoseLine);
    // Thicker segmented hose tube for visibility (8 cylinders reused!)
    const hoseSegs = [];
    const segGeo = new THREE.CylinderGeometry(0.019, 0.019, 1, 6);
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Mesh(segGeo, hoseMat);
      s.visible = false;
      s.frustumCulled = false;
      scene.add(s);
      hoseSegs.push(s);
    }

    const home = { x: opts.x || 0, y: opts.y || 0, z: opts.z || 0, yaw: opts.yaw || 0 };
    const state = {
      mode: 'idle', // idle | walk | typePump | fuelCar | serviceEngine | wave
      tx: home.x,
      tz: home.z,
      ty: home.y,
      faceX: home.x,
      faceZ: home.z + 1,
      phase: Math.random() * 6,
      hoseOrigin: null,
      hoseTarget: null,
      onArrive: null
    };

    const _vA = new THREE.Vector3();
    const _vB = new THREE.Vector3();
    const _vM = new THREE.Vector3();
    const _vD = new THREE.Vector3();
    const _up = new THREE.Vector3(0, 1, 0);
    const _quat = new THREE.Quaternion();

    function setHoseVisible(vis) {
      hoseLine.visible = false;
      hoseSegs.forEach(s => { s.visible = vis; });
    }

    function updateHose() {
      if (!state.hoseOrigin || !state.hoseTarget) {
        setHoseVisible(false);
        return;
      }
      const p0 = state.hoseOrigin;
      const p2 = state.hoseTarget;
      const sag = Math.min(1.05, Math.max(0.35, Math.hypot(p2.x - p0.x, p2.z - p0.z) * 0.28));
      const N = hoseSegs.length;
      for (let i = 0; i < N; i++) {
        const t0 = i / N;
        const t1 = (i + 1) / N;
        const evalPt = (t, out) => {
          out.x = p0.x + (p2.x - p0.x) * t;
          out.z = p0.z + (p2.z - p0.z) * t;
          out.y = p0.y + (p2.y - p0.y) * t - Math.sin(t * Math.PI) * sag;
        };
        evalPt(t0, _vA);
        evalPt(t1, _vB);
        _vM.addVectors(_vA, _vB).multiplyScalar(0.5);
        _vD.subVectors(_vB, _vA);
        const len = Math.max(0.01, _vD.length());
        _quat.setFromUnitVectors(_up, _vD.normalize());
        const seg = hoseSegs[i];
        seg.position.copy(_vM);
        seg.quaternion.copy(_quat);
        seg.scale.set(1, len * 1.06, 1);
        seg.visible = true;
      }
    }

    function update(dt) {
      state.phase += dt;
      let walking = false;

      if (state.mode === 'walk') {
        const dx = state.tx - root.position.x;
        const dz = state.tz - root.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.14) {
          walking = true;
          const spd = 1.65;
          const step = Math.min(dist, spd * dt);
          root.position.x += (dx / dist) * step;
          root.position.z += (dz / dist) * step;
          root.position.y = THREE.MathUtils.damp(root.position.y, state.ty, 8, dt);
          const targetYaw = Math.atan2(dx, dz);
          let diff = targetYaw - root.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          root.rotation.y += diff * Math.min(1, dt * 8);
        } else {
          root.position.x = state.tx;
          root.position.z = state.tz;
          root.position.y = state.ty;
          const cb = state.onArrive;
          state.onArrive = null;
          if (cb) cb();
          else state.mode = 'idle';
        }
      } else {
        // Face target smoothly
        const fdx = state.faceX - root.position.x;
        const fdz = state.faceZ - root.position.z;
        if (Math.hypot(fdx, fdz) > 0.05) {
          const targetYaw = Math.atan2(fdx, fdz);
          let diff = targetYaw - root.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          root.rotation.y += diff * Math.min(1, dt * 7);
        }
      }

      // Reset props
      nozzle.visible = state.mode === 'fuelCar';
      oilCan.visible = state.mode === 'serviceEngine' && state.prop === 'oil';
      wrench.visible = state.mode === 'serviceEngine' && state.prop !== 'oil';

      // Limb kinematics
      const t = state.phase;
      if (walking) {
        const s = Math.sin(t * 7.2);
        legL.hip.rotation.x = s * 0.52;
        legR.hip.rotation.x = -s * 0.52;
        legL.knee.rotation.x = Math.max(0, -s * 0.45);
        legR.knee.rotation.x = Math.max(0, s * 0.45);
        armL.sh.rotation.x = -s * 0.42;
        armR.sh.rotation.x = s * 0.42;
        armL.el.rotation.x = -0.25;
        armR.el.rotation.x = -0.25;
        torso.rotation.x = 0.06;
      } else if (state.mode === 'typePump') {
        legL.hip.rotation.x = legR.hip.rotation.x = 0;
        legL.knee.rotation.x = legR.knee.rotation.x = 0;
        torso.rotation.x = THREE.MathUtils.damp(torso.rotation.x, 0.08, 8, dt);
        armL.sh.rotation.x = -0.2;
        armR.sh.rotation.x = THREE.MathUtils.damp(armR.sh.rotation.x, -1.05 + Math.sin(t * 14) * 0.08, 12, dt);
        armR.el.rotation.x = -0.65 + Math.cos(t * 12) * 0.1;
      } else if (state.mode === 'fuelCar') {
        legL.hip.rotation.x = legR.hip.rotation.x = 0;
        legL.knee.rotation.x = legR.knee.rotation.x = 0;
        torso.rotation.x = THREE.MathUtils.damp(torso.rotation.x, 0.16, 8, dt);
        armR.sh.rotation.x = THREE.MathUtils.damp(armR.sh.rotation.x, -0.95, 8, dt);
        armR.el.rotation.x = THREE.MathUtils.damp(armR.el.rotation.x, -0.25, 8, dt);
        armL.sh.rotation.x = THREE.MathUtils.damp(armL.sh.rotation.x, -0.45, 8, dt);
      } else if (state.mode === 'serviceEngine') {
        legL.hip.rotation.x = legR.hip.rotation.x = 0.12;
        legL.knee.rotation.x = legR.knee.rotation.x = -0.18;
        torso.rotation.x = THREE.MathUtils.damp(torso.rotation.x, 0.42, 8, dt);
        armR.sh.rotation.x = -0.95 + Math.sin(t * 7) * 0.18;
        armR.el.rotation.x = -0.45 + Math.cos(t * 7) * 0.15;
        armL.sh.rotation.x = -0.82 - Math.sin(t * 6) * 0.12;
        armL.el.rotation.x = -0.4;
      } else if (state.mode === 'wave') {
        legL.hip.rotation.x = legR.hip.rotation.x = 0;
        legL.knee.rotation.x = legR.knee.rotation.x = 0;
        torso.rotation.x = 0;
        armR.sh.rotation.x = -2.3;
        armR.sh.rotation.z = Math.sin(t * 10) * 0.35 - 0.35;
        armR.el.rotation.x = -0.45;
      } else {
        // Gentle idle breathing
        legL.hip.rotation.x = legR.hip.rotation.x = 0;
        legL.knee.rotation.x = legR.knee.rotation.x = 0;
        torso.rotation.x = Math.sin(t * 1.8) * 0.02;
        armL.sh.rotation.x = THREE.MathUtils.damp(armL.sh.rotation.x, 0, 6, dt);
        armR.sh.rotation.x = THREE.MathUtils.damp(armR.sh.rotation.x, 0, 6, dt);
        armR.sh.rotation.z = THREE.MathUtils.damp(armR.sh.rotation.z, 0, 6, dt);
        armL.el.rotation.x = THREE.MathUtils.damp(armL.el.rotation.x, -0.12, 6, dt);
        armR.el.rotation.x = THREE.MathUtils.damp(armR.el.rotation.x, -0.12, 6, dt);
      }

      if (state.hoseOrigin && state.hoseTarget) updateHose();
    }

    function walkTo(tx, tz, ty, faceX, faceZ, onArrive) {
      state.mode = 'walk';
      state.tx = tx;
      state.tz = tz;
      state.ty = ty !== undefined ? ty : home.y;
      state.faceX = faceX !== undefined ? faceX : tx;
      state.faceZ = faceZ !== undefined ? faceZ : tz;
      state.onArrive = onArrive || null;
    }

    function setTask(mode, faceX, faceZ, prop) {
      state.mode = mode;
      state.prop = prop || null;
      if (faceX !== undefined) state.faceX = faceX;
      if (faceZ !== undefined) state.faceZ = faceZ;
    }

    function setHose(origin, target) {
      state.hoseOrigin = origin;
      state.hoseTarget = target;
      if (!origin || !target) setHoseVisible(false);
    }

    function goHome() {
      setHose(null, null);
      walkTo(home.x, home.z, home.y, home.x + Math.sin(home.yaw), home.z + Math.cos(home.yaw), () => {
        state.mode = 'idle';
        state.faceX = home.x + Math.sin(home.yaw);
        state.faceZ = home.z + Math.cos(home.yaw);
      });
    }

    return { root, state, home, walkTo, setTask, setHose, goHome, update };
  }

  global.createAttendant = createAttendant;
})(window);
