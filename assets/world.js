// Dynamic Seamless Brazilian Neighborhood — GTA San Andreas Sunset Atmosphere
// Zero trees in roads! All trees, houses, shops & poles sit strictly inside sidewalk/yard pads.
// Chunk-streams 64m x 64m blocks infinitely as the player approaches the edge of loaded tiles.
(function () {
  'use strict';

  var CHUNK_SIZE = 64;
  // Road centerlines repeat every 64m in X (x = -22 + 64*cx) and every 32m in Z (z = 2 + 32*m).
  // Vertical road at x = cx*64 - 22 has width 14m -> spans [cx*64 - 29 .. cx*64 - 15].
  // Horizontal roads at z = cz*64 - 30 and z = cz*64 + 2 have width 14m ->
  //   [-37..-23] and [-5..+9] (shifted by cz*64).
  // Every chunk (cx, cz) has TWO guaranteed road-free buildable sidewalk pads:
  //   North Pad (A): X in [cx*64 - 14 .. cx*64 + 34] (48m wide), Z in [cz*64 - 22 .. cz*64 - 6] (16m deep)
  //   South Pad (B): X in [cx*64 - 14 .. cx*64 + 34] (48m wide), Z in [cz*64 + 10 .. cz*64 + 26] (16m deep)

  function hash2(x, z) {
    var n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  }

  function buildWorld(scene, renderer, tex) {
    var staticColliders = []; // Chunk (0,0) permanent landmarks
    var zones = {
      shop: { x: 0, z: -13.5, r: 9.0 },
      pump: { x: 26, z: -9.5, r: 5.5 },
      air: { x: 33.5, z: -14.5, r: 4.0 },
    };
    var extraPumps = [];
    var extraAirs = [];

    function addColTo(arr, x, z, w, d) {
      arr.push({ x: x, z: z, hw: w / 2, hd: d / 2 });
    }
    function addStaticCol(x, z, w, d) {
      addColTo(staticColliders, x, z, w, d);
    }

    // Helper: strictly reject any coordinate inside ANY road corridor!
    function isOnRoad(x, z, pad) {
      var p = pad || 0;
      var xm = (((x + 22) % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
      var dx = Math.min(xm, CHUNK_SIZE - xm);
      if (dx < 7.0 + p) return true;
      var zm = (((z - 2) % 32) + 32) % 32;
      var dz = Math.min(zm, 32 - zm);
      if (dz < 7.0 + p) return true;
      return false;
    }

    function addMeshBox(parent, w, h, d, mat, x, y, z, shadow) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      if (shadow !== false) { m.castShadow = true; m.receiveShadow = true; }
      parent.add(m);
      return m;
    }

    // === 1. Rich GTA San Andreas Sunset Sky Dome (NO white blowout) ===
    var skyGeo = new THREE.SphereGeometry(280, 28, 18);
    var skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uSunDir: { value: new THREE.Vector3(-0.72, 0.21, -0.66).normalize() },
      },
      vertexShader: [
        'varying vec3 vDir;',
        'void main() {',
        '  vDir = normalize(position);',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uSunDir;',
        'varying vec3 vDir;',
        'void main() {',
        '  vec3 d = normalize(vDir);',
        '  float e = max(0.0, d.y);',
        '  vec3 zenith = vec3(0.18, 0.17, 0.29);',
        '  vec3 midSky = vec3(0.66, 0.31, 0.20);',
        '  vec3 horizon = vec3(0.86, 0.44, 0.17);',
        '  vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.28, e));',
        '  col = mix(col, zenith, smoothstep(0.24, 0.85, e));',
        '  float sunDot = max(0.0, dot(d, normalize(uSunDir)));',
        '  col += vec3(0.95, 0.56, 0.20) * pow(sunDot, 6.0) * 0.42;',
        '  col += vec3(1.0, 0.78, 0.40) * smoothstep(0.9965, 0.9988, sunDot) * 1.15;',
        '  if (d.y < 0.0) col = mix(horizon * 0.55, vec3(0.14, 0.10, 0.08), clamp(-d.y * 4.0, 0.0, 1.0));',
        '  gl_FragColor = vec4(col, 1.0);',
        '}',
      ].join('\n'),
    });
    var skyMesh = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyMesh);

    // Warm sunset PMREM environment so #5E1418 clearcoat paint gleams realistically
    try {
      var envScene = new THREE.Scene();
      envScene.add(new THREE.Mesh(new THREE.SphereGeometry(20, 12, 8), skyMat));
      var gPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(50, 50),
        new THREE.MeshBasicMaterial({ color: 0x261c18 })
      );
      gPlane.rotation.x = -Math.PI / 2;
      gPlane.position.y = -3;
      envScene.add(gPlane);
      var pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(envScene, 0.04).texture;
      pmrem.dispose();
    } catch (_e) {}

    // Balanced San Andreas Sunset Lighting Rig (Three.js r188 + exposure 0.90)
    var hemi = new THREE.HemisphereLight(0xd98752, 0x2d221c, 0.72);
    scene.add(hemi);

    var sun = new THREE.DirectionalLight(0xffaa52, 2.35);
    sun.position.set(-55, 22, -48);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 160;
    var sd = 42;
    sun.shadow.camera.left = -sd;
    sun.shadow.camera.right = sd;
    sun.shadow.camera.top = sd;
    sun.shadow.camera.bottom = -sd;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    scene.add(sun);
    scene.add(sun.target);

    scene.fog = new THREE.FogExp2(0x7c462b, 0.0086);

    // === 2. Shared Procedural Materials ===
    var asphaltChunkTex = tex.asphalt.map.clone();
    asphaltChunkTex.needsUpdate = true;
    asphaltChunkTex.repeat.set(9, 9);
    var asphaltRoughTex = tex.asphalt.roughnessMap.clone();
    asphaltRoughTex.needsUpdate = true;
    asphaltRoughTex.repeat.set(9, 9);
    var asphaltMat = new THREE.MeshStandardMaterial({
      map: asphaltChunkTex, roughnessMap: asphaltRoughTex, roughness: 1.0, metalness: 0.04,
    });

    var concreteMat = new THREE.MeshStandardMaterial({
      map: tex.concrete.map, roughnessMap: tex.concrete.roughnessMap, roughness: 1.0, metalness: 0.02,
    });
    tex.concrete.map.repeat.set(5, 3);
    tex.concrete.roughnessMap.repeat.set(5, 3);

    var shopFloorMat = new THREE.MeshStandardMaterial({
      map: tex.shopFloor.map, roughnessMap: tex.shopFloor.roughnessMap, roughness: 1.0, metalness: 0.06,
    });
    tex.shopFloor.map.repeat.set(3, 3);
    tex.shopFloor.roughnessMap.repeat.set(3, 3);

    var grassMat = new THREE.MeshStandardMaterial({ map: tex.grass, roughness: 0.96, metalness: 0.0 });
    tex.grass.repeat.set(22, 22);
    var plazaGrassMat = new THREE.MeshStandardMaterial({ color: 0x3b582c, roughness: 0.95 });

    // Endless horizon base that smoothly follows the player (zero floating world edge!)
    var outerGround = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), grassMat);
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.08;
    outerGround.receiveShadow = true;
    scene.add(outerGround);

    var yellowLineMat = new THREE.MeshBasicMaterial({ color: 0xc99620 });
    var whiteLineMat = new THREE.MeshBasicMaterial({ color: 0xbec4ca });
    var curbMat = new THREE.MeshStandardMaterial({ color: 0x74706a, roughness: 0.90 });
    var steelMat = new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.48, metalness: 0.72 });
    var lampBulbMat = new THREE.MeshBasicMaterial({ color: 0xffd98a });
    var woodMat = new THREE.MeshStandardMaterial({ color: 0x5f422b, roughness: 0.82 });
    var roofMat = new THREE.MeshStandardMaterial({ map: tex.roof, roughness: 0.88 });
    var wallMats = [
      new THREE.MeshStandardMaterial({ map: tex.wallBeige, roughness: 0.90 }),
      new THREE.MeshStandardMaterial({ map: tex.wallWarm, roughness: 0.90 }),
      new THREE.MeshStandardMaterial({ map: tex.wallBlueGrey, roughness: 0.88 }),
    ];
    var winMat = new THREE.MeshStandardMaterial({
      color: 0x1b2836, emissive: 0xd99b42, emissiveIntensity: 0.45, roughness: 0.18, metalness: 0.3,
    });
    var muroMat = new THREE.MeshStandardMaterial({ color: 0x7a6858, roughness: 0.92 });
    var canopyMat = new THREE.MeshStandardMaterial({ color: 0x192a40, roughness: 0.52, metalness: 0.3 });
    var amberTrimMat = new THREE.MeshStandardMaterial({ color: 0xd98a12, roughness: 0.45 });
    var pumpRedMat = new THREE.MeshStandardMaterial({ color: 0x9e1d20, roughness: 0.42, metalness: 0.25 });
    var barkMat = new THREE.MeshStandardMaterial({ color: 0x4b3526, roughness: 0.94 });
    var leafMat = new THREE.MeshStandardMaterial({
      map: tex.leafSpray, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.85,
    });
    var awningColors = [0xa83232, 0x2a6041, 0x294b7a, 0xb87314];

    // Reusable Geometries for Chunk Streaming (prevents memory leaks & GC hitches!)
    var roadTileGeo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE);
    var dashHGeo = new THREE.PlaneGeometry(2.6, 0.22);
    var dashVGeo = new THREE.PlaneGeometry(0.22, 2.6);
    var crossGeo = new THREE.PlaneGeometry(0.65, 2.2);
    var padGeo = new THREE.BoxGeometry(48, 0.14, 16);
    var poleGeo = new THREE.CylinderGeometry(0.08, 0.12, 5.8, 6);
    var armGeo = new THREE.BoxGeometry(0.10, 0.10, 1.4);
    var bulbGeo = new THREE.BoxGeometry(0.28, 0.08, 0.42);
    var trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 3.0, 6);
    var leafCardGeo = new THREE.PlaneGeometry(3.2, 2.8);

    // === 3. Reusable Builders (House, Corner Shop, Tree, Lamp, Plaza, Gas Station) ===
    function buildHouseInto(parent, colArr, cx, cz, w, d, h, rotY, mIdx) {
      var g = new THREE.Group();
      g.position.set(cx, 0.14, cz);
      g.rotation.y = rotY || 0;
      var main = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMats[mIdx % wallMats.length]);
      main.position.y = h / 2;
      main.castShadow = true; main.receiveShadow = true;
      g.add(main);

      var roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 2.2, 4), roofMat);
      roof.position.y = h + 1.1;
      roof.rotation.y = Math.PI / 4;
      roof.scale.set((w / Math.max(w, d)) * 1.05, 1, (d / Math.max(w, d)) * 1.05);
      roof.castShadow = true;
      g.add(roof);

      for (var wx = -w * 0.28; wx <= w * 0.28; wx += w * 0.56) {
        var win = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.0, 0.08), winMat);
        win.position.set(wx, h * 0.58, d / 2 + 0.02);
        g.add(win);
      }
      var door = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.0, 0.08), woodMat);
      door.position.set(0, 1.0, d / 2 + 0.02);
      g.add(door);
      parent.add(g);

      var cw = Math.abs(Math.sin(rotY || 0)) > 0.5 ? d : w;
      var cd = Math.abs(Math.sin(rotY || 0)) > 0.5 ? w : d;
      addColTo(colArr, cx, cz, cw + 0.35, cd + 0.35);
    }

    function buildCornerShopInto(parent, colArr, cx, cz, w, d, h, rotY, colorIdx) {
      var g = new THREE.Group();
      g.position.set(cx, 0.14, cz);
      g.rotation.y = rotY || 0;
      var body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMats[colorIdx % wallMats.length]);
      body.position.y = h / 2;
      body.castShadow = true; body.receiveShadow = true;
      g.add(body);
      var fascia = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.25, 0.75, d + 0.25),
        new THREE.MeshStandardMaterial({ color: awningColors[colorIdx % awningColors.length], roughness: 0.55 })
      );
      fascia.position.y = h + 0.3;
      g.add(fascia);
      // Warm glowing shopfront window
      var glass = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 2.1, 0.08), winMat);
      glass.position.set(0, 1.25, d / 2 + 0.03);
      g.add(glass);
      // Striped awning
      var awn = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.85, 0.10, 1.4),
        new THREE.MeshStandardMaterial({ color: awningColors[(colorIdx + 1) % awningColors.length], roughness: 0.7 })
      );
      awn.position.set(0, 2.55, d / 2 + 0.65);
      awn.rotation.x = 0.22;
      g.add(awn);
      parent.add(g);

      var cw = Math.abs(Math.sin(rotY || 0)) > 0.5 ? d : w;
      var cd = Math.abs(Math.sin(rotY || 0)) > 0.5 ? w : d;
      addColTo(colArr, cx, cz, cw + 0.35, cd + 0.35);
    }

    function buildTreeInto(parent, colArr, tx, tz, sc) {
      // HARD GUARD: never spawn a tree in or near any road lane!
      if (isOnRoad(tx, tz, 1.2)) return;
      var tg = new THREE.Group();
      tg.position.set(tx, 0.14, tz);
      tg.scale.setScalar(sc);
      var trunk = new THREE.Mesh(trunkGeo, barkMat);
      trunk.position.y = 1.5; trunk.castShadow = true; tg.add(trunk);
      for (var c = 0; c < 4; c++) {
        var card = new THREE.Mesh(leafCardGeo, leafMat);
        card.position.set(0, 3.2 + (c % 2) * 0.4, 0);
        card.rotation.y = (c / 4) * Math.PI;
        card.rotation.x = c % 2 === 0 ? 0.18 : -0.18;
        card.castShadow = true;
        tg.add(card);
      }
      parent.add(tg);
      addColTo(colArr, tx, tz, 0.65 * sc, 0.65 * sc);
    }

    function buildLampInto(parent, colArr, px, pz, rotY) {
      if (isOnRoad(px, pz, 0.3)) return;
      var lg = new THREE.Group();
      lg.position.set(px, 0.14, pz);
      lg.rotation.y = rotY;
      var pole = new THREE.Mesh(poleGeo, steelMat);
      pole.position.y = 2.9; pole.castShadow = true; lg.add(pole);
      var arm = new THREE.Mesh(armGeo, steelMat);
      arm.position.set(0, 5.75, 0.65); lg.add(arm);
      var bHead = new THREE.Mesh(bulbGeo, lampBulbMat);
      bHead.position.set(0, 5.68, 1.25); lg.add(bHead);
      parent.add(lg);
      addColTo(colArr, px, pz, 0.42, 0.42);
    }

    function buildGasStationInto(parent, colArr, ox, oz) {
      addMeshBox(parent, 13.8, 0.62, 9.2, canopyMat, ox, 4.8, oz);
      addMeshBox(parent, 14.0, 0.20, 9.4, amberTrimMat, ox, 4.46, oz, false);
      var pXs = [ox - 5.5, ox + 5.5];
      var pZs = [oz - 3.5, oz + 3.5];
      for (var i = 0; i < 2; i++) {
        for (var j = 0; j < 2; j++) {
          addMeshBox(parent, 0.42, 4.6, 0.42, new THREE.MeshStandardMaterial({ color: 0xaab0b6, roughness: 0.5 }), pXs[i], 2.3, pZs[j]);
          addColTo(colArr, pXs[i], pZs[j], 0.54, 0.54);
        }
      }
      var pSign = new THREE.Mesh(
        new THREE.PlaneGeometry(6.8, 1.8),
        new THREE.MeshStandardMaterial({ map: tex.postoSign, roughness: 0.5, emissive: 0x3b2a08, emissiveIntensity: 0.4 })
      );
      pSign.position.set(ox, 5.95, oz + 4.55);
      parent.add(pSign);

      // Fuel island + 2 red/white pumps
      addMeshBox(parent, 6.4, 0.18, 1.6, curbMat, ox, 0.22, oz, false);
      addColTo(colArr, ox, oz, 6.2, 1.45);
      for (var px = ox - 1.6; px <= ox + 1.6; px += 3.2) {
        addMeshBox(parent, 0.75, 1.65, 0.56, pumpRedMat, px, 1.04, oz);
        addMeshBox(parent, 0.60, 0.45, 0.60, new THREE.MeshStandardMaterial({ color: 0xd0d4d8, roughness: 0.3 }), px, 1.38, oz, false);
        addMeshBox(parent, 0.48, 0.22, 0.62, new THREE.MeshBasicMaterial({ color: 0x102818 }), px, 1.40, oz, false);
      }
      // Air calibrator tower inside sidewalk boundary
      addMeshBox(parent, 0.55, 1.55, 0.48, new THREE.MeshStandardMaterial({ color: 0x1d4e89, roughness: 0.48 }), ox + 6.9, 0.90, oz - 2.8);
      addMeshBox(parent, 0.42, 0.34, 0.52, new THREE.MeshBasicMaterial({ color: 0xf2b705 }), ox + 6.9, 1.32, oz - 2.8, false);
      addColTo(colArr, ox + 6.9, oz - 2.8, 0.65, 0.6);
      // Small convenience kiosk
      addMeshBox(parent, 10.6, 3.5, 4.8, wallMats[0], ox, 1.75, oz - 7.4);
      addMeshBox(parent, 11.2, 0.24, 5.4, canopyMat, ox, 3.62, oz - 7.4);
      addColTo(colArr, ox, oz - 7.4, 10.8, 5.0);
    }

    // === 4. Home Chunk (0,0) Landmark: Open Oficina Mecânica + Posto Sol ===
    var homeGroup = new THREE.Group();
    scene.add(homeGroup);
    var wallShopMat = new THREE.MeshStandardMaterial({ map: tex.wallBlueGrey, roughness: 0.88 });
    var toolRedMat = new THREE.MeshStandardMaterial({ color: 0xa6211e, roughness: 0.45, metalness: 0.35 });
    var hazardMat = new THREE.MeshStandardMaterial({ map: tex.hazard, roughness: 0.65 });

    // Workshop pad (flush accessible entry)
    var shopPad = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.16, 12.6), shopFloorMat);
    shopPad.position.set(0, 0.08, -14);
    shopPad.receiveShadow = true;
    homeGroup.add(shopPad);

    addMeshBox(homeGroup, 15.2, 5.2, 0.4, wallShopMat, 0, 2.6, -20.2); addStaticCol(0, -20.2, 15.2, 0.55);
    addMeshBox(homeGroup, 0.4, 5.2, 12.6, wallShopMat, -7.4, 2.6, -14); addStaticCol(-7.4, -14, 0.55, 12.6);
    addMeshBox(homeGroup, 0.4, 5.2, 12.6, wallShopMat, 7.4, 2.6, -14);  addStaticCol(7.4, -14, 0.55, 12.6);
    addMeshBox(homeGroup, 16.0, 0.28, 13.6, steelMat, 0, 5.3, -14);
    addMeshBox(homeGroup, 15.6, 0.22, 0.32, hazardMat, 0, 4.98, -7.65, false);

    var shopSign = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 1.9),
      new THREE.MeshStandardMaterial({ map: tex.shopSign, roughness: 0.55, emissive: 0x3b2a0c, emissiveIntensity: 0.35 })
    );
    shopSign.position.set(0, 6.28, -7.55);
    homeGroup.add(shopSign);

    var bulbMat = new THREE.MeshBasicMaterial({ color: 0xffdf80 });
    for (var bx = -4; bx <= 4; bx += 4) {
      addMeshBox(homeGroup, 1.6, 0.14, 0.42, steelMat, bx, 4.82, -13.5, false);
      addMeshBox(homeGroup, 1.4, 0.06, 0.30, bulbMat, bx, 4.74, -13.5, false);
    }
    var shopLight1 = new THREE.PointLight(0xffcb5c, 22, 26, 1.4);
    shopLight1.position.set(0, 4.4, -13.2);
    homeGroup.add(shopLight1);
    var shopLight2 = new THREE.PointLight(0xffb84a, 12, 16, 1.5);
    shopLight2.position.set(4.5, 3.8, -17.0);
    homeGroup.add(shopLight2);

    // Hydraulic Two-Post Lift tracks inside Oficina
    for (var rx = -1.15; rx <= 1.15; rx += 2.3) {
      addMeshBox(homeGroup, 0.28, 3.3, 0.28, new THREE.MeshStandardMaterial({ color: 0xc28a14, roughness: 0.48, metalness: 0.4 }), rx * 1.45, 1.65, -14.0);
      addStaticCol(rx * 1.45, -14.0, 0.42, 0.42);
      addMeshBox(homeGroup, 0.58, 0.09, 5.2, steelMat, rx, 0.18, -14.0, false);
    }
    addMeshBox(homeGroup, 3.5, 0.14, 0.18, new THREE.MeshStandardMaterial({ color: 0xc28a14, roughness: 0.48 }), 0, 3.32, -14.0, false);

    // Workbench, pegboard, rolling toolbox & spare tires
    addMeshBox(homeGroup, 4.8, 0.92, 0.9, woodMat, -4.0, 0.46, -19.2); addStaticCol(-4.0, -19.2, 4.8, 0.95);
    var peg = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.9), new THREE.MeshStandardMaterial({ map: tex.pegboard, roughness: 0.78 }));
    peg.position.set(-4.0, 2.0, -19.95); homeGroup.add(peg);
    addMeshBox(homeGroup, 1.1, 1.05, 0.65, toolRedMat, 1.4, 0.525, -19.3); addStaticCol(1.4, -19.3, 1.15, 0.72);
    addMeshBox(homeGroup, 2.8, 0.08, 0.7, steelMat, 4.8, 0.8, -19.4, false);
    addMeshBox(homeGroup, 2.8, 0.08, 0.7, steelMat, 4.8, 1.7, -19.4, false);
    var sTireMat = new THREE.MeshStandardMaterial({ color: 0x161719, roughness: 0.92 });
    for (var tx = 3.9; tx <= 5.7; tx += 0.6) {
      var tt = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.10, 7, 14), sTireMat);
      tt.position.set(tx, 1.14, -19.4); homeGroup.add(tt);
    }

    // Posto Sol at (26, -11.5) inside North Pad A (x: 19..33.8, z: -21.5..-7)
    buildGasStationInto(homeGroup, staticColliders, 26, -11.5);
    var postoLight = new THREE.PointLight(0xffe0a8, 20, 26, 1.4);
    postoLight.position.set(26, 4.15, -11.2);
    homeGroup.add(postoLight);

    // Home chunk South block houses + front yard walls (strictly inside Pad B: x=-14..34, z=10..26!)
    buildHouseInto(homeGroup, staticColliders, -6, 18.8, 9.6, 8.2, 3.8, Math.PI, 0);
    buildHouseInto(homeGroup, staticColliders, 9, 19.2, 9.2, 7.8, 4.2, Math.PI, 1);
    buildHouseInto(homeGroup, staticColliders, 23.5, 18.8, 10.0, 8.2, 3.6, Math.PI, 2);
    addMeshBox(homeGroup, 40, 1.3, 0.35, muroMat, 9, 0.78, 12.6); addStaticCol(9, 12.6, 40, 0.55);

    // Strictly OFF-ROAD trees inside Pad A & Pad B corners for chunk (0,0) — ZERO trees in streets!
    buildTreeInto(homeGroup, staticColliders, -11.2, -19.0, 1.12);
    buildTreeInto(homeGroup, staticColliders, 12.2, -19.0, 1.08);
    buildTreeInto(homeGroup, staticColliders, -11.5, 22.8, 1.18);
    buildTreeInto(homeGroup, staticColliders, 31.2, 22.8, 1.15);
    buildTreeInto(homeGroup, staticColliders, 1.5, 23.2, 1.05);
    buildTreeInto(homeGroup, staticColliders, 16.5, 23.0, 1.08);

    // === 5. Dynamic Streaming Chunk Generator ===
    var chunks = {}; // key "cx,cz" -> { group, cols, cx, cz, pumpPos, airPos }
    var lastCx = 99999, lastCz = 99999;

    function createChunk(cx, cz) {
      var ox = cx * CHUNK_SIZE + 10;
      var oz = cz * CHUNK_SIZE + 2;
      var g = new THREE.Group();
      var cols = [];
      var pumpPos = null, airPos = null;

      // Full dark asphalt base tile spanning this 64m x 64m chunk
      var roadMesh = new THREE.Mesh(roadTileGeo, asphaltMat);
      roadMesh.rotation.x = -Math.PI / 2;
      roadMesh.position.set(ox, 0, oz);
      roadMesh.receiveShadow = true;
      g.add(roadMesh);

      // Horizontal yellow dashed centerlines at z = oz (cz*64+2) and z = oz - 32 (cz*64-30)
      var hzA = cz * CHUNK_SIZE + 2;
      var hzB = cz * CHUNK_SIZE - 30;
      var vx = cx * CHUNK_SIZE - 22;
      for (var dx = ox - 28; dx <= ox + 28; dx += 5.6) {
        if (Math.abs(dx - vx) < 8) continue;
        var d1 = new THREE.Mesh(dashHGeo, yellowLineMat);
        d1.rotation.x = -Math.PI / 2; d1.position.set(dx, 0.014, hzA); g.add(d1);
        var d2 = new THREE.Mesh(dashHGeo, yellowLineMat);
        d2.rotation.x = -Math.PI / 2; d2.position.set(dx, 0.014, hzB); g.add(d2);
      }
      // Vertical yellow dashed centerline along x = vx
      for (var dz = oz - 28; dz <= oz + 28; dz += 5.6) {
        if (Math.abs(dz - hzA) < 8 || Math.abs(dz - hzB) < 8) continue;
        var dv = new THREE.Mesh(dashVGeo, yellowLineMat);
        dv.rotation.x = -Math.PI / 2; dv.position.set(vx, 0.014, dz); g.add(dv);
      }
      // Crosswalk on main E-W avenue
      for (var cs = -4.2; cs <= 4.2; cs += 1.4) {
        var cw = new THREE.Mesh(crossGeo, whiteLineMat);
        cw.rotation.x = -Math.PI / 2; cw.position.set(ox + 4 + cs, 0.015, hzA); g.add(cw);
      }

      // Two strictly road-free sidewalk pads (48m wide x 16m deep each)
      var padAx = ox; // cx*64 + 10 (spans cx*64-14 .. cx*64+34)
      var padAz = cz * CHUNK_SIZE - 14; // spans [-22..-6]
      var padBz = cz * CHUNK_SIZE + 18; // spans [+10..+26]

      var swA = new THREE.Mesh(padGeo, concreteMat);
      swA.position.set(padAx, 0.07, padAz); swA.receiveShadow = true; g.add(swA);
      var swB = new THREE.Mesh(padGeo, concreteMat);
      swB.position.set(padAx, 0.07, padBz); swB.receiveShadow = true; g.add(swB);

      // Streetlamps strictly on sidewalk curbs (never on asphalt!)
      buildLampInto(g, cols, padAx - 18, padAz + 7.2, 0);
      buildLampInto(g, cols, padAx + 6,  padAz + 7.2, 0);
      buildLampInto(g, cols, padAx + 22, padAz + 7.2, 0);
      buildLampInto(g, cols, padAx - 18, padBz - 7.2, Math.PI);
      buildLampInto(g, cols, padAx + 6,  padBz - 7.2, Math.PI);
      buildLampInto(g, cols, padAx + 22, padBz - 7.2, Math.PI);

      // Populate non-home chunks procedurally & deterministically!
      if (cx !== 0 || cz !== 0) {
        var r = hash2(cx, cz);
        var r2 = hash2(cx + 17, cz - 23);

        // North Pad A
        if (r < 0.22 && (Math.abs(cx) + Math.abs(cz)) >= 2) {
          // Occasional extra Posto de Combustível on outer avenues!
          buildGasStationInto(g, cols, padAx + 4, padAz + 2.0);
          pumpPos = { x: padAx + 4, z: padAz + 4.0, r: 5.5 };
          airPos = { x: padAx + 10.9, z: padAz - 0.8, r: 4.0 };
          buildTreeInto(g, cols, padAx - 19, padAz - 3.5, 1.15);
          buildTreeInto(g, cols, padAx + 20, padAz - 3.5, 1.2);
        } else if (r < 0.45) {
          // Green neighborhood plaza/park with trees strictly inside the grass bed
          var park = new THREE.Mesh(new THREE.BoxGeometry(40, 0.04, 10.5), plazaGrassMat);
          park.position.set(padAx, 0.15, padAz); park.receiveShadow = true; g.add(park);
          buildTreeInto(g, cols, padAx - 14, padAz - 2.0, 1.22);
          buildTreeInto(g, cols, padAx - 5,  padAz + 1.5, 1.05);
          buildTreeInto(g, cols, padAx + 6,  padAz - 1.8, 1.28);
          buildTreeInto(g, cols, padAx + 15, padAz + 1.2, 1.10);
          // Park benches
          addMeshBox(g, 2.2, 0.48, 0.55, woodMat, padAx, 0.38, padAz + 2.8);
          addColTo(cols, padAx, padAz + 2.8, 2.2, 0.65);
          addMeshBox(g, 2.2, 0.48, 0.55, woodMat, padAx - 10, 0.38, padAz + 2.8);
          addColTo(cols, padAx - 10, padAz + 2.8, 2.2, 0.65);
        } else if (r < 0.72) {
          // Corner commercial strip (Padaria / Merceria / Borracharia)
          buildCornerShopInto(g, cols, padAx - 13, padAz - 1.0, 10.5, 8.2, 4.2, 0, Math.floor(r * 10));
          buildCornerShopInto(g, cols, padAx + 1,  padAz - 1.0, 10.0, 7.8, 3.9, 0, Math.floor(r2 * 10) + 1);
          buildHouseInto(g, cols, padAx + 15, padAz - 1.0, 9.5, 8.0, 3.8 + r * 1.4, 0, Math.floor(r2 * 3));
          buildTreeInto(g, cols, padAx - 21, padAz - 4.0, 1.1);
          buildTreeInto(g, cols, padAx + 21.5, padAz + 3.0, 1.05);
        } else {
          // Residential block with houses & yard trees
          buildHouseInto(g, cols, padAx - 15, padAz - 1.0, 9.6, 8.0, 3.7 + r * 1.2, 0, Math.floor(r * 5));
          buildHouseInto(g, cols, padAx,      padAz - 1.0, 10.0, 8.4, 4.0 + r2 * 1.3, 0, Math.floor(r2 * 5) + 1);
          buildHouseInto(g, cols, padAx + 15, padAz - 1.0, 9.4, 7.8, 3.6 + r * 1.5, 0, Math.floor((r + r2) * 5));
          buildTreeInto(g, cols, padAx - 21.5, padAz - 4.2, 1.18);
          buildTreeInto(g, cols, padAx - 7.5,  padAz + 3.5, 0.96);
          buildTreeInto(g, cols, padAx + 7.5,  padAz + 3.5, 1.02);
        }

        // South Pad B
        if (r2 < 0.30) {
          buildCornerShopInto(g, cols, padAx - 12, padBz + 1.0, 11.0, 8.0, 4.0, Math.PI, Math.floor(r2 * 11));
          buildHouseInto(g, cols, padAx + 4, padBz + 1.0, 9.8, 8.2, 3.9, Math.PI, 1);
          buildTreeInto(g, cols, padAx + 18, padBz + 2.5, 1.22);
          buildTreeInto(g, cols, padAx + 13, padBz - 2.0, 1.0);
        } else {
          buildHouseInto(g, cols, padAx - 15, padBz + 1.0, 9.6, 8.2, 3.8 + r2 * 1.2, Math.PI, Math.floor(r2 * 3));
          buildHouseInto(g, cols, padAx,      padBz + 1.0, 9.8, 7.9, 4.1, Math.PI, Math.floor(r * 3) + 1);
          buildHouseInto(g, cols, padAx + 15, padBz + 1.0, 9.5, 8.3, 3.6 + r * 1.0, Math.PI, Math.floor((r + r2) * 3) + 2);
          addMeshBox(g, 38, 1.25, 0.35, muroMat, padAx, 0.76, padBz - 5.2);
          addColTo(cols, padAx, padBz - 5.2, 38, 0.55);
          buildTreeInto(g, cols, padAx - 21.5, padBz + 3.8, 1.15);
          buildTreeInto(g, cols, padAx + 21.5, padBz + 3.5, 1.12);
        }
      }

      scene.add(g);
      return { group: g, cols: cols, cx: cx, cz: cz, pumpPos: pumpPos, airPos: airPos };
    }

    function updateChunks(x, z, lite) {
      var cx = Math.floor((x + 22) / CHUNK_SIZE);
      var cz = Math.floor((z + 30) / CHUNK_SIZE);
      outerGround.position.x = x;
      outerGround.position.z = z;
      skyMesh.position.x = x;
      skyMesh.position.z = z;

      if (cx === lastCx && cz === lastCz) return;
      lastCx = cx;
      lastCz = cz;

      var rad = lite ? 1 : 2; // 3x3 (192x192m) on lite, 5x5 (320x320m) on high!
      var keep = {};
      extraPumps.length = 0;
      extraAirs.length = 0;
      for (var ix = cx - rad; ix <= cx + rad; ix++) {
        for (var iz = cz - rad; iz <= cz + rad; iz++) {
          var key = ix + ',' + iz;
          keep[key] = true;
          if (!chunks[key]) {
            chunks[key] = createChunk(ix, iz);
          }
          if (chunks[key].pumpPos) extraPumps.push(chunks[key].pumpPos);
          if (chunks[key].airPos) extraAirs.push(chunks[key].airPos);
        }
      }
      var keys = Object.keys(chunks);
      for (var k = 0; k < keys.length; k++) {
        var ck = keys[k];
        if (!keep[ck]) {
          scene.remove(chunks[ck].group);
          delete chunks[ck];
        }
      }
    }

    // Boot immediately with central neighborhoods loaded
    updateChunks(0, 0, false);

    function collideList(arr, rx, rz, r, state) {
      for (var i = 0; i < arr.length; i++) {
        var c = arr[i];
        var cx = Math.max(c.x - c.hw, Math.min(c.x + c.hw, rx));
        var cz = Math.max(c.z - c.hd, Math.min(c.z + c.hd, rz));
        var dx = rx - cx, dz = rz - cz;
        var d2 = dx * dx + dz * dz;
        if (d2 < r * r) {
          state.hit = true;
          if (d2 > 1e-6) {
            var d = Math.sqrt(d2);
            var pen = r - d;
            rx += (dx / d) * pen;
            rz += (dz / d) * pen;
          } else {
            // Inside box center — push out along shallowest axis
            var ox = c.hw - Math.abs(rx - c.x);
            var oz = c.hd - Math.abs(rz - c.z);
            if (ox < oz) rx += (rx >= c.x ? 1 : -1) * (ox + r);
            else rz += (rz >= c.z ? 1 : -1) * (oz + r);
          }
        }
      }
      return { x: rx, z: rz };
    }

    function collide(x, z, r) {
      var res = { x: x, z: z, hit: false };
      var st = { hit: false };
      var p = collideList(staticColliders, x, z, r, st);
      var rx = p.x, rz = p.z;

      var keys = Object.keys(chunks);
      for (var k = 0; k < keys.length; k++) {
        var ch = chunks[keys[k]];
        // Fast chunk AABB skip
        var ox = ch.cx * CHUNK_SIZE + 10;
        var oz = ch.cz * CHUNK_SIZE + 2;
        if (Math.abs(rx - ox) > 36 || Math.abs(rz - oz) > 36) continue;
        p = collideList(ch.cols, rx, rz, r, st);
        rx = p.x; rz = p.z;
      }
      res.x = rx; res.z = rz; res.hit = st.hit;
      return res;
    }

    function groundY(x, z) {
      // Flush inside Oficina concrete bay
      if (Math.abs(x) < 7.6 && z > -20.3 && z < -7.7) return 0.16;
      // Sidewalks anywhere in the streaming grid
      var xm = (((x + 22) % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
      var dx = Math.min(xm, CHUNK_SIZE - xm);
      var zm = (((z - 2) % 32) + 32) % 32;
      var dz = Math.min(zm, 32 - zm);
      if (dx >= 7.0 && dz >= 7.0) return 0.14;
      return 0;
    }

    function nearAnyPump(x, z) {
      if (Math.hypot(x - zones.pump.x, z - zones.pump.z) < 6.0) return true;
      for (var i = 0; i < extraPumps.length; i++) {
        if (Math.hypot(x - extraPumps[i].x, z - extraPumps[i].z) < 6.0) return true;
      }
      return false;
    }

    function nearAnyAir(x, z) {
      if (Math.hypot(x - zones.air.x, z - zones.air.z) < 4.5) return true;
      for (var i = 0; i < extraAirs.length; i++) {
        if (Math.hypot(x - extraAirs[i].x, z - extraAirs[i].z) < 4.5) return true;
      }
      return false;
    }

    return {
      CHUNK_SIZE: CHUNK_SIZE,
      zones: zones,
      sun: sun,
      isOnRoad: isOnRoad,
      updateChunks: updateChunks,
      collide: collide,
      groundY: groundY,
      nearAnyPump: nearAnyPump,
      nearAnyAir: nearAnyAir,
      getChunkCount: function () { return Object.keys(chunks).length; },
      updateShadowTarget: function (x, z) {
        sun.target.position.set(x, 0, z);
        sun.position.set(x - 55, 22, z - 48);
        sun.target.updateMatrixWorld();
      },
    };
  }

  window.buildWorld = buildWorld;
})();
