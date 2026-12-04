"""Builds story.html (the scroll version) from the 3D world's chapters in index.html and from api/me.json.

    python tools/story.py
"""
import html as H
import json
import re
from pathlib import Path

D = Path(__file__).resolve().parent.parent
src = (D / "index.html").read_text(encoding="utf-8")
me = json.loads((D / "api" / "me.json").read_text(encoding="utf-8"))


def between(a, b, s=src):
    i = s.index(a); j = s.index(b, i) + len(b)
    return s[i:j]


def bi(v, tag="span"):
    """Bilingual text: one element per language."""
    return '<%s lang="en">%s</%s><%s lang="fr">%s</%s>' % (tag, H.escape(v["en"]), tag, tag, H.escape(v["fr"]), tag)


sprite = between('  <svg width="0" height="0"', '  </svg>\n')
arts = {m.group(1): m.group(0) for m in re.finditer(r'    <article class="place" id="(\w+)".*?    </article>\n', src, flags=re.S)}

ORDER = [("me", "portrait"), ("journey", "globe"), ("decisions", "fork"), ("ovh", "graph"), ("quests", "layers"),
         ("arena", "podium"), ("offduty", "bars"), ("contact", "ring")]
NAMES = {"me": ("About", "Qui je suis"), "journey": ("Dakar → Rennes", "Dakar → Rennes"), "decisions": ("Decisions", "Décisions"),
         "ovh": ("OVHcloud", "OVHcloud"), "quests": ("Projects", "Projets"), "arena": ("Hackathons", "Hackathons"),
         "offduty": ("Discipline", "Discipline"), "contact": ("Contact", "Contact")}

# Chapitre « Décisions » : les ADR de me.json
adrs = []
for d in me["decisions"]:
    adrs.append("""        <article class="adr">
          <header><span class="mono adr-id">%s · %s</span><span class="mono adr-st">%s</span></header>
          <h3>%s</h3>
          <dl>
            <dt class="mono">%s</dt><dd>%s</dd>
            <dt class="mono">%s</dt><dd>%s</dd>
            <dt class="mono">%s</dt><dd>%s</dd>
          </dl>
        </article>""" % (d["id"], d["year"], bi({"en": d["status"], "fr": {"accepted": "acceptée"}.get(d["status"], d["status"])}), bi(d["title"]),
                         bi({"en": "context", "fr": "contexte"}), bi(d["context"]),
                         bi({"en": "decision", "fr": "décision"}), bi(d["decision"]),
                         bi({"en": "consequences", "fr": "conséquences"}), bi(d["consequences"])))
arts["decisions"] = """    <section class="chap" id="decisions" data-shape="fork">
      <p class="kicker mono">03 · <span lang="en">decision records</span><span lang="fr">journal de décisions</span></p>
      <h2><span lang="en">Three forks in the road, written down like ADRs</span><span lang="fr">Trois bifurcations, écrites comme des ADR</span></h2>
      <p class="lead"><span lang="en">At OVHcloud I write architecture decisions down so someone else can pick them up. I do the same with my own: context, decision, consequences.</span><span lang="fr">Chez OVHcloud, j'écris les décisions d'architecture pour qu'un autre puisse les reprendre. Je fais pareil avec les miennes : contexte, décision, conséquences.</span></p>
      <div class="adrs">
%s
      </div>
      <p class="mono tip"><span lang="en">source:</span><span lang="fr">source :</span> <a href="api/me.json">api/me.json</a> → decisions</p>
    </section>
""" % "\n".join(adrs)

# Contact : la disponibilité servie par l'API, en direct
API_BOX = """      <figure class="box api-box">
        <div class="box-head mono"><span class="dots"><i></i><i></i><i></i></span><span lang="en">this site is also an API</span><span lang="fr">ce site est aussi une API</span></div>
        <pre class="mono" id="api-out"><span class="p">$</span> curl -s aking221.github.io/api/me.json | jq .availability
%s</pre>
        <figcaption class="mono"><a href="api/me.json">me.json</a> · <a href="api/resume.json">resume.json</a> <span lang="en">(JSON Resume)</span><span lang="fr">(JSON Resume)</span> · <a href="abdou.vcf">vCard</a> · <a href="cv.html"><span lang="en">printable CV</span><span lang="fr">CV imprimable</span></a> · <a href="match.html">match</a></figcaption>
      </figure>
""" % H.escape(json.dumps({k: me["availability"][k] for k in ("status", "from", "contract", "roles", "based")}, ensure_ascii=False, indent=2))

