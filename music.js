// La radio de la ville : mes playlists racontent le même parcours que la ville, « de +221 à +33 ».
// Six stations, une par style de mes playlists : mbalax, afrobeats, rap français, rap US,
// titres calmes, classiques. Chacune joue les extraits officiels (30 s) de mes vrais morceaux,
// lus directement chez Apple Music, avec un lien vers chaque titre. Rien n'est hébergé ici.
// En mode auto, la station change avec l'environnement : le lieu où tu es dans la ville,
// ou la scène de l'histoire. Stations et titres : api/me.json (tools/tracks.py résout les extraits).
(function () {
  'use strict';
  var btn = document.getElementById('music-toggle'), panel = document.getElementById('radio');
  var VOL = 0.5, FADE_OUT = 650, FADE_IN = 1100, TAIL = 1.3;
  var ST = [], PL = [], ready = false;
  var station = 'off', cur = null, track = null, playing = false, leaving = false, pendingStart = null;
  var where = 'home', sceneSound = null, order = {}, pos = {}, fails = 0, fadeTimer = 0, followTimer = 0;
  var audio = new Audio(); audio.preload = 'auto';

  function lang() { return document.documentElement.lang === 'fr' ? 'fr' : 'en'; }
  function L(v) { return v && typeof v === 'object' ? v[lang()] : v; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function bi(v, tag) { tag = tag || 'span'; return v && typeof v === 'object' ? '<' + tag + ' lang="en">' + esc(v.en) + '</' + tag + '><' + tag + ' lang="fr">' + esc(v.fr) + '</' + tag + '>' : esc(v || ''); }
  function stationOf(id) { for (var i = 0; i < ST.length; i++) if (ST[i].id === id) return ST[i]; return null; }
  function autoId() {
    if (sceneSound && stationOf(sceneSound)) return sceneSound;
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

  // ───────── Lecture ─────────
  function fade(to, ms, done) {
    clearInterval(fadeTimer);
    var from = audio.volume, t0 = performance.now();
    fadeTimer = setInterval(function () {
      var k = Math.min(1, (performance.now() - t0) / ms);
      try { audio.volume = from + (to - from) * k; } catch (e) { /* iOS : volume en lecture seule */ }
      if (k >= 1) { clearInterval(fadeTimer); fadeTimer = 0; if (done) done(); }
    }, 30);
  }
  function blocked(err) {
    if (err && err.name === 'AbortError') return;           // un autre titre a été chargé entre-temps
    playing = false; paint();
    document.addEventListener('pointerdown', function () { if (station !== 'off' && !playing) choose(station, true); }, { once: true });
  }
  function swap(t, now) {
    if (!t) return;
    leaving = true;
    var go = function () {
      track = t; leaving = false;
      audio.src = t.preview; audio.volume = 0;
      var p = audio.play(); if (p && p.catch) p.catch(blocked);
      fade(VOL, FADE_IN); renderNow();
    };
    if (now || audio.paused) go(); else fade(0, FADE_OUT, go);
  }
  function tune(id, quiet) {
    if (!id) return;
    if (id === cur && playing && !audio.paused) return;
    var t = nextOf(id); if (!t) return;
    var cold = !playing || audio.paused;
    cur = id; playing = true;
    swap(t, cold);
    if (!quiet) announce(id, t);
    paint();
  }
  function stop() {
    playing = false;
    fade(0, FADE_OUT, function () { if (!playing) audio.pause(); });
    paint();
  }
  audio.addEventListener('timeupdate', function () {
    var d = audio.duration;
    if (bar && d) bar.style.transform = 'scaleX(' + Math.min(1, audio.currentTime / d).toFixed(3) + ')';
    if (playing && !leaving && d && d - audio.currentTime < TAIL) swap(nextOf(cur));
  });
  audio.addEventListener('ended', function () { if (playing && !leaving) swap(nextOf(cur), true); });
  audio.addEventListener('playing', function () { fails = 0; });
  audio.addEventListener('error', function () {
    if (!playing || !track) return;
    var t = track;
    // L'adresse d'un extrait peut changer chez Apple : on la redemande une fois, sinon titre suivant.
    if (t.id && !t.retried) {
      t.retried = true;
      fetch('https://itunes.apple.com/lookup?country=fr&id=' + t.id).then(function (r) { return r.json(); }).then(function (j) {
        var r = j.results && j.results[0];
        if (r && r.previewUrl && r.previewUrl !== t.preview) { t.preview = r.previewUrl; if (track === t) swap(t, true); }
        else skip(t);
      }).catch(function () { skip(t); });
    } else skip(t);
  });
  function skip(t) { t.bad = true; if (++fails > 4) { stop(); return; } if (playing && track === t) swap(nextOf(cur), true); }

  // ───────── Choix de la station ─────────
  function choose(st, quiet) {
    station = st;
    try { localStorage.setItem('music', st); } catch (e) { /* stockage indisponible */ }
    if (st === 'off') { stop(); return; }
    if (!ready) { pendingStart = { st: st, quiet: quiet }; return; }
    tune(st === 'auto' ? autoId() : st, quiet);
    paint();
  }
  var lastOn = 'auto';
  function toggle() { if (station === 'off' || !playing) choose(station !== 'off' ? station : lastOn || 'auto'); else { lastOn = station; choose('off'); } }
  function follow() {
    if (station !== 'auto' || !playing) return;
    clearTimeout(followTimer);
    followTimer = setTimeout(function () { tune(autoId()); }, 350);
  }
  function wanted() { try { var v = localStorage.getItem('music'); return v === 'off' ? null : v || 'auto'; } catch (e) { return 'auto'; } }

  // ───────── Interface ─────────
  var toast;
  function announce(id, t) {
    var s = stationOf(id); if (!s) return;
    if (!toast) { toast = document.createElement('div'); toast.className = 'radio-toast'; toast.setAttribute('aria-hidden', 'true'); document.body.appendChild(toast); }
    toast.innerHTML = '<b>' + esc(s.name) + '</b><span>' + esc(L(s.where) || '') + '</span>' + (t ? '<em>♪ ' + esc(t.artist) + ' – ' + esc(t.title) + '</em>' : '');
    toast.classList.remove('on'); void toast.offsetWidth; toast.classList.add('on');
  }
  var now, bar;
  function paint() {
    if (btn) {
      btn.classList.toggle('on', playing);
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
    if (!now) return;
    var s = stationOf(cur);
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
    if (sd) { ST = sd.stations || []; PL = sd.playlists || []; order = {}; ready = true; }
    if (!panel) return;
    var h = '<p class="radio-k mono">radio · ' + bi(sd ? sd.title : { en: 'From +221 to +33', fr: 'De +221 à +33' }) + '</p>';
    h += '<div class="radio-now" hidden><img class="rn-art" alt="" width="56" height="56"><span class="rn-x"><small class="rn-k mono"></small><b class="rn-t"></b><span class="rn-a"></span>' +
      '<a class="rn-l mono" target="_blank" rel="noopener">' + bi({ en: 'Listen on Apple Music ↗', fr: 'Écouter sur Apple Music ↗' }) + '</a></span>' +
      '<button class="rn-next" type="button" data-act="next" aria-label="' + (lang() === 'fr' ? 'Titre suivant' : 'Next song') + '">›</button><i class="rn-bar"><i></i></i></div>';
    if (sd) h += '<p class="radio-intro">' + bi(sd.intro) + '</p>';
    h += '<button class="st auto" type="button" data-station="auto"><i class="st-dot"></i><span class="st-t"><b>Auto</b><small>' + bi({ en: 'the music changes with the place you are in', fr: 'la musique change avec l\'endroit où tu es' }) + '</small></span></button>';
    ST.forEach(function (s) {
      var tr = (s.tracks || []).map(function (t) { return t.artist + ' – ' + t.title; }).join(' · ');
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
      if (e.target.closest('[data-act="next"]')) { if (playing) swap(nextOf(cur)); return; }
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
  // L'environnement : le lieu ouvert, le retour à la vue d'ensemble, la scène de l'histoire
  document.addEventListener('place:open', function (e) { where = e.detail.id; sceneSound = null; follow(); });
  document.addEventListener('place:close', function () { where = 'home'; sceneSound = null; follow(); });
  document.addEventListener('story:scene', function (e) { where = e.detail.id; sceneSound = e.detail.sound || null; follow(); });
  document.addEventListener('visibilitychange', function () {
    if (!playing) return;
    if (document.hidden) audio.pause(); else { var p = audio.play(); if (p && p.catch) p.catch(function () {}); }
  });
  window.Music = {
    choose: choose, toggle: toggle, open: function () { openPanel(true); },
    get on() { return playing; }, get station() { return station; }, get genre() { return cur; }, get track() { return track; },
    get paused() { return audio.paused; }, get time() { return audio.currentTime; }
  };
})();
