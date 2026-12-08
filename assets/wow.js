/* GOLDEN HOUR · wow layer (v3) · no dependency. Loaded after motion.js.
   Every block is independent: delete one and the others keep working.
   The line in <head> (see the README) adds .arriving and data-fx before the first paint. */
(function () {
  'use strict';
  var root = document.documentElement;
  var still = root.classList.contains('static') || matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  function q(s, el) { return (el || document).querySelector(s); }
  function qa(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }

  /* 19. Page transitions ─ leave: close the layer chosen by the link, then navigate. Arrive: CSS opens it. */
  var label = q('.fx-label');
  try {
    var came = sessionStorage.getItem('fx');
    if (came && label) label.textContent = came.split('|')[1] || '';
    sessionStorage.removeItem('fx');
  } catch (e) {}
  /* .arriving and .boot delay the arrival choreography (--t0): keep them until it has ended, or it jumps */
  setTimeout(function () { root.classList.remove('arriving'); }, 3200);
  if (root.classList.contains('boot')) {
    try { sessionStorage.setItem('booted', '1'); } catch (e) {}
    setTimeout(function () { root.classList.remove('boot'); }, 4600);
  }
  var gone = false;
  document.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || !label || still || gone || e.defaultPrevented) return;
    if (a.target || a.hasAttribute('download') || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
    var url = new URL(a.getAttribute('href'), location.href);
    if (url.protocol !== location.protocol || url.host !== location.host) return;      /* other sites: no transition */
    if (url.pathname === location.pathname) return;                                     /* same page, anchors */
    e.preventDefault();
    gone = true;
    var kind = a.getAttribute('data-fx') || 'bands';
    var name = a.getAttribute('data-curtain') || a.textContent.replace(/[→↗]/g, '').trim();
    var go = function () { location.href = url.href; };
    if (kind === 'zoom' && !zoom(go)) kind = 'iris';                                    /* no framed picture on this page */
    try { sessionStorage.setItem('fx', kind + '|' + name); } catch (err) {}
    if (kind === 'zoom') return;
    var x = e.clientX, y = e.clientY;
    if (!x && !y) { var r = a.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + r.height / 2; }   /* keyboard */
    root.style.setProperty('--fx-x', x + 'px'); root.style.setProperty('--fx-y', y + 'px');
    label.textContent = name;
    root.classList.remove('arriving');
    root.setAttribute('data-fx', kind);
    void root.offsetWidth;                                                              /* the layer starts from its open state */
    root.classList.add('leaving');
    setTimeout(go, 700);
  });
  /* back button with the page cache: never come back to a closed layer */
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted) return;
    gone = false;
    root.classList.remove('leaving', 'arriving', 'zooming'); root.removeAttribute('data-fx');
    qa('.fx-zoom').forEach(function (n) { n.remove(); });
  });

  /* 20. The framed city becomes the city: the picture of the frame grows until it covers the screen */
  function zoom(go) {
    var img = q('.frame img');
    if (!img || !img.animate) return false;
    var r = img.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    var c = img.cloneNode(false), done = false;
    var end = function () { if (!done) { done = true; go(); } };
    c.className = 'fx-zoom'; c.removeAttribute('id'); c.alt = '';
    c.style.left = r.left + 'px'; c.style.top = r.top + 'px'; c.style.width = r.width + 'px'; c.style.height = r.height + 'px';
    document.body.appendChild(c);
    var s = Math.max(innerWidth / r.width, innerHeight / r.height) * 1.03;
    var dx = innerWidth / 2 - (r.left + r.width / 2), dy = innerHeight / 2 - (r.top + r.height / 2);
    root.classList.add('zooming');
    var an = c.animate([{ transform: 'none', borderRadius: '28px' }, { transform: 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) scale(' + s.toFixed(3) + ')', borderRadius: '0px' }],
      { duration: 780, easing: 'cubic-bezier(.65, 0, .35, 1)', fill: 'forwards' });
    an.onfinish = end; setTimeout(end, 1100);
    return true;
  }

  /* 22. Letters that land one by one: the plain lines of a display title. Striped words stay whole (their gradient is one piece). */
  if (!still) qa('.display .l').forEach(function (line) {
    if (q('.stripe', line) || line.children.length) return;
    var text = line.textContent, sr = document.createElement('span'), box = document.createElement('span');
    sr.className = 'sr'; sr.textContent = text; box.setAttribute('aria-hidden', 'true');
    text.split('').forEach(function (ch, i) {
      var s = document.createElement('span'); s.className = 'ch'; s.textContent = ch; s.style.setProperty('--c', i); box.appendChild(s);
    });
    line.textContent = ''; line.appendChild(sr); line.appendChild(box);
  });

  /* 24. The sentence that lights up as you read: words go from dim to full as the sentence crosses the screen */
  var reads = still ? [] : qa('[data-read]');
  reads.forEach(function (el) {
    var words = [];
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 3) {
          var frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach(function (part) {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
            var s = document.createElement('span'); s.className = 'w'; s.textContent = part; words.push(s); frag.appendChild(s);
          });
          node.replaceChild(frag, n);
        } else if (n.nodeType === 1) walk(n);
      });
    })(el);
    words.forEach(function (s, i) { s.style.setProperty('--w', (i / Math.max(1, words.length)).toFixed(3)); });
  });
  function paintReads() {
    reads.forEach(function (el) {
      var r = el.getBoundingClientRect(); if (r.bottom < -50 || r.top > innerHeight + 50) return;
      var p = (innerHeight * .84 - r.top) / (r.height + innerHeight * .4);
      el.style.setProperty('--read', Math.max(0, Math.min(1, p)).toFixed(3));
    });
  }

  /* 30. Digits that roll, when the number comes into view */
  var odos = qa('.odo');
  if (still || !('IntersectionObserver' in window)) odos.forEach(function (o) { o.classList.add('in'); });
  else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { io.unobserve(en.target); en.target.classList.add('in'); } });
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.2 });
    odos.forEach(function (o) { io.observe(o); });
  }

  /* 27. The ticker follows the scroll: it speeds up with you, and runs backwards when you scroll up */
  var tracks = qa('.ticker .track'), lastY = window.scrollY || 0, speed = 1, ticking = false, cool = 0;
  function rate(v) {
    tracks.forEach(function (t) {
      if (!t.getAnimations) return;
      t.getAnimations().forEach(function (an) { try { an.playbackRate = v; } catch (e) {} });
    });
  }
  function onScroll() {
    ticking = false;
    var y = window.scrollY || 0, d = y - lastY; lastY = y;
    paintReads();
    if (still || !tracks.length || !d) return;
    speed = Math.max(-7, Math.min(7, (d > 0 ? 1 : -1) * (1 + Math.abs(d) / 14)));
    rate(speed);
    clearTimeout(cool); cool = setTimeout(function () { rate(1); }, 220);
  }
  addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  addEventListener('resize', paintReads);
  paintReads();

  /* 26. (removed) The pointer ring followed the mouse and said nothing. The owner asked for it to go: beautiful and useful, or out. */
})();
