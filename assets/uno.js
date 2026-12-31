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
    var _uPerf = window.__UNO_PERF || {};
    var isFastUno = !!(_uPerf.isMobile || _uPerf.isSoftwareGl ||
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches));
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

    // Subtle floating golden locating marker (visible only when player is outside the Uno!)
    var beaconMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 0),
      new THREE.MeshBasicMaterial({ color: 0xf5b922, transparent: true, opacity: 0.85 })
    );
    beaconMesh.position.set(0, 2.55, 0);
    beaconMesh.scale.set(0.75, 1.15, 0.75);
    root.add(beaconMesh);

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
    var paintFlake = (!isFastUno && tex && tex.paintFlakeNormal) ? tex.paintFlakeNormal : null;
    var metalNorm = (!isFastUno && tex && tex.metal) ? tex.metal.normalMap : null;
    var metalRough = (!isFastUno && tex && tex.metal) ? tex.metal.roughnessMap : null;
    var plasticNorm = (!isFastUno && tex && tex.plastic) ? tex.plastic.normalMap : null;
    var plasticRough = (!isFastUno && tex && tex.plastic) ? tex.plastic.roughnessMap : null;
    var rubberNorm = (!isFastUno && tex && tex.rubber) ? tex.rubber.normalMap : null;
    var rubberRough = (!isFastUno && tex && tex.rubber) ? tex.rubber.roughnessMap : null;

    var paintMat = isFastUno
      ? new THREE.MeshStandardMaterial({
          color: 0x6b141a,
          metalness: 0.68,
          roughness: 0.20,
          envMapIntensity: 1.22,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0x6b141a,
          metalness: 0.78,
          roughness: 0.22,
          clearcoat: 1.0,
          clearcoatRoughness: 0.045,
          iridescence: 0.20,
          iridescenceIOR: 1.38,
          iridescenceThicknessRange: [180, 380],
          normalMap: paintFlake,
          normalScale: new THREE.Vector2(0.08, 0.08),
          envMapIntensity: 1.65,
        });
    var bumperMat = new THREE.MeshStandardMaterial({
      color: 0x1b1d20,
      normalMap: plasticNorm,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: plasticRough,
      roughness: plasticRough ? 1.0 : 0.86,
      metalness: 0.05,
    });
    var darkBayMat = new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.90, metalness: 0.15 });
    var trimMat = new THREE.MeshStandardMaterial({
      color: 0x22252a,
      normalMap: plasticNorm,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: plasticRough,
      roughness: plasticRough ? 1.0 : 0.72,
      metalness: 0.22,
    });
    var doorCardMat = new THREE.MeshStandardMaterial({
      color: 0x2d3036,
      normalMap: plasticNorm,
      normalScale: new THREE.Vector2(0.40, 0.40),
      roughness: 0.88,
      metalness: 0.05,
    });
    var chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e6ec,
      normalMap: metalNorm,
      normalScale: new THREE.Vector2(0.25, 0.25),
      roughnessMap: metalRough,
      roughness: metalRough ? 0.55 : 0.12,
      metalness: 0.98,
      envMapIntensity: 1.65,
    });
    var glassMat = isFastUno
      ? new THREE.MeshStandardMaterial({
          color: 0x141d24,
          metalness: 0.18,
          roughness: 0.06,
          transparent: true,
          opacity: 0.82,
          envMapIntensity: 1.25,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0x141d24,
          metalness: 0.08,
          roughness: 0.04,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
          ior: 1.52,
          reflectivity: 0.95,
          transparent: true,
          opacity: 0.82,
          envMapIntensity: 1.78,
        });
    var tireMat = new THREE.MeshStandardMaterial({
      color: 0x18191b,
      normalMap: rubberNorm,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: rubberRough,
      roughness: rubberRough ? 1.0 : 0.92,
      metalness: 0.02,
    });
    var rimMat = new THREE.MeshStandardMaterial({
      color: 0xb0b6be,
      normalMap: metalNorm,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: metalRough,
      roughness: metalRough ? 0.85 : 0.26,
      metalness: 0.90,
      envMapIntensity: 1.45,
    });
    var headMatL = new THREE.MeshStandardMaterial({
      color: 0xfff4dd, emissive: 0xffd996, emissiveIntensity: 0.25, roughness: 0.15,
    });
    var headMatR = headMatL.clone();
    var amberMat = new THREE.MeshStandardMaterial({ color: 0xd97706, emissive: 0xd97706, emissiveIntensity: 0.15, roughness: 0.25 });
    var tailRedMat = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, emissive: 0xdc2626, emissiveIntensity: 0.25, roughness: 0.22 });
    var revMat = new THREE.MeshStandardMaterial({ color: 0xd4d8dc, emissive: 0xffffff, emissiveIntensity: 0.0, roughness: 0.2 });
    // Dark scuff/dent overlay patches (appear visibly when car takes crash damage — works on GLB too!)
    var dentMat = new THREE.MeshBasicMaterial({ color: 0x1a1514, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide });
    var dentFront = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.36), dentMat);
    dentFront.position.set(0, 0.54, -1.84); dentFront.rotation.y = Math.PI; body.add(dentFront);
    var dentHood = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.68), dentMat);
    dentHood.position.set(0, 0.85, -1.25); dentHood.rotation.x = -Math.PI / 2; body.add(dentHood);
    var dentLeftMat = new THREE.MeshBasicMaterial({ color: 0x1a1514, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide });
    var dentRightMat = dentLeftMat.clone();
    var dentLeft = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.38), dentLeftMat);
    dentLeft.position.set(-0.83, 0.56, -0.1); dentLeft.rotation.y = -Math.PI / 2; body.add(dentLeft);
    var dentRight = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.38), dentRightMat);
    dentRight.position.set(0.83, 0.56, -0.1); dentRight.rotation.y = Math.PI / 2; body.add(dentRight);
    // Cracked windshield overlay (shows when bodywork damage >= 40%!)
    var crackCv = document.createElement('canvas'); crackCv.width = 128; crackCv.height = 64;
    var cCtx = crackCv.getContext('2d');
    cCtx.strokeStyle = 'rgba(240,248,255,0.9)'; cCtx.lineWidth = 1.6;
    for (var ci = 0; ci < 11; ci++) {
      var ca = (ci / 11) * Math.PI * 2 + 0.2;
      cCtx.beginPath(); cCtx.moveTo(42, 32); cCtx.lineTo(42 + Math.cos(ca) * 34, 32 + Math.sin(ca) * 26); cCtx.stroke();
    }
    var crackMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(crackCv), transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide });
    var crackMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.58), crackMat);
    crackMesh.position.set(0, 1.12, -0.45); crackMesh.rotation.x = -0.60; body.add(crackMesh);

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

    // Warm interior cabin dome light (skipped on mobile to avoid adding an extra per-pixel light to every shader)
    var domeLight = isFastUno ? { intensity: 0 } : new THREE.PointLight(0xffd796, 0, 4.5, 1.8);
    if (!isFastUno) {
      domeLight.position.set(-0.2, 1.24, 0.12);
      body.add(domeLight);
    }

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

    // === 5. Matte-Black Wrap-Around Bumpers (can bend/tilt when damaged!) ===
    var rearBumper = addBox(1.64, 0.21, 0.14, bumperMat, 0, 0.38, 1.83, procGroup);
    var frontBumper = addBox(1.64, 0.21, 0.14, bumperMat, 0, 0.38, -1.83, procGroup);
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
      addBox(0.30, 0.17, 0.04, hx < 0 ? headMatL : headMatR, hx * 0.50, 0.61, -1.79, procGroup, false);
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
      var spot = isFastUno ? { intensity: 0 } : new THREE.SpotLight(0xffdca0, 0, 32, Math.PI * 0.24, 0.6, 1.4);
      if (!isFastUno) {
        spot.position.set(lx * 0.50, 0.60, -1.86);
        var tgt = new THREE.Object3D();
        tgt.position.set(lx * 0.6, -0.4, -16);
        body.add(tgt);
        spot.target = tgt;
        body.add(spot);
      }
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

    // === 10. Real GLB Model Loader (Optimized local bundle — 0 CORS, 74x less VRAM!) ===
    var GLB_URL = '/models/fiat_uno.glb';
    var glbGroup = null;
    var _vTmp = new THREE.Vector3();
    var _yAxis = new THREE.Vector3(0, 1, 0);

    function loadExternalGlb(url, onStatus) {
      if (!window.GLTFLoader) {
        console.warn('[Fiat Uno GLB] GLTFLoader não disponível — mantendo modelo procedural fallback.');
        if (onStatus) onStatus('GLTFLoader indisponível — usando modelo fallback.', 'error');
        return;
      }
      if (onStatus) onStatus('Carregando Fiat Uno 2001 3D...', 'loading');

      var loader = new window.GLTFLoader();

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
          var tireRegex = /pneu|tire|tyre|rubber|borracha/i;
          var chromeRegex = /chrome|cromo|silver|metal|alloy|aro|rim|exhaust|escape|mirror|espelho/i;
          var plasticRegex = /bumper|parachoque|plastic|trim|friso|grill|grade|dash|painel|interior/i;
          var glassRegex = /glass|vidro|windshield|material\.002/i;
          var paintedCount = 0;

          var isMobileUno = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
            (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
          var isLowMidUno = isMobileUno && (
            (navigator.deviceMemory && navigator.deviceMemory <= 5) ||
            (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 6)
          );
          model.traverse(function (child) {
            if (!child.isMesh) return;
            child.castShadow = !isFastUno;
            child.receiveShadow = !isFastUno;
            var mats = Array.isArray(child.material) ? child.material : [child.material];
            var nextMats = mats.map(function (mat) {
              if (!mat) return mat;
              var mName = String(mat.name || '');
              var cName = String(child.name || '');
              var fullNm = mName + ' ' + cName;
              if (glassRegex.test(mName) || glassRegex.test(cName) || (mat.transmission && mat.transmission > 0)) {
                var gMat = isFastUno ? mat.clone() : new THREE.MeshPhysicalMaterial({
                  color: mat.color ? mat.color.clone() : new THREE.Color(0x141d24),
                  map: mat.map || null,
                  clearcoat: 1.0,
                  clearcoatRoughness: 0.03,
                  ior: 1.52,
                  reflectivity: 0.95,
                  metalness: 0.12,
                  roughness: 0.04,
                  transparent: true,
                  opacity: Math.min(mat.opacity || 0.42, 0.46),
                  depthWrite: false,
                  side: THREE.DoubleSide,
                  envMapIntensity: 1.72,
                });
                if (isFastUno) {
                  if ('transmission' in gMat) gMat.transmission = 0;
                  gMat.transparent = true;
                  gMat.opacity = Math.min(gMat.opacity || 0.42, 0.45);
                  gMat.roughness = 0.05;
                  gMat.depthWrite = false;
                  gMat.side = THREE.DoubleSide;
                  if (typeof gMat.envMapIntensity === 'number') gMat.envMapIntensity = 1.38;
                }
                return gMat;
              }
              if (tireRegex.test(fullNm) && mat.isMeshStandardMaterial) {
                var tMat = mat.clone();
                if (!tMat.normalMap && rubberNorm) {
                  tMat.normalMap = rubberNorm;
                  tMat.normalScale = new THREE.Vector2(0.8, 0.8);
                }
                if (!tMat.roughnessMap && rubberRough) {
                  tMat.roughnessMap = rubberRough;
                  tMat.roughness = 1.0;
                } else {
                  tMat.roughness = Math.max(tMat.roughness || 0.88, 0.86);
                }
                tMat.metalness = 0.02;
                return tMat;
              }
              if (bodyPaintRegex.test(mName) || bodyPaintRegex.test(cName)) {
                paintedCount++;
                return isFastUno
                  ? new THREE.MeshStandardMaterial({
                      color: 0x6b141a,
                      metalness: 0.68,
                      roughness: 0.20,
                      normalMap: mat.normalMap || null,
                      side: THREE.DoubleSide,
                      envMapIntensity: 1.22,
                    })
                  : new THREE.MeshPhysicalMaterial({
                      color: 0x6b141a,
                      metalness: 0.78,
                      roughness: 0.21,
                      clearcoat: 1.0,
                      clearcoatRoughness: 0.045,
                      iridescence: 0.20,
                      iridescenceIOR: 1.38,
                      iridescenceThicknessRange: [180, 380],
                      normalMap: mat.normalMap || paintFlake,
                      normalScale: new THREE.Vector2(mat.normalMap ? 1.0 : 0.08, mat.normalMap ? 1.0 : 0.08),
                      side: THREE.DoubleSide,
                      envMapIntensity: 1.65,
                    });
              }
              if (wheelRegex.test(fullNm)) return mat;
              if (chromeRegex.test(fullNm) && mat.isMeshStandardMaterial) {
                var cMat = mat.clone();
                cMat.metalness = Math.max(cMat.metalness || 0, 0.92);
                if (!cMat.normalMap && metalNorm) {
                  cMat.normalMap = metalNorm;
                  cMat.normalScale = new THREE.Vector2(0.28, 0.28);
                }
                if (!cMat.roughnessMap && metalRough) {
                  cMat.roughnessMap = metalRough;
                  cMat.roughness = 0.72;
                } else {
                  cMat.roughness = Math.min(cMat.roughness || 0.22, 0.20);
                }
                cMat.envMapIntensity = 1.55;
                return cMat;
              }
              if (plasticRegex.test(fullNm) && mat.isMeshStandardMaterial) {
                var pMat = mat.clone();
                if (!pMat.normalMap && plasticNorm) {
                  pMat.normalMap = plasticNorm;
                  pMat.normalScale = new THREE.Vector2(0.45, 0.45);
                }
                if (!pMat.roughnessMap && plasticRough) {
                  pMat.roughnessMap = plasticRough;
                  pMat.roughness = 1.0;
                }
                pMat.metalness = Math.min(pMat.metalness || 0.08, 0.14);
                return pMat;
              }
              if (mat.isMeshStandardMaterial && typeof mat.envMapIntensity === 'number') {
                mat.envMapIntensity = Math.max(mat.envMapIntensity, 1.15);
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

          // Automatically detect nose vs rear hatchback via vertex height profile:
          // The front hood tip (nose) is much lower than the tall rear hatchback roof!
          var negSumY = 0, negCnt = 0, posSumY = 0, posCnt = 0;
          var tmpV = new THREE.Vector3();
          model.traverse(function (ch) {
            if (!ch.isMesh || !ch.geometry || !ch.geometry.attributes || !ch.geometry.attributes.position) return;
            var posAttr = ch.geometry.attributes.position;
            var step = Math.max(1, Math.floor(posAttr.count / 180));
            for (var vi = 0; vi < posAttr.count; vi += step) {
              tmpV.fromBufferAttribute(posAttr, vi).applyMatrix4(ch.matrixWorld);
              if (tmpV.z < -0.55) { negSumY += tmpV.y; negCnt++; }
              else if (tmpV.z > 0.55) { posSumY += tmpV.y; posCnt++; }
            }
          });
          var negAvgY = negCnt > 0 ? negSumY / negCnt : 0;
          var posAvgY = posCnt > 0 ? posSumY / posCnt : 0;
          // If -Z end is taller (rear hatchback), rotate 180 deg so nose faces -Z (forward)!
          var didFlip = false;
          if (negAvgY > posAvgY) {
            model.rotation.y += Math.PI;
            model.position.set(0, 0, 0);
            model.updateMatrixWorld(true);
            var flipBox = new THREE.Box3().setFromObject(model);
            var flipCenter = new THREE.Vector3();
            flipBox.getCenter(flipCenter);
            model.position.x -= flipCenter.x;
            model.position.z -= flipCenter.z;
            model.position.y -= flipBox.min.y;
            model.updateMatrixWorld(true);
            didFlip = true;
          }

          if (glbGroup) body.remove(glbGroup);
          glbGroup = model;
          body.add(glbGroup);
          procGroup.visible = false;
          wheelGroup.visible = false;
          usingGlb = true;

          console.log('[Fiat Uno GLB] Carregado com sucesso!', {
            paintedMeshes: paintedCount,
            didFlip: didFlip,
            negAvgY: Number(negAvgY.toFixed(3)),
            posAvgY: Number(posAvgY.toFixed(3)),
          });
          if (onStatus) onStatus('Fiat Uno-S 3D real (.glb) carregado!', 'ok');
        },
        function onProgress(xhr) {
          if (xhr && xhr.lengthComputable && onStatus) {
            var pct = Math.round((xhr.loaded / xhr.total) * 100);
            onStatus('Carregando Fiat Uno .glb: ' + pct + '%', 'loading');
          }
        },
        function onError(err) {
          console.warn('[Fiat Uno GLB] Erro ao carregar modelo .glb local. Mantendo Uno-S procedural.', err);
          if (onStatus) onStatus('Aviso: falha ao carregar o Fiat Uno .glb. Usando Uno-S local.', 'error');
        }
      );
    }

    scene.add(root);

    var st = {
      x: startX || 0,
      y: 0,
      vy: 0,
      airborne: false,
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
      damage: 0,          // 0..100 bodywork damage
      hlBrokenL: false,   // left headlight shattered
      hlBrokenR: false,   // right headlight shattered
      tlBroken: false,    // rear tail light shattered
      flatTire: 0,        // 0 = ok, -1 = left punctured, 1 = right punctured
      oilLeak: false,     // cracked oil pan dripping oil puddles
      waterLeak: false,   // punctured radiator leaking coolant/steam
      engineBroken: false,// engine stalled / totaled until repaired
      onDamageEvent: null,
      _oilDropTick: 0,
      _flatSparkTick: 0,
      _sideDmgL: 0,
      _sideDmgR: 0,
      airVx: 0,
      airVz: 0,
      landDip: 0,
    };

    function notifyDmg(msg) {
      if (typeof st.onDamageEvent === 'function') st.onDamageEvent(msg);
    }

    function applyDamage(amt, hitFront, fx, info) {
      st.damage = Math.min(100, st.damage + amt);
      var hitRear = info && info.hitRear;
      var hitSide = (info && info.hitSide) || 0;
      if (hitSide < 0) st._sideDmgL = Math.min(1, st._sideDmgL + amt / 40);
      if (hitSide > 0) st._sideDmgR = Math.min(1, st._sideDmgR + amt / 40);

      if (hitFront && amt > 6) {
        if (!st.hlBrokenL && (Math.random() < 0.55 || st.hlBrokenR)) {
          st.hlBrokenL = true;
          notifyDmg('Farol esquerdo quebrou!');
          if (fx) fx.emitCrash(st.x - 0.5 * Math.cos(st.yaw) - 1.7 * Math.sin(st.yaw), st.y + 0.6, st.z + 0.5 * Math.sin(st.yaw) - 1.7 * Math.cos(st.yaw), 0.7);
        } else if (!st.hlBrokenR) {
          st.hlBrokenR = true;
          notifyDmg('Farol direito quebrou!');
          if (fx) fx.emitCrash(st.x + 0.5 * Math.cos(st.yaw) - 1.7 * Math.sin(st.yaw), st.y + 0.6, st.z - 0.5 * Math.sin(st.yaw) - 1.7 * Math.cos(st.yaw), 0.7);
        }
        // Hard frontal crash can puncture the radiator or crack the oil pan!
        if (!st.waterLeak && (amt > 14 || st.damage > 44) && Math.random() < 0.55) {
          st.waterLeak = true;
          notifyDmg('Radiador furado! Vazando água.');
        }
        if (!st.oilLeak && (amt > 16 || st.damage > 36) && Math.random() < 0.52) {
          st.oilLeak = true;
          notifyDmg('Cárter trincado! Vazando óleo na pista.');
        }
      }
      if (hitRear && !st.tlBroken && amt > 8) {
        st.tlBroken = true;
        notifyDmg('Lanterna traseira quebrou!');
      }
      // Side or very heavy hit can puncture a tire!
      if (!st.flatTire && ((hitSide !== 0 && amt > 9) || amt > 18 || (st.damage > 52 && Math.random() < 0.45))) {
        st.flatTire = hitSide !== 0 ? hitSide : (Math.random() < 0.5 ? -1 : 1);
        st.psi = Math.min(st.psi, 6);
        notifyDmg('Pneu furou! Calibre ou repare na oficina.');
      }
      // Extreme damage stalls/breaks down the engine
      if (!st.engineBroken && st.damage >= 90) {
        st.engineBroken = true;
        st.speed *= 0.2;
        notifyDmg('Motor quebrou! Repare na Oficina, Garagem ou Mercado.');
      }
    }

    function repair() {
      st.damage = 0;
      st.hlBrokenL = false;
      st.hlBrokenR = false;
      st.tlBroken = false;
      st.flatTire = 0;
      st.oilLeak = false;
      st.waterLeak = false;
      st.engineBroken = false;
      st._sideDmgL = 0;
      st._sideDmgR = 0;
      st.oil = Math.max(st.oil, 95);
      st.water = Math.max(st.water, 95);
      st.psi = 30;
    }

    function unoDeckYAtLocal(lz) {
      if (lz < -0.78) return st.y + 0.90;
      if (lz <= 1.18) return st.y + 1.44;
      return st.y + 0.98;
    }

    // Oriented Bounding Box (OBB) solid collision solver so walking mechanic never clips through the car,
    // while allowing jumping cleanly ON TOP of the hood, roof, and rear hatch!
    var _unoColRes = { x: 0, z: 0, hit: false, onTop: false, topY: 0 };

    function collideCircle(cx, cz, r, actorY) {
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
      if (d2 >= r * r) {
        _unoColRes.x = cx;
        _unoColRes.z = cz;
        _unoColRes.hit = false;
        _unoColRes.onTop = false;
        _unoColRes.topY = 0;
        return _unoColRes;
      }

      if (typeof actorY === 'number') {
        var deckY = unoDeckYAtLocal(clz);
        if (actorY >= deckY - 0.50) {
          _unoColRes.x = cx;
          _unoColRes.z = cz;
          _unoColRes.hit = false;
          _unoColRes.onTop = true;
          _unoColRes.topY = deckY;
          return _unoColRes;
        }
      }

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
      _unoColRes.x = st.x + lx * c + lz * s;
      _unoColRes.z = st.z - lx * s + lz * c;
      _unoColRes.hit = true;
      _unoColRes.onTop = false;
      _unoColRes.topY = 0;
      return _unoColRes;
    }

    var _unoImpactBuf = { speed: 0, fromX: 0, fromZ: 0, dirX: 0, dirZ: 0, fx: null, sound: null };
    var _unoHitInfoBuf = { hitFront: false, hitRear: false, hitSide: 0 };

    function getSupportY(cx, cz, r, curY) {
      var hw = 0.90 + (r || 0.3) * 0.45;
      var hl = 1.94 + (r || 0.3) * 0.45;
      var dx = cx - st.x;
      var dz = cz - st.z;
      var c = Math.cos(st.yaw);
      var s = Math.sin(st.yaw);
      var lx = dx * c - dz * s;
      var lz = dx * s + dz * c;
      if (Math.abs(lx) <= hw && Math.abs(lz) <= hl) {
        var deckY = unoDeckYAtLocal(lz);
        if (curY >= deckY - 0.58) return deckY;
      }
      return -999;
    }

    function getDriverDoorWorldPos() {
      _vTmp.set(-1.38, 0, -0.02).applyAxisAngle(_yAxis, st.yaw);
      _vTmp.x += st.x;
      _vTmp.z += st.z;
      return { x: _vTmp.x, z: _vTmp.z };
    }

    return {
      root: root,
      state: st,
      loadGlb: loadExternalGlb,
      collideCircle: collideCircle,
      getSupportY: getSupportY,
      getDriverDoorWorldPos: getDriverDoorWorldPos,
      setDoorOpen: function (open) { st.doorTarget = open ? 1 : 0; },
      setEntryDip: function (v) { st.entryDip = v; },
      setExteriorVisible: function (vis) {
        var v = !!vis;
        wheelGroup.visible = v;
        ao.visible = v;
        for (var bi = 0; bi < body.children.length; bi++) {
          var ch = body.children[bi];
          var isLamp = (spots.indexOf(ch) >= 0 || beams.indexOf(ch) >= 0 ||
            (spots[0] && ch === spots[0].target) || (spots[1] && ch === spots[1].target));
          if (isLamp) continue;
          if (!v) {
            if (ch.userData._prevVis === undefined) ch.userData._prevVis = ch.visible;
            ch.visible = false;
          } else if (ch.userData._prevVis !== undefined) {
            ch.visible = ch.userData._prevVis;
            delete ch.userData._prevVis;
          }
        }
      },
      applyDamage: applyDamage,
      repair: repair,
      getHoodWorldPos: function () {
        _vTmp.set(0, 0.6, -1.9).applyAxisAngle(_yAxis, st.yaw);
        _vTmp.x += st.x; _vTmp.z += st.z;
        return { x: _vTmp.x, y: _vTmp.y, z: _vTmp.z };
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
          if (!st.airborne) {
            if (input.fwd) thr = 1;
            else if (input.back) {
              if (st.speed > 1.2) brk = true;
              else thr = -1;
            }
            if (input.brake) { brk = true; handbrake = true; }
          }

          var steerIn = typeof input.steer === 'number'
            ? Math.max(-1, Math.min(1, input.steer))
            : ((input.left ? 1 : 0) - (input.right ? 1 : 0));
          var scaleS = 1 / (1 + Math.abs(st.speed) * 0.024);
          st.steer += (steerIn * 0.80 * scaleS - st.steer) * Math.min(1, dt * (st.airborne ? 2.5 : 11.5));

          var hasFuel = st.fuel > 0.05 && !st.engineBroken;
          var flatPenalty = st.flatTire ? 0.62 : 1.0;
          var dmgPenalty = (1.0 - (st.damage / 100) * 0.30) * flatPenalty;
          var health = (0.85 + 0.15 * Math.min(1, Math.min(st.oil, st.water) / 40)) * dmgPenalty;
          var maxSp = (hasFuel ? 34.0 : 0) * health;

          // Subtle steering pull toward the punctured flat tire!
          if (st.flatTire && Math.abs(st.speed) > 1.2) {
            st.steer += st.flatTire * -0.095 * Math.min(1, dt * 5);
          }

          if (!st.airborne) {
            if (thr > 0 && handbrake && hasFuel && Math.abs(st.speed) < 3.0) {
              burnout = 1.0;
              skidAmt = 1.0;
              st.speed *= Math.exp(-6.0 * dt);
            } else if (thr > 0 && hasFuel && st.speed < maxSp) {
              if (st.speed >= 0 && st.speed < 4.8) {
                burnout = (1 - st.speed / 4.8) * 0.78;
                skidAmt = Math.max(skidAmt, burnout * 0.85);
              }
              st.speed += 16.5 * health * dt;
            } else if (thr < 0 && hasFuel && st.speed > -13.0) {
              st.speed -= 12.5 * dt;
            } else if (brk) {
              var d = (handbrake ? 18 : 15) * dt;
              if (Math.abs(st.speed) > 2.8) skidAmt = Math.min(1, Math.abs(st.speed) / 11);
              if (Math.abs(st.speed) <= d) st.speed = 0;
              else st.speed -= Math.sign(st.speed) * d;
            } else {
              st.speed *= Math.exp(-(st.flatTire ? 1.85 : 1.15) * dt);
            }
          }

          if (Math.abs(st.speed) > 0.15) {
            var dir = st.speed >= 0 ? 1 : -1;
            var turnF = Math.min(1, Math.abs(st.speed) / 1.5);
            var driftBoost = handbrake ? 1.48 : 1.0;
            st.yaw += st.steer * turnF * dir * 3.05 * driftBoost * (st.airborne ? 0.16 : 1.0) * dt;
            if (!st.airborne && Math.abs(st.steer) > 0.28 && Math.abs(st.speed) > 6.8) {
              skidAmt = Math.max(skidAmt, Math.min(1, (Math.abs(st.speed) - 5.5) / 9.5));
            }
            var dist = Math.abs(st.speed) * dt;
            st.fuel = Math.max(0, st.fuel - dist * 0.0085);
            st.oil = Math.max(0, st.oil - dist * 0.009);
            st.water = Math.max(0, st.water - dist * 0.011);
            st.psi = Math.max(0, st.psi - dist * 0.004);
          }

          sound.updateEngine(hasFuel, Math.min(1, Math.abs(st.speed) / 28 + burnout * 0.5), (thr > 0 ? 1 : 0));
          if (sound.updateScreech) sound.updateScreech(st.airborne ? 0 : Math.max(burnout * 0.85, skidAmt * 0.9, st.flatTire && Math.abs(st.speed) > 3.5 ? 0.28 : 0));
        } else {
          if (!st.airborne) st.speed *= Math.exp(-5.0 * dt);
          st.steer *= Math.exp(-6 * dt);
          sound.updateEngine(false, 0, 0);
          if (sound.updateScreech) sound.updateScreech(0);
        }

        // Ongoing mechanical leaks: oil pan & radiator drain steadily and drop real oil puddles!
        if (st.oilLeak) {
          st.oil = Math.max(0, st.oil - (Math.abs(st.speed) > 0.5 ? 1.4 : 0.35) * dt);
          st._oilDropTick -= dt;
          if (fx && fx.addOilDrop && !st.airborne && st._oilDropTick <= 0) {
            st._oilDropTick = Math.abs(st.speed) > 1.2 ? 0.22 : 1.1;
            var ox = st.x - Math.sin(st.yaw) * 0.95 + (Math.random() - 0.5) * 0.28;
            var oz = st.z - Math.cos(st.yaw) * 0.95 + (Math.random() - 0.5) * 0.28;
            fx.addOilDrop(ox, st.y, oz, Math.abs(st.speed) > 1.2 ? 0.72 : 1.05);
          }
          if (!st.engineBroken && st.oil <= 1.0) {
            st.engineBroken = true;
            notifyDmg('Sem óleo! O motor fundiu — repare na oficina.');
          }
        }
        if (st.waterLeak) {
          st.water = Math.max(0, st.water - (Math.abs(st.speed) > 0.5 ? 1.7 : 0.45) * dt);
          if (!st.engineBroken && st.water <= 1.0) {
            st.engineBroken = true;
            notifyDmg('Motor ferveu sem água! Repare na oficina.');
          }
        }

        // Metallic rim sparks / rubber dust when driving on a punctured flat tire!
        if (fx && st.flatTire && !st.airborne && Math.abs(st.speed) > 2.2) {
          st._flatSparkTick -= dt;
          if (st._flatSparkTick <= 0) {
            st._flatSparkTick = 0.09;
            var fCos = Math.cos(st.yaw), fSin = Math.sin(st.yaw);
            var flx = st.flatTire * 0.72, flz = -1.12;
            var fwx = st.x + flx * fCos + flz * fSin;
            var fwz = st.z - flx * fSin + flz * fCos;
            fx.spawnSparks(fwx, st.y + 0.08, fwz, 2, 0.45);
          }
        }

        // Emit twin rear tire skid marks & smoke clouds on ground only
        st._skidTick = (st._skidTick || 0) - dt;
        if (fx && driven && !st.airborne && (skidAmt > 0.16 || burnout > 0.16) && st._skidTick <= 0) {
          st._skidTick = isLite ? 0.082 : 0.058;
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

        var nx = st.airborne ? (st.x + st.airVx * dt) : (st.x - Math.sin(st.yaw) * st.speed * dt);
        var nz = st.airborne ? (st.z + st.airVz * dt) : (st.z - Math.cos(st.yaw) * st.speed * dt);
        var hitSpd = st.airborne ? Math.hypot(st.airVx, st.airVz) : Math.abs(st.speed);
        _unoImpactBuf.speed = hitSpd;
        _unoImpactBuf.fromX = st.x;
        _unoImpactBuf.fromZ = st.z;
        _unoImpactBuf.dirX = -Math.sin(st.yaw);
        _unoImpactBuf.dirZ = -Math.cos(st.yaw);
        _unoImpactBuf.fx = fx;
        _unoImpactBuf.sound = sound;
        var col = world.collide(nx, nz, 0.96, _unoImpactBuf);
        var hitHard = col.hit;
        var brokeProp = !!col.brokeProp;
        var hitInfo = _unoHitInfoBuf;
        hitInfo.hitFront = st.speed >= 0;
        hitInfo.hitRear = st.speed < 0;
        hitInfo.hitSide = 0;
        var hx = st.x - Math.sin(st.yaw) * Math.sign(st.speed || 1) * 1.4;
        var hz = st.z - Math.cos(st.yaw) * Math.sign(st.speed || 1) * 1.4;

        if (world.resolveRampWall) {
          var rw = world.resolveRampWall(st.x, st.z, st.y, col.x, col.z, 1.15);
          if (rw.hit) {
            col.x = rw.x; col.z = rw.z; col.hit = true; hitHard = true;
          }
        }
        if (traffic) {
          // Exact 2D OBB car-to-car collision — ZERO phantom hits when passing side-by-side!
          var tc = traffic.collideVehicles(col.x, col.z, 1.25, st.speed, null, fx, sound, st.yaw, 0.81, 1.78);
          if (tc.hit) {
            col.x = tc.x; col.z = tc.z; col.hit = true;
            if (tc.hardHit) hitHard = true;
            hitInfo.hitFront = tc.hitFront;
            hitInfo.hitRear = tc.hitRear;
            hitInfo.hitSide = tc.hitSide;
            hx = tc.hitX; hz = tc.hitZ;
          }
        }
        st.x = col.x;
        st.z = col.z;
        if (brokeProp && !hitHard && hitSpd > 2.0) {
          // Smashed through a streetlamp or tree: keep momentum with realistic slowdown & light front damage!
          var pDmg = Math.min(18, Math.max(4, Math.round(hitSpd * 1.15)));
          applyDamage(pDmg, hitInfo.hitFront, fx, hitInfo);
          st.speed *= 0.72;
          st.airVx *= 0.72;
          st.airVz *= 0.72;
          st.landDip = Math.max(st.landDip, 0.45);
          st.pitch -= 0.055;
        } else if (hitHard && hitSpd > 1.8) {
          var imp = Math.min(1.4, hitSpd / 14);
          var dmgAdd = Math.max(4, Math.round(hitSpd * 2.1));
          applyDamage(dmgAdd, hitInfo.hitFront, fx, hitInfo);
          if (sound.playCrash) sound.playCrash(imp);
          else sound.playBump(imp);
          if (fx) fx.emitCrash(hx, st.y, hz, imp);
          st.speed *= -0.28;
          st.airVx *= -0.28;
          st.airVz *= -0.28;
          st.pitch += (hitInfo.hitFront ? -0.075 : 0.075);
        }

        // === Real Ballistic Gravity & Stunt Ramp Flight Physics! ===
        var baseGround = world.groundY(st.x, st.z);
        var ramp = world.getRampAt ? world.getRampAt(st.x, st.z) : null;
        var surfY = ramp ? (baseGround + ramp.y) : baseGround;
        var rampPitch = 0;

        if (st.airborne) {
          // True weighty parabola with locked horizontal velocity + subtle air drag
          var airDrag = Math.exp(-0.08 * dt);
          st.airVx *= airDrag;
          st.airVz *= airDrag;
          st.vy -= 13.8 * dt;
          st.y += st.vy * dt;
          if (st.y <= surfY) {
            var landSp = Math.abs(st.vy);
            st.y = surfY;
            st.airborne = false;
            var hSp = Math.hypot(st.airVx, st.airVz);
            st.speed = (st.speed >= 0 ? 1 : -1) * Math.max(0, hSp * 0.94);
            st.airVx = 0;
            st.airVz = 0;
            if (landSp > 2.2) {
              var lImp = Math.min(1.25, landSp / 9.5);
              st.landDip = Math.min(1.0, lImp * 0.95);
              if (landSp > 4.2 && sound.playCrash) sound.playCrash(lImp * 0.65);
              if (fx && landSp > 3.0) fx.emitDustBurst(st.x, st.y + 0.14, st.z, Math.min(10, Math.round(landSp)));
              st.pitch -= 0.065 * lImp;
              if (landSp > 8.2) applyDamage(Math.round((landSp - 7.4) * 3.0), true, fx, { hitFront: true, hitSide: Math.random() < 0.4 ? (Math.random() < 0.5 ? -1 : 1) : 0 });
            }
            st.vy = 0;
          }
        } else if (ramp && st.y >= surfY - 0.62) {
          var fwdDot = (-Math.sin(st.yaw) * ramp.dirX + -Math.cos(st.yaw) * ramp.dirZ) * st.speed;
          if (ramp.edge && fwdDot > 3.8) {
            // Pure ballistic launch vector along ramp slope angle (no artificial catapult boost!)
            var alpha = Math.atan(ramp.slope);
            var cosA = Math.cos(alpha);
            st.vy = fwdDot * Math.sin(alpha);
            st.airVx = -Math.sin(st.yaw) * st.speed * cosA;
            st.airVz = -Math.cos(st.yaw) * st.speed * cosA;
            st.airborne = true;
            st.y = surfY + 0.06;
            if (sound.playBeep) sound.playBeep(440, 0.06);
          } else {
            st.y = surfY;
            rampPitch = Math.atan(ramp.slope) * Math.sign(fwdDot || 1);
          }
        } else if (st.y > baseGround + 0.32) {
          st.airVx = -Math.sin(st.yaw) * st.speed;
          st.airVz = -Math.cos(st.yaw) * st.speed;
          st.airborne = true;
        } else {
          st.y = baseGround;
        }

        // Suspension pitch/roll + flat-tire lean + landing compression + visible damage!
        var flatRoll = st.flatTire ? (st.flatTire * -0.075) : 0;
        var flatDrop = st.flatTire ? -0.07 : 0;
        var landDrop = -st.landDip * 0.14;
        var airHoriz = Math.max(4.5, Math.hypot(st.airVx, st.airVz));
        var airPitch = st.airborne ? Math.max(-0.38, Math.min(0.36, Math.atan2(st.vy, airHoriz))) : 0;
        var tp = st.airborne ? airPitch : (ramp ? rampPitch : (brk ? -0.042 : (thr > 0 ? (0.028 + burnout * 0.026) : 0)));
        var tr = -st.steer * Math.min(Math.abs(st.speed), 18) * 0.0052 + st.entryDip * 0.048 + flatRoll;
        st.pitch += (tp - st.pitch) * Math.min(1, dt * (st.airborne ? 6.5 : 8.5));
        st.roll += (tr - st.roll) * Math.min(1, dt * 9);
        st.entryDip *= Math.exp(-5.0 * dt);
        st.landDip *= Math.exp(-6.5 * dt);

        var dmgRatio = st.damage / 100;
        dentMat.opacity = dmgRatio * 0.78;
        dentLeftMat.opacity = Math.max(st._sideDmgL * 0.75, dmgRatio * 0.28);
        dentRightMat.opacity = Math.max(st._sideDmgR * 0.75, dmgRatio * 0.28);
        crackMat.opacity = st.damage >= 40 ? Math.min(0.88, (st.damage - 38) / 48) : 0.0;
        frontBumper.rotation.z = st.damage > 16 ? dmgRatio * 0.24 : 0;
        frontBumper.position.z = -1.83 + dmgRatio * 0.12;
        frontBumper.position.y = 0.38 - dmgRatio * 0.06;
        rearBumper.rotation.z = st.damage > 30 ? -dmgRatio * 0.18 : 0;
        // Stronger realistic front crumple squash (works visibly on real .glb AND fallback!)
        body.scale.set(1.0 + dmgRatio * 0.025, 1.0 - dmgRatio * 0.038, 1.0 - dmgRatio * 0.068);
        body.position.y = flatDrop + landDrop;

        var targetHood = st.hoodOpen ? 1.0 : (st.damage > 36 ? 0.10 + dmgRatio * 0.12 : 0.0);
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
            // Squash flat front tire vertically on procedural model
            if (st.flatTire !== 0 && i === (st.flatTire < 0 ? 0 : 1)) {
              wh.kn.scale.set(1.18, 0.72, 1.08);
            } else {
              wh.kn.scale.set(1, 1, 1);
            }
          }
        }

        var lOn = st.lightsOn && !st.hlBrokenL;
        var rOn = st.lightsOn && !st.hlBrokenR;
        var nf = typeof st.nightFactor === 'number' ? st.nightFactor : 0.35;
        headMatL.emissiveIntensity = lOn ? (2.8 + nf * 2.4) : (st.hlBrokenL ? 0.0 : 0.14);
        headMatL.color.setHex(st.hlBrokenL ? 0x26292e : 0xfff4dd);
        headMatR.emissiveIntensity = rOn ? (2.8 + nf * 2.4) : (st.hlBrokenR ? 0.0 : 0.14);
        headMatR.color.setHex(st.hlBrokenR ? 0x26292e : 0xfff4dd);
        tailRedMat.emissiveIntensity = st.tlBroken ? 0.0 : (brk ? 3.4 : (st.lightsOn ? (0.85 + nf * 0.90) : 0.18));
        tailRedMat.color.setHex(st.tlBroken ? 0x1e1d1f : 0x7f1d1d);
        revMat.emissiveIntensity = st.reversing ? 2.6 : 0.0;
        beamMat.opacity = (lOn || rOn) ? (0.025 + nf * 0.095) : 0.0;
        var spotPow = isLite ? 0 : (7 + nf * 18);
        spots[0].intensity = lOn ? spotPow : 0;
        spots[1].intensity = rOn ? spotPow : 0;
        beams[0].visible = lOn;
        beams[1].visible = rOn;

        var overheat = st.water < 25 || st.oil < 20 || st.damage > 42 || st.oilLeak || st.waterLeak || st.engineBroken;
        for (var si = 0; si < steamSprites.length; si++) {
          var item = steamSprites[si];
          item.t = (item.t + dt * (st.engineBroken ? 0.85 : 0.55)) % 1;
          item.s.visible = overheat;
          if (overheat) {
            item.s.material.color.setHex((st.engineBroken || st.oilLeak || st.damage > 60) ? 0x3b3b3d : 0xe6e6e6);
            item.s.position.y = 0.85 + item.t * 1.25;
            item.s.scale.setScalar(0.35 + item.t * (st.engineBroken ? 1.2 : 0.9));
            item.s.material.opacity = (1 - item.t) * (st.engineBroken ? 0.62 : 0.48);
          }
        }

        // Subtle locating diamond hovers over parked Uno so player always finds it easily
        beaconMesh.visible = !driven;
        if (!driven) {
          beaconMesh.rotation.y += dt * 1.9;
          beaconMesh.position.y = 2.55 + Math.sin(performance.now() * 0.004) * 0.16;
        }

        root.position.set(st.x, st.y, st.z);
        root.rotation.y = st.yaw;
        body.rotation.set(st.pitch, 0, st.roll);
      },
    };
  }

  window.createUnoS = createUnoS;
})();
