// La couche « jeu » : progression, succès, mode pilote, son.
// Elle écoute les événements de world.js (world:*) et de main.js (ui:*).
(function () {
  'use strict';
  var root = document.documentElement;
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var t = function (en, fr) { return root.dataset.lang === 'fr' ? fr : en; };
  var on = function (name, fn) { document.addEventListener(name, function (e) { fn(e.detail || {}); }); };
  var typing = function () { return /input|textarea/i.test((document.activeElement || {}).tagName || ''); };
  var PLACES = ['me', 'ovh', 'quests', 'arena', 'journey', 'offduty', 'contact'];
  var NAMES = { me: ['Player one', 'Le joueur'], ovh: ['OVHcloud', 'OVHcloud'], quests: ['Projects', 'Projets'], arena: ['Hackathons', 'Hackathons'], journey: ['Dakar → Rennes', 'Dakar → Rennes'], offduty: ['Off-duty', 'Hors service'], contact: ['Contact', 'Contact'] };
  var SHARDS = 6, PER_LEVEL = 250;
  var icon = function (n) { return '<svg class="ic" aria-hidden="true"><use href="#i-' + n + '"/></svg>'; };

  // ── Sauvegarde ────────────────────────────────
  var KEY = 'abdou-world-save-v1';
  var save;
  try { save = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { save = {}; }
  save.visited = save.visited || {}; save.shards = save.shards || []; save.ach = save.ach || {}; save.pokes = save.pokes || {}; save.xp = save.xp || 0;
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {} }

  var ACH = [
    { id: 'hello', en: ['Hello, world', 'Open your first place'], fr: ['Hello, world', 'Ouvrir un premier lieu'] },
    { id: 'main', en: ['Main quest', 'Read the OVHcloud chapter'], fr: ['Quête principale', 'Lire le chapitre OVHcloud'] },
    { id: 'explorer', en: ['Explorer', 'Visit all 7 places'], fr: ['Explorateur', 'Visiter les 7 lieux'] },
    { id: 'pilot', en: ['Pilot', 'Take the drone for a ride'], fr: ['Pilote', 'Faire voler le drone'] },
    { id: 'collector', en: ['Collector', 'Find the 6 hidden data shards'], fr: ['Collectionneur', 'Trouver les 6 fragments cachés'] },
    { id: 'curious', en: ['Curious', 'Play with 3 things: a ball, a trophy, a server rack'], fr: ['Curieux', 'Jouer avec 3 objets : un ballon, un trophée, une baie de serveurs'] },
    { id: 'shell', en: ['Shell user', 'Run a command in the terminal'], fr: ['Adepte du shell', 'Lancer une commande dans le terminal'] },
    { id: 'recruiter', en: ['Recruiter', 'Copy my email or run sudo hire-me'], fr: ['Recruteur', "Copier mon e-mail ou lancer sudo hire-me"] },
    { id: 'cheat', secret: true, en: ['Cheat code', '↑ ↑ ↓ ↓ ← → ← → B A'], fr: ['Code de triche', '↑ ↑ ↓ ↓ ← → ← → B A'] }
  ];

  // ── Son : petits bips synthétiques et une nappe d'ambiance ─
  var Sound = (function () {
    var ac = null, master = null, pad = null, enabled = localStorage.getItem('sound') === 'on';
    function ctx() {
      if (!ac) {
        var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
        ac = new AC(); master = ac.createGain(); master.gain.value = 0.55; master.connect(ac.destination);
      }
      if (ac.state === 'suspended') ac.resume();
      return ac;
    }
    function tone(f, dur, type, vol, delay, slide) {
      if (!enabled || !ctx()) return;
      var t0 = ac.currentTime + (delay || 0), o = ac.createOscillator(), g = ac.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(f, t0);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.05);
    }
    function startPad() {
      if (pad || !enabled || !ctx()) return;
      var out = ac.createGain(); out.gain.value = 0; out.connect(master);
      var lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 6; lp.connect(out);
      var lfo = ac.createOscillator(), lfoG = ac.createGain(); lfo.frequency.value = 0.07; lfoG.gain.value = 260; lfo.connect(lfoG); lfoG.connect(lp.frequency); lfo.start();
      var oscs = [55, 55.35, 82.4, 110.2].map(function (f, i) { var o = ac.createOscillator(); o.type = i < 2 ? 'sawtooth' : 'triangle'; o.frequency.value = f; o.connect(lp); o.start(); return o; });
      out.gain.setTargetAtTime(0.05, ac.currentTime, 1.5);
      pad = { out: out, oscs: oscs.concat([lfo]) };
    }
    function stopPad() {
      if (!pad) return; var p = pad; pad = null;
      p.out.gain.setTargetAtTime(0, ac.currentTime, 0.3);
      setTimeout(function () { p.oscs.forEach(function (o) { try { o.stop(); } catch (e) {} }); }, 1200);
    }
    function set(v) {
      enabled = v; localStorage.setItem('sound', v ? 'on' : 'off');
      $('#sound-toggle').classList.toggle('muted', !v);
      if (v) { startPad(); tone(660, 0.12, 'triangle', 0.1); } else stopPad();
    }
    $('#sound-toggle').classList.toggle('muted', !enabled);
    // Le navigateur exige un geste avant de jouer du son.
    var kick = function () { if (enabled) startPad(); removeEventListener('pointerdown', kick); removeEventListener('keydown', kick); };
    addEventListener('pointerdown', kick); addEventListener('keydown', kick);
    return {
      toggle: function () { set(!enabled); },
      open: function () { tone(523, 0.1, 'triangle', 0.1); tone(784, 0.16, 'triangle', 0.08, 0.06); },
      close: function () { tone(523, 0.1, 'triangle', 0.07, 0, 330); },
      shard: function () { [880, 1175, 1568, 2093].forEach(function (f, i) { tone(f, 0.18, 'sine', 0.09, i * 0.06); }); },
      chord: function () { [523, 659, 784, 1046].forEach(function (f, i) { tone(f, 0.5, 'triangle', 0.07, i * 0.07); }); },
      fanfare: function () { [392, 523, 659, 784, 1046, 1318].forEach(function (f, i) { tone(f, 0.28, 'square', 0.04, i * 0.08); }); },
      poke: function () { tone(180, 0.22, 'square', 0.05, 0, 520); },
      engine: function (up) { tone(up ? 140 : 300, 0.35, 'sawtooth', 0.05, 0, up ? 300 : 120); }
    };
  })();
  $('#sound-toggle').addEventListener('click', Sound.toggle);

  // ── HUD et panneau des succès ─────────────────
  var level = function () { return Math.floor(save.xp / PER_LEVEL) + 1; };
  function hud() {
    $('#lv').textContent = level();
    $('#xp-fill').style.width = ((save.xp % PER_LEVEL) / PER_LEVEL * 100) + '%';
    $('#ach-count').textContent = Object.keys(save.ach).length;
    $('#ach-total').textContent = ACH.length;
    $('#ach-lv').textContent = level(); $('#ach-xp').textContent = save.xp;
    $('#shards-dots').innerHTML = Array.apply(null, Array(SHARDS)).map(function (_, i) { return '<i class="' + (save.shards.indexOf(i) !== -1 ? 'on' : '') + '">' + icon('shard') + '</i>'; }).join('');
    $('#ach-list').innerHTML = ACH.map(function (a) {
      var got = !!save.ach[a.id], txt = a[root.dataset.lang === 'fr' ? 'fr' : 'en'], hide = a.secret && !got;
      return '<li class="' + (got ? 'got' : '') + '">' + icon(got ? 'trophy' : 'lock') + '<div><b>' + (hide ? '???' : txt[0]) + '</b><span>' + (hide ? t('a secret, for those who know', 'un secret, pour les initiés') : txt[1]) + '</span></div><em class="mono">' + (got ? '+100 XP' : '') + '</em></li>';
    }).join('');
  }
  hud();
  new MutationObserver(hud).observe(root, { attributes: true, attributeFilter: ['data-lang'] });
  var panel = $('#ach-panel');
  $('#xp-open').addEventListener('click', function () { panel.hidden = !panel.hidden; if (!panel.hidden) Sound.open(); });
  $('#ach-close').addEventListener('click', function () { panel.hidden = true; });
  var resetArmed = false;
  $('#ach-reset').addEventListener('click', function (e) {
    var b = e.currentTarget;
    if (!resetArmed) { resetArmed = true; b.textContent = t('click again to confirm', 'clique encore pour confirmer'); setTimeout(function () { resetArmed = false; hud(); b.innerHTML = '<span lang="en">reset progress</span><span lang="fr">remettre à zéro</span>'; }, 3000); return; }
    localStorage.removeItem(KEY); location.reload();
  });

  // Bandeaux « succès débloqué » / « niveau supérieur »
  var stack = $('#unlock');
  function banner(kicker, title, sub, kind) {
    var el = document.createElement('div');
    el.className = 'ub ' + (kind || '');
    el.innerHTML = '<span class="ub-ic">' + icon(kind === 'shard' ? 'shard' : 'trophy') + '</span><div><small class="mono">' + kicker + '</small><b>' + title + '</b>' + (sub ? '<span>' + sub + '</span>' : '') + '</div>';
    stack.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('in'); });
    setTimeout(function () { el.classList.remove('in'); setTimeout(function () { el.remove(); }, 500); }, 3400);
  }
  function gain(n) {
    var before = level(); save.xp += n; persist(); hud();
    if (level() > before) { banner('LEVEL UP', 'LV ' + level(), t('keep exploring', 'continue à explorer'), 'lv'); Sound.fanfare(); }
  }
  function unlock(id) {
    if (save.ach[id]) return;
    var a = ACH.filter(function (x) { return x.id === id; })[0]; if (!a) return;
    save.ach[id] = Date.now(); persist();
    var txt = a[root.dataset.lang === 'fr' ? 'fr' : 'en'];
    banner(t('achievement unlocked', 'succès débloqué'), txt[0], txt[1]);
    Sound.chord(); gain(100);
    if (Object.keys(save.ach).length === ACH.length) setTimeout(function () { banner('100 %', t('You found everything.', 'Tu as tout trouvé.'), t('Now let\'s talk: the contact island is waiting.', 'Maintenant, parlons-en : l\'îlot contact t\'attend.'), 'lv'); }, 3600);
  }

  // ── Événements ────────────────────────────────
  on('ui:open', function (d) {
    Sound.open();
    if (!save.visited[d.id]) { save.visited[d.id] = 1; persist(); gain(60); }
    unlock('hello');
    if (d.id === 'ovh') unlock('main');
    if (PLACES.every(function (p) { return save.visited[p]; })) unlock('explorer');
  });
  on('ui:close', function () { Sound.close(); });
  on('ui:cmd', function () { unlock('shell'); });
  on('ui:hire', function () { unlock('recruiter'); });
  on('world:ready', function () { if (window.World) World.setCollected(save.shards); });
  on('world:shard', function (d) {
    if (save.shards.indexOf(d.i) === -1) { save.shards.push(d.i); persist(); }
    Sound.shard(); gain(40); hud();
    banner(t('data shard', 'fragment de données'), save.shards.length + ' / ' + SHARDS, save.shards.length < SHARDS ? t('more are hidden around the world', 'd\'autres sont cachés dans le monde') : '', 'shard');
    if (save.shards.length >= SHARDS) unlock('collector');
  });
  on('world:poke', function (d) {
    Sound.poke();
    if (!save.pokes[d.what]) { save.pokes[d.what] = 1; persist(); }
    if (Object.keys(save.pokes).length >= 3) unlock('curious');
  });

  // ── Mode pilote ───────────────────────────────
  var pilotOn = false, nearId = null, nearBtn = $('#near');
  function setPilot(v) {
    if (!window.World || root.classList.contains('classic')) return;
    if (v && root.classList.contains('panel-open')) document.dispatchEvent(new CustomEvent('world:pick', { detail: { id: null } }));
    pilotOn = World.setPilot(v);
    root.classList.toggle('pilot', pilotOn);
    $('#pilot-toggle').classList.toggle('on', pilotOn);
    Sound.engine(pilotOn);
    if (pilotOn) unlock('pilot');
    else showNear(null);
  }
  function showNear(id) {
    nearId = id;
    nearBtn.hidden = !id || root.classList.contains('panel-open');
    if (id) $('#near-text').textContent = t('enter ', 'entrer : ') + NAMES[id][root.dataset.lang === 'fr' ? 1 : 0];
  }
  function enter() { if (nearId) document.dispatchEvent(new CustomEvent('world:pick', { detail: { id: nearId } })); nearBtn.hidden = true; }
  $('#pilot-toggle').addEventListener('click', function () { setPilot(!pilotOn); });
  on('world:drone', function () { setPilot(!pilotOn); });
  new MutationObserver(function () { if (pilotOn && root.classList.contains('classic')) { pilotOn = window.World ? World.setPilot(false) : false; root.classList.remove('pilot'); $('#pilot-toggle').classList.remove('on'); showNear(null); } })
    .observe(root, { attributes: true, attributeFilter: ['class'] });
  on('world:near', function (d) { showNear(d.id); });
  on('ui:close', function () { if (pilotOn && nearId) showNear(nearId); });
  nearBtn.addEventListener('click', enter);

  // ── Clavier : F, E, M, Konami ─────────────────
  var konami = 'arrowup arrowup arrowdown arrowdown arrowleft arrowright arrowleft arrowright b a'.split(' '), kpos = 0;
  addEventListener('keydown', function (e) {
    var k = e.key.toLowerCase();
    kpos = k === konami[kpos] ? kpos + 1 : (k === konami[0] ? 1 : 0);
    if (kpos === konami.length) {
      kpos = 0; root.classList.toggle('matrix'); unlock('cheat');
      banner('cheat', t('Palette shift', 'Changement de palette'), t('type it again to undo', 'retape-le pour annuler'), 'lv');
    }
    if (typing() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyF' && root.classList.contains('webgl') && !root.classList.contains('classic')) { e.preventDefault(); setPilot(!pilotOn); }
    else if (e.code === 'KeyE' && nearId && !root.classList.contains('panel-open')) { e.preventDefault(); enter(); }
    else if (e.code === 'KeyM') Sound.toggle();
    else if (k === 'escape') panel.hidden = true;
  });
})();
