"""Builds the real Dakar of the 3D city from OpenStreetMap, once, offline.

    python tools/dakar/make_city.py

Input : tools/dakar/raw/dakar_osm_2026-12-08.json.gz  (Overpass extract, ODbL, names kept only for public landmarks)
Output: data/dakar/city.json   footprints, streets, beaches and green areas, in metres around the Monument
        data/dakar/height.png  the ground: land from the OSM coastline, the two Mamelles, sea floor; 16 bits in R and G

What is measured and what is estimated, written in city.json and on the site:
  - footprints, streets, coastline, beaches, green areas: OpenStreetMap, as mapped on 2026-12-08;
  - heights: OSM `height` or `building:levels` where present (a few hundred buildings), estimated elsewhere
    from the kind of building and a seed fixed per building id, so the city does not change between builds;
  - where OSM has the streets but not yet the buildings, low houses are estimated along the real streets
    (flag `estimated` in the file, counted in `stats`);
  - relief: the two Mamelles are modelled from their known summits (no elevation model was downloaded).
Nothing is drawn by hand. The script fails above its budget.
"""
import gzip
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
SITE = HERE.parents[1]
RAW = HERE / 'raw' / 'dakar_osm_2026-12-08.json.gz'
RAW_RENNES = HERE / 'raw' / 'rennes_osm_2026-12-08.json.gz'
OUT = SITE / 'data' / 'dakar'

LAT0, LON0 = 14.72216, -17.49496                 # the Monument of the African Renaissance (OSM way centroid)
KX, KY = 111320.0 * math.cos(math.radians(LAT0)), 110574.0
X0, X1, Z0, Z1 = -4300.0, 2500.0, -2170.0, 1500.0   # x east, z south, metres: Almadies to Fann-Mermoz (north edge = the extract's)
RES = 8.0                                           # height map: one pixel = 8 m
BUDGET = {'buildings': 36000, 'json_bytes': 4_200_000}
# Rennes, sewn to the east: 2.8 x 2.2 km of its centre around Place de la République, after a seam of 200 m (« 4 000 km retirés »)
RLAT0, RLON0 = 48.1097, -1.6785
RKX = 111320.0 * math.cos(math.radians(RLAT0))
SEAM, RHX, RHZ = 200.0, 1400.0, 1100.0
RCX, RCZ = X1 + SEAM + RHX, -335.0
XE = RCX + RHX


def proj(p): return ((p['lon'] - LON0) * KX, -(p['lat'] - LAT0) * KY)
def inside(x, z, m=0): return X0 - m <= x <= X1 + m and Z0 - m <= z <= Z1 + m


def rdp(pts, eps):
    """Douglas-Peucker on an open polyline (list of (x, z))."""
    if len(pts) < 3: return pts
    a, b = np.array(pts[0]), np.array(pts[-1]); ab = b - a; L = np.hypot(*ab)
    P = np.array(pts[1:-1])
    d = np.abs(ab[0] * (P[:, 1] - a[1]) - ab[1] * (P[:, 0] - a[0])) / L if L > 1e-9 else np.hypot(*(P - a).T)
    i = int(np.argmax(d))
    if d[i] > eps: return rdp(pts[:i + 2], eps)[:-1] + rdp(pts[i + 1:], eps)
    return [pts[0], pts[-1]]


def area(poly):
    x, z = np.array(poly).T
    return 0.5 * float(np.dot(x, np.roll(z, -1)) - np.dot(z, np.roll(x, -1)))


def hsh(i, k=0):
    """A number in [0, 1) fixed by an OSM id: heights and colours do not move between builds."""
    v = (int(i) * 2654435761 + k * 40503) & 0xFFFFFFFF
    v ^= v >> 15; v = (v * 2246822519) & 0xFFFFFFFF; v ^= v >> 13
    return v / 4294967296.0