secs = []
for n, (aid, shp) in enumerate(ORDER, 1):
    a = arts[aid]
    a = a.replace('<article class="place"', '<section class="chap" data-shape="%s"' % shp, 1)
    # Seule la fermeture du lieu (indentée de 4 espaces) devient </section> : les <article> imbriqués (ADR, projets) restent intacts
    a = re.sub(r'^    </article>$', '    </section>', a, flags=re.M)
    a = re.sub(r'(<p class="kicker mono">)0\d( · )', r'\g<1>%02d\2' % n, a, count=1)
    a = a.replace(' data-node="%s"' % aid, '')
    if aid == "contact":
        a = re.sub(r'      <p class="mono tip">.*?</p>\n', API_BOX + '      <p class="mono tip"><span lang="en">tip: press</span><span lang="fr">astuce :</span> <kbd>Ctrl</kbd> <kbd>K</kbd> <span lang="en">to search everything</span><span lang="fr">pour tout chercher</span></p>\n', a, flags=re.S)
    secs.append(a)

nav = "\n".join('      <a href="#%s" data-for="%s"><i></i><span lang="en">%s</span><span lang="fr">%s</span></a>' % (aid, aid, NAMES[aid][0], NAMES[aid][1]) for aid, _ in ORDER)

p = me["person"]
ld = {
    "@context": "https://schema.org", "@type": "Person", "name": p["name"], "givenName": p["given"], "familyName": p["family"],
    "jobTitle": p["title"]["en"], "url": p["contact"]["site"], "email": "mailto:" + p["contact"]["email"], "image": p["contact"]["site"].rstrip("/") + "/og.jpg",
    "address": {"@type": "PostalAddress", "addressLocality": "Rennes", "addressCountry": "FR"},
    "alumniOf": [{"@type": "CollegeOrUniversity", "name": e["org"]} for e in me["education"]],
    "worksFor": {"@type": "Organization", "name": "OVHcloud"},
    "knowsLanguage": ["fr", "en"],
    "knowsAbout": [s["name"]["en"] if isinstance(s["name"], dict) else s["name"] for s in me["skills"] if s["level"] in ("daily", "solid")],
    "award": [c["short"]["en"] for c in me["competitions"]],
    "sameAs": [p["contact"]["linkedin"], p["contact"]["github"]],
}

head = between("<!DOCTYPE html>", "  <link rel=\"preload\" href=\"fonts/inter-800.woff2\" as=\"font\" type=\"font/woff2\" crossorigin />\n")
head = head.replace('<meta name="theme-color" content="#f6f0e7" />', '<meta name="theme-color" content="#0b0b0d" />')
head = head.replace("An explorable 3D portfolio", "A portfolio told in particles")

