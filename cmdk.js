// Palette de commandes (Ctrl/⌘ K), la même sur toutes les pages.
// Les entrées viennent de api/me.json et de la page courante.
(function () {
  'use strict';
  var root = document.documentElement;
  var lang = function () { return root.dataset.lang === 'fr' ? 'fr' : 'en'; };
  var t = function (en, fr) { return lang() === 'fr' ? fr : en; };
  var L = function (v) { return v == null ? '' : typeof v === 'string' ? v : (v[lang()] || v.en); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var norm = function (s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
  var page = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '') || 'index';
  var ME = null, loading = null;

  var css = '' +
    '.ck-bg{position:fixed;inset:0;z-index:300;background:rgb(6 6 8/.55);backdrop-filter:blur(6px);display:flex;align-items:flex-start;justify-content:center;padding:12vh 16px 16px;opacity:0;transition:opacity .18s}' +
    '.ck-bg[hidden]{display:none}.ck-bg.on{opacity:1}' +
    '.ck{width:min(640px,100%);max-height:70vh;display:flex;flex-direction:column;border-radius:16px;overflow:hidden;background:#141417;border:1px solid rgb(255 255 255/.12);box-shadow:0 30px 80px rgb(0 0 0/.55);color:#ecebe7;font:15px/1.4 Inter,ui-sans-serif,system-ui,sans-serif;transform:translateY(-8px) scale(.985);transition:transform .22s cubic-bezier(.2,.8,.2,1)}' +
    '.ck-bg.on .ck{transform:none}' +
    '.ck-in{display:flex;align-items:center;gap:12px;padding:16px 18px;border-bottom:1px solid rgb(255 255 255/.08)}' +
    '.ck-in svg{flex:none;color:#ffa95c}' +
    '.ck-in input{flex:1;background:none;border:0;outline:0;color:inherit;font:inherit;font-size:16px}' +
    '.ck-in input::placeholder{color:#6d6b73}' +
    '.ck-in kbd,.ck-ft kbd{font:11px "JetBrains Mono",ui-monospace,monospace;padding:2px 6px;border-radius:5px;background:rgb(255 255 255/.07);color:#a9a7ae}' +
    '.ck-ls{overflow:auto;padding:6px 0 8px;scroll-padding:30px}' +
    '.ck-h{font:700 10px "JetBrains Mono",ui-monospace,monospace;letter-spacing:.16em;text-transform:uppercase;color:#6d6b73;padding:12px 18px 6px}' +
    '.ck-it{display:flex;align-items:center;gap:12px;padding:9px 18px;cursor:pointer;border-left:2px solid transparent}' +
    '.ck-it i{flex:none;width:26px;height:26px;border-radius:8px;display:grid;place-items:center;font:700 11px "JetBrains Mono",monospace;font-style:normal;background:rgb(255 255 255/.06);color:#bdbbb6}' +
    '.ck-it b{font-weight:600}' +
    '.ck-it small{display:block;color:#8d8b93;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:460px}' +
    '.ck-it .ck-t{min-width:0;flex:1}' +
    '.ck-it em{font:11px "JetBrains Mono",monospace;font-style:normal;color:#6d6b73}' +
    '.ck-it.on{background:rgb(255 169 92/.09);border-left-color:#ffa95c}' +
    '.ck-it.on i{background:#ffa95c;color:#120a02}' +
    '.ck-none{padding:26px 18px;color:#8d8b93;font-size:14px}' +
    '.ck-ft{display:flex;gap:16px;padding:10px 18px;border-top:1px solid rgb(255 255 255/.08);font:11px "JetBrains Mono",monospace;color:#6d6b73}' +
    '.ck-ft span:last-child{margin-left:auto}' +
    '.ck-toast{position:fixed;left:50%;bottom:40px;z-index:310;transform:translate(-50%,16px);opacity:0;pointer-events:none;padding:10px 18px;border-radius:999px;background:#ecebe7;color:#0b0b0d;font:12.5px "JetBrains Mono",monospace;transition:opacity .3s,transform .3s}' +
    '.ck-toast.on{opacity:1;transform:translate(-50%,0)}' +
    '@media (prefers-reduced-motion:reduce){.ck-bg,.ck{transition:none}}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  function loadMe() {
    if (ME || loading) return loading;
    loading = fetch('api/me.json').then(function (r) { return r.json(); }).then(function (m) { ME = m; return m; }).catch(function () { return null; });
    return loading;
  }
  function go(url) { location.href = url; }
  function open(url) { window.open(url, '_blank', 'noopener'); }
  var tt; function toast(msg) {
    var el = document.querySelector('.ck-toast'); if (!el) { el = document.createElement('div'); el.className = 'ck-toast'; document.body.appendChild(el); }
    el.textContent = msg; el.classList.add('on'); clearTimeout(tt); tt = setTimeout(function () { el.classList.remove('on'); }, 1800);
  }
  function scrollToId(id) {
    var el = document.getElementById(id); if (!el) return false;
    el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); return true;
  }
  // Une section : sur la page lecture on défile, dans le monde 3D on vole jusqu'au lieu, ailleurs on va à la page lecture.
  function section(id) {
    if (page === 'story' && scrollToId(id)) return;
    var b = document.querySelector('[data-go="' + id + '"]');
    if (page === 'index' && b) { b.click(); return; }
    go('story.html#' + id);
  }

  function items() {
    var out = [], email = 'abdou-aziz-daback.ba@epitech.eu';
    var P = function (g, icon, title, sub, act, kw) { out.push({ g: g, icon: icon, title: title, sub: sub || '', act: act, kw: norm(title + ' ' + (sub || '') + ' ' + (kw || '')) }); };
    var G = { act: t('Actions', 'Actions'), pages: t('Pages', 'Pages'), sec: t('Chapters', 'Chapitres'), work: t('Work', 'Parcours'), skill: t('Skills · check the evidence', 'Compétences · voir les preuves'), data: t('Data', 'Données') };
    P(G.act, '@', t('Copy my email', 'Copier mon e-mail'), email, function () {
      if (navigator.clipboard) navigator.clipboard.writeText(email).then(function () { toast(t('Email copied ✓', 'E-mail copié ✓')); }); else go('mailto:' + email);
    }, 'mail contact');
    P(G.act, '✉', t('Write to me', 'M\'écrire'), email, function () { go('mailto:' + email); }, 'email contact hire recruter recruteur');
    P(G.act, '≈', t('Check my profile against your job offer', 'Tester mon profil sur votre offre'), 'match', function () { go('match.html'); }, 'job offer offre poste fit recruiter recruteur');
    P(G.act, '▤', t('Printable CV (PDF)', 'CV imprimable (PDF)'), 'cv.html', function () { go('cv.html'); }, 'resume curriculum pdf print');
    P(G.act, 'in', 'LinkedIn', 'linkedin.com/in/abdou-aziz-dabackba', function () { open('https://linkedin.com/in/abdou-aziz-dabackba'); });
    P(G.act, 'gh', 'GitHub', 'github.com/Aking221', function () { open('https://github.com/Aking221'); }, 'code source');
    var lt = document.getElementById('lang-toggle');
    if (lt) P(G.act, 'Aa', t('Passer en français', 'Switch to English'), lang() === 'fr' ? 'EN' : 'FR', function () { lt.click(); }, 'language langue english francais');
    var term = document.getElementById('term-open');
    if (term) P(G.act, '>_', t('Open the terminal', 'Ouvrir le terminal'), 'T', function () { term.click(); }, 'shell console');
    if (window.Music) P(G.act, '♪', t('Radio: my playlists from +221 to +33, 30-second previews', 'Radio : mes playlists de +221 à +33, en extraits de 30 s'), 'M', function () { setTimeout(function () { window.Music.open(); }, 50); }, 'music musique son sound audio radio spotify apple playlist');

    [['mamelles', t('Fly to the Renaissance Monument', 'Survoler le Monument de la Renaissance'), t('Dakar · the Mamelles', 'Dakar · les Mamelles')], ['goree', t('Fly to Gorée Island', 'Survoler l’île de Gorée'), t('Dakar · out at sea', 'Dakar · au large')]].forEach(function (d) {
      P(G.pages, '◆', d[1], d[2], function () { if (window.World && World.visit) World.visit(d[0]); else go('index.html#' + d[0]); }, 'dakar senegal sénégal monument renaissance mamelles goree gorée ile island');
    });
    if (page !== 'index') P(G.pages, '3D', t('3D world', 'Monde 3D'), t('explore the city', 'explorer la ville'), function () { go('index.html'); }, 'world monde city ville');
    if (page !== 'story') P(G.pages, '¶', t('Story, scroll version', 'Récit, version lecture'), 'story.html', function () { go('story.html'); }, 'read lecture scroll');
    if (page !== 'match') P(G.pages, '≈', 'Match', t('does my profile fit your role?', 'mon profil correspond-il à votre poste ?'), function () { go('match.html'); });
    if (page !== 'replay') P(G.pages, '↻', t('Replay my quantum decoder', 'Rejouer mon décodeur quantique'), t('it runs in your browser, byte for byte', 'il tourne dans votre navigateur, octet pour octet'), function () { go('replay.html'); }, 'qec quantum quantique decoder décodeur hackathon replay rejouer reproductible deterministic sha');

    var SEC = [['me', t('Who I am', 'Qui je suis')], ['journey', 'Dakar → Rennes'], ['decisions', t('Decisions', 'Décisions')], ['ovh', 'OVHcloud · CMDB'], ['quests', t('Projects', 'Projets')], ['arena', 'Hackathons'], ['offduty', 'Discipline'], ['contact', 'Contact']];
    SEC.forEach(function (s, i) {
      if (s[0] === 'decisions' && page === 'index') return;
      P(G.sec, String(i + 1), s[1], '', function () { section(s[0]); });
    });

    if (ME) {
      ME.experience.forEach(function (x) { P(G.work, '◆', x.org + ' · ' + L(x.role), L(x.summary), function () { /^http/.test(x.link || '') ? open(x.link) : section('journey'); }, (x.skills || []).join(' ')); });
      ME.competitions.forEach(function (x) { P(G.work, '▲', L(x.short), x.by, function () { section('arena'); }, (x.skills || []).join(' ') + ' hackathon'); });
      ME.projects.forEach(function (x) { P(G.work, '◇', x.name, L(x.summary), function () { /^http/.test(x.link || '') ? open(x.link) : section('quests'); }, (x.skills || []).join(' ') + ' projet project'); });
      ME.decisions.forEach(function (x) { P(G.work, '§', x.id + ' · ' + L(x.title), L(x.decision), function () { section('decisions'); }, 'adr decision'); });
      var LV = { daily: t('daily', 'au quotidien'), solid: t('solid', 'solide'), explored: t('explored', 'exploré') };
      ME.skills.forEach(function (s) { P(G.skill, '✓', L(s.name), LV[s.level] + (s.proof ? ' · ' + L(s.proof) : ''), function () { go('match.html?q=' + encodeURIComponent(L(s.name))); }, s.aliases.join(' ')); });
    }
    P(G.data, '{}', 'api/me.json', t('the single source of truth', 'la source de vérité unique'), function () { go('api/me.json'); }, 'json api data');
    P(G.data, '{}', 'api/resume.json', 'JSON Resume 1.0.0', function () { go('api/resume.json'); }, 'json resume');
    P(G.data, '☎', 'abdou.vcf', t('add me to your contacts', 'm\'ajouter à vos contacts'), function () { go('abdou.vcf'); }, 'vcard contact');
    P(G.data, '</>', t('Source code of this site', 'Code source de ce site'), 'github.com/Aking221/Aking221.github.io', function () { open('https://github.com/Aking221/Aking221.github.io'); }, 'repo');
    return out;
  }

  function score(it, q) {
    if (!q) return 1;
    var parts = q.split(/\s+/).filter(Boolean), s = 0;
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i], k = it.kw.indexOf(p);
      if (k < 0) return 0;
      s += (k === 0 ? 6 : it.kw.charAt(k - 1) === ' ' ? 4 : 1) + (norm(it.title).indexOf(p) >= 0 ? 5 : 0);
    }
    return s;
  }

  var bg = null, input, list, all = [], shown = [], sel = 0, prevFocus = null;
  function build() {
    bg = document.createElement('div'); bg.className = 'ck-bg'; bg.hidden = true;
    bg.innerHTML = '<div class="ck" role="dialog" aria-modal="true" aria-label="Command palette">' +
      '<label class="ck-in"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>' +
      '<input type="text" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="ck-ls" /><kbd>esc</kbd></label>' +
      '<div class="ck-ls" id="ck-ls" role="listbox"></div>' +
      '<div class="ck-ft"><span><kbd>↑</kbd> <kbd>↓</kbd></span><span><kbd>↵</kbd></span><span>Ctrl K</span></div></div>';
    document.body.appendChild(bg);
    input = bg.querySelector('input'); list = bg.querySelector('.ck-ls');
    bg.addEventListener('mousedown', function (e) { if (e.target === bg) close(); });
    input.addEventListener('input', function () { sel = 0; draw(); });
    bg.addEventListener('keydown', function (e) {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
      else if (e.key === 'Enter') { e.preventDefault(); run(shown[sel]); }
    });
    bg.addEventListener('keyup', function (e) { e.stopPropagation(); });
    list.addEventListener('click', function (e) { var it = e.target.closest('.ck-it'); if (it) run(shown[+it.dataset.i]); });
    list.addEventListener('mousemove', function (e) { var it = e.target.closest('.ck-it'); if (it && +it.dataset.i !== sel) { sel = +it.dataset.i; mark(); } });
  }
  function draw() {
    var q = norm(input.value.trim());
    shown = all.map(function (it) { return { it: it, s: score(it, q) }; }).filter(function (x) { return x.s > 0; });
    if (q) shown.sort(function (a, b) { return b.s - a.s; });
    shown = shown.slice(0, q ? 40 : 60).map(function (x) { return x.it; });
    if (!q) shown = shown.filter(function (it) { return it.g !== t('Skills · check the evidence', 'Compétences · voir les preuves') && it.g !== t('Work', 'Parcours'); });
    var html = '', g = null;
    shown.forEach(function (it, i) {
      if (!q && it.g !== g) { g = it.g; html += '<div class="ck-h">' + esc(g) + '</div>'; }
      html += '<div class="ck-it" role="option" data-i="' + i + '"><i>' + esc(it.icon) + '</i><span class="ck-t"><b>' + esc(it.title) + '</b>' + (it.sub ? '<small>' + esc(it.sub) + '</small>' : '') + '</span>' + (q ? '<em>' + esc(it.g) + '</em>' : '') + '</div>';
    });
    list.innerHTML = html || '<div class="ck-none">' + t('Nothing found. Try “kubernetes”, “cv” or “email”.', 'Rien trouvé. Essayez « kubernetes », « cv » ou « mail ».') + '</div>';
    mark();
  }
  function mark() {
    Array.prototype.forEach.call(list.querySelectorAll('.ck-it'), function (el) { var on = +el.dataset.i === sel; el.classList.toggle('on', on); el.setAttribute('aria-selected', on); if (on) el.scrollIntoView({ block: 'nearest' }); });
  }
  function move(d) { if (!shown.length) return; sel = (sel + d + shown.length) % shown.length; mark(); }
  function run(it) { if (!it) return; close(); setTimeout(it.act, 30); }
  function openK() {
    if (!bg) build();
    if (!bg.hidden) return;
    prevFocus = document.activeElement;
    input.placeholder = t('Search a skill, a project, an action…', 'Chercher une compétence, un projet, une action…');
    all = items(); input.value = ''; sel = 0; draw();
    bg.hidden = false; requestAnimationFrame(function () { bg.classList.add('on'); });
    input.focus();
    loadMe().then(function () { if (!bg.hidden) { all = items(); draw(); } });
  }
  function close() {
    if (!bg || bg.hidden) return;
    bg.classList.remove('on'); bg.hidden = true;
    if (prevFocus && prevFocus.focus) prevFocus.focus({ preventScroll: true });
  }
  addEventListener('keydown', function (e) {
    if ((e.key === 'k' || e.key === 'K') && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopPropagation(); if (bg && !bg.hidden) close(); else openK(); }
  }, true);
  document.addEventListener('click', function (e) { var b = e.target.closest('[data-cmdk]'); if (b) { e.preventDefault(); openK(); } });
  window.CmdK = { open: openK, close: close };
  setTimeout(loadMe, 1500);
})();
