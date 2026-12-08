# Atlas de feuillage 2×2 (RGBA, 1024 px) peint feuille par feuille : neem, manguier, flamboyant en fleurs, bougainvillier.
# python -P tools/blender/leaf_atlas.py <out.png>
import sys, math, random
from PIL import Image, ImageDraw, ImageFilter

S = 512
img = Image.new('RGBA', (2 * S, 2 * S), (0, 0, 0, 0))

def leaf(d, cx, cy, L, W, ang, col):
    pts = []
    for k in range(24):
        t = k / 23 * math.pi
        x = math.cos(t) * L / 2; y = math.sin(t) * W / 2 * (1 - 0.3 * math.cos(t))
        pts.append((x, y))
    pts += [(x, -y) for (x, y) in reversed(pts)]
    ca, sa = math.cos(ang), math.sin(ang)
    d.polygon([(cx + x * ca - y * sa, cy + x * sa + y * ca) for x, y in pts], fill=col)
    d.line([(cx - L / 2 * ca, cy - L / 2 * sa), (cx + L / 2 * ca, cy + L / 2 * sa)], fill=tuple(max(0, c - 25) for c in col[:3]) + (255,), width=1)

def tile(ox, oy, kind, seed):
    rnd = random.Random(seed)
    t = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(t)
    # rameaux sombres au centre
    for _ in range(9):
        a = rnd.uniform(0, 6.28); r = rnd.uniform(140, 230)
        d.line([(S / 2, S / 2), (S / 2 + math.cos(a) * r, S / 2 + math.sin(a) * r)], fill=(70, 52, 36, 255), width=4)
    n = {'neem': 520, 'mango': 300, 'flamb': 620, 'bougain': 420}[kind]
    subs = [(S / 2 + math.cos(k * 1.3 + seed) * S * rnd.uniform(0.05, 0.28), S / 2 + math.sin(k * 1.3 + seed) * S * rnd.uniform(0.05, 0.28)) for k in range(7)]
    for i in range(n):
        # grappes irrégulières : chaque feuille autour d'un des sous-centres, densité qui s'éclaircit vers le bord
        sx, sy = subs[rnd.randrange(len(subs))]
        cx, cy = rnd.gauss(sx, S * 0.09), rnd.gauss(sy, S * 0.09)
        if math.hypot(cx - S / 2, cy - S / 2) > S * 0.46: continue
        if kind == 'neem':
            g = rnd.randint(-18, 18); col = (78 + g, 118 + g, 42 + g // 2, 255); leaf(d, cx, cy, rnd.uniform(34, 50), rnd.uniform(10, 14), rnd.uniform(0, 6.28), col)
        elif kind == 'mango':
            g = rnd.randint(-15, 15); col = (40 + g, 78 + g, 30 + g // 2, 255)
            if rnd.random() < 0.12: col = (112 + g, 88 + g, 52, 255)                                           # jeunes feuilles brun-rouge
            leaf(d, cx, cy, rnd.uniform(70, 100), rnd.uniform(16, 22), rnd.uniform(0, 6.28), col)
        elif kind == 'flamb':
            if rnd.random() < 0.42:
                f = rnd.choice([(214, 48, 30), (232, 74, 32), (196, 36, 28), (240, 110, 40)])
                for p in range(5):
                    pa = p / 5 * 6.28 + rnd.uniform(0, 0.4); d.ellipse([cx + math.cos(pa) * 7 - 7, cy + math.sin(pa) * 7 - 7, cx + math.cos(pa) * 7 + 7, cy + math.sin(pa) * 7 + 7], fill=f + (255,))
            else:
                g = rnd.randint(-15, 15); leaf(d, cx, cy, rnd.uniform(40, 60), rnd.uniform(6, 9), rnd.uniform(0, 6.28), (70 + g, 120 + g, 40, 255))
        else:
            if rnd.random() < 0.6:
                f = rnd.choice([(214, 40, 140), (230, 70, 160), (190, 30, 120), (240, 110, 180)])
                for p in range(3):
                    pa = p / 3 * 6.28 + rnd.uniform(0, 1); leaf(d, cx + math.cos(pa) * 6, cy + math.sin(pa) * 6, 20, 15, pa, f + (255,))
            else:
                g = rnd.randint(-15, 15); leaf(d, cx, cy, rnd.uniform(26, 36), rnd.uniform(14, 18), rnd.uniform(0, 6.28), (58 + g, 104 + g, 38, 255))
    img.paste(t, (ox, oy))

tile(0, 0, 'neem', 1); tile(S, 0, 'mango', 2); tile(0, S, 'flamb', 3); tile(S, S, 'bougain', 4)
# bords transparents : on étale la couleur sous l'alpha pour éviter les liserés noirs au filtrage
rgb = img.convert('RGB'); a = img.split()[3]
bg = rgb.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(6))
out = Image.composite(rgb, bg, a.point(lambda v: 255 if v > 0 else 0)); out.putalpha(a)
out.save(sys.argv[1])
