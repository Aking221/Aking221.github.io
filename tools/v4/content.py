"""Page parts built from api/me.json, for the {{ ... }} expressions of tools/v4/pages. Loaded by build.py."""
import math
import re


def km():
    o, l = me['person']['origin'], me['person']['location']
    p1, p2, dl = math.radians(o['lat']), math.radians(l['lat']), math.radians(l['lon'] - o['lon'])
    return 6371.0 * math.acos(math.sin(p1) * math.sin(p2) + math.cos(p1) * math.cos(p2) * math.cos(dl))


def num(n, lang): return '{:,}'.format(n).replace(',', ' ' if lang == 'fr' else ',')


CHAPTERS = [('me', 'who I am', 'qui je suis', 'Who I am', 'Qui je suis'), ('journey', 'the road', 'la route', 'Dakar → Rennes', 'Dakar → Rennes'),
            ('decisions', 'decisions', 'décisions', 'Decisions', 'Décisions'), ('ovh', 'OVHcloud', 'OVHcloud', 'OVHcloud', 'OVHcloud'),
            ('projects', 'projects', 'projets', 'Projects', 'Projets'), ('arena', 'hackathons', 'hackathons', 'Hackathons', 'Hackathons'),
            ('offduty', 'discipline', 'discipline', 'Discipline', 'Discipline'), ('contact', "what's next, with you", 'la suite, avec vous', 'Contact', 'Contact')]


def rail():
    return ''.join('<a href="#%s"%s>%02d %s</a>' % (k, ' class="is-here"' if i == 0 else '', i + 1, L(esc(en), esc(fr))) for i, (k, _, _, en, fr) in enumerate(CHAPTERS))


def story_ticker():
    one = ''.join('<span>%s</span>' % L(esc(en), esc(fr)) for _, _, _, en, fr in CHAPTERS)
    return one + one


def eyebrow(k):
    i = [c[0] for c in CHAPTERS].index(k); c = CHAPTERS[i]
    return '%02d · %s' % (i + 1, L(esc(c[1]), esc(c[2])))


def scrollcue():
    words = sum(len(str(v).split()) for v in walk_en(me))
    mins = max(1, round(words / 230 / 2))     # the page shows about half of me.json
    return L('%s parts · %s minutes of reading' % (nwords(len(CHAPTERS), 'en'), nwords(min(mins, 10), 'en')),
             '%s parties · %s minutes de lecture' % (nwords(len(CHAPTERS), 'fr'), nwords(min(mins, 10), 'fr')))


def walk_en(o):
    if isinstance(o, dict):
        if set(o) == {'en', 'fr'}: yield o['en']; return
        for v in o.values(): yield from walk_en(v)
    elif isinstance(o, list):
        for v in o: yield from walk_en(v)


def facts():
    ovh = find('experience', 'ovh'); ep = find('education', 'epitech')
    langs = me['person']['languages']
    rows = [(('role', 'rôle'), bi(me['person']['title'])),
            (('company', 'entreprise'), esc(ovh['org'])),
            (('school', 'école'), esc("%s · MSc '%s" % (ep['org'], ep['end'][2:]))),
            (('languages', 'langues'), L(esc(' · '.join('%s %s' % (x['name']['en'], x['level']['en']) for x in langs)), esc(' · '.join('%s %s' % (x['name']['fr'], x['level']['fr']) for x in langs))))]
    return ''.join('<li><span>%s</span><span>%s</span></li>' % (L(*k), v) for k, v in rows)


def story_tiles():
    out = []
    for i, p in enumerate(me['home']['proofs']):
        if i == 2:
            k = int(round(km(), -3))
            out.append('<li><b>≈ <span data-count="%d">%s</span><span class="u">km</span></b><small>%s</small></li>' % (k, L(num(k, 'en'), num(k, 'fr')), L('from %s to %s' % (me['person']['origin']['city'], me['person']['location']['city']), 'de %s à %s' % (me['person']['origin']['city'], me['person']['location']['city']))))
        big = ('<span data-count="%d">%s</span>' % (p['count'], p['value']['en'])) if p.get('count') else bi(p['value'])
        out.append('<li><b>%s<span class="u">%s</span></b><small>%s</small></li>' % (big, bi(p['unit']), bi(p['label'])))
    return '\n          '.join(out)


def road():
    out = []
    for s in me['site']['story']['road']:
        out.append('<div class="stop%s" data-reveal="left"><div class="card"><span class="yr">%s</span><p class="label">%s</p><h3 class="h3">%s</h3><p>%s</p></div></div>'
                   % (' next' if s.get('next') else '', s['year'], bi(s['label']), bi(s['title']), bi(s['text'])))
    return '\n          '.join(out)


def story_decisions():
    # owner's rule: OVHcloud only in the most general terms, so its decision record stays off the page
    return [a for a in me['decisions'] if 'CMDB' not in a['title']['en']]


def adrs():
    out = []
    for a in story_decisions():
        out.append('<article class="card" data-reveal><p class="id">%s · %s<br /><b>%s</b></p><div><h3 class="h3">%s</h3><dl><dt>%s</dt><dd>%s</dd><dt>%s</dt><dd>%s</dd><dt>%s</dt><dd>%s</dd></dl></div></article>'
                   % (a['id'], a['year'], L(a['status'], {'accepted': 'acceptée'}.get(a['status'], a['status'])), bi(a['title']),
                      L('context', 'contexte'), bi(a['context']), L('decision', 'décision'), bi(a['decision']), L('result', 'résultat'), bi(a['consequences'])))
    return '\n          '.join(out)


def ovh_steps():
    return ''.join('<li data-reveal>%s</li>' % bi(s) for s in find('experience', 'ovh')['steps'])


SKILL = None
def skill_name(sid):
    global SKILL
    if SKILL is None: SKILL = {s['id']: s for s in me['skills']}
    s = SKILL.get(sid); n = s['name'] if s else sid
    return n if isinstance(n, str) else n['en']


