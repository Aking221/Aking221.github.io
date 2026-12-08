// Match : une offre d'emploi face au graphe de compétences de api/me.json.
// Tout se passe dans le navigateur. Aucune IA, aucun envoi : un lexique, des preuves, des règles lisibles.
(function () {
  'use strict';
  var root = document.documentElement;
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var lang = function () { return root.dataset.lang === 'fr' ? 'fr' : 'en'; };
  var t = function (en, fr) { return lang() === 'fr' ? fr : en; };
  var L = function (v) { return v == null ? '' : typeof v === 'string' ? v : (v[lang()] || v.en); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var NS = 'http://www.w3.org/2000/svg';

  var ME = null, IDX = null, last = null;

  /* ───────── Exemples d'offres (fictives) ───────── */
  var SAMPLES = {
    ai: {
      en: 'AI Software Engineer (permanent, full-time)\nRennes, hybrid (2 days remote)\n\nYou will build and ship features powered by language models: Python, PyTorch, LLM APIs, retrieval (RAG), evaluation pipelines, FastAPI services, Docker. You measure model quality before you ship and keep results reproducible.\nA plus: fine-tuning, Kubernetes.\nJunior profiles and new graduates welcome. Professional English.',
      fr: 'Ingénieur logiciel IA (CDI)\nRennes, hybride (2 jours de télétravail)\n\nVous construisez et livrez des fonctionnalités fondées sur des modèles de langage : Python, PyTorch, API de LLM, recherche documentaire (RAG), pipelines d\'évaluation, services FastAPI, Docker. Vous mesurez la qualité des modèles avant de livrer et gardez des résultats reproductibles.\nUn plus : fine-tuning, Kubernetes.\nJeunes diplômés bienvenus. Anglais professionnel.'
    },
    sre: {
      en: 'Site Reliability Engineer / Platform (permanent)\nParis or full remote\n\nYou keep our Kubernetes platform reliable: Helm, ArgoCD, Terraform, Ansible, Prometheus and Grafana, on AWS. Go or Python for tooling, solid Linux and Bash. On-call rotation.\n3+ years of experience.',
      fr: 'SRE / Ingénieur Plateforme (CDI)\nParis ou full remote\n\nVous fiabilisez notre plateforme Kubernetes : Helm, ArgoCD, Terraform, Ansible, Prometheus et Grafana, sur AWS. Go ou Python pour l\'outillage, Linux et Bash solides. Astreintes.\n3 ans d\'expérience minimum.'
    },
    data: {
      en: 'Data Engineer (permanent)\nNantes\n\nBuild and maintain our data pipelines: Python, SQL, Airflow, Spark, dbt, Snowflake, Kafka. Docker and CI/CD. Machine learning teams are your main users.',
      fr: 'Data Engineer (CDI)\nNantes\n\nVous construisez et maintenez nos pipelines de données : Python, SQL, Airflow, Spark, dbt, Snowflake, Kafka. Docker et CI/CD. Les équipes de machine learning sont vos premiers utilisateurs.'
    }
  };

  /* ───────── Lexique ───────── */
  function norm(s) {
    return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, ' ').replace(/[ \s]+/g, ' ');
  }
  function reEsc(s) { return s.replace(/[.*+?^${}()|[\]\\#/]/g, '\\$&'); }
  function aliasRe(a) { return new RegExp('(^|[^a-z0-9+#.])' + reEsc(a) + '(?![a-z0-9+#])'); }
  function build(me) {
    var byId = {}, terms = [];
    me.skills.forEach(function (s) {
      byId[s.id] = s; s.evidence = [];
      var res = s.aliases.map(aliasRe);
      if (s.id === 'c') res = [];
      terms.push({ kind: 'skill', ref: s, res: res, special: s.id === 'c' ? 'c' : null });
    });
    me.market.forEach(function (m) {
      terms.push({ kind: 'market', ref: m, res: m.aliases.map(aliasRe), special: m.name === 'Go' ? 'go' : null });
    });
    var ev = {};
    function addEv(item, kind, title, when, link) {
      ev[item.id] = { id: item.id, kind: kind, title: title, when: when, link: link };
      (item.skills || []).forEach(function (sid) { if (byId[sid]) byId[sid].evidence.push(item.id); });
    }
    me.experience.forEach(function (x) { addEv(x, 'exp', x.org, x.start === x.end ? x.start : x.start + '–' + x.end.slice(2), x.link); });
    me.competitions.forEach(function (x) { addEv(x, 'comp', x.label || x.short, x.date.slice(0, 4), x.link); });
    me.projects.forEach(function (x) { addEv(x, 'proj', x.name, x.when, x.link); });
    return { byId: byId, terms: terms, ev: ev };
  }
  var SPECIAL = {
    // « Go » : seulement avec la majuscule, et pas « Go to » / « Go-live »
    go: function (raw) { return /(^|[^A-Za-z])Go(?![A-Za-z'’-])(?!\s+(to|live|ahead)\b)/.test(raw); },
    // « C » : seulement seul, en majuscule, ni C++ ni C# ni « C'est »
    c: function (raw) { return /(^|[\s,(\/])C(?=[\s,)\/;]|\.(\s|$)|$)/.test(raw); }
  };

  /* ───────── Analyse ───────── */
  function analyse(raw) {
    var txt = ' ' + norm(raw) + ' ';
    var reqs = [];
    IDX.terms.forEach(function (term) {
      var hit = -1;
      if (term.special) { if (SPECIAL[term.special](raw)) hit = raw.indexOf(term.special === 'go' ? 'Go' : 'C'); }
      term.res.forEach(function (re) { var m = re.exec(txt); if (m && (hit < 0 || m.index < hit)) hit = m.index; });
      if (hit < 0) return;
      if (term.kind === 'skill') {
        var s = term.ref, st = s.level === 'explored' ? 'explored' : 'proved';
        reqs.push({ id: s.id, name: L(s.name), status: st, level: s.level, proof: L(s.proof), evidence: s.evidence.slice(), at: hit });
      } else {
        var m = term.ref, near = m.near.map(function (id) { return IDX.byId[id]; }).filter(Boolean);
        var nev = []; near.forEach(function (s) { s.evidence.forEach(function (e) { if (nev.indexOf(e) < 0) nev.push(e); }); });
        reqs.push({ id: 'm:' + L(m.name), name: L(m.name), status: 'near', near: near, evidence: nev, at: hit });
      }
    });
    var rank = { proved: 0, explored: 1, near: 2 }, lvl = { daily: 0, solid: 1, explored: 2 };
    reqs.sort(function (a, b) { return rank[a.status] - rank[b.status] || (lvl[a.level] || 0) - (lvl[b.level] || 0) || a.at - b.at; });

    var ctx = context(raw, txt);
    var n = { proved: 0, explored: 0, near: 0 };
    reqs.forEach(function (r) { n[r.status]++; });
    var total = reqs.length, score = total ? (n.proved + n.explored * 0.6 + n.near * 0.15) / total : 0;
    return { title: guessTitle(raw), reqs: reqs, n: n, total: total, score: score, ctx: ctx };
  }
  function guessTitle(raw) {
    var lines = raw.split(/\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    var first = lines[0] || '';
    return first.length > 3 && first.length <= 90 ? first.replace(/[#*_]/g, '').trim() : null;
  }
  function has(txt, re) { return re.test(txt); }
  function context(raw, txt) {
    var out = [], A = ME.availability;
    // Poste
    var track = null;
    var ai = has(txt, /\b(ml engineer|machine learning engineer|mlops|ai engineer|ingenieur ia|ingenieur ml|ingenieur en ia|ingenieur intelligence artificielle|llm engineer|applied scientist|ai software engineer|software engineer, ai|software engineer ai|ingenieur logiciel ia|ingenieur logiciel en ia|ingenieur logiciel specialise en ia)\b/);
    if (has(txt, /\b(sre|site reliability|devops|platform engineer|ingenieur plateforme|infrastructure|infra|cloud engineer|ingenieur cloud|ingenieur systeme|system engineer|systems engineer)\b/)) track = 'infra';
    if (has(txt, /\b(back[- ]?end|backend)\b/)) track = track === 'infra' ? 'both' : 'backend';
    if (!track && has(txt, /\b(full[- ]?stack)\b/)) track = 'full';
    if (!track && has(txt, /\b(data engineer|ingenieur data|ingenieur de donnees|analytics engineer)\b/)) track = 'data';
    if (!track && has(txt, /\b(front[- ]?end|frontend|ui engineer)\b/)) track = 'front';
    // un poste d'IA l'emporte : c'est sa spécialité
    if (ai) track = 'ml';
    var TR = {
      infra: ['mid', t('Infrastructure: I work with it every day, but my specialty is AI.', 'Infrastructure : j\'y travaille tous les jours, mais ma spécialité, c\'est l\'IA.')],
      backend: ['mid', t('Backend: solid experience (Nest.js, FastAPI, PostgreSQL), but my specialty is AI.', 'Backend : une vraie expérience (Nest.js, FastAPI, PostgreSQL), mais ma spécialité, c\'est l\'IA.')],
      both: ['mid', t('Backend and infrastructure: solid experience, but my specialty is AI.', 'Backend et infrastructure : une vraie expérience, mais ma spécialité, c\'est l\'IA.')],
      full: ['mid', t('Full-stack: done it at Etayage; my specialty today is AI.', 'Fullstack : je l\'ai fait chez Etayage ; ma spécialité aujourd\'hui, c\'est l\'IA.')],
      data: ['mid', t('Data engineering: close to my work (sync pipelines, PostgreSQL, a data hackathon podium), not my exact title.', 'Data engineering : proche de mon travail (pipelines de synchro, PostgreSQL, un podium en hackathon data), pas mon intitulé exact.')],
      ml: ['ok', t('AI / ML engineering: exactly my specialty (hackathon 3rd prize, reinforcement learning, LLMs in ImpactCV).', 'IA / ML : exactement ma spécialité (3e prix en hackathon, apprentissage par renforcement, LLM dans ImpactCV).')],
      front: ['mid', t('Front end: I\'ve shipped Next.js and React, but my specialty is AI.', 'Front-end : j\'ai livré du Next.js et du React, mais ma spécialité, c\'est l\'IA.')]
    };
    if (track) out.push({ k: t('Role', 'Poste'), s: TR[track][0], v: TR[track][1] });

    // Contrat
    if (has(txt, /\b(alternance|alternant|apprenti|apprentissage|apprenticeship|work[- ]study|contrat pro)\b/)) out.push({ k: t('Contract', 'Contrat'), s: 'no', v: t('Work-study: mine ends in September 2027. I\'m looking for a full-time role (CDI) after that.', 'Alternance : la mienne se termine en septembre 2027. Je cherche ensuite un CDI.') });
    else if (has(txt, /\b(stage|stagiaire|internship|intern)\b/)) out.push({ k: t('Contract', 'Contrat'), s: 'no', v: t('Internship: I\'m looking for a full-time role (CDI) from September 2027.', 'Stage : je cherche un CDI à partir de septembre 2027.') });
    else if (has(txt, /\b(cdi|full[- ]time|permanent|temps plein)\b/)) out.push({ k: t('Contract', 'Contrat'), s: 'ok', v: t('Full-time, permanent: yes, from September 2027.', 'CDI : oui, dès septembre 2027.') });
    else if (has(txt, /\b(cdd|freelance|independant|fixed[- ]term)\b/)) out.push({ k: t('Contract', 'Contrat'), s: 'mid', v: t('I\'m looking for a full-time role (CDI); happy to talk.', 'Je cherche un CDI ; parlons-en.') });

    // Démarrage
    if (has(txt, /\b(asap|des que possible|immediat|immediatement|immediately|as soon as possible)\b/)) out.push({ k: t('Start', 'Démarrage'), s: 'mid', v: t('Available from September 2027, when I graduate.', 'Disponible à partir de septembre 2027, à la fin de mon MSc.') });
    else out.push({ k: t('Start', 'Démarrage'), s: 'ok', v: t('Available from September 2027.', 'Disponible dès septembre 2027.') });

    // Lieu
    var cities = ['rennes', 'paris', 'lyon', 'nantes', 'lille', 'bordeaux', 'toulouse', 'marseille', 'brest', 'roubaix', 'strasbourg', 'nice', 'montpellier', 'grenoble', 'sophia antipolis', 'london', 'londres', 'berlin', 'amsterdam', 'dublin', 'bruxelles', 'brussels', 'geneve', 'geneva', 'luxembourg', 'dakar'];
    var found = cities.filter(function (c) { return aliasRe(c).test(txt); });
    var remote = has(txt, /\b(teletravail|remote|hybride|hybrid|full remote|a distance)\b/);
    if (found.indexOf('rennes') >= 0) out.push({ k: t('Location', 'Lieu'), s: 'ok', v: t('Rennes: I live there.', 'Rennes : j\'y vis.') });
    else if (remote) out.push({ k: t('Location', 'Lieu'), s: 'ok', v: t('Remote or hybrid: works from Rennes.', 'Télétravail ou hybride : compatible depuis Rennes.') });
    else if (found.length) out.push({ k: t('Location', 'Lieu'), s: 'mid', v: t('I\'m based in Rennes; ', 'Je suis basé à Rennes ; ') + cap(found[0]) + t(' is worth a conversation.', ' : parlons-en.') });

    // Langues
    var en = has(txt, /\b(anglais|english)\b/), fr = has(txt, /\b(francais|french)\b/);
    if (en || fr) out.push({ k: t('Languages', 'Langues'), s: 'ok', v: [fr ? t('French: native', 'Français : natif') : null, en ? t('English: fluent', 'Anglais : courant') : null].filter(Boolean).join(' · ') });

    // Séniorité
    var yrs = 0, re = /(\d{1,2})\s*\+?\s*(ans|an|years|year|yrs|annees)\b/g, m;
    while ((m = re.exec(txt))) { var v = +m[1]; if (v > yrs && v <= 15) yrs = v; }
    if (has(txt, /\b(junior|jeune diplome|jeunes diplomes|new grad|graduate|debutant|debutants|entry[- ]level|sortie d ecole)\b/)) out.push({ k: t('Seniority', 'Séniorité'), s: 'ok', v: t('New graduate (MSc 2027), in companies since 2023: internships, then work-study.', 'Jeune diplômé (MSc 2027), en entreprise depuis 2023 : stages, puis alternance.') });
    else if (yrs >= 3 || has(txt, /\b(senior|lead|staff|principal|confirme|experimente)\b/)) out.push({ k: t('Seniority', 'Séniorité'), s: 'mid', v: (yrs ? t(yrs + '+ years asked. ', yrs + ' ans demandés. ') : '') + t('I graduate in 2027, with company experience since 2023 (internships, then work-study).', 'Je suis diplômé en 2027, avec de l\'expérience en entreprise depuis 2023 (stages, puis alternance).') });
    else if (yrs) out.push({ k: t('Seniority', 'Séniorité'), s: 'ok', v: t(yrs + ' year(s) asked: in companies since 2023.', yrs + ' an(s) demandé(s) : en entreprise depuis 2023.') });
    return out;
  }
  function cap(s) { return s.replace(/(^|\s)\S/g, function (c) { return c.toUpperCase(); }); }

  /* ───────── Rendu ───────── */
  var LEVEL = function (l) { return { daily: t('daily', 'au quotidien'), solid: t('solid', 'solide'), explored: t('explored', 'exploré') }[l] || ''; };
  function verdict(a) {
    if (!a.total) return [t('Nothing technical detected', 'Rien de technique repéré'), t('Paste the full offer, with its stack and requirements.', 'Collez l\'offre complète, avec sa stack et ses exigences.')];
    var s = a.score;
    var head = s >= 0.75 ? t('Strong match', 'Très bonne correspondance') : s >= 0.55 ? t('Good match', 'Bonne correspondance') : s >= 0.3 ? t('Partial match', 'Correspondance partielle') : t('Weak match', 'Correspondance faible');
    var sub = t(a.total + ' requirements found: ' + a.n.proved + ' proven, ' + a.n.explored + ' explored, ' + a.n.near + ' not yet.',
      a.total + ' exigences repérées : ' + a.n.proved + ' prouvées, ' + a.n.explored + ' explorées, ' + a.n.near + ' pas encore.');
    return [head, sub];
  }
  function render(a) {
    last = a;
    var out = $('#result'); out.hidden = false;
    var v = verdict(a);
    $('#v-head').textContent = v[0];
    $('#v-sub').textContent = v[1];
    $('#v-title').textContent = a.title ? '« ' + a.title + ' »' : '';
    // Barre
    var bar = $('#v-bar'); bar.innerHTML = '';
    ['proved', 'explored', 'near'].forEach(function (k) { if (a.n[k]) { var i = document.createElement('i'); i.className = k; i.style.flexGrow = a.n[k]; bar.appendChild(i); } });
    // Contexte
    $('#ctx').innerHTML = a.ctx.map(function (c) {
      return '<li class="' + c.s + '"><span class="mono k">' + esc(c.k) + '</span><span class="v">' + esc(c.v) + '</span></li>';
    }).join('');
    wiring(a);
    // Cartes
    var groups = { proved: [], explored: [], near: [] };
    a.reqs.forEach(function (r) { groups[r.status].push(r); });
    var H = { proved: t('Proven', 'Prouvé'), explored: t('Explored', 'Exploré'), near: t('Not yet', 'Pas encore') };
    $('#cards').innerHTML = ['proved', 'explored', 'near'].filter(function (k) { return groups[k].length; }).map(function (k) {
      return '<section class="grp ' + k + '"><h3 class="mono">' + H[k] + ' <span>' + groups[k].length + '</span></h3><div class="cardz">' + groups[k].map(card).join('') + '</div></section>';
    }).join('');
    $$('#cards .card').forEach(function (c) {
      c.addEventListener('pointerenter', function () { focusReq(c.dataset.id); });
      c.addEventListener('pointerleave', function () { focusReq(null); });
    });
    try { sessionStorage.setItem('match:v1', JSON.stringify({ title: a.title, at: Date.now(), reqs: a.reqs.map(function (r) { return { id: r.id, name: r.name, status: r.status }; }) })); } catch (e) {}
    $('#mail').href = 'mailto:' + ME.person.contact.email + '?subject=' + encodeURIComponent((a.title || t('Your role', 'Votre offre')) + ' · ' + ME.person.name) +
      '&body=' + encodeURIComponent(t('Hello Abdou,\n\nI ran our offer through your match tool and would like to talk.\n\n', 'Bonjour Abdou,\n\nJ\'ai passé notre offre dans votre outil Match et j\'aimerais en parler.\n\n'));
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) out.scrollIntoView(); else out.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function evLabel(id) { var e = IDX.ev[id]; return e ? L(e.title) : id; }
  function card(r) {
    var body = '';
    if (r.status === 'near') {
      body = '<p>' + t('Not in production yet. Closest in my work: ', 'Pas encore en production. Le plus proche dans mon parcours : ') +
        r.near.map(function (s) { return '<b>' + esc(L(s.name)) + '</b> <span class="lv">' + LEVEL(s.level) + '</span>'; }).join(', ') + '.</p>';
    } else {
      body = r.proof ? '<p>' + esc(r.proof) + '</p>' : '';
    }
    var evs = r.evidence.slice(0, 4).map(function (id) {
      var e = IDX.ev[id]; if (!e) return '';
      return '<a class="ev mono" href="' + esc(e.link || '#') + '"' + (/^http/.test(e.link || '') ? ' target="_blank" rel="noopener"' : '') + '>' + esc(L(e.title)) + ' <span>' + esc(e.when) + '</span></a>';
    }).join('');
    return '<article class="card ' + r.status + '" data-id="' + esc(r.id) + '"><header><b>' + esc(r.name) + '</b>' + (r.level ? '<span class="lv mono">' + LEVEL(r.level) + '</span>' : '') + '</header>' + body + (evs ? '<div class="evs">' + evs + '</div>' : '') + '</article>';
  }

  // Le câblage : exigences à gauche, preuves à droite
  function wiring(a) {
    var svg = $('#wire'); svg.innerHTML = '';
    var reqs = a.reqs.slice(0, 16);
    var evIds = [];
    reqs.forEach(function (r) { r.evidence.forEach(function (e) { if (evIds.indexOf(e) < 0) evIds.push(e); }); });
    var order = { exp: 0, comp: 1, proj: 2 };
    evIds.sort(function (x, y) { return order[IDX.ev[x].kind] - order[IDX.ev[y].kind]; });
    var W = 760, row = 30, top = 24, H = Math.max(reqs.length, evIds.length) * row + top * 2;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    var ly = function (i, n) { return top + (H - top * 2 - (n - 1) * row) / 2 + i * row; };
    var X1 = 250, X2 = 510;
    var gL = el('g', { class: 'links' }), gN = el('g', { class: 'labels' });
    svg.appendChild(gL); svg.appendChild(gN);
    var pos = {}; evIds.forEach(function (e, i) { pos[e] = ly(i, evIds.length); });
    reqs.forEach(function (r, i) {
      var y = ly(i, reqs.length);
      r.evidence.forEach(function (e, k) {
        if (pos[e] == null) return;
        var p = el('path', { d: 'M' + X1 + ' ' + y + ' C' + (X1 + 120) + ' ' + y + ' ' + (X2 - 120) + ' ' + pos[e] + ' ' + X2 + ' ' + pos[e], class: 'ln ' + r.status, 'data-r': r.id, 'data-e': e });
        p.style.animationDelay = (i * 40 + k * 25) + 'ms';
        gL.appendChild(p);
      });
      var g = el('g', { class: 'rq ' + r.status, 'data-r': r.id });
      g.appendChild(el('circle', { cx: X1, cy: y, r: 4.5 }));
      var tx = el('text', { x: X1 - 14, y: y + 4, 'text-anchor': 'end' }); tx.textContent = r.name.length > 27 ? r.name.replace(/\s*\(.*\)$/, '').slice(0, 27) : r.name; g.appendChild(tx);
      var st = el('text', { x: 12, y: y + 4, class: 'st' }); st.textContent = r.status === 'proved' ? '●' : r.status === 'explored' ? '◐' : '○'; g.appendChild(st);
      gN.appendChild(g);
      g.addEventListener('pointerenter', function () { focusReq(r.id); }); g.addEventListener('pointerleave', function () { focusReq(null); });
    });
    evIds.forEach(function (e) {
      var g = el('g', { class: 'evn ' + IDX.ev[e].kind, 'data-e': e }), y = pos[e];
      g.appendChild(el('circle', { cx: X2, cy: y, r: 5 }));
      var tx = el('text', { x: X2 + 14, y: y + 4 }); var lb = L(IDX.ev[e].title); tx.textContent = lb.length > 34 ? lb.slice(0, 33) + '…' : lb; g.appendChild(tx);
      gN.appendChild(g);
      g.addEventListener('pointerenter', function () { focusEv(e); }); g.addEventListener('pointerleave', function () { focusReq(null); });
    });
    $('#wire-more').textContent = a.reqs.length > reqs.length ? t('+ ' + (a.reqs.length - reqs.length) + ' more below', '+ ' + (a.reqs.length - reqs.length) + ' autres plus bas') : '';
  }
  function el(n, at) { var e = document.createElementNS(NS, n); for (var k in at) e.setAttribute(k, at[k]); return e; }
  function focusReq(id) {
    var svg = $('#wire'); svg.classList.toggle('focus', !!id);
    $$('.ln', svg).forEach(function (p) { p.classList.toggle('on', p.dataset.r === id); });
    var evs = {}; $$('.ln.on', svg).forEach(function (p) { evs[p.dataset.e] = 1; });
    $$('.rq', svg).forEach(function (g) { g.classList.toggle('on', g.dataset.r === id); });
    $$('.evn', svg).forEach(function (g) { g.classList.toggle('on', !!evs[g.dataset.e]); });
    $$('#cards .card').forEach(function (c) { c.classList.toggle('on', c.dataset.id === id); });
  }
  function focusEv(e) {
    var svg = $('#wire'); svg.classList.add('focus');
    var rs = {};
    $$('.ln', svg).forEach(function (p) { var on = p.dataset.e === e; p.classList.toggle('on', on); if (on) rs[p.dataset.r] = 1; });
    $$('.rq', svg).forEach(function (g) { g.classList.toggle('on', !!rs[g.dataset.r]); });
    $$('.evn', svg).forEach(function (g) { g.classList.toggle('on', g.dataset.e === e); });
  }

  /* ───────── Résumé à copier ───────── */
  function summaryText(a) {
    var lines = [ME.person.name + ' · ' + L(ME.person.title), t('Available: full-time (CDI) from September 2027, based in Rennes', 'Disponible : CDI dès septembre 2027, basé à Rennes'), ''];
    if (a.title) lines.push(t('Offer: ', 'Offre : ') + a.title);
    lines.push(verdict(a)[0] + ' · ' + verdict(a)[1], '');
    a.reqs.forEach(function (r) {
      var tag = r.status === 'proved' ? '[✓]' : r.status === 'explored' ? '[~]' : '[ ]';
      var why = r.status === 'near' ? t('closest: ', 'le plus proche : ') + r.near.map(function (s) { return L(s.name); }).join(', ') : (r.proof || '');
      lines.push(tag + ' ' + r.name + (why ? ' · ' + why : ''));
    });
    lines.push('', ME.person.contact.email + ' · ' + ME.person.contact.site);
    return lines.join('\n');
  }

  /* ───────── Page ───────── */
  var toastEl = $('#toast'), toastTimer;
  function toast(msg) { toastEl.textContent = msg; toastEl.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 1900); }
  function setLang(v) { root.dataset.lang = v; root.lang = v; localStorage.setItem('lang', v); if (last) render(analyse($('#jd').value)); $('#jd').placeholder = $('#jd').dataset[v]; }
  $('#lang-toggle').addEventListener('click', function () { setLang(lang() === 'en' ? 'fr' : 'en'); });
  $('#jd').placeholder = $('#jd').dataset[lang()];
  addEventListener('scroll', function () { root.classList.toggle('scrolled', scrollY > 20); }, { passive: true });

  function run() {
    var v = $('#jd').value.trim();
    if (v.length < 20) { toast(t('Paste a job offer first', 'Collez d\'abord une offre')); $('#jd').focus(); return; }
    render(analyse(v));
  }
  $('#go').addEventListener('click', run);
  $('#jd').addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) run(); });
  $$('[data-sample]').forEach(function (b) {
    b.addEventListener('click', function () { $('#jd').value = SAMPLES[b.dataset.sample][lang()]; run(); });
  });
  $('#copy').addEventListener('click', function () {
    if (!last) return;
    var s = summaryText(last);
    var ok = function () { toast(t('Summary copied ✓', 'Résumé copié ✓')); };
    if (navigator.clipboard) navigator.clipboard.writeText(s).then(ok, function () { toast(t('Copy failed', 'Copie impossible')); }); else toast(t('Copy failed', 'Copie impossible'));
  });

  fetch('api/me.json').then(function (r) { return r.json(); }).then(function (me) {
    ME = me; IDX = build(me);
    $$('.lex-n').forEach(function (b) { b.textContent = me.skills.length; }); $$('.mkt-n').forEach(function (b) { b.textContent = me.market.length; });
    $('#go').disabled = false;
    var q = new URLSearchParams(location.search).get('q');
    if (q) { $('#jd').value = q; render(analyse(q)); }
  }).catch(function () { toast(t('Could not load the data', 'Impossible de charger les données')); });
})();
