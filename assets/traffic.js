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

    var vehicles = []; // cars, police, motos, bikes
    var peds = [];     // adults, kids, family NPCs & temp ejected riders
    var beachNpcs = []; // bikini sunbathers, swimmers & playing kids on coastal sands
    var familyGroups = {}; // homeId -> { home, members: [ped, ped, child] }
    var wantedLevel = 0;
    var wantedCoolTimer = 0;
    var policeCatchCd = 0;
    var policeOfficers = [];
    var soundCars = []; // the 4 custom GLB sound-system cars with vibing NPCs inside
    var musicBeat = 0; // live bass energy 0..1 from playing audio
    var musicActive = false; // uniformed cops dismounted from police cars (up to 3 per car)
    var onPlayerShot = null;
    var playerIsDead = false;
    var sirenPhase = 0;
    var onPoliceCatch = null;

    var _tPerf = window.__UNO_PERF || {};
    var _tMobile = _tPerf.isMobile != null
      ? !!_tPerf.isMobile
      : (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
        (window.matchMedia && window.matchMedia('(pointer: coarse)').matches));
    var _tFast = !!(_tMobile || _tPerf.isSoftwareGl);

    var _tFlakeNorm = (!_tFast && tex && tex.paintFlakeNormal) ? tex.paintFlakeNormal : null;
    var _tMetalNorm = (!_tFast && tex && tex.metal) ? tex.metal.normalMap : null;
    var _tMetalRough = (!_tFast && tex && tex.metal) ? tex.metal.roughnessMap : null;
    var _tPlasticNorm = (!_tFast && tex && tex.plastic) ? tex.plastic.normalMap : null;
    var _tPlasticRough = (!_tFast && tex && tex.plastic) ? tex.plastic.roughnessMap : null;
    var _tRubberNorm = (!_tFast && tex && tex.rubber) ? tex.rubber.normalMap : null;
    var _tRubberRough = (!_tFast && tex && tex.rubber) ? tex.rubber.roughnessMap : null;

    function makeCarPaintMat(opts) {
      if (_tFast) {
        return new THREE.MeshStandardMaterial({
          color: opts.color,
          metalness: opts.metalness != null ? Math.min(0.68, opts.metalness) : 0.52,
          roughness: opts.roughness != null ? opts.roughness : 0.24,
          envMapIntensity: 1.08,
        });
      }
      var physOpts = Object.assign({
        clearcoat: 1.0,
        clearcoatRoughness: 0.055,
        normalMap: _tFlakeNorm,
        normalScale: new THREE.Vector2(0.07, 0.07),
        envMapIntensity: 1.55,
      }, opts);
      return new THREE.MeshPhysicalMaterial(physOpts);
    }

    var darkMat = new THREE.MeshStandardMaterial({
      color: 0x191b1e,
      normalMap: _tPlasticNorm,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: _tPlasticRough,
      roughness: _tPlasticRough ? 1.0 : 0.88,
      metalness: 0.06,
    });
    var tireMat = new THREE.MeshStandardMaterial({
      color: 0x151618,
      normalMap: _tRubberNorm,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: _tRubberRough,
      roughness: _tRubberRough ? 1.0 : 0.94,
      metalness: 0.02,
    });
    var glassMat = _tFast
      ? new THREE.MeshStandardMaterial({ color: 0x14222f, roughness: 0.10, metalness: 0.45, transparent: true, opacity: 0.86, envMapIntensity: 1.25 })
      : new THREE.MeshPhysicalMaterial({ color: 0x14222f, roughness: 0.04, metalness: 0.35, clearcoat: 1.0, clearcoatRoughness: 0.03, ior: 1.52, transparent: true, opacity: 0.88, envMapIntensity: 1.72 });
    var chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e6ec,
      normalMap: _tMetalNorm,
      normalScale: new THREE.Vector2(0.25, 0.25),
      roughnessMap: _tMetalRough,
      roughness: _tMetalRough ? 0.58 : 0.14,
      metalness: 0.96,
      envMapIntensity: 1.60,
    });
    var headMat = new THREE.MeshStandardMaterial({ color: 0xfff4d6, emissive: 0xffe4a3, emissiveIntensity: 2.65, roughness: 0.12, metalness: 0.2 });
    var tailMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, emissive: 0xef4444, emissiveIntensity: 2.25, roughness: 0.18, metalness: 0.15 });
    var brokenLampMat = new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.9 });
    var plateMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42, metalness: 0.35 });
    var crackMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
    var bedMat = new THREE.MeshStandardMaterial({
      color: 0x202328,
      normalMap: _tPlasticNorm,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.92,
      metalness: 0.06,
    });
    var skinPalette = [0xc8926e, 0x8f5b3a, 0xe0b494, 0x6b4027, 0xb87d56];
    var shirtPalette = [0xd64545, 0x2e6fb8, 0xe6b41e, 0x2f855a, 0xe8edf2, 0x7a3e8c, 0xd96b27, 0x258796];
    var bikiniPalette = [0xec4899, 0x06b6d4, 0xfacc15, 0xef4444, 0x22c55e, 0xf97316, 0x8b5cf6];
    var pantsPalette = [0x1f2d42, 0x2c2f34, 0x5c4738, 0x3b4e3c, 0x1f2937];
    var carColors = [0xdce2e8, 0x6f7882, 0x1e3a5f, 0x991b1b, 0x1f5c3a, 0xd9a116, 0x2b3038, 0x4b5563];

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

    // === 0. Unified Shared-Geometry player.glb NPC System ===
    // Every NPC reuses /models/player.glb GPU vertex buffers (zero extra VRAM!),
    // changing only outfit colors (clothes), height (scale.y), and weight (scale.x/z).
    var _npcGlbEntries = [];
    function attachNpcGlb(obj, hideGroup, opts) {
      if (!obj) return;
      var o = opts || {};
      var hScale = typeof o.heightScale === 'number' ? o.heightScale : (0.90 + Math.random() * 0.18);
      var wScale = typeof o.weightScale === 'number' ? o.weightScale : (0.86 + Math.random() * 0.30);
      var topHex = o.topColor != null ? o.topColor : pick(shirtPalette);
      var botHex = o.bottomColor != null ? o.bottomColor : pick(pantsPalette);
      obj._glbOpts = {
        heightScale: hScale,
        weightScale: wScale,
        topColor: topHex,
        bottomColor: botHex,
        shareNonOutfitMats: true,
        poolOutfitMats: true,
        disableShadow: true,
      };
      obj._glbHideGroup = hideGroup || null;
      obj._glbPoseMode = o.poseMode || 'stand';
      obj._glbParent = o.mountParent || obj.rig || obj.g;
      obj._glbYOff = typeof o.yOff === 'number' ? o.yOff : 0;
      obj._glbAttached = false;

      function doAttach(sceneData) {
        if (obj._glbAttached || !window.buildAutoSkinnedGlb || !sceneData) return;
        try {
          var gr = window.buildAutoSkinnedGlb(sceneData, obj._glbOpts);
          if (obj._glbYOff) gr.holder.position.y = obj._glbYOff;
          // If mounted inside a procedural rig that scales by `sc`, undo that scale so height/weight stay exact!
          if (obj._glbParent && obj._glbParent !== obj.g && obj._glbParent.scale) {
            var psx = obj._glbParent.scale.x || 1;
            var psy = obj._glbParent.scale.y || 1;
            var psz = obj._glbParent.scale.z || 1;
            if (Math.abs(psx - 1) > 0.001 || Math.abs(psy - 1) > 0.001) {
              gr.holder.scale.x /= psx;
              gr.holder.scale.y /= psy;
              gr.holder.scale.z /= psz;
            }
          }
          // Attach prop (e.g., gun/nozzle) to GLB right hand if requested
          if (o.handProp && gr.bones && gr.bones.rHand) {
            o.handProp.position.set(-0.08, -0.02, 0.02);
            o.handProp.scale.setScalar(1 / Math.max(0.5, 0.90 * wScale));
            gr.bones.rHand.add(o.handProp);
          }
          if (obj._glbParent) obj._glbParent.add(gr.holder);
          if (obj._glbHideGroup) {
            if (Array.isArray(obj._glbHideGroup)) {
              for (var hi = 0; hi < obj._glbHideGroup.length; hi++) {
                if (obj._glbHideGroup[hi]) obj._glbHideGroup[hi].visible = false;
              }
            } else {
              obj._glbHideGroup.visible = false;
            }
          }
          obj.glbRig = gr;
          obj._glbAttached = true;
          syncNpcGlbPose(obj, obj._glbPoseMode);
        } catch (_err) {
          // Keep procedural fallback visible if GLB skinning fails
        }
      }

      if (window.onPlayerGlbReady) {
        window.onPlayerGlbReady(doAttach);
      } else if (window._sharedPlayerGlbScene) {
        doAttach(window._sharedPlayerGlbScene);
      } else {
        window._playerGlbWaiters = window._playerGlbWaiters || [];
        window._playerGlbWaiters.push(doAttach);
      }
      _npcGlbEntries.push(obj);
    }

    function setNpcGlbLod(obj, useGlb) {
      if (!obj || !obj.glbRig || !obj._glbAttached) return;
      if (obj._glbLodState === useGlb) return;
      obj._glbLodState = useGlb;
      obj.glbRig.holder.visible = useGlb;
      if (obj._glbHideGroup) {
        if (Array.isArray(obj._glbHideGroup)) {
          for (var hi = 0; hi < obj._glbHideGroup.length; hi++) {
            if (obj._glbHideGroup[hi]) obj._glbHideGroup[hi].visible = !useGlb;
          }
        } else {
          obj._glbHideGroup.visible = !useGlb;
        }
      }
    }

    // Map procedural rig swing angles onto auto-skinned player.glb bones
    // Inside holder (facing +Z local = -Z world): lArm.z=-1.46, rArm.z=+1.46 drops T-pose arms.
    // Negative X rotates arms & thighs forward toward -Z world.
    function syncNpcGlbPose(obj, mode) {
      if (!obj || !obj.glbRig) return;
      var b = obj.glbRig.bones;
      var m = mode || obj._glbPoseMode || 'stand';
      var lLeg = (obj.legs && obj.legs[0]) ? obj.legs[0].rotation.x : 0;
      var rLeg = (obj.legs && obj.legs[1]) ? obj.legs[1].rotation.x : 0;
      var lArm = (obj.arms && obj.arms[0]) ? obj.arms[0].rotation.x : 0;
      var rArm = (obj.arms && obj.arms[1]) ? obj.arms[1].rotation.x : 0;

      if (m === 'sun') {
        b.hips.position.y = 0.96;
        b.spine.rotation.set(0.02, 0, 0);
        b.head.rotation.set(-0.08, 0.12, 0);
        b.lArm.rotation.set(0.05, 0, -1.32);
        b.rArm.rotation.set(-0.18, 0, 1.18);
        b.lFore.rotation.set(0, -0.22, 0);
        b.rFore.rotation.set(0, 0.42, 0);
        b.lThigh.rotation.set(0.0, 0, 0.04);
        b.rThigh.rotation.set(-0.14, 0, -0.06);
        b.lShin.rotation.set(0.06, 0, 0);
        b.rShin.rotation.set(0.32, 0, 0);
      } else if (m === 'moto') {
        b.hips.position.y = 0.66;
        b.spine.rotation.set(0.34, 0, 0);
        b.head.rotation.set(-0.26, 0, 0);
        b.lArm.rotation.set(-1.12, 0, -1.24);
        b.rArm.rotation.set(-1.12, 0, 1.24);
        b.lFore.rotation.set(0, -0.35, 0);
        b.rFore.rotation.set(0, 0.35, 0);
        b.lThigh.rotation.set(-1.05, 0, 0.22);
        b.rThigh.rotation.set(-1.05, 0, -0.22);
        b.lShin.rotation.set(1.38, 0, 0);
        b.rShin.rotation.set(1.38, 0, 0);
      } else if (m === 'bike') {
        var ped = Math.sin(obj._pedPhase || 0) * 0.34;
        b.hips.position.y = 0.74;
        b.spine.rotation.set(0.42, 0, 0);
        b.head.rotation.set(-0.34, 0, 0);
        b.lArm.rotation.set(-1.26, 0, -1.26);
        b.rArm.rotation.set(-1.26, 0, 1.26);
        b.lFore.rotation.set(0, -0.24, 0);
        b.rFore.rotation.set(0, 0.24, 0);
        b.lThigh.rotation.set(-0.88 + ped, 0, 0.14);
        b.rThigh.rotation.set(-0.88 - ped, 0, -0.14);
        b.lShin.rotation.set(1.05 - ped * 0.6, 0, 0);
        b.rShin.rotation.set(1.05 + ped * 0.6, 0, 0);
      } else if (m === 'sit' || m === 'cabin') {
        var bop = obj.body ? obj.body.position.y : 0;
        b.hips.position.y = 0.62 + bop * 0.4;
        b.spine.rotation.set(0.08, 0, 0);
        b.head.rotation.set(obj.head ? obj.head.rotation.x * 0.6 : 0, 0, obj.head ? obj.head.rotation.z * 0.5 : 0);
        b.lArm.rotation.set(-lArm * 0.72, 0, -1.30);
        b.rArm.rotation.set(-rArm * 0.72, 0, 1.30);
        b.lFore.rotation.set(0, -0.55, 0);
        b.rFore.rotation.set(0, 0.55, 0);
        b.lThigh.rotation.set(-1.42, 0, 0.08);
        b.rThigh.rotation.set(-1.42, 0, -0.08);
        b.lShin.rotation.set(1.38, 0, 0);
        b.rShin.rotation.set(1.38, 0, 0);
      } else if (m === 'aim') {
        b.hips.position.y = 0.98;
        b.spine.rotation.set(0.06, -0.18, 0);
        b.head.rotation.set(-0.04, 0.16, 0);
        b.lArm.rotation.set(-1.35, 0, -1.28);
        b.rArm.rotation.set(-1.48, 0, 1.32);
        b.lFore.rotation.set(0, -0.45, 0);
        b.rFore.rotation.set(0, 0.15, 0);
        b.lThigh.rotation.set(-lLeg * 0.85, 0, 0.05);
        b.rThigh.rotation.set(-rLeg * 0.85, 0, -0.05);
        b.lShin.rotation.set(Math.max(0.06, lLeg * 0.6), 0, 0);
        b.rShin.rotation.set(Math.max(0.06, rLeg * 0.6), 0, 0);
      } else if (m === 'swim') {
        b.hips.position.y = 0.98;
        b.spine.rotation.set(0.15, 0, 0);
        b.head.rotation.set(-0.18, 0, 0);
        b.lArm.rotation.set(-lArm * 0.85, 0, -1.05);
        b.rArm.rotation.set(-rArm * 0.85, 0, 1.05);
        b.lFore.rotation.set(0, -0.35, 0);
        b.rFore.rotation.set(0, 0.35, 0);
        b.lThigh.rotation.set(Math.sin(obj.phase || 0) * 0.35, 0, 0.06);
        b.rThigh.rotation.set(-Math.sin(obj.phase || 0) * 0.35, 0, -0.06);
        b.lShin.rotation.set(0.28, 0, 0);
        b.rShin.rotation.set(0.28, 0, 0);
      } else {
        // Default walking/standing/waving/kicking/fallen sync
        var walkMag = Math.min(1, Math.abs(lLeg) + Math.abs(rLeg));
        b.hips.position.y = 0.98 - walkMag * 0.015;
        b.spine.rotation.set(walkMag * 0.04, (lLeg - rLeg) * 0.08, 0);
        b.head.rotation.set(-walkMag * 0.03, 0, 0);
        b.lArm.rotation.set(-lArm * 0.92, 0, -1.44);
        b.rArm.rotation.set(-rArm * 0.92, 0, 1.44);
        b.lFore.rotation.set(0, -0.18 - Math.max(0, -lArm) * 0.28, 0);
        b.rFore.rotation.set(0, 0.18 + Math.max(0, -rArm) * 0.28, 0);
        b.lThigh.rotation.set(-lLeg * 0.92, 0, 0);
        b.rThigh.rotation.set(-rLeg * 0.92, 0, 0);
        b.lShin.rotation.set(Math.max(0.04, Math.max(0, lLeg) * 0.72), 0, 0);
        b.rShin.rotation.set(Math.max(0.04, Math.max(0, rLeg) * 0.72), 0, 0);
      }
    }

    // Helper: hide only procedural mesh children while leaving nested GLB holders visible
    function collectDirectMeshes(group) {
      var out = [];
      for (var i = 0; i < group.children.length; i++) {
        out.push(group.children[i]);
      }
      return out;
    }

    // Shared GLB model cache so re-using a car/moto never fetches or parses twice
    var _carGlbCache = {};
    var _carGlbLoading = {};

    // === 1. Sculpted Realistic Car Profile Geometries (Shared & Cached for Mobile Performance!) ===
    function buildExtrudedCarGeo(pts, width, bevel) {
      var shape = new THREE.Shape();
      shape.moveTo(pts[0][0], pts[0][1]);
      for (var i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
      shape.closePath();
      var b = bevel != null ? bevel : 0.08;
      var geo = new THREE.ExtrudeGeometry(shape, {
        depth: width - b * 2,
        bevelEnabled: true,
        bevelThickness: b,
        bevelSize: b * 0.65,
        bevelSegments: 2,
        curveSegments: 4,
      });
      // Center thickness along X and orient extruded silhouette: shape X -> world Z (-Z = front), shape Y -> world Y
      geo.translate(0, 0, -(width - b * 2) / 2);
      geo.rotateY(-Math.PI / 2);
      geo.computeVertexNormals();
      return geo;
    }

    // Wait: shape X maps via rotateY(-PI/2) to +Z (so negative shape X = -Z = front hood!)
    var sedanGeo = buildExtrudedCarGeo([
      [-1.92, 0.28], [-1.96, 0.56], [-1.72, 0.72], [-1.18, 0.78],
      [-0.64, 1.32], [0.58, 1.34], [1.14, 0.84], [1.74, 0.78],
      [1.95, 0.64], [1.94, 0.28],
    ], 1.72, 0.09);
    var hatchGeo = buildExtrudedCarGeo([
      [-1.76, 0.27], [-1.80, 0.54], [-1.52, 0.70], [-0.96, 0.78],
      [-0.44, 1.35], [1.05, 1.36], [1.56, 1.24], [1.76, 0.78],
      [1.80, 0.27],
    ], 1.62, 0.08);
    var pickupGeo = buildExtrudedCarGeo([
      [-2.02, 0.34], [-2.05, 0.68], [-1.85, 0.88], [-1.05, 0.94],
      [-0.62, 1.48], [0.46, 1.48], [0.56, 0.90], [1.94, 0.88],
      [2.02, 0.68], [1.98, 0.34],
    ], 1.78, 0.09);

    var carWheelTireGeo = new THREE.CylinderGeometry(0.31, 0.31, 0.21, 14);
    var carWheelRimGeo = new THREE.CylinderGeometry(0.20, 0.20, 0.225, 10);
    var carSpokeGeo = new THREE.BoxGeometry(0.23, 0.34, 0.045);
    var crackGeo = new THREE.PlaneGeometry(1.12, 0.42);

    function makeAlloyWheel(x, y, z, rScale) {
      var wg = new THREE.Group();
      wg.position.set(x, y, z);
      var t = new THREE.Mesh(carWheelTireGeo, tireMat);
      t.rotation.z = Math.PI / 2; t.castShadow = !_tFast; wg.add(t);
      var rm = new THREE.Mesh(carWheelRimGeo, chromeMat);
      rm.rotation.z = Math.PI / 2; wg.add(rm);
      for (var sp = 0; sp < 3; sp++) {
        var bar = new THREE.Mesh(carSpokeGeo, darkMat);
        bar.rotation.x = (sp * Math.PI) / 3;
        wg.add(bar);
      }
      if (rScale && rScale !== 1) wg.scale.setScalar(rScale);
      return wg;
    }

    function buildSculptedCar(kind, color, isPolice) {
      var g = new THREE.Group();
      var bodyGrp = new THREE.Group();
      g.add(bodyGrp);

      var geo = kind === 'hatch' ? hatchGeo : kind === 'pickup' ? pickupGeo : sedanGeo;
      var lenHalf = kind === 'hatch' ? 1.80 : kind === 'pickup' ? 2.04 : 1.96;
      var wHalf = kind === 'hatch' ? 0.81 : kind === 'pickup' ? 0.89 : 0.86;
      var cabZ = kind === 'hatch' ? 0.32 : kind === 'pickup' ? -0.10 : 0.04;
      var cabLen = kind === 'hatch' ? 1.72 : kind === 'pickup' ? 1.02 : 1.56;
      var wY = kind === 'pickup' ? 0.33 : 0.30;

      addAo(g, wHalf * 2.65, lenHalf * 2.28);

      var paintMat = makeCarPaintMat({
        color: isPolice ? 0x0f1f3d : color,
        metalness: isPolice ? 0.48 : 0.56,
        roughness: 0.22,
        clearcoat: 1.0,
        clearcoatRoughness: 0.09,
        envMapIntensity: 1.28,
      });

      var shell = new THREE.Mesh(geo, paintMat);
      shell.castShadow = !_tFast; shell.receiveShadow = !_tFast;
      bodyGrp.add(shell);

      // Police two-tone white doors & roof panel
      if (isPolice) {
        var wPaint = makeCarPaintMat({ color: 0xf1f5f9, roughness: 0.26, clearcoat: 0.8 });
        var doorPanel = new THREE.Mesh(new THREE.BoxGeometry(wHalf * 2 + 0.02, 0.42, 1.52), wPaint);
        doorPanel.position.set(0, 0.56, 0.02); bodyGrp.add(doorPanel);
        var roofPanel = new THREE.Mesh(new THREE.BoxGeometry(wHalf * 1.62, 0.14, 1.26), wPaint);
        roofPanel.position.set(0, 1.32, -0.02); bodyGrp.add(roofPanel);
        var pushBar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.34, 0.14), darkMat);
        pushBar.position.set(0, 0.46, -lenHalf - 0.08); bodyGrp.add(pushBar);
      }

      // Open pickup cargo bed recess
      if (kind === 'pickup') {
        var bed = new THREE.Mesh(new THREE.BoxGeometry(wHalf * 1.62, 0.12, 1.28), bedMat);
        bed.position.set(0, 0.88, 1.26); bodyGrp.add(bed);
      }

      // Recessed sculpted glass windows (windshield, rear window, side windows)
      var ws = new THREE.Mesh(new THREE.PlaneGeometry(wHalf * 1.64, kind === 'pickup' ? 0.62 : 0.68), glassMat);
      ws.position.set(0, kind === 'pickup' ? 1.18 : 1.07, kind === 'hatch' ? -0.72 : kind === 'pickup' ? -0.84 : -0.92);
      ws.rotation.x = kind === 'hatch' ? -0.82 : kind === 'pickup' ? -0.72 : -0.94;
      bodyGrp.add(ws);

      var crackMesh = new THREE.Mesh(crackGeo, crackMat);
      crackMesh.position.set(0, ws.position.y + 0.01, ws.position.z - 0.015);
      crackMesh.rotation.x = ws.rotation.x;
      crackMesh.visible = false;
      bodyGrp.add(crackMesh);

      var rw = new THREE.Mesh(new THREE.PlaneGeometry(wHalf * 1.62, kind === 'pickup' ? 0.46 : 0.56), glassMat);
      rw.position.set(0, kind === 'pickup' ? 1.20 : 1.08, kind === 'hatch' ? 1.66 : kind === 'pickup' ? 0.54 : 0.87);
      rw.rotation.x = kind === 'hatch' ? 0.34 : kind === 'pickup' ? 0.10 : 0.90;
      rw.rotation.y = Math.PI;
      bodyGrp.add(rw);

      var sideWin = new THREE.Mesh(new THREE.BoxGeometry(wHalf * 1.72, 0.34, cabLen * 0.88), glassMat);
      sideWin.position.set(0, kind === 'pickup' ? 1.18 : 1.08, cabZ);
      bodyGrp.add(sideWin);

      // Wing side mirrors
      for (var ms = -1; ms <= 1; ms += 2) {
        var mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.10, 0.11), paintMat);
        mirror.position.set(ms * (wHalf + 0.06), kind === 'pickup' ? 1.00 : 0.87, kind === 'hatch' ? -0.58 : -0.70);
        bodyGrp.add(mirror);
        // Dark side rub trim
        var trim = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.06, lenHalf * 1.15), darkMat);
        trim.position.set(ms * (wHalf + 0.01), 0.46, 0.06);
        bodyGrp.add(trim);
      }

      // Rounded lower bumpers, front grille, license plate & exhaust pipe
      var fBumper = new THREE.Mesh(new THREE.BoxGeometry(wHalf * 2.02, 0.18, 0.18), darkMat);
      fBumper.position.set(0, 0.33, -lenHalf + 0.02); bodyGrp.add(fBumper);
      var rBumper = new THREE.Mesh(new THREE.BoxGeometry(wHalf * 2.02, 0.18, 0.18), darkMat);
      rBumper.position.set(0, 0.33, lenHalf - 0.02); bodyGrp.add(rBumper);
      var grille = new THREE.Mesh(new THREE.BoxGeometry(wHalf * 0.92, 0.15, 0.06), darkMat);
      grille.position.set(0, 0.56, -lenHalf + 0.01); bodyGrp.add(grille);
      var plateF = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.04), plateMat);
      plateF.position.set(0, 0.36, -lenHalf - 0.07); bodyGrp.add(plateF);
      var plateR = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.04), plateMat);
      plateR.position.set(0, 0.52, lenHalf + 0.02); bodyGrp.add(plateR);
      var exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.24, 8), chromeMat);
      exhaust.rotation.x = Math.PI / 2; exhaust.position.set(-wHalf * 0.55, 0.24, lenHalf + 0.04); bodyGrp.add(exhaust);

      // Individual left/right headlight & tail light meshes so collisions break them individually!
      var hlMatL = headMat.clone();
      var hlMatR = headMat.clone();
      var tlMat = tailMat.clone();
      var hlL = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.15, 0.07), hlMatL);
      hlL.position.set(-wHalf * 0.64, kind === 'pickup' ? 0.68 : 0.58, -lenHalf + 0.03); bodyGrp.add(hlL);
      var hlR = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.15, 0.07), hlMatR);
      hlR.position.set(wHalf * 0.64, kind === 'pickup' ? 0.68 : 0.58, -lenHalf + 0.03); bodyGrp.add(hlR);
      var tlL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.07), tlMat);
      tlL.position.set(-wHalf * 0.64, kind === 'pickup' ? 0.66 : 0.62, lenHalf - 0.01); bodyGrp.add(tlL);
      var tlR = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.07), tlMat);
      tlR.position.set(wHalf * 0.64, kind === 'pickup' ? 0.66 : 0.62, lenHalf - 0.01); bodyGrp.add(tlR);

      // Flashing police LED roof lightbar
      var redLampMat = null, blueLampMat = null;
      if (isPolice) {
        var barBase = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.08, 0.22), darkMat);
        barBase.position.set(0, 1.42, -0.02); bodyGrp.add(barBase);
        redLampMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
        blueLampMat = new THREE.MeshBasicMaterial({ color: 0x2b7fff });
        var redLamp = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.19), redLampMat);
        redLamp.position.set(-0.30, 1.48, -0.02); bodyGrp.add(redLamp);
        var blueLamp = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.19), blueLampMat);
        blueLamp.position.set(0.30, 1.48, -0.02); bodyGrp.add(blueLamp);
      }

      // 4 alloy spoked wheels
      var wx = wHalf - 0.04;
      var wz = kind === 'hatch' ? 1.15 : kind === 'pickup' ? 1.32 : 1.24;
      var wsScale = kind === 'pickup' ? 1.08 : kind === 'hatch' ? 0.92 : 1.0;
      var wheels = [
        makeAlloyWheel(-wx, wY, -wz, wsScale),
        makeAlloyWheel(wx, wY, -wz, wsScale),
        makeAlloyWheel(-wx, wY, wz, wsScale),
        makeAlloyWheel(wx, wY, wz, wsScale),
      ];
      for (var wi = 0; wi < wheels.length; wi++) g.add(wheels[wi]);

      root.add(g);
      return {
        g: g, bikeBody: bodyGrp, wheels: wheels, riderGroup: null,
        radius: kind === 'hatch' ? 1.48 : 1.56,
        redLampMat: redLampMat, blueLampMat: blueLampMat,
        crackMesh: crackMesh, hlMatL: hlMatL, hlMatR: hlMatR, tlMat: tlMat,
      };
    }

    function makeTrafficCar(color, isPickup) {
      return buildSculptedCar(isPickup ? 'pickup' : 'sedan', color, false);
    }

    function makeUnoTraffic(color) {
      return buildSculptedCar('hatch', color, false);
    }

    function makePoliceCar() {
      return buildSculptedCar('sedan', 0x0f1f3d, true);
    }


    // === 1A-SOUND. Real GLB Cars in /assets/models/ (Loaded on BOTH Mobile & Desktop!) ===
    var SOUND_CAR_SPECS = [
      {
        kind: "car", model: "gol_gti", soundId: "gol_gti",
        soundName: "Gol 2000 GTI G2",
        glbUrl: "/models/gol_gti.glb",
        rotY: 0, targetLen: 3.92, fallbackKind: "hatch", color: 0xb91c1c, ledColor: 0xff2b7a,
        speed: 7.4, initX: -14, initZ: 5.4, initDir: 1, hasBed: false,
      },
      {
        kind: "car", model: "civic_eg6", soundId: "civic_eg6",
        soundName: "Honda Civic EG6 1991",
        glbUrl: "/models/1991_honda_civic_eg6.glb",
        rotY: 0, autoOrient: true, targetLen: 4.02, fallbackKind: "hatch", color: 0xd9a116, ledColor: 0x38bdf8,
        speed: 7.8, initX: 16, initZ: -1.4, initDir: -1, hasBed: false,
      },
      {
        kind: "car", model: "carro_de_som", soundId: "carro_de_som",
        soundName: "Carro de Som",
        glbUrl: "/models/carro_de_som.glb",
        rotY: Math.PI, targetLen: 4.35, fallbackKind: "pickup", color: 0xf59e0b, ledColor: 0xfacc15,
        speed: 6.2, initX: -32, initZ: 37.4, initDir: 1, hasBed: true,
      },
      {
        kind: "car", model: "civic_type_r", soundId: "civic_type_r",
        soundName: "Honda Civic Type R",
        glbUrl: "/models/2015_honda_civic_type_r.glb",
        rotY: 0, autoOrient: true, targetLen: 4.26, fallbackKind: "sedan", color: 0xdc2626, ledColor: 0xf43f5e,
        speed: 8.6, initX: 28, initZ: -26.6, initDir: 1, hasBed: false,
      },
      {
        kind: "car", model: "byd_seagull", soundId: "byd_seagull",
        soundName: "BYD Seagull",
        glbUrl: "/models/2023_byd_seagull.glb",
        rotY: 0, autoOrient: true, targetLen: 3.78, fallbackKind: "hatch", color: 0x22c55e, ledColor: 0x4ade80,
        speed: 7.0, initX: -22, initZ: -33.4, initDir: -1, hasBed: false,
      },
    ];

    function makeCabinNpc(shirtHex, skinHex, hairHex, x, y, z, isDriver, isBedDancer) {
      var ng = new THREE.Group();
      ng.position.set(x, y, z);
      var torsoMat = new THREE.MeshStandardMaterial({ color: shirtHex, roughness: 0.78 });
      var skinMat = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.62 });
      var hairMat = new THREE.MeshStandardMaterial({ color: hairHex, roughness: 0.88 });
      var glassesMat = new THREE.MeshStandardMaterial({ color: 0x0b0d10, roughness: 0.2, metalness: 0.6 });

      var body = new THREE.Group();
      ng.add(body);
      var torso = new THREE.Mesh(new THREE.BoxGeometry(0.30, isBedDancer ? 0.44 : 0.34, 0.19), torsoMat);
      torso.position.y = isBedDancer ? 0.56 : 0.20;
      body.add(torso);

      var headPiv = new THREE.Group();
      headPiv.position.y = isBedDancer ? 0.86 : 0.44;
      body.add(headPiv);
      var head = new THREE.Mesh(new THREE.SphereGeometry(0.118, 9, 7), skinMat);
      headPiv.add(head);
      var hair = new THREE.Mesh(new THREE.SphereGeometry(0.124, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.56), hairMat);
      hair.position.y = 0.015;
      headPiv.add(hair);
      // Stylish sunglasses
      var shades = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.045, 0.06), glassesMat);
      shades.position.set(0, 0.01, -0.105);
      headPiv.add(shades);

      var arms = [];
      for (var sa = -1; sa <= 1; sa += 2) {
        var ap = new THREE.Group();
        ap.position.set(sa * 0.19, isBedDancer ? 0.72 : 0.31, 0);
        var am = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.32, 0.085), torsoMat);
        am.position.y = -0.14;
        ap.add(am);
        body.add(ap);
        arms.push(ap);
      }

      if (isBedDancer) {
        var legMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.88 });
        for (var sl = -1; sl <= 1; sl += 2) {
          var leg = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.38, 0.11), legMat);
          leg.position.set(sl * 0.08, 0.18, 0);
          ng.add(leg);
        }
      }

      var cabNpc = {
        g: ng, body: body, head: headPiv, arms: arms,
        baseY: y, isDriver: !!isDriver, isBedDancer: !!isBedDancer,
        phaseOff: Math.random() * 6.28,
      };
      // Use shared player.glb scaled down inside cabin/bed with matching shirt color
      attachNpcGlb(cabNpc, body, {
        topColor: shirtHex,
        bottomColor: 0x1f2937,
        heightScale: isBedDancer ? 0.88 : 0.72,
        weightScale: isBedDancer ? 0.90 : 0.78,
        poseMode: isBedDancer ? 'stand' : 'cabin',
        mountParent: ng,
        yOff: isBedDancer ? 0.0 : -0.36,
        disableShadow: true,
      });
      return cabNpc;
    }

    var isMobileTraffic = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    var isLowMidTraffic = isMobileTraffic && (
      (navigator.deviceMemory && navigator.deviceMemory <= 5) ||
      (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 6)
    );

    function normalizeCarGlb(rawScene, spec) {
      var model = rawScene.clone(true);
      var glassRx = /glass|vidro|windshield|window|lens/i;
      var paintRx = /paint|lataria|carroceria|carpaint|body/i;
      var isHeavyGlb = (spec.model === 'byd_seagull' || spec.model === 'civic_type_r' || spec.model === 'carro_de_som');
      var allowShadow = !isMobileTraffic && !_tPerf.isSoftwareGl && !isHeavyGlb;

      model.traverse(function (ch) {
        if (!ch.isMesh) return;
        ch.castShadow = allowShadow;
        ch.receiveShadow = !isMobileTraffic && !_tPerf.isSoftwareGl;
        var mats = Array.isArray(ch.material) ? ch.material : [ch.material];
        var next = mats.map(function (m) {
          if (!m) return m;
          var nm = String(m.name || '') + ' ' + String(ch.name || '');
          // Convert KHR_materials_transmission to fast transparent glass (zero double-pass!)
          if ((m.transmission && m.transmission > 0) || glassRx.test(nm)) {
            var gCl = m.clone();
            if ('transmission' in gCl) gCl.transmission = 0;
            gCl.transparent = true;
            gCl.opacity = Math.min(gCl.opacity && gCl.opacity < 0.9 ? gCl.opacity : 0.40, 0.42);
            gCl.depthWrite = false;
            gCl.roughness = 0.06;
            gCl.metalness = 0.55;
            gCl.side = THREE.DoubleSide;
            if (typeof gCl.envMapIntensity === 'number') gCl.envMapIntensity = 1.45;
            return gCl;
          }
          if (paintRx.test(nm) && m.isMeshStandardMaterial) {
            if (typeof m.envMapIntensity === 'number') m.envMapIntensity = Math.max(m.envMapIntensity, 1.55);
            if (m.roughness > 0.35 && !m.map) m.roughness = 0.18;
            if (m.metalness < 0.45 && !m.map) m.metalness = 0.72;
            if (!m.normalMap && _tFlakeNorm) {
              m.normalMap = _tFlakeNorm;
              m.normalScale = new THREE.Vector2(0.07, 0.07);
            }
          } else if (/tire|tyre|pneu|rubber|borracha/i.test(nm) && m.isMeshStandardMaterial) {
            if (!m.normalMap && _tRubberNorm) {
              m.normalMap = _tRubberNorm;
              m.normalScale = new THREE.Vector2(0.75, 0.75);
            }
            if (!m.roughnessMap && _tRubberRough) {
              m.roughnessMap = _tRubberRough;
              m.roughness = 1.0;
            }
            m.metalness = 0.02;
          } else if (/chrome|cromo|silver|alloy|rim|exhaust|mirror|metal/i.test(nm) && m.isMeshStandardMaterial) {
            if (!m.normalMap && _tMetalNorm) {
              m.normalMap = _tMetalNorm;
              m.normalScale = new THREE.Vector2(0.25, 0.25);
            }
            m.metalness = Math.max(m.metalness || 0, 0.90);
            if (!m.roughnessMap) m.roughness = Math.min(m.roughness || 0.22, 0.20);
            m.envMapIntensity = Math.max(m.envMapIntensity || 1.0, 1.50);
          } else if (m.isMeshStandardMaterial && typeof m.envMapIntensity === 'number') {
            m.envMapIntensity = Math.max(m.envMapIntensity, 1.12);
          }
          return m;
        });
        ch.material = Array.isArray(ch.material) ? next : next[0];
      });

      model.rotation.set(0, spec.rotY || 0, 0);
      model.position.set(0, 0, 0);
      model.scale.setScalar(1);
      model.updateMatrixWorld(true);

      // Align longest horizontal axis with Z (car forward = -Z)
      var alBox = new THREE.Box3().setFromObject(model);
      var alSize = new THREE.Vector3();
      alBox.getSize(alSize);
      if (alSize.x > alSize.z * 1.15) {
        model.rotation.y += Math.PI / 2;
        model.updateMatrixWorld(true);
        alBox.setFromObject(model);
        alBox.getSize(alSize);
      }

      // Auto-orient front vs rear along Z using semantic names when requested
      if (spec.autoOrient) {
        var frontZ = 0, frontN = 0, rearZ = 0, rearN = 0;
        var nb = new THREE.Box3(), nc = new THREE.Vector3();
        model.traverse(function (ch) {
          if (!ch.isMesh) return;
          var nm = ((ch.name || '') + ' ' + (ch.parent && ch.parent.name ? ch.parent.name : '')).toLowerCase();
          var isFront = /frontbumper|headlight|head_light|hood|bonnet|grille|front_light/.test(nm);
          var isRear = /taillight|tail_light|boot|trunk|rearbumper|rear_light|exhaust|muffler/.test(nm);
          if (!isFront && !isRear) return;
          nb.setFromObject(ch);
          nb.getCenter(nc);
          if (isFront && !isRear) { frontZ += nc.z; frontN++; }
          else if (isRear && !isFront) { rearZ += nc.z; rearN++; }
        });
        if (frontN > 0 && rearN > 0 && (frontZ / frontN) > (rearZ / rearN)) {
          model.rotation.y += Math.PI;
          model.updateMatrixWorld(true);
        } else if (frontN === 0 && rearN === 0) {
          // Fallback vertex height heuristic: hatchback rear is taller than hood nose
          var negY = 0, negC = 0, posY = 0, posC = 0;
          var tv = new THREE.Vector3();
          model.traverse(function (ch) {
            if (!ch.isMesh || !ch.geometry || !ch.geometry.attributes || !ch.geometry.attributes.position) return;
            var pa = ch.geometry.attributes.position;
            var step = Math.max(1, Math.floor(pa.count / 100));
            for (var vi = 0; vi < pa.count; vi += step) {
              tv.fromBufferAttribute(pa, vi).applyMatrix4(ch.matrixWorld);
              if (tv.z < alBox.min.z * 0.45) { negY += tv.y; negC++; }
              else if (tv.z > alBox.max.z * 0.45) { posY += tv.y; posC++; }
            }
          });
          if (negC > 0 && posC > 0 && (negY / negC) > (posY / posC) * 1.06) {
            model.rotation.y += Math.PI;
            model.updateMatrixWorld(true);
          }
        }
        alBox.setFromObject(model);
        alBox.getSize(alSize);
      }

      var curLen = Math.max(alSize.x, alSize.z);
      var sc = curLen > 0.0001 ? spec.targetLen / curLen : 1;
      model.scale.setScalar(sc);
      model.updateMatrixWorld(true);

      var fBox = new THREE.Box3().setFromObject(model);
      var fCen = new THREE.Vector3();
      fBox.getCenter(fCen);
      model.position.x -= fCen.x;
      model.position.z -= fCen.z;
      model.position.y -= fBox.min.y;
      model.updateMatrixWorld(true);
      return model;
    }

    function loadSoundCarGlb(spec, bodyGrp, fallbackMeshes, fallbackWheels, cabinGroup) {
      if (!window.GLTFLoader) return;
      function attachScene(rawScene) {
        try {
          var model = normalizeCarGlb(rawScene, spec);
          // Hide procedural shell & fallback wheels once the real GLB is ready!
          for (var i = 0; i < fallbackMeshes.length; i++) fallbackMeshes[i].visible = false;
          for (var w = 0; w < fallbackWheels.length; w++) fallbackWheels[w].visible = false;
          bodyGrp.add(model);
          if (cabinGroup) {
            // Keep pulsing LED bar & speakers visible on top of Carro de Som while hiding rough box inside closed cars
            if (spec.model !== 'carro_de_som') cabinGroup.visible = false;
            else bodyGrp.add(cabinGroup);
          }
          console.log('[Car GLB] Carregado:', spec.soundName);
        } catch (err) {
          console.warn('[Car GLB] Erro ao montar', spec.soundName, err);
        }
      }

      if (_carGlbCache[spec.glbUrl]) {
        attachScene(_carGlbCache[spec.glbUrl]);
        return;
      }
      if (_carGlbLoading[spec.glbUrl]) {
        _carGlbLoading[spec.glbUrl].push(attachScene);
        return;
      }
      _carGlbLoading[spec.glbUrl] = [attachScene];

      var loader = new window.GLTFLoader();
      loader.load(
        spec.glbUrl,
        function (gltf) {
          var rawScene = gltf.scene || (gltf.scenes && gltf.scenes[0]);
          if (!rawScene) return;
          _carGlbCache[spec.glbUrl] = rawScene;
          var list = _carGlbLoading[spec.glbUrl] || [];
          delete _carGlbLoading[spec.glbUrl];
          for (var li = 0; li < list.length; li++) list[li](rawScene);
        },
        undefined,
        function (err) {
          delete _carGlbLoading[spec.glbUrl];
          console.warn('[Car GLB] Fallback procedural para', spec.soundName, err);
        }
      );
    }

    function makeSoundCar(spec) {
      var built = buildSculptedCar(spec.fallbackKind, spec.color, false);
      // Capture procedural children so we can swap cleanly once the real GLB loads
      var fallbackMeshes = built.bikeBody.children.slice();
      var fallbackWheels = built.wheels.slice();

      // Cabin vibing NPCs + pulsing LED party bar + subtle music indicator
      var cabinGrp = new THREE.Group();
      var npcs = [
        makeCabinNpc(0xef4444, pick(skinPalette), 0x1c1512, -0.36, 0.56, -0.18, true, false),
        makeCabinNpc(0x38bdf8, pick(skinPalette), 0x4b2e19,  0.36, 0.56, -0.18, false, false),
      ];
      if (!spec.hasBed) {
        npcs.push(makeCabinNpc(0xfacc15, pick(skinPalette), 0x0f0e0d, 0.0, 0.58, 0.62, false, false));
      }
      for (var ni = 0; ni < npcs.length; ni++) cabinGrp.add(npcs[ni].g);

      // Pulsing neon bass LED strip + small speaker cones on rear / roof
      var ledMat = new THREE.MeshBasicMaterial({ color: spec.ledColor });
      var ledBar = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.06, 0.14), ledMat);
      ledBar.position.set(0, 1.48, spec.hasBed ? -0.15 : 0.05);
      cabinGrp.add(ledBar);

      var cabinGlow = new THREE.Mesh(
        new THREE.BoxGeometry(1.12, 0.36, 1.15),
        new THREE.MeshBasicMaterial({
          color: spec.ledColor, transparent: true, opacity: 0.16,
          blending: THREE.AdditiveBlending, depthWrite: false,
        })
      );
      cabinGlow.position.set(0, 0.96, 0.05);
      cabinGrp.add(cabinGlow);

      // Rear trunk/bed speaker box accents (pulse with the bass!)
      var spkCones = [];
      if (spec.hasBed) {
        var boxMat = new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.65, metalness: 0.2 });
        var spkBox = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.56, 0.32), boxMat);
        spkBox.position.set(0, 0.94, 0.42);
        cabinGrp.add(spkBox);
        for (var sx = -0.34; sx <= 0.34; sx += 0.34) {
          var cone = new THREE.Mesh(
            new THREE.CylinderGeometry(0.13, 0.10, 0.08, 12),
            new THREE.MeshStandardMaterial({ color: spec.ledColor, roughness: 0.32, metalness: 0.45, emissive: spec.ledColor, emissiveIntensity: 1.65 })
          );
          cone.rotation.x = Math.PI / 2;
          cone.position.set(sx, 0.94, 0.58);
          cabinGrp.add(cone);
          spkCones.push(cone);
        }
      }

      built.bikeBody.add(cabinGrp);
      loadSoundCarGlb(spec, built.bikeBody, fallbackMeshes, fallbackWheels, cabinGrp);

      built.vibingNpcs = npcs;
      built.ledMat = ledMat;
      built.ledBar = ledBar;
      built.cabinGlow = cabinGlow;
      built.spkCones = spkCones;
      return built;
    }

    // === 1B. Sculpted Brazilian City Bus (Ônibus Urbano — Beveled Aerodynamic ExtrudeGeometry!) ===
    var busGeo = buildExtrudedCarGeo([
      [-3.72, 0.36], [-3.80, 0.78], [-3.76, 1.85], [-3.54, 2.74],
      [-3.18, 2.98], [3.38, 2.98], [3.70, 2.82], [3.78, 1.65],
      [3.76, 0.36],
    ], 2.34, 0.14);
    var busWheelTireGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.30, 16);
    var busWheelRimGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.32, 12);

    function makeBusWheel(x, y, z, dual) {
      var wg = new THREE.Group();
      wg.position.set(x, y, z);
      var t = new THREE.Mesh(busWheelTireGeo, tireMat);
      t.rotation.z = Math.PI / 2; t.castShadow = !_tFast;
      if (dual) t.scale.y = 1.55;
      wg.add(t);
      var rm = new THREE.Mesh(busWheelRimGeo, chromeMat);
      rm.rotation.z = Math.PI / 2;
      if (dual) rm.scale.y = 1.55;
      wg.add(rm);
      return wg;
    }

    function makeBus(color) {
      var g = new THREE.Group();
      addAo(g, 2.95, 8.2);
      var bodyGrp = new THREE.Group();
      g.add(bodyGrp);

      var paintMat = makeCarPaintMat({
        color: color || 0xf5f5f4, roughness: 0.28, metalness: 0.22, clearcoat: 0.75,
      });
      var stripeMat = new THREE.MeshStandardMaterial({
        color: pick([0x0284c7, 0x15803d, 0xd97706, 0xb91c1c]), roughness: 0.35,
      });
      var shell = new THREE.Mesh(busGeo, paintMat);
      shell.castShadow = !_tFast; shell.receiveShadow = !_tFast;
      bodyGrp.add(shell);

      // Vibrant Brazilian urban livery stripe wrapping lower flanks
      var stripe = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.36, 7.15), stripeMat);
      stripe.position.set(0, 1.02, 0.02); bodyGrp.add(stripe);

      // Recessed panoramic side window band + slender structural pillars
      var winBand = new THREE.Mesh(new THREE.BoxGeometry(2.37, 0.94, 6.42), glassMat);
      winBand.position.set(0, 2.02, 0.14); bodyGrp.add(winBand);
      for (var pz = -2.2; pz <= 2.6; pz += 1.2) {
        var pil = new THREE.Mesh(new THREE.BoxGeometry(2.39, 0.96, 0.08), darkMat);
        pil.position.set(0, 2.02, pz); bodyGrp.add(pil);
      }

      // Curved front panoramic windshield + LED destination marquee ("PRAIA NOVA")
      var ws = new THREE.Mesh(new THREE.PlaneGeometry(2.08, 1.18), glassMat);
      ws.position.set(0, 1.88, -3.77); ws.rotation.x = -0.10; bodyGrp.add(ws);
      var crackMesh = new THREE.Mesh(crackGeo, crackMat);
      crackMesh.scale.set(1.6, 1.9, 1);
      crackMesh.position.set(0, 1.92, -3.79); crackMesh.rotation.x = -0.10; crackMesh.visible = false;
      bodyGrp.add(crackMesh);
      var marquee = new THREE.Mesh(
        new THREE.BoxGeometry(1.48, 0.24, 0.06),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b })
      );
      marquee.position.set(0, 2.68, -3.66); bodyGrp.add(marquee);

      // Rear window & engine ventilation louver grille
      var rWin = new THREE.Mesh(new THREE.PlaneGeometry(1.92, 0.68), glassMat);
      rWin.position.set(0, 2.15, 3.79); rWin.rotation.y = Math.PI; bodyGrp.add(rWin);
      var louver = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.42, 0.08), darkMat);
      louver.position.set(0, 0.92, 3.78); bodyGrp.add(louver);

      // Twin folding passenger doors on curb (+X) side
      for (var dz = -2.35; dz <= 1.25; dz += 3.6) {
        var door = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.98, 0.88), darkMat);
        door.position.set(1.19, 1.38, dz); bodyGrp.add(door);
      }

      // Twin aerodynamic roof AC condenser pods
      for (var az = -1.2; az <= 1.6; az += 2.8) {
        var ac = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.72, 0.26, 8), new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.5 }));
        ac.scale.set(1.3, 1, 1.8); ac.position.set(0, 3.12, az); bodyGrp.add(ac);
      }

      // Long curved side mirrors, front/rear bumpers & chrome exhaust
      for (var ms = -1; ms <= 1; ms += 2) {
        var arm = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.44, 6), darkMat);
        arm.rotation.z = Math.PI / 2; arm.position.set(ms * 1.24, 1.95, -3.45); bodyGrp.add(arm);
        var mir = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.34, 0.14), darkMat);
        mir.position.set(ms * 1.44, 1.88, -3.48); bodyGrp.add(mir);
      }
      var fB = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.28, 0.20), darkMat);
      fB.position.set(0, 0.44, -3.76); bodyGrp.add(fB);
      var rB = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.28, 0.20), darkMat);
      rB.position.set(0, 0.44, 3.74); bodyGrp.add(rB);

      var hlMatL = headMat.clone(), hlMatR = headMat.clone(), tlMat = tailMat.clone();
      var hlL = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.08), hlMatL);
      hlL.position.set(-0.84, 0.72, -3.78); bodyGrp.add(hlL);
      var hlR = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.08), hlMatR);
      hlR.position.set(0.84, 0.72, -3.78); bodyGrp.add(hlR);
      var tlL = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.24, 0.08), tlMat);
      tlL.position.set(-0.92, 0.86, 3.78); bodyGrp.add(tlL);
      var tlR = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.24, 0.08), tlMat);
      tlR.position.set(0.92, 0.86, 3.78); bodyGrp.add(tlR);

      var wheels = [
        makeBusWheel(-1.08, 0.46, -2.35, false),
        makeBusWheel(1.08, 0.46, -2.35, false),
        makeBusWheel(-1.02, 0.46, 1.92, true),
        makeBusWheel(1.02, 0.46, 1.92, true),
      ];
      for (var wi = 0; wi < wheels.length; wi++) g.add(wheels[wi]);

      root.add(g);
      return {
        g: g, bikeBody: bodyGrp, wheels: wheels, riderGroup: null,
        radius: 2.35, baseWheelY: 0.46,
        crackMesh: crackMesh, hlMatL: hlMatL, hlMatR: hlMatR, tlMat: tlMat,
      };
    }

    // === 1C. Sculpted Agricultural Tractor (Trator — Huge Deep-Treaded Rear Tires & Flashing Beacon!) ===
    var tractorHoodGeo = buildExtrudedCarGeo([
      [-1.58, 0.76], [-1.62, 1.24], [-1.36, 1.46], [-0.15, 1.50],
      [0.05, 1.20], [0.05, 0.74],
    ], 0.92, 0.10);
    var tractorRearTireGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.42, 18);
    var tractorRearRimGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.44, 12);
    var tractorLugGeo = new THREE.BoxGeometry(0.45, 0.08, 0.14);
    var tractorFrontTireGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.24, 14);
    var tractorFrontRimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.26, 10);

    function makeTractorWheel(x, y, z, big, rimMat) {
      var wg = new THREE.Group();
      wg.position.set(x, y, z);
      var tire = new THREE.Mesh(big ? tractorRearTireGeo : tractorFrontTireGeo, tireMat);
      tire.rotation.z = Math.PI / 2; tire.castShadow = true; wg.add(tire);
      var rim = new THREE.Mesh(big ? tractorRearRimGeo : tractorFrontRimGeo, rimMat);
      rim.rotation.z = Math.PI / 2; wg.add(rim);
      if (big) {
        for (var li = 0; li < 10; li++) {
          var ang = (li / 10) * Math.PI * 2;
          var lug = new THREE.Mesh(tractorLugGeo, tireMat);
          lug.position.set(0, Math.sin(ang) * 0.68, Math.cos(ang) * 0.68);
          lug.rotation.x = -ang;
          wg.add(lug);
        }
      }
      return wg;
    }

    function makeTractor(color) {
      var g = new THREE.Group();
      addAo(g, 2.35, 3.6);
      var bodyGrp = new THREE.Group();
      g.add(bodyGrp);

      var paintMat = makeCarPaintMat({
        color: color || pick([0x15803d, 0xb91c1c, 0xd97706]), roughness: 0.34, metalness: 0.32, clearcoat: 0.65,
      });
      var rimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.42, metalness: 0.25 });

      // Sculpted rounded engine hood & heavy chassis spine
      var hood = new THREE.Mesh(tractorHoodGeo, paintMat);
      hood.castShadow = !_tFast; hood.receiveShadow = !_tFast; bodyGrp.add(hood);
      var chassis = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.36, 2.35), darkMat);
      chassis.position.set(0, 0.64, -0.18); chassis.castShadow = true; bodyGrp.add(chassis);

      // Front radiator grille + tall vertical curved exhaust stack!
      var grille = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.46, 0.08), darkMat);
      grille.position.set(0, 1.08, -1.62); bodyGrp.add(grille);
      var exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.25, 8), darkMat);
      exhaust.position.set(0.32, 1.98, -0.92); exhaust.castShadow = true; bodyGrp.add(exhaust);
      var exhTip = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.22, 8), chromeMat);
      exhTip.position.set(0.32, 2.60, -0.84); exhTip.rotation.x = 0.55; bodyGrp.add(exhTip);

      // Curved rear fender arches wrapping around massive rear wheels
      for (var fs = -1; fs <= 1; fs += 2) {
        var fender = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.84, 0.48, 14, 1, true, 0, Math.PI * 0.72), paintMat);
        fender.rotation.z = Math.PI / 2; fender.rotation.x = -Math.PI * 0.36;
        fender.material = paintMat.clone(); fender.material.side = THREE.DoubleSide;
        fender.position.set(fs * 0.88, 0.68, 0.78); bodyGrp.add(fender);
      }

      // Open ROPS safety roll-cage cab + curved canopy roof + flashing amber beacon
      var deck = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.14, 1.15), darkMat);
      deck.position.set(0, 1.02, 0.55); bodyGrp.add(deck);
      var seat = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.36, 0.44), darkMat);
      seat.position.set(0, 1.28, 0.68); bodyGrp.add(seat);
      var steerCol = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.55, 6), darkMat);
      steerCol.position.set(0, 1.42, 0.14); steerCol.rotation.x = 0.52; bodyGrp.add(steerCol);
      var wheelRing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 6, 12), darkMat);
      wheelRing.position.set(0, 1.62, 0.28); wheelRing.rotation.x = 1.05; bodyGrp.add(wheelRing);

      for (var rx = -0.52; rx <= 0.52; rx += 1.04) {
        for (var rz = 0.06; rz <= 1.08; rz += 1.02) {
          var post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.38, 6), darkMat);
          post.position.set(rx, 1.72, rz); bodyGrp.add(post);
        }
      }
      var canopy = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.12, 1.34), paintMat);
      canopy.position.set(0, 2.42, 0.57); canopy.castShadow = true; bodyGrp.add(canopy);
      var amberLampMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
      var beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.18, 8), amberLampMat);
      beacon.position.set(0, 2.56, 0.57); bodyGrp.add(beacon);

      // Rear steel tow hitch + front weight bumper
      var hitch = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.36), darkMat);
      hitch.position.set(0, 0.54, 1.32); bodyGrp.add(hitch);
      var fWeight = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.28, 0.24), darkMat);
      fWeight.position.set(0, 0.72, -1.58); bodyGrp.add(fWeight);

      var hlMatL = headMat.clone(), hlMatR = headMat.clone(), tlMat = tailMat.clone();
      var hlL = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10), hlMatL);
      hlL.rotation.x = Math.PI / 2; hlL.position.set(-0.46, 1.12, -1.58); bodyGrp.add(hlL);
      var hlR = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10), hlMatR);
      hlR.rotation.x = Math.PI / 2; hlR.position.set(0.46, 1.12, -1.58); bodyGrp.add(hlR);
      var tlL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 0.06), tlMat);
      tlL.position.set(-0.78, 1.32, 1.36); bodyGrp.add(tlL);
      var tlR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 0.06), tlMat);
      tlR.position.set(0.78, 1.32, 1.36); bodyGrp.add(tlR);

      var wheels = [
        makeTractorWheel(-0.62, 0.38, -1.16, false, rimMat),
        makeTractorWheel(0.62, 0.38, -1.16, false, rimMat),
        makeTractorWheel(-0.88, 0.68, 0.78, true, rimMat),
        makeTractorWheel(0.88, 0.68, 0.78, true, rimMat),
      ];
      for (var wi = 0; wi < wheels.length; wi++) g.add(wheels[wi]);

      root.add(g);
      return {
        g: g, bikeBody: bodyGrp, wheels: wheels, riderGroup: null,
        radius: 1.55, baseWheelY: 0.38, beaconMat: amberLampMat,
        hlMatL: hlMatL, hlMatR: hlMatR, tlMat: tlMat,
      };
    }

    // === 1D. Sculpted Mototriciclo (Triciclo — Curved Front Cowl, Arched Canopy & Dual Rear Wheels!) ===
    var trikeCowlGeo = buildExtrudedCarGeo([
      [-1.34, 0.34], [-1.38, 0.72], [-1.05, 1.12], [-0.46, 1.24],
      [-0.42, 0.36],
    ], 0.86, 0.10);
    var trikeTubGeo = buildExtrudedCarGeo([
      [0.05, 0.34], [0.05, 0.92], [1.18, 0.92], [1.28, 0.68], [1.22, 0.34],
    ], 1.24, 0.09);

    function makeTrike(color) {
      var g = new THREE.Group();
      addAo(g, 1.55, 2.85);
      var bodyGrp = new THREE.Group();
      g.add(bodyGrp);

      var paintMat = makeCarPaintMat({
        color: color || pick([0x0284c7, 0xd97706, 0x16a34a, 0xdc2626]), roughness: 0.28, metalness: 0.35, clearcoat: 0.8,
      });
      var canvasMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.86 });

      // Curved front fairing cowl + wide rear sculpted passenger/cargo tub
      var cowl = new THREE.Mesh(trikeCowlGeo, paintMat);
      cowl.castShadow = !_tFast; bodyGrp.add(cowl);
      var tub = new THREE.Mesh(trikeTubGeo, paintMat);
      tub.castShadow = !_tFast; bodyGrp.add(tub);

      // Curved windshield + handlebars + rear canopy frame & arched canvas roof
      var ws = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.56), glassMat);
      ws.position.set(0, 1.38, -0.78); ws.rotation.x = -0.34; bodyGrp.add(ws);
      var crackMesh = new THREE.Mesh(crackGeo, crackMat);
      crackMesh.scale.set(0.65, 1.0, 1);
      crackMesh.position.set(0, 1.38, -0.80); crackMesh.rotation.x = -0.34; crackMesh.visible = false;
      bodyGrp.add(crackMesh);
      var bar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.045, 0.045), chromeMat);
      bar.position.set(0, 1.12, -0.56); bodyGrp.add(bar);

      for (var ts = -0.54; ts <= 0.54; ts += 1.08) {
        var rPostF = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.92, 6), darkMat);
        rPostF.position.set(ts, 1.36, -0.58); bodyGrp.add(rPostF);
        var rPostB = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.92, 6), darkMat);
        rPostB.position.set(ts, 1.36, 1.08); bodyGrp.add(rPostB);
      }
      var roofArch = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.66, 1.88, 12, 1, false, 0, Math.PI), canvasMat);
      roofArch.rotation.z = Math.PI / 2; roofArch.rotation.y = Math.PI / 2;
      roofArch.scale.set(0.45, 1, 1);
      roofArch.position.set(0, 1.72, 0.25); roofArch.castShadow = true; bodyGrp.add(roofArch);

      // Curved front mudguard & round headlamp / rear taillights
      var fGuard = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.20, 10, 1, true, 0, Math.PI * 0.7), paintMat);
      fGuard.rotation.z = Math.PI / 2; fGuard.rotation.x = -Math.PI * 0.35;
      fGuard.material = paintMat.clone(); fGuard.material.side = THREE.DoubleSide;
      fGuard.position.set(0, 0.29, -1.04); bodyGrp.add(fGuard);

      var hlMatL = headMat.clone(), hlMatR = headMat.clone(), tlMat = tailMat.clone();
      var hl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 10), hlMatL);
      hl.rotation.x = Math.PI / 2; hl.position.set(0, 0.78, -1.39); bodyGrp.add(hl);
      var tlL = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 8), tlMat);
      tlL.rotation.x = Math.PI / 2; tlL.position.set(-0.46, 0.64, 1.29); bodyGrp.add(tlL);
      var tlR = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 8), tlMat);
      tlR.rotation.x = Math.PI / 2; tlR.position.set(0.46, 0.64, 1.29); bodyGrp.add(tlR);

      // 3 alloy wheels (1 center front + 2 rear axle!)
      var wheels = [
        makeAlloyWheel(0, 0.27, -1.02, 0.88),
        makeAlloyWheel(-0.56, 0.27, 0.76, 0.88),
        makeAlloyWheel(0.56, 0.27, 0.76, 0.88),
      ];
      for (var wi = 0; wi < wheels.length; wi++) g.add(wheels[wi]);

      root.add(g);
      return {
        g: g, bikeBody: bodyGrp, wheels: wheels, riderGroup: null,
        radius: 1.05, baseWheelY: 0.27,
        crackMesh: crackMesh, hlMatL: hlMatL, hlMatR: hlMatR, tlMat: tlMat,
      };
    }

    // === 1D. Universal Damage System for ALL Cars (Uno, Sedan, Hatch, Pickup, Police!) ===
    function applyCarDamage(v, amt, hitFront, hitRear, hitSide, fx, sound, notifyFn) {
      if (!v || v.kind !== 'car') return;
      v.damage = Math.min(100, (v.damage || 0) + amt);
      if (hitSide < 0) v._sideDmgL = Math.min(1, (v._sideDmgL || 0) + amt / 38);
      if (hitSide > 0) v._sideDmgR = Math.min(1, (v._sideDmgR || 0) + amt / 38);

      if (hitFront && amt > 6) {
        if (!v.hlBrokenL && (Math.random() < 0.55 || v.hlBrokenR)) {
          v.hlBrokenL = true;
          if (notifyFn) notifyFn('Farol esquerdo quebrou!');
        } else if (!v.hlBrokenR) {
          v.hlBrokenR = true;
          if (notifyFn) notifyFn('Farol direito quebrou!');
        }
        if (!v.waterLeak && (amt > 14 || v.damage > 44) && Math.random() < 0.55) {
          v.waterLeak = true;
          if (notifyFn) notifyFn('Radiador furado! Vazando água.');
        }
        if (!v.oilLeak && (amt > 16 || v.damage > 36) && Math.random() < 0.52) {
          v.oilLeak = true;
          if (notifyFn) notifyFn('Cárter trincado! Vazando óleo.');
        }
      }
      if (hitRear && !v.tlBroken && amt > 8) {
        v.tlBroken = true;
        if (notifyFn) notifyFn('Lanterna traseira quebrou!');
      }
      if (!v.flatTire && ((hitSide !== 0 && amt > 9) || amt > 18 || (v.damage > 52 && Math.random() < 0.45))) {
        v.flatTire = hitSide !== 0 ? hitSide : (Math.random() < 0.5 ? -1 : 1);
        v.psi = Math.min(v.psi || 24, 6);
        if (notifyFn) notifyFn('Pneu furou! Calibre ou repare na oficina.');
      }
      if (!v.onFire && !v.exploded && v.damage >= 68) {
        v.onFire = true;
        v.fireTimer = 9.5;
        if (!v._fireGrp) {
          var fg = new THREE.Group();
          var flOuter = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.35, 7), new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.88 }));
          flOuter.position.set(0, 0.55, 0); fg.add(flOuter);
          var flInner = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.92, 6), new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95 }));
          flInner.position.set(0, 0.42, 0); fg.add(flInner);
          fg.position.set(0, 0.95, -1.05);
          v.g.add(fg);
          v._fireGrp = fg;
        }
        v._fireGrp.visible = true;
        if (fx && fx.spawnFirePuff) fx.spawnFirePuff(v.x, 1.2, v.z, 1.2);
        if (notifyFn) notifyFn('Cuidado! O carro pegou fogo!');
      }
      if (!v.engineBroken && v.damage >= 90) {
        v.engineBroken = true;
        v.curSpeed = 0;
        if (notifyFn) notifyFn('Motor quebrou! Repare na Oficina, Garagem ou Mercado.');
      }
      syncCarDamageVisuals(v);
      // Animate the 4 Sound-System Cars: vibing NPCs inside, pulsing LEDs & booming speaker cones!
      for (var sci = 0; sci < soundCars.length; sci++) {
        var scv = soundCars[sci];
        var pulse = musicActive ? (0.35 + musicBeat * 0.65) : 0.25;
        var beatWave = Math.sin(sirenPhase * 0.85 + sci * 1.4);
        var bounce = (musicActive ? musicBeat : (0.5 + 0.5 * beatWave)) * 0.08;
        if (scv.vibingNpcs) {
          for (var vi = 0; vi < scv.vibingNpcs.length; vi++) {
            var npc = scv.vibingNpcs[vi];
            var ph = sirenPhase * 0.92 + npc.phaseOff;
            var bob = Math.sin(ph) * (musicActive ? (0.045 + musicBeat * 0.055) : 0.03);
            npc.head.rotation.x = Math.sin(ph * 1.05) * (0.22 + pulse * 0.24);
            npc.head.rotation.z = Math.cos(ph * 0.52) * 0.14;
            npc.body.position.y = bob;
            if (npc.isBedDancer) {
              npc.body.rotation.y = Math.sin(ph * 0.5) * 0.28;
              npc.arms[0].rotation.x = 2.25 + Math.sin(ph) * 0.45;
              npc.arms[1].rotation.x = 2.25 - Math.sin(ph) * 0.45;
            } else if (npc.isDriver) {
              npc.arms[0].rotation.x = 1.05;
              npc.arms[1].rotation.x = 1.05 + Math.sin(ph * 0.5) * 0.18;
            } else {
              npc.arms[0].rotation.x = 1.65 + Math.sin(ph) * 0.42;
              npc.arms[1].rotation.x = 0.85 - Math.sin(ph) * 0.35;
            }
          }
        }
        if (scv.ledBar) scv.ledBar.scale.set(1 + bounce * 1.5, 1 + bounce * 4.5, 1);
        if (scv.cabinGlow) scv.cabinGlow.material.opacity = musicActive ? (0.08 + musicBeat * 0.28) : 0.08;
        if (scv.spkCones && scv.spkCones.length) {
          var coneSc = 1 + (musicActive ? musicBeat * 0.34 : 0.06 * Math.abs(beatWave));
          for (var spk = 0; spk < scv.spkCones.length; spk++) {
            scv.spkCones[spk].scale.set(coneSc, 1 + bounce * 3.0, coneSc);
          }
        }
      }
      void fx; void sound;
    }

    function syncCarDamageVisuals(v) {
      if (!v || v.kind !== 'car') return;
      if (v.crackMesh) v.crackMesh.visible = (v.damage || 0) >= 38;
      if (v.hlMatL) {
        v.hlMatL.color.setHex(v.hlBrokenL ? 0x1e2024 : 0xfff4d6);
        if (v.hlMatL.emissive) v.hlMatL.emissiveIntensity = v.hlBrokenL ? 0.0 : 2.65;
      }
      if (v.hlMatR) {
        v.hlMatR.color.setHex(v.hlBrokenR ? 0x1e2024 : 0xfff4d6);
        if (v.hlMatR.emissive) v.hlMatR.emissiveIntensity = v.hlBrokenR ? 0.0 : 2.65;
      }
      if (v.tlMat) {
        v.tlMat.color.setHex(v.tlBroken ? 0x261010 : 0x7f1d1d);
        if (v.tlMat.emissive) v.tlMat.emissiveIntensity = v.tlBroken ? 0.0 : 2.25;
      }
      if (v.wheels && v.wheels.length >= 2) {
        var bwY = v.baseWheelY || 0.30;
        var flatY = bwY * 0.74;
        v.wheels[0].scale.y = v.flatTire === -1 ? 0.72 : 1.0;
        v.wheels[1].scale.y = v.flatTire === 1 ? 0.72 : 1.0;
        v.wheels[0].position.y = v.flatTire === -1 ? flatY : bwY;
        v.wheels[1].position.y = v.flatTire === 1 ? flatY : bwY;
      }
      if (v.bikeBody) {
        var sag = v.flatTire ? v.flatTire * 0.08 : 0;
        var dentTilt = ((v._sideDmgR || 0) - (v._sideDmgL || 0)) * 0.09;
        v.bikeBody.rotation.z = sag + dentTilt;
        v.bikeBody.rotation.x = Math.min(0.08, (v.damage || 0) * 0.0007);
        v.bikeBody.position.y = -(v.flatTire ? 0.06 : 0);
      }
    }

    function repairCar(v) {
      if (!v) return;
      v.damage = 0;
      v.hlBrokenL = false; v.hlBrokenR = false; v.tlBroken = false;
      v.flatTire = 0; v.oilLeak = false; v.waterLeak = false; v.engineBroken = false;
      v.onFire = false; v.exploded = false; v.fireTimer = 0;
      if (v._fireGrp) v._fireGrp.visible = false;
      v._sideDmgL = 0; v._sideDmgR = 0;
      v.oil = Math.max(v.oil || 0, 95);
      v.water = Math.max(v.water || 0, 95);
      v.psi = v.maxPsi || 30;
      syncCarDamageVisuals(v);
    }

    // === 2. Motorcycle + Detachable Helmeted Rider ===
    // Optional external GLB cache for user-supplied moto.glb / bicicleta.glb
    var customTwoWheelerGlbs = { moto: null, bike: null };
    var customTwoWheelerWaiters = { moto: [], bike: [] };

    function normalizeTwoWheelerGlb(rawScene, targetLen, yawOffset) {
      var model = rawScene.clone(true);
      var allowShadow = !isMobileTraffic && !_tPerf.isSoftwareGl;
      model.traverse(function (ch) {
        if (!ch.isMesh) return;
        ch.castShadow = allowShadow;
        ch.receiveShadow = allowShadow;
        var mats = Array.isArray(ch.material) ? ch.material : (ch.material ? [ch.material] : []);
        for (var mi = 0; mi < mats.length; mi++) {
          var mt = mats[mi];
          if (!mt) continue;
          if (mt.transmission && mt.transmission > 0) {
            mt.transmission = 0;
            mt.transparent = true;
            mt.opacity = 0.40;
            mt.depthWrite = false;
          }
          if (typeof mt.envMapIntensity === 'number') {
            mt.envMapIntensity = Math.max(mt.envMapIntensity, 1.25);
          }
        }
      });
      model.updateMatrixWorld(true);
      var b0 = new THREE.Box3().setFromObject(model);
      var s0 = new THREE.Vector3();
      b0.getSize(s0);
      if (s0.x > s0.z * 1.15) {
        model.rotation.y += Math.PI / 2;
        model.updateMatrixWorld(true);
      }
      if (typeof yawOffset === 'number') {
        model.rotation.y += yawOffset;
        model.updateMatrixWorld(true);
      } else {
        var frontZ = 0, frontN = 0, rearZ = 0, rearN = 0;
        var nb = new THREE.Box3(), nc = new THREE.Vector3();
        model.traverse(function (ch) {
          if (!ch.isMesh || !ch.name) return;
          var nm = ch.name.toLowerCase();
          var isFront = /handle|bar|fork|front|head|lamp|steer|visor|guid|farol|frente/.test(nm);
          var isRear = /seat|saddle|rear|tail|chain|exhaust|muffler|gear|rack|banco|traseir|escap/.test(nm);
          if (!isFront && !isRear) return;
          nb.setFromObject(ch);
          nb.getCenter(nc);
          if (isFront && !isRear) { frontZ += nc.z; frontN++; }
          else if (isRear && !isFront) { rearZ += nc.z; rearN++; }
        });
        if (frontN > 0 && rearN > 0 && (frontZ / frontN) > (rearZ / rearN)) {
          model.rotation.y += Math.PI;
          model.updateMatrixWorld(true);
        }
      }
      var b1 = new THREE.Box3().setFromObject(model);
      var s1 = new THREE.Vector3();
      b1.getSize(s1);
      var len = Math.max(s1.x, s1.z);
      if (len > 0.001) model.scale.setScalar(targetLen / len);
      model.updateMatrixWorld(true);
      var b2 = new THREE.Box3().setFromObject(model);
      var c2 = new THREE.Vector3();
      b2.getCenter(c2);
      model.position.x -= c2.x;
      model.position.z -= c2.z;
      model.position.y -= b2.min.y;
      return model;
    }

    function probeAndLoadTwoWheelerGlb(kind, url, targetLen, yawOffset) {
      if (!window.GLTFLoader) return;
      new window.GLTFLoader().load(url, function (gltf) {
        var scn = gltf.scene || (gltf.scenes && gltf.scenes[0]);
        if (!scn) return;
        customTwoWheelerGlbs[kind] = { scene: scn, targetLen: targetLen, yawOffset: yawOffset };
        var list = customTwoWheelerWaiters[kind];
        customTwoWheelerWaiters[kind] = [];
        for (var i = 0; i < list.length; i++) list[i](scn, targetLen, yawOffset);
        console.log('[TwoWheeler GLB] Carregado:', url);
      }, undefined, function (err) {
        console.warn('[TwoWheeler GLB] Falha ao carregar', url, err);
      });
    }
    // Load the real Vespa GLB present in /assets/models/ (no 404 HEAD requests!)
    probeAndLoadTwoWheelerGlb('moto', '/models/vespa_moto.glb', 1.98);

    function makeSpokedWheel(outerR, tireThick, rimR, spokeCount, matTire, matRim) {
      var wg = new THREE.Group();
      var tire = new THREE.Mesh(new THREE.TorusGeometry(outerR - tireThick * 0.5, tireThick * 0.5, 8, 18), matTire);
      tire.rotation.y = Math.PI / 2;
      tire.castShadow = !_tFast;
      wg.add(tire);
      var rim = new THREE.Mesh(new THREE.TorusGeometry(rimR, Math.max(0.014, tireThick * 0.22), 6, 16), matRim);
      rim.rotation.y = Math.PI / 2;
      wg.add(rim);
      var hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, tireThick * 1.15, 8), matRim);
      hub.rotation.z = Math.PI / 2;
      wg.add(hub);
      for (var si = 0; si < spokeCount; si++) {
        var sp = new THREE.Mesh(new THREE.BoxGeometry(0.012, rimR * 1.96, 0.014), matRim);
        sp.rotation.x = (si / spokeCount) * Math.PI;
        wg.add(sp);
      }
      return wg;
    }

    function makeMoto(color) {
      var g = new THREE.Group();
      addAo(g, 0.92, 2.25);
      var bikeBody = new THREE.Group();
      g.add(bikeBody);

      var procMeshGrp = new THREE.Group();
      bikeBody.add(procMeshGrp);

      var bodyMat = makeCarPaintMat({
        color: color, roughness: 0.22, metalness: 0.62, clearcoat: 1.0, clearcoatRoughness: 0.09, envMapIntensity: 1.35,
      });
      var rubberMat = new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.92, metalness: 0.0 });
      var engineMat = new THREE.MeshStandardMaterial({ color: 0x2a2e35, roughness: 0.45, metalness: 0.72 });
      var seatMat = new THREE.MeshStandardMaterial({ color: 0x1f1c1b, roughness: 0.86, metalness: 0.05 });
      var visorMat = makeCarPaintMat({ color: 0x0b1220, roughness: 0.08, metalness: 0.55, clearcoat: 1.0 });
      var jacket = new THREE.MeshStandardMaterial({ color: pick([0x1f2428, 0x7c2020, 0x243b5a, 0x2b3036]), roughness: 0.82 });
      var pantsMat = new THREE.MeshStandardMaterial({ color: pick(pantsPalette), roughness: 0.90 });
      var helmet = new THREE.MeshStandardMaterial({ color: pick([0xe6e8ea, 0x1a1c1f, 0xd63636, 0x2455a4, 0xf59e0b]), roughness: 0.22, metalness: 0.35 });

      // Cradle frame & rear swingarm
      var spineFrame = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 1.08), darkMat);
      spineFrame.position.set(0, 0.66, -0.02); procMeshGrp.add(spineFrame);
      var engineBlk = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.44), engineMat);
      engineBlk.position.set(0, 0.48, -0.08); engineBlk.castShadow = true; procMeshGrp.add(engineBlk);
      for (var fi = 0; fi < 4; fi++) {
        var fin = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.022, 0.28), chromeMat);
        fin.position.set(0, 0.52 + fi * 0.052, -0.10); procMeshGrp.add(fin);
      }
      var swingL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.58), engineMat);
      swingL.position.set(-0.14, 0.33, 0.40); procMeshGrp.add(swingL);
      var swingR = swingL.clone(); swingR.position.x = 0.14; procMeshGrp.add(swingR);

      // Sculpted teardrop fuel tank & stepped seat
      var tank = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), bodyMat);
      tank.scale.set(0.84, 0.72, 1.48);
      tank.position.set(0, 0.84, -0.16); tank.castShadow = true; procMeshGrp.add(tank);
      var seat = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.11, 0.64), seatMat);
      seat.position.set(0, 0.75, 0.32); seat.rotation.x = -0.06; seat.castShadow = true; procMeshGrp.add(seat);
      var tailFair = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.36), bodyMat);
      tailFair.position.set(0, 0.78, 0.66); tailFair.rotation.x = 0.24; procMeshGrp.add(tailFair);

      // Exhaust pipe + muffler with chrome heat shield
      var pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.92, 8), engineMat);
      pipe.rotation.x = Math.PI / 2 - 0.14;
      pipe.position.set(0.20, 0.36, 0.24); procMeshGrp.add(pipe);
      var muffler = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.054, 0.54, 10), chromeMat);
      muffler.rotation.x = Math.PI / 2 - 0.18;
      muffler.position.set(0.21, 0.46, 0.56); muffler.castShadow = true; procMeshGrp.add(muffler);

      // Telescopic front forks + triple clamp + mudguard
      for (var fs = -1; fs <= 1; fs += 2) {
        var fork = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.78, 8), chromeMat);
        fork.position.set(fs * 0.12, 0.64, -0.52);
        fork.rotation.x = -0.34; fork.castShadow = true; procMeshGrp.add(fork);
      }
      var fFender = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.14, 10, 1, true, 0.25, Math.PI * 0.52), bodyMat);
      fFender.rotation.z = Math.PI / 2; fFender.material = bodyMat.clone(); fFender.material.side = THREE.DoubleSide;
      fFender.position.set(0, 0.32, -0.68); procMeshGrp.add(fFender);

      // Wide handlebars + black rubber grips + mirrors + levers
      var bar = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.70, 8), chromeMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, 0.99, -0.36); procMeshGrp.add(bar);
      for (var gs = -1; gs <= 1; gs += 2) {
        var grip = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.14, 8), rubberMat);
        grip.rotation.z = Math.PI / 2;
        grip.position.set(gs * 0.32, 0.99, -0.34); procMeshGrp.add(grip);
        var mStem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.18, 5), darkMat);
        mStem.position.set(gs * 0.24, 1.08, -0.36); mStem.rotation.z = gs * -0.25; procMeshGrp.add(mStem);
        var mirror = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.065, 0.025), darkMat);
        mirror.position.set(gs * 0.29, 1.16, -0.36); procMeshGrp.add(mirror);
      }

      // Footpegs
      var pegBar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 6), darkMat);
      pegBar.rotation.z = Math.PI / 2;
      pegBar.position.set(0, 0.30, 0.06); procMeshGrp.add(pegBar);

      // Round/modern headlight housing + HDR lens + taillight
      var hlHouse = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.095, 0.12, 10), darkMat);
      hlHouse.rotation.x = Math.PI / 2;
      hlHouse.position.set(0, 0.88, -0.58); procMeshGrp.add(hlHouse);
      var hl = new THREE.Mesh(new THREE.CircleGeometry(0.092, 10), headMat);
      hl.rotation.y = Math.PI;
      hl.position.set(0, 0.88, -0.642); procMeshGrp.add(hl);
      var tl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.065, 0.04), tailMat);
      tl.position.set(0, 0.78, 0.84); procMeshGrp.add(tl);

      var wheels = [];
      for (var wz = -0.68; wz <= 0.68; wz += 1.36) {
        var wg = makeSpokedWheel(0.32, wz < 0 ? 0.105 : 0.135, 0.22, 5, rubberMat, chromeMat);
        wg.position.set(0, 0.32, wz);
        var disc = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.016, 12), chromeMat);
        disc.rotation.z = Math.PI / 2; disc.position.x = -0.075; wg.add(disc);
        procMeshGrp.add(wg);
        wheels.push(wg);
      }

      // Auto-attach moto.glb if already loaded or uploaded later!
      function applyMotoGlb(rawScn, tLen, yOff) {
        procMeshGrp.visible = false;
        var norm = normalizeTwoWheelerGlb(rawScn, tLen, yOff);
        bikeBody.add(norm);
      }
      if (customTwoWheelerGlbs.moto) {
        applyMotoGlb(customTwoWheelerGlbs.moto.scene, customTwoWheelerGlbs.moto.targetLen, customTwoWheelerGlbs.moto.yawOffset);
      } else {
        customTwoWheelerWaiters.moto.push(applyMotoGlb);
      }

      // Properly posed NPC rider (leaning forward toward tank, hands ON grips, bent knees/feet on pegs!)
      var riderGroup = new THREE.Group();
      var hipPiv = new THREE.Group(); hipPiv.position.set(0, 0.78, 0.20); riderGroup.add(hipPiv);
      var torso = new THREE.Group(); torso.rotation.x = -0.34; hipPiv.add(torso); // Lean FORWARD toward -Z!
      var chest = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.46, 0.21), jacket);
      chest.position.set(0, 0.24, 0); chest.castShadow = true; torso.add(chest);
      var head = new THREE.Mesh(new THREE.SphereGeometry(0.138, 10, 8), helmet);
      head.position.set(0, 0.58, -0.02); head.castShadow = true; torso.add(head);
      var visor = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.085, 0.10), visorMat);
      visor.position.set(0, 0.58, -0.10); torso.add(visor);
      for (var s = -1; s <= 1; s += 2) {
        // Shoulder-attached arm reaching forward to grip handlebar end
        var sh = new THREE.Group(); sh.position.set(s * 0.20, 0.42, -0.02);
        sh.rotation.set(1.18, s * 0.22, s * -0.14);
        var uArm = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.26, 0.085), jacket);
        uArm.position.y = -0.12; sh.add(uArm);
        var fArm = new THREE.Group(); fArm.position.set(0, -0.24, 0); fArm.rotation.x = 0.22;
        var lArm = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.26, 0.075), jacket);
        lArm.position.y = -0.12; fArm.add(lArm);
        var glove = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, 0.085), rubberMat);
        glove.position.y = -0.26; fArm.add(glove);
        sh.add(fArm); torso.add(sh);

        // Jointed leg hugging tank with bent knee & foot on peg
        var legHip = new THREE.Group(); legHip.position.set(s * 0.15, 0.02, 0.0);
        legHip.rotation.set(1.06, 0, s * 0.18);
        var thigh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.36, 0.11), pantsMat);
        thigh.position.y = -0.18; legHip.add(thigh);
        var knee = new THREE.Group(); knee.position.set(0, -0.35, 0); knee.rotation.x = -1.42;
        var shin = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.36, 0.095), pantsMat);
        shin.position.y = -0.18; knee.add(shin);
        var boot = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.08, 0.19), rubberMat);
        boot.position.set(0, -0.36, -0.05); knee.add(boot);
        legHip.add(knee); hipPiv.add(legHip);
      }
      bikeBody.add(riderGroup);
      var motoRiderActor = { g: riderGroup, rig: hipPiv, legs: [], arms: [] };
      attachNpcGlb(motoRiderActor, hipPiv, {
        topColor: pick([0x1f2428, 0x7c2020, 0x243b5a, 0x2b3036]),
        bottomColor: pick(pantsPalette),
        heightScale: 0.96 + Math.random() * 0.08,
        weightScale: 0.92 + Math.random() * 0.16,
        poseMode: 'moto',
        mountParent: riderGroup,
        yOff: 0.12,
        disableShadow: true,
      });
      root.add(g);
      return { g: g, bikeBody: bikeBody, wheels: wheels, riderGroup: riderGroup, riderActor: motoRiderActor, radius: 0.78 };
    }

    // === 3. Bicycle + Detachable Pedaling Cyclist ===
    function makeBicycle(color) {
      var g = new THREE.Group();
      addAo(g, 0.78, 1.90);
      var bikeBody = new THREE.Group();
      g.add(bikeBody);

      var procMeshGrp = new THREE.Group();
      bikeBody.add(procMeshGrp);

      var frameMat = makeCarPaintMat({
        color: color, roughness: 0.28, metalness: 0.52, clearcoat: 0.85, clearcoatRoughness: 0.12,
      });
      var rubberMat = new THREE.MeshStandardMaterial({ color: 0x18191c, roughness: 0.92, metalness: 0.0 });
      var shirt = new THREE.MeshStandardMaterial({ color: pick(shirtPalette), roughness: 0.85 });
      var pants = new THREE.MeshStandardMaterial({ color: pick(pantsPalette), roughness: 0.90 });
      var skin = new THREE.MeshStandardMaterial({ color: pick(skinPalette), roughness: 0.72 });
      var hair = new THREE.MeshStandardMaterial({ color: pick([0x1c1512, 0x4b2e19, 0x0f0e0d, 0x705130]), roughness: 0.92 });

      // Full realistic diamond bicycle frame (top tube, down tube, seat tube, chainstays, seatstays, head tube & fork)
      function addTube(x1, y1, z1, x2, y2, z2, r, mat) {
        var v1 = new THREE.Vector3(x1, y1, z1);
        var v2 = new THREE.Vector3(x2, y2, z2);
        var dist = v1.distanceTo(v2);
        var m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, dist, 6), mat);
        m.position.copy(v1).add(v2).multiplyScalar(0.5);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v2.clone().sub(v1).normalize());
        m.castShadow = true;
        procMeshGrp.add(m);
      }
      // Head tube (-0.34, 0.78..0.88), bottom bracket (0, 0.30, 0.02), seat cluster (0, 0.76, 0.20)
      addTube(0, 0.76, 0.20, 0, 0.78, -0.34, 0.022, frameMat); // top tube
      addTube(0, 0.30, 0.02, 0, 0.68, -0.31, 0.024, frameMat); // down tube
      addTube(0, 0.30, 0.02, 0, 0.76, 0.20, 0.022, frameMat);  // seat tube
      addTube(0, 0.66, -0.30, 0, 0.88, -0.36, 0.026, frameMat); // head tube
      for (var bs = -1; bs <= 1; bs += 2) {
        addTube(bs * 0.03, 0.30, 0.02, bs * 0.06, 0.31, 0.56, 0.014, frameMat); // chainstays
        addTube(bs * 0.02, 0.74, 0.20, bs * 0.06, 0.31, 0.56, 0.014, frameMat); // seatstays
        addTube(bs * 0.02, 0.68, -0.31, bs * 0.055, 0.31, -0.56, 0.016, frameMat); // front fork blades
      }
      // Stem + wide handlebar + rubber grips
      addTube(0, 0.86, -0.36, 0, 0.99, -0.34, 0.018, chromeMat);
      var bar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.58, 7), chromeMat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, 0.99, -0.34); procMeshGrp.add(bar);
      for (var bgs = -1; bgs <= 1; bgs += 2) {
        var bGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.12, 7), rubberMat);
        bGrip.rotation.z = Math.PI / 2;
        bGrip.position.set(bgs * 0.27, 0.99, -0.32); procMeshGrp.add(bGrip);
      }
      // Saddle + seatpost
      addTube(0, 0.76, 0.20, 0, 0.87, 0.23, 0.015, chromeMat);
      var saddle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.26), rubberMat);
      saddle.position.set(0, 0.88, 0.22); procMeshGrp.add(saddle);
      // Crankset ring
      var chainring = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.016, 12), chromeMat);
      chainring.rotation.z = Math.PI / 2;
      chainring.position.set(0.055, 0.30, 0.02); procMeshGrp.add(chainring);

      var wheels = [];
      for (var wz = -0.56; wz <= 0.56; wz += 1.12) {
        var wg = makeSpokedWheel(0.31, 0.056, 0.27, 6, rubberMat, chromeMat);
        wg.position.set(0, 0.31, wz);
        procMeshGrp.add(wg);
        wheels.push(wg);
      }

      // Auto-attach bicicleta.glb if already loaded or uploaded later!
      function applyBikeGlb(rawScn, tLen, yOff) {
        procMeshGrp.visible = false;
        var norm = normalizeTwoWheelerGlb(rawScn, tLen, yOff);
        bikeBody.add(norm);
      }
      if (customTwoWheelerGlbs.bike) {
        applyBikeGlb(customTwoWheelerGlbs.bike.scene, customTwoWheelerGlbs.bike.targetLen, customTwoWheelerGlbs.bike.yawOffset);
      } else {
        customTwoWheelerWaiters.bike.push(applyBikeGlb);
      }

      // Properly posed NPC cyclist (seated cleanly on saddle y=0.91, z=0.215, gripping handlebar z=-0.33!)
      var riderGroup = new THREE.Group();
      var hipPiv = new THREE.Group(); hipPiv.position.set(0, 0.91, 0.215); riderGroup.add(hipPiv);
      var torso = new THREE.Group(); torso.rotation.x = -0.46; hipPiv.add(torso); // Lean FORWARD toward -Z!
      var chest = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.44, 0.19), shirt);
      chest.position.set(0, 0.23, 0); chest.castShadow = true; torso.add(chest);
      var head = new THREE.Mesh(new THREE.SphereGeometry(0.122, 10, 8), skin);
      head.position.set(0, 0.55, -0.02); torso.add(head);
      var hairC = new THREE.Mesh(new THREE.SphereGeometry(0.128, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.56), hair);
      hairC.position.set(0, 0.57, -0.01); torso.add(hairC);
      for (var cs = -1; cs <= 1; cs += 2) {
        var cSh = new THREE.Group(); cSh.position.set(cs * 0.18, 0.40, -0.02);
        cSh.rotation.set(1.32, cs * 0.18, cs * -0.14);
        var cArm = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.44, 0.075), skin);
        cArm.position.y = -0.22; cSh.add(cArm);
        torso.add(cSh);
      }

      var legs = [];
      for (var s = -1; s <= 1; s += 2) {
        var lp = new THREE.Group();
        lp.position.set(s * 0.11, 0.91, 0.215);
        lp.rotation.x = 0.85;
        var thigh = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.30, 0.095), pants);
        thigh.position.y = -0.15; lp.add(thigh);
        var knee = new THREE.Group(); knee.position.set(0, -0.28, 0); knee.rotation.x = -1.05;
        var shin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.30, 0.08), skin);
        shin.position.y = -0.15; knee.add(shin);
        var shoe = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.06, 0.16), rubberMat);
        shoe.position.set(0, -0.30, -0.04); knee.add(shoe);
        lp.add(knee);
        riderGroup.add(lp); legs.push(lp);
      }
      bikeBody.add(riderGroup);
      var bikeRiderActor = { g: riderGroup, rig: hipPiv, legs: legs, arms: [] };
      attachNpcGlb(bikeRiderActor, [hipPiv, legs[0], legs[1]], {
        topColor: pick(shirtPalette),
        bottomColor: pick(pantsPalette),
        heightScale: 0.94 + Math.random() * 0.10,
        weightScale: 0.88 + Math.random() * 0.16,
        poseMode: 'bike',
        mountParent: riderGroup,
        yOff: 0.14,
        disableShadow: true,
      });
      root.add(g);
      return { g: g, bikeBody: bikeBody, wheels: wheels, legs: legs, riderGroup: riderGroup, riderActor: bikeRiderActor, radius: 0.62 };
    }

    // === 4. Pedestrian (Adult or Child) ===
    function makePedestrian(isChild) {
      var g = new THREE.Group();
      var sc = isChild ? 0.68 : (0.94 + Math.random() * 0.12);
      addAo(g, 0.9 * sc, 0.9 * sc);
      var rig = new THREE.Group();
      rig.scale.setScalar(sc);
      g.add(rig);

      var skinHex = pick(skinPalette);
      var shirtHex = pick(isChild ? [0xef4444, 0xf59e0b, 0x3b82f6, 0x22c55e, 0xec4899] : shirtPalette);
      var pantsHex = pick(pantsPalette);
      var hairHex = pick([0x1c1512, 0x3d281a, 0x5c3e26, 0x0f0e0d]);
      var skin = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.74, metalness: 0.0 });
      var shirt = new THREE.MeshStandardMaterial({ color: shirtHex, roughness: 0.88, metalness: 0.0 });
      var pants = new THREE.MeshStandardMaterial({ color: pantsHex, roughness: 0.92, metalness: 0.0 });
      var hair = new THREE.MeshStandardMaterial({ color: hairHex, roughness: 0.94, metalness: 0.0 });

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
      var hSc = isChild ? (0.60 + Math.random() * 0.10) : (0.88 + Math.random() * 0.22);
      var wSc = isChild ? (0.82 + Math.random() * 0.14) : (0.84 + Math.random() * 0.36);
      var procChildren = collectDirectMeshes(rig);
      root.add(g);
      var pedObj = {
        g: g, rig: rig, arms: arms, legs: legs, isChild: isChild, radius: isChild ? 0.30 : 0.38 * Math.max(0.95, wSc),
        skinHex: skinHex, shirtHex: shirtHex, pantsHex: pantsHex, hairHex: hairHex,
        heightScale: hSc, weightScale: wSc,
      };
      attachNpcGlb(pedObj, procChildren, {
        topColor: shirtHex,
        bottomColor: pantsHex,
        heightScale: hSc,
        weightScale: wSc,
        poseMode: 'stand',
        mountParent: rig,
      });
      return pedObj;
    }

    function spawnFallenPed(x, z, vx, vz, yaw, isChild, fx, sound) {
      // Reuse a temp fallen ped slot (cap pool growth cleanly at 28 peds!)
      var target;
      if (peds.length < 24) {
        var built = makePedestrian(isChild);
        target = {
          g: built.g, rig: built.rig, arms: built.arms, legs: built.legs,
          isChild: isChild, radius: built.radius,
          skinHex: built.skinHex, shirtHex: built.shirtHex, pantsHex: built.pantsHex, hairHex: built.hairHex,
          speed: isChild ? 2.2 : 1.35, phase: 0,
          x: x, z: z, dir: 1, yaw: yaw || 0,
          fallen: true, fallTimer: 7.5, vx: vx, vz: vz, fallAngle: 0,
          carried: false, temp: true,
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

      var attObj = {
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
      attachNpcGlb(attObj, collectDirectMeshes(rig), {
        topColor: 0x1d4ed8,
        bottomColor: 0x1f2937,
        heightScale: 0.96 + Math.random() * 0.10,
        weightScale: 0.92 + Math.random() * 0.18,
        poseMode: 'stand',
        mountParent: rig,
        handProp: prop,
      });
      root.add(g);
      return attObj;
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
      if (v.kind === 'car') repairCar(v);

      // Bias spawn far ahead into horizon while keeping NPCs strictly on City 1 or City 2 land (never open ocean!)
      var fYaw = focusYaw || 0;
      var fSp = Math.abs(focusSpeed || 0);
      var fwdX = -Math.sin(fYaw), fwdZ = -Math.cos(fYaw);
      var minSafe = initial ? 22 : (fSp > 6 ? 70 : 58);
      var farBias = initial ? 0 : (fSp > 6 ? 82 : 62);
      var bestX = refX + fwdX * 68, bestZ = refZ + fwdZ * 68, bestAxis = 'x', bestDir = 1, bestYaw = -Math.PI / 2;
      var onCity2 = refX > 170;

      for (var tries = 0; tries < 12; tries++) {
        var anchorX = refX + fwdX * farBias * (initial ? 0 : 0.65);
        var anchorZ = refZ + fwdZ * farBias * (initial ? 0 : 0.65);
        var axis = Math.random() < 0.55 ? 'x' : 'z';
        var dir = Math.random() < 0.5 ? 1 : -1;
        var tx, tz, ty;
        var minX = onCity2 ? 238 : -80;
        var maxX = onCity2 ? 294 : 100;
        if (axis === 'x') {
          var m = Math.round((anchorZ - 2) / 32) + Math.floor((Math.random() - 0.5) * 2.4);
          m = Math.max(-2, Math.min(2, m));
          var rz = 2 + m * 32;
          var laneOffset = v.kind === 'bike' ? 5.6 : 3.4;
          tx = Math.max(minX, Math.min(maxX, anchorX + (Math.random() - 0.5) * (initial ? 110 : 120)));
          tz = rz + (dir > 0 ? laneOffset : -laneOffset);
          ty = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        } else {
          var k = onCity2 ? 4 : Math.max(-1, Math.min(1, Math.round((anchorX + 22) / 64)));
          var rx = -22 + k * 64;
          var laneOffsetZ = v.kind === 'bike' ? 5.6 : 3.4;
          tx = rx + (dir > 0 ? -laneOffsetZ : laneOffsetZ);
          tz = Math.max(-88, Math.min(92, anchorZ + (Math.random() - 0.5) * (initial ? 110 : 120)));
          ty = dir > 0 ? Math.PI : 0;
        }
        var tooCloseToVeh = false;
        for (var vi = 0; vi < vehicles.length; vi++) {
          var ov = vehicles[vi];
          if (ov === v) continue;
          if (Math.hypot(tx - ov.x, tz - ov.z) < 24) { tooCloseToVeh = true; break; }
        }
        bestX = tx; bestZ = tz; bestAxis = axis; bestDir = dir; bestYaw = ty;
        if (Math.hypot(tx - refX, tz - refZ) >= minSafe && !tooCloseToVeh) break;
      }

      v.x = bestX; v.z = bestZ; v.axis = bestAxis; v.dir = bestDir; v.yaw = bestYaw;
      v.curSpeed = v.baseSpeed;
    }

    function spawnVehicles() {
      var specs = [
        // 1 Police Patrol (keeps streets clean while ready to deploy up to 3 officers on crimes)
        { kind: 'car', model: 'police', speed: 8.4, initX: 16, initZ: 37.4, initDir: 1 },
        // 2 City Buses serving the 5 real Pontos de Ônibus (boarding & alighting!)
        { kind: 'car', model: 'bus', color: 0xf1f5f9, speed: 6.8, isRouteBus: true, initX: -66, initZ: 5.4, initDir: 1 },
        { kind: 'car', model: 'bus', color: 0xfef3c7, speed: 6.6, isRouteBus: true, initX: 74, initZ: -1.4, initDir: -1 },
        // 4 Routine Neighborhood Cars (Home Garage -> Beach Curb -> NPC Walks to Sand -> Return Home!)
        { kind: 'car', model: 'uno', color: 0x5E1418, speed: 7.4, routineIdx: 0 },
        { kind: 'car', color: 0xe2e8f0, speed: 7.6, pickup: false, routineIdx: 1 },
        { kind: 'car', color: 0x2563eb, speed: 7.2, pickup: true, routineIdx: 2 },
        { kind: 'car', model: 'uno', color: 0x475569, speed: 7.0, routineIdx: 3 },
        // 2 Vespa GLB motos & 2 bicycles right near the workshop and avenues so they are always visible!
        { kind: 'moto', speed: 8.8, initX: -8, initZ: 5.4, initDir: 1 },
        { kind: 'moto', speed: 8.2, initX: -24, initZ: -33.4, initDir: -1 },
        { kind: 'bike', speed: 3.9, initX: 6, initZ: 5.8, initDir: 1 },
        { kind: 'bike', speed: 3.6, initX: 12, initZ: 39.6, initDir: 1 },
      ];
      for (var i = 0; i < specs.length; i++) {
        var sp = specs[i];
        var built = sp.kind === 'car'
          ? (sp.model === 'police'
              ? makePoliceCar()
              : sp.model === 'uno'
                ? makeUnoTraffic(sp.color || 0x5E1418)
                : sp.model === 'bus'
                  ? makeBus(sp.color)
                  : sp.model === 'tractor'
                    ? makeTractor(sp.color)
                    : sp.model === 'trike'
                      ? makeTrike(sp.color)
                      : makeTrafficCar(carColors[i % carColors.length], sp.pickup))
          : sp.kind === 'moto'
            ? makeMoto(pick([0xb91c1c, 0x1d4ed8, 0x1f2937, 0xd97706]))
            : makeBicycle(pick([0x16a34a, 0x2563eb, 0xdc2626, 0xf59e0b]));
        var v = {
          kind: sp.kind,
          model: sp.model || sp.kind,
          isPolice: sp.model === 'police',
          redLampMat: built.redLampMat || null,
          blueLampMat: built.blueLampMat || null,
          beaconMat: built.beaconMat || null,
          baseWheelY: built.baseWheelY || 0.30,
          crackMesh: built.crackMesh || null,
          hlMatL: built.hlMatL || null,
          hlMatR: built.hlMatR || null,
          tlMat: built.tlMat || null,
          g: built.g,
          bikeBody: built.bikeBody,
          wheels: built.wheels,
          legs: built.legs || null,
          riderGroup: built.riderGroup || null,
          riderActor: built.riderActor || null,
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
          // Universal service & damage vitals for ALL vehicles
          fuel: sp.kind === 'moto' ? 8.5 : (sp.model === 'bus' ? 95 : sp.model === 'tractor' ? 52 : sp.model === 'trike' ? 16 : (sp.kind === 'car' ? 28 : 0)),
          maxFuel: sp.kind === 'moto' ? 14 : (sp.model === 'bus' ? 140 : sp.model === 'tractor' ? 75 : sp.model === 'trike' ? 24 : (sp.kind === 'car' ? 45 : 0)),
          oil: sp.kind === 'bike' ? 0 : 64,
          water: sp.kind === 'car' ? 68 : 0,
          psi: sp.kind === 'bike' ? 28 : (sp.model === 'bus' ? 82 : sp.model === 'tractor' ? 32 : 24),
          maxPsi: sp.kind === 'bike' ? 45 : (sp.model === 'bus' ? 95 : sp.model === 'tractor' ? 38 : (sp.kind === 'moto' ? 32 : 30)),
          damage: 0,
          hlBrokenL: false, hlBrokenR: false, tlBroken: false,
          flatTire: 0, oilLeak: false, waterLeak: false, engineBroken: false,
          _sideDmgL: 0, _sideDmgR: 0, _oilDropTick: 0, _flatSparkTick: 0, _smokeTick: 0,
        };
        if (typeof sp.initX === 'number' && typeof sp.initZ === 'number') {
          v.x = sp.initX; v.z = sp.initZ; v.axis = 'x'; v.dir = sp.initDir || 1;
          v.yaw = v.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
          v.curSpeed = v.baseSpeed;
        } else {
          placeOnLane(v, 0, -2, 0, 0, true);
        }
        if (sp.isRouteBus) {
          v.busRoute = { state: 'cruise', stopId: null, timer: 0, lastStopId: null, stopObj: null, alighted: false, boarded: false };
        }
        if (typeof sp.routineIdx === 'number') {
          v.routineIdx = sp.routineIdx;
          v.routine = null; // bound cleanly once world.getHomes() is available
        }
        v.g.position.set(v.x, 0, v.z);
        v.g.rotation.y = v.yaw;
        vehicles.push(v);
      }
      // Spawn the 4 custom GLB Sound-System Cars right on the main avenues!
      for (var si = 0; si < SOUND_CAR_SPECS.length; si++) {
        var sc = SOUND_CAR_SPECS[si];
        var sb = makeSoundCar(sc);
        var sv = {
          kind: "car",
          model: sc.model,
          isPolice: false,
          hasSoundSystem: true,
          soundId: sc.soundId,
          soundName: sc.soundName,
          trackIndex: si,
          ledColor: sc.ledColor,
          vibingNpcs: sb.vibingNpcs,
          ledMat: sb.ledMat,
          ledBar: sb.ledBar,
          cabinGlow: sb.cabinGlow,
          spkCones: sb.spkCones,
          redLampMat: null, blueLampMat: null, beaconMat: null,
          baseWheelY: 0.30,
          crackMesh: sb.crackMesh || null,
          hlMatL: sb.hlMatL || null, hlMatR: sb.hlMatR || null, tlMat: sb.tlMat || null,
          g: sb.g, bikeBody: sb.bikeBody, wheels: sb.wheels, legs: null, riderGroup: null,
          radius: sb.radius,
          baseSpeed: sc.speed, curSpeed: sc.speed, wheelAng: 0, phase: Math.random() * 6,
          x: sc.initX, z: sc.initZ,
          axis: "x", dir: sc.initDir,
          yaw: sc.initDir > 0 ? -Math.PI / 2 : Math.PI / 2,
          hasRider: false, hasDriver: true,
          fallen: false, fallAngle: 0, parked: false, playerDriven: false,
          fuel: 36, maxFuel: 45, oil: 75, water: 75, psi: 28, maxPsi: 30,
          damage: 0, hlBrokenL: false, hlBrokenR: false, tlBroken: false,
          flatTire: 0, oilLeak: false, waterLeak: false, engineBroken: false,
          _sideDmgL: 0, _sideDmgR: 0, _oilDropTick: 0, _flatSparkTick: 0, _smokeTick: 0,
        };
        sv.g.position.set(sv.x, 0, sv.z);
        sv.g.rotation.y = sv.yaw;
        vehicles.push(sv);
        soundCars.push(sv);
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
      var minSafe = initial ? 8 : 48;
      var onCity2 = refX > 170;
      var minX = onCity2 ? 238 : -80;
      var maxX = onCity2 ? 294 : 100;
      for (var tries = 0; tries < 8; tries++) {
        var m = Math.max(-2, Math.min(2, Math.round((anchorZ - 2) / 32) + Math.floor((Math.random() - 0.5) * 2.2)));
        var side = Math.random() < 0.5 ? 8.3 : -8.3;
        var tz = 2 + m * 32 + side + (Math.random() - 0.5) * 1.1;
        var tx = Math.max(minX, Math.min(maxX, anchorX + (Math.random() - 0.5) * (initial ? 78 : 88)));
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
          skinHex: built.skinHex, shirtHex: built.shirtHex, pantsHex: built.pantsHex, hairHex: built.hairHex,
          speed: isChild ? (2.1 + Math.random() * 1.1) : (1.15 + Math.random() * 0.55),
          phase: Math.random() * 6,
          x: 0, z: 0, dir: 1, yaw: 0,
          fallen: false, fallTimer: 0, fallAngle: 0, vx: 0, vz: 0, carried: false,
        };
        placePedOnSidewalk(p, 4, 2, 0, 0, true);
        peds.push(p);
      }
    }

    // Bind up to 4 nearest houses with living family NPCs (2 adults + 1 child) on daily routines!
    var _famCheckAt = 0;
    var _lastFamX = 99999, _lastFamZ = 99999;
    function syncFamilies(homes, focusX, focusZ, focusSpeed) {
      if (!homes || !homes.length) return;
      if (Math.abs(focusSpeed || 0) > 16) return; // Don't spike frame time spawning house NPCs while racing fast
      var nowMs = performance.now();
      var moved = Math.hypot(focusX - _lastFamX, focusZ - _lastFamZ);
      if (nowMs - _famCheckAt < 900 && moved < 18) return;
      _famCheckAt = nowMs;
      _lastFamX = focusX;
      _lastFamZ = focusZ;
      var sorted = homes.slice().sort(function (a, b) {
        return Math.hypot(a.x - focusX, a.z - focusZ) - Math.hypot(b.x - focusX, b.z - focusZ);
      });
      var wantIds = {};
      var maxHomes = Math.min(4, sorted.length);
      for (var i = 0; i < maxHomes; i++) {
        var h = sorted[i];
        wantIds[h.id] = true;
        if (!familyGroups[h.id]) {
          var members = [];
          var roles = ['parentA', 'parentB', 'child'];
          for (var r = 0; r < roles.length; r++) {
            var isChild = roles[r] === 'child';
            var built = makePedestrian(isChild);
            var fp = {
              g: built.g, rig: built.rig, arms: built.arms, legs: built.legs,
              isChild: isChild, radius: built.radius,
              skinHex: built.skinHex, shirtHex: built.shirtHex, pantsHex: built.pantsHex, hairHex: built.hairHex,
              speed: isChild ? 2.0 : 1.25,
              phase: Math.random() * 6,
              x: r === 0 ? h.treeX : r === 1 ? h.yardX : (h.hasPool ? h.poolX : h.yardX + 0.9),
              z: r === 0 ? h.treeZ : r === 1 ? h.yardZ : (h.hasPool ? h.poolZ : h.yardZ),
              dir: 1, yaw: h.rotY || 0,
              fallen: false, fallTimer: 0, fallAngle: 0, vx: 0, vz: 0,
              carried: false,
              home: h, role: roles[r],
            };
            peds.push(fp);
            members.push(fp);
          }
          familyGroups[h.id] = { home: h, members: members };
        }
      }
      var curIds = Object.keys(familyGroups);
      for (var k = 0; k < curIds.length; k++) {
        var cid = curIds[k];
        if (!wantIds[cid]) {
          var grp = familyGroups[cid];
          for (var m = 0; m < grp.members.length; m++) {
            var mp = grp.members[m];
            if (mp.carried) continue;
            root.remove(mp.g);
            var idx = peds.indexOf(mp);
            if (idx >= 0) peds.splice(idx, 1);
          }
          delete familyGroups[cid];
        }
      }
    }

    // === 4A. Uniformed Police Officer (Up to 3 per Police Car!) ===
    var copShirtMat = new THREE.MeshStandardMaterial({ color: 0x162447, roughness: 0.78, metalness: 0.05 });
    var copPantsMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.88 });
    var copVestMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.68, metalness: 0.14 });
    var copBeltMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.55, metalness: 0.25 });
    var copCapMat = new THREE.MeshStandardMaterial({ color: 0x0f1f40, roughness: 0.72 });
    var copBadgeMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.28, metalness: 0.85 });
    var copWhiteMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });
    var copGunMat = new THREE.MeshStandardMaterial({ color: 0x1f242c, roughness: 0.35, metalness: 0.82 });

    function makePoliceOfficer(car, slotIdx, x, z) {
      var g = new THREE.Group();
      addAo(g, 0.92, 0.92);
      var rig = new THREE.Group();
      g.add(rig);

      var skinHex = pick(skinPalette);
      var skin = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.64 });

      // Legs & boots
      var legs = [];
      for (var side = -1; side <= 1; side += 2) {
        var lp = new THREE.Group();
        lp.position.set(side * 0.105, 0.90, 0);
        var lm = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.76, 0.135), copPantsMat);
        lm.position.y = -0.38; lm.castShadow = true; lp.add(lm);
        var boot = new THREE.Mesh(new THREE.BoxGeometry(0.132, 0.12, 0.20), copBeltMat);
        boot.position.set(0, -0.82, -0.03); boot.castShadow = true; lp.add(boot);
        rig.add(lp);
        legs.push(lp);
      }

      // Navy shirt torso + tactical bulletproof vest + gold badge + POLÍCIA stripe
      var chest = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.50, 0.23), copShirtMat);
      chest.position.y = 1.16; chest.castShadow = true; rig.add(chest);
      var vest = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.40, 0.27), copVestMat);
      vest.position.y = 1.16; vest.castShadow = true; rig.add(vest);
      var belt = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.065, 0.25), copBeltMat);
      belt.position.y = 0.91; rig.add(belt);
      var buckle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.055, 0.03), copBadgeMat);
      buckle.position.set(0, 0.91, -0.13); rig.add(buckle);
      var badge = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, 0.025), copBadgeMat);
      badge.position.set(0.10, 1.24, -0.145); rig.add(badge);
      var chestStripe = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.048, 0.015), copWhiteMat);
      chestStripe.position.set(0, 1.13, -0.142); rig.add(chestStripe);
      var backStripe = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.058, 0.015), copWhiteMat);
      backStripe.position.set(0, 1.20, 0.142); rig.add(backStripe);

      // Head + police peaked cap (quepe policial) with gold emblem
      var head = new THREE.Mesh(new THREE.SphereGeometry(0.132, 10, 8), skin);
      head.position.y = 1.56; head.castShadow = true; rig.add(head);
      var capCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.134, 0.095, 10), copCapMat);
      capCrown.position.y = 1.66; rig.add(capCrown);
      var capBand = new THREE.Mesh(new THREE.CylinderGeometry(0.138, 0.138, 0.032, 10), copBeltMat);
      capBand.position.y = 1.62; rig.add(capBand);
      var capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.022, 0.12), copBeltMat);
      capBrim.position.set(0, 1.61, -0.14); capBrim.rotation.x = 0.15; rig.add(capBrim);
      var capEmblem = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 0.02), copBadgeMat);
      capEmblem.position.set(0, 1.67, -0.145); rig.add(capEmblem);

      // Arms + right-hand service handgun
      var arms = [];
      for (var s2 = -1; s2 <= 1; s2 += 2) {
        var ap = new THREE.Group();
        ap.position.set(s2 * 0.245, 1.36, 0);
        var am = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.46, 0.105), copShirtMat);
        am.position.y = -0.21; ap.add(am);
        var hand = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.082, 0.082), skin);
        hand.position.y = -0.45; ap.add(hand);
        rig.add(ap);
        arms.push(ap);
      }
      var gun = new THREE.Group();
      var gSlide = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.06, 0.24), copGunMat);
      gSlide.position.set(0, 0.02, -0.10); gun.add(gSlide);
      var gGrip = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.11, 0.055), copBeltMat);
      gGrip.position.set(0, -0.05, 0); gun.add(gGrip);
      gun.position.set(0, -0.44, -0.05);
      gun.rotation.x = -Math.PI / 2;
      arms[1].add(gun);

      g.position.set(x, 0, z);
      root.add(g);

      var copObj = {
        g: g, rig: rig, arms: arms, legs: legs, gun: gun,
        car: car,
        slotIdx: slotIdx,
        x: x, z: z, yaw: 0,
        hp: 100,
        alive: true,
        fallen: false,
        fallTimer: 0,
        fallAngle: 0,
        vx: 0, vz: 0,
        phase: Math.random() * 6.28,
        shootCd: 0.75 + slotIdx * 0.48 + Math.random() * 0.45,
        strafeDir: slotIdx % 2 === 0 ? 1 : -1,
        strafeTimer: 1.5 + Math.random() * 2.0,
        aiming: false,
        recoilT: 0,
      };
      attachNpcGlb(copObj, collectDirectMeshes(rig), {
        topColor: 0x162447,
        bottomColor: 0x0f172a,
        heightScale: 0.98 + Math.random() * 0.10,
        weightScale: 0.98 + Math.random() * 0.16,
        poseMode: 'aim',
        mountParent: rig,
        handProp: gun,
      });
      return copObj;
    }

    function deployOfficersFromCar(car, world, fx, sound) {
      if (!car || car.officersOut || !car.isPolice) return;
      car.officersOut = true;
      var maxOps = 3; // Up to 3 uniformed police officers per patrol vehicle!
      var offsets = [
        { lx: -1.42, lz: -0.35 }, // Driver door (left front)
        { lx:  1.42, lz: -0.35 }, // Passenger door (right front)
        { lx: -1.42, lz:  0.85 }, // Rear left door
      ];
      var cY = Math.cos(car.yaw), sY = Math.sin(car.yaw);
      if (sound && sound.playDoor) sound.playDoor(true);
      for (var i = 0; i < maxOps; i++) {
        var ox = car.x + offsets[i].lx * cY + offsets[i].lz * sY;
        var oz = car.z - offsets[i].lx * sY + offsets[i].lz * cY;
        var col = world.collide(ox, oz, 0.35);
        var cop = makePoliceOfficer(car, i, col.x, col.z);
        policeOfficers.push(cop);
        if (fx) fx.emitDustBurst(col.x, world.groundY(col.x, col.z) + 0.15, col.z, 3);
      }
      if (car.deployedOfficers == null) car.deployedOfficers = 0;
      car.deployedOfficers = maxOps;
    }

    function resetPolice() {
      for (var i = 0; i < policeOfficers.length; i++) {
        root.remove(policeOfficers[i].g);
      }
      policeOfficers.length = 0;
      for (var j = 0; j < vehicles.length; j++) {
        vehicles[j].officersOut = false;
        vehicles[j].deployedOfficers = 0;
      }
    }

    function addCrime(lvl) {
      wantedLevel = Math.min(3, Math.max(wantedLevel, wantedLevel + (lvl || 1)));
      wantedCoolTimer = 14.0;
    }

    // === 4C. Coastal Beach NPCs (Bikini Sunbathers, Swimmers in Surf & Playing Kids!) ===
    function makeBeachNpc(role, x, z) {
      var g = new THREE.Group();
      var isChild = role === 'kidPlay';
      var isSun = role === 'bikiniSun';
      var isSwim = role === 'bikiniSwim';
      var sc = isChild ? 0.68 : 0.96;
      var rig = new THREE.Group();
      rig.scale.setScalar(sc);
      g.add(rig);

      var skinHex = pick(skinPalette);
      var bikiniHex = pick(bikiniPalette);
      var skin = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.58 });
      var swim = new THREE.MeshStandardMaterial({ color: bikiniHex, roughness: 0.52 });
      var hair = new THREE.MeshStandardMaterial({ color: pick([0x1c1512, 0x4b2e19, 0x8b6233, 0x0f0e0d]), roughness: 0.9 });

      if (isSun) {
        // Beach towel on golden sand
        var towel = new THREE.Mesh(
          new THREE.BoxGeometry(0.95, 0.04, 1.95),
          new THREE.MeshStandardMaterial({ color: pick([0xef4444, 0x0ea5e9, 0xfacc15, 0x10b981, 0xec4899]), roughness: 0.9 })
        );
        towel.position.y = 0.02; g.add(towel);
      }

      // Sculpted torso in swimwear (skin + bikini top & bottom OR kid swim trunks)
      var belly = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.24, 0.19), skin);
      belly.position.y = 1.06; rig.add(belly);
      var top = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.205), isChild ? skin : swim);
      top.position.y = 1.28; rig.add(top);
      var bottom = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.17, 0.205), swim);
      bottom.position.y = 0.88; rig.add(bottom);
      var head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), skin);
      head.position.y = 1.54; rig.add(head);
      var hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.138, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.65), hair);
      hairCap.position.y = 1.56; rig.add(hairCap);
      if (!isChild) {
        var ponytail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.24, 0.09), hair);
        ponytail.position.set(0, 1.48, 0.14); rig.add(ponytail);
      }

      var arms = [], legs = [];
      for (var s = -1; s <= 1; s += 2) {
        var ap = new THREE.Group(); ap.position.set(s * 0.21, 1.32, 0);
        var am = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.44, 0.085), skin);
        am.position.y = -0.21; ap.add(am); rig.add(ap); arms.push(ap);

        var lp = new THREE.Group(); lp.position.set(s * 0.095, 0.84, 0);
        var lm = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.78, 0.11), skin);
        lm.position.y = -0.39; lp.add(lm); rig.add(lp); legs.push(lp);
      }

      if (isSun) {
        rig.rotation.x = -Math.PI / 2;
        rig.position.set(0, 0.16, 0.75);
      }
      g.position.set(x, 0, z);
      root.add(g);
      var bObj = {
        g: g, rig: rig, arms: arms, legs: legs,
        role: role, isChild: isChild,
        homeX: x, homeZ: z, x: x, z: z,
        phase: Math.random() * 6.28,
        dir: Math.random() < 0.5 ? 1 : -1,
        radius: isSwim ? 0.45 : 0.35,
      };
      attachNpcGlb(bObj, collectDirectMeshes(rig), {
        topColor: isChild ? pick([0x38bdf8, 0xfacc15, 0x22c55e]) : bikiniHex,
        bottomColor: bikiniHex,
        heightScale: isChild ? (0.62 + Math.random() * 0.08) : (0.90 + Math.random() * 0.14),
        weightScale: isChild ? 0.86 : (0.86 + Math.random() * 0.22),
        poseMode: isSun ? 'sun' : (isSwim ? 'swim' : 'stand'),
        mountParent: rig,
        disableShadow: true,
      });
      return bObj;
    }

    var beachExtras = []; // vendors, soccer match, footvolley match, dog walkers on leashes

    function buildBeachUmbrella(x, z, colorA, colorB) {
      var ug = new THREE.Group();
      var pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.045, 2.35, 6),
        new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.4, metalness: 0.5 })
      );
      pole.position.y = 1.17; pole.castShadow = true; ug.add(pole);
      var canopyGeo = new THREE.ConeGeometry(1.55, 0.52, 8);
      var canopy = new THREE.Mesh(
        canopyGeo,
        new THREE.MeshStandardMaterial({ color: colorA, roughness: 0.85, side: THREE.DoubleSide })
      );
      canopy.position.y = 2.28; canopy.castShadow = true; ug.add(canopy);
      // Striped alternating panels for vibrant beach look
      var ring = new THREE.Mesh(
        new THREE.ConeGeometry(1.56, 0.525, 4),
        new THREE.MeshStandardMaterial({ color: colorB, roughness: 0.85, side: THREE.DoubleSide })
      );
      ring.position.y = 2.285; ring.rotation.y = Math.PI / 4; ug.add(ring);
      // Beach chair + cooler beside umbrella
      var chairMat = new THREE.MeshStandardMaterial({ color: colorB, roughness: 0.8 });
      var chair = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.10, 1.35), chairMat);
      chair.position.set(0.65, 0.24, 0.15); chair.rotation.x = -0.18; ug.add(chair);
      var back = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.58, 0.08), chairMat);
      back.position.set(0.65, 0.52, 0.68); back.rotation.x = -0.52; ug.add(back);
      var cooler = new THREE.Mesh(
        new THREE.BoxGeometry(0.46, 0.34, 0.32),
        new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.45 })
      );
      cooler.position.set(-0.62, 0.17, 0.15); ug.add(cooler);
      ug.position.set(x, -0.05, z);
      root.add(ug);
      return ug;
    }

    function buildSandCastle(x, z) {
      var cg = new THREE.Group();
      var sMat = new THREE.MeshStandardMaterial({ color: 0xd4b26f, roughness: 0.96 });
      var base = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.22, 0.75), sMat);
      base.position.y = 0.11; cg.add(base);
      [[-0.28, -0.28], [0.28, -0.28], [-0.28, 0.28], [0.28, 0.28]].forEach(function (p) {
        var t = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.42, 7), sMat);
        t.position.set(p[0], 0.21, p[1]); cg.add(t);
        var cap = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.16, 7), sMat);
        cap.position.set(p[0], 0.48, p[1]); cg.add(cap);
      });
      var flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 4), darkMat);
      flagPole.position.set(0, 0.38, 0); cg.add(flagPole);
      var flag = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 0.01), new THREE.MeshStandardMaterial({ color: 0xef4444 }));
      flag.position.set(0.08, 0.49, 0); cg.add(flag);
      cg.position.set(x, -0.08, z);
      root.add(cg);
    }

    function makeSimpleBeachPlayer(jerseyHex, shortsHex, x, z) {
      var g = new THREE.Group();
      var rig = new THREE.Group(); g.add(rig);
      var skin = new THREE.MeshStandardMaterial({ color: pick(skinPalette), roughness: 0.68 });
      var shirt = new THREE.MeshStandardMaterial({ color: jerseyHex, roughness: 0.82 });
      var shorts = new THREE.MeshStandardMaterial({ color: shortsHex, roughness: 0.85 });
      var hair = new THREE.MeshStandardMaterial({ color: pick([0x1c1512, 0x3d281a, 0x0f0e0d, 0x6b4728]), roughness: 0.92 });
      var chest = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.46, 0.21), shirt);
      chest.position.y = 1.18; chest.castShadow = true; rig.add(chest);
      var head = new THREE.Mesh(new THREE.SphereGeometry(0.128, 9, 7), skin);
      head.position.y = 1.56; head.castShadow = true; rig.add(head);
      var hairC = new THREE.Mesh(new THREE.SphereGeometry(0.135, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.56), hair);
      hairC.position.y = 1.58; rig.add(hairC);
      var arms = [], legs = [];
      for (var s = -1; s <= 1; s += 2) {
        var ap = new THREE.Group(); ap.position.set(s * 0.22, 1.37, 0);
        var am = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.45, 0.095), skin);
        am.position.y = -0.21; ap.add(am); rig.add(ap); arms.push(ap);
        var lp = new THREE.Group(); lp.position.set(s * 0.10, 0.90, 0);
        var lmTop = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.34, 0.12), shorts);
        lmTop.position.y = -0.17; lp.add(lmTop);
        var lmLow = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.48, 0.10), skin);
        lmLow.position.y = -0.58; lmLow.castShadow = true; lp.add(lmLow);
        rig.add(lp); legs.push(lp);
      }
      g.position.set(x, -0.05, z);
      root.add(g);
      var sObj = { g: g, rig: rig, arms: arms, legs: legs, homeX: x, homeZ: z, x: x, z: z, phase: Math.random() * 6.28 };
      attachNpcGlb(sObj, collectDirectMeshes(rig), {
        topColor: jerseyHex,
        bottomColor: shortsHex,
        heightScale: 0.92 + Math.random() * 0.16,
        weightScale: 0.88 + Math.random() * 0.26,
        poseMode: 'stand',
        mountParent: rig,
        disableShadow: true,
      });
      return sObj;
    }

    function makeDogMesh(coatHex) {
      var dg = new THREE.Group();
      var coat = new THREE.MeshStandardMaterial({ color: coatHex, roughness: 0.90 });
      var noseMat = new THREE.MeshStandardMaterial({ color: 0x161618, roughness: 0.4 });
      var collarMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
      var body = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.56), coat);
      body.position.set(0, 0.36, 0); body.castShadow = true; dg.add(body);
      var collar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.08), collarMat);
      collar.position.set(0, 0.43, -0.24); dg.add(collar);
      var head = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.18, 0.22), coat);
      head.position.set(0, 0.48, -0.34); dg.add(head);
      var snout = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.14), coat);
      snout.position.set(0, 0.45, -0.48); dg.add(snout);
      var nose = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.03), noseMat);
      nose.position.set(0, 0.47, -0.55); dg.add(nose);
      for (var es = -1; es <= 1; es += 2) {
        var ear = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.08), coat);
        ear.position.set(es * 0.11, 0.49, -0.30); dg.add(ear);
      }
      var tail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.24), coat);
      tail.position.set(0, 0.44, 0.34); tail.rotation.x = 0.55; dg.add(tail);
      var dLegs = [];
      [[-0.08, -0.20], [0.08, -0.20], [-0.08, 0.20], [0.08, 0.20]].forEach(function (p) {
        var lp = new THREE.Group(); lp.position.set(p[0], 0.28, p[1]);
        var lm = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.28, 0.065), coat);
        lm.position.y = -0.14; lp.add(lm); dg.add(lp); dLegs.push(lp);
      });
      root.add(dg);
      return { g: dg, legs: dLegs, tail: tail };
    }

    function spawnBeachCrowd() {
      // Main City East Beach (x=108..126 sand, 128..140 shallow surf) & City 2 West Beach (x=214..232 sand, 200..212 surf)
      var specs = [
        // Main City East Beach — South of bridge (z > 14) & North of bridge (z < -12)
        ['bikiniSun', 114, 24], ['bikiniSun', 116, -24], ['bikiniSun', 118, 42],
        ['bikiniSun', 113, 34], ['bikiniSun', 114, -34], ['bikiniSun', 119, 68],
        ['bikiniSwim', 132, 20], ['bikiniSwim', 135, 34], ['bikiniSwim', 133, -22], ['bikiniSwim', 136, -38],
        ['kidPlay', 120, 18], ['kidPlay', 123, 29], ['kidPlay', 121, -28], ['kidPlay', 122, 40], ['kidPlay', 119, -40],
        // Second City (Praia Nova) West Beach
        ['bikiniSun', 222, 24], ['bikiniSun', 220, -26],
        ['bikiniSwim', 206, 22], ['bikiniSwim', 204, -22],
        ['kidPlay', 216, 18], ['kidPlay', 215, -30],
      ];
      for (var i = 0; i < specs.length; i++) {
        beachNpcs.push(makeBeachNpc(specs[i][0], specs[i][1], specs[i][2]));
      }

      // Beach umbrellas + chairs + coolers over sunbathers & lounging spots!
      var umbSpecs = [
        [113.5, 22.8, 0xef4444, 0xf8fafc],
        [115.5, -25.2, 0x0ea5e9, 0xfacc15],
        [117.5, 40.8, 0x10b981, 0xf8fafc],
        [112.5, 32.8, 0xf97316, 0xfffbeb],
        [113.5, -35.2, 0x8b5cf6, 0xf8fafc],
        [118.5, 66.8, 0xec4899, 0xfef08a],
        [221.5, 22.8, 0x0ea5e9, 0xf8fafc],
        [219.5, -27.2, 0xef4444, 0xfacc15],
      ];
      for (var u = 0; u < umbSpecs.length; u++) {
        buildBeachUmbrella(umbSpecs[u][0], umbSpecs[u][1], umbSpecs[u][2], umbSpecs[u][3]);
      }

      // Sandcastles right next to the playing kids!
      buildSandCastle(121.4, 19.2);
      buildSandCastle(122.4, -27.0);
      buildSandCastle(120.8, 39.2);
      buildSandCastle(217.2, 19.5);

      // 1) Beach Vendors (Ambulantes com caixa térmica / isopor e chapéu de palha!)
      var vendorDefs = [
        { x: 112.0, zMin: 18, zMax: 74, dir: 1, spd: 1.15 },
        { x: 112.5, zMin: -72, zMax: -18, dir: -1, spd: 1.08 },
        { x: 224.0, zMin: -44, zMax: 44, dir: 1, spd: 1.05 },
      ];
      for (var vd = 0; vd < vendorDefs.length; vd++) {
        var vf = vendorDefs[vd];
        var vObj = makeSimpleBeachPlayer(0xf8fafc, 0x0284c7, vf.x, (vf.zMin + vf.zMax) * 0.5);
        var hat = new THREE.Mesh(
          new THREE.CylinderGeometry(0.24, 0.30, 0.06, 10),
          new THREE.MeshStandardMaterial({ color: 0xe6c178, roughness: 0.92 })
        );
        hat.position.set(0, 1.68, 0); vObj.rig.add(hat);
        var hatTop = new THREE.Mesh(
          new THREE.CylinderGeometry(0.13, 0.16, 0.12, 8),
          new THREE.MeshStandardMaterial({ color: 0xd9a84f, roughness: 0.92 })
        );
        hatTop.position.set(0, 1.75, 0); vObj.rig.add(hatTop);
        var box = new THREE.Mesh(
          new THREE.BoxGeometry(0.46, 0.34, 0.32),
          new THREE.MeshStandardMaterial({ color: vd % 2 === 0 ? 0xe5e7eb : 0xef4444, roughness: 0.45 })
        );
        box.position.set(-0.34, 0.96, -0.05); vObj.rig.add(box);
        beachExtras.push({ kind: 'vendor', actor: vObj, x: vf.x, z: (vf.zMin + vf.zMax) * 0.5, zMin: vf.zMin, zMax: vf.zMax, dir: vf.dir, spd: vf.spd, phase: vd * 2.1 });
      }

      // 2) Beach Soccer Match (Futebol de areia: 4 jogadores + 2 gols + bola!)
      var socCX = 115.5, socCZ = 54.0;
      var goalMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
      [-6.2, 6.2].forEach(function (gzOff) {
        var gg = new THREE.Group();
        var postL = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.75, 6), goalMat);
        postL.position.set(-1.6, 0.87, 0); gg.add(postL);
        var postR = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.75, 6), goalMat);
        postR.position.set(1.6, 0.87, 0); gg.add(postR);
        var bar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.25, 6), goalMat);
        bar.rotation.z = Math.PI / 2; bar.position.set(0, 1.75, 0); gg.add(bar);
        gg.position.set(socCX, -0.05, socCZ + gzOff);
        root.add(gg);
      });
      var soccerBall = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
      );
      root.add(soccerBall);
      var socPlayers = [
        makeSimpleBeachPlayer(0xdc2626, 0x1e293b, socCX - 1.6, socCZ - 3.6),
        makeSimpleBeachPlayer(0xdc2626, 0x1e293b, socCX + 1.8, socCZ + 0.4),
        makeSimpleBeachPlayer(0x2563eb, 0xf8fafc, socCX + 1.6, socCZ + 3.6),
        makeSimpleBeachPlayer(0x2563eb, 0xf8fafc, socCX - 1.8, socCZ - 0.4),
      ];
      beachExtras.push({ kind: 'soccer', players: socPlayers, ball: soccerBall, cx: socCX, cz: socCZ, t: 0, idx: 0, fromX: socCX, fromZ: socCZ, toX: socCX + 1.6, toZ: socCZ + 3.6 });

      // 3) Footvolley Match (Futevôlei: rede + 2v2 jogadores + bola voando sobre a rede!)
      var fvCX = 115.5, fvCZ = -50.0;
      var netPoleMat = new THREE.MeshStandardMaterial({ color: 0x8a613b, roughness: 0.88 });
      [-3.4, 3.4].forEach(function (nxOff) {
        var np = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.35, 6), netPoleMat);
        np.position.set(fvCX + nxOff, 1.12, fvCZ); np.castShadow = true; root.add(np);
      });
      var netMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(6.8, 0.92),
        new THREE.MeshStandardMaterial({ color: 0xe5e7eb, transparent: true, opacity: 0.52, side: THREE.DoubleSide })
      );
      netMesh.position.set(fvCX, 1.78, fvCZ);
      root.add(netMesh);
      var fvBall = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 })
      );
      root.add(fvBall);
      var fvPlayers = [
        makeSimpleBeachPlayer(0xfacc15, 0x1e3a8a, fvCX - 1.5, fvCZ - 2.6),
        makeSimpleBeachPlayer(0xfacc15, 0x1e3a8a, fvCX + 1.5, fvCZ - 2.3),
        makeSimpleBeachPlayer(0x16a34a, 0xf8fafc, fvCX - 1.5, fvCZ + 2.6),
        makeSimpleBeachPlayer(0x16a34a, 0xf8fafc, fvCX + 1.5, fvCZ + 2.3),
      ];
      beachExtras.push({ kind: 'footvolley', players: fvPlayers, ball: fvBall, cx: fvCX, cz: fvCZ, t: 0, idx: 0, nextIdx: 2 });

      // 4) People walking dogs on leashes along the boardwalk (orla!)
      var dogWalkDefs = [
        { x: 104.2, zMin: 16, zMax: 84, dir: 1, spd: 1.45, shirt: 0xec4899, coat: 0xc28a49 },
        { x: 104.4, zMin: -82, zMax: -16, dir: -1, spd: 1.32, shirt: 0x22c55e, coat: 0x3f2e22 },
        { x: 235.8, zMin: -52, zMax: 52, dir: 1, spd: 1.38, shirt: 0x38bdf8, coat: 0xe5d5be },
      ];
      var leashMat = new THREE.LineBasicMaterial({ color: 0x1f2937 });
      for (var dw = 0; dw < dogWalkDefs.length; dw++) {
        var wd = dogWalkDefs[dw];
        var z0 = (wd.zMin + wd.zMax) * 0.5;
        var person = makeSimpleBeachPlayer(wd.shirt, 0x1e293b, wd.x, z0);
        var dog = makeDogMesh(wd.coat);
        var leashGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 0),
        ]);
        var leashLine = new THREE.Line(leashGeo, leashMat);
        leashLine.frustumCulled = false;
        root.add(leashLine);
        beachExtras.push({
          kind: 'dogWalker', person: person, dog: dog, leash: leashLine,
          x: wd.x, z: z0, zMin: wd.zMin, zMax: wd.zMax, dir: wd.dir, spd: wd.spd, phase: dw * 1.7,
        });
      }
    }

    spawnVehicles();
    spawnPeds();
    spawnBeachCrowd();

    // === 4B. Living Bus Stop Crowd & Residential Car Routine System ===
    var cashiers = [];
    var shoppers = [];
    var shopInited = false;
    var busStopNpcs = {}; // stopId -> [{ npc, state: 'wait'|'board'|'away'|'exit', homeX, homeZ, timer }]
    var busStopInited = false;
    var BEACH_PARKING_SPOTS = [
      { curbX: 84, curbZ: 66 + 5.2, laneZ: 66 + 3.4, dir: 1, sandX: 112, sandZ: 74 },
      { curbX: -50, curbZ: 66 + 5.2, laneZ: 66 + 3.4, dir: 1, sandX: -50, sandZ: 106 },
      { curbX: 28, curbZ: 66 + 5.2, laneZ: 66 + 3.4, dir: 1, sandX: 28, sandZ: 106 },
      { curbX: 18, curbZ: -62 - 5.2, laneZ: -62 - 3.4, dir: -1, sandX: 18, sandZ: -104 },
    ];

    function initShopCrowd(world) {
      if (shopInited || !world || !world.getConvenienceStore) return;
      var conv = world.getConvenienceStore();
      if (!conv) return;
      shopInited = true;

      // Uniformed Cashier inside Posto Sol Conveniência + Mercado + Roupas + Armas + Banco
      var cashierDefs = [
        { kind: 'conveniencia', x: conv.cashierX, z: conv.cashierZ, yaw: 0, shirt: 0x84cc16 },
        { kind: 'mercado',      x: 3.8,  z: 19.6, yaw: Math.PI, shirt: 0x16a34a },
        { kind: 'roupas',       x: 27.2, z: 19.8, yaw: Math.PI, shirt: 0xdb2777 },
        { kind: 'armas',        x: 13.35, z: -13.2, yaw: 0, shirt: 0x991b1b },
        { kind: 'banco',        x: 18.2, z: 20.6, yaw: Math.PI, shirt: 0x0284c7 },
      ];
      for (var ci = 0; ci < cashierDefs.length; ci++) {
        var cd = cashierDefs[ci];
        var cb = makePedestrian(false);
        cb.g.position.set(cd.x, 0.22, cd.z);
        cb.g.rotation.y = cd.yaw;
        cashiers.push({
          kind: cd.kind, g: cb.g, rig: cb.rig, arms: cb.arms, legs: cb.legs,
          x: cd.x, z: cd.z, yaw: cd.yaw, waveT: 0, phase: Math.random() * 6,
        });
      }

      // 4 Living Shoppers rotating between Posto Conveniência (Monster cooler -> Checkout!), Mercado & Roupas!
      var shopWaypoints = [
        [
          { x: conv.doorX, z: conv.doorZ + 1.8 },
          { x: conv.doorX, z: conv.doorZ - 0.6 },
          { x: conv.coolerX, z: conv.coolerZ, wait: 3.5 },
          { x: conv.counterX, z: conv.counterZ, wait: 4.0, payKind: 'conveniencia' },
          { x: conv.doorX, z: conv.doorZ - 0.6 },
          { x: conv.doorX, z: conv.doorZ + 2.4 },
          { x: 6.2, z: 13.0 },
          { x: 6.2, z: 18.2, wait: 3.8, payKind: 'mercado' },
          { x: 6.2, z: 12.2 },
        ],
        [
          { x: 6.2, z: 13.0 },
          { x: 6.2, z: 18.6, wait: 3.6, payKind: 'mercado' },
          { x: 6.2, z: 12.8 },
          { x: conv.doorX, z: conv.doorZ + 2.2 },
          { x: conv.coolerX + 0.8, z: conv.coolerZ, wait: 3.2 },
          { x: conv.counterX - 0.4, z: conv.counterZ, wait: 3.8, payKind: 'conveniencia' },
          { x: conv.doorX, z: conv.doorZ + 2.2 },
        ],
        [
          { x: 29.2, z: 13.0 },
          { x: 29.2, z: 18.8, wait: 4.0, payKind: 'roupas' },
          { x: 29.2, z: 12.5 },
          { x: 18.2, z: 13.0 },
          { x: 18.2, z: 18.8, wait: 3.5, payKind: 'banco' },
          { x: 18.2, z: 12.5 },
        ],
        [
          { x: conv.doorX, z: conv.doorZ + 2.5 },
          { x: conv.coolerX - 0.5, z: conv.coolerZ + 0.6, wait: 3.0 },
          { x: conv.counterX, z: conv.counterZ + 0.2, wait: 3.6, payKind: 'conveniencia' },
          { x: conv.doorX, z: conv.doorZ + 2.5 },
          { x: 22.0, z: 12.0 },
        ],
      ];
      for (var si = 0; si < shopWaypoints.length; si++) {
        var sb = makePedestrian(false);
        var p0 = shopWaypoints[si][0];
        sb.g.position.set(p0.x, 0.14, p0.z);
        shoppers.push({
          g: sb.g, rig: sb.rig, arms: sb.arms, legs: sb.legs,
          x: p0.x, z: p0.z, yaw: 0, phase: Math.random() * 6,
          route: shopWaypoints[si], wpIdx: 0, waitT: 0,
        });
      }
    }

    function triggerCashierWave(kind) {
      for (var i = 0; i < cashiers.length; i++) {
        if (cashiers[i].kind === kind) cashiers[i].waveT = 1.6;
      }
    }

    function initBusStopNpcs(stops) {
      if (busStopInited || !stops || !stops.length) return;
      busStopInited = true;
      for (var i = 0; i < stops.length; i++) {
        var bs = stops[i];
        var arr = [];
        for (var k = 0; k < 2; k++) {
          var built = makePedestrian(false);
          var hx = bs.x + (k === 0 ? -1.1 : 1.0);
          var hz = bs.z + (bs.dir > 0 ? -0.35 : 0.35);
          built.g.position.set(hx, 0.14, hz);
          built.g.rotation.y = bs.dir > 0 ? Math.PI : 0;
          arr.push({
            g: built.g, rig: built.rig, arms: built.arms, legs: built.legs,
            x: hx, z: hz, homeX: hx, homeZ: hz,
            yaw: bs.dir > 0 ? Math.PI : 0,
            state: 'wait', timer: 0, phase: Math.random() * 6,
            isAlight: k === 1,
          });
        }
        busStopNpcs[bs.id] = arr;
      }
    }

    function walkActorToward(a, tx, tz, sp, dt, world) {
      var dx = tx - a.x, dz = tz - a.z;
      var d = Math.hypot(dx, dz);
      if (d <= 0.25) {
        a.legs[0].rotation.x *= 0.8; a.legs[1].rotation.x *= 0.8;
        a.arms[0].rotation.x *= 0.8; a.arms[1].rotation.x *= 0.8;
        return true;
      }
      var step = Math.min(d, sp * dt);
      a.x += (dx / d) * step;
      a.z += (dz / d) * step;
      a.yaw = Math.atan2(-dx, -dz);
      a.phase += dt * 5.2;
      var sw = Math.sin(a.phase) * 0.42;
      a.legs[0].rotation.x = sw; a.legs[1].rotation.x = -sw;
      a.arms[0].rotation.x = -sw * 0.7; a.arms[1].rotation.x = sw * 0.7;
      a.g.position.set(a.x, world.groundY(a.x, a.z), a.z);
      a.g.rotation.y = a.yaw;
      if (a.glbRig) syncNpcGlbPose(a, 'stand');
      return false;
    }

    function initHomeRoutines(homes) {
      if (!homes || !homes.length) return;
      var usedIds = {};
      for (var i = 0; i < vehicles.length; i++) {
        var v = vehicles[i];
        if (v.routine || typeof v.routineIdx !== 'number' || v.playerDriven) continue;
        // Pick a unique real house near a horizontal street (gate facing avenue or side road)
        var picked = null;
        for (var h = 0; h < homes.length; h++) {
          var cand = homes[(h + v.routineIdx * 2) % homes.length];
          if (!cand || usedIds[cand.id]) continue;
          if (cand.x < -70 || cand.x > 88 || cand.z < -76 || cand.z > 82) continue;
          picked = cand;
          break;
        }
        if (!picked) continue;
        usedIds[picked.id] = true;

        // Compute nearest horizontal avenue & clean garage/driveway curbside spot right outside the house gate!
        var laneRz = 2 + 32 * Math.round((picked.gateZ - 2) / 32);
        laneRz = Math.max(-62, Math.min(66, laneRz));
        var onSouthSide = picked.gateZ >= laneRz;
        var homeDir = onSouthSide ? 1 : -1;
        var homeLaneZ = laneRz + (homeDir > 0 ? 3.4 : -3.4);
        var homeParkZ = laneRz + (homeDir > 0 ? 5.2 : -5.2);
        var homeParkX = Math.max(-72, Math.min(88, picked.gateX));
        var beach = BEACH_PARKING_SPOTS[v.routineIdx % BEACH_PARKING_SPOTS.length];

        var drvBuilt = makePedestrian(false);
        drvBuilt.g.visible = false;
        var driverNpc = {
          g: drvBuilt.g, rig: drvBuilt.rig, arms: drvBuilt.arms, legs: drvBuilt.legs,
          x: homeParkX, z: picked.gateZ, yaw: 0, phase: 0,
        };

        v.routine = {
          home: picked,
          homeX: homeParkX, homeZ: homeParkZ, homeLaneZ: homeLaneZ, homeDir: homeDir,
          beach: beach,
          state: 'parked_home',
          timer: 4.5 + v.routineIdx * 6.0, // stagger departures naturally!
          npc: driverNpc,
        };
        // Park car neatly outside its house garage/driveway right away!
        v.x = homeParkX;
        v.z = homeParkZ;
        v.axis = 'x';
        v.dir = homeDir;
        v.yaw = homeDir > 0 ? -Math.PI / 2 : Math.PI / 2;
        v.curSpeed = 0;
        v.parked = true;
        v.g.position.set(v.x, 0, v.z);
        v.g.rotation.y = v.yaw;
      }
    }

    function steerVehicleSmooth(v, tx, tz, maxSp, dt) {
      var dx = tx - v.x, dz = tz - v.z;
      var dist = Math.hypot(dx, dz);
      if (dist < 0.1) return dist;
      var wantYaw = Math.atan2(-dx, -dz);
      var diff = ((wantYaw - v.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (diff < -Math.PI) diff += Math.PI * 2;
      v.yaw += diff * Math.min(1, dt * 3.8);
      var speedScale = Math.max(0.28, 1 - Math.abs(diff) * 0.6);
      v.curSpeed += (maxSp * speedScale - v.curSpeed) * Math.min(1, dt * 3.0);
      v.x -= Math.sin(v.yaw) * v.curSpeed * dt;
      v.z -= Math.cos(v.yaw) * v.curSpeed * dt;
      v.wheelAng -= (v.curSpeed / 0.30) * dt;
      for (var wi = 0; wi < v.wheels.length; wi++) v.wheels[wi].rotation.x = v.wheelAng;
      return dist;
    }

    function computeForwardClearance(v, selfIdx, playerPos, mechState) {
      var fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
      var bestGap = 999;
      // Player car
      var dxU = playerPos.x - v.x, dzU = playerPos.z - v.z;
      var fwdU = dxU * fx + dzU * fz;
      var latU = Math.abs(dxU * fz - dzU * fx);
      if (fwdU > 0 && latU < 2.5 && fwdU < bestGap) bestGap = fwdU;
      // Player on foot
      if (mechState && mechState.visible) {
        var dxM = mechState.x - v.x, dzM = mechState.z - v.z;
        var fwdM = dxM * fx + dzM * fz;
        var latM = Math.abs(dxM * fz - dzM * fx);
        if (fwdM > 0 && latM < 2.2 && fwdM < bestGap) bestGap = fwdM;
      }
      // Every other vehicle (proactive look-ahead using true OBB half-lengths prevents pile-ups!)
      var vExt = vehExtents(v.model || v.kind);
      for (var j = 0; j < vehicles.length; j++) {
        if (j === selfIdx) continue;
        var o = vehicles[j];
        var oExt = vehExtents(o.model || o.kind);
        var dxO = o.x - v.x, dzO = o.z - v.z;
        var fwdO = dxO * fx + dzO * fz;
        var latO = Math.abs(dxO * fz - dzO * fx);
        var minLat = vExt.hw + oExt.hw + 0.95;
        if (fwdO > -0.5 && latO < minLat) {
          var gap = fwdO - (vExt.hl + oExt.hl + 0.65);
          if (gap < bestGap) bestGap = Math.max(0, gap);
        }
      }
      return bestGap;
    }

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

    function applyShadowLod(actor, obj, active) {
      if (_tFast) return;
      if (actor._shOn === active || !obj) return;
      actor._shOn = active;
      if (!actor._shMeshes) {
        actor._shMeshes = [];
        obj.traverse(function (ch) {
          if (ch.isMesh && ch.castShadow) actor._shMeshes.push(ch);
        });
      }
      for (var sm = 0; sm < actor._shMeshes.length; sm++) {
        actor._shMeshes[sm].castShadow = active;
      }
    }

    var lastWorld = null;
    var _lastRoutineHomesLen = -1;
    function update(dt, focusX, focusZ, focusYaw, focusSpeed, playerPos, mechState, world, fx, sound) {
      if (world) lastWorld = world;
      if (world && world.getGasStations) syncAttendants(world.getGasStations());
      if (world && world.getHomes) {
        var curHomes = world.getHomes();
        syncFamilies(curHomes, focusX, focusZ, focusSpeed);
        if (curHomes.length !== _lastRoutineHomesLen) {
          _lastRoutineHomesLen = curHomes.length;
          initHomeRoutines(curHomes);
        }
      }
      var curBusStops = (world && world.getBusStops) ? world.getBusStops() : [];
      if (curBusStops.length) initBusStopNpcs(curBusStops);
      initShopCrowd(world);

      // Update Cashiers inside Conveniência & Shops (subtle idle + wave on purchase!)
      for (var cIdx = 0; cIdx < cashiers.length; cIdx++) {
        var csh = cashiers[cIdx];
        csh.phase += dt * 1.6;
        if (csh.waveT > 0) {
          csh.waveT = Math.max(0, csh.waveT - dt);
          csh.arms[1].rotation.x = 1.15 + Math.sin(csh.phase * 7) * 0.25;
        } else {
          csh.arms[1].rotation.x *= 0.85;
          csh.arms[0].rotation.x = Math.sin(csh.phase) * 0.04;
        }
        if (csh.glbRig && ((csh.x - focusX) * (csh.x - focusX) + (csh.z - focusZ) * (csh.z - focusZ)) < (_tFast ? 1400 : 3600)) {
          syncNpcGlbPose(csh, 'stand');
        }
      }

      // Update Shoppers (enter Conveniência, browse Monster cooler, pay cashier, visit Mercado/Roupas!)
      for (var shIdx = 0; shIdx < shoppers.length; shIdx++) {
        var shp = shoppers[shIdx];
        var wp = shp.route[shp.wpIdx];
        if (shp.waitT > 0) {
          shp.waitT -= dt;
          shp.legs[0].rotation.x *= 0.82; shp.legs[1].rotation.x *= 0.82;
          shp.arms[0].rotation.x *= 0.82;
          shp.arms[1].rotation.x = wp.payKind ? (0.8 + Math.sin(sirenPhase * 0.4) * 0.15) : (shp.arms[1].rotation.x * 0.82);
          if (shp.glbRig) syncNpcGlbPose(shp, 'stand');
          if (shp.waitT <= 0) shp.wpIdx = (shp.wpIdx + 1) % shp.route.length;
        } else if (walkActorToward(shp, wp.x, wp.z, 1.38, dt, world)) {
          if (wp.wait) {
            shp.waitT = wp.wait;
            if (wp.payKind) triggerCashierWave(wp.payKind);
          } else {
            shp.wpIdx = (shp.wpIdx + 1) % shp.route.length;
          }
        }
      }
      var hour = (world && world.getTimeHours) ? world.getTimeHours() : 9.0;
      sirenPhase += dt * 11.0;
      if (policeCatchCd > 0) policeCatchCd -= dt;

      // Update uniformed gas station attendants (frentistas)
      for (var attId in attendants) {
        if (!Object.prototype.hasOwnProperty.call(attendants, attId)) continue;
        var a = attendants[attId];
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
            if (a.fallen) {
          a.fallTimer -= dt;
          a.fallAngle = (a.fallAngle || 0) + (1.48 - (a.fallAngle || 0)) * Math.min(1, dt * 10);
          a.rig.rotation.x = -a.fallAngle;
          a.rig.position.y = a.fallAngle * 0.14;
          if (a.fallTimer <= 0) {
            a.fallen = false;
            a.fallAngle = 0;
            a.rig.rotation.x = 0;
            a.rig.position.y = 0;
          }
          continue;
        }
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
        if (a.glbRig && ((a.x - focusX) * (a.x - focusX) + (a.z - focusZ) * (a.z - focusZ)) < (_tFast ? 1800 : 4800)) {
          syncNpcGlbPose(a, 'stand');
        }
        void distToTgt;
      }

      // Pulse Sound-System Cars LEDs, speaker cones & cabin vibing NPCs smoothly!
      for (var sciU = 0; sciU < soundCars.length; sciU++) {
        var scvU = soundCars[sciU];
        var scDistSq = (scvU.x - focusX) * (scvU.x - focusX) + (scvU.z - focusZ) * (scvU.z - focusZ);
        if (scDistSq > (_tFast ? 2200 : 6400)) continue;
        var pulseU = musicActive ? (0.35 + musicBeat * 0.65) : 0.25;
        var beatWaveU = Math.sin(sirenPhase * 0.85 + sciU * 1.4);
        var bounceU = (musicActive ? musicBeat : (0.5 + 0.5 * beatWaveU)) * 0.08;
        if (scvU.ledBar) scvU.ledBar.scale.set(1 + bounceU * 1.5, 1 + bounceU * 4.2, 1);
        if (scvU.cabinGlow) scvU.cabinGlow.material.opacity = musicActive ? (0.08 + musicBeat * 0.28) : 0.08;
        if (scvU.spkCones && scvU.spkCones.length) {
          var coneScU = 1 + (musicActive ? musicBeat * 0.34 : 0.06 * Math.abs(beatWaveU));
          for (var spkU = 0; spkU < scvU.spkCones.length; spkU++) {
            scvU.spkCones[spkU].scale.set(coneScU, 1 + bounceU * 2.8, coneScU);
          }
        }
        if (scvU.vibingNpcs && scvU.model === 'carro_de_som') {
          for (var viU = 0; viU < scvU.vibingNpcs.length; viU++) {
            var vnU = scvU.vibingNpcs[viU];
            var phU = sirenPhase * 0.92 + vnU.phaseOff;
            vnU.body.position.y = Math.sin(phU) * (musicActive ? (0.045 + musicBeat * 0.05) : 0.025);
            if (vnU.head) vnU.head.rotation.x = Math.sin(phU * 1.05) * (0.20 + pulseU * 0.20);
            if (vnU.glbRig) syncNpcGlbPose(vnU, vnU.isBedDancer ? 'stand' : 'cabin');
          }
        }
      }

      var closestPoliceD = 999;
      var vehLodSq = _tFast ? (18 * 18) : (38 * 38);
      var pedLodSq = _tFast ? (12 * 12) : (32 * 32);
      for (var i = 0; i < vehicles.length; i++) {
        var v = vehicles[i];
        if (v.playerDriven) continue;
        var vdx = v.x - focusX, vdz = v.z - focusZ;
        applyShadowLod(v, v.g, (vdx * vdx + vdz * vdz) < vehLodSq);

        // Police flashing roof lightbar strobe (subtle idle pulse, intense strobe when chasing!)
        if (v.isPolice && v.redLampMat && v.blueLampMat) {
          var flash = Math.sin(sirenPhase + i) > 0;
          if (wantedLevel > 0) {
            v.redLampMat.color.setHex(flash ? 0xff2b2b : 0x3a0e0e);
            v.blueLampMat.color.setHex(flash ? 0x0e2048 : 0x3898ff);
          } else {
            v.redLampMat.color.setHex(flash ? 0x801c1c : 0x3a0e0e);
            v.blueLampMat.color.setHex(flash ? 0x0e2048 : 0x1c4a8a);
          }
          var dPol = Math.hypot(playerPos.x - v.x, playerPos.z - v.z);
          if (dPol < closestPoliceD) closestPoliceD = dPol;
        }
        // Agricultural tractor flashing amber safety beacon strobe
        if (v.model === 'tractor' && v.beaconMat) {
          v.beaconMat.color.setHex(Math.sin(sirenPhase * 0.65 + i) > 0 ? 0xfbbf24 : 0x78350f);
        }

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

        // Active Police Pursuit AI when wantedLevel > 0!
        if (v.isPolice && wantedLevel > 0 && !v.fallen && !playerIsDead) {
          var pdx = playerPos.x - v.x, pdz = playerPos.z - v.z;
          var pdist = Math.hypot(pdx, pdz) || 1;
          // If player escaped far away and this car had officers out, recall them first
          if (v.officersOut && pdist > 48) {
            for (var rc = policeOfficers.length - 1; rc >= 0; rc--) {
              if (policeOfficers[rc].car === v) {
                root.remove(policeOfficers[rc].g);
                policeOfficers.splice(rc, 1);
              }
            }
            v.officersOut = false;
          }
          var stopDist = v.officersOut ? 14.0 : 12.5;
          var wantYaw = Math.atan2(-pdx, -pdz);
          var yDiff = ((wantYaw - v.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
          if (yDiff < -Math.PI) yDiff += Math.PI * 2;
          if (pdist > stopDist) {
            v.yaw += yDiff * Math.min(1, dt * 3.2);
          }
          var chaseSp = pdist > 22 ? (11.5 + wantedLevel * 1.4) : pdist > stopDist ? 8.2 : 0;
          v.curSpeed += (chaseSp - v.curSpeed) * Math.min(1, dt * (chaseSp === 0 ? 5.2 : 3.2));
          var pnx = v.x - Math.sin(v.yaw) * v.curSpeed * dt;
          var pnz = v.z - Math.cos(v.yaw) * v.curSpeed * dt;
          var pcol = world.collide(pnx, pnz, 1.05);
          v.x = pcol.x; v.z = pcol.z;
          v.wheelAng -= (v.curSpeed / 0.30) * dt;
          for (var pw = 0; pw < v.wheels.length; pw++) v.wheels[pw].rotation.x = v.wheelAng;
          v.g.position.set(v.x, world.groundY(v.x, v.z), v.z);
          v.g.rotation.y = v.yaw;
          // Dismount up to 3 uniformed police officers when close enough!
          if (!v.officersOut && pdist < 17.5 && Math.abs(v.curSpeed) < 3.6) {
            deployOfficersFromCar(v, world, fx, sound);
          }
          continue;
        }
        // Only recycle ambient non-routine vehicles far outside fog (>165m); routine cars & buses NEVER pop-in!
        if (!v.routine && !v.busRoute && !v.hasSoundSystem && !v.fallen && !v.parked &&
            (Math.abs(v.x - focusX) > 165 || Math.abs(v.z - focusZ) > 165)) {
          placeOnLane(v, focusX, focusZ, focusYaw, focusSpeed, false);
        }

        // === A. Residential Car Routine: Home Garage -> Street -> Beach Curb -> NPC to Sand -> Return Home ===
        if (v.routine && !v.fallen && !v.playerDriven) {
          var rt = v.routine;
          var dNpc = rt.npc;
          var rGap = computeForwardClearance(v, i, playerPos, mechState);
          var rSpCap = rGap < 6.5 ? 0 : (rGap < 15.0 ? v.baseSpeed * ((rGap - 6.5) / 8.5) : v.baseSpeed);

          if (rt.state === 'parked_home') {
            v.parked = true;
            v.curSpeed = 0;
            dNpc.g.visible = false;
            rt.timer -= dt;
            if (rt.timer <= 0) {
              rt.state = 'drive_to_beach';
              rt.step = 'leave_home_lane';
              v.parked = false;
              v.hasDriver = true;
            }
          } else if (rt.state === 'drive_to_beach') {
            v.parked = false;
            var bc = rt.beach;
            if (rt.step === 'leave_home_lane') {
              var outX = rt.homeX + rt.homeDir * 10;
              var d1 = steerVehicleSmooth(v, outX, rt.homeLaneZ, Math.min(rSpCap, 5.2), dt);
              if (d1 < 2.2) rt.step = Math.abs(rt.homeLaneZ - bc.laneZ) < 6 ? 'approach_beach' : 'to_cross_ave';
            } else if (rt.step === 'to_cross_ave') {
              // Drive smoothly along current street to x = 42 (central avenue) toward beach street
              var crossX = 42 + (bc.laneZ > rt.homeLaneZ ? -3.4 : 3.4);
              var d2 = steerVehicleSmooth(v, crossX, rt.homeLaneZ, rSpCap, dt);
              if (d2 < 3.0) rt.step = 'down_cross_ave';
            } else if (rt.step === 'down_cross_ave') {
              var crossX2 = 42 + (bc.laneZ > rt.homeLaneZ ? -3.4 : 3.4);
              var d3 = steerVehicleSmooth(v, crossX2, bc.laneZ, rSpCap, dt);
              if (d3 < 3.0) rt.step = 'approach_beach';
            } else if (rt.step === 'approach_beach') {
              var d4 = steerVehicleSmooth(v, bc.curbX, bc.curbZ, Math.min(rSpCap, 4.8), dt);
              if (d4 < 1.8) {
                rt.state = 'beach_exit';
                v.parked = true;
                v.curSpeed = 0;
                dNpc.x = v.x;
                dNpc.z = v.z + (bc.curbZ > 0 ? 1.55 : -1.55);
                dNpc.g.position.set(dNpc.x, world.groundY(dNpc.x, dNpc.z), dNpc.z);
                dNpc.g.visible = true;
              }
            }
          } else if (rt.state === 'beach_exit') {
            v.parked = true; v.curSpeed = 0;
            if (walkActorToward(dNpc, rt.beach.sandX, rt.beach.sandZ, 1.55, dt, world)) {
              rt.state = 'beach_chill';
              rt.timer = 16 + Math.random() * 9;
            }
          } else if (rt.state === 'beach_chill') {
            v.parked = true; v.curSpeed = 0;
            rt.timer -= dt;
            var wanderX = rt.beach.sandX + Math.sin(sirenPhase * 0.08 + i) * 3.2;
            var wanderZ = rt.beach.sandZ + Math.cos(sirenPhase * 0.06 + i) * 1.8;
            walkActorToward(dNpc, wanderX, wanderZ, 0.72, dt, world);
            if (rt.timer <= 0) rt.state = 'beach_return';
          } else if (rt.state === 'beach_return') {
            v.parked = true; v.curSpeed = 0;
            var doorZ = v.z + (rt.beach.curbZ > 0 ? 1.55 : -1.55);
            if (walkActorToward(dNpc, v.x, doorZ, 1.55, dt, world)) {
              dNpc.g.visible = false;
              rt.state = 'drive_to_home';
              rt.step = 'leave_beach';
              v.parked = false;
            }
          } else if (rt.state === 'drive_to_home') {
            v.parked = false;
            var bc2 = rt.beach;
            if (rt.step === 'leave_beach') {
              var dB1 = steerVehicleSmooth(v, bc2.curbX + bc2.dir * 8, bc2.laneZ, Math.min(rSpCap, 5.2), dt);
              if (dB1 < 2.2) rt.step = Math.abs(rt.homeLaneZ - bc2.laneZ) < 6 ? 'approach_home' : 'to_home_cross';
            } else if (rt.step === 'to_home_cross') {
              var cxH = -22 + (rt.homeLaneZ > bc2.laneZ ? -3.4 : 3.4);
              var dB2 = steerVehicleSmooth(v, cxH, bc2.laneZ, rSpCap, dt);
              if (dB2 < 3.0) rt.step = 'up_home_cross';
            } else if (rt.step === 'up_home_cross') {
              var cxH2 = -22 + (rt.homeLaneZ > bc2.laneZ ? -3.4 : 3.4);
              var dB3 = steerVehicleSmooth(v, cxH2, rt.homeLaneZ, rSpCap, dt);
              if (dB3 < 3.0) rt.step = 'approach_home';
            } else if (rt.step === 'approach_home') {
              var dB4 = steerVehicleSmooth(v, rt.homeX, rt.homeZ, Math.min(rSpCap, 4.8), dt);
              if (dB4 < 1.8) {
                rt.state = 'parked_home';
                rt.timer = 14 + Math.random() * 10;
                v.parked = true;
                v.curSpeed = 0;
                v.yaw = rt.homeDir > 0 ? -Math.PI / 2 : Math.PI / 2;
              }
            }
          }
          v.g.position.set(v.x, world.groundY(v.x, v.z), v.z);
          v.g.rotation.y = v.yaw;
          continue;
        }

        // === B. City Bus Stop Routine + Standard Calm Lane Driving ===
        if (!v.parked && !v.fallen) {
          var gapAhead = computeForwardClearance(v, i, playerPos, mechState);
          var speedCap = gapAhead < 6.0 ? 0 : (gapAhead < 16.0 ? v.baseSpeed * ((gapAhead - 6.0) / 10.0) : v.baseSpeed);
          var desiredZ = v.axis === 'x' ? v.z : null;

          // Bus pulls up to real Pontos de Ônibus to drop off & board passengers!
          if (v.busRoute && curBusStops.length) {
            var br = v.busRoute;
            if (br.state === 'cruise') {
              for (var bsi = 0; bsi < curBusStops.length; bsi++) {
                var stObj = curBusStops[bsi];
                if (stObj.dir !== v.dir || stObj.id === br.lastStopId) continue;
                var dAlong = (stObj.x - v.x) * v.dir;
                if (dAlong > 0 && dAlong < 20.0 && Math.abs(v.z - stObj.laneZ) < 3.0) {
                  br.state = 'stopping';
                  br.stopObj = stObj;
                  br.stopId = stObj.id;
                  br.timer = 4.6;
                  br.boarded = false;
                  br.alighted = false;
                  break;
                }
              }
            }
            if (br.state === 'stopping' && br.stopObj) {
              var so = br.stopObj;
              var remX = (so.x - v.x) * v.dir;
              desiredZ = so.curbZ;
              if (remX <= 0.6) {
                speedCap = 0;
                v.curSpeed = 0;
                br.state = 'boarding';
                br.timer = 4.6;
                var bNpcs = busStopNpcs[so.id];
                if (bNpcs && bNpcs[1]) {
                  bNpcs[1].x = v.x + v.dir * 1.4;
                  bNpcs[1].z = so.doorZ - (so.dir > 0 ? 1.2 : -1.2);
                  bNpcs[1].g.visible = true;
                  bNpcs[1].state = 'exit';
                }
              } else {
                speedCap = Math.min(speedCap, Math.max(1.4, remX * 0.45));
              }
            } else if (br.state === 'boarding' && br.stopObj) {
              var so2 = br.stopObj;
              speedCap = 0;
              v.curSpeed = 0;
              br.timer -= dt;
              var sn = busStopNpcs[so2.id];
              if (sn) {
                // Waiting NPC walks to bus door & boards!
                if (sn[0] && sn[0].state !== 'away') {
                  var doorX = v.x + v.dir * 1.8;
                  var doorTargetZ = so2.doorZ - (so2.dir > 0 ? 1.15 : -1.15);
                  if (walkActorToward(sn[0], doorX, doorTargetZ, 1.45, dt, world)) {
                    sn[0].g.visible = false;
                    sn[0].state = 'away';
                    sn[0].timer = 6.0;
                  }
                }
                // Exiting passenger steps off onto sidewalk!
                if (sn[1] && sn[1].state === 'exit') {
                  if (walkActorToward(sn[1], sn[1].homeX, sn[1].homeZ, 1.35, dt, world)) {
                    sn[1].state = 'wait';
                  }
                }
              }
              if (br.timer <= 0) {
                br.lastStopId = so2.id;
                br.state = 'cruise';
                br.stopObj = null;
                br.stopId = null;
              }
            } else if (br.state === 'cruise') {
              desiredZ = v.dir > 0 ? 5.4 : -1.4;
              if (br.lastStopId) {
                for (var bi2 = 0; bi2 < curBusStops.length; bi2++) {
                  if (curBusStops[bi2].id === br.lastStopId && Math.abs(v.x - curBusStops[bi2].x) > 18) {
                    br.lastStopId = null;
                  }
                }
              }
            }
          }

          var fxv = v.axis === 'x' ? v.dir : 0;
          var fzv = v.axis === 'z' ? v.dir : 0;
          v.curSpeed += (speedCap - v.curSpeed) * Math.min(1, dt * (speedCap < v.curSpeed ? 5.2 : 2.1));
          v.x += fxv * v.curSpeed * dt;
          v.z += fzv * v.curSpeed * dt;
          if (v.axis === 'x' && desiredZ !== null && v.curSpeed > 0.25) {
            v.z += (desiredZ - v.z) * Math.min(1, dt * 1.9);
          }

          // Allow cruising straight over the Coastal Bridge (z ≈ 2); turn around cleanly at other shorelines!
          var onBridgeLane = v.axis === 'x' && Math.abs(v.z - 2) < 6.5;
          var hitEdge = false;
          if (!onBridgeLane) {
            if (v.axis === 'x') {
              if (v.x < -78 && v.dir < 0) hitEdge = true;
              else if (v.x > 94 && v.x < 170 && v.dir > 0) hitEdge = true;
              else if (v.x < 238 && v.x >= 170 && v.dir < 0) hitEdge = true;
              else if (v.x > 290 && v.dir > 0) hitEdge = true;
            } else {
              if (v.z < -82 && v.dir < 0) hitEdge = true;
              else if (v.z > 86 && v.dir > 0) hitEdge = true;
            }
          } else {
            if (v.x < -78 && v.dir < 0) hitEdge = true;
            else if (v.x > 290 && v.dir > 0) hitEdge = true;
          }
          if (hitEdge) {
            v.dir *= -1;
            v.yaw = v.axis === 'x' ? (v.dir > 0 ? -Math.PI / 2 : Math.PI / 2) : (v.dir > 0 ? Math.PI : 0);
            if (v.axis === 'x') v.z += (v.dir > 0 ? 6.8 : -6.8);
            if (v.busRoute) { v.busRoute.lastStopId = null; v.busRoute.state = 'cruise'; }
          }
          v.wheelAng -= (v.curSpeed / 0.30) * dt;

          for (var wi = 0; wi < v.wheels.length; wi++) {
            v.wheels[wi].rotation.x = v.wheelAng;
          }
          if (v.legs && v.curSpeed > 0.2) {
            v.phase += dt * v.curSpeed * 2.1;
            v.legs[0].rotation.x = Math.sin(v.phase) * 0.65;
            v.legs[1].rotation.x = -Math.sin(v.phase) * 0.65;
            if (v.riderActor && v.riderActor.glbRig && (vdx * vdx + vdz * vdz) < (_tFast ? 1800 : 4800)) {
              v.riderActor._pedPhase = v.phase;
              syncNpcGlbPose(v.riderActor, 'bike');
            }
          }
        }

        v.g.position.set(v.x, world.groundY(v.x, v.z), v.z);
        v.g.rotation.y = v.yaw;
      }

      // Solid multi-pass SAT-OBB separation solver so AI cars & buses NEVER pass through each other!
      for (var spPass = 0; spPass < 2; spPass++) {
        for (var ai1 = 0; ai1 < vehicles.length; ai1++) {
          var va = vehicles[ai1];
          if (va.fallen) continue;
          var ea = vehExtents(va.model || va.kind);
          for (var ai2 = ai1 + 1; ai2 < vehicles.length; ai2++) {
            var vb = vehicles[ai2];
            if (vb.fallen) continue;
            if (va.playerDriven && vb.playerDriven) continue;
            var eb = vehExtents(vb.model || vb.kind);
            var mr = Math.hypot(ea.hw, ea.hl) + Math.hypot(eb.hw, eb.hl) + 0.25;
            var sdx = va.x - vb.x, sdz = va.z - vb.z;
            if (sdx * sdx + sdz * sdz > mr * mr) continue;
            var satP = satOBB(va.x, va.z, va.yaw, ea.hw + 0.08, ea.hl + 0.08, vb.x, vb.z, vb.yaw, eb.hw + 0.08, eb.hl + 0.08);
            if (!satP) continue;
            var wA = (va.parked || va.playerDriven) ? 0 : ((vb.parked || vb.playerDriven) ? 1.0 : (va.model === 'bus' ? 0.25 : vb.model === 'bus' ? 0.75 : 0.5));
            var wB = 1.0 - wA;
            va.x += satP.nx * satP.pen * wA;
            va.z += satP.nz * satP.pen * wA;
            vb.x -= satP.nx * satP.pen * wB;
            vb.z -= satP.nz * satP.pen * wB;
            if (!va.playerDriven && !va.parked) va.curSpeed *= 0.65;
            if (!vb.playerDriven && !vb.parked) vb.curSpeed *= 0.65;
            if (!va.playerDriven) va.g.position.set(va.x, world.groundY(va.x, va.z), va.z);
            if (!vb.playerDriven) vb.g.position.set(vb.x, world.groundY(vb.x, vb.z), vb.z);
          }
        }
      }

      // Replenish boarded bus stop commuters after a short pause so stops feel alive
      for (var bsKey in busStopNpcs) {
        if (!Object.prototype.hasOwnProperty.call(busStopNpcs, bsKey)) continue;
        var bArr = busStopNpcs[bsKey];
        for (var bm = 0; bm < bArr.length; bm++) {
          var bnp = bArr[bm];
          if (bnp.state === 'away') {
            bnp.timer -= dt;
            if (bnp.timer <= 0) {
              bnp.x = bnp.homeX; bnp.z = bnp.homeZ;
              bnp.g.position.set(bnp.x, 0.14, bnp.z);
              bnp.g.visible = true;
              bnp.state = 'wait';
            }
          }
        }
      }

      // Cool down wanted level if player escapes far away from patrol cars
      if (wantedLevel > 0) {
        if (closestPoliceD > 58) {
          wantedCoolTimer -= dt * 1.4;
        } else if (closestPoliceD > 32) {
          wantedCoolTimer -= dt * 0.35;
        }
        if (wantedCoolTimer <= 0) {
          wantedLevel = Math.max(0, wantedLevel - 1);
          wantedCoolTimer = wantedLevel > 0 ? 11.0 : 0;
        }
        if (sound && sound.updateSiren) {
          var sInt = Math.max(0, Math.min(1, 1 - closestPoliceD / 82));
          sound.updateSiren(Math.max(0.18, sInt));
        }
      } else if (sound && sound.updateSiren) {
        sound.updateSiren(0);
      }

      // Update pedestrians, family home routines & fallen NPCs
      for (var p = 0; p < peds.length; p++) {
        var pd = peds[p];
        if (pd.carried) { pd.g.visible = false; continue; }
        pd.g.visible = true;
        var pdx = pd.x - focusX, pdz = pd.z - focusZ;
        var pDistSq = pdx * pdx + pdz * pdz;
        setNpcGlbLod(pd, pDistSq < (_tFast ? 1200 : 2600));
        applyShadowLod(pd, pd.g, pDistSq < pedLodSq);

        if (!pd.fallen && !pd.home && (Math.abs(pd.x - focusX) > 96 || Math.abs(pd.z - focusZ) > 96)) {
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

        // Family NPC daily routine based on 24h game clock!
        if (pd.home) {
          var hm = pd.home;
          var rtx = hm.yardX, rtz = hm.yardZ;
          if (hour >= 6 && hour < 10.5) {
            // Morning: coffee in yard, checking fruit trees & pool!
            if (pd.role === 'parentA') { rtx = hm.treeX; rtz = hm.treeZ; }
            else if (pd.role === 'parentB') { rtx = hm.porchX; rtz = hm.porchZ; }
            else { rtx = hm.hasPool ? hm.poolX : hm.yardX + 1.0; rtz = hm.hasPool ? hm.poolZ : hm.yardZ; }
          } else if (hour >= 10.5 && hour < 17) {
            // Afternoon: strolling front gate/sidewalk & yard
            if (pd.role === 'parentA') { rtx = hm.gateX + Math.sin(sirenPhase * 0.12 + p) * 2.2; rtz = hm.gateZ; }
            else if (pd.role === 'parentB') { rtx = hm.yardX + Math.cos(sirenPhase * 0.14 + p) * 1.4; rtz = hm.yardZ; }
            else { rtx = hm.hasPool ? hm.poolX : hm.treeX; rtz = hm.hasPool ? hm.poolZ : hm.treeZ; }
          } else if (hour >= 17 && hour < 20.5) {
            // Evening: family together chatting in the front yard
            rtx = hm.yardX + (pd.role === 'parentA' ? -0.9 : pd.role === 'parentB' ? 0.9 : 0);
            rtz = hm.yardZ + (pd.role === 'child' ? 0.9 : 0);
          } else {
            // Night: walk inside the house through the real swinging front door!
            var inX = (hm.insideX !== undefined) ? hm.insideX : hm.porchX;
            var inZ = (hm.insideZ !== undefined) ? hm.insideZ : hm.porchZ;
            rtx = inX + (pd.role === 'parentA' ? -0.7 : pd.role === 'parentB' ? 0.7 : 0);
            rtz = inZ + (pd.role === 'child' ? 0.5 : 0);
          }
          var fdx = rtx - pd.x, fdz = rtz - pd.z;
          var fd = Math.hypot(fdx, fdz);
          if (fd > 0.35) {
            var fsp = pd.speed * 0.85;
            pd.x += (fdx / fd) * Math.min(fd, fsp * dt);
            pd.z += (fdz / fd) * Math.min(fd, fsp * dt);
            pd.yaw = Math.atan2(-fdx, -fdz);
            pd.phase += dt * (pd.isChild ? 7.6 : 4.8);
            var fsw = Math.sin(pd.phase) * (pd.isChild ? 0.56 : 0.40);
            pd.legs[0].rotation.x = fsw; pd.legs[1].rotation.x = -fsw;
            pd.arms[0].rotation.x = -fsw * 0.75; pd.arms[1].rotation.x = fsw * 0.75;
          } else {
            pd.legs[0].rotation.x *= 0.85; pd.legs[1].rotation.x *= 0.85;
            pd.arms[0].rotation.x *= 0.85; pd.arms[1].rotation.x *= 0.85;
          }
          var fpy = world.groundY(pd.x, pd.z);
          pd.g.position.set(pd.x, fpy, pd.z);
          pd.g.rotation.y = pd.yaw;
          if (pd.glbRig && (pdx * pdx + pdz * pdz) < (_tFast ? 1800 : 5200)) syncNpcGlbPose(pd, 'stand');
          continue;
        }

        var nx = pd.x + pd.dir * pd.speed * dt;
        var outOfIsland = (nx < -82 && pd.dir < 0) || (nx > 102 && nx < 170 && pd.dir > 0) || (nx < 238 && nx >= 170 && pd.dir < 0) || (nx > 294 && pd.dir > 0);
        if (outOfIsland || Math.hypot(nx - playerPos.x, pd.z - playerPos.z) < 2.5) {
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
        if (pd.glbRig && (pdx * pdx + pdz * pdz) < (_tFast ? 1800 : 5200)) syncNpcGlbPose(pd, 'stand');
      }
      // Animate beach swimmers bobbing in waves, sunbathers & playing kids!
      var beachCullSq = _tFast ? (72 * 72) : (160 * 160);
      for (var bi = 0; bi < beachNpcs.length; bi++) {
        var bn = beachNpcs[bi];
        var bdx = (bn.x != null ? bn.x : bn.homeX) - focusX;
        var bdz = (bn.z != null ? bn.z : bn.homeZ) - focusZ;
        var bDistSq = bdx * bdx + bdz * bdz;
        setNpcGlbLod(bn, bDistSq < (_tFast ? 1200 : 2600));
        if (!bn.fallen && bDistSq > beachCullSq) continue;
        if (bn.fallen) {
          bn.fallTimer -= dt;
          bn.fallAngle = (bn.fallAngle || 0) + (1.48 - (bn.fallAngle || 0)) * Math.min(1, dt * 10);
          bn.rig.rotation.x = -bn.fallAngle;
          bn.rig.position.y = bn.fallAngle * 0.14;
          if (bn.fallTimer <= 0) {
            bn.fallen = false;
            bn.fallAngle = 0;
            bn.rig.rotation.x = bn.role === "bikiniSun" ? -Math.PI / 2 : 0;
            bn.rig.position.y = bn.role === "bikiniSun" ? 0.16 : 0;
          }
          continue;
        }
                bn.phase += dt * (bn.role === 'kidPlay' ? 6.5 : bn.role === 'bikiniSwim' ? 3.0 : 1.3);
        if (bn.role === 'bikiniSwim') {
          var bob = Math.sin(bn.phase) * 0.14;
          bn.x = bn.homeX + Math.sin(bn.phase * 0.35) * 1.1;
          bn.z = bn.homeZ + Math.cos(bn.phase * 0.28) * 1.8;
          bn.g.position.set(bn.x, -0.96 + bob, bn.z);
          bn.arms[0].rotation.x = 0.8 + Math.sin(bn.phase * 1.6) * 0.7;
          bn.arms[1].rotation.x = 0.8 - Math.sin(bn.phase * 1.6) * 0.7;
          bn.g.rotation.y = Math.sin(bn.phase * 0.22) * 0.6;
          if (bn.glbRig) syncNpcGlbPose(bn, 'swim');
        } else if (bn.role === 'kidPlay') {
          bn.z = bn.homeZ + Math.sin(bn.phase * 0.42) * 2.8;
          bn.x = bn.homeX + Math.cos(bn.phase * 0.36) * 1.6;
          var hop = Math.abs(Math.sin(bn.phase)) * 0.16;
          var gyB = world.groundY(bn.x, bn.z);
          bn.g.position.set(bn.x, gyB + hop, bn.z);
          var swK = Math.sin(bn.phase * 1.4) * 0.65;
          bn.legs[0].rotation.x = swK; bn.legs[1].rotation.x = -swK;
          bn.arms[0].rotation.x = -swK * 0.9; bn.arms[1].rotation.x = swK * 0.9;
          bn.g.rotation.y = Math.atan2(Math.cos(bn.phase * 0.36), Math.cos(bn.phase * 0.42));
          if (bn.glbRig) syncNpcGlbPose(bn, 'stand');
        } else {
          // Sunbather resting peacefully on beach towel
          var gyS = world.groundY(bn.homeX, bn.homeZ);
          bn.g.position.set(bn.homeX, gyS, bn.homeZ);
          bn.g.rotation.y = bn.homeX < 160 ? -Math.PI / 2 : Math.PI / 2;
        }
      }

      // Animate Beach Vendors, Soccer Match, Footvolley Rally & Dog Walkers on Leashes!
      for (var exi = 0; exi < beachExtras.length; exi++) {
        var ex = beachExtras[exi];
        if (ex.kind === 'vendor') {
          ex.z += ex.dir * ex.spd * dt;
          if (ex.z > ex.zMax) { ex.z = ex.zMax; ex.dir = -1; }
          if (ex.z < ex.zMin) { ex.z = ex.zMin; ex.dir = 1; }
          ex.phase += dt * 4.8;
          var vgy = world.groundY(ex.x, ex.z);
          var va = ex.actor;
          va.g.position.set(ex.x, vgy, ex.z);
          va.g.rotation.y = ex.dir > 0 ? Math.PI : 0;
          var vsw = Math.sin(ex.phase) * 0.42;
          va.legs[0].rotation.x = vsw; va.legs[1].rotation.x = -vsw;
          va.arms[0].rotation.x = -0.35; // holding cooler strap
          va.arms[1].rotation.x = 1.6 + Math.sin(ex.phase * 1.3) * 0.25; // waving to sell!
          if (va.glbRig && ((ex.x - focusX) * (ex.x - focusX) + (ex.z - focusZ) * (ex.z - focusZ)) < beachCullSq) syncNpcGlbPose(va, 'stand');
        } else if (ex.kind === 'soccer') {
          ex.t += dt * 0.85;
          if (ex.t >= 1.0) {
            ex.t = 0;
            var prevP = ex.players[ex.idx];
            ex.fromX = prevP.homeX; ex.fromZ = prevP.homeZ;
            ex.idx = (ex.idx + 1 + Math.floor(Math.random() * 3)) % ex.players.length;
            var nextP = ex.players[ex.idx];
            ex.toX = nextP.homeX + (Math.random() - 0.5) * 0.8;
            ex.toZ = nextP.homeZ + (Math.random() - 0.5) * 0.8;
          }
          var bxS = ex.fromX + (ex.toX - ex.fromX) * ex.t;
          var bzS = ex.fromZ + (ex.toZ - ex.fromZ) * ex.t;
          var bgyS = world.groundY(bxS, bzS);
          ex.ball.position.set(bxS, bgyS + 0.18 + Math.sin(ex.t * Math.PI) * 0.65, bzS);
          for (var sp = 0; sp < ex.players.length; sp++) {
            var plS = ex.players[sp];
            plS.phase += dt * 6.2;
            var dxB = bxS - plS.homeX, dzB = bzS - plS.homeZ;
            var pull = sp === ex.idx ? 0.55 : 0.22;
            plS.x = plS.homeX + dxB * pull;
            plS.z = plS.homeZ + dzB * pull;
            plS.g.position.set(plS.x, world.groundY(plS.x, plS.z), plS.z);
            plS.g.rotation.y = Math.atan2(-(bxS - plS.x), -(bzS - plS.z));
            var ssw = Math.sin(plS.phase) * 0.52;
            plS.legs[0].rotation.x = sp === ex.idx && ex.t > 0.82 ? -0.95 : ssw;
            plS.legs[1].rotation.x = -ssw;
            plS.arms[0].rotation.x = -ssw * 0.6; plS.arms[1].rotation.x = ssw * 0.6;
            if (plS.glbRig && ((plS.x - focusX) * (plS.x - focusX) + (plS.z - focusZ) * (plS.z - focusZ)) < beachCullSq) syncNpcGlbPose(plS, 'stand');
          }
        } else if (ex.kind === 'footvolley') {
          ex.t += dt * 0.68;
          if (ex.t >= 1.0) {
            ex.t = 0;
            ex.idx = ex.nextIdx;
            // Alternate across the net!
            ex.nextIdx = ex.idx < 2 ? (2 + Math.floor(Math.random() * 2)) : Math.floor(Math.random() * 2);
          }
          var fpA = ex.players[ex.idx], fpB = ex.players[ex.nextIdx];
          var fxP = fpA.homeX + (fpB.homeX - fpA.homeX) * ex.t;
          var fzP = fpA.homeZ + (fpB.homeZ - fpA.homeZ) * ex.t;
          var arcY = 1.15 + Math.sin(ex.t * Math.PI) * 2.55;
          ex.ball.position.set(fxP, world.groundY(fxP, fzP) + arcY, fzP);
          for (var fp = 0; fp < ex.players.length; fp++) {
            var pF = ex.players[fp];
            pF.phase += dt * 4.2;
            var jumpF = (fp === ex.nextIdx && ex.t > 0.72) ? Math.sin(((ex.t - 0.72) / 0.28) * Math.PI) * 0.42 : 0;
            pF.g.position.set(pF.homeX, world.groundY(pF.homeX, pF.homeZ) + jumpF, pF.homeZ);
            pF.g.rotation.y = fp < 2 ? Math.PI : 0;
            var ready = Math.sin(pF.phase) * 0.14;
            pF.arms[0].rotation.x = 0.25 + ready; pF.arms[1].rotation.x = 0.25 - ready;
            pF.legs[0].rotation.x = jumpF > 0.08 ? -0.85 : ready * 0.6;
            pF.legs[1].rotation.x = jumpF > 0.08 ? 0.35 : -ready * 0.6;
            if (pF.glbRig && ((pF.homeX - focusX) * (pF.homeX - focusX) + (pF.homeZ - focusZ) * (pF.homeZ - focusZ)) < beachCullSq) syncNpcGlbPose(pF, 'stand');
          }
        } else if (ex.kind === 'dogWalker') {
          ex.z += ex.dir * ex.spd * dt;
          if (ex.z > ex.zMax) { ex.z = ex.zMax; ex.dir = -1; }
          if (ex.z < ex.zMin) { ex.z = ex.zMin; ex.dir = 1; }
          ex.phase += dt * 6.0;
          var wgy = world.groundY(ex.x, ex.z);
          var wpD = ex.person;
          wpD.g.position.set(ex.x, wgy, ex.z);
          wpD.g.rotation.y = ex.dir > 0 ? Math.PI : 0;
          var wsw = Math.sin(ex.phase) * 0.42;
          wpD.legs[0].rotation.x = wsw; wpD.legs[1].rotation.x = -wsw;
          wpD.arms[0].rotation.x = -wsw * 0.6; wpD.arms[1].rotation.x = 0.48;
          if (wpD.glbRig && ((ex.x - focusX) * (ex.x - focusX) + (ex.z - focusZ) * (ex.z - focusZ)) < beachCullSq) syncNpcGlbPose(wpD, 'stand');
          // Dog trots slightly ahead and to the right on a visible leash!
          var dogX = ex.x + 0.58;
          var dogZ = ex.z + ex.dir * 1.15;
          var dgy = world.groundY(dogX, dogZ);
          ex.dog.g.position.set(dogX, dgy, dogZ);
          ex.dog.g.rotation.y = ex.dir > 0 ? Math.PI : 0;
          var dsw = Math.sin(ex.phase * 1.8) * 0.55;
          ex.dog.legs[0].rotation.x = dsw; ex.dog.legs[3].rotation.x = dsw;
          ex.dog.legs[1].rotation.x = -dsw; ex.dog.legs[2].rotation.x = -dsw;
          ex.dog.tail.rotation.z = Math.sin(ex.phase * 3.1) * 0.45;
          // Update taut leash line vertices connecting walker's hand to dog's collar!
          var lAttr = ex.leash.geometry.attributes.position;
          var la = lAttr.array;
          la[0] = ex.x + (ex.dir > 0 ? -0.22 : 0.22);
          la[1] = wgy + 0.96;
          la[2] = ex.z + ex.dir * 0.14;
          la[3] = dogX;
          la[4] = dgy + 0.44;
          la[5] = dogZ - ex.dir * 0.24;
          lAttr.needsUpdate = true;
        }
      }

      // Update dismounted uniformed Police Officers (tactical movement, aiming, shooting & returning to car!)
      for (var oi = policeOfficers.length - 1; oi >= 0; oi--) {
        var cop = policeOfficers[oi];
        if (cop.fallen) {
          cop.fallTimer -= dt;
          cop.x += cop.vx * dt;
          cop.z += cop.vz * dt;
          cop.vx *= Math.exp(-5.5 * dt);
          cop.vz *= Math.exp(-5.5 * dt);
          cop.fallAngle += (1.52 - cop.fallAngle) * Math.min(1, dt * 10);
          cop.rig.rotation.x = -cop.fallAngle;
          cop.rig.position.y = cop.fallAngle * 0.14;
          cop.g.position.set(cop.x, world.groundY(cop.x, cop.z), cop.z);
          cop.g.rotation.y = cop.yaw;
          if (cop.fallTimer <= 0) {
            root.remove(cop.g);
            policeOfficers.splice(oi, 1);
          }
          continue;
        }
        if (cop.recoilT > 0) cop.recoilT = Math.max(0, cop.recoilT - dt);

        if (wantedLevel > 0 && !playerIsDead) {
          var cdx = playerPos.x - cop.x, cdz = playerPos.z - cop.z;
          var cdist = Math.hypot(cdx, cdz) || 1;
          var wantCopYaw = Math.atan2(-cdx, -cdz);
          var cyd = ((wantCopYaw - cop.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
          if (cyd < -Math.PI) cyd += Math.PI * 2;
          cop.yaw += cyd * Math.min(1, dt * 8.5);

          cop.strafeTimer -= dt;
          if (cop.strafeTimer <= 0) {
            cop.strafeTimer = 1.6 + Math.random() * 1.8;
            cop.strafeDir *= -1;
          }

          var nxD = cdx / cdist, nzD = cdz / cdist;
          var stX = -nzD * cop.strafeDir, stZ = nxD * cop.strafeDir;
          var moveX = 0, moveZ = 0, moveSp = 0;
          if (cdist > 13.5) {
            moveX = nxD; moveZ = nzD; moveSp = 5.4;
          } else if (cdist < 5.5) {
            moveX = -nxD * 0.6 + stX * 0.7; moveZ = -nzD * 0.6 + stZ * 0.7; moveSp = 2.8;
          } else {
            moveX = stX; moveZ = stZ; moveSp = 2.0;
          }
          // Soft separation so the 3 officers spread nicely instead of stacking
          for (var oj = 0; oj < policeOfficers.length; oj++) {
            if (oi === oj || policeOfficers[oj].fallen) continue;
            var sdx = cop.x - policeOfficers[oj].x, sdz = cop.z - policeOfficers[oj].z;
            var sd = Math.hypot(sdx, sdz);
            if (sd > 0.01 && sd < 2.2) {
              moveX += (sdx / sd) * 1.4;
              moveZ += (sdz / sd) * 1.4;
            }
          }
          var mLen = Math.hypot(moveX, moveZ);
          if (mLen > 0.05 && moveSp > 0.1) {
            var cmx = cop.x + (moveX / mLen) * moveSp * dt;
            var cmz = cop.z + (moveZ / mLen) * moveSp * dt;
            var ccol = world.collide(cmx, cmz, 0.36);
            cop.x = ccol.x; cop.z = ccol.z;
            cop.phase += dt * (moveSp > 3.5 ? 9.2 : 5.2);
            var csw = Math.sin(cop.phase) * 0.55;
            cop.legs[0].rotation.x = csw;
            cop.legs[1].rotation.x = -csw;
            cop.arms[0].rotation.x = -csw * 0.5;
          } else {
            cop.legs[0].rotation.x *= 0.8;
            cop.legs[1].rotation.x *= 0.8;
          }
          // Aim right arm straight at player with recoil kick
          var recOff = cop.recoilT > 0 ? Math.sin((cop.recoilT / 0.18) * Math.PI) * 0.25 : 0;
          cop.arms[1].rotation.x = 1.48 + recOff;
          cop.aiming = cdist < 28;

          // Shoot at player!
          if (cdist < 26) {
            cop.shootCd -= dt;
            if (cop.shootCd <= 0) {
              cop.shootCd = Math.max(0.72, 1.85 - wantedLevel * 0.26) + Math.random() * 0.55;
              cop.recoilT = 0.18;
              var cy0 = world.groundY(cop.x, cop.z);
              var mzX = cop.x + 0.24 * Math.cos(cop.yaw) - 0.65 * Math.sin(cop.yaw);
              var mzY = cy0 + 1.32;
              var mzZ = cop.z - 0.24 * Math.sin(cop.yaw) - 0.65 * Math.cos(cop.yaw);
              var spread = 0.55 + Math.min(1.6, Math.abs(focusSpeed || 0) * 0.12) + (cdist * 0.045);
              var tgtX = playerPos.x + (Math.random() - 0.5) * spread;
              var tgtY = (playerPos.y || world.groundY(playerPos.x, playerPos.z)) + 1.15 + (Math.random() - 0.5) * 0.35;
              var tgtZ = playerPos.z + (Math.random() - 0.5) * spread;
              if (fx && fx.spawnMuzzleFlash) fx.spawnMuzzleFlash(mzX, mzY, mzZ, 0.92);
              if (fx && fx.spawnTracer) fx.spawnTracer(mzX, mzY, mzZ, tgtX, tgtY, tgtZ, 0xffd166);
              if (sound && sound.playGunshot) sound.playGunshot("police");
              // Realistic hit check (easier to dodge if running fast or driving)
              var hitChance = Math.max(0.24, Math.min(0.72, 0.68 - cdist * 0.015 - Math.abs(focusSpeed || 0) * 0.032));
              if (Math.random() < hitChance && onPlayerShot) {
                var dmg = 7 + wantedLevel * 2;
                onPlayerShot(dmg, cop.x, cop.z);
              }
            }
          }
          cop.g.position.set(cop.x, world.groundY(cop.x, cop.z), cop.z);
          cop.g.rotation.y = cop.yaw;
          if (cop.glbRig) syncNpcGlbPose(cop, 'aim');
        } else {
          // Wanted cleared or player dead: walk back toward patrol car and board it!
          var homeCar = cop.car;
          if (!homeCar || Math.hypot(homeCar.x - cop.x, homeCar.z - cop.z) < 2.2 || Math.hypot(focusX - cop.x, focusZ - cop.z) > 46) {
            if (homeCar && homeCar.deployedOfficers > 0) homeCar.deployedOfficers--;
            if (homeCar && homeCar.deployedOfficers <= 0) homeCar.officersOut = false;
            root.remove(cop.g);
            policeOfficers.splice(oi, 1);
            continue;
          }
          var rx = homeCar.x - cop.x, rz = homeCar.z - cop.z;
          var rd = Math.hypot(rx, rz) || 1;
          cop.yaw = Math.atan2(-rx, -rz);
          var rnx = cop.x + (rx / rd) * 3.8 * dt;
          var rnz = cop.z + (rz / rd) * 3.8 * dt;
          cop.x = rnx; cop.z = rnz;
          cop.phase += dt * 6.0;
          var rsw = Math.sin(cop.phase) * 0.45;
          cop.legs[0].rotation.x = rsw; cop.legs[1].rotation.x = -rsw;
          cop.arms[0].rotation.x = -rsw * 0.6; cop.arms[1].rotation.x = rsw * 0.5;
          cop.g.position.set(cop.x, world.groundY(cop.x, cop.z), cop.z);
          cop.g.rotation.y = cop.yaw;
          if (cop.glbRig) syncNpcGlbPose(cop, 'stand');
        }
      }

      // Emit dark damage smoke, burning 3D flames & explosive destruction for heavily damaged cars!
      for (var smi = 0; smi < vehicles.length; smi++) {
        var sv = vehicles[smi];
        if (sv.onFire && !sv.exploded) {
          sv.fireTimer = (sv.fireTimer !== undefined ? sv.fireTimer : 9.0) - dt;
          if (!sv.playerDriven) sv.curSpeed *= Math.exp(-3.5 * dt);
          if (sv._fireGrp) {
            sv._fireGrp.visible = true;
            var flick = 0.85 + Math.sin(performance.now() * 0.025 + smi) * 0.25;
            sv._fireGrp.scale.set(flick, 0.85 + Math.random() * 0.45, flick);
          }
          sv._fireTick = (sv._fireTick || 0) - dt;
          if (fx && sv._fireTick <= 0) {
            sv._fireTick = 0.14;
            var fxX = sv.x - Math.sin(sv.yaw) * 1.15;
            var fxZ = sv.z - Math.cos(sv.yaw) * 1.15;
            var fxY = world.groundY(sv.x, sv.z) + 1.05;
            if (fx.spawnFirePuff) fx.spawnFirePuff(fxX, fxY, fxZ, 1.05);
            fx.spawnSmoke(fxX, fxY + 0.55, fxZ, (Math.random() - 0.5) * 0.4, 1.9, (Math.random() - 0.5) * 0.4, 0x1c1917, 0.35, 1.55, 0.72, 1.1);
          }
          if (sv.fireTimer <= 0) {
            sv.exploded = true;
            sv.onFire = false;
            sv.engineBroken = true;
            sv.curSpeed = 0;
            sv.parked = true;
            if (sv._fireGrp) sv._fireGrp.visible = false;
            if (fx && fx.emitExplosion) fx.emitExplosion(sv.x, world.groundY(sv.x, sv.z) + 0.6, sv.z);
            if (sound && sound.playCrash) sound.playCrash(1.0);
            // Char vehicle meshes dark charcoal
            if (sv.g && sv.g.traverse) {
              sv.g.traverse(function (ch) {
                if (ch.isMesh && ch.material && ch.material.color && !ch.material.transparent) {
                  ch.material = ch.material.clone();
                  ch.material.color.setHex(0x1f1c1a);
                }
              });
            }
            // Knock down & bleed nearby NPCs from blast!
            for (var npE = 0; npE < peds.length; npE++) {
              var ep = peds[npE];
              if (ep.fallen) continue;
              var ed = Math.hypot(ep.x - sv.x, ep.z - sv.z);
              if (ed < 8.5) {
                var enx = (ep.x - sv.x) / (ed || 1), enz = (ep.z - sv.z) / (ed || 1);
                knockDownPed(ep, enx * 8.5, enz * 8.5, fx, sound);
                if (fx && fx.spawnBloodPool) fx.spawnBloodPool(ep.x, world.groundY(ep.x, ep.z), ep.z, 1.1);
              }
            }
          }
        } else if (sv.kind === 'car' && !sv.playerDriven && ((sv.damage || 0) >= 42 || sv.oilLeak || sv.waterLeak || sv.exploded)) {
          sv._smokeTick = (sv._smokeTick || 0) - dt;
          if (fx && sv._smokeTick <= 0) {
            sv._smokeTick = sv.exploded ? 0.34 : 0.24;
            var hwx = sv.x - Math.sin(sv.yaw) * 1.35;
            var hwz = sv.z - Math.cos(sv.yaw) * 1.35;
            fx.spawnSmoke(hwx, world.groundY(sv.x, sv.z) + 0.95, hwz, 0, 1.3, 0, (sv.oilLeak || sv.exploded) ? 0x1c1917 : 0xd1d5db, 0.22, 0.85, 0.42, 0.72);
          }
        }
      }

      void fx; void sound;
    }

    var _extBike = { hw: 0.25, hl: 0.78 };
    var _extMoto = { hw: 0.34, hl: 0.94 };
    var _extBus = { hw: 1.18, hl: 3.74 };
    var _extTractor = { hw: 0.92, hl: 1.56 };
    var _extTrike = { hw: 0.64, hl: 1.32 };
    var _extTypeR = { hw: 0.88, hl: 2.10 };
    var _extEg6 = { hw: 0.84, hl: 1.98 };
    var _extSeagull = { hw: 0.84, hl: 1.86 };
    var _extDefault = { hw: 0.81, hl: 1.78 };

    function vehExtents(kindOrModel) {
      if (kindOrModel === 'bike') return _extBike;
      if (kindOrModel === 'moto') return _extMoto;
      if (kindOrModel === 'bus') return _extBus;
      if (kindOrModel === 'tractor') return _extTractor;
      if (kindOrModel === 'trike') return _extTrike;
      if (kindOrModel === 'civic_type_r') return _extTypeR;
      if (kindOrModel === 'civic_eg6') return _extEg6;
      if (kindOrModel === 'byd_seagull') return _extSeagull;
      return _extDefault;
    }

    var _satRes = { pen: 0, nx: 0, nz: 0, hitFront: false, hitRear: false, hitSide: 0 };
    var _obbRes = { x: 0, z: 0 };
    var _colAllRes = { x: 0, z: 0, hit: false };
    var _vehColRes = { x: 0, z: 0, hit: false, hardHit: false, hitFront: false, hitRear: false, hitSide: 0, hitX: 0, hitZ: 0 };
    var _doorActorsBuf = [];

    // Exact 2D Separating Axis Theorem (SAT) collision between two oriented vehicle rectangles (zero allocations)
    function satOBB(ax, az, aYaw, aHW, aHL, bx, bz, bYaw, bHW, bHL) {
      var ca = Math.cos(aYaw), sa = Math.sin(aYaw);
      var cb = Math.cos(bYaw), sb = Math.sin(bYaw);
      // Right axis u = (cos, -sin), longitudinal axis w = (sin, cos)
      var aUx = ca, aUz = -sa, aWx = sa, aWz = ca;
      var bUx = cb, bUz = -sb, bWx = sb, bWz = cb;
      var dx = ax - bx, dz = az - bz;

      var minPen = 1e9, nx = 0, nz = 0;
      for (var i = 0; i < 4; i++) {
        var ux = i === 0 ? aUx : i === 1 ? aWx : i === 2 ? bUx : bWx;
        var uz = i === 0 ? aUz : i === 1 ? aWz : i === 2 ? bUz : bWz;
        var dist = dx * ux + dz * uz;
        var rA = aHW * Math.abs(aUx * ux + aUz * uz) + aHL * Math.abs(aWx * ux + aWz * uz);
        var rB = bHW * Math.abs(bUx * ux + bUz * uz) + bHL * Math.abs(bWx * ux + bWz * uz);
        var pen = (rA + rB) - Math.abs(dist);
        if (pen <= 0) return null;
        if (pen < minPen) {
          minPen = pen;
          var sign = dist >= 0 ? 1 : -1;
          nx = ux * sign;
          nz = uz * sign;
        }
      }
      // Compute localized hit zone on A (front = local -w, rear = local +w, side = local u)
      var relX = bx - ax, relZ = bz - az;
      var localU = relX * aUx + relZ * aUz;
      var localW = relX * aWx + relZ * aWz;
      _satRes.pen = minPen;
      _satRes.nx = nx;
      _satRes.nz = nz;
      _satRes.hitFront = localW < -aHL * 0.45;
      _satRes.hitRear = localW > aHL * 0.45;
      _satRes.hitSide = Math.abs(localU) > aHW * 0.55 ? (localU < 0 ? -1 : 1) : 0;
      return _satRes;
    }

    // Point-vs-OBB helper so walking mechanic & pedestrians match true vehicle body contours
    function collideCircleOBB(cx, cz, cr, bx, bz, bYaw, bHW, bHL) {
      var c = Math.cos(bYaw), s = Math.sin(bYaw);
      var dx = cx - bx, dz = cz - bz;
      var lx = dx * c - dz * s;
      var lz = dx * s + dz * c;
      var clx = Math.max(-bHW, Math.min(bHW, lx));
      var clz = Math.max(-bHL, Math.min(bHL, lz));
      var ex = lx - clx, ez = lz - clz;
      var d2 = ex * ex + ez * ez;
      if (d2 >= cr * cr) return null;
      if (d2 > 1e-6) {
        var d = Math.sqrt(d2), pen = cr - d;
        lx += (ex / d) * pen; lz += (ez / d) * pen;
      } else {
        var ox = bHW - Math.abs(lx), oz = bHL - Math.abs(lz);
        if (ox < oz) lx = (lx >= 0 ? 1 : -1) * (bHW + cr);
        else lz = (lz >= 0 ? 1 : -1) * (bHL + cr);
      }
      _obbRes.x = bx + lx * c + lz * s;
      _obbRes.z = bz - lx * s + lz * c;
      return _obbRes;
    }

    function vehRoofY(v, lz) {
      var gy = (v.g && v.g.position) ? v.g.position.y : 0;
      if (v.model === 'bus') return gy + 2.92;
      if (v.model === 'tractor') return gy + (lz < -0.15 ? 1.32 : 2.38);
      if (v.model === 'trike') return gy + 1.68;
      if (v.kind === 'moto') return gy + 0.96;
      if (v.kind === 'bike') return gy + 0.86;
      // Cars / Uno / Police / Pickup
      if (lz < -0.78) return gy + 0.92;
      if (lz <= 1.05) return gy + 1.42;
      return gy + 0.98;
    }

    function collideAll(x, z, r, actorY) {
      var rx = x, rz = z, hit = false;
      for (var i = 0; i < vehicles.length; i++) {
        var v = vehicles[i];
        if (v.playerDriven) continue;
        var ext = vehExtents(v.model || v.kind);
        var bHW = v.fallen ? ext.hw * 0.7 : ext.hw;
        var bHL = ext.hl;
        if (typeof actorY === 'number') {
          var c = Math.cos(v.yaw), s = Math.sin(v.yaw);
          var dx = rx - v.x, dz = rz - v.z;
          var lx = dx * c - dz * s, lz = dx * s + dz * c;
          var clz = Math.max(-bHL, Math.min(bHL, lz));
          if (Math.abs(lx) <= bHW + r && Math.abs(lz) <= bHL + r && actorY >= vehRoofY(v, clz) - 0.50) {
            continue; // Jumping cleanly over / standing on top of this vehicle!
          }
        }
        var res = collideCircleOBB(rx, rz, r, v.x, v.z, v.yaw, bHW, bHL);
        if (res) { hit = true; rx = res.x; rz = res.z; }
      }
      for (var j = 0; j < peds.length; j++) {
        var pd = peds[j];
        if (pd.fallen || pd.carried) continue;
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
      _colAllRes.x = rx;
      _colAllRes.z = rz;
      _colAllRes.hit = hit;
      return _colAllRes;
    }

    function getSupportY(x, z, r, curY) {
      var best = -999;
      var pad = (r || 0.3) * 0.45;
      for (var i = 0; i < vehicles.length; i++) {
        var v = vehicles[i];
        if (v.playerDriven) continue;
        var ext = vehExtents(v.model || v.kind);
        var bHW = (v.fallen ? ext.hw * 0.7 : ext.hw) + pad;
        var bHL = ext.hl + pad;
        if (Math.abs(x - v.x) > bHL + 1.5 || Math.abs(z - v.z) > bHL + 1.5) continue;
        var c = Math.cos(v.yaw), s = Math.sin(v.yaw);
        var dx = x - v.x, dz = z - v.z;
        var lx = dx * c - dz * s, lz = dx * s + dz * c;
        if (Math.abs(lx) <= bHW && Math.abs(lz) <= bHL) {
          var topY = vehRoofY(v, lz);
          if (curY >= topY - 0.58 && topY > best) best = topY;
        }
      }
      return best;
    }

    // Exact OBB impact solver for driven vehicles (Uno-S OR hijacked car/bus/tractor/trike/bike/moto!)
    function collideVehicles(x, z, r, speed, excludeV, fx, sound, yawA, hwA, hlA) {
      var rx = x, rz = z, hit = false, hardHit = false;
      var hitFront = false, hitRear = false, hitSide = 0, hitX = x, hitZ = z;
      var absSp = Math.abs(speed || 0);
      var useOBB = typeof yawA === 'number' && typeof hwA === 'number' && typeof hlA === 'number';
      var aYaw = useOBB ? yawA : 0;
      var aHW = useOBB ? hwA : r * 0.58;
      var aHL = useOBB ? hlA : r * 0.95;

      for (var i = 0; i < vehicles.length; i++) {
        var v = vehicles[i];
        if (v === excludeV || v.playerDriven) continue;
        var ext = vehExtents(v.model || v.kind);
        // Fast bounding-sphere broadphase reject
        var maxR = Math.hypot(aHW, aHL) + Math.hypot(ext.hw, ext.hl) + 0.15;
        var bdx = rx - v.x, bdz = rz - v.z;
        if (bdx * bdx + bdz * bdz > maxR * maxR) continue;

        var sat = satOBB(rx, rz, aYaw, aHW, aHL, v.x, v.z, v.yaw, v.fallen ? ext.hw * 0.6 : ext.hw, ext.hl);
        if (!sat) continue;

        if ((v.kind === 'bike' || v.kind === 'moto') && absSp > 1.8 && !v.fallen) {
          knockDownTwoWheeler(v, rx, rz, absSp, fx, sound);
          hit = true;
          hitX = v.x; hitZ = v.z;
        } else {
          hit = true;
          if (sat.hitFront) hitFront = true;
          if (sat.hitRear) hitRear = true;
          if (sat.hitSide) hitSide = sat.hitSide;
          hitX = (rx + v.x) * 0.5;
          hitZ = (rz + v.z) * 0.5;
          if (v.kind === 'car') hardHit = true;

          var isBus = v.model === 'bus';
          var pushSelf = isBus ? 0.90 : 0.78;
          var pushOther = 1.0 - pushSelf;
          rx += sat.nx * sat.pen * pushSelf;
          rz += sat.nz * sat.pen * pushSelf;
          v.x -= sat.nx * sat.pen * pushOther;
          v.z -= sat.nz * sat.pen * pushOther;
          if (!v.parked) {
            var vgy = (lastWorld && lastWorld.groundY) ? lastWorld.groundY(v.x, v.z) : v.g.position.y;
            v.g.position.set(v.x, vgy, v.z);
          }
          if (absSp > 3.2) {
            v.curSpeed = 0;
            // Apply real damage to struck NPC car too (broken lights, dents, smoke)!
            if (v.kind === 'car') {
              var npcDmg = Math.min(34, (absSp - 2.0) * 2.2);
              applyCarDamage(v, npcDmg, !sat.hitRear, sat.hitRear, sat.hitSide, fx, sound, null);
            }
          }
        }
      }

      // Check NPC knockdowns using accurate vehicle OBB footprint!
      for (var j = 0; j < peds.length; j++) {
        var pd = peds[j];
        if (pd.fallen || pd.carried) continue;
        var pRes = collideCircleOBB(pd.x, pd.z, pd.radius + 0.05, rx, rz, aYaw, aHW, aHL);
        if (!pRes) continue;
        var dxP = pd.x - rx, dzP = pd.z - rz;
        var dP = Math.hypot(dxP, dzP) || 0.01;
        var px = dxP / dP, pz = dzP / dP;
        if (absSp > 1.6) {
          knockDownPed(pd, px * Math.max(4.0, absSp * 0.72), pz * Math.max(4.0, absSp * 0.72), fx, sound);
          addCrime(1);
        } else {
          pd.x = pRes.x;
          pd.z = pRes.z;
        }
      }
      _vehColRes.x = rx;
      _vehColRes.z = rz;
      _vehColRes.hit = hit;
      _vehColRes.hardHit = hardHit;
      _vehColRes.hitFront = hitFront;
      _vehColRes.hitRear = hitRear;
      _vehColRes.hitSide = hitSide;
      _vehColRes.hitX = hitX;
      _vehColRes.hitZ = hitZ;
      return _vehColRes;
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
      if (v.routine) {
        if (v.routine.npc && v.routine.npc.g) v.routine.npc.g.visible = false;
        v.routine = null;
      }
      if (v.busRoute) v.busRoute = null;
      if (v.riderGroup) v.riderGroup.visible = false;
      if (v.isPolice) addCrime(2);
      else addCrime(1);
      return v;
    }

    function releaseVehicle(v) {
      if (!v) return;
      v.playerDriven = false;
      v.parked = true;
      v.curSpeed = 0;
    }

    // === 5. On-Foot Interaction Helpers (Punch, Push, Pick Up & Carry NPCs) ===
    function findNearestPed(x, z, maxR) {
      var best = null, bestD = maxR || 2.3;
      for (var i = 0; i < peds.length; i++) {
        var pd = peds[i];
        if (pd.carried) continue;
        var d = Math.hypot(pd.x - x, pd.z - z);
        if (d < bestD) { bestD = d; best = pd; }
      }
      return best;
    }

    function punchNearest(x, z, yaw, fx, sound) {
      var fxD = -Math.sin(yaw), fzD = -Math.cos(yaw);
      var hitPed = null, bestD = 2.35;
      for (var i = 0; i < peds.length; i++) {
        var pd = peds[i];
        if (pd.carried) continue;
        var dx = pd.x - x, dz = pd.z - z;
        var d = Math.hypot(dx, dz);
        if (d > bestD) continue;
        var dot = d > 0.05 ? (dx * fxD + dz * fzD) / d : 1;
        if (dot > 0.15) { bestD = d; hitPed = pd; }
      }
      if (!hitPed) {
        // Also allow punching dismounted police officers!
        for (var ci = 0; ci < policeOfficers.length; ci++) {
          var cp = policeOfficers[ci];
          if (cp.fallen) continue;
          var cdx = cp.x - x, cdz = cp.z - z;
          var cd = Math.hypot(cdx, cdz);
          if (cd > 2.4) continue;
          var cdot = cd > 0.05 ? (cdx * fxD + cdz * fzD) / cd : 1;
          if (cdot > 0.15) {
            cp.hp -= 38;
            cp.vx = fxD * 5.0; cp.vz = fzD * 5.0;
            if (fx) fx.emitImpact(cp.x, 1.1, cp.z, 0xdc2626, 4);
            if (sound && sound.playPunch) sound.playPunch();
            if (cp.hp <= 0) { cp.fallen = true; cp.fallTimer = 10.0; }
            addCrime(2);
            return true;
          }
        }
        return false;
      }
      knockDownPed(hitPed, fxD * 5.2, fzD * 5.2, fx, sound);
      if (sound && sound.playPunch) sound.playPunch();
      addCrime(1);
      return true;
    }

    function pushNearest(x, z, yaw, fx, sound) {
      var fxD = -Math.sin(yaw), fzD = -Math.cos(yaw);
      var pd = findNearestPed(x + fxD * 0.7, z + fzD * 0.7, 2.2);
      if (!pd) {
        for (var pci = 0; pci < policeOfficers.length; pci++) {
          var pcp = policeOfficers[pci];
          if (pcp.fallen) continue;
          if (Math.hypot(pcp.x - (x + fxD * 0.7), pcp.z - (z + fzD * 0.7)) < 2.2) {
            pcp.fallen = true; pcp.fallTimer = 6.0;
            pcp.vx = fxD * 8.0; pcp.vz = fzD * 8.0;
            if (fx) fx.emitDustBurst(pcp.x, 0.2, pcp.z, 5);
            if (sound && sound.playPedHit) sound.playPedHit();
            addCrime(2);
            return true;
          }
        }
        return false;
      }
      pd.fallen = true;
      pd.fallTimer = 4.5;
      pd.vx = fxD * 8.4;
      pd.vz = fzD * 8.4;
      if (fx) fx.emitDustBurst(pd.x, 0.2, pd.z, 5);
      if (sound && sound.playPedHit) sound.playPedHit();
      addCrime(1);
      return true;
    }

    function pickupNearestPed(x, z) {
      var pd = findNearestPed(x, z, 2.4);
      if (!pd) return null;
      pd.carried = true;
      pd.fallen = false;
      pd.g.visible = false;
      return {
        pd: pd,
        isChild: !!pd.isChild,
        skinHex: pd.skinHex,
        shirtHex: pd.shirtHex,
        pantsHex: pd.pantsHex,
        hairHex: pd.hairHex,
      };
    }

    function dropCarriedPed(x, z, yaw, data) {
      if (!data || !data.pd) return;
      var pd = data.pd;
      var fxD = -Math.sin(yaw), fzD = -Math.cos(yaw);
      pd.x = x + fxD * 1.15;
      pd.z = z + fzD * 1.15;
      pd.yaw = yaw;
      pd.carried = false;
      pd.fallen = false;
      pd.fallAngle = 0;
      pd.vx = 0; pd.vz = 0;
      pd.rig.rotation.x = 0;
      pd.rig.position.y = 0;
      pd.g.visible = true;
    }

    // Universal Weapon Raycast/Ballistics — hits Police, Pedestrians, Beach NPCs, Attendants, Cars, Uno & World Objects!
    function shootFromPlayer(origin, dirX, dirZ, weaponDef, fx, sound, world, uno) {
      var len = Math.hypot(dirX, dirZ) || 1;
      var ux = dirX / len, uz = dirZ / len;
      var pellets = weaponDef.pellets || 1;
      var spread = weaponDef.spread || 0.04;
      var range = weaponDef.range || 34;
      var dmgPerPellet = weaponDef.damage || 35;
      var anyHit = false;
      var hitCop = false;
      var hitInnocent = false;

      for (var p = 0; p < pellets; p++) {
        var ang = (Math.random() - 0.5) * spread * 2;
        var ca = Math.cos(ang), sa = Math.sin(ang);
        var rx = ux * ca - uz * sa;
        var rz = ux * sa + uz * ca;

        var bestT = range;
        var bestType = null;
        var bestObj = null;

        // 1) Check uniformed police officers
        for (var ci = 0; ci < policeOfficers.length; ci++) {
          var cp = policeOfficers[ci];
          if (cp.fallen) continue;
          var dx = cp.x - origin.x, dz = cp.z - origin.z;
          var proj = dx * rx + dz * rz;
          if (proj < 0.2 || proj > bestT) continue;
          var perp = Math.abs(dx * rz - dz * rx);
          if (perp < 0.62) { bestT = proj; bestType = "cop"; bestObj = cp; }
        }
        // 2) Check pedestrians & family NPCs
        for (var i = 0; i < peds.length; i++) {
          var pd = peds[i];
          if (pd.carried || pd.fallen) continue;
          var dx2 = pd.x - origin.x, dz2 = pd.z - origin.z;
          var proj2 = dx2 * rx + dz2 * rz;
          if (proj2 < 0.2 || proj2 > bestT) continue;
          var perp2 = Math.abs(dx2 * rz - dz2 * rx);
          if (perp2 < 0.60) { bestT = proj2; bestType = "ped"; bestObj = pd; }
        }
        // 3) Check beach NPCs (sunbathers, swimmers, kids)
        for (var bi = 0; bi < beachNpcs.length; bi++) {
          var bn = beachNpcs[bi];
          if (bn.fallen) continue;
          var bx = bn.role === "bikiniSun" ? bn.homeX : bn.x;
          var bz = bn.role === "bikiniSun" ? bn.homeZ : bn.z;
          var dx3 = bx - origin.x, dz3 = bz - origin.z;
          var proj3 = dx3 * rx + dz3 * rz;
          if (proj3 < 0.2 || proj3 > bestT) continue;
          var perp3 = Math.abs(dx3 * rz - dz3 * rx);
          if (perp3 < 0.65) { bestT = proj3; bestType = "beach"; bestObj = bn; }
        }
        // 4) Check gas station attendants
        var attIds = Object.keys(attendants);
        for (var ai = 0; ai < attIds.length; ai++) {
          var at = attendants[attIds[ai]];
          if (at.fallen) continue;
          var dx4 = at.x - origin.x, dz4 = at.z - origin.z;
          var proj4 = dx4 * rx + dz4 * rz;
          if (proj4 < 0.2 || proj4 > bestT) continue;
          var perp4 = Math.abs(dx4 * rz - dz4 * rx);
          if (perp4 < 0.62) { bestT = proj4; bestType = "att"; bestObj = at; }
        }
        // 5) Check vehicles (cars, police cars, buses, sound cars)
        for (var vi = 0; vi < vehicles.length; vi++) {
          var vv = vehicles[vi];
          if (vv.playerDriven) continue;
          var dx5 = vv.x - origin.x, dz5 = vv.z - origin.z;
          var proj5 = dx5 * rx + dz5 * rz;
          if (proj5 < 0.4 || proj5 > bestT) continue;
          var perp5 = Math.abs(dx5 * rz - dz5 * rx);
          if (perp5 < (vv.radius || 1.35)) { bestT = proj5; bestType = "veh"; bestObj = vv; }
        }
        // 6) Check player's own Fiat Uno-S
        if (uno && uno.state) {
          var us = uno.state;
          var dxU = us.x - origin.x, dzU = us.z - origin.z;
          var projU = dxU * rx + dzU * rz;
          if (projU > 0.4 && projU < bestT && Math.abs(dxU * rz - dzU * rx) < 1.35) {
            bestT = projU; bestType = "uno"; bestObj = us;
          }
        }
        // 7) Check world objects (trees, street lamps, walls!)
        var propHit = (world && world.shootProp) ? world.shootProp(origin.x, origin.z, rx, rz, bestT, fx, sound) : null;
        if (propHit && propHit.hit && propHit.dist < bestT) {
          bestT = propHit.dist;
          bestType = "prop";
          bestObj = propHit;
          anyHit = true;
        }

        var endX = origin.x + rx * bestT;
        var endY = origin.y - 0.04 + (Math.random() - 0.5) * 0.14;
        var endZ = origin.z + rz * bestT;
        if (fx && fx.spawnTracer) fx.spawnTracer(origin.x, origin.y, origin.z, endX, endY, endZ, 0xfff099);

        var gyE = (world && world.groundY) ? world.groundY(endX, endZ) : 0;
        if (bestType === "cop") {
          anyHit = true; hitCop = true;
          bestObj.hp -= dmgPerPellet;
          if (fx && fx.spawnBloodSpurt) fx.spawnBloodSpurt(endX, 1.15, endZ, rx, rz, 8);
          if (fx && fx.spawnBloodPool) fx.spawnBloodPool(bestObj.x, gyE, bestObj.z, bestObj.hp <= 0 ? 1.25 : 0.65);
          if (sound && sound.playPedHit) sound.playPedHit();
          if (bestObj.hp <= 0) {
            bestObj.fallen = true; bestObj.fallTimer = 12.0;
            bestObj.vx = rx * 5.2; bestObj.vz = rz * 5.2;
          }
        } else if (bestType === "ped") {
          anyHit = true; hitInnocent = true;
          bestObj.hp = (bestObj.hp !== undefined ? bestObj.hp : 60) - dmgPerPellet;
          if (fx && fx.spawnBloodSpurt) fx.spawnBloodSpurt(endX, 1.10, endZ, rx, rz, 8);
          if (fx && fx.spawnBloodPool) fx.spawnBloodPool(bestObj.x, gyE, bestObj.z, bestObj.hp <= 0 ? 1.25 : 0.65);
          if (bestObj.hp <= 0) knockDownPed(bestObj, rx * 6.0, rz * 6.0, fx, sound);
          else if (sound && sound.playPedHit) sound.playPedHit();
        } else if (bestType === "beach") {
          anyHit = true; hitInnocent = true;
          bestObj.hp = (bestObj.hp !== undefined ? bestObj.hp : 55) - dmgPerPellet;
          if (fx && fx.spawnBloodSpurt) fx.spawnBloodSpurt(endX, 0.9, endZ, rx, rz, 7);
          if (fx && fx.spawnBloodPool) fx.spawnBloodPool(endX, gyE, endZ, 1.0);
          if (bestObj.hp <= 0) { bestObj.fallen = true; bestObj.fallTimer = 11.0; }
          if (sound && sound.playPedHit) sound.playPedHit();
        } else if (bestType === "att") {
          anyHit = true; hitInnocent = true;
          bestObj.hp = (bestObj.hp !== undefined ? bestObj.hp : 65) - dmgPerPellet;
          if (fx && fx.spawnBloodSpurt) fx.spawnBloodSpurt(endX, 1.1, endZ, rx, rz, 7);
          if (fx && fx.spawnBloodPool) fx.spawnBloodPool(bestObj.x, gyE, bestObj.z, 0.95);
          if (bestObj.hp <= 0) { bestObj.fallen = true; bestObj.fallTimer = 11.0; }
          if (sound && sound.playPedHit) sound.playPedHit();
        } else if (bestType === "veh") {
          anyHit = true;
          if (bestObj.isPolice) hitCop = true;
          else hitInnocent = true;
          if (fx && fx.spawnSparks) fx.spawnSparks(endX, 0.9, endZ, -rx, -rz, 9);
          if (bestObj.kind === "car") {
            applyCarDamage(bestObj, Math.round(dmgPerPellet * 0.48), false, false, 0, fx, sound, null);
          }
        } else if (bestType === "uno") {
          anyHit = true;
          bestObj.damage = Math.min(100, (bestObj.damage || 0) + Math.round(dmgPerPellet * 0.45));
          if (fx && fx.spawnSparks) fx.spawnSparks(endX, 0.9, endZ, -rx, -rz, 9);
          if (bestObj.damage >= 70 && !bestObj.onFire) {
            bestObj.onFire = true;
            bestObj.fireTimer = 12.0;
          }
        }
      }

      if (hitCop) addCrime(2);
      else if (hitInnocent) addCrime(1);
      else addCrime(1);

      return { hit: anyHit, hitCop: hitCop, hitInnocent: hitInnocent };
    }

        return {
      update: update,
      collideAll: collideAll,
      getSupportY: getSupportY,
      collideVehicles: collideVehicles,
      findNearestRideable: findNearestRideable,
      hijackVehicle: hijackVehicle,
      releaseVehicle: releaseVehicle,
      requestAttendantService: requestAttendantService,
      findNearestPed: findNearestPed,
      punchNearest: punchNearest,
      pushNearest: pushNearest,
      pickupNearestPed: pickupNearestPed,
      dropCarriedPed: dropCarriedPed,
      applyCarDamage: applyCarDamage,
      syncCarDamageVisuals: syncCarDamageVisuals,
      repairCar: repairCar,
      addCrime: addCrime,
      getWantedLevel: function () { return wantedLevel; },
      clearWanted: function () { wantedLevel = 0; wantedCoolTimer = 0; },
      setOnPoliceCatch: function (cb) { onPoliceCatch = cb; },
      setOnPlayerShot: function (cb) { onPlayerShot = cb; },
      setPlayerDead: function (dead) { playerIsDead = !!dead; },
      shootFromPlayer: shootFromPlayer,
      resetPolice: resetPolice,
      getPoliceOfficers: function () { return policeOfficers; },
      getSoundCars: function () { return soundCars; },
      triggerCashierWave: triggerCashierWave,
      getDoorActors: function () {
        _doorActorsBuf.length = 0;
        for (var i = 0; i < shoppers.length; i++) _doorActorsBuf.push(shoppers[i]);
        for (var j = 0; j < peds.length; j++) {
          if (peds[j] && peds[j].home) _doorActorsBuf.push(peds[j]);
        }
        return _doorActorsBuf;
      },
      setMusicBeat: function (level, active) { musicBeat = Math.max(0, Math.min(1, level || 0)); musicActive = !!active; },
      getVehicles: function () { return vehicles; },
      getCounts: function () { return { vehicles: vehicles.length, peds: peds.length, beach: beachNpcs.length, attendants: Object.keys(attendants).length }; },
    };
  }

  window.createTrafficSystem = createTrafficSystem;
})();