def projects():
    out = []
    ps = [p for p in me['projects'] if p['id'] != 'jobboard']
    ps.sort(key=lambda p: {'crash': 0, 'impactcv': 2}.get(p['id'], 1))   # the wide card goes to the project the page can say most about
    for i, p in enumerate(ps):
        if p['id'] == 'impactcv':   # owner's rule: for ImpactCV, only the test count and the CI
            out.append('<article class="card%s" data-reveal="zoom"><p class="label">%s · %s</p><h3 class="h3">%s</h3><p>%s</p></article>'
                       % (' wide' if i == 0 else '', p['when'], bi(p['kind']), esc(p['name']), L('About 475 automated tests, run by its CI on every push. The code is not public.', 'Environ 475 tests automatiques, lancés par sa CI à chaque push. Le code n’est pas public.')))
            continue
        chips = ''.join('<span class="chip">%s</span>' % esc(skill_name(s)) for s in p['skills'][:4 if i == 0 else 2])
        more = ''
        if p['id'] == 'crash': more = '<a class="link" href="case.html" %s>%s <span class="arrow">→</span></a>' % (A('data-curtain', 'In the rain', 'Sous la pluie'), L('Read the case study', "Lire l'étude de cas"))
        out.append('<article class="card%s" data-reveal="zoom"><p class="label">%s · %s</p><h3 class="h3">%s</h3><p>%s</p><div class="chips">%s</div>%s</article>'
                   % (' wide' if i == 0 else '', p['when'], bi(p['kind']), esc(p['name']), bi(p['summary']), chips, more))
    return '\n          '.join(out)


def podiums():
    out = []
    for c in sorted(me['competitions'], key=lambda c: c['date'], reverse=True):
        r = c['rank']; big = r.split()[0]; digit = ''.join(ch for ch in big if ch.isdigit())
        small_en = big[len(digit):] + ' ' + ' '.join(r.split()[1:])
        small_fr = {'3rd of 92': 'e sur 92', '3rd prize': 'e prix'}.get(r, small_en)
        if c.get('demo'): link = '<a class="link" href="%s" %s>%s <span class="arrow">→</span></a>' % (c['demo'], A('data-curtain', 'Replay', 'Décodeur'), L('Replay it in your browser, byte for byte', 'Rejouez-le dans votre navigateur, octet pour octet'))
        else: link = '<a class="link" href="%s" rel="noopener">%s <span class="arrow">↗</span></a>' % (esc(c['link']), L('Read the Élysée announcement', "Lire l'annonce de l'Élysée"))
        out.append('<article class="card" data-reveal><p class="rank">%s<small>%s</small></p><h3 class="h3">%s</h3><p>%s</p><p>%s</p></article>'
                   % (digit, L(esc(small_en.strip()), esc(small_fr)), bi(c['name']), bi(c['summary']), link))
    return '\n          '.join(out)


def loop():
    return ''.join('<li class="card" data-reveal><b>%s</b><p>%s</p></li>' % (bi(x['name']), L(esc(x['note']['en'][:1].upper() + x['note']['en'][1:] + '.'), esc(x['note']['fr'][:1].upper() + x['note']['fr'][1:] + '.'))) for x in me['discipline'])


def mail(): return 'mailto:' + me['person']['contact']['email']


# ───────── case study: the real data of Crash & Learn (tools/v4/crash/make_case.py → tools/v4/data/case.json) ─────────
import json as _json
CASE = _json.loads((HERE / 'data' / 'case.json').read_text(encoding='utf-8'))
RACE = CASE['race']
HOLD_S = 3.0                 # the rain run stops on the impact this long before it loops
CAR = 0.62                   # car drawn this many times its kit size
C = me['site']['case']


def _pc(v): return ('%.2f' % v).rstrip('0').rstrip('.')


def case_timing(mode):
    m = RACE[mode]; total = m['seconds'] + (HOLD_S if mode == 'rain' else 1.0)
    return m, total, m['seconds'] / total


def case_css():
    out = ['.race { %s }' % ' '.join('--lap-%s: path("%s");' % (k, RACE[k]['d']) for k in ('dry', 'rain', 'fixed'))]
    for mode in ('dry', 'rain', 'fixed'):
        m, total, k = case_timing(mode)
        stops = ' '.join('%s%% { offset-distance: %s%%; }' % (_pc(t * k), _pc(o)) for t, o in m['stops'])
        out.append('@keyframes drive-%s { %s 100%% { offset-distance: 100%%; } }' % (mode, stops))
        out.append('html.js .race[data-mode="%s"] .car { offset-path: var(--lap-%s); animation: drive-%s %.2fs linear infinite; }' % (mode, mode, mode, total))
        out.append('.race[data-mode="%s"] .car { offset-path: var(--lap-%s); offset-distance: %s; }' % (mode, mode, '100%' if mode == 'rain' else '78.6%'))
    n = len(RACE['angles'])
    for mode in ('dry', 'rain'):
        m, total, k = case_timing(mode)
        for r in range(n):
            out.append('@keyframes see-%s-%d { %s }' % (mode, r + 1, ' '.join('%s%% { height: %d%%; }' % (_pc(t * k), round(v[r] * 100)) for t, v in m['bars']) + ' 100%% { height: %d%%; }' % round(m['bars'][-1][1][r] * 100)))
        out.append(' '.join('html.js .race[data-mode="%s"] .sees i:nth-child(%d) b { animation: see-%s-%d %.2fs linear infinite; }' % (mode, r + 1, mode, r + 1, total) for r in range(n)))
    for mode in ('dry', 'rain', 'fixed'):
        out.append(' '.join('.race[data-mode="%s"] .sees i:nth-child(%d) b { height: %d%%; }' % (mode, r + 1, round(RACE[mode]['rest'][r] * 100)) for r in range(n)))
    m, total, k = case_timing('rain'); at = 100 * k
    out.append('@keyframes at-crash { 0%%, %s%% { opacity: 0; } %s%%, 100%% { opacity: 1; } }' % (_pc(at - .4), _pc(at)))
    out.append('html.js .race[data-mode="rain"] .sees .lie::after, html.js .race[data-mode="rain"] .sees .lie s, html.js .race[data-mode="rain"] .car .bad, html.js .race[data-mode="rain"] .bang { animation: at-crash %.2fs linear infinite; }' % total)
    out.append('@keyframes bang-pop { 0%%, %s%% { transform: scale(0); } %s%% { transform: scale(1.5) rotate(20deg); } %s%%, 100%% { transform: scale(1); } }' % (_pc(at - .3), _pc(at + 3), _pc(at + 8)))
    out.append('html.js .race[data-mode="rain"] .bang path { animation: bang-pop %.2fs linear infinite; }' % total)
    out.append('.bang { transform: translate(%spx, %spx); }' % tuple(RACE['rain']['crash']['xy']))
    return '\n'.join(out)


