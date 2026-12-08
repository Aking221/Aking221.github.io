"""Builds the Golden Hour pages (design kit v4) from tools/v4/pages and api/me.json.

    python tools/v4/build.py            # the site: writes the pages at the root
    python tools/v4/build.py --preview  # a preview in v4/, every page noindex

Page sources are the kit's _src files. Facts come from api/me.json through {{ ... }} expressions,
evaluated here at build time; interface words are written in both languages with L('en', 'fr').
Shared files (world.js, match.js, api/, models/, fonts/) stay where they are: pages reach them through ROOT.
"""
import html as H
import json
import math
import os
import re
import shutil
import sys
from pathlib import Path

SITE = Path(__file__).resolve().parents[2]
HERE = SITE / 'tools' / 'v4'
AT_ROOT = '--preview' not in sys.argv   # the site itself; --preview writes v4/ instead
OUT = SITE if AT_ROOT else SITE / 'v4'
ROOT = '' if AT_ROOT else '../'          # from a page to the site root
me = json.loads((SITE / 'api' / 'me.json').read_text(encoding='utf-8'))

# Pages already ported. A link to a page that is not yet ported goes to the current site.
PORTED = ['index', 'story', 'case', 'world', '404', 'proof', 'cv', 'journey', 'match', 'replay']

