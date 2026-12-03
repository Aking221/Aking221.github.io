// Le CV, rendu depuis api/me.json. Version générale, ou ciblée sur l'offre analysée dans Match.
(function () {
  'use strict';
  var root = document.documentElement;
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var lang = function () { return root.dataset.lang === 'fr' ? 'fr' : 'en'; };
  var t = function (en, fr) { return lang() === 'fr' ? fr : en; };
  var L = function (v) { return v == null ? '' : typeof v === 'string' ? v : (v[lang()] || v.en); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var ME = null, MATCH = null, mode = 'general';

  try { MATCH = JSON.parse(sessionStorage.getItem('match:v1') || 'null'); } catch (e) {}
  if (MATCH && Date.now() - MATCH.at > 6 * 3600e3) MATCH = null;
  if (MATCH && new URLSearchParams(location.search).get('for') === 'match') mode = 'match';

  function when(a, b) { return a === b ? a : a + ' – ' + b; }
  function host(u) { return u.replace(/^https?:\/\//, '').replace(/\/$/, ''); }

  function render() {
    var me = ME, p = me.person, c = p.contact;
    var matched = {}, tailored = mode === 'match' && MATCH;
    if (tailored) MATCH.reqs.forEach(function (r) { if (r.status !== 'near') matched[r.id] = r.status; });
    var rel = function (skills) { var n = 0; (skills || []).forEach(function (s) { if (matched[s]) n++; }); return n; };

    // En-tête
    var h = '<header class="cv-h">' +
      '<div><h1>' + esc(p.name) + '</h1><p class="role">' + esc(L(p.title)) + '</p></div>' +
      '<div class="avail"><b>' + t('Full-time (CDI) from Sept. 2027', 'CDI dès septembre 2027') + '</b><span>' + t('MSc Epitech · based in Rennes', 'MSc Epitech · basé à Rennes') + '</span></div>' +
      '</header>' +
      '<p class="links mono"><a href="mailto:' + c.email + '">' + c.email + '</a><a href="' + c.linkedin + '">' + host(c.linkedin) + '</a><a href="' + c.github + '">' + host(c.github) + '</a><a href="' + c.site + '">' + host(c.site) + '</a></p>';

    // Encadré ciblé
    if (tailored) {
      var top = MATCH.reqs.filter(function (r) { return r.status === 'proved'; }).slice(0, 5);
      var expl = MATCH.reqs.filter(function (r) { return r.status === 'explored'; }).slice(0, 4);
      var gaps = MATCH.reqs.filter(function (r) { return r.status === 'near'; });
      var byId = {}; me.skills.forEach(function (s) { byId[s.id] = s; });
      h += '<section class="fit"><p class="k mono">' + t('Prepared for', 'Préparé pour') + (MATCH.title ? ' · ' + esc(MATCH.title) : ' ' + t('your offer', 'votre offre')) + '</p><ul>' +
        top.map(function (r) { var s = byId[r.id]; return '<li><b>' + esc(r.name) + '</b> · ' + esc(s && s.proof ? L(s.proof) : '') + '</li>'; }).join('') +
        (expl.length ? '<li><b>' + t('Also explored', 'Également exploré') + '</b> · ' + expl.map(function (r) { return esc(r.name); }).join(', ') + '</li>' : '') +
        (gaps.length ? '<li class="gap"><b>' + t('Not yet in production', 'Pas encore en production') + '</b> · ' + gaps.map(function (r) { return esc(r.name); }).join(', ') + '</li>' : '') +
        '</ul></section>';
    }

    // Colonne principale
    var main = tailored ? '' : '<section><h2>' + t('Profile', 'Profil') + '</h2><p class="lead">' + esc(L(p.summary)) + '</p></section>';
    main += '<section><h2>' + t('Experience', 'Expérience') + '</h2>' + me.experience.map(function (x) {
      var hl = (x.highlights || []);
      hl = x.id === 'ovh' ? hl.slice(0, 3) : [];
      return '<div class="item"><div class="ih"><b>' + esc(x.org) + (x.team ? ' · ' + esc(x.team) : '') + ' <i>' + esc(L(x.role)) + '</i></b><span class="mono">' + when(x.start, x.end) + '</span></div>' +
        '<p>' + esc(L(x.summary)) + '</p>' +
        (hl.length ? '<ul>' + hl.map(function (b) { return '<li>' + esc(L(b)) + '</li>'; }).join('') + '</ul>' : '') + '</div>';
    }).join('') + '</section>';
    var projects = me.projects.filter(function (x) { return x.id !== 'jobboard'; });
    if (tailored) projects = projects.slice().sort(function (a, b) { return rel(b.skills) - rel(a.skills); });
    if (!tailored) { var PICK = ['impactcv', 'gateway', 'crash']; projects = PICK.map(function (id) { return projects.filter(function (x) { return x.id === id; })[0]; }).filter(Boolean); }
    projects = projects.slice(0, 3);
    main += '<section><h2>' + t('Projects', 'Projets') + '</h2>' + projects.map(function (x) {
      return '<div class="item"><div class="ih"><b>' + esc(x.name) + '</b><span class="mono">' + esc(L(x.kind)) + ' · ' + x.when + '</span></div><p>' + esc(L(x.cv || x.summary)) + '</p></div>';
    }).join('') + '</section>';
    main += '<section><h2>' + t('Competitions', 'Compétitions') + '</h2>' + me.competitions.map(function (x) {
      return '<div class="item"><div class="ih"><b>' + esc(L(x.short)) + '</b><span class="mono">' + x.date.slice(0, 7).split('-').reverse().join('/') + '</span></div><p class="sub">' + esc(x.by) + '</p><p>' + esc(L(x.cv || x.summary)) + '</p>' +
        (x.demo ? '<p class="demo mono"><a href="' + esc(c.site.replace(/\/$/, '') + '/' + x.demo) + '">' + esc(host(c.site).replace(/\/$/, '') + '/' + x.demo) + '</a> · ' + esc(L(x.demo_label)) + '</p>' : '') + '</div>';
    }).join('') + '</section>';

    // Colonne latérale
    var tiers = [['daily', t('Daily', 'Au quotidien')], ['solid', t('Solid', 'Solide')], ['explored', t('Explored', 'Exploré')]];
    // En version ciblée : d'abord ce que l'offre demande, puis quelques autres, et le compte du reste
    var chips = function (list, cap) {
      if (tailored) list.sort(function (a, b) { return (matched[b.id] ? 1 : 0) - (matched[a.id] ? 1 : 0); });
      var keep = list;
      if (tailored) { var hit = list.filter(function (s) { return matched[s.id]; }); keep = hit.concat(list.filter(function (s) { return !matched[s.id]; }).slice(0, Math.max(0, cap - hit.length))); }
      var more = list.length - keep.length;
      return '<p class="chips">' + keep.map(function (s) { return '<span' + (matched[s.id] ? ' class="hit"' : '') + '>' + esc(L(s.name)) + '</span>'; }).join('') + (more > 0 ? '<span class="more">+' + more + '</span>' : '') + '</p>';
    };
    var side = '<section><h2>' + t('Skills', 'Compétences') + '</h2>' + tiers.map(function (tr) {
      var list = me.skills.filter(function (s) { return s.level === tr[0] && s.cat !== 'practice'; });
      return '<div class="tier"><p class="k mono">' + tr[1] + '</p>' + chips(list, 5) + '</div>';
    }).join('') + '</section>';
    var pr = me.skills.filter(function (s) { return s.cat === 'practice' || s.id === 'llm'; });
    side += '<section><h2>' + t('Practices', 'Pratiques') + '</h2>' + chips(pr, 4) + '</section>';
    side += '<section><h2>' + t('Education', 'Formation') + '</h2>' + me.education.map(function (x) {
      return '<div class="item"><div class="ih"><b>' + esc(x.org) + '</b></div><p class="sub">' + esc(L(x.degree)) + ' · ' + when(x.start, x.end) + '</p></div>';
    }).join('') + '</section>';
    side += '<section><h2>' + t('Languages', 'Langues') + '</h2><p>' + p.languages.map(function (l) { return esc(L(l.name)) + ' · ' + esc(L(l.level)); }).join('<br>') + '</p></section>';
    side += '<section><h2>' + t('How I work', 'Ma façon de travailler') + '</h2><p>' + p.traits.map(function (x) { return esc(L(x).split(':')[0].trim()); }).join(' · ') + '</p></section>';
    side += '<section><h2>Discipline</h2><p>' + me.discipline.map(function (d) { return esc(L(d.name)); }).join(' · ') + '</p><p class="sub">' + esc(L(me.discipline[0].note)) + '.</p></section>';

    var foot = '<footer class="cv-f mono">' + t('Generated from', 'Généré depuis') + ' ' + host(c.site) + '/api/me.json · ' + me.meta.updated + (tailored ? ' · ' + t('tailored with Match', 'ciblé avec Match') : '') + '</footer>';
    $('#sheet').innerHTML = h + '<div class="cols"><div class="main">' + main + '</div><aside class="side">' + side + '</aside></div>' + foot;
    $('#sheet').classList.toggle('tailored', !!tailored);
    document.title = 'CV · ' + p.name + (tailored && MATCH.title ? ' · ' + MATCH.title : '');
    fit();
  }

  // À l'écran, la feuille A4 se réduit pour tenir dans la largeur
  function fit() {
    var s = $('#sheet'), w = s.offsetWidth, avail = innerWidth - 24;
    var k = Math.min(1, avail / w);
    s.style.transform = k < 1 ? 'scale(' + k + ')' : '';
    $('.stage').style.height = k < 1 ? (s.offsetHeight * k + 40) + 'px' : '';
  }
  addEventListener('resize', fit);

  $('#lang-toggle').addEventListener('click', function () { var v = lang() === 'en' ? 'fr' : 'en'; root.dataset.lang = v; root.lang = v; localStorage.setItem('lang', v); if (ME) render(); });
  $('#print').addEventListener('click', function () { print(); });
  if (MATCH) {
    $('#mode').hidden = false;
    $$('#mode button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.mode === mode);
      b.addEventListener('click', function () { mode = b.dataset.mode; $$('#mode button').forEach(function (x) { x.classList.toggle('on', x === b); }); render(); });
    });
  }
  fetch('api/me.json').then(function (r) { return r.json(); }).then(function (me) { ME = me; render(); });
})();
