# Les six projets et la maison, modélisés dans Blender pour la ville (mise en scène, pas des données).
# Chaque projet devient un lieu crédible, à l'échelle réelle, qu'on pourrait croiser à Rennes :
#   Crash & Learn : un circuit d'essai sous la pluie, une monoplace autonome, le bâtiment des stands et son écran de chronos.
#   Gateway : un tunnel de scan comme à l'aéroport ; les colis sensibles partent en cage, les autres entrent au centre de données.
#   ImpactCV : le bureau vitré de l'équipe, un grand écran où défilent les tests (projet d'équipe).
#   Carnet : un kiosque-librairie ; dans sa vitrine, des notes qui se relient.
#   Time Manager : une tour-horloge de brique et cuivre, un totem qui affiche la semaine de l'équipe.
#   Job Board : un abri d'offres d'emploi, affiches rétroéclairées et borne tactile.
#   La maison : inspirée d'une photo de la maison familiale, posée ailleurs dans Dakar, volontairement.
# blender -b --factory-startup -P tools/blender/projects.py -- <out.glb> [preview_dir]
# Objets exportés : un Empty <id> par scène ; <id>_fix (décor fusionné, une primitive par matériau) ; <id>_screen (plan à UV que la
# ville peint avec un canvas animé) ; pièces animées : crash_car, gateway_arm, gateway_parcel.
# Matériaux (la ville les reconnaît par leur nom) : matte, paint, metal, glass (verre teinté, opaque), clear (verre transparent),
# emit (lumière permanente : LED, enseignes), lit (fenêtres éclairées, s'allument la nuit). La couleur vient des sommets.
# Repère Blender : -y vers le visiteur, z en haut, sol à z = 0 ; exporté Y-up, l'avant devient +z dans three.js.
import bpy, bmesh, math, sys, os, random
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0]; PREVIEW = argv[1] if len(argv) > 1 else None
bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene
rnd = random.Random(2026)
PI = math.pi

def hexc(h):
    h = h.lstrip('#')
    if len(h) == 3: h = ''.join(ch * 2 for ch in h)
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
def lin(c): return (*[x ** 2.2 for x in hexc(c)], 1.0)

# ── matériaux : couleur des sommets × réglages physiques ──
MSPEC = {'matte': (0.0, 0.85, 0), 'paint': (0.15, 0.32, 0), 'metal': (1.0, 0.32, 0), 'glass': (0.6, 0.06, 0),
         'clear': (0.0, 0.04, 0), 'emit': (0.0, 0.5, 3.0), 'lit': (0.0, 0.5, 0)}
MATS = {}
for name, (met, rough, em) in MSPEC.items():
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; bs = nt.nodes['Principled BSDF']
    vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'; nt.links.new(vc.outputs['Color'], bs.inputs['Base Color'])
    bs.inputs['Metallic'].default_value = met; bs.inputs['Roughness'].default_value = rough
    if em: nt.links.new(vc.outputs['Color'], bs.inputs['Emission Color']); bs.inputs['Emission Strength'].default_value = em
    if name == 'clear': bs.inputs['Alpha'].default_value = 0.3; m.surface_render_method = 'BLENDED'
    MATS[name] = m
MORDER = list(MSPEC)

class Part:
    """Géométrie accumulée : couleur par face, matériau par face, chanfrein léger sur les boîtes."""
    def __init__(s): s.bm = bmesh.new(); s.col = s.bm.loops.layers.color.new('Col')
    def paint(s, faces, c, m='matte'):
        cc = lin(c); mi = MORDER.index(m)
        for f in faces:
            f.material_index = mi
            for l in f.loops: l[s.col] = cc
    def _place(s, vs, M):
        for v in vs: v.co = M @ v.co
    def box(s, sx, sy, sz, x, y, z, c, m='matte', rz=0.0, rx=0.0, ry=0.0, bevel=None):
        r = bmesh.ops.create_cube(s.bm, size=1); vs = r['verts']
        for v in vs: v.co = Vector((v.co.x * sx, v.co.y * sy, (v.co.z + 0.5) * sz))
        b = (0.035 if min(sx, sy, sz) > 0.25 else 0) if bevel is None else bevel
        if b > 0:
            es = list({e for v in vs for e in v.link_edges})
            out = bmesh.ops.bevel(s.bm, geom=vs + es, offset=min(b, sx / 3, sy / 3, sz / 3), segments=1, affect='EDGES', profile=0.5)
            vs = [v for v in set(vs) | {v for f in out['faces'] for v in f.verts} if v.is_valid]
        M = Matrix.Translation((x, y, z)) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X')
        s._place(vs, M); s.paint({f for v in vs for f in v.link_faces}, c, m); return vs
    def seg(s, a, b, w, h, c, m='matte'):
        """Poutre de section w×h entre deux points (a, b en 3D)."""
        a, b = Vector(a), Vector(b); d = b - a; L = d.length
        r = bmesh.ops.create_cube(s.bm, size=1); vs = r['verts']
        for v in vs: v.co = Vector((v.co.x * w, v.co.y * L, v.co.z * h))
        q = Vector((0, 1, 0)).rotation_difference(d.normalized()).to_matrix().to_4x4()
        s._place(vs, Matrix.Translation((a + b) / 2) @ q); s.paint({f for v in vs for f in v.link_faces}, c, m); return vs
    def cyl(s, r, h, x, y, z, c, m='matte', seg=16, r2=None, rx=0.0, ry=0.0, rz=0.0, caps=True):
        res = bmesh.ops.create_cone(s.bm, cap_ends=caps, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h); vs = res['verts']
        for v in vs: v.co.z += h / 2
        M = Matrix.Translation((x, y, z)) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(ry, 4, 'Y') @ Matrix.Rotation(rx, 4, 'X')
        s._place(vs, M); s.paint({f for v in vs for f in v.link_faces}, c, m); return vs
    def sphere(s, r, x, y, z, c, m='matte', sc=(1, 1, 1), sub=1):
        res = bmesh.ops.create_icosphere(s.bm, subdivisions=sub, radius=r); vs = res['verts']
        for v in vs: v.co = Vector((v.co.x * sc[0] + x, v.co.y * sc[1] + y, v.co.z * sc[2] + z))
        s.paint({f for v in vs for f in v.link_faces}, c, m); return vs
    def torus(s, R, r, x, y, z, c, m='matte', arc=2 * PI, seg=32, rs=8, rx=0.0, rz=0.0):
        full = arc >= 2 * PI - 1e-6; n = seg if full else seg + 1; rings = []
        for i in range(n):
            a = arc * i / seg
            rings.append([s.bm.verts.new(((R + r * math.cos(2 * PI * j / rs)) * math.cos(a), (R + r * math.cos(2 * PI * j / rs)) * math.sin(a), r * math.sin(2 * PI * j / rs))) for j in range(rs)])
        fs = []
        for i in range(n if full else n - 1):
            A, B = rings[i], rings[(i + 1) % n]
            for j in range(rs): fs.append(s.bm.faces.new((A[j], B[j], B[(j + 1) % rs], A[(j + 1) % rs])))
        vs = [v for r_ in rings for v in r_]
        s._place(vs, Matrix.Translation((x, y, z)) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(rx, 4, 'X')); s.paint(fs, c, m); return vs
    def prism(s, prof, w, c, m='matte', M=Matrix()):
        """Profil (x, z) extrudé sur l'épaisseur w selon y, puis placé par M."""
        v0 = [s.bm.verts.new((x, -w / 2, z)) for x, z in prof]; v1 = [s.bm.verts.new((x, w / 2, z)) for x, z in prof]
        fs = [s.bm.faces.new(v0), s.bm.faces.new(v1[::-1])]; n = len(prof)
        for i in range(n): fs.append(s.bm.faces.new((v0[i], v1[i], v1[(i + 1) % n], v0[(i + 1) % n])))
        s._place(v0 + v1, M); s.paint(fs, c, m); return v0 + v1
    def ring(s, R, r_in, h, a0, a1, x, y, z, c, m='matte', seg=20):
        """Couronne (dalle arrondie, bandeau courbe) : rayons r_in..R, angles a0..a1, hauteur h depuis z."""
        o = [(R * math.cos(a0 + (a1 - a0) * i / seg), R * math.sin(a0 + (a1 - a0) * i / seg)) for i in range(seg + 1)]
        iN = [(r_in * math.cos(a0 + (a1 - a0) * i / seg), r_in * math.sin(a0 + (a1 - a0) * i / seg)) for i in range(seg + 1)]
        V = lambda p, zz: s.bm.verts.new((p[0] + x, p[1] + y, zz))
        ob, ot, ib, it = [V(p, z) for p in o], [V(p, z + h) for p in o], [V(p, z) for p in iN], [V(p, z + h) for p in iN]
        fs = []
        for i in range(seg):
            fs += [s.bm.faces.new((ob[i], ob[i + 1], ot[i + 1], ot[i])), s.bm.faces.new((ib[i + 1], ib[i], it[i], it[i + 1])),
                   s.bm.faces.new((ot[i], ot[i + 1], it[i + 1], it[i])), s.bm.faces.new((ib[i], ib[i + 1], ob[i + 1], ob[i]))]
        fs += [s.bm.faces.new((ob[0], ot[0], it[0], ib[0])), s.bm.faces.new((ib[-1], it[-1], ot[-1], ob[-1]))]
        s.paint(fs, c, m)
    def text(s, txt, size, x, y, z, c, m='matte', depth=0.08, rx=PI / 2, rz=0.0, align='CENTER'):
        cu = bpy.data.curves.new('t', 'FONT'); cu.body = txt; cu.size = size; cu.extrude = depth; cu.align_x = align; cu.align_y = 'BOTTOM'; cu.resolution_u = 2
        o = bpy.data.objects.new('t', cu); scn.collection.objects.link(o)
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        me.transform(Matrix.Translation((x, y, z)) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Rotation(rx, 4, 'X'))
        before = set(s.bm.faces); s.bm.from_mesh(me); s.paint([f for f in s.bm.faces if f not in before], c, m)
        bpy.data.objects.remove(o); bpy.data.curves.remove(cu); bpy.data.meshes.remove(me)
    def done(s, name, parent=None, smooth=False):
        bmesh.ops.remove_doubles(s.bm, verts=s.bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(s.bm, faces=s.bm.faces)
        me = bpy.data.meshes.new(name); s.bm.to_mesh(me); s.bm.free()
        for m in MORDER: me.materials.append(MATS[m])
        o = bpy.data.objects.new(name, me); scn.collection.objects.link(o)
        for p in me.polygons: p.use_smooth = smooth
        if parent: o.parent = parent
        return o

def root_of(name): e = bpy.data.objects.new(name, None); scn.collection.objects.link(e); return e
def screen(name, w, h, x, y, z, parent, rz=0.0, tilt=0.0):
    """Plan d'écran à UV, face au visiteur (-y) ; la ville y peint un canvas."""
    me = bpy.data.meshes.new(name); bm = bmesh.new(); uv = bm.loops.layers.uv.new('UVMap')
    vs = [bm.verts.new(p) for p in ((-w / 2, 0, -h / 2), (w / 2, 0, -h / 2), (w / 2, 0, h / 2), (-w / 2, 0, h / 2))]
    f = bm.faces.new(vs)
    for l, t in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): l[uv].uv = t
    bm.normal_update(); bm.to_mesh(me); bm.free()
    sm = bpy.data.materials.new(name + '_m'); me.materials.append(sm)
    o = bpy.data.objects.new(name, me); scn.collection.objects.link(o)
    o.location = (x, y, z); o.rotation_euler = (-tilt, 0, rz); o.parent = parent; return o