def case_car():
    """The orange car, drawn at CAR times the kit's size; the two rays that lied at the impact, at their real length (15 m)."""
    cr = RACE['rain']['crash']; scale = 1.4 * CAR; unit = RACE['track']['px_per_m'] / scale
    bad = ''.join('M10 0L%.1f %.1f' % (10 + cr['rays'][k][1] * unit * math.cos(math.radians(-cr['rays'][k][0])), cr['rays'][k][1] * unit * math.sin(math.radians(-cr['rays'][k][0]))) for k in cr['lies'])
    return ('<g class="car a"><g class="body"><g transform="scale(%.2f)"><path class="fan" d="M10 0L38.7 -78.9A84 84 0 0 1 38.7 78.9Z"/><path class="rays bad" d="%s"/>' % (scale, bad)
            + '<rect class="wheel" x="-11" y="-9.5" width="7" height="4" rx="1"/><rect class="wheel" x="5" y="-9.5" width="7" height="4" rx="1"/><rect class="wheel" x="-11" y="5.5" width="7" height="4" rx="1"/><rect class="wheel" x="5" y="5.5" width="7" height="4" rx="1"/>'
            + '<rect class="shell" x="-13" y="-7" width="26" height="14" rx="4.5" fill="#ff9a3d"/><rect x="0" y="-5" width="6" height="10" rx="2" fill="#0b0b0d" opacity=".72"/><circle class="lidar" cx="8" cy="0" r="2.2"/></g></g></g>')


def case_start():
    x, y = RACE['track']['start']; a = RACE['track']['start_dir'] + 90
    return '<path class="grid-line" d="M%.1f %.1fL%.1f %.1f"/>' % (x - 12 * math.cos(math.radians(a)), y - 12 * math.sin(math.radians(a)), x + 12 * math.cos(math.radians(a)), y + 12 * math.sin(math.radians(a)))


def case_bars():
    cr = RACE['rain']['crash']; out = []
    for k, ang in enumerate(RACE['angles']):
        if k in cr['lies']:
            out.append('<i class="lie"><b></b><s style="bottom:%d%%"></s></i>' % round(RACE['rain']['truth'][k] * 100))
        else:
            out.append('<i><b></b></i>')
    return ''.join(out)


def dots(rows, cls=''):
    return '<div class="dots%s" style="--cols:%d">%s</div>' % (cls, len(rows[0][1]), ''.join(''.join('<i class="ok"></i>' if ch == '1' else '<i></i>' for ch in s) for _, s in rows))


WEATHER = {'dry': ('Dry', 'Sec'), 'light': ('Light rain', 'Pluie légère'), 'heavy': ('Heavy rain', 'Pluie forte')}


def grid_block(key, n_label):
    out = []
    for w, rows in CASE['grids'][key]:
        n = sum(s.count('1') for _, s in rows); tot = sum(len(s) for _, s in rows)
        out.append('<div class="wx" role="img" %s><p><span>%s</span><b>%d</b> / %d</p>%s</div>'
                   % (A('aria-label', '%s: %d of %d races finished' % (WEATHER[w][0], n, tot), '%s : %d courses terminées sur %d' % (WEATHER[w][1], n, tot)), L(*WEATHER[w]), n, tot, dots(rows)))
    return ''.join(out)


def grid_table():
    head = '<tr><th>%s</th>%s</tr>' % (L('Track', 'Piste'), ''.join('<th>%s</th>' % L(*WEATHER[w]) for w, _ in CASE['grids']['before']))
    rows = []
    for key, lab in (('before', ('release 3', 'rendu 3')), ('after_same', ('release 6', 'rendu 6')), ('final', ('release 6, final test', 'rendu 6, épreuve finale'))):
        for i, (t, _) in enumerate(CASE['grids'][key][0][1]):
            rows.append('<tr><td>%s · %s</td>%s</tr>' % (t, L(*lab), ''.join('<td>%d / %d</td>' % (g[i][1].count('1'), len(g[i][1])) for _, g in CASE['grids'][key])))
    return '<table>' + head + ''.join(rows) + '</table>'


def total(key, w=None):
    return sum(s.count('1') for ww, rows in CASE['grids'][key] if w in (None, ww) for _, s in rows)


REJECTED = [  # since release 6, from docs/drivers/driver1/journal.md; each judged by a rule committed before its races
    ('17da92e', '2026-10-09', ('Stronger wall penalty', 'Pénalité de mur renforcée'), ('896 and 973 races finished of 1,080, against 960; fewer races without contact', '896 et 973 courses terminées sur 1 080, contre 960 ; moins de courses sans contact')),
    ('8b7dce4', '2026-10-12', ('Training on 12 tracks', 'Entraînement sur 12 pistes'), ('795 and 807 of 1,080, against 863 and 874 on 6 tracks', '795 et 807 sur 1 080, contre 863 et 874 sur 6 pistes')),
    ('92836c9', '2026-11-20', ('Features v5: direction and stall clock', 'Features v5 : sens et horloge d’enlisement'), ('917 of 1,080, against 960; stalls double', '917 sur 1 080, contre 960 ; les blocages doublent')),
    ('704b112', '2026-11-27', ('Features v6: direction only', 'Features v6 : sens seul'), ('857 of 1,080, against 960; no more U-turns, three times the stalls', '857 sur 1 080, contre 960 ; plus aucun demi-tour, trois fois plus de blocages')),
    ('efafc80', '2026-11-27', ('Racing with opponents (v7)', 'Course avec adversaires (v7)'), ('1 win out of 72 in a team race, against 41', '1 victoire sur 72 en course d’équipe, contre 41')),
    ('12ac016', '2026-11-27', ('Release 6 retrained in traffic', 'Rendu 6 réentraîné dans le trafic'), ('159 of 180 in heavy rain on the final test, against 180', '159 sur 180 sous forte pluie à l’épreuve finale, contre 180')),
]


