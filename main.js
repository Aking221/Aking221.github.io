(function () {
  'use strict';
  var root = document.documentElement;
  var reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ── Thème et langue ─────────────────────────────
  document.getElementById('theme-toggle').addEventListener('click', function () {
    var next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    localStorage.setItem('theme', next);
  });
  document.getElementById('lang-toggle').addEventListener('click', function () {
    var next = root.dataset.lang === 'en' ? 'fr' : 'en';
    root.dataset.lang = next;
    root.lang = next;
    localStorage.setItem('lang', next);
  });

  // ── Barre de navigation ─────────────────────────
  var nav = document.getElementById('nav');
  var onScroll = function () { nav.classList.toggle('scrolled', window.scrollY > 12); };
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  var links = Array.prototype.slice.call(document.querySelectorAll('.nav nav a'));
  var sections = links.map(function (a) { return document.querySelector(a.getAttribute('href')); });
  if ('IntersectionObserver' in window) {
    var spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        links.forEach(function (a, i) { a.classList.toggle('active', sections[i] === e.target); });
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    sections.forEach(function (s) { if (s) spy.observe(s); });
  }

  // ── Apparition au défilement ────────────────────
  var revealed = document.querySelectorAll('.reveal');
  if (reduceMotion || !('IntersectionObserver' in window)) {
    revealed.forEach(function (el) { el.classList.add('in'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.12 });
    revealed.forEach(function (el) { io.observe(el); });
  }

  // ── Halo qui suit la souris sur les cartes ──────
  document.querySelectorAll('.card').forEach(function (card) {
    card.addEventListener('pointermove', function (e) {
      var r = card.getBoundingClientRect();
      card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      card.style.setProperty('--my', (e.clientY - r.top) + 'px');
    });
  });

  // ── Copier l'e-mail ─────────────────────────────
  var copy = document.getElementById('copy-email');
  copy.addEventListener('click', function () {
    var done = function () {
      copy.classList.add('copied');
      setTimeout(function () { copy.classList.remove('copied'); }, 1800);
    };
    if (navigator.clipboard) navigator.clipboard.writeText(copy.dataset.email).then(done, done);
  });

  // ── Fond du hero : un réseau d'infrastructure ───
  // Des nœuds (serveurs, IP, services) reliés à leurs voisins, et des paquets
  // qui circulent sur les liens. Rien ne tourne quand le hero est hors écran.
  var canvas = document.getElementById('graph');
  var ctx = canvas.getContext('2d');
  var hero = canvas.parentElement;
  var heroVisible = true, nodes = [], packets = [], W = 0, H = 0, dpr = 1, running = false, raf = 0;
  var LINK = 150;

  function colors() {
    var s = getComputedStyle(root);
    return { line: s.getPropertyValue('--line').trim(), accent: s.getPropertyValue('--accent').trim(), muted: s.getPropertyValue('--muted').trim() };
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = hero.clientWidth; H = hero.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var count = Math.round(Math.min(70, Math.max(24, W * H / 22000)));
    nodes = [];
    for (var i = 0; i < count; i++) {
      nodes.push({
        x: Math.random() * W, y: Math.random() * H,
        vx: (Math.random() - 0.5) * 0.18, vy: (Math.random() - 0.5) * 0.18,
        r: Math.random() < 0.15 ? 2.6 : 1.6
      });
    }
    packets = [];
    if (reduceMotion) draw(0);
  }

  function neighbours(i) {
    var out = [], a = nodes[i];
    for (var j = 0; j < nodes.length; j++) {
      if (j === i) continue;
      var dx = a.x - nodes[j].x, dy = a.y - nodes[j].y;
      if (dx * dx + dy * dy < LINK * LINK) out.push(j);
    }
    return out;
  }

  function draw(dt) {
    var c = colors();
    ctx.clearRect(0, 0, W, H);
    var i, j, a, b, dx, dy, d;
    for (i = 0; i < nodes.length; i++) {
      a = nodes[i];
      if (!reduceMotion) {
        a.x += a.vx * dt; a.y += a.vy * dt;
        if (a.x < 0 || a.x > W) a.vx *= -1;
        if (a.y < 0 || a.y > H) a.vy *= -1;
      }
    }
    ctx.lineWidth = 1;
    for (i = 0; i < nodes.length; i++) {
      a = nodes[i];
      for (j = i + 1; j < nodes.length; j++) {
        b = nodes[j]; dx = a.x - b.x; dy = a.y - b.y; d = Math.sqrt(dx * dx + dy * dy);
        if (d < LINK) {
          ctx.globalAlpha = (1 - d / LINK) * 0.9;
          ctx.strokeStyle = c.line;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
    for (i = 0; i < nodes.length; i++) {
      a = nodes[i];
      ctx.fillStyle = a.r > 2 ? c.accent : c.muted;
      ctx.globalAlpha = a.r > 2 ? 0.9 : 0.5;
      ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2); ctx.fill();
    }
    // Paquets
    if (!reduceMotion) {
      if (packets.length < 7 && Math.random() < 0.05) {
        var from = Math.floor(Math.random() * nodes.length), n = neighbours(from);
        if (n.length) packets.push({ from: from, to: n[Math.floor(Math.random() * n.length)], t: 0 });
      }
      ctx.fillStyle = c.accent;
      for (i = packets.length - 1; i >= 0; i--) {
        var p = packets[i]; p.t += 0.012 * dt;
        a = nodes[p.from]; b = nodes[p.to];
        if (p.t >= 1) { packets.splice(i, 1); continue; }
        var x = a.x + (b.x - a.x) * p.t, y = a.y + (b.y - a.y) * p.t;
        ctx.globalAlpha = Math.sin(p.t * Math.PI);
        ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  var last = 0;
  function loop(ts) {
    var dt = last ? Math.min((ts - last) / 16.67, 3) : 1;
    last = ts;
    draw(dt);
    if (running) raf = requestAnimationFrame(loop);
  }

  resize();
  var resizeTimer;
  window.addEventListener('resize', function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(resize, 150); });

  if (!reduceMotion && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      heroVisible = entries[0].isIntersecting;
      running = heroVisible && !document.hidden;
      cancelAnimationFrame(raf);
      if (running) { last = 0; raf = requestAnimationFrame(loop); }
    }).observe(hero);
    document.addEventListener('visibilitychange', function () {
      cancelAnimationFrame(raf);
      running = !document.hidden && heroVisible;
      if (running) { last = 0; raf = requestAnimationFrame(loop); }
    });
  } else {
    draw(0);
  }
  document.getElementById('theme-toggle').addEventListener('click', function () { if (!running) draw(0); });
})();
