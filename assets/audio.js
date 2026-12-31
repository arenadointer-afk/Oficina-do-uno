// Procedural Web Audio Engine — Fiat Uno-S 1.3 sound & Mechanic SFX
(function () {
  'use strict';

  function Sound() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.ready = false;
    this.engOsc1 = null;
    this.engOsc2 = null;
    this.engFilter = null;
    this.engGain = null;
    this.noiseBuf = null;
  }

  Sound.prototype.unlock = function () {
    if (this.ready) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(function () {});
      return;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.45;
      this.master.connect(this.ctx.destination);

      var sr = this.ctx.sampleRate;
      var buf = this.ctx.createBuffer(1, sr * 1.5, sr);
      var d = buf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;

      // Loops longos de ruído rosa para chuva e vento (durações diferentes entre si).
      // O fim é fundido no começo para o loop não estalar.
      var ctx = this.ctx;
      var pinkLoop = function (seconds, gain) {
        var len = Math.floor(sr * seconds), fade = Math.floor(sr * 0.25);
        var raw = new Float32Array(len + fade);
        var b0 = 0, b1 = 0, b2 = 0;
        for (var n = -sr; n < len + fade; n++) {
          var w = Math.random() * 2 - 1;
          b0 = 0.99765 * b0 + w * 0.0990460;
          b1 = 0.96300 * b1 + w * 0.2965164;
          b2 = 0.57000 * b2 + w * 1.0526913;
          if (n >= 0) raw[n] = (b0 + b1 + b2 + w * 0.1848) * gain;
        }
        var out = ctx.createBuffer(1, len, sr);
        var o = out.getChannelData(0);
        o.set(raw.subarray(0, len));
        for (var j = 0; j < fade; j++) {
          var a = (j / fade) * Math.PI / 2;
          o[j] = raw[j] * Math.sin(a) + raw[len + j] * Math.cos(a);
        }
        return out;
      };

      // Characteristic Fiat Uno Fiasa 1.3 warm woody exhaust drone
      this.engFilter = this.ctx.createBiquadFilter();
      this.engFilter.type = 'bandpass';
      this.engFilter.frequency.value = 290;
      this.engFilter.Q.value = 1.9;

      this.engGain = this.ctx.createGain();
      this.engGain.gain.value = 0;

      this.engOsc1 = this.ctx.createOscillator();
      this.engOsc1.type = 'sawtooth';
      this.engOsc1.frequency.value = 52;

      this.engOsc2 = this.ctx.createOscillator();
      this.engOsc2.type = 'triangle';
      this.engOsc2.frequency.value = 104;

      var g1 = this.ctx.createGain(); g1.gain.value = 0.55;
      var g2 = this.ctx.createGain(); g2.gain.value = 0.35;
      this.engOsc1.connect(g1).connect(this.engFilter);
      this.engOsc2.connect(g2).connect(this.engFilter);
      this.engFilter.connect(this.engGain).connect(this.master);
      this.engOsc1.start();
      this.engOsc2.start();

      // Continuous tire screech voice (burnout, hard braking, drifting)
      var scrSrc = this.ctx.createBufferSource();
      scrSrc.buffer = this.noiseBuf;
      scrSrc.loop = true;
      var scrBp = this.ctx.createBiquadFilter();
      scrBp.type = 'bandpass';
      scrBp.frequency.value = 1850;
      scrBp.Q.value = 9.5;
      var scrGain = this.ctx.createGain();
      scrGain.gain.value = 0;
      scrSrc.connect(scrBp).connect(scrGain).connect(this.master);
      scrSrc.start();
      this.scrBp = scrBp;
      this.scrGain = scrGain;

      // Ambient rain bed (soft filtered noise)
      var rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = pinkLoop(5.3, 0.193);
      rainSrc.loop = true;
      var rainLp = this.ctx.createBiquadFilter();
      rainLp.type = 'lowpass';
      rainLp.frequency.value = 1450;
      var rainHp = this.ctx.createBiquadFilter();
      rainHp.type = 'highpass';
      rainHp.frequency.value = 380;
      var rainGain = this.ctx.createGain();
      rainGain.gain.value = 0;
      rainSrc.connect(rainHp).connect(rainLp).connect(rainGain).connect(this.master);
      rainSrc.start();
      this.rainGain = rainGain;

      // Ambient wind bed (soft sweeping filtered noise for gusts & storms)
      var windSrc = this.ctx.createBufferSource();
      windSrc.buffer = pinkLoop(7.9, 0.146);
      windSrc.loop = true;
      var windBp = this.ctx.createBiquadFilter();
      windBp.type = 'bandpass';
      windBp.frequency.value = 340;
      windBp.Q.value = 2.6;
      var windGain = this.ctx.createGain();
      windGain.gain.value = 0;
      windSrc.connect(windBp).connect(windGain).connect(this.master);
      windSrc.start();
      this.windBp = windBp;
      this.windGain = windGain;

      // Police siren voice (alternating two-tone gated smoothly by intensity)
      var sirOsc = this.ctx.createOscillator();
      sirOsc.type = 'triangle';
      sirOsc.frequency.value = 680;
      var sirBp = this.ctx.createBiquadFilter();
      sirBp.type = 'bandpass';
      sirBp.frequency.value = 920;
      sirBp.Q.value = 2.0;
      var sirGain = this.ctx.createGain();
      sirGain.gain.value = 0;
      sirOsc.connect(sirBp).connect(sirGain).connect(this.master);
      sirOsc.start();
      this.sirOsc = sirOsc;
      this.sirGain = sirGain;

      this.ready = true;
    } catch (_e) {}
  };

  Sound.prototype.setMuted = function (m) {
    this.muted = m;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(m ? 0 : 0.45, this.ctx.currentTime, 0.04);
    }
  };

  Sound.prototype.updateEngine = function (on, rpm, throttle) {
    if (!this.ready || !this.ctx) return;
    var now = this.ctx.currentTime;
    if (!on) {
      this.engGain.gain.setTargetAtTime(0, now, 0.14);
      return;
    }
    var lope = Math.sin(now * 26) * 2.1;
    var freq = 48 + rpm * 108 + lope;
    this.engOsc1.frequency.setTargetAtTime(freq, now, 0.04);
    this.engOsc2.frequency.setTargetAtTime(freq * 2.0, now, 0.04);
    this.engFilter.frequency.setTargetAtTime(240 + rpm * 520 + throttle * 220, now, 0.05);
    this.engGain.gain.setTargetAtTime(0.08 + throttle * 0.11 + rpm * 0.05, now, 0.05);
  };

  Sound.prototype.updateScreech = function (intensity) {
    if (!this.ready || !this.ctx || !this.scrGain) return;
    var now = this.ctx.currentTime;
    var k = Math.max(0, Math.min(1, intensity || 0));
    this.scrBp.frequency.setTargetAtTime(1650 + k * 520, now, 0.04);
    this.scrGain.gain.setTargetAtTime(k * 0.14, now, 0.04);
  };

  Sound.prototype.updateRain = function (intensity) {
    if (!this.ready || !this.ctx || !this.rainGain) return;
    var now = this.ctx.currentTime;
    var k = Math.max(0, Math.min(1, intensity || 0));
    this.rainGain.gain.setTargetAtTime(k * 0.11, now, 0.25);
  };

  Sound.prototype.updateWind = function (intensity) {
    if (!this.ready || !this.ctx || !this.windGain) return;
    var now = this.ctx.currentTime;
    var k = Math.max(0, Math.min(1, intensity || 0));
    this.windBp.frequency.setTargetAtTime(260 + k * 420 + Math.sin(now * 0.9) * 90, now, 0.25);
    this.windGain.gain.setTargetAtTime(k * 0.085, now, 0.3);
  };

  Sound.prototype.updateSiren = function (intensity) {
    if (!this.ready || !this.ctx || !this.sirGain) return;
    var now = this.ctx.currentTime;
    var k = Math.max(0, Math.min(1, intensity || 0));
    if (k < 0.02) {
      this.sirGain.gain.setTargetAtTime(0, now, 0.12);
      return;
    }
    var wail = Math.sin(now * 6.5) > 0 ? 940 : 680;
    this.sirOsc.frequency.setTargetAtTime(wail, now, 0.035);
    this.sirGain.gain.setTargetAtTime(k * 0.11, now, 0.06);
  };

  Sound.prototype.playPunch = function () {
    if (!this.ready || !this.ctx) return;
    var now = this.ctx.currentTime;
    var o = this.ctx.createOscillator();
    var g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(195, now);
    o.frequency.exponentialRampToValueAtTime(52, now + 0.11);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    o.connect(g).connect(this.master);
    o.start(now); o.stop(now + 0.13);
    if (this.noiseBuf) {
      var s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
      var bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 1.6;
      var ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.20, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      s.connect(bp).connect(ng).connect(this.master);
      s.start(now, 0.1, 0.085);
    }
  };

  Sound.prototype.playThunder = function (strength) {
    if (!this.ready || !this.noiseBuf || !this.ctx) return;
    var now = this.ctx.currentTime;
    var p = Math.max(0.4, Math.min(1.2, strength || 0.85));
    var s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    var lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520 * p, now);
    lp.frequency.exponentialRampToValueAtTime(95, now + 2.4);
    var g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32 * p, now + 0.09);
    g.gain.exponentialRampToValueAtTime(0.14 * p, now + 0.6);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.7);
    s.connect(lp).connect(g).connect(this.master);
    s.start(now, Math.random() * 0.6, 2.8);
  };

  Sound.prototype.playDoor = function (open) {
    if (!this.ready) return;
    var now = this.ctx.currentTime;
    var o = this.ctx.createOscillator();
    var g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(open ? 190 : 125, now);
    o.frequency.exponentialRampToValueAtTime(open ? 85 : 52, now + 0.1);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    o.connect(g).connect(this.master);
    o.start(now); o.stop(now + 0.14);
  };

  Sound.prototype.playHood = function (open) {
    if (!this.ready) return;
    var now = this.ctx.currentTime;
    var o = this.ctx.createOscillator();
    var g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(open ? 110 : 210, now);
    o.frequency.exponentialRampToValueAtTime(open ? 220 : 88, now + 0.16);
    var lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600;
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    o.connect(lp).connect(g).connect(this.master);
    o.start(now); o.stop(now + 0.19);
  };

  Sound.prototype.playHorn = function () {
    if (!this.ready) return;
    var now = this.ctx.currentTime;
    [392, 493.88].forEach(function (f) {
      var o = this.ctx.createOscillator();
      var g = this.ctx.createGain();
      var lp = this.ctx.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.value = f;
      lp.type = 'lowpass'; lp.frequency.value = 1300;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.09, now + 0.02);
      g.gain.setValueAtTime(0.09, now + 0.22);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      o.connect(lp).connect(g).connect(this.master);
      o.start(now); o.stop(now + 0.29);
    }, this);
  };

  Sound.prototype.playOil = function () {
    if (!this.ready) return;
    var now = this.ctx.currentTime;
    for (var i = 0; i < 4; i++) {
      var o = this.ctx.createOscillator();
      var g = this.ctx.createGain();
      o.type = 'sine';
      var t = now + i * 0.09;
      o.frequency.setValueAtTime(220 + i * 28, t);
      o.frequency.exponentialRampToValueAtTime(420 + i * 35, t + 0.07);
      g.gain.setValueAtTime(0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      o.connect(g).connect(this.master);
      o.start(t); o.stop(t + 0.085);
    }
  };

  Sound.prototype.playWater = function () {
    if (!this.ready || !this.noiseBuf) return;
    var now = this.ctx.currentTime;
    var s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
    var bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass';
    bp.frequency.setValueAtTime(900, now);
    bp.frequency.linearRampToValueAtTime(1600, now + 0.45);
    bp.Q.value = 2.0;
    var g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    s.connect(bp).connect(g).connect(this.master);
    s.start(now, 0, 0.52);
  };

  Sound.prototype.playAir = function () {
    if (!this.ready || !this.noiseBuf) return;
    var now = this.ctx.currentTime;
    var s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
    var hp = this.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2400;
    var g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    s.connect(hp).connect(g).connect(this.master);
    s.start(now, 0.1, 0.36);
  };

  Sound.prototype.playBeep = function (freq, dur) {
    if (!this.ready) return;
    var now = this.ctx.currentTime;
    var o = this.ctx.createOscillator();
    var g = this.ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq || 880;
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (dur || 0.12));
    o.connect(g).connect(this.master);
    o.start(now); o.stop(now + (dur || 0.12) + 0.01);
  };

  Sound.prototype.playStep = function () {
    if (!this.ready || !this.noiseBuf) return;
    var now = this.ctx.currentTime;
    var s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
    var bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 460 + Math.random() * 120;
    var g = this.ctx.createGain();
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    s.connect(bp).connect(g).connect(this.master);
    s.start(now, Math.random() * 0.8, 0.07);
  };

  Sound.prototype.playBump = function (k) {
    if (!this.ready || !this.noiseBuf) return;
    var now = this.ctx.currentTime;
    var s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
    var lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 340;
    var g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.min(0.32, 0.09 + k * 0.2), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    s.connect(lp).connect(g).connect(this.master);
    s.start(now, 0, 0.18);
  };

  Sound.prototype.playCrash = function (k) {
    if (!this.ready || !this.noiseBuf) return;
    var now = this.ctx.currentTime;
    var p = Math.min(1.4, Math.max(0.25, k || 0.6));
    // Heavy metallic crunch noise
    var s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
    var bp = this.ctx.createBiquadFilter(); bp.type = 'lowpass';
    bp.frequency.setValueAtTime(1100 + p * 600, now);
    bp.frequency.exponentialRampToValueAtTime(180, now + 0.28);
    var g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.min(0.45, 0.18 + p * 0.22), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
    s.connect(bp).connect(g).connect(this.master);
    s.start(now, 0.05, 0.32);
    // Low body thud
    var o = this.ctx.createOscillator();
    var og = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(135, now);
    o.frequency.exponentialRampToValueAtTime(38, now + 0.18);
    og.gain.setValueAtTime(0.28 * p, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.20);
    o.connect(og).connect(this.master);
    o.start(now); o.stop(now + 0.21);
  };

  Sound.prototype.playPedHit = function () {
    if (!this.ready) return;
    var now = this.ctx.currentTime;
    var o = this.ctx.createOscillator();
    var g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(160, now);
    o.frequency.exponentialRampToValueAtTime(52, now + 0.14);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    o.connect(g).connect(this.master);
    o.start(now); o.stop(now + 0.17);
  };

  Sound.prototype.playBikeCrash = function () {
    if (!this.ready || !this.noiseBuf) return;
    var now = this.ctx.currentTime;
    var s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
    var hp = this.ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 1400; hp.Q.value = 3.2;
    var g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    s.connect(hp).connect(g).connect(this.master);
    s.start(now, 0.2, 0.28);
  };

  Sound.prototype.playGunshot = function (kind) {
    if (!this.ready || !this.noiseBuf) return;
    var now = this.ctx.currentTime;
    var isShotgun = kind === "shotgun";
    var isSmg = kind === "smg";
    var isPolice = kind === "police";
    var src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    var bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(isShotgun ? 580 : isSmg ? 1650 : isPolice ? 1280 : 1420, now);
    bp.frequency.exponentialRampToValueAtTime(isShotgun ? 140 : 280, now + (isShotgun ? 0.24 : 0.11));
    bp.Q.value = isShotgun ? 0.9 : 1.5;
    var g = this.ctx.createGain();
    var vol = isShotgun ? 0.48 : isSmg ? 0.24 : isPolice ? 0.22 : 0.30;
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isShotgun ? 0.26 : isSmg ? 0.08 : 0.13));
    src.connect(bp).connect(g).connect(this.master);
    src.start(now, Math.random() * 0.4, isShotgun ? 0.28 : 0.15);

    var o = this.ctx.createOscillator();
    var og = this.ctx.createGain();
    o.type = isShotgun ? "sawtooth" : "triangle";
    o.frequency.setValueAtTime(isShotgun ? 150 : isSmg ? 280 : 220, now);
    o.frequency.exponentialRampToValueAtTime(42, now + (isShotgun ? 0.16 : 0.07));
    og.gain.setValueAtTime(isShotgun ? 0.36 : 0.18, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + (isShotgun ? 0.18 : 0.08));
    o.connect(og).connect(this.master);
    o.start(now); o.stop(now + (isShotgun ? 0.19 : 0.09));
  };
  Sound.prototype.playReload = function () {
    if (!this.ready) return;
    var now = this.ctx.currentTime;
    [520, 740].forEach(function (freq, idx) {
      var o = this.ctx.createOscillator();
      var g = this.ctx.createGain();
      o.type = "square";
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.001, now + idx * 0.08);
      g.gain.linearRampToValueAtTime(0.09, now + idx * 0.08 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.06);
      o.connect(g).connect(this.master);
      o.start(now + idx * 0.08); o.stop(now + idx * 0.08 + 0.07);
    }, this);
  };
  Sound.prototype.playPlayerHit = function () {
    if (!this.ready) return;
    var now = this.ctx.currentTime;
    var o = this.ctx.createOscillator();
    var g = this.ctx.createGain();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(140, now);
    o.frequency.exponentialRampToValueAtTime(46, now + 0.14);
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    o.connect(g).connect(this.master);
    o.start(now); o.stop(now + 0.16);
  };
  Sound.prototype.playBuy = function () {
    if (!this.ready) return;
    var now = this.ctx.currentTime;
    [660, 880, 1120].forEach(function (freq, idx) {
      var o = this.ctx.createOscillator();
      var g = this.ctx.createGain();
      o.type = "triangle";
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.001, now + idx * 0.055);
      g.gain.linearRampToValueAtTime(0.11, now + idx * 0.055 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.09);
      o.connect(g).connect(this.master);
      o.start(now + idx * 0.055); o.stop(now + idx * 0.055 + 0.10);
    }, this);
  };
  Sound.prototype.playOpenCan = function () {
    if (!this.ready || !this.noiseBuf) return;
    var now = this.ctx.currentTime;
    // Metallic pull-tab click
    var o = this.ctx.createOscillator();
    var og = this.ctx.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(1650, now);
    o.frequency.exponentialRampToValueAtTime(420, now + 0.045);
    og.gain.setValueAtTime(0.16, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    o.connect(og).connect(this.master);
    o.start(now); o.stop(now + 0.06);
    // Crisp carbonation hiss ("tsssh!")
    var s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
    var hp = this.ctx.createBiquadFilter();
    hp.type = "bandpass";
    hp.frequency.setValueAtTime(5200, now + 0.03);
    hp.frequency.exponentialRampToValueAtTime(2800, now + 0.34);
    hp.Q.value = 1.1;
    var g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now + 0.025);
    g.gain.linearRampToValueAtTime(0.18, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    s.connect(hp).connect(g).connect(this.master);
    s.start(now + 0.025, 0.1, 0.36);
  };
  Sound.prototype.playOpenPack = function () {
    if (!this.ready || !this.noiseBuf) return;
    var now = this.ctx.currentTime;
    [0, 0.09].forEach(function (dt, i) {
      var s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
      var hp = this.ctx.createBiquadFilter();
      hp.type = "highpass"; hp.frequency.value = 2200 + i * 700;
      var g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now + dt);
      g.gain.linearRampToValueAtTime(0.14, now + dt + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + dt + 0.11);
      s.connect(hp).connect(g).connect(this.master);
      s.start(now + dt, 0.25 + i * 0.2, 0.13);
    }, this);
  };
  Sound.prototype.playDrink = function () {
    if (!this.ready) return;
    var now = this.ctx.currentTime;
    [0, 0.26].forEach(function (dt) {
      var o = this.ctx.createOscillator();
      var g = this.ctx.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(240, now + dt);
      o.frequency.exponentialRampToValueAtTime(510, now + dt + 0.08);
      o.frequency.exponentialRampToValueAtTime(190, now + dt + 0.16);
      g.gain.setValueAtTime(0.001, now + dt);
      g.gain.linearRampToValueAtTime(0.11, now + dt + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, now + dt + 0.17);
      o.connect(g).connect(this.master);
      o.start(now + dt); o.stop(now + dt + 0.18);
    }, this);
  };
  Sound.prototype.playEat = function () {
    if (!this.ready || !this.noiseBuf) return;
    var now = this.ctx.currentTime;
    [0, 0.22].forEach(function (dt, i) {
      var s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
      var bp = this.ctx.createBiquadFilter();
      bp.type = "bandpass"; bp.frequency.value = 1800 + i * 350; bp.Q.value = 1.6;
      var g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now + dt);
      g.gain.linearRampToValueAtTime(0.15, now + dt + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, now + dt + 0.10);
      s.connect(bp).connect(g).connect(this.master);
      s.start(now + dt, 0.15 + i * 0.18, 0.11);
    }, this);
  };
  window.UnoSound = new Sound();
})();