def jury():
    return ''.join('<li data-reveal="zoom"><b>%d</b><span>%s</span><h3>%s</h3><p>%s</p><small>%s <code>%s</code> · %s</small></li>'
                   % (i + 1, L('rejected', 'rejeté'), L(*name), L(*res), L('rule', 'règle'), c, d) for i, (c, d, name, res) in enumerate(REJECTED))


def bug_fig():
    b = CASE['bug']; R = b['runs']
    def end(k, cls): x, y = R[k]['end']; return '<circle class="%s" cx="%.1f" cy="%.1f" r="6"/>' % (cls, x, y)
    return ('<svg viewBox="0 0 400 320" role="img" %s><use class="wall" href="data/tracks/montreal.svg#centre" style="stroke-width:%.1f"/><use class="road" href="data/tracks/montreal.svg#centre" style="stroke-width:%.1f"/>'
            % (A('aria-label', 'Montreal, seed 102, the same model twice: played after two other Montreal races it stops after 51 m; played after Spa it finishes.', 'Montréal, graine 102, le même modèle deux fois : jouée après deux autres courses de Montréal, elle s’arrête à 51 m ; jouée après Spa, elle termine.'), b['road_px'] * 2.4 + 4, b['road_px'] * 2.4)
            + '<path class="run ok" d="%s"/><path class="run no" d="%s"/>%s%s</svg>' % (R['bug/after_spa']['d'], R['bug/alone']['d'], end('bug/alone', 'stop'), end('bug/after_spa', 'fin')))


# ───────── the city (world.html): the kit's game interface over the live canvas of world.js ─────────
DISTRICTS = [  # world.js PLACES, same order and colours; names from its title cards
    ('me', '#e07b2e', ('The Monument', 'Le Monument'), ('who I am', 'qui je suis')),
    ('ovh', '#4f8fd8', ('OVHcloud', 'OVHcloud'), ('apprenticeship', 'alternance')),
    ('quests', '#8a6cc0', ('The Workshop', "L'Atelier"), ('Rennes · what I build', 'Rennes · ce que je construis')),
    ('arena', '#d6a23e', ('The Arena', "L'Arène"), ('two podiums', 'deux podiums')),
    ('journey', '#d9734e', ('The Lighthouse', 'Le Phare'), ('Dakar → Rennes', 'Dakar → Rennes')),
    ('offduty', '#d65f5a', ('The Beach', 'La Plage'), ('gym · running · football', 'muscu · course · foot')),
    ('contact', '#3f9f78', ('The Corniche', 'La Corniche'), ('open to work', 'ouvert au CDI')),
]
WHEEL_TAGS = [('Arena', 'Arène'), ('Thread', 'Fil'), ('Dakar', 'Dakar'), ('Rennes', 'Rennes'), ('Rain', 'Pluie'), ('Rule', 'Règle'), ('OVHcloud', 'OVHcloud'), ('Off duty', 'Hors piste'), ('Next', 'La suite')]


def chapter_facts():
    """What each of the nine chapters proves, with where to check it. Numbers come from me.json and from case.json."""
    kmr = '{:,}'.format(int(round(km(), -2)))
    return [
        ([('3rd of 92', '3e sur 92', 'quantum decoding hackathon', 'hackathon de décodage quantique'), ('Same output', 'Même sortie', 'on 5, 16 or 48 threads', 'sur 5, 16 ou 48 threads')], 'replay.html', ('Run the decoder', 'Lancer le décodeur')),
        ([('Replayable', 'Rejouable', 'every number on this site has a source', 'chaque chiffre du site a sa source')], 'proof.html', ('Check every claim', 'Vérifier chaque affirmation')),
        ([('2 internships', '2 stages', 'DST in Computer Science, ESP Dakar', 'DST Informatique, ESP Dakar')], 'journey.html', ('The trip', 'Le trajet')),
        ([('≈ %s km' % kmr, '≈ %s km' % kmr.replace(',', ' '), 'Dakar → Rennes', 'Dakar → Rennes'), ('MSc', 'MSc', 'Epitech Rennes, work-study', 'Epitech Rennes, en alternance')], 'journey.html', ('The trip', 'Le trajet')),
        ([('%d / 540' % total('final'), '%d / 540' % total('final'), 'races finished, final test', 'courses terminées, épreuve finale'), ('%d → %d' % (total('before', 'heavy'), total('after_same', 'heavy')), '%d → %d' % (total('before', 'heavy'), total('after_same', 'heavy')), 'heavy rain, same 120 races, after the fix', 'forte pluie, mêmes 120 courses, après la correction')], 'case.html', ('The case study', 'L’étude de cas')),
        ([('6 tested, 6 rejected', '6 testés, 6 rejetés', 'each by a rule committed first', 'chacun par une règle commitée avant')], 'case.html#rule', ('The six candidates', 'Les six candidats')),
        ([('2026 — 2027', '2026 — 2027', 'apprenticeship', 'alternance')], 'story.html#ovh', ('Read the chapter', 'Lire le chapitre')),
        ([('Every week', 'Chaque semaine', 'gym · running · football', 'muscu · course · foot')], 'story.html#offduty', ('Read the chapter', 'Lire le chapitre')),
        ([('09 / 2027', '09 / 2027', 'full-time, software engineering in AI', 'CDI, ingénieur logiciel en IA')], 'mailto:' + me['person']['contact']['email'], ('Write to me', "M'écrire")),
    ]


def world_data():
    """The nine chapters and seven districts, for the script of world.html. Chapter 7 (OVHcloud) keeps its title only."""
    F = chapter_facts(); ch = []
    for i, c in enumerate(me['story']):
        facts, href, cta = F[i]
        ch.append({'place': c['place'], 'sound': c.get('sound'), 'camera': c.get('camera') or {}, 'when': c['when'], 'title': c['title'],
                   'text': {'en': '', 'fr': ''} if c['place'] == 'ovh' else c['text'], 'tag': {'en': WHEEL_TAGS[i][0], 'fr': WHEEL_TAGS[i][1]},
                   'facts': [{'en': [a, c2], 'fr': [b, d]} for a, b, c2, d in facts], 'href': href, 'cta': {'en': cta[0], 'fr': cta[1]}})
    d = [{'id': k, 'color': col, 'name': {'en': n[0], 'fr': n[1]}, 'sub': {'en': s[0], 'fr': s[1]}} for k, col, n, s in DISTRICTS]
    return _json.dumps({'chapters': ch, 'districts': d}, ensure_ascii=False).replace('</', '<\\/')


