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
    var sirenPhase = 0;
    var onPoliceCatch = null;

    var darkMat = new THREE.MeshStandardMaterial({ color: 0x191b1e, roughness: 0.90 });
    var tireMat = new THREE.MeshStandardMaterial({ color: 0x151618, roughness: 0.94 });
    var glassMat = new THREE.MeshPhysicalMaterial({ color: 0x14222f, roughness: 0.08, metalness: 0.45, clearcoat: 1.0, transparent: true, opacity: 0.88 });
    var chromeMat = new THREE.MeshStandardMaterial({ color: 0xd0d6de, roughness: 0.22, metalness: 0.88 });
    var headMat = new THREE.MeshBasicMaterial({ color: 0xfff0c4 });
    var tailMat = new THREE.MeshBasicMaterial({ color: 0xdc2626 });
    var brokenLampMat = new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.9 });
    var plateMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 });
    var crackMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
    var bedMat = new THREE.MeshStandardMaterial({ color: 0x202328, roughness: 0.92 });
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
      t.rotation.z = Math.PI / 2; t.castShadow = true; wg.add(t);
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

      var paintMat = new THREE.MeshPhysicalMaterial({
        color: isPolice ? 0x0f1f3d : color,
        metalness: isPolice ? 0.45 : 0.52,
        roughness: 0.24,
        clearcoat: 0.88,
        clearcoatRoughness: 0.12,
      });

      var shell = new THREE.Mesh(geo, paintMat);
      shell.castShadow = true; shell.receiveShadow = true;
      bodyGrp.add(shell);

      // Police two-tone white doors & roof panel
      if (isPolice) {
        var wPaint = new THREE.MeshPhysicalMaterial({ color: 0xf1f5f9, roughness: 0.26, clearcoat: 0.8 });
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
      t.rotation.z = Math.PI / 2; t.castShadow = true;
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

      var paintMat = new THREE.MeshPhysicalMaterial({
        color: color || 0xf5f5f4, roughness: 0.28, metalness: 0.22, clearcoat: 0.75,
      });
      var stripeMat = new THREE.MeshStandardMaterial({
        color: pick([0x0284c7, 0x15803d, 0xd97706, 0xb91c1c]), roughness: 0.35,
      });
      var shell = new THREE.Mesh(busGeo, paintMat);
      shell.castShadow = true; shell.receiveShadow = true;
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

      var paintMat = new THREE.MeshPhysicalMaterial({
        color: color || pick([0x15803d, 0xb91c1c, 0xd97706]), roughness: 0.34, metalness: 0.32, clearcoat: 0.65,
      });
      var rimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.42, metalness: 0.25 });

      // Sculpted rounded engine hood & heavy chassis spine
      var hood = new THREE.Mesh(tractorHoodGeo, paintMat);
      hood.castShadow = true; hood.receiveShadow = true; bodyGrp.add(hood);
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

      var paintMat = new THREE.MeshPhysicalMaterial({
        color: color || pick([0x0284c7, 0xd97706, 0x16a34a, 0xdc2626]), roughness: 0.28, metalness: 0.35, clearcoat: 0.8,
      });
      var canvasMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.86 });

      // Curved front fairing cowl + wide rear sculpted passenger/cargo tub
      var cowl = new THREE.Mesh(trikeCowlGeo, paintMat);
      cowl.castShadow = true; bodyGrp.add(cowl);
      var tub = new THREE.Mesh(trikeTubGeo, paintMat);
      tub.castShadow = true; bodyGrp.add(tub);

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
      if (!v.engineBroken && v.damage >= 90) {
        v.engineBroken = true;
        v.curSpeed = 0;
        if (notifyFn) notifyFn('Motor quebrou! Repare na Oficina, Garagem ou Mercado.');
      }
      syncCarDamageVisuals(v);
      void fx; void sound;
    }

    function syncCarDamageVisuals(v) {
      if (!v || v.kind !== 'car') return;
      if (v.crackMesh) v.crackMesh.visible = (v.damage || 0) >= 38;
      if (v.hlMatL) v.hlMatL.color.setHex(v.hlBrokenL ? 0x1e2024 : 0xfff0c4);
      if (v.hlMatR) v.hlMatR.color.setHex(v.hlBrokenR ? 0x1e2024 : 0xfff0c4);
      if (v.tlMat) v.tlMat.color.setHex(v.tlBroken ? 0x261010 : 0xdc2626);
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
      v._sideDmgL = 0; v._sideDmgR = 0;
      v.oil = Math.max(v.oil || 0, 95);
      v.water = Math.max(v.water || 0, 95);
      v.psi = v.maxPsi || 30;
      syncCarDamageVisuals(v);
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

      var skinHex = pick(skinPalette);
      var shirtHex = pick(isChild ? [0xef4444, 0xf59e0b, 0x3b82f6, 0x22c55e, 0xec4899] : shirtPalette);
      var pantsHex = pick(pantsPalette);
      var hairHex = pick([0x1c1512, 0x3d281a, 0x5c3e26, 0x0f0e0d]);
      var skin = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.68 });
      var shirt = new THREE.MeshStandardMaterial({ color: shirtHex, roughness: 0.85 });
      var pants = new THREE.MeshStandardMaterial({ color: pantsHex, roughness: 0.9 });
      var hair = new THREE.MeshStandardMaterial({ color: hairHex, roughness: 0.92 });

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
      return {
        g: g, rig: rig, arms: arms, legs: legs, isChild: isChild, radius: isChild ? 0.30 : 0.38,
        skinHex: skinHex, shirtHex: shirtHex, pantsHex: pantsHex, hairHex: hairHex,
      };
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
        bestX = tx; bestZ = tz; bestAxis = axis; bestDir = dir; bestYaw = ty;
        if (Math.hypot(tx - refX, tz - refZ) >= minSafe) break;
      }

      v.x = bestX; v.z = bestZ; v.axis = bestAxis; v.dir = bestDir; v.yaw = bestYaw;
      v.curSpeed = v.baseSpeed;
    }

    function spawnVehicles() {
      var specs = [
        { kind: 'car', model: 'police', speed: 9.8 },
        { kind: 'car', model: 'police', speed: 10.4 },
        { kind: 'car', model: 'uno', color: 0x5E1418, speed: 8.6 },
        { kind: 'car', model: 'uno', color: 0xe2e6ec, speed: 9.2 },
        { kind: 'car', model: 'uno', color: 0x475569, speed: 8.1 },
        { kind: 'car', model: 'bus', color: 0xf1f5f9, speed: 7.4 },
        { kind: 'car', model: 'bus', color: 0xfef3c7, speed: 7.0 },
        { kind: 'car', model: 'tractor', color: 0x15803d, speed: 5.2 },
        { kind: 'car', model: 'tractor', color: 0xb91c1c, speed: 5.5 },
        { kind: 'car', model: 'trike', color: 0x0284c7, speed: 7.8 },
        { kind: 'car', model: 'trike', color: 0xd97706, speed: 8.2 },
        { kind: 'car', speed: 8.5, pickup: false },
        { kind: 'car', speed: 9.8, pickup: true },
        { kind: 'car', speed: 7.8, pickup: false },
        { kind: 'car', speed: 10.4, pickup: false },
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
    function syncFamilies(homes, focusX, focusZ) {
      if (!homes || !homes.length) return;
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
      return {
        g: g, rig: rig, arms: arms, legs: legs,
        role: role, isChild: isChild,
        homeX: x, homeZ: z, x: x, z: z,
        phase: Math.random() * 6.28,
        dir: Math.random() < 0.5 ? 1 : -1,
        radius: isSwim ? 0.45 : 0.35,
      };
    }

    function spawnBeachCrowd() {
      // Main City East Beach (x=108..126 sand, 128..140 shallow surf) & City 2 West Beach (x=214..232 sand, 200..212 surf)
      var specs = [
        // Main City East Beach — South of bridge (z > 14) & North of bridge (z < -12)
        ['bikiniSun', 114, 24], ['bikiniSun', 116, -24], ['bikiniSun', 118, 42],
        ['bikiniSwim', 132, 20], ['bikiniSwim', 135, 34], ['bikiniSwim', 133, -22], ['bikiniSwim', 136, -38],
        ['kidPlay', 120, 18], ['kidPlay', 123, 29], ['kidPlay', 121, -28],
        // Second City (Praia Nova) West Beach
        ['bikiniSun', 222, 24], ['bikiniSun', 220, -26],
        ['bikiniSwim', 206, 22], ['bikiniSwim', 204, -22],
        ['kidPlay', 216, 18], ['kidPlay', 215, -30],
      ];
      for (var i = 0; i < specs.length; i++) {
        beachNpcs.push(makeBeachNpc(specs[i][0], specs[i][1], specs[i][2]));
      }
    }

    spawnVehicles();
    spawnPeds();
    spawnBeachCrowd();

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
      if (world && world.getHomes) syncFamilies(world.getHomes(), focusX, focusZ);
      var hour = (world && world.getTimeHours) ? world.getTimeHours() : 9.0;
      sirenPhase += dt * 11.0;
      if (policeCatchCd > 0) policeCatchCd -= dt;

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

      var closestPoliceD = 999;
      for (var i = 0; i < vehicles.length; i++) {
        var v = vehicles[i];
        if (v.playerDriven) continue;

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
        if (v.isPolice && wantedLevel > 0 && !v.fallen) {
          var pdx = playerPos.x - v.x, pdz = playerPos.z - v.z;
          var pdist = Math.hypot(pdx, pdz) || 1;
          var wantYaw = Math.atan2(-pdx, -pdz);
          var yDiff = ((wantYaw - v.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
          if (yDiff < -Math.PI) yDiff += Math.PI * 2;
          v.yaw += yDiff * Math.min(1, dt * 3.4);
          var chaseSp = pdist > 14 ? (11.5 + wantedLevel * 1.4) : pdist > 5.0 ? 7.8 : 0;
          v.curSpeed += (chaseSp - v.curSpeed) * Math.min(1, dt * 3.2);
          var pnx = v.x - Math.sin(v.yaw) * v.curSpeed * dt;
          var pnz = v.z - Math.cos(v.yaw) * v.curSpeed * dt;
          var pcol = world.collide(pnx, pnz, 1.05);
          v.x = pcol.x; v.z = pcol.z;
          v.wheelAng -= (v.curSpeed / 0.30) * dt;
          for (var pw = 0; pw < v.wheels.length; pw++) v.wheels[pw].rotation.x = v.wheelAng;
          v.g.position.set(v.x, world.groundY(v.x, v.z), v.z);
          v.g.rotation.y = v.yaw;
          // Catch player if stopped right beside patrol car!
          if (pdist < 5.0 && Math.abs(focusSpeed || 0) < 4.5 && policeCatchCd <= 0) {
            policeCatchCd = 4.0;
            wantedLevel = 0;
            wantedCoolTimer = 0;
            if (onPoliceCatch) onPoliceCatch(40);
          }
          continue;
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
          // Allow cruising straight over the Coastal Bridge (z ≈ 2); turn around cleanly at other shorelines!
          var onBridgeLane = v.axis === 'x' && Math.abs(v.z - 2) < 6.5;
          var hitEdge = false;
          if (!onBridgeLane) {
            if (v.axis === 'x') {
              if (v.x < -82 && v.dir < 0) hitEdge = true;
              else if (v.x > 102 && v.x < 170 && v.dir > 0) hitEdge = true;
              else if (v.x < 238 && v.x >= 170 && v.dir < 0) hitEdge = true;
              else if (v.x > 294 && v.dir > 0) hitEdge = true;
            } else {
              if (v.z < -88 && v.dir < 0) hitEdge = true;
              else if (v.z > 92 && v.dir > 0) hitEdge = true;
            }
          } else {
            if (v.x < -82 && v.dir < 0) hitEdge = true;
            else if (v.x > 294 && v.dir > 0) hitEdge = true;
          }
          if (hitEdge) {
            v.dir *= -1;
            v.yaw = v.axis === 'x' ? (v.dir > 0 ? -Math.PI / 2 : Math.PI / 2) : (v.dir > 0 ? Math.PI : 0);
            if (v.axis === 'x') v.z += (v.dir > 0 ? 6.8 : -6.8);
          }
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
            // Night: resting quietly on the front porch
            rtx = hm.porchX + (pd.role === 'parentA' ? -0.7 : pd.role === 'parentB' ? 0.7 : 0);
            rtz = hm.porchZ + (pd.role === 'child' ? 0.6 : 0);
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
      }
      // Animate beach swimmers bobbing in waves, sunbathers & playing kids!
      for (var bi = 0; bi < beachNpcs.length; bi++) {
        var bn = beachNpcs[bi];
        bn.phase += dt * (bn.role === 'kidPlay' ? 6.5 : bn.role === 'bikiniSwim' ? 3.0 : 1.3);
        if (bn.role === 'bikiniSwim') {
          var bob = Math.sin(bn.phase) * 0.14;
          bn.x = bn.homeX + Math.sin(bn.phase * 0.35) * 1.1;
          bn.z = bn.homeZ + Math.cos(bn.phase * 0.28) * 1.8;
          bn.g.position.set(bn.x, -0.96 + bob, bn.z);
          bn.arms[0].rotation.x = 0.8 + Math.sin(bn.phase * 1.6) * 0.7;
          bn.arms[1].rotation.x = 0.8 - Math.sin(bn.phase * 1.6) * 0.7;
          bn.g.rotation.y = Math.sin(bn.phase * 0.22) * 0.6;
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
        } else {
          // Sunbather resting peacefully on beach towel
          var gyS = world.groundY(bn.homeX, bn.homeZ);
          bn.g.position.set(bn.homeX, gyS, bn.homeZ);
          bn.g.rotation.y = bn.homeX < 160 ? -Math.PI / 2 : Math.PI / 2;
        }
      }

      // Emit dark damage smoke from ANY heavily damaged car (NPC or parked!)
      for (var smi = 0; smi < vehicles.length; smi++) {
        var sv = vehicles[smi];
        if (sv.kind === 'car' && !sv.playerDriven && ((sv.damage || 0) >= 42 || sv.oilLeak || sv.waterLeak)) {
          sv._smokeTick = (sv._smokeTick || 0) - dt;
          if (fx && sv._smokeTick <= 0) {
            sv._smokeTick = 0.24;
            var hwx = sv.x - Math.sin(sv.yaw) * 1.35;
            var hwz = sv.z - Math.cos(sv.yaw) * 1.35;
            fx.spawnSmoke(hwx, world.groundY(sv.x, sv.z) + 0.95, hwz, 0, 1.3, 0, sv.oilLeak ? 0x262626 : 0xd1d5db, 0.22, 0.85, 0.42, 0.72);
          }
        }
      }

      void fx; void sound;
    }

    function vehExtents(kindOrModel) {
      if (kindOrModel === 'bike') return { hw: 0.25, hl: 0.78 };
      if (kindOrModel === 'moto') return { hw: 0.34, hl: 0.94 };
      if (kindOrModel === 'bus') return { hw: 1.18, hl: 3.74 };
      if (kindOrModel === 'tractor') return { hw: 0.92, hl: 1.56 };
      if (kindOrModel === 'trike') return { hw: 0.64, hl: 1.32 };
      return { hw: 0.81, hl: 1.78 };
    }

    // Exact 2D Separating Axis Theorem (SAT) collision between two oriented vehicle rectangles
    function satOBB(ax, az, aYaw, aHW, aHL, bx, bz, bYaw, bHW, bHL) {
      var ca = Math.cos(aYaw), sa = Math.sin(aYaw);
      var cb = Math.cos(bYaw), sb = Math.sin(bYaw);
      // Right axis u = (cos, -sin), longitudinal axis w = (sin, cos)
      var aUx = ca, aUz = -sa, aWx = sa, aWz = ca;
      var bUx = cb, bUz = -sb, bWx = sb, bWz = cb;
      var dx = ax - bx, dz = az - bz;

      var minPen = 1e9, nx = 0, nz = 0;
      var axes = [
        [aUx, aUz],
        [aWx, aWz],
        [bUx, bUz],
        [bWx, bWz],
      ];
      for (var i = 0; i < 4; i++) {
        var ux = axes[i][0], uz = axes[i][1];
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
      return {
        pen: minPen,
        nx: nx,
        nz: nz,
        hitFront: localW < -aHL * 0.45,
        hitRear: localW > aHL * 0.45,
        hitSide: Math.abs(localU) > aHW * 0.55 ? (localU < 0 ? -1 : 1) : 0,
      };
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
      return { x: bx + lx * c + lz * s, z: bz - lx * s + lz * c };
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
      return { x: rx, z: rz, hit: hit };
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

          rx += sat.nx * sat.pen * 0.80;
          rz += sat.nz * sat.pen * 0.80;
          v.x -= sat.nx * sat.pen * 0.20;
          v.z -= sat.nz * sat.pen * 0.20;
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
      return { x: rx, z: rz, hit: hit, hardHit: hardHit, hitFront: hitFront, hitRear: hitRear, hitSide: hitSide, hitX: hitX, hitZ: hitZ };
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
      if (!hitPed) return false;
      knockDownPed(hitPed, fxD * 5.2, fzD * 5.2, fx, sound);
      if (sound && sound.playPunch) sound.playPunch();
      addCrime(1);
      return true;
    }

    function pushNearest(x, z, yaw, fx, sound) {
      var fxD = -Math.sin(yaw), fzD = -Math.cos(yaw);
      var pd = findNearestPed(x + fxD * 0.7, z + fzD * 0.7, 2.2);
      if (!pd) return false;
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
      getVehicles: function () { return vehicles; },
      getCounts: function () { return { vehicles: vehicles.length, peds: peds.length, beach: beachNpcs.length, attendants: Object.keys(attendants).length }; },
    };
  }

  window.createTrafficSystem = createTrafficSystem;
})();
