// First-Person Car Cockpit — Unobstructed Windshield, Rotating Steering Wheel, Live Gauges & Animated Hands
(function () {
  'use strict';

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  function createCockpit(scene, tex) {
    var root = new THREE.Group();
    root.visible = false;
    scene.add(root);

    // Reusable temp vectors/matrices (zero GC in loop)
    var _vL = new THREE.Vector3();
    var _vR = new THREE.Vector3();
    var _vHandTarget = new THREE.Vector3();
    var _vTmp = new THREE.Vector3();

    var _ckPerf = window.__UNO_PERF || {};
    var _ckFast = !!(_ckPerf.isMobile || _ckPerf.isSoftwareGl);
    var pNorm = (!_ckFast && tex && tex.plastic) ? tex.plastic.normalMap : null;
    var pRough = (!_ckFast && tex && tex.plastic) ? tex.plastic.roughnessMap : null;
    var mNorm = (!_ckFast && tex && tex.metal) ? tex.metal.normalMap : null;
    var mRough = (!_ckFast && tex && tex.metal) ? tex.metal.roughnessMap : null;
    var fNorm = (!_ckFast && tex && tex.fabricNormal) ? tex.fabricNormal : null;
    var flakeNorm = (!_ckFast && tex && tex.paintFlakeNormal) ? tex.paintFlakeNormal : null;

    // === PBR Interior Materials ===
    var dashMat = new THREE.MeshStandardMaterial({
      color: 0x201e1d,
      normalMap: pNorm,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: pRough,
      roughness: pRough ? 1.0 : 0.84,
      metalness: 0.04,
    });
    var dashTrimMat = new THREE.MeshStandardMaterial({
      color: 0x2f2b29,
      normalMap: pNorm,
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughnessMap: pRough,
      roughness: pRough ? 0.85 : 0.62,
      metalness: 0.16,
    });
    var pillarMat = new THREE.MeshStandardMaterial({
      color: 0x161413,
      normalMap: fNorm,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.88,
      metalness: 0.04,
    });
    var rubberMat = new THREE.MeshStandardMaterial({
      color: 0x18181b,
      normalMap: pNorm,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.82,
      metalness: 0.06,
    });
    var chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e6ec,
      normalMap: mNorm,
      normalScale: new THREE.Vector2(0.25, 0.25),
      roughnessMap: mRough,
      roughness: mRough ? 0.60 : 0.16,
      metalness: 0.96,
      envMapIntensity: 1.6,
    });
    var hoodMat = _ckFast
      ? new THREE.MeshStandardMaterial({ color: 0x6b141a, roughness: 0.20, metalness: 0.68, envMapIntensity: 1.25 })
      : new THREE.MeshPhysicalMaterial({
          color: 0x6b141a,
          roughness: 0.20,
          metalness: 0.78,
          clearcoat: 1.0,
          clearcoatRoughness: 0.045,
          iridescence: 0.20,
          iridescenceIOR: 1.38,
          iridescenceThicknessRange: [180, 380],
          normalMap: flakeNorm,
          normalScale: new THREE.Vector2(0.08, 0.08),
          envMapIntensity: 1.65,
        });
    var hornPadMat = new THREE.MeshStandardMaterial({
      color: 0x272322,
      normalMap: pNorm,
      normalScale: new THREE.Vector2(0.50, 0.50),
      roughnessMap: pRough,
      roughness: pRough ? 0.95 : 0.68,
      metalness: 0.08,
    });
    var hazardMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626, emissive: 0xef4444, emissiveIntensity: 1.2, roughness: 0.30, metalness: 0.12,
    });
    var shirtMat = new THREE.MeshStandardMaterial({
      color: 0x5c646d,
      normalMap: fNorm,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.90,
      metalness: 0.0,
    });
    var skinMat = new THREE.MeshStandardMaterial({ color: 0xc28e6b, roughness: 0.56, metalness: 0.02 });
    var emblemMat = new THREE.MeshStandardMaterial({
      color: 0xf5b922,
      normalMap: mNorm,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughness: 0.22,
      metalness: 0.92,
      envMapIntensity: 1.5,
    });
    var mirrorMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1, roughness: 0.03, metalness: 1.0, envMapIntensity: 1.85,
    });
    var radioGlowMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 1.25, roughness: 0.25,
    });
    var glassEdgeMat = _ckFast
      ? new THREE.MeshStandardMaterial({
          color: 0xdbeafe, roughness: 0.08, metalness: 0.18, transparent: true, opacity: 0.07, depthWrite: false,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0xdbeafe, roughness: 0.04, metalness: 0.12, clearcoat: 1.0, ior: 1.52,
          transparent: true, opacity: 0.08, depthWrite: false, envMapIntensity: 1.65,
        });

    // Subtle cockpit fill light so gauges & hands read nicely at night without washing the street
    var dashLight = new THREE.PointLight(0xffcf88, 0.35, 2.2, 2);
    dashLight.position.set(-0.22, 1.05, -0.25);
    root.add(dashLight);

    // === 1. Sculpted Exterior Hood (visible right ahead past windshield base) ===
    var hoodGroup = new THREE.Group();
    var hoodMain = new THREE.Mesh(new THREE.BoxGeometry(1.50, 0.08, 1.18), hoodMat);
    hoodMain.position.set(0, 0.77, -1.55);
    hoodMain.rotation.x = 0.045;
    hoodGroup.add(hoodMain);

    var hoodRidgeL = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.022, 1.08), hoodMat);
    hoodRidgeL.position.set(-0.48, 0.82, -1.52);
    hoodRidgeL.rotation.x = 0.045;
    hoodGroup.add(hoodRidgeL);
    var hoodRidgeR = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.022, 1.08), hoodMat);
    hoodRidgeR.position.set(0.48, 0.82, -1.52);
    hoodRidgeR.rotation.x = 0.045;
    hoodGroup.add(hoodRidgeR);

    var cowl = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.06, 0.18), pillarMat);
    cowl.position.set(0, 0.815, -0.96);
    hoodGroup.add(cowl);
    root.add(hoodGroup);

    // === 2. Windshield Frame (Slim A-Pillars + Header + Rearview Mirror) ===
    var aPillarGeo = new THREE.BoxGeometry(0.055, 0.74, 0.062);
    var pL = new THREE.Mesh(aPillarGeo, pillarMat);
    pL.position.set(-0.74, 1.16, -0.78);
    pL.rotation.set(0.56, 0, -0.11);
    root.add(pL);
    var pR = new THREE.Mesh(aPillarGeo, pillarMat);
    pR.position.set(0.74, 1.16, -0.78);
    pR.rotation.set(0.56, 0, 0.11);
    root.add(pR);

    var roofHeader = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.068, 0.14), pillarMat);
    roofHeader.position.set(0, 1.48, -0.58);
    root.add(roofHeader);

    // Very faint windshield sheen (never blocks the street)
    var windshieldTint = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.68), glassEdgeMat);
    windshieldTint.position.set(0, 1.16, -0.79);
    windshieldTint.rotation.x = 0.56;
    windshieldTint.renderOrder = 1;
    root.add(windshieldTint);

    // Rearview mirror hanging from header
    var rvStem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.09, 6), pillarMat);
    rvStem.position.set(0, 1.41, -0.60);
    root.add(rvStem);
    var rvCase = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.056, 0.026), pillarMat);
    rvCase.position.set(0, 1.355, -0.58);
    rvCase.rotation.y = 0.08;
    root.add(rvCase);
    var rvGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.042), mirrorMat);
    rvGlass.position.set(0, 1.355, -0.566);
    rvGlass.rotation.y = 0.08;
    root.add(rvGlass);

    // Low side door sills / mirror hints for grounding
    var sillL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.90), pillarMat);
    sillL.position.set(-0.78, 0.78, -0.25);
    root.add(sillL);
    var sideMirrorL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.085, 0.05), hoodMat);
    sideMirrorL.position.set(-0.88, 0.91, -0.68);
    sideMirrorL.rotation.y = 0.25;
    root.add(sideMirrorL);

    // === 3. Layered Dashboard (Painel) ===
    var dashBase = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.26, 0.42), dashMat);
    dashBase.position.set(0, 0.74, -0.73);
    root.add(dashBase);

    var dashTopPad = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.05, 0.44), dashTrimMat);
    dashTopPad.position.set(0, 0.875, -0.74);
    dashTopPad.rotation.x = 0.06;
    root.add(dashTopPad);

    // Driver Instrument Binnacle (recessed hood right in front of left-hand driver)
    var binnacleTop = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.042, 0.24), dashTrimMat);
    binnacleTop.position.set(-0.34, 0.965, -0.66);
    binnacleTop.rotation.x = 0.08;
    root.add(binnacleTop);
    var binnacleL = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.13, 0.22), dashTrimMat);
    binnacleL.position.set(-0.54, 0.90, -0.66);
    root.add(binnacleL);
    var binnacleR = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.13, 0.22), dashTrimMat);
    binnacleR.position.set(-0.14, 0.90, -0.66);
    root.add(binnacleR);

    // Side & center air vents
    [-0.64, -0.02, 0.14, 0.62].forEach(function (vx) {
      var vent = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.055, 0.02), pillarMat);
      vent.position.set(vx, 0.825, -0.52);
      root.add(vent);
    });

    // Hazard button (center dash)
    var hazardBtn = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.028, 0.022), hazardMat);
    hazardBtn.position.set(0.06, 0.865, -0.525);
    root.add(hazardBtn);

    // Classic car stereo / radio screen
    var radioFrame = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.078, 0.024), pillarMat);
    radioFrame.position.set(0.06, 0.755, -0.522);
    root.add(radioFrame);
    var radioScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.034), radioGlowMat);
    radioScreen.position.set(0.04, 0.758, -0.508);
    root.add(radioScreen);

    // === 4. Live Analog Instrument Cluster (CanvasTexture) ===
    var gaugeCanvas = document.createElement('canvas');
    gaugeCanvas.width = 512;
    gaugeCanvas.height = 192;
    var gCtx = gaugeCanvas.getContext('2d');
    var gaugeTex = new THREE.CanvasTexture(gaugeCanvas);
    gaugeTex.colorSpace = THREE.SRGBColorSpace;
    var gaugeMat = new THREE.MeshBasicMaterial({ map: gaugeTex });
    var gaugePlane = new THREE.Mesh(new THREE.PlaneGeometry(0.365, 0.125), gaugeMat);
    gaugePlane.position.set(-0.34, 0.892, -0.595);
    gaugePlane.rotation.x = -0.18;
    root.add(gaugePlane);

    var lastGaugeKey = '';
    function drawDial(cx, cy, r, frac, label, maxTxt, isRedline) {
      gCtx.save();
      gCtx.beginPath();
      gCtx.arc(cx, cy, r, 0, Math.PI * 2);
      gCtx.fillStyle = '#0d0c0b';
      gCtx.fill();
      gCtx.lineWidth = 3;
      gCtx.strokeStyle = '#3f3a34';
      gCtx.stroke();

      // Tick marks from 135 deg to 405 deg
      var a0 = Math.PI * 0.75;
      var sweep = Math.PI * 1.5;
      for (var t = 0; t <= 10; t++) {
        var ang = a0 + (t / 10) * sweep;
        var ri = t % 2 === 0 ? r - 14 : r - 9;
        gCtx.beginPath();
        gCtx.moveTo(cx + Math.cos(ang) * ri, cy + Math.sin(ang) * ri);
        gCtx.lineTo(cx + Math.cos(ang) * (r - 4), cy + Math.sin(ang) * (r - 4));
        gCtx.lineWidth = t % 2 === 0 ? 3 : 1.5;
        gCtx.strokeStyle = (isRedline && t >= 8) ? '#ef4444' : '#fde68a';
        gCtx.stroke();
      }
      gCtx.font = 'bold 14px sans-serif';
      gCtx.fillStyle = '#d6d3d1';
      gCtx.textAlign = 'center';
      gCtx.fillText(label, cx, cy + r * 0.42);
      gCtx.font = 'bold 11px sans-serif';
      gCtx.fillStyle = '#a8a29e';
      gCtx.fillText(maxTxt, cx, cy + r * 0.62);

      // Sweeping orange/red needle
      var na = a0 + clamp(frac, 0, 1) * sweep;
      gCtx.beginPath();
      gCtx.moveTo(cx, cy);
      gCtx.lineTo(cx + Math.cos(na) * (r - 12), cy + Math.sin(na) * (r - 12));
      gCtx.lineWidth = 3.5;
      gCtx.strokeStyle = '#f97316';
      gCtx.stroke();

      gCtx.beginPath();
      gCtx.arc(cx, cy, 6, 0, Math.PI * 2);
      gCtx.fillStyle = '#e5e7eb';
      gCtx.fill();
      gCtx.restore();
    }

    function updateGauges(kmh, rpmFrac, fuelFrac, gearStr, lightsOn, handbrake, warnOil) {
      var kRounded = Math.round(kmh);
      var rRounded = Math.round(rpmFrac * 40);
      var fRounded = Math.round(fuelFrac * 20);
      var key = kRounded + '|' + rRounded + '|' + fRounded + '|' + gearStr + '|' + (lightsOn ? 1 : 0) + (handbrake ? 1 : 0) + (warnOil ? 1 : 0);
      if (key === lastGaugeKey) return;
      lastGaugeKey = key;

      gCtx.fillStyle = '#171412';
      gCtx.fillRect(0, 0, 512, 192);

      drawDial(118, 98, 74, kmh / 180, kRounded + ' km/h', 'VELOC.', false);
      drawDial(394, 98, 74, rpmFrac, 'RPM', 'x1000', true);

      // Center Gear Box + Fuel Bar + Warning Icons
      gCtx.fillStyle = '#09090b';
      gCtx.strokeStyle = '#f5b922';
      gCtx.lineWidth = 2;
      gCtx.fillRect(220, 32, 72, 62);
      gCtx.strokeRect(220, 32, 72, 62);
      gCtx.font = 'bold 38px sans-serif';
      gCtx.fillStyle = '#fde68a';
      gCtx.textAlign = 'center';
      gCtx.textBaseline = 'middle';
      gCtx.fillText(String(gearStr || 'N'), 256, 64);

      // Fuel mini bar
      gCtx.textBaseline = 'alphabetic';
      gCtx.font = 'bold 12px sans-serif';
      gCtx.fillStyle = '#d6d3d1';
      gCtx.fillText('COMB', 256, 120);
      gCtx.fillStyle = '#292524';
      gCtx.fillRect(216, 126, 80, 12);
      gCtx.fillStyle = fuelFrac < 0.2 ? '#ef4444' : '#f59e0b';
      gCtx.fillRect(216, 126, Math.round(80 * clamp(fuelFrac, 0, 1)), 12);

      // Warning dots
      gCtx.fillStyle = lightsOn ? '#22c55e' : '#292524';
      gCtx.beginPath(); gCtx.arc(224, 158, 7, 0, Math.PI * 2); gCtx.fill();
      gCtx.fillStyle = handbrake ? '#ef4444' : '#292524';
      gCtx.beginPath(); gCtx.arc(256, 158, 7, 0, Math.PI * 2); gCtx.fill();
      gCtx.fillStyle = warnOil ? '#f59e0b' : '#292524';
      gCtx.beginPath(); gCtx.arc(288, 158, 7, 0, Math.PI * 2); gCtx.fill();

      gaugeTex.needsUpdate = true;
    }

    // === 5. Sculpted 3-Spoke Steering Wheel (Volante) ===
    var steerColGroup = new THREE.Group();
    steerColGroup.position.set(-0.34, 0.84, -0.45);
    steerColGroup.rotation.x = 0.38; // tilts top toward driver naturally
    root.add(steerColGroup);

    var columnTube = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.046, 0.22, 12), pillarMat);
    columnTube.rotation.x = Math.PI / 2;
    columnTube.position.set(0, 0, -0.10);
    steerColGroup.add(columnTube);

    // Turn signal stalk
    var stalkL = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.010, 0.14, 8), pillarMat);
    stalkL.rotation.z = Math.PI / 2;
    stalkL.position.set(-0.085, 0.01, -0.05);
    steerColGroup.add(stalkL);

    // Rotating wheel pivot
    var wheelPivot = new THREE.Group();
    steerColGroup.add(wheelPivot);

    var rimRadius = 0.172;
    var wheelRim = new THREE.Mesh(new THREE.TorusGeometry(rimRadius, 0.020, 14, 36), rubberMat);
    wheelPivot.add(wheelRim);

    // Subtle top racing stripe / center marker on wheel rim so turn amount reads super clearly!
    var topMarker = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.044, 0.044), emblemMat);
    topMarker.position.set(0, rimRadius, 0);
    wheelPivot.add(topMarker);

    // 3 sculpted spokes
    var spokeL = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.032, 0.022), dashTrimMat);
    spokeL.position.set(-0.082, -0.018, -0.004);
    spokeL.rotation.z = 0.16;
    wheelPivot.add(spokeL);
    var spokeR = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.032, 0.022), dashTrimMat);
    spokeR.position.set(0.082, -0.018, -0.004);
    spokeR.rotation.z = -0.16;
    wheelPivot.add(spokeR);
    var spokeB = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.145, 0.022), dashTrimMat);
    spokeB.position.set(0, -0.086, -0.004);
    wheelPivot.add(spokeB);

    // Center horn pad (pushes inward when honking!)
    var hornPadGroup = new THREE.Group();
    var hornHub = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.072, 0.034, 18), hornPadMat);
    hornHub.rotation.x = Math.PI / 2;
    hornPadGroup.add(hornHub);
    var hornEmblem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.008, 16), emblemMat);
    hornEmblem.rotation.x = Math.PI / 2;
    hornEmblem.position.z = 0.018;
    hornPadGroup.add(hornEmblem);
    wheelPivot.add(hornPadGroup);

    // Grip anchor points on the rim (in wheelPivot local space!)
    var gripLeftLocal = new THREE.Vector3(-rimRadius * 0.94, rimRadius * 0.34, 0.012);
    var gripRightLocal = new THREE.Vector3(rimRadius * 0.94, rimRadius * 0.34, 0.012);
    var hornTargetLocal = new THREE.Vector3(0.012, 0.0, 0.048);

    // === 6. Center Console & Moving Gear Shifter ===
    var consoleBase = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.62), dashMat);
    consoleBase.position.set(0.02, 0.56, -0.44);
    root.add(consoleBase);

    var shifterPivot = new THREE.Group();
    shifterPivot.position.set(0.02, 0.66, -0.44);
    root.add(shifterPivot);

    var bootMesh = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.075, 10), rubberMat);
    bootMesh.position.y = 0.035;
    shifterPivot.add(bootMesh);

    var shaftMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.009, 0.16, 8), chromeMat);
    shaftMesh.position.y = 0.105;
    shifterPivot.add(shaftMesh);

    var knobMesh = new THREE.Mesh(new THREE.SphereGeometry(0.028, 14, 10), rubberMat);
    knobMesh.position.y = 0.195;
    shifterPivot.add(knobMesh);

    var shifterHandWorld = new THREE.Vector3(0.02, 0.855, -0.44);

    // === 7. Windshield Wipers (active in rain!) ===
    var wiperPivotL = new THREE.Group();
    wiperPivotL.position.set(-0.50, 0.84, -0.90);
    var wArmL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.014, 0.014), pillarMat);
    wArmL.position.set(0.22, 0, 0);
    wiperPivotL.add(wArmL);
    root.add(wiperPivotL);

    var wiperPivotR = new THREE.Group();
    wiperPivotR.position.set(0.06, 0.84, -0.90);
    var wArmR = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.014, 0.014), pillarMat);
    wArmR.position.set(0.22, 0, 0);
    wiperPivotR.add(wArmR);
    root.add(wiperPivotR);

    // === 8. Animated Driver Hands & Forearms ===
    function buildDriverArm(side) {
      // Shoulder/elbow origin pinned low behind camera view so forearm extends cleanly to wheel
      var arm = new THREE.Group();
      var sleeveGeo = new THREE.CylinderGeometry(0.044, 0.056, 0.34, 10);
      sleeveGeo.translate(0, 0.17, 0);
      sleeveGeo.rotateX(Math.PI / 2);
      var sleeve = new THREE.Mesh(sleeveGeo, shirtMat);
      arm.add(sleeve);

      var wristGeo = new THREE.CylinderGeometry(0.032, 0.040, 0.14, 10);
      wristGeo.translate(0, 0.07, 0);
      wristGeo.rotateX(Math.PI / 2);
      var wrist = new THREE.Mesh(wristGeo, skinMat);
      wrist.position.z = 0.30;
      arm.add(wrist);

      // Sculpted palm & fingers wrapping rim
      var hand = new THREE.Group();
      var palm = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.062, 0.082), skinMat);
      hand.add(palm);
      var thumb = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.042, 0.046), skinMat);
      thumb.position.set(-side * 0.034, 0.024, -0.012);
      thumb.rotation.z = side * 0.45;
      hand.add(thumb);
      var knuckles = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.028, 0.032), skinMat);
      knuckles.position.set(0, 0.022, 0.034);
      hand.add(knuckles);
      root.add(hand);
      root.add(arm);

      return { arm: arm, hand: hand, cur: new THREE.Vector3() };
    }

    var leftArm = buildDriverArm(-1);
    var rightArm = buildDriverArm(1);
    var lShoulder = new THREE.Vector3(-0.62, 0.80, -0.06);
    var rShoulder = new THREE.Vector3(-0.04, 0.78, -0.06);

    function aimArm(drvArm, shoulder, handPos) {
      drvArm.hand.position.copy(handPos);
      var dx = handPos.x - shoulder.x;
      var dy = handPos.y - shoulder.y;
      var dz = handPos.z - shoulder.z;
      var dist = Math.hypot(dx, dy, dz) || 1;
      drvArm.arm.position.copy(shoulder);
      drvArm.arm.quaternion.setFromUnitVectors(
        _vTmp.set(0, 0, 1),
        _vHandTarget.set(dx / dist, dy / dist, dz / dist)
      );
      var stretch = clamp(dist / 0.44, 0.65, 1.35);
      drvArm.arm.scale.set(1, 1, stretch);
    }

    // Dynamic animation state
    var wheelAngle = 0;
    var hornT = 0;
    var shiftT = 0;
    var lastGear = '';
    var wiperPhase = 0;
    var camNod = 0;
    var curLookYaw = 0;
    var curLookPitch = 0;

    return {
      root: root,
      setVisible: function (vis) {
        root.visible = !!vis;
        if (!vis) {
          hornT = 0;
          shiftT = 0;
        }
      },
      setColors: function (hoodHex, shirtHex, isUno) {
        if (hoodHex != null) hoodMat.color.setHex(hoodHex);
        if (shirtHex != null) shirtMat.color.setHex(shirtHex);
        emblemMat.color.setHex(isUno ? 0xf5b922 : 0xcbd5e1);
      },
      triggerHorn: function () {
        hornT = 0.46;
      },
      triggerShift: function () {
        shiftT = 0.48;
      },
      resetLook: function () {
        curLookYaw = 0;
        curLookPitch = 0;
      },
      update: function (dt, info, camera) {
        if (!root.visible) return;

        var steer = clamp(info.steer || 0, -1, 1);
        var speed = info.speed || 0;
        var absSp = Math.abs(speed);
        var kmh = absSp * 3.6;
        var gear = info.gear || (speed < -0.5 ? 'R' : (absSp < 0.5 ? 'N' : (kmh < 25 ? '1' : kmh < 52 ? '2' : kmh < 84 ? '3' : '4')));
        if (gear !== lastGear) {
          if (lastGear && (info.isCar !== false)) shiftT = 0.44;
          lastGear = gear;
        }

        if (hornT > 0) hornT = Math.max(0, hornT - dt);
        if (shiftT > 0) shiftT = Math.max(0, shiftT - dt);

        // Anchor cockpit cleanly to vehicle chassis (with gentle speed vibration tremor)
        var vib = absSp > 2 ? Math.sin(performance.now() * 0.048) * Math.min(0.004, absSp * 0.00014) : 0;
        root.position.set(info.x, (info.y || 0) + vib, info.z);
        root.rotation.order = 'YXZ';
        root.rotation.y = info.yaw || 0;
        root.rotation.x = (info.pitch || 0) * 0.85;
        root.rotation.z = (info.roll || 0) * 0.75;

        // Smooth wheel turn (left steer > 0 => counter-clockwise +Z rotation!)
        var targetWheel = steer * 2.15;
        wheelAngle = lerp(wheelAngle, targetWheel, Math.min(1, dt * 15));
        wheelPivot.rotation.z = wheelAngle + (absSp > 8 ? Math.sin(performance.now() * 0.06) * 0.008 : 0);

        // Horn pad depression bounce when honking!
        var hornEnv = hornT > 0 ? Math.sin((hornT / 0.46) * Math.PI) : 0;
        var hornPush = hornEnv > 0.35 ? Math.sin(((hornEnv - 0.35) / 0.65) * Math.PI) : 0;
        hornPadGroup.position.z = -hornPush * 0.016;

        // Shifter physical position per gear
        var gx = 0, gz = 0;
        if (gear === '1') { gx = -0.18; gz = -0.22; }
        else if (gear === '2') { gx = -0.18; gz = 0.22; }
        else if (gear === '3') { gx = 0.0; gz = -0.22; }
        else if (gear === '4') { gx = 0.0; gz = 0.22; }
        else if (gear === 'R') { gx = 0.20; gz = 0.22; }
        shifterPivot.rotation.z = lerp(shifterPivot.rotation.z, -gx, Math.min(1, dt * 14));
        shifterPivot.rotation.x = lerp(shifterPivot.rotation.x, gz, Math.min(1, dt * 14));

        // Ensure local matrices updated before transforming rim grip anchors
        root.updateMatrixWorld(true);

        // Left hand always tracks 9:30 grip on wheel rim
        _vL.copy(gripLeftLocal);
        wheelPivot.localToWorld(_vL);
        root.worldToLocal(_vL);
        if (leftArm.cur.lengthSq() < 0.001) leftArm.cur.copy(_vL);
        leftArm.cur.lerp(_vL, Math.min(1, dt * 22));
        aimArm(leftArm, lShoulder, leftArm.cur);

        // Right hand tracks 2:30 grip — OR reaches to horn pad — OR dips to gear shifter!
        _vR.copy(gripRightLocal);
        if (hornT > 0) {
          _vTmp.copy(hornTargetLocal);
          _vTmp.z -= hornPush * 0.022;
          _vR.lerp(_vTmp, clamp(hornEnv * 1.45, 0, 1));
          wheelPivot.localToWorld(_vR);
          root.worldToLocal(_vR);
        } else {
          wheelPivot.localToWorld(_vR);
          root.worldToLocal(_vR);
          if (shiftT > 0) {
            var sEnv = Math.sin((shiftT / 0.44) * Math.PI);
            shifterHandWorld.set(0.02 - shifterPivot.rotation.z * 0.16, 0.855, -0.44 + shifterPivot.rotation.x * 0.16);
            _vR.lerp(shifterHandWorld, clamp(sEnv * 1.35, 0, 1));
          }
        }
        if (rightArm.cur.lengthSq() < 0.001) rightArm.cur.copy(_vR);
        rightArm.cur.lerp(_vR, Math.min(1, dt * 20));
        aimArm(rightArm, rShoulder, rightArm.cur);

        // Animated wipers during rain
        var wet = info.wetness || 0;
        if (wet > 0.25) {
          wiperPhase += dt * (2.6 + wet * 2.2);
          var wa = 0.12 + (Math.sin(wiperPhase) * 0.5 + 0.5) * 1.15;
          wiperPivotL.rotation.z = wa;
          wiperPivotR.rotation.z = wa;
        } else {
          wiperPivotL.rotation.z = lerp(wiperPivotL.rotation.z, 0.06, Math.min(1, dt * 6));
          wiperPivotR.rotation.z = lerp(wiperPivotR.rotation.z, 0.06, Math.min(1, dt * 6));
        }

        // Night cockpit illumination + radio glow pulse
        var nf = info.nightFactor || 0;
        dashLight.intensity = 0.22 + nf * 0.95;
        if (info.musicPlaying) {
          var beat = 0.5 + 0.5 * Math.sin(performance.now() * 0.012);
          radioGlowMat.color.setHSL(0.08 + beat * 0.05, 0.95, 0.48 + beat * 0.2);
          radioGlowMat.emissive.copy(radioGlowMat.color);
          radioGlowMat.emissiveIntensity = 1.25 + beat * 1.15;
        } else {
          radioGlowMat.color.setHex(nf > 0.4 ? 0xb45309 : 0x57534e);
          radioGlowMat.emissive.setHex(nf > 0.4 ? 0xd97706 : 0x292524);
          radioGlowMat.emissiveIntensity = 0.35 + nf * 1.05;
        }

        // Update live gauges texture
        var rpmFrac = clamp(0.14 + (kmh % 38) / 48 + (info.throttle ? 0.22 : 0), 0.12, 0.98);
        updateGauges(
          kmh,
          rpmFrac,
          info.fuelFrac != null ? info.fuelFrac : 0.75,
          gear,
          !!info.lightsOn,
          !!info.handbrake,
          !!info.warnOil
        );

        // Position player eye camera inside driver seat looking out the clear windshield!
        var targetNod = (info.braking ? 0.032 : (info.throttle ? -0.022 : 0));
        camNod = lerp(camNod, targetNod, Math.min(1, dt * 8));

        var tgtLookY = clamp(info.lookYaw || 0, -1.25, 1.25);
        var tgtLookP = clamp(info.lookPitch || 0, -0.35, 0.42);
        curLookYaw = lerp(curLookYaw, tgtLookY, Math.min(1, dt * 12));
        curLookPitch = lerp(curLookPitch, tgtLookP, Math.min(1, dt * 12));

        // Slight head lean into turns makes driving feel alive!
        var headLeanX = steer * 0.045;
        _vTmp.set(-0.34 + headLeanX, 1.225 + vib * 0.6, 0.04 + camNod);
        root.localToWorld(_vTmp);
        camera.position.copy(_vTmp);

        // Look ahead out through windshield (+ slight left/right glance from drag look)
        var lookDist = 18.0;
        var lx = -0.34 - Math.sin(curLookYaw) * lookDist;
        var ly = 1.09 + Math.sin(curLookPitch) * lookDist * 0.68;
        var lz = 0.04 - Math.cos(curLookYaw) * lookDist;
        _vTmp.set(lx, ly, lz);
        root.localToWorld(_vTmp);
        camera.lookAt(_vTmp);
      },
    };
  }

  window.createCockpit = createCockpit;
})();