PAGES = {  # page: (data-page, theme, title, nav key, progress bar, palms, footer)
    'index':   ('home',   'neon',  ('Abdou Aziz Daback Ba · Software Engineer, AI', 'Abdou Aziz Daback Ba · Ingénieur logiciel, IA'), 'home', False, True, False),
    'world':   ('home',   'neon',  ('The city · Abdou Aziz Daback Ba', 'La ville · Abdou Aziz Daback Ba'), 'home', False, False, False),
    'story':   ('read',   'neon',  ('Read · Abdou Aziz Daback Ba', 'Lire · Abdou Aziz Daback Ba'), 'read', True, False, True),
    'journey': ('read',   'neon',  ('The trip · Abdou Aziz Daback Ba', 'Le trajet · Abdou Aziz Daback Ba'), '', True, False, True),
    'case':    ('replay', 'neon',  ('In the rain · Abdou Aziz Daback Ba', 'Sous la pluie · Abdou Aziz Daback Ba'), '', True, False, True),
    'proof':   ('match',  'neon',  ('Proof · Abdou Aziz Daback Ba', 'Preuves · Abdou Aziz Daback Ba'), '', True, False, True),
    'match':   ('match',  'neon',  ('Match · Abdou Aziz Daback Ba', 'Match · Abdou Aziz Daback Ba'), 'match', True, False, True),
    'replay':  ('replay', 'neon',  ('Replay it · Abdou Aziz Daback Ba', 'Rejouez-le · Abdou Aziz Daback Ba'), 'replay', True, False, True),
    'cv':      ('cv',     'paper', ('CV · Abdou Aziz Daback Ba', 'CV · Abdou Aziz Daback Ba'), 'cv', False, False, False),
    '404':     ('home',   'neon',  ('404 · Abdou Aziz Daback Ba', '404 · Abdou Aziz Daback Ba'), '', False, False, False),
}
FX = {'index': 'iris', 'world': 'iris', 'story': 'bands', 'match': 'scan', 'replay': 'dots', 'cv': 'sheet', 'journey': 'route', 'case': 'rain', 'proof': 'shutter'}
PALM = '<svg class="palm {c}" viewBox="0 0 200 300"><path d="M95 300C90 222 104 152 99 92h10c6 60-5 130 2 208z"/><path d="M104 92C130 50 170 48 197 78 168 64 136 68 104 92z"/><path d="M104 92C142 80 174 100 188 142 166 110 138 98 104 92z"/><path d="M104 92C78 50 38 48 11 78 40 64 72 68 104 92z"/><path d="M104 92C66 80 34 100 20 142 42 110 70 98 104 92z"/><path d="M104 92C110 52 134 24 168 14 142 36 121 60 104 92z"/><path d="M104 92C98 52 74 24 40 14 66 36 87 60 104 92z"/><path d="M104 92C128 98 146 122 150 162 138 130 124 108 104 92z"/><path d="M104 92C80 98 62 122 58 162 70 130 84 108 104 92z"/></svg>'
MARK = '<svg viewBox="0 0 100 100" width="30" height="30" aria-hidden="true"><path d="M50 10 87 31v38L50 90 13 69V31z" fill="none" stroke="currentColor" stroke-width="7"/><circle cx="50" cy="50" r="10" fill="#ff9a3d"/></svg>'
NAV = [('home', 'index.html', ('The city', 'La ville'), ('3D story', 'Histoire 3D'), ('City', 'Ville'), '<path d="M3 21V9l5-3v15M8 21V3l8 4v14M16 21v-9l5 2v7M2 21h20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'),
       ('read', 'story.html', ('Read', 'Lire'), ('Read', 'Lire'), ('Read', 'Lire'), '<path d="M5 5h14M5 10h14M5 15h9M5 20h6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
       ('match', 'match.html', ('Match', 'Match'), ('Test your job offer', 'Tester votre offre'), ('Match', 'Offre'), '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m8 12.5 2.8 2.8L16.2 9.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'),
       ('replay', 'replay.html', ('Replay', 'Décodeur'), ('Run my decoder', 'Lancer mon décodeur'), ('Replay', 'Décodeur'), '<path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M10.5 9v6l5-3z" fill="currentColor"/>')]


# Every page, with one line on what it holds: the "Pages" menu (header) and the fifth tab (phone)
ALLPAGES = [('index', 'index.html', ('Home', 'Accueil'), ('who I am, in one screen', 'qui je suis, en un écran')),
         ('world', 'world.html', ('The 3D city', 'La ville 3D'), ('Dakar and Rennes, sewn together: my story in 9 chapters', 'Dakar et Rennes cousues : mon histoire en 9 chapitres')),
         ('story', 'story.html', ('Read', 'Lire'), ('the same story, as a page', 'la même histoire, en page')),
         ('case', 'case.html', ('In the rain', 'Sous la pluie'), ('Crash & Learn: the races, from 48 to 540 of 540', 'Crash & Learn : les courses, de 48 à 540 sur 540')),
         ('journey', 'journey.html', ('The trip', 'Le trajet'), ('Dakar to Rennes, 3,989 km, two decisions', 'Dakar à Rennes, 3 989 km, deux décisions')),
         ('proof', 'proof.html', ('Proof', 'Preuves'), ('every claim, with the way to check it', 'chaque affirmation, avec le moyen de la vérifier')),
         ('match', 'match.html', ('Match', 'Match'), ('paste a job offer, see the evidence', 'collez une offre, voyez les preuves')),
         ('replay', 'replay.html', ('Decoder', 'Décodeur'), ('the quantum decoder, running in your browser', 'le décodeur quantique, dans votre navigateur')),
         ('cv', 'cv.html', ('CV', 'CV'), ('one page, printable', 'une page, imprimable'))]


def pages_menu(name):
    li = ''.join('<li><a href="%s"%s %s><b>%s</b><small>%s</small></a></li>' % (hr, ' aria-current="page"' if k == name else '', A('data-curtain', *t), L(*t), L(esc(d[0]), esc(d[1]))) for k, hr, t, d in ALLPAGES)
    return ('<details class="pages"><summary class="pill" %s><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span class="pages-l">%s</span></summary>'
            '<div class="pages-panel"><p class="label">%s</p><ul>%s</ul></div></details>') % (A('aria-label', 'All pages', 'Toutes les pages'), L('Pages', 'Pages'), L('All pages', 'Toutes les pages'), li)


# ───────── helpers available inside {{ ... }} ─────────
def esc(s): return H.escape(str(s), quote=True)
def L(en, fr): return '<span lang="en">%s</span><span lang="fr">%s</span>' % (en, fr)
def bi(v): return L(esc(v['en']), esc(v['fr']))
def A(name, en, fr): return '%s="%s" data-fr-%s="%s"' % (name, esc(en), name, esc(fr))
MONTHS = {'en': 'January February March April May June July August September October November December'.split(),
          'fr': 'janvier février mars avril mai juin juillet août septembre octobre novembre décembre'.split()}
def month_en(ym): y, m = ym.split('-'); return '%s %s' % (MONTHS['en'][int(m) - 1], y)
def month_fr(ym): y, m = ym.split('-'); return '%s %s' % (MONTHS['fr'][int(m) - 1], y)
WORDS = {'en': 'zero one two three four five six seven eight nine ten'.split(), 'fr': 'zéro un deux trois quatre cinq six sept huit neuf dix'.split()}
def nwords(n, lang): return WORDS[lang][n] if n < len(WORDS[lang]) else str(n)
def find(kind, id_): return next(x for x in me[kind] if x['id'] == id_)
def exp(id_, lang):
    e = find('experience', id_); role = e['role'][lang]
    return ('Apprentice at %s' if lang == 'en' else 'Alternant chez %s') % e['org'] if 'apprentice' in role or 'alternance' in role else '%s, %s' % (role, e['org'])
def edu(id_, lang):
    e = find('education', id_); return ('MSc at %s' if lang == 'en' else 'MSc à %s') % e['org']


def odo(text):
    """Rolling digits (kit pattern 30). The number stays readable by a screen reader."""
    cols, n = [], 0
    for ch in text:
        if ch.isdigit():
            cols.append('<span class="od" style="--to:%s;--n:%d"><i>%s</i></span>' % (ch, n, ''.join('<u>%d</u>' % k for k in range(10)))); n += 1
        else:
            cols.append('<span>%s</span>' % ch)
    return '<span class="sr">%s</span><span class="odo" aria-hidden="true">%s</span>' % (text, ''.join(cols))


def tiles():
    out = []
    for p in me['home']['proofs']:
        big = odo(p['value']['en']) if p.get('count') else bi(p['value'])
        out.append('      <li><b>%s<span class="u">%s</span></b><small>%s</small></li>' % (big, bi(p['unit']), bi(p['label'])))
    return '\n'.join(out)


def ticker():
    one = ''.join('<span>%s</span>' % bi(t) for t in me['home']['ticker'])
    return one + one


def manifest():
    """What world.html downloads, with real sizes: the home page loads it ahead and shows the progress."""
    w = (SITE / 'world.js').read_text(encoding='utf-8')
    files = ['world.js', 'dakar_sculpt.js', 'vendor/three.module.min.js']
    files += ['vendor/addons/' + m for m in re.findall(r"from 'three/addons/([^']+)'", w)]
    files += sorted(set(re.findall(r"'(models/[\w.-]+\.glb)'", w)))
    files += ['tex/' + f.name for f in sorted((SITE / 'tex').glob('*.webp'))]
    out = [[ROOT + f, (SITE / f).stat().st_size] for f in files if (SITE / f).exists()]
    return json.dumps(out)


ENV = dict(MONTHS=MONTHS, find=find, me=me, esc=esc, L=L, bi=bi, A=A, month_en=month_en, month_fr=month_fr, nwords=nwords, exp=exp, edu=edu,
           tiles=tiles, ticker=ticker, len=len, ROOT=ROOT, HERE=HERE)


exec((HERE / 'content.py').read_text(encoding='utf-8'), ENV)


def fill(src):
    def ev(m):
        e = m.group(1).strip()
        if e == 'MANIFEST': return manifest()
        if e == 'ROOT': return ROOT
        return str(eval(e, ENV))
    return re.sub(r'\{\{(.+?)\}\}', ev, src, flags=re.S)


def href(page):
    """Where a link to a kit page goes today."""
    if page == 'world': return 'world.html' if AT_ROOT or 'world' in PORTED else ROOT + 'index.html'   # at the root, world.html holds the 3D city until its kit interface is ported
    return page + '.html' if page in PORTED else ROOT + page + '.html'


def links(html):
    """Kit links → ported page or current site, and the transition of the destination (kit pattern 19)."""
    def f(m):
        tag, page, rest = m.group(0), m.group(1), m.group(2)
        tag = tag.replace('href="%s.html%s"' % (page, rest), 'href="%s%s"' % (href(page), rest), 1)
        if 'data-fx=' not in tag: tag = tag[:-1] + ' data-fx="%s">' % FX[page]
        return tag
    return re.sub(r'<a [^>]*href="(index|world|story|match|replay|cv|journey|case|proof)\.html([^"]*)"[^>]*>', f, html)


FAVICON = '<link rel="icon" href="data:image/svg+xml,<svg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 100 100\'><rect width=\'100\' height=\'100\' rx=\'22\' fill=\'%2305060b\'/><path d=\'M50 14 84 34v32L50 86 16 66V34z\' fill=\'none\' stroke=\'%2322e1ff\' stroke-width=\'7\'/><circle cx=\'50\' cy=\'50\' r=\'9\' fill=\'%23b6ff3b\'/></svg>" />'
HEAD_JS = ("<script>(function(r){r.classList.add('js');try{var l=localStorage.getItem('lang');if(!l)l=(navigator.language||'en').toLowerCase().indexOf('fr')===0?'fr':'en';r.lang=l;r.setAttribute('data-lang',l);"
           "if(localStorage.getItem('motion')==='reduced')r.classList.add('static');var t=localStorage.getItem('theme');if(t&&!r.hasAttribute('data-theme-lock'))r.setAttribute('data-theme',t);var f=sessionStorage.getItem('fx');if(f){r.classList.add('arriving');r.setAttribute('data-fx',f.split('|')[0])}"
           "else if(r.hasAttribute('data-boot')&&!sessionStorage.getItem('booted'))r.classList.add('boot')}catch(e){}})(document.documentElement)</script>")
LANG_CSS = '<style>[data-lang="en"] [lang="fr"], [data-lang="fr"] [lang="en"] { display: none !important; } main { overflow-x: clip; }</style>'  # clip: an element waiting to slide in from the right must not widen the page
# Language: the same key as the current site. Attributes carry their French copy in data-fr-<name>.
LANG_JS = """<script>
(function () {
  var r = document.documentElement, ATTR = ['aria-label', 'alt', 'title', 'data-curtain', 'data-at', 'placeholder'];
  function apply(l) {
    r.lang = l; r.setAttribute('data-lang', l);
    ATTR.forEach(function (a) {
      Array.prototype.forEach.call(document.querySelectorAll('[data-fr-' + a + ']'), function (el) {
        if (!el.hasAttribute('data-en-' + a)) el.setAttribute('data-en-' + a, el.getAttribute(a) || '');
        el.setAttribute(a, el.getAttribute('data-' + l + '-' + a));
      });
    });
    if (window.__titles) document.title = window.__titles[l];
  }
  apply(r.getAttribute('data-lang') || 'en');
  Array.prototype.forEach.call(document.querySelectorAll('[data-lang-toggle]'), function (b) {
    b.addEventListener('click', function () { var l = r.lang === 'fr' ? 'en' : 'fr'; try { localStorage.setItem('lang', l); } catch (e) {} apply(l); });
  });
})();
</script>"""


TONE = {'me': 1, 'journey': 1, 'decisions': 2, 'ovh': 2, 'projects': 3, 'arena': 3, 'offduty': 4, 'contact': 4}
NEXT = {'story': ('journey', ('The trip', 'Le trajet')), 'journey': ('case', ('In the rain', 'Sous la pluie')), 'case': ('proof', ('Proof', 'Preuves')),
        'proof': ('replay', ('Replay', 'Décodeur')), 'replay': ('match', ('Match', 'Match')), 'match': ('cv', ('CV', 'CV'))}


def transform(name, src):
    """The kit's build steps (build_v4_kit.py, transform)."""
    src = src.replace('<h2 class="h2" data-reveal>', '<h2 class="h2" data-reveal="bar">')
    if name == 'story':
        src = src.replace('</h2></div>\n        <div class="road"', '</h2><a class="link" href="journey.html" %s data-reveal>%s <span class="arrow">→</span></a></div>\n        <div class="road"' % (A('data-curtain', 'The trip', 'Le trajet'), L('Travel the whole trip', 'Faire tout le trajet')), 1)
        src = src.replace('<h2 class="quote" data-reveal="blinds">', '<h2 class="quote" data-read>')
        for k, t in TONE.items():
            for cls in ('sec', 'contact'):
                src = src.replace('<section class="%s" id="%s">' % (cls, k), '<section class="%s" id="%s" data-tone="%d">' % (cls, k, t))
    if name in ('index', 'story', 'case', 'proof'):
        src = re.sub(r'<span data-count="(\d+)">(.*?)</span>(?=<span class="u">)', lambda m: odo(m.group(1)), src)
    return src


def bigword(name):
    """The giant word above the footer: the link to the next page of the tour (kit pattern 25)."""
    if name not in NEXT:
        return '<div class="bigword" aria-hidden="true" data-reveal="zoom"><span class="stripe-glow"><span class="stripe">Daback Ba</span></span></div>'
    page, lab = NEXT[name]
    return ('<a class="bigword next" id="next" href="%s.html" %s data-reveal="zoom" style="font-size:min(17.4vw, %.1fvw)"><small>%s</small><span class="stripe-glow"><span class="stripe">%s</span></span><span class="arrow" aria-hidden="true"> →</span></a>'
            % (page, A('data-curtain', *lab), 150.0 / (max(len(lab[0]), len(lab[1])) + 2), L('Next stop', 'Prochain arrêt'), L(esc(lab[0]), esc(lab[1]))))


def footer():
    c = me['person']['contact']
    return ('<footer class="foot"><div class="wrap"><span>%s <a class="link" href="%sapi/me.json">api/me.json</a>.</span>' % (bi(me['site']['footer']), ROOT)
            + '<a class="link" href="journey.html" %s>%s</a>' % (A('data-curtain', 'The trip', 'Le trajet'), L('The trip', 'Le trajet'))
            + '<a class="link" href="case.html" %s>%s</a>' % (A('data-curtain', 'In the rain', 'Sous la pluie'), L('Case study', 'Étude de cas'))
            + '<a class="link" href="proof.html" %s>%s</a>' % (A('data-curtain', 'Proof', 'Preuves'), L('Check every claim', 'Vérifier chaque affirmation'))
            + '<a class="link" href="proof.html#credits" %s>%s</a>' % (A('data-curtain', 'Proof', 'Preuves'), L('Credits: map © OpenStreetMap (ODbL), 3D models CC BY 4.0 and CC0', 'Crédits : carte © OpenStreetMap (ODbL), modèles 3D CC BY 4.0 et CC0'))
            + '<a class="link" href="%s" rel="noopener">GitHub</a><a class="link" href="%s" rel="noopener">LinkedIn</a><a class="link" href="mailto:%s">%s</a></div></footer>' % (esc(c['github']), esc(c['linkedin']), esc(c['email']), L('Email', 'E-mail')))


DESC = ('From Dakar to Rennes. Software Engineer specialising in AI. Apprentice at OVHcloud, MSc student at Epitech Rennes. Open to a full-time role from September 2027.',
        'Portfolio · OVHcloud · Epitech Rennes · from Dakar to Rennes')


def cur(key, k): return ' aria-current="page"' if key == k else ''


def page(name):
    dp, theme, title, key, prog, palms, foot = PAGES[name]
    src = transform(name, fill((HERE / 'pages' / (name + '.html')).read_text(encoding='utf-8')))
    css, body = src.split('</style>', 1); css = css.split('<style>', 1)[1]
    script = ''
    if '<script>' in body: body, script = body.split('<script>', 1); script = '<script>' + script
    lock = ' data-theme-lock' if name == 'cv' else ''
    h = ['<!DOCTYPE html>', '<html lang="en" data-theme="%s" data-page="%s"%s>' % (theme, dp, lock + (' data-boot' if name == 'index' else '')), '<head>', '<meta charset="utf-8" />', ('<base href="/" />' if name == '404' and AT_ROOT else ''),
         '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />']
    if not AT_ROOT: h.append('<meta name="robots" content="noindex" />')
    else:
        h += ['<meta name="description" content="%s" />' % esc(DESC[0]), '<meta property="og:title" content="%s" />' % esc(title[0]),
              '<meta property="og:description" content="%s" />' % esc(DESC[1]), '<meta property="og:image" content="https://aking221.github.io/og.jpg" />']
    h.append(FAVICON)
    h += ['<title>%s</title>' % esc(title[0]), '<script>window.__titles=%s</script>' % json.dumps({'en': title[0], 'fr': title[1]}, ensure_ascii=False), HEAD_JS, LANG_CSS,
          '<link rel="stylesheet" href="assets/system.css" />', '<link rel="stylesheet" href="assets/motion.css" />', '<link rel="stylesheet" href="assets/wow.css" />',
          '<style>' + css.rstrip() + '\n</style>', '</head>', '<body>',
          '<a class="skip" href="#main">%s</a>' % L('Skip to content', 'Aller au contenu'),
          '<div class="fx" aria-hidden="true"><div class="fx-bands">' + '<i></i>' * 8 + '</div><div class="fx-dots"></div><div class="fx-scan"></div><div class="fx-sheet"></div><div class="fx-iris"></div><div class="fx-route"></div><div class="fx-rain">' + '<i></i>' * 14 + '</div><div class="fx-shutter"></div><b class="fx-label"></b></div>' + ('<div class="boot" aria-hidden="true"><i></i></div>' if name == 'index' else '')]
    if prog: h.append('<div class="progress" aria-hidden="true"></div>')
    if name != 'world':
        h.append('<div class="sky" aria-hidden="true"><div class="sun"></div>' + ((PALM.format(c='b') + PALM.format(c='a')) if palms else '') + '</div>')
    h.append('<div class="grain" aria-hidden="true"></div>')
    if name not in ('cv', '404'):
        h.append('<header class="bar">\n  <a class="brand" href="index.html" %s>' % A('data-curtain', 'The city', 'La ville') + MARK
                 + '<span><b><span class="full">%s</span><span class="short">A. A. Daback Ba</span></b><small>%s</small></span></a>\n  <nav class="nav" aria-label="Site">' % (esc(me['person']['name']), L('software engineer · AI', 'ingénieur logiciel · IA'))
                 + ''.join('<a href="%s" %s%s>%s</a>' % (hr, A('data-curtain', *c), cur(key, k), L(*lab)) for k, hr, c, lab, _, _ in NAV)
                 + '</nav>' + pages_menu(name) + '\n  <a class="pill cv" href="cv.html" data-curtain="CV">CV</a>\n'
                 + '  <button class="pill icon" type="button" data-theme-toggle %s><svg class="i-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="currentColor"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><svg class="i-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" fill="currentColor"/></svg></button>\n' % A('aria-label', 'Switch between night and day theme', 'Passer du thème nuit au thème jour')
                 + '  <button class="pill" type="button" data-lang-toggle %s>%s</button>\n</header>' % (A('aria-label', 'Passer en français', 'Switch to English'), L('FR', 'EN')))
    h.append(body.strip())
    if foot: h.append(bigword(name) + footer())
    if name not in ('cv', '404'):
        h.append('<nav class="tabbar" aria-label="Site">' + ''.join('<a href="%s" %s%s><svg viewBox="0 0 24 24" aria-hidden="true">%s</svg>%s</a>' % (hr, A('data-curtain', *c), cur(key, k), ico, L(*short)) for k, hr, c, _, short, ico in NAV) + '<button type="button" data-pages><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>%s</button></nav>' % L('More', 'Plus'))
    h.append('<script src="assets/motion.js"></script>')
    h.append('<script src="assets/wow.js"></script>')
    h.append(LANG_JS)
    if script: h.append(script.strip())
    h += ['</body>', '</html>', '']
    return links('\n'.join(h))


def assets():
    os.makedirs(OUT / 'assets', exist_ok=True)
    fonts = ('../' + ROOT) + 'fonts/'
    for f in ('system.css', 'motion.css', 'motion.js', 'wow.css', 'wow.js'):
        s = (HERE / 'assets' / f).read_text(encoding='utf-8').replace('https://aking221.github.io/fonts/', fonts)
        (OUT / 'assets' / f).write_text(s, encoding='utf-8', newline='\n')
    # F1TENTH racetracks geometry: its own folder, with its licence (GPL-3.0) and its credit
    shutil.copytree(HERE / 'data' / 'tracks', OUT / 'data' / 'tracks', dirs_exist_ok=True)


assets()
for name in PORTED:
    (OUT / (name + '.html')).write_text(page(name), encoding='utf-8', newline='\n')
    print('built', OUT.name + '/' + name + '.html')