def world_wheel():
    """Nine slices of a ring, slice 1 at the top, clockwise (kit, build_v4.py). Static SVG: the wheel is complete without the script."""
    R2, R1, GAP, N = 190.0, 100.0, 2.4, 9
    o = ['<svg viewBox="-200 -200 400 400" role="listbox" %s>' % A('aria-label', 'Chapters', 'Chapitres'),
         '<defs><linearGradient id="wg" gradientUnits="userSpaceOnUse" x1="0" y1="-190" x2="0" y2="190"><stop offset="0" stop-color="#ffd84a"/><stop offset=".34" stop-color="#ff9a3d"/><stop offset=".66" stop-color="#ff4f8b"/><stop offset="1" stop-color="#b14cff"/></linearGradient></defs>']
    for i in range(N):
        mid = -90 + i * 360.0 / N
        a0, a1 = math.radians(mid - 180.0 / N + GAP), math.radians(mid + 180.0 / N - GAP)
        b0, b1 = math.radians(mid - 180.0 / N + GAP * R2 / R1), math.radians(mid + 180.0 / N - GAP * R2 / R1)
        pt = lambda r, a: '%.1f %.1f' % (r * math.cos(a), r * math.sin(a))
        d = 'M%s A%d %d 0 0 1 %s L%s A%d %d 0 0 0 %s Z' % (pt(R2, a0), R2, R2, pt(R2, a1), pt(R1, b1), R1, R1, pt(R1, b0))
        lx, ly = 146 * math.cos(math.radians(mid)), 146 * math.sin(math.radians(mid))
        t = me['story'][i]['title']
        o.append('<g class="seg%s" role="option" tabindex="%d" aria-selected="%s" %s style="transform-origin:0 0"><path d="%s"/><text class="n" x="%.1f" y="%.1f">%d</text><text class="t" x="%.1f" y="%.1f">%s</text></g>'
                 % (' is-sel' if i == 0 else '', 0 if i == 0 else -1, 'true' if i == 0 else 'false', A('aria-label', 'Chapter %d, %s' % (i + 1, t['en']), 'Chapitre %d, %s' % (i + 1, t['fr'])),
                    d, lx, ly + 4, i + 1, lx, ly + 19, '<tspan lang="en">%s</tspan><tspan lang="fr">%s</tspan>' % WHEEL_TAGS[i]))
    o.append('</svg>')
    return ''.join(o)


def world_places():
    return ''.join('<li><button type="button" data-place="%s"><span class="k">%d</span><span><b><i style="--c:%s"></i>%s</b><span>%s</span></span><em></em></button></li>'
                   % (k, i + 1, col, L(*n), L(*s)) for i, (k, col, n, s) in enumerate(DISTRICTS))


def world_stats():
    q = (('Quantum decoding hackathon, teams ranked below us', 'Hackathon de décodage quantique, équipes classées derrière nous'), '3rd of 92', '3e sur 92', 89 / 91.0)
    rows = [q,
            (('National hackathon, Élysée (team)', 'Hackathon national, Élysée (en équipe)'), '3rd prize', '3e prix', None),
            (('Races finished, final test, rain included', 'Courses terminées, épreuve finale, pluie comprise'), '%d / 540' % total('final'), '%d / 540' % total('final'), total('final') / 540.0),
            (('Heavy rain, before the fix', 'Forte pluie, avant la correction'), '%d / 120' % total('before', 'heavy'), '%d / 120' % total('before', 'heavy'), total('before', 'heavy') / 120.0),
            (('Candidates judged by a rule written first', 'Candidats jugés par une règle écrite avant'), '6 tested, 6 rejected', '6 testés, 6 rejetés', 1.0),
            (('Dakar to Rennes', 'De Dakar à Rennes'), '≈ {:,} km'.format(int(round(km(), -2))), '≈ {:,} km'.format(int(round(km(), -2))).replace(',', ' '), None)]
    out = ''.join('<div class="stat"><span>%s</span><b>%s</b>%s</div>' % (L(*k), L(en, fr), '' if v is None else '<div class="meter"><u class="fill" style="--v:%.3f"></u></div>' % v) for k, en, fr, v in rows)
    out += '<div class="stat"><span>%s</span><b id="s-ch">0 / 9</b><div class="meter"><u class="fill" id="s-chm" style="--v:0"></u></div></div>' % L('Chapters seen in this visit', 'Chapitres vus pendant cette visite')
    out += '<div class="stat"><span>%s</span><b id="s-pl">0 / 7</b><div class="meter"><u class="fill" id="s-plm" style="--v:0"></u></div></div>' % L('Districts visited in this visit', 'Quartiers visités pendant cette visite')
    return out


