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
  var touchDrive = { fwd: false, back: false, brake: false };
  var driveJoyX = 0; // Free Fire circular analog steering (-1 right..+1 left)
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
  var minimapWrap = $('minimap-wrap');
  var minimapCanvas = $('minimap');
  var minimapCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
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
    if (svc.kind !== 'uno') return showMsg('Radiador disponível para o Fiat Uno-S.', 2.0);
    var s = uno.state;
    if (s.water >= 98) return showMsg('Água do radiador já está cheia!', 2.0);
    s.water = 100; sound.playWater();
    showMsg('Água do radiador completada (100%)!', 2.4); syncUI();
  }
  function doAir() {
    sound.unlock();
    var svc = getServiceVehicle();
    if (!isVehicleStopped(svc)) return showMsg('Pare o veículo para calibrar os pneus.', 2.0);
    var s = svc.target;
    var maxPsi = svc.isUno ? 30 : (s.maxPsi || 30);
    if (s.psi >= maxPsi - 0.3) return showMsg('Pneus já estão calibrados (' + maxPsi + ' PSI)!', 2.0);
    runStationOrShopService('air', 'Frentista calibrando os pneus...', function () {
      s.psi = maxPsi; sound.playAir();
      showMsg('Pneus calibrados em ' + maxPsi + ' PSI!', 2.4);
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

  function doRepair() {
    sound.unlock();
    var s = uno.state;
    if (s.damage <= 0.5 && !s.hlBrokenL && !s.hlBrokenR) {
      return showMsg('Lataria e faróis do Uno-S já estão perfeitos!', 2.0);
    }
    var cost = Math.max(20, Math.round(s.damage * 0.7));
    if (money < cost) return showMsg('Dinheiro insuficiente (R$ ' + cost + ').', 2.0);
    money -= cost;
    if (uno.repair) uno.repair();
    sound.playBeep(680, 0.12);
    setTimeout(function () { sound.playBeep(920, 0.14); }, 110);
    showMsg('Uno-S reparado! Faróis e lataria novos (-R$ ' + cost + ')', 2.8);
    syncUI();
  }

  function handlePoiAction(slot) {
    sound.unlock();
    if (!activePoi) return;
    if (activePoi.kind === 'mercado') {
      if (slot === 0) {
        if (money < 15) return showMsg('Dinheiro insuficiente (R$ 15).', 2.0);
        money -= 15; uno.state.water = 100; sound.playWater();
        showMsg('Água mineral & lanche comprados! Radiador cheio (-R$ 15)', 2.4);
      } else {
        if (money < 40) return showMsg('Dinheiro insuficiente (R$ 40).', 2.0);
        money -= 40; if (uno.repair) uno.repair(); sound.playBeep(820, 0.15);
        showMsg('Kit de reparo aplicado! Uno-S 100% (-R$ 40)', 2.5);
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
        sound.playDoor(false);
        showMsg('Veículo guardado em segurança na Garagem!', 2.4);
      }
    }
    syncUI();
  }

  function syncUI() {
    var svc = getServiceVehicle();
    var s = uno.state;
    var vs = svc.target;
    hudMoney.textContent = 'R$ ' + Math.round(money);
    if (minimapWrap) minimapWrap.style.display = started ? 'block' : 'none';

    var bodyIntegrity = Math.max(0, Math.round(100 - (s.damage || 0)));
    if (chipDmg && vDmg) {
      chipDmg.style.display = (!driving || activeKind === 'uno') ? 'block' : 'none';
      vDmg.textContent = bodyIntegrity + '%';
      vDmg.style.color = bodyIntegrity < 50 ? '#f87171' : bodyIntegrity < 80 ? '#fbbf24' : '#4ade80';
    }

    if (driving && svc.kind === 'bike') {
      chipFuel.style.display = 'none';
      chipOil.style.display = 'none';
      chipWater.style.display = 'none';
      chipPsi.style.display = 'block';
      vPsi.textContent = Math.round(vs.psi || 30) + ' PSI';
      vPsi.style.color = (vs.psi || 30) < 28 ? '#f87171' : '#e2e8f0';
    } else if (driving && svc.kind === 'moto') {
      chipFuel.style.display = 'block';
      chipOil.style.display = 'block';
      chipWater.style.display = 'none';
      chipPsi.style.display = 'block';
      vFuel.textContent = Math.round(((vs.fuel || 0) / (vs.maxFuel || 14)) * 100) + '%';
      vOil.textContent = Math.round(vs.oil || 0) + '%';
      vPsi.textContent = Math.round(vs.psi || 24) + ' PSI';
      vFuel.style.color = (vs.fuel || 0) < 3 ? '#f87171' : '#fbbf24';
      vOil.style.color = (vs.oil || 0) < 25 ? '#f87171' : '#a3e635';
      vPsi.style.color = (vs.psi || 24) < 22 ? '#f87171' : '#e2e8f0';
    } else {
      chipFuel.style.display = 'block';
      chipOil.style.display = 'block';
      chipWater.style.display = svc.kind === 'car' ? 'none' : 'block';
      chipPsi.style.display = 'block';
      vFuel.textContent = Math.round((vs.fuel / (vs.maxFuel || 45)) * 100) + '%';
      vOil.textContent = Math.round(vs.oil) + '%';
      vWater.textContent = Math.round(s.water) + '%';
      vPsi.textContent = Math.round(vs.psi) + ' PSI';
      vFuel.style.color = vs.fuel < 9 ? '#f87171' : '#fbbf24';
      vOil.style.color = vs.oil < 25 ? '#f87171' : '#a3e635';
      vWater.style.color = s.water < 25 ? '#f87171' : '#38bdf8';
      vPsi.style.color = vs.psi < 22 ? '#f87171' : '#e2e8f0';
    }

    driveControls.style.display = started && driving ? 'block' : 'none';
    walkControls.style.display = started && !driving ? 'block' : 'none';
    hudSpeedo.style.display = started && driving ? 'block' : 'none';
    btnLights.textContent = s.lightsOn ? 'FAROL' : 'OFF';
    btnLights.classList.toggle('active', s.lightsOn);

    // Contextual City POI panel (Mercado, Banco, Loja de Roupas, Garagem)
    var refEnt = getActiveEntity();
    activePoi = started && world.findNearPOI ? world.findNearPOI(refEnt.x, refEnt.z, 5.4) : null;
    if (activePoi && !doorSeq && (!driving || activePoi.kind === 'garagem')) {
      poiPanel.style.display = 'flex';
      if (activePoi.kind === 'mercado') {
        btnPoiA.textContent = 'Mercado: Água (R$15)';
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
        btnPoiB.textContent = 'Guardar Veículo';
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
        btnAir.style.display = showBikeAir ? 'inline-block' : 'none';
        btnAir.textContent = 'Encher Pneu';
      } else {
        var isMoto = activeKind === 'moto';
        var showFuel = stopped && nearPump;
        var showOil = stopped && (nearPump || nearStation || dShopD < 8.5);
        var showAir = stopped && (nearAir || nearStation || dShopD < 8.5);
        var showRep = stopped && activeKind === 'uno' && dShopD < 8.5 && (s.damage > 0 || s.hlBrokenL || s.hlBrokenR);
        fuelPanel.style.display = showFuel ? 'flex' : 'none';
        btnFuel10.textContent = isMoto ? '+5 L' : '+10 L';
        btnFuel20.textContent = isMoto ? '+10 L' : '+20 L';
        btnFuelFull.textContent = 'Encher Tanque';
        maintPanel.style.display = (showOil || showAir || showRep) ? 'flex' : 'none';
        btnOil.style.display = showOil ? 'inline-block' : 'none';
        btnOil.textContent = isMoto ? 'Óleo Moto (R$25)' : 'Óleo (R$35)';
        btnWater.style.display = 'none';
        btnRepair.style.display = showRep ? 'inline-block' : 'none';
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
    btnOil.textContent = 'Óleo (R$35)';
    btnWater.style.display = (s.hoodOpen || dShop < 9.5) ? 'inline-block' : 'none';
    btnRepair.style.display = (dShop < 9.5 && (s.damage > 0 || s.hlBrokenL || s.hlBrokenR)) ? 'inline-block' : 'none';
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
    var maxSp = isBike ? 9.0 : isMoto ? 22.5 : 18.5;
    var accel = isBike ? 5.2 : isMoto ? 10.5 : 7.8;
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
    var scaleS = 1 / (1 + Math.abs(hs.speed) * 0.062);
    hs.steer += (steerIn * (isBike ? 0.72 : 0.52) * scaleS - hs.steer) * Math.min(1, dt * 8.5);

    var hasFuel = isBike ? true : ((v.fuel || 0) > 0.05);
    if (!isBike && thr > 0 && hb && hasFuel && Math.abs(hs.speed) < 2.8) {
      burnout = 1.0; skidAmt = 1.0;
      hs.speed *= Math.exp(-6 * dt);
    } else if (thr > 0 && hasFuel && hs.speed < maxSp) {
      if (!isBike && hs.speed >= 0 && hs.speed < 4.5) {
        burnout = (1 - hs.speed / 4.5) * 0.65;
        skidAmt = Math.max(skidAmt, burnout * 0.8);
      }
      hs.speed += accel * dt;
    } else if (thr < 0 && hasFuel && hs.speed > -(isBike ? 3.0 : 7.0)) {
      hs.speed -= (isBike ? 4.2 : 6.4) * dt;
    } else if (brk) {
      var d = (hb ? 18 : 14) * dt;
      if (Math.abs(hs.speed) > 2.6) skidAmt = Math.min(1, Math.abs(hs.speed) / 11);
      if (Math.abs(hs.speed) <= d) hs.speed = 0;
      else hs.speed -= Math.sign(hs.speed) * d;
    } else {
      hs.speed *= Math.exp(-(isBike ? 1.5 : 1.1) * dt);
    }

    if (Math.abs(hs.speed) > 0.2) {
      var dir = hs.speed >= 0 ? 1 : -1;
      var turnF = Math.min(1, Math.abs(hs.speed) / 3.2);
      v.yaw += hs.steer * turnF * dir * (isBike ? 2.2 : isMoto ? 2.0 : 1.8) * (hb ? 1.28 : 1.0) * dt;
      if (!isBike && Math.abs(hs.steer) > 0.28 && Math.abs(hs.speed) > 6.8) {
        skidAmt = Math.max(skidAmt, Math.min(1, (Math.abs(hs.speed) - 5.5) / 9.5));
      }
      // Realistic vital wear so gas station services matter for moto/car/bike!
      var distW = Math.abs(hs.speed) * dt;
      if (isBike) {
        v.psi = Math.max(18, (v.psi || 30) - distW * 0.004);
      } else {
        v.fuel = Math.max(0, (v.fuel || 0) - distW * (isMoto ? 0.006 : 0.008));
        v.oil = Math.max(8, (v.oil || 60) - distW * 0.007);
        v.psi = Math.max(16, (v.psi || 24) - distW * 0.004);
      }
    }

    if (isBike) {
      sound.updateEngine(false, 0, 0);
      if (sound.updateScreech) sound.updateScreech(skidAmt * 0.35);
    } else {
      sound.updateEngine(hasFuel, Math.min(1, Math.abs(hs.speed) / (isMoto ? 20 : 24) + burnout * 0.55), thr > 0 ? 1 : 0);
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

    // Real Gravity & Stunt Ramp Flight for hijacked car/moto/bike!
    var baseG = world.groundY(v.x, v.z);
    var rampH = world.getRampAt ? world.getRampAt(v.x, v.z) : null;
    var surfH = rampH ? (baseG + rampH.y) : baseG;
    if (hs.airborne) {
      hs.vy = (hs.vy || 0) - 19.5 * dt;
      hs.y = (hs.y || baseG) + hs.vy * dt;
      if (hs.y <= surfH) {
        if (Math.abs(hs.vy) > 4.2) {
          fx.emitDustBurst(v.x, surfH + 0.15, v.z, 7);
          if (sound.playCrash) sound.playCrash(Math.min(1.0, Math.abs(hs.vy) / 12));
        }
        hs.y = surfH; hs.vy = 0; hs.airborne = false;
      }
    } else if (rampH) {
      var fwdD = (-Math.sin(v.yaw) * rampH.dirX + -Math.cos(v.yaw) * rampH.dirZ) * hs.speed;
      if (rampH.edge && fwdD > 5.0) {
        hs.vy = Math.max(4.8, fwdD * rampH.slope * 1.4);
        hs.airborne = true;
        hs.y = surfH + 0.12;
      } else {
        hs.y = surfH;
      }
    } else {
      hs.y = baseG;
    }

    v.wheelAng -= (hs.speed / 0.30 + burnout * 24) * dt;
    for (var wi = 0; wi < v.wheels.length; wi++) v.wheels[wi].rotation.x = v.wheelAng;
    var lean = (isBike || isMoto) ? -hs.steer * Math.min(Math.abs(hs.speed), 14) * 0.025 : 0;
    v.bikeBody.rotation.z = lean;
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
  btnRepair.addEventListener('click', doRepair);
  btnPoiA.addEventListener('click', function () { handlePoiAction(0); });
  btnPoiB.addEventListener('click', function () { handlePoiAction(1); });
  $('btn-fuel-10').addEventListener('click', function () {
    doFuel(activeKind === 'moto' ? 5 : 10);
  });
  $('btn-fuel-20').addEventListener('click', function () {
    doFuel(activeKind === 'moto' ? 10 : 20);
  });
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

    // Sidewalk / neighborhood base
    ctx.fillStyle = '#2b241f';
    ctx.fillRect(0, 0, W, H);

    var px = focus.x, pz = focus.z;
    function toMX(wx) { return cx + (wx - px) * scale; }
    function toMY(wz) { return cy + (wz - pz) * scale; }

    // Draw dark asphalt street grid matching world.js road corridors
    ctx.fillStyle = '#4b4d52';
    var xBase = Math.floor((px + 22) / 64) * 64 - 22;
    for (var rx = xBase - 128; rx <= xBase + 128; rx += 64) {
      var mx = toMX(rx);
      ctx.fillRect(mx - 7 * scale, 0, 14 * scale, H);
    }
    var zBase = Math.floor((pz - 2) / 32) * 32 + 2;
    for (var rz = zBase - 96; rz <= zBase + 96; rz += 32) {
      var mz = toMY(rz);
      ctx.fillRect(0, mz - 7 * scale, W, 14 * scale);
    }

    // Subtle yellow centerlines
    ctx.strokeStyle = 'rgba(218, 165, 32, 0.55)';
    ctx.lineWidth = 1;
    for (var rx2 = xBase - 128; rx2 <= xBase + 128; rx2 += 64) {
      var mx2 = toMX(rx2);
      ctx.beginPath(); ctx.moveTo(mx2, 0); ctx.lineTo(mx2, H); ctx.stroke();
    }
    for (var rz2 = zBase - 96; rz2 <= zBase + 96; rz2 += 32) {
      var mz2 = toMY(rz2);
      ctx.beginPath(); ctx.moveTo(0, mz2); ctx.lineTo(W, mz2); ctx.stroke();
    }

    // Draw traffic vehicle dots
    var vehs = traffic.getVehicles ? traffic.getVehicles() : [];
    for (var vi = 0; vi < vehs.length; vi++) {
      var v = vehs[vi];
      if (v.playerDriven) continue;
      var vx = toMX(v.x), vy = toMY(v.z);
      if (vx < 2 || vx > W - 2 || vy < 2 || vy > H - 2) continue;
      ctx.fillStyle = v.kind === 'moto' ? '#fb923c' : v.kind === 'bike' ? '#4ade80' : '#d1d5db';
      ctx.fillRect(vx - 1.5, vy - 1.5, 3, 3);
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
      var sx = Math.max(8, Math.min(W - 8, toMX(p.x)));
      var sy = Math.max(8, Math.min(H - 16, toMY(p.z)));
      var st = poiStyle[p.kind] || poiStyle.oficina;
      ctx.fillStyle = st.bg;
      ctx.beginPath(); ctx.arc(sx, sy, 5.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = st.fg;
      ctx.fillText(st.ch, sx, sy + 0.4);
    }

    // Draw player's Fiat Uno-S burgundy blip when walking or driving another vehicle
    if (activeKind !== 'uno') {
      var ux = Math.max(6, Math.min(W - 6, toMX(uno.state.x)));
      var uy = Math.max(6, Math.min(H - 14, toMY(uno.state.z)));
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
    var focusSpeed = activeKind === 'uno' ? uno.state.speed : (hijacked ? hijackedState.speed : mech.state.speed);
    var focusYaw = focus.yaw || 0;
    world.updateChunks(focus.x, focus.z, liteMode || isSoftwareGl);
    if (world.updateBirds) world.updateBirds(dt, focus.x, focus.z);
    traffic.update(dt, focus.x, focus.z, focusYaw, focusSpeed, focus, mech.state, world, fx, sound);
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
