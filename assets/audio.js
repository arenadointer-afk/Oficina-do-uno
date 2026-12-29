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

  window.UnoSound = new Sound();
})();
