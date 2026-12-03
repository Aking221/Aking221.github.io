// La radio de la ville : la bande-son de mon parcours, « de +221 à +33 ».
// Cinq stations, chacune un style de mes playlists, générées en direct avec Web Audio
// (aucun fichier, aucun droit d'auteur) :
//   221 FM    Dakar            mbalax : sabar, tama, claviers vifs
//   Afro Wave Lagos · Abidjan  afrobeats : clave, shaker, guitare picorée
//   +33       Paris · Rennes   afro-trap : 808, charleston en rafales, guitare « mélo »
//   +1        Atlanta · Miami  trap : 808 qui glissent, cloches, rafales en triolets
//   Nuvole    au bureau        piano seul
//   My Way    intemporel       swing : walking bass, ride, piano
// En mode auto, la station suit le parcours : le lieu ouvert, ou la scène de l'histoire.
// Mes playlists Spotify et Apple Music passent par les lecteurs officiels, chargés
// seulement si on les choisit. Les stations et les titres viennent de api/me.json.
(function () {
  'use strict';
  var AC = window.AudioContext || window.webkitAudioContext;
  var btn = document.getElementById('music-toggle'), panel = document.getElementById('radio');
  var EMBEDS = {
    spotify: '<iframe title="Spotify" src="https://open.spotify.com/embed/playlist/37i9dQZEVXgJtsXzGOgATe?theme=0" height="352" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe>',
    apple: '<iframe title="Apple Music" src="https://embed.music.apple.com/fr/playlist/morceaux-pr%C3%A9f%C3%A9r%C3%A9s/pl.u-WMUeA6kpxM" height="352" allow="autoplay *; encrypted-media *; fullscreen *; clipboard-write" sandbox="allow-forms allow-popups allow-same-origin allow-scripts allow-storage-access-by-user-activation allow-top-navigation-by-user-activation" loading="lazy"></iframe>'
  };
  var VOL = 0.4;
  var MOODS = [
    { cut: 5600, drums: 1, verb: 0.26, mel: 1 },     // heure dorée
    { cut: 3800, drums: 0.8, verb: 0.36, mel: 0.85 }, // heure bleue
    { cut: 2600, drums: 0.55, verb: 0.48, mel: 0.6 }  // nuit
  ];
  // Repli si api/me.json ne répond pas
  var ST = [
    { id: 'mbalax', name: '221 FM', places: ['journey'] }, { id: 'afro', name: 'Afro Wave', places: ['me', 'home'] },
    { id: 'plus33', name: '+33', places: ['quests', 'arena'] }, { id: 'plus1', name: '+1', places: ['offduty'] }, { id: 'focus', name: 'Nuvole', places: ['ovh'] },
    { id: 'swing', name: 'My Way', places: ['contact'] }
  ];

  var ctx, out, filt, master, verbIn, delayIn, dly, wowGain, noise, shaper, timer;
  var station = 'off', genre = 'afro', pending = null, playing = false, mood = MOODS[0];
  var step = 0, next = 0, bar = 0, since = 0, STEP = 60 / 98 / 4, mel = 3, pick = 0, where = 'home', sceneSound = null;
  var seed = 221;
  function rnd() { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function lang() { return document.documentElement.lang === 'fr' ? 'fr' : 'en'; }
  function L(v) { return v && typeof v === 'object' ? v[lang()] : v; }
  function bi(v, tag) { tag = tag || 'span'; return v && typeof v === 'object' ? '<' + tag + ' lang="en">' + esc(v.en) + '</' + tag + '><' + tag + ' lang="fr">' + esc(v.fr) + '</' + tag + '>' : esc(v || ''); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // ───────── Chaîne audio ─────────
  function build() {
    ctx = new AC();
    out = ctx.createGain(); out.gain.value = 0;
    var comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.25;
    filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = mood.cut; filt.Q.value = 0.3;
    master = ctx.createGain();
    master.connect(filt); filt.connect(comp); comp.connect(out); out.connect(ctx.destination);
    var len = ctx.sampleRate * 2.6, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (var c = 0; c < 2; c++) { var d = ir.getChannelData(c); for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    var conv = ctx.createConvolver(); conv.buffer = ir;
    verbIn = ctx.createGain(); verbIn.gain.value = mood.verb; verbIn.connect(conv); conv.connect(master);
    delayIn = ctx.createGain();
    dly = ctx.createDelay(2); dly.delayTime.value = STEP * 3;
    var fb = ctx.createGain(); fb.gain.value = 0.3;
    var dlf = ctx.createBiquadFilter(); dlf.type = 'lowpass'; dlf.frequency.value = 2600;
    delayIn.connect(dly); dly.connect(dlf); dlf.connect(fb); fb.connect(dly); dlf.connect(master);
    var wow = ctx.createOscillator(); wow.frequency.value = 0.4; wowGain = ctx.createGain(); wowGain.gain.value = 5;
    wow.connect(wowGain); wow.start();
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    var nd = noise.getChannelData(0); for (var j = 0; j < nd.length; j++) nd[j] = Math.random() * 2 - 1;
    var cb = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), cd = cb.getChannelData(0);
    for (var k = 0; k < cd.length; k++) cd[k] = Math.random() < 0.0005 ? (Math.random() * 2 - 1) * 0.8 : (Math.random() * 2 - 1) * 0.01;
    var crackle = ctx.createBufferSource(); crackle.buffer = cb; crackle.loop = true;
    var chp = ctx.createBiquadFilter(); chp.type = 'highpass'; chp.frequency.value = 1200;
    var cg = ctx.createGain(); cg.gain.value = 0.12;
    crackle.connect(chp); chp.connect(cg); cg.connect(master); crackle.start();
    shaper = ctx.createWaveShaper();
    var curve = new Float32Array(1024); for (var q = 0; q < 1024; q++) { var x = q / 512 - 1; curve[q] = Math.tanh(x * 2.2); }
    shaper.curve = curve; var sg = ctx.createGain(); sg.gain.value = 0.7; shaper.connect(sg); sg.connect(master);
  }

  // ───────── Instruments ─────────
  function env(g, t, a, peak, dec, sus, end, rel) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setTargetAtTime(peak * sus, t + a, dec);
    g.gain.setTargetAtTime(0.0001, end, rel);
  }
  function osc(type, f, t, end, dest, detune) {
    var o = ctx.createOscillator(); o.type = type; o.frequency.value = f; if (detune) o.detune.value = detune;
    wowGain.connect(o.detune); o.connect(dest); o.start(t); o.stop(end + 1.2);
    o.onended = function () { try { wowGain.disconnect(o.detune); } catch (e) { /* déjà détaché */ } };
    return o;
  }
  function keys(m, t, len, vel, o) {
    o = o || {};
    var g = ctx.createGain(), f = hz(m), end = t + len;
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = o.cut || 2400;
    osc('sine', f, t, end, g); osc('triangle', f, t, end, g, 4);
    var bell = ctx.createGain(); env(bell, t, 0.004, (o.bell || 0.14) * vel, 0.1, 0.05, end, 0.2); bell.connect(lp); osc('sine', f * 2, t, end, bell);
    env(g, t, 0.006, (o.amp || 0.085) * vel, o.dec || 0.8, o.sus === undefined ? 0.3 : o.sus, end, o.rel || 0.3);
    var dest = g;
    if (!o.dry) {
      var trem = ctx.createGain(); trem.gain.value = 1;
      var lfo = ctx.createOscillator(); lfo.frequency.value = 4.6; var ld = ctx.createGain(); ld.gain.value = 0.12;
      lfo.connect(ld); ld.connect(trem.gain); lfo.start(t); lfo.stop(end + 1.2);
      g.connect(trem); dest = trem;
    }
    dest.connect(lp); lp.connect(master); lp.connect(verbIn);
  }
  function pluck(m, t, vel, dec) {
    var g = ctx.createGain(), f = hz(m), d = dec || 0.3;
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200; lp.Q.value = 1.2;
    osc('triangle', f, t, t + d, g); osc('sine', f * 2, t, t + d, g, 3);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.07 * vel, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    g.connect(lp); lp.connect(master); lp.connect(delayIn);
  }
  function pad(m, t, len, amp) {
    var g = ctx.createGain(), f = hz(m);
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 750;
    osc('sawtooth', f, t, t + len, g, -7); osc('sawtooth', f, t, t + len, g, 7);
    env(g, t, 1.2, amp || 0.018, 2, 0.9, t + len, 0.7);
    g.connect(lp); lp.connect(master); lp.connect(verbIn);
  }
  function bass(m, t, len, vel, cut, pl) {
    var g = ctx.createGain(), f = hz(m);
    osc('sine', f, t, t + len, g); osc('triangle', f, t, t + len, g, -3);
    if (pl) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.4 * vel, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + len); }
    else env(g, t, 0.008, 0.36 * vel, 0.3, 0.5, t + len, 0.06);
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cut || 460;
    g.connect(lp); lp.connect(master);
  }
  function b808(m, t, len, vel, from) {
    var o = ctx.createOscillator(), g = ctx.createGain(), f = hz(m);
    o.frequency.setValueAtTime(from ? hz(from) : f * 2.2, t);
    o.frequency.exponentialRampToValueAtTime(f, t + (from ? 0.09 : 0.035));
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.55 * vel * mood.drums, t + 0.005);
    g.gain.setTargetAtTime(0.0001, t + len * 0.6, len * 0.25);
    o.connect(g); g.connect(shaper); o.start(t); o.stop(t + len + 0.6);
  }
  function lead(m, t, vel, len) {
    var g = ctx.createGain(), f = hz(m), end = t + (len || STEP * 1.8);
    osc('sine', f, t, end, g); osc('triangle', f, t, end, g, 6);
    env(g, t, 0.01, 0.05 * vel * mood.mel, 0.25, 0.3, end, 0.2);
    g.connect(master); g.connect(delayIn); g.connect(verbIn);
  }
  function kick(t, vel) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(115, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.12);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.6 * vel * mood.drums, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.36);
  }
  function hit(t, type, f, q, peak, dec) {
    var s = ctx.createBufferSource(); s.buffer = noise;
    var fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak * mood.drums, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
    s.connect(fl); fl.connect(g); g.connect(master); s.start(t, Math.random() * 0.5); s.stop(t + dec + 0.05);
    return g;
  }
  function tone(t, f0, f1, dur, amp, type) {
    var o = ctx.createOscillator(), g = ctx.createGain(); o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.5);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(amp * mood.drums, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
    return g;
  }
  function clap(t, vel) { hit(t, 'bandpass', 1500, 0.8, 0.16 * vel, 0.2).connect(verbIn); hit(t + 0.012, 'bandpass', 2100, 0.9, 0.1 * vel, 0.12); }
  function shaker(t, vel) { hit(t, 'highpass', 6500, 0.6, 0.04 * vel, 0.045); }
  function hat(t, vel) { hit(t, 'highpass', 8000, 0.5, 0.05 * vel, 0.035); }
  function rim(t, vel) { tone(t, 1750, 1700, 0.05, 0.07 * vel, 'triangle').connect(verbIn); }
  function sabar(t, vel, hi) { tone(t, hi ? 620 : 380, hi ? 420 : 240, 0.09, 0.14 * vel); hit(t, 'bandpass', hi ? 3200 : 1800, 1.1, 0.12 * vel, 0.05); }
  function tama(t, f0, f1, vel) { tone(t, f0, f1, 0.28, 0.16 * vel); }
  function ride(t, vel) { hit(t, 'bandpass', 7200, 2.5, 0.05 * vel, 0.5); hit(t, 'highpass', 9000, 0.5, 0.025 * vel, 0.25); }
  function brush(t, vel) { hit(t, 'bandpass', 2600, 0.5, 0.05 * vel, 0.14); }
  function staticSweep() {
    if (!ctx) return;
    var t = ctx.currentTime, s = ctx.createBufferSource(); s.buffer = noise;
    var fl = ctx.createBiquadFilter(); fl.type = 'bandpass'; fl.Q.value = 2; fl.frequency.setValueAtTime(600, t); fl.frequency.exponentialRampToValueAtTime(5000, t + 0.35);
    var g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.06, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    s.connect(fl); fl.connect(g); g.connect(master); s.start(t, Math.random() * 0.4); s.stop(t + 0.45);
  }

  // ───────── Les cinq styles ─────────
  var G = {
    afro: { bpm: 98, sw16: 0.12, bars: [[43, [59, 62, 66, 69]], [42, [57, 61, 64, 68]], [40, [55, 59, 62, 66]], [38, [54, 57, 61, 64]], [43, [59, 62, 66, 69]], [42, [57, 61, 64, 68]], [40, [55, 59, 62, 66]], [45, [55, 61, 66, 71]]],
      scale: [74, 76, 78, 81, 83, 86, 88],
      play: function (s, t, b, intro) {
        var beat = STEP * 4;
        if (s === 0) { b[1].forEach(function (m, i) { keys(m, t + i * 0.012, beat * 1.6, 0.9); }); pad(b[0] + 24, t, beat * 4); pad(b[1][1], t, beat * 4); }
        if ((s === 6 || s === 11) && rnd() < 0.6) b[1].forEach(function (m, i) { if (i) keys(m, t + i * 0.008, beat * 0.5, 0.45); });
        if ([2, 5, 7, 10, 13, 15].indexOf(s) >= 0) { var tn = b[1].concat(b[1].map(function (m) { return m + 12; })); pick = (pick + 1 + (rnd() < 0.25 ? 1 : 0)) % tn.length; pluck(tn[pick], t, s % 4 === 3 ? 0.8 : 1); }
        if (intro) return;
        if (s === 0) bass(b[0], t, STEP * 2.6, 1); if (s === 3) bass(b[0], t, STEP * 1.5, 0.75); if (s === 6) bass(b[0] + 12, t, STEP * 1.6, 0.7); if (s === 10) bass(b[0] + 7, t, STEP * 2, 0.8);
        if (s === 0 || s === 8 || (s === 7 && rnd() < 0.4)) kick(t, s === 0 ? 1 : 0.85);
        if (s === 4 || s === 12) clap(t, 1);
        if ({ 0: 1, 3: 1, 6: 1, 10: 1, 12: 1 }[s]) rim(t, 0.9);
        shaker(t, s % 4 === 2 ? 1 : 0.45);
        if (s % 2 === 0 && rnd() < 0.2 * mood.mel) leadWalk(this.scale, t);
      } },
    mbalax: { bpm: 116, sw16: 0.05, bars: [[43, [55, 59, 62]], [48, [55, 60, 64]], [50, [57, 62, 66]], [48, [55, 60, 64]]],
      scale: [67, 69, 71, 74, 76, 79, 81],
      play: function (s, t, b, intro) {
        if (s === 0) pad(b[0] + 24, t, STEP * 16, 0.012);
        if (s % 4 === 2) b[1].forEach(function (m, i) { keys(m + 12, t + i * 0.006, STEP * 1.1, 0.75, { dry: true, dec: 0.08, sus: 0.2, bell: 0.2 }); });
        if (s < 8 && bar % 2 === 1 && rnd() < 0.55) pluck(this.scale[(s + pick++) % this.scale.length], t, 0.8, 0.18);
        if (intro) return;
        var BS = { 0: 0, 3: 12, 6: 7, 8: 0, 11: 7, 14: 12 }; if (BS[s] !== undefined) bass(b[0] + BS[s], t, STEP * 1.6, s === 0 ? 1 : 0.75, 600, true);
        if (s === 0 || s === 8) kick(t, 0.7);
        var SB = { 0: 1, 2: 0.6, 3: 0.9, 5: 0.7, 6: 1, 8: 0.6, 10: 0.9, 11: 0.7, 13: 0.8, 14: 1 }; if (SB[s]) sabar(t, SB[s], s % 3 !== 0);
        if (s >= 12 && rnd() < 0.45) tama(t, s % 2 ? 300 : 220, s % 2 ? 200 : 340, 0.9);
        shaker(t, 0.35);
      } },
    plus33: { bpm: 142, sw16: 0, bars: [[33, [57, 60, 64, 67]], [29, [53, 57, 60, 64]], [36, [55, 60, 64, 67]], [31, [55, 59, 62, 67]]],
      scale: [69, 72, 74, 76, 79, 81],
      play: function (s, t, b, intro) {
        if (s === 0) { pad(b[1][0], t, STEP * 16, 0.016); pad(b[1][2], t, STEP * 16, 0.014); }
        if ([0, 3, 6, 8, 11, 14].indexOf(s) >= 0) { var tn = b[1].map(function (m) { return m + 12; }); pick = (pick + (s === 0 ? 0 : 1)) % tn.length; pluck(tn[s === 0 ? 0 : pick], t, s === 0 ? 1 : 0.8, 0.45); }
        if (intro) return;
        if (s === 0) b808(b[0], t, STEP * 6, 1);
        if (s === 7 && rnd() < 0.6) b808(b[0], t, STEP * 2, 0.8);
        if (s === 10) b808(rnd() < 0.5 ? b[0] + 7 : b[0], t, STEP * 5, 0.9, rnd() < 0.35 ? b[0] + 12 : 0);
        if (s === 0 || s === 10) kick(t, 0.75);
        if (s === 8) { clap(t, 1.2); hit(t, 'bandpass', 900, 0.7, 0.12, 0.18); }
        if (s % 2 === 0) {
          if (s === 14 && rnd() < 0.45) { for (var r = 0; r < 3; r++) hat(t + r * STEP * 2 / 3, 0.8); }
          else if (s === 6 && rnd() < 0.3) { for (var q = 0; q < 4; q++) hat(t + q * STEP / 2, 0.7); }
          else hat(t, s % 4 === 0 ? 1 : 0.7);
        }
        if (s % 4 === 0 && rnd() < 0.18 * mood.mel) lead(this.scale[Math.floor(rnd() * this.scale.length)], t, 0.8, STEP * 3);
      } },
    plus1: { bpm: 140, sw16: 0, bars: [[30, [57, 61, 66]], [26, [57, 62, 66]], [35, [59, 62, 66]], [37, [56, 61, 64]]],
      scale: [66, 69, 71, 73, 76, 78],
      play: function (s, t, b, intro) {
        if (s === 0) pad(b[1][1], t, STEP * 16, 0.014);
        if (s % 2 === 0) { var tn = b[1].map(function (m) { return m + 24; }), pat = [0, 1, 2, 1, 0, 2, 1, 2]; keys(tn[pat[s / 2]], t, STEP * 1.5, 0.55, { dry: true, bell: 0.32, amp: 0.05, dec: 0.12, sus: 0.15, cut: 5200 }); }
        if (intro) return;
        if (s === 0) b808(b[0], t, STEP * 5, 1);
        if (s === 3 && rnd() < 0.5) b808(b[0], t, STEP * 1.5, 0.75);
        if (s === 6) b808(b[0] + 12, t, STEP * 3, 0.85, b[0]);
        if (s === 11) b808(b[0], t, STEP * 4, 0.9, rnd() < 0.5 ? b[0] + 7 : 0);
        if (s === 0 || s === 11) kick(t, 0.8);
        if (s === 8) { clap(t, 1.2); hit(t, 'bandpass', 1100, 0.7, 0.12, 0.16); }
        if (s % 2 === 0) {
          if ((s === 6 || s === 14) && rnd() < 0.55) { for (var r = 0; r < 3; r++) hat(t + r * STEP * 2 / 3, 0.85); }
          else if (s === 12 && rnd() < 0.3) { for (var q = 0; q < 4; q++) hat(t + q * STEP / 2, 0.7); }
          else hat(t, s % 4 === 0 ? 1 : 0.65);
        }
        if (s === 4 && rnd() < 0.15 * mood.mel) lead(this.scale[Math.floor(rnd() * this.scale.length)], t, 0.7, STEP * 4);
      } },
    focus: { bpm: 74, sw16: 0, bars: [[41, [53, 56, 60]], [37, [49, 53, 56]], [44, [56, 60, 63]], [39, [51, 55, 58]]],
      play: function (s, t, b) {
        var P = { dry: true, amp: 0.1, dec: 1.2, sus: 0.25, bell: 0.1, cut: 3000 };
        if (s === 0) { keys(b[0], t, STEP * 16, 0.9, P); keys(b[0] + 12, t, STEP * 16, 0.6, P); }
        if (s % 2 === 0) { var tn = [b[1][0] + 12, b[1][1] + 12, b[1][2] + 12, b[1][0] + 24], pat = [0, 1, 2, 1, 3, 1, 2, 1]; keys(tn[pat[s / 2]], t, STEP * 3, 0.6, P); }
        if ((s === 0 || s === 8) && rnd() < 0.5 * mood.mel) keys(b[1][rnd() < 0.5 ? 1 : 2] + 24, t, STEP * 7, 0.55, P);
      } },
    swing: { bpm: 120, sw8: 0.66, bars: [[36, [52, 55, 59, 62], 4], [45, [55, 60, 64, 67], 3], [38, [53, 57, 60, 64], 3], [43, [53, 57, 59, 64], 4]],
      scale: [72, 74, 76, 79, 81],
      play: function (s, t, b, intro, nb) {
        if (s === 0 || s === 4 || s === 8 || s === 12) { var w = [b[0], b[0] + b[2], b[0] + 7, nb[0] + (rnd() < 0.5 ? -1 : 1)][s / 4]; bass(w + 12, t, STEP * 3.6, s === 0 ? 1 : 0.85, 700, true); }
        if (s === 6 || (s === 14 && rnd() < 0.6) || (s === 0 && rnd() < 0.4)) b[1].forEach(function (m, i) { keys(m, t + i * 0.006, STEP * 1.6, 0.6, { dry: true, dec: 0.2, sus: 0.3, bell: 0.08, amp: 0.07 }); });
        if (intro) return;
        if (s % 4 === 0 || s === 6 || s === 14) ride(t, s % 4 === 0 ? 1 : 0.75);
        if (s === 4 || s === 12) { hat(t, 0.6); brush(t, 0.8); }
        if (s % 4 === 2 && rnd() < 0.15) brush(t, 0.4);
        if (s % 2 === 0 && rnd() < 0.16 * mood.mel) leadWalk(this.scale, t);
      } }
  };
  function leadWalk(sc, t) { mel = Math.max(0, Math.min(sc.length - 1, mel + Math.round((rnd() - 0.5) * 3.2))); lead(sc[mel], t, 0.7 + rnd() * 0.3); }

  function tick() {
    while (next < ctx.currentTime + 0.14) {
      if (step === 0 && pending) { genre = pending; pending = null; STEP = 60 / G[genre].bpm / 4; dly.delayTime.setValueAtTime(STEP * 3, next); since = 0; }
      var g = G[genre], sw = 0;
      if (g.sw16 && step % 2 === 1) sw = STEP * g.sw16;
      if (g.sw8 && step % 4 === 2) sw = STEP * g.sw8;
      var bs = g.bars, b = bs[bar % bs.length], nb = bs[(bar + 1) % bs.length];
      g.play(step, next + sw, b, since < 1, nb);
      next += STEP; step = (step + 1) % 16; if (!step) { bar++; since++; }
    }
  }

  // ───────── Stations, mode auto, interface ─────────
  function stationOf(id) { for (var i = 0; i < ST.length; i++) if (ST[i].id === id) return ST[i]; return null; }
  function autoGenre() {
    if (sceneSound && G[sceneSound]) return sceneSound;
    for (var i = 0; i < ST.length; i++) if ((ST[i].places || []).indexOf(where) >= 0) return ST[i].id;
    return 'afro';
  }
  var toast;
  function announce(id) {
    var s = stationOf(id); if (!s) return;
    if (!toast) { toast = document.createElement('div'); toast.className = 'radio-toast'; toast.setAttribute('aria-hidden', 'true'); document.body.appendChild(toast); }
    toast.innerHTML = '<b>' + esc(s.name) + '</b><span>' + esc(L(s.where) || '') + (s.style ? ' · ' + esc(L(s.style)) : '') + '</span>';
    toast.classList.remove('on'); void toast.offsetWidth; toast.classList.add('on');
  }
  function setGenre(id, quiet) {
    if (!G[id]) return;
    var target = pending || genre;
    if (id === target && playing) return;
    if (playing) { pending = id; staticSweep(); } else { genre = id; STEP = 60 / G[id].bpm / 4; }
    if (!quiet) announce(id);
    paint();
  }
  function engineStart() {
    if (!AC) return;
    if (!ctx) build();
    ctx.resume();
    if (!playing) {
      playing = true;
      if (!timer) { next = ctx.currentTime + 0.1; step = 0; since = 0; STEP = 60 / G[genre].bpm / 4; dly.delayTime.value = STEP * 3; timer = setInterval(tick, 25); }
      out.gain.cancelScheduledValues(ctx.currentTime);
      out.gain.setTargetAtTime(VOL, ctx.currentTime, 1);
    }
  }
  function engineStop() {
    if (!playing) return;
    playing = false;
    out.gain.cancelScheduledValues(ctx.currentTime);
    out.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.25);
    setTimeout(function () { if (!playing) { clearInterval(timer); timer = 0; ctx.suspend(); } }, 1200);
  }
  var embed;
  function choose(st, quiet) {
    if (!AC && (st === 'auto' || G[st])) st = 'off';
    var was = station; station = st;
    if (st === 'auto' || G[st]) {
      var g = st === 'auto' ? autoGenre() : st;
      if (!playing) { genre = g; engineStart(); if (!quiet) announce(g); }
      else setGenre(g, quiet);
    } else engineStop();
    if (embed && (st !== was)) embed.innerHTML = EMBEDS[st] || '';
    paint();
    try { localStorage.setItem('music', st === 'spotify' || st === 'apple' ? 'auto' : st); } catch (e) { /* stockage indisponible */ }
  }
  var lastOn = 'auto';
  function toggle() { if (station === 'off') choose(lastOn || 'auto'); else { lastOn = station === 'spotify' || station === 'apple' ? 'auto' : station; choose('off'); } }
  function follow() { if (station === 'auto' && playing) setGenre(autoGenre()); }

  function paint() {
    var cur = pending || genre;
    if (btn) {
      btn.classList.toggle('on', playing);
      btn.classList.toggle('stream', station === 'spotify' || station === 'apple');
      btn.setAttribute('aria-pressed', station !== 'off' ? 'true' : 'false');
    }
    if (!panel) return;
    Array.prototype.forEach.call(panel.querySelectorAll('[data-station]'), function (b) {
      var id = b.dataset.station;
      b.classList.toggle('on', id === station);
      b.classList.toggle('live', playing && station === 'auto' && id === cur);
    });
  }
  function render(me) {
    var sd = me && me.soundtrack;
    if (sd) ST = sd.stations;
    if (!panel) return;
    var h = '<p class="radio-k mono">radio · ' + bi(sd ? sd.title : { en: 'From +221 to +33', fr: 'De +221 à +33' }) + '</p>';
    if (sd) h += '<p class="radio-intro">' + bi(sd.intro) + '</p>';
    h += '<button class="st auto" type="button" data-station="auto"><i class="st-dot"></i><span class="st-t"><b>Auto</b><small>' + bi({ en: 'the music follows where you are in the city', fr: 'la musique suit ton parcours dans la ville' }) + '</small></span></button>';
    ST.forEach(function (s) {
      h += '<button class="st" type="button" data-station="' + s.id + '"><i class="st-dot"></i><span class="st-t"><b>' + esc(s.name) + ' <em class="mono">' + bi(s.where) + '</em></b><small>' + bi(s.style) + '</small>' +
        (s.tracks ? '<span class="st-tr mono">' + bi({ en: 'in my playlist: ', fr: 'dans ma playlist : ' }) + esc(s.tracks.join(' · ')) + '</span>' : '') + '</span></button>';
    });
    var pl = sd ? sd.playlists : [{ id: 'spotify', name: { en: 'My top songs of 2026', fr: 'Mes titres de 2026' }, service: 'Spotify' }, { id: 'apple', name: { en: 'My favourite songs', fr: 'Mes morceaux préférés' }, service: 'Apple Music' }];
    h += '<p class="radio-k mono">' + bi({ en: 'the real songs', fr: 'les vrais morceaux' }) + '</p>';
    pl.forEach(function (p) { h += '<button class="st plist" type="button" data-station="' + p.id + '"><i class="st-dot"></i><span class="st-t"><b>' + bi(p.name) + '</b><small>' + esc(p.service) + '</small></span></button>'; });
    h += '<div class="radio-embed" id="radio-embed"></div>';
    h += '<p class="radio-note mono">' + bi({ en: 'Stations are generated live in your browser: no audio file. Spotify and Apple Music load only if you pick them (30-second previews without an account).', fr: 'Les stations sont générées en direct dans ton navigateur : aucun fichier audio. Spotify et Apple Music ne se chargent que si tu les choisis (extraits de 30 s sans compte).' }) + '</p>';
    h += '<button class="radio-off mono" type="button" data-station="off">' + bi({ en: 'silence', fr: 'silence' }) + ' <kbd>M</kbd></button>';
    var keep = embed ? embed.innerHTML : '';
    panel.innerHTML = h;
    embed = document.getElementById('radio-embed'); embed.innerHTML = keep;
    paint();
  }
  function openPanel(o) { if (!panel) return; panel.hidden = !o; if (btn) btn.setAttribute('aria-expanded', o ? 'true' : 'false'); }
  function wanted() { try { var v = localStorage.getItem('music'); return v === 'off' ? null : (v && (v === 'auto' || G[v]) ? v : 'auto'); } catch (e) { return 'auto'; } }

  render(null);
  fetch('api/me.json').then(function (r) { return r.json(); }).then(render).catch(function () {});

  ['start', 'start-story', 'intro-classic'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.addEventListener('click', function () { var w = wanted(); if (w && station === 'off') choose(w, true); });
  });
  if (btn) btn.addEventListener('click', function (e) { e.stopPropagation(); openPanel(panel && panel.hidden); });
  if (panel) {
    panel.addEventListener('click', function (e) {
      e.stopPropagation();
      var b = e.target.closest('[data-station]'); if (b) choose(b.dataset.station);
    });
    document.addEventListener('click', function () { if (!panel.hidden) openPanel(false); });
  }
  addEventListener('keydown', function (e) {
    var tg = e.target, typing = tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable);
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'm' || e.key === 'M') toggle();
    if (e.key === 'Escape' && panel && !panel.hidden) openPanel(false);
  });
  document.addEventListener('place:open', function (e) { where = e.detail.id; sceneSound = null; follow(); });
  document.addEventListener('place:close', function () { where = 'home'; sceneSound = null; follow(); });
  document.addEventListener('story:scene', function (e) { where = e.detail.id; sceneSound = e.detail.sound || null; follow(); });
  document.addEventListener('world:time', function (e) {
    mood = MOODS[Math.max(0, Math.min(2, (e.detail && e.detail.i) | 0))];
    if (!ctx) return;
    filt.frequency.setTargetAtTime(mood.cut, ctx.currentTime, 1.2);
    verbIn.gain.setTargetAtTime(mood.verb, ctx.currentTime, 1.2);
  });
  document.addEventListener('visibilitychange', function () {
    if (!ctx || !playing) return;
    if (document.hidden) ctx.suspend(); else { ctx.resume(); next = Math.max(next, ctx.currentTime + 0.05); }
  });
  window.Music = {
    choose: choose, toggle: toggle, open: function () { openPanel(true); },
    get on() { return station !== 'off'; }, get station() { return station; }, get genre() { return pending || genre; }
  };
})();