def plaque(P, sign, sub, accent, w, y, x=0.0):
    """Plaque de granit au bord de l'esplanade : le nom gravé, une ligne de contexte."""
    P.box(w + 0.8, 1.4, 0.35, x, y, 0, '#4a4a4e')
    P.box(w, 0.7, 1.5, x, y, 0.35, '#2b2b2f', rx=-0.2)
    P.box(0.18, 0.2, 1.4, x - w / 2 + 0.4, y - 0.32, 0.42, accent, 'emit', rx=-0.2, bevel=0)
    P.text(sign, 0.62, x - w / 2 + 0.75, y - 0.36, 1.0, '#efeae0', 'paint', depth=0.04, rx=PI / 2 - 0.2, align='LEFT')
    P.text(sub, 0.25, x - w / 2 + 0.77, y - 0.42, 0.62, '#a9a6ae', depth=0.02, rx=PI / 2 - 0.2, align='LEFT')

def catmull(pts, n):
    out = []; m = len(pts)
    for i in range(m):
        p0, p1, p2, p3 = pts[(i - 1) % m], pts[i], pts[(i + 1) % m], pts[(i + 2) % m]
        for k in range(n):
            t = k / n; t2, t3 = t * t, t * t * t
            out.append(tuple(0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3) for j in (0, 1)))
    return out

def fence(P, a, b, h=2.2, step=2.4, c='#7d8288'):
    """Clôture : poteaux, lisses, grillage figuré par une toile sombre très fine."""
    a, b = Vector(a), Vector(b); d = b - a; n = max(1, int(d.length / step))
    for i in range(n + 1): p = a + d * (i / n); P.cyl(0.05, h, p.x, p.y, 0, c, 'metal', seg=6)
    for zz in (0.15, h - 0.05): P.seg((a.x, a.y, zz), (b.x, b.y, zz), 0.05, 0.05, c, 'metal')
    P.seg((a.x, a.y, h / 2), (b.x, b.y, h / 2), 0.02, h - 0.2, '#3a3d40', 'metal')

def tree(P, x, y, s=1.0):
    P.cyl(0.18 * s, 2.6 * s, x, y, 0, '#5a4636', seg=7, r2=0.12 * s)
    for k in range(5):
        a = k * 1.3; P.sphere((1.1 + 0.3 * (k % 2)) * s, x + math.cos(a) * 0.8 * s, y + math.sin(a) * 0.8 * s, (3.0 + (k % 3) * 0.5) * s, ['#4d7a3a', '#5b8a43', '#41692f'][k % 3], sub=1)

def lamp_post(P, x, y, h=6.5):
    P.cyl(0.09, h, x, y, 0, '#3b3f44', 'metal', seg=8); P.box(0.9, 0.3, 0.14, x + 0.35, y, h, '#3b3f44', 'metal'); P.box(0.6, 0.22, 0.04, x + 0.45, y, h - 0.04, '#fff1cc', 'emit', bevel=0)

def planter(P, x, y, w=2.4, d=1.0):
    P.box(w, d, 0.6, x, y, 0, '#8d8a84'); P.box(w - 0.2, d - 0.2, 0.08, x, y, 0.55, '#4a3a2c', bevel=0)
    for k in range(int(w * 2)): P.sphere(0.32, x - w / 2 + 0.3 + k * 0.5, y + (k % 2 - 0.5) * 0.2, 0.85, ['#4d7a3a', '#5b8a43', '#6e9a4f'][k % 3], sub=1)

# ═══════════════ Crash & Learn : circuit d'essai sous la pluie ═══════════════
TRACK = [(-15, 6), (-5, 8.5), (6, 8), (15, 6.5), (18, 0), (13, -5.5), (6, -3.5), (0, -7.5), (-8, -7), (-16, -4.5), (-19, 0.5)]   # partagé avec world.js (y Blender = -z three)
root = root_of('crash'); P = Part()
P.box(46, 26, 0.12, 0, 0.5, 0, '#5d5f5c', bevel=0)                                  # dalle de béton
pts = catmull(TRACK, 16); n = len(pts); Lr, Rr = [], []
for i in range(n):
    a, b = pts[i], pts[(i + 1) % n]; tx, ty = b[0] - a[0], b[1] - a[1]; l = math.hypot(tx, ty) or 1; nx, ny = -ty / l, tx / l
    Lr.append((a[0] + nx * 3.0, a[1] + ny * 3.0, nx, ny, math.atan2(ty, tx))); Rr.append((a[0] - nx * 3.0, a[1] - ny * 3.0, nx, ny, math.atan2(ty, tx)))
tv = [(P.bm.verts.new((Lr[i][0], Lr[i][1], 0.16)), P.bm.verts.new((Rr[i][0], Rr[i][1], 0.16))) for i in range(n)]
P.paint([P.bm.faces.new((tv[i][0], tv[(i + 1) % n][0], tv[(i + 1) % n][1], tv[i][1])) for i in range(n)], '#26272b', 'glass')   # asphalte mouillé : il reflète
for i in range(n):
    for side, sg in ((Lr, 1), (Rr, -1)):
        x, y, nx, ny, ang = side[i]
        P.box(1.2, 0.14, 0.02, x - nx * 0.25 * sg, y - ny * 0.25 * sg, 0.16, '#e9e6de', bevel=0, rz=ang)
        a0, a1 = side[i][4], side[(i + 3) % n][4]
        if abs(math.atan2(math.sin(a1 - a0), math.cos(a1 - a0))) > 0.17:
            P.box(1.0, 0.8, 0.1, x + nx * 0.45 * sg, y + ny * 0.45 * sg, 0.12, '#c8322d' if i % 2 == 0 else '#efece4', 'paint', rz=ang, bevel=0.02)
