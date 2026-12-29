// Precision Boxy Fiat Uno-S — Metallic Burgundy (#5E1418), Matte Black Bumpers, Plate "ICZ-7607"
// Real hinged 3D driver door (opens smoothly when entering/exiting!), cabin dome light,
// solid OBB collision against walking mechanic, and GLTFLoader support for real fiat_uno_2001.glb.
(function () {
  'use strict';

  function addBox(w, h, d, mat, x, y, z, parent, cast) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (cast !== false) { m.castShadow = true; m.receiveShadow = true; }
    parent.add(m);
    return m;
  }

  function createUnoS(scene, tex, startX, startZ, startYaw) {
    var root = new THREE.Group();
    root.position.set(startX || 0, 0, startZ || 0);
    root.rotation.y = startYaw || 0;

    // Dark soft radial contact shadow beneath the car
    var ao = new THREE.Mesh(
      new THREE.PlaneGeometry(2.35, 4.45),
      new THREE.MeshBasicMaterial({
        map: tex.contactShadow,
        transparent: true,
        opacity: 0.86,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = 0.025;
    root.add(ao);

    // Suspension pivot (pitch/roll while driving + subtle dip when entering/exiting)
    var body = new THREE.Group();
    root.add(body);

    // Fallback procedural Fiat Uno-S group (visible immediately while .glb downloads, or if .glb fails!)
    var procGroup = new THREE.Group();
    body.add(procGroup);
    var wheelGroup = new THREE.Group();
    root.add(wheelGroup);
    var usingGlb = false;

    // === PBR Materials ===
    var paintMat = new THREE.MeshPhysicalMaterial({
      color: 0x5E1418,
      metalness: 0.65,
      roughness: 0.25,
      clearcoat: 0.9,
      clearcoatRoughness: 0.09,
      envMapIntensity: 1.25,
    });
    var bumperMat = new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.88, metalness: 0.04 });
    var darkBayMat = new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.90, metalness: 0.15 });
    var trimMat = new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.72, metalness: 0.22 });
    var doorCardMat = new THREE.MeshStandardMaterial({ color: 0x2d3036, roughness: 0.88, metalness: 0.05 });
    var chromeMat = new THREE.MeshStandardMaterial({ color: 0xd0d6dc, roughness: 0.18, metalness: 0.92 });
    var glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x141d24,
      metalness: 0.10,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.82,
      envMapIntensity: 1.65,
    });
    var tireMat = new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.92, metalness: 0.0 });
    var rimMat = new THREE.MeshStandardMaterial({ color: 0x2a2d32, roughness: 0.35, metalness: 0.78 });
    var headMat = new THREE.MeshStandardMaterial({
      color: 0xfff4dd, emissive: 0xffd996, emissiveIntensity: 0.25, roughness: 0.15,
    });
    var amberMat = new THREE.MeshStandardMaterial({ color: 0xd97706, emissive: 0xd97706, emissiveIntensity: 0.15, roughness: 0.25 });
    var tailRedMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, emissive: 0xdc2626, emissiveIntensity: 0.25, roughness: 0.22 });
    var revMat = new THREE.MeshStandardMaterial({ color: 0xd4d8dc, emissive: 0xffffff, emissiveIntensity: 0.0, roughness: 0.2 });

    // === 1. Lower Body Shell with Real Recessed Left Driver Doorway ===
    // Underbody chassis floor pan
    addBox(1.48, 0.10, 3.44, darkBayMat, 0, 0.28, 0, procGroup);
    // Right passenger side solid lower wall (+X)
    addBox(0.14, 0.50, 1.24, paintMat, 0.73, 0.57, -0.02, procGroup);
    // Left door sill (soleira) under doorway opening (-X)
    addBox(0.16, 0.10, 1.06, paintMat, -0.72, 0.36, -0.05, procGroup);
    // Left short jamb behind B-pillar (-X, z = 0.48..0.60)
    addBox(0.16, 0.50, 0.16, paintMat, -0.72, 0.57, 0.52, procGroup);
    // Cabin floor / center console interior visible when door opens
    addBox(1.34, 0.08, 1.24, darkBayMat, 0, 0.35, -0.02, procGroup, false);
    // Rear trunk / quarter section (solid rear wall at z = +1.78)
    addBox(1.60, 0.50, 1.18, paintMat, 0, 0.57, 1.19, procGroup);

    // Side body crease / rub strip / passenger handle / mirror
    addBox(0.03, 0.06, 1.72, bumperMat, 0.805, 0.50, 0.0, procGroup, false);
    addBox(0.03, 0.045, 0.13, bumperMat, 0.81, 0.72, 0.24, procGroup, false);
    addBox(0.16, 0.095, 0.10, bumperMat, 0.87, 0.89, -0.48, procGroup);
    addBox(0.015, 0.48, 0.016, trimMat, 0.802, 0.57, -0.58, procGroup, false);
    addBox(0.015, 0.48, 0.016, trimMat, 0.802, 0.57, 0.46, procGroup, false);
    // Left rear quarter rub strip (behind door)
    addBox(0.03, 0.06, 0.58, bumperMat, -0.805, 0.50, 0.80, procGroup, false);
    // Side amber fender blinkers
    for (var sx = -1; sx <= 1; sx += 2) {
      addBox(0.025, 0.04, 0.065, amberMat, sx * 0.805, 0.66, -1.52, procGroup, false);
    }

    // === 1B. Hinged 3D Driver Door (-X, pivots open outward around front A-pillar!) ===
    var driverDoorPivot = new THREE.Group();
    driverDoorPivot.position.set(-0.785, 0.57, -0.58);
    procGroup.add(driverDoorPivot);
    // Outer metallic burgundy skin (spans z = 0..1.04 inside pivot)
    addBox(0.055, 0.46, 1.04, paintMat, -0.008, 0.02, 0.52, driverDoorPivot);
    // Inner dark door card (clearly visible when swung open!)
    addBox(0.035, 0.43, 0.98, doorCardMat, 0.035, 0.01, 0.52, driverDoorPivot, false);
    // Matte-black rub strip & exterior door handle on door
    addBox(0.028, 0.06, 1.02, bumperMat, -0.036, -0.06, 0.52, driverDoorPivot, false);
    addBox(0.032, 0.045, 0.13, bumperMat, -0.042, 0.14, 0.82, driverDoorPivot, false);
    // Side mirror mounted on door corner (swings with the door!)
    addBox(0.16, 0.095, 0.10, bumperMat, -0.09, 0.32, 0.10, driverDoorPivot);
    // Door upper window frame & glass pane
    addBox(0.028, 0.05, 0.98, trimMat, 0.065, 0.78, 0.56, driverDoorPivot, false);
    addBox(0.028, 0.55, 0.055, trimMat, 0.04, 0.51, 1.02, driverDoorPivot, false);
    addBox(0.018, 0.48, 0.92, glassMat, 0.045, 0.50, 0.56, driverDoorPivot, false);

    // Warm interior cabin dome light (fades ON whenever the door opens — works on BOTH procedural & .glb!)
    var domeLight = new THREE.PointLight(0xffd796, 0, 4.5, 1.8);
    domeLight.position.set(-0.2, 1.24, 0.12);
    body.add(domeLight);

    // === 2. Hollow Front Engine Bay (Z=-1.78..-0.64) + Detailed Engine ===
    addBox(0.16, 0.48, 1.14, paintMat, -0.72, 0.58, -1.21, procGroup);
    addBox(0.16, 0.48, 1.14, paintMat, 0.72, 0.58, -1.21, procGroup);
    addBox(1.44, 0.44, 0.06, darkBayMat, 0, 0.56, -0.66, procGroup, false);
    addBox(1.44, 0.40, 0.06, darkBayMat, 0, 0.54, -1.73, procGroup, false);

    var bay = new THREE.Group();
    procGroup.add(bay);
    addBox(0.56, 0.24, 0.36, new THREE.MeshStandardMaterial({ color: 0x3b3e44, roughness: 0.72, metalness: 0.5 }), -0.04, 0.48, -1.16, bay, false);
    addBox(0.46, 0.09, 0.24, new THREE.MeshStandardMaterial({ color: 0x8d959e, roughness: 0.38, metalness: 0.78 }), -0.04, 0.63, -1.16, bay, false);
    var oilCap = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.035, 10), new THREE.MeshStandardMaterial({ color: 0xe6b414, roughness: 0.45 }));
    oilCap.position.set(0.08, 0.69, -1.12); bay.add(oilCap);
    var dip = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.14, 6), new THREE.MeshStandardMaterial({ color: 0xdc2626 }));
    dip.position.set(-0.22, 0.66, -1.04); bay.add(dip);
    var airBox = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.075, 16), new THREE.MeshStandardMaterial({ color: 0x202226, roughness: 0.65 }));
    airBox.position.set(-0.18, 0.68, -1.32); bay.add(airBox);
    addBox(0.24, 0.20, 0.18, bumperMat, 0.44, 0.50, -1.36, bay, false);
    addBox(0.045, 0.03, 0.045, new THREE.MeshStandardMaterial({ color: 0xdc2626 }), 0.38, 0.61, -1.34, bay, false);
    addBox(0.045, 0.03, 0.045, chromeMat, 0.50, 0.61, -1.34, bay, false);
    addBox(0.62, 0.28, 0.05, new THREE.MeshStandardMaterial({ color: 0x626b75, roughness: 0.55, metalness: 0.65 }), 0, 0.50, -1.62, bay, false);
    addBox(0.14, 0.16, 0.14, new THREE.MeshStandardMaterial({ color: 0xd8cdb2, roughness: 0.55 }), 0.44, 0.58, -0.96, bay, false);
    var radCap = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.03, 10), new THREE.MeshStandardMaterial({ color: 0x2563eb }));
    radCap.position.set(0.44, 0.675, -0.96); bay.add(radCap);
    var hose = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.44, 8), bumperMat);
    hose.rotation.x = Math.PI / 2; hose.position.set(-0.08, 0.60, -1.42); bay.add(hose);

    // === 3. Hinged Front Hood (Capô) ===
    var hoodPivot = new THREE.Group();
    hoodPivot.position.set(0, 0.825, -0.64);
    procGroup.add(hoodPivot);
    addBox(1.52, 0.045, 1.14, paintMat, 0, -0.015, -0.57, hoodPivot);
    addBox(0.42, 0.015, 0.08, bumperMat, 0, 0.01, -0.14, hoodPivot, false);

    // === 4. Cabin Greenhouse ===
    addBox(1.42, 0.055, 1.68, paintMat, 0, 1.40, 0.62, procGroup);
    for (var px = -1; px <= 1; px += 2) {
      var aPillar = addBox(0.08, 0.68, 0.08, paintMat, px * 0.68, 1.11, -0.42, procGroup);
      aPillar.rotation.x = -0.60;
      addBox(0.075, 0.59, 0.085, trimMat, px * 0.70, 1.11, 0.48, procGroup, false);
      var cPillar = addBox(0.095, 0.62, 0.28, paintMat, px * 0.68, 1.10, 1.49, procGroup);
      cPillar.rotation.x = 0.26;
      if (px === 1) {
        addBox(0.02, 0.50, 1.54, glassMat, px * 0.695, 1.11, 0.62, procGroup, false);
      } else {
        // Left rear quarter window only (driver door glass swings with door!)
        addBox(0.02, 0.50, 0.82, glassMat, -0.695, 1.11, 0.96, procGroup, false);
      }
    }

    var windshield = addBox(1.30, 0.66, 0.03, glassMat, 0, 1.11, -0.42, procGroup, false);
    windshield.rotation.x = -0.60;
    var fWiper = addBox(0.022, 0.018, 0.48, bumperMat, -0.10, 0.87, -0.62, procGroup, false);
    fWiper.rotation.y = 0.45; fWiper.rotation.x = 0.15;
    var rearGlass = addBox(1.28, 0.54, 0.03, glassMat, 0, 1.11, 1.57, procGroup, false);
    rearGlass.rotation.x = 0.26;
    var rWiper = addBox(0.32, 0.018, 0.02, bumperMat, -0.14, 0.94, 1.635, procGroup, false);
    rWiper.rotation.z = 0.18;

    // Interior seats, steering wheel & dashboard
    var intMat = new THREE.MeshStandardMaterial({ color: 0x25282c, roughness: 0.92 });
    addBox(1.24, 0.26, 0.30, intMat, 0, 0.78, -0.42, procGroup, false);
    var steerCol = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.02, 6, 14), trimMat);
    steerCol.position.set(-0.34, 0.88, -0.26);
    steerCol.rotation.x = -0.35;
    procGroup.add(steerCol);
    // Front seats (cushion + backrest)
    addBox(0.42, 0.12, 0.42, intMat, -0.34, 0.48, 0.08, procGroup, false);
    addBox(0.42, 0.44, 0.12, intMat, -0.34, 0.74, 0.26, procGroup, false);
    addBox(0.42, 0.12, 0.42, intMat, 0.34, 0.48, 0.08, procGroup, false);
    addBox(0.42, 0.44, 0.12, intMat, 0.34, 0.74, 0.26, procGroup, false);
    addBox(1.16, 0.34, 0.12, intMat, 0, 0.82, 0.96, procGroup, false);

    // === 5. Matte-Black Wrap-Around Bumpers ===
    addBox(1.64, 0.21, 0.14, bumperMat, 0, 0.38, 1.83, procGroup);
    addBox(1.64, 0.21, 0.14, bumperMat, 0, 0.38, -1.83, procGroup);
    for (var bx = -1; bx <= 1; bx += 2) {
      addBox(0.06, 0.18, 0.34, bumperMat, bx * 0.80, 0.38, 1.64, procGroup);
      addBox(0.06, 0.18, 0.34, bumperMat, bx * 0.80, 0.38, -1.64, procGroup);
    }
    var exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.22, 8), chromeMat);
    exhaust.rotation.x = Math.PI / 2; exhaust.position.set(-0.46, 0.24, 1.84); procGroup.add(exhaust);

    // === 6. Front Fascia & Plate ICZ-7607 ===
    addBox(0.66, 0.18, 0.04, bumperMat, 0, 0.61, -1.785, procGroup, false);
    for (var sl = -2; sl <= 2; sl++) {
      var slash = addBox(0.022, 0.15, 0.02, chromeMat, sl * 0.075, 0.61, -1.805, procGroup, false);
      slash.rotation.z = -0.32;
    }
    for (var hx = -1; hx <= 1; hx += 2) {
      addBox(0.30, 0.17, 0.04, headMat, hx * 0.50, 0.61, -1.79, procGroup, false);
      addBox(0.11, 0.16, 0.04, amberMat, hx * 0.72, 0.61, -1.785, procGroup, false);
    }
    var plateMat = new THREE.MeshStandardMaterial({ map: tex.plate, roughness: 0.45, metalness: 0.15 });
    var fPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.135), plateMat);
    fPlate.rotation.y = Math.PI; fPlate.position.set(0, 0.38, -1.908); procGroup.add(fPlate);

    // === 7. Rear Hatch Face & Plate ICZ-7607 ===
    for (var tx = -1; tx <= 1; tx += 2) {
      var tX = tx * 0.60;
      addBox(0.28, 0.24, 0.04, bumperMat, tX, 0.66, 1.79, procGroup, false);
      addBox(0.24, 0.065, 0.02, amberMat, tX, 0.735, 1.808, procGroup, false);
      addBox(0.24, 0.09, 0.02, tailRedMat, tX, 0.65, 1.808, procGroup, false);
      addBox(0.24, 0.05, 0.02, revMat, tX, 0.57, 1.808, procGroup, false);
    }
    addBox(0.46, 0.16, 0.022, bumperMat, 0, 0.58, 1.792, procGroup, false);
    var rPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.43, 0.14), plateMat);
    rPlate.position.set(0, 0.58, 1.806); procGroup.add(rPlate);

    var fiatBadge = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.048), new THREE.MeshBasicMaterial({ map: tex.badgeFiat }));
    fiatBadge.position.set(-0.56, 0.80, 1.786); procGroup.add(fiatBadge);
    var unoBadge = new THREE.Mesh(new THREE.PlaneGeometry(0.20, 0.05), new THREE.MeshBasicMaterial({ map: tex.badgeUnoS }));
    unoBadge.position.set(0.56, 0.80, 1.786); procGroup.add(unoBadge);

    var fuelCap = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.02, 12), bumperMat);
    fuelCap.rotation.z = Math.PI / 2; fuelCap.position.set(-0.802, 0.70, 1.32); procGroup.add(fuelCap);

    // === 8. Headlight SpotLights & Soft Volumetric Beams ===
    var beamMat = new THREE.MeshBasicMaterial({
      color: 0xffdf9c, transparent: true, opacity: 0.0,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    var spots = [];
    var beams = [];
    for (var lx = -1; lx <= 1; lx += 2) {
      var spot = new THREE.SpotLight(0xffdca0, 0, 32, Math.PI * 0.24, 0.6, 1.4);
      spot.position.set(lx * 0.50, 0.60, -1.86);
      var tgt = new THREE.Object3D();
      tgt.position.set(lx * 0.6, -0.4, -16);
      body.add(tgt);
      spot.target = tgt;
      body.add(spot);
      spots.push(spot);

      var cone = new THREE.Mesh(new THREE.ConeGeometry(1.6, 8.2, 12, 1, true), beamMat);
      cone.rotation.x = Math.PI / 2;
      cone.position.set(lx * 0.50, 0.44, -5.9);
      body.add(cone);
      beams.push(cone);
    }

    // === 9. 4 Articulated Wheels (procedural fallback) ===
    var wheelR = 0.285;
    var wheelList = [];
    var wheelCoords = [
      [-0.72, -1.14, true],
      [0.72, -1.14, true],
      [-0.72, 1.14, false],
      [0.72, 1.14, false],
    ];
    for (var w = 0; w < wheelCoords.length; w++) {
      var wc = wheelCoords[w];
      var kn = new THREE.Group();
      kn.position.set(wc[0], wheelR, wc[1]);
      wheelGroup.add(kn);
      var sp = new THREE.Group();
      kn.add(sp);
      var tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, 0.18, 16), tireMat);
      tire.rotation.z = Math.PI / 2; tire.castShadow = true; sp.add(tire);
      var rim = new THREE.Mesh(new THREE.CylinderGeometry(wheelR * 0.64, wheelR * 0.64, 0.192, 12), rimMat);
      rim.rotation.z = Math.PI / 2; sp.add(rim);
      var cap = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.205, 8), chromeMat);
      cap.rotation.z = Math.PI / 2; sp.add(cap);
      for (var n = 0; n < 4; n++) {
        var na = (n / 4) * Math.PI * 2;
        var nut = new THREE.Mesh(new THREE.BoxGeometry(0.208, 0.028, 0.028), chromeMat);
        nut.position.set(0, Math.sin(na) * 0.095, Math.cos(na) * 0.095);
        sp.add(nut);
      }
      wheelList.push({ kn: kn, sp: sp, front: wc[2] });
    }

    // Overheat steam puffs
    var steamMat = new THREE.SpriteMaterial({ map: tex.smokePuff, color: 0xe6e6e6, transparent: true, opacity: 0 });
    var steamSprites = [];
    for (var si = 0; si < 5; si++) {
      var ss = new THREE.Sprite(steamMat.clone());
      ss.position.set((Math.random() - 0.5) * 0.4, 0.9, -1.25);
      ss.scale.set(0.45, 0.45, 1);
      body.add(ss);
      steamSprites.push({ s: ss, t: si / 5 });
    }

    // === 10. Real GLB Model Loader ===
    var GLB_URL = 'https://geometryviewer.com/uploads/t3GNEB7PPkBV.glb';
    var glbGroup = null;

    function loadExternalGlb(url, onStatus) {
      if (!window.GLTFLoader) {
        console.warn('[Fiat Uno GLB] GLTFLoader não disponível — mantendo modelo procedural fallback.');
        if (onStatus) onStatus('GLTFLoader indisponível — usando modelo fallback.', 'error');
        return;
      }
      if (onStatus) onStatus('Carregando Fiat Uno 2001 3D (.glb)...', 'loading');

      var loader = new window.GLTFLoader();
      if (loader.setCrossOrigin) loader.setCrossOrigin('anonymous');

      loader.load(
        url || GLB_URL,
        function onLoad(gltf) {
          var model = gltf.scene || (gltf.scenes && gltf.scenes[0]);
          if (!model) {
            console.warn('[Fiat Uno GLB] Cena vazia no arquivo .glb.');
            if (onStatus) onStatus('Falha: arquivo .glb sem cena válida. Usando modelo fallback.', 'error');
            return;
          }

          var bodyPaintRegex = /body|paint|lataria|carroceria|carpaint|shell|exterior|material\.004/i;
          var wheelRegex = /wheel|roda|pneu|tire|tyre/i;
          var glassRegex = /glass|vidro|windshield|material\.002/i;
          var paintedCount = 0;

          model.traverse(function (child) {
            if (!child.isMesh) return;
            child.castShadow = true;
            child.receiveShadow = true;
            var mats = Array.isArray(child.material) ? child.material : [child.material];
            var nextMats = mats.map(function (mat) {
              if (!mat) return mat;
              var mName = String(mat.name || '');
              var cName = String(child.name || '');
              if (wheelRegex.test(mName) || wheelRegex.test(cName)) return mat;
              if (glassRegex.test(mName) || glassRegex.test(cName)) return mat;
              if (bodyPaintRegex.test(mName) || bodyPaintRegex.test(cName)) {
                paintedCount++;
                return new THREE.MeshPhysicalMaterial({
                  color: 0x5E1418,
                  metalness: 0.65,
                  roughness: 0.25,
                  clearcoat: 0.9,
                  clearcoatRoughness: 0.08,
                  normalMap: mat.normalMap || null,
                  side: THREE.DoubleSide,
                  envMapIntensity: 1.3,
                });
              }
              return mat;
            });
            child.material = Array.isArray(child.material) ? nextMats : nextMats[0];
          });

          model.updateMatrixWorld(true);
          var rawBox = new THREE.Box3().setFromObject(model);
          var rawSize = new THREE.Vector3();
          rawBox.getSize(rawSize);
          if (rawSize.x > rawSize.z * 1.15) {
            model.rotation.y = Math.PI / 2;
            model.updateMatrixWorld(true);
          }

          var alignedBox = new THREE.Box3().setFromObject(model);
          var alignedSize = new THREE.Vector3();
          alignedBox.getSize(alignedSize);
          var curLen = Math.max(alignedSize.x, alignedSize.z);
          var scale = curLen > 0.001 ? 3.64 / curLen : 1;
          model.scale.setScalar(scale);
          model.updateMatrixWorld(true);

          var finalBox = new THREE.Box3().setFromObject(model);
          var finalCenter = new THREE.Vector3();
          finalBox.getCenter(finalCenter);
          model.position.x -= finalCenter.x;
          model.position.z -= finalCenter.z;
          model.position.y -= finalBox.min.y;
          model.updateMatrixWorld(true);

          if (glbGroup) body.remove(glbGroup);
          glbGroup = model;
          body.add(glbGroup);
          procGroup.visible = false;
          wheelGroup.visible = false;
          usingGlb = true;

          console.log('[Fiat Uno GLB] Carregado com sucesso!', { paintedMeshes: paintedCount });
          if (onStatus) onStatus('Fiat Uno-S 3D real (.glb) carregado!', 'ok');
        },
        function onProgress(xhr) {
          if (xhr && xhr.lengthComputable && onStatus) {
            var pct = Math.round((xhr.loaded / xhr.total) * 100);
            onStatus('Carregando Fiat Uno .glb: ' + pct + '%', 'loading');
          }
        },
        function onError(err) {
          console.warn('[Fiat Uno GLB] Erro ao carregar arquivo .glb (link/CORS). Mantendo modelo procedural fallback.', err);
          if (onStatus) onStatus('Aviso: não foi possível carregar o .glb (link/CORS). Usando Uno-S local.', 'error');
        }
      );
    }

    scene.add(root);

    var st = {
      x: startX || 0,
      y: 0,
      z: startZ || 0,
      yaw: startYaw || 0,
      speed: 0,
      steer: 0,
      wheelAng: 0,
      pitch: 0,
      roll: 0,
      hoodOpen: false,
      hoodAngle: 0,
      doorTarget: 0,  // 0 = closed, 1 = fully swung open
      doorAngle: 0,
      entryDip: 0,    // subtle driver-side suspension dip during enter/exit
      lightsOn: true,
      braking: false,
      reversing: false,
      gear: 'N',
      fuel: 28,
      maxFuel: 45,
      oil: 68,
      water: 62,
      psi: 24,
    };

    // Oriented Bounding Box (OBB) solid collision solver so walking mechanic never clips through the car!
    function collideCircle(cx, cz, r) {
      var hw = 0.88;
      var hl = 1.92;
      var dx = cx - st.x;
      var dz = cz - st.z;
      var c = Math.cos(st.yaw);
      var s = Math.sin(st.yaw);
      // Transform into car local space (inverse rotation by yaw)
      var lx = dx * c - dz * s;
      var lz = dx * s + dz * c;
      var clx = Math.max(-hw, Math.min(hw, lx));
      var clz = Math.max(-hl, Math.min(hl, lz));
      var ex = lx - clx;
      var ez = lz - clz;
      var d2 = ex * ex + ez * ez;
      if (d2 >= r * r) return { x: cx, z: cz, hit: false };

      if (d2 > 1e-6) {
        var d = Math.sqrt(d2);
        var pen = r - d;
        lx += (ex / d) * pen;
        lz += (ez / d) * pen;
      } else {
        // Inside car footprint — push out shortest face
        var ox = hw - Math.abs(lx);
        var oz = hl - Math.abs(lz);
        if (ox < oz) lx = (lx >= 0 ? 1 : -1) * (hw + r);
        else lz = (lz >= 0 ? 1 : -1) * (hl + r);
      }
      // Rotate back to world space
      return {
        x: st.x + lx * c + lz * s,
        z: st.z - lx * s + lz * c,
        hit: true,
      };
    }

    function getDriverDoorWorldPos() {
      var v = new THREE.Vector3(-1.38, 0, -0.02);
      v.applyAxisAngle(new THREE.Vector3(0, 1, 0), st.yaw);
      v.x += st.x;
      v.z += st.z;
      return v;
    }

    return {
      root: root,
      state: st,
      loadGlb: loadExternalGlb,
      collideCircle: collideCircle,
      getDriverDoorWorldPos: getDriverDoorWorldPos,
      setDoorOpen: function (open) { st.doorTarget = open ? 1 : 0; },
      setEntryDip: function (v) { st.entryDip = v; },
      getHoodWorldPos: function () {
        var v = new THREE.Vector3(0, 0.6, -1.9);
        v.applyAxisAngle(new THREE.Vector3(0, 1, 0), st.yaw);
        v.x += st.x; v.z += st.z;
        return v;
      },
      getExitPos: function (world) {
        var sides = [-1, 1];
        for (var i = 0; i < sides.length; i++) {
          var ex = st.x + Math.cos(st.yaw) * (sides[i] * 1.48);
          var ez = st.z - Math.sin(st.yaw) * (sides[i] * 1.48);
          var c = world.collide(ex, ez, 0.44);
          if (!c.hit) return { x: ex, z: ez };
        }
        return { x: st.x, z: st.z + 2.4 };
      },
      update: function (dt, input, driven, world, traffic, sound, fx, isLite) {
        var thr = 0, brk = false, handbrake = false;
        var burnout = 0, skidAmt = 0;

        if (driven) {
          if (input.fwd) thr = 1;
          else if (input.back) {
            if (st.speed > 1.2) brk = true;
            else thr = -1;
          }
          if (input.brake) { brk = true; handbrake = true; }

          var steerIn = (input.left ? 1 : 0) - (input.right ? 1 : 0);
          var scaleS = 1 / (1 + Math.abs(st.speed) * 0.048);
          st.steer += (steerIn * 0.56 * scaleS - st.steer) * Math.min(1, dt * 9.0);

          var hasFuel = st.fuel > 0.05;
          var health = 0.72 + 0.28 * Math.min(1, Math.min(st.oil, st.water) / 40);
          var maxSp = (hasFuel ? 30 : 0) * health;

          // Standing burnout (holding Gas + Handbrake!) or aggressive launch wheelspin!
          if (thr > 0 && handbrake && hasFuel && Math.abs(st.speed) < 3.5) {
            burnout = 1.0;
            skidAmt = 1.0;
            st.speed *= Math.exp(-6.0 * dt);
          } else if (thr > 0 && hasFuel && st.speed < maxSp) {
            if (st.speed >= 0 && st.speed < 7.2) {
              // Fast burnout launch leaving twin rubber marks!
              burnout = (1 - st.speed / 7.2) * 0.85;
              skidAmt = Math.max(skidAmt, burnout * 0.9);
            }
            st.speed += 14.2 * health * dt;
          } else if (thr < 0 && hasFuel && st.speed > -10.5) {
            st.speed -= 10.5 * dt;
          } else if (brk) {
            var d = (handbrake ? 22 : 19) * dt;
            if (Math.abs(st.speed) > 3.0) {
              skidAmt = Math.min(1, Math.abs(st.speed) / 14);
            }
            if (Math.abs(st.speed) <= d) st.speed = 0;
            else st.speed -= Math.sign(st.speed) * d;
          } else {
            st.speed *= Math.exp(-0.92 * dt);
          }

          if (Math.abs(st.speed) > 0.2) {
            var dir = st.speed >= 0 ? 1 : -1;
            var turnF = Math.min(1, Math.abs(st.speed) / 3.6);
            var driftBoost = handbrake ? 1.38 : 1.0;
            st.yaw += st.steer * turnF * dir * 2.25 * driftBoost * dt;
            if (Math.abs(st.steer) > 0.25 && Math.abs(st.speed) > 8.5) {
              skidAmt = Math.max(skidAmt, Math.min(1, (Math.abs(st.speed) - 6.5) / 12));
            }
            var dist = Math.abs(st.speed) * dt;
            st.fuel = Math.max(0, st.fuel - dist * 0.0085);
            st.oil = Math.max(8, st.oil - dist * 0.009);
            st.water = Math.max(8, st.water - dist * 0.011);
            st.psi = Math.max(16, st.psi - dist * 0.004);
          }

          sound.updateEngine(hasFuel, Math.min(1, Math.abs(st.speed) / 24 + burnout * 0.55), (thr > 0 ? 1 : 0));
          if (sound.updateScreech) sound.updateScreech(Math.max(burnout * 0.85, skidAmt * 0.9));
        } else {
          st.speed *= Math.exp(-5.0 * dt);
          st.steer *= Math.exp(-6 * dt);
          sound.updateEngine(false, 0, 0);
          if (sound.updateScreech) sound.updateScreech(0);
        }

        // Emit twin rear tire skid marks & smoke clouds on burnout, hard braking, or drift!
        st._skidTick = (st._skidTick || 0) - dt;
        if (fx && driven && (skidAmt > 0.16 || burnout > 0.16) && st._skidTick <= 0) {
          st._skidTick = 0.038;
          var cosY = Math.cos(st.yaw), sinY = Math.sin(st.yaw);
          for (var side = -1; side <= 1; side += 2) {
            var lx = side * 0.68, lz = 1.12;
            var wx = st.x + lx * cosY + lz * sinY;
            var wz = st.z - lx * sinY + lz * cosY;
            fx.addSkid(wx, st.y, wz, st.yaw, 0.24, 0.72, 0.34 + skidAmt * 0.44);
            if (!isLite || Math.random() < 0.5) {
              fx.spawnSmoke(
                wx, st.y + 0.22, wz,
                (Math.random() - 0.5) * 0.8, 0.55 + Math.random() * 0.7, (Math.random() - 0.5) * 0.8,
                burnout > 0.3 ? 0xe6e2da : 0xbfb8ac,
                0.28, 1.35 + burnout * 0.6, 0.32 + Math.max(burnout, skidAmt) * 0.26, 0.55 + Math.random() * 0.3
              );
            }
          }
        }

        st.braking = brk;
        st.reversing = st.speed < -0.4;
        var kmh = Math.round(Math.abs(st.speed) * 3.6);
        st.gear = st.reversing ? 'R' : (kmh < 2 ? 'N' : kmh < 24 ? '1' : kmh < 45 ? '2' : kmh < 68 ? '3' : kmh < 88 ? '4' : '5');

        var nx = st.x - Math.sin(st.yaw) * st.speed * dt;
        var nz = st.z - Math.cos(st.yaw) * st.speed * dt;
        var col = world.collide(nx, nz, 1.38);
        var hitHard = col.hit;
        if (traffic) {
          var tc = traffic.collideVehicles(col.x, col.z, 1.45, st.speed, null, fx, sound);
          if (tc.hit) {
            col.x = tc.x; col.z = tc.z; col.hit = true;
            if (tc.hardHit) hitHard = true;
          }
        }
        st.x = col.x;
        st.z = col.z;
        if (hitHard && Math.abs(st.speed) > 1.8) {
          var imp = Math.min(1.4, Math.abs(st.speed) / 14);
          if (sound.playCrash) sound.playCrash(imp);
          else sound.playBump(imp);
          if (fx) {
            var hx = st.x - Math.sin(st.yaw) * Math.sign(st.speed || 1) * 1.4;
            var hz = st.z - Math.cos(st.yaw) * Math.sign(st.speed || 1) * 1.4;
            fx.emitCrash(hx, st.y, hz, imp);
          }
          st.speed *= -0.28;
          st.pitch += 0.06 * Math.sign(st.speed || 1);
        }
        st.y = world.groundY(st.x, st.z);

        // Enhanced suspension squat (launch/burnout) & nose-dive (braking) + body roll!
        var tp = brk ? 0.068 : (thr > 0 ? (-0.036 - burnout * 0.032) : 0);
        var tr = -st.steer * Math.min(Math.abs(st.speed), 18) * 0.0052 + st.entryDip * 0.048;
        st.pitch += (tp - st.pitch) * Math.min(1, dt * 8);
        st.roll += (tr - st.roll) * Math.min(1, dt * 9);
        st.entryDip *= Math.exp(-5.0 * dt);

        var targetHood = st.hoodOpen ? 1.0 : 0.0;
        st.hoodAngle += (targetHood - st.hoodAngle) * Math.min(1, dt * 6);
        hoodPivot.rotation.x = st.hoodAngle;

        st.doorAngle += (st.doorTarget - st.doorAngle) * Math.min(1, dt * 8.5);
        driverDoorPivot.rotation.y = -st.doorAngle * 1.08;
        domeLight.intensity = st.doorAngle * 3.8;

        // Rear wheels spin rapidly during burnout!
        var wheelSpin = (st.speed / wheelR) + burnout * 28.0;
        st.wheelAng -= wheelSpin * dt;
        if (!usingGlb) {
          for (var i = 0; i < wheelList.length; i++) {
            var wh = wheelList[i];
            if (wh.front) wh.kn.rotation.y = st.steer;
            wh.sp.rotation.x = st.wheelAng;
          }
        }

        headMat.emissiveIntensity = st.lightsOn ? 2.8 : 0.15;
        tailRedMat.emissiveIntensity = brk ? 3.8 : (st.lightsOn ? 1.2 : 0.2);
        revMat.emissiveIntensity = st.reversing ? 2.4 : 0.0;
        beamMat.opacity = st.lightsOn ? 0.075 : 0.0;
        for (var j = 0; j < spots.length; j++) {
          spots[j].intensity = st.lightsOn && !isLite ? 18 : 0;
          beams[j].visible = st.lightsOn;
        }

        var overheat = st.water < 25 || st.oil < 20;
        for (var si = 0; si < steamSprites.length; si++) {
          var item = steamSprites[si];
          item.t = (item.t + dt * 0.55) % 1;
          item.s.visible = overheat;
          if (overheat) {
            item.s.position.y = 0.85 + item.t * 1.15;
            item.s.scale.setScalar(0.35 + item.t * 0.9);
            item.s.material.opacity = (1 - item.t) * 0.48;
          }
        }

        root.position.set(st.x, st.y, st.z);
        root.rotation.y = st.yaw;
        body.rotation.set(st.pitch, 0, st.roll);
      },
    };
  }

  window.createUnoS = createUnoS;
})();
