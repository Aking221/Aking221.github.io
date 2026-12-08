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

  /* ───────── Rendu (page v4) : une ligne par exigence, reliée à sa preuve ───────── */
  var LEVEL = function (l) { return { daily: t('every day', 'au quotidien'), solid: t('solid', 'solide'), explored: t('explored', 'exploré') }[l] || ''; };
  var C = { proved: 'var(--ok)', explored: 'var(--warn)', near: 'var(--no)' };
  function verdict(a) {
    if (!a.total) return [t('Nothing technical detected', 'Rien de technique repéré'), t('Paste the full offer, with its stack and requirements.', 'Collez l\'offre complète, avec sa stack et ses exigences.')];
    var s = a.score;
    var head = s >= 0.75 ? t('Strong match', 'Très bonne correspondance') : s >= 0.55 ? t('Good match', 'Bonne correspondance') : s >= 0.3 ? t('Partial match', 'Correspondance partielle') : t('Weak match', 'Correspondance faible');
    var sub = t(a.total + ' requirements found: ' + a.n.proved + ' proven, ' + a.n.explored + ' explored, ' + a.n.near + ' not yet.',
      a.total + ' exigences repérées : ' + a.n.proved + ' prouvées, ' + a.n.explored + ' explorées, ' + a.n.near + ' pas encore.');
    return [head, sub];
  }
  function evLinks(ids) {
    return ids.slice(0, 4).map(function (id) {
      var e = IDX.ev[id]; if (!e) return '';
      var ext = /^http/.test(e.link || '');
      return e.link ? '<a class="link" href="' + esc(e.link) + '"' + (ext ? ' rel="noopener"' : '') + '>' + esc(L(e.title)) + '</a>' : esc(L(e.title));
    }).filter(Boolean).join(', ');
  }
  function row(r) {
    var body;
    if (r.status === 'near') {
      body = t('Not yet. The closest things I have: ', 'Pas encore. Le plus proche que j\'ai : ') + r.near.map(function (s) { return esc(L(s.name)) + ' (' + LEVEL(s.level) + ')'; }).join(', ') + '.';
    } else {
      var ev = evLinks(r.evidence);
      body = (r.status === 'explored' ? '<b>' + t('Explored:', 'Exploré :') + '</b> ' : '<b>' + LEVEL(r.level) + ' ·</b> ') + esc(r.proof || '') + (ev ? ' <span class="ev">' + ev + '</span>' : '');
    }
    return '<div class="row' + (r.status === 'near' ? ' no' : '') + '" style="--c:' + C[r.status] + '" data-reveal><span class="req"><i></i>' + esc(r.name) + '</span><span class="wire fill"></span><p>' + body + '</p></div>';
  }
  function render(a, quiet) {
    last = a;
    var out = $('#result'); out.hidden = false;
    var v = verdict(a), cov = a.n.proved + a.n.explored;
    $('#v-head').textContent = v[0] + (a.title ? ' · « ' + a.title + ' »' : '');
    $('#score').innerHTML = '<span>' + cov + '</span><small> ' + t('of', 'sur') + ' ' + a.total + ' ' + t('covered', 'couvertes') + '</small>';
    $('#bar').innerHTML = ['proved', 'explored', 'near'].filter(function (k) { return a.n[k]; }).map(function (k, i) { return '<i class="fill" style="--f:' + a.n[k] + ';--c:' + C[k] + ';--i:' + i * 2 + '"></i>'; }).join('');
    $('#legend').innerHTML = '<span><i style="--c:var(--ok)"></i>' + a.n.proved + ' ' + t('proven', 'prouvées') + '</span><span><i style="--c:var(--warn)"></i>' + a.n.explored + ' ' + t('explored', 'explorées') + '</span><span><i style="--c:var(--no)"></i>' + a.n.near + ' ' + t('not yet', 'pas encore') + '</span>';
    $('#v-sub').textContent = v[1];
    $('#rows').innerHTML = a.reqs.map(row).join('');
    try { sessionStorage.setItem('match:v1', JSON.stringify({ title: a.title, at: Date.now(), reqs: a.reqs.map(function (r) { return { id: r.id, name: r.name, status: r.status }; }) })); } catch (e) {}
    $('#mail').href = 'mailto:' + ME.person.contact.email + '?subject=' + encodeURIComponent((a.title || t('Your role', 'Votre offre')) + ' · ' + ME.person.name) +
      '&body=' + encodeURIComponent(t('Hello Abdou,\n\nI ran our offer through your match tool and would like to talk.\n\n', 'Bonjour Abdou,\n\nJ\'ai passé notre offre dans votre outil Match et j\'aimerais en parler.\n\n'));
    var els = $$('[data-reveal], .fill', out);
    if (quiet || !window.GoldenHour) { els.forEach(function (el) { el.classList.add('in'); }); return; }
    els.forEach(function (el) { el.classList.remove('in'); });
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) out.scrollIntoView(); else out.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(function () { els.forEach(function (el) { window.GoldenHour.seen(el); }); }, 450);
  }

  /* ───────── Résumé à copier ───────── */
  function summaryText(a) {
    var lines = [ME.person.name + ' · ' + L(ME.person.title), t('Available: full-time from September 2027, based in Rennes', 'Disponible : CDI dès septembre 2027, basé à Rennes'), ''];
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
  var box = $('#offer'), form = $('#form');
  function run() {
    var v = box.value.trim();
    if (v.length < 20) { $('#hint').textContent = t('Paste a job offer first.', 'Collez d\'abord une offre.'); box.focus(); return; }
    $('#hint').textContent = '';
    root.classList.add('is-scanning');
    setTimeout(function () { root.classList.remove('is-scanning'); render(analyse(v)); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 900);
  }
  form.addEventListener('submit', function (e) { e.preventDefault(); run(); });
  box.addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); } });
  $$('[data-sample]').forEach(function (b) {
    b.addEventListener('click', function () {
      $$('[data-sample]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      box.value = SAMPLES[b.dataset.sample][lang()]; run();
    });
  });
  $('#copy').addEventListener('click', function () {
    if (!last) return;
    var b = this, was = b.innerHTML, done = function (msg) { b.textContent = msg; setTimeout(function () { b.innerHTML = was; }, 1900); };
    if (navigator.clipboard) navigator.clipboard.writeText(summaryText(last)).then(function () { done(t('Summary copied ✓', 'Résumé copié ✓')); }, function () { done(t('Copy failed', 'Copie impossible')); });
    else done(t('Copy failed', 'Copie impossible'));
  });
  /* the language toggle re-renders the result in the other language */
  $$('[data-lang-toggle]').forEach(function (b) { b.addEventListener('click', function () { setTimeout(function () { if (last) render(analyse(box.value), true); }, 0); }); });

  fetch('api/me.json').then(function (r) { return r.json(); }).then(function (me) {
    ME = me; IDX = build(me);
    $$('.lex-n').forEach(function (b) { b.textContent = me.skills.length; }); $$('.mkt-n').forEach(function (b) { b.textContent = me.market.length; });
    $('#check').disabled = false;
    var q = new URLSearchParams(location.search).get('q');
    if (q) { box.value = q; render(analyse(q), true); }
  }).catch(function () { $('#hint').textContent = t('Could not load the data.', 'Impossible de charger les données.'); });
})();
