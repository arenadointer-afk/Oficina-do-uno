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
    if (kind === 'ok') {
      glbHideTimer = setTimeout(function () {
        glbStatusEl.style.display = 'none';
        glbHideTimer = 0;
      }, 3200);
    }
  }
  if (uno.loadGlb) uno.loadGlb(null, updateGlbStatus);

  var mech = window.createMechanic(scene, tex);
  mech.state.x = -3.2;
  mech.state.z = -2.4;
  mech.state.yaw = -0.9;

  // === Game State ===
  var started = false;
  var driving = false;
  var activeKind = null;    // null | 'uno' | 'car' | 'moto' | 'bike'
  var hijacked = null;      // reference to currently ridden traffic vehicle object
  var hijackedState = { speed: 0, steer: 0, pitch: 0, roll: 0, skidTick: 0 };
  var doorSeq = null;
  var money = 220;
  var msgTimer = 0;
  var camYaw = -0.52;
  var camPitch = 0.22;
  var camDist = 6.2;
  var lastMouseLook = -10;
  var elapsed = 0;

  var keys = {};
  var touchDrive = { fwd: false, back: false, left: false, right: false, brake: false };
  var joyVec = { x: 0, y: 0 };

  // DOM References
  var startOverlay = $('start-overlay');
  var hudTop = $('hud-vitals');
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
  var msgEl = $('msg');
  var promptBar = $('prompt-bar');
  var btnEnter = $('btn-enter');
  var btnHood = $('btn-hood');
  var maintPanel = $('maint-panel');
  var btnOil = $('btn-oil');
  var btnWater = $('btn-water');
  var btnAir = $('btn-air');
  var fuelPanel = $('fuel-panel');
  var driveControls = $('drive-controls');
  var walkControls = $('walk-controls');
  var btnLights = $('btn-lights');
  var btnQuality = $('btn-quality');
  var btnMute = $('btn-mute');

  function showMsg(txt, dur) {
    msgEl.textContent = txt;
    msgEl.style.display = 'block';
    msgTimer = dur || 2.8;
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
        showMsg('Você desceu de: ' + (activeKind === 'bike' ? 'Bicicleta' : activeKind === 'moto' ? 'Moto' : 'Carro'), 1.8);
        hijacked = null;
        driving = false;
        activeKind = null;
        camDist = 5.6;
      }
      syncUI();
      return;
    }

    var cand = getEnterCandidate();
    if (!cand) return showMsg('Chegue perto do Uno-S, carro, moto ou bicicleta.', 2.0);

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
      // Hijack traffic car, moto, or bicycle (pulls driver/rider off & knocks them down!)
      hijacked = traffic.hijackVehicle(cand.target, fx, sound);
      hijackedState.speed = 0;
      hijackedState.steer = 0;
      hijackedState.pitch = 0;
      hijackedState.roll = 0;
      driving = true;
      activeKind = hijacked.kind;
      camYaw = hijacked.yaw;
      camDist = hijacked.kind === 'car' ? 6.2 : 4.8;
      // Show mechanic seated on bikes/motos; hide inside closed cars
      if (hijacked.kind === 'car') {
        mech.setVisible(false);
        sound.playDoor(true);
      } else {
        mech.setVisible(true);
        sound.playBeep(520, 0.08);
      }
      var label = hijacked.kind === 'bike' ? 'Bicicleta' : hijacked.kind === 'moto' ? 'Moto' : 'Carro';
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

  function doOil() {
    sound.unlock();
    var s = uno.state;
    if (s.oil >= 98) return showMsg('Óleo já está no nível máximo!', 2.0);
    if (money < 35) return showMsg('Dinheiro insuficiente (R$ 35).', 2.0);
    money -= 35; s.oil = 100; sound.playOil();
    showMsg('Óleo verificado e completado (100%)! -R$ 35', 2.6); syncUI();
  }
  function doWater() {
    sound.unlock();
    var s = uno.state;
    if (s.water >= 98) return showMsg('Água do radiador já está cheia!', 2.0);
    s.water = 100; sound.playWater();
    showMsg('Água do radiador completada (100%)!', 2.4); syncUI();
  }
  function doAir() {
    sound.unlock();
    var s = uno.state;
    if (s.psi >= 29.8) return showMsg('Os 4 pneus já estão calibrados (30 PSI).', 2.0);
    s.psi = 30; sound.playAir();
    showMsg('Pneus calibrados em 30 PSI!', 2.4); syncUI();
  }
  function doFuel(liters) {
    sound.unlock();
    var s = uno.state;
    var room = s.maxFuel - s.fuel;
    if (room < 0.4) return showMsg('Tanque já está cheio!', 2.0);
    var add = Math.min(room, liters);
    var cost = Math.round(add * 5.8);
    if (money < cost) return showMsg('Saldo insuficiente (R$ ' + cost + ').', 2.0);
    money -= cost; s.fuel += add;
    sound.playBeep(760, 0.14);
    setTimeout(function () { sound.playBeep(980, 0.16); }, 130);
    showMsg('Abastecido +' + add.toFixed(1) + ' L (-R$ ' + cost + ')', 2.6); syncUI();
  }

  function syncUI() {
    var s = uno.state;
    hudMoney.textContent = 'R$ ' + Math.round(money);
    vFuel.textContent = Math.round((s.fuel / s.maxFuel) * 100) + '%';
    vOil.textContent = Math.round(s.oil) + '%';
    vWater.textContent = Math.round(s.water) + '%';
    vPsi.textContent = Math.round(s.psi) + ' PSI';
    vFuel.style.color = s.fuel < 9 ? '#f87171' : '#fbbf24';
    vOil.style.color = s.oil < 25 ? '#f87171' : '#a3e635';
    vWater.style.color = s.water < 25 ? '#f87171' : '#38bdf8';
    vPsi.style.color = s.psi < 22 ? '#f87171' : '#e2e8f0';

    driveControls.style.display = started && driving ? 'block' : 'none';
    walkControls.style.display = started && !driving ? 'block' : 'none';
    hudSpeedo.style.display = started && driving ? 'block' : 'none';
    btnLights.textContent = s.lightsOn ? 'Faróis: ON' : 'Faróis: OFF';
    btnLights.classList.toggle('active', s.lightsOn);

    if (driving) {
      var ref = getActiveEntity();
      var isUno = activeKind === 'uno';
      var nearPump = isUno && world.nearAnyPump(ref.x, ref.z);
      var nearAir = isUno && world.nearAnyAir(ref.x, ref.z);
      fuelPanel.style.display = nearPump ? 'flex' : 'none';
      maintPanel.style.display = nearAir ? 'flex' : 'none';
      if (nearAir) {
        btnOil.style.display = 'none';
        btnWater.style.display = 'none';
        btnAir.style.display = 'inline-block';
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
      btnEnter.textContent = cand.kind === 'uno' ? 'Entrar no Uno (E)'
        : cand.kind === 'bike' ? 'Pegar Bicicleta (E)'
        : cand.kind === 'moto' ? 'Pegar Moto (E)'
        : 'Pegar Carro (E)';
    }
    btnHood.style.display = showHood ? 'inline-block' : 'none';
    btnHood.textContent = s.hoodOpen ? 'Fechar Capô' : 'Abrir Capô';

    var showMaint = started && !doorSeq && (s.hoodOpen || (dShop < 9.5 && dUno < 8.5) || nearAirW);
    maintPanel.style.display = showMaint ? 'flex' : 'none';
    btnOil.style.display = (s.hoodOpen || dShop < 9.5) ? 'inline-block' : 'none';
    btnWater.style.display = (s.hoodOpen || dShop < 9.5) ? 'inline-block' : 'none';
    btnAir.style.display = (dUno < 5.0 || nearAirW || dShop < 9.5) ? 'inline-block' : 'none';
    fuelPanel.style.display = started && !doorSeq && nearPumpW ? 'flex' : 'none';
  }

  // Drive physics for ANY hijacked car, moto, or bicycle!
  function updateHijacked(dt, input) {
    var v = hijacked;
    var hs = hijackedState;
    var isBike = v.kind === 'bike';
    var isMoto = v.kind === 'moto';
    var maxSp = isBike ? 11.5 : isMoto ? 34 : 26;
    var accel = isBike ? 7.8 : isMoto ? 19.5 : 13.0;
    var thr = 0, brk = false, hb = false;
    var burnout = 0, skidAmt = 0;

    if (input.fwd) thr = 1;
    else if (input.back) {
      if (hs.speed > 1.0) brk = true;
      else thr = -1;
    }
    if (input.brake) { brk = true; hb = true; }

    var steerIn = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    var scaleS = 1 / (1 + Math.abs(hs.speed) * 0.045);
    hs.steer += (steerIn * (isBike ? 0.85 : 0.60) * scaleS - hs.steer) * Math.min(1, dt * 9.5);

    if (!isBike && thr > 0 && hb && Math.abs(hs.speed) < 3.0) {
      burnout = 1.0; skidAmt = 1.0;
      hs.speed *= Math.exp(-6 * dt);
    } else if (thr > 0 && hs.speed < maxSp) {
      if (!isBike && hs.speed >= 0 && hs.speed < 6.0) {
        burnout = (1 - hs.speed / 6.0) * 0.72;
        skidAmt = Math.max(skidAmt, burnout * 0.8);
      }
      hs.speed += accel * dt;
    } else if (thr < 0 && hs.speed > -(isBike ? 3.5 : 9.0)) {
      hs.speed -= (isBike ? 5.0 : 9.5) * dt;
    } else if (brk) {
      var d = (hb ? 22 : 18) * dt;
      if (Math.abs(hs.speed) > 2.8) skidAmt = Math.min(1, Math.abs(hs.speed) / 14);
      if (Math.abs(hs.speed) <= d) hs.speed = 0;
      else hs.speed -= Math.sign(hs.speed) * d;
    } else {
      hs.speed *= Math.exp(-(isBike ? 1.4 : 0.9) * dt);
    }

    if (Math.abs(hs.speed) > 0.2) {
      var dir = hs.speed >= 0 ? 1 : -1;
      var turnF = Math.min(1, Math.abs(hs.speed) / 3.2);
      v.yaw += hs.steer * turnF * dir * (isBike ? 2.8 : isMoto ? 2.55 : 2.2) * (hb ? 1.32 : 1.0) * dt;
      if (!isBike && Math.abs(hs.steer) > 0.25 && Math.abs(hs.speed) > 8.5) {
        skidAmt = Math.max(skidAmt, Math.min(1, (Math.abs(hs.speed) - 6.0) / 12));
      }
    }

    if (isBike) {
      sound.updateEngine(false, 0, 0);
      if (sound.updateScreech) sound.updateScreech(skidAmt * 0.35);
    } else {
      sound.updateEngine(true, Math.min(1, Math.abs(hs.speed) / (isMoto ? 20 : 24) + burnout * 0.55), thr > 0 ? 1 : 0);
      if (sound.updateScreech) sound.updateScreech(Math.max(burnout * 0.85, skidAmt * 0.85));
    }

    var nx = v.x - Math.sin(v.yaw) * hs.speed * dt;
    var nz = v.z - Math.cos(v.yaw) * hs.speed * dt;
    var rad = v.kind === 'car' ? 1.4 : 0.65;
    var col = world.collide(nx, nz, rad);
    var hardHit = col.hit;
    var tc = traffic.collideVehicles(col.x, col.z, rad, hs.speed, v, fx, sound);
    if (tc.hit) {
      col.x = tc.x; col.z = tc.z; col.hit = true;
      if (tc.hardHit) hardHit = true;
    }
    // Also collide with the player's parked Fiat Uno-S!
    var uc = uno.collideCircle(col.x, col.z, rad);
    if (uc.hit) {
      col.x = uc.x; col.z = uc.z; col.hit = true; hardHit = true;
    }

    v.x = col.x; v.z = col.z;
    if (hardHit && Math.abs(hs.speed) > 1.8) {
      var imp = Math.min(1.4, Math.abs(hs.speed) / 14);
      if (sound.playCrash) sound.playCrash(imp);
      fx.emitCrash(v.x - Math.sin(v.yaw) * rad, world.groundY(v.x, v.z), v.z - Math.cos(v.yaw) * rad, imp);
      hs.speed *= -0.25;
    }

    // Skid marks & smoke on burnout/braking/drift!
    hs.skidTick -= dt;
    if ((skidAmt > 0.18 || burnout > 0.18) && hs.skidTick <= 0) {
      hs.skidTick = 0.04;
      var cosY = Math.cos(v.yaw), sinY = Math.sin(v.yaw);
      if (v.kind === 'car') {
        for (var side = -1; side <= 1; side += 2) {
          var lx = side * 0.68, lz = 1.15;
          var wx = v.x + lx * cosY + lz * sinY;
          var wz = v.z - lx * sinY + lz * cosY;
          fx.addSkid(wx, world.groundY(wx, wz), wz, v.yaw, 0.24, 0.72, 0.35 + skidAmt * 0.4);
          fx.spawnSmoke(wx, world.groundY(wx, wz) + 0.2, wz, 0, 0.6, 0, 0xd9d4cc, 0.28, 1.35, 0.35, 0.55);
        }
      } else {
        var bx = v.x + 0.55 * sinY, bz = v.z + 0.55 * cosY;
        fx.addSkid(bx, world.groundY(bx, bz), bz, v.yaw, 0.12, 0.58, 0.45);
        if (!isBike) fx.spawnSmoke(bx, world.groundY(bx, bz) + 0.2, bz, 0, 0.55, 0, 0xd9d4cc, 0.24, 1.05, 0.32, 0.45);
      }
    }

    v.wheelAng -= (hs.speed / 0.30 + burnout * 24) * dt;
    for (var wi = 0; wi < v.wheels.length; wi++) v.wheels[wi].rotation.x = v.wheelAng;
    var lean = (isBike || isMoto) ? -hs.steer * Math.min(Math.abs(hs.speed), 14) * 0.025 : 0;
    v.bikeBody.rotation.z = lean;
    v.g.position.set(v.x, world.groundY(v.x, v.z), v.z);
    v.g.rotation.y = v.yaw;

    // Position player mechanic cleanly seated on bike or moto!
    if (isBike || isMoto) {
      mech.setPose(v.x, world.groundY(v.x, v.z) + (isBike ? 0.38 : 0.34), v.z, v.yaw, 0.82);
    }
  }

  // === Controls Binding ===
  $('btn-play').addEventListener('click', function () {
    sound.unlock();
    started = true;
    startOverlay.classList.add('hidden');
    hudTop.style.display = 'flex';
    showMsg('WASD/Joystick: Andar · E: Entrar/Pegar veículo · Espaço: Drift/Freio', 3.8);
    syncUI();
  });

  btnEnter.addEventListener('click', toggleEnterCar);
  $('btn-exit-car').addEventListener('click', toggleEnterCar);
  btnHood.addEventListener('click', toggleHood);
  btnOil.addEventListener('click', doOil);
  btnWater.addEventListener('click', doWater);
  btnAir.addEventListener('click', doAir);
  $('btn-fuel-10').addEventListener('click', function () { doFuel(10); });
  $('btn-fuel-20').addEventListener('click', function () { doFuel(20); });
  $('btn-fuel-full').addEventListener('click', function () { doFuel(45); });
  btnLights.addEventListener('click', function () {
    sound.unlock();
    uno.state.lightsOn = !uno.state.lightsOn;
    sound.playBeep(640, 0.06);
    syncUI();
  });
  $('btn-horn').addEventListener('pointerdown', function (e) { e.stopPropagation(); sound.unlock(); sound.playHorn(); });
  btnMute.addEventListener('click', function () {
    sound.unlock();
    sound.setMuted(!sound.muted);
    btnMute.textContent = sound.muted ? 'Som: OFF' : 'Som: ON';
  });
  btnQuality.addEventListener('click', function () {
    liteMode = !liteMode;
    renderer.shadowMap.enabled = !liteMode && !isSoftwareGl;
    renderer.setPixelRatio(liteMode ? 1 : Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    btnQuality.textContent = liteMode ? 'Gráf: Leve' : 'Gráf: Alto';
    showMsg(liteMode ? 'Modo desempenho leve ativado.' : 'Sombras suaves e faróis ativados.', 2.0);
  });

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
  bindHold('btn-left', 'left');
  bindHold('btn-right', 'right');
  bindHold('btn-hb', 'brake');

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

  function tick(now) {
    var dt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
    lastTime = now;
    elapsed += dt;

    var drvInput = {
      fwd: !!(keys.KeyW || keys.ArrowUp || touchDrive.fwd),
      back: !!(keys.KeyS || keys.ArrowDown || touchDrive.back),
      left: !!(keys.KeyA || keys.ArrowLeft || touchDrive.left),
      right: !!(keys.KeyD || keys.ArrowRight || touchDrive.right),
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
      if (Math.hypot(joyVec.x, joyVec.y) > 0.08) {
        mx += rgtX * joyVec.x - fwdX * joyVec.y;
        mz += rgtZ * joyVec.x - fwdZ * joyVec.y;
      }
      mech.update(dt, mx, mz, !!(keys.ShiftLeft || keys.ShiftRight), world, sound, uno, traffic);
    }

    uno.update(dt, drvInput, started && activeKind === 'uno' && !doorSeq, world, traffic, sound, fx, liteMode);
    if (hijacked && started && !doorSeq) {
      updateHijacked(dt, drvInput);
    }

    var focus = getActiveEntity();
    world.updateChunks(focus.x, focus.z, liteMode || isSoftwareGl);
    traffic.update(dt, focus.x, focus.z, focus, mech.state, world, fx, sound);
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

    renderer.render(scene, camera);

    hudTimer -= dt;
    if (hudTimer <= 0) {
      hudTimer = 0.12;
      if (started) syncUI();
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
          : 'km/h · CARRO';
        speedoFuel.style.width = activeKind === 'uno'
          ? Math.round((uno.state.fuel / uno.state.maxFuel) * 100) + '%'
          : '100%';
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
