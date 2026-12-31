// Main Loop — Oficina do Uno (GTA San Andreas Sunset Open-World Prototype)
// Features: Fiat Uno-S (ICZ-7607) with hinged door + GLB loader, hijackable traffic cars/motos/bikes,
// NPC & cyclist knockdowns, pooled tire skid marks + burnout smoke + impact sparks + camera shake,
// dynamic chunk streaming, and authentic non-mirrored GTA San Andreas driving controls.
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };

  var isSoftwareGl = (function () {
    try {
      var c = document.createElement('canvas');
      var gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return true;
      var ext = gl.getExtension('WEBGL_debug_renderer_info');
      var gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      var lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch (_e) {
      return true;
    }
  })();

  var isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.matchMedia('(pointer: coarse)').matches;
  var isLowMidMobile = isMobile && (
    (navigator.deviceMemory && navigator.deviceMemory <= 5) ||
    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 6)
  );
  window.__UNO_PERF = {
    isMobile: isMobile,
    isLowMidMobile: isLowMidMobile,
    isSoftwareGl: isSoftwareGl,
  };
  var liteMode = isSoftwareGl || isMobile;
  var shadowFrameCounter = 0;
  var dynamicDpr = isSoftwareGl ? 1 : (isLowMidMobile ? 0.92 : (isMobile ? Math.min(window.devicePixelRatio || 1, 1.25) : Math.min(window.devicePixelRatio || 1, 1.5)));
  var minDynamicDpr = isLowMidMobile ? 0.65 : (isMobile ? 0.72 : 0.85);
  var emaFrameMs = 16.6;
  var governorCooldown = 2.0;
  var bloomAutoDisabled = false;

  function getTargetPixelRatio() {
    if (isSoftwareGl) return 1;
    var cap = isLowMidMobile ? 1.0 : (isMobile ? 1.25 : (liteMode ? 1.15 : Math.min(window.devicePixelRatio || 1, 1.5)));
    return Math.max(minDynamicDpr, Math.min(cap, dynamicDpr));
  }

  // === Renderer — ACESFilmicToneMapping + Dynamic Remastered Exposure ===
  var renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl && !isMobile,
    powerPreference: 'high-performance',
  });
  if ('outputColorSpace' in renderer && 'SRGBColorSpace' in THREE) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  } else if ('outputEncoding' in renderer && 'sRGBEncoding' in THREE) {
    renderer.outputEncoding = THREE.sRGBEncoding;
  }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = !liteMode && !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFShadowMap || THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = renderer.shadowMap.enabled;
  renderer.setPixelRatio(getTargetPixelRatio());
  renderer.setSize(window.innerWidth, window.innerHeight);
  $('canvas-host').appendChild(renderer.domElement);

  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.2, isMobile ? 185 : 265);

  // Build Textures, FX Pool, World, Living Traffic/NPCs, Fiat Uno-S & Mechanic
  var maxAniso = (isSoftwareGl || isLowMidMobile) ? 1 : (isMobile ? 2 : Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1));
  var tex = window.UnoTex.createAll(maxAniso, isMobile || isSoftwareGl);
  var sound = window.UnoSound;
  var fx = window.createEffects(scene, tex);
  var world = window.buildWorld(scene, renderer, tex);
  var traffic = window.createTrafficSystem(scene, tex);

  // === Lightweight HDR Post-Processing (Desktop GPU only — quarter-res bloom for smooth FPS) ===
  var composer = null;
  var bloomPass = null;
  var motionBlurPass = null;
  var _mbCurDir = new THREE.Vector3();
  var _mbPrevDir = new THREE.Vector3();
  var _mbDelta = new THREE.Vector3();
  var _mbRight = new THREE.Vector3();
  var _mbUp = new THREE.Vector3();
  var _mbInit = false;
  var _mbRadialSmooth = 0;
  var _mbPanXSmooth = 0;
  var _mbPanYSmooth = 0;
  if (!isMobile && !isSoftwareGl && window.EffectComposer && window.RenderPass && window.UnrealBloomPass && window.ShaderPass && window.OutputPass) {
    try {
      var cw = window.innerWidth, ch = window.innerHeight;
      composer = new window.EffectComposer(renderer);
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(cw, ch);
      composer.addPass(new window.RenderPass(scene, camera));
      // Oclusão de ambiente (SSAO): usa a profundidade da cena para escurecer cantos e contatos
      composer.renderTarget1.depthTexture = new THREE.DepthTexture(1, 1);
      composer.renderTarget2.depthTexture = new THREE.DepthTexture(1, 1);
      composer.setSize(cw, ch);
      var aoPass = new window.ShaderPass({
        uniforms: {
          tDiffuse: { value: null },
          tDepth: { value: null },
          uProj: { value: camera.projectionMatrix },
          uProjInv: { value: camera.projectionMatrixInverse },
        },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
          'uniform sampler2D tDiffuse;',
          'uniform sampler2D tDepth;',
          'uniform mat4 uProj;',
          'uniform mat4 uProjInv;',
          'varying vec2 vUv;',
          'vec3 viewPos(vec2 uv) {',
          '  vec4 p = uProjInv * vec4(vec3(uv, texture2D(tDepth, uv).x) * 2.0 - 1.0, 1.0);',
          '  return p.xyz / p.w;',
          '}',
          'void main() {',
          '  vec4 base = texture2D(tDiffuse, vUv);',
          '  gl_FragColor = base;',
          // P e a normal são calculados antes de qualquer return (dFdx exige fluxo uniforme)
          '  vec3 P = viewPos(vUv);',
          '  vec3 n = cross(dFdx(P), dFdy(P));',
          '  if (texture2D(tDepth, vUv).x >= 0.9999) return;',
          '  float fade = 1.0 - smoothstep(30.0, 60.0, -P.z);',
          '  if (fade <= 0.0 || dot(n, n) <= 0.0) return;',
          '  vec3 N = normalize(n);',
          '  float radius = 0.7;',
          '  vec2 reach = min(vec2(uProj[0][0], uProj[1][1]) * radius * 0.5 / -P.z, vec2(0.08));',
          '  float angle = 6.2832 * fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.0058))));',
          '  float occ = 0.0;',
          '  for (int i = 0; i < 16; i++) {',
          '    float r = (float(i) + 0.5) / 16.0;',
          '    float a = angle + float(i) * 2.39996;',
          '    vec3 v = viewPos(vUv + vec2(cos(a), sin(a)) * r * reach) - P;',
          '    float len = length(v) + 0.0001;',
          '    occ += max(0.0, dot(N, v / len) - 0.12) * (1.0 - smoothstep(radius, radius * 2.0, len));',
          '  }',
          '  gl_FragColor.rgb = base.rgb * (1.0 - clamp(occ / 16.0 * 2.0, 0.0, 0.7) * fade);',
          '}',
        ].join('\n'),
      });
      var aoRender = aoPass.render.bind(aoPass);
      aoPass.render = function (r, writeBuffer, readBuffer, delta, mask) {
        aoPass.uniforms.tDepth.value = readBuffer.depthTexture;
        aoRender(r, writeBuffer, readBuffer, delta, mask);
      };
      composer.addPass(aoPass);
      bloomPass = new window.UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(cw / 4)), Math.max(1, Math.floor(ch / 4))),
        0.42,
        0.48,
        0.78
      );
      composer.addPass(bloomPass);

      // Velocity-driven Radial Speed Blur + Camera Pan Streak (crisp center focal zone, zero extra RT!)
      var motionBlurShader = {
        uniforms: {
          tDiffuse: { value: null },
          uRadial: { value: 0.0 },
          uPan: { value: new THREE.Vector2(0.0, 0.0) },
          uCenter: { value: new THREE.Vector2(0.5, 0.52) },
        },
        vertexShader: [
          'varying vec2 vUv;',
          'void main() {',
          '  vUv = uv;',
          '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
          '}',
        ].join('\n'),
        fragmentShader: [
          'uniform sampler2D tDiffuse;',
          'uniform float uRadial;',
          'uniform vec2 uPan;',
          'uniform vec2 uCenter;',
          'varying vec2 vUv;',
          'void main() {',
          '  vec4 base = texture2D(tDiffuse, vUv);',
          '  vec2 toEdge = vUv - uCenter;',
          '  float dist = length(toEdge);',
          '  // Keep center crisp while streaking road edges & lights at speed',
          '  float edgeMask = smoothstep(0.14, 0.72, dist);',
          '  vec2 vel = toEdge * (uRadial * edgeMask) + uPan;',
          '  float velLen = length(vel);',
          '  if (velLen < 0.00045) {',
          '    gl_FragColor = base;',
          '    return;',
          '  }',
          '  // Clamp max blur streak so fast turns stay cinematic instead of smeared',
          '  if (velLen > 0.036) vel *= (0.036 / velLen);',
          '  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));',
          '  vec3 sum = base.rgb;',
          '  float totalW = 1.0;',
          '  for (int i = 1; i <= 7; i++) {',
          '    float t = ((float(i) + (jitter - 0.5) * 0.65) / 7.0) - 0.5;',
          '    vec2 suv = clamp(vUv + vel * t, vec2(0.001), vec2(0.999));',
          '    float w = 1.0 - abs(t) * 0.85;',
          '    sum += texture2D(tDiffuse, suv).rgb * w;',
          '    totalW += w;',
          '  }',
          '  gl_FragColor = vec4(sum / totalW, base.a);',
          '}',
        ].join('\n'),
      };
      motionBlurPass = new window.ShaderPass(motionBlurShader);
      composer.addPass(motionBlurPass);

      var gradeShader = {
        uniforms: {
          tDiffuse: { value: null },
          uContrast: { value: 1.06 },
          uSaturation: { value: 1.12 },
          uVignette: { value: 0.20 },
        },
        vertexShader: [
          'varying vec2 vUv;',
          'void main() {',
          '  vUv = uv;',
          '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
          '}',
        ].join('\n'),
        fragmentShader: [
          'uniform sampler2D tDiffuse;',
          'uniform float uContrast;',
          'uniform float uSaturation;',
          'uniform float uVignette;',
          'varying vec2 vUv;',
          'void main() {',
          '  vec4 texel = texture2D(tDiffuse, vUv);',
          '  vec3 c = texel.rgb;',
          '  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));',
          '  // Subtle cinematic split-tone: cooler shadows, warm golden highlights',
          '  vec3 shadowTint = vec3(0.96, 0.99, 1.04);',
          '  vec3 highTint = vec3(1.03, 1.00, 0.95);',
          '  c *= mix(shadowTint, highTint, smoothstep(0.15, 0.85, lum));',
          '  c = (c - 0.18) * uContrast + 0.18;',
          '  c = max(vec3(0.0), mix(vec3(lum), c, uSaturation));',
          '  // Soft optical vignette',
          '  vec2 dv = vUv - 0.5;',
          '  float vig = 1.0 - dot(dv, dv) * uVignette * 2.1;',
          '  gl_FragColor = vec4(c * vig, texel.a);',
          '}',
        ].join('\n'),
      };
      composer.addPass(new window.ShaderPass(gradeShader));
      composer.addPass(new window.OutputPass());
    } catch (_ppErr) {
      composer = null;
      bloomPass = null;
      motionBlurPass = null;
    }
  }

  var uno = window.createUnoS(scene, tex, -0.8, -3.5, -Math.PI * 0.16);
  var cockpit = window.createCockpit ? window.createCockpit(scene, tex) : null;
  var glbStatusEl = $('glb-status');
  var glbHideTimer = 0;
  if (glbStatusEl) {
    glbStatusEl.addEventListener('click', function () {
      glbStatusEl.style.display = 'none';
      if (glbHideTimer) { clearTimeout(glbHideTimer); glbHideTimer = 0; }
    });
  }
  function updateGlbStatus(text, kind) {
    if (!glbStatusEl) return;
    if (glbHideTimer) { clearTimeout(glbHideTimer); glbHideTimer = 0; }
    glbStatusEl.textContent = text;
    glbStatusEl.className = kind || '';
    glbStatusEl.style.display = 'block';
    if (kind === 'ok' || kind === 'error') {
      glbHideTimer = setTimeout(function () {
        glbStatusEl.style.display = 'none';
        glbHideTimer = 0;
      }, kind === 'ok' ? 2800 : 5500);
    }
  }
  if (uno.loadGlb) uno.loadGlb(null, updateGlbStatus);

  // Floating 3D directional arrow pointing to nearest dry shore while swimming
  var shoreArrow = new THREE.Group();
  var arrowShaftMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 1.45, roughness: 0.25,
  });
  var arrowTipMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.65, roughness: 0.20,
  });
  var arrowShaft = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.92), arrowShaftMat);
  arrowShaft.position.set(0, 0, 0.16);
  shoreArrow.add(arrowShaft);
  var arrowHead = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.68, 4), arrowTipMat);
  arrowHead.rotation.x = -Math.PI / 2;
  arrowHead.position.set(0, 0, -0.58);
  shoreArrow.add(arrowHead);
  shoreArrow.visible = false;
  scene.add(shoreArrow);
  var wasSwimmingMsg = false;
  var fwdHoldTime = 0;

  function nearestDryShorePoint(px, pz) {
    var info = world.getCoastalInfo ? world.getCoastalInfo() : null;
    var r1 = info ? info.city1 : { x1: -86, z1: -94, x2: 106, z2: 98 };
    var r2 = info ? info.city2 : { x1: 234, z1: -94, x2: 298, z2: 98 };
    var p1x = Math.max(r1.x1, Math.min(r1.x2, px));
    var p1z = Math.max(r1.z1, Math.min(r1.z2, pz));
    var p2x = Math.max(r2.x1, Math.min(r2.x2, px));
    var p2z = Math.max(r2.z1, Math.min(r2.z2, pz));
    var d1 = (px - p1x) * (px - p1x) + (pz - p1z) * (pz - p1z);
    var d2 = (px - p2x) * (px - p2x) + (pz - p2z) * (pz - p2z);
    return d1 <= d2 ? { x: p1x, z: p1z } : { x: p2x, z: p2z };
  }

  function spawnWaterSplash(x, y, z) {
    if (!fx) return;
    for (var wi = 0; wi < 8; wi++) {
      fx.spawnSmoke(
        x + (Math.random() - 0.5) * 1.1,
        y + 0.15,
        z + (Math.random() - 0.5) * 1.1,
        (Math.random() - 0.5) * 2.2,
        1.4 + Math.random() * 1.2,
        (Math.random() - 0.5) * 2.2,
        0xe0f2fe, 0.28, 0.92, 0.42, 0.78
      );
    }
  }

  function checkVehicleInWater() {
    if (!driving || doorSeq || !world.isInOcean) return;
    if (activeKind === 'uno') {
      var uo = world.isInOcean(uno.state.x, uno.state.z);
      if (uo && uo.depth > 0.36) {
        var ux = uno.state.x + Math.cos(uno.state.yaw) * -1.45;
        var uz = uno.state.z - Math.sin(uno.state.yaw) * -1.45;
        uno.state.speed = 0;
        uno.setDoorOpen(false);
        if (sound.updateScreech) sound.updateScreech(0);
        sound.updateEngine(false, 0, 0);
        if (sound.playWater) sound.playWater();
        spawnWaterSplash(uno.state.x, uo.waterY, uno.state.z);
        mech.state.x = ux; mech.state.z = uz; mech.state.yaw = uno.state.yaw;
        mech.setVisible(true); syncMechWeapon(); mech.clearPose();
        restoreExteriorVisibility();
        driving = false; activeKind = null;
        camDist = 3.6; camPitch = 0.22; fpLookYaw = 0; fpLookPitch = 0;
        showMsg('O Uno-S entrou na água — você saiu nadando!', 3.2);
        syncUI();
      }
    } else if (hijacked) {
      var ho = world.isInOcean(hijacked.x, hijacked.z);
      if (ho && ho.depth > 0.36) {
        var exX = hijacked.x + Math.cos(hijacked.yaw) * -1.65;
        var exZ = hijacked.z - Math.sin(hijacked.yaw) * -1.65;
        if (sound.updateScreech) sound.updateScreech(0);
        sound.updateEngine(false, 0, 0);
        if (sound.playWater) sound.playWater();
        spawnWaterSplash(hijacked.x, ho.waterY, hijacked.z);
        traffic.releaseVehicle(hijacked);
        mech.state.x = exX; mech.state.z = exZ; mech.state.yaw = hijacked.yaw;
        mech.setVisible(true); syncMechWeapon(); mech.clearPose();
        restoreExteriorVisibility();
        hijacked = null; driving = false; activeKind = null;
        camDist = 3.6; camPitch = 0.22; fpLookYaw = 0; fpLookPitch = 0;
        showMsg('O veículo entrou na água — você saiu nadando!', 3.2);
        syncUI();
      }
    }
  }

  var mech = window.createMechanic(scene, tex);
  mech.state.x = -3.2;
  mech.state.z = -2.4;
  mech.state.yaw = -0.9;

  // === Game State ===
  var SAVE_KEY = 'oficina_uno_save_v1';
  var savedRestored = false;
  var savedDrivingUno = false;
  var autoSaveTimer = 0;
  var restartArmTimer = 0;
  var needs = { hunger: 92, thirst: 88, sleep: 95 };

  var started = false;
  var driving = false;
  var activeKind = null;    // null | 'uno' | 'car' | 'moto' | 'bike'
  var hijacked = null;      // reference to currently ridden traffic vehicle object
  var hijackedState = { speed: 0, steer: 0, pitch: 0, roll: 0, skidTick: 0, airborne: false, vy: 0, airVx: 0, airVz: 0, landDip: 0 };
  var doorSeq = null;
  var money = 220;
  var msgTimer = 0;
  var camYaw = -0.78;
  var camPitch = 0.20;
  var camDist = 3.15;
  var carCamMode = 'fp'; // 'fp' (first-person cockpit) | 'tp' (third-person chase)
  var fpLookYaw = 0;
  var fpLookPitch = 0;
  var activeFov = 60;
  var btnCamMode = $('btn-cam-mode');
  var lastMouseLook = -10;
  var elapsed = 0;

  var keys = {};
  var touchDrive = { fwd: false, back: false, brake: false };
  var driveJoyX = 0; // Free Fire circular analog steering (-1 right..+1 left)
  var joyVec = { x: 0, y: 0 };

  // DOM References
  var startOverlay = $('start-overlay');
  var topLeftStack = $('top-left-stack');
  var hudTop = $('hud-vitals');
  var hudNeeds = $('hud-needs');
  var vHunger = $('v-hunger');
  var vThirst = $('v-thirst');
  var vSleep = $('v-sleep');
  var barHunger = $('bar-hunger');
  var barThirst = $('bar-thirst');
  var barSleep = $('bar-sleep');
  var hudSpeedo = $('speedo');
  var speedoVal = $('speedo-val');
  var speedoGear = $('speedo-gear');
  var speedoLabel = $('speedo-label');
  var speedoFuel = $('speedo-fuel');
  var hudMoney = $('hud-money');
  var vFuel = $('v-fuel');
  var vOil = $('v-oil');
  var vWater = $('v-water');
  var vPsi = $('v-psi');
  var vDmg = $('v-dmg');
  var chipFuel = $('chip-fuel');
  var chipOil = $('chip-oil');
  var chipWater = $('chip-water');
  var chipPsi = $('chip-psi');
  var chipDmg = $('chip-dmg');
  var msgEl = $('msg');
  var promptBar = $('prompt-bar');
  var btnEnter = $('btn-enter');
  var btnHood = $('btn-hood');
  var maintPanel = $('maint-panel');
  var btnOil = $('btn-oil');
  var btnWater = $('btn-water');
  var btnAir = $('btn-air');
  var btnRepair = $('btn-repair');
  var btnRest = $('btn-rest');
  var poiPanel = $('poi-panel');
  var btnPoiA = $('btn-poi-a');
  var btnPoiB = $('btn-poi-b');
  var fuelPanel = $('fuel-panel');
  var btnFuel10 = $('btn-fuel-10');
  var btnFuel20 = $('btn-fuel-20');
  var btnFuelFull = $('btn-fuel-full');
  var driveControls = $('drive-controls');
  var walkControls = $('walk-controls');
  var btnLights = $('btn-lights');
  var btnQuality = $('btn-quality');
  if (btnQuality) btnQuality.textContent = liteMode ? 'Gráf: Leve' : 'Gráf: Alto';
  var btnMute = $('btn-mute');
  var btnSettings = $('btn-settings');
  var settingsModal = $('settings-modal');
  var btnCloseSettings = $('btn-close-settings');
  var btnSaveNow = $('btn-save-now');
  var btnRestart = $('btn-restart');
  var hudClock = $('hud-clock');
  var hudWanted = $('hud-wanted');
  var hudWeapon = $('hud-weapon');
  var vHealth = $('v-health');
  var barHealth = $('bar-health');
  var dmgFlashEl = $('dmg-flash');
  var wastedOverlay = $('wasted-overlay');
  var wastedMsg = $('wasted-msg');
  var btnRespawn = $('btn-respawn');
  var gunshopPanel = $('gunshop-panel');
  var btnBuyPistol = $('btn-buy-pistol');
  var btnBuyShotgun = $('btn-buy-shotgun');
  var btnBuySmg = $('btn-buy-smg');
  var btnBuyHeal = $('btn-buy-heal');
  var convenienciaPanel = $('conveniencia-panel');
  var mercadoPanel = $('mercado-panel');
  var roupasPanel = $('roupas-panel');
  var busPassenger = null;
  var btnWeapon = $('btn-weapon');
  var btnShoot = $('btn-shoot');
  var btnMusic = $("btn-music");
  var btnOpenMusic = $("btn-open-music");
  var musicModal = $("music-modal");
  var btnCloseMusic = $("btn-close-music");
  var btnMusicUpload = $("btn-music-upload");
  var btnMusicShuffle = $("btn-music-shuffle");
  var btnMusicNext = $("btn-music-next");
  var musicFileInput = $("music-file-input");
  var musicListEl = $("music-list");
  var btnMusicClear = $("btn-music-clear");
  var musicVolumeEl = $("music-volume");
  var musicVolLbl = $("music-vol-lbl");
  var musicLiveStatus = $("music-live-status");
  var musicNowEl = $("music-now");
  var btnMp = $("btn-mp");
  var mpModal = $("mp-modal");
  var btnCloseMp = $("btn-close-mp");
  var mpConnStatus = $("mp-conn-status");
  var mpNameInput = $("mp-name-input");
  var btnMpSaveName = $("btn-mp-save-name");
  var mpServerInput = $("mp-server-input");
  var btnMpConnect = $("btn-mp-connect");
  var mpRoomInput = $("mp-room-input");
  var btnMpTermux = $("btn-mp-termux");
  var btnMpCopy = $("btn-mp-copy");
  var btnMpDefaultSrv = $("btn-mp-default-srv");
  var mpPlayersList = $("mp-players-list");
  var mpChatInput = $("mp-chat-input");
  var btnMpSendChat = $("btn-mp-send-chat");
  var btnMpLeaveGrp = $("btn-mp-leave-grp");
  var mpChatFeed = $("mp-chat-feed");
  var btnLeaveRide = $("btn-leave-ride");
  var actionPad = $('action-pad');
  var btnJump = $('btn-jump');
  var btnCrouch = $('btn-crouch');
  var btnPunch = $('btn-punch');
  var btnPush = $('btn-push');
  var btnCarry = $('btn-carry');
  var minimapWrap = $('minimap-wrap');
  var minimapCanvas = $('minimap');
  var minimapCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
  var carriedData = null;
  var serviceBusy = false;
  var bankBalance = 180;
  var outfitIdx = 0;
  var outfits = [
    { name: 'Mecânico Clássico', overall: 0x20354f, shirt: 0x5c646d, cap: 0x7c1c22 },
    { name: 'Piloto Vinho', overall: 0x1c1d21, shirt: 0x8f1d22, cap: 0xf2b705 },
    { name: 'Urbano Verde', overall: 0x2f483b, shirt: 0xe5e7eb, cap: 0x1d4ed8 },
    { name: 'Rua Amarelo', overall: 0x3b352c, shirt: 0xeab308, cap: 0x18181b },
    { name: 'Azul Celeste', overall: 0x1e3a5f, shirt: 0x38bdf8, cap: 0xf8fafc },
    { name: 'Laranja Drift', overall: 0x27272a, shirt: 0xf97316, cap: 0x18181b },
  ];
  var activePoi = null;
  var playerHealth = 100;
  var playerMaxHealth = 100;
  var playerDead = false;
  var dmgFlashTimer = 0;
  var shootCd = 0;
  var shootHeld = false;
  var WEAPON_DEFS = {
    pistol:  { name: "PISTOLA", cost: 80,  ammoPack: 12, ammoCost: 25, damage: 42, cooldown: 0.28, pellets: 1, spread: 0.025, range: 36 },
    shotgun: { name: "DOZE",    cost: 160, ammoPack: 8,  ammoCost: 35, damage: 34, cooldown: 0.68, pellets: 5, spread: 0.11,  range: 22 },
    smg:     { name: "SMG",     cost: 260, ammoPack: 30, ammoCost: 45, damage: 24, cooldown: 0.10, pellets: 1, spread: 0.055, range: 32 },
  };
  var weapons = {
    owned: { pistol: false, shotgun: false, smg: false },
    ammo: { pistol: 0, shotgun: 0, smg: 0 },
    equipped: null,
  };
  function syncMechWeapon() {
    if (mech.setWeapon) {
      mech.setWeapon((!driving && !doorSeq && !playerDead) ? weapons.equipped : null);
    }
  }
  // === Custom Uploaded Music & 2-Slot 3D Spatial Audio Engine (Max 2 Sound Cars Simultaneously + Random Shuffle) ===
  var MAX_ACTIVE_SOUND_CARS = 2;
  var musicTracks = []; // [{ id, name, url }] (blob saved only to IndexedDB to save mobile RAM)
  var musicVolume = 0.90;
  var musicShuffle = true;
  var shuffleBag = [];
  var seqCursor = 0;
  var audioPool = []; // Fixed pool of at most 2 reusable <audio> elements
  var soundAudioTimer = 0;
  var lastMusicNowText = "";
  var lastMusicStatusText = "";
  var musicDb = null;

  function openMusicDB(cb) {
    if (!window.indexedDB) { if (cb) cb(null); return; }
    try {
      var req = window.indexedDB.open("OficinaUnoMusicDB", 1);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains("tracks")) {
          db.createObjectStore("tracks", { keyPath: "id" });
        }
      };
      req.onsuccess = function (e) {
        musicDb = e.target.result;
        if (cb) cb(musicDb);
      };
      req.onerror = function () { if (cb) cb(null); };
    } catch (_e) {
      if (cb) cb(null);
    }
  }

  function saveTrackBlobToDB(id, name, blob) {
    if (!musicDb || !blob) return;
    try {
      var tx = musicDb.transaction("tracks", "readwrite");
      tx.objectStore("tracks").put({ id: id, name: name, blob: blob });
    } catch (_e) {}
  }

  function deleteTrackFromDB(id) {
    if (!musicDb) return;
    try {
      var tx = musicDb.transaction("tracks", "readwrite");
      tx.objectStore("tracks").delete(id);
    } catch (_e) {}
  }

  function clearTracksDB() {
    if (!musicDb) return;
    try {
      var tx = musicDb.transaction("tracks", "readwrite");
      tx.objectStore("tracks").clear();
    } catch (_e) {}
  }

  function refillShuffleBag() {
    shuffleBag.length = 0;
    for (var i = 0; i < musicTracks.length; i++) shuffleBag.push(musicTracks[i].id);
    for (var j = shuffleBag.length - 1; j > 0; j--) {
      var k = Math.floor(Math.random() * (j + 1));
      var tmp = shuffleBag[j];
      shuffleBag[j] = shuffleBag[k];
      shuffleBag[k] = tmp;
    }
  }

  function findTrackById(id) {
    if (!id) return null;
    for (var i = 0; i < musicTracks.length; i++) {
      if (musicTracks[i].id === id) return musicTracks[i];
    }
    return null;
  }

  function pickNextTrack(excludeIds) {
    if (musicTracks.length === 0) return null;
    if (musicTracks.length === 1) return musicTracks[0];
    var excl = excludeIds || [];
    if (!musicShuffle) {
      for (var s = 0; s < musicTracks.length; s++) {
        var cand = musicTracks[seqCursor % musicTracks.length];
        seqCursor = (seqCursor + 1) % musicTracks.length;
        if (excl.indexOf(cand.id) < 0) return cand;
      }
      return musicTracks[0];
    }
    if (shuffleBag.length === 0) refillShuffleBag();
    for (var i = shuffleBag.length - 1; i >= 0; i--) {
      var id = shuffleBag[i];
      if (excl.indexOf(id) < 0) {
        var found = findTrackById(id);
        shuffleBag.splice(i, 1);
        if (found) return found;
      } else if (!findTrackById(id)) {
        shuffleBag.splice(i, 1);
      }
    }
    // Fallback: pick any random track not currently excluded
    var pool = [];
    for (var t = 0; t < musicTracks.length; t++) {
      if (excl.indexOf(musicTracks[t].id) < 0) pool.push(musicTracks[t]);
    }
    if (pool.length === 0) pool = musicTracks;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function getActiveOtherTrackIds(exceptSlot) {
    var out = [];
    for (var i = 0; i < audioPool.length; i++) {
      var sl = audioPool[i];
      if (sl !== exceptSlot && sl.trackId) out.push(sl.trackId);
    }
    return out;
  }

  function assignRandomTrackToSlot(slot, allowSameFallback) {
    if (musicTracks.length === 0) {
      slot.el.pause();
      slot.el.removeAttribute("src");
      slot.trackId = null;
      slot.trackName = "";
      if (slot.gain && sound.ctx) slot.gain.gain.value = 0;
      else slot.el.volume = 0;
      return null;
    }
    var excl = getActiveOtherTrackIds(slot);
    if (slot.trackId && musicTracks.length > 1) excl.push(slot.trackId);
    var tr = pickNextTrack(excl);
    if (!tr && allowSameFallback) tr = pickNextTrack([]);
    if (!tr) return null;
    slot.trackId = tr.id;
    slot.trackName = tr.name;
    slot.el.src = tr.url;
    slot.el.load();
    return tr;
  }

  function initAudioPool() {
    if (audioPool.length > 0) return;
    for (var i = 0; i < MAX_ACTIVE_SOUND_CARS; i++) {
      (function () {
        var el = document.createElement("audio");
        el.loop = false;
        el.preload = "metadata";
        el.crossOrigin = "anonymous";
        el.volume = 0;
        var slot = {
          el: el, src: null, gain: null, pan: null, filter: null,
          analyser: null, data: null, trackId: null, trackName: "",
          carSoundId: null, usedWebAudio: false,
        };
        el.addEventListener("ended", function () {
          if (musicTracks.length === 0) return;
          var tr = assignRandomTrackToSlot(slot, true);
          if (tr && slot.carSoundId && started && !sound.muted) {
            el.play().catch(function () {});
          }
        });
        audioPool.push(slot);
      })();
    }
  }

  function wireSlotWebAudio(slot) {
    if (slot.usedWebAudio || !sound.ready || !sound.ctx) return;
    try {
      var ctx = sound.ctx;
      var src = ctx.createMediaElementSource(slot.el);
      var filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 14000;
      filter.Q.value = 0.7;
      var pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      var analyser = ctx.createAnalyser ? ctx.createAnalyser() : null;
      var gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter);
      if (pan) {
        filter.connect(pan);
        pan.connect(gain);
      } else {
        filter.connect(gain);
      }
      if (analyser) {
        analyser.fftSize = 64;
        slot.data = new Uint8Array(analyser.frequencyBinCount);
        gain.connect(analyser);
        analyser.connect(sound.master || ctx.destination);
      } else {
        gain.connect(sound.master || ctx.destination);
      }
      slot.src = src;
      slot.filter = filter;
      slot.pan = pan;
      slot.gain = gain;
      slot.analyser = analyser;
      slot.usedWebAudio = true;
      slot.el.volume = 1;
    } catch (_e) {
      slot.usedWebAudio = false;
    }
  }

  function silenceSlot(slot, shouldPause) {
    if (slot.usedWebAudio && slot.gain && sound.ctx) {
      slot.gain.gain.setTargetAtTime(0, sound.ctx.currentTime, 0.08);
    } else {
      slot.el.volume = 0;
    }
    if (shouldPause && !slot.el.paused) {
      slot.el.pause();
    }
  }

  function assignTracksToCars(forceNewRandom) {
    initAudioPool();
    shuffleBag.length = 0;
    if (musicTracks.length === 0) {
      for (var i = 0; i < audioPool.length; i++) {
        audioPool[i].carSoundId = null;
        assignRandomTrackToSlot(audioPool[i], false);
      }
      return;
    }
    for (var p = 0; p < audioPool.length; p++) {
      var slot = audioPool[p];
      var stillExists = slot.trackId && !!findTrackById(slot.trackId);
      if (forceNewRandom || !stillExists) {
        assignRandomTrackToSlot(slot, true);
        if (slot.carSoundId && started && !sound.muted) {
          slot.el.play().catch(function () {});
        }
      }
    }
  }

  function loadTracksFromDB() {
    openMusicDB(function (db) {
      if (!db) return;
      try {
        var tx = db.transaction("tracks", "readonly");
        var req = tx.objectStore("tracks").getAll();
        req.onsuccess = function () {
          var rows = req.result || [];
          for (var i = 0; i < rows.length; i++) {
            var r = rows[i];
            if (!r || !r.blob) continue;
            musicTracks.push({
              id: r.id,
              name: r.name || "Música",
              url: URL.createObjectURL(r.blob),
            });
          }
          renderMusicList();
          assignTracksToCars(true);
        };
      } catch (_e) {}
    });
  }

  function renderMusicList() {
    if (!musicListEl) return;
    musicListEl.innerHTML = "";
    if (musicTracks.length === 0) {
      var empty = document.createElement("div");
      empty.className = "set-note";
      empty.style.padding = "8px 4px";
      empty.textContent = "Nenhuma música carregada ainda. Toque acima para adicionar MP3/M4A/WAV do celular!";
      musicListEl.appendChild(empty);
      return;
    }
    for (var i = 0; i < musicTracks.length; i++) {
      (function (tr) {
        var row = document.createElement("div");
        row.className = "music-item";
        var nm = document.createElement("div");
        nm.className = "music-item-name";
        nm.textContent = "♪ " + tr.name;
        var del = document.createElement("button");
        del.className = "music-del";
        del.type = "button";
        del.textContent = "×";
        del.addEventListener("click", function () {
          var idx = musicTracks.indexOf(tr);
          if (idx >= 0) musicTracks.splice(idx, 1);
          try { URL.revokeObjectURL(tr.url); } catch (_e) {}
          deleteTrackFromDB(tr.id);
          renderMusicList();
          assignTracksToCars(false);
        });
        row.appendChild(nm);
        row.appendChild(del);
        musicListEl.appendChild(row);
      })(musicTracks[i]);
    }
  }

  function addUploadedMusicFiles(fileList) {
    if (!fileList || !fileList.length) return;
    sound.unlock();
    var added = 0;
    for (var i = 0; i < fileList.length; i++) {
      var f = fileList[i];
      if (!f) continue;
      var cleanName = String(f.name || "Música").replace(/\.[^/.]+$/, "");
      var id = "trk_" + Date.now() + "_" + i + "_" + Math.floor(Math.random() * 9999);
      musicTracks.push({
        id: id,
        name: cleanName,
        url: URL.createObjectURL(f),
      });
      saveTrackBlobToDB(id, cleanName, f);
      added++;
    }
    if (added > 0) {
      renderMusicList();
      assignTracksToCars(true);
      showMsg(added + (added === 1 ? " música adicionada" : " músicas adicionadas") + " (modo aleatório, máx. 2 carros)!", 2.8);
      if (sound.playBuy) sound.playBuy();
    }
  }

  function setMusicNowText(txt) {
    if (!musicNowEl || txt === lastMusicNowText) return;
    lastMusicNowText = txt;
    if (txt) {
      musicNowEl.style.display = "block";
      musicNowEl.textContent = txt;
    } else {
      musicNowEl.style.display = "none";
    }
  }

  function setMusicStatusText(txt) {
    if (!musicLiveStatus || txt === lastMusicStatusText) return;
    lastMusicStatusText = txt;
    musicLiveStatus.textContent = txt;
  }

  function updateSoundCarsAudio(focus, dt) {
    // Throttle audio & DOM polling to ~10 Hz to avoid wasting CPU on mid-range phones!
    soundAudioTimer -= (dt || 0.016);
    if (soundAudioTimer > 0) return;
    soundAudioTimer = 0.1;

    initAudioPool();
    var cars = traffic.getSoundCars ? traffic.getSoundCars() : [];
    var MAX_DIST = 48.0;
    var FULL_DIST = 5.5;

    if (musicTracks.length === 0 || !started || sound.muted || cars.length === 0) {
      for (var si = 0; si < audioPool.length; si++) {
        silenceSlot(audioPool[si], true);
      }
      if (traffic.setMusicBeat) traffic.setMusicBeat(0, false);
      setMusicNowText("");
      if (musicTracks.length === 0) {
        setMusicStatusText("Envie músicas para tocar aleatoriamente (máx. 2 carros ao mesmo tempo).");
      } else if (sound.muted) {
        setMusicStatusText("Som silenciado.");
      }
      return;
    }

    // Measure distance to every sound car and keep ONLY the closest 2!
    var ranked = [];
    for (var i = 0; i < cars.length; i++) {
      var c = cars[i];
      var dx = c.x - focus.x;
      var dz = c.z - focus.z;
      ranked.push({ car: c, dx: dx, dz: dz, d: Math.hypot(dx, dz) });
    }
    ranked.sort(function (a, b) { return a.d - b.d; });

    var closestItem = ranked[0] || null;
    var activeItems = [];
    for (var r = 0; r < ranked.length && activeItems.length < MAX_ACTIVE_SOUND_CARS; r++) {
      if (ranked[r].d < MAX_DIST) activeItems.push(ranked[r]);
    }

    // Preserve car -> slot mapping for cars still in top 2 (prevents song skipping/restarting!)
    var assignedByCar = {};
    var usedSlots = {};
    for (var a = 0; a < activeItems.length; a++) {
      var cid = activeItems[a].car.soundId;
      for (var p = 0; p < audioPool.length; p++) {
        if (!usedSlots[p] && audioPool[p].carSoundId === cid) {
          assignedByCar[cid] = audioPool[p];
          usedSlots[p] = true;
          break;
        }
      }
    }
    // Bind newly-entering nearby cars to free slots from the 2-slot pool
    for (var a2 = 0; a2 < activeItems.length; a2++) {
      var cid2 = activeItems[a2].car.soundId;
      if (assignedByCar[cid2]) continue;
      for (var p2 = 0; p2 < audioPool.length; p2++) {
        if (!usedSlots[p2]) {
          var sl = audioPool[p2];
          sl.carSoundId = cid2;
          if (!sl.trackId || !findTrackById(sl.trackId)) {
            assignRandomTrackToSlot(sl, true);
          }
          assignedByCar[cid2] = sl;
          usedSlots[p2] = true;
          break;
        }
      }
    }
    // Release & pause any unused slots
    for (var p3 = 0; p3 < audioPool.length; p3++) {
      if (!usedSlots[p3]) {
        audioPool[p3].carSoundId = null;
        silenceSlot(audioPool[p3], true);
      }
    }

    var rightX = Math.cos(camYaw);
    var rightZ = -Math.sin(camYaw);
    var closestVol = 0;
    var bestBeat = 0;
    var anyAudible = false;
    var activeTrackName = "";

    for (var k = 0; k < activeItems.length; k++) {
      var item = activeItems[k];
      var slot = assignedByCar[item.car.soundId];
      if (!slot) continue;
      if (sound.ready) wireSlotWebAudio(slot);

      var d = item.d;
      var t = d <= FULL_DIST ? 1.0 : d >= MAX_DIST ? 0.0 : Math.pow(1 - (d - FULL_DIST) / (MAX_DIST - FULL_DIST), 1.85);
      var vol = t * musicVolume;
      if (k === 0) {
        closestVol = vol;
        activeTrackName = slot.trackName || "";
      }

      if (t > 0.01 && slot.trackId) {
        anyAudible = true;
        if (slot.el.paused) {
          slot.el.play().catch(function () {});
        }
        if (slot.usedWebAudio && slot.gain && sound.ctx) {
          var nowT = sound.ctx.currentTime;
          slot.gain.gain.setTargetAtTime(vol, nowT, 0.06);
          if (slot.filter) {
            slot.filter.frequency.setTargetAtTime(850 + t * 13500, nowT, 0.08);
          }
          if (slot.pan) {
            var pDot = d > 0.5 ? (item.dx * rightX + item.dz * rightZ) / d : 0;
            slot.pan.pan.setTargetAtTime(Math.max(-0.9, Math.min(0.9, pDot)), nowT, 0.06);
          }
          if (slot.analyser && slot.data) {
            slot.analyser.getByteFrequencyData(slot.data);
            var sum = 0;
            for (var bi = 0; bi < 8; bi++) sum += slot.data[bi];
            var energy = Math.min(1, (sum / (8 * 255)) * 1.65);
            if (energy > bestBeat) bestBeat = energy;
          }
        } else {
          slot.el.volume = Math.max(0, Math.min(1, vol));
        }
      } else {
        silenceSlot(slot, false);
      }
    }

    if (traffic.setMusicBeat) {
      traffic.setMusicBeat(bestBeat, anyAudible);
    }

    if (anyAudible && closestItem && closestItem.d < MAX_DIST) {
      setMusicNowText("♪ " + closestItem.car.soundName + (activeTrackName ? " · " + activeTrackName : ""));
    } else {
      setMusicNowText("");
    }

    if (closestItem && closestItem.d < MAX_DIST) {
      setMusicStatusText(
        "Tocando " + activeItems.length + "/2 · " + closestItem.car.soundName +
        " (" + Math.round(closestItem.d) + "m, " + Math.round(closestVol * 100) + "%)"
      );
    } else if (closestItem) {
      setMusicStatusText(
        musicTracks.length + (musicTracks.length === 1 ? " música na lista" : " músicas na lista") +
        " · Carro mais perto: " + closestItem.car.soundName + " (" + Math.round(closestItem.d) + "m)"
      );
    }
  }


  function saveGame(silent) {
    try {
      var u = uno.state;
      var payload = {
        v: 1,
        money: Math.round(money * 100) / 100,
        bankBalance: Math.round(bankBalance * 100) / 100,
        outfitIdx: outfitIdx,
        drivingUno: driving && activeKind === 'uno',
        mech: { x: mech.state.x, z: mech.state.z, yaw: mech.state.yaw },
        uno: {
          x: u.x, y: u.y, z: u.z, yaw: u.yaw,
          fuel: u.fuel, oil: u.oil, water: u.water, psi: u.psi,
          damage: u.damage || 0, hlBrokenL: !!u.hlBrokenL, hlBrokenR: !!u.hlBrokenR,
          tlBroken: !!u.tlBroken, flatTire: u.flatTire || 0,
          oilLeak: !!u.oilLeak, waterLeak: !!u.waterLeak, engineBroken: !!u.engineBroken,
          lightsOn: !!u.lightsOn, hoodOpen: !!u.hoodOpen,
        },
        world: {
          timeHours: world.getTimeHours ? world.getTimeHours() : 7.5,
          weatherState: world.getWeatherState ? world.getWeatherState() : 'clear',
        },
        needs: {
          hunger: needs.hunger,
          thirst: needs.thirst,
          sleep: needs.sleep,
        },
        health: playerHealth,
        weapons: { owned: weapons.owned, ammo: weapons.ammo, equipped: weapons.equipped },
        prefs: {
          muted: !!sound.muted,
          liteMode: !!liteMode,
        },
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
      if (!silent) showMsg('Progresso salvo!', 1.8);
    } catch (_e) {
      if (!silent) showMsg('Não foi possível salvar agora.', 2.0);
    }
  }

  function loadGame() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      var d = JSON.parse(raw);
      if (!d || typeof d !== 'object') return false;
      if (typeof d.money === 'number' && isFinite(d.money)) money = d.money;
      if (typeof d.bankBalance === 'number' && isFinite(d.bankBalance)) bankBalance = d.bankBalance;
      if (typeof d.outfitIdx === 'number' && outfits[d.outfitIdx]) {
        outfitIdx = d.outfitIdx;
        var oo = outfits[outfitIdx];
        if (mech.setOutfit) mech.setOutfit(oo.overall, oo.shirt, oo.cap);
      }
      if (d.mech && isFinite(d.mech.x) && isFinite(d.mech.z)) {
        mech.state.x = d.mech.x;
        mech.state.z = d.mech.z;
        if (isFinite(d.mech.yaw)) mech.state.yaw = d.mech.yaw;
      }
      if (d.uno && isFinite(d.uno.x) && isFinite(d.uno.z)) {
        var u = uno.state;
        u.x = d.uno.x; u.z = d.uno.z;
        u.y = isFinite(d.uno.y) ? d.uno.y : world.groundY(d.uno.x, d.uno.z);
        if (isFinite(d.uno.yaw)) u.yaw = d.uno.yaw;
        if (isFinite(d.uno.fuel)) u.fuel = Math.max(0, Math.min(u.maxFuel, d.uno.fuel));
        if (isFinite(d.uno.oil)) u.oil = Math.max(0, Math.min(100, d.uno.oil));
        if (isFinite(d.uno.water)) u.water = Math.max(0, Math.min(100, d.uno.water));
        if (isFinite(d.uno.psi)) u.psi = Math.max(0, Math.min(34, d.uno.psi));
        if (isFinite(d.uno.damage)) u.damage = Math.max(0, Math.min(100, d.uno.damage));
        u.hlBrokenL = !!d.uno.hlBrokenL;
        u.hlBrokenR = !!d.uno.hlBrokenR;
        u.tlBroken = !!d.uno.tlBroken;
        u.flatTire = (d.uno.flatTire === -1 || d.uno.flatTire === 1) ? d.uno.flatTire : 0;
        u.oilLeak = !!d.uno.oilLeak;
        u.waterLeak = !!d.uno.waterLeak;
        u.engineBroken = !!d.uno.engineBroken;
        if (typeof d.uno.lightsOn === 'boolean') u.lightsOn = d.uno.lightsOn;
        u.hoodOpen = !!d.uno.hoodOpen;
        u.speed = 0; u.vy = 0; u.airborne = false;
        uno.root.position.set(u.x, u.y, u.z);
        uno.root.rotation.y = u.yaw;
      }
      if (d.world) {
        if (isFinite(d.world.timeHours) && world.setTimeHours) world.setTimeHours(d.world.timeHours);
        if (world.setWeatherState) {
          var savedWs = d.world.weatherState || (d.world.raining ? 'rain' : 'clear');
          world.setWeatherState(savedWs, true);
        }
      }
      if (typeof d.health === "number" && isFinite(d.health)) {
        playerHealth = Math.max(1, Math.min(playerMaxHealth, d.health));
      }
      if (d.weapons && typeof d.weapons === "object") {
        ["pistol", "shotgun", "smg"].forEach(function (wk) {
          if (d.weapons.owned && typeof d.weapons.owned[wk] === "boolean") weapons.owned[wk] = d.weapons.owned[wk];
          if (d.weapons.ammo && isFinite(d.weapons.ammo[wk])) weapons.ammo[wk] = Math.max(0, Math.round(d.weapons.ammo[wk]));
        });
        if (d.weapons.equipped && weapons.owned[d.weapons.equipped]) {
          weapons.equipped = d.weapons.equipped;
        } else {
          weapons.equipped = null;
        }
        syncMechWeapon();
      }
            if (d.needs) {
        if (isFinite(d.needs.hunger)) needs.hunger = Math.max(0, Math.min(100, d.needs.hunger));
        if (isFinite(d.needs.thirst)) needs.thirst = Math.max(0, Math.min(100, d.needs.thirst));
        if (isFinite(d.needs.sleep)) needs.sleep = Math.max(0, Math.min(100, d.needs.sleep));
      }
      if (d.prefs) {
        if (typeof d.prefs.muted === 'boolean') {
          sound.setMuted(d.prefs.muted);
          if (btnMute) btnMute.textContent = sound.muted ? 'Som: OFF' : 'Som: ON';
        }
        if (typeof d.prefs.liteMode === 'boolean' && !isSoftwareGl) {
          liteMode = d.prefs.liteMode;
          renderer.shadowMap.enabled = !liteMode && !isSoftwareGl;
          if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
          renderer.setPixelRatio(getTargetPixelRatio());
          if (btnQuality) btnQuality.textContent = liteMode ? 'Gráf: Leve' : 'Gráf: Alto';
        }
      }
      savedDrivingUno = !!d.drivingUno;
      savedRestored = true;
      return true;
    } catch (_e) {
      return false;
    }
  }

  function resetGame() {
    try { localStorage.removeItem(SAVE_KEY); } catch (_e) {}
    if (hijacked) {
      traffic.releaseVehicle(hijacked);
      hijacked = null;
    }
    doorSeq = null;
    driving = false;
    activeKind = null;
    savedDrivingUno = false;
    savedRestored = false;
    serviceBusy = false;

    money = 220;
    bankBalance = 180;
    playerHealth = playerMaxHealth;
    playerDead = false;
    dmgFlashTimer = 0;
    shootHeld = false;
    if (wastedOverlay) wastedOverlay.style.display = "none";
    if (traffic.setPlayerDead) traffic.setPlayerDead(false);
    if (mp && mp.sendRespawn) mp.sendRespawn();
    if (traffic.resetPolice) traffic.resetPolice();
    weapons.owned = { pistol: false, shotgun: false, smg: false };
    weapons.ammo = { pistol: 0, shotgun: 0, smg: 0 };
    weapons.equipped = null;
    syncMechWeapon();
        outfitIdx = 0;
    var o0 = outfits[0];
    if (mech.setOutfit) mech.setOutfit(o0.overall, o0.shirt, o0.cap);
    needs.hunger = 92; needs.thirst = 88; needs.sleep = 95;

    var u = uno.state;
    u.x = -0.8; u.y = 0; u.z = -3.5; u.yaw = -Math.PI * 0.16;
    u.speed = 0; u.steer = 0; u.vy = 0; u.airborne = false;
    u.hoodOpen = false; u.lightsOn = true;
    u.fuel = 28; u.oil = 68; u.water = 62; u.psi = 24;
    u.damage = 0; u.hlBrokenL = false; u.hlBrokenR = false;
    u.tlBroken = false; u.flatTire = 0; u.oilLeak = false; u.waterLeak = false; u.engineBroken = false;
    u._sideDmgL = 0; u._sideDmgR = 0;
    if (uno.setDoorOpen) uno.setDoorOpen(false);
    uno.root.position.set(u.x, u.y, u.z);
    uno.root.rotation.y = u.yaw;

    if (carriedData && traffic.dropCarriedPed) {
      traffic.dropCarriedPed(mech.state.x, mech.state.z, mech.state.yaw, carriedData);
      carriedData = null;
    }
    if (mech.setCarrying) mech.setCarrying(null);
    if (traffic.clearWanted) traffic.clearWanted();
    mech.state.crouching = false;
    mech.state.x = -3.2; mech.state.z = -2.4; mech.state.yaw = -0.9;
    mech.clearPose();
    mech.setVisible(true); syncMechWeapon();
    camYaw = -0.78; camPitch = 0.20; camDist = 3.15; fpLookYaw = 0; fpLookPitch = 0;
    if (cockpit) cockpit.setVisible(false);
    if (uno.setExteriorVisible) uno.setExteriorVisible(true);

    if (world.setTimeHours) world.setTimeHours(7.5);
    if (world.setWeatherState) world.setWeatherState('clear', true);
    if (sound.updateScreech) sound.updateScreech(0);
    if (sound.updateSiren) sound.updateSiren(0);
    sound.updateEngine(false, 0, 0);

    if (settingsModal) settingsModal.style.display = 'none';
    if (btnRestart) {
      btnRestart.classList.remove('confirm');
      btnRestart.textContent = 'Reiniciar Partida';
    }
    if (restartArmTimer) { clearTimeout(restartArmTimer); restartArmTimer = 0; }
    syncUI();
    showMsg('Partida reiniciada! Seu Uno-S está bem ao lado.', 2.8);
  }

  function doRest() {
    sound.unlock();
    needs.sleep = 100;
    if (world.advanceTime) world.advanceTime(2);
    if (hudClock && world.getTimeString) hudClock.textContent = world.getTimeString();
    sound.playBeep(520, 0.10);
    setTimeout(function () { sound.playBeep(680, 0.12); }, 120);
    showMsg('Você descansou (+2h)! Sono 100%.', 2.4);
    syncUI();
    saveGame(true);
  }

  loadGame();
  if (savedDrivingUno) camYaw = uno.state.yaw;

  function showMsg(txt, dur) {
    msgEl.textContent = txt;
    msgEl.style.display = 'block';
    msgTimer = dur || 2.8;
  }
  uno.state.onDamageEvent = function (msg) { showMsg(msg, 3.1); };
  function damagePlayer(rawDmg) {
    if (playerDead || !started) return;
    // Driving inside a vehicle gives partial ballistic cover!
    var mult = (driving && (activeKind === "uno" || activeKind === "car")) ? 0.45 : 1.0;
    var dmg = Math.max(2, Math.round(rawDmg * mult));
    playerHealth = Math.max(0, playerHealth - dmg);
    dmgFlashTimer = 0.28;
    if (dmgFlashEl) dmgFlashEl.style.opacity = "0.88";
    if (fx && fx.addShake) fx.addShake(driving ? 0.14 : 0.22);
    if (sound && sound.playPlayerHit) sound.playPlayerHit();
    if (driving && (activeKind === "uno" || activeKind === "car") && fx && fx.spawnSparks) {
      var act = getActiveEntity();
      fx.spawnSparks(act.x, 1.1, act.z, 0, 1, 4);
    }
    if (playerHealth <= 0) {
      playerDead = true;
      shootHeld = false;
      if (traffic.setPlayerDead) traffic.setPlayerDead(true);
      if (wastedMsg) {
        wastedMsg.textContent = "A polícia acertou você! Taxa médica: R$ " + Math.min(money, 50) + ".";
      }
      if (wastedOverlay) wastedOverlay.style.display = "flex";
      syncMechWeapon();
    }
    syncUI();
  }
  function respawnPlayer() {
    restoreExteriorVisibility();
    camDist = 3.15; camPitch = 0.20; fpLookYaw = 0; fpLookPitch = 0;
    sound.unlock();
    var fee = Math.min(money, 50);
    money = Math.max(0, money - fee);
    playerHealth = playerMaxHealth;
    playerDead = false;
    dmgFlashTimer = 0;
    if (dmgFlashEl) dmgFlashEl.style.opacity = "0";
    if (wastedOverlay) wastedOverlay.style.display = "none";
    if (hijacked) { traffic.releaseVehicle(hijacked); hijacked = null; }
    driving = false;
    activeKind = null;
    doorSeq = null;
    mech.state.x = world.zones.shop.x - 1.5;
    mech.state.z = world.zones.shop.z + 6.8;
    mech.state.y = world.groundY(mech.state.x, mech.state.z);
    mech.state.yaw = Math.PI;
    mech.setVisible(true); syncMechWeapon();
    if (traffic.clearWanted) traffic.clearWanted();
    if (traffic.resetPolice) traffic.resetPolice();
    if (traffic.setPlayerDead) traffic.setPlayerDead(false);
    syncMechWeapon();
    showMsg("Você voltou à oficina com saúde 100%!" + (fee > 0 ? " (-R$ " + Math.round(fee) + ")" : ""), 3.0);
    syncUI();
    saveGame(true);
  }
  var mp = null;
  function pushChatBubble(name, text, isSys) {
    if (!mpChatFeed) return;
    var el = document.createElement("div");
    el.className = "mp-chat-msg" + (isSys ? " sys" : "");
    el.textContent = isSys ? (name + " " + text) : (name + ": " + text);
    mpChatFeed.appendChild(el);
    while (mpChatFeed.children.length > 4) mpChatFeed.removeChild(mpChatFeed.firstChild);
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 6500);
  }
  function renderMpStatus() {
    if (!mp) return;
    var st = mp.getStatus();
    if (btnMp) {
      btnMp.textContent = st.connected ? ("Online: " + st.onlineCount) : "Offline";
      btnMp.classList.toggle("online", st.connected && st.onlineCount > 1);
    }
    if (mpConnStatus) {
      var roomLbl = st.room || "mundo-principal";
      var pingLbl = st.rttMs ? (" · " + st.rttMs + "ms") : "";
      mpConnStatus.textContent = st.connected
        ? ("Conectado · " + roomLbl + " (" + st.onlineCount + " online)" + pingLbl)
        : "Sem conexão — jogando no modo solo";
    }
    if (btnLeaveRide) {
      btnLeaveRide.style.display = (started && st.ridingDriverId) ? "block" : "none";
    }
    if (btnMpLeaveGrp) {
      btnMpLeaveGrp.style.display = st.groupId ? "inline-block" : "none";
    }
  }
  function renderMpPlayers() {
    if (!mp || !mpPlayersList) return;
    var st = mp.getStatus();
    var list = mp.getPlayers();
    mpPlayersList.innerHTML = "";
    if (list.length === 0) {
      var emp = document.createElement("div");
      emp.className = "set-note";
      emp.style.padding = "8px 4px";
      emp.textContent = st.connected
        ? "Nenhum outro jogador conectado agora. Abra o jogo em outro celular com internet para jogar junto!"
        : "Conecte-se à internet para encontrar outros jogadores.";
      mpPlayersList.appendChild(emp);
      return;
    }
    var myEnt = getActiveEntity();
    for (var i = 0; i < list.length; i++) {
      (function (rm) {
        var row = document.createElement("div");
        row.className = "mp-player-item";
        var dist = Math.round(Math.hypot((rm.x || 0) - myEnt.x, (rm.z || 0) - myEnt.z));
        var inGrp = !!(st.groupId && rm.data.groupId === st.groupId);
        var stateLbl = rm.data.driving ? "dirigindo" : rm.data.rideDriverId ? "carona" : "a pé";
        var info = document.createElement("div");
        info.className = "mp-player-info";
        info.textContent = (inGrp ? "★ " : "") + rm.data.name + " · " + dist + "m · " + stateLbl;
        row.appendChild(info);

        if (rm.data.driving && rm.data.vehicleKind !== "bike" && st.ridingDriverId !== rm.id) {
          var bRide = document.createElement("button");
          bRide.className = "mp-mini-btn";
          bRide.type = "button";
          bRide.textContent = "Carona";
          bRide.addEventListener("click", function () {
            if (driving) return showMsg("Saia do seu veículo primeiro para pegar carona.", 2.0);
            mp.requestRide(rm.id);
            if (mpModal) mpModal.style.display = "none";
          });
          row.appendChild(bRide);
        }

        if (!inGrp) {
          var bGrp = document.createElement("button");
          bGrp.className = "mp-mini-btn grp";
          bGrp.type = "button";
          bGrp.textContent = "Grupo";
          bGrp.addEventListener("click", function () {
            mp.joinGroupWith(rm.id);
            showMsg("Você entrou no grupo com " + rm.data.name + "!", 2.4);
            renderMpPlayers();
          });
          row.appendChild(bGrp);
        }
        mpPlayersList.appendChild(row);
      })(list[i]);
    }
  }
  if (window.createMultiplayer) {
    mp = window.createMultiplayer(scene, tex, {
      onStatusChange: function () { renderMpStatus(); if (mpModal && mpModal.style.display === "flex") renderMpPlayers(); },
      onPlayersChange: function () { renderMpStatus(); if (mpModal && mpModal.style.display === "flex") renderMpPlayers(); },
      onNotify: function (txt) { showMsg(txt, 2.8); },
      onChat: function (msg) {
        pushChatBubble(msg.name || "Piloto", msg.text || "", !!msg.system);
        if (!msg.system && sound && sound.playBeep) sound.playBeep(720, 0.04);
      },
      onRideChanged: function (driverId) {
        if (driverId) {
          driving = false;
          if (hijacked) { traffic.releaseVehicle(hijacked); hijacked = null; }
          activeKind = null;
          mech.setVisible(false); syncMechWeapon();
          showMsg("Você entrou na carona! Toque SAIR DA CARONA (E) para descer.", 3.0);
        } else {
          if (!driving && !playerDead) {
            mech.state.x += 1.6;
            mech.setVisible(true); syncMechWeapon();
          }
          showMsg("Você saiu da carona.", 1.6);
        }
        renderMpStatus();
        syncUI();
      },
      onLocalDamaged: function (msg) {
        damagePlayer(msg.damage || 12);
        if (msg.attackerName) showMsg(msg.attackerName + " atacou você!", 1.8);
      },
      onRemoteShotFx: function (msg) {
        if (fx && fx.spawnMuzzleFlash) fx.spawnMuzzleFlash(msg.x0, msg.y0, msg.z0, msg.weapon === "shotgun" ? 1.3 : 0.9);
        if (fx && fx.spawnTracer) fx.spawnTracer(msg.x0, msg.y0, msg.z0, msg.x1, msg.y1, msg.z1, 0xfff099);
        if (sound && sound.playGunshot) sound.playGunshot(msg.weapon || "pistol");
      },
      onRemoteHitFx: function (rm) {
        if (fx && fx.emitImpact) fx.emitImpact(rm.x, (rm.y || 0) + 1.1, rm.z, 0xdc2626, 6);
        if (sound && sound.playPedHit) sound.playPedHit();
      },
    });
  }
    if (traffic.setOnPlayerShot) {
    traffic.setOnPlayerShot(function (dmg) {
      damagePlayer(dmg);
    });
  }
  function cycleWeapon() {
    sound.unlock();
    var order = [null, "pistol", "shotgun", "smg"];
    var ownedList = [null];
    for (var i = 1; i < order.length; i++) {
      if (weapons.owned[order[i]]) ownedList.push(order[i]);
    }
    if (ownedList.length === 1) {
      return showMsg("Compre armas na Loja de Armas (A no mapa)!", 2.4);
    }
    var curIdx = ownedList.indexOf(weapons.equipped);
    weapons.equipped = ownedList[(curIdx + 1) % ownedList.length];
    syncMechWeapon();
    if (sound && sound.playReload) sound.playReload();
    showMsg(weapons.equipped ? ("Equipado: " + WEAPON_DEFS[weapons.equipped].name + " (" + weapons.ammo[weapons.equipped] + ")") : "Desarmado", 1.8);
    syncUI();
    saveGame(true);
  }
  function selectWeapon(id) {
    sound.unlock();
    if (id && !weapons.owned[id]) return showMsg("Você ainda não comprou " + WEAPON_DEFS[id].name + ".", 2.0);
    weapons.equipped = id || null;
    syncMechWeapon();
    if (weapons.equipped && sound && sound.playReload) sound.playReload();
    showMsg(weapons.equipped ? ("Equipado: " + WEAPON_DEFS[weapons.equipped].name + " (" + weapons.ammo[weapons.equipped] + ")") : "Desarmado", 1.6);
    syncUI();
  }
  function buyWeaponOrAmmo(id) {
    sound.unlock();
    var def = WEAPON_DEFS[id];
    if (!def) return;
    if (!weapons.owned[id]) {
      if (money < def.cost) return showMsg("Saldo insuficiente (R$ " + def.cost + ").", 2.0);
      money -= def.cost;
      weapons.owned[id] = true;
      weapons.ammo[id] += def.ammoPack;
      weapons.equipped = id;
      syncMechWeapon();
      if (sound && sound.playBuy) sound.playBuy();
      showMsg(def.name + " comprada! +" + def.ammoPack + " balas (-R$ " + def.cost + ")", 2.8);
    } else {
      if (money < def.ammoCost) return showMsg("Saldo insuficiente (R$ " + def.ammoCost + ").", 2.0);
      money -= def.ammoCost;
      weapons.ammo[id] += def.ammoPack;
      weapons.equipped = id;
      syncMechWeapon();
      if (sound && sound.playReload) sound.playReload();
      showMsg("+" + def.ammoPack + " balas de " + def.name + " (-R$ " + def.ammoCost + ")", 2.2);
    }
    syncUI();
    saveGame(true);
  }
  function buyHealItem() {
    sound.unlock();
    if (playerHealth >= playerMaxHealth) return showMsg("Sua saúde já está em 100%!", 1.8);
    if (money < 30) return showMsg("Saldo insuficiente (R$ 30).", 2.0);
    money -= 30;
    playerHealth = Math.min(playerMaxHealth, playerHealth + 50);
    if (sound && sound.playBuy) sound.playBuy();
    if (traffic && traffic.triggerCashierWave) traffic.triggerCashierWave('armas');
    showMsg("Curativo aplicado! Saúde +50% (-R$ 30)", 2.2);
    syncUI();
    saveGame(true);
  }
  var STORE_ITEMS = {
    // Loja de Conveniência (Posto Sol)
    cv_monster:  { store: 'conveniencia', cost: 14, sleep: 45, thirst: 30, health: 10, boost: 18, consume: { kind: 'can', action: 'drink', color: 0x111827, accent: 0x84cc16 }, msg: 'Monster Energy Original! Energia+Sede e turbo 18s (-R$ 14)' },
    cv_mango:    { store: 'conveniencia', cost: 15, sleep: 48, thirst: 34, health: 12, boost: 22, consume: { kind: 'can', action: 'drink', color: 0x0ea5e9, accent: 0xf97316 }, msg: 'Monster Mango Loco! Energia máxima e turbo 22s (-R$ 15)' },
    cv_redbull:  { store: 'conveniencia', cost: 16, sleep: 52, thirst: 28, health: 10, boost: 20, consume: { kind: 'can', action: 'drink', color: 0x1d4ed8, accent: 0xdc2626 }, msg: 'Red Bull te dá asas! Turbo por 20s (-R$ 16)' },
    cv_coca:     { store: 'conveniencia', cost: 7,  thirst: 42, hunger: 12, consume: { kind: 'can', action: 'drink', color: 0xdc2626, accent: 0xf8fafc }, msg: 'Coca-Cola gelada! Sede +42 (-R$ 7)' },
    cv_doritos:  { store: 'conveniencia', cost: 13, hunger: 38, consume: { kind: 'bag', action: 'eat', color: 0xea580c, accent: 0xfacc15 }, msg: 'Doritos Nacho! Fome +38 (-R$ 13)' },
    cv_snickers: { store: 'conveniencia', cost: 6,  hunger: 26, sleep: 14, consume: { kind: 'bar', action: 'eat', color: 0x451a03, accent: 0x2563eb }, msg: 'Snickers! Fome +26, Energia +14 (-R$ 6)' },
    cv_coffee:   { store: 'conveniencia', cost: 8,  sleep: 36, thirst: 15, consume: { kind: 'cup', action: 'drink', color: 0x292524, accent: 0xd97706 }, msg: 'Café Pilão expresso! Sono +36 (-R$ 8)' },
    cv_water:    { store: 'conveniencia', cost: 5,  thirst: 55, consume: { kind: 'bottle', action: 'drink', color: 0x0ea5e9, accent: 0x38bdf8, cap: 0x0284c7, liquid: 0xe0f2fe }, msg: 'Água Crystal gelada! Sede +55 (-R$ 5)' },
    cv_oil:      { store: 'conveniencia', cost: 34, oil: 30, water: 25, health: 45, msg: 'Óleo Lubrax 1L + Kit Primeiros Socorros! (-R$ 34)' },
    // Mercado
    mk_coca:     { store: 'mercado', cost: 11, thirst: 60, hunger: 18, consume: { kind: 'bottle', action: 'drink', color: 0xdc2626, accent: 0xf8fafc, cap: 0xdc2626, liquid: 0x2b1208 }, msg: 'Coca-Cola 2L! Sede +60 (-R$ 11)' },
    mk_guarana:  { store: 'mercado', cost: 9,  thirst: 55, hunger: 15, consume: { kind: 'bottle', action: 'drink', color: 0x16a34a, accent: 0xfacc15, cap: 0x15803d, liquid: 0xfbbf24 }, msg: 'Guaraná Antarctica 2L! Sede +55 (-R$ 9)' },
    mk_arroz:    { store: 'mercado', cost: 29, hunger: 95, health: 20, consume: { kind: 'bag', action: 'eat', color: 0xf8fafc, accent: 0x16a34a }, msg: 'Arroz Tio João 5kg! Fome +95, Saúde +20 (-R$ 29)' },
    mk_feijao:   { store: 'mercado', cost: 9,  hunger: 48, health: 10, consume: { kind: 'bag', action: 'eat', color: 0x7f1d1d, accent: 0xf59e0b }, msg: 'Feijão Camil 1kg! Fome +48 (-R$ 9)' },
    mk_doritos:  { store: 'mercado', cost: 13, hunger: 40, consume: { kind: 'bag', action: 'eat', color: 0xea580c, accent: 0xfacc15 }, msg: 'Doritos 140g! Fome +40 (-R$ 13)' },
    mk_lacta:    { store: 'mercado', cost: 8,  hunger: 28, sleep: 16, consume: { kind: 'bar', action: 'eat', color: 0x1d4ed8, accent: 0x93c5fd }, msg: 'Chocolate Lacta! Fome +28, Energia +16 (-R$ 8)' },
    mk_oreo:     { store: 'mercado', cost: 7,  hunger: 30, consume: { kind: 'bar', action: 'eat', color: 0x1e3a8a, accent: 0xf8fafc }, msg: 'Biscoito Oreo! Fome +30 (-R$ 7)' },
    mk_leite:    { store: 'mercado', cost: 6,  thirst: 36, hunger: 20, health: 12, consume: { kind: 'carton', action: 'drink', color: 0xf8fafc, accent: 0x16a34a, cap: 0xdc2626 }, msg: 'Leite Piracanjuba! Saúde +12 (-R$ 6)' },
    mk_crystal:  { store: 'mercado', cost: 5,  thirst: 58, consume: { kind: 'bottle', action: 'drink', color: 0x0ea5e9, accent: 0x38bdf8, cap: 0x0284c7, liquid: 0xe0f2fe }, msg: 'Água Crystal 1,5L! Sede +58 (-R$ 5)' },
    mk_redbull:  { store: 'mercado', cost: 16, sleep: 52, thirst: 28, boost: 20, consume: { kind: 'can', action: 'drink', color: 0x1d4ed8, accent: 0xdc2626 }, msg: 'Red Bull 250ml! Turbo por 20s (-R$ 16)' },
    mk_bosch:    { store: 'mercado', cost: 42, repair: true, msg: 'Kit Reparo Bosch! Veículo 100% (-R$ 42)' },
  };
  function buyStoreItem(itemKey) {
    sound.unlock();
    var it = STORE_ITEMS[itemKey];
    if (!it) return;
    if (money < it.cost) return showMsg('Saldo insuficiente (R$ ' + it.cost + ').', 2.0);
    money -= it.cost;
    if (it.hunger) needs.hunger = Math.min(100, needs.hunger + it.hunger);
    if (it.thirst) needs.thirst = Math.min(100, needs.thirst + it.thirst);
    if (it.sleep)  needs.sleep  = Math.min(100, needs.sleep + it.sleep);
    if (it.health) playerHealth = Math.min(playerMaxHealth, playerHealth + it.health);
    if (it.oil) {
      uno.state.oil = Math.min(100, (uno.state.oil || 0) + it.oil);
      if (hijacked && hijacked.kind === 'car') hijacked.oil = Math.min(100, (hijacked.oil || 0) + it.oil);
    }
    if (it.water) {
      uno.state.water = Math.min(100, (uno.state.water || 0) + it.water);
      if (hijacked && hijacked.kind === 'car') hijacked.water = Math.min(100, (hijacked.water || 0) + it.water);
    }
    if (it.repair) repairActiveCar();
    if (it.boost && mech && mech.setEnergyBoost) mech.setEnergyBoost(it.boost);
    if (it.consume && !driving && !doorSeq && mech && mech.playConsume) {
      mech.playConsume(it.consume);
    }
    if (sound && sound.playBuy) sound.playBuy();
    if (traffic && traffic.triggerCashierWave) traffic.triggerCashierWave(it.store);
    showMsg(it.msg, 2.8);
    syncUI();
    saveGame(true);
  }
  function buyBrandOutfit(brandName, idx, cost) {
    sound.unlock();
    if (money < cost) return showMsg('Saldo insuficiente (R$ ' + cost + ').', 2.0);
    money -= cost;
    applyOutfitSelection(idx % outfits.length, false);
    if (sound && sound.playBuy) sound.playBuy();
    if (traffic && traffic.triggerCashierWave) traffic.triggerCashierWave('roupas');
    showMsg('Look ' + brandName + ' equipado! (-R$ ' + cost + ')', 2.6);
    syncUI();
    saveGame(true);
  }
  function doShoot() {
    sound.unlock();
    if (!started || driving || doorSeq || playerDead) return;
    if (carriedData) return showMsg("Solte a pessoa primeiro para atirar.", 1.5);
    var wid = weapons.equipped;
    if (!wid || !weapons.owned[wid]) return;
    if (shootCd > 0) return;
    if (weapons.ammo[wid] <= 0) {
      shootHeld = false;
      return showMsg("Sem munição! Compre mais na Loja de Armas (A).", 2.2);
    }
    var def = WEAPON_DEFS[wid];
    weapons.ammo[wid] -= 1;
    shootCd = def.cooldown;
    // Aim along player camera forward projected onto XZ plane
    var dx = -Math.sin(camYaw);
    var dz = -Math.cos(camYaw);
    mech.state.yaw = Math.atan2(-dx, -dz);
    if (mech.root) { mech.root.rotation.y = mech.state.yaw; mech.root.updateMatrixWorld(true); }
    syncMechWeapon();
    if (mech.triggerShot) mech.triggerShot();
    var mz = mech.getMuzzleWorldPos ? mech.getMuzzleWorldPos() : { x: mech.state.x, y: mech.state.y + 1.25, z: mech.state.z };
    if (fx && fx.spawnMuzzleFlash) fx.spawnMuzzleFlash(mz.x, mz.y, mz.z, wid === "shotgun" ? 1.45 : 1.0);
    if (fx && fx.addShake) fx.addShake(wid === "shotgun" ? 0.16 : 0.06);
    if (sound && sound.playGunshot) sound.playGunshot(wid);
    var mpShotHit = null;
    if (mp && mp.findShotTarget) {
      mpShotHit = mp.findShotTarget(mz, dx, dz, def.range || 34);
      var ex = mz.x + dx * (mpShotHit ? mpShotHit.dist : (def.range || 34));
      var ez = mz.z + dz * (mpShotHit ? mpShotHit.dist : (def.range || 34));
      mp.sendShoot(wid, mz.x, mz.y, mz.z, ex, mz.y - 0.05, ez, mpShotHit ? mpShotHit.player.id : null);
      if (mpShotHit && fx && fx.spawnTracer) fx.spawnTracer(mz.x, mz.y, mz.z, ex, mz.y - 0.05, ez, 0xfff099);
    }
    if (traffic.shootFromPlayer) {
      traffic.shootFromPlayer(mz, dx, dz, def, fx, sound, world, uno);
    }
    syncUI();
  }
    if (traffic.setOnPoliceCatch) {
    traffic.setOnPoliceCatch(function (fine) {
      var paid = Math.min(money, fine);
      money = Math.max(0, money - fine);
      sound.playBeep(320, 0.22);
      showMsg('Polícia abordou você! Multa de R$ ' + Math.round(paid) + '.', 3.2);
      syncUI();
      saveGame(true);
    });
  }

  function releaseCarriedIfAny() {
    if (carriedData && traffic.dropCarriedPed) {
      traffic.dropCarriedPed(mech.state.x, mech.state.z, mech.state.yaw, carriedData);
      carriedData = null;
      if (mech.setCarrying) mech.setCarrying(null);
    }
  }

  function doJump() {
    sound.unlock();
    if (!started || driving || doorSeq) return;
    if (mech.jump && mech.jump()) sound.playStep();
  }
  function doCrouch() {
    sound.unlock();
    if (!started || driving || doorSeq) return;
    if (mech.toggleCrouch) {
      var c = mech.toggleCrouch();
      showMsg(c ? 'Abaixado' : 'De pé', 1.1);
      syncUI();
    }
  }
  function doPunch() {
    sound.unlock();
    if (!started || driving || doorSeq) return;
    if (carriedData) return showMsg('Solte a pessoa primeiro para dar soco.', 1.6);
    if (mech.punch && mech.punch()) {
      var hit = traffic.punchNearest ? traffic.punchNearest(mech.state.x, mech.state.z, mech.state.yaw, fx, sound) : false;
      if (!hit && mp) { var rp = mp.getNearestPlayer(mech.state.x, mech.state.z, 2.7); if (rp) { mp.sendPunch(rp.id); hit = true; if (sound && sound.playPunch) sound.playPunch(); showMsg("Você acertou " + rp.data.name + "!", 1.4); } }
      if (!hit && sound.playStep) sound.playStep();
      syncUI();
    }
  }
  function doPush() {
    sound.unlock();
    if (!started || driving || doorSeq) return;
    if (carriedData) return showMsg('Solte a pessoa primeiro para empurrar.', 1.6);
    if (mech.push && mech.push()) {
      var pushed = traffic.pushNearest ? traffic.pushNearest(mech.state.x, mech.state.z, mech.state.yaw, fx, sound) : false;
      if (!pushed && mp) { var rp2 = mp.getNearestPlayer(mech.state.x, mech.state.z, 2.7); if (rp2) { mp.sendPush(rp2.id); pushed = true; if (sound && sound.playPedHit) sound.playPedHit(); showMsg("Você empurrou " + rp2.data.name + "!", 1.4); } }
      if (pushed) showMsg('Você empurrou alguém!', 1.5);
      syncUI();
    }
  }
  function doCarryToggle() {
    sound.unlock();
    if (!started || driving || doorSeq) return;
    if (carriedData) {
      releaseCarriedIfAny();
      sound.playStep();
      showMsg('Pessoa colocada no chão.', 1.4);
    } else if (traffic.pickupNearestPed) {
      var info = traffic.pickupNearestPed(mech.state.x, mech.state.z);
      if (!info) return showMsg('Chegue perto de alguém para pegar no colo.', 1.8);
      carriedData = info;
      if (mech.setCarrying) mech.setCarrying(info);
      sound.playBeep(560, 0.08);
      showMsg('Carregando pessoa! Toque em SOLTAR.', 2.0);
    }
    syncUI();
  }

  function dist2(ax, az, bx, bz) {
    return Math.hypot(ax - bx, az - bz);
  }

  function isClosedCarActive() {
    if (!driving) return false;
    if (activeKind === 'uno') return true;
    return !!(hijacked && hijacked.kind === 'car');
  }
  function isFirstPersonActive() {
    return !!(cockpit && isClosedCarActive() && carCamMode === 'fp' && !doorSeq);
  }
  function restoreExteriorVisibility() {
    if (uno.setExteriorVisible) uno.setExteriorVisible(true);
    if (hijacked && hijacked.g) hijacked.g.visible = true;
    if (cockpit) cockpit.setVisible(false);
  }
  function getActiveCarHoodColor() {
    if (activeKind === 'uno') return 0x6b141a;
    if (!hijacked) return 0x475569;
    if (hijacked.model === 'police') return 0x0f1f3d;
    if (hijacked.model === 'gol_gti') return 0xb91c1c;
    if (hijacked.model === 'civic_eg6') return 0xeab308;
    if (hijacked.model === 'civic_type_r') return 0xdc2626;
    if (hijacked.model === 'byd_seagull') return 0x38bdf8;
    if (hijacked.model === 'carro_de_som') return 0xf59e0b;
    if (hijacked.model === 'bus') return 0xf5f5f4;
    if (hijacked.model === 'tractor') return 0x15803d;
    if (typeof hijacked.color === 'number') return hijacked.color;
    return 0x334155;
  }
  function toggleCarCamMode() {
    if (!isClosedCarActive()) return;
    carCamMode = carCamMode === 'fp' ? 'tp' : 'fp';
    fpLookYaw = 0; fpLookPitch = 0;
    if (carCamMode === 'tp') {
      restoreExteriorVisibility();
      camYaw = activeKind === 'uno' ? uno.state.yaw : hijacked.yaw;
      camDist = (hijacked && hijacked.model === 'bus') ? 10.5 : 6.0;
    } else if (cockpit) {
      cockpit.resetLook();
    }
    showMsg(carCamMode === 'fp' ? 'Câmera: 1ª Pessoa (Interior)' : 'Câmera: 3ª Pessoa', 1.5);
    syncUI();
  }

  function getActiveEntity() {
    if (busPassenger) return busPassenger;
    if (activeKind === 'uno') return uno.state;
    if (hijacked) return hijacked;
    return mech.state;
  }

  function getEnterCandidate() {
    var dUno = dist2(mech.state.x, mech.state.z, uno.state.x, uno.state.z);
    var v = traffic.findNearestRideable(mech.state.x, mech.state.z, 4.9);
    var dV = v ? dist2(mech.state.x, mech.state.z, v.x, v.z) : 999;
    if (dUno < 4.6 && dUno <= dV + 0.35) return { kind: 'uno', target: null };
    if (v) {
      if (v.model === 'bus' && !v.playerDriven) {
        // Check if player is at the front (driver) or side/middle/back (passenger)!
        var fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
        var fwdOff = (mech.state.x - v.x) * fx + (mech.state.z - v.z) * fz;
        if (fwdOff > 1.35 && dV < 5.2) return { kind: 'bus_drive', target: v };
        if (dV < 4.9) return { kind: 'bus_ride', target: v };
      } else if (dV < 3.8) {
        return { kind: v.kind, target: v };
      }
    }
    return null;
  }

  function toggleEnterCar() {
    if (busPassenger) {
      var sideX = Math.cos(busPassenger.yaw) * 2.2;
      var sideZ = -Math.sin(busPassenger.yaw) * 2.2;
      var exB = world.collide(busPassenger.x + sideX, busPassenger.z + sideZ, 0.44);
      mech.state.x = exB.x;
      mech.state.z = exB.z;
      mech.state.yaw = busPassenger.yaw;
      mech.setVisible(true); syncMechWeapon();
      mech.clearPose();
      sound.playDoor(false);
      busPassenger = null;
      camDist = 3.15; camPitch = 0.20;
      showMsg('Você desceu do ônibus!', 1.8);
      syncUI();
      return;
    }
    if (mp && mp.isPassenger && mp.isPassenger()) {
      mp.leaveRide();
      return;
    }
    if (!driving && !doorSeq && mp && mp.getNearestRemoteCar) {
      var nearRc = mp.getNearestRemoteCar(mech.state.x, mech.state.z, 4.8);
      var localCand = getEnterCandidate();
      if (nearRc && !localCand) {
        mp.requestRide(nearRc.id);
        return;
      }
    }
    sound.unlock();
    if (!started || doorSeq) return;

    if (driving) {
      if (activeKind === 'uno') {
        var ex = uno.getExitPos(world);
        var thrPos = {
          x: uno.state.x + Math.cos(uno.state.yaw) * -0.78,
          z: uno.state.z - Math.sin(uno.state.yaw) * -0.78,
        };
        doorSeq = {
          mode: 'exit', t: 0, sx: thrPos.x, sz: thrPos.z, tx: ex.x, tz: ex.z, doorClosedPlayed: false,
        };
        uno.setDoorOpen(true);
        uno.setEntryDip(1.0);
        sound.playDoor(true);
        mech.setVisible(true); syncMechWeapon();
        restoreExteriorVisibility();
        driving = false;
        activeKind = null;
        camDist = 3.15;
        camPitch = 0.20;
        fpLookYaw = 0; fpLookPitch = 0;
        showMsg('Saindo do Fiat Uno-S...', 1.4);
      } else if (hijacked) {
        // Exit hijacked car, moto, or bicycle cleanly!
        var sideX = Math.cos(hijacked.yaw) * -1.45;
        var sideZ = -Math.sin(hijacked.yaw) * -1.45;
        var safeEx = world.collide(hijacked.x + sideX, hijacked.z + sideZ, 0.44);
        mech.state.x = safeEx.x;
        mech.state.z = safeEx.z;
        mech.state.yaw = hijacked.yaw;
        mech.setVisible(true); syncMechWeapon();
        mech.clearPose();
        sound.playDoor(false);
        if (sound.updateScreech) sound.updateScreech(0);
        sound.updateEngine(false, 0, 0);
        traffic.releaseVehicle(hijacked);
        var exitLabel = hijacked.kind === 'bike' ? 'Bicicleta'
          : hijacked.kind === 'moto' ? 'Moto'
          : hijacked.model === 'bus' ? 'Ônibus'
          : hijacked.model === 'tractor' ? 'Trator'
          : hijacked.model === 'trike' ? 'Triciclo'
          : hijacked.model === 'police' ? 'Viatura'
          : hijacked.model === 'uno' ? 'Uno'
          : 'Carro';
        showMsg('Você desceu de: ' + exitLabel, 1.8);
        restoreExteriorVisibility();
        hijacked = null;
        driving = false;
        activeKind = null;
        camDist = 3.15;
        camPitch = 0.20;
        fpLookYaw = 0; fpLookPitch = 0;
      }
      syncUI();
      return;
    }

    var cand = getEnterCandidate();
    if (!cand) return showMsg('Chegue perto do Uno-S, carro, ônibus, trator, triciclo, moto ou bicicleta.', 2.2);
    releaseCarriedIfAny();
    if (mech.state.crouching) mech.state.crouching = false;

    if (cand.kind === 'bus_ride') {
      busPassenger = cand.target;
      mech.setVisible(false); syncMechWeapon();
      sound.playDoor(true);
      camDist = 9.8;
      camPitch = 0.24;
      camYaw = busPassenger.yaw;
      showMsg('Viajando de ônibus! Aperte E para descer no ponto.', 2.8);
      syncUI();
      return;
    } else if (cand.kind === 'uno') {
      if (uno.state.hoodOpen) {
        uno.state.hoodOpen = false;
        sound.playHood(false);
      }
      var doorPos = uno.getDriverDoorWorldPos();
      doorSeq = {
        mode: 'enter', t: 0, sx: mech.state.x, sz: mech.state.z, tx: doorPos.x, tz: doorPos.z, doorClosedPlayed: false,
      };
      uno.setDoorOpen(true);
      uno.setEntryDip(0.8);
      sound.playDoor(true);
      showMsg('Abrindo porta do Uno-S...', 1.4);
    } else {
      // Hijack traffic vehicle (pulls driver/rider off & knocks them down!)
      hijacked = traffic.hijackVehicle(cand.target, fx, sound);
      hijackedState.speed = 0;
      hijackedState.steer = 0;
      hijackedState.pitch = 0;
      hijackedState.roll = 0;
      hijackedState.airborne = false;
      hijackedState.vy = 0;
      hijackedState.airVx = 0;
      hijackedState.airVz = 0;
      hijackedState.landDip = 0;
      hijackedState.y = world.groundY(hijacked.x, hijacked.z);
      driving = true;
      activeKind = hijacked.kind;
      camYaw = hijacked.yaw;
      camDist = hijacked.model === 'bus' ? 10.5
        : hijacked.model === 'tractor' ? 6.8
        : hijacked.model === 'trike' ? 5.4
        : hijacked.kind === 'car' ? 6.2 : 4.8;
      // Show mechanic seated on bikes/motos; hide inside closed cars/bus/tractor/trike + enter FP cockpit
      if (hijacked.kind === 'car') {
        carCamMode = 'fp';
        fpLookYaw = 0; fpLookPitch = 0;
        if (cockpit) cockpit.resetLook();
        mech.setVisible(false); syncMechWeapon();
        sound.playDoor(true);
      } else {
        mech.setVisible(true); syncMechWeapon();
        sound.playBeep(520, 0.08);
      }
      var label = hijacked.kind === 'bike' ? 'Bicicleta'
        : hijacked.kind === 'moto' ? 'Moto'
        : hijacked.model === 'bus' ? 'Ônibus'
        : hijacked.model === 'tractor' ? 'Trator'
        : hijacked.model === 'trike' ? 'Triciclo'
        : hijacked.model === 'police' ? 'Viatura'
        : hijacked.model === 'uno' ? 'Uno'
        : 'Carro';
      showMsg('Você pegou um(a) ' + label + '! E: Descer · Espaço: Freio M.', 2.6);
    }
    syncUI();
  }

  function toggleHood() {
    sound.unlock();
    if (driving) return;
    var hoodPos = uno.getHoodWorldPos();
    if (dist2(mech.state.x, mech.state.z, uno.state.x, uno.state.z) > 4.6 &&
        dist2(mech.state.x, mech.state.z, hoodPos.x, hoodPos.z) > 3.2) {
      return showMsg('Aproxime-se da frente do Uno-S para abrir o capô.', 2.0);
    }
    uno.state.hoodOpen = !uno.state.hoodOpen;
    sound.playHood(uno.state.hoodOpen);
    showMsg(uno.state.hoodOpen ? 'Capô aberto — faça a manutenção abaixo.' : 'Capô fechado.', 2.2);
    syncUI();
  }

  function getServiceVehicle() {
    if (driving && activeKind !== 'uno' && hijacked) {
      return { kind: activeKind, target: hijacked, isUno: false };
    }
    return { kind: 'uno', target: uno.state, isUno: true };
  }

  function isVehicleStopped(svc) {
    var sp = svc.isUno ? uno.state.speed : hijackedState.speed;
    return !driving || Math.abs(sp) < 1.8;
  }

  function runStationOrShopService(serviceKind, startMsg, finishFn) {
    if (serviceBusy) return showMsg('Aguarde o frentista terminar o serviço...', 1.6);
    var svc = getServiceVehicle();
    var pos = svc.target;
    if (world.nearAnyStation && world.nearAnyStation(pos.x, pos.z) && traffic.requestAttendantService) {
      serviceBusy = true;
      showMsg(startMsg, 2.2);
      traffic.requestAttendantService(pos.x, pos.z, serviceKind, function () {
        serviceBusy = false;
        finishFn();
        syncUI();
      });
    } else {
      finishFn();
      syncUI();
    }
  }

  function doOil() {
    sound.unlock();
    var svc = getServiceVehicle();
    if (svc.kind === 'bike') return showMsg('Bicicleta não usa óleo — só calibrar pneu!', 2.0);
    if (!isVehicleStopped(svc)) return showMsg('Pare o veículo completamente para trocar o óleo.', 2.0);
    var s = svc.target;
    var cost = svc.kind === 'moto' ? 25 : 35;
    if (s.oil >= 98) return showMsg('Óleo já está no nível máximo!', 2.0);
    if (money < cost) return showMsg('Dinheiro insuficiente (R$ ' + cost + ').', 2.0);
    runStationOrShopService('oil', 'Frentista trocando o óleo...', function () {
      money -= cost; s.oil = 100; sound.playOil();
      showMsg('Óleo trocado (100%)! -R$ ' + cost, 2.6);
    });
  }
  function doWater() {
    sound.unlock();
    var svc = getServiceVehicle();
    if (svc.kind !== 'uno' && svc.kind !== 'car') return showMsg('Radiador disponível apenas para carros.', 2.0);
    var s = svc.target;
    if ((s.water || 0) >= 98) return showMsg('Água do radiador já está cheia!', 2.0);
    s.water = 100; sound.playWater();
    showMsg('Água do radiador completada (100%)!', 2.4); syncUI();
  }
  function doAir() {
    sound.unlock();
    var svc = getServiceVehicle();
    if (!isVehicleStopped(svc)) return showMsg('Pare o veículo para calibrar os pneus.', 2.0);
    var s = svc.target;
    var maxPsi = svc.isUno ? 30 : (s.maxPsi || 30);
    if (s.psi >= maxPsi - 0.3 && !s.flatTire) return showMsg('Pneus já estão calibrados (' + maxPsi + ' PSI)!', 2.0);
    var wasFlat = !!s.flatTire;
    runStationOrShopService('air', wasFlat ? 'Frentista remendando e calibrando o pneu...' : 'Frentista calibrando os pneus...', function () {
      s.psi = maxPsi;
      s.flatTire = 0;
      if (!svc.isUno && svc.kind === 'car' && traffic.syncCarDamageVisuals) traffic.syncCarDamageVisuals(s);
      sound.playAir();
      showMsg(wasFlat ? 'Pneu consertado e calibrado em ' + maxPsi + ' PSI!' : 'Pneus calibrados em ' + maxPsi + ' PSI!', 2.6);
    });
  }
  function doFuel(liters) {
    sound.unlock();
    var svc = getServiceVehicle();
    if (svc.kind === 'bike') return showMsg('Bicicleta não usa combustível — só encher pneu!', 2.0);
    if (!isVehicleStopped(svc)) return showMsg('Pare o veículo para abastecer no posto.', 2.0);
    var s = svc.target;
    var room = (s.maxFuel || 45) - (s.fuel || 0);
    if (room < 0.3) return showMsg('Tanque já está cheio!', 2.0);
    var add = Math.min(room, liters);
    var cost = Math.round(add * 5.8);
    if (money < cost) return showMsg('Saldo insuficiente (R$ ' + cost + ').', 2.0);
    runStationOrShopService('fuel', 'Frentista abastecendo +' + add.toFixed(1) + ' L...', function () {
      money -= cost; s.fuel = Math.min(s.maxFuel, (s.fuel || 0) + add);
      sound.playBeep(760, 0.14);
      setTimeout(function () { sound.playBeep(980, 0.16); }, 130);
      showMsg('Abastecido +' + add.toFixed(1) + ' L (-R$ ' + cost + ')', 2.6);
    });
  }

  function needsCarRepair(s) {
    if (!s) return false;
    return (s.damage || 0) > 0.5 || s.hlBrokenL || s.hlBrokenR || s.tlBroken || s.flatTire || s.oilLeak || s.waterLeak || s.engineBroken;
  }

  function repairActiveCar() {
    var svc = getServiceVehicle();
    if (svc.isUno) {
      if (uno.repair) uno.repair();
      uno.state.onFire = false;
      uno.state.exploded = false;
      uno.state.fireTimer = 0;
    } else if (svc.kind === 'car' && traffic.repairCar) {
      traffic.repairCar(svc.target);
    }
  }

  function doRepair() {
    sound.unlock();
    var svc = getServiceVehicle();
    var isCar = svc.isUno || svc.kind === 'car';
    if (!isCar) return showMsg('Use a oficina ou posto para carros.', 2.0);
    var s = svc.target;
    if (!needsCarRepair(s)) {
      return showMsg('Lataria, pneus, motor e faróis estão perfeitos!', 2.0);
    }
    var cost = Math.max(25, Math.round((s.damage || 0) * 0.75 + (s.oilLeak ? 25 : 0) + (s.waterLeak ? 20 : 0) + (s.flatTire ? 15 : 0) + (s.engineBroken ? 40 : 0)));
    if (money < cost) return showMsg('Dinheiro insuficiente (R$ ' + cost + ').', 2.0);
    money -= cost;
    repairActiveCar();
    sound.playBeep(680, 0.12);
    setTimeout(function () { sound.playBeep(920, 0.14); }, 110);
    showMsg((svc.isUno ? 'Uno-S' : 'Carro') + ' revisado! Lataria, motor, óleo e pneus novos (-R$ ' + cost + ')', 2.8);
    syncUI();
  }

  function handlePoiAction(slot) {
    sound.unlock();
    if (!activePoi) return;
    if (activePoi.kind === 'mercado') {
      if (slot === 0) {
        if (money < 15) return showMsg('Dinheiro insuficiente (R$ 15).', 2.0);
        money -= 15;
        uno.state.water = 100;
        if (hijacked && hijacked.kind === 'car') hijacked.water = 100;
        needs.hunger = Math.min(100, needs.hunger + 45);
        needs.thirst = Math.min(100, needs.thirst + 55);
        playerHealth = Math.min(playerMaxHealth, playerHealth + 20);
        sound.playWater();
        if (traffic && traffic.triggerCashierWave) traffic.triggerCashierWave('mercado');
        showMsg('Lanche & água! Fome/Sede recuperadas (-R$ 15)', 2.5);
      } else {
        if (money < 40) return showMsg('Dinheiro insuficiente (R$ 40).', 2.0);
        money -= 40; repairActiveCar(); sound.playBeep(820, 0.15);
        if (traffic && traffic.triggerCashierWave) traffic.triggerCashierWave('mercado');
        showMsg('Kit de reparo aplicado! Veículo 100% (-R$ 40)', 2.5);
      }
    } else if (activePoi.kind === 'banco') {
      if (slot === 0) {
        if (bankBalance < 50) return showMsg('Saldo no banco insuficiente.', 2.0);
        bankBalance -= 50; money += 50; sound.playBeep(940, 0.12);
        if (traffic && traffic.triggerCashierWave) traffic.triggerCashierWave('banco');
        showMsg('Saque de R$ 50! Carteira: R$ ' + Math.round(money) + ' · Banco: R$ ' + bankBalance, 2.8);
      } else {
        if (money < 50) return showMsg('Você precisa de R$ 50 para depositar.', 2.0);
        money -= 50; bankBalance += 55; sound.playBeep(720, 0.12);
        if (traffic && traffic.triggerCashierWave) traffic.triggerCashierWave('banco');
        showMsg('Depósito + bônus! Banco: R$ ' + bankBalance, 2.8);
      }
    } else if (activePoi.kind === 'roupas') {
      applyOutfitSelection((outfitIdx + 1) % outfits.length, false);
      sound.playBeep(760, 0.10);
      if (traffic && traffic.triggerCashierWave) traffic.triggerCashierWave('roupas');
      showMsg('Visual trocado: ' + outfits[outfitIdx].name + '!', 2.4);
    } else if (activePoi.kind === 'garagem') {
      if (slot === 0) {
        doRepair();
      } else {
        uno.state.speed = 0;
        needs.sleep = 100;
        playerHealth = playerMaxHealth;
        if (world.advanceTime) world.advanceTime(2);
        sound.playDoor(false);
        showMsg('Veículo guardado e descanso feito! Sono 100% (+2h).', 2.6);
      }
    }
    syncUI();
    saveGame(true);
  }

  function syncUI() {
    var svc = getServiceVehicle();
    var s = uno.state;
    var vs = svc.target;
    hudMoney.textContent = 'R$ ' + Math.round(money);
    if (topLeftStack) topLeftStack.style.display = started ? 'flex' : 'none';
    if (hudNeeds) hudNeeds.style.display = started ? 'flex' : 'none';

    var hpPct = Math.round((playerHealth / playerMaxHealth) * 100);
    if (vHealth) {
      vHealth.textContent = hpPct + "%";
      vHealth.style.color = hpPct < 30 ? "#fca5a5" : "#fecaca";
      if (barHealth) {
        barHealth.style.width = hpPct + "%";
        barHealth.style.background = hpPct < 30 ? "#dc2626" : "#ef4444";
      }
    }
    if (hudWeapon) {
      if (started && !driving) {
        hudWeapon.style.display = "block";
        hudWeapon.textContent = weapons.equipped
          ? (WEAPON_DEFS[weapons.equipped].name + " · " + weapons.ammo[weapons.equipped])
          : "MÃO";
      } else {
        hudWeapon.style.display = "none";
      }
    }
    if (btnShoot) {
      btnShoot.style.display = (!driving && !!weapons.equipped) ? "inline-block" : "none";
    }
    if (btnWeapon) {
      btnWeapon.textContent = weapons.equipped ? WEAPON_DEFS[weapons.equipped].name : "ARMA";
    }
        var hPct = Math.round(needs.hunger);
    var tPct = Math.round(needs.thirst);
    var sPct = Math.round(needs.sleep);
    if (vHunger) {
      vHunger.textContent = hPct + '%';
      vHunger.style.color = hPct < 25 ? '#f87171' : '#fde68a';
      if (barHunger) barHunger.style.width = hPct + '%';
    }
    if (vThirst) {
      vThirst.textContent = tPct + '%';
      vThirst.style.color = tPct < 25 ? '#f87171' : '#bae6fd';
      if (barThirst) barThirst.style.width = tPct + '%';
    }
    if (vSleep) {
      vSleep.textContent = sPct + '%';
      vSleep.style.color = sPct < 25 ? '#f87171' : '#ddd6fe';
      if (barSleep) barSleep.style.width = sPct + '%';
    }

    var bodyIntegrity = Math.max(0, Math.round(100 - ((svc.kind === 'car' ? vs.damage : s.damage) || 0)));
    if (chipDmg && vDmg) {
      chipDmg.style.display = (!driving || activeKind === 'uno' || activeKind === 'car') ? 'flex' : 'none';
      vDmg.textContent = bodyIntegrity + '%';
      vDmg.style.color = bodyIntegrity < 50 ? '#f87171' : bodyIntegrity < 80 ? '#fbbf24' : '#4ade80';
    }

    if (driving && svc.kind === 'bike') {
      chipFuel.style.display = 'none';
      chipOil.style.display = 'none';
      chipWater.style.display = 'none';
      chipPsi.style.display = 'flex';
      vPsi.textContent = Math.round(vs.psi || 30);
      vPsi.style.color = (vs.psi || 30) < 28 ? '#f87171' : '#e2e8f0';
    } else if (driving && svc.kind === 'moto') {
      chipFuel.style.display = 'flex';
      chipOil.style.display = 'flex';
      chipWater.style.display = 'none';
      chipPsi.style.display = 'flex';
      vFuel.textContent = Math.round(((vs.fuel || 0) / (vs.maxFuel || 14)) * 100) + '%';
      vOil.textContent = Math.round(vs.oil || 0) + '%';
      vPsi.textContent = Math.round(vs.psi || 24);
      vFuel.style.color = (vs.fuel || 0) < 3 ? '#f87171' : '#fbbf24';
      vOil.style.color = (vs.oil || 0) < 25 ? '#f87171' : '#a3e635';
      vPsi.style.color = (vs.psi || 24) < 22 ? '#f87171' : '#e2e8f0';
    } else {
      var carS = svc.kind === 'car' ? vs : s;
      chipFuel.style.display = 'flex';
      chipOil.style.display = 'flex';
      chipWater.style.display = 'flex';
      chipPsi.style.display = 'flex';
      vFuel.textContent = Math.round((carS.fuel / (carS.maxFuel || 45)) * 100) + '%';
      vOil.textContent = carS.oilLeak ? 'VAZ' : (Math.round(carS.oil) + '%');
      vWater.textContent = carS.waterLeak ? 'VAZ' : (Math.round(carS.water != null ? carS.water : 70) + '%');
      vPsi.textContent = carS.flatTire ? 'FUR' : Math.round(carS.psi);
      vFuel.style.color = carS.fuel < 9 ? '#f87171' : '#fbbf24';
      vOil.style.color = (carS.oil < 25 || carS.oilLeak) ? '#f87171' : '#a3e635';
      vWater.style.color = ((carS.water != null ? carS.water : 70) < 25 || carS.waterLeak) ? '#f87171' : '#38bdf8';
      vPsi.style.color = (carS.psi < 22 || carS.flatTire) ? '#f87171' : '#e2e8f0';
    }

    driveControls.style.display = started && driving ? 'block' : 'none';
    walkControls.style.display = started && !driving ? 'block' : 'none';
    if (actionPad) actionPad.style.display = started && !driving && !doorSeq ? 'flex' : 'none';
    if (btnCrouch && mech.isCrouching) btnCrouch.classList.toggle('active', mech.isCrouching());
    if (btnCarry) btnCarry.textContent = carriedData ? 'SOLTAR' : 'PEGAR';
    if (hudWanted && traffic.getWantedLevel) {
      var wl = traffic.getWantedLevel();
      if (started && wl > 0) {
        hudWanted.style.display = 'block';
        hudWanted.textContent = wl >= 3 ? '★ ★ ★' : wl === 2 ? '★ ★' : '★';
      } else {
        hudWanted.style.display = 'none';
      }
    }
    hudSpeedo.style.display = started && driving ? 'block' : 'none';
    btnLights.textContent = s.lightsOn ? 'FAROL' : 'OFF';
    btnLights.classList.toggle('active', s.lightsOn);
    if (btnCamMode) {
      var showCamToggle = started && isClosedCarActive();
      btnCamMode.style.display = showCamToggle ? 'inline-block' : 'none';
      btnCamMode.textContent = carCamMode === 'fp' ? '1ªP' : '3ªP';
      btnCamMode.classList.toggle('active', carCamMode === 'fp');
    }

    // Contextual City POI panel (Mercado, Banco, Loja de Roupas, Garagem)
    var refEnt = getActiveEntity();
    activePoi = started && world.findNearPOI ? world.findNearPOI(refEnt.x, refEnt.z, 5.4) : null;
    if (activePoi && activePoi.kind === "armas" && !doorSeq && !driving && !busPassenger && !playerDead) {
      poiPanel.style.display = "none";
      if (convenienciaPanel) convenienciaPanel.style.display = "none";
      if (mercadoPanel) mercadoPanel.style.display = "none";
      if (roupasPanel) roupasPanel.style.display = "none";
      if (gunshopPanel) {
        gunshopPanel.style.display = "flex";
        btnBuyPistol.textContent = weapons.owned.pistol ? ("+12 Balas R$" + WEAPON_DEFS.pistol.ammoCost) : ("Pistola R$" + WEAPON_DEFS.pistol.cost);
        btnBuyShotgun.textContent = weapons.owned.shotgun ? ("+8 Doze R$" + WEAPON_DEFS.shotgun.ammoCost) : ("Doze R$" + WEAPON_DEFS.shotgun.cost);
        btnBuySmg.textContent = weapons.owned.smg ? ("+30 SMG R$" + WEAPON_DEFS.smg.ammoCost) : ("SMG R$" + WEAPON_DEFS.smg.cost);
      }
    } else if (activePoi && activePoi.kind === "conveniencia" && !doorSeq && !driving && !busPassenger && !playerDead) {
      poiPanel.style.display = "none";
      if (gunshopPanel) gunshopPanel.style.display = "none";
      if (mercadoPanel) mercadoPanel.style.display = "none";
      if (roupasPanel) roupasPanel.style.display = "none";
      if (convenienciaPanel) convenienciaPanel.style.display = "flex";
    } else if (activePoi && activePoi.kind === "mercado" && !doorSeq && !driving && !busPassenger && !playerDead) {
      poiPanel.style.display = "none";
      if (gunshopPanel) gunshopPanel.style.display = "none";
      if (convenienciaPanel) convenienciaPanel.style.display = "none";
      if (roupasPanel) roupasPanel.style.display = "none";
      if (mercadoPanel) mercadoPanel.style.display = "flex";
    } else if (activePoi && activePoi.kind === "roupas" && !doorSeq && !driving && !busPassenger && !playerDead) {
      poiPanel.style.display = "none";
      if (gunshopPanel) gunshopPanel.style.display = "none";
      if (convenienciaPanel) convenienciaPanel.style.display = "none";
      if (mercadoPanel) mercadoPanel.style.display = "none";
      if (roupasPanel) roupasPanel.style.display = "flex";
    } else {
      if (gunshopPanel) gunshopPanel.style.display = "none";
      if (convenienciaPanel) convenienciaPanel.style.display = "none";
      if (mercadoPanel) mercadoPanel.style.display = "none";
      if (roupasPanel) roupasPanel.style.display = "none";
    }
    if (activePoi && (activePoi.kind === "banco" || activePoi.kind === "garagem") && !doorSeq && !busPassenger && (!driving || activePoi.kind === "garagem")) {
      poiPanel.style.display = 'flex';
      if (activePoi.kind === 'banco') {
        btnPoiA.textContent = 'Sacar R$50 (Itaú/Caixa)';
        btnPoiB.textContent = 'Depositar R$50 (Nubank +10%)';
        btnPoiB.style.display = 'inline-block';
      } else if (activePoi.kind === 'garagem') {
        btnPoiA.textContent = 'Reparar na Garagem';
        btnPoiB.textContent = 'Guardar & Descansar';
        btnPoiB.style.display = 'inline-block';
      }
    } else {
      poiPanel.style.display = 'none';
    }

    if (driving) {
      var ref = getActiveEntity();
      var curSp = activeKind === 'uno' ? uno.state.speed : hijackedState.speed;
      var stopped = Math.abs(curSp) < 1.8;
      var nearPump = world.nearAnyPump(ref.x, ref.z);
      var nearAir = world.nearAnyAir(ref.x, ref.z);
      var nearStation = world.nearAnyStation ? world.nearAnyStation(ref.x, ref.z) : (nearPump || nearAir);
      var dShopD = dist2(ref.x, ref.z, world.zones.shop.x, world.zones.shop.z);

      if (activeKind === "bike") {
        // Bikes never show car workshop options (Oficina options require entering by car!)
        fuelPanel.style.display = "none";
        var showBikeAir = stopped && nearAir;
        maintPanel.style.display = showBikeAir ? "flex" : "none";
        btnOil.style.display = "none";
        btnWater.style.display = "none";
        btnRepair.style.display = "none";
        if (btnRest) btnRest.style.display = "none";
        btnAir.style.display = showBikeAir ? "inline-block" : "none";
        btnAir.textContent = "Encher Pneu";
      } else {
        var isMoto = activeKind === "moto";
        var isCarNow = activeKind === "uno" || activeKind === "car";
        var inShopCar = stopped && isCarNow && dShopD < 8.5;
        var showFuel = stopped && nearPump;
        var showOil = inShopCar || (stopped && (nearPump || nearStation));
        var showAir = inShopCar || (stopped && (nearAir || nearStation));
        var showRep = inShopCar && needsCarRepair(svc.target);
        var showWater = inShopCar || (stopped && isCarNow && nearStation);
        var showRestCar = inShopCar;
        fuelPanel.style.display = showFuel ? "flex" : "none";
        btnFuel10.textContent = isMoto ? "+5 L" : "+10 L";
        btnFuel20.textContent = isMoto ? "+10 L" : "+20 L";
        btnFuelFull.textContent = "Encher Tanque";
        maintPanel.style.display = (showOil || showAir || showRep || showWater || showRestCar) ? "flex" : "none";
        btnOil.style.display = showOil ? "inline-block" : "none";
        btnOil.textContent = isMoto ? "Óleo Moto (R$25)" : "Óleo (R$35)";
        btnWater.style.display = showWater ? "inline-block" : "none";
        btnRepair.style.display = showRep ? "inline-block" : "none";
        if (btnRest) btnRest.style.display = showRestCar ? "inline-block" : "none";
        btnAir.style.display = showAir ? "inline-block" : "none";
        btnAir.textContent = "Calibrar Pneus";
      }
            promptBar.style.display = 'none';
      return;
    }

    var dUno = dist2(mech.state.x, mech.state.z, s.x, s.z);
    var cand = getEnterCandidate();
    var nearPumpW = world.nearAnyPump(mech.state.x, mech.state.z);
    var nearAirW = world.nearAnyAir(mech.state.x, mech.state.z);
    var dShop = dist2(mech.state.x, mech.state.z, world.zones.shop.x, world.zones.shop.z);

    var nearRemoteCar = (!driving && !doorSeq && mp && mp.getNearestRemoteCar) ? mp.getNearestRemoteCar(mech.state.x, mech.state.z, 4.8) : null;
    var showEnter = (!!busPassenger || !!cand || !!nearRemoteCar) && !doorSeq && !(mp && mp.isPassenger && mp.isPassenger());
    var showHood = dUno < 4.8 && !doorSeq && !busPassenger;
    promptBar.style.display = started && (showEnter || showHood) ? 'flex' : 'none';
    btnEnter.style.display = showEnter ? 'inline-block' : 'none';
    if (busPassenger) {
      btnEnter.textContent = "Descer do Ônibus (E)";
    } else if (!cand && nearRemoteCar) {
      btnEnter.textContent = "Carona: " + nearRemoteCar.data.name + " (E)";
    } else if (cand) {
      var cm = cand.target && cand.target.model;
      btnEnter.textContent = cand.kind === 'uno' ? 'Entrar no Uno (E)'
        : cand.kind === 'bus_drive' ? 'Dirigir Ônibus (E)'
        : cand.kind === 'bus_ride' ? 'Viajar no Ônibus (E)'
        : cand.kind === 'bike' ? 'Pegar Bicicleta (E)'
        : cand.kind === 'moto' ? 'Pegar Moto (E)'
        : cm === 'bus' ? 'Dirigir Ônibus (E)'
        : cm === 'tractor' ? 'Pegar Trator (E)'
        : cm === 'trike' ? 'Pegar Triciclo (E)'
        : cm === "gol_gti" ? "Pegar Gol GTI (E)"
        : cm === "civic_eg6" ? "Pegar Civic EG6 (E)"
        : cm === "civic_type_r" ? "Pegar Civic Type R (E)"
        : cm === "byd_seagull" ? "Pegar BYD Seagull (E)"
        : cm === "carro_de_som" ? "Pegar Carro de Som (E)"
        : cm === 'police' ? 'Pegar Viatura (E)'
        : 'Pegar Carro (E)';
    }
    btnHood.style.display = showHood ? 'inline-block' : 'none';
    btnHood.textContent = s.hoodOpen ? 'Fechar Capô' : 'Abrir Capô';

    // Workshop AND fuel options ONLY appear when inside a fuel-powered vehicle!
    maintPanel.style.display = "none";
    btnOil.style.display = "none";
    btnWater.style.display = "none";
    btnRepair.style.display = "none";
    btnAir.style.display = "none";
    if (btnRest) btnRest.style.display = "none";
    fuelPanel.style.display = 'none';
  }

  // Drive physics for ANY hijacked car, moto, or bicycle!
  function updateHijacked(dt, input) {
    var v = hijacked;
    var hs = hijackedState;
    var isBike = v.kind === 'bike';
    var isMoto = v.kind === 'moto';
    var isCar = v.kind === 'car';
    var isBus = v.model === 'bus';
    var isTractor = v.model === 'tractor';
    var isTrike = v.model === 'trike';
    var isHeavy = isBus || isTractor;
    var flatPenalty = (isCar && v.flatTire) ? 0.56 : 1.0;
    var dmgPenalty = isCar ? Math.max(0.45, 1 - (v.damage || 0) * 0.0045) : 1.0;
    var baseMax = isBike ? 13.5 : isMoto ? 38.0 : isBus ? 24.0 : isTractor ? 15.5 : isTrike ? 26.0
      : v.model === 'civic_type_r' ? 41.0
      : v.model === 'civic_eg6' ? 38.5
      : v.model === 'gol_gti' ? 38.0
      : v.model === 'byd_seagull' ? 33.5
      : 34.5;
    var baseAcc = isBike ? 8.5 : isMoto ? 20.0 : isBus ? 10.0 : isTractor ? 8.0 : isTrike ? 13.5
      : v.model === 'civic_type_r' ? 20.0
      : v.model === 'civic_eg6' ? 18.8
      : v.model === 'gol_gti' ? 18.5
      : v.model === 'byd_seagull' ? 17.5
      : 16.5;
    var maxSp = baseMax * flatPenalty * dmgPenalty;
    var accel = baseAcc * flatPenalty;
    var thr = 0, brk = false, hb = false;
    var burnout = 0, skidAmt = 0;

    if (input.fwd) thr = 1;
    else if (input.back) {
      if (hs.speed > 1.0) brk = true;
      else thr = -1;
    }
    if (input.brake) { brk = true; hb = true; }

    var steerIn = typeof input.steer === 'number'
      ? Math.max(-1, Math.min(1, input.steer))
      : ((input.left ? 1 : 0) - (input.right ? 1 : 0));
    if (isCar && v.flatTire && Math.abs(hs.speed) > 1.0) {
      steerIn += (v.flatTire === 1 ? 0.16 : -0.16);
    }
    var scaleS = 1 / (1 + Math.abs(hs.speed) * (isBus ? 0.032 : 0.024));
    hs.steer += (steerIn * (isBike ? 0.88 : isTrike ? 0.92 : isBus ? 0.68 : 0.80) * scaleS - hs.steer) * Math.min(1, dt * (isBus ? 8.5 : 11.5));

    var canRun = isBike ? true : ((v.fuel || 0) > 0.05 && !(isCar && v.engineBroken));
    if (!isBike && !hs.airborne && thr > 0 && hb && canRun && Math.abs(hs.speed) < 2.8) {
      burnout = isHeavy ? 0.35 : 1.0; skidAmt = isHeavy ? 0.35 : 1.0;
      hs.speed *= Math.exp(-6 * dt);
    } else if (!hs.airborne && thr > 0 && canRun && hs.speed < maxSp) {
      if (!isBike && !isTractor && hs.speed >= 0 && hs.speed < 4.5) {
        burnout = (1 - hs.speed / 4.5) * 0.55;
        skidAmt = Math.max(skidAmt, burnout * 0.7);
      }
      hs.speed += accel * dt;
    } else if (!hs.airborne && thr < 0 && canRun && hs.speed > -(isBike ? 5.5 : isBus ? 9.0 : 12.5)) {
      hs.speed -= (isBike ? 7.0 : isHeavy ? 8.5 : 11.8) * dt;
    } else if (!hs.airborne && brk) {
      var d = (hb ? 18 : 14) * dt;
      if (Math.abs(hs.speed) > 2.6) skidAmt = Math.min(1, Math.abs(hs.speed) / 11);
      if (Math.abs(hs.speed) <= d) hs.speed = 0;
      else hs.speed -= Math.sign(hs.speed) * d;
    } else if (!hs.airborne) {
      hs.speed *= Math.exp(-(isBike ? 1.5 : 1.1) * dt);
    }

    if (!hs.airborne && Math.abs(hs.speed) > 0.15) {
      var dir = hs.speed >= 0 ? 1 : -1;
      var turnF = Math.min(1, Math.abs(hs.speed) / 1.5);
      var turnRate = isBike ? 3.2 : isMoto ? 3.1 : isBus ? 1.95 : isTractor ? 2.35 : isTrike ? 3.35 : 2.95;
      v.yaw += hs.steer * turnF * dir * turnRate * (hb ? 1.48 : 1.0) * dt;
      if (!isBike && Math.abs(hs.steer) > 0.28 && Math.abs(hs.speed) > 6.8) {
        skidAmt = Math.max(skidAmt, Math.min(1, (Math.abs(hs.speed) - 5.5) / 9.5));
      }
      // Realistic vital wear so gas station services matter for moto/car/bike!
      var distW = Math.abs(hs.speed) * dt;
      if (isBike) {
        v.psi = Math.max(18, (v.psi || 30) - distW * 0.004);
      } else {
        v.fuel = Math.max(0, (v.fuel || 0) - distW * (isMoto ? 0.006 : 0.008));
        v.oil = Math.max(0, (v.oil || 60) - distW * (isCar && v.oilLeak ? 0.095 : 0.007));
        if (isCar) v.water = Math.max(0, (v.water != null ? v.water : 70) - distW * (v.waterLeak ? 0.11 : 0.005));
        v.psi = Math.max(12, (v.psi || 24) - distW * 0.004);
      }
    }

    // Active oil leaks, water leaks, rim sparks & hood smoke for ANY damaged hijacked car!
    if (isCar) {
      if (v.oilLeak) {
        v.oil = Math.max(0, (v.oil || 0) - dt * 0.55);
        v._oilDropTick = (v._oilDropTick || 0) - dt;
        if (v._oilDropTick <= 0) {
          v._oilDropTick = 0.28;
          if (fx && fx.addOilDrop) fx.addOilDrop(v.x, world.groundY(v.x, v.z), v.z, 0.22 + Math.random() * 0.18, 0.72);
        }
      }
      if (v.waterLeak) v.water = Math.max(0, (v.water != null ? v.water : 70) - dt * 0.65);
      if (v.flatTire && Math.abs(hs.speed) > 2.2) {
        v._flatSparkTick = (v._flatSparkTick || 0) - dt;
        if (v._flatSparkTick <= 0) {
          v._flatSparkTick = 0.12;
          var sSide = v.flatTire === 1 ? -0.78 : 0.78;
          var cY = Math.cos(v.yaw), sY = Math.sin(v.yaw);
          fx.spawnSmoke(v.x + sSide * cY - 0.9 * sY, world.groundY(v.x, v.z) + 0.12, v.z - sSide * sY - 0.9 * cY, 0, 0.45, 0, 0xfbbf24, 0.14, 0.35, 0.16, 0.55);
        }
      }
      if ((v.damage || 0) >= 35 || v.oilLeak || v.waterLeak || v.engineBroken) {
        v._smokeTick = (v._smokeTick || 0) - dt;
        if (v._smokeTick <= 0) {
          v._smokeTick = v.engineBroken ? 0.10 : 0.20;
          var hx = v.x - Math.sin(v.yaw) * 1.4, hz = v.z - Math.cos(v.yaw) * 1.4;
          fx.spawnSmoke(hx, world.groundY(v.x, v.z) + 0.92, hz, 0, 1.35, 0, (v.waterLeak || (v.water || 70) < 25) ? 0xe5e7eb : 0x262626, 0.24, 0.95, 0.45, 0.72);
        }
      }
      if (v.oil <= 0.1 || (v.water != null && v.water <= 0.1)) {
        v.engineBroken = true;
      }
    }

    if (isBike) {
      sound.updateEngine(false, 0, 0);
      if (sound.updateScreech) sound.updateScreech(skidAmt * 0.35);
    } else {
      sound.updateEngine(canRun, Math.min(1, Math.abs(hs.speed) / (isMoto ? 32 : 30) + burnout * 0.55), thr > 0 ? 1 : 0);
      if (sound.updateScreech) sound.updateScreech(Math.max(burnout * 0.85, skidAmt * 0.85));
    }

    var nx = hs.airborne ? (v.x + hs.airVx * dt) : (v.x - Math.sin(v.yaw) * hs.speed * dt);
    var nz = hs.airborne ? (v.z + hs.airVz * dt) : (v.z - Math.cos(v.yaw) * hs.speed * dt);
    var rad = isBus ? 1.45 : isTractor ? 1.15 : isTrike ? 0.78 : isCar ? 0.96 : 0.48;
    var hHW = isBus ? 1.18 : isTractor ? 1.02 : isTrike ? 0.68 : isCar ? 0.81 : v.kind === 'moto' ? 0.34 : 0.25;
    var hHL = isBus ? 3.95 : isTractor ? 1.85 : isTrike ? 1.32 : isCar ? 1.78 : v.kind === 'moto' ? 0.94 : 0.78;
    var hitSpd = hs.airborne ? Math.hypot(hs.airVx, hs.airVz) : Math.abs(hs.speed);
    _hijackImpactBuf.speed = hitSpd;
    _hijackImpactBuf.fromX = v.x;
    _hijackImpactBuf.fromZ = v.z;
    _hijackImpactBuf.dirX = -Math.sin(v.yaw);
    _hijackImpactBuf.dirZ = -Math.cos(v.yaw);
    _hijackImpactBuf.fx = fx;
    _hijackImpactBuf.sound = sound;
    var col = world.collide(nx, nz, rad, _hijackImpactBuf);
    var hardHit = col.hit;
    var brokeProp = !!col.brokeProp;
    var hitFront = hs.speed >= 0, hitRear = hs.speed < 0, hitSide = 0;
    if (world.resolveRampWall) {
      var curH = typeof hs.y === 'number' ? hs.y : world.groundY(v.x, v.z);
      var rwh = world.resolveRampWall(v.x, v.z, curH, col.x, col.z, isCar ? rad * 1.08 : 0.65);
      if (rwh.hit) {
        col.x = rwh.x; col.z = rwh.z; col.hit = true; hardHit = true;
      }
    }
    var tc = traffic.collideVehicles(col.x, col.z, rad, hs.speed, v, fx, sound, v.yaw, hHW, hHL);
    if (tc.hit) {
      col.x = tc.x; col.z = tc.z; col.hit = true;
      if (tc.hardHit) hardHit = true;
      if (tc.hitFront) hitFront = true;
      if (tc.hitRear) hitRear = true;
      if (tc.hitSide) hitSide = tc.hitSide;
    }
    // Also collide with the player's parked Fiat Uno-S!
    var uc = uno.collideCircle(col.x, col.z, rad);
    if (uc.hit) {
      col.x = uc.x; col.z = uc.z; col.hit = true; hardHit = true;
    }

    v.x = col.x; v.z = col.z;
    if (brokeProp && !hardHit && hitSpd > 2.0) {
      // Heavy bus/tractor plows right through poles & trees with far less slowdown!
      var keepMul = isHeavy ? 0.86 : 0.70;
      hs.speed *= keepMul;
      hs.airVx *= keepMul;
      hs.airVz *= keepMul;
      hs.landDip = Math.max(hs.landDip || 0, 0.42);
      if (isCar && traffic.applyCarDamage) {
        var propDmg = Math.min(18, Math.max(3, hitSpd * (isHeavy ? 0.55 : 1.1)));
        traffic.applyCarDamage(v, propDmg, hitFront, hitRear, hitSide, fx, sound, function (m) {
          showMsg(m, 2.8);
        });
      }
    } else if (hardHit && hitSpd > 1.8) {
      var imp = Math.min(1.4, hitSpd / 14);
      if (sound.playCrash) sound.playCrash(imp);
      fx.emitCrash(v.x - Math.sin(v.yaw) * rad, world.groundY(v.x, v.z), v.z - Math.cos(v.yaw) * rad, imp);
      if (isCar && hitSpd > 2.2 && traffic.applyCarDamage) {
        var dmgAmt = Math.min(42, (hitSpd - 1.5) * (isHeavy ? 1.8 : 3.1));
        traffic.applyCarDamage(v, dmgAmt, hitFront, hitRear, hitSide, fx, sound, function (m) {
          showMsg(m, 3.0);
        });
      }
      // Motorcycle crash ejects rider onto the ground AND tips the motorcycle onto its side!
      if (isMoto && hitSpd > 3.8) {
        var fDirX = -Math.sin(v.yaw), fDirZ = -Math.cos(v.yaw);
        var sX = Math.cos(v.yaw) * 0.95, sZ = -Math.sin(v.yaw) * 0.95;
        var ejPos = world.collide(v.x + fDirX * 1.15 + sX, v.z + fDirZ * 1.15 + sZ, 0.44);
        v.fallen = true;
        v.fallAngle = Math.max(v.fallAngle || 0, 0.10);
        v.hasRider = false;
        v.curSpeed = 0;
        if (sound.updateScreech) sound.updateScreech(0);
        sound.updateEngine(false, 0, 0);
        if (sound.playBikeCrash) sound.playBikeCrash();
        if (fx && fx.addShake) fx.addShake(0.32);
        traffic.releaseVehicle(v);
        mech.state.x = ejPos.x;
        mech.state.z = ejPos.z;
        mech.state.yaw = v.yaw;
        mech.setVisible(true);
        syncMechWeapon();
        mech.clearPose();
        if (mech.knockDown) {
          mech.knockDown(2.05, fDirX * Math.min(7.5, hitSpd * 0.46), fDirZ * Math.min(7.5, hitSpd * 0.46));
        }
        restoreExteriorVisibility();
        hijacked = null; driving = false; activeKind = null;
        camDist = 3.8; camPitch = 0.25; fpLookYaw = 0; fpLookPitch = 0;
        showMsg('Você bateu de moto e caiu no chão!', 2.8);
        syncUI();
        return;
      }
      hs.speed *= -0.25;
      hs.airVx *= -0.25;
      hs.airVz *= -0.25;
    }

    // Skid marks & smoke on burnout/braking/drift!
    hs.skidTick -= dt;
    if (!hs.airborne && (skidAmt > 0.18 || burnout > 0.18) && hs.skidTick <= 0) {
      hs.skidTick = 0.04;
      var cosY = Math.cos(v.yaw), sinY = Math.sin(v.yaw);
      if (v.kind === 'car') {
        var axleX = isBus ? 1.02 : isTractor ? 0.88 : isTrike ? 0.58 : 0.68;
        var axleZ = isBus ? 2.55 : isTractor ? 0.95 : isTrike ? 0.78 : 1.15;
        for (var side = -1; side <= 1; side += 2) {
          var lx = side * axleX, lz = axleZ;
          var wx = v.x + lx * cosY + lz * sinY;
          var wz = v.z - lx * sinY + lz * cosY;
          fx.addSkid(wx, world.groundY(wx, wz), wz, v.yaw, isTractor ? 0.34 : 0.24, 0.72, 0.35 + skidAmt * 0.4);
          fx.spawnSmoke(wx, world.groundY(wx, wz) + 0.2, wz, 0, 0.6, 0, 0xd9d4cc, 0.28, 1.35, 0.35, 0.55);
        }
      } else {
        var bx = v.x + 0.55 * sinY, bz = v.z + 0.55 * cosY;
        fx.addSkid(bx, world.groundY(bx, bz), bz, v.yaw, 0.12, 0.58, 0.45);
        if (!isBike) fx.spawnSmoke(bx, world.groundY(bx, bz) + 0.2, bz, 0, 0.55, 0, 0xd9d4cc, 0.24, 1.05, 0.32, 0.45);
      }
    }

    // Real Ballistic Gravity & Stunt Ramp Flight for hijacked vehicles!
    var baseG = world.groundY(v.x, v.z);
    var rampH = world.getRampAt ? world.getRampAt(v.x, v.z) : null;
    var surfH = rampH ? (baseG + rampH.y) : baseG;
    var rampPitchH = 0;
    if (hs.airborne) {
      var dragH = Math.exp(-(isHeavy ? 0.12 : 0.08) * dt);
      hs.airVx *= dragH;
      hs.airVz *= dragH;
      hs.vy = (hs.vy || 0) - 13.8 * dt;
      hs.y = (hs.y || baseG) + hs.vy * dt;
      if (hs.y <= surfH) {
        var landSpH = Math.abs(hs.vy);
        hs.y = surfH;
        hs.airborne = false;
        var hSpH = Math.hypot(hs.airVx, hs.airVz);
        hs.speed = (hs.speed >= 0 ? 1 : -1) * Math.max(0, hSpH * 0.94);
        hs.airVx = 0;
        hs.airVz = 0;
        if (landSpH > 2.2) {
          var lImpH = Math.min(1.25, landSpH / 9.5);
          hs.landDip = Math.min(1.0, lImpH * 0.95);
          if (landSpH > 3.0) fx.emitDustBurst(v.x, surfH + 0.14, v.z, Math.min(10, Math.round(landSpH)));
          if (landSpH > 4.2 && sound.playCrash) sound.playCrash(lImpH * 0.65);
          if (isCar && landSpH > 8.2 && traffic.applyCarDamage) {
            traffic.applyCarDamage(v, Math.round((landSpH - 7.4) * 2.8), true, false, 0, fx, sound, function (m) { showMsg(m, 2.8); });
          }
        }
        hs.vy = 0;
      }
    } else if (rampH && (typeof hs.y === 'number' ? hs.y : baseG) >= surfH - 0.62) {
      var fwdD = (-Math.sin(v.yaw) * rampH.dirX + -Math.cos(v.yaw) * rampH.dirZ) * hs.speed;
      if (rampH.edge && fwdD > 3.8) {
        var alphaH = Math.atan(rampH.slope);
        var cosAH = Math.cos(alphaH);
        hs.vy = fwdD * Math.sin(alphaH);
        hs.airVx = -Math.sin(v.yaw) * hs.speed * cosAH;
        hs.airVz = -Math.cos(v.yaw) * hs.speed * cosAH;
        hs.airborne = true;
        hs.y = surfH + 0.06;
      } else {
        hs.y = surfH;
        rampPitchH = Math.atan(rampH.slope) * Math.sign(fwdD || 1);
      }
    } else if (typeof hs.y === 'number' && hs.y > baseG + 0.32) {
      hs.airVx = -Math.sin(v.yaw) * hs.speed;
      hs.airVz = -Math.cos(v.yaw) * hs.speed;
      hs.airborne = true;
    } else {
      hs.y = baseG;
    }

    var airHorizH = Math.max(4.5, Math.hypot(hs.airVx || 0, hs.airVz || 0));
    var targetPitchH = hs.airborne
      ? Math.max(-0.38, Math.min(0.36, Math.atan2(hs.vy || 0, airHorizH)))
      : (rampH ? rampPitchH : (brk ? -0.036 : (thr > 0 ? 0.022 : 0)));
    hs.pitch += (targetPitchH - hs.pitch) * Math.min(1, dt * (hs.airborne ? 6.5 : 8.5));
    hs.landDip = (hs.landDip || 0) * Math.exp(-6.5 * dt);

    v.wheelAng -= (hs.speed / 0.30 + burnout * 24) * dt;
    for (var wi = 0; wi < v.wheels.length; wi++) v.wheels[wi].rotation.x = v.wheelAng;
    var lean = (isBike || isMoto || isTrike) ? -hs.steer * Math.min(Math.abs(hs.speed), 14) * (isTrike ? 0.015 : 0.025) : 0;
    v.bikeBody.rotation.x = hs.pitch;
    v.bikeBody.rotation.z = lean;
    v.bikeBody.position.y = -(hs.landDip || 0) * 0.14;
    v.g.position.set(v.x, hs.y, v.z);
    v.g.rotation.y = v.yaw;

    // Position player mechanic cleanly seated on bike or moto with bent knees & hands on handlebars!
    if (isBike || isMoto) {
      v.phase += dt * Math.abs(hs.speed) * 2.1;
      var gy = hs.y;
      if (mech.setRidePose) {
        mech.setRidePose(v.x, gy + (isBike ? 0.14 : 0.12), v.z, v.yaw, v.kind, hs.steer, v.phase, lean);
      } else {
        mech.setPose(v.x, gy + (isBike ? 0.38 : 0.34), v.z, v.yaw, 0.82);
      }
    }
  }

  // === Profile Customization (Name + Outfit Color, saved & synced online) ===
  var startNameInput = $('start-name-input');
  var cfgNameInput = $('cfg-name-input');
  var btnCfgSaveName = $('btn-cfg-save-name');
  var startSwatchHost = $('start-outfit-swatches');
  var cfgSwatchHost = $('cfg-outfit-swatches');
  var MP_NAME_STORAGE_KEY = 'oficina_uno_mp_name_v1';

  function toCssHex(num) {
    return '#' + ('000000' + (num >>> 0).toString(16)).slice(-6);
  }
  function getStoredPlayerName() {
    try { return (localStorage.getItem(MP_NAME_STORAGE_KEY) || '').trim(); } catch (_e) { return ''; }
  }
  function syncProfileInputs() {
    var curName = getStoredPlayerName() || (mp && mp.getStatus ? mp.getStatus().selfName : '');
    if (curName === 'Você') curName = '';
    if (startNameInput && document.activeElement !== startNameInput) startNameInput.value = curName;
    if (cfgNameInput && document.activeElement !== cfgNameInput) cfgNameInput.value = curName;
    if (mpNameInput && document.activeElement !== mpNameInput) mpNameInput.value = curName;
  }
  function applyOutfitSelection(idx, announce) {
    if (!outfits[idx]) return;
    outfitIdx = idx;
    var o = outfits[outfitIdx];
    if (mech.setOutfit) mech.setOutfit(o.overall, o.shirt, o.cap);
    refreshOutfitSwatches();
    saveGame(true);
    if (mp && mp.sendState) {
      mp.sendState({
        x: mech.state.x, y: mech.state.y || 0, z: mech.state.z, yaw: mech.state.yaw || 0,
        speed: mech.state.speed || 0,
        crouching: !!(mech.isCrouching && mech.isCrouching()),
        airborne: !!mech.state.airborne,
        weapon: weapons.equipped || null,
        dead: !!playerDead,
        driving: !!driving,
        vehicleKind: driving ? (activeKind === "uno" ? "car" : (hijacked ? hijacked.kind : "car")) : null,
        vehicleModel: driving ? (activeKind === "uno" ? "uno" : (hijacked ? hijacked.model : "car")) : null,
        vehicleColor: (driving && activeKind === "uno") ? 0x5E1418 : 0x334155,
        vehX: driving ? (activeKind === "uno" ? uno.state.x : (hijacked ? hijacked.x : mech.state.x)) : mech.state.x,
        vehY: driving ? (activeKind === "uno" ? uno.state.y : (hijackedState.y || 0)) : (mech.state.y || 0),
        vehZ: driving ? (activeKind === "uno" ? uno.state.z : (hijacked ? hijacked.z : mech.state.z)) : mech.state.z,
        vehYaw: driving ? (activeKind === "uno" ? uno.state.yaw : (hijacked ? hijacked.yaw : mech.state.yaw)) : (mech.state.yaw || 0),
        vehSpeed: driving ? (activeKind === "uno" ? uno.state.speed : hijackedState.speed) : 0,
        outfit: { overall: o.overall, shirt: o.shirt, cap: o.cap },
      }, true);
    }
    if (announce) showMsg('Roupa: ' + o.name, 1.8);
  }
  function buildSwatchButtons(host) {
    if (!host) return;
    host.innerHTML = '';
    for (var i = 0; i < outfits.length; i++) {
      (function (idx) {
        var o = outfits[idx];
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'outfit-swatch' + (idx === outfitIdx ? ' active' : '');
        btn.title = o.name;
        btn.setAttribute('data-outfit-idx', String(idx));
        var topS = document.createElement('span');
        topS.style.background = toCssHex(o.shirt);
        var botS = document.createElement('span');
        botS.style.background = toCssHex(o.overall);
        btn.appendChild(topS);
        btn.appendChild(botS);
        btn.addEventListener('click', function () {
          sound.unlock();
          sound.playBeep(760, 0.08);
          applyOutfitSelection(idx, started);
        });
        host.appendChild(btn);
      })(i);
    }
  }
  function refreshOutfitSwatches() {
    var nodes = document.querySelectorAll('.outfit-swatch');
    for (var i = 0; i < nodes.length; i++) {
      var ni = Number(nodes[i].getAttribute('data-outfit-idx'));
      if (ni === outfitIdx) nodes[i].classList.add('active');
      else nodes[i].classList.remove('active');
    }
  }
  function saveProfileName(raw, silent) {
    var nm = String(raw || '').trim().slice(0, 16);
    if (!nm) return false;
    try { localStorage.setItem(MP_NAME_STORAGE_KEY, nm); } catch (_e) {}
    if (mp && mp.setPlayerName) mp.setPlayerName(nm);
    if (startNameInput) startNameInput.value = nm;
    if (cfgNameInput) cfgNameInput.value = nm;
    if (mpNameInput) mpNameInput.value = nm;
    if (!silent) showMsg('Nome salvo: ' + nm, 1.8);
    return true;
  }

  buildSwatchButtons(startSwatchHost);
  buildSwatchButtons(cfgSwatchHost);
  syncProfileInputs();

  if (btnCfgSaveName && cfgNameInput) {
    btnCfgSaveName.addEventListener('click', function () {
      sound.unlock();
      if (saveProfileName(cfgNameInput.value, false) && typeof renderMpPlayers === 'function') {
        renderMpPlayers();
      }
    });
    cfgNameInput.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.key === 'Enter') {
        saveProfileName(cfgNameInput.value, false);
        cfgNameInput.blur();
      }
    });
  }
  if (startNameInput) {
    startNameInput.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.key === 'Enter') startNameInput.blur();
    });
  }

  // === Controls Binding ===
  $('btn-play').addEventListener('click', function () {
    sound.unlock();
    if (startNameInput && startNameInput.value.trim()) {
      saveProfileName(startNameInput.value, true);
    }
    started = true;
    startOverlay.classList.add('hidden');
    if (savedDrivingUno) {
      driving = true;
      activeKind = 'uno';
      carCamMode = 'fp'; fpLookYaw = 0; fpLookPitch = 0;
      if (cockpit) cockpit.resetLook();
      mech.setVisible(false); syncMechWeapon();
      camYaw = uno.state.yaw;
      camDist = 6.0;
      savedDrivingUno = false;
      showMsg('Progresso restaurado — você está no seu Fiat Uno-S!', 3.2);
    } else if (savedRestored) {
      showMsg('Progresso restaurado de onde você parou!', 3.0);
    } else {
      showMsg('Seu Uno-S está logo ao lado! E: Entrar · Espaço: Drift/Freio', 3.8);
    }
    syncUI();
  });

  btnEnter.addEventListener('click', function () { toggleEnterCar(); saveGame(true); });
  $('btn-exit-car').addEventListener('click', function () { toggleEnterCar(); saveGame(true); });
  btnHood.addEventListener('click', toggleHood);
  btnOil.addEventListener('click', function () { doOil(); saveGame(true); });
  btnWater.addEventListener('click', function () { doWater(); saveGame(true); });
  btnAir.addEventListener('click', function () { doAir(); saveGame(true); });
  btnRepair.addEventListener('click', function () { doRepair(); saveGame(true); });
  if (btnRest) btnRest.addEventListener('click', doRest);
  btnPoiA.addEventListener('click', function () { handlePoiAction(0); });
  btnPoiB.addEventListener('click', function () { handlePoiAction(1); });
  function bindClick(id, fn) { var el = $(id); if (el) el.addEventListener('click', fn); }
  // Loja de Conveniência (Posto Sol)
  bindClick('btn-cv-monster',  function () { buyStoreItem('cv_monster'); });
  bindClick('btn-cv-mango',    function () { buyStoreItem('cv_mango'); });
  bindClick('btn-cv-redbull',  function () { buyStoreItem('cv_redbull'); });
  bindClick('btn-cv-coca',     function () { buyStoreItem('cv_coca'); });
  bindClick('btn-cv-doritos',  function () { buyStoreItem('cv_doritos'); });
  bindClick('btn-cv-snickers', function () { buyStoreItem('cv_snickers'); });
  bindClick('btn-cv-coffee',   function () { buyStoreItem('cv_coffee'); });
  bindClick('btn-cv-water',    function () { buyStoreItem('cv_water'); });
  bindClick('btn-cv-oil',      function () { buyStoreItem('cv_oil'); });
  // Mercado
  bindClick('btn-mk-coca',     function () { buyStoreItem('mk_coca'); });
  bindClick('btn-mk-guarana',  function () { buyStoreItem('mk_guarana'); });
  bindClick('btn-mk-arroz',    function () { buyStoreItem('mk_arroz'); });
  bindClick('btn-mk-feijao',   function () { buyStoreItem('mk_feijao'); });
  bindClick('btn-mk-doritos',  function () { buyStoreItem('mk_doritos'); });
  bindClick('btn-mk-lacta',    function () { buyStoreItem('mk_lacta'); });
  bindClick('btn-mk-oreo',     function () { buyStoreItem('mk_oreo'); });
  bindClick('btn-mk-leite',    function () { buyStoreItem('mk_leite'); });
  bindClick('btn-mk-crystal',  function () { buyStoreItem('mk_crystal'); });
  bindClick('btn-mk-redbull',  function () { buyStoreItem('mk_redbull'); });
  bindClick('btn-mk-bosch',    function () { buyStoreItem('mk_bosch'); });
  // Loja de Roupas
  bindClick('btn-rp-nike',    function () { buyBrandOutfit('Nike Tech', 0, 180); });
  bindClick('btn-rp-adidas',  function () { buyBrandOutfit('Adidas Classic', 1, 150); });
  bindClick('btn-rp-puma',    function () { buyBrandOutfit('Puma Street', 2, 140); });
  bindClick('btn-rp-lacoste', function () { buyBrandOutfit('Lacoste Polo', 3, 210); });
  bindClick('btn-rp-tommy',   function () { buyBrandOutfit('Tommy Hilfiger', 4, 195); });
  bindClick('btn-rp-reserva', function () { buyBrandOutfit('Reserva Casual', 5, 165); });
  $('btn-fuel-10').addEventListener('click', function () {
    doFuel(activeKind === 'moto' ? 5 : 10); saveGame(true);
  });
  $('btn-fuel-20').addEventListener('click', function () {
    doFuel(activeKind === 'moto' ? 10 : 20); saveGame(true);
  });
  $('btn-fuel-full').addEventListener('click', function () { doFuel(45); saveGame(true); });
  btnLights.addEventListener('click', function () {
    sound.unlock();
    uno.state.lightsOn = !uno.state.lightsOn;
    sound.playBeep(640, 0.06);
    syncUI();
    saveGame(true);
  });
  if (btnCamMode) btnCamMode.addEventListener('click', function (e) { e.stopPropagation(); sound.unlock(); toggleCarCamMode(); });
  $('btn-horn').addEventListener('pointerdown', function (e) {
    e.stopPropagation(); sound.unlock(); sound.playHorn();
    if (cockpit && isFirstPersonActive()) cockpit.triggerHorn();
  });
  if (btnJump) btnJump.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); doJump(); });
  if (btnCrouch) btnCrouch.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); doCrouch(); });
  if (btnPunch) btnPunch.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); doPunch(); });
  if (btnPush) btnPush.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); doPush(); });
  if (btnCarry) btnCarry.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); doCarryToggle(); });
  if (btnWeapon) btnWeapon.addEventListener("pointerdown", function (e) { e.preventDefault(); e.stopPropagation(); cycleWeapon(); });
  if (hudWeapon) hudWeapon.addEventListener("click", function (e) { e.stopPropagation(); cycleWeapon(); });
  if (btnShoot) {
    btnShoot.addEventListener("pointerdown", function (e) { e.preventDefault(); e.stopPropagation(); shootHeld = true; doShoot(); });
    window.addEventListener("pointerup", function () { shootHeld = false; });
    window.addEventListener("pointercancel", function () { shootHeld = false; });
  }
  if (btnRespawn) btnRespawn.addEventListener("click", respawnPlayer);
  if (btnLeaveRide) btnLeaveRide.addEventListener("click", function () { if (mp) mp.leaveRide(); });
  if (btnMp && mpModal) {
    btnMp.addEventListener("click", function () {
      sound.unlock();
      if (mp) {
        var stNow = mp.getStatus();
        if (mpNameInput) mpNameInput.value = stNow.selfName || "";
        if (mpServerInput) mpServerInput.value = stNow.serverUrl || "";
        if (mpRoomInput) mpRoomInput.value = (stNow.room && stNow.room !== "mundo-principal") ? stNow.room : "";
      }
      renderMpStatus();
      renderMpPlayers();
      mpModal.style.display = "flex";
    });
  }
  if (btnCloseMp && mpModal) btnCloseMp.addEventListener("click", function () { mpModal.style.display = "none"; });
  if (mpModal) mpModal.addEventListener("click", function (e) { if (e.target === mpModal) mpModal.style.display = "none"; });
  if (btnMpSaveName && mpNameInput) {
    btnMpSaveName.addEventListener("click", function () {
      if (!mp) return;
      var nm = mpNameInput.value.trim();
      if (!nm) return;
      saveProfileName(nm, false);
      renderMpPlayers();
    });
  }
  if (btnMpConnect) {
    var connectCustomMp = function () {
      if (!mp) return;
      var srv = mpServerInput ? mpServerInput.value.trim() : "";
      var rm = mpRoomInput ? mpRoomInput.value.trim() : "";
      if (mp.setRoom) mp.setRoom(rm);
      if (mp.setServerUrl) mp.setServerUrl(srv);
      showMsg(srv ? ("Conectando em " + srv + "...") : "Reconectando no servidor padrão...", 2.2);
      renderMpStatus();
    };
    btnMpConnect.addEventListener("click", connectCustomMp);
    if (mpServerInput) mpServerInput.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter") connectCustomMp(); });
    if (mpRoomInput) mpRoomInput.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter") connectCustomMp(); });
  }
  if (btnMpTermux) {
    btnMpTermux.addEventListener("click", function () {
      if (!mp || !mp.setServerUrl) return;
      var localUrl = "http://127.0.0.1:3000";
      if (mpServerInput) mpServerInput.value = localUrl;
      if (mpRoomInput && mp.setRoom) mp.setRoom(mpRoomInput.value.trim());
      mp.setServerUrl(localUrl);
      showMsg("Conectando no Termux local (127.0.0.1:3000)...", 2.2);
      renderMpStatus();
    });
  }
  if (btnMpDefaultSrv) {
    btnMpDefaultSrv.addEventListener("click", function () {
      if (!mp || !mp.setServerUrl) return;
      if (mpServerInput) mpServerInput.value = "";
      if (mpRoomInput) mpRoomInput.value = "";
      if (mp.setRoom) mp.setRoom("");
      mp.setServerUrl("");
      showMsg("Voltando ao servidor padrão...", 2.0);
      renderMpStatus();
    });
  }
  if (btnMpCopy) {
    btnMpCopy.addEventListener("click", function () {
      if (!mp || !mp.getShareUrl) return;
      var link = mp.getShareUrl();
      if (!link) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link).then(function () {
          showMsg("Link copiado: " + link, 2.6);
        }).catch(function () {
          showMsg("Link: " + link, 3.2);
        });
      } else {
        showMsg("Link: " + link, 3.2);
      }
    });
  }
  if (btnMpSendChat && mpChatInput) {
    var sendChatAction = function () {
      if (!mp) return;
      var txt = mpChatInput.value.trim();
      if (!txt) return;
      mp.sendChat(txt);
      mpChatInput.value = "";
    };
    btnMpSendChat.addEventListener("click", sendChatAction);
    mpChatInput.addEventListener("keydown", function (e) {
      e.stopPropagation();
      if (e.key === "Enter") sendChatAction();
    });
  }
  if (btnMpLeaveGrp) {
    btnMpLeaveGrp.addEventListener("click", function () {
      if (mp) mp.leaveGroup();
      showMsg("Você saiu do grupo.", 1.6);
      renderMpPlayers();
    });
  }
  var emoteBtns = document.querySelectorAll(".mp-emote-btn");
  for (var ei = 0; ei < emoteBtns.length; ei++) {
    (function (b) {
      b.addEventListener("click", function () {
        if (mp) mp.sendChat(b.getAttribute("data-msg") || "E aí!");
      });
    })(emoteBtns[ei]);
  }
  if (btnBuyPistol) btnBuyPistol.addEventListener("click", function () { buyWeaponOrAmmo("pistol"); });
  if (btnBuyShotgun) btnBuyShotgun.addEventListener("click", function () { buyWeaponOrAmmo("shotgun"); });
  if (btnBuySmg) btnBuySmg.addEventListener("click", function () { buyWeaponOrAmmo("smg"); });
  if (btnBuyHeal) btnBuyHeal.addEventListener("click", buyHealItem);

  function handleToggleMute() {
    sound.unlock();
    sound.setMuted(!sound.muted);
    btnMute.textContent = sound.muted ? 'Som: OFF' : 'Som: ON';
    saveGame(true);
  }
  function handleToggleQuality() {
    liteMode = !liteMode;
    bloomAutoDisabled = liteMode;
    dynamicDpr = liteMode ? (isLowMidMobile ? 0.85 : (isMobile ? 1.0 : 1.0)) : (isLowMidMobile ? 1.0 : (isMobile ? 1.25 : Math.min(window.devicePixelRatio || 1, 1.5)));
    renderer.shadowMap.enabled = !liteMode && !isSoftwareGl;
    if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
    renderer.setPixelRatio(getTargetPixelRatio());
    if (composer) composer.setPixelRatio(renderer.getPixelRatio());
    btnQuality.textContent = liteMode ? 'Gráf: Leve' : 'Gráf: Alto';
    showMsg(liteMode ? 'Modo desempenho leve ativado.' : 'Sombras suaves e faróis ativados.', 2.0);
    saveGame(true);
  }

  btnMute.addEventListener('click', handleToggleMute);
  btnQuality.addEventListener('click', handleToggleQuality);

  function openMusicModal() {
    sound.unlock();
    if (settingsModal) settingsModal.style.display = "none";
    if (musicModal) musicModal.style.display = "flex";
    renderMusicList();
  }
  if (btnMusic) btnMusic.addEventListener("click", openMusicModal);
  if (btnOpenMusic) btnOpenMusic.addEventListener("click", openMusicModal);
  if (btnCloseMusic && musicModal) {
    btnCloseMusic.addEventListener("click", function () { musicModal.style.display = "none"; });
  }
  if (musicModal) {
    musicModal.addEventListener("click", function (e) {
      if (e.target === musicModal) musicModal.style.display = "none";
    });
  }
  if (btnMusicUpload && musicFileInput) {
    btnMusicUpload.addEventListener("click", function () {
      sound.unlock();
      musicFileInput.value = "";
      musicFileInput.click();
    });
    musicFileInput.addEventListener("change", function () {
      addUploadedMusicFiles(musicFileInput.files);
    });
  }
  if (btnMusicShuffle) {
    btnMusicShuffle.addEventListener("click", function () {
      musicShuffle = !musicShuffle;
      shuffleBag.length = 0;
      btnMusicShuffle.textContent = musicShuffle ? "Aleatório: ON" : "Aleatório: OFF";
      showMsg(musicShuffle ? "Músicas em ordem aleatória." : "Músicas em ordem da lista.", 1.8);
    });
  }
  if (btnMusicNext) {
    btnMusicNext.addEventListener("click", function () {
      sound.unlock();
      if (musicTracks.length === 0) {
        showMsg("Adicione músicas primeiro!", 1.8);
        return;
      }
      assignTracksToCars(true);
      soundAudioTimer = 0;
      showMsg("Nova música sorteada para os carros de som!", 1.8);
    });
  }
  if (btnMusicClear) {
    btnMusicClear.addEventListener("click", function () {
      for (var i = 0; i < musicTracks.length; i++) {
        try { URL.revokeObjectURL(musicTracks[i].url); } catch (_e) {}
      }
      musicTracks.length = 0;
      shuffleBag.length = 0;
      clearTracksDB();
      renderMusicList();
      assignTracksToCars(true);
      soundAudioTimer = 0;
      showMsg("Lista de músicas limpa.", 1.8);
    });
  }
  if (musicVolumeEl) {
    musicVolumeEl.addEventListener("input", function () {
      musicVolume = Math.max(0, Math.min(1, Number(musicVolumeEl.value) / 100));
      if (musicVolLbl) musicVolLbl.textContent = Math.round(musicVolume * 100) + "%";
    });
  }
  loadTracksFromDB();
    if (btnSettings && settingsModal) {
    btnSettings.addEventListener('click', function () {
      sound.unlock();
      syncProfileInputs();
      refreshOutfitSwatches();
      settingsModal.style.display = 'flex';
    });
  }
  if (btnCloseSettings && settingsModal) {
    btnCloseSettings.addEventListener('click', function () {
      settingsModal.style.display = 'none';
      if (btnRestart) {
        btnRestart.classList.remove('confirm');
        btnRestart.textContent = 'Reiniciar Partida';
      }
      if (restartArmTimer) { clearTimeout(restartArmTimer); restartArmTimer = 0; }
    });
  }
  if (settingsModal) {
    settingsModal.addEventListener('click', function (e) {
      if (e.target === settingsModal && btnCloseSettings) btnCloseSettings.click();
    });
  }
  if (btnSaveNow) {
    btnSaveNow.addEventListener('click', function () {
      sound.unlock();
      saveGame(false);
    });
  }
  if (btnRestart) {
    btnRestart.addEventListener('click', function () {
      sound.unlock();
      if (!btnRestart.classList.contains('confirm')) {
        btnRestart.classList.add('confirm');
        btnRestart.textContent = 'Confirmar? (toque de novo)';
        if (restartArmTimer) clearTimeout(restartArmTimer);
        restartArmTimer = setTimeout(function () {
          btnRestart.classList.remove('confirm');
          btnRestart.textContent = 'Reiniciar Partida';
          restartArmTimer = 0;
        }, 3500);
        return;
      }
      resetGame();
    });
  }

  // Auto-save reliably on app background / exit / close
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      if (started) saveGame(true);
    } else {
      lastTime = performance.now();
    }
  });
  window.addEventListener('pagehide', function () { if (started) saveGame(true); });
  window.addEventListener('beforeunload', function () { if (started) saveGame(true); });

  function bindHold(id, prop) {
    var el = $(id);
    if (!el) return;
    var down = function (e) { e.preventDefault(); e.stopPropagation(); sound.unlock(); touchDrive[prop] = true; el.classList.add('pressed'); };
    var up = function () { touchDrive[prop] = false; el.classList.remove('pressed'); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
  }
  bindHold('btn-gas', 'fwd');
  bindHold('btn-brake', 'back');
  bindHold('btn-hb', 'brake');

  // Tactile Virtual Steering Joystick (drag anywhere inside circle — tilts wheel icon & steers smoothly)
  var dJoyBase = $('drive-joy-base');
  var dJoyKnob = $('drive-joy-knob');
  var dJoyId = null;
  dJoyBase.addEventListener('pointerdown', function (e) {
    e.preventDefault(); e.stopPropagation(); sound.unlock();
    dJoyId = e.pointerId;
    dJoyBase.classList.add('active');
    if (dJoyBase.setPointerCapture) { try { dJoyBase.setPointerCapture(e.pointerId); } catch (_e) {} }
    updateDriveJoy(e);
  });
  dJoyBase.addEventListener('pointermove', function (e) { if (e.pointerId === dJoyId) updateDriveJoy(e); });
  function endDriveJoy(e) {
    if (e.pointerId === dJoyId) {
      dJoyId = null; driveJoyX = 0;
      dJoyBase.classList.remove('active');
      dJoyKnob.style.transform = 'translate(0px, 0px) rotate(0deg)';
    }
  }
  dJoyBase.addEventListener('pointerup', endDriveJoy);
  dJoyBase.addEventListener('pointercancel', endDriveJoy);
  dJoyBase.addEventListener('lostpointercapture', endDriveJoy);
  function updateDriveJoy(e) {
    var rect = dJoyBase.getBoundingClientRect();
    var cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    var dx = e.clientX - cx, dy = e.clientY - cy;
    var maxR = rect.width * 0.36;
    var d = Math.hypot(dx, dy);
    if (d > maxR) { dx = (dx / d) * maxR; dy = (dy / d) * maxR; }
    var normX = dx / maxR;
    var tiltDeg = Math.round(normX * 48);
    dJoyKnob.style.transform = 'translate(' + dx + 'px,' + dy + 'px) rotate(' + tiltDeg + 'deg)';
    // Deadzone + smooth progressive curve; negate X so LEFT = +1 (turn left), RIGHT = -1 (turn right)
    var absX = Math.abs(normX);
    driveJoyX = absX < 0.06 ? 0 : -Math.sign(normX) * Math.pow((absX - 0.06) / 0.94, 1.18);
  }

  var joyBase = $('joy-base');
  var joyKnob = $('joy-knob');
  var joyId = null;
  joyBase.addEventListener('pointerdown', function (e) {
    e.stopPropagation(); sound.unlock();
    joyId = e.pointerId;
    if (joyBase.setPointerCapture) { try { joyBase.setPointerCapture(e.pointerId); } catch (_e) {} }
    updateJoy(e);
  });
  joyBase.addEventListener('pointermove', function (e) { if (e.pointerId === joyId) updateJoy(e); });
  function endJoy(e) {
    if (e.pointerId === joyId) {
      joyId = null; joyVec.x = 0; joyVec.y = 0;
      joyKnob.style.transform = 'translate(0px, 0px)';
    }
  }
  joyBase.addEventListener('pointerup', endJoy);
  joyBase.addEventListener('pointercancel', endJoy);
  function updateJoy(e) {
    var rect = joyBase.getBoundingClientRect();
    var cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    var dx = e.clientX - cx, dy = e.clientY - cy;
    var maxR = rect.width * 0.4;
    var d = Math.hypot(dx, dy);
    if (d > maxR) { dx = (dx / d) * maxR; dy = (dy / d) * maxR; }
    joyKnob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    joyVec.x = dx / maxR; joyVec.y = dy / maxR;
  }

  var lookId = null, lx = 0, ly = 0;
  var lookDownX = 0, lookDownY = 0, lookMoved = false;
  renderer.domElement.addEventListener('pointerdown', function (e) {
    lookDownX = e.clientX; lookDownY = e.clientY; lookMoved = false;
    sound.unlock(); lookId = e.pointerId; lx = e.clientX; ly = e.clientY;
  });
  window.addEventListener('pointermove', function (e) {
    if (e.pointerId !== lookId || !started) return;
    if (Math.hypot(e.clientX - lookDownX, e.clientY - lookDownY) > 10) lookMoved = true;
    if (isFirstPersonActive()) {
      fpLookYaw = Math.max(-1.25, Math.min(1.25, fpLookYaw - (e.clientX - lx) * 0.0048));
      fpLookPitch = Math.max(-0.32, Math.min(0.38, fpLookPitch - (e.clientY - ly) * 0.0038));
    } else {
      camYaw -= (e.clientX - lx) * 0.0055;
      camPitch = Math.max(0.06, Math.min(0.95, camPitch + (e.clientY - ly) * 0.0045));
    }
    lx = e.clientX; ly = e.clientY;
    lastMouseLook = elapsed;
  });
  window.addEventListener("pointerup", function (e) {
    if (e.pointerId === lookId) {
      if (started && !driving && !playerDead && !lookMoved && weapons.equipped && e.target === renderer.domElement) {
        doShoot();
      }
      lookId = null;
    }
  });
  window.addEventListener('pointercancel', function (e) { if (e.pointerId === lookId) lookId = null; });

  window.addEventListener('keydown', function (e) {
    var tgtTag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : '';
    if (tgtTag === 'INPUT' || tgtTag === 'TEXTAREA') return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) >= 0) e.preventDefault();
    var first = !keys[e.code];
    keys[e.code] = true;
    if (!started || !first) return;
    sound.unlock();
    if (e.code === 'KeyE') toggleEnterCar();
    else if (e.code === 'KeyC') toggleHood();
    else if (e.code === 'KeyL' && driving) { uno.state.lightsOn = !uno.state.lightsOn; syncUI(); }
    else if (e.code === 'KeyH' && driving) {
      sound.playHorn();
      if (cockpit && isFirstPersonActive()) cockpit.triggerHorn();
    }
    else if (e.code === 'KeyV' && driving) toggleCarCamMode();
    else if (!driving && e.code === 'Space') doJump();
    else if (!driving && e.code === 'KeyX') doCrouch();
    else if (!driving && e.code === "KeyF") { if (weapons.equipped) doShoot(); else doPunch(); }
    else if (!driving && e.code === "Tab") { e.preventDefault(); cycleWeapon(); }
    else if (!driving && e.code === "Digit1") selectWeapon(null);
    else if (!driving && e.code === "Digit2") selectWeapon("pistol");
    else if (!driving && e.code === "Digit3") selectWeapon("shotgun");
    else if (!driving && e.code === "Digit4") selectWeapon("smg");
    else if (!driving && e.code === 'KeyG') doPush();
    else if (!driving && e.code === 'KeyQ') doCarryToggle();
  });
  window.addEventListener('keyup', function (e) { keys[e.code] = false; });

  window.addEventListener('resize', function () {
    var rw = window.innerWidth, rh = window.innerHeight;
    camera.aspect = rw / rh;
    camera.updateProjectionMatrix();
    renderer.setSize(rw, rh);
    if (composer) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(rw, rh);
    }
    if (bloomPass) {
      bloomPass.resolution.set(Math.max(1, Math.floor(rw / 4)), Math.max(1, Math.floor(rh / 4)));
    }
  });

  // === Main Loop ===
  var lastTime = performance.now();
  var hudTimer = 0;
  var camTgt = new THREE.Vector3();
  var camWant = new THREE.Vector3();
  var frameId = 0;

  function afterDraw(cb) {
    var gl = renderer.getContext();
    var sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    var poll = function () {
      var st = sync && gl.getSyncParameter ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (sync && st === gl.UNSIGNALED) frameId = window.setTimeout(poll, 6);
      else {
        if (sync && gl.deleteSync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 6);
  }

  function drawMinimap(focus) {
    if (!minimapCtx || !minimapCanvas) return;
    var ctx = minimapCtx;
    var W = minimapCanvas.width, H = minimapCanvas.height;
    var cx = W / 2, cy = H / 2;
    var scale = 0.85; // pixels per world meter (~150m visible span)

    // Deep coastal ocean base
    ctx.fillStyle = '#123e63';
    ctx.fillRect(0, 0, W, H);

    var px = focus.x, pz = focus.z;
    function toMX(wx) { return cx + (wx - px) * scale; }
    function toMY(wz) { return cy + (wz - pz) * scale; }

    var coast = world.getCoastalInfo ? world.getCoastalInfo() : {
      city1: { x1: -86, z1: -94, x2: 106, z2: 98 },
      city2: { x1: 234, z1: -94, x2: 298, z2: 98 },
      beachW: 24,
      bridge: { x1: 106, x2: 234, z: 2, w: 14 },
    };

    // Golden sand beaches around City 1 & City 2
    ctx.fillStyle = '#d9b86c';
    [coast.city1, coast.city2].forEach(function (c) {
      var bw = coast.beachW;
      ctx.fillRect(toMX(c.x1 - bw), toMY(c.z1 - bw), (c.x2 - c.x1 + bw * 2) * scale, (c.z2 - c.z1 + bw * 2) * scale);
    });

    // City 1 & City 2 urban land blocks + street grids
    function drawIslandStreets(c) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(toMX(c.x1), toMY(c.z1), (c.x2 - c.x1) * scale, (c.z2 - c.z1) * scale);
      ctx.fillStyle = '#2b241f';
      ctx.fill();
      ctx.clip();

      ctx.fillStyle = '#4b4d52';
      var xBase = Math.floor((c.x1 + 22) / 64) * 64 - 22;
      for (var rx = xBase; rx <= c.x2 + 64; rx += 64) {
        var mx = toMX(rx);
        ctx.fillRect(mx - 7 * scale, toMY(c.z1), 14 * scale, (c.z2 - c.z1) * scale);
      }
      var zBase = Math.floor((c.z1 - 2) / 32) * 32 + 2;
      for (var rz = zBase; rz <= c.z2 + 32; rz += 32) {
        var mz = toMY(rz);
        ctx.fillRect(toMX(c.x1), mz - 7 * scale, (c.x2 - c.x1) * scale, 14 * scale);
      }

      ctx.strokeStyle = 'rgba(218, 165, 32, 0.55)';
      ctx.lineWidth = 1;
      for (var rx2 = xBase; rx2 <= c.x2 + 64; rx2 += 64) {
        var mx2 = toMX(rx2);
        ctx.beginPath(); ctx.moveTo(mx2, toMY(c.z1)); ctx.lineTo(mx2, toMY(c.z2)); ctx.stroke();
      }
      for (var rz2 = zBase; rz2 <= c.z2 + 32; rz2 += 32) {
        var mz2 = toMY(rz2);
        ctx.beginPath(); ctx.moveTo(toMX(c.x1), mz2); ctx.lineTo(toMX(c.x2), mz2); ctx.stroke();
      }
      ctx.restore();
    }
    drawIslandStreets(coast.city1);
    drawIslandStreets(coast.city2);

    // Grand Coastal Suspension Bridge spanning the ocean channel!
    var br = coast.bridge;
    ctx.fillStyle = '#5c5e63';
    ctx.fillRect(toMX(br.x1), toMY(br.z - br.w / 2), (br.x2 - br.x1) * scale, br.w * scale);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(toMX(br.x1), toMY(br.z - br.w / 2), (br.x2 - br.x1) * scale, br.w * scale);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.75)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(toMX(br.x1), toMY(br.z));
    ctx.lineTo(toMX(br.x2), toMY(br.z));
    ctx.stroke();

    // Draw blue Bus Stop markers (Pontos de Ônibus)
    var bStops = world.getBusStops ? world.getBusStops() : [];
    for (var bsi = 0; bsi < bStops.length; bsi++) {
      var bs = bStops[bsi];
      var bsx = toMX(bs.x), bsy = toMY(bs.z);
      if (bsx < 2 || bsx > W - 2 || bsy < 2 || bsy > H - 2) continue;
      ctx.fillStyle = "#0284c7";
      ctx.fillRect(bsx - 2.6, bsy - 2.6, 5.2, 5.2);
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 0.9;
      ctx.strokeRect(bsx - 2.6, bsy - 2.6, 5.2, 5.2);
    }

    // Draw traffic vehicle dots
    var vehs = traffic.getVehicles ? traffic.getVehicles() : [];
    for (var vi = 0; vi < vehs.length; vi++) {
      var v = vehs[vi];
      if (v.playerDriven) continue;
      var vx = toMX(v.x), vy = toMY(v.z);
      if (vx < 2 || vx > W - 2 || vy < 2 || vy > H - 2) continue;
      if (v.hasSoundSystem) {
        ctx.fillStyle = Math.floor(elapsed * 6 + vi) % 2 === 0 ? "#ec4899" : "#facc15";
        ctx.beginPath(); ctx.arc(vx, vy, 3.2, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 0.8; ctx.stroke();
      } else       if (v.isPolice) {
        ctx.fillStyle = Math.floor(elapsed * 8) % 2 === 0 ? '#3b82f6' : '#ef4444';
        ctx.fillRect(vx - 2.6, vy - 2.6, 5.2, 5.2);
      } else if (v.model === 'bus') {
        ctx.fillStyle = '#60a5fa';
        ctx.fillRect(vx - 3.0, vy - 2.2, 6.0, 4.4);
      } else if (v.model === 'tractor') {
        ctx.fillStyle = '#a3e635';
        ctx.fillRect(vx - 2.3, vy - 2.3, 4.6, 4.6);
      } else if (v.model === 'trike') {
        ctx.fillStyle = '#22d3ee';
        ctx.fillRect(vx - 1.8, vy - 1.8, 3.6, 3.6);
      } else {
        ctx.fillStyle = v.kind === 'moto' ? '#fb923c' : v.kind === 'bike' ? '#4ade80' : '#d1d5db';
        ctx.fillRect(vx - 1.5, vy - 1.5, 3, 3);
      }
    }

    // Draw dismounted uniformed police officers on minimap
    var cops = traffic.getPoliceOfficers ? traffic.getPoliceOfficers() : [];
    for (var ci = 0; ci < cops.length; ci++) {
      var copM = cops[ci];
      if (copM.fallen) continue;
      var cxM = toMX(copM.x), cyM = toMY(copM.z);
      if (cxM < 2 || cxM > W - 2 || cyM < 2 || cyM > H - 2) continue;
      ctx.fillStyle = Math.floor(elapsed * 10 + ci) % 2 === 0 ? "#ef4444" : "#38bdf8";
      ctx.beginPath(); ctx.arc(cxM, cyM, 2.3, 0, Math.PI * 2); ctx.fill();
    }
        // Draw color-coded POI badges (Oficina, Posto, Mercado, Banco, Roupas, Garagem)
    var poiList = world.getPOIs ? world.getPOIs() : [];
    var poiStyle = {
      oficina: { bg: '#f2b705', ch: 'O', fg: '#191410' },
      posto:   { bg: '#ef4444', ch: 'P', fg: '#ffffff' },
      mercado: { bg: '#22c55e', ch: 'M', fg: '#0c1f12' },
      banco:   { bg: '#38bdf8', ch: 'B', fg: '#0c1f2e' },
      roupas:  { bg: '#ec4899', ch: 'R', fg: '#ffffff' },
      garagem: { bg: '#f97316', ch: 'G', fg: '#ffffff' },
      armas:   { bg: '#dc2626', ch: 'A', fg: '#ffffff' },
    };
    ctx.font = 'bold 8px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (var pi = 0; pi < poiList.length; pi++) {
      var p = poiList[pi];
      var sx = Math.max(7, Math.min(W - 7, toMX(p.x)));
      var sy = Math.max(7, Math.min(H - 7, toMY(p.z)));
      var st = poiStyle[p.kind] || poiStyle.oficina;
      ctx.fillStyle = st.bg;
      ctx.beginPath(); ctx.arc(sx, sy, 5.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = st.fg;
      ctx.fillText(st.ch, sx, sy + 0.4);
    }

    // Draw online multiplayer players on minimap
    if (mp && mp.getPlayers) {
      var mpSt = mp.getStatus();
      var mpList = mp.getPlayers();
      for (var mi = 0; mi < mpList.length; mi++) {
        var rmp = mpList[mi];
        var mxP = toMX(rmp.data.driving ? rmp.vx : rmp.x);
        var myP = toMY(rmp.data.driving ? rmp.vz : rmp.z);
        if (mxP < 3 || mxP > W - 3 || myP < 3 || myP > H - 3) continue;
        var inMyGrp = !!(mpSt.groupId && rmp.data.groupId === mpSt.groupId);
        ctx.fillStyle = inMyGrp ? "#4ade80" : "#22d3ee";
        ctx.beginPath(); ctx.arc(mxP, myP, 3.6, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = inMyGrp ? "#fef08a" : "#083344";
        ctx.lineWidth = 1.2; ctx.stroke();
      }
    }
        // Draw player's Fiat Uno-S burgundy blip when walking or driving another vehicle
    if (activeKind !== 'uno') {
      var ux = Math.max(6, Math.min(W - 6, toMX(uno.state.x)));
      var uy = Math.max(6, Math.min(H - 6, toMY(uno.state.z)));
      ctx.fillStyle = '#991b1b';
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 1.2;
      ctx.fillRect(ux - 3.5, uy - 3.5, 7, 7);
      ctx.strokeRect(ux - 3.5, uy - 3.5, 7, 7);
    }

    // Draw crisp directional player arrow in center
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-(focus.yaw || 0));
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(4.8, 5.5);
    ctx.lineTo(0, 3.0);
    ctx.lineTo(-4.8, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  var _mpOutfitBuf = { overall: 0, shirt: 0, cap: 0 };
  var _mpStateBuf = {
    x: 0, y: 0, z: 0, yaw: 0, speed: 0,
    crouching: false, airborne: false, weapon: null, dead: false,
    driving: false, vehicleKind: null, vehicleModel: null, vehicleColor: 0x5E1418,
    vehX: 0, vehY: 0, vehZ: 0, vehYaw: 0, vehSpeed: 0,
    outfit: _mpOutfitBuf,
  };
  var _drvInputBuf = { fwd: false, back: false, steer: 0, left: false, right: false, brake: false };
  var _hijackImpactBuf = { speed: 0, fromX: 0, fromZ: 0, dirX: 0, dirZ: 0, fx: null, sound: null };
  var PHYS_MAX_STEP = 1 / 60;

  function tick(now) {
    if (document.hidden) {
      lastTime = now;
      if (isSoftwareGl) setTimeout(function () { tick(performance.now()); }, 250);
      else frameId = requestAnimationFrame(tick);
      return;
    }
    var dt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
    lastTime = now;
    elapsed += dt;
    if (shootCd > 0) shootCd = Math.max(0, shootCd - dt);
    if (dmgFlashTimer > 0) {
      dmgFlashTimer = Math.max(0, dmgFlashTimer - dt);
      if (dmgFlashEl && dmgFlashTimer <= 0) dmgFlashEl.style.opacity = "0";
    }
    if (shootHeld && !driving && !playerDead && weapons.equipped === "smg" && shootCd <= 0) {
      doShoot();
    }

    var keySteer = ((keys.KeyA || keys.ArrowLeft) ? 1 : 0) - ((keys.KeyD || keys.ArrowRight) ? 1 : 0);
    var drvInput = _drvInputBuf;
    drvInput.fwd = !!(keys.KeyW || keys.ArrowUp || touchDrive.fwd);
    drvInput.back = !!(keys.KeyS || keys.ArrowDown || touchDrive.back);
    drvInput.steer = Math.abs(driveJoyX) > 0.05 ? driveJoyX : keySteer;
    drvInput.left = !!(keys.KeyA || keys.ArrowLeft);
    drvInput.right = !!(keys.KeyD || keys.ArrowRight);
    drvInput.brake = !!(keys.Space || touchDrive.brake);

    if (doorSeq) {
      doorSeq.t += dt;
      if (doorSeq.mode === 'enter') {
        var u = Math.min(1, doorSeq.t / 0.56);
        var px = doorSeq.sx + (doorSeq.tx - doorSeq.sx) * Math.min(1, u * 1.15);
        var pz = doorSeq.sz + (doorSeq.tz - doorSeq.sz) * Math.min(1, u * 1.15);
        if (doorSeq.t < 0.62) {
          var crouchIn = doorSeq.t > 0.30 ? Math.min(1, (doorSeq.t - 0.30) / 0.30) : 0;
          mech.setPose(px, world.groundY(px, pz), pz, uno.state.yaw - Math.PI / 2, crouchIn);
        } else {
          mech.setVisible(false); syncMechWeapon();
          if (!doorSeq.doorClosedPlayed) {
            doorSeq.doorClosedPlayed = true;
            uno.setDoorOpen(false);
            uno.setEntryDip(-0.65);
            sound.playDoor(false);
          }
        }
        if (doorSeq.t >= 0.96) {
          mech.clearPose(); doorSeq = null;
          driving = true; activeKind = 'uno';
          carCamMode = 'fp'; fpLookYaw = 0; fpLookPitch = 0;
          if (cockpit) cockpit.resetLook();
          camYaw = uno.state.yaw; camDist = 6.0;
          showMsg('Uno-S ligado! Espaço/Freio M. + Acel.: Queimar pneu!', 2.8);
          syncUI();
        }
      } else {
        var uE = Math.min(1, Math.max(0, (doorSeq.t - 0.16) / 0.42));
        var ex = doorSeq.sx + (doorSeq.tx - doorSeq.sx) * uE;
        var ez = doorSeq.sz + (doorSeq.tz - doorSeq.sz) * uE;
        mech.setPose(ex, world.groundY(ex, ez), ez, uno.state.yaw + Math.PI / 2, 1 - uE);
        if (doorSeq.t > 0.56 && !doorSeq.doorClosedPlayed) {
          doorSeq.doorClosedPlayed = true;
          uno.setDoorOpen(false);
          uno.setEntryDip(-0.55);
          sound.playDoor(false);
        }
        if (doorSeq.t >= 0.92) {
          mech.clearPose(); doorSeq = null;
          showMsg('Você saiu do Fiat Uno-S', 1.8);
          syncUI();
        }
      }
    } else if (started && !driving) {
      var fwdX = -Math.sin(camYaw), fwdZ = -Math.cos(camYaw);
      var rgtX = Math.cos(camYaw), rgtZ = -Math.sin(camYaw);
      var mx = 0, mz = 0;
      if (keys.KeyW || keys.ArrowUp) { mx += fwdX; mz += fwdZ; }
      if (keys.KeyS || keys.ArrowDown) { mx -= fwdX; mz -= fwdZ; }
      if (keys.KeyD || keys.ArrowRight) { mx += rgtX; mz += rgtZ; }
      if (keys.KeyA || keys.ArrowLeft) { mx -= rgtX; mz -= rgtZ; }
      var joyLen = Math.hypot(joyVec.x, joyVec.y);
      if (joyLen > 0.08) {
        mx += rgtX * joyVec.x - fwdX * joyVec.y;
        mz += rgtZ * joyVec.x - fwdZ * joyVec.y;
      }
      var pressingFwd = !!(keys.KeyW || keys.ArrowUp) && !(keys.KeyS || keys.ArrowDown);
      if (pressingFwd && !mech.state.crouching && !shootHeld && !(mech.isKnockedDown && mech.isKnockedDown())) {
        fwdHoldTime = Math.min(2.0, fwdHoldTime + dt);
      } else {
        fwdHoldTime = 0;
      }
      // Push joystick firmly forward OR hold forward W/↑ to automatically break into a run!
      var isRunning = !!(keys.ShiftLeft || keys.ShiftRight || joyLen > 0.62 || -joyVec.y > 0.56 || fwdHoldTime > 0.52);
      var mSteps = dt > PHYS_MAX_STEP * 1.15 ? Math.min(3, Math.ceil(dt / PHYS_MAX_STEP)) : 1;
      var mSubDt = dt / mSteps;
      if (!playerDead && !busPassenger && !(mp && mp.isPassenger && mp.isPassenger())) {
        for (var mStep = 0; mStep < mSteps; mStep++) {
          mech.update(mSubDt, mx, mz, isRunning, world, sound, uno, traffic);
        }
      }
      var wantFov = (isRunning && mech.state.speed > 5.8 && !(mech.isSwimming && mech.isSwimming())) ? 64 : 60;
      if (Math.abs(camera.fov - wantFov) > 0.05) {
        camera.fov += (wantFov - camera.fov) * Math.min(1, dt * 6.5);
        camera.updateProjectionMatrix();
      }
    }

    var physSteps = dt > PHYS_MAX_STEP * 1.15 ? Math.min(3, Math.ceil(dt / PHYS_MAX_STEP)) : 1;
    var subDt = dt / physSteps;

    if (world.getNightFactor) uno.state.nightFactor = world.getNightFactor();
    var unoActive = started && !playerDead && activeKind === 'uno' && !doorSeq;
    for (var pStep = 0; pStep < physSteps; pStep++) {
      uno.update(subDt, drvInput, unoActive, world, traffic, sound, fx, liteMode);
      if (hijacked && started && !doorSeq) {
        updateHijacked(subDt, drvInput);
      }
    }
    checkVehicleInWater();
    if (busPassenger) {
      mech.state.x = busPassenger.x;
      mech.state.z = busPassenger.z;
      mech.state.yaw = busPassenger.yaw;
      mech.state.y = world.groundY(busPassenger.x, busPassenger.z);
    }

    if (uno.state.onFire && !uno.state.exploded) {
      uno.state.fireTimer = (uno.state.fireTimer || 12) - dt;
      if (Math.random() < 0.45 && fx && fx.spawnFirePuff) {
        var ufx = uno.state.x - Math.sin(uno.state.yaw) * 1.1;
        var ufz = uno.state.z - Math.cos(uno.state.yaw) * 1.1;
        fx.spawnFirePuff(ufx, world.groundY(uno.state.x, uno.state.z) + 0.95, ufz, 1.0);
        fx.spawnSmoke(ufx, world.groundY(uno.state.x, uno.state.z) + 1.45, ufz, 0, 1.8, 0, 0x1c1917, 0.35, 1.45, 0.68, 1.0);
      }
      if (uno.state.fireTimer <= 0) {
        uno.state.onFire = false;
        uno.state.engineBroken = true;
        uno.state.damage = 100;
        uno.state.speed = 0;
        if (fx && fx.emitExplosion) fx.emitExplosion(uno.state.x, world.groundY(uno.state.x, uno.state.z) + 0.6, uno.state.z);
        if (sound && sound.playCrash) sound.playCrash(1.0);
        showMsg('O Uno-S explodiu! Repare na oficina.', 3.2);
      }
    }
    var focus = getActiveEntity();
    var focusSpeed = activeKind === 'uno' ? uno.state.speed : (hijacked ? hijackedState.speed : (busPassenger ? busPassenger.curSpeed : mech.state.speed));
    var focusYaw = focus.yaw || 0;
    window.__camRefX = focus.x;
    window.__camRefZ = focus.z;
    world.updateChunks(focus.x, focus.z, liteMode || isSoftwareGl || isMobile, false, focusSpeed);
    if (world.updateEnvironment) world.updateEnvironment(dt, focus.x, focus.z, sound, focusSpeed);
    if (world.updateBirds) world.updateBirds(dt, focus.x, focus.z);
    if (world.updatePlanes) world.updatePlanes(dt, focus.x, focus.z);
    if (world.updateProps) world.updateProps(dt, fx, sound);
    traffic.update(dt, focus.x, focus.z, focusYaw, focusSpeed, focus, mech.state, world, fx, sound);
    if (world.updateDoors) {
      var dActors = traffic.getDoorActors ? traffic.getDoorActors() : [];
      dActors.push(mech.state);
      world.updateDoors(dt, dActors);
    }
    var isSwimNow = !driving && !busPassenger && !!(mech.isSwimming && mech.isSwimming());
    shoreArrow.visible = isSwimNow;
    if (isSwimNow) {
      var shoreTgt = nearestDryShorePoint(mech.state.x, mech.state.z);
      var sdx = shoreTgt.x - mech.state.x, sdz = shoreTgt.z - mech.state.z;
      var arrowYaw = Math.atan2(-sdx, -sdz);
      var bobA = Math.sin(elapsed * 4.5) * 0.14;
      var nudgeA = Math.sin(elapsed * 6.0) * 0.12;
      shoreArrow.position.set(
        mech.state.x - Math.sin(arrowYaw) * (0.45 + nudgeA),
        mech.state.y + 2.30 + bobA,
        mech.state.z - Math.cos(arrowYaw) * (0.45 + nudgeA)
      );
      shoreArrow.rotation.y = arrowYaw;
      if (!wasSwimmingMsg) {
        wasSwimmingMsg = true;
        showMsg('Siga a seta para sair da água!', 2.6);
      }
    } else {
      wasSwimmingMsg = false;
    }
    var inSplashWater = !driving && !busPassenger && ((mech.isInPool && mech.isInPool()) || (mech.isInOcean && mech.isInOcean()));
    if (inSplashWater && mech.state.speed > 0.25 && Math.random() < (isSwimNow ? 0.55 : 0.30)) {
      fx.spawnSmoke(
        mech.state.x + (Math.random() - 0.5) * 0.65,
        (mech.isInPool && mech.isInPool()) ? 0.30 : -0.14,
        mech.state.z + (Math.random() - 0.5) * 0.65,
        (Math.random() - 0.5) * 0.7,
        0.75,
        (Math.random() - 0.5) * 0.7,
        isSwimNow ? 0xe0f2fe : 0x67e8f9, 0.16, 0.52, 0.34, 0.68
      );
    }
    updateSoundCarsAudio(focus, dt);
    // Throttled water mist spray behind tires when driving fast in the rain
    if (driving && !liteMode && world.getWetness && world.getWetness() > 0.35 && Math.abs(focusSpeed) > 6.0) {
      if (!window._rainSprayT) window._rainSprayT = 0;
      window._rainSprayT -= dt;
      if (window._rainSprayT <= 0) {
        window._rainSprayT = isMobile ? 0.14 : 0.095;
        var backX = focus.x + Math.sin(focusYaw) * 1.65;
        var backZ = focus.z + Math.cos(focusYaw) * 1.65;
        var sprayGroundY = Math.max(0, world.groundY(backX, backZ));
        fx.spawnSmoke(backX + (Math.random() - 0.5) * 1.1, sprayGroundY + 0.16, backZ + (Math.random() - 0.5) * 0.4, 0, 0.38, 0, 0xcbd5e1, 0.22, 0.95, 0.22, 0.42);
      }
    }
    if (mp) {
      var localHostCar = driving ? (activeKind === "uno" ? { x: uno.state.x, y: uno.state.y, z: uno.state.z, yaw: uno.state.yaw, kind: "car" } : (hijacked ? { x: hijacked.x, y: hijackedState.y || 0, z: hijacked.z, yaw: hijacked.yaw, kind: hijacked.kind } : null)) : null;
      var passPose = mp.getPassengerWorldPose ? mp.getPassengerWorldPose() : null;
      if (passPose) {
        mech.state.x = passPose.x;
        mech.state.y = passPose.y;
        mech.state.z = passPose.z;
        mech.state.yaw = passPose.yaw;
        focus = { x: passPose.carX, y: passPose.carY, z: passPose.carZ, yaw: passPose.yaw };
      }
      mp.update(dt, localHostCar);
      var curO = outfits[outfitIdx] || outfits[0];
      _mpOutfitBuf.overall = curO.overall;
      _mpOutfitBuf.shirt = curO.shirt;
      _mpOutfitBuf.cap = curO.cap;
      _mpStateBuf.x = mech.state.x;
      _mpStateBuf.y = mech.state.y || 0;
      _mpStateBuf.z = mech.state.z;
      _mpStateBuf.yaw = mech.state.yaw || 0;
      _mpStateBuf.speed = mech.state.speed || 0;
      _mpStateBuf.crouching = !!(mech.isCrouching && mech.isCrouching());
      _mpStateBuf.airborne = !!mech.state.airborne;
      _mpStateBuf.weapon = weapons.equipped || null;
      _mpStateBuf.dead = !!playerDead;
      _mpStateBuf.driving = !!driving;
      _mpStateBuf.vehicleKind = driving ? (activeKind === "uno" ? "car" : (hijacked ? hijacked.kind : "car")) : null;
      _mpStateBuf.vehicleModel = driving ? (activeKind === "uno" ? "uno" : (hijacked ? hijacked.model : "car")) : null;
      _mpStateBuf.vehicleColor = (driving && activeKind === "uno") ? 0x5E1418 : 0x334155;
      _mpStateBuf.vehX = driving ? (activeKind === "uno" ? uno.state.x : (hijacked ? hijacked.x : mech.state.x)) : mech.state.x;
      _mpStateBuf.vehY = driving ? (activeKind === "uno" ? uno.state.y : (hijackedState.y || 0)) : (mech.state.y || 0);
      _mpStateBuf.vehZ = driving ? (activeKind === "uno" ? uno.state.z : (hijacked ? hijacked.z : mech.state.z)) : mech.state.z;
      _mpStateBuf.vehYaw = driving ? (activeKind === "uno" ? uno.state.yaw : (hijacked ? hijacked.yaw : mech.state.yaw)) : (mech.state.yaw || 0);
      _mpStateBuf.vehSpeed = driving ? focusSpeed : 0;
      mp.sendState(_mpStateBuf, false);
    }
        fx.update(dt);
    world.updateShadowTarget(focus.x, focus.z);

    // Camera Rig — ALWAYS stays smoothly behind vehicle tail (NEVER flips 180° in reverse!)
    var useFpCockpit = started && isFirstPersonActive();
    var targetFov = useFpCockpit ? (68 + Math.min(6, Math.abs(focusSpeed) * 0.16)) : 60;
    var targetNear = useFpCockpit ? 0.08 : 0.2;
    if (Math.abs(activeFov - targetFov) > 0.28 || camera.near !== targetNear) {
      activeFov += (targetFov - activeFov) * Math.min(1, dt * 9);
      camera.fov = activeFov;
      camera.near = targetNear;
      camera.updateProjectionMatrix();
    }

    if (!started) {
      restoreExteriorVisibility();
      var ang = Math.sin(elapsed * 0.16) * 0.35 + 0.55;
      camera.position.set(uno.state.x + Math.sin(ang) * 7.8, 2.35, uno.state.z + Math.cos(ang) * 7.8);
      camera.lookAt(uno.state.x + 1.2, 0.9, uno.state.z - 2.2);
    } else if (useFpCockpit) {
      // First-person cockpit: clear unobstructed windshield, live steering wheel, hands & gauges!
      if (activeKind === 'uno') {
        if (uno.setExteriorVisible) uno.setExteriorVisible(false);
        if (hijacked && hijacked.g) hijacked.g.visible = true;
      } else if (hijacked) {
        if (uno.setExteriorVisible) uno.setExteriorVisible(true);
        if (hijacked.g) hijacked.g.visible = false;
      }
      if (elapsed - lastMouseLook > 0.85) {
        fpLookYaw *= Math.exp(-5.0 * dt);
        fpLookPitch *= Math.exp(-5.0 * dt);
      }
      var cYaw = activeKind === 'uno' ? uno.state.yaw : hijacked.yaw;
      var cX = activeKind === 'uno' ? uno.state.x : hijacked.x;
      var cZ = activeKind === 'uno' ? uno.state.z : hijacked.z;
      var cRawY = activeKind === 'uno' ? (uno.state.y || 0) : (typeof hijackedState.y === 'number' ? hijackedState.y : world.groundY(cX, cZ));
      var cY = Math.max(cRawY, world.groundY(cX, cZ));
      var cSteer = activeKind === 'uno' ? uno.state.steer : hijackedState.steer;
      var cSpeed = activeKind === 'uno' ? uno.state.speed : hijackedState.speed;
      var cPitch = activeKind === 'uno' ? (uno.state.pitch || 0) : (hijackedState.pitch || 0);
      var cRoll = activeKind === 'uno' ? (uno.state.roll || 0) : (hijackedState.roll || 0);
      var cGear = activeKind === 'uno' ? uno.state.gear : (cSpeed < -0.5 ? 'R' : (Math.abs(cSpeed) < 0.5 ? 'N' : String(Math.min(5, Math.max(1, Math.ceil(Math.abs(cSpeed) * 3.6 / 26))))));
      var cFuel = activeKind === 'uno' ? ((uno.state.fuel || 0) / 45) : (hijacked ? Math.min(1, (hijacked.fuel || 0) / 45) : 0.7);
      var cWarn = activeKind === 'uno' ? (uno.state.oil < 20 || uno.state.water < 20 || uno.state.engineBroken) : (hijacked ? (hijacked.oil < 20 || hijacked.engineBroken) : false);
      var curOutfitFp = outfits[outfitIdx] || outfits[0];

      cockpit.setColors(getActiveCarHoodColor(), curOutfitFp.shirt, activeKind === 'uno');
      cockpit.setVisible(true);
      cockpit.update(dt, {
        x: cX, y: cY, z: cZ, yaw: cYaw,
        pitch: cPitch, roll: cRoll,
        steer: cSteer, speed: cSpeed, gear: cGear,
        throttle: drvInput.fwd, braking: drvInput.back, handbrake: drvInput.brake,
        lightsOn: activeKind === 'uno' ? !!uno.state.lightsOn : true,
        fuelFrac: cFuel, warnOil: cWarn,
        wetness: world.getWetness ? world.getWetness() : 0,
        nightFactor: world.getNightFactor ? world.getNightFactor() : 0,
        musicPlaying: musicTracks.length > 0 && !sound.muted && musicVolume > 0.01,
        lookYaw: fpLookYaw, lookPitch: fpLookPitch,
        isCar: true,
      }, camera);

      var shFp = fx.getShake();
      if (shFp > 0) {
        camera.position.x += (Math.random() - 0.5) * shFp * 0.65;
        camera.position.y += (Math.random() - 0.5) * shFp * 0.45;
      }
    } else {
      restoreExteriorVisibility();
      var vehSpeed = activeKind === 'uno' ? uno.state.speed : (hijacked ? hijackedState.speed : 0);
      if (driving && elapsed - lastMouseLook > 0.95) {
        var ty = activeKind === 'uno' ? uno.state.yaw : hijacked.yaw;
        var diff = ((ty - camYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
        if (diff < -Math.PI) diff += Math.PI * 2;
        camYaw += diff * Math.min(1, dt * (Math.abs(vehSpeed) > 1.0 ? 5.2 : 1.6));
      } else if (!driving && !playerDead && elapsed - lastMouseLook > 0.65) {
        // Follow player cleanly when turning left/right or running forward/diagonally!
        var sideIn = ((keys.KeyD || keys.ArrowRight) ? 1 : 0) - ((keys.KeyA || keys.ArrowLeft) ? 1 : 0);
        if (Math.abs(joyVec.x) > 0.14) sideIn = joyVec.x;
        var fwdIn = ((keys.KeyW || keys.ArrowUp) ? 1 : 0) - ((keys.KeyS || keys.ArrowDown) ? 1 : 0);
        if (Math.abs(joyVec.y) > 0.14) fwdIn = -joyVec.y;

        if (Math.abs(sideIn) > 0.18 && fwdIn >= -0.25) {
          camYaw -= sideIn * dt * 1.95;
        }
        if (mech.state.speed > 0.35 && fwdIn >= -0.35) {
          var mDiff = ((mech.state.yaw - camYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
          if (mDiff < -Math.PI) mDiff += Math.PI * 2;
          if (Math.abs(mDiff) < 2.2) {
            camYaw += mDiff * Math.min(1, dt * (Math.abs(sideIn) > 0.18 ? 2.2 : 3.2));
          }
        }
      }
      var interior = (!driving && !busPassenger && world.findInteriorAt) ? world.findInteriorAt(focus.x, focus.z) : null;
      var targetDist = driving ? camDist + Math.min(2.2, Math.abs(vehSpeed) * 0.05) : (busPassenger ? 9.8 : (interior ? Math.min(camDist, 1.95) : camDist));
      var rawFocusY = driving
        ? (activeKind === 'uno' ? (uno.state.y || 0) : (hijacked && typeof hijackedState.y === 'number' ? hijackedState.y : world.groundY(focus.x, focus.z)))
        : (busPassenger ? world.groundY(busPassenger.x, busPassenger.z) + 0.65 : (typeof focus.y === 'number' ? focus.y : (mech.state.y || 0)));
      var focusY = Math.max(rawFocusY, world.groundY(focus.x, focus.z));
      camTgt.set(focus.x, focusY + (driving ? 1.35 : (busPassenger ? 1.65 : 1.48)), focus.z);
      var wantX = camTgt.x + Math.sin(camYaw) * Math.cos(camPitch) * targetDist;
      var wantZ = camTgt.z + Math.cos(camYaw) * Math.cos(camPitch) * targetDist;
      var wantY = camTgt.y + Math.sin(camPitch) * targetDist;
      // Keep camera strictly inside house/store walls & below ceiling when indoors!
      function clampToInterior(px, py, pz, rm) {
        var dx = px - rm.cx, dz = pz - rm.cz;
        var lx = dx * rm.cosR - dz * rm.sinR;
        var lz = dx * rm.sinR + dz * rm.cosR;
        var m = 0.42;
        lx = Math.max(-rm.hw + m, Math.min(rm.hw - m, lx));
        lz = Math.max(-rm.hd + m, Math.min(rm.hd - m, lz));
        var wx = rm.cx + lx * rm.cosR + lz * rm.sinR;
        var wz = rm.cz - lx * rm.sinR + lz * rm.cosR;
        var wy = Math.min(rm.ceilY - 0.35, Math.max(rm.floorY + 0.95, py));
        return { x: wx, y: wy, z: wz };
      }
      if (interior) {
        var clW = clampToInterior(wantX, wantY, wantZ, interior);
        wantX = clW.x; wantY = clW.y; wantZ = clW.z;
      }
      var camGroundY = world.groundY(wantX, wantZ);
      var minWantY = Math.max(interior ? 0.95 : -0.05, camGroundY + 1.05, focusY + 1.05);
      camWant.set(wantX, interior ? Math.min(interior.ceilY - 0.35, Math.max(minWantY, wantY)) : Math.max(minWantY, wantY), wantZ);
      camera.position.lerp(camWant, Math.min(1, dt * (interior ? 18 : 11)));
      if (interior) {
        var clC = clampToInterior(camera.position.x, camera.position.y, camera.position.z, interior);
        camera.position.set(clC.x, clC.y, clC.z);
      } else {
        var minCamY = Math.max(0.25, world.groundY(camera.position.x, camera.position.z) + 0.95);
        if (camera.position.y < minCamY) camera.position.y = minCamY;
      }
      var sh = fx.getShake();
      if (sh > 0) {
        camera.position.x += (Math.random() - 0.5) * sh;
        camera.position.y += (Math.random() - 0.5) * sh * 0.65;
        camera.position.z += (Math.random() - 0.5) * sh;
      }
      camera.lookAt(camTgt);
    }

    // Gentle character needs drain (Fome, Sede, Sono) + periodic auto-save
    if (started) {
      var nfNow = world.getNightFactor ? world.getNightFactor() : 0;
      needs.hunger = Math.max(0, needs.hunger - 0.018 * dt);
      needs.thirst = Math.max(0, needs.thirst - 0.025 * dt);
      needs.sleep = Math.max(0, needs.sleep - (nfNow > 0.45 ? 0.020 : 0.013) * dt);
      autoSaveTimer += dt;
      if (autoSaveTimer >= 10.0) {
        autoSaveTimer = 0;
        saveGame(true);
      }
    }

    // Calibrated dynamic exposure based on sun elevation / sunset / night
    var nfExp = world.getNightFactor ? world.getNightFactor() : 0;
    var sunsetBoost = (nfExp > 0.12 && nfExp < 0.68) ? Math.sin(((nfExp - 0.12) / 0.56) * Math.PI) * 0.065 : 0;
    var targetExp = 1.02 + nfExp * 0.24 + sunsetBoost;
    renderer.toneMappingExposure += (targetExp - renderer.toneMappingExposure) * Math.min(1, dt * 1.4);

    // Real-time Adaptive FPS Governor (smooth DPR scaling & auto-bloom fallback on slow frames)
    if (started && !isSoftwareGl) {
      var rawMs = dt * 1000;
      if (rawMs > 4 && rawMs < 150) {
        emaFrameMs = emaFrameMs * 0.90 + rawMs * 0.10;
      }
      governorCooldown -= dt;
      if (governorCooldown <= 0) {
        var maxDprNow = isLowMidMobile ? 1.0 : (isMobile ? 1.15 : (liteMode ? 1.05 : Math.min(window.devicePixelRatio || 1, 1.35)));
        if (emaFrameMs > 28 && !bloomAutoDisabled && composer && !isMobile) {
          bloomAutoDisabled = true;
          governorCooldown = 2.0;
        } else if (emaFrameMs < 16 && bloomAutoDisabled && composer && !isMobile) {
          bloomAutoDisabled = false;
          governorCooldown = 2.5;
        } else if (emaFrameMs > 24 && dynamicDpr > minDynamicDpr + 0.02) {
          dynamicDpr = Math.max(minDynamicDpr, +(dynamicDpr - 0.12).toFixed(2));
          renderer.setPixelRatio(getTargetPixelRatio());
          if (composer) composer.setPixelRatio(renderer.getPixelRatio());
          governorCooldown = 1.8;
        } else if (emaFrameMs < 13 && dynamicDpr < maxDprNow - 0.02) {
          dynamicDpr = Math.min(maxDprNow, +(dynamicDpr + 0.08).toFixed(2));
          renderer.setPixelRatio(getTargetPixelRatio());
          if (composer) composer.setPixelRatio(renderer.getPixelRatio());
          governorCooldown = 3.5;
        } else {
          governorCooldown = 0.9;
        }
      }
    }

    // Throttle shadow map rendering more aggressively while driving fast (huge GPU win!)
    if (renderer.shadowMap.enabled) {
      shadowFrameCounter++;
      var fastDriving = Math.abs(focusSpeed) > 10.0;
      var shadowStride = fastDriving ? (isMobile ? 6 : 4) : (isMobile ? 4 : 2);
      if (shadowFrameCounter % shadowStride === 0) renderer.shadowMap.needsUpdate = true;
    }

    // Dynamic HDR Bloom + Velocity/Pan Motion Blur
    if (bloomPass) {
      var targetBloomStr = 0.34 + nfExp * 0.28 + sunsetBoost * 1.45;
      var targetBloomThr = 0.86 - nfExp * 0.18 - sunsetBoost * 0.45;
      var targetBloomRad = 0.44 + nfExp * 0.16;
      var bK = Math.min(1, dt * 3.0);
      bloomPass.strength += (targetBloomStr - bloomPass.strength) * bK;
      bloomPass.threshold += (targetBloomThr - bloomPass.threshold) * bK;
      bloomPass.radius += (targetBloomRad - bloomPass.radius) * bK;
    }
    if (motionBlurPass) {
      var mbDamp = 1 - Math.exp(-dt * 12.0);
      var speedAbs = driving ? Math.abs(focusSpeed) : Math.max(0, Math.abs(focusSpeed) - 3.0);
      var speedNorm = Math.max(0, Math.min(1, (speedAbs - 6.5) / 26.0));
      var targetRadial = speedNorm * speedNorm * (carCamMode === 'fp' ? 0.052 : 0.044);
      camera.getWorldDirection(_mbCurDir);
      if (!_mbInit) {
        _mbPrevDir.copy(_mbCurDir);
        _mbInit = true;
      }
      _mbDelta.subVectors(_mbCurDir, _mbPrevDir);
      _mbPrevDir.copy(_mbCurDir);
      _mbRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      _mbUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
      var invDt = dt > 0.001 ? Math.min(60, 1 / dt) : 60;
      var rawPanX = Math.max(-0.022, Math.min(0.022, _mbDelta.dot(_mbRight) * invDt * 0.0055));
      var rawPanY = Math.max(-0.012, Math.min(0.012, _mbDelta.dot(_mbUp) * invDt * 0.0032));
      if (!started || playerDead) {
        targetRadial = 0; rawPanX = 0; rawPanY = 0;
      }
      _mbRadialSmooth += (targetRadial - _mbRadialSmooth) * mbDamp;
      _mbPanXSmooth += (rawPanX - _mbPanXSmooth) * mbDamp;
      _mbPanYSmooth += (rawPanY - _mbPanYSmooth) * mbDamp;
      motionBlurPass.uniforms.uRadial.value = _mbRadialSmooth;
      motionBlurPass.uniforms.uPan.value.set(_mbPanXSmooth, _mbPanYSmooth);
    }

    var highGfx = !liteMode && !isSoftwareGl;
    var usePost = !!(composer && highGfx && !bloomAutoDisabled);
    world.preRender(camera, highGfx, usePost);
    if (usePost) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }

    hudTimer -= dt;
    if (hudTimer <= 0) {
      hudTimer = isMobile ? 0.18 : 0.12;
      if (hudClock && world.getTimeString) hudClock.textContent = world.getTimeString();
      if (started) {
        syncUI();
        drawMinimap(focus);
        if (mp && mpModal && mpModal.style.display === "flex") renderMpPlayers();
      }
      if (driving) {
        var curSp = activeKind === 'uno' ? uno.state.speed : hijackedState.speed;
        var kmh = Math.round(Math.abs(curSp) * 3.6);
        speedoVal.textContent = String(kmh);
        speedoGear.textContent = activeKind === 'uno'
          ? uno.state.gear
          : (curSp < -0.4 ? 'R' : kmh < 2 ? 'N' : activeKind === 'bike' ? 'BIKE' : kmh < 35 ? '2' : kmh < 65 ? '3' : '4');
        speedoLabel.textContent = activeKind === 'uno' ? 'km/h · ICZ-7607'
          : activeKind === 'bike' ? 'km/h · BICICLETA'
          : activeKind === 'moto' ? 'km/h · MOTO'
          : hijacked && hijacked.model === 'bus' ? 'km/h · ÔNIBUS'
          : hijacked && hijacked.model === 'tractor' ? 'km/h · TRATOR'
          : hijacked && hijacked.model === 'trike' ? 'km/h · TRICICLO'
          : hijacked && hijacked.model === "gol_gti" ? "km/h · GOL GTI ♪"
          : hijacked && hijacked.model === "civic_eg6" ? "km/h · CIVIC EG6"
          : hijacked && hijacked.model === "civic_type_r" ? "km/h · CIVIC TYPE R"
          : hijacked && hijacked.model === "byd_seagull" ? "km/h · BYD SEAGULL"
          : hijacked && hijacked.model === "carro_de_som" ? "km/h · CARRO DE SOM ♪"
          : hijacked && hijacked.model === 'police' ? 'km/h · VIATURA'
          : hijacked && hijacked.model === 'uno' ? 'km/h · UNO'
          : 'km/h · CARRO';
        speedoFuel.style.width = activeKind === 'uno'
          ? Math.round((uno.state.fuel / uno.state.maxFuel) * 100) + '%'
          : (activeKind === 'bike'
            ? Math.round(((hijacked.psi || 30) / (hijacked.maxPsi || 45)) * 100) + '%'
            : Math.round(((hijacked.fuel || 0) / (hijacked.maxFuel || 14)) * 100) + '%');
      }
    }

    if (msgTimer > 0) {
      msgTimer -= dt;
      if (msgTimer <= 0) msgEl.style.display = 'none';
    }

    if (isSoftwareGl) afterDraw(function () { tick(performance.now()); });
    else frameId = requestAnimationFrame(tick);
  }

  frameId = requestAnimationFrame(tick);
})();
