(function () {
  'use strict';
  var root = document.documentElement;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var lang = function () { return root.dataset.lang; };
  var t = function (en, fr) { return lang() === 'fr' ? fr : en; };
  var ORDER = ['me', 'ovh', 'quests', 'arena', 'journey', 'offduty', 'contact'];
  var ALIAS = { me: 'me', about: 'me', abdou: 'me', ovh: 'ovh', ovhcloud: 'ovh', work: 'ovh', projects: 'quests', quests: 'quests', hackathons: 'arena', arena: 'arena', journey: 'journey', dakar: 'journey', rennes: 'journey', hobbies: 'offduty', offduty: 'offduty', contact: 'contact' };
  var content = $('#content'), active = null, started = false;
  var isClassic = function () { return root.classList.contains('classic'); };
  var typing = function () { return /input|textarea/i.test((document.activeElement || {}).tagName || ''); };

  // ── Toast ─────────────────────────────────────
  var toastEl = $('#toast'), toastTimer;
  function toast(msg) {
    toastEl.textContent = msg; toastEl.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 1900);
  }

  // ── Langue ────────────────────────────────────
  function setLang(v) { root.dataset.lang = v; root.lang = v; localStorage.setItem('lang', v); startTyped(); }
  function toggleLang() { setLang(lang() === 'en' ? 'fr' : 'en'); }
  $('#lang-toggle').addEventListener('click', toggleLang);

  // ── Rôle tapé au clavier ──────────────────────
  var typedEl = $('#typed'), typedTimer;
  function startTyped() {
    clearTimeout(typedTimer);
    var words = (typedEl.dataset[lang()] || '').split('|');
    if (reduce) { typedEl.textContent = words[0] || ''; return; }
    var wi = 0, ci = 0, del = false;
    (function step() {
      var w = words[wi]; ci += del ? -1 : 1; typedEl.textContent = w.slice(0, ci);
      var wait = del ? 28 : 55;
      if (!del && ci === w.length) { del = true; wait = 1700; }
      else if (del && ci === 0) { del = false; wi = (wi + 1) % words.length; wait = 300; }
      typedTimer = setTimeout(step, wait);
    })();
  }
  startTyped();

  // ── Compteurs ─────────────────────────────────
  function fmt(n) { return n.toLocaleString(lang() === 'fr' ? 'fr-FR' : 'en-US'); }
  function countUp(el) {
    var end = +el.dataset.count, start = performance.now(), dur = end > 100 ? 1400 : 700;
    if (reduce) { el.textContent = fmt(end); return; }
    (function step(now) {
      var k = Math.min((now - start) / dur, 1), e = 1 - Math.pow(1 - k, 4);
      el.textContent = fmt(Math.round(end * e)); if (k < 1) requestAnimationFrame(step);
    })(start);
  }
  $$('[data-count]').forEach(function (el) { el.textContent = fmt(+el.dataset.count); });

  // ═════════════ PANNEAUX ═════════════
  function panelOffset() {
    if (!window.World) return;
    if (!active) { World.setOffset(0, 0); return; }
    if (innerWidth <= 980) World.setOffset(0, content.offsetHeight * 0.42);
    else World.setOffset((content.offsetWidth + 16) / 2, 0);
  }
  function open(id) {
    id = ALIAS[id] || id;
    var art = $('#' + id + '.place'); if (!art) return;
    if (isClassic()) { art.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }); return; }
    if (!started) startWorld();
    active = id;
    $$('.place').forEach(function (a) { a.classList.toggle('active', a === art); });
    content.style.setProperty('--accent', art.style.getPropertyValue('--c'));
    $('#panel-pos').textContent = (ORDER.indexOf(id) + 1) + ' / ' + ORDER.length;
    $$('.minimap button').forEach(function (b) { b.classList.toggle('active', b.dataset.go === id); });
    root.classList.add('panel-open');
    content.scrollTop = 0;
    $$('[data-count]', art).forEach(countUp);
    if (window.World) World.focus(id);
    panelOffset();
    history.replaceState(null, '', '#' + id);
    document.dispatchEvent(new CustomEvent('ui:open', { detail: { id: id } }));
  }
  function close() {
    if (!active) return;
    active = null;
    root.classList.remove('panel-open');
    $$('.minimap button').forEach(function (b) { b.classList.remove('active'); });
    if (window.World) { World.home(); World.setOffset(0, 0); }
    history.replaceState(null, '', location.pathname);
    document.dispatchEvent(new CustomEvent('ui:close', { detail: {} }));
  }
  function step(d) { var i = ORDER.indexOf(active); open(ORDER[(i + d + ORDER.length) % ORDER.length]); }
  document.addEventListener('world:pick', function (e) { if (e.detail.id) open(e.detail.id); else close(); });
  $$('.minimap button').forEach(function (b) { b.addEventListener('click', function () { open(b.dataset.go); }); });
  $('#prev').addEventListener('click', function () { step(-1); });
  $('#next').addEventListener('click', function () { step(1); });
  $('#close').addEventListener('click', close);
  $('#home').addEventListener('click', function () { if (isClassic()) scrollTo({ top: 0, behavior: 'smooth' }); else close(); });
  addEventListener('resize', panelOffset);

  // ═════════════ VUE CLASSIQUE ═════════════
  function setClassic(on, keep) {
    root.classList.toggle('classic', on);
    if (keep !== false) localStorage.setItem('view', on ? 'classic' : 'world');
    if (on) { root.classList.remove('panel-open'); active = null; scrollTo(0, 0); }
    else { if (!started) startWorld(); }
  }
  $('#view-toggle').addEventListener('click', function () { setClassic(!isClassic()); });

  // ═════════════ INTRO ═════════════
  var intro = $('#intro'), startBtn = $('#start'), barEl = $('#boot-bar'), worldReady = false, barDone = false;
  function maybeReady() {
    if (!(worldReady && barDone)) return;
    startBtn.disabled = false; $('#start-story').disabled = false;
    $('#boot').textContent = t('world ready', 'monde prêt');
  }
  (function fill() {
    var p = 0;
    var iv = setInterval(function () {
      p = Math.min(100, p + 6 + Math.random() * 14); barEl.style.width = p + '%';
      if (p >= 100) { clearInterval(iv); barDone = true; maybeReady(); }
    }, 90);
  })();
  function startWorld() {
    if (started) return; started = true;
    intro.classList.add('gone');
    if (window.World) World.start();
  }
  startBtn.addEventListener('click', function () {
    startWorld();
    var id = location.hash.slice(1);
    if (ALIAS[id]) setTimeout(function () { open(id); }, reduce ? 0 : 1600);
  });
  $('#start-story').addEventListener('click', function () { startWorld(); setTimeout(storyStart, reduce ? 0 : 1300); });
  $('#intro-classic').addEventListener('click', function () { setClassic(true); });
  document.addEventListener('world:ready', function () { worldReady = true; maybeReady(); });
  function noWorld() { if (!worldReady) { setClassic(true, false); $('#view-toggle').hidden = true; } }
  document.addEventListener('world:unavailable', noWorld);
  setTimeout(function () { if (!worldReady && !isClassic()) noWorld(); }, 12000);

  // ═════════════ MON HISTOIRE ═════════════
  // Une visite guidée : la caméra va d'îlot en îlot, un chapitre par étape.
  var ic = function (n) { return '<svg class="ic" aria-hidden="true"><use href="#i-' + n + '"/></svg>'; };
  var STORY = [
    { id: 'journey', o: { turn: -0.5, zoom: 0.8 }, c: '#d9734e',
      when: ['2022 · Dakar', '2022 · Dakar'],
      title: ['It starts in Dakar', 'Tout commence à Dakar'],
      text: ['A DST in Computer Science at the École Supérieure Polytechnique. My first real code, my first real projects, and the idea that I could build things people rely on.', 'Un DST Informatique à l\'École Supérieure Polytechnique. Mon premier vrai code, mes premiers vrais projets, et l\'idée que je pouvais construire des choses sur lesquelles on compte.'] },
    { id: 'journey', o: { turn: 0.55, zoom: 1.15, phi: 1.02 }, c: '#d9734e',
      when: ['2024 · Rennes', '2024 · Rennes'],
      title: ['4,000 km north', '4 000 km au nord'],
      text: ['I moved to France for the MSc at Epitech Rennes, in work-study: nine weeks in a company, one week at school. New city, new start, same ambition.', 'Je pars en France pour le MSc d\'Epitech Rennes, en alternance : neuf semaines en entreprise, une semaine à l\'école. Nouvelle ville, nouveau départ, même ambition.'] },
    { id: 'offduty', o: { zoom: 0.9 }, c: '#d65f5a',
      when: ['every week', 'chaque semaine'],
      title: ['Discipline first', 'La discipline d\'abord'],
      text: ['Gym, running, football. Show up, measure, push a little further, play for the team. The same habits keep me consistent in engineering.', 'Muscu, course, foot. Être là, mesurer, pousser un peu plus loin, jouer pour l\'équipe. Les mêmes habitudes me tiennent dans l\'ingénierie.'],
      extra: function () { return '<span class="sx">' + ic('dumbbell') + t('gym', 'muscu') + '</span><span class="sx">' + ic('run') + t('running', 'course') + '</span><span class="sx">' + ic('ball') + 'football</span>'; } },
    { id: 'arena', o: {}, c: '#d6a23e',
      when: ['2025 — 2026', '2025 — 2026'],
      title: ['Competing under pressure', 'Performer sous pression'],
      text: ['Hackathons are where I test myself against strong teams. Two events, two podiums.', 'Les hackathons, c\'est là que je me mesure à des équipes solides. Deux compétitions, deux podiums.'],
      extra: function () { return '<span class="sx big">' + ic('trophy') + '<b>3<sup>' + t('rd', 'e') + '</sup></b>' + t('prize · national hackathon, Élysée', 'prix · hackathon national, Élysée') + '</span><span class="sx big">' + ic('medal') + '<b>3<sup>' + t('rd', 'e') + '</sup></b>/ 92 · ' + t('quantum decoding', 'décodage quantique') + '</span>'; } },
    { id: 'quests', o: {}, c: '#8a6cc0',
      when: ['side projects', 'projets perso'],
      title: ['Building for real', 'Construire pour de vrai'],
      text: ['ImpactCV, an AI career assistant built as a team. Gateway, a proxy that keeps sensitive data from leaving the machine. Carnet, notes distilled from LLM conversations.', 'ImpactCV, un assistant de carrière IA construit en équipe. Gateway, un proxy qui empêche les données sensibles de quitter la machine. Carnet, des notes tirées des conversations avec des LLM.'] },
    { id: 'ovh', o: {}, c: '#3f74c9',
      when: ['2026 — 2027 · OVHcloud', '2026 — 2027 · OVHcloud'],
      title: ['A source of truth', 'Une source de vérité'],
      text: ['In the Exchange team, I build the CMDB that maps servers, IPs, vRacks, VMs, load balancers and domains, kept in sync by Temporal workflows and documented so the SRE team can own it.', 'Dans l\'équipe Exchange, je construis la CMDB qui décrit serveurs, IP, vRack, VM, load balancers et domaines, synchronisée par des workflows Temporal et documentée pour que l\'équipe SRE la reprenne.'] },
    { id: 'contact', o: { zoom: 0.95 }, c: '#3f9f78',
      when: ['09 · 2027', '09 · 2027'],
      title: ['The next chapter', 'Le prochain chapitre'],
      text: ['MSc in hand, I\'m looking for a full-time backend or infrastructure role. If your team builds systems that have to be right, let\'s talk.', 'MSc en poche, je cherche un CDI en backend ou en infrastructure. Si votre équipe construit des systèmes qui doivent être justes, parlons-en.'],
      extra: function () { return '<a class="btn primary" href="mailto:' + EMAIL + '">' + t('Send an email', 'Envoyer un e-mail') + ' →</a><a class="btn" href="https://linkedin.com/in/abdou-aziz-dabackba" target="_blank" rel="noopener">LinkedIn ↗</a>'; } }
  ];
  var DUR = 9000;
  var storyEl = $('#story'), segs = $('#story-segs'), card = $('#story-card');
  var story = { on: false, i: 0, el: 0, paused: false, last: 0 };
  segs.innerHTML = STORY.map(function () { return '<i><b></b></i>'; }).join('');
  function storyOffset() {
    if (!window.World || !story.on) return;
    if (innerWidth <= 980) World.setOffset(0, card.offsetHeight * 0.45);
    else World.setOffset(-(card.offsetWidth + 48) / 2, 0);
  }
  function paintStory() {
    var c = STORY[story.i], L = lang() === 'fr' ? 1 : 0;
    storyEl.style.setProperty('--c', c.c);
    $('#story-n').textContent = ('0' + (story.i + 1)).slice(-2) + ' / 0' + STORY.length;
    $('#story-when').textContent = c.when[L];
    $('#story-title').textContent = c.title[L];
    $('#story-text').textContent = c.text[L];
    $('#story-extra').innerHTML = c.extra ? c.extra() : '';
    $('#story-more').hidden = story.i === STORY.length - 1;
  }
  function storyGo(i) {
    story.i = Math.max(0, Math.min(STORY.length - 1, i)); story.el = 0;
    var c = STORY[story.i];
    card.classList.remove('in'); void card.offsetWidth; card.classList.add('in');
    paintStory();
    $$('i', segs).forEach(function (s, k) { s.firstChild.style.width = k < story.i ? '100%' : '0'; });
    var o = {}; for (var k in c.o) o[k] = c.o[k];
    if (innerWidth <= 980) o.zoom = (o.zoom || 1) * 1.75;
    if (window.World) World.focus(c.id, o);
    storyOffset();
  }
  function setPaused(p) {
    story.paused = p;
    $('#story-play').innerHTML = ic(p ? 'play' : 'pause');
    $('#story-play').setAttribute('aria-label', p ? 'Play' : 'Pause');
  }
  function storyTick(now) {
    if (!story.on) return;
    var dt = Math.min(now - story.last, 100); story.last = now;
    if (!story.paused && !document.hidden) {
      story.el += dt;
      segs.children[story.i].firstChild.style.width = Math.min(100, story.el / DUR * 100) + '%';
      if (story.el >= DUR) { if (story.i < STORY.length - 1) storyGo(story.i + 1); else setPaused(true); }
    }
    requestAnimationFrame(storyTick);
  }
  function storyStart() {
    if (isClassic()) setClassic(false);
    if (!started) startWorld();
    close(); closeTerm();
    story.on = true; root.classList.add('story-on'); storyEl.hidden = false;
    setPaused(!!reduce);
    storyGo(0);
    story.last = performance.now(); requestAnimationFrame(storyTick);
  }
  function storyStop() {
    if (!story.on) return;
    story.on = false; root.classList.remove('story-on'); storyEl.hidden = true;
    if (window.World) { World.home(); World.setOffset(0, 0); }
  }
  $('#story-open').addEventListener('click', function () { if (story.on) storyStop(); else storyStart(); });
  $('#story-prev').addEventListener('click', function () { storyGo(story.i - 1); });
  $('#story-next').addEventListener('click', function () { if (story.i < STORY.length - 1) storyGo(story.i + 1); });
  $('#story-play').addEventListener('click', function () { setPaused(!story.paused); });
  $('#story-exit').addEventListener('click', storyStop);
  $('#story-more').addEventListener('click', function () { var id = STORY[story.i].id; storyStop(); open(id); });
  document.addEventListener('world:pick', function (e) { if (story.on && e.detail.id) storyStop(); }, true);
  new MutationObserver(function () { if (story.on) paintStory(); }).observe(root, { attributes: true, attributeFilter: ['data-lang'] });
  addEventListener('resize', storyOffset);

  // ═════════════ CLAVIER ═════════════
  addEventListener('keydown', function (e) {
    if (typing() || e.ctrlKey || e.metaKey || e.altKey) return;
    var k = e.key;
    if (!started && !isClassic() && k === 'Enter' && !startBtn.disabled) { e.preventDefault(); startBtn.click(); return; }
    if (story.on) {
      if (k === 'Escape') { storyStop(); return; }
      if (k === 'ArrowRight') { $('#story-next').click(); return; }
      if (k === 'ArrowLeft') { storyGo(story.i - 1); return; }
      if (k === ' ') { e.preventDefault(); setPaused(!story.paused); return; }
    }
    if (k === 'Escape') { if (!term.hidden) closeTerm(); else close(); return; }
    if (k === 't' || k === 'T') { e.preventDefault(); openTerm(); return; }
    if (isClassic() || !started) return;
    if (k === 's' || k === 'S') { if (story.on) storyStop(); else storyStart(); return; }
    if (/^[1-7]$/.test(k)) { storyStop(); open(ORDER[+k - 1]); return; }
    if (active && k === 'ArrowRight') step(1);
    if (active && k === 'ArrowLeft') step(-1);
  });

  // ═════════════ ARCHITECTURE IMPACTCV ═════════════
  var arch = $('#arch');
  if (arch && !reduce) {
    var g = $('#packets'), NS = 'http://www.w3.org/2000/svg';
    var routes = [['e1', 'e3', 'e5', 'e7'], ['e1', 'e3', 'e4', 'e8'], ['e2'], ['e1', 'e3', 'e6'], ['e1', 'e3', 'e5', 'e7']];
    var nodeAt = { e1: 'api', e2: 'voice', e3: 'agents', e4: 'llm', e5: 'jobs', e6: 'pdf', e7: 'db', e8: 'db' };
    var live = [], archVisible = false, lastSpawn = 0;
    var tickArch = function (now) {
      if (!archVisible) return;
      if (now - lastSpawn > 520 && live.length < 9) {
        lastSpawn = now;
        var c = document.createElementNS(NS, 'circle'); c.setAttribute('r', '4'); if (Math.random() < 0.4) c.setAttribute('class', 'alt');
        g.appendChild(c); live.push({ el: c, route: routes[Math.floor(Math.random() * routes.length)], seg: 0, t: 0 });
      }
      for (var i = live.length - 1; i >= 0; i--) {
        var p = live[i], path = $('#' + p.route[p.seg]), len = path.getTotalLength();
        p.t += 2.2 / len;
        if (p.t >= 1) {
          var node = $('[data-node="' + nodeAt[p.route[p.seg]] + '"]', arch);
          if (node) { node.classList.add('ping'); setTimeout(function (n) { n.classList.remove('ping'); }.bind(null, node), 260); }
          p.seg++; p.t = 0;
          if (p.seg >= p.route.length) { p.el.remove(); live.splice(i, 1); continue; }
          path = $('#' + p.route[p.seg]); len = path.getTotalLength();
        }
        var pt = path.getPointAtLength(p.t * len);
        p.el.setAttribute('cx', pt.x); p.el.setAttribute('cy', pt.y);
      }
      requestAnimationFrame(tickArch);
    };
    new IntersectionObserver(function (es) { archVisible = es[0].isIntersecting; if (archVisible) requestAnimationFrame(tickArch); }).observe(arch);
  }

  // ═════════════ GRAPHE CMDB ═════════════
  var cmdb = $('#cmdb');
  if (cmdb) {
    var cEdges = $$('.c-edges line', cmdb), cNodes = $$('.c-nodes g', cmdb), cWrapE = $('.c-edges', cmdb), cWrapN = $('.c-nodes', cmdb), adj = {};
    cEdges.forEach(function (l) { (adj[l.dataset.b] = adj[l.dataset.b] || []).push(l.dataset.a); });
    var upstream = function (id, seen) { seen = seen || {}; seen[id] = 1; (adj[id] || []).forEach(function (u) { if (!seen[u]) upstream(u, seen); }); return seen; };
    var focusC = function (id) {
      var set = upstream(id); cWrapE.classList.add('dim'); cWrapN.classList.add('dim');
      cEdges.forEach(function (l) { l.classList.toggle('on', !!(set[l.dataset.a] && set[l.dataset.b])); });
      cNodes.forEach(function (n) { n.classList.toggle('on', !!set[n.dataset.id]); });
    };
    var blurC = function () { cWrapE.classList.remove('dim'); cWrapN.classList.remove('dim'); cEdges.forEach(function (l) { l.classList.remove('on'); }); cNodes.forEach(function (n) { n.classList.remove('on'); }); };
    cNodes.forEach(function (n) {
      n.addEventListener('pointerenter', function () { focusC(n.dataset.id); });
      n.addEventListener('pointerleave', blurC);
      n.addEventListener('click', function () { focusC(n.dataset.id); });
    });
    if (!reduce) {
      var cg = $('#cmdb-packets'), cLive = [], cVis = false, cLast = 0;
      var cTick = function (now) {
        if (!cVis) return;
        if (now - cLast > 380 && cLive.length < 8) {
          cLast = now;
          var l = cEdges[Math.floor(Math.random() * cEdges.length)], c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          c.setAttribute('r', '3.5'); cg.appendChild(c);
          cLive.push({ el: c, x1: +l.getAttribute('x2'), y1: +l.getAttribute('y2'), x2: +l.getAttribute('x1'), y2: +l.getAttribute('y1'), t: 0, to: l.dataset.a });
        }
        for (var i = cLive.length - 1; i >= 0; i--) {
          var p = cLive[i]; p.t += 0.012;
          if (p.t >= 1) {
            var n = $('[data-id="' + p.to + '"]', cmdb);
            if (n) { n.classList.remove('pulse'); void n.getBBox(); n.classList.add('pulse'); }
            p.el.remove(); cLive.splice(i, 1); continue;
          }
          p.el.setAttribute('cx', p.x1 + (p.x2 - p.x1) * p.t); p.el.setAttribute('cy', p.y1 + (p.y2 - p.y1) * p.t);
        }
        requestAnimationFrame(cTick);
      };
      new IntersectionObserver(function (es) { cVis = es[0].isIntersecting; if (cVis) requestAnimationFrame(cTick); }).observe(cmdb);
    }
  }

  // ── E-mail et horloges ────────────────────────
  var EMAIL = 'abdou-aziz-daback.ba@epitech.eu';
  function copyEmail() {
    var ok = function () { document.dispatchEvent(new CustomEvent('ui:hire', { detail: {} })); toast(t('Email copied ✓', 'E-mail copié ✓')); var b = $('#copy-email'); b.classList.add('copied'); setTimeout(function () { b.classList.remove('copied'); }, 1800); };
    if (navigator.clipboard) navigator.clipboard.writeText(EMAIL).then(ok, function () { toast(EMAIL); }); else toast(EMAIL);
  }
  $('#copy-email').addEventListener('click', copyEmail);
  function hhmm(tz) { return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(new Date()); }
  function tickClock() { try { $('#clock').textContent = hhmm('Europe/Paris'); $('#clock-dkr').textContent = hhmm('Africa/Dakar'); } catch (e) {} }
  tickClock(); setInterval(tickClock, 15000);

  // ═════════════ TERMINAL ═════════════
  var term = $('#term'), body = $('#term-body'), form = $('#term-form'), input = $('#term-in');
  var hist = [], hIdx = 0, booted = false;
  function esc(s) { return s.replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); }
  function print(html) { var d = document.createElement('div'); d.innerHTML = html; body.appendChild(d); body.scrollTop = body.scrollHeight; }
  function ps1(cmd) { print('<span class="ps1">abdou@rennes</span>:<span class="o-acc2">~</span>$ <span class="cmd">' + esc(cmd) + '</span>'); }
  function openTerm() {
    term.hidden = false; input.focus({ preventScroll: true });
    if (!booted) {
      booted = true;
      print('<span class="o-muted">' + t('Last login: ', 'Dernière connexion : ') + new Date().toDateString() + '</span>');
      run('whoami');
      print('<span class="o-muted">' + t('type "help" · "goto ovh" moves the camera', 'tape « help » · « goto ovh » déplace la caméra') + '</span>');
    }
  }
  function closeTerm() { term.hidden = true; }
  $('#term-open').addEventListener('click', function () { if (term.hidden) openTerm(); else closeTerm(); });
  $('#term-close').addEventListener('click', closeTerm);

  // Fenêtre déplaçable par sa barre de titre
  (function () {
    var head = $('#term-drag'), drag = null;
    head.addEventListener('pointerdown', function (e) {
      if (e.target.closest('button')) return;
      var r = term.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top }; head.setPointerCapture(e.pointerId);
    });
    head.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var x = Math.max(0, Math.min(innerWidth - 120, e.clientX - drag.dx)), y = Math.max(0, Math.min(innerHeight - 40, e.clientY - drag.dy));
      term.style.left = x + 'px'; term.style.top = y + 'px'; term.style.transform = 'none';
    });
    head.addEventListener('pointerup', function () { drag = null; });
  })();

  var PROJECTS = {
    ovhcloud: function () { return t(
      '<span class="o-acc">OVHcloud · Exchange team</span> — current role (2026–2027)\n  a CMDB: one source of truth for servers, IPs, vRacks, VMs, load balancers, domains, services\n  Temporal workflows sync the OVHcloud API, then vSphere, into Python services + PostgreSQL\n  deployed on Kubernetes via CDS · documented in ADRs for the SRE team',
      '<span class="o-acc">OVHcloud · équipe Exchange</span> — poste actuel (2026–2027)\n  une CMDB : une source de vérité pour serveurs, IP, vRack, VM, load balancers, domaines, services\n  des workflows Temporal synchronisent l\'API OVHcloud, puis vSphere, vers des services Python + PostgreSQL\n  déployée sur Kubernetes via CDS · documentée en ADR pour l\'équipe SRE'); },
    impactcv: function () { return t(
      '<span class="o-acc">ImpactCV</span> — AI career assistant (team project, 2026)\n  CV studio · job matching · real-time voice interview · resilient LLMs · GDPR',
      '<span class="o-acc">ImpactCV</span> — assistant de carrière IA (projet d\'équipe, 2026)\n  studio CV · matching d\'offres · entretien vocal temps réel · LLM résilients · RGPD'); },
    gateway: function () { return t(
      '<span class="o-acc">Gateway</span> — privacy-first LLM gateway (personal)\n  request → scan sensitive data → classify locally → apply policy → route',
      '<span class="o-acc">Gateway</span> — passerelle LLM qui protège les données (perso)\n  requête → détection des données sensibles → classement local → politique → routage'); },
    carnet: function () { return t(
      '<span class="o-acc">Carnet</span> — LLM conversations → linked Markdown notes (personal)\n  one concept per note · spaced repetition · notes injected into new prompts',
      '<span class="o-acc">Carnet</span> — conversations LLM → notes Markdown liées (perso)\n  une notion par note · révision espacée · notes réinjectées dans les prompts'); },
    qec: function () { return t(
      '<span class="o-acc">QEC decoder</span> — 3rd out of 92 teams (team FRode, Nov. 2026)\n  beam maximum-likelihood decoder for the [[18,4,4]] qLDPC code, NumPy + Numba\n  source: <a href="https://github.com/GeranLeDev/QEC_Decoder_Hakathon_2026" target="_blank" rel="noopener">github.com/GeranLeDev/QEC_Decoder_Hakathon_2026</a>',
      '<span class="o-acc">QEC decoder</span> — 3e sur 92 équipes (équipe FRode, nov. 2026)\n  décodeur par faisceau du maximum de vraisemblance pour le code qLDPC [[18,4,4]], NumPy + Numba\n  source : <a href="https://github.com/GeranLeDev/QEC_Decoder_Hakathon_2026" target="_blank" rel="noopener">github.com/GeranLeDev/QEC_Decoder_Hakathon_2026</a>'); },
    datalab: function () { return t(
      '<span class="o-acc">Hospitalisation prediction</span> — 3rd prize, national hackathon (Élysée DataLab × Epitech, Dec. 2025)\n  public data for the flu vaccination strategy · 850 students, 15 campuses\n  preprocessing pipeline + hybrid XGBoost / Random Forest\n  results: <a href="https://www.elysee.fr/emmanuel-macron/2025/12/02/hackathon-national-donnees-publiques-au-service-de-linteret-general" target="_blank" rel="noopener">elysee.fr</a>',
      '<span class="o-acc">Prédiction des hospitalisations</span> — 3e prix, hackathon national (DataLab de l\'Élysée × Epitech, déc. 2025)\n  données publiques et stratégie de vaccination contre la grippe · 850 étudiants, 15 campus\n  pipeline de prétraitement + modèle hybride XGBoost / Random Forest\n  palmarès : <a href="https://www.elysee.fr/emmanuel-macron/2025/12/02/hackathon-national-donnees-publiques-au-service-de-linteret-general" target="_blank" rel="noopener">elysee.fr</a>'); }
  };
  var COMMANDS = {
    help: function () { return t(
      'commands:\n  <span class="o-acc">whoami</span>          who I am\n  <span class="o-acc">places</span>          places in the world  ·  <span class="o-acc">goto &lt;place&gt;</span>  fly there\n  <span class="o-acc">projects</span>        list projects        ·  <span class="o-acc">cat &lt;project&gt;</span>  details\n  <span class="o-acc">origin</span>          Dakar → Rennes\n  <span class="o-acc">hobbies</span>         off-duty\n  <span class="o-acc">contact</span>         how to reach me\n  <span class="o-acc">lang</span> · <span class="o-acc">classic</span>  switch language / view\n  <span class="o-acc">clear</span>           clear the screen\n  <span class="o-muted">…and a few hidden ones.</span>',
      'commandes :\n  <span class="o-acc">whoami</span>          qui je suis\n  <span class="o-acc">places</span>          les lieux du monde   ·  <span class="o-acc">goto &lt;lieu&gt;</span>  y aller\n  <span class="o-acc">projects</span>        liste des projets    ·  <span class="o-acc">cat &lt;projet&gt;</span>  détails\n  <span class="o-acc">origin</span>          Dakar → Rennes\n  <span class="o-acc">hobbies</span>         hors service\n  <span class="o-acc">contact</span>         me joindre\n  <span class="o-acc">lang</span> · <span class="o-acc">classic</span>  changer de langue / de vue\n  <span class="o-acc">clear</span>           effacer l\'écran\n  <span class="o-muted">…et quelques commandes cachées.</span>'); },
    whoami: function () { return t(
      '<span class="o-acc">Abdou Aziz Daback Ba</span>\nSoftware Engineer · Backend &amp; Infrastructure\nApprentice at OVHcloud (Exchange team) · MSc at Epitech Rennes, graduating Sept. 2027\n<span class="o-warn">→ open to a full-time role from September 2027</span>',
      '<span class="o-acc">Abdou Aziz Daback Ba</span>\nSoftware Engineer · Backend &amp; Infrastructure\nAlternant chez OVHcloud (équipe Exchange) · MSc à Epitech Rennes, diplômé en sept. 2027\n<span class="o-warn">→ disponible en CDI dès septembre 2027</span>'); },
    places: function () { return ORDER.map(function (p, i) { return '  <span class="o-acc2">' + (i + 1) + '</span> ' + p; }).join('\n') + '\n<span class="o-muted">' + t('try: goto ovh', 'essaie : goto ovh') + '</span>'; },
    goto: function (a) {
      var id = ALIAS[(a[0] || '').toLowerCase()] || ORDER[(+a[0] || 0) - 1];
      if (!id) return '<span class="o-err">goto: ' + t('unknown place', 'lieu inconnu') + '</span> <span class="o-muted">(places)</span>';
      setTimeout(function () { open(id); }, 250);
      return t('flying to ', 'en route vers ') + '<span class="o-acc">' + id + '</span>…';
    },
    projects: function () { return Object.keys(PROJECTS).map(function (k) { return '  <span class="o-acc2">' + k + '</span>'; }).join('\n') + '\n<span class="o-muted">' + t('try: cat impactcv', 'essaie : cat impactcv') + '</span>'; },
    origin: function () { return t(
      '<span class="o-acc">Dakar</span> (SN) ─────── ≈ 4,000 km north ───────▶ <span class="o-acc">Rennes</span> (FR)\n  2022  first real code at the École Supérieure Polytechnique\n  2024  moved to France for the MSc at Epitech Rennes\n  now   building infrastructure at OVHcloud\n<span class="o-muted">Dakar ' + hhmm('Africa/Dakar') + ' · Rennes ' + hhmm('Europe/Paris') + '</span>',
      '<span class="o-acc">Dakar</span> (SN) ─────── ≈ 4 000 km au nord ───────▶ <span class="o-acc">Rennes</span> (FR)\n  2022  premier vrai code à l\'École Supérieure Polytechnique\n  2024  arrivée en France pour le MSc d\'Epitech Rennes\n  now   je construis de l\'infrastructure chez OVHcloud\n<span class="o-muted">Dakar ' + hhmm('Africa/Dakar') + ' · Rennes ' + hhmm('Europe/Paris') + '</span>'); },
    hobbies: function () { return t('discipline  gym · running · football\nunwind      anime · manga · video games', 'discipline   muscu · course · foot\ndécompresser anime · manga · jeux vidéo'); },
    contact: function () { return 'email     <a href="mailto:' + EMAIL + '">' + EMAIL + '</a>\nlinkedin  <a href="https://linkedin.com/in/abdou-aziz-dabackba" target="_blank" rel="noopener">linkedin.com/in/abdou-aziz-dabackba</a>\ngithub    <a href="https://github.com/Aking221" target="_blank" rel="noopener">github.com/Aking221</a>'; },
    lang: function () { toggleLang(); return t('language → English', 'langue → français'); },
    classic: function () { setClassic(!isClassic()); return t('view switched', 'vue changée'); },
    pwd: function () { return '/home/abdou'; },
    date: function () { return new Date().toString(); },
    echo: function (a) { return esc(a.join(' ')); },
    neofetch: function () { return '<span class="o-acc">   ⬡⬡⬡   </span>  <span class="o-acc">abdou</span>@<span class="o-acc">rennes</span>\n<span class="o-acc">  ⬡ ◉ ⬡  </span>  role    Backend &amp; Infra\n<span class="o-acc">   ⬡⬡⬡   </span>  team    OVHcloud · Exchange\n            origin  Dakar → Rennes\n            podiums Élysée 3rd · QEC 3rd/92'; },
    sudo: function (a) {
      if (a[0] === 'hire-me' || a[0] === 'hire') {
        document.dispatchEvent(new CustomEvent('ui:hire', { detail: {} }));
        setTimeout(function () { closeTerm(); open('contact'); }, 1500);
        return t('[sudo] password for recruiter: ********\n<span class="o-acc">✓ permission granted.</span> Flying to contact…', '[sudo] mot de passe de recruteur : ********\n<span class="o-acc">✓ accès accordé.</span> Direction contact…');
      }
      return '<span class="o-err">' + t('nice try. this incident will be reported.', 'bien tenté. cet incident sera signalé.') + '</span>';
    },
    rm: function () { return '<span class="o-err">' + t('rm: permission denied. production is sacred.', 'rm : permission refusée. la prod, c\'est sacré.') + '</span>'; },
    exit: function () { closeTerm(); return null; },
    clear: function () { body.innerHTML = ''; return null; }
  };
  COMMANDS.ls = COMMANDS.projects;
  COMMANDS.cd = COMMANDS.goto;
  COMMANDS.cat = function (a) {
    var k = (a[0] || '').toLowerCase().replace(/[^a-z]/g, '');
    if (PROJECTS[k]) return PROJECTS[k]();
    return '<span class="o-err">cat: ' + esc(a[0] || '') + ': ' + t('no such project', 'projet introuvable') + '</span> <span class="o-muted">(projects)</span>';
  };
  function run(raw) {
    var line = raw.trim(); ps1(line); if (!line) return;
    hist.push(line); hIdx = hist.length;
    document.dispatchEvent(new CustomEvent('ui:cmd', { detail: { line: line } }));
    var parts = line.split(/\s+/), fn = COMMANDS[parts[0].toLowerCase()];
    if (fn) { var out = fn(parts.slice(1)); if (out) print(out); }
    else print('<span class="o-err">' + esc(parts[0]) + ': ' + t('command not found', 'commande introuvable') + '</span> <span class="o-muted">(help)</span>');
  }
  form.addEventListener('submit', function (e) { e.preventDefault(); run(input.value); input.value = ''; });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closeTerm(); return; }
    if (e.key === 'ArrowUp') { if (hIdx > 0) input.value = hist[--hIdx]; e.preventDefault(); }
    else if (e.key === 'ArrowDown') { hIdx = Math.min(hIdx + 1, hist.length); input.value = hist[hIdx] || ''; e.preventDefault(); }
    else if (e.key === 'Tab') {
      e.preventDefault();
      var v = input.value, all = Object.keys(COMMANDS).concat(Object.keys(PROJECTS).map(function (k) { return 'cat ' + k; }), ORDER.map(function (k) { return 'goto ' + k; }));
      var m = all.filter(function (c) { return c.indexOf(v) === 0; });
      if (m.length === 1) input.value = m[0] + ' ';
      else if (m.length > 1) { ps1(v); print('<span class="o-muted">' + m.join('  ') + '</span>'); }
    }
  });
  $$('#term-chips button').forEach(function (b) { b.addEventListener('click', function () { run(b.textContent); input.focus({ preventScroll: true }); }); });
  term.addEventListener('click', function (e) { if (!e.target.closest('a,button') && !getSelection().toString()) input.focus({ preventScroll: true }); });
})();
