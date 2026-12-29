(function (global) {
  'use strict';

  function buildGarage(scene, renderer, isSoftwareGl, tex, isMobile) {
    const g = new THREE.Group();
    scene.add(g);

    const ROAD_HALF = 220;

    // Realistic sunny Brazilian afternoon sky & horizon haze
    scene.background = new THREE.Color(0x9bc3e2);
    scene.fog = new THREE.Fog(0xaacde5, isMobile ? 24 : 32, isMobile ? 88 : 112);

    // Lighting rig (warm sun + cool sky/earth bounce + garage ceiling lamp)
    const hemi = new THREE.HemisphereLight(0xf0f7ff, 0x6b5642, 0.95);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff0d4, 1.38);
    sun.position.set(16, 24, -28);
    if (!isSoftwareGl) {
      sun.castShadow = true;
      const sz = isMobile ? 1024 : 2048;
      sun.shadow.mapSize.set(sz, sz);
      sun.shadow.camera.near = 2;
      sun.shadow.camera.far = 70;
      sun.shadow.camera.left = -20;
      sun.shadow.camera.right = 20;
      sun.shadow.camera.top = 20;
      sun.shadow.camera.bottom = -20;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.03;
    }
    scene.add(sun);

    const fill = new THREE.DirectionalLight(0xb8d4f2, 0.46);
    fill.position.set(-10, 7, 14);
    scene.add(fill);

    const bulb = new THREE.PointLight(0xfff0cc, 0.85, 13, 1.6);
    bulb.position.set(0, 3.05, 0.2);
    scene.add(bulb);

    const std = (color, rough, metal, extra) => new THREE.MeshStandardMaterial(Object.assign({
      color,
      roughness: rough,
      metalness: metal || 0
    }, extra));

    const addBox = (w, h, d, mat, x, y, z, parent, name, rx, ry, rz, cast) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      if (rx) m.rotation.x = rx;
      if (ry) m.rotation.y = ry;
      if (rz) m.rotation.z = rz;
      m.receiveShadow = !isMobile;
      m.castShadow = cast !== undefined ? cast : !isMobile;
      if (name) m.userData.n = name;
      (parent || g).add(m);
      return m;
    };

    const makeSign = (text, sub, bg, fg, subFg) => {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = sub ? 128 : 96;
      const ctx = c.getContext('2d');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.strokeStyle = fg;
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, c.width - 8, c.height - 8);
      ctx.fillStyle = fg;
      ctx.font = sub ? 'bold 44px sans-serif' : 'bold 42px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 256, sub ? 46 : 48);
      if (sub) {
        ctx.fillStyle = subFg || '#ffffff';
        ctx.font = 'bold 22px sans-serif';
        ctx.fillText(sub, 256, 94);
      }
      const t = new THREE.CanvasTexture(c);
      tex.configureTex(t, renderer, true);
      return new THREE.MeshBasicMaterial({ map: t });
    };

    // Realistic Procedural Textures
    const tileTex = tex.makeTerracottaTileTexture(renderer);
    const wallRose = tex.makePlasterWallTexture(renderer, '#b58d86');
    const wallGray = tex.makePlasterWallTexture(renderer, '#8e9296');
    const brickMap = tex.makeBrickTexture(renderer);
    const asphaltMap = tex.makeAsphaltTexture(renderer);
    const grassMap = tex.makeGrassTexture(renderer);
    const concreteMap = tex.makeConcreteTexture(renderer);
    const barkMap = tex.makeBarkTexture(renderer);
    const leafMap = tex.makeLeafClusterTexture(renderer);
    const roofMap = tex.makeCorrugatedTexture(renderer);

    // === 1. GARAGE INTERIOR (Terracotta "lajotas") ===
    const garFloorMat = std(0xffffff, 0.78, 0.02, {
      map: tileTex.map,
      bumpMap: isMobile ? null : tileTex.bumpMap,
      bumpScale: 0.018
    });
    addBox(10.4, 0.1, 10.6, garFloorMat, 0, -0.05, 0.6, g, null, 0, 0, 0, false);

    const padMat = std(0x303236, 0.9, 0.02);
    const stripeMat = std(0xdca718, 0.55, 0.05);
    for (const x of [-0.74, 0.74]) {
      addBox(0.52, 0.018, 4.3, padMat, x, 0.009, 0, g, null, 0, 0, 0, false);
      addBox(0.055, 0.02, 4.4, stripeMat, x * 1.46, 0.01, 0, g, null, 0, 0, 0, false);
    }

    const roseMat = std(0xffffff, 0.9, 0, { map: wallRose });
    const grayWallMat = std(0xffffff, 0.88, 0, { map: wallGray });
    const brickMat = std(0xffffff, 0.92, 0, { map: brickMap });
    const darkMetal = std(0x282b2f, 0.52, 0.65);

    addBox(10.4, 3.6, 0.25, roseMat, 0, 1.8, 5.8, g, null, 0, 0, 0, true);
    addBox(0.25, 3.6, 10.8, grayWallMat, -5.2, 1.8, 0.5, g, null, 0, 0, 0, true);
    addBox(0.25, 3.6, 10.8, roseMat, 5.2, 1.8, 0.5, g, null, 0, 0, 0, true);
    addBox(1.8, 3.6, 0.3, brickMat, -4.3, 1.8, -4.6, g, null, 0, 0, 0, true);
    addBox(1.8, 3.6, 0.3, brickMat, 4.3, 1.8, -4.6, g, null, 0, 0, 0, true);
    addBox(10.6, 0.45, 0.32, darkMetal, 0, 3.38, -4.6, g, null, 0, 0, 0, false);

    // Open gate leaves
    const gateMat = std(0x3a4046, 0.48, 0.72);
    for (const side of [-1, 1]) {
      const gate = new THREE.Group();
      gate.position.set(side * 3.35, 0, -4.75);
      gate.rotation.y = side * -1.15;
      addBox(0.06, 2.9, 1.75, gateMat, side * 0.05, 1.5, -0.88, gate, null, 0, 0, 0, false);
      for (let i = 0; i < 6; i++) {
        addBox(0.04, 2.75, 0.04, darkMetal, side * 0.08, 1.5, -0.22 - i * 0.26, gate, null, 0, 0, 0, false);
      }
      g.add(gate);
    }

    // Roof + exposed beams + fluorescent lamp
    const roofMat = std(0xffffff, 0.65, 0.35, { map: roofMap, side: THREE.DoubleSide });
    addBox(10.8, 0.08, 11.4, roofMat, 0, 3.66, 0.55, g, null, 0, 0, 0, !isMobile);
    const beamMat = std(0x4a3527, 0.85, 0.05);
    for (const z of [-3.8, -1.6, 0.6, 2.8, 5.0]) {
      addBox(10.4, 0.14, 0.1, beamMat, 0, 3.48, z, g, null, 0, 0, 0, false);
    }
    addBox(1.5, 0.07, 0.18, std(0xd8dde2, 0.4, 0.3), 0, 3.38, -0.1, g, null, 0, 0, 0, false);
    addBox(1.38, 0.03, 0.12, new THREE.MeshBasicMaterial({ color: 0xfff8dc }), 0, 3.34, -0.1, g, null, 0, 0, 0, false);

    // Back window + bars
    addBox(2.2, 0.95, 0.06, new THREE.MeshBasicMaterial({ color: 0xcbe5f8 }), -2.6, 2.05, 5.65, g, null, 0, 0, 0, false);
    for (let i = 0; i < 6; i++) {
      addBox(0.04, 0.98, 0.08, darkMetal, -3.5 + i * 0.36, 2.05, 5.62, g, null, 0, 0, 0, false);
    }

    // Spare tire rack on back right wall
    const tireMat = std(0x16171a, 0.88, 0.05);
    const rackMat = std(0x42474e, 0.55, 0.65);
    for (const y of [0.55, 1.32, 2.05]) {
      addBox(2.2, 0.05, 0.55, rackMat, 2.4, y, 5.38, g, null, 0, 0, 0, false);
      for (const x of [1.75, 2.4, 3.05]) {
        const tire = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.095, 8, 16), tireMat);
        tire.position.set(x, y + 0.33, 5.36);
        g.add(tire);
      }
    }

    // === 2. WORKBENCH ("estoque") & RED TOOL CHEST ("caixa") ===
    const benchWood = std(0x8a5d3b, 0.78, 0.02);
    const benchGroup = new THREE.Group();
    benchGroup.position.set(-4.35, 0, -1.6);
    benchGroup.rotation.y = Math.PI / 2;
    addBox(2.8, 0.08, 0.78, benchWood, 0, 0.9, 0, benchGroup, 'estoque', 0, 0, 0, false);
    for (const lx of [-1.25, 1.25]) {
      for (const lz of [-0.32, 0.32]) {
        addBox(0.07, 0.9, 0.07, rackMat, lx, 0.45, lz, benchGroup, 'estoque', 0, 0, 0, false);
      }
    }
    addBox(2.6, 0.05, 0.68, benchWood, 0, 0.26, 0, benchGroup, 'estoque', 0, 0, 0, false);
    addBox(0.45, 0.28, 0.36, std(0xc99c4a, 0.75, 0), -0.85, 1.08, -0.05, benchGroup, 'estoque', 0, 0, 0, false);
    addBox(0.32, 0.22, 0.28, std(0x2856a3, 0.55, 0.1), -0.32, 1.05, 0.04, benchGroup, 'estoque', 0, 0, 0, false);
    addBox(0.28, 0.32, 0.24, std(0x1f7a3d, 0.5, 0.1), 0.15, 1.1, -0.08, benchGroup, 'estoque', 0, 0, 0, false);
    g.add(benchGroup);

    const estSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 0.34),
      makeSign('BALCÃO DE PEÇAS', null, '#2b2016', '#f5c542')
    );
    estSign.position.set(-5.04, 1.95, -1.6);
    estSign.rotation.y = Math.PI / 2;
    g.add(estSign);

    const chestMat = std(0xb3221d, 0.38, 0.35);
    const chrome = std(0xdce2e8, 0.2, 0.9);
    const chestGroup = new THREE.Group();
    chestGroup.position.set(4.35, 0, -1.8);
    chestGroup.rotation.y = -Math.PI / 2;
    addBox(0.95, 1.06, 0.62, chestMat, 0, 0.56, 0, chestGroup, 'caixa', 0, 0, 0, false);
    for (let d = 0; d < 4; d++) {
      addBox(0.84, 0.16, 0.04, std(0x9a1c17, 0.42, 0.3), 0, 0.24 + d * 0.22, 0.31, chestGroup, 'caixa', 0, 0, 0, false);
      addBox(0.42, 0.025, 0.04, chrome, 0, 0.28 + d * 0.22, 0.34, chestGroup, 'caixa', 0, 0, 0, false);
    }
    const cxSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 0.28),
      makeSign('CAIXA / FATURA', null, '#5a1210', '#ffe066')
    );
    cxSign.position.set(5.04, 1.68, -1.8);
    cxSign.rotation.y = -Math.PI / 2;
    g.add(cxSign);
    g.add(chestGroup);

    const garSign = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 0.66),
      makeSign('OFICINA DO UNO', 'MECÂNICA • REVISÃO 89', '#1c2329', '#f5c542', '#e2e8f0')
    );
    garSign.position.set(0, 3.35, -4.78);
    garSign.rotation.y = Math.PI;
    g.add(garSign);

    // === 3. REALISTIC TERRAIN, ASPHALT & SIDEWALKS ===
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(540, 160),
      std(0xffffff, 0.94, 0, { map: grassMap })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.09, -22);
    ground.receiveShadow = !isMobile;
    g.add(ground);

    const concreteMat = std(0xffffff, 0.88, 0.02, { map: concreteMap });
    addBox(10.6, 0.08, 7.2, concreteMat, 0, -0.045, -8.1, g, null, 0, 0, 0, false);

    // Realistic weathered asphalt road with bump texture
    const roadMat = std(0xffffff, 0.86, 0.03, {
      map: asphaltMap,
      bumpMap: isMobile ? null : asphaltMap.bumpMap,
      bumpScale: 0.025
    });
    addBox(ROAD_HALF * 2 + 20, 0.08, 13.8, roadMat, 0, -0.055, -18.5, g, null, 0, 0, 0, false);

    // Instanced yellow dashed center line (no computeBoundingSphere for r15x!)
    const lineGeo = new THREE.BoxGeometry(2.3, 0.012, 0.16);
    const lineMat = std(0xe5b832, 0.68, 0);
    const lineStep = 5.2;
    const lineCount = Math.floor((ROAD_HALF * 2) / lineStep);
    const lines = new THREE.InstancedMesh(lineGeo, lineMat, lineCount);
    const _m = new THREE.Matrix4();
    for (let i = 0; i < lineCount; i++) {
      _m.makeTranslation(-ROAD_HALF + i * lineStep + 2.5, -0.008, -18.5);
      lines.setMatrixAt(i, _m);
    }
    lines.instanceMatrix.needsUpdate = true;
    lines.frustumCulled = false;
    g.add(lines);

    // Sidewalks & curbs
    const curbMat = std(0xb4b1a9, 0.88, 0);
    addBox(215, 0.14, 1.6, curbMat, -113, 0.02, -11.0, g, null, 0, 0, 0, false);
    addBox(215, 0.14, 1.6, curbMat, 113, 0.02, -11.0, g, null, 0, 0, 0, false);

    // === 4. ZONED AUTO POSTOS WITH FUEL PUMP, AIR CALIBRATOR, STEEL RAMP & 2 REALISTIC 3D NPCs! ===
    const stations = [
      {
        name: 'Posto da Esquina',
        x: 36, z: -30.5,
        brandBg: '#0b4a96', brandFg: '#ffd400',
        shirtColor: 0x0b4a96, stripeColor: 0xf4c414,
        skinColor: 0xc68e66
      },
      {
        name: 'Posto Rodovia Leste',
        x: 148, z: -30.5,
        brandBg: '#0f7a38', brandFg: '#ffe23a',
        shirtColor: 0x0f6e34, stripeColor: 0xf8d22e,
        skinColor: 0x8f5f3c
      },
      {
        name: 'Posto Rodovia Oeste',
        x: -112, z: -30.5,
        brandBg: '#b81d18', brandFg: '#ffd83a',
        shirtColor: 0xa61c17, stripeColor: 0xf2c922,
        skinColor: 0xd9a882
      }
    ];
    const stationSet = new Set(stations.map(s => s.x));
    const npcs = [];

    const pumpRed = std(0xc92820, 0.38, 0.28);
    const pumpWhite = std(0xeef2f5, 0.36, 0.12);
    const blueTower = std(0x1653a8, 0.4, 0.25);
    const yellowStripe = std(0xf2c618, 0.42, 0.15);
    const steelRampMat = std(0x3a4452, 0.48, 0.72);

    stations.forEach(st => {
      const sg = new THREE.Group();
      sg.position.set(st.x, 0, st.z);

      // Extended weathered concrete forecourt (covers air tower, pumps AND side ramp!)
      addBox(30, 0.08, 13.6, concreteMat, 1.5, -0.045, 0.0, sg, null, 0, 0, 0, false);

      // Canopy over fuel pump islands
      const fasciaMat = std(st.brandBg, 0.42, 0.22);
      addBox(16.0, 0.56, 8.2, fasciaMat, -0.8, 4.78, 0, sg, null, 0, 0, 0, false);
      addBox(16.1, 0.18, 8.3, yellowStripe, -0.8, 4.5, 0, sg, null, 0, 0, 0, false);
      const canopySign = new THREE.Mesh(
        new THREE.PlaneGeometry(9.6, 1.35),
        makeSign('AUTO POSTO', 'GASOLINA • CALIBRADOR • TROCA DE ÓLEO', st.brandBg, st.brandFg, '#ffffff')
      );
      canopySign.position.set(-0.8, 4.78, 4.14);
      sg.add(canopySign);

      for (const px of [-7.4, 5.8]) {
        for (const pz of [-2.8, 2.8]) {
          addBox(0.32, 4.5, 0.32, pumpWhite, px, 2.25, pz, sg, null, 0, 0, 0, false);
        }
      }

      // === ZONE A: FUEL PUMP ISLAND (yellow painted box!) ===
      const pumpWorldX = st.x - 1.2;
      const pumpWorldZ = st.z + 0.6;
      addBox(2.4, 0.16, 1.0, curbMat, -1.2, 0.08, 0.6, sg, null, 0, 0, 0, false);
      addBox(0.76, 1.62, 0.48, pumpWhite, -1.2, 0.96, 0.6, sg, 'posto_bomba', 0, 0, 0, false);
      addBox(0.8, 0.42, 0.52, pumpRed, -1.2, 1.62, 0.6, sg, 'posto_bomba', 0, 0, 0, false);
      addBox(0.56, 0.44, 0.51, std(0x141920, 0.2, 0.3), -1.2, 1.18, 0.6, sg, 'posto_bomba', 0, 0, 0, false);
      // Keypad buttons panel
      addBox(0.28, 0.2, 0.52, std(0x4b5563, 0.5, 0.3), -1.2, 0.85, 0.6, sg, 'posto_bomba', 0, 0, 0, false);
      // Ground fuel stop box (South side of pump so car drives straight beside it!)
      addBox(5.2, 0.018, 2.8, yellowStripe, -1.2, 0.008, 2.8, sg, null, 0, 0, 0, false);
      addBox(4.8, 0.022, 2.4, concreteMat, -1.2, 0.01, 2.8, sg, null, 0, 0, 0, false);

      // Second pump island for visual realism
      addBox(2.4, 0.16, 1.0, curbMat, 3.6, 0.08, 0.6, sg, null, 0, 0, 0, false);
      addBox(0.76, 1.62, 0.48, pumpWhite, 3.6, 0.96, 0.6, sg, 'posto_bomba', 0, 0, 0, false);
      addBox(0.8, 0.42, 0.52, pumpRed, 3.6, 1.62, 0.6, sg, 'posto_bomba', 0, 0, 0, false);

      // === ZONE B: TIRE AIR CALIBRATOR TOWER (blue painted box!) ===
      addBox(0.54, 1.54, 0.38, blueTower, -8.8, 0.77, 2.6, sg, 'posto_ar', 0, 0, 0, false);
      addBox(0.4, 0.34, 0.42, yellowStripe, -8.8, 1.28, 2.6, sg, 'posto_ar', 0, 0, 0, false);
      const airSign = new THREE.Mesh(
        new THREE.PlaneGeometry(1.5, 0.42),
        makeSign('AR 1,9', 'CALIBRADOR', '#0b4a96', '#ffffff')
      );
      airSign.position.set(-8.8, 2.05, 2.8);
      sg.add(airSign);
      // Blue ground pad right beside air tower
      addBox(4.2, 0.018, 2.8, std(0x1f5bb5, 0.5, 0), -8.8, 0.009, 4.4, sg, null, 0, 0, 0, false);

      // === ZONE C: REAL 3D STEEL OIL-CHANGE & SERVICE RAMP (east side of station!) ===
      const rampX = 11.4;
      const rampZ = 0.0;
      const rampH = 0.58;
      // Overhead oil-change canopy sign
      addBox(5.8, 0.36, 7.6, std(0x1f2730, 0.5, 0.6), rampX, 4.35, rampZ, sg, null, 0, 0, 0, false);
      for (const rx of [rampX - 2.6, rampX + 2.6]) {
        for (const rz of [-3.4, 3.4]) {
          addBox(0.22, 4.3, 0.22, darkMetal, rx, 2.15, rz, sg, null, 0, 0, 0, false);
        }
      }
      const oilSign = new THREE.Mesh(
        new THREE.PlaneGeometry(5.2, 0.85),
        makeSign('TROCA DE ÓLEO', 'FILTROS • ÁGUA • BATERIA', '#b8860b', '#ffffff', '#18181b')
      );
      oilSign.position.set(rampX, 4.35, rampZ + 3.84);
      sg.add(oilSign);

      // Twin raised steel wheel tracks + inclined approach ramps (facing South/+Z!)
      for (const tx of [-0.74, 0.74]) {
        // Raised horizontal deck (car drives onto Z = -1.9 .. +1.7)
        addBox(0.68, 0.12, 4.6, steelRampMat, rampX + tx, rampH - 0.06, -0.3, sg, 'posto_rampa', 0, 0, 0, false);
        // Support legs
        addBox(0.18, rampH, 0.18, yellowStripe, rampX + tx, rampH * 0.5, -2.2, sg, null, 0, 0, 0, false);
        addBox(0.18, rampH, 0.18, yellowStripe, rampX + tx, rampH * 0.5, 1.6, sg, null, 0, 0, 0, false);
        // Sloped approach ramp from road level (Z = 4.6) up to deck (Z = 2.0)
        addBox(0.68, 0.09, 2.75, steelRampMat, rampX + tx, rampH * 0.48, 3.25, sg, 'posto_rampa', 0.21, 0, 0, false);
        // Yellow wheel guide curb rail
        addBox(0.08, 0.14, 4.6, yellowStripe, rampX + tx + (tx < 0 ? -0.34 : 0.34), rampH + 0.05, -0.3, sg, null, 0, 0, 0, false);
      }
      // Oil drain pan & yellow rack beside ramp
      addBox(0.75, 0.18, 0.9, std(0x1e2228, 0.5, 0.7), rampX, 0.09, -0.3, sg, 'posto_rampa', 0, 0, 0, false);
      addBox(1.6, 1.45, 0.5, yellowStripe, rampX + 2.3, 0.73, -2.4, sg, 'posto_rampa', 0, 0, 0, false);

      // Convenience office kiosk behind pumps
      addBox(12.2, 3.1, 3.2, std(0xd8d5ce, 0.85, 0), -1.0, 1.55, -5.0, sg, null, 0, 0, 0, false);
      addBox(4.8, 1.85, 0.12, std(0x3a5d75, 0.22, 0.45), -2.4, 1.25, -3.38, sg, null, 0, 0, 0, false);

      // Tall roadside totem visible down the highway
      addBox(0.45, 7.2, 0.45, darkMetal, -11.4, 3.6, 4.8, sg, null, 0, 0, 0, false);
      const totem = new THREE.Mesh(
        new THREE.PlaneGeometry(1.9, 2.5),
        makeSign('POSTO', 'R$ 6,19/L', st.brandBg, st.brandFg, '#ffffff')
      );
      totem.position.set(-11.4, 6.2, 5.06);
      sg.add(totem);
      const totemBack = totem.clone();
      totemBack.position.z = 4.54;
      totemBack.rotation.y = Math.PI;
      sg.add(totemBack);

      // Store exact world-space interactive zone centers on each station!
      st.pumpPos = { x: pumpWorldX, z: pumpWorldZ, y: 0 };
      st.pumpBay = { x: pumpWorldX, z: st.z + 2.9 };
      st.hoseAnchor = new THREE.Vector3(pumpWorldX - 0.35, 1.38, pumpWorldZ + 0.12);
      st.airBay = { x: st.x - 8.8, z: st.z + 4.4 };
      st.rampBay = { x: st.x + rampX, z: st.z - 0.3, topY: rampH, startZ: st.z + 4.6, deckZ: st.z + 1.9 };

      // Spawn 2 Realistic 3D Uniformed Attendants for this station!
      if (window.createAttendant) {
        const frentista = window.createAttendant(scene, {
          x: pumpWorldX + 1.25,
          y: 0,
          z: pumpWorldZ + 0.9,
          yaw: 0,
          shirtColor: st.shirtColor,
          stripeColor: st.stripeColor,
          skinColor: st.skinColor
        });
        const mecanico = window.createAttendant(scene, {
          x: st.x + rampX - 1.95,
          y: 0,
          z: st.z - 1.1,
          yaw: 0.4,
          shirtColor: 0x26323e,
          stripeColor: st.stripeColor,
          skinColor: st.skinColor,
          mechanic: true
        });
        st.attendant = frentista;
        st.mechanic = mecanico;
        npcs.push(frentista, mecanico);
      }

      g.add(sg);
    });

    // === 5. NEIGHBORHOOD HOUSES (skipping station lots) ===
    const houseColors = [0xd9c2a3, 0xa8bcc9, 0xd49d8a, 0xc3ccb8, 0xdac9a8];
    const roofTile = std(0x9b472b, 0.85, 0);
    for (let x = -198; x <= 198; x += 22) {
      let nearStation = false;
      for (const sx of stationSet) if (Math.abs(x - sx) < 22) nearStation = true;
      if (nearStation) continue;
      const wallCol = houseColors[Math.abs(Math.floor(x / 22)) % houseColors.length];
      addBox(12.0, 2.1, 0.25, std(wallCol, 0.9, 0), x, 1.05, -27.5, g, null, 0, 0, 0, false);
      addBox(7.4, 3.3, 6.0, std(wallCol, 0.88, 0), x, 1.65, -33.2, g, null, 0, 0, 0, false);
      addBox(8.0, 0.24, 6.6, roofTile, x, 3.45, -33.2, g, null, 0.08, 0, 0, false);
    }

    addBox(0.3, 2.4, 15, std(0xb99b88, 0.9, 0), -10.5, 1.2, -4, g, null, 0, 0, 0, false);
    addBox(0.3, 2.4, 15, std(0xc0b9aa, 0.9, 0), 10.5, 1.2, -4, g, null, 0, 0, 0, false);

    // === 6. REALISTIC 3D TREES (bark trunk + forking wooden branches + alpha-cutout leaf foliage planes!) ===
    const barkMat = std(0xffffff, 0.92, 0, { map: barkMap });
    const leafMat = new THREE.MeshStandardMaterial({
      map: leafMap,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.82,
      metalness: 0
    });

    const treeSpots = [];
    for (let x = -196; x <= 196; x += 26) {
      let skipN = false;
      for (const sx of stationSet) if (Math.abs(x - sx) < 19) skipN = true;
      if (!skipN) treeSpots.push([x, -26.5]);
      if (Math.abs(x) > 12) treeSpots.push([x + 6, -10.6]);
    }

    // Shared geometries for fast rendering on mid-range mobile!
    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.26, 2.9, 8);
    const branchGeo = new THREE.CylinderGeometry(0.045, 0.11, 1.65, 6);
    const leafPlaneGeo = new THREE.PlaneGeometry(2.6, 2.4);

    treeSpots.forEach(([tx, tz], idx) => {
      const tree = new THREE.Group();
      tree.position.set(tx, -0.05, tz);
      const s = 0.85 + (idx % 4) * 0.11;
      tree.scale.setScalar(s);
      tree.rotation.y = idx * 1.37;

      const trunk = new THREE.Mesh(trunkGeo, barkMat);
      trunk.position.y = 1.4;
      tree.add(trunk);

      // 4 natural forking branches + organic crossed foliage cards at each crown tip
      const branchAngles = [0.2, 1.85, 3.4, 4.95];
      branchAngles.forEach((ba, bi) => {
        const br = new THREE.Mesh(branchGeo, barkMat);
        br.position.set(Math.cos(ba) * 0.48, 2.85 + (bi % 2) * 0.25, Math.sin(ba) * 0.48);
        br.rotation.z = -Math.cos(ba) * 0.58;
        br.rotation.x = Math.sin(ba) * 0.58;
        tree.add(br);

        // Two crossed angled leaf cluster planes per branch tip for lush 3D volume!
        const cx = Math.cos(ba) * 1.05;
        const cy = 3.55 + (bi % 2) * 0.42;
        const cz = Math.sin(ba) * 1.05;
        for (let cp = 0; cp < 2; cp++) {
          const lp = new THREE.Mesh(leafPlaneGeo, leafMat);
          lp.position.set(cx, cy, cz);
          lp.rotation.set(0.32 - cp * 0.22, ba + cp * (Math.PI * 0.48), (bi % 2) * 0.2);
          tree.add(lp);
        }
      });
      // Top crown cap foliage cards
      for (let tc = 0; tc < 3; tc++) {
        const top = new THREE.Mesh(leafPlaneGeo, leafMat);
        top.position.set(0, 4.25 + tc * 0.16, 0);
        top.rotation.set(0.42, tc * 1.05, 0.15);
        tree.add(top);
      }

      g.add(tree);
    });

    // Roadside KM marker signs
    [-160, -100, -40, 20, 80, 140, 190].forEach(mx => {
      addBox(0.08, 1.4, 0.08, darkMetal, mx, 0.7, -11.4, g, null, 0, 0, 0, false);
      const km = Math.abs(mx / 10).toFixed(1);
      const mp = new THREE.Mesh(
        new THREE.PlaneGeometry(0.75, 0.34),
        makeSign('KM ' + km, null, '#156534', '#f8fafc')
      );
      mp.position.set(mx, 1.3, -11.35);
      mp.rotation.y = Math.PI;
      g.add(mp);
    });

    return { group: g, sun, bulb, stations, npcs, roadHalfLen: ROAD_HALF };
  }

  global.buildGarage = buildGarage;
})(window);