def world_plan():
    """The pause map: the plan of the 3D city drawn from its own data (data/dakar/city.json: land, Rennes, the seam, the main streets)
    and the seven places at the positions world.js gives them. One unit = one metre; x east, z south."""
    src = (HERE.parents[1] / 'world.js').read_text(encoding='utf-8')
    pos = {m.group(1): (float(m.group(2)), float(m.group(3))) for m in re.finditer(r"\{ id: '(\w+)', color: '#[0-9a-f]+', pos: \[(-?[\d.]+), (-?[\d.]+)\]", src)}
    city = _json.loads((HERE.parents[1] / 'data' / 'dakar' / 'city.json').read_text(encoding='utf-8'))
    X0, X1, Z0, Z1 = city['box']
    k = 480.0 / (X1 - X0); Hh = round((Z1 - Z0) * k)
    P = lambda x, z: '%.1f %.1f' % ((x - X0) * k, (z - Z0) * k)
    def unpack(f, i, q):
        x, z = f[i] / q, f[i + 1] / q; pts = [(x, z)]
        for j in range(i + 2, len(f) - 1, 2): x += f[j] / q; z += f[j + 1] / q; pts.append((x, z))
        return pts
    def path(pts, close, eps=6.0):
        keep = [pts[0]]                                  # drop points closer than eps metres to the last one kept
        for q in pts[1:]:
            if abs(q[0] - keep[-1][0]) + abs(q[1] - keep[-1][1]) > eps: keep.append(q)
        if len(keep) < 2: return ''
        return 'M' + 'L'.join(P(*q) for q in keep) + ('Z' if close else '')
    o = ['<svg viewBox="0 0 480 %d" aria-hidden="true" style="overflow:hidden">' % Hh, '<rect width="480" height="%d" fill="#16273a"/>' % Hh]
    o.append('<path fill="#2a2620" d="%s"/>' % ''.join(path(unpack(f, 0, 1), True) for f in city['land'] if len(f) > 6))
    rg = city.get('regions')
    if rg:
        x0r, x1r = rg['rennes']['x']; z0r, z1r = rg['rennes']['z']; sx0, sx1 = rg['seam']['x']
        o.append('<rect x="%.1f" y="0" width="%.1f" height="%d" fill="#25252b" opacity=".55"/>' % ((x0r - X0) * k, (x1r - x0r) * k, Hh))
        o.append('<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" fill="#0b0b0d"/>' % ((sx0 - X0) * k, (z0r - Z0) * k, (sx1 - sx0) * k, (z1r - z0r) * k))
        mx = ((sx0 + sx1) / 2 - X0) * k
        o.append('<path d="M%.1f %.1fV%.1f" stroke="#efe7d6" stroke-width="1" stroke-dasharray="3 3"/>' % (mx, (z0r - Z0) * k, (z1r - Z0) * k))
        o.append('<text x="%.1f" y="%.1f" fill="#efe7d6" font-size="9" font-family="monospace" text-anchor="middle"><tspan lang="en">4,000 km removed</tspan><tspan lang="fr">4 000 km retirés</tspan></text>' % (mx, (z1r - Z0) * k + 12))
        for (x, nm) in (((X0 + sx0) / 2, 'DAKAR'), ((x0r + x1r) / 2, 'RENNES')):
            o.append('<text x="%.1f" y="14" fill="#8a857c" font-size="10" font-family="monospace" text-anchor="middle" letter-spacing="2">%s</text>' % ((x - X0) * k, nm))
    major = {i for i, c in enumerate(city['road_classes']) if c in ('motorway', 'trunk', 'primary', 'secondary', 'tertiary')}
    o.append('<path fill="none" stroke="#45454f" stroke-width=".8" stroke-linecap="round" d="%s"/>' % ''.join(path(unpack(r, 3, 4), False) for r in city['roads'] if r[0] in major))
    o.append('<path class="route" id="plan-route" d="M0 0" fill="none" stroke="#ffd84a" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>')   # the route world.js computed, drawn by the page
    o.append('<g text-anchor="middle" font-size="9">')
    for i, (key, col, n, _) in enumerate(DISTRICTS):
        x, z = pos[key]; px, py = (x - X0) * k, (z - Z0) * k
        lx = px + (10 if px < 400 else -10); anchor = 'start' if px < 400 else 'end'
        o.append('<g class="pt" data-place="%s"><circle cx="%.1f" cy="%.1f" r="7" fill="%s"/><text x="%.1f" y="%.1f" fill="#0b0b0d" font-size="8">%d</text>'
                 '<text x="%.1f" y="%.1f" fill="#ecebe7" font-size="9" text-anchor="%s"><tspan lang="en">%s</tspan><tspan lang="fr">%s</tspan></text></g>'
                 % (key, px, py, col, px, py + 3, i + 1, lx, py + 3, anchor, esc(n[0]), esc(n[1])))
    o.append('</g><text x="470" y="14" fill="#fff" font-family="monospace" font-size="10" text-anchor="middle">N</text></svg>')
    return ''.join(o), _json.dumps({'x0': X0, 'z0': Z0, 'k': round(k, 5)})


def story_minutes():
    """The length of the story as world.html plays it: each chapter as long as its text, then its facts for 6 s."""
    ms = sum(max(8000, min(17000, len(c['text']['en']) * 52)) + 6000 for c in me['story'])
    return int(round(ms / 60000.0))


# ───────── proof.html: every claim of the site, with the way to check it (statuses confirmed by the owner, 2026-12-08) ─────────
STAMP = {
    'now': '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 8.5 3.2 3.2L13 4.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    'ask': '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4.5h11v7h-11zM2.5 4.5 8 9l5.5-4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    'later': '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 4.8V8l2.2 1.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
}