for j in range(9):
    for k in range(2): P.box(0.6, 0.66, 0.01, -0.3 + k * 0.6, 8.25 - 2.9 + j * 0.66, 0.17, '#111' if (j + k) % 2 else '#f4f4f4', bevel=0)
# murs de pneus et glissières
for (x0, y0, x1, y1) in [(-22, -9, -22, 8), (21, -8, 21, 7)]:
    for t in range(9):
        x, y = x0 + (x1 - x0) * t / 8, y0 + (y1 - y0) * t / 8
        for k in range(3): P.torus(0.42, 0.18, x, y, 0.2 + k * 0.36, '#151516', 'matte', seg=12, rs=6)
    P.seg((x0 + (1 if x0 < 0 else -1), y0, 0.5), (x1 + (1 if x0 < 0 else -1), y1, 0.5), 0.1, 0.35, '#c7cbcf', 'metal')
# le bâtiment des stands, derrière la piste : trois box, la tour de contrôle vitrée, l'écran des chronos sur le toit
P.box(30, 7, 4.2, 0, 15.5, 0, '#d9d6cf'); P.box(30.6, 7.6, 0.4, 0, 15.5, 4.2, '#8c9096', 'metal')
for k in range(4):
    x = -11 + k * 7.3; P.box(5.6, 0.12, 3.4, x, 11.95, 0, '#3e4248', 'metal')
    for r in range(10): P.box(5.5, 0.16, 0.05, x, 11.88, 0.2 + r * 0.33, '#565b62', 'metal', bevel=0)
    P.box(5.8, 0.6, 0.25, x, 11.7, 3.5, '#c8322d', 'paint')
P.box(12, 6, 3.4, 6, 15.5, 4.6, '#d9d6cf'); P.box(11.6, 0.1, 2.4, 6, 12.45, 5.1, '#9fb9c9', 'lit', bevel=0)   # salle de contrôle
for k in range(6): P.box(0.12, 0.2, 2.4, 0.4 + k * 2.25, 12.38, 5.1, '#3e4248', 'metal', bevel=0)
P.box(12.6, 6.6, 0.3, 6, 15.5, 8.0, '#8c9096', 'metal')
P.box(10.4, 0.6, 3.6, -7, 15.6, 4.6, '#1b1c20', 'metal')                              # caisson de l'écran
for xx in (-10.5, -3.5): P.box(0.3, 0.3, 4.6, xx, 15.9, 0, '#3b3f44', 'metal')
screen('crash_screen', 9.6, 3.0, -7, 15.28, 6.4, root)
# mâts d'éclairage, antenne, flaques
for (x, y) in [(-21, 12), (21, 12), (-21, -10), (21, -10)]:
    P.cyl(0.2, 13, x, y, 0, '#8a8f95', 'metal', seg=8); P.box(2.6, 0.4, 1.4, x, y - 0.2, 13, '#2a2c30', 'metal')
    for k in range(3): P.box(0.6, 0.06, 0.6, x - 0.8 + k * 0.8, y - 0.43, 13.4, '#fff3d6', 'emit', bevel=0)
P.cyl(0.05, 4, 12, 16, 8.3, '#cfd3d8', 'metal', seg=6); P.cyl(0.6, 0.3, 12, 16, 9.6, '#e9e9e9', 'paint', seg=16, r2=0.1)
for (x, y, r) in [(4, 7.5, 1.8), (-11, -6.2, 1.5), (15, -2, 1.3), (-17, 1, 1.1), (8, -4, 1.0)]:
    vs = P.cyl(r, 0.01, x, y, 0.165, '#8fb2cc', 'glass', seg=18, caps=True)
    for v in vs: v.co.x = x + (v.co.x - x) * 1.7
fence(P, (-23, -12), (23, -12), h=1.4)
plaque(P, 'CRASH & LEARN', 'REINFORCEMENT LEARNING · 48 → 116 → 540 / 540 LAPS IN THE RAIN', '#5fb3ff', 14, -14)
P.done('crash_fix', root)
# la monoplace (une F1TENTH à l'échelle d'une vraie voiture) : coque effilée, pontons, halo, ailerons, LiDAR sur le nez
C = Part(); RED, CARB = '#c9302c', '#1b1c1f'
C.prism([(-2.0, 0.18), (2.2, 0.18), (2.3, 0.3), (1.4, 0.55), (-0.2, 0.72), (-1.6, 0.9), (-2.1, 0.75)], 0.9, RED, 'paint', Matrix.Rotation(-PI / 2, 4, 'Z'))
C.prism([(-1.4, 0.18), (0.6, 0.18), (0.6, 0.55), (-0.6, 0.62), (-1.4, 0.55)], 1.7, RED, 'paint', Matrix.Rotation(-PI / 2, 4, 'Z'))   # pontons
C.box(0.5, 0.7, 0.35, 0, -0.9, 0.72, CARB, 'paint')                                  # prise d'air
C.torus(0.35, 0.04, 0, 0.2, 0.95, CARB, 'metal', arc=PI, seg=10, rs=5, rx=PI / 2, rz=0)
C.box(1.9, 0.5, 0.06, 0, 2.35, 0.2, CARB, 'paint'); C.box(0.06, 0.5, 0.3, -0.95, 2.35, 0.2, RED, 'paint'); C.box(0.06, 0.5, 0.3, 0.95, 2.35, 0.2, RED, 'paint')
C.box(1.6, 0.4, 0.06, 0, -2.15, 1.0, CARB, 'paint'); C.box(0.06, 0.6, 0.85, -0.8, -2.1, 0.3, CARB, 'paint'); C.box(0.06, 0.6, 0.85, 0.8, -2.1, 0.3, CARB, 'paint')
C.cyl(0.16, 0.14, 0, 1.75, 0.5, '#202226', 'metal', seg=14); C.cyl(0.14, 0.05, 0, 1.75, 0.64, '#ff5a5a', 'emit', seg=14)   # LiDAR
C.box(0.5, 0.12, 0.08, 0, 1.25, 0.55, '#ffd23f', 'paint', bevel=0)                    # numéro
for (x, y, w) in [(-0.85, 1.45, 0.3), (0.85, 1.45, 0.3), (-0.85, -1.4, 0.38), (0.85, -1.4, 0.38)]:
    C.cyl(0.33, w, x - w / 2, y, 0.33, '#121213', 'matte', seg=18, ry=PI / 2); C.cyl(0.2, w + 0.02, x - w / 2 - 0.01, y, 0.33, '#a7abb0', 'metal', seg=10, ry=PI / 2)
    C.seg((x * 0.4, y, 0.4), (x, y, 0.36), 0.04, 0.04, CARB, 'metal')
C.done('crash_car', root, smooth=False)

