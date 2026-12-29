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
  var liteMode = isSoftwareGl;

  // === Renderer — ACESFilmicToneMapping + Exposure 0.90 ===
  var renderer = new THREE.WebGLRenderer({ antialias: !isSoftwareGl, powerPreference: 'high-performance' });
  if ('outputColorSpace' in renderer && 'SRGBColorSpace' in THREE) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  } else if ('outputEncoding' in renderer && 'sRGBEncoding' in THREE) {
    renderer.outputEncoding = THREE.sRGBEncoding;
  }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.90;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFShadowMap || THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  $('canvas-host').appendChild(renderer.domElement);

  var scene = new THREE.Scene();
  var camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.2, 320);

  // Build Textures, FX Pool, World, Living Traffic/NPCs, Fiat Uno-S & Mechanic
  var maxAniso = isSoftwareGl ? 1 : Math.min(4, renderer.capabilities.getMaxAnisotropy() || 1);
  var tex = window.UnoTex.createAll(maxAniso);
  var sound = window.UnoSound;
  var fx = window.createEffects(scene, tex);
  var world = window.buildWorld(scene, renderer, tex);
  var traffic = window.createTrafficSystem(scene, tex);

  var uno = window.createUnoS(scene, tex, -0.8, -3.5, -Math.PI * 0.16);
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
  var camPitch = 0.22;
  var camDist = 6.2;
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
  var btnMute = $('btn-mute');
  var btnSettings = $('btn-settings');
  var settingsModal = $('settings-modal');
  var btnCloseSettings = $('btn-close-settings');
  var btnSaveNow = $('btn-save-now');
  var btnRestart = $('btn-restart');
  var hudClock = $('hud-clock');
  var hudWanted = $('hud-wanted');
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
  ];
  var activePoi = null;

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
          renderer.setPixelRatio(liteMode ? 1 : Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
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
    mech.setVisible(true);
    camYaw = -0.78; camPitch = 0.22; camDist = 6.2;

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

  function getActiveEntity() {
    if (activeKind === 'uno') return uno.state;
    if (hijacked) return hijacked;
    return mech.state;
  }

  function getEnterCandidate() {
    var dUno = dist2(mech.state.x, mech.state.z, uno.state.x, uno.state.z);
    var v = traffic.findNearestRideable(mech.state.x, mech.state.z, 3.8);
    var dV = v ? dist2(mech.state.x, mech.state.z, v.x, v.z) : 999;
    if (dUno < 4.6 && dUno <= dV + 0.35) return { kind: 'uno', target: null };
    if (v && dV < 3.8) return { kind: v.kind, target: v };
    return null;
  }

  function toggleEnterCar() {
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
        mech.setVisible(true);
        driving = false;
        activeKind = null;
        camDist = 5.6;
        showMsg('Saindo do Fiat Uno-S...', 1.4);
      } else if (hijacked) {
        // Exit hijacked car, moto, or bicycle cleanly!
        var sideX = Math.cos(hijacked.yaw) * -1.45;
        var sideZ = -Math.sin(hijacked.yaw) * -1.45;
        var safeEx = world.collide(hijacked.x + sideX, hijacked.z + sideZ, 0.44);
        mech.state.x = safeEx.x;
        mech.state.z = safeEx.z;
        mech.state.yaw = hijacked.yaw;
        mech.setVisible(true);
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
        hijacked = null;
        driving = false;
        activeKind = null;
        camDist = 5.6;
      }
      syncUI();
      return;
    }

    var cand = getEnterCandidate();
    if (!cand) return showMsg('Chegue perto do Uno-S, carro, ônibus, trator, triciclo, moto ou bicicleta.', 2.2);
    releaseCarriedIfAny();
    if (mech.state.crouching) mech.state.crouching = false;

    if (cand.kind === 'uno') {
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
      // Show mechanic seated on bikes/motos; hide inside closed cars/bus/tractor/trike
      if (hijacked.kind === 'car') {
        mech.setVisible(false);
        sound.playDoor(true);
      } else {
        mech.setVisible(true);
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
        sound.playWater();
        showMsg('Lanche & água! Fome/Sede recuperadas (-R$ 15)', 2.5);
      } else {
        if (money < 40) return showMsg('Dinheiro insuficiente (R$ 40).', 2.0);
        money -= 40; repairActiveCar(); sound.playBeep(820, 0.15);
        showMsg('Kit de reparo aplicado! Veículo 100% (-R$ 40)', 2.5);
      }
    } else if (activePoi.kind === 'banco') {
      if (slot === 0) {
        if (bankBalance < 50) return showMsg('Saldo no banco insuficiente.', 2.0);
        bankBalance -= 50; money += 50; sound.playBeep(940, 0.12);
        showMsg('Saque de R$ 50! Carteira: R$ ' + Math.round(money) + ' · Banco: R$ ' + bankBalance, 2.8);
      } else {
        if (money < 50) return showMsg('Você precisa de R$ 50 para depositar.', 2.0);
        money -= 50; bankBalance += 55; sound.playBeep(720, 0.12);
        showMsg('Depósito + bônus! Banco: R$ ' + bankBalance, 2.8);
      }
    } else if (activePoi.kind === 'roupas') {
      outfitIdx = (outfitIdx + 1) % outfits.length;
      var o = outfits[outfitIdx];
      if (mech.setOutfit) mech.setOutfit(o.overall, o.shirt, o.cap);
      sound.playBeep(760, 0.10);
      showMsg('Visual trocado: ' + o.name + '!', 2.4);
    } else if (activePoi.kind === 'garagem') {
      if (slot === 0) {
        doRepair();
      } else {
        uno.state.speed = 0;
        needs.sleep = 100;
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

    // Contextual City POI panel (Mercado, Banco, Loja de Roupas, Garagem)
    var refEnt = getActiveEntity();
    activePoi = started && world.findNearPOI ? world.findNearPOI(refEnt.x, refEnt.z, 5.4) : null;
    if (activePoi && !doorSeq && (!driving || activePoi.kind === 'garagem')) {
      poiPanel.style.display = 'flex';
      if (activePoi.kind === 'mercado') {
        btnPoiA.textContent = 'Lanche+Água (R$15)';
        btnPoiB.textContent = 'Kit Reparo (R$40)';
        btnPoiB.style.display = 'inline-block';
      } else if (activePoi.kind === 'banco') {
        btnPoiA.textContent = 'Sacar R$50';
        btnPoiB.textContent = 'Depositar R$50';
        btnPoiB.style.display = 'inline-block';
      } else if (activePoi.kind === 'roupas') {
        btnPoiA.textContent = 'Trocar Roupa';
        btnPoiB.style.display = 'none';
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

      if (activeKind === 'bike') {
        fuelPanel.style.display = 'none';
        var showBikeAir = stopped && (nearAir || nearStation || dShopD < 8.5);
        maintPanel.style.display = showBikeAir ? 'flex' : 'none';
        btnOil.style.display = 'none';
        btnWater.style.display = 'none';
        btnRepair.style.display = 'none';
        if (btnRest) btnRest.style.display = 'none';
        btnAir.style.display = showBikeAir ? 'inline-block' : 'none';
        btnAir.textContent = 'Encher Pneu';
      } else {
        var isMoto = activeKind === 'moto';
        var showFuel = stopped && nearPump;
        var showOil = stopped && (nearPump || nearStation || dShopD < 8.5);
        var showAir = stopped && (nearAir || nearStation || dShopD < 8.5);
        var showRep = stopped && (activeKind === 'uno' || activeKind === 'car') && dShopD < 8.5 && needsCarRepair(svc.target);
        fuelPanel.style.display = showFuel ? 'flex' : 'none';
        btnFuel10.textContent = isMoto ? '+5 L' : '+10 L';
        btnFuel20.textContent = isMoto ? '+10 L' : '+20 L';
        btnFuelFull.textContent = 'Encher Tanque';
        maintPanel.style.display = (showOil || showAir || showRep) ? 'flex' : 'none';
        btnOil.style.display = showOil ? 'inline-block' : 'none';
        btnOil.textContent = isMoto ? 'Óleo Moto (R$25)' : 'Óleo (R$35)';
        btnWater.style.display = (stopped && (activeKind === 'uno' || activeKind === 'car') && (dShopD < 8.5 || nearStation)) ? 'inline-block' : 'none';
        btnRepair.style.display = showRep ? 'inline-block' : 'none';
        if (btnRest) btnRest.style.display = 'none';
        btnAir.style.display = showAir ? 'inline-block' : 'none';
        btnAir.textContent = 'Calibrar Pneus';
      }
      promptBar.style.display = 'none';
      return;
    }

    var dUno = dist2(mech.state.x, mech.state.z, s.x, s.z);
    var cand = getEnterCandidate();
    var nearPumpW = world.nearAnyPump(mech.state.x, mech.state.z);
    var nearAirW = world.nearAnyAir(mech.state.x, mech.state.z);
    var dShop = dist2(mech.state.x, mech.state.z, world.zones.shop.x, world.zones.shop.z);

    var showEnter = !!cand && !doorSeq;
    var showHood = dUno < 4.8 && !doorSeq;
    promptBar.style.display = started && (showEnter || showHood) ? 'flex' : 'none';
    btnEnter.style.display = showEnter ? 'inline-block' : 'none';
    if (cand) {
      var cm = cand.target && cand.target.model;
      btnEnter.textContent = cand.kind === 'uno' ? 'Entrar no Uno (E)'
        : cand.kind === 'bike' ? 'Pegar Bicicleta (E)'
        : cand.kind === 'moto' ? 'Pegar Moto (E)'
        : cm === 'bus' ? 'Pegar Ônibus (E)'
        : cm === 'tractor' ? 'Pegar Trator (E)'
        : cm === 'trike' ? 'Pegar Triciclo (E)'
        : cm === 'police' ? 'Pegar Viatura (E)'
        : 'Pegar Carro (E)';
    }
    btnHood.style.display = showHood ? 'inline-block' : 'none';
    btnHood.textContent = s.hoodOpen ? 'Fechar Capô' : 'Abrir Capô';

    var showRest = dShop < 9.5;
    var showMaint = started && !doorSeq && (s.hoodOpen || (showRest && dUno < 8.5) || nearAirW || showRest);
    maintPanel.style.display = showMaint ? 'flex' : 'none';
    btnOil.style.display = (s.hoodOpen || dShop < 9.5) ? 'inline-block' : 'none';
    btnOil.textContent = 'Óleo (R$35)';
    btnWater.style.display = (s.hoodOpen || dShop < 9.5) ? 'inline-block' : 'none';
    btnRepair.style.display = (dShop < 9.5 && needsCarRepair(s)) ? 'inline-block' : 'none';
    if (btnRest) btnRest.style.display = showRest ? 'inline-block' : 'none';
    btnAir.style.display = (dUno < 5.0 || nearAirW || dShop < 9.5) ? 'inline-block' : 'none';
    btnAir.textContent = 'Calibrar Pneu';
    fuelPanel.style.display = started && !doorSeq && nearPumpW ? 'flex' : 'none';
    btnFuel10.textContent = '+10 L';
    btnFuel20.textContent = '+20 L';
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
    var baseMax = isBike ? 9.0 : isMoto ? 22.5 : isBus ? 14.5 : isTractor ? 10.5 : isTrike ? 15.8 : 18.5;
    var baseAcc = isBike ? 5.2 : isMoto ? 10.5 : isBus ? 5.4 : isTractor ? 4.8 : isTrike ? 7.6 : 7.8;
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
    } else if (!hs.airborne && thr < 0 && canRun && hs.speed > -(isBike ? 3.0 : isBus ? 5.2 : 7.0)) {
      hs.speed -= (isBike ? 4.2 : isHeavy ? 4.6 : 6.4) * dt;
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
      sound.updateEngine(canRun, Math.min(1, Math.abs(hs.speed) / (isMoto ? 20 : 24) + burnout * 0.55), thr > 0 ? 1 : 0);
      if (sound.updateScreech) sound.updateScreech(Math.max(burnout * 0.85, skidAmt * 0.85));
    }

    var nx = hs.airborne ? (v.x + hs.airVx * dt) : (v.x - Math.sin(v.yaw) * hs.speed * dt);
    var nz = hs.airborne ? (v.z + hs.airVz * dt) : (v.z - Math.cos(v.yaw) * hs.speed * dt);
    var rad = isBus ? 1.45 : isTractor ? 1.15 : isTrike ? 0.78 : isCar ? 0.96 : 0.48;
    var hHW = isBus ? 1.18 : isTractor ? 1.02 : isTrike ? 0.68 : isCar ? 0.81 : v.kind === 'moto' ? 0.34 : 0.25;
    var hHL = isBus ? 3.95 : isTractor ? 1.85 : isTrike ? 1.32 : isCar ? 1.78 : v.kind === 'moto' ? 0.94 : 0.78;
    var hitSpd = hs.airborne ? Math.hypot(hs.airVx, hs.airVz) : Math.abs(hs.speed);
    var col = world.collide(nx, nz, rad, {
      speed: hitSpd,
      fromX: v.x,
      fromZ: v.z,
      dirX: -Math.sin(v.yaw),
      dirZ: -Math.cos(v.yaw),
      fx: fx,
      sound: sound,
    });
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

  // === Controls Binding ===
  $('btn-play').addEventListener('click', function () {
    sound.unlock();
    started = true;
    startOverlay.classList.add('hidden');
    if (savedDrivingUno) {
      driving = true;
      activeKind = 'uno';
      mech.setVisible(false);
      camYaw = uno.state.yaw;
      camDist = 6.2;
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
  $('btn-horn').addEventListener('pointerdown', function (e) { e.stopPropagation(); sound.unlock(); sound.playHorn(); });
  if (btnJump) btnJump.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); doJump(); });
  if (btnCrouch) btnCrouch.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); doCrouch(); });
  if (btnPunch) btnPunch.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); doPunch(); });
  if (btnPush) btnPush.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); doPush(); });
  if (btnCarry) btnCarry.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); doCarryToggle(); });

  function handleToggleMute() {
    sound.unlock();
    sound.setMuted(!sound.muted);
    btnMute.textContent = sound.muted ? 'Som: OFF' : 'Som: ON';
    saveGame(true);
  }
  function handleToggleQuality() {
    liteMode = !liteMode;
    renderer.shadowMap.enabled = !liteMode && !isSoftwareGl;
    renderer.setPixelRatio(liteMode ? 1 : Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    btnQuality.textContent = liteMode ? 'Gráf: Leve' : 'Gráf: Alto';
    showMsg(liteMode ? 'Modo desempenho leve ativado.' : 'Sombras suaves e faróis ativados.', 2.0);
    saveGame(true);
  }

  btnMute.addEventListener('click', handleToggleMute);
  btnQuality.addEventListener('click', handleToggleQuality);

  if (btnSettings && settingsModal) {
    btnSettings.addEventListener('click', function () {
      sound.unlock();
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
    if (document.hidden && started) saveGame(true);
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
  renderer.domElement.addEventListener('pointerdown', function (e) {
    sound.unlock(); lookId = e.pointerId; lx = e.clientX; ly = e.clientY;
  });
  window.addEventListener('pointermove', function (e) {
    if (e.pointerId !== lookId || !started) return;
    camYaw -= (e.clientX - lx) * 0.0055;
    camPitch = Math.max(0.06, Math.min(0.95, camPitch + (e.clientY - ly) * 0.0045));
    lx = e.clientX; ly = e.clientY;
    lastMouseLook = elapsed;
  });
  window.addEventListener('pointerup', function (e) { if (e.pointerId === lookId) lookId = null; });
  window.addEventListener('pointercancel', function (e) { if (e.pointerId === lookId) lookId = null; });

  window.addEventListener('keydown', function (e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) >= 0) e.preventDefault();
    var first = !keys[e.code];
    keys[e.code] = true;
    if (!started || !first) return;
    sound.unlock();
    if (e.code === 'KeyE') toggleEnterCar();
    else if (e.code === 'KeyC') toggleHood();
    else if (e.code === 'KeyL' && driving) { uno.state.lightsOn = !uno.state.lightsOn; syncUI(); }
    else if (e.code === 'KeyH' && driving) sound.playHorn();
    else if (!driving && e.code === 'Space') doJump();
    else if (!driving && e.code === 'KeyX') doCrouch();
    else if (!driving && e.code === 'KeyF') doPunch();
    else if (!driving && e.code === 'KeyG') doPush();
    else if (!driving && e.code === 'KeyQ') doCarryToggle();
  });
  window.addEventListener('keyup', function (e) { keys[e.code] = false; });

  window.addEventListener('resize', function () {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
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

    // Draw traffic vehicle dots
    var vehs = traffic.getVehicles ? traffic.getVehicles() : [];
    for (var vi = 0; vi < vehs.length; vi++) {
      var v = vehs[vi];
      if (v.playerDriven) continue;
      var vx = toMX(v.x), vy = toMY(v.z);
      if (vx < 2 || vx > W - 2 || vy < 2 || vy > H - 2) continue;
      if (v.isPolice) {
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

    // Draw color-coded POI badges (Oficina, Posto, Mercado, Banco, Roupas, Garagem)
    var poiList = world.getPOIs ? world.getPOIs() : [];
    var poiStyle = {
      oficina: { bg: '#f2b705', ch: 'O', fg: '#191410' },
      posto:   { bg: '#ef4444', ch: 'P', fg: '#ffffff' },
      mercado: { bg: '#22c55e', ch: 'M', fg: '#0c1f12' },
      banco:   { bg: '#38bdf8', ch: 'B', fg: '#0c1f2e' },
      roupas:  { bg: '#ec4899', ch: 'R', fg: '#ffffff' },
      garagem: { bg: '#f97316', ch: 'G', fg: '#ffffff' },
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

  function tick(now) {
    var dt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
    lastTime = now;
    elapsed += dt;

    var keySteer = ((keys.KeyA || keys.ArrowLeft) ? 1 : 0) - ((keys.KeyD || keys.ArrowRight) ? 1 : 0);
    var drvInput = {
      fwd: !!(keys.KeyW || keys.ArrowUp || touchDrive.fwd),
      back: !!(keys.KeyS || keys.ArrowDown || touchDrive.back),
      steer: Math.abs(driveJoyX) > 0.05 ? driveJoyX : keySteer,
      left: !!(keys.KeyA || keys.ArrowLeft),
      right: !!(keys.KeyD || keys.ArrowRight),
      brake: !!(keys.Space || touchDrive.brake),
    };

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
          mech.setVisible(false);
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
          camYaw = uno.state.yaw; camDist = 6.2;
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
      var isRunning = !!(keys.ShiftLeft || keys.ShiftRight || joyLen > 0.72);
      mech.update(dt, mx, mz, isRunning, world, sound, uno, traffic);
    }

    if (world.getNightFactor) uno.state.nightFactor = world.getNightFactor();
    uno.update(dt, drvInput, started && activeKind === 'uno' && !doorSeq, world, traffic, sound, fx, liteMode);
    if (hijacked && started && !doorSeq) {
      updateHijacked(dt, drvInput);
    }

    var focus = getActiveEntity();
    var focusSpeed = activeKind === 'uno' ? uno.state.speed : (hijacked ? hijackedState.speed : mech.state.speed);
    var focusYaw = focus.yaw || 0;
    world.updateChunks(focus.x, focus.z, liteMode || isSoftwareGl || isMobile, false);
    if (world.updateEnvironment) world.updateEnvironment(dt, focus.x, focus.z, sound);
    if (world.updateBirds) world.updateBirds(dt, focus.x, focus.z);
    if (world.updatePlanes) world.updatePlanes(dt, focus.x, focus.z);
    if (world.updateProps) world.updateProps(dt, fx, sound);
    traffic.update(dt, focus.x, focus.z, focusYaw, focusSpeed, focus, mech.state, world, fx, sound);
    // Subtle water mist spray behind tires when driving fast in the rain
    if (driving && !liteMode && world.getWetness && world.getWetness() > 0.35 && Math.abs(focusSpeed) > 6.0 && Math.random() < 0.45) {
      var backX = focus.x + Math.sin(focusYaw) * 1.65;
      var backZ = focus.z + Math.cos(focusYaw) * 1.65;
      fx.spawnSmoke(backX + (Math.random() - 0.5) * 1.1, 0.16, backZ + (Math.random() - 0.5) * 0.4, 0, 0.38, 0, 0xcbd5e1, 0.22, 0.95, 0.22, 0.42);
    }
    fx.update(dt);
    world.updateShadowTarget(focus.x, focus.z);

    // Camera Rig — ALWAYS stays smoothly behind vehicle tail (NEVER flips 180° in reverse!)
    if (!started) {
      var ang = Math.sin(elapsed * 0.16) * 0.35 + 0.55;
      camera.position.set(uno.state.x + Math.sin(ang) * 7.8, 2.35, uno.state.z + Math.cos(ang) * 7.8);
      camera.lookAt(uno.state.x + 1.2, 0.9, uno.state.z - 2.2);
    } else {
      var vehSpeed = activeKind === 'uno' ? uno.state.speed : (hijacked ? hijackedState.speed : 0);
      if (driving && elapsed - lastMouseLook > 0.95) {
        var ty = activeKind === 'uno' ? uno.state.yaw : hijacked.yaw;
        var diff = ((ty - camYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
        if (diff < -Math.PI) diff += Math.PI * 2;
        camYaw += diff * Math.min(1, dt * (Math.abs(vehSpeed) > 1.0 ? 5.2 : 1.6));
      }
      var targetDist = driving ? camDist + Math.min(1.8, Math.abs(vehSpeed) * 0.06) : camDist;
      camTgt.set(focus.x, (focus.y || 0) + 1.35, focus.z);
      camWant.set(
        camTgt.x + Math.sin(camYaw) * Math.cos(camPitch) * targetDist,
        Math.max(0.95, camTgt.y + Math.sin(camPitch) * targetDist),
        camTgt.z + Math.cos(camYaw) * Math.cos(camPitch) * targetDist
      );
      camera.position.lerp(camWant, Math.min(1, dt * 10));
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
      if (autoSaveTimer >= 3.0) {
        autoSaveTimer = 0;
        saveGame(true);
      }
    }

    renderer.render(scene, camera);

    hudTimer -= dt;
    if (hudTimer <= 0) {
      hudTimer = 0.12;
      if (hudClock && world.getTimeString) hudClock.textContent = world.getTimeString();
      if (started) {
        syncUI();
        drawMinimap(focus);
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
