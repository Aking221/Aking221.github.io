# Kit de façades dakaroises : une travée de 3 m de large sur 3 m de haut (un étage), posée contre un mur.
# blender -b -P tools/blender/facade_kit.py -- <out.glb> [preview.png]
# Chaque module est exporté en trois objets nommés <module>_paint (enduit, prend la couleur du bâtiment),
# <module>_fix (verre, alu, fer, rideau métallique : couleurs propres), <module>_tint (volets, portes, auvents : couleur choisie par instance).
# Repère Blender : X le long du mur, -Y vers l'extérieur, Z vers le haut. Le mur réel est en y = 0 ; la travée l'habille de y = 0 à y = -0.12,
# ce qui donne aux ouvertures 12 cm de tableau. (glTF : x le long du mur, y haut, +z vers l'extérieur.)
import bpy, bmesh, math, sys
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:]
OUT = argv[0]; PREVIEW = argv[1] if len(argv) > 1 else None
bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene
T = 0.12          # épaisseur d'habillage

def mat(name, color, rough=0.8, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    return m
MAT = {'paint': mat('kit_paint', (1, 1, 1), 0.9), 'fix': mat('kit_fix', (1, 1, 1), 0.35, 0.0), 'tint': mat('kit_tint', (1, 1, 1), 0.6)}

class Part:
    def __init__(self): self.bm = bmesh.new(); self.col = self.bm.loops.layers.color.new('Col')
    def box(self, x0, x1, y0, y1, z0, z1, c=(1, 1, 1), rot=None, piv=None):
        r = bmesh.ops.create_cube(self.bm, size=1); vs = r['verts']
        for v in vs:
            v.co = Vector(((x0 + x1) / 2 + v.co.x * (x1 - x0), (y0 + y1) / 2 + v.co.y * (y1 - y0), (z0 + z1) / 2 + v.co.z * (z1 - z0)))
        if rot is not None: bmesh.ops.rotate(self.bm, verts=vs, cent=piv, matrix=Matrix.Rotation(rot, 3, 'Z'))
        for f in {f for v in vs for f in v.link_faces}:
            for l in f.loops: l[self.col] = (*c, 1)
    def cyl(self, x, y, z0, z1, r, c=(1, 1, 1), seg=8):
        res = bmesh.ops.create_cone(self.bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=z1 - z0)
        bmesh.ops.translate(self.bm, verts=res['verts'], vec=(x, y, (z0 + z1) / 2))
        for f in {f for v in res['verts'] for f in v.link_faces}:
            for l in f.loops: l[self.col] = (*c, 1)

GLASS = (0.05, 0.07, 0.09); ALU = (0.72, 0.73, 0.74); IRON = (0.06, 0.06, 0.07); DARK = (0.03, 0.03, 0.03); STEEL = (0.5, 0.52, 0.54); SHADE = (0.86, 0.86, 0.86)

def patch(P, ops):
    """Habillage de la travée avec des ouvertures [(x0, x1, z0, z1)] (une par travée), tableau compris, + bandeau d'étage."""
    x0, x1, z0, z1 = ops
    P.box(-1.5, x0, -T, 0, 0, 3); P.box(x1, 1.5, -T, 0, 0, 3)
    if z0 > 0: P.box(x0, x1, -T, 0, 0, z0)
    P.box(x0, x1, -T, 0, z1, 3)
    P.box(-1.5, 1.5, -T - 0.05, -T + 0.001, 0, 0.2, SHADE)            # bandeau de dalle, en saillie
    # tableau (joues de l'ouverture), légèrement ombré
    P.box(x0 - 0.001, x0 + 0.02, -T, -0.0, z0, z1, SHADE); P.box(x1 - 0.02, x1 + 0.001, -T, 0, z0, z1, SHADE)
    P.box(x0, x1, -T, 0, z1 - 0.02, z1 + 0.001, SHADE)

def window(P, F, x0=-0.6, x1=0.6, z0=0.95, z1=2.35, split=True):
    # appui saillant, linteau mouluré
    P.box(x0 - 0.12, x1 + 0.12, -T - 0.16, -T + 0.01, z0 - 0.07, z0, SHADE)
    P.box(x0 - 0.1, x1 + 0.1, -T - 0.05, -T + 0.01, z1, z1 + 0.14)
    P.box(x0 - 0.1, x0, -T - 0.04, -T + 0.01, z0, z1); P.box(x1, x1 + 0.1, -T - 0.04, -T + 0.01, z0, z1)
    # vitrage et menuiserie alu
    F.box(x0, x1, -0.03, -0.01, z0, z1, GLASS)
    for (a, b, c, d) in [(x0, x1, z0, z0 + 0.05), (x0, x1, z1 - 0.05, z1), (x0, x0 + 0.05, z0, z1), (x1 - 0.05, x1, z0, z1)]:
        F.box(a, b, -0.06, -0.02, c, d, ALU)
    if split: F.box(-0.025, 0.025, -0.06, -0.02, z0, z1, ALU); F.box(x0, x1, -0.06, -0.02, z0 + (z1 - z0) * 0.62, z0 + (z1 - z0) * 0.62 + 0.04, ALU)

def shutters(S, x0=-0.6, x1=0.6, z0=0.95, z1=2.35):
    """Persiennes ouvertes, rabattues contre le mur de part et d'autre : cadre et lames."""
    w = (x1 - x0) / 2
    for side in (-1, 1):
        a = x0 - 0.1 - w if side < 0 else x1 + 0.1
        b = a + w; yy = -T - 0.06
        S.box(a, b, yy - 0.035, yy, z0 - 0.02, z0 + 0.06); S.box(a, b, yy - 0.035, yy, z1 - 0.06, z1 + 0.02)
        S.box(a, a + 0.06, yy - 0.035, yy, z0, z1); S.box(b - 0.06, b, yy - 0.035, yy, z0, z1)
        n = 9
        for k in range(n):
            z = z0 + 0.1 + k * (z1 - z0 - 0.2) / (n - 1)
            S.box(a + 0.05, b - 0.05, yy - 0.03, yy - 0.005, z - 0.045, z + 0.045, (0.82, 0.82, 0.82))

def grille(F, x0=-0.6, x1=0.6, z0=0.95, z1=2.35):
    """Grille de fer forgé devant la fenêtre (très courante à Dakar) : barreaux, traverses, volutes simplifiées."""
    y = -T - 0.09
    for k in range(7):
        x = x0 + 0.06 + k * (x1 - x0 - 0.12) / 6; F.box(x - 0.012, x + 0.012, y - 0.024, y, z0, z1, IRON)
    for z in (z0 + 0.02, (z0 + z1) / 2, z1 - 0.02): F.box(x0 - 0.02, x1 + 0.02, y - 0.03, y, z - 0.02, z + 0.02, IRON)
    for k in range(3):
        x = x0 + (k + 0.5) * (x1 - x0) / 3; F.box(x - 0.09, x + 0.09, y - 0.03, y - 0.005, z1 - 0.3, z1 - 0.28, IRON); F.box(x - 0.09, x + 0.09, y - 0.03, y - 0.005, z0 + 0.28, z0 + 0.3, IRON)

def balcony(P, F, iron):
    """Dalle de balcon en saillie, nez de dalle, garde-corps : balustres en béton ou fer forgé."""
    P.box(-1.3, 1.3, -T - 1.0, -T + 0.01, -0.02, 0.14); P.box(-1.32, 1.32, -T - 1.03, -T - 0.98, -0.1, 0.14, SHADE)
    if iron:
        y = -T - 0.95
        F.box(-1.28, 1.28, y - 0.03, y + 0.02, 1.0, 1.05, IRON); F.box(-1.28, 1.28, y - 0.02, y + 0.01, 0.2, 0.24, IRON)
        for k in range(17):
            x = -1.25 + k * 2.5 / 16; F.box(x - 0.01, x + 0.01, y - 0.015, y + 0.005, 0.14, 1.0, IRON)
        for s in (-1, 1): F.box(s * 1.28 - 0.02, s * 1.28 + 0.02, -T - 0.95, -T, 1.0, 1.05, IRON)
    else:
        y = -T - 0.9
        P.box(-1.3, 1.3, y - 0.08, y + 0.08, 0.14, 0.26); P.box(-1.32, 1.32, y - 0.1, y + 0.1, 0.92, 1.02)
        for k in range(13):
            x = -1.2 + k * 2.4 / 12; P.cyl(x, y, 0.26, 0.92, 0.045, (1, 1, 1), 6)
        for s in (-1, 1):
            P.box(s * 1.3 - 0.1, s * 1.3 + 0.1, -T - 0.98, -T, 0.14, 1.02)

def build(name, kind):
    P, F, S = Part(), Part(), Part()
    if kind == 'win':
        patch(P, (-0.6, 0.6, 0.95, 2.35)); window(P, F)
    elif kind == 'winsh':
        patch(P, (-0.6, 0.6, 0.95, 2.35)); window(P, F); shutters(S)
    elif kind == 'wingr':
        patch(P, (-0.6, 0.6, 0.95, 2.35)); window(P, F); grille(F)
    elif kind == 'wide':                                                  # grande baie (salon), trois vantaux
        patch(P, (-1.0, 1.0, 0.9, 2.35)); window(P, F, -1.0, 1.0, 0.9, 2.35, False)
        for x in (-0.33, 0.33): F.box(x - 0.025, x + 0.025, -0.06, -0.02, 0.9, 2.35, ALU)
    elif kind in ('balc', 'balci'):
        patch(P, (-0.65, 0.65, 0.14, 2.35)); window(P, F, -0.65, 0.65, 0.14, 2.35)
        balcony(P, F, kind == 'balci')
    elif kind == 'shop':
        patch(P, (-1.3, 1.3, 0.0, 2.6))
        F.box(-1.3, 1.3, -0.03, -0.005, 0.0, 2.6, DARK)                  # boutique ouverte : l'intérieur sombre
        for k in range(12): F.box(-1.3, 1.3, -0.05, -0.02, 2.0 + k * 0.05, 2.025 + k * 0.05, STEEL)   # rideau métallique à moitié levé
        F.box(-1.32, 1.32, -0.1, -0.03, 2.55, 2.62, STEEL)
        # comptoir, étagères et marchandises colorées
        F.box(-1.1, 1.1, -0.45, -0.03, 0.0, 0.9, (0.35, 0.25, 0.18)); F.box(-1.15, 1.15, -0.5, -0.03, 0.9, 0.95, (0.45, 0.33, 0.24))
        cols = [(0.8, 0.2, 0.15), (0.95, 0.75, 0.2), (0.2, 0.45, 0.75), (0.25, 0.6, 0.3), (0.95, 0.95, 0.9)]
        for k in range(10): F.box(-1.0 + k * 0.2, -0.87 + k * 0.2, -0.42, -0.25, 0.95, 1.15 + (k % 3) * 0.08, cols[k % 5])
        for z in (1.4, 1.8): F.box(-1.25, 1.25, -0.2, -0.03, z, z + 0.03, (0.4, 0.3, 0.2))
        # auvent en toile tendue sur armature
        n = 8
        for k in range(n):
            S.box(-1.45 + k * 2.9 / n, -1.45 + (k + 1) * 2.9 / n, -T - 1.2, -T, 2.62, 2.66, (1, 1, 1) if k % 2 else (0.78, 0.78, 0.78))
        bm = S.bm
        S.box(-1.45, 1.45, -T - 1.25, -T - 1.18, 2.35, 2.62, (1, 1, 1))
        for s in (-1, 1): F.box(s * 1.42 - 0.015, s * 1.42 + 0.015, -T - 1.2, -T, 2.6, 2.63, IRON)
    elif kind == 'door':
        patch(P, (-0.6, 0.6, 0.0, 2.25))
        S.box(-0.6, 0.6, -0.04, -0.01, 0.0, 2.25)                         # porte métallique peinte, à panneaux
        for (a, b, c, d) in [(-0.5, -0.05, 0.15, 1.0), (0.05, 0.5, 0.15, 1.0), (-0.5, -0.05, 1.15, 2.1), (0.05, 0.5, 1.15, 2.1)]:
            S.box(a, b, -0.06, -0.035, c, d, (0.85, 0.85, 0.85))
        F.box(0.38, 0.45, -0.09, -0.04, 1.0, 1.1, (0.75, 0.62, 0.3))
        P.box(-0.75, 0.75, -T - 0.08, -T + 0.01, 2.25, 2.4)               # linteau
        P.box(-0.9, 0.9, -T - 0.45, -T, -0.15, 0.0, (0.7, 0.68, 0.64)); P.box(-0.8, 0.8, -T - 0.25, -T, 0.0, 0.15, (0.7, 0.68, 0.64))
        # petit auvent béton au-dessus de la porte
        P.box(-0.95, 0.95, -T - 0.7, -T, 2.5, 2.6)
    elif kind == 'blank':
        patch(P, (-0.001, 0.001, 2.9, 2.9001))
    elif kind == 'par':                                                   # acrotère : chaperon, claustra
        P.box(-1.5, 1.5, -T, 0, 0, 0.9); P.box(-1.5, 1.5, -T - 0.08, 0.1, 0.9, 1.0, SHADE)
        for k in range(4):
            x = -1.05 + k * 0.7
            P.box(x - 0.22, x + 0.22, -T - 0.02, -T + 0.001, 0.25, 0.7, SHADE)
            for (a, b) in [(-0.2, -0.02), (0.02, 0.2)]:
                F.box(x + a, x + b, -T - 0.021, -T - 0.019, 0.3, 0.46, (0.12, 0.11, 0.1)); F.box(x + a, x + b, -T - 0.021, -T - 0.019, 0.5, 0.66, (0.12, 0.11, 0.1))
    objs = []
    for part, suf in ((P, 'paint'), (F, 'fix'), (S, 'tint')):
        if not part.bm.verts: part.bm.free(); continue
        me = bpy.data.meshes.new(f'{name}_{suf}'); part.bm.to_mesh(me); part.bm.free()
        o = bpy.data.objects.new(f'{name}_{suf}', me); scn.collection.objects.link(o); o.data.materials.append(MAT[suf])
        objs.append(o)
    return objs

KINDS = ['win', 'winsh', 'wingr', 'wide', 'balc', 'balci', 'shop', 'door', 'blank', 'par']
allo = []
for i, k in enumerate(KINDS):
    for o in build(k, k):
        allo.append(o)
for o in allo: o.select_set(True)
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in allo)
print('tris', tris)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_vertex_color='ACTIVE' if True else 'MATERIAL')