# ═══════════════ Gateway : tunnel de scan et centre de données ═══════════════
root = root_of('gateway'); P = Part(); ST = '#c9c6bf'
P.box(40, 24, 0.12, 2, 1, 0, '#6b6d6a', bevel=0)
for k in range(-9, 11): P.box(0.12, 23.5, 0.01, k * 2.0, 1, 0.12, '#7a7c79', bevel=0)
# tapis roulant sur pieds, de l'entrée au bâtiment
P.box(26, 1.6, 0.35, -2, 0, 0.9, '#2a2c30', 'metal'); P.box(26, 1.3, 0.04, -2, 0, 1.25, '#18191b', bevel=0)
for k in range(-7, 7): P.box(0.12, 1.5, 0.9, -2 + k * 1.9, 0, 0, '#7f858c', 'metal', bevel=0)
P.box(26, 0.08, 0.25, -2, -0.82, 1.15, '#f2c12e', 'paint', bevel=0); P.box(26, 0.08, 0.25, -2, 0.82, 1.15, '#f2c12e', 'paint', bevel=0)
# le scanner : tunnel à rayons X, rideaux de plomb, écran de l'opérateur
P.box(4.2, 2.6, 2.4, -6, 0, 0.9, '#e7e5df', 'paint'); P.box(4.4, 2.8, 0.3, -6, 0, 3.3, '#c9c6bf', 'paint')
P.box(0.2, 1.4, 1.1, -8.1, 0, 1.25, '#151618'); P.box(0.2, 1.4, 1.1, -3.9, 0, 1.25, '#151618')
for k in range(6): P.box(0.04, 0.2, 1.05, -8.22, -0.55 + k * 0.22, 1.28, '#3b3b3b', bevel=0)
P.box(1.6, 0.5, 0.18, -6, -1.45, 2.6, '#ff8a3d', 'emit', bevel=0)
P.text('SCAN', 0.42, -6, -1.32, 1.55, '#2b2d33', 'paint', depth=0.02)
P.box(0.9, 0.7, 1.1, -6, -3.2, 0, '#3a3d44', 'metal'); P.box(0.9, 0.1, 0.6, -6, -3.45, 1.3, '#79c6ff', 'emit', rx=0.3, bevel=0)   # pupitre
P.cyl(0.25, 0.55, -6, -4.3, 0, '#2b2b30', seg=10); P.box(0.5, 0.4, 0.75, -6, -4.3, 0.55, '#2c4f7a'); P.sphere(0.17, -6, -4.3, 1.5, '#5a4636')   # l'opérateur assis
# la goulotte de déviation et la cage de quarantaine
P.prism([(0, 1.2), (0.9, 1.2), (0.9, 0.5), (0, 0.9)], 1.2, '#9aa0a6', 'metal', Matrix.Translation((-1.2, -1.4, 0)) @ Matrix.Rotation(-PI / 2, 4, 'Z'))
cx, cy = -1.2, -5.0
P.box(3.6, 3, 0.1, cx, cy, 0, '#7d2a2a', 'paint', bevel=0)
for t in range(13):
    u = t / 12
    for (ax, ay, bx, by) in [(-1.8, -1.5, 1.8, -1.5), (-1.8, 1.5, 1.8, 1.5)]: P.cyl(0.03, 2.0, cx + ax + (bx - ax) * u, cy + ay, 0, '#b5b9be', 'metal', seg=5)
for t in range(11):
    u = t / 10
    for xx in (-1.8, 1.8): P.cyl(0.03, 2.0, cx + xx, cy - 1.5 + 3 * u, 0, '#b5b9be', 'metal', seg=5)
for zz in (0.1, 1.0, 2.0):
    P.seg((cx - 1.8, cy - 1.5, zz), (cx + 1.8, cy - 1.5, zz), 0.05, 0.05, '#c8322d', 'paint'); P.seg((cx - 1.8, cy + 1.5, zz), (cx + 1.8, cy + 1.5, zz), 0.05, 0.05, '#c8322d', 'paint')
    P.seg((cx - 1.8, cy - 1.5, zz), (cx - 1.8, cy + 1.5, zz), 0.05, 0.05, '#c8322d', 'paint'); P.seg((cx + 1.8, cy - 1.5, zz), (cx + 1.8, cy + 1.5, zz), 0.05, 0.05, '#c8322d', 'paint')
