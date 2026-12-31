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

  // Cached shared auto-skinned geometry templates built once from /models/player.glb
  // so the player, multiplayer avatars, and ALL NPCs share the exact same GPU buffers!
  var _sharedGlbCache = null;

  function _prepareSharedGlbCache(gltfScene) {
    if (_sharedGlbCache) return _sharedGlbCache;
    var items = [];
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
          var tSh = smoothstep(0.145, 0.24, ax);
          var tEl = smoothstep(0.41, 0.52, ax);
          var zPos = pos.getZ(i);
          var armB = x >= 0 ? 3 : 5;
          var foreB = x >= 0 ? 4 : 6;
          if (x < 0 && ax > 0.70) {
            var tHand = smoothstep(0.70, 0.77, ax);
            if (ax > 0.82 && zPos < 0.102) {
              var tFing = smoothstep(0.82, 0.865, ax);
              b0 = 12; w0 = tFing;
              b1 = 11; w1 = 1 - tFing;
            } else {
              b0 = 11; w0 = tHand;
              b1 = 6;  w1 = 1 - tHand;
            }
          } else if (tEl > 0.001) {
            b0 = foreB; w0 = tEl;
            b1 = armB;  w1 = 1 - tEl;
          } else {
            b0 = armB; w0 = tSh;
            b1 = 1;    w1 = 1 - tSh;
          }
        } else if (y < 1.03) {
          var legB = x >= 0 ? 7 : 9;
          var otherLegB = x >= 0 ? 9 : 7;
          var shinB = x >= 0 ? 8 : 10;
          var tHip = smoothstep(0.98, 0.84, y);
          if (y < 0.58) {
            var tKnee = smoothstep(0.56, 0.44, y);
            b0 = shinB; w0 = tKnee;
            b1 = legB;  w1 = 1 - tKnee;
          } else if (ax < 0.042 && y > 0.72) {
            var tMid = smoothstep(0.0, 0.042, ax);
            var hBl = tHip * (0.5 + 0.5 * tMid);
            var oBl = tHip * (0.5 - 0.5 * tMid);
            b0 = legB; w0 = hBl + (1 - tHip) * 0.5;
            b1 = (y > 0.84) ? 0 : otherLegB;
            w1 = (y > 0.84) ? (1 - tHip) * 0.5 : Math.max(0.08, oBl);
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
      // Generous sphere covering any animated walk/run/sit/jump pose so off-screen NPCs frustum-cull!
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.0, 0), 2.35);

      var baseMat = src.material ? src.material.clone() : new THREE.MeshStandardMaterial({ color: 0xc28e6b, roughness: 0.72 });
      if (baseMat.isMeshStandardMaterial) {
        if (baseMat.roughness < 0.35 && !/eye/.test(mName)) baseMat.roughness = 0.58;
        if (/eye/.test(mName)) baseMat.roughness = 0.14;
        if (typeof baseMat.envMapIntensity === 'number') baseMat.envMapIntensity = 0.96;
      }

      items.push({
        name: src.name,
        mName: mName,
        geo: geo,
        baseMat: baseMat,
        isTop: /outfit_top/.test(mName),
        isBottom: /outfit_bottom/.test(mName),
        noShadow: /eye|teeth|lash/.test(mName),
        isMicro: /teeth|lash/.test(mName),
      });
    }

    _sharedGlbCache = items;
    return items;
  }

  // Build lightweight outfit-material cache so repeated NPC colors reuse GPU shader programs
  var _npcMatPool = { top: {}, bottom: {} };
  function _getPooledOutfitMat(kind, baseMat, hex, blendAmt) {
    var key = String(hex);
    var pool = _npcMatPool[kind];
    if (pool && pool[key]) return pool[key];
    var m = baseMat.clone();
    if (m.color) {
      m.color.setHex(hex).lerp(new THREE.Color(0xffffff), blendAmt);
    }
    if (pool) pool[key] = m;
    return m;
  }

  // Build clean 13-bone humanoid skeleton matched to /models/player.glb T-pose coords:
  // Height: 0.00..1.957m | Facing: +Z | Arms: +-X at y=1.545m | Thighs: +-0.105m at y=0.96m
  // opts: { heightScale, weightScale, topColor, bottomColor, shareNonOutfitMats, poolOutfitMats, disableShadow }
  function buildAutoSkinnedGlb(gltfScene, opts) {
    var o = opts || {};
    var bones = [];
    function mkBone(name, parent, x, y, z) {
      var b = new THREE.Bone();
      b.name = name;
      b.position.set(x, y, z);
      if (parent) parent.add(b);
      bones.push(b);
      return b;
    }

    var hips     = mkBone('Hips',     null,   0,      0.98,  0);     // 0
    var spine    = mkBone('Spine',    hips,   0,      0.14,  0);     // 1
    var head     = mkBone('Head',     spine,  0,      0.46,  0);     // 2
    var lArm     = mkBone('LArm',     spine,  0.175,  0.425, 0);     // 3
    var lFore    = mkBone('LFore',    lArm,   0.295,  0,     0);     // 4
    var rArm     = mkBone('RArm',     spine, -0.175,  0.425, 0);     // 5
    var rFore    = mkBone('RFore',    rArm,  -0.295,  0,     0);     // 6
    var lThigh   = mkBone('LThigh',   hips,   0.105, -0.02,  0);     // 7
    var lShin    = mkBone('LShin',    lThigh, 0,     -0.46,  0);     // 8
    var rThigh   = mkBone('RThigh',   hips,  -0.105, -0.02,  0);     // 9
    var rShin    = mkBone('RShin',    rThigh, 0,     -0.46,  0);     // 10
    var rHand    = mkBone('RHand',    rFore, -0.270,  0,     0.035); // 11
    var rFingers = mkBone('RFingers', rHand, -0.105,  0.008, 0.002); // 12

    var skeleton = new THREE.Skeleton(bones);
    var holder = new THREE.Group();
    holder.add(hips);

    var outfitMats = { top: null, bottom: null };
    var items = _prepareSharedGlbCache(gltfScene);

    var _mPerf = window.__UNO_PERF || {};
    var _mFast = !!(_mPerf.isMobile || _mPerf.isSoftwareGl ||
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches));
    var allowShadow = !_mFast && !o.disableShadow;

    var skipMicro = !!o.disableShadow; // Skip 36k hidden teeth/eyelashes verts on NPCs!
    for (var ii = 0; ii < items.length; ii++) {
      var it = items[ii];
      if (skipMicro && it.isMicro) continue;
      var mat;
      if (it.isTop) {
        if (o.poolOutfitMats && o.topColor != null) {
          mat = _getPooledOutfitMat('top', it.baseMat, o.topColor, 0.28);
        } else {
          mat = it.baseMat.clone();
          if (o.topColor != null && mat.color) mat.color.setHex(o.topColor).lerp(new THREE.Color(0xffffff), 0.30);
        }
        outfitMats.top = mat;
      } else if (it.isBottom) {
        if (o.poolOutfitMats && o.bottomColor != null) {
          mat = _getPooledOutfitMat('bottom', it.baseMat, o.bottomColor, 0.22);
        } else {
          mat = it.baseMat.clone();
          if (o.bottomColor != null && mat.color) mat.color.setHex(o.bottomColor).lerp(new THREE.Color(0xffffff), 0.22);
        }
        outfitMats.bottom = mat;
      } else {
        mat = o.shareNonOutfitMats ? it.baseMat : it.baseMat.clone();
      }

      var sk = new THREE.SkinnedMesh(it.geo, mat);
      sk.name = it.name;
      sk.castShadow = allowShadow && !it.noShadow;
      sk.receiveShadow = allowShadow;
      sk.frustumCulled = true;
      sk.bind(skeleton);
      holder.add(sk);
    }

    // Bind matrices once in clean identity rest T-pose before applying holder orientation/scale!
    holder.updateMatrixWorld(true);
    skeleton.calculateInverses();

    // Avatar meshes face +Z; rotate 180 deg so front faces -Z (game forward!)
    // Height & weight scaling preserves ground contact at y=0 (origin is between feet)
    var hScale = (typeof o.heightScale === 'number' && o.heightScale > 0.3) ? o.heightScale : 1.0;
    var wScale = (typeof o.weightScale === 'number' && o.weightScale > 0.5) ? o.weightScale : 1.0;
    holder.rotation.y = Math.PI;
    holder.scale.set(0.90 * wScale, 0.90 * hScale, 0.90 * wScale);

    return {
      holder: holder,
      bones: {
        hips: hips, spine: spine, head: head,
        lArm: lArm, lFore: lFore, rArm: rArm, rFore: rFore,
        rHand: rHand, rFingers: rFingers,
        lThigh: lThigh, lShin: lShin, rThigh: rThigh, rShin: rShin,
      },
      outfitMats: outfitMats,
      heightScale: hScale,
      weightScale: wScale,
    };
  }
  window.buildAutoSkinnedGlb = buildAutoSkinnedGlb;
  window._playerGlbWaiters = window._playerGlbWaiters || [];
  window.onPlayerGlbReady = function (cb) {
    if (typeof cb !== 'function') return;
    if (window._sharedPlayerGlbScene) {
      try { cb(window._sharedPlayerGlbScene); } catch (_e) {}
    } else {
      window._playerGlbWaiters.push(cb);
    }
  };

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

    var _mcPerf = window.__UNO_PERF || {};
    var _mcFast = !!(_mcPerf.isMobile || _mcPerf.isSoftwareGl);
    var _mcFab = (!_mcFast && tex && tex.fabricNormal) ? tex.fabricNormal : null;
    var _mcPlast = (!_mcFast && tex && tex.plastic) ? tex.plastic.normalMap : null;
    var _mcMetalN = (!_mcFast && tex && tex.metal) ? tex.metal.normalMap : null;
    var _mcMetalR = (!_mcFast && tex && tex.metal) ? tex.metal.roughnessMap : null;
    var _mcWood = (!_mcFast && tex && tex.wood) ? tex.wood : null;

    var overallMat = new THREE.MeshStandardMaterial({
      color: 0x20354f, normalMap: _mcFab, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.90, metalness: 0.02,
    });
    var shirtMat = new THREE.MeshStandardMaterial({
      color: 0x5c646d, normalMap: _mcFab, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.92, metalness: 0.0,
    });
    var skinMat = new THREE.MeshStandardMaterial({ color: 0xc28e6b, roughness: 0.58, metalness: 0.0 });
    var bootMat = new THREE.MeshStandardMaterial({
      color: 0x1b1917, normalMap: _mcPlast, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.44, metalness: 0.08,
    });
    var beltMat = new THREE.MeshStandardMaterial({
      color: 0x3b281c, normalMap: _mcPlast, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.58, metalness: 0.12,
    });
    var capMat = new THREE.MeshStandardMaterial({
      color: 0x7c1c22, normalMap: _mcFab, normalScale: new THREE.Vector2(0.65, 0.65), roughness: 0.86, metalness: 0.02,
    });
    var gloveMat = new THREE.MeshStandardMaterial({
      color: 0x26292e, normalMap: _mcPlast, normalScale: new THREE.Vector2(0.45, 0.45), roughness: 0.78,
    });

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

    var _tmpVec3 = new THREE.Vector3();
    // Hand anchor quaternion aligning gun axes (+X right, +Y up, +Z back) to rHand local (+Y, +Z, +X)
    var GLB_HAND_QUAT = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(0, 0, 1),
        new THREE.Vector3(1, 0, 0)
      )
    );
    var FB_HAND_QUAT = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));

    // Unified hand mount parented directly to the character's right hand (GLB rHand or fallback ra.el)!
    var handMount = new THREE.Group();
    handMount.position.set(0, -0.25, 0.02);
    handMount.quaternion.copy(FB_HAND_QUAT);
    ra.el.add(handMount);

    // Composite 3D equipped weapons (Pistola, Doze/Shotgun, SMG) — grip centered at (0,0,0) right inside palm!
    var weaponMount = new THREE.Group();
    weaponMount.visible = false;
    var gunSteel = new THREE.MeshStandardMaterial({
      color: 0x262d36,
      normalMap: _mcMetalN,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: _mcMetalR,
      roughness: _mcMetalR ? 0.78 : 0.24,
      metalness: 0.94,
      envMapIntensity: 1.55,
    });
    var gunChrome = new THREE.MeshStandardMaterial({
      color: 0xd1d5db,
      normalMap: _mcMetalN,
      normalScale: new THREE.Vector2(0.25, 0.25),
      roughnessMap: _mcMetalR,
      roughness: _mcMetalR ? 0.52 : 0.14,
      metalness: 0.98,
      envMapIntensity: 1.65,
    });
    var gunDark = new THREE.MeshStandardMaterial({
      color: 0x111418,
      normalMap: _mcPlast,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.56,
      metalness: 0.28,
    });
    var gunWood = new THREE.MeshStandardMaterial({
      color: _mcWood ? 0xa67652 : 0x6b3e22,
      map: _mcWood ? _mcWood.map : null,
      normalMap: _mcWood ? _mcWood.normalMap : null,
      roughnessMap: _mcWood ? _mcWood.roughnessMap : null,
      roughness: _mcWood ? 1.0 : 0.68,
      metalness: 0.04,
    });

    // Pistola 9mm (slide serrations, ejection port, sights, trigger guard, angled grip centered at 0,0,0)
    var gPistol = new THREE.Group();
    gPistol.position.set(0, 0.056, -0.002);
    var pSlide = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.054, 0.25), gunSteel);
    pSlide.position.set(0, 0.036, -0.105); gPistol.add(pSlide);
    var pFrame = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.034, 0.21), gunDark);
    pFrame.position.set(0, 0.002, -0.09); gPistol.add(pFrame);
    var pEject = new THREE.Mesh(new THREE.BoxGeometry(0.051, 0.020, 0.056), gunChrome);
    pEject.position.set(0, 0.044, -0.08); gPistol.add(pEject);
    var pSight = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.016, 0.014), gunChrome);
    pSight.position.set(0, 0.070, -0.212); gPistol.add(pSight);
    var pGrip = new THREE.Mesh(new THREE.BoxGeometry(0.040, 0.145, 0.058), gunDark);
    pGrip.position.set(0, -0.056, 0.002); pGrip.rotation.x = 0.24; gPistol.add(pGrip);
    var pGuard = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.040, 0.062), gunDark);
    pGuard.position.set(0, -0.028, -0.062); gPistol.add(pGuard);
    var pBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.075, 10), gunChrome);
    pBarrel.rotation.x = Math.PI / 2; pBarrel.position.set(0, 0.036, -0.245); gPistol.add(pBarrel);
    var pMuzzle = new THREE.Object3D(); pMuzzle.position.set(0, 0.036, -0.295); gPistol.add(pMuzzle);
    gPistol.visible = false;
    weaponMount.add(gPistol);

    // Espingarda Doze Pump-Action (grip centered at 0,0,0 inside right hand palm!)
    var gShotgun = new THREE.Group();
    gShotgun.position.set(0, 0.054, -0.068);
    var shBody = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.082, 0.35), gunSteel);
    shBody.position.set(0, 0.022, -0.06); gShotgun.add(shBody);
    var shBolt = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.026, 0.092), gunChrome);
    shBolt.position.set(0, 0.036, -0.08); gShotgun.add(shBolt);
    var shBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.60, 10), gunSteel);
    shBarrel.rotation.x = Math.PI / 2; shBarrel.position.set(0, 0.044, -0.46); gShotgun.add(shBarrel);
    var shBead = new THREE.Mesh(new THREE.SphereGeometry(0.010, 6, 6), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
    shBead.position.set(0, 0.066, -0.74); gShotgun.add(shBead);
    var shTube = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.46, 10), gunDark);
    shTube.rotation.x = Math.PI / 2; shTube.position.set(0, 0.004, -0.38); gShotgun.add(shTube);
    var shPump = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.066, 0.19), gunWood);
    shPump.position.set(0, 0.002, -0.36); gShotgun.add(shPump);
    var shStock = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.112, 0.31), gunWood);
    shStock.position.set(0, -0.022, 0.24); shStock.rotation.x = -0.16; gShotgun.add(shStock);
    var shGrip = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.125, 0.056), gunWood);
    shGrip.position.set(0, -0.054, 0.068); shGrip.rotation.x = 0.28; gShotgun.add(shGrip);
    var shMuzzle = new THREE.Object3D(); shMuzzle.position.set(0, 0.044, -0.77); gShotgun.add(shMuzzle);
    gShotgun.visible = false;
    weaponMount.add(gShotgun);

    // Submetralhadora SMG Tactical (grip centered at 0,0,0 inside right hand palm!)
    var gSmg = new THREE.Group();
    gSmg.position.set(0, 0.056, -0.010);
    var smBody = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.090, 0.33), gunDark);
    smBody.position.set(0, 0.022, -0.10); gSmg.add(smBody);
    var smTop = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.024, 0.27), gunSteel);
    smTop.position.set(0, 0.074, -0.09); gSmg.add(smTop);
    var smDot = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.036, 0.050), gunSteel);
    smDot.position.set(0, 0.100, -0.05); gSmg.add(smDot);
    var smLens = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, 0.010), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    smLens.position.set(0, 0.102, -0.072); gSmg.add(smLens);
    var smBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.23, 10), gunSteel);
    smBarrel.rotation.x = Math.PI / 2; smBarrel.position.set(0, 0.028, -0.35); gSmg.add(smBarrel);
    var smSupp = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.13, 10), gunDark);
    smSupp.rotation.x = Math.PI / 2; smSupp.position.set(0, 0.028, -0.48); gSmg.add(smSupp);
    var smMag = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.21, 0.054), gunSteel);
    smMag.position.set(0, -0.098, -0.14); smMag.rotation.x = -0.18; gSmg.add(smMag);
    var smGrip = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.135, 0.056), gunDark);
    smGrip.position.set(0, -0.056, 0.01); smGrip.rotation.x = 0.22; gSmg.add(smGrip);
    var smStock = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.068, 0.23), gunSteel);
    smStock.position.set(0, 0.024, 0.18); gSmg.add(smStock);
    var smMuzzle = new THREE.Object3D(); smMuzzle.position.set(0, 0.028, -0.56); gSmg.add(smMuzzle);
    gSmg.visible = false;
    weaponMount.add(gSmg);

    handMount.add(weaponMount);

    // Composite 3D Consumable Product Props (Can, Bottle, Coffee Cup, Snack Bag, Chocolate Bar, Milk Carton)
    var consumeMount = new THREE.Group();
    consumeMount.visible = false;
    handMount.add(consumeMount);

    var pAlumMat = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.22, metalness: 0.90 });
    var pMainMat = new THREE.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.34, metalness: 0.35 });
    var pAccMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.42, metalness: 0.18 });
    var pCapMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45, metalness: 0.08 });
    var pGlassMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.18, metalness: 0.12, transparent: true, opacity: 0.88 });

    // 1. Energy / Soda Can (with flip-up pull tab)
    var cCan = new THREE.Group();
    var canBody = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.155, 14), pMainMat);
    cCan.add(canBody);
    var canBand = new THREE.Mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.056, 14), pAccMat);
    canBand.position.y = 0.008; cCan.add(canBand);
    var canTop = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.036, 0.016, 14), pAlumMat);
    canTop.position.y = 0.082; cCan.add(canTop);
    var canBot = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.031, 0.014, 14), pAlumMat);
    canBot.position.y = -0.082; cCan.add(canBot);
    var canTabPivot = new THREE.Group();
    canTabPivot.position.set(0, 0.092, -0.006);
    var canTab = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.005, 0.028), pAlumMat);
    canTab.position.z = 0.010; canTabPivot.add(canTab);
    cCan.add(canTabPivot);
    consumeMount.add(cCan);

    // 2. Plastic Bottle (with twisting/lifting screw cap)
    var cBottle = new THREE.Group();
    var bBody = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.040, 0.155, 14), pGlassMat);
    bBody.position.y = -0.018; cBottle.add(bBody);
    var bLabel = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.042, 0.068, 14), pMainMat);
    bLabel.position.y = -0.014; cBottle.add(bLabel);
    var bShoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.042, 0.055, 14), pGlassMat);
    bShoulder.position.y = 0.085; cBottle.add(bShoulder);
    var bCapPivot = new THREE.Group();
    bCapPivot.position.set(0, 0.122, 0);
    var bCap = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.024, 12), pCapMat);
    bCapPivot.add(bCap);
    cBottle.add(bCapPivot);
    consumeMount.add(cBottle);

    // 3. Coffee Cup (with heat sleeve & dark sip lid)
    var cCup = new THREE.Group();
    var cupBody = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.032, 0.135, 14), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.72 }));
    cCup.add(cupBody);
    var cupSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.036, 0.056, 14), pAccMat);
    cupSleeve.position.y = -0.005; cCup.add(cupSleeve);
    var cupLid = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.046, 0.020, 14), pMainMat);
    cupLid.position.y = 0.074; cCup.add(cupLid);
    consumeMount.add(cCup);

    // 4. Snack / Chips Bag (with peeling top strip)
    var cBag = new THREE.Group();
    var bagBody = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.175, 0.052), pMainMat);
    cBag.add(bagBody);
    var bagBand = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.058, 0.055), pAccMat);
    bagBand.position.y = 0.005; cBag.add(bagBand);
    var bagTopPivot = new THREE.Group();
    bagTopPivot.position.set(0, 0.088, 0.012);
    var bagTop = new THREE.Mesh(new THREE.BoxGeometry(0.118, 0.028, 0.022), pMainMat);
    bagTop.position.set(0, 0.014, -0.012); bagTopPivot.add(bagTop);
    cBag.add(bagTopPivot);
    consumeMount.add(cBag);

    // 5. Chocolate Bar / Cookie Pack (with sliding foil wrapper)
    var cBar = new THREE.Group();
    var barInside = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.140, 0.022), new THREE.MeshStandardMaterial({ color: 0x4b2a14, roughness: 0.62 }));
    cBar.add(barInside);
    var barFoil = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.112, 0.026), pMainMat);
    barFoil.position.y = -0.018; cBar.add(barFoil);
    var barAcc = new THREE.Mesh(new THREE.BoxGeometry(0.060, 0.032, 0.028), pAccMat);
    barAcc.position.y = -0.010; barFoil.add(barAcc);
    consumeMount.add(cBar);

    // 6. Milk Carton (with flip spout cap)
    var cCarton = new THREE.Group();
    var ctBody = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.175, 0.072), pMainMat);
    cCarton.add(ctBody);
    var ctBand = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.065, 0.075), pAccMat);
    ctBand.position.y = -0.01; cCarton.add(ctBand);
    var ctCapPivot = new THREE.Group();
    ctCapPivot.position.set(0, 0.092, -0.012);
    var ctCap = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.018, 10), pCapMat);
    ctCap.position.y = 0.008; ctCapPivot.add(ctCap);
    cCarton.add(ctCapPivot);
    consumeMount.add(cCarton);

    var consumeParts = {
      can: cCan, bottle: cBottle, cup: cCup, bag: cBag, bar: cBar, carton: cCarton,
    };

    function resetConsumePartAnim() {
      canTabPivot.rotation.x = 0;
      bCapPivot.position.set(0, 0.122, 0);
      bCapPivot.rotation.set(0, 0, 0);
      bagTopPivot.rotation.x = 0;
      barFoil.position.y = -0.018;
      ctCapPivot.rotation.x = 0;
      ctCapPivot.position.set(0, 0.092, -0.012);
    }

    function syncWeaponVis() {
      var w = st.weapon;
      var busyConsume = !!(st.consume && st.consume.t < st.consume.dur);
      var show = !!w && !st.carrying && !busyConsume;
      weaponMount.visible = show;
      gPistol.visible = show && w === "pistol";
      gShotgun.visible = show && w === "shotgun";
      gSmg.visible = show && w === "smg";
    }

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
            window._sharedPlayerGlbScene = gltf.scene;
            glbRig = buildAutoSkinnedGlb(gltf.scene);
            root.add(glbRig.holder);
            // Attach handMount rigidly to the GLB avatar's real right hand palm bone!
            glbRig.bones.rHand.add(handMount);
            handMount.position.set(-0.088, -0.022, 0.008);
            handMount.quaternion.copy(GLB_HAND_QUAT);
            handMount.scale.setScalar(1 / 0.90);
            rig.visible = false;
            usingGlb = true;
            if (pendingOutfit) applyGlbOutfit(pendingOutfit[0], pendingOutfit[1]);
            if (Array.isArray(window._playerGlbWaiters)) {
              var ws = window._playerGlbWaiters.slice();
              window._playerGlbWaiters.length = 0;
              for (var wi = 0; wi < ws.length; wi++) {
                try { ws[wi](gltf.scene); } catch (_e) {}
              }
            }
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
      crouching: false, punchT: 0, punchHand: 1, pushT: 0, carrying: null, weapon: null, shootT: 0, aimHoldT: 0, aimBlend: 0,
      consume: null,
      coyoteT: 0, jumpBufT: 0, landSquash: 0, leanBank: 0,
      wetTimer: 0, inPool: false, inOcean: false, swimming: false, oceanDepth: 0, energyBoostT: 0, _lastPoolSplash: 0,
      knockdownT: 0, fallAngle: 0,
    };

    // Apply smooth anatomical animation to the auto-skinned player.glb bones!
    // Remember: inside glbRig.holder (+Z forward), +X is Left, -X is Right.
    // Lowering T-pose arms down to sides: lArm.z = -1.36, rArm.z = +1.36.
    function poseGlbLocomotion(dt, cAmt, runRatio, airBlend, s) {
      var b = glbRig.bones;
      var k = Math.min(1, dt * 13);

      var mov = st.speed > 0.25 && !st.airborne;
      var bobWalk = mov ? Math.cos(st.phase * 2) * (0.018 + runRatio * 0.018) : Math.sin(st.phase) * 0.006;
      var hipsY = 0.98 - cAmt * 0.28 - st.landSquash * 0.08 + bobWalk;
      var spineX = cAmt * 0.28 + (st.airborne ? 0.12 : (mov ? 0.04 + runRatio * 0.11 : 0));
      var spineY = 0;
      var spineZ = st.leanBank * 0.85;

      var lThighX = 0, rThighX = 0, lShinX = 0, rShinX = 0;
      var lArmX = 0, rArmX = 0, lArmZ = -1.46, rArmZ = 1.46;
      var lForeY = -0.14, rForeY = 0.14;
      var lForeZ = 0, rForeZ = 0;
      var rHandX = 0, rHandY = 0, rHandZ = 0;
      var rFingZ = 0.22; // Relaxed open hand when unarmed
      var headX = -spineX * 0.45;

      if (st.airborne) {
        lThighX = -0.40; rThighX = 0.22;
        lShinX = 0.72;   rShinX = 0.42;
        lArmX = st.carrying ? -1.15 : 0.30;
        rArmX = st.carrying ? -1.15 : 0.30;
        lArmZ = st.carrying ? -0.95 : -1.24;
        rArmZ = st.carrying ? 0.95 : 1.24;
        lForeY = st.carrying ? -0.95 : -0.38;
        rForeY = st.carrying ? 0.95 : 0.38;
      } else if (mov) {
        // Biomechanical gait: thigh swings cleanly; knee bends ONLY during swing-through, straightens at heel strike!
        var strideAmp = (0.28 + runRatio * 0.34) * (cAmt ? 0.72 : 1.0);
        lThighX = -s * strideAmp - cAmt * 0.50;
        rThighX = s * strideAmp - cAmt * 0.50;
        var lSwing = Math.max(0, Math.sin(st.phase - 1.15));
        var rSwing = Math.max(0, Math.sin(st.phase + Math.PI - 1.15));
        lShinX = 0.06 + lSwing * (0.38 + runRatio * 0.36) + cAmt * 0.72;
        rShinX = 0.06 + rSwing * (0.38 + runRatio * 0.36) + cAmt * 0.72;
        // Relaxed contralateral arm swing (arms stay comfortably close to ribs)
        var armAmp = 0.26 + runRatio * 0.34;
        lArmX = s * armAmp;
        rArmX = -s * armAmp;
        lForeY = -(0.18 + Math.max(0, -s) * 0.24 + runRatio * 0.38);
        rForeY = (0.18 + Math.max(0, s) * 0.24 + runRatio * 0.38);
        spineY = -s * (0.055 + runRatio * 0.055);
        spineZ += s * (0.018 + runRatio * 0.016);
      } else {
        lThighX = -cAmt * 0.54;
        rThighX = -cAmt * 0.54;
        lShinX = cAmt * 0.84;
        rShinX = cAmt * 0.84;
      }

      // Upper-body action overlays (Carry, Consume Product, Aim/Shoot, Push, Punch, Pool/Ocean Swim)
      if ((st.inPool || st.swimming) && !st.carrying && !st.weapon && !st.consume) {
        if (st.swimming) {
          var swPhase = st.phase * 1.45;
          var swS = Math.sin(swPhase);
          lArmX = -1.65 + swS * 0.85;
          rArmX = -1.65 - swS * 0.85;
          lArmZ = -0.68 - Math.max(0, Math.cos(swPhase)) * 0.55;
          rArmZ = 0.68 + Math.max(0, -Math.cos(swPhase)) * 0.55;
          lForeY = -0.25;
          rForeY = 0.25;
          lThighX = Math.sin(swPhase * 1.8) * 0.42;
          rThighX = -Math.sin(swPhase * 1.8) * 0.42;
          lShinX = 0.22 + Math.max(0, -Math.sin(swPhase * 1.8)) * 0.35;
          rShinX = 0.22 + Math.max(0, Math.sin(swPhase * 1.8)) * 0.35;
        } else {
          var swimW = Math.sin(st.phase * 0.9);
          lArmX = -0.35 + swimW * 0.35;
          rArmX = -0.35 - swimW * 0.35;
          lArmZ = -1.02 - Math.abs(swimW) * 0.16;
          rArmZ = 1.02 + Math.abs(swimW) * 0.16;
          lForeY = -0.36;
          rForeY = 0.36;
        }
      }
      if (st.carrying) {
        lArmX = -1.08; rArmX = -1.08;
        lArmZ = -1.18; rArmZ = 1.18;
        lForeY = -1.05; rForeY = 1.05;
        rFingZ = 0.95;
      } else if (st.consume) {
        var ct = st.consume.t;
        var isDrink = st.consume.action === 'drink';
        rFingZ = 1.08;
        if (ct < 0.50) {
          // Phase 1: Reach out & grab product from shelf/counter
          var u1 = smoothstep(0.0, 0.45, ct);
          rArmX = lerp(rArmX, -1.05, u1);
          rArmZ = lerp(rArmZ, 1.48, u1);
          rForeY = lerp(rForeY, 0.10, u1);
          rForeZ = lerp(0, 0.15, u1);
          spineX = lerp(spineX, 0.12, u1);
          headX = lerp(headX, 0.16, u1);
        } else if (ct < 1.20) {
          // Phase 2: Bring product to chest & open with both hands (pull tab / twist cap / tear bag)
          var u2 = smoothstep(0.50, 0.78, ct);
          var openJig = Math.sin(clamp01((ct - 0.72) / 0.42) * Math.PI * 3) * 0.10;
          rArmX = lerp(-1.05, -0.95, u2);
          rArmZ = lerp(1.48, 1.25, u2);
          rForeY = lerp(0.10, 0.0, u2);
          rForeZ = lerp(0.15, 1.05, u2);
          lArmX = lerp(lArmX, -0.95 - openJig, u2);
          lArmZ = lerp(lArmZ, -1.25, u2);
          lForeY = lerp(lForeY, 0.0, u2);
          lForeZ = lerp(0, -1.05 + openJig * 0.6, u2);
          spineX = lerp(spineX, 0.08, u2);
          headX = lerp(headX, 0.22, u2);
        } else if (ct < 2.32) {
          // Phase 3: Lift right hand to mouth and drink (tilt head back) or eat (chew nods!)
          var u3 = smoothstep(1.20, 1.48, ct);
          var sipPhase = clamp01((ct - 1.40) / 0.88);
          var sipPulse = Math.sin(sipPhase * Math.PI * 2);
          if (isDrink) {
            rArmX = lerp(-0.95, -2.02 - Math.max(0, sipPulse) * 0.12, u3);
            rArmZ = lerp(1.25, 1.30, u3);
            rForeY = 0;
            rForeZ = lerp(1.05, 1.52, u3);
            rHandZ = lerp(0, 0.35 + Math.max(0, sipPulse) * 0.22, u3);
            headX = lerp(headX, -0.26 - Math.max(0, sipPulse) * 0.14, u3);
          } else {
            var chew = Math.sin(sipPhase * Math.PI * 4) * 0.08;
            rArmX = lerp(-0.95, -1.94 + chew * 0.6, u3);
            rArmZ = lerp(1.25, 1.32, u3);
            rForeY = 0;
            rForeZ = lerp(1.05, 1.54, u3);
            rHandZ = lerp(0, 0.18 + chew, u3);
            headX = lerp(headX, 0.06 + chew * 1.1, u3);
          }
          // Left arm relaxes gently down while eating/drinking
          lArmX = lerp(-0.95, -0.18, u3);
          lArmZ = lerp(-1.25, -1.42, u3);
          lForeZ = lerp(-1.05, -0.12, u3);
          spineX = lerp(spineX, isDrink ? -0.06 : 0.04, u3);
        } else {
          // Phase 4: Smoothly lower arm back to idle/walk pose
          var u4 = smoothstep(2.32, 2.75, ct);
          rArmX = lerp(isDrink ? -2.02 : -1.94, rArmX, u4);
          rArmZ = lerp(1.30, rArmZ, u4);
          rForeZ = lerp(1.52, 0, u4);
          rFingZ = lerp(1.08, 0.22, u4);
          headX = lerp(isDrink ? -0.24 : 0.06, headX, u4);
        }
      } else if (st.weapon && !st.carrying) {
        var ab = st.aimBlend || 0;
        var recG = st.shootT > 0 ? Math.sin((st.shootT / 0.20) * Math.PI) : 0;
        // Real hand curls tightly around weapon grip; arm lowers cleanly to low-ready or snaps to straight aim!
        rFingZ = 1.48;
        var walkSwingR = mov ? -s * 0.10 : 0;
        rArmX = lerp(-0.72 + walkSwingR, -1.52 - recG * 0.18, ab);
        rArmZ = lerp(1.44, 1.54, ab);
        rForeY = lerp(0.16, 0.04, ab);
        rForeZ = 0;
        rHandZ = recG * 0.14;
        if (st.weapon === "shotgun" || st.weapon === "smg") {
          var walkSwingL = mov ? s * 0.08 : 0;
          lArmX = lerp(-0.56 + walkSwingL, -1.32 - recG * 0.12, ab);
          lArmZ = lerp(-1.38, -1.24, ab);
          lForeY = lerp(-0.18, 0.05, ab);
          lForeZ = lerp(-0.22, -0.82, ab);
        }
      } else if (st.pushT > 0) {
        var pEnv = Math.sin((st.pushT / 0.34) * Math.PI);
        lArmX = lerp(lArmX, -1.42, pEnv);
        rArmX = lerp(rArmX, -1.42, pEnv);
        lForeY = lerp(lForeY, -0.18, pEnv);
        rForeY = lerp(rForeY, 0.18, pEnv);
        spineX = lerp(spineX, 0.28, pEnv);
      } else if (st.punchT > 0) {
        var jEnv = Math.sin((st.punchT / 0.28) * Math.PI);
        rFingZ = lerp(0.22, 1.42, jEnv);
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
      b.head.rotation.x = lerp(b.head.rotation.x, headX, k);
      b.head.rotation.y = lerp(b.head.rotation.y, -spineY * 0.72, k);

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
      b.lFore.rotation.z = lerp(b.lFore.rotation.z, lForeZ, k);
      b.rFore.rotation.z = lerp(b.rFore.rotation.z, rForeZ, k);
      b.rHand.rotation.x = lerp(b.rHand.rotation.x, rHandX, k);
      b.rHand.rotation.y = lerp(b.rHand.rotation.y, rHandY, k);
      b.rHand.rotation.z = lerp(b.rHand.rotation.z, rHandZ, k);
      b.rFingers.rotation.z = lerp(b.rFingers.rotation.z, rFingZ, k);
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
        if (st.consume) { st.consume = null; consumeMount.visible = false; syncWeaponVis(); }
        st.punchHand *= -1;
        st.punchT = 0.28;
        return true;
      },
      push: function () {
        if (!st.visible || st.carrying) return false;
        if (st.consume) { st.consume = null; consumeMount.visible = false; syncWeaponVis(); }
        st.pushT = 0.34;
        return true;
      },
      playConsume: function (spec) {
        if (!st.visible || st.carrying) return false;
        var kind = (spec && consumeParts[spec.kind]) ? spec.kind : 'can';
        var action = (spec && spec.action) ? spec.action : ((kind === 'bag' || kind === 'bar') ? 'eat' : 'drink');
        pMainMat.color.setHex((spec && spec.color != null) ? spec.color : 0x84cc16);
        pAccMat.color.setHex((spec && spec.accent != null) ? spec.accent : 0x111827);
        pCapMat.color.setHex((spec && spec.cap != null) ? spec.cap : ((spec && spec.accent != null) ? spec.accent : 0xef4444));
        pGlassMat.color.setHex((spec && spec.liquid != null) ? spec.liquid : 0xe0f2fe);
        for (var pk in consumeParts) consumeParts[pk].visible = (pk === kind);
        resetConsumePartAnim();
        st.consume = {
          kind: kind, action: action,
          t: 0, dur: 2.75,
          opened: false, consumed: false,
        };
        consumeMount.visible = false; // appears as player's hand reaches out at t >= 0.16s!
        syncWeaponVis();
        return true;
      },
      isConsuming: function () { return !!st.consume; },
      setCarrying: function (info) {
        st.carrying = info || null;
        if (info) {
          if (st.consume) { st.consume = null; consumeMount.visible = false; }
          cSkinMat.color.setHex(info.skinHex != null ? info.skinHex : 0xc8926e);
          cShirtMat.color.setHex(info.shirtHex != null ? info.shirtHex : 0xd64545);
          cPantsMat.color.setHex(info.pantsHex != null ? info.pantsHex : 0x1f2d42);
          cHairMat.color.setHex(info.hairHex != null ? info.hairHex : 0x1c1512);
          carryGroup.scale.setScalar(info.isChild ? 0.72 : 0.94);
          carryGroup.visible = true;
        } else {
          carryGroup.visible = false;
        }
        syncWeaponVis();
      },
      getCarrying: function () { return st.carrying; },
      setWeapon: function (weaponId) {
        st.weapon = weaponId || null;
        syncWeaponVis();
      },
      getWeapon: function () { return st.weapon; },
      isWet: function () { return st.wetTimer > 0.1; },
      isInPool: function () { return !!st.inPool; },
      isInOcean: function () { return !!st.inOcean; },
      isSwimming: function () { return !!st.swimming; },
      isKnockedDown: function () { return st.knockdownT > 0; },
      knockDown: function (sec, vx, vz) {
        if (st.consume) { st.consume = null; consumeMount.visible = false; }
        st.carrying = null;
        carryGroup.visible = false;
        st.crouching = false;
        st.knockdownT = Math.max(st.knockdownT || 0, sec || 2.0);
        st.fallAngle = Math.max(st.fallAngle || 0, 0.14);
        st.vx = vx || 0;
        st.vz = vz || 0;
        st.speed = Math.hypot(st.vx, st.vz);
        syncWeaponVis();
      },
      setEnergyBoost: function (sec) { st.energyBoostT = Math.max(st.energyBoostT || 0, sec || 18); },
      getEnergyBoost: function () { return st.energyBoostT || 0; },
      triggerShot: function () {
        if (!st.visible || !st.weapon || st.carrying) return false;
        if (st.consume) { st.consume = null; consumeMount.visible = false; syncWeaponVis(); }
        st.shootT = 0.20;
        st.aimHoldT = 2.4;
        return true;
      },
      getMuzzleWorldPos: function () {
        var tip = st.weapon === "shotgun" ? shMuzzle : st.weapon === "smg" ? smMuzzle : pMuzzle;
        if (tip && weaponMount.visible) {
          root.updateMatrixWorld(true);
          tip.getWorldPosition(_tmpVec3);
          return { x: _tmpVec3.x, y: _tmpVec3.y, z: _tmpVec3.z };
        }
        var fw = st.weapon === "shotgun" ? 1.05 : st.weapon === "smg" ? 0.86 : 0.68;
        var sy = st.y + (st.crouching ? 0.98 : 1.28);
        var cY = Math.cos(st.yaw), sY = Math.sin(st.yaw);
        return {
          x: st.x + 0.24 * cY - fw * sY,
          y: sy,
          z: st.z - 0.24 * sY - fw * cY,
        };
      },
      update: function (dt, mx, mz, running, world, sound, uno, traffic) {
        if (!st.visible) return;
        if (st.punchT > 0) st.punchT = Math.max(0, st.punchT - dt);
        if (st.shootT > 0) st.shootT = Math.max(0, st.shootT - dt);
        if (st.aimHoldT > 0) st.aimHoldT = Math.max(0, st.aimHoldT - dt);
        if (st.consume) {
          st.consume.t += dt;
          var ctU = st.consume.t;
          // Show product in hand as player grabs it from shelf/counter
          consumeMount.visible = ctU >= 0.16 && ctU < 2.68;
          // Orient product upright inside palm; wrist & arm rotation naturally tilt the rim toward the mouth!
          consumeMount.position.set(0, 0.012, -0.012);
          consumeMount.rotation.set(0, 0, 0);
          // Articulated opening animation (tab flip / cap twist / wrapper tear)
          if (ctU >= 0.68) {
            var op = clamp01((ctU - 0.68) / 0.36);
            if (!st.consume.opened) {
              st.consume.opened = true;
              if (sound) {
                if (st.consume.kind === 'can' || st.consume.kind === 'bottle' || st.consume.kind === 'carton') {
                  if (sound.playOpenCan) sound.playOpenCan();
                } else {
                  if (sound.playOpenPack) sound.playOpenPack();
                }
              }
            }
            if (st.consume.kind === 'can') canTabPivot.rotation.x = -op * 1.45;
            else if (st.consume.kind === 'bottle') {
              bCapPivot.position.y = 0.122 + op * 0.042;
              bCapPivot.position.x = op * 0.022;
              bCapPivot.rotation.y = op * Math.PI * 2.5;
              bCapPivot.rotation.z = -op * 0.55;
            } else if (st.consume.kind === 'bag') {
              bagTopPivot.rotation.x = op * 1.25;
            } else if (st.consume.kind === 'bar') {
              barFoil.position.y = -0.018 - op * 0.048;
            } else if (st.consume.kind === 'carton') {
              ctCapPivot.rotation.x = -op * 1.35;
              ctCapPivot.position.y = 0.092 + op * 0.012;
            }
          }
          // Trigger sip / crunch sound when container reaches the mouth!
          if (ctU >= 1.42 && !st.consume.consumed) {
            st.consume.consumed = true;
            if (sound) {
              if (st.consume.action === 'drink' && sound.playDrink) sound.playDrink();
              else if (st.consume.action === 'eat' && sound.playEat) sound.playEat();
            }
          }
          if (ctU >= st.consume.dur) {
            st.consume = null;
            consumeMount.visible = false;
            resetConsumePartAnim();
            syncWeaponVis();
          }
        }
        var wantAim = (st.weapon && !st.carrying && !st.consume && st.aimHoldT > 0) ? 1 : 0;
        st.aimBlend = lerp(st.aimBlend || 0, wantAim, Math.min(1, dt * (wantAim ? 16 : 5.5)));
        if (st.pushT > 0) st.pushT = Math.max(0, st.pushT - dt);
        if (st.jumpBufT > 0) st.jumpBufT = Math.max(0, st.jumpBufT - dt);
        if (st.coyoteT > 0) st.coyoteT = Math.max(0, st.coyoteT - dt);
        st.landSquash *= Math.exp(-9.0 * dt);
        if (st.energyBoostT > 0) st.energyBoostT = Math.max(0, st.energyBoostT - dt);
        if (st.wetTimer > 0 && !st.inPool && !st.inOcean) st.wetTimer = Math.max(0, st.wetTimer - dt);

        var curPool = (world && world.isInPool) ? world.isInPool(st.x, st.z) : null;
        var curOcean = (world && world.isInOcean) ? world.isInOcean(st.x, st.z) : null;
        var wasWetWater = st.inPool || st.inOcean;
        st.inPool = !!curPool;
        st.inOcean = !!curOcean;
        st.oceanDepth = curOcean ? curOcean.depth : 0;
        st.swimming = !!(curOcean && curOcean.depth > 0.72);
        if (st.inPool || st.inOcean) {
          st.wetTimer = 26.0;
          if (!wasWetWater && sound && sound.playWater) sound.playWater();
        }
        // Subtle glossy wet sheen on clothes when damp from the pool or sea!
        var wetFrac = Math.min(1, st.wetTimer / 18.0);
        if (glbRig && glbRig.outfitMats) {
          if (glbRig.outfitMats.top) glbRig.outfitMats.top.roughness = 0.62 - wetFrac * 0.36;
          if (glbRig.outfitMats.bottom) glbRig.outfitMats.bottom.roughness = 0.64 - wetFrac * 0.36;
        }
        shirtMat.roughness = 0.88 - wetFrac * 0.52;
        overallMat.roughness = 0.85 - wetFrac * 0.52;

        // Knocked down on ground after motorcycle crash (slides to a stop, lies flat, then gets back up!)
        if (st.knockdownT > 0) {
          st.knockdownT = Math.max(0, st.knockdownT - dt);
          var dampKd = Math.exp(-5.2 * dt);
          st.vx *= dampKd; st.vz *= dampKd;
          st.speed = Math.hypot(st.vx, st.vz);
          var kNx = st.x + st.vx * dt, kNz = st.z + st.vz * dt;
          var kCol = world.collide(kNx, kNz, 0.42, null, st.y);
          st.x = kCol.x; st.z = kCol.z;
          st.y = world.groundY(st.x, st.z);
          st.fallAngle = lerp(st.fallAngle, st.knockdownT > 0.35 ? 1.50 : 0.0, Math.min(1, dt * 8.5));
          if (usingGlb && glbRig) {
            glbRig.holder.rotation.x = st.fallAngle;
            glbRig.holder.position.y = st.fallAngle * 0.14;
            glbRig.bones.lArm.rotation.z = -1.25; glbRig.bones.rArm.rotation.z = 1.25;
            glbRig.bones.lThigh.rotation.x = -0.18; glbRig.bones.rThigh.rotation.x = 0.12;
          } else {
            rig.rotation.x = st.fallAngle;
            rig.position.y = st.fallAngle * 0.14;
          }
          root.position.set(st.x, st.y, st.z);
          root.rotation.y = st.yaw;
          ao.visible = true;
          ao.position.y = 0.025;
          weaponMount.visible = false;
          return;
        }
        if (st.fallAngle > 0.01) {
          st.fallAngle = lerp(st.fallAngle, 0, Math.min(1, dt * 9.0));
          if (usingGlb && glbRig) {
            glbRig.holder.rotation.x = st.fallAngle;
            glbRig.holder.position.y = st.fallAngle * 0.14;
          } else {
            rig.rotation.x = st.fallAngle;
            rig.position.y = st.fallAngle * 0.14;
          }
        }

        var len = Math.hypot(mx, mz);
        var baseMax = running ? 10.8 : 4.8;
        if (st.energyBoostT > 0) baseMax *= 1.38;
        if (st.swimming) baseMax *= (running ? 0.68 : 0.74);
        else if (st.inPool || (st.inOcean && st.oceanDepth > 0.25)) baseMax *= 0.64;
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
        var nextPool = (world && world.isInPool) ? world.isInPool(col.x, col.z) : null;
        var nextOcean = (world && world.isInOcean) ? world.isInOcean(col.x, col.z) : null;
        if (nextPool) {
          targetSurfY = nextPool.waterY - 0.72 + Math.sin(performance.now() * 0.004) * 0.045;
        } else if (nextOcean && nextOcean.depth > 0.72) {
          // Buoyant floating swim height at sea surface!
          targetSurfY = nextOcean.waterY - 1.15 + Math.sin(performance.now() * 0.0032 + col.x * 0.15) * 0.09;
        }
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
          st.phase += dt * (3.6 + Math.min(1, st.speed / 8.5) * 6.8);
          var half = Math.floor(st.phase / Math.PI);
          if (half !== st.lastHalf) { st.lastHalf = half; sound.playStep(); }
        } else {
          st.phase += dt * 1.5;
        }
        var s = Math.sin(st.phase);

        if (usingGlb && glbRig) {
          var wantTilt = st.swimming ? (st.speed > 0.35 ? -0.95 : -0.22) : 0;
          glbRig.holder.rotation.x = lerp(glbRig.holder.rotation.x, wantTilt, Math.min(1, dt * 6.5));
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
          } else if (st.consume) {
            var ctf = st.consume.t;
            var isDrk = st.consume.action === 'drink';
            if (ctf < 0.50) {
              var f1 = smoothstep(0.0, 0.45, ctf);
              ra.sh.rotation.x = lerp(ra.sh.rotation.x, 1.05, f1);
              ra.el.rotation.x = lerp(ra.el.rotation.x, 0.15, f1);
            } else if (ctf < 1.20) {
              var f2 = smoothstep(0.50, 0.78, ctf);
              ra.sh.rotation.x = lerp(1.05, 0.95, f2);
              ra.sh.rotation.z = lerp(0, 0.32, f2);
              ra.el.rotation.x = lerp(0.15, 0.95, f2);
              la.sh.rotation.x = lerp(la.sh.rotation.x, 0.95, f2);
              la.sh.rotation.z = lerp(la.sh.rotation.z, -0.32, f2);
              la.el.rotation.x = lerp(la.el.rotation.x, 0.95, f2);
            } else if (ctf < 2.32) {
              var f3 = smoothstep(1.20, 1.48, ctf);
              var sP = Math.sin(clamp01((ctf - 1.40) / 0.88) * Math.PI * 2);
              ra.sh.rotation.x = lerp(0.95, isDrk ? 1.88 + Math.max(0, sP) * 0.14 : 1.78 + sP * 0.06, f3);
              ra.sh.rotation.z = lerp(0.32, 0.24, f3);
              ra.el.rotation.x = lerp(0.95, 1.38, f3);
              la.sh.rotation.x = lerp(0.95, 0.18, f3);
              la.sh.rotation.z = lerp(-0.32, 0, f3);
              la.el.rotation.x = lerp(0.95, 0.22, f3);
              headPiv.rotation.x = isDrk ? 0.24 + Math.max(0, sP) * 0.12 : -0.06 + sP * 0.06;
            } else {
              var f4 = smoothstep(2.32, 2.75, ctf);
              ra.sh.rotation.x = lerp(1.80, 0, f4);
              ra.el.rotation.x = lerp(1.38, 0, f4);
              headPiv.rotation.x = lerp(isDrk ? 0.24 : 0, 0, f4);
            }
          } else if (st.weapon && !st.carrying) {
            var abF = st.aimBlend || 0;
            var recP = st.shootT > 0 ? Math.sin((st.shootT / 0.20) * Math.PI) : 0;
            ra.sh.rotation.x = lerp(0.72, 1.50 + recP * 0.20, abF);
            ra.el.rotation.x = lerp(0.28, 0.06, abF);
            if (st.weapon === "shotgun" || st.weapon === "smg") {
              la.sh.rotation.x = lerp(0.45, 1.28 + recP * 0.12, abF);
              la.sh.rotation.z = lerp(-0.08, -0.32, abF);
              la.el.rotation.x = lerp(0.32, 0.45, abF);
            }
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

        // Weapon stays rigidly locked inside the character's right hand (zero floating below the hand!)
        root.position.set(st.x, st.y, st.z);
        root.rotation.y = st.yaw;
      },
      // Used during smooth car door entry/exit animation (crouch/step-in effect)
      setPose: function (x, y, z, yaw, crouch) {
        if (st.consume) { st.consume = null; consumeMount.visible = false; }
        weaponMount.visible = false;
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
          b.lFore.rotation.set(0, -0.18, 0);
          b.rFore.rotation.set(0, 0.18, 0);
          b.rHand.rotation.set(0, 0, 0);
          b.rFingers.rotation.set(0, 0, 0.22);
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
        if (st.consume) { st.consume = null; consumeMount.visible = false; }
        weaponMount.visible = false;
        st.x = x; st.y = y; st.z = z; st.yaw = yaw;
        var isBike = kind === 'bike';
        var s = steer || 0;
        var p = pedalPhase || 0;
        ao.visible = false;
        if (usingGlb && glbRig) {
          var b = glbRig.bones;
          glbRig.holder.rotation.z = -(lean || 0);
          glbRig.holder.rotation.x = 0;
          glbRig.holder.position.y = 0;
          b.hips.position.set(0, isBike ? 0.78 : 0.74, isBike ? -0.20 : -0.14);
          b.spine.rotation.set(isBike ? 0.48 : 0.34, -s * 0.14, 0);
          b.head.rotation.x = isBike ? -0.38 : -0.28;
          // Reach cleanly forward onto handlebar grips (no sideways XYZ twist!)
          b.lArm.rotation.set(0, isBike ? -1.20 : -1.16, isBike ? -0.64 : -0.58);
          b.rArm.rotation.set(0, isBike ? 1.20 : 1.16, isBike ? 0.64 : 0.58);
          b.lFore.rotation.set(0, isBike ? -0.18 : -0.22, 0);
          b.rFore.rotation.set(0, isBike ? 0.18 : 0.22, 0);
          b.rHand.rotation.set(0, 0, 0);
          b.rFingers.rotation.set(0, 0, 1.28);
          if (isBike) {
            var swing = Math.sin(p) * 0.38;
            b.lThigh.rotation.set(-1.18 - swing, 0, 0.16);
            b.rThigh.rotation.set(-1.18 + swing, 0, -0.16);
            b.lShin.rotation.x = 1.32 + Math.cos(p) * 0.30;
            b.rShin.rotation.x = 1.32 - Math.cos(p) * 0.30;
          } else {
            b.lThigh.rotation.set(-1.18, 0, 0.22);
            b.rThigh.rotation.set(-1.18, 0, -0.22);
            b.lShin.rotation.x = 1.56;
            b.rShin.rotation.x = 1.56;
          }
        } else {
          rig.rotation.z = lean || 0;
          body.position.y = isBike ? 0.76 : 0.68;
          body.position.z = isBike ? 0.21 : 0.16;
          body.rotation.x = isBike ? -0.44 : -0.32;
          body.rotation.y = s * 0.16;
          la.sh.rotation.set(isBike ? 1.32 : 1.18, s * 0.12, isBike ? -0.14 : -0.14);
          ra.sh.rotation.set(isBike ? 1.32 : 1.18, s * 0.12, isBike ? 0.14 : 0.14);
          la.el.rotation.x = isBike ? 0.20 : 0.24; ra.el.rotation.x = isBike ? 0.20 : 0.24;
          ll.hip.position.set(-0.135, isBike ? 0.72 : 0.62, isBike ? 0.21 : 0.16);
          rl.hip.position.set(0.135, isBike ? 0.72 : 0.62, isBike ? 0.21 : 0.16);
          if (isBike) {
            var sw = Math.sin(p) * 0.38;
            ll.hip.rotation.x = 1.12 + sw; rl.hip.rotation.x = 1.12 - sw;
            ll.hip.rotation.z = -0.16; rl.hip.rotation.z = 0.16;
            ll.knee.rotation.x = -1.28 - Math.cos(p) * 0.30; rl.knee.rotation.x = -1.28 + Math.cos(p) * 0.30;
          } else {
            ll.hip.rotation.x = 1.14; rl.hip.rotation.x = 1.14;
            ll.hip.rotation.z = -0.22; rl.hip.rotation.z = 0.22;
            ll.knee.rotation.x = -1.52; rl.knee.rotation.x = -1.52;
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
          b.rHand.rotation.set(0, 0, 0); b.rFingers.rotation.set(0, 0, 0.22);
        }
        rig.rotation.z = 0;
        body.rotation.set(0, 0, 0);
        body.position.set(0, 0.90, 0);
        headPiv.rotation.set(0, 0, 0);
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
