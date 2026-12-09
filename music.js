// La radio de la ville : mes playlists racontent le même parcours que la ville, « de +221 à +33 ».
// Six stations, une par style de mes playlists : mbalax, afrobeats, rap français, rap US,
// titres calmes, classiques. Chacune joue les extraits officiels (30 s) de mes vrais morceaux,
// lus directement chez Apple Music, avec un lien vers chaque titre. Rien n'est hébergé ici.
//
// Deux platines, comme un DJ, passent par Web Audio (Apple autorise le CORS sur ses extraits) :
//  - d'un titre à l'autre : fondu enchaîné, sans blanc ;
//  - d'un lieu à l'autre : la station qu'on quitte s'étouffe comme si on s'éloignait, un
//    grésillement de changement de fréquence, puis la nouvelle s'ouvre pendant que la caméra arrive ;
//  - la nuit, le son se feutre ; les colonnes de lumière des lieux battent sur les basses ;
//  - en mode histoire, chaque scène change sur un temps fort (montée soudaine des basses).
// La vue d'ensemble suit l'heure de la ville : Afro Wave à l'heure dorée, +33 à l'heure bleue, +596 la nuit.
// Sans Web Audio, ou sur un iPhone trop ancien (Web Audio y suit l'interrupteur sourdine),
// un lecteur simple prend le relais. Stations et titres : api/me.json (tools/tracks.py).
(function () {
  'use strict';
  var btn = document.getElementById('music-toggle'), panel = document.getElementById('radio');
  var VOL = 0.6, XF = 3;                       // volume, durée du fondu enchaîné entre deux titres (s)
  var MOOD = [20000, 11000, 6500], MOODN = ['golden', 'blue', 'night'];   // coupure des aigus selon l'heure
  var AC = window.AudioContext || window.webkitAudioContext;
  var IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var plain = !AC || (IOS && !navigator.audioSession);
  var canVol = (function () { var a = new Audio(); try { a.volume = 0.5; } catch (e) { /* lecture seule */ } return a.volume === 0.5; })();
  var ST = [], PL = [], HOME = null, ready = false;
  var station = 'off', cur = null, playing = false, pendingStart = null, retry = false;
  var where = 'home', sceneSound = null, order = {}, pos = {}, fails = 0, followTimer = 0, mood = 0;
  var ctx = null, master, tone, an, freq, noiseBuf, level = 0, avgBass = 0, lastBeat = 0, beatQ = [];
  var decks = [deck(), deck()], live = 0;

  function lang() { return document.documentElement.lang === 'fr' ? 'fr' : 'en'; }
  function L(v) { return v && typeof v === 'object' ? v[lang()] : v; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function bi(v, tag) { tag = tag || 'span'; return v && typeof v === 'object' ? '<' + tag + ' lang="en">' + esc(v.en) + '</' + tag + '><' + tag + ' lang="fr">' + esc(v.fr) + '</' + tag + '>' : esc(v || ''); }
  function stationOf(id) { for (var i = 0; i < ST.length; i++) if (ST[i].id === id) return ST[i]; return null; }
  function autoId() {
    if (sceneSound && stationOf(sceneSound)) return sceneSound;
    if (where === 'home' && HOME && stationOf(HOME[MOODN[mood]])) return HOME[MOODN[mood]];
    for (var i = 0; i < ST.length; i++) if ((ST[i].places || []).indexOf(where) >= 0) return ST[i].id;
    return ST.length ? ST[0].id : null;
  }
  // Le premier titre de chaque station est sa signature (Létt Ma, Allo +33, My Way…), le reste au hasard.
  function nextOf(id) {
    var s = stationOf(id); if (!s) return null;
    if (!order[id]) {
      var list = (s.tracks || []).filter(function (t) { return t.preview; }), rest = list.slice(1);
      for (var i = rest.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), x = rest[i]; rest[i] = rest[j]; rest[j] = x; }
      order[id] = list.length ? [list[0]].concat(rest) : []; pos[id] = 0;
    }
    var o = order[id];
    for (var k = 0; k < o.length; k++) { var t = o[pos[id]++ % o.length]; if (!t.bad) return t; }
    return null;
  }

  // ───────── Les deux platines ─────────
  function deck() {
    var el = new Audio(); el.preload = 'auto';
    if (!plain) el.crossOrigin = 'anonymous';
    var d = { el: el, t: null, g: null, f: null, tok: 0, handing: false, ok: false };
    el.addEventListener('timeupdate', function () {
      if (d !== decks[live] || !d.t) return;
      var D = el.duration;
      if (bar && D) bar.style.transform = 'scaleX(' + Math.min(1, el.currentTime / D).toFixed(3) + ')';
      if (playing && !d.handing && D && D - el.currentTime < (ctx || canVol ? XF : 0.4)) { d.handing = true; go(nextOf(cur), 'track'); }
    });
    el.addEventListener('ended', function () { if (d.t && d === decks[live] && playing && !d.handing) { d.handing = true; go(nextOf(cur), 'track'); } });
    el.addEventListener('playing', function () { if (d.t) fails = 0; });
    el.addEventListener('error', function () { if (d.t && d === decks[live]) broken(d); });
    return d;
  }
  // Graphe Web Audio, construit une fois, pendant un geste de l'utilisateur
  function wire() {
    if (ctx || plain) return;
    try {
      ctx = new AC();
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* iOS 17+ : ignorer la sourdine */ }
      master = ctx.createGain(); master.gain.value = VOL;
      tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = MOOD[mood]; tone.Q.value = 0.4;
      var comp = ctx.createDynamicsCompressor();       // deux titres qui se chevauchent ne saturent pas
      comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 3; comp.attack.value = 0.005; comp.release.value = 0.3;
      an = ctx.createAnalyser(); an.fftSize = 512; an.smoothingTimeConstant = 0.6; an.minDecibels = -85; an.maxDecibels = -12; freq = new Uint8Array(an.frequencyBinCount);   // plage large : les basses ne plafonnent pas
      master.connect(tone); tone.connect(comp); comp.connect(ctx.destination); comp.connect(an);
      decks.forEach(function (d) {
        var src = ctx.createMediaElementSource(d.el);
        d.f = ctx.createBiquadFilter(); d.f.type = 'lowpass'; d.f.frequency.value = 20000; d.f.Q.value = 0.8;
        d.g = ctx.createGain(); d.g.gain.value = 0;
        src.connect(d.f); d.f.connect(d.g); d.g.connect(master);
      });
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      var ch = noiseBuf.getChannelData(0); for (var i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    } catch (e) { ctx = null; plain = true; }
  }
  // Mobile : le son n'est permis qu'après un geste. Au premier toucher, on réveille le contexte
  // et on « amorce » chaque platine avec un silence ; ensuite elles peuvent jouer à tout moment.
  var silent;
  function silentUrl() {
    if (silent) return silent;
    var n = 800, b = new Uint8Array(44 + n), v = new DataView(b.buffer);
    var w = function (o, s) { for (var i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
    for (var i = 0; i < n; i++) b[44 + i] = 128;
    return (silent = URL.createObjectURL(new Blob([b], { type: 'audio/wav' })));
  }
  function unlock() {
    wire();
    if (ctx && ctx.state !== 'running') { var r = ctx.resume(); if (r && r.catch) r.catch(function () {}); }
    decks.forEach(function (d) {
      if (d.ok) return; d.ok = true;
      if (d.t) return;
      d.el.src = silentUrl(); var p = d.el.play();
      if (p && p.then) p.then(function () { if (!d.t) d.el.pause(); }, function () {});
    });
  }
  var firstGo = false;
  ['pointerup', 'touchend', 'click', 'keydown'].forEach(function (ev) {
    document.addEventListener(ev, function () {
      unlock();
      if (retry && station !== 'off') { retry = false; choose(station, true); }
      // the first touch anywhere starts the radio (browsers want a gesture), unless the visitor turned it off once
      else if (!firstGo) { firstGo = true; var w = wanted(); if (w && !playing && station === 'off') choose(w); }
    }, { capture: true, passive: true });
  });

  function load(d, t) {
    d.tok++; d.t = t; d.handing = false; d.ok = true;
    d.el.src = t.preview;
    var p = d.el.play(); if (p && p.catch) p.catch(function (e) { blocked(e, d); });
  }
  function blocked(e, d) {
    if (e && e.name === 'AbortError') return;      // un autre titre a été chargé entre-temps
    if (d !== decks[live]) return;
    playing = false; d.t = null; retry = true; paint();
  }
  function vfade(el, a, b, ms, done) {
    clearInterval(el._f); var t0 = performance.now(); el.volume = a;
    el._f = setInterval(function () { var k = Math.min(1, (performance.now() - t0) / ms); el.volume = a + (b - a) * k; if (k >= 1) { clearInterval(el._f); if (done) done(); } }, 30);
  }
  // Une platine s'en va : fondu, et en voyage, les aigus s'éteignent comme si on s'éloignait
  function leave(d, dur, muffle) {
    if (!d.t) return;
    var tok = ++d.tok, done = function () { if (d.tok === tok && (d !== decks[live] || !playing)) { d.el.pause(); d.t = null; } };
    if (ctx) {
      var now = ctx.currentTime, g = d.g.gain, f = d.f.frequency;
      g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(0, now + dur);
      if (muffle) { f.cancelScheduledValues(now); f.setValueAtTime(Math.max(f.value, 400), now); f.exponentialRampToValueAtTime(300, now + dur * 0.85); }
      setTimeout(done, dur * 1000 + 150);
    } else if (canVol) vfade(d.el, d.el.volume, 0, dur * 1000, done);
    else done();
  }
  // Grésillement entre deux stations : bruit filtré qui balaie les fréquences, très bas
  function static_(at) {
    if (!ctx || !noiseBuf) return;
    var s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; bp.type = 'bandpass'; bp.Q.value = 3;
    bp.frequency.setValueAtTime(500, at); bp.frequency.exponentialRampToValueAtTime(3200, at + 0.5);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.07, at + 0.08); g.gain.linearRampToValueAtTime(0, at + 0.6);
    s.connect(bp); bp.connect(g); g.connect(master); s.start(at); s.stop(at + 0.7);
  }
  // mode : 'cold' (démarrage), 'track' (titre suivant, même station), 'travel' (changement de lieu)
  function go(t, mode) {
    if (!t) return;
    var old = decks[live], nw = decks[1 - live];
    live = 1 - live;
    load(nw, t);
    if (!ctx) {
      if (canVol) vfade(nw.el, 0, VOL, mode === 'track' ? XF * 800 : 900); else nw.el.volume = 1;
      leave(old, mode === 'track' ? XF : 0.9, false);
      renderNow(); return;
    }
    if (ctx.state !== 'running') ctx.resume();
    var now = ctx.currentTime, g = nw.g.gain, f = nw.f.frequency;
    g.cancelScheduledValues(now); f.cancelScheduledValues(now);
    if (mode === 'travel') {
      g.setValueAtTime(0, now); g.setValueAtTime(0, now + 0.35); g.linearRampToValueAtTime(1, now + 2.2);
      f.setValueAtTime(500, now); f.setValueAtTime(500, now + 0.35); f.exponentialRampToValueAtTime(20000, now + 2.8);
      leave(old, 1.6, true);
      static_(now + 0.1);
    } else if (mode === 'track') {
      g.setValueAtTime(0, now); g.linearRampToValueAtTime(1, now + XF * 0.8);
      f.setValueAtTime(20000, now);
      leave(old, XF, false);
    } else {
      g.setValueAtTime(0, now); g.linearRampToValueAtTime(1, now + 1.4);
      f.setValueAtTime(900, now); f.exponentialRampToValueAtTime(20000, now + 2.2);
      leave(old, 0.4, false);
    }
    renderNow();
  }
  function tune(id, quiet) {
    if (!id) return;
    var d = decks[live];
    if (id === cur && playing && d.t && !d.el.paused) return;
    var t = nextOf(id); if (!t) return;
    var mode = !playing || !d.t || d.el.paused ? 'cold' : 'travel';
    cur = id; playing = true; retry = false;
    go(t, mode);
    if (!quiet) announce(id, t);
    paint(); meter();
  }
  function stop() {
    playing = false;
    decks.forEach(function (d) { leave(d, 0.7, false); });
    paint();
  }
  function broken(d) {
    var t = d.t; if (!t || !playing) return;
    // L'adresse d'un extrait peut changer chez Apple : on la redemande une fois, sinon titre suivant.
    if (t.id && !t.retried) {
      t.retried = true;
      fetch('https://itunes.apple.com/lookup?country=fr&id=' + t.id).then(function (r) { return r.json(); }).then(function (j) {
        var r = j.results && j.results[0];
        if (r && r.previewUrl && r.previewUrl !== t.preview) { t.preview = r.previewUrl; if (decks[live].t === t) load(decks[live], t); }
        else skip(t);
      }).catch(function () { skip(t); });
    } else skip(t);
  }
  function skip(t) {
    t.bad = true;
    if (++fails > 4) { stop(); return; }
    var d = decks[live]; if (playing && d.t === t) { d.handing = true; go(nextOf(cur), 'track'); }
  }

  // Les basses font battre les lumières de la ville, et les barres du bouton suivent le vrai son
  var metering = false, bars = btn ? btn.querySelectorAll('.eq i') : [];
  function meter() {
    if (metering || !an) return; metering = true;
    if (btn) btn.classList.add('reactive');
    (function loop() {
      if (!playing || document.hidden) { metering = false; level = 0; if (btn) btn.classList.remove('reactive'); return; }
      an.getByteFrequencyData(freq);
      var band = function (a, b) { var s = 0; for (var i = a; i < b; i++) s += freq[i]; return s / (b - a) / 255; };
      var bass = band(1, 3), v = [bass, band(3, 8), band(8, 30), band(30, 90)], tNow = performance.now();
      avgBass += (bass - avgBass) * 0.03;
      level += (Math.min(1, Math.max(0, bass - avgBass) * 5) - level) * 0.4;
      if (bass - avgBass > 0.07 && tNow - lastBeat > 280) { lastBeat = tNow; var q = beatQ; beatQ = []; q.forEach(function (f) { f(); }); }
      for (var i = 0; i < bars.length; i++) bars[i].style.height = (3 + Math.min(1, v[i] * 1.3) * 10).toFixed(1) + 'px';
      requestAnimationFrame(loop);
    })();
  }

  // Appelle cb sur le prochain temps fort, ou au plus tard après max ms (sans musique : tout de suite)
  function onBeat(cb, max) {
    if (!metering || !playing) { cb(); return; }
    var done = false, f = function () { if (!done) { done = true; cb(); } };
    beatQ.push(f); setTimeout(f, max || 900);
  }

  // ───────── Choix de la station ─────────
  function choose(st, quiet) {
    station = st;
    try { localStorage.setItem('music', st); } catch (e) { /* stockage indisponible */ }
    if (st === 'off') { retry = false; stop(); return; }
    if (!ready) { pendingStart = { st: st, quiet: quiet }; return; }
    tune(st === 'auto' ? autoId() : st, quiet);
    paint();
  }
  var lastOn = 'auto';
  function toggle() { if (station === 'off' || !playing) choose(station !== 'off' ? station : lastOn || 'auto'); else { lastOn = station; choose('off'); } }
  function follow() {
    if (station !== 'auto' || !playing) return;
    clearTimeout(followTimer);
    followTimer = setTimeout(function () { tune(autoId()); }, 250);
  }
  function wanted() { try { var v = localStorage.getItem('music'); return v === 'off' ? null : v || 'auto'; } catch (e) { return 'auto'; } }

  // ───────── Interface ─────────
  var toast;
  function announce(id, t) {
    var s = stationOf(id); if (!s) return;
    if (!toast) { toast = document.createElement('div'); toast.className = 'radio-toast'; toast.setAttribute('aria-hidden', 'true'); document.body.appendChild(toast); }
    toast.innerHTML = '<div><b>' + esc(s.name) + '</b><span>' + esc(L(s.where) || '') + '</span>' + (t ? '<em>♪ ' + esc(t.artist) + ' – ' + esc(t.title) + '</em>' : '') + '</div>' +
      (t && t.art ? '<img class="rt-art" alt="" src="' + esc(t.art) + '">' : '');
    toast.classList.remove('on'); void toast.offsetWidth; toast.classList.add('on');
  }
  var now, bar, np = document.createElement('button'), npKey = '';
  np.className = 'np mono'; np.type = 'button'; np.hidden = true; np.innerHTML = '<img alt="" width="22" height="22"><span></span>';
  np.setAttribute('aria-label', 'Radio');
  document.body.appendChild(np);
  np.addEventListener('click', function (e) { e.stopPropagation(); openPanel(true); });
  function paint() {
    if (btn) {
      btn.classList.toggle('on', playing);
      btn.classList.toggle('blocked', retry && station !== 'off');
      btn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    }
    if (!panel) return;
    Array.prototype.forEach.call(panel.querySelectorAll('[data-station]'), function (b) {
      var id = b.dataset.station;
      b.classList.toggle('on', id === station);
      b.classList.toggle('live', playing && station === 'auto' && id === cur);
    });
    renderNow();
  }
  function renderNow() {
    var s = stationOf(cur), track = decks[live].t;
    np.hidden = !track || !playing;
    if (track && playing && npKey !== track.preview) {
      npKey = track.preview;
      np.querySelector('img').src = track.art || '';
      np.querySelector('span').textContent = '♪ ' + track.artist + ' – ' + track.title + (s ? '  ·  ' + s.name : '');
      np.classList.remove('flip'); void np.offsetWidth; np.classList.add('flip');
    }
    if (!now) return;
    if (!track || !playing) { now.hidden = true; return; }
    now.hidden = false;
    now.querySelector('.rn-art').src = track.art || '';
    now.querySelector('.rn-k').textContent = (s ? s.name + ' · ' : '') + (lang() === 'fr' ? 'en ce moment' : 'now playing');
    now.querySelector('.rn-t').textContent = track.title;
    now.querySelector('.rn-a').textContent = track.artist;
    var a = now.querySelector('.rn-l'); a.href = track.url || '#'; a.hidden = !track.url;
  }
  function render(me) {
    var sd = me && me.soundtrack;
    if (sd) { ST = sd.stations || []; PL = sd.playlists || []; HOME = sd.home || null; order = {}; ready = true; }
    if (!panel) return;
    var h = '<p class="radio-k mono">radio · ' + bi(sd ? sd.title : { en: 'From +221 to +33', fr: 'De +221 à +33' }) + '</p>';
    h += '<div class="radio-now" hidden><img class="rn-art" alt="" width="56" height="56"><span class="rn-x"><small class="rn-k mono"></small><b class="rn-t"></b><span class="rn-a"></span>' +
      '<a class="rn-l mono" target="_blank" rel="noopener">' + bi({ en: 'Listen on Apple Music ↗', fr: 'Écouter sur Apple Music ↗' }) + '</a></span>' +
      '<button class="rn-next" type="button" data-act="next" aria-label="' + (lang() === 'fr' ? 'Titre suivant' : 'Next song') + '">›</button><i class="rn-bar"><i></i></i></div>';
    if (sd) h += '<p class="radio-intro">' + bi(sd.intro) + '</p>';
    h += '<button class="st auto" type="button" data-station="auto"><i class="st-dot"></i><span class="st-t"><b>Auto</b><small>' + bi({ en: 'the music changes with the place you are in', fr: 'la musique change avec l\'endroit où tu es' }) + '</small></span></button>';
    ST.forEach(function (s) {
      var cnt = {}, tl = s.tracks || [];
      tl.forEach(function (t) { t.artist.split(/,|&/).forEach(function (a) { a = a.trim(); if (a) cnt[a] = (cnt[a] || 0) + 1; }); });
      var top = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; });
      var tr = tl.length > 4 ? tl.length + (lang() === 'fr' ? ' titres · ' : ' songs · ') + top.slice(0, 6).join(', ') + (top.length > 6 ? '…' : '')
        : tl.map(function (t) { return t.artist + ' – ' + t.title; }).join(' · ');
      h += '<button class="st" type="button" data-station="' + esc(s.id) + '"><i class="st-dot"></i><span class="st-t"><b>' + esc(s.name) + ' <em class="mono">' + bi(s.where) + '</em></b><small>' + bi(s.style) + '</small>' +
        (tr ? '<span class="st-tr mono">' + esc(tr) + '</span>' : '') + '</span></button>';
    });
    if (PL.length) {
      h += '<p class="radio-k mono">' + bi({ en: 'my full playlists', fr: 'mes playlists complètes' }) + '</p><div class="radio-pl">';
      PL.forEach(function (p) { h += '<a href="' + esc(p.url) + '" target="_blank" rel="noopener"><b>' + esc(p.service) + ' ↗</b>' + bi(p.name) + '</a>'; });
      h += '</div>';
    }
    h += '<p class="radio-note mono">' + bi({ en: '30-second previews, played straight from Apple Music. Nothing is hosted here.', fr: 'Extraits de 30 s, lus directement chez Apple Music. Rien n\'est hébergé ici.' }) + '</p>';
    h += '<button class="radio-off mono" type="button" data-station="off">' + bi({ en: 'silence', fr: 'silence' }) + ' <kbd>M</kbd></button>';
    panel.innerHTML = h;
    now = panel.querySelector('.radio-now'); bar = panel.querySelector('.rn-bar i');
    paint();
    if (ready && pendingStart) { var p = pendingStart; pendingStart = null; choose(p.st, p.quiet); }
  }
  function openPanel(o) { if (!panel) return; panel.hidden = !o; if (btn) btn.setAttribute('aria-expanded', o ? 'true' : 'false'); if (o) renderNow(); }

  render(null);
  fetch('api/me.json').then(function (r) { return r.json(); }).then(render).catch(function () {});

  // Le son démarre au clic d'entrée : les navigateurs exigent un geste de l'utilisateur.
  ['start', 'start-story', 'intro-classic'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.addEventListener('click', function () { var w = wanted(); if (w && !playing) choose(w); });
  });
  if (btn) btn.addEventListener('click', function (e) { e.stopPropagation(); openPanel(panel && panel.hidden); });
  if (panel) {
    panel.addEventListener('click', function (e) {
      e.stopPropagation();
      if (e.target.closest('[data-act="next"]')) { var d = decks[live]; if (playing && d.t) { d.handing = true; go(nextOf(cur), 'track'); } return; }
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
  // L'environnement : le lieu ouvert, le retour à la vue d'ensemble, la scène de l'histoire, l'heure
  document.addEventListener('place:open', function (e) { where = e.detail.id; sceneSound = null; follow(); });
  document.addEventListener('place:close', function () { where = 'home'; sceneSound = null; follow(); });
  document.addEventListener('story:scene', function (e) { where = e.detail.id; sceneSound = e.detail.sound || null; follow(); });
  document.addEventListener('world:time', function (e) {
    mood = Math.max(0, Math.min(2, (e.detail && e.detail.i) | 0));
    if (tone) tone.frequency.setTargetAtTime(MOOD[mood], ctx.currentTime, 1.2);
    if (where === 'home') follow();
  });
  document.addEventListener('visibilitychange', function () {
    if (!playing) return;
    var d = decks[live];
    if (document.hidden) { d.el.pause(); if (ctx) ctx.suspend(); }
    else { if (ctx) ctx.resume(); var p = d.el.play(); if (p && p.catch) p.catch(function () {}); meter(); }
  });
  window.Music = {
    choose: choose, toggle: toggle, open: function () { openPanel(true); },
    level: function () { return level; }, onBeat: onBeat,
    get on() { return playing; }, get station() { return station; }, get genre() { return cur; }, get track() { return decks[live].t; },
    get paused() { return decks[live].el.paused; }, get time() { return decks[live].el.currentTime; }, get mode() { return ctx ? 'webaudio' : 'plain'; }, get state() { return ctx ? ctx.state : 'none'; },
    get decks() { return decks.map(function (d) { return [d.t && d.t.title, d.el.paused, d.g ? Math.round(d.g.gain.value * 100) / 100 : Math.round(d.el.volume * 100) / 100, d.f ? Math.round(d.f.frequency.value) : 0]; }); }
  };
})();