if PREVIEW:
    # planche de contrôle : les modules côte à côte, devant un mur ocre
    for i, k in enumerate(KINDS):
        for o in allo:
            if o.name.startswith(k + '_'): o.location.x = i * 3.2 - 14
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0.01, 1.5), rotation=(math.pi / 2, 0, 0)); w = bpy.context.active_object
    w.scale = (34, 3, 1); w.data.materials.append(mat('wall', (0.85, 0.62, 0.42), 0.9))
    for o in allo:
        if o.name.endswith('_paint'): o.data.materials[0] = mat('p', (0.85, 0.62, 0.42), 0.9)
        if o.name.endswith('_tint'): o.data.materials[0] = mat('t', (0.15, 0.4, 0.3), 0.6)
        if o.name.endswith('_fix'):
            m = mat('f', (1, 1, 1), 0.4); nt = m.node_tree; a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'
            nt.links.new(a.outputs['Color'], nt.nodes['Principled BSDF'].inputs['Base Color']); o.data.materials[0] = m
    w2 = bpy.data.worlds.new('w'); scn.world = w2; w2.use_nodes = True; w2.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.7
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); scn.collection.objects.link(sun); sun.data.energy = 4
    sun.rotation_euler = (math.radians(55), 0, math.radians(-30))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cam); scn.camera = cam
    cam.location = (2, -24, 4.5); cam.rotation_euler = (Vector((2, 0, 1.5)) - cam.location).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = 35
    scn.render.engine = 'CYCLES'; scn.cycles.samples = 32; scn.render.resolution_x, scn.render.resolution_y = 1600, 500; scn.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
