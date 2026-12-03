// La page « récit » : langue, chapitres, compteurs, schémas animés, e-mail.
(function () {
  'use strict';
  var root = document.documentElement;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var lang = function () { return root.dataset.lang; };
  var t = function (en, fr) { return lang() === 'fr' ? fr : en; };

  var toastEl = $('#toast'), toastTimer;
  function toast(msg) { toastEl.textContent = msg; toastEl.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 1900); }

  // Langue
  function setLang(v) { root.dataset.lang = v; root.lang = v; localStorage.setItem('lang', v); startTyped(); }
  $('#lang-toggle').addEventListener('click', function () { setLang(lang() === 'en' ? 'fr' : 'en'); });

  // Rôle tapé
  var typedEl = $('#typed'), typedTimer;
  function startTyped() {
    if (!typedEl) return;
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

  // Compteurs, au premier passage
  function fmt(n) { return n.toLocaleString(lang() === 'fr' ? 'fr-FR' : 'en-US'); }
  function countUp(el) {
    var end = +el.dataset.count, s = performance.now(), dur = end > 100 ? 1400 : 700;
    if (reduce) { el.textContent = fmt(end); return; }
    (function step(now) { var k = Math.min((now - s) / dur, 1), e = 1 - Math.pow(1 - k, 4); el.textContent = fmt(Math.round(end * e)); if (k < 1) requestAnimationFrame(step); })(s);
  }

  // Chapitres : apparition et rail de navigation
  var chaps = $$('.chap'), links = $$('.rail a');
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (!e.isIntersecting) return;
      var el = e.target;
      if (!el.classList.contains('seen')) { el.classList.add('seen'); $$('[data-count]', el).forEach(countUp); }
    });
  }, { rootMargin: '0px 0px -20% 0px' });
  chaps.forEach(function (c) { io.observe(c); });
  function onScroll() {
    var mid = innerHeight * 0.45, cur = null;
    chaps.forEach(function (c) { if (c.getBoundingClientRect().top < mid) cur = c.id; });
    links.forEach(function (a) { a.classList.toggle('on', a.dataset.for === cur); });
    root.classList.toggle('scrolled', scrollY > 40);
  }
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  // Schéma ImpactCV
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

  // Graphe CMDB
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
          if (p.t >= 1) { var n = $('[data-id="' + p.to + '"]', cmdb); if (n) { n.classList.remove('pulse'); void n.getBBox(); n.classList.add('pulse'); } p.el.remove(); cLive.splice(i, 1); continue; }
          p.el.setAttribute('cx', p.x1 + (p.x2 - p.x1) * p.t); p.el.setAttribute('cy', p.y1 + (p.y2 - p.y1) * p.t);
        }
        requestAnimationFrame(cTick);
      };
      new IntersectionObserver(function (es) { cVis = es[0].isIntersecting; if (cVis) requestAnimationFrame(cTick); }).observe(cmdb);
    }
  }

  // E-mail
  var EMAIL = 'abdou-aziz-daback.ba@epitech.eu', cb = $('#copy-email');
  if (cb) cb.addEventListener('click', function () {
    var ok = function () { toast(t('Email copied ✓', 'E-mail copié ✓')); cb.classList.add('copied'); setTimeout(function () { cb.classList.remove('copied'); }, 1800); };
    if (navigator.clipboard) navigator.clipboard.writeText(EMAIL).then(ok, function () { toast(EMAIL); }); else toast(EMAIL);
  });
  // Contact : la disponibilité, lue en direct dans api/me.json (le texte statique sert de repli)
  var apiOut = $('#api-out');
  if (apiOut) {
    var hl = function (json) {
      return json.replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; })
        .replace(/("[^"]+")(\s*:)/g, '<span class="k">$1</span>$2')
        .replace(/(:\s*|^\s+|\[\s*|,\s*)("[^"]*")/gm, '$1<span class="s">$2</span>');
    };
    fetch('api/me.json').then(function (r) { return r.json(); }).then(function (me) {
      var a = me.availability, pick = { status: a.status, from: a.from, contract: a.contract, roles: a.roles, based: a.based };
      apiOut.innerHTML = '<span class="p">$</span> curl -s aking221.github.io/api/me.json | jq .availability\n' + hl(JSON.stringify(pick, null, 2));
    }).catch(function () {});
  }
})();
