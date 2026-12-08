#!/usr/bin/env python3
"""Assemble the v2 mockup pages from shared partials + one body file per page.
Usage: python3 -I build_v2.py <kit_dir> <preview_dir> <site_dir_relative_to_preview>
Writes <kit_dir>/<page>.html (standalone, assets from the live site) and
<preview_dir>/<page>[.variant].html (local assets, html.static: end state of every animation)."""
import sys, os, re, shutil
kit, prev, site_rel = sys.argv[1], sys.argv[2], sys.argv[3]
LIVE = 'https://aking221.github.io/'
PAGES = {  # page: (data-page, theme, title, nav key, progress bar, palms, footer)
  'index':  ('home',   'neon',  'Abdou Aziz Daback Ba · Software Engineer, AI', 'home',   False, True,  False),
  'world':  ('home',   'neon',  'The city · Abdou Aziz Daback Ba',                 'home',   False, False, False),
  'story':  ('read',   'neon',  'Read · Abdou Aziz Daback Ba',                     'read',   True,  False, True),
  'match':  ('match',  'neon',  'Match · Abdou Aziz Daback Ba',                    'match',  True,  False, True),
  'replay': ('replay', 'neon',  'Replay it · Abdou Aziz Daback Ba',                'replay', True,  False, True),
  'cv':     ('cv',     'paper', 'CV · Abdou Aziz Daback Ba',                       'cv',     False, False, False),
  'journey': ('read',  'neon',  'The trip · Abdou Aziz Daback Ba',                 '',       True,  False, True),
  'case':   ('replay', 'neon',  'In the rain · Abdou Aziz Daback Ba',              '',       True,  False, True),
  'proof':  ('match',  'neon',  'Proof · Abdou Aziz Daback Ba',                    '',       True,  False, True),
  '404':    ('home',   'neon',  '404 · Abdou Aziz Daback Ba',                      '',       False, False, False),
}
PALM = '<svg class="palm {c}" viewBox="0 0 200 300"><path d="M95 300C90 222 104 152 99 92h10c6 60-5 130 2 208z"/><path d="M104 92C130 50 170 48 197 78 168 64 136 68 104 92z"/><path d="M104 92C142 80 174 100 188 142 166 110 138 98 104 92z"/><path d="M104 92C78 50 38 48 11 78 40 64 72 68 104 92z"/><path d="M104 92C66 80 34 100 20 142 42 110 70 98 104 92z"/><path d="M104 92C110 52 134 24 168 14 142 36 121 60 104 92z"/><path d="M104 92C98 52 74 24 40 14 66 36 87 60 104 92z"/><path d="M104 92C128 98 146 122 150 162 138 130 124 108 104 92z"/><path d="M104 92C80 98 62 122 58 162 70 130 84 108 104 92z"/></svg>'
MARK = '<svg viewBox="0 0 100 100" width="30" height="30" aria-hidden="true"><path d="M50 10 87 31v38L50 90 13 69V31z" fill="none" stroke="currentColor" stroke-width="7"/><circle cx="50" cy="50" r="10" fill="#ff9a3d"/></svg>'
NAV = [('home', 'index.html', 'The city', '3D story', 'City', '<path d="M3 21V9l5-3v15M8 21V3l8 4v14M16 21v-9l5 2v7M2 21h20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'),
       ('read', 'story.html', 'Read', 'Read', 'Read', '<path d="M5 5h14M5 10h14M5 15h9M5 20h6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
       ('match', 'match.html', 'Match', 'Test your job offer', 'Match', '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m8 12.5 2.8 2.8L16.2 9.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'),
       ('replay', 'replay.html', 'Replay', 'Run my decoder', 'Replay', '<path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M10.5 9v6l5-3z" fill="currentColor"/>')]
import math
TAGS = ['Arena', 'Thread', 'Dakar', 'Rennes', 'Rain', 'Rule', 'OVHcloud', 'Off duty', 'Next']
def wheel():
    """Nine slices of a ring, slice 1 at the top, clockwise. Static SVG: the wheel is complete without the script."""
    R2, R1, GAP, N = 190.0, 100.0, 2.4, 9
    o = ['<svg viewBox="-200 -200 400 400" role="listbox" aria-label="Chapters">',
         '<defs><linearGradient id="wg" gradientUnits="userSpaceOnUse" x1="0" y1="-190" x2="0" y2="190"><stop offset="0" stop-color="#ffd84a"/><stop offset=".34" stop-color="#ff9a3d"/><stop offset=".66" stop-color="#ff4f8b"/><stop offset="1" stop-color="#b14cff"/></linearGradient></defs>']
    for i in range(N):
        mid = -90 + i * 360.0 / N
        a0, a1 = math.radians(mid - 180.0 / N + GAP), math.radians(mid + 180.0 / N - GAP)
        b0, b1 = math.radians(mid - 180.0 / N + GAP * R2 / R1), math.radians(mid + 180.0 / N - GAP * R2 / R1)
        pt = lambda r, a: '%.1f %.1f' % (r * math.cos(a), r * math.sin(a))
        d = 'M%s A%d %d 0 0 1 %s L%s A%d %d 0 0 0 %s Z' % (pt(R2, a0), R2, R2, pt(R2, a1), pt(R1, b1), R1, R1, pt(R1, b0))
        lx, ly = 146 * math.cos(math.radians(mid)), 146 * math.sin(math.radians(mid))
        cls = 'seg' + (' is-sel seen' if i == 0 else '')
        o.append('<g class="%s" role="option" tabindex="%d" aria-selected="%s" aria-label="Chapter %d, %s" style="transform-origin:0 0"><path d="%s"/><text class="n" x="%.1f" y="%.1f">%d</text><text class="t" x="%.1f" y="%.1f">%s</text></g>'
                 % (cls, 0 if i == 0 else -1, 'true' if i == 0 else 'false', i + 1, TAGS[i], d, lx, ly + 4, i + 1, lx, ly + 19, TAGS[i]))
    o.append('</svg>')
    return ''.join(o)
def odo(m):
    """<span data-count="540">540</span> becomes rolling digits. The number stays readable by a screen reader."""
    text, cols, n = m.group(2), [], 0
    for ch in text:
        if ch.isdigit():
            cols.append('<span class="od" style="--to:%s;--n:%d"><i>%s</i></span>' % (ch, n, ''.join('<u>%d</u>' % k for k in range(10)))); n += 1
        else:
            cols.append('<span>%s</span>' % ch)
    return '<span class="sr">%s</span><span class="odo" aria-hidden="true">%s</span>' % (text, ''.join(cols))
FX = {'index': 'iris', 'world': 'iris', 'story': 'bands', 'match': 'scan', 'replay': 'dots', 'cv': 'sheet', 'journey': 'route', 'case': 'rain', 'proof': 'shutter'}
TONE = {'me': 1, 'journey': 1, 'decisions': 2, 'ovh': 2, 'projects': 3, 'arena': 3, 'offduty': 4, 'contact': 4}
def transform(name, src):
    if name == 'world': src = src.replace('<!--WHEEL-->', wheel())
    src = src.replace('<h2 class="h2" data-reveal>', '<h2 class="h2" data-reveal="bar">')
    if name == 'story':
        src = src.replace('From Dakar <em>to Rennes</em></h2></div>', 'From Dakar <em>to Rennes</em></h2><a class="link" href="journey.html" data-curtain="The trip" data-reveal>Travel the whole trip <span class="arrow">→</span></a></div>')
        src = src.replace('<div class="chips"><span class="chip">PyTorch</span><span class="chip">ONNX</span></div></article>', '<div class="chips"><span class="chip">PyTorch</span><span class="chip">ONNX</span></div><a class="link" href="case.html" data-curtain="In the rain">Read the case study <span class="arrow">→</span></a></article>')
    if name in ('index', 'story', 'case', 'proof'): src = re.sub(r'<span data-count="(\d+)">([^<]*)</span>', odo, src)
    if name == 'story':
        src = src.replace('<h2 class="quote" data-reveal="blinds">', '<h2 class="quote" data-read>')
        for k, t in TONE.items():
            for cls in ('sec', 'contact'):
                src = src.replace('<section class="%s" id="%s">' % (cls, k), '<section class="%s" id="%s" data-tone="%d">' % (cls, k, t))
    if name == 'index':
        src = src.replace('href="world.html" data-curtain="Chapter one"', 'href="world.html#story" data-fx="zoom" data-curtain="Chapter one"')
        src = src.replace('href="world.html" data-curtain="The city"', 'href="world.html" data-fx="zoom" data-curtain="The city"')
    return src
NEXT = {'story': ('journey.html', 'The trip'), 'journey': ('case.html', 'In the rain'), 'case': ('proof.html', 'Proof'), 'proof': ('replay.html', 'Replay'), 'replay': ('match.html', 'Match'), 'match': ('cv.html', 'CV')}
def bigword(name):
    """The giant word above the footer. On the home page it stays a signature. Everywhere else it is the link to the next page of the tour."""
    if name not in NEXT:
        return '<div class="bigword" aria-hidden="true" data-reveal="zoom"><span class="stripe-glow"><span class="stripe">Daback Ba</span></span></div>'
    href, lab = NEXT[name]
    return '<a class="bigword next" id="next" href="%s" data-curtain="%s" data-reveal="zoom" style="font-size:min(17.4vw, %.1fvw)"><small>Next stop</small><span class="stripe-glow"><span class="stripe">%s</span></span><span class="arrow" aria-hidden="true"> →</span></a>' % (href, lab, 150.0 / (len(lab) + 2), lab)

def fx_links(html):
    def f(m):
        if 'data-fx=' in m.group(0): return m.group(0)
        return m.group(0)[:-1] + ' data-fx="%s">' % FX[m.group(1)]
    return re.sub(r'<a [^>]*href="(index|world|story|match|replay|cv|journey|case|proof)\.html[^"]*"[^>]*>', f, html)
def cur(key, k): return ' aria-current="page"' if key == k else ''
def page(name, variant=None):
    dp, theme, title, key, prog, palms, foot = PAGES[name]
    src = transform(name, open(os.path.join(kit, '_src', name + '.html'), encoding='utf-8').read())
    css, body = src.split('</style>', 1); css = css.split('<style>', 1)[1]
    script = ''
    if '<script>' in body: body, script = body.split('<script>', 1); script = '<script>' + script
    lock = ' data-theme-lock' if name == 'cv' else ''
    h = ['<!DOCTYPE html>', '<html lang="en" data-theme="%s" data-page="%s"%s>' % (theme, dp, lock + (' data-boot' if name == 'index' else '')), '<head>', '<meta charset="utf-8" />',
         '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />', '<title>%s</title>' % title.replace('&', '&amp;'),
         '<!-- MOCKUP v3 · Golden Hour. Shared files: assets/system.css (tokens, components), assets/motion.css + assets/motion.js (motion), assets/wow.css + assets/wow.js (page transitions and the v3 patterns). Page CSS is below. Fonts and pictures come from the live site. -->',
         "<script>(function(r){r.classList.add('js');try{var t=localStorage.getItem('theme');if(t&&!r.hasAttribute('data-theme-lock'))r.setAttribute('data-theme',t);var f=sessionStorage.getItem('fx');if(f){r.classList.add('arriving');r.setAttribute('data-fx',f.split('|')[0])}else if(r.hasAttribute('data-boot')&&!sessionStorage.getItem('booted'))r.classList.add('boot')}catch(e){}})(document.documentElement)</script>",
         '<link rel="stylesheet" href="assets/system.css" />', '<link rel="stylesheet" href="assets/motion.css" />', '<link rel="stylesheet" href="assets/wow.css" />', '<style>' + css.rstrip() + '\n</style>', '</head>', '<body>',
         '<a class="skip" href="#main">Skip to content</a>',
         '<div class="fx" aria-hidden="true"><div class="fx-bands">' + '<i></i>' * 8 + '</div><div class="fx-dots"></div><div class="fx-scan"></div><div class="fx-sheet"></div><div class="fx-iris"></div><div class="fx-route"></div><div class="fx-rain">' + '<i></i>' * 14 + '</div><div class="fx-shutter"></div><b class="fx-label"></b></div>' + ('<div class="boot" aria-hidden="true"><i></i></div>' if name == 'index' else '')]
    if prog: h.append('<div class="progress" aria-hidden="true"></div>')
    if name not in ('world',):
        h.append('<div class="sky" aria-hidden="true"><div class="sun"></div>' + ((PALM.format(c='b') + PALM.format(c='a')) if palms else '') + '</div>')
    h.append('<div class="grain" aria-hidden="true"></div>')
    if name not in ('cv', '404'):
        h.append('<header class="bar">\n  <a class="brand" href="index.html" data-curtain="The city">' + MARK + '<span><b><span class="full">Abdou Aziz Daback Ba</span><span class="short">A. A. Daback Ba</span></b><small>software engineer · AI</small></span></a>\n  <nav class="nav" aria-label="Site">'
                 + ''.join('<a href="%s" data-curtain="%s"%s>%s</a>' % (href, c, cur(key, k), lab) for k, href, c, lab, _, _ in NAV)
                 + '</nav>\n  <a class="pill cv" href="cv.html" data-curtain="CV">CV</a>\n  <button class="pill icon" type="button" data-theme-toggle aria-label="Switch between night and day theme"><svg class="i-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="currentColor"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><svg class="i-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" fill="currentColor"/></svg></button>\n  <button class="pill" type="button" aria-label="Passer en français">FR</button>\n</header>')
    h.append(body.strip())
    if foot:
        h.append(bigword(name) + '<footer class="foot"><div class="wrap"><span>Built by hand: no framework, no tracker. The data lives in one file, <a class="link" href="#">api/me.json</a>.</span><a class="link" href="journey.html" data-curtain="The trip">The trip</a><a class="link" href="case.html" data-curtain="In the rain">Case study</a><a class="link" href="proof.html" data-curtain="Proof">Check every claim</a><a class="link" href="#">Credits: 3D models CC BY 4.0, textures CC0</a><a class="link" href="#">GitHub</a><a class="link" href="#">LinkedIn</a><a class="link" href="#">Email</a></div></footer>')
    if name not in ('cv', '404'):
        h.append('<nav class="tabbar" aria-label="Site">' + ''.join('<a href="%s" data-curtain="%s"%s><svg viewBox="0 0 24 24" aria-hidden="true">%s</svg>%s</a>' % (href, c, cur(key, k), ico, short) for k, href, c, _, short, ico in NAV) + '</nav>')
    h.append('<script src="assets/motion.js"></script>')
    h.append('<script src="assets/wow.js"></script>')
    if script: h.append(script.strip())
    h += ['</body>', '</html>', '']
    return fx_links('\n'.join(h))
os.makedirs(os.path.join(prev, 'assets'), exist_ok=True)
for f in ('system.css', 'motion.css', 'motion.js', 'wow.css', 'wow.js'):
    s = open(os.path.join(kit, 'assets', f), encoding='utf-8').read()
    open(os.path.join(prev, 'assets', f), 'w', encoding='utf-8').write(s.replace(LIVE, site_rel if '://' in site_rel else '../' + site_rel))
VARIANTS = {'index': ['loading', 'paper', 'fx-bands', 'fx-dots', 'fx-scan', 'fx-sheet', 'fx-iris', 'fx-route', 'fx-rain', 'fx-shutter'], 'journey': ['paper', 'mid'], 'case': ['paper', 'dry', 'fixed'], 'proof': ['paper'], 'story': ['paper'], 'match': ['paper'], 'replay': [],
            'world': ['wheel', 'chapter', 'storymode', 'done', 'pause', 'pause-stats', 'pause-settings', 'paper'], 'cv': [], '404': []}
EXTRA = {'loading': ' is-loading', 'wheel': ' is-wheel', 'chapter': ' is-panel', 'storymode': ' is-story', 'done': ' is-story is-done', 'pause': ' is-pause', 'pause-stats': ' is-pause', 'pause-settings': ' is-pause'}
for name in PAGES:
    if not os.path.exists(os.path.join(kit, '_src', name + '.html')): continue
    out = page(name)
    open(os.path.join(kit, name + '.html'), 'w', encoding='utf-8').write(out)
    loc = out.replace(LIVE, site_rel)
    for v in [None] + VARIANTS.get(name, []):
        cls = 'static' + ('' if not v else ' v-' + v + EXTRA.get(v, '') + (' leaving' if v.startswith('fx-') else ''))
        o = loc.replace('<html lang="en"', '<html class="%s" lang="en"' % cls, 1)
        if v == 'paper': o = o.replace('data-theme="neon"', 'data-theme="paper"', 1)
        if v == 'mid': o = o.replace('</head>', '<style>html { --spn: .46; }</style></head>', 1)                     # the plane half-way
        if v in ('dry', 'fixed'): o = o.replace('<section class="race wrap" data-mode="rain"', '<section class="race wrap" data-mode="%s"' % v, 1).replace('aria-selected="true">Heavy rain', 'aria-selected="false">Heavy rain', 1).replace('data-mode="%s" aria-selected="false"' % v, 'data-mode="%s" aria-selected="true"' % v, 1)
        if v and v.startswith('fx-'):
            o = o.replace('<html class=', '<html data-fx="%s" class=' % v[3:], 1).replace('<b class="fx-label"></b>', '<b class="fx-label">%s</b>' % {'bands': 'Read', 'dots': 'Replay', 'scan': 'Match', 'sheet': 'CV', 'iris': 'The city', 'route': 'The trip', 'rain': 'In the rain', 'shutter': 'Proof'}[v[3:]], 1)
        if v in ('pause-stats', 'pause-settings'): o = o.replace('<section class="pause" data-now="map"', '<section class="pause" data-now="%s"' % v.split('-')[1], 1).replace('aria-selected="true" data-tab="map"', 'aria-selected="false" data-tab="map"', 1).replace('aria-selected="false" data-tab="%s"' % v.split('-')[1], 'aria-selected="true" data-tab="%s"' % v.split('-')[1], 1)
        o = o.replace("try{var t=localStorage.getItem('theme');", "try{var t=null;")
        open(os.path.join(prev, name + ('' if not v else '.' + v) + '.html'), 'w', encoding='utf-8').write(o)
    print('built', name)
