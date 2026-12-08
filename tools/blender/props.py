# Véhicules et mobilier des rues de Dakar, modélisés dans Blender (mise en scène, pas une donnée) :
# berline (caisse peinte par instance), car rapide (minibus peint jaune et bleu, galerie chargée, échelle arrière),
# charrette à cheval, mouton, étal à parasol, parabole, lampadaire.
# blender -b -P tools/blender/props.py -- <out.glb> [preview.png]
# Chaque objet s'appelle <nom>_<part> : part « paint » (blanc, teinté par instance) ou « fix » (couleurs de sommets).
# Repère : longueur selon +Y (Blender) = +Z (three.js, l'avant), sol à z = 0.
import bpy, bmesh, math, sys, random
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0]; PREVIEW = argv[1] if len(argv) > 1 else None
bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene
rnd = random.Random(221)

def hexc(h): h = h.lstrip('#'); return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
class Part:
    """Accumulateur de géométrie colorée par face."""
    def __init__(s): s.bm = bmesh.new(); s.col = s.bm.loops.layers.color.new('Col')
    def _paint(s, faces, c):
        c = (*[x ** 2.2 for x in hexc(c)], 1.0)
        for f in faces:
            for l in f.loops: l[s.col] = c
    def box(s, sx, sy, sz, x, y, z, c, rot=0.0, taper=None):
        r = bmesh.ops.create_cube(s.bm, size=1); vs = r['verts']
        for v in vs:
            px, py, pz = v.co.x * sx, v.co.y * sy, (v.co.z + 0.5) * sz
            if taper and v.co.z > 0: px *= taper[0]; py = py * taper[1] + taper[2]
            ca, sa = math.cos(rot), math.sin(rot); v.co = Vector((px * ca - py * sa + x, px * sa + py * ca + y, pz + z))
        s._paint({f for v in vs for f in v.link_faces}, c)
    def cyl(s, r, h, x, y, z, c, seg=12, axis='z', r2=None):
        res = bmesh.ops.create_cone(s.bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h); vs = res['verts']
        for v in vs:
            p = Vector((v.co.x, v.co.y, v.co.z + h / 2))
            if axis == 'x': p = Vector((p.z - h / 2, p.y, p.x))
            elif axis == 'y': p = Vector((p.x, p.z - h / 2, p.y))
            v.co = p + Vector((x, y, z))
        s._paint({f for v in vs for f in v.link_faces}, c)
    def sphere(s, r, x, y, z, c, sc=(1, 1, 1), seg=10):
        res = bmesh.ops.create_uvsphere(s.bm, u_segments=seg, v_segments=max(4, seg // 2), radius=r); vs = res['verts']
        for v in vs: v.co = Vector((v.co.x * sc[0] + x, v.co.y * sc[1] + y, v.co.z * sc[2] + z))
        s._paint({f for v in vs for f in v.link_faces}, c)
    def prism(s, prof, w, x, c):
        """Profil (y, z) extrudé en largeur (selon x), centré en x."""
        vs0 = [s.bm.verts.new((x - w / 2, y, z)) for y, z in prof]; vs1 = [s.bm.verts.new((x + w / 2, y, z)) for y, z in prof]
        fs = [s.bm.faces.new(vs0[::-1]), s.bm.faces.new(vs1)]
        n = len(prof)
        for i in range(n): fs.append(s.bm.faces.new((vs0[i], vs0[(i + 1) % n], vs1[(i + 1) % n], vs1[i])))
        s._paint(fs, c)
    def done(s, name, smooth=False):
        bmesh.ops.remove_doubles(s.bm, verts=s.bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(s.bm, faces=s.bm.faces)
        me = bpy.data.meshes.new(name); s.bm.to_mesh(me); s.bm.free()
        o = bpy.data.objects.new(name, me); scn.collection.objects.link(o)
        me.materials.append(VC)
        for p in me.polygons: p.use_smooth = smooth
        OBJ.append(o); return o
OBJ = []
VC = bpy.data.materials.new('vc'); VC.use_nodes = True; _nt = VC.node_tree; _a = _nt.nodes.new('ShaderNodeVertexColor'); _a.layer_name = 'Col'
_nt.links.new(_a.outputs['Color'], _nt.nodes['Principled BSDF'].inputs['Base Color']); _nt.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.6
GLASS, TYRE, RIM, CHROME, BLACK = '#1d242b', '#151515', '#9a9ea3', '#c8ccd0', '#202020'

def wheels(P, xs, ys, r, w):
    for x in xs:
        for y in ys:
            P.cyl(r, w, x - w / 2 * (1 if x > 0 else -1) * 0 - w / 2, y, r, TYRE, 14, 'x')
            P.cyl(r * 0.58, 0.02, x + (w / 2 + 0.005) * (1 if x > 0 else -1) - 0.01, y, r, RIM, 10, 'x')

# ── berline (4,2 m) : caisse au profil de berline, vitrage, pare-chocs, phares, rétroviseurs ──
paint, fix = Part(), Part()
body = [(-2.1, 0.32), (2.1, 0.32), (2.12, 0.62), (2.02, 0.82), (1.1, 0.92), (-1.65, 0.95), (-2.1, 0.86)]
paint.prism(body, 1.74, 0, '#ffffff')
cab = [(-1.55, 0.94), (0.95, 0.93), (0.35, 1.42), (-1.15, 1.44)]
fix.prism(cab, 1.56, 0, GLASS)
paint.prism([(-1.2, 1.40), (0.4, 1.40), (0.35, 1.46), (-1.15, 1.47)], 1.5, 0, '#ffffff')      # pavillon
for (a, b) in [((0.95, 0.93), (0.35, 1.42)), ((-1.55, 0.94), (-1.15, 1.44))]:                    # montants
    for sx in (-0.77, 0.77):
        dy, dz = b[0] - a[0], b[1] - a[1]; L = math.hypot(dy, dz)
        bm_ = paint; bm_.box(0.05, L, 0.07, sx, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.035, '#ffffff')
        bm_.bm.verts.ensure_lookup_table(); vs = bm_.bm.verts[-8:]
        ang = math.atan2(dz, dy); c = Vector((sx, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2))
        bmesh.ops.rotate(bm_.bm, verts=vs, cent=c, matrix=Matrix.Rotation(ang, 3, 'X'))
for sy, cc in ((2.13, '#2a2a2a'), (-2.11, '#2a2a2a')): fix.box(1.78, 0.12, 0.2, 0, sy, 0.3, cc)       # pare-chocs
for sx in (-0.62, 0.62):
    fix.box(0.36, 0.04, 0.13, sx, 2.12, 0.66, '#f4f1e6'); fix.box(0.3, 0.04, 0.12, sx, -2.12, 0.7, '#b0201a')
    fix.box(0.18, 0.1, 0.1, sx * 1.47, 0.85, 1.0, BLACK)
fix.box(0.8, 0.04, 0.14, 0, 2.12, 0.6, '#3a3d42'); fix.box(0.5, 0.03, 0.11, 0, -2.12, 0.5, '#e8e6d8')  # calandre, plaque
fix.box(1.7, 3.0, 0.08, 0, 0, 0.26, '#111111')                                                      # bas de caisse
wheels(fix, (-0.78, 0.78), (-1.32, 1.3), 0.32, 0.22)
paint.done('car_paint'); fix.done('car_fix')

# ── car rapide (5,6 m) : minibus arrondi, jaune et bleu, toit blanc, galerie et bagages, échelle arrière ouverte ──
bus = Part()
prof = [(-2.8, 0.42), (2.55, 0.42), (2.8, 0.75), (2.78, 1.2), (2.5, 1.75), (2.25, 2.3), (-2.8, 2.32)]
bus.prism([(y, z) for y, z in prof if z <= 1.2] + [(-2.8, 1.2)], 2.0, 0, '#2a5fb0')                 # bas bleu
bus.prism([(-2.8, 1.2), (2.78, 1.2), (2.5, 1.75), (2.25, 2.3), (-2.8, 2.32)], 2.0, 0, '#f2c12e')      # haut jaune
bus.box(2.02, 5.0, 0.42, 0, -0.35, 1.62, GLASS)                                                     # bandeau vitré
for k in range(6): bus.box(2.04, 0.1, 0.44, 0, -2.6 + k * 0.85, 1.61, '#f2c12e')                    # montants
bus.prism([(2.3, 1.65), (2.66, 1.4), (2.48, 1.85), (2.25, 2.2)], 1.82, 0, GLASS)                   # pare-brise
bus.box(2.04, 5.4, 0.06, 0, -0.1, 1.17, '#c8281e'); bus.box(2.04, 5.4, 0.05, 0, -0.1, 1.05, '#2e8b3d')  # filets rouge et vert
for k in range(5): bus.box(2.05, 0.28, 0.28, 0, -2.2 + k * 1.05, 0.72, ['#f2c12e', '#ffffff', '#c8281e', '#ffffff', '#f2c12e'][k], rot=0.0)  # motifs peints
bus.box(1.9, 5.3, 0.1, 0, -0.2, 2.3, '#f1efe9')                                                     # toit blanc
for x in (-0.95, 0.95): bus.box(0.05, 4.4, 0.25, x, -0.4, 2.4, '#3a3a3a')                           # galerie
for k in range(5): bus.box(1.9, 0.05, 0.05, 0, -2.4 + k * 1.0, 2.55, '#3a3a3a')
for (sx, sy, sz, x, y, c) in [(0.8, 0.7, 0.5, -0.4, -1.5, '#6b4a2e'), (0.7, 0.9, 0.4, 0.45, -0.6, '#2c5d8a'), (1.2, 0.6, 0.35, 0, 0.6, '#b8312f'), (0.6, 0.6, 0.6, -0.5, 1.2, '#d9c24a')]:
    bus.box(sx, sy, sz, x, y, 2.4, c)                                                               # bagages
bus.box(1.6, 0.06, 1.5, 0, -2.83, 0.55, '#151515')                                                  # arrière ouvert
for x in (-0.45, 0.45): bus.box(0.05, 0.05, 1.9, x, -2.9, 0.4, '#3a3a3a')                           # échelle
for k in range(6): bus.box(0.9, 0.04, 0.04, 0, -2.9, 0.6 + k * 0.32, '#3a3a3a')
bus.box(2.06, 0.14, 0.22, 0, 2.82, 0.42, '#d8d8d8'); bus.box(2.06, 0.12, 0.2, 0, -2.82, 0.42, '#d8d8d8')
for sx in (-0.72, 0.72): bus.box(0.3, 0.04, 0.16, sx, 2.81, 0.9, '#f4f1e6')
wheels(bus, (-0.88, 0.88), (-1.8, 1.75), 0.38, 0.24)
bus.done('bus_fix')

# ── charrette à cheval : plateau de planches, deux roues, brancards ; cheval au modificateur Skin ──
cart = Part()
cart.box(1.5, 2.1, 0.1, 0, -1.0, 0.85, '#8a6a46')
for x in (-0.72, 0.72): cart.box(0.06, 2.1, 0.25, x, -1.0, 0.95, '#6b5035')
for x in (-0.82, 0.82): cart.cyl(0.62, 0.08, x - 0.04, -1.0, 0.62, '#2a2a2a', 16, 'x'); cart.cyl(0.1, 0.12, x - 0.06, -1.0, 0.62, '#6b5035', 8, 'x')
for x in (-0.4, 0.4): cart.box(0.07, 2.4, 0.07, x, 1.1, 0.95, '#6b5035')
for (sx, sy, sz, x, y, c) in [(0.5, 0.6, 0.4, -0.3, -1.4, '#e8e2d0'), (0.5, 0.5, 0.45, 0.3, -0.7, '#e8e2d0'), (0.4, 0.4, 0.3, -0.2, -0.5, '#c9a23a')]:
    cart.box(sx, sy, sz, x, y, 0.9, c)                                                             # sacs de riz, bidon
cart.done('cart_fix')

def creature(name, joints, edges, radii, colr, extra=None):
    me = bpy.data.meshes.new(name); me.from_pydata(joints, edges, []); o = bpy.data.objects.new(name, me); scn.collection.objects.link(o)
    sk = o.modifiers.new('s', 'SKIN'); sk.use_smooth_shade = True
    for i, sv in enumerate(me.skin_vertices[0].data): sv.radius = radii[i]
    me.skin_vertices[0].data[0].use_root = True
    o.modifiers.new('sub', 'SUBSURF').levels = 1
    bpy.context.view_layer.objects.active = o
    for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
    bm = bmesh.new(); bm.from_mesh(o.data); cl = bm.loops.layers.color.new('Col')
    for f in bm.faces:
        c = colr(f.calc_center_median())
        for l in f.loops: l[cl] = (*[x ** 2.2 for x in hexc(c)], 1)
    if extra: extra(bm, cl)
    bm.to_mesh(o.data); bm.free(); o.data.materials.append(VC)
    for p in o.data.polygons: p.use_smooth = True
    return o

# cheval (devant la charrette, vers +Y)
H0 = 2.3
J = [(0, H0, 1.25), (0, H0 + 0.55, 1.3), (0, H0 + 1.15, 1.3), (0, H0 + 1.45, 1.75), (0, H0 + 1.75, 1.85), (0, H0 + 2.05, 1.6),   # croupe→tête
     (-0.18, H0 + 0.05, 0.62), (-0.18, H0 + 0.02, 0.05), (0.18, H0 + 0.05, 0.62), (0.18, H0 + 0.0, 0.05),
     (-0.18, H0 + 1.1, 0.62), (-0.18, H0 + 1.14, 0.05), (0.18, H0 + 1.1, 0.62), (0.18, H0 + 1.12, 0.05), (0, H0 - 0.25, 0.9)]
E = [(0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (0, 6), (6, 7), (0, 8), (8, 9), (2, 10), (10, 11), (2, 12), (12, 13), (0, 14)]
R = [(0.3, 0.26), (0.3, 0.28), (0.28, 0.25), (0.13, 0.16), (0.1, 0.13), (0.07, 0.1), (0.08, 0.1), (0.04, 0.04), (0.08, 0.1), (0.04, 0.04), (0.07, 0.08), (0.04, 0.04), (0.07, 0.08), (0.04, 0.04), (0.04, 0.05)]
horse = creature('horse', J, E, R, lambda c: '#3b2a1e' if c.z < 0.12 or c.y > H0 + 1.95 or c.y < H0 - 0.15 else '#7a5a3e')
# mouton (Ladoum blanc ou bicolore, ~1,1 m) : la charrette et le cheval forment un seul maillage
J = [(0, 0, 0.62), (0, 0.55, 0.65), (0, 0.85, 0.85), (0, 1.05, 0.8), (-0.13, 0.05, 0.4), (-0.13, 0.05, 0.02), (0.13, 0.05, 0.4), (0.13, 0.05, 0.02),
     (-0.13, 0.5, 0.4), (-0.13, 0.5, 0.02), (0.13, 0.5, 0.4), (0.13, 0.5, 0.02)]
E = [(0, 1), (1, 2), (2, 3), (0, 4), (4, 5), (0, 6), (6, 7), (1, 8), (8, 9), (1, 10), (10, 11)]
R = [(0.24, 0.27), (0.25, 0.28), (0.09, 0.11), (0.07, 0.08)] + [(0.05, 0.05), (0.03, 0.03)] * 4
sheep = creature('sheep_fix', J, E, R, lambda c: '#2a2420' if c.z < 0.3 or c.y > 0.8 else '#ece6da')
OBJ.append(sheep)
bpy.ops.object.select_all(action='DESELECT')
ct = next(o for o in OBJ if o.name == 'cart_fix'); horse.select_set(True); ct.select_set(True); bpy.context.view_layer.objects.active = ct; bpy.ops.object.join()

# ── étal à parasol : tréteaux, planche, marchandises, parasol à quartiers ──
st = Part()
for x in (-0.8, 0.8):
    for y in (-0.35, 0.35): st.box(0.05, 0.05, 0.8, x, y, 0, '#6b5035')
st.box(1.9, 0.9, 0.05, 0, 0, 0.8, '#8a6a46')
for i in range(14):
    x, y = -0.75 + (i % 7) * 0.25, -0.2 + (i // 7) * 0.4
    c = rnd.choice(['#e0442a', '#f0a020', '#6fa83a', '#e8d27a', '#b8312f', '#f5f1e6'])
    st.sphere(0.09, x, y, 0.92, c, seg=8)
st.cyl(0.025, 2.2, 0.9, 0.45, 0, '#cfcfcf', 6)
for k in range(8):                                                     # parasol en quartiers alternés
    a0, a1 = k / 8 * 2 * math.pi, (k + 1) / 8 * 2 * math.pi
    v = [st.bm.verts.new((0.9, 0.45, 2.45)), st.bm.verts.new((0.9 + 1.25 * math.cos(a0), 0.45 + 1.25 * math.sin(a0), 2.0)), st.bm.verts.new((0.9 + 1.25 * math.cos(a1), 0.45 + 1.25 * math.sin(a1), 2.0))]
    f = st.bm.faces.new(v); st._paint([f], '#c8281e' if k % 2 else '#f2c12e')
st.box(0.4, 0.4, 0.45, -1.3, 0.2, 0, '#2c5d8a')                         # tabouret
st.done('stall_fix')

# ── parabole sur pied ──
d = Part()
d.box(0.5, 0.5, 0.05, 0, 0, 0, '#8a8a8a'); d.cyl(0.03, 0.9, 0, 0, 0.05, '#8a8a8a', 6)
res = bmesh.ops.create_uvsphere(d.bm, u_segments=14, v_segments=8, radius=0.45)
vs = [v for v in res['verts']]
for v in vs:
    z = min(v.co.z, -0.28); v.co = Vector((v.co.x, v.co.y, z))
rot = Matrix.Rotation(math.radians(-60), 3, 'X')
for v in vs: v.co = rot @ v.co + Vector((0, 0.05, 1.05))
d._paint({f for v in vs for f in v.link_faces}, '#e8e8e6')
d.cyl(0.02, 0.5, 0, 0.3, 0.95, '#555555', 6, 'y')
d.done('dish_fix')

# ── lampadaire de route : fût, crosse, lanterne ──
lp = Part()
lp.cyl(0.11, 0.5, 0, 0, 0, '#5a5e63', 8); lp.cyl(0.07, 8.0, 0, 0, 0.5, '#7a7e83', 8, r2=0.05)
lp.box(0.06, 1.6, 0.06, 0, 0.75, 8.35, '#7a7e83'); lp.box(0.28, 0.6, 0.12, 0, 1.55, 8.3, '#3a3d42')
lp.box(0.22, 0.5, 0.02, 0, 1.55, 8.23, '#fff3d6')
lp.done('lamp_fix')

for o in OBJ: o.location = (0, 0, 0)
print('tris', {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in OBJ if o.name in bpy.data.objects})
for o in bpy.data.objects:
    if o.type == 'MESH' and 'Col' in o.data.color_attributes:
        ca = o.data.color_attributes; ca.active_color = ca['Col']; ca.render_color_index = ca.find('Col')
bpy.ops.object.select_all(action='DESELECT')
live = [o for o in bpy.data.objects if o.type == 'MESH']
for o in live: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_vertex_color='ACTIVE', export_materials='EXPORT')
if PREVIEW:
    lay = {'car_paint': (-6, 0), 'car_fix': (-6, 0), 'bus_fix': (-2.5, 1), 'cart_fix': (1.5, -1), 'sheep_fix': (4.5, -2), 'stall_fix': (7, 1), 'dish_fix': (9.5, -1), 'lamp_fix': (11, 2)}
    for o in live: o.location.x, o.location.y = lay.get(o.name, (0, 0)); o.rotation_euler.z = 0.6
    w = bpy.data.worlds.new('w'); scn.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.6, 0.68, 0.8, 1)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); scn.collection.objects.link(sun); sun.data.energy = 4; sun.rotation_euler = (math.radians(50), 0, math.radians(30))
    bpy.ops.mesh.primitive_plane_add(size=200); g = bpy.context.active_object
    gm = bpy.data.materials.new('g'); gm.use_nodes = True; gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.5, 0.42, 0.32, 1); g.data.materials.append(gm)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cam); scn.camera = cam
    cam.location = (2.5, -13, 5); cam.rotation_euler = (Vector((2.5, 0, 1.2)) - cam.location).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = 24
    scn.render.engine = 'CYCLES'; scn.cycles.samples = 32; scn.render.resolution_x, scn.render.resolution_y = 1600, 700; scn.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
