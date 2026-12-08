/* GOLDEN HOUR · motion v2 · no dependency, about 10 KB before minification.
   Every block is independent: delete one and the others keep working.
   In <head>, before the stylesheets paint, each page runs this one line:
     <script>(function(r){r.classList.add('js');try{var t=localStorage.getItem('theme');if(t&&!r.hasAttribute('data-theme-lock'))r.setAttribute('data-theme',t);if(sessionStorage.getItem('curtain'))r.classList.add('arriving')}catch(e){}})(document.documentElement)</script>
*/
(function () {
  'use strict';
  var root = document.documentElement;
  var still = root.classList.contains('static') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };

  /* 1. The page change lives in wow.js (v3): one transition per destination. */

  /* 6. Scroll reveal, with stagger inside [data-stagger] */
  $$('[data-stagger]').forEach(function (p) { $$('[data-reveal]', p).forEach(function (el, i) { el.style.setProperty('--i', i); }); });
  var targets = $$('[data-reveal], .draw, .fill, [data-count], [data-scramble]');
  var seen = function (el) {
    el.classList.add('in');
    if (el.hasAttribute('data-count')) count(el);
    if (el.hasAttribute('data-scramble')) scramble(el);
  };
  if (still || !('IntersectionObserver' in window)) targets.forEach(function (el) { el.classList.add('in'); });
  else {
    /* a wiped or masked element is fully clipped before it shows, so the observer never sees it: it watches an invisible box laid over it instead */
    var proxy = new Map();
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        io.unobserve(en.target);
        (proxy.get(en.target) || [en.target]).forEach(seen);
      });
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0 });
    targets.forEach(function (el) {
      var r = el.getAttribute('data-reveal');
      if (r === 'wipe' || r === 'blinds') {
        var m = document.createElement('i'); m.setAttribute('aria-hidden', 'true');
        m.style.cssText = 'position:absolute;inset:0;pointer-events:none;visibility:hidden';
        if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
        el.appendChild(m); proxy.set(m, [el]); io.observe(m);
      } else io.observe(el);
    });
  }

  /* 13. Count up: <span data-count="540">540</span>. The final value is in the HTML. */
  function count(el) {
    var end = parseFloat(el.getAttribute('data-count')), t0 = performance.now(), dur = 1100;
    var fmt = function (n) { return Math.round(n).toLocaleString(document.documentElement.lang || 'en'); };
    (function tick(now) {
      var p = Math.min(1, (now - t0) / dur), eased = 1 - Math.pow(1 - p, 4);
      el.textContent = fmt(end * eased);
      if (p < 1) requestAnimationFrame(tick);
    })(t0);
  }
  /* Scramble: characters settle from left to right. For hashes and codes only, never for sentences. */
  function scramble(el, text) {
    var final = text || el.getAttribute('data-scramble') || el.textContent, pool = '0123456789abcdef', t0 = performance.now(), dur = 900;
    if (still) { el.textContent = final; return; }
    (function tick(now) {
      var p = Math.min(1, (now - t0) / dur), fixed = Math.floor(final.length * p), out = final.slice(0, fixed);
      for (var i = fixed; i < final.length; i++) out += final[i] === ' ' ? ' ' : pool[(Math.random() * 16) | 0];
      el.textContent = out;
      if (p < 1) requestAnimationFrame(tick);
    })(t0);
  }
  window.GoldenHour = { scramble: scramble, count: count, seen: seen };

  /* 7 + 8. Scroll: bar state, progress (fallback), parallax. One rAF per frame, passive listener. */
  var skyEl = $('.sky'), bar = $('.bar'), progress = $('.progress'), cssScroll = window.CSS && CSS.supports && CSS.supports('animation-timeline: scroll()'), ticking = false;
  function onScroll() {
    ticking = false;
    var y = window.scrollY || 0, max = document.documentElement.scrollHeight - innerHeight;
    if (bar) bar.classList.toggle('is-stuck', y > 8);
    if (progress && !cssScroll) progress.style.setProperty('--sp', max > 0 ? (y / max).toFixed(4) : 0);
    if (!still && skyEl) skyEl.style.setProperty('--sy', Math.round(y));
  }
  addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  /* 10. Navigation pill that slides to the hovered or focused link, and comes back */
  $$('.nav').forEach(function (nav) {
    var ind = document.createElement('span'); ind.className = 'nav-ind'; nav.insertBefore(ind, nav.firstChild);
    var current = $('a[aria-current="page"]', nav);
    function go(a) {
      $$('a', nav).forEach(function (x) { x.classList.toggle('is-on', x === a); });
      if (!a) { nav.classList.remove('has-ind'); return; }
      nav.style.setProperty('--x', a.offsetLeft + 'px'); nav.style.setProperty('--w', a.offsetWidth + 'px'); nav.classList.add('has-ind');
    }
    go(current);
    $$('a', nav).forEach(function (a) { a.addEventListener('pointerenter', function () { go(a); }); a.addEventListener('focus', function () { go(a); }); });
    nav.addEventListener('pointerleave', function () { go(current); });
    nav.addEventListener('focusout', function () { go(current); });
    addEventListener('resize', function () { go(current); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { go(current); });
  });

  /* 11. Tilt and glare, and the light that follows the pointer. Mouse only. */
  if (fine && !still) {
    $$('[data-tilt]').forEach(function (el) {
      var max = parseFloat(el.getAttribute('data-tilt')) || 6;
      el.addEventListener('pointermove', function (e) {
        var r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        el.classList.add('is-tilting'); el.style.transitionDelay = '0s';   /* the reveal stagger must not delay the tilt */
        el.style.setProperty('--ry', ((x - .5) * 2 * max).toFixed(2) + 'deg'); el.style.setProperty('--rx', ((.5 - y) * 2 * max).toFixed(2) + 'deg');
        el.style.setProperty('--gx', (x * 100).toFixed(1) + '%'); el.style.setProperty('--gy', (y * 100).toFixed(1) + '%');
      });
      el.addEventListener('pointerleave', function () { el.classList.remove('is-tilting'); el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg'); });
    });
    /* 17. Magnetic main button: leans up to 7 px toward the pointer, springs back on leave */
    $$('.btn-go, [data-magnet]').forEach(function (el) {
      el.addEventListener('pointermove', function (e) {
        var r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
        el.classList.add('is-pulled');
        el.style.setProperty('--mgx', (x * 14).toFixed(1) + 'px'); el.style.setProperty('--mgy', (y * 10).toFixed(1) + 'px');
      });
      el.addEventListener('pointerleave', function () { el.classList.remove('is-pulled'); el.style.setProperty('--mgx', '0px'); el.style.setProperty('--mgy', '0px'); });
    });
    var sky = $('.sky'), mx = 0, my = 0, moving = false;
    if (sky) addEventListener('pointermove', function (e) {
      mx = e.clientX; my = e.clientY;
      if (!moving) { moving = true; requestAnimationFrame(function () { moving = false; sky.style.setProperty('--mx', mx + 'px'); sky.style.setProperty('--my', my + 'px'); sky.style.setProperty('--glow', 1); }); }
    }, { passive: true });
  }

  /* 16. Theme: the new one opens as a circle from the button. Falls back to an instant swap. */
  var saved = null; try { saved = localStorage.getItem('theme'); } catch (e) {}
  if (saved && !root.hasAttribute('data-theme-lock')) root.setAttribute('data-theme', saved);
  $$('[data-theme-toggle]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var next = root.getAttribute('data-theme') === 'neon' ? 'paper' : 'neon';
      var apply = function () { root.setAttribute('data-theme', next); try { localStorage.setItem('theme', next); } catch (e) {} };
      if (still || !document.startViewTransition) { apply(); return; }
      var r = btn.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      var radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      document.startViewTransition(apply).ready.then(function () {
        root.animate({ clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + radius + 'px at ' + x + 'px ' + y + 'px)'] },
          { duration: 700, easing: 'cubic-bezier(.65, 0, .35, 1)', pseudoElement: '::view-transition-new(root)' });
      });
    });
  });

  /* "Pages" menu: closes on a click outside or Escape; the phone's "More" tab opens it */
  var pagesMenu = $('.pages');
  if (pagesMenu) {
    document.addEventListener('click', function (e) { if (pagesMenu.open && !pagesMenu.contains(e.target) && !e.target.closest('[data-pages]')) pagesMenu.open = false; });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && pagesMenu.open) { pagesMenu.open = false; pagesMenu.querySelector('summary').focus(); } });
    $$('[data-pages]').forEach(function (b) { b.addEventListener('click', function () { pagesMenu.open = !pagesMenu.open; }); });
  }
})();
