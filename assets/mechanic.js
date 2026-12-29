// Articulated 3rd-Person Player Character with Local GLB Skeleton Skinning,
// Parkour Climbing (Walls/Fences/Cars/Roofs), Fast Smooth Running & Procedural Fallback
(function () {
  'use strict';

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function smoothstep(e0, e1, x) {
    var t = clamp01((x - e0) / (e1 - e0));
    return t * t * (3 - 2 * t);
  }
  function lerp(a, b, t) { return a + (b - a) * t; }

  // Build clean 11-bone humanoid skeleton matched to /models/player.glb T-pose coords:
  // Height: 0.00..1.957m | Facing: +Z | Arms: +-X at y=1.545m | Thighs: +-0.105m at y=0.96m
  function buildAutoSkinnedGlb(gltfScene) {
    var bones = [];
    function mkBone(name, parent, x, y, z) {
      var b = new THREE.Bone();
      b.name = name;
      b.position.set(x, y, z);
      if (parent) parent.add(b);
      bones.push(b);
      return b;
    }

    var hips   = mkBone('Hips',   null,  0,      0.98,  0);   // 0
    var spine  = mkBone('Spine',  hips,  0,      0.14,  0);   // 1 (world y=1.12)
    var head   = mkBone('Head',   spine, 0,      0.46,  0);   // 2 (world y=1.58)
    var lArm   = mkBone('LArm',   spine, 0.175,  0.425, 0);   // 3 (world +0.175, 1.545)
    var lFore  = mkBone('LFore',  lArm,  0.295,  0,     0);   // 4 (world +0.470, 1.545)
    var rArm   = mkBone('RArm',   spine, -0.175, 0.425, 0);   // 5 (world -0.175, 1.545)
    var rFore  = mkBone('RFore',  rArm,  -0.295, 0,     0);   // 6 (world -0.470, 1.545)
    var lThigh = mkBone('LThigh', hips,  0.105, -0.02,  0);   // 7 (world +0.105, 0.96)
    var lShin  = mkBone('LShin',  lThigh, 0,    -0.46,  0);   // 8 (world +0.105, 0.50)
    var rThigh = mkBone('RThigh', hips, -0.105, -0.02,  0);   // 9 (world -0.105, 0.96)
    var rShin  = mkBone('RShin',  rThigh, 0,    -0.46,  0);   // 10 (world -0.105, 0.50)

    var skeleton = new THREE.Skeleton(bones);
    var holder = new THREE.Group();
    holder.add(hips);

    var outfitMats = { top: null, bottom: null };
    var meshes = [];
    gltfScene.updateMatrixWorld(true);
    gltfScene.traverse(function (o) {
      if (o.isMesh && o.geometry) meshes.push(o);
    });

    for (var mi = 0; mi < meshes.length; mi++) {
      var src = meshes[mi];
      var mName = (src.name || '').toLowerCase();
      var geo = src.geometry.clone();
      geo.applyMatrix4(src.matrixWorld);
      var pos = geo.attributes.position;
      var count = pos.count;
      var skinIdx = new Uint16Array(count * 4);
      var skinWt = new Float32Array(count * 4);

      var isHeadPart = /head|eye|lash|teeth/.test(mName);
      var isLegOnly = /shoe/.test(mName);

      for (var i = 0; i < count; i++) {
        var x = pos.getX(i);
        var y = pos.getY(i);
        var ax = Math.abs(x);
        var b0 = 0, w0 = 1, b1 = 0, w1 = 0;

        if (isHeadPart) {
          var tHead = smoothstep(1.55, 1.63, y);
          b0 = 2; w0 = tHead;
          b1 = 1; w1 = 1 - tHead;
        } else if (isLegOnly) {
          b0 = x >= 0 ? 8 : 10;
          w0 = 1;
        } else if (ax > 0.145 && y > 1.32 && y < 1.72) {
          // Smooth shoulder -> upper arm -> forearm/hand weights
          var tSh = smoothstep(0.145, 0.24, ax);
          var tEl = smoothstep(0.41, 0.52, ax);
          var armB = x >= 0 ? 3 : 5;
          var foreB = x >= 0 ? 4 : 6;
          if (tEl > 0.001) {
            b0 = foreB; w0 = tEl;
            b1 = armB;  w1 = 1 - tEl;
          } else {
            b0 = armB; w0 = tSh;
            b1 = 1;    w1 = 1 - tSh;
          }
        } else if (y < 1.03) {
          // Smooth hips -> thigh -> shin/knee weights
          var legB = x >= 0 ? 7 : 9;
          var shinB = x >= 0 ? 8 : 10;
          var tHip = smoothstep(0.99, 0.85, y);
          if (y < 0.58) {
            var tKnee = smoothstep(0.56, 0.44, y);
            b0 = shinB; w0 = tKnee;
            b1 = legB;  w1 = 1 - tKnee;
          } else {
            b0 = legB; w0 = tHip;
            b1 = 0;    w1 = 1 - tHip;
          }
        } else if (y > 1.54) {
          var tNeck = smoothstep(1.54, 1.64, y);
          b0 = 2; w0 = tNeck;
          b1 = 1; w1 = 1 - tNeck;
        } else {
          var tSp = smoothstep(0.98, 1.18, y);
          b0 = 1; w0 = tSp;
          b1 = 0; w1 = 1 - tSp;
        }

        // Normalize
        var sum = w0 + w1 || 1;
        skinIdx[i * 4]     = b0;
        skinIdx[i * 4 + 1] = b1;
        skinIdx[i * 4 + 2] = 0;
        skinIdx[i * 4 + 3] = 0;
        skinWt[i * 4]      = w0 / sum;
        skinWt[i * 4 + 1]  = w1 / sum;
        skinWt[i * 4 + 2]  = 0;
        skinWt[i * 4 + 3]  = 0;
      }

      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIdx, 4));
      geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWt, 4));

      var mat = src.material ? src.material.clone() : new THREE.MeshStandardMaterial({ color: 0xc28e6b, roughness: 0.72 });
      // Ensure PBR roughness looks crisp under ACES sunset & night lights
      if (mat.isMeshStandardMaterial) {
        if (mat.roughness < 0.35 && !/eye/.test(mName)) mat.roughness = 0.58;
        if (/eye/.test(mName)) mat.roughness = 0.14;
      }
      if (/outfit_top/.test(mName)) outfitMats.top = mat;
      if (/outfit_bottom/.test(mName)) outfitMats.bottom = mat;

      var sk = new THREE.SkinnedMesh(geo, mat);
      sk.name = src.name;
      sk.castShadow = !/eye|teeth|lash/.test(mName);
      sk.receiveShadow = true;
      sk.frustumCulled = false;
      sk.bind(skeleton);
      holder.add(sk);
    }

    // Bind matrices once in clean identity rest T-pose before applying holder orientation/scale!
    holder.updateMatrixWorld(true);
    skeleton.calculateInverses();
    // Avatar meshes face +Z; rotate 180 deg so front faces -Z (game forward!) and scale 1.957m -> ~1.76m
    holder.rotation.y = Math.PI;
    holder.scale.setScalar(0.90);

    return {
      holder: holder,
      bones: {
        hips: hips, spine: spine, head: head,
        lArm: lArm, lFore: lFore, rArm: rArm, rFore: rFore,
        lThigh: lThigh, lShin: lShin, rThigh: rThigh, rShin: rShin,
      },
      outfitMats: outfitMats,
    };
  }

  function createMechanic(scene, tex) {
    var root = new THREE.Group();
    root.position.set(-4.5, 0, -2.5);

    // Soft radial contact shadow beneath boots
    var ao = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 1.15),
      new THREE.MeshBasicMaterial({
        map: tex.contactShadow,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = 0.025;
    root.add(ao);

    // Procedural fallback rig (shown immediately until /models/player.glb finishes loading)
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
    hips.castShadow = true; body.add(hips);
    var belt = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.055, 0.24), beltMat);
    belt.position.y = 0.06; body.add(belt);
    var chest = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.48, 0.23), overallMat);
    chest.position.y = 0.30; chest.castShadow = true; body.add(chest);
    var tee = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.16, 0.24), shirtMat);
    tee.position.y = 0.44; body.add(tee);
    var stripe = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.015), new THREE.MeshBasicMaterial({ color: 0xf2b705 }));
    stripe.position.set(0, 0.36, 0.12); body.add(stripe);

    var headPiv = new THREE.Group();
    headPiv.position.y = 0.56; body.add(headPiv);
    var neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.068, 0.09, 8), skinMat);
    neck.position.y = 0.04; headPiv.add(neck);
    var head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), skinMat);
    head.scale.set(0.92, 1.04, 0.96); head.position.y = 0.18; head.castShadow = true; headPiv.add(head);
    var capDome = new THREE.Mesh(new THREE.SphereGeometry(0.136, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.54), capMat);
    capDome.position.y = 0.20; headPiv.add(capDome);
    var visor = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.022, 0.11), capMat);
    visor.position.set(0, 0.21, -0.14); visor.rotation.x = 0.12; headPiv.add(visor);

    function makeArm(side) {
      var sh = new THREE.Group(); sh.position.set(side * 0.24, 0.46, 0); body.add(sh);
      var up = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.28, 0.105), shirtMat);
      up.position.y = -0.12; up.castShadow = true; sh.add(up);
      var el = new THREE.Group(); el.position.y = -0.26; sh.add(el);
      var lo = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.26, 0.092), skinMat);
      lo.position.y = -0.11; el.add(lo);
      var hand = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.085, 0.085), gloveMat);
      hand.position.y = -0.25; el.add(hand);
      return { sh: sh, el: el };
    }
    function makeLeg(side) {
      var hip = new THREE.Group(); hip.position.set(side * 0.105, 0.84, 0); rig.add(hip);
      var thigh = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.38, 0.145), overallMat);
      thigh.position.y = -0.19; thigh.castShadow = true; hip.add(thigh);
      var knee = new THREE.Group(); knee.position.y = -0.38; hip.add(knee);
      var shin = new THREE.Mesh(new THREE.BoxGeometry(0.122, 0.36, 0.132), overallMat);
      shin.position.y = -0.18; shin.castShadow = true; knee.add(shin);
      var boot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.10, 0.22), bootMat);
      boot.position.set(0, -0.40, -0.04); boot.castShadow = true; knee.add(boot);
      return { hip: hip, knee: knee };
    }

    var la = makeArm(-1), ra = makeArm(1);
    var ll = makeLeg(-1), rl = makeLeg(1);

    // Lightweight carried NPC mesh cradled in front of player (shared across GLB & fallback!)
    var carryGroup = new THREE.Group();
    carryGroup.position.set(0, 1.18, -0.44);
    carryGroup.rotation.z = Math.PI / 2;
    carryGroup.visible = false;
    var cSkinMat = new THREE.MeshStandardMaterial({ color: 0xc8926e, roughness: 0.68 });
    var cShirtMat = new THREE.MeshStandardMaterial({ color: 0xd64545, roughness: 0.85 });
    var cPantsMat = new THREE.MeshStandardMaterial({ color: 0x1f2d42, roughness: 0.90 });
    var cHairMat = new THREE.MeshStandardMaterial({ color: 0x1c1512, roughness: 0.92 });
    var cTorso = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.44, 0.20), cShirtMat);
    cTorso.position.y = 0.08; carryGroup.add(cTorso);
    var cHead = new THREE.Mesh(new THREE.SphereGeometry(0.125, 8, 7), cSkinMat);
    cHead.position.y = 0.44; carryGroup.add(cHead);
    var cHair = new THREE.Mesh(new THREE.SphereGeometry(0.132, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.56), cHairMat);
    cHair.position.y = 0.46; carryGroup.add(cHair);
    var cLegL = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.56, 0.115), cPantsMat);
    cLegL.position.set(-0.085, -0.38, 0); carryGroup.add(cLegL);
    var cLegR = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.56, 0.115), cPantsMat);
    cLegR.position.set(0.085, -0.38, 0); carryGroup.add(cLegR);
    root.add(carryGroup);

    // Load local high-detail GLB character model and auto-rig it cleanly!
    var glbRig = null;
    var usingGlb = false;
    var pendingOutfit = null;
    function applyGlbOutfit(overallHex, shirtHex) {
      if (!glbRig || !glbRig.outfitMats) return;
      if (shirtHex != null && glbRig.outfitMats.top && glbRig.outfitMats.top.color) {
        glbRig.outfitMats.top.color.setHex(shirtHex).lerp(new THREE.Color(0xffffff), 0.35);
      }
      if (overallHex != null && glbRig.outfitMats.bottom && glbRig.outfitMats.bottom.color) {
        glbRig.outfitMats.bottom.color.setHex(overallHex).lerp(new THREE.Color(0xffffff), 0.25);
      }
    }

    if (window.GLTFLoader) {
      var loader = new window.GLTFLoader();
      loader.load(
        '/models/player.glb?v=12',
        function (gltf) {
          try {
            glbRig = buildAutoSkinnedGlb(gltf.scene);
            root.add(glbRig.holder);
            rig.visible = false;
            usingGlb = true;
            if (pendingOutfit) applyGlbOutfit(pendingOutfit[0], pendingOutfit[1]);
          } catch (err) {
            console.warn('[Mechanic] Falha ao preparar esqueleto do player.glb:', err);
          }
        },
        undefined,
        function (err) {
          console.warn('[Mechanic] Usando personagem local (falha ao carregar player.glb):', err);
        }
      );
    }

    scene.add(root);

    var st = {
      x: -4.5, y: 0, vy: 0, airborne: false, z: -2.5, yaw: 0.25,
      vx: 0, vz: 0, speed: 0, phase: 0, lastHalf: 0, visible: true,
      crouching: false, punchT: 0, punchHand: 1, pushT: 0, carrying: null,
      coyoteT: 0, jumpBufT: 0, landSquash: 0, leanBank: 0,
    };

    // Apply smooth anatomical animation to the auto-skinned player.glb bones!
    // Remember: inside glbRig.holder (+Z forward), +X is Left, -X is Right.
    // Lowering T-pose arms down to sides: lArm.z = -1.36, rArm.z = +1.36.
    function poseGlbLocomotion(dt, cAmt, runRatio, airBlend, s) {
      var b = glbRig.bones;
      var k = Math.min(1, dt * 13);

      var hipsY = 0.98 - cAmt * 0.30 - st.landSquash * 0.08 + (st.speed > 0.25 && !st.airborne ? Math.abs(s) * (0.032 + runRatio * 0.025) : Math.sin(st.phase) * 0.01);
      var spineX = cAmt * 0.30 + (st.airborne ? 0.14 : runRatio * 0.18);
      var spineY = 0;
      var spineZ = st.leanBank;

      var lThighX = 0, rThighX = 0, lShinX = 0, rShinX = 0;
      var lArmX = 0, rArmX = 0, lArmZ = -1.36, rArmZ = 1.36;
      var lForeY = -0.18, rForeY = 0.18;

      if (st.airborne) {
        lThighX = -0.46; rThighX = 0.28;
        lShinX = 0.85;   rShinX = 0.52;
        lArmX = st.carrying ? -1.15 : 0.38;
        rArmX = st.carrying ? -1.15 : 0.38;
        lArmZ = st.carrying ? -0.95 : -1.12;
        rArmZ = st.carrying ? 0.95 : 1.12;
        lForeY = st.carrying ? -0.95 : -0.45;
        rForeY = st.carrying ? 0.95 : 0.45;
      } else if (st.speed > 0.25) {
        var amp = (0.34 + runRatio * 0.56) * (cAmt ? 0.72 : 1.0);
        lThighX = -s * amp - cAmt * 0.56;
        rThighX = s * amp - cAmt * 0.56;
        lShinX = Math.max(0.05, Math.cos(st.phase) * amp * 1.15) + cAmt * 0.78;
        rShinX = Math.max(0.05, -Math.cos(st.phase) * amp * 1.15) + cAmt * 0.78;
        lArmX = s * amp * 0.88;
        rArmX = -s * amp * 0.88;
        lForeY = -0.35 - runRatio * 0.65;
        rForeY = 0.35 + runRatio * 0.65;
        spineY = -s * (0.08 + runRatio * 0.08);
      } else {
        lThighX = -cAmt * 0.58;
        rThighX = -cAmt * 0.58;
        lShinX = cAmt * 0.88;
        rShinX = cAmt * 0.88;
      }

      // Upper-body action overlays (Carry, Push, Punch)
      if (st.carrying) {
        lArmX = -1.08; rArmX = -1.08;
        lArmZ = -1.18; rArmZ = 1.18;
        lForeY = -1.05; rForeY = 1.05;
      } else if (st.pushT > 0) {
        var pEnv = Math.sin((st.pushT / 0.34) * Math.PI);
        lArmX = lerp(lArmX, -1.42, pEnv);
        rArmX = lerp(rArmX, -1.42, pEnv);
        lForeY = lerp(lForeY, -0.18, pEnv);
        rForeY = lerp(rForeY, 0.18, pEnv);
        spineX = lerp(spineX, 0.28, pEnv);
      } else if (st.punchT > 0) {
        var jEnv = Math.sin((st.punchT / 0.28) * Math.PI);
        if (st.punchHand > 0) {
          rArmX = lerp(rArmX, -1.52, jEnv);
          rForeY = lerp(rForeY, 0.10, jEnv);
          lArmX = lerp(lArmX, -0.58, jEnv);
          lForeY = lerp(lForeY, -1.1, jEnv);
          spineY = lerp(spineY, 0.38, jEnv);
        } else {
          lArmX = lerp(lArmX, -1.52, jEnv);
          lForeY = lerp(lForeY, -0.10, jEnv);
          rArmX = lerp(rArmX, -0.58, jEnv);
          rForeY = lerp(rForeY, 1.1, jEnv);
          spineY = lerp(spineY, -0.38, jEnv);
        }
      }

      b.hips.position.y = lerp(b.hips.position.y, hipsY, k);
      b.spine.rotation.x = lerp(b.spine.rotation.x, spineX, k);
      b.spine.rotation.y = lerp(b.spine.rotation.y, spineY, k);
      b.spine.rotation.z = lerp(b.spine.rotation.z, spineZ, k);
      b.head.rotation.x = lerp(b.head.rotation.x, -spineX * 0.45, k);

      b.lThigh.rotation.x = lerp(b.lThigh.rotation.x, lThighX, k);
      b.rThigh.rotation.x = lerp(b.rThigh.rotation.x, rThighX, k);
      b.lShin.rotation.x = lerp(b.lShin.rotation.x, lShinX, k);
      b.rShin.rotation.x = lerp(b.rShin.rotation.x, rShinX, k);
      b.lThigh.rotation.z = lerp(b.lThigh.rotation.z, 0, k);
      b.rThigh.rotation.z = lerp(b.rThigh.rotation.z, 0, k);

      b.lArm.rotation.x = lerp(b.lArm.rotation.x, lArmX, k);
      b.rArm.rotation.x = lerp(b.rArm.rotation.x, rArmX, k);
      b.lArm.rotation.z = lerp(b.lArm.rotation.z, lArmZ, k);
      b.rArm.rotation.z = lerp(b.rArm.rotation.z, rArmZ, k);
      b.lFore.rotation.y = lerp(b.lFore.rotation.y, lForeY, k);
      b.rFore.rotation.y = lerp(b.rFore.rotation.y, rForeY, k);
      glbRig.holder.rotation.z = lerp(glbRig.holder.rotation.z, 0, k);
      void airBlend;
    }

    function executeJump() {
      st.crouching = false;
      st.vy = st.carrying ? 7.6 : 9.4;
      st.airborne = true;
      st.coyoteT = 0;
      st.jumpBufT = 0;
    }

    // Highest climbable surface underneath player (ground, ramp, wall/fence/bench/roof, Uno, traffic vehicles!)
    function querySupportY(x, z, r, curY, world, uno, traffic) {
      var baseG = world.groundY(x, z);
      var ramp = world.getRampAt ? world.getRampAt(x, z) : null;
      var best = ramp ? (baseG + ramp.y) : baseG;
      if (world.getSupportY) {
        var ws = world.getSupportY(x, z, r, curY);
        if (ws > best) best = ws;
      }
      if (uno && uno.getSupportY) {
        var us = uno.getSupportY(x, z, r, curY);
        if (us > best) best = us;
      }
      if (traffic && traffic.getSupportY) {
        var ts = traffic.getSupportY(x, z, r, curY);
        if (ts > best) best = ts;
      }
      return best;
    }

    return {
      root: root,
      state: st,
      setVisible: function (v) { st.visible = v; root.visible = v; },
      setOutfit: function (overallHex, shirtHex, capHex) {
        if (overallHex != null) overallMat.color.setHex(overallHex);
        if (shirtHex != null) shirtMat.color.setHex(shirtHex);
        if (capHex != null) capMat.color.setHex(capHex);
        pendingOutfit = [overallHex, shirtHex, capHex];
        applyGlbOutfit(overallHex, shirtHex);
      },
      jump: function () {
        if (!st.visible) return false;
        if (!st.airborne || st.coyoteT > 0) {
          executeJump();
          return true;
        }
        // Buffer jump slightly before touching down so parkour chaining feels effortless!
        st.jumpBufT = 0.14;
        return false;
      },
      toggleCrouch: function () {
        if (!st.visible) return false;
        st.crouching = !st.crouching;
        return st.crouching;
      },
      isCrouching: function () { return !!st.crouching; },
      punch: function () {
        if (!st.visible || st.carrying) return false;
        st.punchHand *= -1;
        st.punchT = 0.28;
        return true;
      },
      push: function () {
        if (!st.visible || st.carrying) return false;
        st.pushT = 0.34;
        return true;
      },
      setCarrying: function (info) {
        st.carrying = info || null;
        if (info) {
          cSkinMat.color.setHex(info.skinHex != null ? info.skinHex : 0xc8926e);
          cShirtMat.color.setHex(info.shirtHex != null ? info.shirtHex : 0xd64545);
          cPantsMat.color.setHex(info.pantsHex != null ? info.pantsHex : 0x1f2d42);
          cHairMat.color.setHex(info.hairHex != null ? info.hairHex : 0x1c1512);
          carryGroup.scale.setScalar(info.isChild ? 0.72 : 0.94);
          carryGroup.visible = true;
        } else {
          carryGroup.visible = false;
        }
      },
      getCarrying: function () { return st.carrying; },
      update: function (dt, mx, mz, running, world, sound, uno, traffic) {
        if (!st.visible) return;
        if (st.punchT > 0) st.punchT = Math.max(0, st.punchT - dt);
        if (st.pushT > 0) st.pushT = Math.max(0, st.pushT - dt);
        if (st.jumpBufT > 0) st.jumpBufT = Math.max(0, st.jumpBufT - dt);
        if (st.coyoteT > 0) st.coyoteT = Math.max(0, st.coyoteT - dt);
        st.landSquash *= Math.exp(-9.0 * dt);

        var len = Math.hypot(mx, mz);
        var baseMax = running ? 10.8 : 4.8;
        if (st.crouching) baseMax *= 0.56;
        if (st.carrying) baseMax *= 0.78;
        var tgtVx = 0, tgtVz = 0;
        var prevYaw = st.yaw;

        if (len > 0.01) {
          var nxDir = mx / len, nzDir = mz / len;
          var spMag = baseMax * Math.min(1, len);
          tgtVx = nxDir * spMag;
          tgtVz = nzDir * spMag;
          var ty = Math.atan2(-nxDir, -nzDir);
          var diff = ((ty - st.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
          if (diff < -Math.PI) diff += Math.PI * 2;
          st.yaw += diff * Math.min(1, dt * (st.airborne ? 8 : 14));
        }
        // Silky velocity smoothing (snappy on ground, responsive air control!)
        var accRate = st.airborne ? 6.5 : (len > 0.01 ? 13.5 : 15.0);
        var blend = 1 - Math.exp(-accRate * dt);
        st.vx = lerp(st.vx, tgtVx, blend);
        st.vz = lerp(st.vz, tgtVz, blend);
        st.speed = Math.hypot(st.vx, st.vz);

        // Subtle athletic lean when curving at high sprint speed
        var yawVel = ((st.yaw - prevYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
        if (yawVel < -Math.PI) yawVel += Math.PI * 2;
        var wantBank = Math.max(-0.14, Math.min(0.14, (yawVel / Math.max(0.016, dt)) * 0.022 * Math.min(1, st.speed / 8)));
        st.leanBank = lerp(st.leanBank, wantBank, Math.min(1, dt * 10));

        var nx = st.x + st.vx * dt;
        var nz = st.z + st.vz * dt;
        // Pass st.y so jumping character sails OVER low walls, fences, benches, and vehicle roofs!
        var actorY = st.y;
        var col = world.collide(nx, nz, 0.42, null, actorY);
        if (uno && uno.collideCircle) {
          var uc = uno.collideCircle(col.x, col.z, 0.42, actorY);
          if (uc.hit) { col.x = uc.x; col.z = uc.z; }
        }
        if (traffic && traffic.collideAll) {
          var tc = traffic.collideAll(col.x, col.z, 0.42, actorY);
          if (tc.hit) { col.x = tc.x; col.z = tc.z; }
        }
        col = world.collide(col.x, col.z, 0.42, null, actorY);

        // Compute true walkable surface height (ground, ramp, walls/fences, benches, Uno, traffic vehicles!)
        var targetSurfY = querySupportY(col.x, col.z, 0.42, st.y, world, uno, traffic);
        var nextRamp = world.getRampAt ? world.getRampAt(col.x, col.z) : null;
        var baseNextG = world.groundY(col.x, col.z);
        if (nextRamp && (baseNextG + nextRamp.y) > st.y + 0.68 && (st.y - world.groundY(st.x, st.z)) < nextRamp.y - 0.55) {
          col.x = st.x;
          col.z = st.z;
          targetSurfY = querySupportY(col.x, col.z, 0.42, st.y, world, uno, traffic);
        }

        // Gentle auto-mantle when jumping up close to a wall/car top edge!
        if (st.airborne && st.vy > -3.5 && targetSurfY > st.y && targetSurfY - st.y < 0.62) {
          st.y = targetSurfY;
        }

        st.x = col.x;
        st.z = col.z;
        if (st.airborne || st.y > targetSurfY + 0.16) {
          if (!st.airborne) {
            st.airborne = true;
            st.coyoteT = 0.11;
          }
          st.vy -= 18.5 * dt;
          st.y += st.vy * dt;
          if (st.y <= targetSurfY) {
            var hitV = Math.abs(st.vy);
            st.y = targetSurfY;
            st.vy = 0;
            st.airborne = false;
            st.coyoteT = 0;
            if (hitV > 3.5) st.landSquash = Math.min(1.0, hitV / 11);
            if (st.jumpBufT > 0) executeJump();
          }
        } else {
          st.y = lerp(st.y, targetSurfY, Math.min(1, dt * 22));
          st.vy = 0;
          st.airborne = false;
          st.coyoteT = 0.11;
        }

        // Animate stride / crouch / jump / punch / push / carry
        var cAmt = st.crouching && !st.airborne ? 1 : 0;
        var runRatio = Math.min(1, Math.max(0, (st.speed - 1.0) / 9.2));
        if (!st.airborne && st.speed > 0.25) {
          st.phase += dt * (5.2 + runRatio * 8.4);
          var half = Math.floor(st.phase / Math.PI);
          if (half !== st.lastHalf) { st.lastHalf = half; sound.playStep(); }
        } else {
          st.phase += dt * 1.5;
        }
        var s = Math.sin(st.phase);

        if (usingGlb && glbRig) {
          poseGlbLocomotion(dt, cAmt, runRatio, st.airborne ? 1 : 0, s);
          carryGroup.position.set(0, cAmt ? 0.88 : 1.18, -0.44);
        } else {
          var baseBodyY = (cAmt ? 0.62 : 0.90) - st.landSquash * 0.06;
          var hipY = cAmt ? 0.60 : 0.84;
          ll.hip.position.y = hipY;
          rl.hip.position.y = hipY;
          if (st.airborne) {
            ll.hip.rotation.x = 0.44; rl.hip.rotation.x = -0.34;
            ll.knee.rotation.x = -0.72; rl.knee.rotation.x = -0.52;
            la.sh.rotation.x = st.carrying ? 1.15 : -0.45; ra.sh.rotation.x = st.carrying ? 1.15 : -0.45;
            la.el.rotation.x = st.carrying ? 0.85 : 0.35; ra.el.rotation.x = st.carrying ? 0.85 : 0.35;
            body.position.y = baseBodyY; body.rotation.x = -0.10;
          } else if (st.speed > 0.25) {
            var amp = (0.28 + runRatio * 0.56) * (cAmt ? 0.72 : 1);
            ll.hip.rotation.x = s * amp + cAmt * 0.52; rl.hip.rotation.x = -s * amp + cAmt * 0.52;
            ll.knee.rotation.x = Math.min(0, -Math.cos(st.phase) * amp * 0.75) - cAmt * 0.72;
            rl.knee.rotation.x = Math.min(0, Math.cos(st.phase) * amp * 0.75) - cAmt * 0.72;
            la.sh.rotation.x = -s * amp * 0.82; ra.sh.rotation.x = s * amp * 0.82;
            la.el.rotation.x = 0.28 + runRatio * 0.35; ra.el.rotation.x = 0.28 + runRatio * 0.35;
            body.position.y = baseBodyY + Math.abs(s) * 0.04;
            body.rotation.x = -cAmt * 0.22 - runRatio * 0.14;
          } else {
            ll.hip.rotation.x += (cAmt * 0.56 - ll.hip.rotation.x) * 0.22;
            rl.hip.rotation.x += (cAmt * 0.56 - rl.hip.rotation.x) * 0.22;
            ll.knee.rotation.x += (-cAmt * 0.86 - ll.knee.rotation.x) * 0.22;
            rl.knee.rotation.x += (-cAmt * 0.86 - rl.knee.rotation.x) * 0.22;
            la.sh.rotation.x *= 0.82; ra.sh.rotation.x *= 0.82;
            la.el.rotation.x *= 0.82; ra.el.rotation.x *= 0.82;
            body.position.y = baseBodyY + s * 0.012;
            body.rotation.x = -cAmt * 0.24;
          }
          body.rotation.y = 0; la.sh.rotation.z = 0; ra.sh.rotation.z = 0;
          if (st.carrying) {
            la.sh.rotation.x = 1.15; ra.sh.rotation.x = 1.15;
            la.sh.rotation.z = -0.18; ra.sh.rotation.z = 0.18;
            la.el.rotation.x = 0.92; ra.el.rotation.x = 0.92;
          } else if (st.pushT > 0) {
            var pEnv = Math.sin((st.pushT / 0.34) * Math.PI);
            la.sh.rotation.x = 1.48 * pEnv; ra.sh.rotation.x = 1.48 * pEnv;
            la.el.rotation.x = 0.15; ra.el.rotation.x = 0.15;
            body.rotation.x = -0.26 * pEnv;
          } else if (st.punchT > 0) {
            var jEnv = Math.sin((st.punchT / 0.28) * Math.PI);
            if (st.punchHand > 0) {
              ra.sh.rotation.x = 1.62 * jEnv; ra.el.rotation.x = 0.10;
              la.sh.rotation.x = 0.65 * jEnv; la.el.rotation.x = 1.1 * jEnv;
              body.rotation.y = 0.36 * jEnv;
            } else {
              la.sh.rotation.x = 1.62 * jEnv; la.el.rotation.x = 0.10;
              ra.sh.rotation.x = 0.65 * jEnv; ra.el.rotation.x = 1.1 * jEnv;
              body.rotation.y = -0.36 * jEnv;
            }
          }
          carryGroup.position.set(0, cAmt ? 0.90 : 1.18, -0.44);
        }

        // Ground shadow follows the surface right underneath feet
        ao.position.y = Math.max(-0.5, targetSurfY - st.y) + 0.025;
        ao.scale.setScalar(Math.max(0.55, 1 - (st.y - targetSurfY) * 0.18));

        root.position.set(st.x, st.y, st.z);
        root.rotation.y = st.yaw;
      },
      // Used during smooth car door entry/exit animation (crouch/step-in effect)
      setPose: function (x, y, z, yaw, crouch) {
        st.x = x; st.y = y; st.z = z; st.yaw = yaw;
        var c = crouch || 0;
        ao.visible = true;
        ao.position.y = 0.025;
        ao.scale.setScalar(1);
        if (usingGlb && glbRig) {
          var b = glbRig.bones;
          glbRig.holder.rotation.z = 0;
          b.hips.position.y = 0.98 - c * 0.28;
          b.spine.rotation.set(c * 0.28, 0, 0);
          b.lThigh.rotation.set(-c * 0.55, 0, 0);
          b.rThigh.rotation.set(-c * 0.35, 0, 0);
          b.lShin.rotation.x = c * 0.68;
          b.rShin.rotation.x = c * 0.45;
          b.lArm.rotation.set(0, 0, -1.36);
          b.rArm.rotation.set(0, 0, 1.36);
          b.lFore.rotation.y = -0.18;
          b.rFore.rotation.y = 0.18;
        } else {
          rig.rotation.z = 0;
          body.position.y = 0.90 - c * 0.24;
          body.rotation.x = -c * 0.28; body.rotation.y = 0;
          ll.hip.position.y = 0.84; rl.hip.position.y = 0.84;
          ll.hip.rotation.x = c * 0.55; rl.hip.rotation.x = c * 0.35;
          ll.hip.rotation.z = 0; rl.hip.rotation.z = 0;
          ll.knee.rotation.x = -c * 0.65; rl.knee.rotation.x = -c * 0.45;
          la.sh.rotation.x = 0; ra.sh.rotation.x = 0;
          la.sh.rotation.z = 0; ra.sh.rotation.z = 0;
        }
        root.position.set(x, y, z);
        root.rotation.y = yaw;
      },
      // Realistic seated rider posture for motorcycles & bicycles (character faces -Z)
      setRidePose: function (x, y, z, yaw, kind, steer, pedalPhase, lean) {
        st.x = x; st.y = y; st.z = z; st.yaw = yaw;
        var isBike = kind === 'bike';
        var s = steer || 0;
        var p = pedalPhase || 0;
        ao.visible = false;
        if (usingGlb && glbRig) {
          var b = glbRig.bones;
          glbRig.holder.rotation.z = -(lean || 0);
          b.hips.position.y = isBike ? 0.72 : 0.66;
          b.spine.rotation.set(isBike ? 0.36 : 0.26, -s * 0.18, 0);
          b.head.rotation.x = -0.18;
          b.lArm.rotation.set(-1.12, 0, -1.24);
          b.rArm.rotation.set(-1.12, 0, 1.24);
          b.lFore.rotation.y = -0.32;
          b.rFore.rotation.y = 0.32;
          if (isBike) {
            var swing = Math.sin(p) * 0.42;
            b.lThigh.rotation.set(-1.05 - swing, 0, 0.18);
            b.rThigh.rotation.set(-1.05 + swing, 0, -0.18);
            b.lShin.rotation.x = 1.22 + Math.cos(p) * 0.32;
            b.rShin.rotation.x = 1.22 - Math.cos(p) * 0.32;
          } else {
            b.lThigh.rotation.set(-1.18, 0, 0.24);
            b.rThigh.rotation.set(-1.18, 0, -0.24);
            b.lShin.rotation.x = 1.44;
            b.rShin.rotation.x = 1.44;
          }
        } else {
          rig.rotation.z = lean || 0;
          body.position.y = isBike ? 0.68 : 0.62;
          body.position.z = isBike ? 0.16 : 0.14;
          body.rotation.x = isBike ? -0.34 : -0.24;
          body.rotation.y = s * 0.20;
          la.sh.rotation.x = isBike ? 1.24 : 1.15; ra.sh.rotation.x = isBike ? 1.24 : 1.15;
          la.sh.rotation.z = isBike ? 0.10 : 0.20; ra.sh.rotation.z = isBike ? -0.10 : -0.20;
          la.el.rotation.x = isBike ? 0.28 : 0.34; ra.el.rotation.x = isBike ? 0.28 : 0.34;
          ll.hip.position.set(-0.135, isBike ? 0.64 : 0.58, isBike ? 0.16 : 0.14);
          rl.hip.position.set(0.135, isBike ? 0.64 : 0.58, isBike ? 0.16 : 0.14);
          if (isBike) {
            var sw = Math.sin(p) * 0.42;
            ll.hip.rotation.x = 1.05 + sw; rl.hip.rotation.x = 1.05 - sw;
            ll.hip.rotation.z = -0.16; rl.hip.rotation.z = 0.16;
            ll.knee.rotation.x = -1.25 - Math.cos(p) * 0.35; rl.knee.rotation.x = -1.25 + Math.cos(p) * 0.35;
          } else {
            ll.hip.rotation.x = 1.18; rl.hip.rotation.x = 1.18;
            ll.hip.rotation.z = -0.24; rl.hip.rotation.z = 0.24;
            ll.knee.rotation.x = -1.48; rl.knee.rotation.x = -1.48;
          }
        }
        root.position.set(x, y, z);
        root.rotation.y = yaw;
      },
      clearPose: function () {
        ao.visible = true;
        ao.position.y = 0.025;
        ao.scale.setScalar(1);
        if (glbRig) {
          var b = glbRig.bones;
          glbRig.holder.rotation.z = 0;
          b.hips.position.set(0, 0.98, 0);
          b.spine.rotation.set(0, 0, 0);
          b.head.rotation.set(0, 0, 0);
          b.lThigh.rotation.set(0, 0, 0); b.rThigh.rotation.set(0, 0, 0);
          b.lShin.rotation.set(0, 0, 0); b.rShin.rotation.set(0, 0, 0);
          b.lArm.rotation.set(0, 0, -1.36); b.rArm.rotation.set(0, 0, 1.36);
          b.lFore.rotation.set(0, -0.18, 0); b.rFore.rotation.set(0, 0.18, 0);
        }
        rig.rotation.z = 0;
        body.rotation.set(0, 0, 0);
        body.position.set(0, 0.90, 0);
        ll.hip.position.set(-0.105, 0.84, 0);
        rl.hip.position.set(0.105, 0.84, 0);
        ll.hip.rotation.set(0, 0, 0); rl.hip.rotation.set(0, 0, 0);
        ll.knee.rotation.set(0, 0, 0); rl.knee.rotation.set(0, 0, 0);
        la.sh.rotation.set(0, 0, 0); ra.sh.rotation.set(0, 0, 0);
        la.el.rotation.set(0, 0, 0); ra.el.rotation.set(0, 0, 0);
      },
    };
  }

  window.createMechanic = createMechanic;
})();