def main():
    osm = json.loads(gzip.open(RAW, 'rt', encoding='utf-8').read())
    E = osm['elements']
    ways = [e for e in E if e['type'] == 'way' and e.get('geometry')]

    # ── land and sea, from the OSM coastline (land is on the left of each way) ──
    W, H = int((X1 - X0) / RES) + 1, int((Z1 - Z0) / RES) + 1
    px = lambda x, z: ((x - X0) / RES, (z - Z0) / RES)
    img = Image.new('L', (W, H), 0); dr = ImageDraw.Draw(img)
    coast = [[proj(p) for p in w['geometry']] for w in ways if w['tags'].get('natural') == 'coastline']
    # chain the ways end to start, then carry each loose end straight on to the edge of the box,
    # so the line splits the box in two: the extract stops a little short of the edge at Almadies
    chains = []
    for c in coast:
        for ch in chains:
            if math.dist(ch[-1], c[0]) < 1: ch.extend(c[1:]); break
            if math.dist(c[-1], ch[0]) < 1: ch[:0] = c[:-1]; break
        else: chains.append(list(c))
    def carry(p, q):
        # the shortest way out: straight to the nearest edge of the box (the extract stops at the edge of its own box)
        e = min(((p[0] - X0, (X0 - 50, p[1])), (X1 - p[0], (X1 + 50, p[1])), (p[1] - Z0, (p[0], Z0 - 50)), (Z1 - p[1], (p[0], Z1 + 50))), key=lambda t: t[0])
        return [p, e[1]]
    for c in chains:
        c = carry(c[0], c[1])[::-1] + c[1:-1] + carry(c[-1], c[-2])
        dr.line([px(x, z) for x, z in c], fill=255, width=2)
    ImageDraw.floodfill(img, px(0, 0), 128)                  # the Monument stands on land
    land = np.array(img) == 128
    land |= ndimage.binary_dilation(land) & (np.array(img) == 255)   # the coast line itself is land
    d_land = ndimage.distance_transform_edt(land) * RES      # metres to the sea, on land
    d_sea = ndimage.distance_transform_edt(~land) * RES      # metres to the land, at sea
    gx, gz = np.meshgrid(X0 + np.arange(W) * RES, Z0 + np.arange(H) * RES)

    # cliffs of the Corniche, beaches: from OSM, they shape the first metres from the sea
    near = lambda lines, r: ndimage.distance_transform_edt(~lines) * RES < r
    def raster(polys, filled=True, width=3):
        im = Image.new('L', (W, H), 0); d = ImageDraw.Draw(im)
        for p in polys:
            q = [px(x, z) for x, z in p]
            if len(q) > 2 and filled: d.polygon(q, fill=255)
            elif len(q) > 1: d.line(q, fill=255, width=width)
        return np.array(im) > 0
    cliffs = raster([[proj(p) for p in w['geometry']] for w in ways if w['tags'].get('natural') == 'cliff'], filled=False)
    beach = raster([[proj(p) for p in w['geometry']] for w in ways if w['tags'].get('natural') == 'beach'])
    cliffy = near(cliffs, 60)

    # ── the ground ──
    rng = np.random.default_rng(221)
    noise = ndimage.gaussian_filter(rng.standard_normal((H, W)), 6) * 9
    h = np.where(land, 1.2 + np.minimum(d_land * 0.05, 14.0) + noise * np.clip(d_land / 200, 0, 1), -np.minimum(0.6 + d_sea * 0.035, 9.0))
    h = np.where(land & beach, np.minimum(h, 0.3 + d_land * 0.04), h)
    h = np.where(land & cliffy & ~beach, np.maximum(h, np.minimum(d_land * 1.1, 16.0)), h)
    # the two Mamelles: the Monument's hill and the lighthouse's, the only relief that counts in Dakar
    LH = proj({'lat': 14.72378, 'lon': -17.50185})
    for (cx, cz, top, R) in ((0.0, 0.0, 100.0, 255.0), (LH[0], LH[1], 105.0, 230.0)):
        r = np.hypot(gx - cx, gz - cz)
        bump = top * np.exp(-(r / R) ** 2 * 1.35) * (1 + 0.04 * noise / 9)
        bump = np.where(r < 22, top, bump)                   # a flat summit: the esplanade, the lighthouse yard
        h = np.where(land, np.maximum(h, bump), h)
    h = ndimage.gaussian_filter(h, 0.8)
    def ground(x, z):
        i, j = (np.atleast_1d(np.asarray(z, float)) - Z0) / RES, (np.atleast_1d(np.asarray(x, float)) - X0) / RES
        return ndimage.map_coordinates(h, [i, j], order=1, mode='nearest')
    def is_land(x, z):
        i, j = int(round((z - Z0) / RES)), int(round((x - X0) / RES))
        return 0 <= i < H and 0 <= j < W and bool(land[i, j])

    # ── buildings ──
    # colours seen on photographs of Dakar from above: mostly white, off-white and light grey, then cream, sand and a few pastels
    # Couleurs d'enduit vues dans les rues de Dakar : beaucoup de blanc et de crème, puis ocre, saumon, rose, jaune, bleu ciel, vert d'eau.
    # (la répartition est une estimation d'après les photos, pas une donnée)
    PAL = ['#f5f2ec', '#f0ede6', '#ebe7df', '#f3efe6', '#efe8da', '#f2ead8', '#e9dcc1',
           '#e6c88f', '#dcae6a', '#ebb48f', '#e29c7a', '#e8b6b0', '#d98c84', '#c8765a',
           '#f0d878', '#e8c24a', '#a9c9dc', '#8fb4cf', '#b8d6bf', '#cfe0b4']
    out_b, n_levels, n_height = [], 0, 0
    def add_building(poly, H_m, kind, bid):
        xs, zs = zip(*poly); base = float(np.min(ground(np.array(xs), np.array(zs))))
        q = [(round(x * 4), round(z * 4)) for x, z in poly]     # quarter metres
        flat = [q[0][0], q[0][1]]
        for a, b in zip(q, q[1:]): flat += [b[0] - a[0], b[1] - a[1]]
        out_b.append([round(H_m * 10), round(base * 10), int(hsh(bid, 3) * len(PAL)), kind] + flat)
    for w in ways:
        t = w['tags']; b = t.get('building')
        if not b or b == 'no': continue
        g = [proj(p) for p in w['geometry']]
        if len(g) < 4 or g[0] != g[-1] and math.hypot(g[0][0] - g[-1][0], g[0][1] - g[-1][1]) > 0.5: continue
        g = rdp(g[:-1] + [g[0]], 0.35)[:-1]
        if len(g) < 3 or not inside(*np.mean(g, axis=0)): continue
        A = abs(area(g))
        if A < 9: continue
        if area(g) < 0: g = g[::-1]
        kind = 0
        try:
            if 'height' in t: Hm = float(t['height'].replace('m', '').strip()); n_height += 1
            elif 'building:levels' in t: Hm = float(t['building:levels']) * 3.1 + 0.9; n_levels += 1
            else: raise ValueError
        except ValueError:
            r = hsh(w['id'])
            lv = 1 if r < 0.12 else 2 if r < 0.62 else 3 if r < 0.86 else 4 if r < 0.95 else 5
            if b in ('apartments', 'hotel', 'office', 'commercial', 'university', 'hospital', 'dormitory'): lv += 2
            if A > 600: lv += 1
            if b in ('roof', 'kiosk', 'shed', 'garage', 'hut'): lv = 1
            Hm = lv * 3.1 + 0.9; kind = 1
        if b == 'mosque' or t.get('amenity') == 'place_of_worship' and t.get('religion') == 'muslim': kind = 3
        if b == 'construction': kind = 4
        if b == 'roof': kind = 5
        add_building(g, Hm, kind, w['id'])
    n_osm = len(out_b)

    # ── streets ──
    WIDTH = {'motorway': 16, 'trunk': 15, 'trunk_link': 7, 'primary': 12, 'primary_link': 7, 'secondary': 10, 'secondary_link': 6, 'tertiary': 8.5,
             'unclassified': 7, 'residential': 6.5, 'living_street': 5, 'service': 4.5, 'track': 4, 'busway': 7, 'pedestrian': 5}
    CLASS = {k: i for i, k in enumerate(WIDTH)}
    out_r, road_pts = [], []
    # junctions: a point shared by two streets (same OSM node, so same coordinates) survives the simplification,
    # so the browser can rebuild the street graph and route along it
    hways = [w for w in ways if w['tags'].get('highway') in WIDTH]
    seen = {}
    for w in hways:
        for p in {(p['lat'], p['lon']) for p in w['geometry']}: seen[p] = seen.get(p, 0) + 1
    for w in hways:
        hw = w['tags'].get('highway')
        G = w['geometry']; g = [proj(p) for p in G]
        if not any(inside(x, z, 50) for x, z in g): continue
        keep = [0] + [i for i in range(1, len(G) - 1) if seen[(G[i]['lat'], G[i]['lon'])] > 1] + [len(G) - 1]
        s2 = []
        for i0, i1 in zip(keep, keep[1:]): s2 += rdp(g[i0:i1 + 1], 0.6)[:-1]
        g = s2 + [g[-1]]
        surf = w['tags'].get('surface')
        major = hw in ('motorway', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link', 'tertiary', 'busway')
        # 1 paved, 0 sand or earth, 2 not mapped (drawn neutral, never guessed)
        paved = 1 if surf in ('asphalt', 'paved', 'concrete', 'paving_stones', 'sett', 'concrete:plates') or (major and not surf) else 0 if surf else 2
        q = [(round(x * 4), round(z * 4)) for x, z in g]
        flat = [q[0][0], q[0][1]]
        for a, b in zip(q, q[1:]): flat += [b[0] - a[0], b[1] - a[1]]
        out_r.append([CLASS[hw], paved, 1 if w['tags'].get('bridge') == 'yes' else 0] + flat)
        for a, b in zip(g, g[1:]):
            n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / 4))
            for k in range(n + 1): road_pts.append((a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, WIDTH[hw]))

    # ── areas: beaches, green, sport grounds, cemeteries ──
    def polys(pred):
        res = []
        for w in ways:
            if not pred(w['tags']): continue
            g = [proj(p) for p in w['geometry']]
            if len(g) < 4 or not any(inside(x, z) for x, z in g): continue
            g = rdp(g, 1.0)
            q = [(round(x * 2), round(z * 2)) for x, z in g]
            flat = [q[0][0], q[0][1]]
            for a, b in zip(q, q[1:]): flat += [b[0] - a[0], b[1] - a[1]]
            res.append(flat)
        return res
    areas = {
        'beach': polys(lambda t: t.get('natural') in ('beach', 'sand')),
        'green': polys(lambda t: t.get('natural') in ('scrub', 'heath', 'wood', 'grassland') or t.get('landuse') in ('grass', 'forest', 'meadow', 'recreation_ground') or t.get('leisure') in ('park', 'garden')),
        'pitch': polys(lambda t: t.get('leisure') in ('pitch', 'stadium', 'track')),
        'yard': polys(lambda t: t.get('landuse') in ('cemetery', 'military', 'construction', 'brownfield') or t.get('aeroway') == 'aerodrome'),
    }

    # ── where OSM has the streets but not yet the buildings: low houses along the real streets, flagged as estimated ──
    bpts = []
    for b in out_b:
        x, z = b[4] / 4, b[5] / 4; bpts.append((x, z))
        for k in range(6, len(b), 2): x += b[k] / 4; z += b[k + 1] / 4; bpts.append((x, z))
    btree = cKDTree(np.array(bpts)); RP = np.array(road_pts); rtree = cKDTree(RP[:, :2])
    no_build = np.zeros((H, W), bool)
    for key in ('beach', 'green', 'pitch', 'yard'):
        im = Image.new('L', (W, H), 0); d = ImageDraw.Draw(im)
        for f in areas[key]:
            x, z = f[0] / 2, f[1] / 2; q = [px(x, z)]
            for k in range(2, len(f), 2): x += f[k] / 2; z += f[k + 1] / 2; q.append(px(x, z))
            if len(q) > 2: d.polygon(q, fill=255)
        no_build |= np.array(im) > 0
    placed = []
    est = 0
    for w in hways:
        hw = w['tags'].get('highway')
        if hw not in ('residential', 'living_street', 'unclassified', 'tertiary', 'service', 'secondary'): continue
        g = [proj(p) for p in w['geometry']]
        for a, b in zip(g, g[1:]):
            L = math.hypot(b[0] - a[0], b[1] - a[1])
            if L < 8: continue
            ux, uz = (b[0] - a[0]) / L, (b[1] - a[1]) / L; nx, nz = -uz, ux
            n = int(L / 10)
            for k in range(n):
                s = (k + 0.5) * L / n
                for side in (-1, 1):
                    r = hsh(w['id'], k * 2 + (side > 0) + 11)
                    depth = 9 + r * 6; wid = 7.5 + hsh(w['id'], k * 5 + 3) * 3
                    off = WIDTH[hw] / 2 + 1.6 + depth / 2
                    cx, cz = a[0] + ux * s + nx * off * side, a[1] + uz * s + nz * off * side
                    if not inside(cx, cz) or not is_land(cx, cz): continue
                    i, j = int((cz - Z0) / RES), int((cx - X0) / RES)
                    if no_build[i, j] or h[i, j] > 34 or cliffy[i, j] or beach[i, j]: continue
                    if btree.query((cx, cz))[0] < 11: continue
                    dd, ii = rtree.query((cx, cz), k=6)
                    if any(d0 < RP[i0, 2] / 2 + depth / 2 for d0, i0 in zip(dd, ii)): continue
                    if placed and min(math.hypot(cx - px_, cz - pz_) for px_, pz_ in placed[-40:]) < 7.5: continue
                    hx, hz = ux * wid / 2, uz * wid / 2; dx, dz = nx * depth / 2, nz * depth / 2
                    poly = [(cx - hx - dx, cz - hz - dz), (cx + hx - dx, cz + hz - dz), (cx + hx + dx, cz + hz + dz), (cx - hx + dx, cz - hz + dz)]
                    if area(poly) < 0: poly = poly[::-1]
                    lv = 1 if r < 0.25 else 2 if r < 0.75 else 3
                    add_building(poly, lv * 3.1 + 0.9, 2, w['id'] * 131 + k * 7 + (side > 0))
                    placed.append((cx, cz)); est += 1

    # ── trees: OSM maps almost none, photographs show many in yards and along streets; placed at random where nothing else stands ──
    occ = Image.new('L', (W * 2, H * 2), 0); od = ImageDraw.Draw(occ)
    q2 = lambda x, z: ((x - X0) / RES * 2, (z - Z0) / RES * 2)
    for b in out_b:
        x, z = b[4] / 4, b[5] / 4; pts = [q2(x, z)]
        for k in range(6, len(b), 2): x += b[k] / 4; z += b[k + 1] / 4; pts.append(q2(x, z))
        if len(pts) > 2: od.polygon(pts, fill=255, outline=255)
    for w in hways:
        g = [q2(*proj(p)) for p in w['geometry']]
        if len(g) > 1: od.line(g, fill=255, width=max(1, int(WIDTH[w['tags']['highway']] / RES * 2 + 1)))
    occ = ndimage.binary_dilation(np.array(occ) > 0, iterations=1)
    land2 = np.kron(land, np.ones((2, 2), bool)); beach2 = np.kron(beach, np.ones((2, 2), bool)); green2 = np.kron(no_build, np.ones((2, 2), bool))
    rng2 = np.random.default_rng(7); trees = []
    d_occ = ndimage.distance_transform_edt(~occ) * RES / 2                  # metres to the nearest house or street
    clump = ndimage.gaussian_filter(rng2.standard_normal(occ.shape), 12); clump = (clump - clump.mean()) / clump.std()
    for zc in np.arange(Z0, Z1, 17.0):
        for xc in np.arange(X0, X1, 17.0):
            x, z = xc + rng2.uniform(-7, 7), zc + rng2.uniform(-7, 7)
            i, j = int((z - Z0) / RES * 2), int((x - X0) / RES * 2)
            if not (0 <= i < H * 2 and 0 <= j < W * 2) or not land2[i, j] or beach2[i, j] or occ[i, j]: continue
            hh = float(ground(x, z)[0])
            if hh > 40: continue                        # the tops of the Mamelles are bare
            p_ = 0.7 if green2[i, j] else (0.32 if d_occ[i, j] < 22 else 0.05)       # yards and streets; little on open ground
            if rng2.random() > p_ * np.clip(1 + 0.7 * clump[i, j], 0.15, 2.2): continue
            trees.append((round(x), round(z), int(rng2.integers(0, 250))))
    # ── Rennes, cousue à l'est : même chaîne, sans estimation de maisons (OSM y recense tout le bâti) ──
    ros = json.loads(gzip.open(RAW_RENNES, 'rt', encoding='utf-8').read())
    rways = [w for w in ros['elements'] if w['type'] == 'way' and w.get('geometry')]
    rproj = lambda p: ((p['lon'] - RLON0) * RKX + RCX, -(p['lat'] - RLAT0) * KY + RCZ)
    rin = lambda x, z, m=0: abs(x - RCX) <= RHX + m and abs(z - RCZ) <= RHZ + m
    WE = int((XE - X0) / RES) + 1
    gxe, gze = np.meshgrid(X0 + np.arange(WE) * RES, Z0 + np.arange(H) * RES)
    def raster_e(polys, filled=True, width=3):
        im = Image.new('L', (WE, H), 0); d = ImageDraw.Draw(im)
        for pl, wd in polys:
            q = [px(x, z) for x, z in pl]
            if len(q) > 2 and filled: d.polygon(q, fill=255)
            elif len(q) > 1: d.line(q, fill=255, width=max(1, int(round(wd / RES))))
        return np.array(im) > 0
    # the Vilaine: river and canal lines drawn at their width (not where it runs covered under the city), and the mapped water areas
    wl = [([rproj(p) for p in w['geometry']], 26 if w['tags']['waterway'] == 'river' else 18) for w in rways
          if w['tags'].get('waterway') in ('river', 'canal') and w['tags'].get('tunnel') != 'yes' and w['tags'].get('covered') != 'yes']
    wa = [([rproj(p) for p in w['geometry']], 0) for w in rways if w['tags'].get('natural') == 'water']
    water = raster_e(wl, filled=False) | raster_e(wa)
    rmask = (np.abs(gxe - RCX) <= RHX) & (np.abs(gze - RCZ) <= RHZ)
    he = np.full((H, WE), -9.0); he[:, :W] = h
    lande = np.zeros((H, WE), bool); lande[:, :W] = land
    rng3 = np.random.default_rng(35)
    rn = ndimage.gaussian_filter(rng3.standard_normal((H, WE)), 8) * 0.8
    RB = 4.0                                                    # Rennes drawn flat, a few metres above its river (no elevation model)
    he = np.where(rmask, RB + rn, he); he = np.where(rmask & water, -1.6, he)
    lande |= rmask & ~water
    # the seam: where both cities have land, the ground goes straight from one edge to the other
    j0, j1 = W - 1, int((RCX - RHX - X0) / RES)
    for i in range(H):
        if not (land[i, W - 1] and abs(Z0 + i * RES - RCZ) <= RHZ): continue
        a, b = he[i, j0], RB
        for j in range(j0 + 1, j1 + 1):
            t = (j - j0) / max(1, j1 - j0); he[i, j] = a + (b - a) * (3 * t * t - 2 * t ** 3); lande[i, j] = True
    sea = ~lande; d_sea_e = ndimage.distance_transform_edt(sea) * RES
    he = np.where(sea & (gxe > X1), -np.minimum(0.6 + d_sea_e * 0.035, 9.0), he)
    he[:, W - 2:] = ndimage.gaussian_filter(he[:, W - 2:], 0.8)
    he = np.where(rmask & water, -1.6, he)
    h, land, W = he, lande, WE
    # buildings: heights from OSM levels where tagged, else 3 to 6 floors (a seed per OSM id), stone and render colours
    n_r0 = len(out_b); n_rlev = 0
    PAL_R0 = len(PAL)
    PAL += ['#e9e1d0', '#ddd3bf', '#cfc6b4', '#bfb7aa', '#a9a39a', '#efe9dc', '#d8c3a0', '#c9b48e', '#b8a48a', '#e4d6b8']   # tuffeau, granit, enduits
    for w in rways:
        t = w['tags']; b = t.get('building')
        if not b or b == 'no': continue
        g = [rproj(p) for p in w['geometry']]
        if len(g) < 4 or math.hypot(g[0][0] - g[-1][0], g[0][1] - g[-1][1]) > 0.5: continue
        g = rdp(g[:-1] + [g[0]], 0.35)[:-1]
        if len(g) < 3 or not rin(*np.mean(g, axis=0)): continue
        A = abs(area(g))
        if A < 9: continue
        if area(g) < 0: g = g[::-1]
        kind = 6
        try:
            if 'height' in t: Hm = float(t['height'].replace('m', '').strip())
            elif 'building:levels' in t: Hm = float(t['building:levels']) * 3.2 + 1.5
            else: raise ValueError
            n_rlev += 1
        except ValueError:
            r = hsh(w['id']); lv = 2 if r < 0.15 else 3 if r < 0.45 else 4 if r < 0.8 else 5 if r < 0.95 else 6
            if b in ('garage', 'garages', 'shed', 'roof', 'kiosk', 'hut'): lv = 1
            Hm = lv * 3.2 + 1.5; kind = 7
        if b in ('cathedral', 'church', 'chapel'): kind = 8
        if b == 'roof': kind = 5
        xs, zs = zip(*g); base = float(np.min(ground(np.array(xs), np.array(zs))))
        q = [(round(x * 4), round(z * 4)) for x, z in g]; flat = [q[0][0], q[0][1]]
        for a_, b_ in zip(q, q[1:]): flat += [b_[0] - a_[0], b_[1] - a_[1]]
        out_b.append([round(Hm * 10), round(base * 10), PAL_R0 + int(hsh(w['id'], 3) * (len(PAL) - PAL_R0)), kind] + flat)
    n_rennes = len(out_b) - n_r0
    # streets
    rh = [w for w in rways if w['tags'].get('highway') in WIDTH and w['tags'].get('tunnel') != 'yes']
    seen_r = {}
    for w in rh:
        for p in {(p['lat'], p['lon']) for p in w['geometry']}: seen_r[p] = seen_r.get(p, 0) + 1
    n_rr = 0
    for w in rh:
        hw = w['tags']['highway']; G = w['geometry']; g = [rproj(p) for p in G]
        if not any(rin(x, z, 30) for x, z in g): continue
        keep = [0] + [i for i in range(1, len(G) - 1) if seen_r[(G[i]['lat'], G[i]['lon'])] > 1] + [len(G) - 1]
        s2 = []
        for i0, i1 in zip(keep, keep[1:]): s2 += rdp(g[i0:i1 + 1], 0.6)[:-1]
        g = s2 + [g[-1]]
        runs, cur = [], []                          # keep only the parts inside the drawn centre
        for pt in g:
            if rin(*pt): cur.append(pt)
            else:
                if len(cur) > 1: runs.append(cur)
                cur = []
        if len(cur) > 1: runs.append(cur)
        if not runs: continue
        surf = w['tags'].get('surface')
        paved = 1 if surf in ('asphalt', 'paved', 'concrete', 'paving_stones', 'sett', 'concrete:plates') or (hw in ('primary', 'secondary', 'tertiary', 'trunk') and not surf) else 0 if surf else 2
        for g in runs:
            q = [(round(x * 4), round(z * 4)) for x, z in g]; flat = [q[0][0], q[0][1]]
            for a_, b_ in zip(q, q[1:]): flat += [b_[0] - a_[0], b_[1] - a_[1]]
            out_r.append([CLASS[hw], paved, 1 if w['tags'].get('bridge') == 'yes' else 0] + flat); n_rr += 1
    # parks and squares
    def rpolys(pred):
        res = []
        for w in rways:
            if not pred(w['tags']): continue
            g = [rproj(p) for p in w['geometry']]
            if len(g) < 4 or not any(rin(x, z) for x, z in g): continue
            g = rdp(g, 1.0); q = [(round(x * 2), round(z * 2)) for x, z in g]; flat = [q[0][0], q[0][1]]
            for a_, b_ in zip(q, q[1:]): flat += [b_[0] - a_[0], b_[1] - a_[1]]
            res.append(flat)
        return res
    rgreen = rpolys(lambda t: t.get('leisure') in ('park', 'garden') or t.get('landuse') in ('grass', 'meadow', 'recreation_ground', 'forest') or t.get('natural') in ('wood', 'scrub', 'grassland'))
    areas['green'] += rgreen
    areas['pitch'] += rpolys(lambda t: t.get('leisure') in ('pitch', 'stadium', 'track'))
    # trees: OSM maps the rows of street trees (natural=tree_row): one tree every 9 m along each row; a few more in the parks
    n_t0 = len(trees)
    for w in rways:
        if w['tags'].get('natural') != 'tree_row': continue
        g = [rproj(p) for p in w['geometry']]
        for a_, b_ in zip(g, g[1:]):
            L = math.hypot(b_[0] - a_[0], b_[1] - a_[1])
            for k in range(max(1, int(L / 9))):
                x, z = a_[0] + (b_[0] - a_[0]) * (k + 0.5) / max(1, int(L / 9)), a_[1] + (b_[1] - a_[1]) * (k + 0.5) / max(1, int(L / 9))
                if rin(x, z): trees.append((round(x), round(z), 1000 + int(hsh(w['id'], k) * 250)))
    gpl = []
    for f in rgreen:
        x, z = f[0] / 2, f[1] / 2; pts = [(x, z)]
        for k in range(2, len(f), 2): x += f[k] / 2; z += f[k + 1] / 2; pts.append((x, z))
        gpl.append((pts, 0))
    gmask = raster_e(gpl)
    for zc in np.arange(RCZ - RHZ, RCZ + RHZ, 14.0):
        for xc in np.arange(RCX - RHX, XE, 14.0):
            x, z = xc + rng3.uniform(-5, 5), zc + rng3.uniform(-5, 5)
            i, j = int((z - Z0) / RES), int((x - X0) / RES)
            if 0 <= i < H and 0 <= j < WE and gmask[i, j] and not water[i, j] and rng3.random() < 0.45: trees.append((round(x), round(z), 1000 + int(rng3.integers(0, 250))))
    n_rtrees = len(trees) - n_t0
    tflat = [trees[0][0], trees[0][1], trees[0][2]] if trees else []
    for a_, b_ in zip(trees, trees[1:]): tflat += [b_[0] - a_[0], b_[1] - a_[1], b_[2]]

    # ── the places of the story, at their real spots ──
    def find(pred, near=None):
        for e in E:
            if pred(e.get('tags', {})):
                g = e.get('geometry'); p = (e['lat'], e['lon']) if 'lat' in e else (np.mean([q['lat'] for q in g]), np.mean([q['lon'] for q in g]))
                x, z = proj({'lat': p[0], 'lon': p[1]})
                if near and math.hypot(x - near[0], z - near[1]) > 60: continue
                return [round(float(x), 1), round(float(ground(x, z)[0]), 1), round(float(z), 1)]
    def rfind(pred):
        for e in rways:
            if pred(e['tags']):
                g = e['geometry']; x, z = rproj({'lat': np.mean([q['lat'] for q in g]), 'lon': np.mean([q['lon'] for q in g])})
                return [round(float(x), 1), round(float(ground(x, z)[0]), 1), round(float(z), 1)]
    marks = {
        'monument': find(lambda t: t.get('name', '').startswith('Monument de la Ren')),
        'lighthouse': find(lambda t: t.get('man_made') == 'lighthouse'),
        'divinite': find(lambda t: t.get('name', '').startswith('Mosquée de la Divinit')),
        'stadium': find(lambda t: t.get('name', '').startswith('Stade Municipal de Ouakam')),
        'tower': find(lambda t: t.get('name', '').startswith('Tour des mamelles')),
        'almadies': find(lambda t: t.get('name', '').startswith('Pointe des Almadies')),
        'ouakam_beach': find(lambda t: t.get('name', '').startswith('Plage Ouakam')),
        'ouakam': find(lambda t: t.get('name') == 'Ouakam' and t.get('place')),
        'market': find(lambda t: t.get('name', '').startswith('Marché Ouakam')),
        'rennes': [RCX, RB, RCZ],
        'seam': [X1 + SEAM / 2, float(ground(X1 + SEAM / 2, RCZ)[0]), RCZ],
        'parlement': rfind(lambda t: t.get('name', '').startswith('Parlement de Bretagne')),
        'cathedrale': rfind(lambda t: t.get('name', '').startswith('Cathédrale Saint-Pierre')),
        'champs_libres': rfind(lambda t: t.get('name', '').startswith('Les Champs Libres')),
        'corniche_view': find(lambda t: t.get('tourism') == 'viewpoint' and 'man_made' not in t, near=(689, 1324)),
    }

    # ── the land, as polygons (radar, plan of the pause menu) ──
    import cv2
    cnts, _ = cv2.findContours(land.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    land_polys = []
    for c in cnts:
        if cv2.contourArea(c) < 30: continue
        a = cv2.approxPolyDP(c, 0.8, True)[:, 0, :]
        q = [(round(X0 + j * RES), round(Z0 + i * RES)) for j, i in a]
        flat = [q[0][0], q[0][1]]
        for u, v in zip(q, q[1:]): flat += [v[0] - u[0], v[1] - u[1]]
        land_polys.append(flat)

    # ── height map: 16 bits, metres + 20, in centimetres, high byte in R, low byte in G ──
    OUT.mkdir(parents=True, exist_ok=True)
    v = np.clip(np.round((h + 20.0) * 100), 0, 65535).astype(np.uint16)
    rgb = np.dstack([(v >> 8).astype(np.uint8), (v & 255).astype(np.uint8), (land * 255).astype(np.uint8)])
    Image.fromarray(rgb, 'RGB').save(OUT / 'height.png', optimize=True)

    stats = {'rennes_buildings': n_rennes, 'rennes_with_levels': n_rlev, 'rennes_streets': n_rr, 'rennes_trees': n_rtrees, 'trees_estimated': len(trees) - n_rtrees, 'buildings_osm': n_osm, 'buildings_estimated': est, 'with_levels': n_levels, 'with_height': n_height, 'streets': len(out_r),
             'beaches': len(areas['beach']), 'green': len(areas['green'])}
    doc = {
        'source': osm['meta']['source'] + ' ; ' + ros['meta']['source'], 'licence': osm['meta']['licence'],
        'regions': {'dakar': {'x': [X0, X1], 'origin': [LAT0, LON0]}, 'rennes': {'x': [RCX - RHX, XE], 'z': [RCZ - RHZ, RCZ + RHZ], 'origin': [RLAT0, RLON0], 'at': [RCX, RCZ]},
                    'seam': {'x': [X1, RCX - RHX], 'label': '4 000 km retirés', 'note': 'the two cities are cut out of their maps and sewn edge to edge; the ground of the seam is drawn'}},
        'measured': 'footprints, streets, coastline, beaches and green areas from OpenStreetMap; heights from OSM where tagged',
        'estimated': 'Rennes: drawn flat 4 m above its river (no elevation model), heights of untagged buildings 3 to 6 floors, trees one every 9 m along the mapped rows and at random in parks; Dakar: heights of untagged buildings (seed fixed per OSM id); low houses along real streets where OSM has no building yet (kind 2); the relief of the two Mamelles; trees (OSM maps almost none: placed at random in free ground, x, z in metres and a size seed, delta-encoded)',
        'origin': {'lat': LAT0, 'lon': LON0, 'note': 'x east, z south, metres; delta-encoded; buildings and roads in quarter metres, areas in half metres, land in metres'},
        'box': [X0, XE, Z0, Z1], 'height': {'w': W, 'h': H, 'res': RES, 'x0': X0, 'z0': Z0, 'encoding': '(R*256+G)/100 - 20 metres; B = land'},
        'kinds': ['osm', 'osm, height estimated', 'estimated along a real street', 'mosque', 'under construction', 'roof only', 'Rennes, osm', 'Rennes, osm, height estimated', 'Rennes, church'],
        'palette': PAL, 'road_classes': list(WIDTH.keys()), 'road_widths': list(WIDTH.values()),
        'marks': marks, 'stats': stats,
        'buildings': out_b, 'roads': out_r, 'areas': areas, 'land': land_polys, 'trees': tflat,
    }
    s = json.dumps(doc, separators=(',', ':'), ensure_ascii=False)
    (OUT / 'city.json').write_text(s, encoding='utf-8')
    print(json.dumps(stats), '| marks', marks)
    print('city.json %d KB, height.png %d KB (%dx%d)' % (len(s) // 1024, (OUT / 'height.png').stat().st_size // 1024, W, H))
    assert len(out_b) <= BUDGET['buildings'], 'too many buildings'
    assert len(s) <= BUDGET['json_bytes'], 'city.json over budget'


if __name__ == '__main__':
    main()
