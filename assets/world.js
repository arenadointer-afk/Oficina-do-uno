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
    var staticProps = [];     // Chunk (0,0) & coastal destructible poles/trees
    var activePropHits = [];  // Newly knocked/shaken props for sparks/sounds
    var powerLineLinks = {};  // "cx,cz" -> { group, wires, disposables, lampA, lampB } for cross-chunk spans
    var zones = {
      shop: { x: 0, z: -13.5, r: 9.0 },
      pump: { x: 26, z: -9.5, r: 5.5 },
      air: { x: 33.5, z: -14.5, r: 4.0 },
    };
    var extraPumps = [];
    var extraAirs = [];
    var homePools = [];
    var activePools = [];
    var homeDoors = [];
    var activeDoors = [];
    var homeInteriors = [];
    var activeInteriors = [];
    var convenienceStoreInfo = null;

    function addColTo(arr, x, z, w, d, topY) {
      var c = { x: x, z: z, hw: w / 2, hd: d / 2, topY: (typeof topY === 'number' ? topY : 3.6), disabled: false, prop: null };
      arr.push(c);
      return c;
    }
    function addStaticCol(x, z, w, d, topY) {
      return addColTo(staticColliders, x, z, w, d, topY);
    }

    // Coastal geography: two islands separated by an animated turquoise ocean strait & connected by a Grand Coastal Bridge!
    // City 1 (Vila Sol): cx in [-1..1], cz in [-1..1] -> x in [-86..106], z in [-94..98]
    // City 2 (Praia Nova): cx === 4, cz in [-1..1] -> x in [234..298], z in [-94..98]
    var BRIDGE_Z = 2;
    var BRIDGE_X1 = 106;
    var BRIDGE_X2 = 234;
    var BEACH_W = 24;
    function isLandChunk(cx, cz) {
      return (((cx >= -1 && cx <= 1) || cx === 4) && cz >= -1 && cz <= 1);
    }
    function isOnIslandLand(x, z) {
      if (z < -94 || z > 98) return false;
      return (x >= -86 && x <= 106) || (x >= 234 && x <= 298);
    }
    function bridgeDeckY(x) {
      if (x <= BRIDGE_X1 || x >= BRIDGE_X2) return 0;
      var peak = 3.2;
      var ramp = 22;
      if (x < BRIDGE_X1 + ramp) {
        var u = (x - BRIDGE_X1) / ramp;
        return peak * (u * u * (3 - 2 * u));
      }
      if (x > BRIDGE_X2 - ramp) {
        var u2 = (BRIDGE_X2 - x) / ramp;
        return peak * (u2 * u2 * (3 - 2 * u2));
      }
      return peak;
    }
    function distOutsideBox(x, z, x1, z1, x2, z2) {
      var dx = x < x1 ? x1 - x : (x > x2 ? x - x2 : 0);
      var dz = z < z1 ? z1 - z : (z > z2 ? z - z2 : 0);
      return Math.hypot(dx, dz);
    }
    function nearestShoreDist(x, z) {
      return Math.min(
        distOutsideBox(x, z, -86, -94, 106, 98),
        distOutsideBox(x, z, 234, -94, 298, 98)
      );
    }

    // Helper: strictly reject any coordinate inside ANY road corridor!
    function isOnRoad(x, z, pad) {
      if (x >= BRIDGE_X1 && x <= BRIDGE_X2 && Math.abs(z - BRIDGE_Z) <= 6.8 + (pad || 0)) return true;
      if (!isOnIslandLand(x, z)) return false;
      var p = pad || 0;
      var xm = (((x + 22) % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
      var dx = Math.min(xm, CHUNK_SIZE - xm);
      if (dx < 7.0 + p) return true;
      var zm = (((z - 2) % 32) + 32) % 32;
      var dz = Math.min(zm, 32 - zm);
      if (dz < 7.0 + p) return true;
      return false;
    }

    // === 0. Shared Geometry & Material Pools (Zero GC leaks & Zero shader stalls!) ===
    var unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    var unitCylGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
    var unitConeGeo = new THREE.ConeGeometry(1, 1, 4);
    var unitPlaneGeo = new THREE.PlaneGeometry(1, 1);
    var matCache = {};
    function getStdMat(hex, rough, metal) {
      var key = hex + '|' + (rough || 0.7) + '|' + (metal || 0);
      if (!matCache[key]) {
        matCache[key] = new THREE.MeshStandardMaterial({
          color: hex, roughness: rough != null ? rough : 0.7, metalness: metal != null ? metal : 0,
        });
      }
      return matCache[key];
    }

    var _wPerf = window.__UNO_PERF || {};
    var _wMobile = _wPerf.isMobile != null
      ? !!_wPerf.isMobile
      : (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
        (window.matchMedia && window.matchMedia('(pointer: coarse)').matches));
    var _wFast = !!(_wMobile || _wPerf.isSoftwareGl);

    function addMeshBox(parent, w, h, d, mat, x, y, z, shadow) {
      var m = new THREE.Mesh(unitBoxGeo, mat);
      m.scale.set(w, h, d);
      m.position.set(x, y, z);
      if (shadow !== false && !_wFast) { m.castShadow = true; m.receiveShadow = true; }
      parent.add(m);
      return m;
    }

    // === 1. Dynamic 24-Hour Sky Dome (Morning -> Noon -> GTA SA Sunset -> Night with Moon & Stars!) ===
    // 24 game hours in 1 real hour = 24 / 3600 = 0.0066667 game-hours per real second!
    var HOURS_PER_SEC = 24 / 3600;
    var timeHours = 7.5; // Starts at 07:30 morning!
    var weatherState = 'clear'; // 'clear' | 'rain' | 'storm' (100% automatic & random!)
    var rainTarget = 0;         // 0 = dry, 0.68 = rain, 1.0 = heavy storm
    var stormTarget = 0;        // 0..1 storm intensity (darker sky, wind gusts, lightning)
    var autoWeatherTimer = 95 + Math.random() * 85;
    var wetness = 0;            // smooth 0..1 wet/mirrored asphalt intensity
    var storminess = 0;         // smooth 0..1 storm intensity
    var windTime = 0;
    var windX = 0.6;
    var windZ = 0.2;
    var windStrength = 0.12;
    var lightningTimer = 11 + Math.random() * 10;
    var lightningFlash = 0;
    var thunderDelay = -1;
    var thunderStrength = 0.8;
    var nightFactor = 0; // smooth 0..1 darkness factor
    var activeSunDir = new THREE.Vector3(0.65, 0.35, -0.66).normalize();
    var activeMoonDir = new THREE.Vector3(-0.65, 0.45, 0.60).normalize();

    var skyGeo = new THREE.SphereGeometry(280, 32, 18);
    var skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uSunDir: { value: activeSunDir.clone() },
        uMoonDir: { value: activeMoonDir.clone() },
        uZenith: { value: new THREE.Color(0x1453b8) },
        uMidSky: { value: new THREE.Color(0x4e94e3) },
        uHorizon: { value: new THREE.Color(0xcbe4f7) },
        uSunVis: { value: 1.0 },
        uMoonVis: { value: 0.0 },
        uRain: { value: 0.0 },
        uTime: { value: 0.0 },
        uCloudSteps: { value: 0 },
      },
      vertexShader: [
        'varying vec3 vDir;',
        'void main() {',
        '  vDir = normalize(position);',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '  gl_Position.z = gl_Position.w * 0.999999; // o céu nunca é cortado pelo alcance da câmera',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uSunDir;',
        'uniform vec3 uMoonDir;',
        'uniform vec3 uZenith;',
        'uniform vec3 uMidSky;',
        'uniform vec3 uHorizon;',
        'uniform float uSunVis;',
        'uniform float uMoonVis;',
        'uniform float uRain;',
        'uniform float uTime;',
        'uniform int uCloudSteps;',
        'varying vec3 vDir;',
        'float hash21(vec2 p) {',
        '  vec3 p3 = fract(vec3(p.xyx) * 0.1031);',
        '  p3 += dot(p3, p3.yzx + 33.33);',
        '  return fract((p3.x + p3.y) * p3.z);',
        '}',
        'float vnoise(vec2 p) {',
        '  vec2 i = floor(p);',
        '  vec2 f = fract(p);',
        '  vec2 u = f * f * (3.0 - 2.0 * f);',
        '  return mix(',
        '    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),',
        '    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),',
        '    u.y',
        '  );',
        '}',
        'float fbmCloud(vec2 p) {',
        '  float v = 0.0, a = 0.54;',
        '  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);',
        _wFast ? '  for (int i = 0; i < 3; i++) {' : '  for (int i = 0; i < 4; i++) {',
        '    v += a * vnoise(p);',
        '    p = rot * p * 2.04 + vec2(11.3, 6.7);',
        '    a *= 0.49;',
        '  }',
        '  return v;',
        '}',
        'float hash31(vec3 p) {',
        '  p = fract(p * 0.1031);',
        '  p += dot(p, p.zyx + 31.32);',
        '  return fract((p.x + p.y) * p.z);',
        '}',
        'float noise3(vec3 p) {',
        '  vec3 i = floor(p), f = fract(p);',
        '  f = f * f * (3.0 - 2.0 * f);',
        '  return mix(',
        '    mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x), mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),',
        '    mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x), mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y),',
        '    f.z);',
        '}',
        // Camada de nuvens entre as alturas 1.0 e 1.7 (unidades do céu)
        'float cloudDensity(vec3 p, float cov) {',
        '  float h = (p.y - 1.0) / 0.7;',
        '  if (h <= 0.0 || h >= 1.0) return 0.0;',
        '  vec3 q = p * 1.7 + vec3(uTime * 0.018, 0.0, uTime * 0.007);',
        '  float n = noise3(q) * 0.57 + noise3(q * 2.1) * 0.29 + noise3(q * 4.3) * 0.14;',
        '  float shape = smoothstep(0.0, 0.2, h) * (1.0 - smoothstep(0.45, 1.0, h));',
        '  return clamp((n - cov) * 4.0, 0.0, 1.0) * shape;',
        '}',
        // rgb = luz acumulada (pré-multiplicada), a = opacidade
        'vec4 marchClouds(vec3 d, vec3 sDir, vec3 lit, vec3 shade, float cov) {',
        '  float t0 = 1.0 / (d.y + 0.08);',
        '  float dt = (1.7 / (d.y + 0.08) - t0) / float(uCloudSteps);',
        '  float jitter = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.0058))));',
        '  vec4 acc = vec4(0.0);',
        '  for (int i = 0; i < 16; i++) {',
        '    if (i >= uCloudSteps || acc.a > 0.97) break;',
        '    float t = t0 + dt * (float(i) + jitter);',
        '    vec3 p = vec3(d.x * t, (d.y + 0.08) * t, d.z * t);',
        '    float den = cloudDensity(p, cov);',
        '    if (den < 0.01) continue;',
        '    float occ = cloudDensity(p + sDir * 0.22, cov);',
        '    vec3 c = mix(shade, lit, clamp(1.0 - occ * 1.3, 0.0, 1.0));',
        '    float a = 1.0 - exp(-den * dt * 5.0);',
        '    acc += (1.0 - acc.a) * vec4(c * a, a);',
        '  }',
        '  return acc;',
        '}',
        // Espalhamento simples: Rayleigh (azul) + Mie (névoa em volta do sol)
        'vec3 atmosphere(vec3 d, vec3 s) {',
        '  vec3 bR = vec3(0.058, 0.135, 0.331);',
        '  float bM = 0.021;',
        '  float mView = 1.0 / (max(d.y, 0.0) + 0.12);',
        '  float mSun = 1.0 / (max(s.y, 0.0) + 0.12);',
        '  float mu = dot(d, s);',
        '  float pR = 0.75 * (1.0 + mu * mu);',
        '  float pM = 0.3 / pow(1.58 - 1.52 * mu, 1.5) * 0.5;',
        '  vec3 ext = bR + vec3(bM);',
        '  vec3 sunLight = exp(-ext * mSun * 0.9);',
        '  return sunLight * (bR * pR + vec3(bM * pM)) / ext * (1.0 - exp(-ext * mView)) * 1.35;',
        '}',
        'void main() {',
        '  vec3 d = normalize(vDir);',
        '  float e = max(0.0, d.y);',
        '  vec3 sDir = normalize(uSunDir);',
        '  vec3 mDir = normalize(uMoonDir);',
        '  // HDR Rayleigh atmospheric scattering gradient with crisp optical depth',
        '  float optDepth = pow(e, 0.50);',
        '  vec3 col = mix(uHorizon * 1.15, uMidSky * 1.05, smoothstep(0.0, 0.34, optDepth));',
        '  col = mix(col, uZenith * 0.96, smoothstep(0.24, 0.90, e));',
        '  // Luminous golden-hour horizon scattering band',
        '  float clearF = 1.0 - uRain * 0.78;',
        '  float warmSunset = 1.0 - smoothstep(0.04, 0.52, max(0.0, sDir.y));',
        '  float horizonGlow = exp(-e * 7.2);',
        '  vec3 horizonTint = mix(uHorizon * 1.12, vec3(1.45, 0.72, 0.34), warmSunset * 0.65);',
        '  col = mix(col, horizonTint, horizonGlow * 0.50 * (0.55 + 0.45 * clearF));',
        '  // HDR Henyey-Greenstein Mie forward scattering + solar corona & disc (> 1.0 radiance!)',
        '  float sunCos = max(0.0, dot(d, sDir));',
        '  float g = 0.76;',
        '  float mie = (1.0 - g * g) / pow(max(0.06, 1.0 + g * g - 2.0 * g * sunCos), 1.5);',
        '  vec3 sunColor = mix(vec3(1.6, 1.42, 1.12), vec3(1.85, 0.92, 0.42), warmSunset);',
        '  col += sunColor * (mie * 0.095 + pow(sunCos, 10.0) * 0.34 + pow(sunCos, 64.0) * 0.75) * uSunVis * clearF;',
        '  col += vec3(3.4, 3.0, 2.3) * smoothstep(0.9978, 0.9993, sunCos) * uSunVis * clearF;',
        '  // Espalhamento atmosférico por cima da paleta (só de dia e com tempo limpo)',
        '  col = mix(col, atmosphere(d, sDir), 0.6 * uSunVis * clearF);',
        '  // Night moon aureole',
        '  float moonCos = max(0.0, dot(d, mDir));',
        '  col += vec3(0.45, 0.62, 1.0) * (pow(moonCos, 14.0) * 0.34 + pow(moonCos, 80.0) * 0.45) * uMoonVis * (1.0 - uRain * 0.55);',
        '  // Multi-layered volumetric HDR cumulus clouds with lit tops & shaded bases',
        '  if (d.y > 0.02 && uCloudSteps > 0) {',
        '    float warm = warmSunset;',
        '    vec3 lit = mix(vec3(1.25, 1.22, 1.18), vec3(1.5, 0.85, 0.5), warm * 0.72);',
        '    vec3 shade = mix(vec3(0.46, 0.56, 0.72), vec3(0.52, 0.36, 0.36), warm * 0.65);',
        '    vec3 night = mix(uZenith * 1.35, vec3(0.18, 0.24, 0.38), 0.48);',
        '    float day = clamp(uSunVis * 1.25, 0.0, 1.0);',
        '    lit = mix(night * 1.3, lit, day);',
        '    shade = mix(night * 0.8, shade, day);',
        '    lit = mix(lit, uHorizon * 0.8, uRain * 0.75);',
        '    shade = mix(shade, vec3(0.2, 0.23, 0.29), uRain * 0.75);',
        '    vec4 cl = marchClouds(d, sDir, lit, shade, mix(0.54, 0.38, uRain));',
        '    float fade = smoothstep(0.02, 0.2, d.y);',
        '    col = col * (1.0 - cl.a * fade) + cl.rgb * fade;',
        '  } else if (d.y > 0.02) {',
        '    vec2 cUv = (d.xz / (d.y + 0.16)) * 1.18 + vec2(uTime * 0.010, uTime * 0.004);',
        '    float n = fbmCloud(cUv);',
        '    float nSun = fbmCloud(cUv + sDir.xz * 0.12);',
        '    float cov = mix(0.50, 0.25, uRain);',
        '    float cDens = smoothstep(cov, cov + 0.26, n);',
        '    float cShade = clamp(0.42 + (n - nSun) * 2.4 + pow(sunCos, 2.5) * 0.45, 0.0, 1.0);',
        '    float cHorizonFade = smoothstep(0.02, 0.18, d.y);',
        '    float cAlpha = cDens * cHorizonFade * mix(0.76, 0.92, uRain);',
        '    float silverRim = smoothstep(0.60, 0.98, sunCos) * (1.0 - cDens * 0.58) * 1.15;',
        '    vec3 cloudShadow = mix(vec3(0.48, 0.58, 0.74), vec3(0.56, 0.38, 0.36), warmSunset * 0.65);',
        '    vec3 cloudLit = mix(vec3(1.28, 1.24, 1.18), vec3(1.52, 0.86, 0.50), warmSunset * 0.72);',
        '    vec3 dayCloud = mix(cloudShadow, cloudLit, cShade);',
        '    dayCloud += sunColor * silverRim * 0.42 * uSunVis * clearF;',
        '    // High wispy cirrus streak layer',
        '    vec2 wUv = (d.xz / (d.y + 0.28)) * 0.62 + vec2(-uTime * 0.005, uTime * 0.002);',
        '    float cirrus = smoothstep(0.62, 0.85, fbmCloud(wUv * vec2(1.9, 0.8))) * 0.24 * cHorizonFade * clearF;',
        '    col = mix(col, mix(uHorizon * 1.15, cloudLit, 0.6), cirrus * uSunVis);',
        '    vec3 nightCloud = mix(uZenith * 1.35, vec3(0.18, 0.24, 0.38), 0.48) + vec3(0.45, 0.58, 0.88) * pow(moonCos, 5.0) * 0.24 * uMoonVis;',
        '    vec3 cCol = mix(nightCloud, dayCloud, clamp(uSunVis * 1.25 + 0.12 * (1.0 - uMoonVis), 0.0, 1.0));',
        '    cCol = mix(cCol, mix(vec3(0.24, 0.28, 0.35), uHorizon * 0.85, 0.38), uRain * 0.78);',
        '    col = mix(col, cCol, cAlpha);',
        '  }',
        '  if (d.y < 0.0) col = mix(uHorizon * 0.58, vec3(0.08, 0.09, 0.11), clamp(-d.y * 4.0, 0.0, 1.0));',
        '  gl_FragColor = vec4(col, 1.0);',
        '}',
      ].join('\n'),
    });
    var skyMesh = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyMesh);

    // Detailed cratered Moon sphere + twinkling Stars dome (follow player via skyMesh!)
    var moonCanvas = document.createElement('canvas');
    moonCanvas.width = 128; moonCanvas.height = 128;
    var mctx = moonCanvas.getContext('2d');
    var mGrad = mctx.createRadialGradient(58, 56, 8, 64, 64, 62);
    mGrad.addColorStop(0, '#fffdf4');
    mGrad.addColorStop(0.75, '#e8e4d4');
    mGrad.addColorStop(1, '#c8c4b8');
    mctx.fillStyle = mGrad;
    mctx.beginPath(); mctx.arc(64, 64, 60, 0, Math.PI * 2); mctx.fill();
    mctx.fillStyle = 'rgba(120,118,112,0.28)';
    [[44,48,14],[76,42,10],[72,78,16],[42,82,9],[58,64,7],[88,62,8]].forEach(function (cr) {
      mctx.beginPath(); mctx.arc(cr[0], cr[1], cr[2], 0, Math.PI * 2); mctx.fill();
    });
    var moonTex = new THREE.CanvasTexture(moonCanvas);
    var moonMesh = new THREE.Mesh(
      new THREE.CircleGeometry(11.5, 22),
      new THREE.MeshBasicMaterial({ map: moonTex, transparent: true, fog: false, depthWrite: false, opacity: 0 })
    );
    skyMesh.add(moonMesh);

    var starCount = 210;
    var starPos = new Float32Array(starCount * 3);
    for (var sti = 0; sti < starCount; sti++) {
      var th = Math.random() * Math.PI * 2;
      var ph = Math.acos(0.12 + Math.random() * 0.88);
      var sr = 258;
      starPos[sti * 3] = Math.sin(ph) * Math.cos(th) * sr;
      starPos[sti * 3 + 1] = Math.cos(ph) * sr;
      starPos[sti * 3 + 2] = Math.sin(ph) * Math.sin(th) * sr;
    }
    var starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    var starMat = new THREE.PointsMaterial({
      color: 0xeef2ff, size: 2.1, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false,
    });
    var starPoints = new THREE.Points(starGeo, starMat);
    skyMesh.add(starPoints);

    // Dynamic HDR PMREM environment map (re-bakes gently when sun/weather shifts)
    var envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(20, 16, 10), skyMat));
    var envGround = new THREE.Mesh(
      new THREE.PlaneGeometry(50, 50),
      new THREE.MeshBasicMaterial({ color: 0x3b352c })
    );
    envGround.rotation.x = -Math.PI / 2;
    envGround.position.y = -3;
    envScene.add(envGround);
    var pmremGen = null;
    var envTarget = null;
    var lastEnvHour = -99;
    var lastEnvWet = -99;
    var lastEnvAt = 0;
    function refreshHdrEnv(force, curSpeed) {
      if (!pmremGen) {
        try { pmremGen = new THREE.PMREMGenerator(renderer); } catch (_e) { return; }
      }
      var nowMs = performance.now();
      if (!force) {
        if (_wPerf.isSoftwareGl) return;
        if (Math.abs(curSpeed || 0) > 12) return; // Never hitch the car with cube-map rebuilds at high speed
        if (nowMs - lastEnvAt < 8000) return;
        if (Math.abs(timeHours - lastEnvHour) < 0.55 && Math.abs(wetness - lastEnvWet) < 0.34) return;
      }
      try {
        var steps = skyMat.uniforms.uCloudSteps.value;
        skyMat.uniforms.uCloudSteps.value = 0;
        var nextEnv = pmremGen.fromScene(envScene, 0.03);
        skyMat.uniforms.uCloudSteps.value = steps;
        if (envTarget) envTarget.dispose();
        envTarget = nextEnv;
        scene.environment = envTarget.texture;
        if ('environmentIntensity' in scene) scene.environmentIntensity = 1.18;
        lastEnvHour = timeHours;
        lastEnvWet = wetness;
        lastEnvAt = nowMs;
      } catch (_e2) {}
    }
    refreshHdrEnv(true, 0);

    // Dynamic Lighting Rig (Morning / Day / GTA SA Sunset / Moonlight Night)
    var hemi = new THREE.HemisphereLight(0xaad0ff, 0x3b352c, 0.88);
    scene.add(hemi);

    var isMobileGpu = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    var isSwGpu = (function () {
      try {
        var gl = renderer.getContext();
        var dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
        var r = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
        return /swiftshader|llvmpipe|software/i.test(r);
      } catch (_e) { return true; }
    })();
    var isLowMidMobile = isMobileGpu && (
      (navigator.deviceMemory && navigator.deviceMemory <= 5) ||
      (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 6)
    );
    var shadowMapRes = _wMobile ? 512 : 2048;

    var sun = new THREE.DirectionalLight(0xfff1d6, 2.55);
    sun.position.set(55, 42, -48);
    sun.castShadow = !_wFast;
    sun.shadow.mapSize.set(shadowMapRes, shadowMapRes);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 145;
    var sd = _wMobile ? 26 : 30;
    var shadowTexelSize = (sd * 2) / shadowMapRes;
    sun.shadow.camera.left = -sd;
    sun.shadow.camera.right = sd;
    sun.shadow.camera.top = sd;
    sun.shadow.camera.bottom = -sd;
    sun.shadow.radius = 3.5; // borda suave (PCF)
    sun.shadow.bias = -0.00038;
    sun.shadow.normalBias = 0.024;
    scene.add(sun);
    scene.add(sun.target);

    scene.fog = new THREE.FogExp2(0xc4b099, _wMobile ? 0.0068 : 0.0054);

    // === 2. Shared Procedural PBR Materials ===
    tex.asphalt.map.repeat.set(12, 12);
    tex.asphalt.roughnessMap.repeat.set(12, 12);
    if (tex.asphalt.bumpMap) tex.asphalt.bumpMap.repeat.set(12, 12);
    if (tex.asphalt.normalMap) tex.asphalt.normalMap.repeat.set(12, 12);
    var asphaltMat = new THREE.MeshStandardMaterial({
      map: tex.asphalt.map,
      roughnessMap: tex.asphalt.roughnessMap,
      normalMap: tex.asphalt.normalMap || null,
      normalScale: new THREE.Vector2(1.05, 1.05),
      bumpMap: tex.asphalt.normalMap ? null : (tex.asphalt.bumpMap || null),
      bumpScale: 0.045,
      roughness: 1.0,
      metalness: 0.06,
      envMapIntensity: _wFast ? 0.90 : 1.25,
    });

    // === 2B. Mirrored Reflective Wet Road GLSL Shader + Rain Streaks ===
    // Single lightweight overlay plane following the player — zero extra render passes (60 FPS mobile!)
    var wetMirrorMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      uniforms: {
        uWet: { value: 0.0 },
        uTime: { value: 0.0 },
        uSkyZenith: { value: new THREE.Color(0x2a5b9c) },
        uSkyHorizon: { value: new THREE.Color(0xe8c499) },
        uSunDir: { value: activeSunDir.clone() },
        uMoonDir: { value: activeMoonDir.clone() },
        uSunVis: { value: 1.0 },
        uMoonVis: { value: 0.0 },
        uNight: { value: 0.0 },
        tRefl: { value: null },
        uReflMatrix: { value: new THREE.Matrix4() },
        uReflOn: { value: 0.0 },
        uReflEncode: { value: 0.0 },
      },
      vertexShader: [
        'varying vec3 vWorld;',
        'void main() {',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vWorld = wp.xyz;',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform float uWet;',
        'uniform float uTime;',
        'uniform vec3 uSkyZenith;',
        'uniform vec3 uSkyHorizon;',
        'uniform vec3 uSunDir;',
        'uniform vec3 uMoonDir;',
        'uniform float uSunVis;',
        'uniform float uMoonVis;',
        'uniform float uNight;',
        'uniform sampler2D tRefl;',
        'uniform mat4 uReflMatrix;',
        'uniform float uReflOn;',
        'uniform float uReflEncode;',
        'varying vec3 vWorld;',
        'float hash21(vec2 p) {',
        '  p = fract(p * vec2(123.34, 456.21));',
        '  p += dot(p, p + 45.32);',
        '  return fract(p.x * p.y);',
        '}',
        'void main() {',
        '  if (uWet < 0.01) discard;',
        // Clip mirror cleanly to City 1 & City 2 land corridors only (never over open ocean!)
        '  bool inC1 = vWorld.x >= -86.0 && vWorld.x <= 106.0 && vWorld.z >= -94.0 && vWorld.z <= 98.0;',
        '  bool inC2 = vWorld.x >= 234.0 && vWorld.x <= 298.0 && vWorld.z >= -94.0 && vWorld.z <= 98.0;',
        '  if (!inC1 && !inC2) discard;',
        '  float xm = mod(vWorld.x + 22.0, 64.0);',
        '  float dx = min(xm, 64.0 - xm);',
        '  float zm = mod(vWorld.z - 2.0, 32.0);',
        '  float dz = min(zm, 32.0 - zm);',
        '  float onRoad = max(step(dx, 6.95), step(dz, 6.95));',
        '  if (onRoad < 0.5) discard;',
        // Soft distance fade to blend seamlessly into horizon fog
        '  float dist = length(vWorld.xz - cameraPosition.xz);',
        '  float distFade = 1.0 - smoothstep(26.0, 78.0, dist);',
        '  if (distFade < 0.01) discard;',
        // Animated raindrop ripple perturbation
        '  vec2 cell = floor(vWorld.xz * 0.72);',
        '  vec2 fuv = fract(vWorld.xz * 0.72) - 0.5;',
        '  float rnd = hash21(cell);',
        '  float rt = fract(uTime * 1.45 + rnd);',
        '  float ring = sin((length(fuv) - rt * 0.42) * 38.0) * (1.0 - rt) * smoothstep(0.45, 0.05, length(fuv));',
        '  vec3 N = normalize(vec3((fuv.x) * ring * 0.14 * uWet, 1.0, (fuv.y) * ring * 0.14 * uWet));',
        '  vec3 V = normalize(cameraPosition - vWorld);',
        '  vec3 R = reflect(-V, N);',
        // Mirrored sky reflection + Fresnel intensity (stronger mirror at grazing driving angles!)
        '  float fres = 0.24 + 0.72 * pow(1.0 - max(0.0, dot(N, V)), 2.8);',
        '  vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, smoothstep(0.0, 0.45, max(0.0, R.y)));',
        // Crisp mirrored Sun or Moon streaking column!
        '  float sunRefl = pow(max(0.0, dot(R, normalize(uSunDir))), 22.0) * uSunVis;',
        '  float moonRefl = pow(max(0.0, dot(R, normalize(uMoonDir))), 18.0) * uMoonVis;',
        '  vec3 col = skyRefl * 0.92 + vec3(1.0, 0.80, 0.46) * sunRefl * 1.15 + vec3(0.75, 0.86, 1.0) * moonRefl * 1.1;',
        '  if (uReflOn > 0.5) {',
        '    vec4 rc = uReflMatrix * vec4(vWorld, 1.0);',
        '    vec2 ruv = rc.xy / rc.w + N.xz * 0.12;',
        '    vec3 real = texture2D(tRefl, ruv).rgb;',
        '    if (uReflEncode > 0.5) real = pow(real / (1.0 + real * 0.35), vec3(0.4545));',
        '    col = real;',
        '  }',
        // Warm streetlamp mirrored light pools repeating along road curbs
        '  float lampWave = pow(max(0.0, cos(vWorld.x * 0.2618)), 10.0) * (0.28 + uNight * 0.95);',
        '  float curbBand = smoothstep(3.2, 6.9, min(dx, dz));',
        '  col += vec3(1.0, 0.72, 0.30) * lampWave * curbBand * 0.55;',
        // Subtle puddle depth modulation (deep mirror pools vs damp asphalt)
        '  float puddle = 0.55 + 0.45 * sin(vWorld.x * 0.19) * cos(vWorld.z * 0.17);',
        '  float alpha = clamp(uWet * fres * puddle * distFade * 0.76, 0.0, 0.72);',
        '  gl_FragColor = vec4(col, alpha);',
        '}',
      ].join('\n'),
    });
    var wetMirrorGeo = new THREE.PlaneGeometry(_wFast ? 96 : 160, _wFast ? 96 : 160);
    var wetMirrorMesh = new THREE.Mesh(wetMirrorGeo, wetMirrorMat);
    wetMirrorMesh.rotation.x = -Math.PI / 2;
    wetMirrorMesh.position.y = 0.009;
    scene.add(wetMirrorMesh);

    // Reflexo planar: a cena é desenhada de novo, espelhada no plano da rua, em baixa resolução
    var reflTarget = null;
    var reflCam = new THREE.PerspectiveCamera();
    var reflPlane = new THREE.Plane();
    var reflClip = new THREE.Vector4(), reflQ = new THREE.Vector4();
    var reflPos = new THREE.Vector3(), reflDir = new THREE.Vector3(), reflUp = new THREE.Vector3();
    function renderReflection(camera) {
      var y0 = wetMirrorMesh.position.y;
      if (!reflTarget) {
        reflTarget = new THREE.WebGLRenderTarget(_wMobile ? 384 : 768, _wMobile ? 192 : 384, { type: THREE.HalfFloatType });
        wetMirrorMat.uniforms.tRefl.value = reflTarget.texture;
      }
      camera.updateMatrixWorld();
      reflPos.setFromMatrixPosition(camera.matrixWorld);
      if (reflPos.y <= y0) return false;
      camera.getWorldDirection(reflDir);
      reflUp.set(0, 1, 0).applyQuaternion(camera.getWorldQuaternion(reflCam.quaternion));
      reflCam.position.set(reflPos.x, 2 * y0 - reflPos.y, reflPos.z);
      reflCam.up.set(reflUp.x, -reflUp.y, reflUp.z);
      reflCam.lookAt(reflPos.x + reflDir.x, 2 * y0 - reflPos.y - reflDir.y, reflPos.z + reflDir.z);
      reflCam.far = camera.far;
      reflCam.updateMatrixWorld();
      reflCam.projectionMatrix.copy(camera.projectionMatrix);
      wetMirrorMat.uniforms.uReflMatrix.value
        .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
        .multiply(reflCam.projectionMatrix)
        .multiply(reflCam.matrixWorldInverse);

      // Projeção oblíqua: corta tudo que está abaixo do asfalto
      reflPlane.set(reflUp.set(0, 1, 0), -y0).applyMatrix4(reflCam.matrixWorldInverse);
      reflClip.set(reflPlane.normal.x, reflPlane.normal.y, reflPlane.normal.z, reflPlane.constant);
      var e = reflCam.projectionMatrix.elements;
      reflQ.set((Math.sign(reflClip.x) + e[8]) / e[0], (Math.sign(reflClip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
      reflClip.multiplyScalar(2 / reflClip.dot(reflQ));
      e[2] = reflClip.x; e[6] = reflClip.y; e[10] = reflClip.z + 1; e[14] = reflClip.w;

      var prevTarget = renderer.getRenderTarget();
      var prevShadow = renderer.shadowMap.needsUpdate;
      var prevSteps = skyMat.uniforms.uCloudSteps.value;
      renderer.shadowMap.needsUpdate = false;
      skyMat.uniforms.uCloudSteps.value = 0;
      wetMirrorMesh.visible = false;
      renderer.setRenderTarget(reflTarget);
      renderer.clear();
      renderer.render(scene, reflCam);
      renderer.setRenderTarget(prevTarget);
      wetMirrorMesh.visible = true;
      skyMat.uniforms.uCloudSteps.value = prevSteps;
      renderer.shadowMap.needsUpdate = prevShadow;
      return true;
    }

    // Chamada pelo game.js antes de cada quadro. high = "Gráf: Alto"; post = há pós-processamento
    function preRender(camera, high, post) {
      // Lua e estrelas (filhas do céu) também precisam caber no alcance da câmera
      skyMesh.scale.setScalar(Math.min(1, camera.far * 0.9 / 280));
      skyMat.uniforms.uCloudSteps.value = high ? (_wMobile ? 8 : 14) : 0;
      var on = high && wetMirrorMesh.visible && renderReflection(camera);
      wetMirrorMat.uniforms.uReflOn.value = on ? 1 : 0;
      wetMirrorMat.uniforms.uReflEncode.value = post ? 0 : 1;
    }

    // Lightweight Rain Streaks (1 draw call, fewer drops on mobile to reduce vertex uploads)
    var RAIN_COUNT = _wFast ? 64 : 180;
    var rainPos = new Float32Array(RAIN_COUNT * 6);
    var rainSeeds = new Float32Array(RAIN_COUNT * 3);
    for (var ri = 0; ri < RAIN_COUNT; ri++) {
      rainSeeds[ri * 3] = (Math.random() - 0.5) * 44;
      rainSeeds[ri * 3 + 1] = Math.random() * 20;
      rainSeeds[ri * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    var rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    var rainMat = new THREE.LineBasicMaterial({
      color: 0xcbe0f5, transparent: true, opacity: 0, depthWrite: false,
    });
    var rainLines = new THREE.LineSegments(rainGeo, rainMat);
    rainLines.frustumCulled = false;
    scene.add(rainLines);

    var concreteMat = new THREE.MeshStandardMaterial({
      map: tex.concrete.map,
      roughnessMap: _wFast ? null : tex.concrete.roughnessMap,
      normalMap: _wFast ? null : (tex.concrete.normalMap || null),
      normalScale: new THREE.Vector2(0.85, 0.85),
      bumpMap: (_wFast || tex.concrete.normalMap) ? null : (tex.concrete.bumpMap || null),
      bumpScale: 0.04,
      roughness: _wFast ? 0.9 : 1.0,
      metalness: 0.02,
      envMapIntensity: _wFast ? 0.60 : 0.82,
    });
    tex.concrete.map.repeat.set(5, 3);
    tex.concrete.roughnessMap.repeat.set(5, 3);
    if (tex.concrete.normalMap) tex.concrete.normalMap.repeat.set(5, 3);
    if (tex.concrete.bumpMap) tex.concrete.bumpMap.repeat.set(5, 3);

    var shopFloorMat = new THREE.MeshStandardMaterial({
      map: tex.shopFloor.map,
      roughnessMap: _wFast ? null : tex.shopFloor.roughnessMap,
      normalMap: _wFast ? null : (tex.shopFloor.normalMap || null),
      normalScale: new THREE.Vector2(0.92, 0.92),
      roughness: _wFast ? 0.84 : 1.0,
      metalness: 0.08,
      envMapIntensity: _wFast ? 0.65 : 0.95,
    });
    tex.shopFloor.map.repeat.set(3, 3);
    tex.shopFloor.roughnessMap.repeat.set(3, 3);
    if (tex.shopFloor.normalMap) tex.shopFloor.normalMap.repeat.set(3, 3);

    var grassMat = new THREE.MeshStandardMaterial({
      map: tex.grass,
      bumpMap: _wFast ? null : (tex.grassBump || null),
      bumpScale: 0.06,
      roughness: 0.96,
      metalness: 0.0,
    });
    tex.grass.repeat.set(22, 22);
    if (tex.grassBump) tex.grassBump.repeat.set(22, 22);
    var plazaGrassMat = new THREE.MeshStandardMaterial({
      color: 0x3b582c,
      bumpMap: _wFast ? null : (tex.grassBump || null),
      bumpScale: 0.05,
      roughness: 0.95,
    });

    // GPU-Instanced roadside grass/shrub tufts (single draw call!)
    (function buildInstancedFoliage() {
      var TUFT_COUNT = _wFast ? 90 : 200;
      var bladeGeo = new THREE.ConeGeometry(0.18, 0.44, 4);
      bladeGeo.translate(0, 0.22, 0);
      var tuftMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.92,
        metalness: 0.0,
      });
      var inst = new THREE.InstancedMesh(bladeGeo, tuftMat, TUFT_COUNT);
      inst.receiveShadow = false;
      inst.castShadow = false;
      var dummy = new THREE.Object3D();
      var tint = new THREE.Color();
      var placed = 0;
      var tries = 0;
      while (placed < TUFT_COUNT && tries < 1800) {
        tries++;
        // Scatter naturally near sidewalk edges, lawns, plaza borders & curb transitions
        var rx = -70 + hash2(tries * 1.37, 5.91) * 165;
        var rz = -68 + hash2(9.13, tries * 2.17) * 136;
        // Skip paved asphalt lanes strictly (vertical x=-22+64*k, horizontal z=2+32*m)
        var xm = ((rx + 22) % 64 + 64) % 64;
        var dxR = Math.min(xm, 64 - xm);
        var zm = ((rz - 2) % 32 + 32) % 32;
        var dzR = Math.min(zm, 32 - zm);
        if (dxR < 7.2 || dzR < 7.2) continue;
        // Only hug edges of road/curb or plaza lawns for natural transition detail
        var nearCurb = (dxR < 9.2) || (dzR < 9.2);
        if (!nearCurb && hash2(rx, rz) > 0.28) continue;
        var s = 0.72 + hash2(rx * 2.1, rz * 1.7) * 0.65;
        dummy.position.set(rx, 0.12, rz);
        dummy.rotation.set(
          (hash2(rz, rx) - 0.5) * 0.18,
          hash2(rx + 4, rz + 7) * Math.PI * 2,
          (hash2(rx * 3, rz) - 0.5) * 0.18
        );
        dummy.scale.set(s * (0.9 + hash2(tries, 1.1) * 0.35), s * (0.75 + hash2(tries, 3.3) * 0.55), s);
        dummy.updateMatrix();
        inst.setMatrixAt(placed, dummy.matrix);
        // Subtle olive / emerald / dry-tip grass palette
        var cRoll = hash2(rx * 0.7, rz * 0.9);
        tint.setRGB(0.22 + cRoll * 0.12, 0.36 + cRoll * 0.14, 0.14 + cRoll * 0.06);
        inst.setColorAt(placed, tint);
        placed++;
      }
      inst.count = placed;
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      scene.add(inst);
    })();

    // Dark seabed far below animated turquoise ocean (prevents grass poking through sea!)
    var outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(900, 900),
      new THREE.MeshBasicMaterial({ color: 0x0e334a })
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.set(106, -2.4, 2);
    scene.add(outerGround);

    // === 2C. Animated Coastal Ocean GLSL Shader (waves, turquoise shallows, surf foam & sun/moon glints!) ===
    var oceanMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      uniforms: {
        uTime: { value: 0.0 },
        uSunDir: { value: activeSunDir.clone() },
        uMoonDir: { value: activeMoonDir.clone() },
        uSkyHorizon: { value: new THREE.Color(0xcfe2f0) },
        uSkyZenith: { value: new THREE.Color(0x265ea8) },
        uSunVis: { value: 1.0 },
        uMoonVis: { value: 0.0 },
        uNight: { value: 0.0 },
        uStorm: { value: 0.0 },
      },
      vertexShader: [
        'varying vec3 vWorld;',
        'void main() {',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vWorld = wp.xyz;',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime;',
        'uniform vec3 uSunDir;',
        'uniform vec3 uMoonDir;',
        'uniform vec3 uSkyHorizon;',
        'uniform vec3 uSkyZenith;',
        'uniform float uSunVis;',
        'uniform float uMoonVis;',
        'uniform float uNight;',
        'uniform float uStorm;',
        'varying vec3 vWorld;',
        'float sdRect(vec2 p, vec2 bmin, vec2 bmax) {',
        '  vec2 c = (bmin + bmax) * 0.5;',
        '  vec2 h = (bmax - bmin) * 0.5;',
        '  vec2 d = abs(p - c) - h;',
        '  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);',
        '}',
        'void main() {',
        '  vec2 wp = vWorld.xz;',
        '  float d1 = sdRect(wp, vec2(-86.0, -94.0), vec2(106.0, 98.0));',
        '  float d2 = sdRect(wp, vec2(234.0, -94.0), vec2(298.0, 98.0));',
        '  float dLand = min(d1, d2);',
        '  if (dLand < 16.0) discard;',
        // Animated ocean wave normal
        '  float waveAmp = 0.065 + uStorm * 0.09;',
        '  float w1 = sin(wp.x * 0.24 + uTime * 1.45 + cos(wp.y * 0.14) * 1.2);',
        '  float w2 = cos(wp.y * 0.28 - uTime * 1.18 + sin(wp.x * 0.18) * 1.0);',
        '  float w3 = sin((wp.x + wp.y) * 0.42 + uTime * 2.1) * 0.45;',
        '  vec3 N = normalize(vec3((w1 + w3) * waveAmp, 1.0, (w2 - w3) * waveAmp));',
        '  vec3 V = normalize(cameraPosition - vWorld);',
        '  vec3 R = reflect(-V, N);',
        '  float fres = 0.18 + 0.78 * pow(1.0 - max(0.0, dot(N, V)), 3.0);',
        // Turquoise shallow water near sand beaches blending into rich deep ocean blue!
        '  float shallowF = 1.0 - smoothstep(20.0, 62.0, dLand);',
        '  vec3 deepCol = mix(vec3(0.04, 0.22, 0.40), vec3(0.01, 0.06, 0.14), uNight);',
        '  vec3 shallowCol = mix(vec3(0.08, 0.56, 0.62), vec3(0.04, 0.20, 0.28), uNight);',
        '  vec3 baseCol = mix(deepCol, shallowCol, shallowF);',
        '  vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, smoothstep(0.0, 0.55, max(0.0, R.y)));',
        '  vec3 col = mix(baseCol, skyRefl, fres * 0.58);',
        // Shimmering sun & moon specular sparkle trails
        '  float sunG = pow(max(0.0, dot(R, normalize(uSunDir))), 34.0) * uSunVis;',
        '  float moonG = pow(max(0.0, dot(R, normalize(uMoonDir))), 26.0) * uMoonVis;',
        '  col += vec3(1.0, 0.90, 0.66) * sunG * 1.45 + vec3(0.76, 0.88, 1.0) * moonG * 1.15;',
        // White animated surf foam lapping against golden beaches!
        '  float surfEdge = 21.0 + sin(uTime * 1.9 + wp.y * 0.16 + wp.x * 0.12) * 1.9;',
        '  float foam = smoothstep(4.2, 0.0, abs(dLand - surfEdge)) * (0.65 + 0.35 * sin(uTime * 3.1 + wp.y * 0.4));',
        '  float crest = smoothstep(0.95, 1.38, w1 + w2 * 0.6) * (0.12 + uStorm * 0.25);',
        '  col = mix(col, vec3(0.92, 0.97, 1.0), clamp(foam * 0.82 + crest, 0.0, 0.88));',
        '  float alpha = smoothstep(16.0, 22.8, dLand);',
        '  gl_FragColor = vec4(col, alpha);',
        '}',
      ].join('\n'),
    });
    var oceanMesh = new THREE.Mesh(new THREE.PlaneGeometry(1100, 1100), oceanMat);
    oceanMesh.rotation.x = -Math.PI / 2;
    oceanMesh.position.set(106, -0.22, 2);
    scene.add(oceanMesh);

    // === 2D. Golden Sandy Beaches, Palms, Umbrellas, Beach Balls & Grand Coastal Bridge ===
    var sandMat = new THREE.MeshStandardMaterial({
      color: 0xdfc082,
      bumpMap: _wFast ? null : (tex.grassBump || null),
      bumpScale: 0.03,
      roughness: 0.96,
      metalness: 0.0,
    });
    var palmLeafMat = new THREE.MeshStandardMaterial({ color: 0x3b7a37, roughness: 0.78, metalness: 0.02, side: THREE.DoubleSide });
    var palmTrunkMat = new THREE.MeshStandardMaterial({
      color: 0x7c5c3e,
      normalMap: _wFast ? null : (tex.bark ? tex.bark.normalMap : null),
      roughnessMap: _wFast ? null : (tex.bark ? tex.bark.roughnessMap : null),
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughness: 1.0,
    });
    var bridgeConcreteMat = new THREE.MeshStandardMaterial({
      color: 0x9ca3af,
      normalMap: _wFast ? null : (tex.concrete.normalMap || null),
      roughnessMap: _wFast ? null : (tex.concrete.roughnessMap || null),
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: _wFast ? 0.88 : 1.0,
      metalness: 0.04,
    });
    var bridgeSteelMat = new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      normalMap: _wFast ? null : (tex.metal ? tex.metal.normalMap : null),
      roughnessMap: _wFast ? null : (tex.metal ? tex.metal.roughnessMap : null),
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: _wFast ? 0.40 : 1.0,
      metalness: 0.68,
      envMapIntensity: 1.25,
    });
    var bridgeRailMat = new THREE.MeshStandardMaterial({
      color: 0xe5e7eb,
      normalMap: _wFast ? null : (tex.metal ? tex.metal.normalMap : null),
      roughnessMap: _wFast ? null : (tex.metal ? tex.metal.roughnessMap : null),
      roughness: _wFast ? 0.34 : 1.0,
      metalness: 0.82,
      envMapIntensity: 1.35,
    });
    var bridgeCableMat = new THREE.LineBasicMaterial({ color: 0xd1d5db });
    var coastalGroup = new THREE.Group();
    scene.add(coastalGroup);

    function addSlopedBeach(x1, z1, x2, z2, edgeDir) {
      // edgeDir: 'e' (+x slopes down), 'w' (-x), 's' (+z), 'n' (-z)
      var w = Math.abs(x2 - x1), d = Math.abs(z2 - z1);
      var m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), sandMat);
      m.rotation.x = -Math.PI / 2;
      if (edgeDir === 'e') m.rotation.y = -0.011;
      else if (edgeDir === 'w') m.rotation.y = 0.011;
      else if (edgeDir === 's') m.rotation.x = -Math.PI / 2 + 0.011;
      else if (edgeDir === 'n') m.rotation.x = -Math.PI / 2 - 0.011;
      m.position.set((x1 + x2) / 2, -0.135, (z1 + z2) / 2);
      m.receiveShadow = true;
      coastalGroup.add(m);
    }
    // Wrap City 1 ([-86..106] x [-94..98]) with 24m golden beaches on all 4 sides
    addSlopedBeach(106, -118, 106 + BEACH_W, 122, 'e');
    addSlopedBeach(-86 - BEACH_W, -118, -86, 122, 'w');
    addSlopedBeach(-86, 98, 106, 98 + BEACH_W, 's');
    addSlopedBeach(-86, -94 - BEACH_W, 106, -94, 'n');
    // Wrap City 2 ([234..298] x [-94..98]) with 24m golden beaches on all 4 sides
    addSlopedBeach(234 - BEACH_W, -118, 234, 122, 'w');
    addSlopedBeach(298, -118, 298 + BEACH_W, 122, 'e');
    addSlopedBeach(234, 98, 298, 98 + BEACH_W, 's');
    addSlopedBeach(234, -94 - BEACH_W, 298, -94, 'n');

    function buildPalmTree(tx, tz, sc) {
      var pg = new THREE.Group();
      var h = 5.6 * (sc || 1);
      var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * sc, 0.28 * sc, h, 7), palmTrunkMat);
      trunk.position.y = h / 2;
      trunk.rotation.z = (Math.random() - 0.5) * 0.14;
      trunk.castShadow = true;
      pg.add(trunk);
      var crown = new THREE.Group();
      crown.position.set(0, h - 0.15, 0);
      for (var fi = 0; fi < 7; fi++) {
        var ang = (fi / 7) * Math.PI * 2;
        var frond = new THREE.Mesh(new THREE.PlaneGeometry(0.68 * sc, 2.75 * sc), palmLeafMat);
        var fp = new THREE.Group();
        fp.rotation.y = ang;
        frond.rotation.x = -Math.PI * 0.34;
        frond.position.set(0, -0.3 * sc, 1.25 * sc);
        fp.add(frond);
        crown.add(fp);
      }
      pg.add(crown);
      pg.position.set(tx, -0.05, tz);
      coastalGroup.add(pg);
      var pCol = addStaticCol(tx, tz, 0.55 * sc, 0.55 * sc, 5.5);
      var pObj = {
        kind: 'tree', g: pg, x: tx, z: tz, col: pCol, sc: sc,
        hp: 70, isFruit: false, fruitColor: 0x3b7a37,
        broken: false, fallAngle: 0, fallVel: 0, fallDirX: 1, fallDirZ: 0,
        shake: 0, shakePhase: 0, bounced: false,
      };
      pCol.prop = pObj;
      staticProps.push(pObj);
    }

    function buildBeachUmbrella(ux, uz, colorHex) {
      var ug = new THREE.Group();
      var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.35, 6), bridgeRailMat);
      pole.position.y = 1.15; ug.add(pole);
      var top = new THREE.Mesh(new THREE.ConeGeometry(1.55, 0.52, 8), getStdMat(colorHex, 0.78, 0));
      top.position.y = 2.28; top.castShadow = true; ug.add(top);
      var chair = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.12, 1.55), getStdMat(0xf8fafc, 0.6, 0));
      chair.position.set(0.85, 0.14, 0); ug.add(chair);
      ug.position.set(ux, -0.05, uz);
      coastalGroup.add(ug);
    }

    function buildBeachBall(bx, bz, c1) {
      var ball = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 10, 8),
        new THREE.MeshStandardMaterial({ color: c1, roughness: 0.42 })
      );
      ball.position.set(bx, 0.16, bz);
      coastalGroup.add(ball);
    }

    // Main City East Beach decor (clear of bridge approach z in [-10..14])
    [[111,-66,1.1],[113,-44,0.95],[112,-18,1.15],[113,18,1.05],[112,38,1.2],[114,62,1.0],[112,84,1.1],
     [229,-58,1.1],[228,-22,1.0],[228,22,1.12],[229,52,1.05],[228,80,1.0]].forEach(function (p) {
      buildPalmTree(p[0], p[1], p[2]);
    });
    [[116,28,0xef4444],[117,-20,0x0ea5e9],[119,46,0xfacc15],[118,-48,0x10b981],
     [220,26,0xec4899],[219,-28,0x3b82f6],[220,52,0xf97316]].forEach(function (u) {
      buildBeachUmbrella(u[0], u[1], u[2]);
    });
    buildBeachBall(121, 22, 0xfacc15);
    buildBeachBall(122, -26, 0xef4444);
    buildBeachBall(217, 21, 0x38bdf8);

    // Grand Coastal Suspension Bridge connecting City 1 (x=106) and City 2 (x=234) at z=2!
    (function buildCoastalBridge() {
      var segs = 26;
      var segLen = (BRIDGE_X2 - BRIDGE_X1) / segs;
      for (var s = 0; s < segs; s++) {
        var xa = BRIDGE_X1 + s * segLen;
        var xb = xa + segLen;
        var xm = (xa + xb) / 2;
        var ya = bridgeDeckY(xa);
        var yb = bridgeDeckY(xb);
        var ym = (ya + yb) / 2;
        var slope = Math.atan2(yb - ya, segLen);
        var len = Math.hypot(segLen, yb - ya) + 0.08;
        var deck = new THREE.Mesh(new THREE.BoxGeometry(len, 0.42, 14.0), asphaltMat);
        deck.position.set(xm, ym - 0.21, BRIDGE_Z);
        deck.rotation.z = slope;
        deck.receiveShadow = true;
        coastalGroup.add(deck);
        // Dashed yellow center line
        if (s % 2 === 0) {
          var cl = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.04, 0.24), yellowLineMat);
          cl.position.set(xm, ym + 0.02, BRIDGE_Z);
          cl.rotation.z = slope;
          coastalGroup.add(cl);
        }
        // Raised curbs + solid guardrails on both sides
        for (var side = -1; side <= 1; side += 2) {
          var curb = new THREE.Mesh(new THREE.BoxGeometry(len, 0.38, 0.85), bridgeConcreteMat);
          curb.position.set(xm, ym + 0.12, BRIDGE_Z + side * 6.6);
          curb.rotation.z = slope;
          coastalGroup.add(curb);
          var rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.85, 0.22), bridgeRailMat);
          rail.position.set(xm, ym + 0.65, BRIDGE_Z + side * 6.85);
          rail.rotation.z = slope;
          coastalGroup.add(rail);
        }
      }
      // Concrete support piers standing firmly in the seabed
      [126, 148, 170, 192, 214].forEach(function (px) {
        var topY = bridgeDeckY(px) - 0.3;
        var h = topY + 2.5;
        for (var sd = -1; sd <= 1; sd += 2) {
          var pier = new THREE.Mesh(new THREE.BoxGeometry(2.4, h, 2.2), bridgeConcreteMat);
          pier.position.set(px, topY - h / 2, BRIDGE_Z + sd * 5.2);
          coastalGroup.add(pier);
        }
      });
      // Two iconic red-steel suspension towers & sweeping cables
      var towerXs = [148, 192];
      var tH = 19.5;
      towerXs.forEach(function (tx) {
        var tyBase = bridgeDeckY(tx);
        for (var sd = -1; sd <= 1; sd += 2) {
          var leg = new THREE.Mesh(new THREE.BoxGeometry(1.4, tH, 1.4), bridgeSteelMat);
          leg.position.set(tx, tyBase + tH / 2 - 0.5, BRIDGE_Z + sd * 6.75);
          leg.castShadow = true;
          coastalGroup.add(leg);
        }
        var beamTop = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.3, 14.8), bridgeSteelMat);
        beamTop.position.set(tx, tyBase + tH - 1.2, BRIDGE_Z);
        coastalGroup.add(beamTop);
        var beamMid = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 14.8), bridgeSteelMat);
        beamMid.position.set(tx, tyBase + tH * 0.56, BRIDGE_Z);
        coastalGroup.add(beamMid);
      });
      // Main parabolic suspension cables on north & south sides
      for (var cSide = -1; cSide <= 1; cSide += 2) {
        var cz = BRIDGE_Z + cSide * 6.75;
        var pts = [];
        for (var i = 0; i <= 24; i++) {
          var x = 114 + (i / 24) * 112;
          var y;
          if (x < 148) {
            var u1 = (x - 114) / 34;
            y = bridgeDeckY(114) + 1.1 + u1 * u1 * 18.8;
          } else if (x <= 192) {
            var uM = (x - 170) / 22;
            y = bridgeDeckY(170) + 5.8 + uM * uM * 14.5;
          } else {
            var u2 = (226 - x) / 34;
            y = bridgeDeckY(226) + 1.1 + u2 * u2 * 18.8;
          }
          pts.push(new THREE.Vector3(x, y, cz));
          if (i > 0 && i < 24 && i % 2 === 0) {
            var dY = bridgeDeckY(x) + 0.5;
            var hGeo = new THREE.BufferGeometry().setFromPoints([
              new THREE.Vector3(x, dY, cz), new THREE.Vector3(x, y, cz),
            ]);
            coastalGroup.add(new THREE.Line(hGeo, bridgeCableMat));
          }
        }
        coastalGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), bridgeCableMat));
      }
      // Coastal bridge warm streetlamps
      for (var lx = 118; lx <= 222; lx += 20) {
        var ly = bridgeDeckY(lx);
        for (var ls = -1; ls <= 1; ls += 2) {
          var lp = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.6, 5), steelMat);
          lp.position.set(lx, ly + 2.3, BRIDGE_Z + ls * 6.8);
          coastalGroup.add(lp);
          var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.20, 6, 5), lampBulbMat);
          bulb.position.set(lx, ly + 4.7, BRIDGE_Z + ls * 6.5);
          coastalGroup.add(bulb);
        }
      }
    })();

    var yellowLineMat = new THREE.MeshBasicMaterial({ color: 0xc99620 });
    var whiteLineMat = new THREE.MeshBasicMaterial({ color: 0xbec4ca });
    var curbMat = new THREE.MeshStandardMaterial({
      color: 0x74706a,
      normalMap: _wFast ? null : (tex.concrete.normalMap || null),
      roughnessMap: _wFast ? null : (tex.concrete.roughnessMap || null),
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: _wFast ? 0.90 : 1.0,
      metalness: 0.02,
    });
    var steelMat = new THREE.MeshStandardMaterial({
      color: 0x2a2f36,
      normalMap: _wFast ? null : (tex.metal ? tex.metal.normalMap : null),
      roughnessMap: _wFast ? null : (tex.metal ? tex.metal.roughnessMap : null),
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: _wFast ? 0.36 : 1.0,
      metalness: 0.86,
      envMapIntensity: 1.35,
    });
    var lampBulbMat = new THREE.MeshStandardMaterial({
      color: 0xffe49a,
      emissive: 0xffd06e,
      emissiveIntensity: 1.4,
      roughness: 0.15,
    });
    var darkLampBulbMat = new THREE.MeshBasicMaterial({ color: 0x262930 });
    var woodMat = new THREE.MeshStandardMaterial({
      color: 0xc29e7e,
      map: tex.wood ? tex.wood.map : null,
      normalMap: _wFast ? null : (tex.wood ? tex.wood.normalMap : null),
      roughnessMap: _wFast ? null : (tex.wood ? tex.wood.roughnessMap : null),
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: _wFast ? 0.80 : 1.0,
      metalness: 0.02,
    });
    var roofMat = new THREE.MeshStandardMaterial({
      map: tex.roof,
      normalMap: tex.roofNormal || null,
      roughnessMap: _wFast ? null : (tex.roofRoughness || null),
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughness: _wFast ? 0.82 : 1.0,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    var plinthMat = new THREE.MeshStandardMaterial({
      color: 0x4b4640,
      normalMap: _wFast ? null : (tex.concrete.normalMap || null),
      roughness: 0.94,
      metalness: 0.04,
    });
    var trimWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xe6dfd3,
      normalMap: _wFast ? null : (tex.wallNormal || null),
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.78,
      metalness: 0.02,
    });
    var timberMat = new THREE.MeshStandardMaterial({
      color: 0xc89368,
      map: tex.wood ? tex.wood.map : null,
      normalMap: _wFast ? null : (tex.wood ? tex.wood.normalMap : null),
      roughnessMap: _wFast ? null : (tex.wood ? tex.wood.roughnessMap : null),
      roughness: _wFast ? 0.76 : 1.0,
      metalness: 0.02,
    });
    var roofRidgeMat = new THREE.MeshStandardMaterial({ color: 0x6b2c1a, roughness: 0.82, metalness: 0.02 });
    var winGlassArchMat = _wFast
      ? new THREE.MeshStandardMaterial({
          color: 0x162433, emissive: 0xd99b42, emissiveIntensity: 0.25, roughness: 0.10, metalness: 0.65, envMapIntensity: 1.45,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0x162433, emissive: 0xd99b42, emissiveIntensity: 0.22, roughness: 0.06, metalness: 0.52,
          clearcoat: 1.0, clearcoatRoughness: 0.04, ior: 1.52, reflectivity: 0.95, envMapIntensity: 1.68,
        });
    var planterSoilMat = new THREE.MeshStandardMaterial({ color: 0x3f2e21, roughness: 0.98 });
    var planterLeafMat = new THREE.MeshStandardMaterial({ color: 0x2f6a31, roughness: 0.84 });
    var wallNorm = _wFast ? null : (tex.wallNormal || null);
    var wallRough = _wFast ? null : (tex.wallRoughness || null);
    var wallBump = (_wFast || wallNorm) ? null : (tex.wallBump || null);
    var wallNs = new THREE.Vector2(0.88, 0.88);
    var wallOpts = function (m) {
      return {
        map: m,
        normalMap: wallNorm,
        normalScale: wallNs,
        roughnessMap: wallRough,
        bumpMap: wallBump,
        bumpScale: 0.04,
        roughness: wallRough ? 1.0 : 0.90,
        metalness: 0.02,
      };
    };
    var wallMats = [
      new THREE.MeshStandardMaterial(wallOpts(tex.wallBeige)),
      new THREE.MeshStandardMaterial(wallOpts(tex.wallWarm)),
      new THREE.MeshStandardMaterial(wallOpts(tex.wallBlueGrey)),
      new THREE.MeshStandardMaterial(wallOpts(tex.wallYellow)),
      new THREE.MeshStandardMaterial(wallOpts(tex.wallGreen)),
      new THREE.MeshStandardMaterial(wallOpts(tex.wallBlue)),
      new THREE.MeshStandardMaterial(wallOpts(tex.wallCoral)),
      new THREE.MeshStandardMaterial(wallOpts(tex.wallCream)),
    ];
    var tallNorm = _wFast ? null : (tex.tallNormal || null);
    var tallRough = _wFast ? null : (tex.tallRoughness || null);
    var tallMetal = _wFast ? null : (tex.tallMetalness || null);
    var tallOpts = function (m, fbR, fbM) {
      return {
        map: m,
        normalMap: tallNorm,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: tallRough,
        metalnessMap: tallMetal,
        roughness: tallRough ? 1.0 : fbR,
        metalness: tallMetal ? 0.92 : fbM,
        envMapIntensity: _wFast ? 0.95 : 1.42,
      };
    };
    var tallMats = [
      new THREE.MeshStandardMaterial(tallOpts(tex.tallSlate, 0.62, 0.25)),
      new THREE.MeshStandardMaterial(tallOpts(tex.tallSand, 0.68, 0.16)),
      new THREE.MeshStandardMaterial(tallOpts(tex.tallTerra, 0.68, 0.16)),
    ];
    var winMat = _wFast
      ? new THREE.MeshStandardMaterial({
          color: 0x1b2836, emissive: 0xd99b42, emissiveIntensity: 0.45, roughness: 0.14, metalness: 0.45, envMapIntensity: 1.35,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0x1b2836, emissive: 0xd99b42, emissiveIntensity: 0.42, roughness: 0.06, metalness: 0.42,
          clearcoat: 1.0, clearcoatRoughness: 0.04, ior: 1.52, envMapIntensity: 1.60,
        });
    var muroMat = new THREE.MeshStandardMaterial({
      color: 0x7a6858,
      normalMap: wallNorm,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: wallRough,
      roughness: wallRough ? 1.0 : 0.92,
      metalness: 0.02,
    });
    var canopyMat = new THREE.MeshStandardMaterial({
      color: 0x192a40,
      normalMap: _wFast ? null : (tex.metal ? tex.metal.normalMap : null),
      roughnessMap: _wFast ? null : (tex.metal ? tex.metal.roughnessMap : null),
      roughness: _wFast ? 0.44 : 1.0,
      metalness: 0.62,
      envMapIntensity: 1.25,
    });
    var amberTrimMat = new THREE.MeshStandardMaterial({
      color: 0xd98a12,
      roughness: 0.36,
      metalness: 0.24,
      envMapIntensity: 1.15,
    });
    var pumpRedMat = new THREE.MeshStandardMaterial({
      color: 0x9e1d20,
      roughness: 0.28,
      metalness: 0.48,
      envMapIntensity: 1.28,
    });
    var waterTankMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      normalMap: _wFast ? null : (tex.plastic ? tex.plastic.normalMap : null),
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.42,
      metalness: 0.08,
    });
    var wireMat = new THREE.LineBasicMaterial({ color: 0x141312, transparent: true, opacity: 0.78 });
    var barkMat = new THREE.MeshStandardMaterial({
      color: 0x4b3526,
      normalMap: _wFast ? null : (tex.bark ? tex.bark.normalMap : null),
      roughnessMap: _wFast ? null : (tex.bark ? tex.bark.roughnessMap : null),
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughness: _wFast ? 0.94 : 1.0,
    });
    var leafMat = new THREE.MeshStandardMaterial({
      map: tex.leafSpray, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.85,
    });
    var hazardMatShared = new THREE.MeshStandardMaterial({
      map: tex.hazard,
      roughness: 0.56,
      metalness: 0.14,
      normalMap: _wFast ? null : (tex.concrete.normalMap || null),
      normalScale: new THREE.Vector2(0.35, 0.35),
    });
    var rampDeckMat = new THREE.MeshStandardMaterial({
      color: 0x3b3e45,
      normalMap: _wFast ? null : (tex.metal ? tex.metal.normalMap : null),
      roughnessMap: _wFast ? null : (tex.metal ? tex.metal.roughnessMap : null),
      roughness: _wFast ? 0.62 : 1.0,
      metalness: 0.52,
      envMapIntensity: 1.1,
    });
    var signMatCache = {
      mercado: new THREE.MeshStandardMaterial({ map: tex.mercadoSign, emissive: 0xffffff, emissiveMap: tex.mercadoSign, emissiveIntensity: 0.85, roughness: 0.35 }),
      banco: new THREE.MeshStandardMaterial({ map: tex.bancoSign, emissive: 0xffffff, emissiveMap: tex.bancoSign, emissiveIntensity: 0.90, roughness: 0.32 }),
      roupas: new THREE.MeshStandardMaterial({ map: tex.roupasSign, emissive: 0xffffff, emissiveMap: tex.roupasSign, emissiveIntensity: 0.95, roughness: 0.35 }),
      garagem: new THREE.MeshStandardMaterial({ map: tex.garagemSign, emissive: 0xffffff, emissiveMap: tex.garagemSign, emissiveIntensity: 0.85, roughness: 0.38 }),
      armas: new THREE.MeshStandardMaterial({ map: tex.armasSign, emissive: 0xffffff, emissiveMap: tex.armasSign, emissiveIntensity: 1.05, roughness: 0.35 }),
      posto: new THREE.MeshStandardMaterial({ map: tex.postoSign, emissive: 0xffffff, emissiveMap: tex.postoSign, emissiveIntensity: 0.95, roughness: 0.35 }),
    };
    var awningColors = [0xa83232, 0x2a6041, 0x294b7a, 0xb87314, 0x9d174d];
    var homePois = [];

    // Reusable Geometries for Chunk Streaming (prevents memory leaks & GC hitches!)
    var roadTileGeo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE);
    var dashHGeo = new THREE.PlaneGeometry(2.6, 0.22);
    var dashVGeo = new THREE.PlaneGeometry(0.22, 2.6);
    var crossGeoEW = new THREE.PlaneGeometry(2.8, 0.54);
    var crossGeoNS = new THREE.PlaneGeometry(0.54, 2.8);
    var padGeo = new THREE.BoxGeometry(48, 0.14, 16);
    var poleGeo = new THREE.CylinderGeometry(0.08, 0.12, 5.8, 6);
    var armGeo = new THREE.BoxGeometry(0.10, 0.10, 1.4);
    var bulbGeo = new THREE.BoxGeometry(0.28, 0.08, 0.42);
    var trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 3.0, 6);
    var leafCardGeo = new THREE.PlaneGeometry(3.2, 2.8);
    var fruitGeo = new THREE.SphereGeometry(0.14, 6, 5);
    // Os 4 planos de folhas viram uma geometria só (1 chamada de desenho por copa)
    function makeCanopyGeo(baseY, stepY) {
      var dummy = new THREE.Object3D();
      var pos = [], nor = [], uv = [], idx = [];
      for (var c = 0; c < 4; c++) {
        dummy.position.set(0, baseY + (c % 2) * stepY, 0);
        dummy.rotation.set(c % 2 === 0 ? 0.18 : -0.18, (c / 4) * Math.PI, 0);
        dummy.updateMatrix();
        var card = leafCardGeo.clone().applyMatrix4(dummy.matrix);
        var first = pos.length / 3;
        pos.push.apply(pos, card.attributes.position.array);
        nor.push.apply(nor, card.attributes.normal.array);
        uv.push.apply(uv, card.attributes.uv.array);
        for (var i = 0; i < card.index.count; i++) idx.push(card.index.array[i] + first);
        card.dispose();
      }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      return geo;
    }
    var canopyGeo = makeCanopyGeo(3.2, 0.4);
    var fruitCanopyGeo = makeCanopyGeo(2.95, 0.35);
    var fruitMats = [
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 }), // Laranja
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42 }), // Maçã
      new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.44 }), // Manga
    ];
    var poolWaterMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9, emissive: 0x0369a1, emissiveIntensity: 0.22,
      roughness: 0.14, metalness: 0.25,
    });
    var poolTileMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65 });
    var fenceMat = new THREE.MeshStandardMaterial({ color: 0x9c8b78, roughness: 0.88 });
    var homeHomes = [];
    var activeHomes = [];

    // === 3. Reusable Builders (Multi-Shape Houses, Tall Towers, POIs, Power Lines, Ramps) ===
    function addHollowRoomWalls(g, colArr, doorArr, opts) {
      var w = opts.w, d = opts.d, h = opts.h, wt = opts.wallThick || 0.24;
      var cx = opts.cx, cz = opts.cz, rotY = opts.rotY || 0;
      var doorW = opts.doorW || 1.6, doorH = opts.doorH || 2.15;
      var wallMat = opts.wallMat, floorMat = opts.floorMat, doorMat = opts.doorMat;
      var doorOffX = opts.doorOffX || 0;

      // Interior floor & warm ceiling
      addMeshBox(g, w - 0.1, 0.08, d - 0.1, floorMat || shopFloorMat, 0, 0.04, 0, false);
      // Back, Left, Right walls
      addMeshBox(g, w, h, wt, wallMat, 0, h / 2, -d / 2 + wt / 2, false);
      addMeshBox(g, wt, h, d, wallMat, -w / 2 + wt / 2, h / 2, 0, false);
      addMeshBox(g, wt, h, d, wallMat, w / 2 - wt / 2, h / 2, 0, false);

      // Front wall split around doorway opening (local +Z)
      var leftSpan = (w / 2 + doorOffX) - doorW / 2;
      var rightSpan = (w / 2 - doorOffX) - doorW / 2;
      if (leftSpan > 0.15) {
        addMeshBox(g, leftSpan, h, wt, wallMat, -w / 2 + leftSpan / 2, h / 2, d / 2 - wt / 2, false);
      }
      if (rightSpan > 0.15) {
        addMeshBox(g, rightSpan, h, wt, wallMat, w / 2 - rightSpan / 2, h / 2, d / 2 - wt / 2, false);
      }
      // Header transom above door
      if (h > doorH + 0.1) {
        addMeshBox(g, doorW + 0.08, h - doorH, wt, wallMat, doorOffX, doorH + (h - doorH) / 2, d / 2 - wt / 2, false);
      }
      // Door frame trim
      var trimM = steelMat;
      addMeshBox(g, 0.09, doorH, wt + 0.08, trimM, doorOffX - doorW / 2, doorH / 2, d / 2 - wt / 2, false);
      addMeshBox(g, 0.09, doorH, wt + 0.08, trimM, doorOffX + doorW / 2, doorH / 2, d / 2 - wt / 2, false);
      addMeshBox(g, doorW + 0.18, 0.09, wt + 0.08, trimM, doorOffX, doorH, d / 2 - wt / 2, false);

      // Real swinging 3D Door pivoted on left jamb!
      var doorPivot = new THREE.Group();
      doorPivot.position.set(doorOffX - doorW / 2 + 0.04, 0.08, d / 2 - wt / 2);
      var leafW = Math.min(doorW - 0.12, 1.48);
      var leaf = new THREE.Mesh(
        new THREE.BoxGeometry(leafW, doorH - 0.12, 0.07),
        doorMat || woodMat
      );
      leaf.position.set(leafW / 2, (doorH - 0.12) / 2, 0);
      doorPivot.add(leaf);
      var knob = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), amberTrimMat);
      knob.position.set(leafW - 0.14, 1.0, 0.06);
      doorPivot.add(knob);
      var knobIn = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), amberTrimMat);
      knobIn.position.set(leafW - 0.14, 1.0, -0.06);
      doorPivot.add(knobIn);
      g.add(doorPivot);

      // Thin solid wall colliders (rotated accurately, doorway left 100% open!)
      var cR = Math.cos(rotY), sR = Math.sin(rotY);
      function toW(lx, lz) {
        return { x: cx + lx * cR + lz * sR, z: cz - lx * sR + lz * cR };
      }
      function addWCol(lx, lz, bw, bd) {
        var wp = toW(lx, lz);
        var rw = Math.abs(sR) > 0.5 ? bd : bw;
        var rd = Math.abs(sR) > 0.5 ? bw : bd;
        addColTo(colArr, wp.x, wp.z, rw, rd, 0.14 + h);
      }
      addWCol(0, -d / 2 + wt / 2, w, 0.34);
      addWCol(-w / 2 + wt / 2, 0, 0.34, d);
      addWCol(w / 2 - wt / 2, 0, 0.34, d);
      if (leftSpan > 0.2) addWCol(-w / 2 + leftSpan / 2, d / 2 - wt / 2, leftSpan, 0.34);
      if (rightSpan > 0.2) addWCol(w / 2 - rightSpan / 2, d / 2 - wt / 2, rightSpan, 0.34);

      var dw = toW(doorOffX, d / 2 + 0.1);
      var iw = toW(doorOffX, -0.6);
      var ow = toW(doorOffX, d / 2 + 1.9);
      var dObj = {
        kind: opts.kind || 'door',
        pivot: doorPivot,
        angle: 0,
        target: 0,
        x: dw.x, z: dw.z,
        insideX: iw.x, insideZ: iw.z,
        outsideX: ow.x, outsideZ: ow.z,
        openSign: opts.openSign || -1,
      };
      if (doorArr) doorArr.push(dObj);
      else homeDoors.push(dObj);
      homeInteriors.push({
        kind: opts.kind || 'room',
        cx: cx, cz: cz, rotY: rotY,
        cosR: Math.cos(rotY), sinR: Math.sin(rotY),
        hw: w / 2 - wt, hd: d / 2 - wt,
        floorY: 0.14, ceilY: 0.14 + h,
      });
      return dObj;
    }

    function addFramedWindow(g, x, y, z, ww, wh, rotY, hasShutters, shutterMat) {
      var wg = new THREE.Group();
      wg.position.set(x, y, z);
      wg.rotation.y = rotY || 0;
      addMeshBox(wg, ww, wh, 0.06, winGlassArchMat, 0, 0, 0, false);
      // Outer trim frame + sill ledge + center mullions
      addMeshBox(wg, ww + 0.16, 0.08, 0.12, trimWhiteMat, 0, wh / 2 + 0.03, 0.02, false);
      addMeshBox(wg, ww + 0.22, 0.10, 0.18, trimWhiteMat, 0, -wh / 2 - 0.04, 0.05, false);
      addMeshBox(wg, 0.07, wh + 0.08, 0.10, trimWhiteMat, -ww / 2 - 0.03, 0, 0.02, false);
      addMeshBox(wg, 0.07, wh + 0.08, 0.10, trimWhiteMat, ww / 2 + 0.03, 0, 0.02, false);
      addMeshBox(wg, 0.045, wh, 0.09, trimWhiteMat, 0, 0, 0.015, false);
      if (hasShutters) {
        var sMat = shutterMat || timberMat;
        addMeshBox(wg, ww * 0.26, wh + 0.04, 0.05, sMat, -ww / 2 - ww * 0.16, 0, 0.05, false);
        addMeshBox(wg, ww * 0.26, wh + 0.04, 0.05, sMat, ww / 2 + ww * 0.16, 0, 0.05, false);
      }
      g.add(wg);
    }

    function buildHouseInto(parent, colArr, cx, cz, w, d, h, rotY, mIdx, shape) {
      var g = new THREE.Group();
      g.position.set(cx, 0.14, cz);
      g.rotation.y = rotY || 0;
      var style = shape != null ? shape % 3 : mIdx % 3;
      var mat = wallMats[mIdx % wallMats.length];
      var roomH = style === 1 ? h + 2.5 : h;
      var houseFloorMat = getStdMat(0xd6c7b2, 0.80, 0.04);
      var shutterPalette = [0x1e4d3a, 0x26415e, 0x6b3a22, 0x7a2e2e];
      var shutterMat = getStdMat(shutterPalette[mIdx % shutterPalette.length], 0.78, 0.04);

      // Walkable hollow house with real swinging front door!
      addHollowRoomWalls(g, colArr, null, {
        kind: 'casa', cx: cx, cz: cz, rotY: rotY || 0,
        w: w, d: d, h: roomH, wallThick: 0.24, doorW: 1.55, doorH: 2.15,
        wallMat: mat, floorMat: houseFloorMat, doorMat: woodMat, doorOffX: 0,
      });

      // Architectural stone plinth skirt & corner pilasters (eliminates plain boxy look!)
      addMeshBox(g, w + 0.14, 0.42, 0.10, plinthMat, 0, 0.21, -d / 2 - 0.03, false);
      addMeshBox(g, 0.10, 0.42, d + 0.14, plinthMat, -w / 2 - 0.03, 0.21, 0, false);
      addMeshBox(g, 0.10, 0.42, d + 0.14, plinthMat, w / 2 + 0.03, 0.21, 0, false);
      var pSideW = (w - 1.55) / 2;
      addMeshBox(g, pSideW + 0.04, 0.42, 0.10, plinthMat, -w / 2 + pSideW / 2 - 0.02, 0.21, d / 2 + 0.03, false);
      addMeshBox(g, pSideW + 0.04, 0.42, 0.10, plinthMat, w / 2 - pSideW / 2 + 0.02, 0.21, d / 2 + 0.03, false);
      for (var pxC = -1; pxC <= 1; pxC += 2) {
        for (var pzC = -1; pzC <= 1; pzC += 2) {
          addMeshBox(g, 0.24, roomH, 0.24, trimWhiteMat, pxC * (w / 2 + 0.02), roomH / 2, pzC * (d / 2 + 0.02), false);
        }
      }

      // Cozy furnished interior (rug, sofa, TV stand, bed) visible & walkable!
      var rugMat = getStdMat(mIdx % 2 === 0 ? 0x991b1b : 0x1d4ed8, 0.92, 0.02);
      var sofaMat = getStdMat(mIdx % 2 === 0 ? 0x3f3f46 : 0x7c2d12, 0.86, 0.04);
      var bedMat = getStdMat(0x2563eb, 0.84, 0.02);
      addMeshBox(g, 2.2, 0.03, 1.5, rugMat, -0.6, 0.10, 0.2, false);
      addMeshBox(g, 1.9, 0.55, 0.72, sofaMat, -1.65, 0.34, -0.95, false);
      addMeshBox(g, 1.2, 0.62, 0.38, woodMat, -1.65, 0.38, 1.25, false);
      addMeshBox(g, 1.35, 0.48, 2.05, bedMat, 1.75, 0.32, -1.15, false);
      addMeshBox(g, 1.25, 0.14, 0.42, getStdMat(0xf8fafc, 0.9, 0), 1.75, 0.60, -1.88, false);
      addMeshBox(g, w + 0.22, 0.18, d + 0.22, curbMat, 0, roomH + 0.09, 0, false);
      addMeshBox(g, 0.45, 0.08, 0.45, new THREE.MeshBasicMaterial({ color: 0xffe4a0 }), 0, roomH - 0.05, 0, false);

      if (style === 1) {
        // === Style 1: Sobrado Moderno com Platibanda Escalonada, Varanda e Brise de Madeira ===
        // Stepped parapet cornice crown (never flat raw box)
        addMeshBox(g, w + 0.48, 0.24, d + 0.48, trimWhiteMat, 0, roomH + 0.18, 0, false);
        addMeshBox(g, w + 0.24, 0.68, d + 0.24, mat, 0, roomH + 0.58, 0, false);
        addMeshBox(g, w + 0.42, 0.16, d + 0.42, trimWhiteMat, 0, roomH + 0.96, 0, false);
        // Horizontal architectural floor divider belt
        addMeshBox(g, w + 0.26, 0.22, d + 0.26, trimWhiteMat, 0, roomH * 0.48, 0, false);
        // Cantilevered upper balcony slab + glass/steel balustrade + sliding door
        addMeshBox(g, w * 0.78, 0.18, 1.32, trimWhiteMat, 0, roomH * 0.49, d / 2 + 0.62, false);
        addMeshBox(g, w * 0.76, 0.66, 0.06, winGlassArchMat, 0, roomH * 0.49 + 0.42, d / 2 + 1.22, false);
        addMeshBox(g, w * 0.78, 0.07, 0.09, steelMat, 0, roomH * 0.49 + 0.76, d / 2 + 1.22, false);
        for (var balX = -w * 0.36; balX <= w * 0.37; balX += w * 0.24) {
          addMeshBox(g, 0.06, 0.76, 0.06, steelMat, balX, roomH * 0.49 + 0.42, d / 2 + 1.22, false);
        }
        // Vertical warm cedar wood-slat accent facade panel
        for (var sl = 0; sl < 5; sl++) {
          addMeshBox(g, 0.11, roomH * 0.42, 0.10, timberMat, -w * 0.42 + sl * 0.21, roomH * 0.72, d / 2 + 0.08, false);
        }
        // Upper panoramic windows + ground side window + water tank
        addFramedWindow(g, 0, roomH * 0.72, d / 2 + 0.06, 1.95, 1.55, 0, false);
        addFramedWindow(g, w * 0.28, roomH * 0.72, d / 2 + 0.06, 1.05, 1.05, 0, false);
        addFramedWindow(g, -w / 2 - 0.06, roomH * 0.28, 0.2, 1.35, 1.05, -Math.PI / 2, false);
        addFramedWindow(g, w / 2 + 0.06, roomH * 0.70, -0.4, 1.35, 1.05, Math.PI / 2, false);
        var tank = new THREE.Mesh(unitCylGeo, waterTankMat);
        tank.scale.set(0.58, 0.90, 0.58);
        tank.position.set(w * 0.24, roomH + 1.15, -d * 0.18); g.add(tank);
      } else if (style === 2) {
        // === Style 2: Casa Contemporânea com Pergolado de Madeira e Telhado em Dois Níveis ===
        // Main roof with deep overhanging wooden eaves
        addMeshBox(g, w + 1.15, 0.20, d + 1.15, roofRidgeMat, 0, roomH + 0.22, 0, true);
        addMeshBox(g, w + 1.08, 0.16, d + 1.08, timberMat, 0, roomH + 0.10, 0, false);
        // Raised clerestory upper volume for asymmetric modern silhouette!
        addMeshBox(g, w * 0.62, 0.95, d * 0.68, mat, -w * 0.16, roomH + 0.72, -d * 0.08, false);
        addMeshBox(g, w * 0.74, 0.18, d * 0.80, trimWhiteMat, -w * 0.16, roomH + 1.24, -d * 0.08, false);
        addMeshBox(g, w * 0.52, 0.34, 0.06, winGlassArchMat, -w * 0.16, roomH + 0.90, d * 0.27, false);
        // Timber pergola over the front entrance patio with twin stone-base columns
        var pgZ = d / 2 + 0.95;
        addMeshBox(g, w * 0.78, 0.12, 0.14, timberMat, 0, 2.52, pgZ, false);
        for (var pr = -w * 0.34; pr <= w * 0.35; pr += 0.58) {
          addMeshBox(g, 0.09, 0.11, 1.85, timberMat, pr, 2.58, d / 2 + 0.88, false);
        }
        for (var pc = -1; pc <= 1; pc += 2) {
          addMeshBox(g, 0.24, 0.55, 0.24, plinthMat, pc * w * 0.34, 0.275, pgZ, false);
          addMeshBox(g, 0.14, 2.00, 0.14, timberMat, pc * w * 0.34, 1.54, pgZ, false);
        }
        // Wide framed windows + raised green planter box
        addFramedWindow(g, -w * 0.30, 1.58, d / 2 + 0.06, 1.32, 1.20, 0, false);
        addFramedWindow(g, w * 0.30, 1.58, d / 2 + 0.06, 1.32, 1.20, 0, false);
        addFramedWindow(g, -w / 2 - 0.06, 1.58, 0, 1.55, 1.05, -Math.PI / 2, false);
        addFramedWindow(g, w / 2 + 0.06, 1.58, 0, 1.55, 1.05, Math.PI / 2, false);
        addMeshBox(g, 1.65, 0.34, 0.48, trimWhiteMat, -w * 0.28, 0.17, d / 2 + 0.36, false);
        addMeshBox(g, 1.50, 0.12, 0.36, planterSoilMat, -w * 0.28, 0.34, d / 2 + 0.36, false);
        addMeshBox(g, 1.40, 0.22, 0.30, planterLeafMat, -w * 0.28, 0.48, d / 2 + 0.36, false);
      } else {
        // === Style 0: Casa Colonial Brasileira com Telhado Duas Águas, Beiral e Alpendre ===
        // Crisp white eave cornice band
        addMeshBox(g, w + 0.36, 0.18, d + 0.36, trimWhiteMat, 0, roomH + 0.06, 0, false);
        // Pitched overhanging gable roof (two real angled tiled slopes + ridge beam!)
        var overhangX = 0.58, overhangZ = 0.65;
        var roofSpanZ = d / 2 + overhangZ;
        var pitchAng = 0.40; // ~23 degrees
        var slopeLen = roofSpanZ / Math.cos(pitchAng) + 0.12;
        var rise = roofSpanZ * Math.tan(pitchAng);
        var slopeFront = new THREE.Mesh(unitBoxGeo, roofMat);
        slopeFront.scale.set(w + overhangX * 2, 0.14, slopeLen);
        slopeFront.position.set(0, roomH + 0.14 + rise / 2, roofSpanZ / 2);
        slopeFront.rotation.x = pitchAng;
        slopeFront.castShadow = !_wFast;
        g.add(slopeFront);
        var slopeBack = new THREE.Mesh(unitBoxGeo, roofMat);
        slopeBack.scale.set(w + overhangX * 2, 0.14, slopeLen);
        slopeBack.position.set(0, roomH + 0.14 + rise / 2, -roofSpanZ / 2);
        slopeBack.rotation.x = -pitchAng;
        slopeBack.castShadow = !_wFast;
        g.add(slopeBack);
        // Terracotta ridge cap + attic gable end triangles (stepped solid infill)
        addMeshBox(g, w + overhangX * 2 + 0.08, 0.18, 0.26, roofRidgeMat, 0, roomH + 0.18 + rise, 0, false);
        for (var gxS = -1; gxS <= 1; gxS += 2) {
          addMeshBox(g, 0.22, rise * 0.62, d * 0.62, mat, gxS * (w / 2 - 0.11), roomH + rise * 0.32, 0, false);
          addMeshBox(g, 0.22, rise * 0.34, d * 0.30, mat, gxS * (w / 2 - 0.11), roomH + rise * 0.72, 0, false);
        }
        // Small brick chimney on rear slope
        addMeshBox(g, 0.48, 1.15, 0.48, roofRidgeMat, w * 0.26, roomH + rise * 0.75 + 0.45, -d * 0.22, false);
        addMeshBox(g, 0.60, 0.10, 0.60, trimWhiteMat, w * 0.26, roomH + rise * 0.75 + 1.05, -d * 0.22, false);
        // Covered front porch awning with tiled slope + twin wooden columns
        var porchRoof = new THREE.Mesh(unitBoxGeo, roofMat);
        porchRoof.scale.set(3.2, 0.11, 1.48);
        porchRoof.position.set(0, 2.52, d / 2 + 0.66);
        porchRoof.rotation.x = 0.24;
        g.add(porchRoof);
        for (var colX = -1.32; colX <= 1.33; colX += 2.64) {
          addMeshBox(g, 0.24, 0.42, 0.24, plinthMat, colX, 0.21, d / 2 + 1.24, false);
          addMeshBox(g, 0.13, 2.02, 0.13, timberMat, colX, 1.40, d / 2 + 1.24, false);
        }
        // Recessed colonial shuttered windows on front & sides
        addFramedWindow(g, -w * 0.31, 1.56, d / 2 + 0.06, 1.02, 1.06, 0, true, shutterMat);
        addFramedWindow(g, w * 0.31, 1.56, d / 2 + 0.06, 1.02, 1.06, 0, true, shutterMat);
        addFramedWindow(g, -w / 2 - 0.06, 1.56, 0, 1.15, 0.96, -Math.PI / 2, true, shutterMat);
        addFramedWindow(g, w / 2 + 0.06, 1.56, 0, 1.15, 0.96, Math.PI / 2, true, shutterMat);
      }
      parent.add(g);
    }

    function buildTallBuildingInto(parent, colArr, cx, cz, w, d, h, mIdx) {
      var g = new THREE.Group();
      g.position.set(cx, 0.14, cz);
      addMeshBox(g, w, h, d, tallMats[mIdx % tallMats.length], 0, h / 2, 0);
      addMeshBox(g, w + 0.4, 0.55, d + 0.4, steelMat, 0, h + 0.25, 0, false);
      addMeshBox(g, w * 0.38, 2.2, d * 0.36, curbMat, -w * 0.15, h + 1.3, 0, false);
      var tank = new THREE.Mesh(unitCylGeo, waterTankMat);
      tank.scale.set(0.82, 1.35, 0.82);
      tank.position.set(w * 0.22, h + 1.0, d * 0.14); g.add(tank);
      parent.add(g);
      addColTo(colArr, cx, cz, w + 0.4, d + 0.4, 0.14 + h + 0.5);
    }

    function buildPoiBuildingInto(parent, colArr, poiArr, kind, cx, cz, w, d, h, rotY) {
      var g = new THREE.Group();
      g.position.set(cx, 0.14, cz);
      g.rotation.y = rotY || 0;

      if (kind === 'garagem') {
        var gWallMat = wallMats[2];
        addMeshBox(g, w, 0.08, d, shopFloorMat, 0, 0.04, 0, false);
        addMeshBox(g, w, h, 0.38, gWallMat, 0, h / 2, -d / 2 + 0.19);
        addMeshBox(g, 0.38, h, d, gWallMat, -w / 2 + 0.19, h / 2, 0);
        addMeshBox(g, 0.38, h, d, gWallMat, w / 2 - 0.19, h / 2, 0);
        addMeshBox(g, w + 0.3, 0.34, d + 0.4, steelMat, 0, h + 0.15, 0);
        addMeshBox(g, w - 0.2, 0.38, 0.28, amberTrimMat, 0, h - 0.35, d / 2 - 0.12, false);
        var gSign = new THREE.Mesh(unitPlaneGeo, signMatCache.garagem);
        gSign.scale.set(5.6, 1.35, 1);
        gSign.position.set(0, h + 0.92, d / 2 + 0.05); g.add(gSign);
        parent.add(g);
        var cR = Math.cos(rotY || 0), sR = Math.sin(rotY || 0);
        function addWallRot(lx, lz, bw, bd) {
          var wx = cx + lx * cR + lz * sR;
          var wz = cz - lx * sR + lz * cR;
          var rw = Math.abs(sR) > 0.5 ? bd : bw;
          var rd = Math.abs(sR) > 0.5 ? bw : bd;
          addColTo(colArr, wx, wz, rw, rd, 0.14 + h);
        }
        addWallRot(0, -d / 2 + 0.19, w, 0.55);
        addWallRot(-w / 2 + 0.19, 0, 0.55, d);
        addWallRot(w / 2 - 0.19, 0, 0.55, d);
        poiArr.push({ kind: 'garagem', label: 'Garagem', x: cx, z: cz, r: 5.2 });
        return;
      }

      var bodyColor = kind === 'mercado' ? wallMats[7] : kind === 'banco' ? wallMats[2] : kind === 'armas' ? wallMats[0] : wallMats[6];
      var trimColor = kind === 'mercado' ? 0x16a34a : kind === 'banco' ? 0x0ea5e9 : kind === 'armas' ? 0xdc2626 : 0xdb2777;
      var trimMat = getStdMat(trimColor, 0.52, 0.05);

      var glassDoorMat = new THREE.MeshStandardMaterial({
        color: 0xbae6fd, roughness: 0.14, metalness: 0.35, transparent: true, opacity: 0.45,
      });
      var shopFloorTile = getStdMat(kind === 'roupas' ? 0xd4b483 : kind === 'banco' ? 0xe2e8f0 : 0xd6d3d1, 0.62, 0.08);
      var doorRec = addHollowRoomWalls(g, colArr, null, {
        kind: kind, cx: cx, cz: cz, rotY: rotY || 0,
        w: w, d: d, h: h, wallThick: 0.26, doorW: 2.05, doorH: 2.28,
        wallMat: bodyColor, floorMat: shopFloorTile, doorMat: glassDoorMat, doorOffX: 0,
      });
      // Roof slab & ceiling glow
      addMeshBox(g, w + 0.25, 0.65, d + 0.25, trimMat, 0, h + 0.28, 0, false);
      addMeshBox(g, w * 0.55, 0.08, 0.55, new THREE.MeshBasicMaterial({ color: 0xfff3c4 }), 0, h - 0.06, 0, false);

      // Rich interior props per shop type (with solid rotated colliders)!
      var counterMat = getStdMat(0x57534e, 0.55, 0.15);
      var regMat = getStdMat(0x18181b, 0.45, 0.45);
      var cRP = Math.cos(rotY || 0), sRP = Math.sin(rotY || 0);
      function addPropCol(lx, lz, bw, bd, ph) {
        var wx = cx + lx * cRP + lz * sRP;
        var wz = cz - lx * sRP + lz * cRP;
        var rw = Math.abs(sRP) > 0.5 ? bd : bw;
        var rd = Math.abs(sRP) > 0.5 ? bw : bd;
        addColTo(colArr, wx, wz, rw, rd, 0.14 + ph);
      }
      if (kind === 'mercado') {
        // Refrigerated aisles & branded product gondolas (Coca-Cola, Guaraná, Arroz Tio João, Doritos, Lacta, Oreo, Crystal, Red Bull)
        addMeshBox(g, 3.8, 1.5, 0.65, getStdMat(0x16a34a, 0.6, 0.05), -2.2, 0.78, -1.9, false);
        addMeshBox(g, 3.4, 0.42, 0.58, new THREE.MeshBasicMaterial({ color: 0xfef08a }), -2.2, 1.32, -1.9, false);
        addPropCol(-2.2, -1.9, 3.8, 0.68, 1.55);
        var mkColors = [0xdc2626, 0x16a34a, 0xf59e0b, 0x2563eb, 0xe11d48, 0x38bdf8, 0x0ea5e9];
        for (var mi = 0; mi < 7; mi++) {
          var mxP = -3.7 + mi * 0.50;
          addMeshBox(g, 0.34, 0.34, 0.16, new THREE.MeshBasicMaterial({ color: mkColors[mi] }), mxP, 1.66, -1.52, false);
          addMeshBox(g, 0.34, 0.34, 0.16, new THREE.MeshBasicMaterial({ color: mkColors[(mi + 2) % 7] }), mxP, 1.18, -1.52, false);
        }
        addMeshBox(g, 3.0, 1.18, 0.66, getStdMat(0x334155, 0.58, 0.15), -2.0, 0.62, 0.7, false);
        addMeshBox(g, 0.56, 0.32, 0.42, getStdMat(0xdc2626, 0.5, 0.1), -2.9, 1.36, 0.7, false);
        addMeshBox(g, 0.56, 0.32, 0.42, getStdMat(0x16a34a, 0.5, 0.1), -2.1, 1.36, 0.7, false);
        addMeshBox(g, 0.56, 0.32, 0.42, getStdMat(0xf97316, 0.5, 0.1), -1.3, 1.36, 0.7, false);
        addPropCol(-2.0, 0.7, 3.0, 0.68, 1.24);
        addMeshBox(g, 2.8, 1.0, 0.72, counterMat, 2.4, 0.52, -0.4, false);
        addMeshBox(g, 0.55, 0.36, 0.42, regMat, 2.2, 1.18, -0.4, false);
        addPropCol(2.4, -0.4, 2.8, 0.74, 1.04);
      } else if (kind === 'banco') {
        addMeshBox(g, w - 2.4, 1.05, 0.78, getStdMat(0x0369a1, 0.48, 0.18), 0, 0.55, -1.5, false);
        addMeshBox(g, w - 2.4, 0.08, 0.84, amberTrimMat, 0, 1.08, -1.5, false);
        addPropCol(0, -1.5, w - 2.4, 0.80, 1.10);
        addMeshBox(g, 2.2, 0.45, 0.55, woodMat, -2.2, 0.28, 1.2, false);
        addPropCol(-2.2, 1.2, 2.2, 0.58, 0.52);
      } else if (kind === 'roupas') {
        // Branded clothing racks (Nike, Adidas, Puma, Lacoste, Tommy, Reserva)
        addMeshBox(g, 3.4, 1.38, 0.44, getStdMat(0xdb2777, 0.72, 0.05), -1.8, 0.72, -1.65, false);
        var clColors = [0x111827, 0x2563eb, 0x16a34a, 0xe11d48, 0xf59e0b, 0xf8fafc];
        for (var rci = 0; rci < 6; rci++) {
          addMeshBox(g, 0.38, 0.62, 0.30, getStdMat(clColors[rci], 0.65, 0.05), -3.0 + rci * 0.48, 1.15, -1.55, false);
        }
        addPropCol(-1.8, -1.65, 3.4, 0.52, 1.44);
        addMeshBox(g, 2.6, 0.96, 0.68, counterMat, 2.0, 0.50, -0.8, false);
        addMeshBox(g, 0.52, 0.32, 0.38, regMat, 2.0, 1.14, -0.8, false);
        addPropCol(2.0, -0.8, 2.6, 0.70, 1.00);
      } else if (kind === 'armas') {
        addMeshBox(g, 3.6, 1.65, 0.35, getStdMat(0x3f2e22, 0.75, 0.1), 0, 0.88, -d / 2 + 0.55, false);
        addPropCol(0, -d / 2 + 0.55, 3.6, 0.42, 1.72);
        addMeshBox(g, 3.2, 0.98, 0.72, counterMat, 0, 0.50, -0.4, false);
        addMeshBox(g, 0.55, 0.32, 0.4, regMat, 1.0, 1.14, -0.4, false);
        addPropCol(0, -0.4, 3.2, 0.74, 1.02);
      }

      if (kind === 'banco') {
        for (var colX = -w * 0.36; colX <= w * 0.36; colX += w * 0.72) {
          addMeshBox(g, 0.48, h, 0.48, wallMats[7], colX, h / 2, d / 2 + 0.34);
        }
      } else {
        var awnP = addMeshBox(g, w * 0.88, 0.12, 1.55, trimMat, 0, 2.75, d / 2 + 0.72, false);
        awnP.rotation.x = 0.22;
      }
      var signM = new THREE.Mesh(unitPlaneGeo, signMatCache[kind] || signMatCache.mercado);
      signM.scale.set(Math.min(w - 0.6, 6.2), 1.45, 1);
      signM.position.set(0, h + 1.25, d / 2 + 0.12); g.add(signM);
      parent.add(g);

      var doorX = cx + Math.sin(rotY || 0) * (d / 2 + 1.2);
      var doorZ = cz + Math.cos(rotY || 0) * (d / 2 + 1.2);
      poiArr.push({
        kind: kind,
        label: kind === 'mercado' ? 'Mercado' : kind === 'banco' ? 'Banco' : kind === 'armas' ? 'Loja de Armas' : 'Loja de Roupas',
        x: doorX, z: doorZ, r: 5.5,
        insideX: doorRec.insideX, insideZ: doorRec.insideZ,
        counterX: cx, counterZ: cz,
      });
    }

    function addPowerLine(parent, disposables, x1, z1, x2, z2, yTop, lampA, lampB) {
      var segs = 9;
      var pts1 = [], pts2 = [];
      var base1 = [], base2 = [];
      for (var i = 0; i <= segs; i++) {
        var t = i / segs;
        var sag = Math.sin(t * Math.PI) * 0.68;
        var px = x1 + (x2 - x1) * t;
        var pz = z1 + (z2 - z1) * t;
        var py = yTop - sag;
        pts1.push(new THREE.Vector3(px, py, pz));
        pts2.push(new THREE.Vector3(px, py - 0.34, pz));
        base1.push(py);
        base2.push(py - 0.34);
      }
      var geo1 = new THREE.BufferGeometry().setFromPoints(pts1);
      var line1 = new THREE.Line(geo1, wireMat);
      parent.add(line1);
      var geo2 = new THREE.BufferGeometry().setFromPoints(pts2);
      var line2 = new THREE.Line(geo2, wireMat);
      parent.add(line2);
      if (disposables) { disposables.push(geo1); disposables.push(geo2); }
      var rec = {
        geo1: geo1, geo2: geo2, x1: x1, z1: z1, x2: x2, z2: z2, segs: segs,
        base1: base1, base2: base2,
        endADown: false, endBDown: false, dropA: 0, dropB: 0, active: false,
      };
      if (lampA) lampA.wires.push({ rec: rec, side: 'A' });
      if (lampB) lampB.wires.push({ rec: rec, side: 'B' });
      return rec;
    }

    function buildRampInto(parent, rampArr, x, z, dirX, dirZ, width, length, height) {
      var g = new THREE.Group();
      var yaw = Math.atan2(-dirX, -dirZ);
      g.position.set(x, 0, z);
      g.rotation.y = yaw;
      var slope = Math.hypot(length, height);
      var angle = Math.atan2(height, length);
      var deck = addMeshBox(g, width, 0.16, slope, rampDeckMat, 0, height / 2 - 0.04, 0, true);
      deck.rotation.x = angle;
      for (var s = -1; s <= 1; s += 2) {
        var rail = addMeshBox(g, 0.18, 0.24, slope, hazardMatShared, s * (width / 2 - 0.09), height / 2 + 0.08, 0, false);
        rail.rotation.x = angle;
      }
      addMeshBox(g, width, height, 0.22, curbMat, 0, height / 2, -length / 2, false);
      parent.add(g);
      rampArr.push({ x: x, z: z, dirX: dirX, dirZ: dirZ, width: width, length: length, height: height, slope: height / length });
    }

    function buildCornerShopInto(parent, colArr, cx, cz, w, d, h, rotY, colorIdx) {
      var g = new THREE.Group();
      g.position.set(cx, 0.14, cz);
      g.rotation.y = rotY || 0;
      addMeshBox(g, w, h, d, wallMats[colorIdx % wallMats.length], 0, h / 2, 0);
      addMeshBox(g, w + 0.25, 0.75, d + 0.25, getStdMat(awningColors[colorIdx % awningColors.length], 0.55, 0), 0, h + 0.3, 0, false);
      addMeshBox(g, w * 0.62, 2.1, 0.08, winMat, 0, 1.25, d / 2 + 0.03, false);
      var awn = addMeshBox(g, w * 0.85, 0.10, 1.4, getStdMat(awningColors[(colorIdx + 1) % awningColors.length], 0.7, 0), 0, 2.55, d / 2 + 0.65, false);
      awn.rotation.x = 0.22;
      parent.add(g);

      var cw = Math.abs(Math.sin(rotY || 0)) > 0.5 ? d : w;
      var cd = Math.abs(Math.sin(rotY || 0)) > 0.5 ? w : d;
      addColTo(colArr, cx, cz, cw + 0.35, cd + 0.35, 0.14 + h + 0.5);
    }

    function buildTreeInto(parent, colArr, tx, tz, sc, propArr) {
      // HARD GUARD: never spawn a tree in or near any road lane!
      if (isOnRoad(tx, tz, 1.2)) return null;
      var tg = new THREE.Group();
      tg.position.set(tx, 0.14, tz);
      tg.scale.setScalar(sc);
      var trunk = new THREE.Mesh(trunkGeo, barkMat);
      trunk.position.y = 1.5; trunk.castShadow = true; tg.add(trunk);
      var canopy = new THREE.Mesh(canopyGeo, leafMat);
      canopy.castShadow = !isMobileGpu && !isSwGpu;
      tg.add(canopy);
      parent.add(tg);
      var col = addColTo(colArr, tx, tz, 0.65 * sc, 0.65 * sc, 6.0);
      var pObj = {
        kind: 'tree', g: tg, x: tx, z: tz, col: col, sc: sc,
        hp: 85, isFruit: false, fruitColor: 0x3b7a37,
        broken: false, fallAngle: 0, fallVel: 0, fallDirX: 1, fallDirZ: 0,
        shake: 0, shakePhase: 0, baseRotY: 0, bounced: false,
      };
      col.prop = pObj;
      if (propArr) propArr.push(pObj);
      return pObj;
    }

    function buildFruitTreeInto(parent, colArr, tx, tz, sc, fruitIdx, propArr) {
      if (isOnRoad(tx, tz, 0.9)) return null;
      var tg = new THREE.Group();
      tg.position.set(tx, 0.14, tz);
      tg.scale.setScalar(sc);
      var trunk = new THREE.Mesh(trunkGeo, barkMat);
      trunk.position.y = 1.4; trunk.castShadow = true; tg.add(trunk);
      var canopy = new THREE.Mesh(fruitCanopyGeo, leafMat);
      canopy.castShadow = !isMobileGpu && !isSwGpu;
      tg.add(canopy);
      var fMat = fruitMats[(fruitIdx || 0) % fruitMats.length];
      var fHex = fMat.color ? fMat.color.getHex() : 0xf97316;
      var fOffsets = [
        [-0.78, 2.65, 0.55], [0.72, 2.82, 0.48], [-0.42, 3.15, -0.68],
        [0.52, 2.55, -0.58], [0.12, 3.28, 0.65], [-0.88, 2.95, -0.18], [0.85, 3.05, -0.12],
      ];
      for (var fi = 0; fi < fOffsets.length; fi++) {
        var fm = new THREE.Mesh(fruitGeo, fMat);
        fm.position.set(fOffsets[fi][0], fOffsets[fi][1], fOffsets[fi][2]);
        tg.add(fm);
      }
      parent.add(tg);
      var col = addColTo(colArr, tx, tz, 0.55 * sc, 0.55 * sc, 5.2);
      var pObj = {
        kind: 'tree', g: tg, x: tx, z: tz, col: col, sc: sc,
        hp: 65, isFruit: true, fruitColor: fHex,
        broken: false, fallAngle: 0, fallVel: 0, fallDirX: 1, fallDirZ: 0,
        shake: 0, shakePhase: 0, baseRotY: 0, bounced: false,
      };
      col.prop = pObj;
      if (propArr) propArr.push(pObj);
      return pObj;
    }

    // House set inside a grassy fenced yard with fruit tree(s) and optional turquoise swimming pool!
    function buildHouseWithYardInto(parent, colArr, homesArr, cx, cz, rotY, mIdx, shape, hasPool) {
      var yardW = 13.0, yardD = 12.2;
      var houseW = 6.6, houseD = 5.4, houseH = 3.6 + (mIdx % 2) * 0.6;
      var g = new THREE.Group();
      g.position.set(cx, 0.14, cz);
      g.rotation.y = rotY || 0;

      // Lush grassy yard base
      addMeshBox(g, yardW, 0.05, yardD, plazaGrassMat, 0, 0.025, 0, false);

      // Low perimeter garden wall with front gate opening (facing local +Z)
      var fh = 0.85, ft = 0.22;
      addMeshBox(g, yardW, fh, ft, fenceMat, 0, fh / 2, -yardD / 2 + ft / 2, false);
      addMeshBox(g, ft, fh, yardD, fenceMat, -yardW / 2 + ft / 2, fh / 2, 0, false);
      addMeshBox(g, ft, fh, yardD, fenceMat, yardW / 2 - ft / 2, fh / 2, 0, false);
      // Split front wall around central gate gap (2.4m wide)
      var segW = (yardW - 2.6) / 2;
      addMeshBox(g, segW, fh, ft, fenceMat, -(yardW / 2 - segW / 2), fh / 2, yardD / 2 - ft / 2, false);
      addMeshBox(g, segW, fh, ft, fenceMat, (yardW / 2 - segW / 2), fh / 2, yardD / 2 - ft / 2, false);
      // Small concrete stepping path from gate to front door
      addMeshBox(g, 1.4, 0.06, 4.4, curbMat, 0, 0.035, 2.9, false);

      // Swimmable recessed pool inside front-right side of yard (~55% of houses)
      var pLocalX = 3.6, pLocalZ = 2.45;
      if (hasPool) {
        var deepPoolMat = getStdMat(0x0c4a6e, 0.55, 0.1);
        var swimWaterMat = new THREE.MeshStandardMaterial({
          color: 0x06b6d4, roughness: 0.12, metalness: 0.25, transparent: true, opacity: 0.72,
        });
        // Deep basin floor + 4 raised pale tile coping rims
        addMeshBox(g, 3.5, 0.06, 2.25, deepPoolMat, pLocalX, 0.03, pLocalZ, false);
        addMeshBox(g, 4.15, 0.22, 0.34, poolTileMat, pLocalX, 0.11, pLocalZ - 1.25, false);
        addMeshBox(g, 4.15, 0.22, 0.34, poolTileMat, pLocalX, 0.11, pLocalZ + 1.25, false);
        addMeshBox(g, 0.34, 0.22, 2.84, poolTileMat, pLocalX - 1.90, 0.11, pLocalZ, false);
        addMeshBox(g, 0.34, 0.22, 2.84, poolTileMat, pLocalX + 1.90, 0.11, pLocalZ, false);
        // Crystal translucent water surface (walk right inside!)
        addMeshBox(g, 3.48, 0.12, 2.18, swimWaterMat, pLocalX, 0.14, pLocalZ, false);
        // Chrome pool ladder on edge
        addMeshBox(g, 0.05, 0.42, 0.05, steelMat, pLocalX - 1.62, 0.28, pLocalZ - 0.30, false);
        addMeshBox(g, 0.05, 0.42, 0.05, steelMat, pLocalX - 1.62, 0.28, pLocalZ + 0.30, false);
        addMeshBox(g, 0.05, 0.05, 0.62, steelMat, pLocalX - 1.62, 0.48, pLocalZ, false);
      }
      parent.add(g);

      // Local->world transform helper
      var cR = Math.cos(rotY || 0), sR = Math.sin(rotY || 0);
      function toW(lx, lz) {
        return { x: cx + lx * cR + lz * sR, z: cz - lx * sR + lz * cR };
      }
      function addWallColRot(lx, lz, bw, bd) {
        var wp = toW(lx, lz);
        var rw = Math.abs(sR) > 0.5 ? bd : bw;
        var rd = Math.abs(sR) > 0.5 ? bw : bd;
        addColTo(colArr, wp.x, wp.z, rw, rd, 0.14 + fh);
      }

      // Solid thin colliders for back/side walls & front fence segments (gate stays walkable!)
      addWallColRot(0, -yardD / 2 + ft / 2, yardW, 0.35);
      addWallColRot(-yardW / 2 + ft / 2, 0, 0.35, yardD);
      addWallColRot(yardW / 2 - ft / 2, 0, 0.35, yardD);
      addWallColRot(-(yardW / 2 - segW / 2), yardD / 2 - ft / 2, segW, 0.35);
      addWallColRot((yardW / 2 - segW / 2), yardD / 2 - ft / 2, segW, 0.35);

      // House positioned toward the rear-center of the fenced yard
      var hp = toW(0, -2.55);
      buildHouseInto(parent, colArr, hp.x, hp.z, houseW, houseD, houseH, rotY, mIdx, shape);

      // Fruit trees inside the yard (left-front always, plus rear-right when no pool or extra lush!)
      var ft1 = toW(-3.65, 2.35);
      buildFruitTreeInto(parent, colArr, ft1.x, ft1.z, 1.02 + (mIdx % 3) * 0.14, mIdx);
      if (!hasPool) {
        var ft2 = toW(3.65, 2.45);
        buildFruitTreeInto(parent, colArr, ft2.x, ft2.z, 0.96 + ((mIdx + 1) % 3) * 0.12, mIdx + 1);
      } else {
        var ftBack = toW(-4.55, -2.85);
        buildFruitTreeInto(parent, colArr, ftBack.x, ftBack.z, 1.15, mIdx + 2);
      }

      if (homesArr) {
        var yardP = toW(-1.2, 2.8);
        var porchP = toW(0, 0.95);
        var insideHP = toW(0, -2.55);
        var gateP = toW(0, yardD / 2 + 1.35);
        var poolP = toW(pLocalX, pLocalZ);
        var treeP = toW(-2.7, 2.15);
        if (hasPool) {
          homePools.push({
            id: Math.round(cx) + '_' + Math.round(cz),
            x: poolP.x, z: poolP.z,
            cosR: Math.cos(rotY || 0), sinR: Math.sin(rotY || 0),
            hw: 1.72, hd: 1.08, waterY: 0.24,
          });
        }
        homesArr.push({
          id: Math.round(cx) + '_' + Math.round(cz),
          x: cx, z: cz, rotY: rotY || 0, hasPool: !!hasPool,
          yardX: yardP.x, yardZ: yardP.z,
          porchX: porchP.x, porchZ: porchP.z,
          insideX: insideHP.x, insideZ: insideHP.z,
          gateX: gateP.x, gateZ: gateP.z,
          poolX: poolP.x, poolZ: poolP.z,
          treeX: treeP.x, treeZ: treeP.z,
        });
      }
    }

    function buildLampInto(parent, colArr, px, pz, rotY, propArr) {
      if (isOnRoad(px, pz, 0.3)) return null;
      var lg = new THREE.Group();
      lg.position.set(px, 0.14, pz);
      var inner = new THREE.Group();
      inner.rotation.y = rotY;
      lg.add(inner);
      var pole = new THREE.Mesh(poleGeo, steelMat);
      pole.position.y = 2.9; pole.castShadow = true; inner.add(pole);
      var arm = new THREE.Mesh(armGeo, steelMat);
      arm.position.set(0, 5.75, 0.65); inner.add(arm);
      var bHead = new THREE.Mesh(bulbGeo, lampBulbMat);
      bHead.position.set(0, 5.68, 1.25); inner.add(bHead);
      parent.add(lg);
      var col = addColTo(colArr, px, pz, 0.42, 0.42, 5.8);
      var pObj = {
        kind: 'lamp', g: lg, x: px, z: pz, col: col, bulb: bHead,
        wires: [], broken: false, fallAngle: 0, fallVel: 0,
        fallDirX: 0, fallDirZ: 1, bounced: false,
      };
      col.prop = pObj;
      if (propArr) propArr.push(pObj);
      return pObj;
    }

    function buildGasStationInto(parent, colArr, ox, oz) {
      addMeshBox(parent, 13.8, 0.62, 9.2, canopyMat, ox, 4.8, oz);
      addMeshBox(parent, 14.0, 0.20, 9.4, amberTrimMat, ox, 4.46, oz, false);
      var pXs = [ox - 5.5, ox + 5.5];
      var pZs = [oz - 3.5, oz + 3.5];
      for (var i = 0; i < 2; i++) {
        for (var j = 0; j < 2; j++) {
          addMeshBox(parent, 0.42, 4.6, 0.42, getStdMat(0xaab0b6, 0.5, 0), pXs[i], 2.3, pZs[j]);
          addColTo(colArr, pXs[i], pZs[j], 0.54, 0.54, 4.7);
        }
      }
      var pSign = new THREE.Mesh(unitPlaneGeo, signMatCache.posto);
      pSign.scale.set(6.8, 1.8, 1);
      pSign.position.set(ox, 5.95, oz + 4.55);
      parent.add(pSign);

      addMeshBox(parent, 6.4, 0.18, 1.6, curbMat, ox, 0.22, oz, false);
      addColTo(colArr, ox, oz, 6.2, 1.45, 1.88);
      var dialMat = getStdMat(0xd0d4d8, 0.3, 0.2);
      var scrMat = getStdMat(0x102818, 0.3, 0);
      for (var px = ox - 1.6; px <= ox + 1.6; px += 3.2) {
        addMeshBox(parent, 0.75, 1.65, 0.56, pumpRedMat, px, 1.04, oz);
        addMeshBox(parent, 0.60, 0.45, 0.60, dialMat, px, 1.38, oz, false);
        addMeshBox(parent, 0.48, 0.22, 0.62, scrMat, px, 1.40, oz, false);
      }
      addMeshBox(parent, 0.55, 1.55, 0.48, getStdMat(0x1d4e89, 0.48, 0), ox + 6.9, 0.90, oz - 2.8);
      addMeshBox(parent, 0.42, 0.34, 0.52, getStdMat(0xf2b705, 0.4, 0), ox + 6.9, 1.32, oz - 2.8, false);
      addColTo(colArr, ox + 6.9, oz - 2.8, 0.65, 0.6, 1.68);
      // Walk-in Loja de Conveniência do Posto Sol (Monster Energy coolers, snacks, counter & cashier!)
      var convZ = oz - 7.4;
      var convGroup = new THREE.Group();
      convGroup.position.set(ox, 0.14, convZ);
      var convFloor = getStdMat(0xe5e7eb, 0.45, 0.12);
      var convGlassDoor = new THREE.MeshStandardMaterial({
        color: 0xbae6fd, roughness: 0.10, metalness: 0.35, transparent: true, opacity: 0.42,
      });
      var convDoor = addHollowRoomWalls(convGroup, colArr, null, {
        kind: 'conveniencia', cx: ox, cz: convZ, rotY: 0,
        w: 10.6, d: 4.8, h: 3.5, wallThick: 0.24, doorW: 2.3, doorH: 2.35,
        wallMat: wallMats[0], floorMat: convFloor, doorMat: convGlassDoor, doorOffX: -0.6,
      });
      addMeshBox(convGroup, 11.2, 0.24, 5.4, canopyMat, 0, 3.62, 0, false);
      addMeshBox(convGroup, 11.25, 0.16, 5.45, amberTrimMat, 0, 3.44, 0, false);
      addMeshBox(convGroup, 4.6, 0.08, 0.75, new THREE.MeshBasicMaterial({ color: 0xffffff }), 0, 3.38, 0, false);

      // Glowing CONVENIÊNCIA sign over the entrance!
      var cvCanvas = document.createElement('canvas');
      cvCanvas.width = 512; cvCanvas.height = 112;
      var cvCtx = cvCanvas.getContext('2d');
      cvCtx.fillStyle = '#0f172a'; cvCtx.fillRect(0, 0, 512, 112);
      cvCtx.strokeStyle = '#84cc16'; cvCtx.lineWidth = 8; cvCtx.strokeRect(4, 4, 504, 104);
      cvCtx.fillStyle = '#facc15'; cvCtx.font = 'bold 42px sans-serif'; cvCtx.textAlign = 'center';
      cvCtx.fillText('CONVENIÊNCIA', 256, 54);
      cvCtx.fillStyle = '#84cc16'; cvCtx.font = 'bold 22px sans-serif';
      cvCtx.fillText('MONSTER · LANCHES · BEBIDAS', 256, 88);
      var cvTex = new THREE.CanvasTexture(cvCanvas); cvTex.colorSpace = THREE.SRGBColorSpace;
      var cvSign = new THREE.Mesh(unitPlaneGeo, new THREE.MeshBasicMaterial({ map: cvTex }));
      cvSign.scale.set(6.4, 1.25, 1);
      cvSign.position.set(0, 4.18, 2.75);
      convGroup.add(cvSign);

      // Glass Drink Coolers along back wall stocked with MONSTER Energy (neon green/black), water & soda!
      var coolerBody = getStdMat(0x1f2937, 0.42, 0.45);
      var monsterMat = new THREE.MeshBasicMaterial({ color: 0x84cc16 });
      var waterCanMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      var sodaCanMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      var coffeeMat = new THREE.MeshBasicMaterial({ color: 0xd97706 });
      addMeshBox(convGroup, 4.8, 2.25, 0.65, coolerBody, -2.1, 1.15, -1.92, false);
      addColTo(colArr, ox - 2.1, convZ - 1.92, 4.8, 0.72, 0.14 + 2.28);
      // Glowing Monster Energy shelves + drinks
      for (var ci = 0; ci < 8; ci++) {
        var cxCan = -4.1 + ci * 0.56;
        var rowM = ci < 3 ? monsterMat : ci < 5 ? waterCanMat : ci < 7 ? sodaCanMat : coffeeMat;
        addMeshBox(convGroup, 0.36, 0.36, 0.14, rowM, cxCan, 1.72, -1.56, false);
        addMeshBox(convGroup, 0.36, 0.36, 0.14, rowM, cxCan, 1.22, -1.56, false);
        addMeshBox(convGroup, 0.36, 0.36, 0.14, rowM, cxCan, 0.72, -1.56, false);
      }

      // Center Snack Gondola (Chips, Chocolate, Motor Oil)
      addMeshBox(convGroup, 2.6, 1.28, 0.72, getStdMat(0x334155, 0.58, 0.2), -2.0, 0.68, 0.35, false);
      addMeshBox(convGroup, 0.62, 0.32, 0.44, getStdMat(0xf59e0b, 0.5, 0.1), -2.8, 1.44, 0.35, false);
      addMeshBox(convGroup, 0.62, 0.32, 0.44, getStdMat(0x84cc16, 0.4, 0.2), -2.0, 1.44, 0.35, false);
      addMeshBox(convGroup, 0.62, 0.32, 0.44, getStdMat(0xdc2626, 0.45, 0.1), -1.2, 1.44, 0.35, false);
      addColTo(colArr, ox - 2.0, convZ + 0.35, 2.6, 0.76, 0.14 + 1.32);

      // Checkout Counter + Cash Register + Card Terminal (right side inside store)
      var ckCounterMat = getStdMat(0x475569, 0.50, 0.18);
      addMeshBox(convGroup, 2.6, 1.02, 0.78, ckCounterMat, 2.75, 0.54, -0.55, false);
      addMeshBox(convGroup, 2.66, 0.08, 0.84, amberTrimMat, 2.75, 1.08, -0.55, false);
      addMeshBox(convGroup, 0.56, 0.38, 0.42, getStdMat(0x18181b, 0.4, 0.5), 2.35, 1.26, -0.55, false);
      addMeshBox(convGroup, 0.24, 0.10, 0.30, getStdMat(0x0ea5e9, 0.4, 0.3), 3.15, 1.14, -0.45, false);
      addColTo(colArr, ox + 2.75, convZ - 0.55, 2.6, 0.82, 0.14 + 1.06);

      parent.add(convGroup);
      if (!convenienceStoreInfo) convenienceStoreInfo = {
        x: ox, z: convZ,
        doorX: convDoor.x, doorZ: convDoor.z,
        insideX: ox - 1.6, insideZ: convZ + 0.4,
        coolerX: ox - 2.6, coolerZ: convZ - 0.8,
        counterX: ox + 2.75, counterZ: convZ + 0.35,
        cashierX: ox + 2.75, cashierZ: convZ - 1.45,
      };
      if (Math.abs(ox - 26) < 2) homePois.push({
        kind: 'conveniencia',
        label: 'Conveniência',
        x: ox + 0.6, z: convZ + 1.2, r: 5.6,
        counterX: ox + 2.75, counterZ: convZ + 0.35,
      });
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

    addMeshBox(homeGroup, 15.2, 5.2, 0.4, wallShopMat, 0, 2.6, -20.2); addStaticCol(0, -20.2, 15.2, 0.55, 5.36);
    addMeshBox(homeGroup, 0.4, 5.2, 12.6, wallShopMat, -7.4, 2.6, -14); addStaticCol(-7.4, -14, 0.55, 12.6, 5.36);
    addMeshBox(homeGroup, 0.4, 5.2, 12.6, wallShopMat, 7.4, 2.6, -14);  addStaticCol(7.4, -14, 0.55, 12.6, 5.36);
    addMeshBox(homeGroup, 16.0, 0.28, 13.6, steelMat, 0, 5.3, -14);
    addMeshBox(homeGroup, 15.6, 0.22, 0.32, hazardMat, 0, 4.98, -7.65, false);

    var shopSignMat = new THREE.MeshStandardMaterial({
      map: tex.shopSign,
      emissive: 0xffffff,
      emissiveMap: tex.shopSign,
      emissiveIntensity: 0.85,
      roughness: 0.42,
    });
    var shopSign = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 1.9),
      shopSignMat
    );
    shopSign.position.set(0, 6.28, -7.55);
    homeGroup.add(shopSign);

    var bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff3c4,
      emissive: 0xffd778,
      emissiveIntensity: 2.2,
      roughness: 0.12,
    });
    for (var bx = -4; bx <= 4; bx += 4) {
      addMeshBox(homeGroup, 1.6, 0.14, 0.42, steelMat, bx, 4.82, -13.5, false);
      addMeshBox(homeGroup, 1.4, 0.06, 0.30, bulbMat, bx, 4.74, -13.5, false);
    }
    var shopLight1 = _wFast ? { intensity: 0 } : new THREE.PointLight(0xffcb5c, 22, 26, 1.4);
    if (!_wFast) {
      shopLight1.position.set(0, 4.4, -13.2);
      homeGroup.add(shopLight1);
    }
    var shopLight2 = { intensity: 0 };

    // Hydraulic Two-Post Lift tracks inside Oficina
    for (var rx = -1.15; rx <= 1.15; rx += 2.3) {
      addMeshBox(homeGroup, 0.28, 3.3, 0.28, new THREE.MeshStandardMaterial({ color: 0xc28a14, roughness: 0.48, metalness: 0.4 }), rx * 1.45, 1.65, -14.0);
      addStaticCol(rx * 1.45, -14.0, 0.42, 0.42, 3.5);
      addMeshBox(homeGroup, 0.58, 0.09, 5.2, steelMat, rx, 0.18, -14.0, false);
    }
    addMeshBox(homeGroup, 3.5, 0.14, 0.18, new THREE.MeshStandardMaterial({ color: 0xc28a14, roughness: 0.48 }), 0, 3.32, -14.0, false);

    // Workbench, pegboard, rolling toolbox & spare tires
    addMeshBox(homeGroup, 4.8, 0.92, 0.9, woodMat, -4.0, 0.46, -19.2); addStaticCol(-4.0, -19.2, 4.8, 0.95, 1.08);
    var peg = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.9), new THREE.MeshStandardMaterial({ map: tex.pegboard, roughness: 0.78 }));
    peg.position.set(-4.0, 2.0, -19.95); homeGroup.add(peg);
    addMeshBox(homeGroup, 1.1, 1.05, 0.65, toolRedMat, 1.4, 0.525, -19.3); addStaticCol(1.4, -19.3, 1.15, 0.72, 1.21);
    addMeshBox(homeGroup, 2.8, 0.08, 0.7, steelMat, 4.8, 0.8, -19.4, false);
    addMeshBox(homeGroup, 2.8, 0.08, 0.7, steelMat, 4.8, 1.7, -19.4, false);
    var sTireMat = new THREE.MeshStandardMaterial({ color: 0x161719, roughness: 0.92 });
    for (var tx = 3.9; tx <= 5.7; tx += 0.6) {
      var tt = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.10, 7, 14), sTireMat);
      tt.position.set(tx, 1.14, -19.4); homeGroup.add(tt);
    }

    // Posto Sol at (26, -11.5) inside North Pad A (x: 19..33.8, z: -21.5..-7)
    buildGasStationInto(homeGroup, staticColliders, 26, -11.5);
    var postoLight = _wFast ? { intensity: 0 } : new THREE.PointLight(0xffe0a8, 20, 26, 1.4);
    if (!_wFast) {
      postoLight.position.set(26, 4.15, -11.2);
      homeGroup.add(postoLight);
    }

    // Home chunk South block POIs: Drive-in Garagem, Mercado, Banco Sol & Loja de Roupas!
    buildPoiBuildingInto(homeGroup, staticColliders, homePois, 'garagem', -6.5, 18.2, 8.8, 10.6, 3.8, Math.PI);
    buildPoiBuildingInto(homeGroup, staticColliders, homePois, 'mercado', 6.2, 18.8, 10.2, 8.4, 4.1, Math.PI);
    buildPoiBuildingInto(homeGroup, staticColliders, homePois, 'banco', 18.2, 18.8, 9.6, 8.2, 5.2, Math.PI);
    buildPoiBuildingInto(homeGroup, staticColliders, homePois, 'roupas', 29.2, 18.8, 8.4, 8.0, 4.0, Math.PI);
    // Loja de Armas (Gun Shop) right between Oficina and Posto Sol, facing main avenue!
    buildPoiBuildingInto(homeGroup, staticColliders, homePois, 'armas', 13.35, -12.0, 7.6, 7.4, 4.2, 0);

    // Home chunk POIs for minimap
    homePois.push({ kind: 'oficina', label: 'Oficina', x: zones.shop.x, z: zones.shop.z, r: 9.0 });
    homePois.push({ kind: 'posto', label: 'Posto Sol', x: zones.pump.x, z: zones.pump.z, r: 6.0 });

    // === 4A. Real 3D Pontos de Ônibus (Bus Stops) along the main avenue ===
    var busStops = [
      { id: 'stop_w_eb',       label: 'Ponto Oeste',   x: -42, z: 10.6, laneZ:  5.4, curbZ:  6.4, dir:  1, doorZ:  8.5, rotY: 0 },
      { id: 'stop_oficina_eb', label: 'Ponto Oficina', x:   4, z: 10.6, laneZ:  5.4, curbZ:  6.4, dir:  1, doorZ:  8.5, rotY: 0 },
      { id: 'stop_praia_eb',   label: 'Ponto Praia',   x:  76, z: 10.6, laneZ:  5.4, curbZ:  6.4, dir:  1, doorZ:  8.5, rotY: 0 },
      { id: 'stop_praia_wb',   label: 'Ponto Leste',   x:  62, z: -6.6, laneZ: -1.4, curbZ: -2.4, dir: -1, doorZ: -4.5, rotY: Math.PI },
      { id: 'stop_oficina_wb', label: 'Ponto Centro',  x: -11, z: -6.6, laneZ: -1.4, curbZ: -2.4, dir: -1, doorZ: -4.5, rotY: Math.PI },
    ];
    (function buildBusStopShelters() {
      var metalMat = getStdMat(0x1f2937, 0.42, 0.72);
      var roofMat = getStdMat(0x0284c7, 0.36, 0.35);
      var woodMat = getStdMat(0x92400e, 0.80, 0.04);
      var yellowCurbMat = getStdMat(0xfacc15, 0.72, 0.04);
      var glassBackMat = new THREE.MeshStandardMaterial({
        color: 0xbae6fd, roughness: 0.14, metalness: 0.25, transparent: true, opacity: 0.36,
      });
      var signCanvas = document.createElement('canvas');
      signCanvas.width = 128; signCanvas.height = 128;
      var sc = signCanvas.getContext('2d');
      sc.fillStyle = '#0284c7'; sc.fillRect(0, 0, 128, 128);
      sc.strokeStyle = '#facc15'; sc.lineWidth = 8; sc.strokeRect(6, 6, 116, 116);
      sc.fillStyle = '#ffffff'; sc.font = 'bold 24px sans-serif'; sc.textAlign = 'center';
      sc.fillText('BUS', 64, 52);
      sc.font = 'bold 18px sans-serif'; sc.fillStyle = '#fde047';
      sc.fillText('PONTO', 64, 88);
      var busSignTex = new THREE.CanvasTexture(signCanvas);
      busSignTex.colorSpace = THREE.SRGBColorSpace;
      var busSignMat = new THREE.MeshBasicMaterial({ map: busSignTex });

      for (var i = 0; i < busStops.length; i++) {
        var bs = busStops[i];
        var sg = new THREE.Group();
        sg.position.set(bs.x, 0.14, bs.z);
        sg.rotation.y = bs.rotY;

        // Steel posts
        var postGeo = new THREE.BoxGeometry(0.11, 2.35, 0.11);
        [-1.85, 1.85].forEach(function (px) {
          var p = new THREE.Mesh(postGeo, metalMat);
          p.position.set(px, 1.175, 0.65); p.castShadow = true; sg.add(p);
        });
        // Shelter roof canopy
        var roof = new THREE.Mesh(new THREE.BoxGeometry(4.15, 0.12, 1.85), roofMat);
        roof.position.set(0, 2.38, 0.05); roof.castShadow = true; sg.add(roof);
        // Back tinted glass windbreak
        var glass = new THREE.Mesh(new THREE.BoxGeometry(3.62, 1.75, 0.06), glassBackMat);
        glass.position.set(0, 1.12, 0.64); sg.add(glass);
        // Wooden waiting bench
        var bench = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.09, 0.44), woodMat);
        bench.position.set(0, 0.50, 0.30); bench.castShadow = true; sg.add(bench);
        [-1.05, 1.05].forEach(function (bx) {
          var leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.50, 0.36), metalMat);
          leg.position.set(bx, 0.25, 0.30); sg.add(leg);
        });
        // Vertical bus stop pole & sign
        var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.85, 8), metalMat);
        pole.position.set(2.35, 1.425, -0.35); sg.add(pole);
        var sign = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.56, 0.06), busSignMat);
        sign.position.set(2.35, 2.68, -0.35); sg.add(sign);

        // Yellow curb stripe right along road edge (local -Z faces road!)
        var curb = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.06, 0.28), yellowCurbMat);
        curb.position.set(0, 0.01, -1.62); sg.add(curb);

        homeGroup.add(sg);
        addStaticCol(bs.x, bs.z + (bs.dir > 0 ? 0.65 : -0.65), 3.9, 0.5, 2.4);
      }
    })();

    // Fun Stunt Launch Ramps right on main avenues (drive fast up them to FLY!)
    var staticRamps = [];
    // Street stunt ramp removed
    // Street stunt ramp removed

    // Strictly OFF-ROAD trees (mix of larger shade trees & fruit trees!) for chunk (0,0)
    buildTreeInto(homeGroup, staticColliders, -11.6, -19.0, 1.65, staticProps);
    buildFruitTreeInto(homeGroup, staticColliders, 12.2, -18.8, 1.22, 0, staticProps);
    buildTreeInto(homeGroup, staticColliders, -12.8, 22.8, 1.72, staticProps);
    buildFruitTreeInto(homeGroup, staticColliders, 32.8, 12.2, 1.15, 2, staticProps);

    // === 4B. Flocks of Flying Birds Gliding Overhead in the Sunset Sky ===
    var birdMat = new THREE.MeshBasicMaterial({ color: 0x1d130e, side: THREE.DoubleSide });
    var wingGeo = new THREE.PlaneGeometry(0.46, 0.16);
    var birds = [];
    for (var bi = 0; bi < 16; bi++) {
      var bg = new THREE.Group();
      var wl = new THREE.Mesh(wingGeo, birdMat); wl.position.x = -0.22; wl.rotation.x = Math.PI / 2;
      var wr = new THREE.Mesh(wingGeo, birdMat); wr.position.x = 0.22; wr.rotation.x = Math.PI / 2;
      var wlp = new THREE.Group(); wlp.add(wl); bg.add(wlp);
      var wrp = new THREE.Group(); wrp.add(wr); bg.add(wrp);
      scene.add(bg);
      birds.push({
        g: bg, wl: wlp, wr: wrp,
        ox: (Math.random() - 0.5) * 90,
        oz: (Math.random() - 0.5) * 90,
        y: 15 + Math.random() * 14,
        speed: 4.5 + Math.random() * 3.8,
        dir: Math.random() * Math.PI * 2,
        phase: Math.random() * 6.28,
      });
    }

    // === 4b. Large Commercial Airliners Crossing the Sky ===
    var planeBodyMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.32, metalness: 0.22 });
    var planeWingMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.38, metalness: 0.28 });
    var planeCockpitMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    var planeEngineMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.40, metalness: 0.52 });
    var trailMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
    var navRedMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
    var navGreenMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
    var tailAccentColors = [0x1d4ed8, 0xdc2626, 0x0284c7];
    var planes = [];

    function makeAirliner(accentHex) {
      var pg = new THREE.Group();
      var accMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.4, metalness: 0.15 });
      // Tapered cylindrical fuselage oriented forward along -Z
      var fuse = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.18, 18.0, 12), planeBodyMat);
      fuse.rotation.x = Math.PI / 2;
      pg.add(fuse);
      // Aerodynamic nose cone
      var nose = new THREE.Mesh(new THREE.SphereGeometry(1.18, 12, 8), planeBodyMat);
      nose.scale.set(1.0, 0.94, 2.2);
      nose.position.set(0, -0.05, -9.0);
      pg.add(nose);
      // Cockpit dark windshield wrap
      var ck = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.52, 1.25), planeCockpitMat);
      ck.position.set(0, 0.58, -9.45);
      ck.rotation.x = -0.32;
      pg.add(ck);
      // Tapered tail cone
      var tailCone = new THREE.Mesh(new THREE.ConeGeometry(1.16, 6.2, 12), planeBodyMat);
      tailCone.rotation.x = Math.PI / 2;
      tailCone.position.set(0, 0.22, 12.1);
      pg.add(tailCone);
      // Cabin window accent stripe along both sides
      for (var ss = -1; ss <= 1; ss += 2) {
        var stripe = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 15.8), accMat);
        stripe.position.set(ss * 1.16, 0.22, -0.6);
        pg.add(stripe);
      }
      // Swept-back main wings with realistic dihedral + winglets + navigation lights
      var wingShape = new THREE.Shape();
      wingShape.moveTo(0, -2.4);
      wingShape.lineTo(13.2, 2.8);
      wingShape.lineTo(13.2, 4.3);
      wingShape.lineTo(0, 2.2);
      wingShape.closePath();
      var wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.28, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 1 });
      wingGeo.rotateX(Math.PI / 2);
      for (var side = -1; side <= 1; side += 2) {
        var wing = new THREE.Mesh(wingGeo, planeWingMat);
        wing.scale.x = side;
        wing.position.set(0, -0.25, -0.6);
        wing.rotation.z = side * 0.055;
        pg.add(wing);
        // Upturned winglet
        var wl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.55, 1.15), accMat);
        wl.position.set(side * 13.25, 1.05, 3.05);
        wl.rotation.z = -side * 0.22;
        pg.add(wl);
        // Under-wing twin turbofan engine nacelle
        var eng = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.56, 3.1, 10), planeEngineMat);
        eng.rotation.x = Math.PI / 2;
        eng.position.set(side * 5.2, -1.15, -0.8);
        pg.add(eng);
        var pylon = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.85, 1.8), planeWingMat);
        pylon.position.set(side * 5.2, -0.62, -0.6);
        pg.add(pylon);
        // Navigation wingtip light (red port / green starboard)
        var nav = new THREE.Mesh(new THREE.SphereGeometry(0.32, 6, 5), side < 0 ? navRedMat : navGreenMat);
        nav.position.set(side * 13.25, 0.5, 2.75);
        pg.add(nav);
        // Soft fading white contrail behind each engine!
        var trail = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 72), trailMat);
        trail.rotation.x = -Math.PI / 2;
        trail.position.set(side * 5.2, -1.12, 38);
        pg.add(trail);
      }
      // Tall swept vertical tail fin
      var vFin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 4.9, 3.8), accMat);
      vFin.position.set(0, 2.75, 11.4);
      vFin.rotation.x = -0.35;
      pg.add(vFin);
      // Horizontal tail stabilizers
      var hStab = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.22, 2.2), planeWingMat);
      hStab.position.set(0, 0.55, 12.1);
      pg.add(hStab);
      // Blinking white tail strobe beacon
      var strobeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      var strobe = new THREE.Mesh(new THREE.SphereGeometry(0.38, 6, 5), strobeMat);
      strobe.position.set(0, 5.15, 12.1);
      pg.add(strobe);
      return { g: pg, strobeMat: strobeMat, strobe: strobe };
    }

    for (var pli = 0; pli < 3; pli++) {
      var air = makeAirliner(tailAccentColors[pli % tailAccentColors.length]);
      var pDir = (pli * 2.15 + 0.55) % (Math.PI * 2);
      scene.add(air.g);
      planes.push({
        g: air.g,
        strobeMat: air.strobeMat,
        strobe: air.strobe,
        ox: (pli - 1) * 95 + (Math.random() - 0.5) * 35,
        oz: (pli === 1 ? -95 : pli === 0 ? 45 : 105),
        y: 52 + pli * 12,
        speed: 17.5 + pli * 3.2,
        dir: pDir,
        phase: pli * 2.1,
      });
    }

    // === 5. Dynamic Stutter-Free Chunk Streaming (Max 1 chunk/frame + explicit disposal!) ===
    var chunks = {}; // key "cx,cz" -> { group, cols, cx, cz, pumpPos, airPos, pois, ramps, disposables }
    var activeChunks = [];
    var chunkQueue = [];
    var lastCx = 99999, lastCz = 99999;

    function createChunk(cx, cz) {
      var ox = cx * CHUNK_SIZE + 10;
      var oz = cz * CHUNK_SIZE + 2;
      var g = new THREE.Group();
      var cols = [];
      var props = [];
      var pois = [];
      var ramps = [];
      var homes = [];
      var disposables = [];
      var pumpPos = null, airPos = null;

      var roadMesh = new THREE.Mesh(roadTileGeo, asphaltMat);
      roadMesh.rotation.x = -Math.PI / 2;
      roadMesh.position.set(ox, 0, oz);
      roadMesh.receiveShadow = true;
      g.add(roadMesh);

      var hzA = cz * CHUNK_SIZE + 2;
      var hzB = cz * CHUNK_SIZE - 30;
      var vx = cx * CHUNK_SIZE - 22;
      // Sinalização do bloco: um InstancedMesh por formato em vez de uma malha por faixa
      var marks = new Map();
      function addMark(geo, mat, x, y, z) {
        if (!marks.has(geo)) marks.set(geo, { mat: mat, pos: [] });
        marks.get(geo).pos.push([x, y, z]);
      }
      for (var dx = ox - 28; dx <= ox + 28; dx += 5.6) {
        if (Math.abs(dx - vx) < 8) continue;
        addMark(dashHGeo, yellowLineMat, dx, 0.014, hzA);
        addMark(dashHGeo, yellowLineMat, dx, 0.014, hzB);
      }
      for (var dz = oz - 28; dz <= oz + 28; dz += 5.6) {
        if (Math.abs(dz - hzA) < 8 || Math.abs(dz - hzB) < 8) continue;
        addMark(dashVGeo, yellowLineMat, vx, 0.014, dz);
      }
      for (var cs = -5.2; cs <= 5.2; cs += 1.3) {
        addMark(crossGeoEW, whiteLineMat, vx + 8.6, 0.016, hzA + cs);
        addMark(crossGeoEW, whiteLineMat, vx - 8.6, 0.016, hzA + cs);
        addMark(crossGeoEW, whiteLineMat, vx + 8.6, 0.016, hzB + cs);
        addMark(crossGeoEW, whiteLineMat, vx - 8.6, 0.016, hzB + cs);
        addMark(crossGeoNS, whiteLineMat, vx + cs, 0.016, hzA - 8.6);
        addMark(crossGeoNS, whiteLineMat, vx + cs, 0.016, hzA + 8.6);
      }

      var markObj = new THREE.Object3D();
      markObj.rotation.x = -Math.PI / 2;
      marks.forEach(function (m, geo) {
        var im = new THREE.InstancedMesh(geo, m.mat, m.pos.length);
        for (var i = 0; i < m.pos.length; i++) {
          markObj.position.set(m.pos[i][0], m.pos[i][1], m.pos[i][2]);
          markObj.updateMatrix();
          im.setMatrixAt(i, markObj.matrix);
        }
        g.add(im);
        disposables.push(im);
      });

      var padAx = ox;
      var padAz = cz * CHUNK_SIZE - 14;
      var padBz = cz * CHUNK_SIZE + 18;

      var swA = new THREE.Mesh(padGeo, concreteMat);
      swA.position.set(padAx, 0.07, padAz); swA.receiveShadow = true; g.add(swA);
      var swB = new THREE.Mesh(padGeo, concreteMat);
      swB.position.set(padAx, 0.07, padBz); swB.receiveShadow = true; g.add(swB);

      var lA1 = buildLampInto(g, cols, padAx - 18, padAz + 7.2, 0, props);
      var lA2 = buildLampInto(g, cols, padAx + 6,  padAz + 7.2, 0, props);
      var lA3 = buildLampInto(g, cols, padAx + 22, padAz + 7.2, 0, props);
      if (lA1 && lA2) addPowerLine(g, disposables, lA1.x, lA1.z, lA2.x, lA2.z, 5.75, lA1, lA2);
      if (lA2 && lA3) addPowerLine(g, disposables, lA2.x, lA2.z, lA3.x, lA3.z, 5.75, lA2, lA3);

      var lB1 = buildLampInto(g, cols, padAx - 18, padBz - 7.2, Math.PI, props);
      var lB2 = buildLampInto(g, cols, padAx + 6,  padBz - 7.2, Math.PI, props);
      var lB3 = buildLampInto(g, cols, padAx + 22, padBz - 7.2, Math.PI, props);
      if (lB1 && lB2) addPowerLine(g, disposables, lB1.x, lB1.z, lB2.x, lB2.z, 5.75, lB1, lB2);
      if (lB2 && lB3) addPowerLine(g, disposables, lB2.x, lB2.z, lB3.x, lB3.z, 5.75, lB2, lB3);

      if (cx !== 0 || cz !== 0) {
        var r = hash2(cx, cz);
        var r2 = hash2(cx + 17, cz - 23);
        var ci = Math.floor((r + r2) * 40);

        if (r > 0.68 && (Math.abs(cx) + Math.abs(cz)) >= 1) {
          // Street stunt ramp removed
        }

        if (r < 0.16 && (Math.abs(cx) + Math.abs(cz)) >= 2) {
          buildGasStationInto(g, cols, padAx + 4, padAz + 2.0);
          pumpPos = { x: padAx + 4, z: padAz + 4.0, r: 5.5 };
          airPos = { x: padAx + 10.9, z: padAz - 0.8, r: 4.0 };
          pois.push({ kind: 'posto', label: 'Posto Sol', x: pumpPos.x, z: pumpPos.z, r: 6.0 });
          buildTreeInto(g, cols, padAx - 19, padAz - 3.5, 1.75, props);
          buildFruitTreeInto(g, cols, padAx + 20, padAz - 3.5, 1.25, ci, props);
        } else if (r < 0.36) {
          buildTallBuildingInto(g, cols, padAx - 14, padAz - 0.5, 11.5, 10.5, 16 + r2 * 12, ci);
          buildTallBuildingInto(g, cols, padAx + 2,  padAz - 0.5, 11.0, 10.0, 13 + r * 14, ci + 1);
          buildHouseWithYardInto(g, cols, homes, padAx + 16.5, padAz - 0.3, 0, ci + 2, 1, r2 > 0.4);
          buildTreeInto(g, cols, padAx - 21.5, padAz + 3.2, 1.58, props);
        } else if (r < 0.54) {
          addMeshBox(g, 40, 0.04, 10.5, plazaGrassMat, padAx, 0.15, padAz, false);
          buildTreeInto(g, cols, padAx - 14, padAz - 2.0, 1.92, props);
          buildFruitTreeInto(g, cols, padAx - 5,  padAz + 1.5, 1.24, ci, props);
          buildTreeInto(g, cols, padAx + 6,  padAz - 1.8, 2.05, props);
          buildFruitTreeInto(g, cols, padAx + 15, padAz + 1.2, 1.28, ci + 1, props);
          addMeshBox(g, 2.2, 0.48, 0.55, woodMat, padAx, 0.38, padAz + 2.8);
          addColTo(cols, padAx, padAz + 2.8, 2.2, 0.65);
          addMeshBox(g, 2.2, 0.48, 0.55, woodMat, padAx - 10, 0.38, padAz + 2.8);
          addColTo(cols, padAx - 10, padAz + 2.8, 2.2, 0.65);
        } else if (r < 0.72) {
          var pKind = r2 < 0.25 ? 'mercado' : r2 < 0.50 ? 'banco' : r2 < 0.75 ? 'armas' : 'roupas';
          buildPoiBuildingInto(g, cols, pois, pKind, padAx - 12, padAz - 1.0, 10.5, 8.2, 4.3, 0);
          buildPoiBuildingInto(g, cols, pois, 'garagem', padAx + 2, padAz - 0.5, 8.6, 10.2, 3.8, 0);
          buildHouseWithYardInto(g, cols, homes, padAx + 16.0, padAz - 0.3, 0, ci + 3, ci, r > 0.62);
          buildTreeInto(g, cols, padAx - 21, padAz - 4.0, 1.68, props);
        } else {
          buildHouseWithYardInto(g, cols, homes, padAx - 15.2, padAz - 0.3, 0, ci, 0, r2 > 0.42);
          buildHouseWithYardInto(g, cols, homes, padAx,        padAz - 0.3, 0, ci + 2, 1, r > 0.79);
          buildHouseWithYardInto(g, cols, homes, padAx + 15.2, padAz - 0.3, 0, ci + 5, 2, r2 < 0.58);
          buildTreeInto(g, cols, padAx - 22.0, padAz - 4.2, 1.72, props);
        }

        if (r2 < 0.24) {
          buildTallBuildingInto(g, cols, padAx - 12, padBz + 0.5, 11.2, 10.2, 14 + r * 14, ci + 2);
          buildCornerShopInto(g, cols, padAx + 4, padBz + 1.0, 10.4, 8.0, 4.0, Math.PI, ci + 1);
          buildTreeInto(g, cols, padAx + 18, padBz + 2.5, 1.85, props);
        } else if (r2 < 0.46) {
          buildCornerShopInto(g, cols, padAx - 12, padBz + 1.0, 11.0, 8.0, 4.0, Math.PI, ci);
          buildHouseWithYardInto(g, cols, homes, padAx + 5.5, padBz + 0.3, Math.PI, ci + 4, 2, true);
          buildTreeInto(g, cols, padAx + 18.5, padBz + 2.5, 1.76, props);
          buildFruitTreeInto(g, cols, padAx + 14.5, padBz - 2.4, 1.18, ci + 2, props);
        } else {
          buildHouseWithYardInto(g, cols, homes, padAx - 15.2, padBz + 0.3, Math.PI, ci + 1, 2, r > 0.35);
          buildHouseWithYardInto(g, cols, homes, padAx,        padBz + 0.3, Math.PI, ci + 4, 0, r2 > 0.65);
          buildHouseWithYardInto(g, cols, homes, padAx + 15.2, padBz + 0.3, Math.PI, ci + 6, 1, r < 0.60);
          buildTreeInto(g, cols, padAx - 22.0, padBz + 3.8, 1.66, props);
          buildTreeInto(g, cols, padAx + 22.0, padBz + 3.5, 1.78, props);
        }
      }

      scene.add(g);
      return {
        group: g, cols: cols, props: props, cx: cx, cz: cz,
        pumpPos: pumpPos, airPos: airPos, pois: pois, ramps: ramps, homes: homes,
        disposables: disposables,
        lA1: lA1, lA3: lA3, lB1: lB1, lB3: lB3,
      };
    }

    function rebuildChunkCaches() {
      activeChunks.length = 0;
      extraPumps.length = 0;
      extraAirs.length = 0;
      activeHomes.length = 0;
      activePools.length = 0;
      activeDoors.length = 0;
      activeInteriors.length = 0;
      for (var hi = 0; hi < homeHomes.length; hi++) activeHomes.push(homeHomes[hi]);
      for (var pi = 0; pi < homePools.length; pi++) activePools.push(homePools[pi]);
      for (var di = 0; di < homeDoors.length; di++) activeDoors.push(homeDoors[di]);
      for (var ii = 0; ii < homeInteriors.length; ii++) activeInteriors.push(homeInteriors[ii]);
      for (var k in chunks) {
        if (!Object.prototype.hasOwnProperty.call(chunks, k)) continue;
        var ch = chunks[k];
        activeChunks.push(ch);
        if (ch.pumpPos) extraPumps.push(ch.pumpPos);
        if (ch.airPos) extraAirs.push(ch.airPos);
        if (ch.homes) {
          for (var j = 0; j < ch.homes.length; j++) activeHomes.push(ch.homes[j]);
        }
      }
      syncPowerLineLinks();
    }

    function detachWireFromLamp(lamp, rec) {
      if (!lamp || !lamp.wires) return;
      for (var i = lamp.wires.length - 1; i >= 0; i--) {
        if (lamp.wires[i].rec === rec) lamp.wires.splice(i, 1);
      }
    }

    // Connect power lines across adjacent land chunks ONLY when BOTH endpoint poles are loaded!
    // Prevents any wire from ever dangling in mid-air or stretching over the beach.
    function syncPowerLineLinks() {
      for (var lk in powerLineLinks) {
        if (!Object.prototype.hasOwnProperty.call(powerLineLinks, lk)) continue;
        var entry = powerLineLinks[lk];
        var stillValid = chunks[entry.keyA] && chunks[entry.keyB] &&
          chunks[entry.keyA] === entry.chA && chunks[entry.keyB] === entry.chB;
        if (!stillValid) {
          scene.remove(entry.group);
          for (var wi = 0; wi < entry.recs.length; wi++) {
            var item = entry.recs[wi];
            detachWireFromLamp(item.a, item.rec);
            detachWireFromLamp(item.b, item.rec);
          }
          for (var di = 0; di < entry.disposables.length; di++) {
            entry.disposables[di].dispose();
          }
          delete powerLineLinks[lk];
        }
      }

      for (var ck in chunks) {
        if (!Object.prototype.hasOwnProperty.call(chunks, ck)) continue;
        var chA = chunks[ck];
        var nextCx = chA.cx + 1;
        if (!isLandChunk(nextCx, chA.cz)) continue;
        var keyB = nextCx + ',' + chA.cz;
        var chB = chunks[keyB];
        if (!chB || powerLineLinks[ck]) continue;

        var linkGroup = new THREE.Group();
        var linkDisposables = [];
        var linkRecs = [];
        if (chA.lA3 && chB.lA1) {
          var recA = addPowerLine(linkGroup, linkDisposables, chA.lA3.x, chA.lA3.z, chB.lA1.x, chB.lA1.z, 5.75, chA.lA3, chB.lA1);
          if (chA.lA3.broken) { recA.endADown = true; recA.dropA = 0.99; updateWireRec(recA, 1); }
          if (chB.lA1.broken) { recA.endBDown = true; recA.dropB = 0.99; updateWireRec(recA, 1); }
          linkRecs.push({ a: chA.lA3, b: chB.lA1, rec: recA });
        }
        if (chA.lB3 && chB.lB1) {
          var recB = addPowerLine(linkGroup, linkDisposables, chA.lB3.x, chA.lB3.z, chB.lB1.x, chB.lB1.z, 5.75, chA.lB3, chB.lB1);
          if (chA.lB3.broken) { recB.endADown = true; recB.dropA = 0.99; updateWireRec(recB, 1); }
          if (chB.lB1.broken) { recB.endBDown = true; recB.dropB = 0.99; updateWireRec(recB, 1); }
          linkRecs.push({ a: chA.lB3, b: chB.lB1, rec: recB });
        }
        if (linkRecs.length > 0) {
          scene.add(linkGroup);
          powerLineLinks[ck] = { keyA: ck, keyB: keyB, chA: chA, chB: chB, group: linkGroup, recs: linkRecs, disposables: linkDisposables };
        }
      }
    }

    var disposeQueue = [];
    function updateChunks(x, z, lite, instant, curSpeed) {
      var cx = Math.floor((x + 22) / CHUNK_SIZE);
      var cz = Math.floor((z + 30) / CHUNK_SIZE);
      wetMirrorMesh.position.x = x;
      wetMirrorMesh.position.z = z;
      skyMesh.position.x = x;
      skyMesh.position.z = z;

      if (cx !== lastCx || cz !== lastCz) {
        lastCx = cx;
        lastCz = cz;
        var rad = (lite || _wFast) ? 1 : 2;
        if (x > 130 && !_wFast) rad = Math.max(rad, 2); // Keep opposite island skyline visible across the bay on desktop!
        var radRemove = rad + 1; // 1-chunk hysteresis band prevents create/dispose thrashing at high speed
        var keep = {};
        chunkQueue.length = 0;
        for (var ix = cx - rad; ix <= cx + rad; ix++) {
          for (var iz = cz - rad; iz <= cz + rad; iz++) {
            if (!isLandChunk(ix, iz)) continue;
            var key = ix + ',' + iz;
            keep[key] = true;
            if (!chunks[key]) {
              chunkQueue.push({ ix: ix, iz: iz, key: key, dist: (ix - cx) * (ix - cx) + (iz - cz) * (iz - cz) });
            }
          }
        }
        // Always keep City 2 centerpiece chunk visible across the water when near the coast!
        if (!chunks['4,0'] && x > 10) {
          keep['4,0'] = true;
          chunkQueue.push({ ix: 4, iz: 0, key: '4,0', dist: 16 });
        } else if (x > 10) {
          keep['4,0'] = true;
        }
        chunkQueue.sort(function (a, b) { return a.dist - b.dist; });
        var removed = false;
        for (var ck in chunks) {
          if (!Object.prototype.hasOwnProperty.call(chunks, ck)) continue;
          if (!keep[ck]) {
            var old = chunks[ck];
            if (Math.abs(old.cx - cx) <= radRemove && Math.abs(old.cz - cz) <= radRemove) continue;
            scene.remove(old.group);
            if (old.disposables && old.disposables.length) disposeQueue.push(old.disposables);
            delete chunks[ck];
            removed = true;
          }
        }
        if (removed) rebuildChunkCaches();
      }

      // Build at most 1 chunk per frame (prefer nearest; avoid doubling with GPU disposals on the same frame)
      if (chunkQueue.length > 0) {
        var budget = instant ? chunkQueue.length : 1;
        for (var bi = 0; bi < budget && chunkQueue.length > 0; bi++) {
          var item = chunkQueue.shift();
          if (!chunks[item.key]) {
            chunks[item.key] = createChunk(item.ix, item.iz);
          }
        }
        rebuildChunkCaches();
      } else if (disposeQueue.length > 0 && Math.abs(curSpeed || 0) < 18) {
        // Dispose old GPU geometries/materials gradually on calm frames instead of during chunk-load spikes
        var dList = disposeQueue.shift();
        for (var di = 0; di < dList.length; di++) {
          try { dList[di].dispose(); } catch (_e) {}
        }
      }
    }

    // Boot immediately with central 3x3 neighborhood loaded
    updateChunks(0, 0, true, true);

    function damageProp(prop, impact) {
      if (!prop || !impact || prop.broken) return false;
      var spd = Math.abs(impact.speed || 0);
      if (spd < 2.8) return false;
      var fx = impact.fx, sound = impact.sound;
      var dx = prop.x - (impact.fromX != null ? impact.fromX : prop.x - (impact.dirX || 1));
      var dz = prop.z - (impact.fromZ != null ? impact.fromZ : prop.z - (impact.dirZ || 0));
      var d = Math.hypot(dx, dz) || 1;
      var nx = dx / d, nz = dz / d;

      if (prop.kind === 'lamp') {
        if (spd < 4.5) return false;
        prop.broken = true;
        prop.col.disabled = true;
        prop.fallDirX = nx;
        prop.fallDirZ = nz;
        prop.fallVel = Math.min(4.8, 1.6 + spd * 0.16);
        if (prop.bulb) prop.bulb.material = darkLampBulbMat;
        for (var wi = 0; wi < prop.wires.length; wi++) {
          var w = prop.wires[wi];
          w.rec.active = true;
          if (w.side === 'A') w.rec.endADown = true;
          else w.rec.endBDown = true;
        }
        if (fx && fx.spawnSparks) fx.spawnSparks(prop.x, 5.2, prop.z, 10, 1.2);
        if (fx && fx.spawnSparks) fx.spawnSparks(prop.x, 0.5, prop.z, 6, 0.9);
        if (fx && fx.emitDustBurst) fx.emitDustBurst(prop.x, 0.2, prop.z, 6);
        if (sound && sound.playCrash) sound.playCrash(Math.min(1.0, spd / 12));
        if (activePropHits.indexOf(prop) < 0) activePropHits.push(prop);
        return true;
      }

      if (prop.kind === 'tree') {
        prop.hp -= spd * 4.8;
        prop.shake = Math.min(1.0, 0.4 + spd / 12);
        prop.fallDirX = nx;
        prop.fallDirZ = nz;
        // Scatter leafy & fruit impact particles!
        if (fx && fx.spawnSmoke) {
          for (var li = 0; li < 4; li++) {
            fx.spawnSmoke(
              prop.x + (Math.random() - 0.5) * 1.8, 2.2 + Math.random() * 1.6, prop.z + (Math.random() - 0.5) * 1.8,
              (Math.random() - 0.5) * 2.5, -0.6 - Math.random() * 0.8, (Math.random() - 0.5) * 2.5,
              (prop.isFruit && li % 2 === 0) ? prop.fruitColor : 0x3f7a2c,
              0.22, 0.32, 0.92, 1.05
            );
          }
        }
        if (activePropHits.indexOf(prop) < 0) activePropHits.push(prop);
        if (prop.hp <= 0 || spd >= 11.0) {
          prop.broken = true;
          prop.col.disabled = true;
          prop.fallVel = Math.min(4.2, 1.2 + spd * 0.14);
          if (fx && fx.emitDustBurst) fx.emitDustBurst(prop.x, 0.25, prop.z, 8);
          if (sound && sound.playCrash) sound.playCrash(Math.min(1.0, spd / 14));
          return true;
        }
      }
      return false;
    }

    function updateWireRec(w, dt) {
      var changed = false;
      if (w.endADown && w.dropA < 1) {
        w.dropA = Math.min(1, w.dropA + dt * 1.65);
        changed = true;
      }
      if (w.endBDown && w.dropB < 1) {
        w.dropB = Math.min(1, w.dropB + dt * 1.65);
        changed = true;
      }
      if (!changed) return false;
      var p1 = w.geo1.attributes.position.array;
      var p2 = w.geo2.attributes.position.array;
      for (var i = 0; i <= w.segs; i++) {
        var t = i / w.segs;
        var dropAmt = w.dropA * (1 - t) + w.dropB * t;
        var y1 = w.base1[i] * (1 - dropAmt) + 0.16 * dropAmt;
        var y2 = w.base2[i] * (1 - dropAmt) + 0.14 * dropAmt;
        p1[i * 3 + 1] = Math.max(0.14, y1);
        p2[i * 3 + 1] = Math.max(0.12, y2);
      }
      w.geo1.attributes.position.needsUpdate = true;
      w.geo2.attributes.position.needsUpdate = true;
      return (w.endADown && w.dropA < 1) || (w.endBDown && w.dropB < 1);
    }

    var _propAxis = new THREE.Vector3();
    function updateProps(dt, fx, sound) {
      for (var i = activePropHits.length - 1; i >= 0; i--) {
        var p = activePropHits[i];
        var keep = false;
        if (p.kind === 'lamp' && p.broken) {
          var targetAng = Math.PI / 2 - 0.06;
          if (p.fallAngle < targetAng || Math.abs(p.fallVel) > 0.05) {
            p.fallVel += 9.8 * dt;
            p.fallAngle += p.fallVel * dt;
            if (p.fallAngle >= targetAng) {
              p.fallAngle = targetAng;
              if (!p.bounced) {
                p.bounced = true;
                p.fallVel = -p.fallVel * 0.24;
                if (fx && fx.emitDustBurst) fx.emitDustBurst(p.x + p.fallDirX * 5.0, 0.18, p.z + p.fallDirZ * 5.0, 5);
                if (sound && sound.playBump) sound.playBump(0.65);
              } else {
                p.fallVel = 0;
              }
            }
            _propAxis.set(p.fallDirZ, 0, -p.fallDirX).normalize();
            p.g.setRotationFromAxisAngle(_propAxis, p.fallAngle);
            keep = true;
          }
          for (var wi = 0; wi < p.wires.length; wi++) {
            if (updateWireRec(p.wires[wi].rec, dt)) keep = true;
          }
        } else if (p.kind === 'tree') {
          if (p.broken) {
            var tAng = Math.PI / 2 - 0.18;
            if (p.fallAngle < tAng || Math.abs(p.fallVel) > 0.05) {
              p.fallVel += 8.2 * dt;
              p.fallAngle += p.fallVel * dt;
              if (p.fallAngle >= tAng) {
                p.fallAngle = tAng;
                if (!p.bounced) {
                  p.bounced = true;
                  p.fallVel = -p.fallVel * 0.18;
                  if (fx && fx.emitDustBurst) fx.emitDustBurst(p.x + p.fallDirX * 3.2, 0.2, p.z + p.fallDirZ * 3.2, 7);
                } else {
                  p.fallVel = 0;
                }
              }
              _propAxis.set(p.fallDirZ, 0, -p.fallDirX).normalize();
              p.g.setRotationFromAxisAngle(_propAxis, p.fallAngle);
              keep = true;
            }
          } else if (p.shake > 0.01) {
            p.shake = Math.max(0, p.shake - dt * 1.45);
            p.shakePhase += dt * 26;
            var tilt = Math.sin(p.shakePhase) * p.shake * 0.16;
            _propAxis.set(p.fallDirZ, 0, -p.fallDirX).normalize();
            p.g.setRotationFromAxisAngle(_propAxis, tilt);
            keep = true;
          } else {
            p.g.rotation.set(0, 0, 0);
          }
        }
        if (!keep) activePropHits.splice(i, 1);
      }
    }

    var _colPos = { x: 0, z: 0 };
    var _colState = { hit: false, brokeProp: false };
    var _colRes = { x: 0, z: 0, hit: false, brokeProp: false };

    function collideList(arr, rx, rz, r, state, impact, actorY) {
      for (var i = 0; i < arr.length; i++) {
        var c = arr[i];
        if (c.disabled) continue;
        // Let jumping character pass OVER low walls, fences, benches, and roofs!
        if (typeof actorY === 'number' && actorY >= c.topY - 0.16) continue;
        var cx = Math.max(c.x - c.hw, Math.min(c.x + c.hw, rx));
        var cz = Math.max(c.z - c.hd, Math.min(c.z + c.hd, rz));
        var dx = rx - cx, dz = rz - cz;
        var d2 = dx * dx + dz * dz;
        if (d2 < r * r) {
          if (c.prop && impact) {
            var broke = damageProp(c.prop, impact);
            if (broke) {
              state.brokeProp = true;
              continue; // Snapped pole / fallen tree — let car blast smoothly through!
            }
          }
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
      _colPos.x = rx;
      _colPos.z = rz;
      return _colPos;
    }

    function collide(x, z, r, impact, actorY) {
      var st = _colState;
      st.hit = false;
      st.brokeProp = false;
      var p = collideList(staticColliders, x, z, r, st, impact, actorY);
      var rx = p.x, rz = p.z;

      for (var k = 0; k < activeChunks.length; k++) {
        var ch = activeChunks[k];
        var ox = ch.cx * CHUNK_SIZE + 10;
        var oz = ch.cz * CHUNK_SIZE + 2;
        if (Math.abs(rx - ox) > 36 || Math.abs(rz - oz) > 36) continue;
        p = collideList(ch.cols, rx, rz, r, st, impact, actorY);
        rx = p.x; rz = p.z;
      }

      // Coastal Bridge solid side guardrails when driving across the strait!
      if (rx > BRIDGE_X1 + 0.5 && rx < BRIDGE_X2 - 0.5 && Math.abs(rz - BRIDGE_Z) <= 7.4) {
        var maxLat = 6.2 - r * 0.5;
        if (rz < BRIDGE_Z - maxLat) { rz = BRIDGE_Z - maxLat; st.hit = true; }
        else if (rz > BRIDGE_Z + maxLat) { rz = BRIDGE_Z + maxLat; st.hit = true; }
      } else if (!isOnIslandLand(rx, rz)) {
        // Open ocean! Allow swimming/exploring freely far into the sea (huge plane edge ±440m)
        if (rx < -420) { rx = -420; st.hit = true; }
        if (rx > 620) { rx = 620; st.hit = true; }
        if (rz < -440) { rz = -440; st.hit = true; }
        if (rz > 440) { rz = 440; st.hit = true; }
      }

      var res = _colRes;
      res.x = rx; res.z = rz; res.hit = st.hit; res.brokeProp = st.brokeProp;
      return res;
    }

    function groundY(x, z) {
      // Coastal Bridge elevated deck
      if (x >= BRIDGE_X1 && x <= BRIDGE_X2 && Math.abs(z - BRIDGE_Z) <= 7.0) {
        return bridgeDeckY(x);
      }
      // Flush inside Oficina concrete bay
      if (Math.abs(x) < 7.6 && z > -20.3 && z < -7.7) return 0.16;
      // City 1 & City 2 land grid
      if (isOnIslandLand(x, z)) {
        var xm = (((x + 22) % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
        var dx = Math.min(xm, CHUNK_SIZE - xm);
        var zm = (((z - 2) % 32) + 32) % 32;
        var dz = Math.min(zm, 32 - zm);
        if (dx >= 7.0 && dz >= 7.0) return 0.14;
        return 0;
      }
      // Golden sandy beaches sloping gently into shallow turquoise surf, then deep ocean!
      var ds = nearestShoreDist(x, z);
      if (ds <= BEACH_W) return -0.24 * (ds / BEACH_W);
      return -0.24 - Math.min(4.0, (ds - BEACH_W) * 0.14);
    }

    // Returns top surface height if walking/landing on top of any wall, fence, bench, pump, or roof!
    function getSupportY(x, z, r, curY) {
      var best = -999;
      var pad = (r || 0.35) * 0.52;
      function check(arr) {
        for (var i = 0; i < arr.length; i++) {
          var c = arr[i];
          if (c.disabled || c.prop) continue;
          if (curY < c.topY - 0.55) continue;
          if (Math.abs(x - c.x) <= c.hw + pad && Math.abs(z - c.z) <= c.hd + pad) {
            if (c.topY > best) best = c.topY;
          }
        }
      }
      check(staticColliders);
      for (var k = 0; k < activeChunks.length; k++) {
        var ch = activeChunks[k];
        var ox = ch.cx * CHUNK_SIZE + 10;
        var oz = ch.cz * CHUNK_SIZE + 2;
        if (Math.abs(x - ox) > 36 || Math.abs(z - oz) > 36) continue;
        check(ch.cols);
      }
      return best;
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

    function nearAnyStation(x, z) {
      if (Math.hypot(x - zones.pump.x, z - zones.pump.z) < 9.5 || Math.hypot(x - zones.air.x, z - zones.air.z) < 6.0) return true;
      for (var i = 0; i < extraPumps.length; i++) {
        if (Math.hypot(x - extraPumps[i].x, z - extraPumps[i].z) < 9.5) return true;
      }
      for (var j = 0; j < extraAirs.length; j++) {
        if (Math.hypot(x - extraAirs[j].x, z - extraAirs[j].z) < 6.0) return true;
      }
      return false;
    }

    function getGasStations() {
      var list = [{ id: 'home', x: zones.pump.x, z: zones.pump.z + 1.9, airX: zones.air.x, airZ: zones.air.z }];
      for (var i = 0; i < extraPumps.length; i++) {
        var ep = extraPumps[i];
        var ea = extraAirs[i] || { x: ep.x + 6.9, z: ep.z - 4.8 };
        list.push({ id: ep.x + ',' + ep.z, x: ep.x, z: ep.z + 1.9, airX: ea.x, airZ: ea.z });
      }
      return list;
    }

    function getPOIs() {
      var list = homePois.slice();
      for (var k = 0; k < activeChunks.length; k++) {
        var ch = activeChunks[k];
        if (ch.pois) {
          for (var i = 0; i < ch.pois.length; i++) list.push(ch.pois[i]);
        }
      }
      return list;
    }

    function findNearPOI(x, z, maxR) {
      var list = getPOIs();
      var best = null, bestD = maxR || 5.2;
      for (var i = 0; i < list.length; i++) {
        var p = list[i];
        if (p.kind === 'oficina' || p.kind === 'posto') continue;
        var d = Math.hypot(x - p.x, z - p.z);
        if (d < Math.min(bestD, p.r || 5.0)) { bestD = d; best = p; }
      }
      return best;
    }

    var _rampRes = { y: 0, slope: 0, dirX: 0, dirZ: 0, edge: false };
    var _rampWallRes = { x: 0, z: 0, hit: false };

    function getRampAt(x, z) {
      for (var li = -1; li < activeChunks.length; li++) {
        var arr = li < 0 ? staticRamps : activeChunks[li].ramps;
        if (!arr || !arr.length) continue;
        for (var i = 0; i < arr.length; i++) {
          var r = arr[i];
          var dx = x - r.x, dz = z - r.z;
          var along = dx * r.dirX + dz * r.dirZ;
          var lat = Math.abs(-dx * r.dirZ + dz * r.dirX);
          if (lat <= r.width / 2 + 0.18 && along >= -r.length / 2 - 0.1 && along <= r.length / 2 + 0.15) {
            var u = Math.max(0, Math.min(1, (along + r.length / 2) / r.length));
            _rampRes.y = u * r.height;
            _rampRes.slope = r.slope;
            _rampRes.dirX = r.dirX;
            _rampRes.dirZ = r.dirZ;
            _rampRes.edge = u > 0.88;
            return _rampRes;
          }
        }
      }
      return null;
    }

    // Solid OBB back-wall & side-wall collision against every stunt ramp so vehicles
    // bounce off the rear/sides instead of snapping/teleporting up onto the ramp deck!
    function resolveRampWall(oldX, oldZ, curY, nx, nz, rad) {
      var rx = nx, rz = nz, hit = false;
      for (var li = -1; li < activeChunks.length; li++) {
        var arr = li < 0 ? staticRamps : activeChunks[li].ramps;
        if (!arr || !arr.length) continue;
        for (var i = 0; i < arr.length; i++) {
          var r = arr[i];
          var halfL = r.length / 2;
          var halfW = r.width / 2;
          var dx = rx - r.x, dz = rz - r.z;
          var along = dx * r.dirX + dz * r.dirZ;
          var lat = -dx * r.dirZ + dz * r.dirX;
          if (along <= -halfL - 0.08 || along >= halfL + rad || Math.abs(lat) >= halfW + rad) continue;

          var u = Math.max(0, Math.min(1, (along + halfL) / r.length));
          var rampTop = groundY(rx, rz) + u * r.height;
          // Already driving cleanly up/on top of the ramp? Let vehicle pass smoothly!
          if (curY >= rampTop - 0.52) continue;

          // Entering gently from the LOW entry lip? Allow climbing!
          var odx = oldX - r.x, odz = oldZ - r.z;
          var oldAlong = odx * r.dirX + odz * r.dirZ;
          var oldLat = -odx * r.dirZ + odz * r.dirX;
          if (oldAlong <= -halfL + 0.55 && u < 0.36 && Math.abs(oldLat) < halfW + 0.25) continue;

          // Otherwise hitting the tall vertical BACK wall or tall SIDE wall — push out!
          hit = true;
          if (oldAlong >= halfL - 0.1) {
            along = halfL + rad;
          } else if (Math.abs(oldLat) >= halfW - 0.1) {
            lat = (oldLat >= 0 ? 1 : -1) * (halfW + rad);
          } else {
            var pBack = (halfL + rad) - along;
            var pSide = (halfW + rad) - Math.abs(lat);
            if (pBack <= pSide) along = halfL + rad;
            else lat = (lat >= 0 ? 1 : -1) * (halfW + rad);
          }
          rx = r.x + along * r.dirX - lat * r.dirZ;
          rz = r.z + along * r.dirZ + lat * r.dirX;
        }
      }
      _rampWallRes.x = rx;
      _rampWallRes.z = rz;
      _rampWallRes.hit = hit;
      return _rampWallRes;
    }

    function updateBirds(dt, fx, fz) {
      var vis = nightFactor < 0.72 && rainTarget < 0.6;
      for (var i = 0; i < birds.length; i++) {
        var b = birds[i];
        b.g.visible = vis;
        if (!vis) continue;
        b.phase += dt * 7.2;
        b.ox += -Math.sin(b.dir) * b.speed * dt;
        b.oz += -Math.cos(b.dir) * b.speed * dt;
        var dx = b.ox - fx, dz = b.oz - fz;
        if (dx > 75) b.ox -= 150; else if (dx < -75) b.ox += 150;
        if (dz > 75) b.oz -= 150; else if (dz < -75) b.oz += 150;
        var flap = Math.sin(b.phase) * 0.58;
        b.wl.rotation.z = flap;
        b.wr.rotation.z = -flap;
        b.g.position.set(b.ox, b.y + Math.sin(b.phase * 0.25) * 0.65, b.oz);
        b.g.rotation.y = b.dir;
      }
    }

    function updatePlanes(dt, fx, fz) {
      for (var i = 0; i < planes.length; i++) {
        var pl = planes[i];
        pl.phase += dt * 4.5;
        pl.ox += -Math.sin(pl.dir) * pl.speed * dt;
        pl.oz += -Math.cos(pl.dir) * pl.speed * dt;
        var dx = pl.ox - fx, dz = pl.oz - fz;
        if (dx > 270) pl.ox -= 540; else if (dx < -270) pl.ox += 540;
        if (dz > 270) pl.oz -= 540; else if (dz < -270) pl.oz += 540;
        pl.g.position.set(pl.ox, pl.y + Math.sin(pl.phase * 0.14) * 0.7, pl.oz);
        pl.g.rotation.y = pl.dir;
        pl.g.rotation.z = Math.sin(pl.phase * 0.12) * 0.025;
        // Authentic aviation strobe pulse!
        var blink = (pl.phase % 6.28) < 0.42;
        pl.strobe.visible = blink;
        if (blink) pl.strobeMat.color.setHex(0xffffff);
      }
    }

    // Smooth color interpolation keyframes over 24 hours (Morning -> Noon -> GTA Sunset -> Dusk -> Night)
    var _cZ = new THREE.Color(), _cM = new THREE.Color(), _cH = new THREE.Color(), _cF = new THREE.Color();
    var _cSun = new THREE.Color(), _cHemiT = new THREE.Color(), _cHemiB = new THREE.Color();
    var _cTmp = new THREE.Color();
    var _cRainZ = new THREE.Color(0x28323e), _cRainM = new THREE.Color(0x46525e), _cRainH = new THREE.Color(0x6c7580);
    var _cStormZ = new THREE.Color(0x131922), _cStormM = new THREE.Color(0x222c38), _cStormH = new THREE.Color(0x3a434e);
    var _cFlash = new THREE.Color(0xddeaff);
    var skyKeys = [
      { h: 0.0,  z: 0x050a1e, m: 0x0e1b38, ho: 0x1a294a, f: 0x0e1729, s: 0x8eb5eb, si: 0.72, ht: 0x2f4570, hb: 0x101218, hi: 0.44 },
      { h: 5.0,  z: 0x0c1636, m: 0x2a3154, ho: 0x6b4346, f: 0x332830, s: 0xa6b7e0, si: 0.76, ht: 0x4f5a7a, hb: 0x17161c, hi: 0.48 },
      { h: 6.5,  z: 0x1e4480, m: 0xb06c56, ho: 0xf59a54, f: 0xa87654, s: 0xffc87e, si: 1.90, ht: 0xe3a270, hb: 0x362a20, hi: 0.76 },
      { h: 8.5,  z: 0x1c5db5, m: 0x5d9ce0, ho: 0xcbe4f7, f: 0xb6cde0, s: 0xfff5dc, si: 2.50, ht: 0xb8dcfa, hb: 0x4f453b, hi: 0.94 },
      { h: 12.5, z: 0x1453b8, m: 0x4e94e3, ho: 0xbde0fa, f: 0xadcae6, s: 0xffffff, si: 2.70, ht: 0xc6e4ff, hb: 0x574d42, hi: 0.98 },
      { h: 16.5, z: 0x214c91, m: 0x7e88a6, ho: 0xf2bf88, f: 0xc8a07a, s: 0xffdfa2, si: 2.35, ht: 0xe2bc92, hb: 0x423428, hi: 0.84 },
      { h: 18.0, z: 0x28264f, m: 0xbd5330, ho: 0xeb7426, f: 0x85492b, s: 0xffa644, si: 2.50, ht: 0xe68b4e, hb: 0x30231c, hi: 0.76 },
      { h: 19.3, z: 0x121638, m: 0x633042, ho: 0x9e452e, f: 0x40242d, s: 0xd4785a, si: 1.05, ht: 0x69475c, hb: 0x1a1418, hi: 0.52 },
      { h: 20.5, z: 0x060c22, m: 0x122040, ho: 0x1f2e50, f: 0x101a2e, s: 0x8eb5eb, si: 0.74, ht: 0x2f4570, hb: 0x101218, hi: 0.44 },
      { h: 24.0, z: 0x050a1e, m: 0x0e1b38, ho: 0x1a294a, f: 0x0e1729, s: 0x8eb5eb, si: 0.72, ht: 0x2f4570, hb: 0x101218, hi: 0.44 },
    ];

    function applyWeatherState(st) {
      weatherState = (st === 'rain' || st === 'storm') ? st : 'clear';
      if (weatherState === 'clear') { rainTarget = 0; stormTarget = 0; }
      else if (weatherState === 'rain') { rainTarget = 0.68; stormTarget = 0; }
      else { rainTarget = 1.0; stormTarget = 1.0; }
    }

    function updateEnvironment(dt, fx, fz, sound, curSpeed) {
      // Advance 24 in-game hours every 1 real hour (3600s) naturally!
      timeHours = (timeHours + dt * HOURS_PER_SEC) % 24;
      windTime += dt;

      // 100% Automatic & Random Weather Cycle: clear -> rain -> storm (with wind & lightning!)
      autoWeatherTimer -= dt;
      if (autoWeatherTimer <= 0) {
        autoWeatherTimer = 80 + Math.random() * 110;
        var roll = Math.random();
        if (weatherState === 'clear') {
          applyWeatherState(roll < 0.45 ? 'clear' : roll < 0.80 ? 'rain' : 'storm');
        } else if (weatherState === 'rain') {
          applyWeatherState(roll < 0.45 ? 'clear' : roll < 0.75 ? 'storm' : 'rain');
        } else {
          applyWeatherState(roll < 0.40 ? 'clear' : roll < 0.85 ? 'rain' : 'storm');
        }
      }

      wetness += (rainTarget - wetness) * Math.min(1, dt * (rainTarget > wetness ? 0.22 : 0.08));
      storminess += (stormTarget - storminess) * Math.min(1, dt * (stormTarget > storminess ? 0.20 : 0.10));

      // Dynamic wind gusts (gentle breeze on clear days, heavy slanted gusts during storms!)
      var gust = 0.55 + 0.45 * Math.sin(windTime * 0.62) * Math.cos(windTime * 0.29);
      windStrength = 0.10 + wetness * 0.24 + storminess * (0.65 + gust * 0.45);
      windX = (0.85 + Math.sin(windTime * 0.23) * 0.35) * windStrength;
      windZ = (0.28 + Math.cos(windTime * 0.17) * 0.35) * windStrength;

      // Occasional distant lightning & thunder during storms
      if (storminess > 0.35) {
        lightningTimer -= dt;
        if (lightningTimer <= 0) {
          lightningTimer = 9 + Math.random() * 14;
          lightningFlash = 0.85 + Math.random() * 0.35;
          thunderDelay = 0.22 + Math.random() * 0.55;
          thunderStrength = 0.65 + Math.random() * 0.45;
        }
      }
      if (lightningFlash > 0) lightningFlash = Math.max(0, lightningFlash - dt * 3.8);
      if (thunderDelay >= 0) {
        thunderDelay -= dt;
        if (thunderDelay < 0 && sound && sound.playThunder) sound.playThunder(thunderStrength);
      }

      // Blend sky palette
      var k0 = skyKeys[0], k1 = skyKeys[1];
      for (var i = 0; i < skyKeys.length - 1; i++) {
        if (timeHours >= skyKeys[i].h && timeHours <= skyKeys[i + 1].h) {
          k0 = skyKeys[i]; k1 = skyKeys[i + 1]; break;
        }
      }
      var t = k1.h > k0.h ? (timeHours - k0.h) / (k1.h - k0.h) : 0;
      _cZ.setHex(k0.z).lerp(_cTmp.setHex(k1.z), t);
      _cM.setHex(k0.m).lerp(_cTmp.setHex(k1.m), t);
      _cH.setHex(k0.ho).lerp(_cTmp.setHex(k1.ho), t);
      _cF.setHex(k0.f).lerp(_cTmp.setHex(k1.f), t);
      _cSun.setHex(k0.s).lerp(_cTmp.setHex(k1.s), t);
      _cHemiT.setHex(k0.ht).lerp(_cTmp.setHex(k1.ht), t);
      _cHemiB.setHex(k0.hb).lerp(_cTmp.setHex(k1.hb), t);

      var rainMood = wetness * 0.62;
      _cZ.lerp(_cRainZ, rainMood);
      _cM.lerp(_cRainM, rainMood);
      _cH.lerp(_cRainH, rainMood);
      _cF.lerp(_cRainH, rainMood * 0.78);

      // Storm clouds deepen and darken the sky noticeably
      var stMood = storminess * 0.74;
      _cZ.lerp(_cStormZ, stMood);
      _cM.lerp(_cStormM, stMood);
      _cH.lerp(_cStormH, stMood);
      _cF.lerp(_cStormH, stMood * 0.85);

      // Brief blue-white lightning flash across storm sky & fog
      if (lightningFlash > 0.01) {
        var lf = Math.min(0.68, lightningFlash * 0.68);
        _cZ.lerp(_cFlash, lf * 0.55);
        _cM.lerp(_cFlash, lf * 0.75);
        _cH.lerp(_cFlash, lf);
        _cF.lerp(_cFlash, lf * 0.45);
      }

      // Compute Sun & Moon orbital paths across 24h!
      var sunAng = ((timeHours - 6) / 12) * Math.PI; // 06:00 rise (0), 12:00 zenith (PI/2), 18:00 set (PI)
      var sinS = Math.sin(sunAng), cosS = Math.cos(sunAng);
      activeSunDir.set(cosS, Math.max(-0.25, sinS), -0.45).normalize();
      var sunVis = Math.max(0, Math.min(1, (sinS + 0.08) / 0.28));

      var moonAng = sunAng + Math.PI;
      var sinM = Math.sin(moonAng), cosM = Math.cos(moonAng);
      activeMoonDir.set(cosM, Math.max(0.05, sinM), 0.42).normalize();
      var moonVis = Math.max(0, Math.min(1, (sinM + 0.02) / 0.25));
      nightFactor = Math.max(0, Math.min(1, 1 - (sinS + 0.14) / 0.36));

      skyMat.uniforms.uZenith.value.copy(_cZ);
      skyMat.uniforms.uMidSky.value.copy(_cM);
      skyMat.uniforms.uHorizon.value.copy(_cH);
      skyMat.uniforms.uSunDir.value.copy(activeSunDir);
      skyMat.uniforms.uMoonDir.value.copy(activeMoonDir);
      skyMat.uniforms.uSunVis.value = sunVis;
      skyMat.uniforms.uMoonVis.value = moonVis;
      skyMat.uniforms.uRain.value = wetness;
      skyMat.uniforms.uTime.value = windTime;

      // Position cratered moon mesh & stars cleanly on sky dome
      moonMesh.visible = moonVis > 0.02 && wetness < 0.85;
      moonMesh.position.set(activeMoonDir.x * 245, activeMoonDir.y * 245, activeMoonDir.z * 245);
      moonMesh.lookAt(fx, 0, fz);
      moonMesh.material.opacity = moonVis * (1 - wetness * 0.78);
      starMat.opacity = nightFactor * (1 - wetness * 0.90) * 0.88;
      starPoints.visible = starMat.opacity > 0.02;

      // Update directional Sun / Moon light + hemisphere + fog (+ texel-snapped shadow target!)
      var dirSource = sinS > -0.05 ? activeSunDir : activeMoonDir;
      sun.color.copy(_cSun);
      sun.intensity = (k0.si + (k1.si - k0.si) * t) * (1 - wetness * 0.38 - storminess * 0.30) + lightningFlash * 2.2;
      var snapFx = Math.round(fx / shadowTexelSize) * shadowTexelSize;
      var snapFz = Math.round(fz / shadowTexelSize) * shadowTexelSize;
      sun.target.position.set(snapFx, 0, snapFz);
      sun.position.set(snapFx + dirSource.x * 65, Math.max(18, dirSource.y * 65), snapFz + dirSource.z * 65);
      sun.target.updateMatrixWorld();
      hemi.color.copy(_cHemiT);
      hemi.groundColor.copy(_cHemiB);
      hemi.intensity = (k0.hi + (k1.hi - k0.hi) * t) * (1 - wetness * 0.16 - storminess * 0.16) + lightningFlash * 0.9;
      scene.fog.color.copy(_cF);
      scene.fog.density = (_wMobile ? 0.0068 : 0.0056) + nightFactor * 0.0024 + wetness * 0.0030 + storminess * 0.0044;

      // Refresh HDR PMREM environment reflections only when calm and weather/hour shifts meaningfully
      refreshHdrEnv(false, curSpeed);

      // Brighten warm streetlamp bulbs, neon signs, windows & workshop glow at dusk/night or heavy storms!
      var lampBoost = Math.max(nightFactor, storminess * 0.65);
      winMat.emissiveIntensity = 0.16 + lampBoost * 2.15;
      winGlassArchMat.emissiveIntensity = 0.12 + lampBoost * 1.85;
      lampBulbMat.color.setHex(lampBoost > 0.25 ? 0xffefc0 : 0xe5dfd0);
      lampBulbMat.emissiveIntensity = 0.35 + lampBoost * 3.15;
      bulbMat.emissiveIntensity = 1.6 + lampBoost * 1.65;
      var signEm = 0.42 + lampBoost * 1.45;
      shopSignMat.emissiveIntensity = signEm;
      signMatCache.mercado.emissiveIntensity = signEm;
      signMatCache.banco.emissiveIntensity = signEm + 0.08;
      signMatCache.roupas.emissiveIntensity = signEm + 0.16;
      signMatCache.garagem.emissiveIntensity = signEm;
      signMatCache.armas.emissiveIntensity = signEm + 0.25;
      signMatCache.posto.emissiveIntensity = signEm + 0.12;
      shopLight1.intensity = 12 + lampBoost * 28;
      shopLight2.intensity = 7 + lampBoost * 17;
      postoLight.intensity = 12 + lampBoost * 25;

      // Wet mirrored asphalt surface properties
      asphaltMat.roughness = 1.0 - wetness * 0.78; // 1.0 dry -> 0.22 mirror-slick wet!
      asphaltMat.metalness = 0.05 + wetness * 0.36;
      asphaltMat.envMapIntensity = (_wFast ? 0.82 : 1.15) + wetness * 1.85;
      var dryTint = 1.0 - wetness * 0.28;
      asphaltMat.color.setRGB(dryTint * 0.96, dryTint * 0.98, dryTint * 1.04);

      wetMirrorMesh.visible = wetness > 0.015;
      if (wetMirrorMesh.visible) {
        wetMirrorMat.uniforms.uWet.value = wetness;
        wetMirrorMat.uniforms.uTime.value += dt;
        wetMirrorMat.uniforms.uSkyZenith.value.copy(_cZ);
        wetMirrorMat.uniforms.uSkyHorizon.value.copy(_cH);
        wetMirrorMat.uniforms.uSunDir.value.copy(activeSunDir);
        wetMirrorMat.uniforms.uMoonDir.value.copy(activeMoonDir);
        wetMirrorMat.uniforms.uSunVis.value = sunVis;
        wetMirrorMat.uniforms.uMoonVis.value = moonVis;
        wetMirrorMat.uniforms.uNight.value = nightFactor;
      }

      // Update animated coastal ocean shader with live sky/sun/moon/storm state
      oceanMat.uniforms.uTime.value += dt;
      oceanMat.uniforms.uSunDir.value.copy(activeSunDir);
      oceanMat.uniforms.uMoonDir.value.copy(activeMoonDir);
      oceanMat.uniforms.uSkyHorizon.value.copy(_cH);
      oceanMat.uniforms.uSkyZenith.value.copy(_cZ);
      oceanMat.uniforms.uSunVis.value = sunVis;
      oceanMat.uniforms.uMoonVis.value = moonVis;
      oceanMat.uniforms.uNight.value = nightFactor;
      oceanMat.uniforms.uStorm.value = storminess;

      // Animate falling rain / wind-slanted storm streaks around player
      rainLines.visible = wetness > 0.04;
      rainMat.opacity = Math.min(0.56, wetness * 0.40 + storminess * 0.20);
      if (rainLines.visible) {
        var rAttr = rainGeo.attributes.position;
        var arr = rAttr.array;
        var fallSpd = 21 + storminess * 9;
        var driftX = windX * 14.0;
        var driftZ = windZ * 10.0;
        var slantX = windX * 0.58;
        var slantZ = windZ * 0.42;
        var dropLen = 0.92 + storminess * 0.45;
        for (var rj = 0; rj < RAIN_COUNT; rj++) {
          var sIdx = rj * 3;
          rainSeeds[sIdx + 1] -= fallSpd * dt;
          rainSeeds[sIdx] += driftX * dt;
          rainSeeds[sIdx + 2] += driftZ * dt;
          if (rainSeeds[sIdx + 1] < 0 || Math.abs(rainSeeds[sIdx]) > 24 || Math.abs(rainSeeds[sIdx + 2]) > 24) {
            rainSeeds[sIdx + 1] = 16 + Math.random() * 6;
            rainSeeds[sIdx] = (Math.random() - 0.5) * 44;
            rainSeeds[sIdx + 2] = (Math.random() - 0.5) * 44;
          }
          var px = fx + rainSeeds[sIdx];
          var py = rainSeeds[sIdx + 1];
          var pz = fz + rainSeeds[sIdx + 2];
          var o = rj * 6;
          arr[o] = px; arr[o + 1] = py; arr[o + 2] = pz;
          arr[o + 3] = px + slantX; arr[o + 4] = py - dropLen; arr[o + 5] = pz + slantZ;
        }
        rAttr.needsUpdate = true;
      }

      if (sound && sound.updateRain) sound.updateRain(Math.min(1, wetness * 0.85 + storminess * 0.25));
      if (sound && sound.updateWind) sound.updateWind(Math.min(1, windStrength * 0.82));
    }

    function getTimeString() {
      var h = Math.floor(timeHours) % 24;
      var m = Math.floor((timeHours - Math.floor(timeHours)) * 60);
      return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
    }

    return {
      CHUNK_SIZE: CHUNK_SIZE,
      zones: zones,
      sun: sun,
      isOnRoad: isOnRoad,
      updateChunks: updateChunks,
      updateBirds: updateBirds,
      updatePlanes: updatePlanes,
      updateEnvironment: updateEnvironment,
      preRender: preRender,
      isRaining: function () { return weatherState !== 'clear'; },
      getWeatherState: function () { return weatherState; },
      setWeatherState: function (st, snap) {
        applyWeatherState(st);
        if (snap) { wetness = rainTarget; storminess = stormTarget; }
        autoWeatherTimer = 80 + Math.random() * 110;
      },
      getWind: function () { return { x: windX, z: windZ, strength: windStrength }; },
      getWetness: function () { return wetness; },
      getNightFactor: function () { return nightFactor; },
      getTimeString: getTimeString,
      getTimeHours: function () { return timeHours; },
      setTimeHours: function (h) { timeHours = ((Number(h) || 0) % 24 + 24) % 24; },
      advanceTime: function (h) { timeHours = (timeHours + (h || 2)) % 24; },
      collide: collide,
      updateProps: updateProps,
      groundY: groundY,
      getSupportY: getSupportY,
      getRampAt: getRampAt,
      resolveRampWall: resolveRampWall,
      nearAnyPump: nearAnyPump,
      nearAnyAir: nearAnyAir,
      nearAnyStation: nearAnyStation,
      getGasStations: getGasStations,
      getPOIs: getPOIs,
      getHomes: function () { return activeHomes; },
      getPools: function () { return activePools; },
      getDoors: function () { return activeDoors; },
      getConvenienceStore: function () { return convenienceStoreInfo; },
      WATER_Y: -0.22,
      isInOcean: function (px, pz) {
        if (isOnIslandLand(px, pz)) return null;
        if (px >= BRIDGE_X1 && px <= BRIDGE_X2 && Math.abs(pz - BRIDGE_Z) <= 7.0) return null;
        var gy = groundY(px, pz);
        var depth = -0.22 - gy;
        if (depth <= 0.03) return null;
        return { waterY: -0.22, depth: depth, groundY: gy };
      },
      findInteriorAt: function (px, pz) {
        for (var i = 0; i < activeInteriors.length; i++) {
          var rm = activeInteriors[i];
          var dx = px - rm.cx, dz = pz - rm.cz;
          var lx = dx * rm.cosR - dz * rm.sinR;
          var lz = dx * rm.sinR + dz * rm.cosR;
          if (Math.abs(lx) < rm.hw && Math.abs(lz) < rm.hd) return rm;
        }
        return null;
      },
      shootProp: function (ox, oz, rx, rz, maxDist, fx, sound) {
        var bestT = maxDist || 34;
        var bestHit = null;
        function checkCols(arr) {
          for (var i = 0; i < arr.length; i++) {
            var c = arr[i];
            if (c.disabled) continue;
            var dx = c.x - ox, dz = c.z - oz;
            var proj = dx * rx + dz * rz;
            if (proj < 0.3 || proj > bestT) continue;
            var perp = Math.abs(dx * rz - dz * rx);
            var hitR = c.prop ? (c.prop.kind === 'tree' ? 0.72 : 0.42) : Math.max(c.hw, c.hd);
            if (perp < hitR) {
              bestT = proj;
              bestHit = c;
            }
          }
        }
        checkCols(staticColliders);
        for (var k = 0; k < activeChunks.length; k++) {
          var ch = activeChunks[k];
          checkCols(ch.cols);
        }
        if (!bestHit) return null;
        var hx = ox + rx * bestT, hz = oz + rz * bestT;
        var hy = Math.max(0.8, groundY(hx, hz) + 1.15);
        if (bestHit.prop) {
          var pr = bestHit.prop;
          if (pr.kind === 'lamp') {
            pr.hp = (pr.hp !== undefined ? pr.hp : 60) - 34;
            if (fx && fx.spawnSparks) fx.spawnSparks(hx, hy, hz, -rx, -rz, 10);
            if (pr.hp <= 0 && !pr.broken) {
              triggerPropImpact(pr, hx - rx * 1.5, hz - rz * 1.5, 11.0, fx, sound);
            }
          } else if (pr.kind === 'tree') {
            pr.hp = (pr.hp !== undefined ? pr.hp : 80) - 24;
            pr.shake = 0.65;
            pr.fallDirX = rx; pr.fallDirZ = rz;
            if (fx && fx.spawnSmoke) fx.spawnSmoke(hx, hy, hz, -rx * 0.8, 0.8, -rz * 0.8, 0x4d7c0f, 0.18, 0.55, 0.75, 0.6);
            if (activePropHits.indexOf(pr) < 0) activePropHits.push(pr);
            if (pr.hp <= 0 && !pr.broken) {
              triggerPropImpact(pr, hx - rx * 1.5, hz - rz * 1.5, 12.0, fx, sound);
            }
          } else {
            if (fx && fx.spawnSparks) fx.spawnSparks(hx, hy, hz, -rx, -rz, 6);
          }
          return { hit: true, dist: bestT, kind: 'prop', x: hx, z: hz };
        }
        if (fx && fx.spawnSmoke) fx.spawnSmoke(hx, hy, hz, -rx * 0.7, 0.4, -rz * 0.7, 0xd6d3d1, 0.12, 0.42, 0.65, 0.45);
        if (fx && fx.spawnSparks) fx.spawnSparks(hx, hy, hz, -rx, -rz, 4);
        return { hit: true, dist: bestT, kind: 'wall', x: hx, z: hz };
      },
      isInPool: function (px, pz) {
        for (var i = 0; i < activePools.length; i++) {
          var pl = activePools[i];
          var dx = px - pl.x, dz = pz - pl.z;
          var lx = dx * pl.cosR - dz * pl.sinR;
          var lz = dx * pl.sinR + dz * pl.cosR;
          if (Math.abs(lx) < pl.hw && Math.abs(lz) < pl.hd) return pl;
        }
        return null;
      },
      updateDoors: function (dt, actors) {
        for (var i = 0; i < activeDoors.length; i++) {
          var dObj = activeDoors[i];
          var wantOpen = false;
          if (actors && actors.length) {
            for (var a = 0; a < actors.length; a++) {
              var ac = actors[a];
              if (!ac) continue;
              if (Math.hypot(ac.x - dObj.x, ac.z - dObj.z) < 2.6) { wantOpen = true; break; }
            }
          }
          dObj.target = wantOpen ? (dObj.openSign * 1.48) : 0;
          dObj.angle += (dObj.target - dObj.angle) * Math.min(1, dt * 8.5);
          dObj.pivot.rotation.y = dObj.angle;
        }
      },
      getBusStops: function () { return busStops; },
      findNearPOI: findNearPOI,
      getChunkCount: function () { return activeChunks.length; },
      getCoastalInfo: function () {
        return {
          city1: { x1: -86, z1: -94, x2: 106, z2: 98 },
          city2: { x1: 234, z1: -94, x2: 298, z2: 98 },
          beachW: BEACH_W,
          bridge: { x1: BRIDGE_X1, x2: BRIDGE_X2, z: BRIDGE_Z, w: 14 },
        };
      },
      updateShadowTarget: function (_x, _z) {
        // Handled cleanly inside updateEnvironment()
      },
    };
  }

  window.buildWorld = buildWorld;
})();