page = head + """  <script>
    (function () {
      var d = document.documentElement, l = localStorage.getItem('lang');
      if (!l) l = (navigator.language || 'en').toLowerCase().indexOf('fr') === 0 ? 'fr' : 'en';
      d.dataset.lang = l; d.lang = l;
    })();
  </script>
  <script type="application/ld+json">""" + json.dumps(ld, ensure_ascii=False) + """</script>
  <script type="importmap">{ "imports": { "three": "./vendor/three.module.min.js" } }</script>
  <link rel="stylesheet" href="story.css" />
</head>
<body>
""" + sprite + """  <a class="skip" href="#me"><span lang="en">Skip to content</span><span lang="fr">Aller au contenu</span></a>
  <canvas id="scene" aria-hidden="true"></canvas>
  <div class="veil" aria-hidden="true"></div>

  <header class="top">
    <a class="brand" href="#top" aria-label="Back to top"><b>Abdou Aziz Daback Ba</b><small class="mono"><span lang="en">backend &amp; infrastructure</span><span lang="fr">backend &amp; infrastructure</span></small></a>
    <div class="top-r" id="top-menu">
      <span class="avail mono"><i></i><span lang="en">open to work · 09/2027</span><span lang="fr">dispo en CDI · 09/2027</span></span>
      <div class="modes mono" role="group" aria-label="View">
        <a href="index.html" class="mode-link" data-mode="world"><span lang="en">3D<span class="m-hide"> world</span></span><span lang="fr"><span class="m-hide">monde </span>3D</span></a>
        <span class="mode-on"><span lang="en">read</span><span lang="fr">lecture</span></span>
        <a href="match.html" class="mode-link">match</a>
        <a href="replay.html" class="mode-link"><span lang="en">replay</span><span lang="fr">rejouer</span></a>
      </div>
      <button class="tbtn mono" type="button" data-cmdk aria-label="Search (Ctrl K)">⌘K<span class="ml"><span lang="en">Search</span><span lang="fr">Rechercher</span></span></button>
      <button class="tbtn mono" id="lang-toggle" type="button" aria-label="Switch language"><span lang="en">FR</span><span lang="fr">EN</span><span class="ml"><span lang="en">Français</span><span lang="fr">English</span></span></button>
    </div>
    <button class="tbtn burger" type="button" data-menu aria-controls="top-menu" aria-expanded="false" aria-label="Menu"><span class="bg-ic" aria-hidden="true"><i></i><i></i><i></i></span></button>
  </header>

  <nav class="rail mono" aria-label="Chapters">
""" + nav + """
  </nav>

  <main id="top">
    <section class="hero" data-shape="portrait">
      <p class="eyebrow mono"><span lang="en">Software Engineer · Backend &amp; Infrastructure</span><span lang="fr">Software Engineer · Backend &amp; Infrastructure</span></p>
      <h1>Abdou Aziz<br /><span class="acc">Daback Ba</span></h1>
      <p class="hero-line"><span lang="en"><b>If I can't replay it, I don't trust it.</b> From Dakar to OVHcloud, I build systems that give the same answer every time, and I prove it before I claim it.</span><span lang="fr"><b>Je ne crois que ce que je peux rejouer.</b> De Dakar à OVHcloud, je construis des systèmes qui donnent la même réponse à chaque fois, et je le prouve avant de le dire.</span></p>
      <div class="hero-meta mono">
        <span>OVHcloud · Exchange</span><span>Epitech Rennes · MSc '27</span><span><span lang="en">2 hackathon podiums</span><span lang="fr">2 podiums en hackathon</span></span>
      </div>
      <div class="hero-cta">
        <a class="btn primary" href="match.html"><span lang="en">Hiring? Test your job offer</span><span lang="fr">Recruteur ? Testez votre offre</span> →</a>
        <a class="btn" href="cv.html"><span lang="en">CV (PDF)</span><span lang="fr">CV (PDF)</span></a>
      </div>
      <a class="scroll-cue mono" href="#me"><span lang="en">or scroll to read the story</span><span lang="fr">ou faites défiler pour lire l'histoire</span> <i></i></a>
    </section>

""" + "\n".join(secs) + """
    <footer class="foot mono">© 2026 Abdou Aziz Daback Ba · <span lang="en">every dot is drawn live with three.js</span><span lang="fr">chaque point est dessiné en direct avec three.js</span> · <a href="index.html" data-mode="world"><span lang="en">3D world</span><span lang="fr">monde 3D</span></a> · <a href="match.html">match</a> · <a href="replay.html"><span lang="en">replay</span><span lang="fr">rejouer</span></a> · <a href="cv.html">CV</a> · <a href="api/me.json">API</a> · <a href="mailto:abdou-aziz-daback.ba@epitech.eu">e-mail</a> · <a href="https://github.com/Aking221/Aking221.github.io" target="_blank" rel="noopener"><span lang="en">source</span><span lang="fr">code source</span> ↗</a></footer>
  </main>

  <div class="toast mono" id="toast" role="status" aria-live="polite"></div>
  <script src="story.js" defer></script>
  <script src="cmdk.js" defer></script>
  <script src="menu.js" defer></script>
  <script type="module" src="scene.js"></script>
</body>
</html>
"""
(D / "story.html").write_text(page, encoding="utf-8", newline="\n")
print("story.html", len(page))