def claims():
    q, e = find('competitions', 'qec'), find('competitions', 'elysee')
    ep, es = find('education', 'epitech'), find('education', 'esp')
    X = {x['id']: x for x in me['experience']}
    jb = find('projects', 'jobboard'); c = me['person']['contact']
    ymd = lambda d, lang: ('%s %s %s' % (('1er' if lang == 'fr' and int(d[8:]) == 1 else str(int(d[8:]))), MONTHS[lang][int(d[5:7]) - 1], d[:4])) if len(d) == 10 else '%s %s' % (MONTHS[lang][int(d[5:7]) - 1], d[:4])
    return [
        ('now', ('replay it', 'rejouable'), ('My decoder gives the same output, byte for byte, on 5, 16 or 48 threads.', 'Mon décodeur rend la même sortie, octet pour octet, sur 5, 16 ou 48 threads.'),
         ('%s · team FRode' % q['name']['en'], '%s · équipe FRode' % q['name']['fr']),
         ('Run it in your browser and compare the result with the one I publish.', 'Lancez-le dans votre navigateur et comparez le résultat avec celui que je publie.'),
         ('replay.html', ('Replay it', 'Le rejouer'), '→')),
        ('now', ('public', 'public'), ('%s at the quantum decoding hackathon.' % q['rank'], '%s au hackathon de décodage quantique.' % q['short']['fr'].split(' · ')[0]),
         ('%s · %s' % (q['by'], ymd(q['date'], 'en')), '%s · %s' % (q['by'], ymd(q['date'], 'fr'))),
         ('The team repository holds the decoder, written from scratch with NumPy and Numba.', "Le dépôt de l'équipe contient le décodeur, écrit de zéro avec NumPy et Numba."),
         (q['link'], ('Team repository', "Dépôt de l'équipe"), '↗')),
        ('now', ('public', 'public'), ('3rd prize at the national hackathon of the Élysée DataLab and Epitech, in a team.', "3e prix au hackathon national du DataLab de l'Élysée et d'Epitech, en équipe."),
         ('%s · 850 students · 15 campuses' % ymd(e['date'], 'en'), '%s · 850 étudiants · 15 campus' % ymd(e['date'], 'fr')),
         ('The announcement is on the website of the French presidency.', "L'annonce est sur le site de la présidence de la République."),
         (e['link'], ('Read it on elysee.fr', 'Le lire sur elysee.fr'), '↗')),
        ('now', ('public', 'public'), ('This site is built by hand: no framework, no tracker.', 'Ce site est fait à la main : pas de framework, pas de traceur.'),
         ('The 3D city, the story, the match tool', "La ville 3D, l'histoire, l'outil Match"),
         ('The whole source is one public repository. Search it for an analytics script: there is none.', "Toute la source est dans un dépôt public. Cherchez-y un script de mesure d'audience : il n'y en a pas."),
         ('https://github.com/Aking221/Aking221.github.io', ('Read the source', 'Lire la source'), '↗')),
        ('now', ('public', 'public'), ('Every fact on this site lives in one file.', 'Chaque fait de ce site vit dans un seul fichier.'),
         ('The CV, the match tool and the vCard all read it', "Le CV, l'outil Match et la vCard le lisent tous"),
         ('Open the file. What the pages say and what it says are the same thing.', 'Ouvrez le fichier. Ce que disent les pages et ce qu’il dit sont la même chose.'),
         (me['meta']['canonical'], ('Open api/me.json', 'Ouvrir api/me.json'), '↗')),
        ('now', ('public', 'public'), ('%s, a school project.' % jb['name'], '%s, un projet d’école.' % jb['name']), ('Epitech · %s' % jb['when'], 'Epitech · %s' % jb['when']),
         ('The code is on GitHub, with its history.', 'Le code est sur GitHub, avec son historique.'),
         (jb['link'], ('Open the repository', 'Ouvrir le dépôt'), '↗')),
        ('ask', ('on request', 'sur demande'), ('%s, %s. %s in progress, %s.' % (es['degree']['en'], es['org'].split(' · ')[-1].join(['ESP ', '']), 'MSc', ep['org']),
                                               '%s, %s. %s en cours, %s.' % (es['degree']['fr'], es['org'].split(' · ')[-1].join(['ESP ', '']), 'MSc', ep['org'])),
         ('%s to %s · %s to %s' % (es['start'], es['end'], ep['start'], ep['end']), '%s à %s · %s à %s' % (es['start'], es['end'], ep['start'], ep['end'])),
         ('Diploma and enrolment certificate, by email.', "Diplôme et certificat de scolarité, par e-mail."),
         ('mailto:' + c['email'], ('Ask by email', 'Demander par e-mail'), '')),
        ('ask', ('on request', 'sur demande'), ('Four roles since %s: two internships (%s, %s), a full-stack developer job (%s), then the apprenticeship at %s (%s–%s).' % (X['kty']['start'], X['kty']['start'], X['cse']['start'], X['etayage']['start'], X['ovh']['org'], X['ovh']['start'], X['ovh']['end'][2:]),
                                               'Quatre postes depuis %s : deux stages (%s, %s), un poste de développeur fullstack (%s), puis l’alternance chez %s (%s–%s).' % (X['kty']['start'], X['kty']['start'], X['cse']['start'], X['etayage']['start'], X['ovh']['org'], X['ovh']['start'], X['ovh']['end'][2:])),
         ('The dates are on the CV', 'Les dates sont sur le CV'), ('Work certificates, by email.', 'Attestations de travail, par e-mail.'),
         ('cv.html', ('See the CV', 'Voir le CV'), '')),
        ('later', ('code not public', 'code non public'), ('Crash &amp; Learn: from %d of 120 races finished in heavy rain to %d of 540 on the final test.' % (total('before', 'heavy'), total('final')),
                                                         'Crash &amp; Learn : de %d courses sur 120 terminées sous forte pluie à %d sur 540 à l’épreuve finale.' % (total('before', 'heavy'), total('final'))),
         ('Epitech · 2026', 'Epitech · 2026'), ('The repository is not public. The case study tells the method, the rule and the bug.', "Le dépôt n'est pas public. L'étude de cas raconte la méthode, la règle et le bug."),
         ('case.html', ('Read the case study', "Lire l'étude de cas"), '')),
        ('later', ('code not public', 'code non public'), ('ImpactCV, a team project: about 475 automated tests, run by its CI on every push.', 'ImpactCV, un projet d’équipe : environ 475 tests automatiques, lancés par sa CI à chaque push.'),
         ('Team project · 2026', "Projet d'équipe · 2026"), ('The code is not public. Ask me how the tests are organised: I answer with the design, not with adjectives.', "Le code n'est pas public. Demandez-moi comment les tests sont organisés : je réponds par la conception, pas par des adjectifs."),
         ('story.html#quests', ('Read the project', 'Lire le projet'), '')),
    ]


GROUPS = {'now': (('Check it <em>now</em>', 'Vérifiez <em>maintenant</em>'), ('One click each. Nothing to install, no account.', 'Un clic chacune. Rien à installer, pas de compte.')),
          'ask': (('Ask, <em>and I send it</em>', 'Demandez, <em>je l’envoie</em>'), ("Documents that carry personal data don't sit on a public page.", 'Les documents qui portent des données personnelles ne sont pas sur une page publique.')),
          'later': (('Not public <em>yet</em>', 'Pas encore <em>public</em>'), ('Said plainly: today you have my word for these two, and a way to question it.', 'Dit simplement : pour ces deux-là, vous avez ma parole, et un moyen de la questionner.'))}


