(function () {
  'use strict';
  var root = document.documentElement;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var lang = function () { return root.dataset.lang; };
  var t = function (en, fr) { return lang() === 'fr' ? fr : en; };

  // ── Toast ─────────────────────────────────────
  var toastEl = $('#toast'), toastTimer;
  function toast(msg) {
    toastEl.textContent = msg; toastEl.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 1900);
  }

  // ── Thème et langue ───────────────────────────
  function setTheme(v) { root.dataset.theme = v; localStorage.setItem('theme', v); }
  function setLang(v) { root.dataset.lang = v; root.lang = v; localStorage.setItem('lang', v); startTyped(); palettePlaceholder(); }
  function toggleTheme() { setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark'); }
  function toggleLang() { setLang(lang() === 'en' ? 'fr' : 'en'); }
  $('#theme-toggle').addEventListener('click', toggleTheme);
  $('#lang-toggle').addEventListener('click', toggleLang);

  // ── Navigation, progression, section active ───
  var nav = $('#nav'), bar = $('#progress');
  function onScroll() {
    nav.classList.toggle('scrolled', scrollY > 12);
    var max = document.documentElement.scrollHeight - innerHeight;
    bar.style.transform = 'scaleX(' + (max > 0 ? scrollY / max : 0) + ')';
  }
  onScroll(); addEventListener('scroll', onScroll, { passive: true });
  var links = $$('.nav nav a'), targets = links.map(function (a) { return $(a.getAttribute('href')); });
  var spy = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (e.isIntersecting) links.forEach(function (a, i) { a.classList.toggle('active', targets[i] === e.target); });
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  targets.forEach(function (s) { if (s) spy.observe(s); });

  // ── Apparitions et compteurs ──────────────────
  function countUp(el) {
    var end = +el.dataset.count, start = performance.now(), dur = 1400;
    if (reduce) { el.textContent = end; return; }
    (function step(now) {
      var k = Math.min((now - start) / dur, 1), e = 1 - Math.pow(1 - k, 4);
      el.textContent = Math.round(end * e);
      if (k < 1) requestAnimationFrame(step);
    })(start);
  }
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      $$('[data-count]', e.target).forEach(countUp);
      io.unobserve(e.target);
    });
  }, { threshold: 0.12 });
  $$('.reveal').forEach(function (el) { io.observe(el); });

  // ── Nom qui se décode ─────────────────────────
  var GLYPHS = '!<>-_\\/[]{}=+*^?#01ABCDEFabcdef';
  function scramble(el, delay) {
    var final = el.dataset.text;
    if (reduce) { el.textContent = final; return; }
    var frame = 0, queue = final.split('').map(function (c, i) { return { c: c, start: Math.floor(Math.random() * 14) + i * 2, end: 18 + i * 3 + Math.floor(Math.random() * 10) }; });
    setTimeout(function tick() {
      var out = '', done = 0;
      queue.forEach(function (q) {
        if (frame >= q.end || q.c === ' ') { done++; out += q.c === ' ' ? ' ' : q.c; }
        else if (frame >= q.start) out += '<span class="ch">' + GLYPHS[Math.floor(Math.random() * GLYPHS.length)] + '</span>';
        else out += '<span class="ch" style="opacity:.25">' + GLYPHS[Math.floor(Math.random() * GLYPHS.length)] + '</span>';
      });
      el.innerHTML = out;
      frame++;
      if (done < queue.length) requestAnimationFrame(function () { setTimeout(tick, 16); });
      else el.textContent = final;
    }, delay);
  }
  $$('.scramble').forEach(function (el, i) { scramble(el, 150 + i * 220); });

  // ── Rôle tapé au clavier ──────────────────────
  var typedEl = $('#typed'), typedTimer;
  function startTyped() {
    clearTimeout(typedTimer);
    var words = (typedEl.dataset[lang()] || '').split('|');
    if (reduce || !words.length) { typedEl.textContent = words[0] || ''; return; }
    var wi = 0, ci = 0, del = false;
    (function step() {
      var w = words[wi];
      ci += del ? -1 : 1;
      typedEl.textContent = w.slice(0, ci);
      var wait = del ? 28 : 55;
      if (!del && ci === w.length) { del = true; wait = 1700; }
      else if (del && ci === 0) { del = false; wi = (wi + 1) % words.length; wait = 300; }
      typedTimer = setTimeout(step, wait);
    })();
  }
  startTyped();

  // ── Inclinaison 3D, halo, boutons magnétiques ─
  if (finePointer && !reduce) {
    $$('.tilt').forEach(function (el) {
      el.addEventListener('pointermove', function (e) {
        var r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        el.style.setProperty('--mx', x * 100 + '%'); el.style.setProperty('--my', y * 100 + '%');
        if (el.classList.contains('id-card')) el.style.transform = 'perspective(900px) rotateX(' + (0.5 - y) * 10 + 'deg) rotateY(' + (x - 0.5) * 12 + 'deg)';
        else { el.style.setProperty('--rx', (0.5 - y) * 6 + 'deg'); el.style.setProperty('--ry', (x - 0.5) * 8 + 'deg'); }
      });
      el.addEventListener('pointerleave', function () {
        el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg');
        if (el.classList.contains('id-card')) el.style.transform = '';
      });
    });
    $$('.magnetic').forEach(function (b) {
      b.addEventListener('pointermove', function (e) {
        var r = b.getBoundingClientRect();
        b.style.transform = 'translate(' + (e.clientX - r.left - r.width / 2) * 0.22 + 'px,' + (e.clientY - r.top - r.height / 2) * 0.32 + 'px)';
      });
      b.addEventListener('pointerleave', function () { b.style.transform = ''; });
    });
    var glow = $('#cursor-glow'), gx = 0, gy = 0, cx = 0, cy = 0, gRun = false;
    addEventListener('pointermove', function (e) {
      gx = e.clientX; gy = e.clientY; glow.classList.add('on');
      if (!gRun) { gRun = true; requestAnimationFrame(follow); }
    }, { passive: true });
    function follow() {
      cx += (gx - cx) * 0.12; cy += (gy - cy) * 0.12;
      glow.style.transform = 'translate(' + cx + 'px,' + cy + 'px)';
      if (Math.abs(gx - cx) + Math.abs(gy - cy) > 0.5) requestAnimationFrame(follow); else gRun = false;
    }
  }

  // ── Un projet survolé allume ses outils ───────
  var stackItems = $$('#stack .stack li');
  $$('[data-tech]').forEach(function (card) {
    var techs = card.dataset.tech.toLowerCase().split(' ');
    card.addEventListener('pointerenter', function () {
      stackItems.forEach(function (li) { li.classList.toggle('lit', techs.indexOf(li.textContent.trim().toLowerCase()) !== -1); });
    });
    card.addEventListener('pointerleave', function () { stackItems.forEach(function (li) { li.classList.remove('lit'); }); });
  });

  // ── Paquets sur l'architecture d'ImpactCV ─────
  var arch = $('#arch');
  if (arch && !reduce) {
    var g = $('#packets'), paths = $$('.edges path', arch), NS = 'http://www.w3.org/2000/svg';
    var routes = [['e1', 'e3', 'e5', 'e7'], ['e1', 'e3', 'e4', 'e8'], ['e2'], ['e1', 'e3', 'e6'], ['e1', 'e3', 'e5', 'e7']];
    var nodeAt = { e1: 'api', e2: 'voice', e3: 'agents', e4: 'llm', e5: 'jobs', e6: 'pdf', e7: 'db', e8: 'db' };
    var live = [], archVisible = false;
    new IntersectionObserver(function (es) { archVisible = es[0].isIntersecting; if (archVisible) tickArch(); }).observe(arch);
    function spawn() {
      var route = routes[Math.floor(Math.random() * routes.length)];
      var c = document.createElementNS(NS, 'circle'); c.setAttribute('r', '3.5');
      if (Math.random() < 0.35) c.setAttribute('class', 'alt');
      g.appendChild(c);
      live.push({ el: c, route: route, seg: 0, t: 0 });
    }
    var lastSpawn = 0;
    function tickArch(now) {
      if (!archVisible) return;
      now = now || performance.now();
      if (now - lastSpawn > 520 && live.length < 9) { spawn(); lastSpawn = now; }
      for (var i = live.length - 1; i >= 0; i--) {
        var p = live[i], path = arch.getElementById ? arch.getElementById(p.route[p.seg]) : $('#' + p.route[p.seg]);
        var len = path.getTotalLength();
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
    }
  }


  // ═════════════ GRAPHE CMDB (OVHcloud) ═════════════
  var cmdb = $('#cmdb');
  if (cmdb) {
    var cEdges = $$('.c-edges line', cmdb), cNodes = $$('.c-nodes g', cmdb), cWrapE = $('.c-edges', cmdb), cWrapN = $('.c-nodes', cmdb);
    // Ce qui dépend d'une ressource : on remonte les liens vers le service.
    var adj = {};
    cEdges.forEach(function (l) { (adj[l.dataset.b] = adj[l.dataset.b] || []).push(l.dataset.a); });
    function upstream(id, seen) { seen = seen || {}; seen[id] = 1; (adj[id] || []).forEach(function (u) { if (!seen[u]) upstream(u, seen); }); return seen; }
    function focus(id) {
      var set = upstream(id);
      cWrapE.classList.add('dim'); cWrapN.classList.add('dim');
      cEdges.forEach(function (l) { l.classList.toggle('on', !!(set[l.dataset.a] && set[l.dataset.b])); });
      cNodes.forEach(function (g) { g.classList.toggle('on', !!set[g.dataset.id]); });
    }
    function blur() { cWrapE.classList.remove('dim'); cWrapN.classList.remove('dim'); cEdges.forEach(function (l) { l.classList.remove('on'); }); cNodes.forEach(function (g) { g.classList.remove('on'); }); }
    cNodes.forEach(function (g) {
      g.addEventListener('pointerenter', function () { focus(g.dataset.id); });
      g.addEventListener('pointerleave', blur);
      g.addEventListener('click', function () { focus(g.dataset.id); });
    });
    // Synchronisation : des paquets remontent des ressources vers le service.
    if (!reduce) {
      var cg = $('#cmdb-packets'), cLive = [], cVis = false, cLast = 0, NSc = 'http://www.w3.org/2000/svg';
      new IntersectionObserver(function (es) { cVis = es[0].isIntersecting; if (cVis) requestAnimationFrame(cTick); }).observe(cmdb);
      function cTick(now) {
        if (!cVis) return;
        if (now - cLast > 380 && cLive.length < 8) {
          cLast = now;
          var l = cEdges[Math.floor(Math.random() * cEdges.length)], c = document.createElementNS(NSc, 'circle');
          c.setAttribute('r', '3'); cg.appendChild(c);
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
      }
    }
  }

  // ── Copier l'e-mail ───────────────────────────
  var EMAIL = 'abdou-aziz-daback.ba@epitech.eu';
  function copyEmail() {
    var ok = function () { toast(t('Email copied ✓', 'E-mail copié ✓')); var b = $('#copy-email'); b.classList.add('copied'); setTimeout(function () { b.classList.remove('copied'); }, 1800); };
    if (navigator.clipboard) navigator.clipboard.writeText(EMAIL).then(ok, function () { toast(EMAIL); }); else toast(EMAIL);
  }
  $('#copy-email').addEventListener('click', copyEmail);

  // ── Horloge de Rennes et latence ──────────────
  var clock = $('#clock'), lat = $('#latency');
  function tickClock() {
    try { clock.textContent = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Europe/Paris' }).format(new Date()); } catch (e) {}
  }
  tickClock(); setInterval(tickClock, 1000);
  setInterval(function () { lat.textContent = 9 + Math.floor(Math.random() * 8); }, 2400);

  // ═════════════ TERMINAL ═════════════
  var body = $('#term-body'), form = $('#term-form'), input = $('#term-in');
  var history = [], hIdx = 0;
  function esc(s) { return s.replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); }
  function print(html) { var d = document.createElement('div'); d.innerHTML = html; body.appendChild(d); body.scrollTop = body.scrollHeight; }
  function ps1(cmd) { print('<span class="ps1">abdou@rennes</span>:<span class="o-acc2">~</span>$ <span class="cmd">' + esc(cmd) + '</span>'); }

  var PROJECTS = {
    impactcv: function () { return t(
      '<span class="o-acc">ImpactCV</span> — AI career assistant (team project, 2026)\n  CV studio · job matching · real-time voice interview · resilient LLMs · GDPR\n  <span class="o-muted">55 PRs merged · 163 commits · 765 automated tests</span>\n  stack: FastAPI, PostgreSQL, Celery, Redis, Next.js, TypeScript, WebRTC, Ollama',
      '<span class="o-acc">ImpactCV</span> — assistant de carrière IA (projet d\'équipe, 2026)\n  studio CV · matching d\'offres · entretien vocal temps réel · LLM résilients · RGPD\n  <span class="o-muted">55 PR fusionnées · 163 commits · 765 tests automatisés</span>\n  stack : FastAPI, PostgreSQL, Celery, Redis, Next.js, TypeScript, WebRTC, Ollama'); },
    gateway: function () { return t(
      '<span class="o-acc">Gateway</span> — privacy-first LLM gateway (personal)\n  request → scan sensitive data → classify locally → apply policy → route\n  OpenAI + Anthropic compatible · streaming relayed chunk by chunk · logs metadata, never content',
      '<span class="o-acc">Gateway</span> — passerelle LLM qui protège les données (perso)\n  requête → détection des données sensibles → classement local → politique → routage\n  compatible OpenAI et Anthropic · streaming relayé morceau par morceau · journal sans contenu'); },
    carnet: function () { return t(
      '<span class="o-acc">Carnet</span> — LLM conversations → linked Markdown notes (personal)\n  one concept per note · spaced repetition · notes injected into new prompts',
      '<span class="o-acc">Carnet</span> — conversations LLM → notes Markdown liées (perso)\n  une notion par note · révision espacée · notes réinjectées dans les prompts'); },
    qec: function () { return t(
      '<span class="o-acc">QEC decoder</span> — 🥉 3rd out of 92 teams (team FRode, Nov. 2026)\n  beam maximum-likelihood decoder for the [[18,4,4]] qLDPC code, NumPy + Numba\n  deterministic on macOS arm64 and Linux x86_64 · logical error rate 0.0345\n  source: <a href="https://github.com/GeranLeDev/QEC_Decoder_Hakathon_2026" target="_blank" rel="noopener">github.com/GeranLeDev/QEC_Decoder_Hakathon_2026</a>',
      '<span class="o-acc">QEC decoder</span> — 🥉 3e sur 92 équipes (équipe FRode, nov. 2026)\n  décodeur par faisceau du maximum de vraisemblance pour le code qLDPC [[18,4,4]], NumPy + Numba\n  déterministe sur macOS arm64 et Linux x86_64 · taux d\'erreur logique 0,0345\n  source : <a href="https://github.com/GeranLeDev/QEC_Decoder_Hakathon_2026" target="_blank" rel="noopener">github.com/GeranLeDev/QEC_Decoder_Hakathon_2026</a>'); },
    datalab: function () { return t(
      '<span class="o-acc">Hospitalisation prediction</span> — 🏆 winner, DataLab hackathon (Élysée, Nov. 2025)\n  preprocessing pipeline + hybrid XGBoost / Random Forest · best of 100+ teams',
      '<span class="o-acc">Prédiction des hospitalisations</span> — 🏆 lauréat, hackathon DataLab (Élysée, nov. 2025)\n  pipeline de prétraitement + modèle hybride XGBoost / Random Forest · meilleur sur 100+ équipes'); },
    crashlearn: function () { return t(
      '<span class="o-acc">Crash &amp; Learn</span> — reinforcement learning for autonomous racing (Epitech)\n  F1TENTH simulator · per-driver features and rewards · ONNX export · contracts checked in CI',
      '<span class="o-acc">Crash &amp; Learn</span> — apprentissage par renforcement, course autonome (Epitech)\n  simulateur F1TENTH · features et récompenses par pilote · export ONNX · contrats vérifiés en CI'); },
    timemanager: function () { return t(
      '<span class="o-acc">Time Manager</span> — work-time tracking (Epitech)\n  Next.js + Spring Boot + Nginx · JWT · employee and manager dashboards',
      '<span class="o-acc">Time Manager</span> — suivi du temps de travail (Epitech)\n  Next.js + Spring Boot + Nginx · JWT · tableaux de bord employé et manager'); }
  };

  var COMMANDS = {
    help: function () { return t(
      'available commands:\n  <span class="o-acc">whoami</span>        who I am\n  <span class="o-acc">projects</span>      list projects   ·  <span class="o-acc">cat &lt;project&gt;</span>  details\n  <span class="o-acc">experience</span>    where I worked\n  <span class="o-acc">stack</span>         tools I use\n  <span class="o-acc">contact</span>       how to reach me\n  <span class="o-acc">theme</span> · <span class="o-acc">lang</span>  switch theme / language\n  <span class="o-acc">clear</span>         clear the screen\n  <span class="o-muted">…and a few hidden ones.</span>',
      'commandes disponibles :\n  <span class="o-acc">whoami</span>        qui je suis\n  <span class="o-acc">projects</span>      liste des projets  ·  <span class="o-acc">cat &lt;projet&gt;</span>  détails\n  <span class="o-acc">experience</span>    où j\'ai travaillé\n  <span class="o-acc">stack</span>         mes outils\n  <span class="o-acc">contact</span>       me joindre\n  <span class="o-acc">theme</span> · <span class="o-acc">lang</span>  changer de thème / de langue\n  <span class="o-acc">clear</span>         effacer l\'écran\n  <span class="o-muted">…et quelques commandes cachées.</span>'); },
    whoami: function () { return t(
      '<span class="o-acc">Abdou Aziz Daback Ba</span>\nSoftware Engineer · Backend &amp; Infrastructure\nApprentice at OVHcloud (Exchange team) · MSc at Epitech Rennes, graduating Sept. 2027\n<span class="o-warn">→ open to a full-time role from September 2027</span>',
      '<span class="o-acc">Abdou Aziz Daback Ba</span>\nSoftware Engineer · Backend &amp; Infrastructure\nAlternant chez OVHcloud (équipe Exchange) · MSc à Epitech Rennes, diplômé en sept. 2027\n<span class="o-warn">→ disponible en CDI dès septembre 2027</span>'); },
    projects: function () { return t('projects/', 'projets/') + '\n' + Object.keys(PROJECTS).map(function (k) { return '  <span class="o-acc2">' + k + '</span>'; }).join('\n') + '\n<span class="o-muted">' + t('try: cat impactcv', 'essaie : cat impactcv') + '</span>'; },
    ls: function () { return COMMANDS.projects(); },
    experience: function () { return t(
      '<span class="o-warn">a7f3c21</span> (HEAD) 2026–27  Software Engineer @ OVHcloud — CMDB, Python, PostgreSQL, Temporal, K8s, CDS\n<span class="o-warn">5e19b0d</span>         2025     🏆 DataLab hackathon winner (Élysée)\n<span class="o-warn">c42e8fa</span>         2025     Full-stack Developer @ Etayage — Nest.js, Flutter, Docker\n<span class="o-warn">9b0a113</span>         2024–27  MSc @ Epitech Rennes\n<span class="o-warn">71d2ce4</span>         2024     Full-stack Developer @ CSE\n<span class="o-warn">3fa90e7</span>         2023     Intern @ KTY Consulting\n<span class="o-warn">0000001</span>         2022–24  DST @ École Supérieure Polytechnique — initial commit',
      '<span class="o-warn">a7f3c21</span> (HEAD) 2026–27  Software Engineer chez OVHcloud — CMDB, Python, PostgreSQL, Temporal, K8s, CDS\n<span class="o-warn">5e19b0d</span>         2025     🏆 lauréat du hackathon DataLab (Élysée)\n<span class="o-warn">c42e8fa</span>         2025     Développeur fullstack chez Etayage — Nest.js, Flutter, Docker\n<span class="o-warn">9b0a113</span>         2024–27  MSc à Epitech Rennes\n<span class="o-warn">71d2ce4</span>         2024     Développeur fullstack chez CSE\n<span class="o-warn">3fa90e7</span>         2023     Stagiaire chez KTY Consulting\n<span class="o-warn">0000001</span>         2022–24  DST à l\'École Supérieure Polytechnique — initial commit'); },
    stack: function () { return 'backend/   Python · FastAPI · Quart · Nest.js · Express · Java · PHP\ninfra/     Docker · Kubernetes · Temporal · Celery · CDS · GitHub Actions · vSphere\ndata/      PostgreSQL · MySQL · MongoDB · Redis\nai-ml/     Ollama · LoRA · PyTorch · ONNX · scikit-learn · XGBoost · Numba\nfrontend/  React · Next.js · TypeScript · Flutter'; },
    contact: function () { return 'email     <a href="mailto:' + EMAIL + '">' + EMAIL + '</a>\nlinkedin  <a href="https://linkedin.com/in/abdou-aziz-dabackba" target="_blank" rel="noopener">linkedin.com/in/abdou-aziz-dabackba</a>\ngithub    <a href="https://github.com/Aking221" target="_blank" rel="noopener">github.com/Aking221</a>'; },
    theme: function () { toggleTheme(); return t('theme → ', 'thème → ') + root.dataset.theme; },
    lang: function () { toggleLang(); return t('language → English', 'langue → français'); },
    date: function () { return new Date().toString(); },
    pwd: function () { return '/home/abdou'; },
    echo: function (args) { return esc(args.join(' ')); },
    uptime: function () { var y = new Date().getFullYear() - 2022; return t('up ' + y + ' years, coding since 2022, load average: 0.42 0.37 0.31', 'en service depuis ' + y + ' ans, code depuis 2022, charge moyenne : 0,42 0,37 0,31'); },
    neofetch: function () { return '<span class="o-acc">       ▄▄▄       </span>  <span class="o-acc">abdou</span>@<span class="o-acc">rennes</span>\n<span class="o-acc">     ▄█████▄     </span>  ─────────────\n<span class="o-acc">    ███▀ ▀███    </span>  OS: Software Engineer 2027\n<span class="o-acc">    ███▄ ▄███    </span>  Host: OVHcloud · Epitech Rennes\n<span class="o-acc">     ▀█████▀     </span>  Shell: python · postgres · temporal\n<span class="o-acc">       ▀▀▀       </span>  Uptime: since 2022\n                   Awards: 🏆 DataLab · 🥉 QEC 3/92'; },
    sudo: function (args) {
      if (args[0] === 'hire-me' || args[0] === 'hire') {
        setTimeout(function () { location.hash = '#contact'; }, 1800);
        return t('[sudo] password for recruiter: ********\n<span class="o-acc">✓ permission granted.</span> Opening the contact section…\n<span class="o-muted">(available from September 2027)</span>',
                 '[sudo] mot de passe de recruteur : ********\n<span class="o-acc">✓ accès accordé.</span> Ouverture de la section contact…\n<span class="o-muted">(disponible dès septembre 2027)</span>');
      }
      return '<span class="o-err">' + t('nice try. this incident will be reported.', 'bien tenté. cet incident sera signalé.') + '</span>';
    },
    rm: function () { return '<span class="o-err">' + t('rm: permission denied. production is sacred.', 'rm : permission refusée. la prod, c\'est sacré.') + '</span>'; },
    exit: function () { return t('there is no escape. try "contact" instead.', 'impossible de partir. essaie plutôt « contact ».'); },
    clear: function () { body.innerHTML = ''; return null; }
  };
  COMMANDS.cat = function (args) {
    var k = (args[0] || '').toLowerCase().replace(/[^a-z]/g, '');
    if (PROJECTS[k]) return PROJECTS[k]();
    return '<span class="o-err">cat: ' + esc(args[0] || '') + ': ' + t('no such project', 'projet introuvable') + '</span> <span class="o-muted">(' + t('see', 'voir') + ' projects)</span>';
  };

  function run(raw) {
    var line = raw.trim();
    ps1(line);
    if (!line) return;
    history.push(line); hIdx = history.length;
    var parts = line.split(/\s+/), cmd = parts[0].toLowerCase(), fn = COMMANDS[cmd];
    if (fn) { var out = fn(parts.slice(1)); if (out) print(out); }
    else print('<span class="o-err">' + esc(cmd) + ': ' + t('command not found', 'commande introuvable') + '</span> <span class="o-muted">(' + t('type', 'tape') + ' help)</span>');
  }
  form.addEventListener('submit', function (e) { e.preventDefault(); run(input.value); input.value = ''; });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowUp') { if (hIdx > 0) input.value = history[--hIdx]; e.preventDefault(); }
    else if (e.key === 'ArrowDown') { hIdx = Math.min(hIdx + 1, history.length); input.value = history[hIdx] || ''; e.preventDefault(); }
    else if (e.key === 'Tab') {
      e.preventDefault();
      var v = input.value, all = Object.keys(COMMANDS).concat(Object.keys(PROJECTS).map(function (k) { return 'cat ' + k; }));
      var m = all.filter(function (c) { return c.indexOf(v) === 0; });
      if (m.length === 1) input.value = m[0] + ' ';
      else if (m.length > 1) { ps1(v); print('<span class="o-muted">' + m.join('  ') + '</span>'); }
    }
  });
  $$('#term-chips button').forEach(function (b) { b.addEventListener('click', function () { run(b.textContent); input.focus({ preventScroll: true }); }); });
  $('#term').addEventListener('click', function (e) { if (!e.target.closest('a,button') && !getSelection().toString()) input.focus({ preventScroll: true }); });

  // Mot d'accueil tapé quand le terminal apparaît.
  var booted = false;
  new IntersectionObserver(function (es) {
    if (!es[0].isIntersecting || booted) return;
    booted = true;
    print('<span class="o-muted">' + t('Last login: ', 'Dernière connexion : ') + new Date().toDateString() + ' ' + t('on', 'sur') + ' ttys001</span>');
    var cmd = 'whoami', i = 0;
    if (reduce) { run(cmd); print('<span class="o-muted">' + t('type "help" to see what I can do.', 'tape « help » pour voir ce que je sais faire.') + '</span>'); return; }
    var line = document.createElement('div'); body.appendChild(line);
    (function type() {
      line.innerHTML = '<span class="ps1">abdou@rennes</span>:<span class="o-acc2">~</span>$ <span class="cmd">' + cmd.slice(0, i) + '</span>';
      if (i++ < cmd.length) setTimeout(type, 90);
      else setTimeout(function () { line.remove(); run(cmd); print('<span class="o-muted">' + t('type "help" to see what I can do.', 'tape « help » pour voir ce que je sais faire.') + '</span>'); }, 300);
    })();
  }, { threshold: 0.4 }).observe($('#term'));

  // ═════════════ PALETTE DE COMMANDES ═════════════
  var pal = $('#palette'), palIn = $('#palette-in'), palList = $('#palette-list'), sel = 0, shown = [], lastFocus;
  function go(id) { return function () { var el = $(id); if (el) el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }); }; }
  function open(url) { return function () { window.open(url, '_blank', 'noopener'); }; }
  var ACTIONS = [
    { i: '01', en: 'Go to projects', fr: 'Aller aux projets', run: go('#work') },
    { i: '02', en: 'Go to journey', fr: 'Aller au parcours', run: go('#experience') },
    { i: '03', en: 'Go to stack', fr: 'Aller aux outils', run: go('#stack') },
    { i: '>_', en: 'Open the terminal', fr: 'Ouvrir le terminal', run: function () { go('#terminal')(); setTimeout(function () { input.focus({ preventScroll: true }); }, 500); } },
    { i: '@', en: 'Copy my email', fr: 'Copier mon e-mail', run: copyEmail },
    { i: '✉', en: 'Send me an email', fr: "M'envoyer un e-mail", run: function () { location.href = 'mailto:' + EMAIL; } },
    { i: 'in', en: 'Open LinkedIn', fr: 'Ouvrir LinkedIn', run: open('https://linkedin.com/in/abdou-aziz-dabackba') },
    { i: 'gh', en: 'Open GitHub', fr: 'Ouvrir GitHub', run: open('https://github.com/Aking221') },
    { i: '◐', en: 'Toggle dark / light', fr: 'Basculer sombre / clair', run: toggleTheme },
    { i: 'fr', en: 'Passer en français', fr: 'Switch to English', run: toggleLang },
    { i: '↑', en: 'Back to top', fr: 'Revenir en haut', run: go('#top') }
  ];
  function palettePlaceholder() { palIn.placeholder = t('Type a command or search…', 'Tape une commande ou cherche…'); }
  palettePlaceholder();
  function renderPal() {
    var q = palIn.value.toLowerCase().trim();
    shown = ACTIONS.filter(function (a) { return !q || (a.en + ' ' + a.fr).toLowerCase().indexOf(q) !== -1; });
    sel = Math.min(sel, Math.max(shown.length - 1, 0));
    palList.innerHTML = shown.length ? shown.map(function (a, i) {
      return '<li role="option" data-i="' + i + '" aria-selected="' + (i === sel) + '"><span class="pi">' + a.i + '</span>' + a[lang()] + (i === sel ? '<span class="ph">↵</span>' : '') + '</li>';
    }).join('') : '<li class="empty">' + t('No results', 'Aucun résultat') + '</li>';
  }
  function openPal() { lastFocus = document.activeElement; pal.hidden = false; palIn.value = ''; sel = 0; renderPal(); palIn.focus(); }
  function closePal() { pal.hidden = true; if (lastFocus) lastFocus.focus({ preventScroll: true }); }
  function exec(i) { var a = shown[i]; if (!a) return; closePal(); a.run(); }
  $('#palette-open').addEventListener('click', openPal);
  palIn.addEventListener('input', function () { sel = 0; renderPal(); });
  palList.addEventListener('click', function (e) { var li = e.target.closest('li[data-i]'); if (li) exec(+li.dataset.i); });
  palList.addEventListener('mousemove', function (e) { var li = e.target.closest('li[data-i]'); if (li && +li.dataset.i !== sel) { sel = +li.dataset.i; renderPal(); } });
  pal.addEventListener('click', function (e) { if (e.target.hasAttribute('data-close')) closePal(); });
  addEventListener('keydown', function (e) {
    var k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'k') { e.preventDefault(); pal.hidden ? openPal() : closePal(); return; }
    if (pal.hidden) {
      if (k === '/' && !/input|textarea/i.test(document.activeElement.tagName)) { e.preventDefault(); openPal(); }
      return;
    }
    if (k === 'escape') closePal();
    else if (k === 'arrowdown') { e.preventDefault(); sel = (sel + 1) % Math.max(shown.length, 1); renderPal(); }
    else if (k === 'arrowup') { e.preventDefault(); sel = (sel - 1 + shown.length) % Math.max(shown.length, 1); renderPal(); }
    else if (k === 'enter') { e.preventDefault(); exec(sel); }
    else if (k === 'tab') e.preventDefault();
  });
  if (/mac/i.test(navigator.platform || '')) {} else { $('#palette-open .mono').textContent = 'Ctrl K'; }

  // Konami : un petit clin d'œil.
  var konami = 'arrowup arrowup arrowdown arrowdown arrowleft arrowright arrowleft arrowright b a'.split(' '), kpos = 0;
  addEventListener('keydown', function (e) {
    kpos = e.key.toLowerCase() === konami[kpos] ? kpos + 1 : 0;
    if (kpos === konami.length) { kpos = 0; root.classList.toggle('matrix'); toast(t('🟩 matrix mode', '🟩 mode matrice')); }
  });

  // ═════════════ FOND 2D (si pas de WebGL) ═════════════
  var canvas = $('#graph');
  setTimeout(function () {
    if (root.classList.contains('webgl')) { canvas.remove(); return; }
    var ctx = canvas.getContext('2d'), hero = canvas.parentElement, nodes = [], W, H, LINK = 150, vis = true;
    function size() {
      var d = Math.min(devicePixelRatio || 1, 2); W = hero.clientWidth; H = hero.clientHeight;
      canvas.width = W * d; canvas.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0);
      nodes = []; for (var i = 0; i < Math.min(70, W * H / 22000); i++) nodes.push({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * .25, vy: (Math.random() - .5) * .25 });
    }
    function draw() {
      var s = getComputedStyle(root), line = s.getPropertyValue('--line-2'), acc = s.getPropertyValue('--accent');
      ctx.clearRect(0, 0, W, H);
      nodes.forEach(function (a, i) {
        if (!reduce) { a.x += a.vx; a.y += a.vy; if (a.x < 0 || a.x > W) a.vx *= -1; if (a.y < 0 || a.y > H) a.vy *= -1; }
        for (var j = i + 1; j < nodes.length; j++) {
          var b = nodes[j], d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < LINK) { ctx.globalAlpha = 1 - d / LINK; ctx.strokeStyle = line; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
        }
        ctx.globalAlpha = .8; ctx.fillStyle = acc; ctx.beginPath(); ctx.arc(a.x, a.y, 1.6, 0, 7); ctx.fill();
      });
      if (vis && !reduce) requestAnimationFrame(draw);
    }
    size(); draw(); addEventListener('resize', size);
    new IntersectionObserver(function (es) { var was = vis; vis = es[0].isIntersecting; if (vis && !was) draw(); }).observe(hero);
  }, 400);
})();
