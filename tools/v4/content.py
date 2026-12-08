"""Page parts built from api/me.json, for the {{ ... }} expressions of tools/v4/pages. Loaded by build.py."""
import math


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
    return L('%s chapters · %s minutes' % (nwords(len(CHAPTERS), 'en'), nwords(min(mins, 10), 'en')),
             '%s chapitres · %s minutes' % (nwords(len(CHAPTERS), 'fr'), nwords(min(mins, 10), 'fr')))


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
            (('team', 'équipe'), esc('%s · %s' % (ovh['org'], ovh['team']))),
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


def adrs():
    out = []
    for a in me['decisions']:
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
    for i, p in enumerate([p for p in me['projects'] if p['id'] != 'jobboard']):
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