P.box(1.6, 0.06, 0.5, cx, cy - 1.56, 1.3, '#f4d000', 'paint', bevel=0); P.text('PII', 0.32, cx, cy - 1.6, 1.38, '#111', depth=0.01)
for (x, y, s_) in [(-1.8, -5.4, 0.7), (-0.6, -4.6, 0.6), (-1.0, -5.6, 0.5)]: P.box(s_ * 1.3, s_, s_ * 0.8, x, y, 0.1, '#b08a5a', 'matte', rz=rnd.random())
# le centre de données : béton, grilles d'aération, façade vitrée sur les baies de serveurs, groupes froids sur le toit
DX = 14
P.box(12, 14, 7, DX, 2, 0, ST); P.box(12.4, 14.4, 0.4, DX, 2, 7, '#8c9096', 'metal')
P.box(0.1, 9, 5, DX - 6.02, 2.5, 0.6, '#1d2a33', 'clear', bevel=0)                    # vitrage côté tapis
for k in range(6): P.box(0.16, 0.16, 5, DX - 6.05, -2 + k * 1.8, 0.6, '#3b3f44', 'metal', bevel=0)
P.box(2.2, 1.0, 1.6, DX - 6.5, 0, 0.9, '#2a2c30', 'metal')                            # trappe d'entrée du tapis
for r in range(4):
    for c in range(2):
        x0 = DX - 4.2 + c * 2.0; y0 = -2.5 + r * 2.3
        P.box(1.0, 1.6, 4.2, x0, y0, 0.1, '#16171a', 'metal')
        for k in range(8): P.box(0.04, 0.08, 0.06, x0 - 0.52, y0 - 0.6 + (k % 4) * 0.4, 0.6 + (k // 4) * 1.8 + (r % 2) * 0.6, ['#5dff9a', '#5dff9a', '#79c6ff', '#ffb066'][(k + r) % 4], 'emit', bevel=0)
P.box(12.1, 0.1, 0.9, DX, -5.02, 5.4, '#8c9096', 'metal', bevel=0)
for k in range(16): P.box(0.6, 0.12, 0.05, DX - 5 + (k % 8) * 1.4, -5.06, 5.5 + (k // 8) * 0.4, '#5c6066', 'metal', bevel=0)
P.box(4, 0.2, 2.4, DX + 2.5, -5.08, 0, '#3e4248', 'metal'); P.box(0.3, 0.3, 0.3, DX + 4.8, -5.2, 2.6, '#ffd23f', 'emit')
P.text('GATEWAY', 1.1, DX - 1.5, -5.12, 3.4, '#ff9f3c', 'emit', depth=0.06)
P.text('LOCAL LLM · DATA STAYS HERE', 0.34, DX - 1.5, -5.12, 2.9, '#3b3d44', depth=0.02)
for (x, y) in [(DX - 3, 5), (DX + 2, 5), (DX - 3, 0), (DX + 2, 0)]:
    P.box(3.6, 3.6, 1.4, x, y, 7.4, '#d3d4d6', 'metal'); P.cyl(1.4, 0.2, x, y, 8.8, '#3b3f44', 'metal', seg=20); P.box(2.8, 0.1, 0.1, x, y, 9.0, '#9aa0a6', 'metal', rz=0.4, bevel=0)
# caméras, barrière d'accès des véhicules et sa guérite, clôture
for (x, y) in [(-15, -6), (8, -7)]:
    P.cyl(0.08, 4.5, x, y, 0, '#3b3f44', 'metal', seg=8); P.box(0.3, 0.7, 0.3, x, y - 0.3, 4.5, '#e9e9e9', 'paint'); P.cyl(0.1, 0.06, x, y - 0.68, 4.6, '#111', 'glass', seg=10, rx=PI / 2)
P.box(3, 3, 0.25, -15, 6, 0, '#9a9893'); P.box(2.8, 2.8, 2.6, -15, 6, 0.25, '#e9e6df', 'paint')
P.box(2.4, 0.1, 1.2, -15, 4.58, 1.3, '#9fb9c9', 'lit', bevel=0); P.box(3.4, 3.4, 0.25, -15, 6, 2.85, '#3b3f44', 'metal')
P.box(0.8, 0.8, 1.1, -12.5, 4.0, 0, '#ff8a3d', 'paint')
fence(P, (-18, 12.5), (22, 12.5)); fence(P, (-18, -10), (-18, 12.5)); fence(P, (22, -10), (22, 12.5))
plaque(P, 'GATEWAY', 'A LOCAL LLM GATEWAY · SENSITIVE DATA NEVER LEAVES THE MACHINE', '#ff9f3c', 14, -11)
P.done('gateway_fix', root)
A = Part()   # bras de barrière, pivot à l'origine, s'étend vers +x
for k in range(5): A.box(1.4, 0.18, 0.18, 0.7 + k * 1.4, 0, -0.09, '#c8322d' if k % 2 == 0 else '#f3efe6', 'paint', bevel=0.02)
A.done('gateway_arm', root)
K = Part()   # un colis
K.box(0.9, 0.7, 0.55, 0, 0, 0, '#ffffff', 'matte', bevel=0.04); K.box(0.92, 0.12, 0.57, 0, 0, -0.01, '#d9d2c3', bevel=0)
K.done('gateway_parcel', root)

# ═══════════════ ImpactCV : le bureau de l'équipe, son écran de tests ═══════════════
root = root_of('impactcv'); P = Part(); W_, D_ = 20, 12
P.box(28, 22, 0.12, 0, 1, 0, '#a7a49c', bevel=0)
P.box(W_, D_, 0.6, 0, 3, 0.12, '#8d8a84')                                             # socle
for f in range(3):
    z = 0.72 + f * 3.6
    P.box(W_, D_, 3.6, 0, 3, z, '#2a3440', 'glass', bevel=0)                         # mur-rideau
    P.box(W_ + 0.3, D_ + 0.3, 0.35, 0, 3, z + 3.25, '#d6d3cc')                       # nez de dalle
    for k in range(11): P.box(0.12, 0.25, 3.6, -W_ / 2 + k * 2.0, 3 - D_ / 2 - 0.05, z, '#9ea3a9', 'metal', bevel=0)   # meneaux
    for k in range(7): P.box(0.25, 0.12, 3.6, W_ / 2 + 0.05, -2.5 + k * 1.95, z, '#9ea3a9', 'metal', bevel=0)
    for k in range(4):                                                                 # bureaux éclairés derrière la vitre
        P.box(3.2, 0.05, 1.4, -7 + k * 4.6, 3 - D_ / 2 + 0.25, z + 1.6, '#ffe6b8', 'lit', bevel=0)
P.box(W_ + 0.6, D_ + 0.6, 0.6, 0, 3, 11.52, '#d6d3cc')
# l'écran géant sur le toit, sa charpente
for xx in (-6, 6):
    P.box(0.4, 0.4, 2.6, xx, 2, 12.1, '#3b3f44', 'metal'); P.seg((xx, 4, 12.1), (xx, 2.1, 14.4), 0.25, 0.25, '#3b3f44', 'metal')
P.box(15, 0.8, 7.6, 0, 2.2, 13.8, '#141518', 'metal')
screen('impactcv_screen', 14.2, 6.8, 0, 1.75, 17.6, root)
# entrée : auvent, porte vitrée, enseigne
P.box(6, 3, 0.25, -4, -4.6, 3.4, '#3b3f44', 'metal'); P.box(3, 0.1, 2.6, -4, -3.02, 0.72, '#cfe2e8', 'clear', bevel=0)
P.text('IMPACTCV', 0.55, -4, -6.15, 3.72, '#4cc38a', 'emit', depth=0.05)
P.text('TEAM PROJECT', 0.28, -4, -6.15, 3.06, '#e9e6df', depth=0.02)
# vélos, bancs, jardinières, arbres
for k in range(5):
    x = 4 + k * 1.1
    P.torus(0.55, 0.04, x, -5.5, 0.6, '#3b3f44', 'metal', seg=14, rs=4, rx=PI / 2, rz=PI / 2)
    if k % 2 == 0:
        for yy in (-6.2, -4.8): P.torus(0.35, 0.05, x, yy, 0.37, '#151516', seg=14, rs=4, rx=PI / 2, rz=PI / 2)
        P.seg((x, -6.2, 0.4), (x, -4.8, 0.75), 0.05, 0.05, ['#4cc38a', '#3a7bd5', '#e9c46a'][k // 2], 'paint')
planter(P, -11, -5.2, 3.2, 1.2); planter(P, 11, -5.2, 3.2, 1.2)
tree(P, -12.5, 9, 1.1); tree(P, 12.5, 10, 1.0)
plaque(P, 'IMPACTCV', 'TEAM PROJECT · ≈ 475 AUTOMATED TESTS · CI ON EVERY PUSH', '#4cc38a', 13, -9.5)
P.done('impactcv_fix', root)

# ═══════════════ Carnet : un kiosque-librairie ═══════════════
root = root_of('carnet'); P = Part(); GRN = '#2f4f3e'
P.cyl(9, 0.12, 0, 1, 0, '#b4aea3', seg=32)                                            # pavage rond
for k in range(8): P.box(0.08, 18, 0.01, 0, 1, 0.12, '#9e988d', rz=k * PI / 8, bevel=0)
R_ = 3.6; NB = 8
P.cyl(R_ + 0.3, 0.4, 0, 2, 0.12, '#3a3d40', seg=NB, rz=PI / NB)
for k in range(NB):                                                                     # huit pans, une vitrine par pan
    a = k * 2 * PI / NB; x, y = math.sin(a) * R_, 2 - math.cos(a) * R_
    w = 2 * R_ * math.tan(PI / NB) + 0.02
    P.box(w, 0.25, 0.8, x, y, 0.52, GRN, 'paint', rz=a)
    P.box(w - 0.3, 0.06, 2.6, x - math.sin(a) * 0.05, y + math.cos(a) * 0.05, 1.32, '#ffefcf', 'lit', rz=a, bevel=0)   # vitrine éclairée
    P.box(0.22, 0.3, 3.4, math.sin(a + PI / NB) * (R_ + 0.05), 2 - math.cos(a + PI / NB) * (R_ + 0.05), 0.52, GRN, 'paint', rz=a)
    P.box(w, 0.35, 0.7, x, y, 3.92, GRN, 'paint', rz=a)                               # frise
    for r in range(3):
        for b in range(int(w / 0.22) - 2):   # dos de livres sur les étagères derrière la vitre
            if k in (0, 1, 7): continue
            bx = -w / 2 + 0.4 + b * 0.22
            P.box(0.18, 0.2, 0.55 + 0.1 * ((b * 7 + r) % 3), x + math.cos(a) * bx + math.sin(a) * 0.2, y + math.sin(a) * bx - math.cos(a) * 0.2, 1.45 + r * 0.8,
                  ['#7a2e2e', '#2e4a7a', '#c9a23a', '#3f6b45', '#6c4bb0', '#e9e6df'][(b * 5 + r * 3 + k) % 6], rz=a, bevel=0)
P.cyl(R_ + 0.6, 0.3, 0, 2, 4.62, GRN, 'paint', seg=NB, rz=PI / NB)
P.cyl(R_ + 0.5, 2.2, 0, 2, 4.92, '#4f7f6a', 'metal', seg=NB, r2=0.4, rz=PI / NB)      # toit de cuivre vert-de-gris
P.sphere(0.35, 0, 2, 7.3, '#c9a23a', 'metal')
P.text('LIBRAIRIE · CARNET', 0.3, 0, 2 - R_ - 0.28, 4.05, '#f3e7c6', 'emit', depth=0.02)
screen('carnet_screen', 2.5, 2.3, 0, 2 - R_ + 0.08, 2.65, root)                       # la vitrine du devant : les notes qui se relient
# présentoir de livres dehors, banc, réverbère, boîte à livres
P.box(2.2, 0.9, 0.9, 3.8, -3.4, 0, '#5a4636'); P.box(2.2, 0.9, 0.12, 3.8, -3.6, 0.9, '#5a4636', rx=-0.3)
for b in range(8): P.box(0.24, 0.32, 0.04, 2.95 + b * 0.25, -3.62, 0.99, ['#7a2e2e', '#2e4a7a', '#c9a23a', '#3f6b45', '#6c4bb0', '#e9e6df'][b % 6], rx=-0.3, bevel=0)
P.box(3, 0.5, 0.1, -4.2, -3.2, 0.45, '#8a6a46'); P.box(3, 0.1, 0.5, -4.2, -2.95, 0.55, '#8a6a46')
for dx in (-1.3, 1.3): P.box(0.1, 0.5, 0.45, -4.2 + dx, -3.2, 0, '#2b2d33', 'metal')
lamp_post(P, -6.5, -1, 5)
P.box(0.9, 0.7, 1.1, 6.5, 0.5, 0.6, '#c8322d', 'paint'); P.cyl(0.08, 0.6, 6.5, 0.5, 0, '#3b3f44', 'metal')
tree(P, -6, 6, 1.0); tree(P, 6.5, 6.5, 0.9)
plaque(P, 'CARNET', 'LLM CONVERSATIONS TURNED INTO SHORT LINKED NOTES · SPACED REVIEW', '#b48cff', 12, -7)
P.done('carnet_fix', root)

# ═══════════════ Time Manager : tour-horloge et totem ═══════════════
root = root_of('timemanager'); P = Part(); BRICK, STONE = '#9c5a43', '#d9cfbd'
P.box(22, 18, 0.12, 4, 1, 0, '#b4aea3', bevel=0)
P.box(8, 8, 1.2, 0, 2, 0.12, STONE)
P.box(6.6, 6.6, 18, 0, 2, 1.32, BRICK)
for z in range(2, 19, 1):                                                              # assises de brique
    P.box(6.7, 6.7, 0.05, 0, 2, 1.32 + z, '#8a4d39', bevel=0)
for sx in (-1, 1):
    for sy in (-1, 1): P.box(0.9, 0.9, 18, sx * 3.15, 2 + sy * 3.15, 1.32, STONE)        # chaînages d'angle
for z in (7.5, 13.5): P.box(7.2, 7.2, 0.45, 0, 2, z, STONE)
P.box(1.3, 0.2, 2.6, 0, 2 - 3.36, 1.32, '#4a3426'); P.prism([(-0.65, 3.92), (0.65, 3.92), (0, 4.5)], 0.25, STONE, M=Matrix.Translation((0, 2 - 3.4, 0)))
for z in (8.4, 14.4):
    for k in (-1, 1): P.box(0.7, 0.2, 2.0, k * 1.2, 2 - 3.36, z, '#ffe1a8', 'lit', bevel=0)
P.box(7.6, 7.6, 3.6, 0, 2, 19.32, STONE)                                               # chambre de l'horloge
P.box(8.0, 8.0, 0.5, 0, 2, 22.9, '#bfb39e')
for a in range(4):                                                                     # beffroi ajouré : quatre arcs
    M = Matrix.Translation((0, 2, 0)) @ Matrix.Rotation(a * PI / 2, 4, 'Z')
    for v in P.box(0.8, 0.8, 3.6, -3.0, -3.0, 23.4, STONE): v.co = M @ (v.co - Vector((0, 2, 0)))
    for v in P.box(5.2, 0.6, 0.6, 0, -3.0, 26.4, STONE): v.co = M @ (v.co - Vector((0, 2, 0)))
    for k in range(5):
        for v in P.box(4.2, 0.1, 0.25, 0, -2.9, 23.8 + k * 0.5, '#5a5048', rx=0.5, bevel=0): v.co = M @ (v.co - Vector((0, 2, 0)))
    for v in P.cyl(2.55, 0.3, 0, 0, 0, '#f6f1e4', 'lit', seg=36, rx=PI / 2): v.co = M @ (v.co + Vector((0, -3.82, 21.1)))
    for v in P.torus(2.6, 0.18, 0, 0, 0, '#2b2b2b', 'metal', seg=36, rs=6, rx=PI / 2): v.co = M @ (v.co + Vector((0, -4.05, 21.1)))
    for h in range(12):
        b = h * PI / 6
        for v in P.box(0.12, 0.06, 0.5 if h % 3 else 0.8, 0, 0, -0.25, '#222', ry=b, bevel=0): v.co = M @ (v.co + Vector((math.sin(b) * 2.05, -4.15, 21.1 + math.cos(b) * 2.05)))
P.box(7.4, 7.4, 0.4, 0, 2, 26.95, '#bfb39e')
P.cyl(5.4, 6.0, 0, 2, 27.35, '#5f9a86', 'metal', seg=4, r2=0.15, rz=PI / 4)           # flèche de cuivre
P.cyl(0.06, 2.4, 0, 2, 33.2, '#c9a23a', 'metal', seg=6); P.sphere(0.3, 0, 2, 33.6, '#c9a23a', 'metal')
# le totem numérique et ses bancs
TX = 11
P.box(5.2, 1.0, 0.4, TX, 0, 0.12, '#3b3f44', 'metal'); P.box(4.6, 0.8, 7.4, TX, 0, 0.52, '#1b1d21', 'metal')
P.box(4.8, 1.0, 0.3, TX, 0, 7.92, '#e9c46a', 'paint')
screen('timemanager_screen', 4.0, 6.2, TX, -0.42, 4.3, root)
for (x, y) in [(6, -3.5), (16, -3.5)]:
    P.box(3, 0.6, 0.1, x, y, 0.45, '#8a6a46'); P.box(3, 0.1, 0.5, x, y + 0.3, 0.55, '#8a6a46')
    for dx in (-1.3, 1.3): P.box(0.1, 0.6, 0.45, x + dx, y, 0, '#2b2d33', 'metal')
lamp_post(P, 15.5, 5, 6); tree(P, -7, 8, 1.1); tree(P, 13, 9, 0.9)
plaque(P, 'TIME MANAGER', 'TEAM TIME TRACKING · DASHBOARDS · ROLES · JWT', '#e9c46a', 12, -7.5, x=3)
P.done('timemanager_fix', root)

# ═══════════════ Job Board : abri d'offres d'emploi ═══════════════
root = root_of('jobboard'); P = Part(); FR = '#3b3f44'
P.box(24, 14, 0.12, 0, 1, 0, '#b4aea3', bevel=0)
P.box(16, 3.6, 0.25, 0, 2.5, 0.12, '#8d8a84')
for xx in (-7.6, -2.5, 2.5, 7.6): P.box(0.18, 0.18, 3.0, xx, 3.9, 0.37, FR, 'metal'); P.box(0.18, 0.18, 2.9, xx, 1.1, 0.37, FR, 'metal')
P.box(16.6, 4.4, 0.18, 0, 2.5, 3.3, FR, 'metal', rx=0.06); P.box(16.2, 4.0, 0.05, 0, 2.5, 3.5, '#bcd3de', 'clear', rx=0.06, bevel=0)
P.box(15.4, 0.06, 2.4, 0, 3.92, 0.6, '#cfe2e8', 'clear', bevel=0)                      # vitre du fond
for (x, k) in [(-5.05, 0), (5.05, 1)]:                                                 # deux caissons d'affiches rétroéclairées
    P.box(4.8, 0.35, 2.7, x, 3.75, 0.45, FR, 'metal'); P.box(4.4, 0.04, 2.3, x, 3.56, 0.65, '#fff8ea', 'lit', bevel=0)
for i in range(8):                                                                     # les offres affichées
    x = -6.8 + (i % 4) * 1.0 + (0 if i < 4 else 0) + (0 if i % 8 < 4 else 0)
    for side in (-5.05, 5.05):
        bx = side - 1.6 + (i % 4) * 1.05; bz = 2.05 - (i // 4) * 1.1
        P.box(0.9, 0.02, 0.95, bx, 3.53, bz, ['#fdf3c4', '#cfe8ff', '#ffd6d6', '#d9f5d0'][(i + (side > 0)) % 4], 'lit', bevel=0)
        P.box(0.6, 0.01, 0.12, bx, 3.52, bz + 0.68, '#3b3d44', bevel=0)
        for r in range(3): P.box(0.6 - r * 0.12, 0.01, 0.05, bx, 3.52, bz + 0.45 - r * 0.15, '#8a8a8a', bevel=0)
P.box(3.6, 0.5, 0.1, 0, 3.4, 0.82, '#8a6a46'); P.box(3.6, 0.1, 0.45, 0, 3.65, 0.95, '#8a6a46')   # banc
P.text('JOBS · OFFRES · APPLY', 0.42, 0, 0.27, 3.36, '#f3efe6', 'emit', depth=0.03)
P.box(4.6, 0.12, 0.6, 0, 0.32, 3.2, '#ef6f6c', 'paint', bevel=0)
# la borne tactile
P.box(1.4, 0.9, 0.3, 9.8, 0.6, 0.12, FR, 'metal'); P.box(1.1, 0.6, 2.4, 9.8, 0.6, 0.42, '#e9e6df', 'paint'); P.box(1.2, 0.7, 0.2, 9.8, 0.6, 2.82, '#ef6f6c', 'paint')
screen('jobboard_screen', 0.9, 1.4, 9.8, 0.28, 2.0, root, tilt=0.12)
# poubelle, vélo en libre-service, arbres
P.cyl(0.35, 1.0, -9.8, 0.4, 0.12, '#3f6b45', 'paint', seg=12); P.cyl(0.38, 0.08, -9.8, 0.4, 1.12, '#2b2d33', 'metal', seg=12)
tree(P, -10, 6, 1.0); tree(P, 10, 6.5, 1.1); lamp_post(P, -10.5, -1.5, 5.5)
plaque(P, 'JOB BOARD', 'SCHOOL PROJECT · OFFERS · APPLICATIONS · ADMIN', '#ef6f6c', 12, -4.2)
P.done('jobboard_fix', root)

# ═══════════════ La maison (inspirée de la maison familiale, posée ailleurs) ═══════════════
# D'après la photo : vieux rose terreux et pierre beige ; aile gauche beige à oculus et balcons arrondis ; au centre une baie vitrée
# courbe à fenêtres blanches sous des balcons courbes ; cage d'escalier en pierre à claustra ; à droite trois balcons profonds,
# parapets de pierre épais à bout arrondi surmontés de verre ; au rez-de-chaussée un portail de granit en arc, une porte ouvragée
# et sa lanterne, le grand portail ouvragé du garage ; bougainvillier rose, liane jaune, un palmier.
root = root_of('house'); P = Part()
ROSE, ROSE2, BEIGE, STONE, GRAN, WHITE = '#a6868d', '#977780', '#d8c6ad', '#e3d5c0', '#77706a', '#f1ede6'
D, FL, F0 = 11.0, 3.2, 0.25           # profondeur, hauteur d'étage, socle
FY = -D / 2                            # plan de façade
P.box(17, D + 6, F0, 0.5, 1.5, 0, '#8f8a83')                                            # parvis / trottoir
# volumes : aile gauche beige (x -7.5..-3.5), centre rose (-3.5..1.5), cage d'escalier (1.5..3.1), aile droite rose (3.1..8.5)
P.box(4.0, D, 4 * FL + 0.6, -5.5, 0, F0, BEIGE)
P.box(5.0, D, 4 * FL, -1.0, 0, F0, ROSE)
P.box(1.6, D - 0.6, 4 * FL + 2.2, 2.3, -0.3, F0, STONE)
P.box(5.4, D, 4 * FL, 5.8, 0, F0, ROSE)
P.box(5.6, D - 2, 2.6, 5.4, 1.2, F0 + 4 * FL, ROSE2); P.box(5.9, D - 1.7, 0.25, 5.4, 1.2, F0 + 4 * FL + 2.6, STONE)   # édicule du toit
for x0, w in ((-5.5, 4.0), (-1.0, 5.0), (5.8, 5.4)):                                    # acrotères
    P.box(w + 0.1, D + 0.1, 0.3, x0, 0, F0 + 4 * FL + (0.6 if x0 < -3 else 0), STONE)
# aile gauche : oculus, et à l'angle des balcons ronds (tambours de pierre, verre au-dessus)
for z in (6.5, 10.0): P.cyl(0.42, 0.12, -6.6, FY - 0.02, z, '#22252a', 'glass', seg=20, rx=PI / 2); P.torus(0.47, 0.07, -6.6, FY - 0.08, z, STONE, seg=20, rs=5, rx=PI / 2)
for f in (1, 2, 3):
    z = F0 + f * FL
    P.ring(1.7, 0.001, 0.75, PI * 0.5, PI * 1.5, -7.5, FY + 1.2, z - 0.25, STONE, seg=20)            # tambour arrondi qui déborde à gauche
    P.ring(1.68, 1.6, 0.55, PI * 0.5, PI * 1.5, -7.5, FY + 1.2, z + 0.5, '#bcd6dc', 'clear', seg=20)
    P.ring(1.72, 1.56, 0.06, PI * 0.5, PI * 1.5, -7.5, FY + 1.2, z + 1.05, '#d0d4d8', 'metal', seg=20)
    P.box(1.3, 0.12, 2.0, -4.6, FY - 0.02, z + 0.5, '#2a2d31', 'glass', bevel=0)                      # fenêtre à grille ouvragée
    for k in range(5): P.box(0.05, 0.14, 2.0, -5.15 + k * 0.27, FY - 0.08, z + 0.5, WHITE, 'paint', bevel=0)
    for k in range(4): P.box(1.3, 0.14, 0.05, -4.6, FY - 0.08, z + 0.7 + k * 0.5, WHITE, 'paint', bevel=0)
# centre : baie vitrée courbe (étages 1 et 2), balcons courbes au-dessus de chaque niveau
BC = (-1.0, FY)                                                                              # centre de la courbe
for f in (1, 2):
    z = F0 + f * FL
    P.ring(2.3, 0.001, 0.3, PI, 2 * PI, BC[0], BC[1], z - 0.3, STONE, seg=24)                        # nez de dalle
    P.ring(2.05, 1.95, FL - 0.6, PI, 2 * PI, BC[0], BC[1], z, '#9fb4bd', 'glass', seg=24)           # vitrage
    P.ring(2.0, 0.001, 0.05, PI, 2 * PI, BC[0], BC[1], z + FL - 0.65, '#ffe3b5', 'lit', seg=24)     # lumière au plafond (visible de nuit)
    for k in range(9):                                                                               # montants blancs
        a = PI + PI * k / 8; P.box(0.1, 0.14, FL - 0.6, BC[0] + math.cos(a) * 2.06, BC[1] + math.sin(a) * 2.06, z, WHITE, 'paint', rz=a + PI / 2, bevel=0)
    P.ring(2.08, 1.92, 0.08, PI, 2 * PI, BC[0], BC[1], z + 1.3, WHITE, 'paint', seg=24)             # traverse
for f in (3, 4):                                                                                     # balcons courbes : dalle, bandeau de pierre, verre
    z = F0 + (f - 1) * FL + (FL if f == 4 else 0)
    zz = F0 + 3 * FL if f == 3 else F0 + 4 * FL
    P.ring(3.0, 0.001, 0.35, PI, 2 * PI, BC[0], BC[1], zz - 0.35, STONE, seg=28)
    P.ring(3.0, 2.85, 0.45, PI, 2 * PI, BC[0], BC[1], zz, STONE, seg=28)
    P.ring(2.95, 2.9, 0.6, PI, 2 * PI, BC[0], BC[1], zz + 0.45, '#bcd6dc', 'clear', seg=28)
P.box(2.6, 0.12, 2.2, -1.0, FY - 0.02, F0 + 3 * FL + 0.2, '#2a2d31', 'glass', bevel=0)
# cage d'escalier : claustra ajouré sur toute la hauteur, applique
for k in range(12):
    for c in range(2): P.box(0.42, 0.14, 0.42, 2.05 + c * 0.5, FY - 0.32, F0 + 3.6 + k * 0.62, '#cbb898', bevel=0)
P.box(1.1, 0.1, 7.6, 2.3, FY - 0.26, F0 + 3.4, '#3b3631', bevel=0)
# aile droite : trois balcons profonds, parapet de pierre épais à bout arrondi, verre au-dessus, sous-face moulurée
for f in (1, 2, 3):
    z = F0 + f * FL
    x0, x1, dep = 3.3, 8.9, 2.4
    P.box(x1 - x0, dep, 0.35, (x0 + x1) / 2, FY - dep / 2, z - 0.35, STONE)                          # dalle
    P.box(x1 - x0 + 0.2, dep + 0.1, 0.12, (x0 + x1) / 2, FY - dep / 2, z - 0.47, '#cdbda5', bevel=0)  # moulure
    P.box(x1 - x0 - dep / 2, 0.35, 0.95, (x0 + dep / 2 + x1) / 2, FY - dep + 0.17, z, STONE)          # parapet de façade
    P.box(0.35, dep, 0.95, x1 - 0.17, FY - dep / 2, z, STONE)                                         # retour droit
    P.ring(dep / 2, dep / 2 - 0.35, 0.95, PI / 2, PI * 1.5, x0 + dep / 2, FY - dep / 2, z, STONE, seg=16)   # bout arrondi
    P.ring(dep / 2 + 0.01, dep / 2 - 0.35, 0.35, PI / 2, PI * 1.5, x0 + dep / 2, FY - dep / 2, z - 0.35, STONE, seg=16)
    P.box(x1 - x0 - dep / 2, 0.06, 0.55, (x0 + dep / 2 + x1) / 2, FY - dep + 0.17, z + 0.95, '#bcd6dc', 'clear', bevel=0)
    P.ring(dep / 2 - 0.15, dep / 2 - 0.2, 0.55, PI / 2, PI * 1.5, x0 + dep / 2, FY - dep / 2, z + 0.95, '#bcd6dc', 'clear', seg=16)
    P.box(1.6, 0.12, 2.3, 5.0, FY - 0.02, z + 0.1, '#2a2d31', 'glass', bevel=0); P.box(1.8, 0.16, 0.1, 5.0, FY - 0.06, z + 2.4, WHITE, 'paint', bevel=0)
    P.box(1.2, 0.12, 1.4, 7.6, FY - 0.02, z + 0.9, '#2a2d31', 'glass', bevel=0)
    P.box(0.9, 0.05, 1.2, 5.0, FY + 0.12, z + 0.6, '#ffe3b5', 'lit', bevel=0)
P.box(0.5, 0.3, 0.25, 8.2, FY - 2.4, F0 + 2 * FL + 2.4, '#2b2d33', 'metal'); P.box(0.4, 0.05, 0.2, 8.2, FY - 2.56, F0 + 2 * FL + 2.35, '#fff0c8', 'emit', bevel=0)   # projecteur
# rez-de-chaussée : mur rose, socle de granit, portail d'entrée en arc de granit, porte, lanterne, portail du garage
P.box(16.8, 0.3, 0.6, 0.5, FY - 0.1, F0, GRAN, 'paint')
GX = -0.6
P.box(0.6, 0.9, 2.3, GX - 1.3, FY - 0.45, F0, GRAN, 'paint'); P.box(0.6, 0.9, 2.3, GX + 1.3, FY - 0.45, F0, GRAN, 'paint')   # piédroits
for i in range(13):                                                                                  # l'arc, voussoir par voussoir
    a = PI * i / 12; P.box(0.5, 0.9, 0.42, GX + math.cos(a) * 1.25, FY - 0.45, F0 + 2.3 - 0.21 + math.sin(a) * 1.25, GRAN, 'paint', ry=-a + PI / 2)
P.box(3.2, 0.9, 0.6, GX, FY - 0.45, F0 + 2.85, GRAN, 'paint', bevel=0.02)                          # écoinçons
P.box(2.0, 0.1, 3.3, GX, FY - 0.7, F0, '#2a2622', bevel=0)                                         # creux de la porte
screen('house_door', 1.95, 2.3, GX, FY - 0.78, F0 + 1.15, root)
screen('house_door_top', 1.95, 0.95, GX, FY - 0.76, F0 + 2.78, root)                               # imposte (masquée par l'arc)
P.cyl(0.04, 0.35, GX, FY - 1.0, F0 + 2.75, '#2b2d33', 'metal', seg=6); P.cyl(0.15, 0.36, GX, FY - 1.0, F0 + 2.38, '#ffe0a0', 'emit', seg=8, r2=0.1)   # lanterne
for k in range(3): P.box(3.0 - k * 0.3, 0.45, 0.16, GX, FY - 1.2 - k * 0.45 + 0.45, k * 0.16, '#8f8a83')   # marches
P.box(5.2, 0.25, 3.6, 6.0, FY - 0.1, F0, '#d4c7b2', 'paint')
screen('house_gate', 5.0, 3.4, 6.0, FY - 0.24, F0 + 1.75, root)
P.box(0.12, 0.3, 3.6, 6.0, FY - 0.26, F0, '#b9a98e', 'metal', bevel=0)
P.box(1.2, 0.12, 1.0, -4.6, FY - 0.02, F0 + 1.2, '#2a2d31', 'glass', bevel=0)
for k in range(4): P.box(0.05, 0.14, 1.0, -5.05 + k * 0.3, FY - 0.08, F0 + 1.2, WHITE, 'paint', bevel=0)
P.box(3.0, 0.25, 1.4, -4.8, FY - 1.6, F0, ROSE2); P.box(3.2, 0.4, 0.12, -4.8, FY - 1.6, F0 + 1.4, STONE)   # muret de la jardinière
# végétation : bougainvillier (feuillage dense, fleurs roses), liane jaune sur l'escalier, palmier à gauche
def leaf_cloud(cx, cy, cz, rx, ry, rz, n, greens, flowers, fr):
    for i in range(max(3, n // 60)):   # un cœur de feuillage plein, pour qu'on ne voie pas à travers
        P.sphere(0.32 + rnd.random() * 0.2, cx + rnd.gauss(0, 0.25) * rx, cy + rnd.gauss(0, 0.15) * ry, cz + rnd.gauss(0, 0.25) * rz, '#36602a', sc=(1.3, 0.9, 1.0), sub=2)
    for i in range(n):
        u, v, w = rnd.gauss(0, 0.36), rnd.gauss(0, 0.36), rnd.gauss(0, 0.36)
        x, y, z = cx + u * rx, cy + v * ry, cz + w * rz
        flower = rnd.random() < fr
        P.sphere((0.08 if flower else 0.13) * (0.8 + rnd.random() * 0.5), x, y, z, rnd.choice(flowers if flower else greens), sc=(1.4, 1.0, 0.7), sub=0)
G = ['#3f6b2f', '#4d7a36', '#5c8a3f', '#36602a']
leaf_cloud(-4.8, FY - 1.9, F0 + 2.2, 2.2, 0.9, 1.6, 900, G, ['#e04f8c', '#f06aa0', '#d23c79'], 0.32)
leaf_cloud(-3.0, FY - 1.5, F0 + 4.2, 1.6, 0.6, 1.4, 260, G, ['#e04f8c', '#f06aa0'], 0.28)
leaf_cloud(1.9, FY - 1.3, F0 + 2.0, 1.2, 0.7, 1.8, 520, G, ['#f2cf3a', '#e9c22c'], 0.3)
leaf_cloud(2.6, FY - 0.9, F0 + 5.6, 0.8, 0.5, 2.6, 480, G, ['#f2cf3a', '#e9c22c'], 0.3)
leaf_cloud(3.6, FY - 1.6, F0 + 1.2, 1.6, 0.8, 1.2, 380, G, ['#f2cf3a'], 0.15)
P.cyl(0.07, 5.0, 2.2, FY - 0.7, F0, '#5a4a36', seg=5)                                             # tige de la liane
# palmier : stipe annelé, couronne de palmes
PX, PY = -8.8, FY - 2.2
for k in range(14): P.cyl(0.24 - k * 0.006, 0.55, PX + math.sin(k * 0.12) * 0.3, PY, k * 0.55, '#7d6a52' if k % 2 else '#6d5c46', seg=8)
top = Vector((PX + math.sin(14 * 0.12) * 0.3, PY, 14 * 0.55))
for j in range(11):
    a = j * 2 * PI / 11; d = Vector((math.cos(a), math.sin(a), 0))
    prev = top
    for s in range(6):
        t = (s + 1) / 6; p = top + d * (3.2 * t) + Vector((0, 0, 0.9 * t - 2.2 * t * t))
        P.seg(prev, p, 0.06, 0.06, '#4a6b2c')
        side = Vector((-d.y, d.x, 0)) * (0.9 * (1 - abs(t - 0.4)))
        for sg in (1, -1): P.seg(p, p + side * sg + Vector((0, 0, -0.35)), 0.04, 0.32, ['#4f7a2e', '#5f8a38'][s % 2])
        prev = p
P.done('house_fix', root)

# ═══════════════ export ═══════════════
for o in bpy.data.objects:
    if o.type == 'MESH' and 'Col' in o.data.color_attributes:
        ca = o.data.color_attributes; ca.active_color = ca['Col']; ca.render_color_index = ca.find('Col')
print('tris', {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'})
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_vertex_color='ACTIVE', export_materials='EXPORT')
if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    w = bpy.data.worlds.new('w'); scn.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (0.55, 0.65, 0.8, 1); bg.inputs['Strength'].default_value = 0.9
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); scn.collection.objects.link(sun); sun.data.energy = 4; sun.rotation_euler = (math.radians(50), 0, math.radians(25))
    bpy.ops.mesh.primitive_plane_add(size=600); g = bpy.context.active_object
    gm = bpy.data.materials.new('g'); gm.use_nodes = True; gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.35, 0.34, 0.32, 1); g.data.materials.append(gm)
    for o in bpy.data.objects:
        if o.name.endswith('_screen') or o.name.startswith('house_door') or o.name == 'house_gate':
            sm = o.data.materials[0]; sm.use_nodes = True; b = sm.node_tree.nodes['Principled BSDF']; b.inputs['Emission Color'].default_value = (0.1, 0.5, 0.9, 1); b.inputs['Emission Strength'].default_value = 1.5
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cam); scn.camera = cam; cam.data.lens = 30
    scn.render.engine = 'BLENDER_EEVEE'; scn.render.resolution_x, scn.render.resolution_y = 1200, 760
    roots = ['crash', 'gateway', 'impactcv', 'carnet', 'timemanager', 'jobboard', 'house']
    for r in roots:
        for o in bpy.data.objects:
            top = o
            while top.parent: top = top.parent
            if top.name in roots: o.hide_render = top.name != r
        size = {'crash': 40, 'gateway': 38, 'impactcv': 30, 'carnet': 18, 'timemanager': 30, 'jobboard': 22, 'house': 24}[r]
        cam.location = (size * 0.5, -size * 1.0, size * 0.45); tgt = Vector((size * 0.05, 0, size * 0.18))
        if r == 'house': cam.location = (3, -24, 2.2); tgt = Vector((0.5, 0, 6.5))
        cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
        scn.render.filepath = os.path.join(PREVIEW, r + '.png'); bpy.ops.render.render(write_still=True)