def proof_tally():
    C = claims(); n = {k: sum(1 for x in C if x[0] == k) for k in ('now', 'ask', 'later')}
    lab = [('all', len(C), ('claims on this site', 'affirmations sur ce site')), ('now', n['now'], ('you can check right now', 'à vérifier tout de suite')),
           ('ask', n['ask'], ('sent on request', 'envoyées sur demande')), ('later', n['later'], ('not public yet', 'pas encore publiques'))]
    aria = A('aria-label', '%d claims: %d you can check now, %d on request, %d not public yet' % (len(C), n['now'], n['ask'], n['later']),
             '%d affirmations : %d à vérifier maintenant, %d sur demande, %d pas encore publiques' % (len(C), n['now'], n['ask'], n['later']))
    return aria, ''.join('<li><button type="button" data-f="%s" aria-pressed="false"><b><span data-count="%d">%d</span></b><span>%s</span></button></li>' % (f, v, v, L(*t)) for f, v, t in lab)


def proof_groups():
    C = claims(); out = []; start = 0
    for g in ('now', 'ask', 'later'):
        rows = [x for x in C if x[0] == g]
        h, sub = GROUPS[g]
        li = []
        for st, stamp, what, small, how, (url, go, arrow) in rows:
            ext = url.startswith('http') or url.startswith('mailto')
            a = '<a class="btn btn-line go" href="%s"%s>%s%s</a>' % (esc(url), ' rel="noopener"' if url.startswith('http') else '', L(*go), (' <span class="arrow">%s</span>' % arrow) if arrow else '')
            li.append('<li class="claim" data-s="%s" data-reveal="wipe"><div class="what"><span class="stamp %s">%s%s</span><b>%s</b><small>%s</small></div><p class="how">%s</p>%s</li>'
                      % (st, st, STAMP[st], L(*stamp), L(*what), L(esc(small[0]), esc(small[1])), L(*how), a))
        out.append('<section class="group" aria-labelledby="g-%s"><div class="group-head"><h2 class="h2" id="g-%s" data-reveal>%s</h2><p data-reveal>%s</p></div><ol class="ledger"%s>%s</ol></section>'
                   % (g, g, L(*h), L(*sub), ' style="--from:%d"' % start if start else '', ''.join(li)))
        start += len(rows)
    return '\n'.join(out)


def credits():
    """Who made what the site shows, with its licence; then what in the 3D city is drawn or staged rather than measured."""
    rows = []
    for c in me['credits']:
        ch = c.get('changes')
        rows.append('<li><div><b>%s</b><small>%s · %s</small></div><p>%s%s</p><span class="lic">%s</span></li>'
                    % (bi(c['what']), '<a class="link" href="%s" rel="noopener">%s</a>' % (esc(c['url']), bi(c['title']) if isinstance(c['title'], dict) else esc(c['title'])), esc(c['by']),
                       bi(ch) if ch else '', '', esc(c['license'])))
    drawn = ''.join('<li>%s</li>' % bi(d) for d in me['world']['drawn'])
    return ('<ul class="credits">%s</ul><h3 class="h3 drawn-h" data-reveal>%s</h3><ul class="drawn">%s</ul>'
            % (''.join(rows), L('In the 3D city: what is drawn, not measured', 'Dans la ville 3D : ce qui est dessiné, pas mesuré'), drawn))


# ───────── cv.html: the printable sheet, every line from api/me.json; skills carry their id so the tailored mode can light them ─────────
def _tags(ids):
    names = {k['id']: k['name'] for k in me['skills']}
    return '<div class="tagrow">%s</div>' % ''.join('<span data-id="%s">%s</span>' % (esc(i), _nm(names[i])) for i in ids if i in names) if ids else ''


def _nm(n): return bi(n) if isinstance(n, dict) else esc(n)


def _span(a, b): return a if a == b else '%s — %s' % (a, b)


def cv_experience():
    out = []
    for e in me['experience']:
        org = e['org'] + (' · ' + e['team'] if e.get('team') else '')
        out.append('<div class="item"><h3>%s <span class="d">%s</span></h3><p class="r">%s</p><p>%s</p>%s</div>'
                   % (esc(org), _span(e['start'], e['end']), bi(e['role']), bi(e['summary']), _tags(e.get('skills', [])[:8])))
    return ''.join(out)


def cv_competitions():
    out = []
    for c in sorted(me['competitions'], key=lambda c: c['date'], reverse=True):
        out.append('<div class="item"><h3>%s <span class="d">%s</span></h3><p class="r">%s</p><p>%s</p>%s</div>'
                   % (bi(c['short']), c['date'][:4], esc(c['by']) + (L(' · in a team', ' · en équipe') if c['id'] == 'elysee' else ''), bi(c['cv']), _tags(c.get('skills', []))))
    return ''.join(out)


CV_PROJECTS = ['impactcv', 'crash', 'gateway']


def cv_projects():
    out = []
    for pid in CV_PROJECTS:
        p = find('projects', pid)
        if pid == 'impactcv':   # owner's rule: for ImpactCV, only the test count and the CI
            body, tags = L('Team project: about 475 automated tests, run by its CI on every push.', 'Projet d’équipe : environ 475 tests automatiques, lancés par sa CI à chaque push.'), ''
        else:
            body, tags = bi(p['cv']), _tags(p.get('skills', [])[:8])
        out.append('<div class="item"><h3>%s <span class="d">%s · %s</span></h3><p>%s</p>%s</div>' % (esc(p['name']), p['when'], bi(p['kind']), body, tags))
    return ''.join(out)


def cv_skills(level):
    return '<div class="tagrow">%s</div>' % ''.join('<span data-id="%s">%s</span>' % (esc(k['id']), _nm(k['name'])) for k in me['skills'] if k['level'] == level)


def cv_education():
    return ''.join('<div class="item"><h3>%s <span class="d">%s</span></h3><p class="r">%s</p></div>' % (esc(e['org'].replace('École Supérieure Polytechnique · Dakar', 'ESP Dakar')), _span(e['start'], e['end']), bi(e['degree'])) for e in me['education'])


def cv_languages():
    return ' · '.join('%s, %s' % (bi(l['name']), bi(l['level'])) for l in me['person']['languages'])


def cv_offduty():
    return ', '.join(bi(d['name']) if i == 0 else L(esc(d['name']['en'].lower()), esc(d['name']['fr'].lower())) for i, d in enumerate(me['discipline']))
