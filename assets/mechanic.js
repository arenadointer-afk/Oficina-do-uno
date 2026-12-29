// Articulated 3rd-Person Mechanic Character with Procedural Walk/Run Cycle & Contact AO
(function () {
  'use strict';

  function createMechanic(scene, tex) {
    var root = new THREE.Group();
    root.position.set(-4.5, 0, -2.5);

    // Soft radial contact shadow beneath boots
    var ao = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 1.1),
      new THREE.MeshBasicMaterial({
        map: tex.contactShadow,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = 0.025;
    root.add(ao);

    var rig = new THREE.Group();
    root.add(rig);

    var overallMat = new THREE.MeshStandardMaterial({ color: 0x20354f, roughness: 0.85, metalness: 0.04 });
    var shirtMat = new THREE.MeshStandardMaterial({ color: 0x5c646d, roughness: 0.88, metalness: 0.0 });
    var skinMat = new THREE.MeshStandardMaterial({ color: 0xc28e6b, roughness: 0.62, metalness: 0.0 });
    var bootMat = new THREE.MeshStandardMaterial({ color: 0x1b1917, roughness: 0.52, metalness: 0.06 });
    var beltMat = new THREE.MeshStandardMaterial({ color: 0x3b281c, roughness: 0.72, metalness: 0.1 });
    var capMat = new THREE.MeshStandardMaterial({ color: 0x7c1c22, roughness: 0.75, metalness: 0.05 });
    var gloveMat = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.78 });

    var body = new THREE.Group();
    body.position.y = 0.90;
    rig.add(body);

    var hips = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.18, 0.22), overallMat);
    hips.castShadow = true;
    body.add(hips);

    var belt = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.055, 0.24), beltMat);
    belt.position.y = 0.06;
    body.add(belt);

    var chest = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.48, 0.23), overallMat);
    chest.position.y = 0.30;
    chest.castShadow = true;
    body.add(chest);

    var tee = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.16, 0.24), shirtMat);
    tee.position.y = 0.44;
    body.add(tee);

    // Subtle yellow stripe on workshop overalls back
    var stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.05, 0.015),
      new THREE.MeshBasicMaterial({ color: 0xf2b705 })
    );
    stripe.position.set(0, 0.36, 0.12);
    body.add(stripe);

    // Head + mechanic cap (faces -Z)
    var headPiv = new THREE.Group();
    headPiv.position.y = 0.56;
    body.add(headPiv);

    var neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.068, 0.09, 8), skinMat);
    neck.position.y = 0.04;
    headPiv.add(neck);

    var head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), skinMat);
    head.scale.set(0.92, 1.04, 0.96);
    head.position.y = 0.18;
    head.castShadow = true;
    headPiv.add(head);

    var capDome = new THREE.Mesh(new THREE.SphereGeometry(0.136, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.54), capMat);
    capDome.position.y = 0.20;
    headPiv.add(capDome);

    var visor = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.022, 0.11), capMat);
    visor.position.set(0, 0.21, -0.14);
    visor.rotation.x = 0.12;
    headPiv.add(visor);

    function makeArm(side) {
      var sh = new THREE.Group();
      sh.position.set(side * 0.24, 0.46, 0);
      body.add(sh);
      var up = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.28, 0.105), shirtMat);
      up.position.y = -0.12;
      up.castShadow = true;
      sh.add(up);
      var el = new THREE.Group();
      el.position.y = -0.26;
      sh.add(el);
      var lo = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.26, 0.092), skinMat);
      lo.position.y = -0.11;
      el.add(lo);
      var hand = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.085, 0.085), gloveMat);
      hand.position.y = -0.25;
      el.add(hand);
      return { sh: sh, el: el };
    }

    function makeLeg(side) {
      var hip = new THREE.Group();
      hip.position.set(side * 0.105, 0.84, 0);
      rig.add(hip);
      var thigh = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.38, 0.145), overallMat);
      thigh.position.y = -0.19;
      thigh.castShadow = true;
      hip.add(thigh);
      var knee = new THREE.Group();
      knee.position.y = -0.38;
      hip.add(knee);
      var shin = new THREE.Mesh(new THREE.BoxGeometry(0.122, 0.36, 0.132), overallMat);
      shin.position.y = -0.18;
      shin.castShadow = true;
      knee.add(shin);
      var boot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.10, 0.22), bootMat);
      boot.position.set(0, -0.40, -0.04);
      boot.castShadow = true;
      knee.add(boot);
      return { hip: hip, knee: knee };
    }

    var la = makeArm(-1), ra = makeArm(1);
    var ll = makeLeg(-1), rl = makeLeg(1);
    scene.add(root);

    var st = { x: -4.5, y: 0, z: -2.5, yaw: 0.25, speed: 0, phase: 0, lastHalf: 0, visible: true };

    return {
      root: root,
      state: st,
      setVisible: function (v) { st.visible = v; root.visible = v; },
      update: function (dt, mx, mz, running, world, sound, uno, traffic) {
        if (!st.visible) return;
        var len = Math.hypot(mx, mz);
        var maxSp = running ? 7.6 : 4.2;
        if (len > 0.01) {
          mx /= len; mz /= len;
          st.speed += (maxSp * Math.min(1, len) - st.speed) * Math.min(1, dt * 11);
          var ty = Math.atan2(-mx, -mz);
          var diff = ((ty - st.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
          if (diff < -Math.PI) diff += Math.PI * 2;
          st.yaw += diff * Math.min(1, dt * 12);
        } else {
          st.speed *= Math.exp(-14 * dt);
        }

        var nx = st.x + (-Math.sin(st.yaw) * st.speed * dt);
        var nz = st.z + (-Math.cos(st.yaw) * st.speed * dt);
        if (len > 0.01) {
          nx = st.x + mx * st.speed * dt;
          nz = st.z + mz * st.speed * dt;
        }
        // Multi-pass solid collision: World -> Fiat Uno-S OBB -> Traffic/NPCs -> World safety clamp
        var col = world.collide(nx, nz, 0.42);
        if (uno && uno.collideCircle) {
          var uc = uno.collideCircle(col.x, col.z, 0.42);
          if (uc.hit) { col.x = uc.x; col.z = uc.z; }
        }
        if (traffic && traffic.collideAll) {
          var tc = traffic.collideAll(col.x, col.z, 0.42);
          if (tc.hit) { col.x = tc.x; col.z = tc.z; }
        }
        col = world.collide(col.x, col.z, 0.42);
        st.x = col.x;
        st.z = col.z;
        st.y = world.groundY(st.x, st.z);

        // Animate stride
        if (st.speed > 0.25) {
          st.phase += dt * (4.8 + (st.speed / 7.6) * 6.5);
          var half = Math.floor(st.phase / Math.PI);
          if (half !== st.lastHalf) { st.lastHalf = half; sound.playStep(); }
          var s = Math.sin(st.phase), amp = 0.25 + (st.speed / 7.6) * 0.52;
          ll.hip.rotation.x = s * amp;
          rl.hip.rotation.x = -s * amp;
          ll.knee.rotation.x = Math.min(0, -Math.cos(st.phase) * amp * 0.7);
          rl.knee.rotation.x = Math.min(0, Math.cos(st.phase) * amp * 0.7);
          la.sh.rotation.x = -s * amp * 0.8;
          ra.sh.rotation.x = s * amp * 0.8;
          la.el.rotation.x = 0.28;
          ra.el.rotation.x = 0.28;
          body.position.y = 0.90 + Math.abs(s) * 0.035;
        } else {
          st.phase += dt * 1.5;
          var br = Math.sin(st.phase) * 0.012;
          ll.hip.rotation.x *= 0.82; rl.hip.rotation.x *= 0.82;
          ll.knee.rotation.x *= 0.82; rl.knee.rotation.x *= 0.82;
          la.sh.rotation.x *= 0.82; ra.sh.rotation.x *= 0.82;
          body.position.y = 0.90 + br;
        }

        root.position.set(st.x, st.y, st.z);
        root.rotation.y = st.yaw;
      },
      // Used during smooth car door entry/exit animation (crouch/step-in effect)
      setPose: function (x, y, z, yaw, crouch) {
        st.x = x; st.y = y; st.z = z; st.yaw = yaw;
        var c = crouch || 0;
        body.position.y = 0.90 - c * 0.24;
        body.rotation.x = c * 0.28;
        ll.hip.rotation.x = c * 0.55;
        rl.hip.rotation.x = c * 0.35;
        ll.knee.rotation.x = -c * 0.65;
        rl.knee.rotation.x = -c * 0.45;
        root.position.set(x, y, z);
        root.rotation.y = yaw;
      },
      clearPose: function () {
        body.rotation.x = 0;
        body.position.y = 0.90;
      },
    };
  }

  window.createMechanic = createMechanic;
})();
