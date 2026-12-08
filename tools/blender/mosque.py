# Mosquée de la Divinité (Ouakam, 1997), modélisée d'après les photos de Wikimedia Commons (catégorie « Mosquée de la Divinité (Ouakam) »).
# blender -b -P tools/blender/mosque.py -- <tex_dir> <out.glb> [preview.png]
# Deux minarets carrés jumeaux (≈ 42 m, OSM), rainures verticales, balcons à arcatures rouges, dômes ogivaux en tuiles vertes ;
# salle de prière blanche à baies cintrées sous un dôme vert ; esplanade et marches. Façade des minarets vers -Y (Blender) = la mer.
import bpy, bmesh, math, sys
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:]
TEX, OUT = argv[0], argv[1]; PREVIEW = argv[2] if len(argv) > 2 else None
bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene

def mat(name, color, rough=0.8, metal=0.0, tex=None, normal=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if tex:
        im = nt.nodes.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(f'{TEX}/{tex}'); nt.links.new(im.outputs['Color'], b.inputs['Base Color'])
    if normal:
        im = nt.nodes.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(f'{TEX}/{normal}'); im.image.colorspace_settings.name = 'Non-Color'
        nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = 0.5
        nt.links.new(im.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    return m
M = {
    'white': mat('mq_white', (0.95, 0.95, 0.93), 0.85, tex='stucco.webp', normal='stucco_n.webp'),
    'trim': mat('mq_trim', (0.62, 0.64, 0.66), 0.7),
    'slot': mat('mq_slot', (0.08, 0.09, 0.1), 0.3),
    'green': mat('mq_green_tiles', (0.42, 0.56, 0.44), 0.45, 0.1),
    'red': mat('mq_red', (0.66, 0.1, 0.08), 0.6),
    'gold': mat('mq_gold', (0.85, 0.68, 0.3), 0.3, 1.0),
    'glass': mat('mq_glass', (0.12, 0.2, 0.24), 0.15),
    'pave': mat('mq_pave', (0.8, 0.78, 0.74), 0.9),
}
parts = []
def add(bm, name, m, bevel=0.0, smooth=False):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); scn.collection.objects.link(o); o.data.materials.append(m)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    if bevel:
        md = o.modifiers.new('b', 'BEVEL'); md.width = bevel; md.segments = 1; md.limit_method = 'ANGLE'; md.harden_normals = True
    parts.append(o); return o
def box(sx, sy, sz, x, y, z, m, bevel=0.0):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: v.co = Vector((v.co.x * sx + x, v.co.y * sy + y, (v.co.z + 0.5) * sz + z))
    return add(bm, 'b', m, bevel)
def cyl(r, h, x, y, z, m, seg=32, r2=None, smooth=True):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(x, y, z + h / 2)); return add(bm, 'c', m, 0, smooth)
def ogive(r, h, x, y, z, m, seg=24, rings=10):
    """Dôme ogival (en bulbe pointu) : profil de révolution."""
    bm = bmesh.new(); prof = []
    for k in range(rings + 1):
        t = k / rings
        rad = r * (1.08 * math.sin(math.pi * (0.5 + 0.5 * t)) ** 0.7 if t > 0 else 1) * (1 + 0.12 * math.sin(math.pi * t)); zz = h * t
        prof.append((rad * (1 - t ** 3), zz))
    rings_v = []
    for (rad, zz) in prof:
        rings_v.append([bm.verts.new((x + math.cos(a) * rad, y + math.sin(a) * rad, z + zz)) for a in [i / seg * 2 * math.pi for i in range(seg)]])
    for a, b in zip(rings_v, rings_v[1:]):
        for i in range(seg): bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
    bm.faces.new(list(reversed(rings_v[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return add(bm, 'o', m, 0, True)
def arch_window(x, y, z, w, h, facing, m=None):
    """Baie cintrée vue de face (normale ±y ou ±x) : vitrage sombre, arc, encadrement gris."""
    m = m or M['glass']; ax = facing in ('+x', '-x'); s = 1 if facing[0] == '+' else -1
    def B(sx, sy, sz, px, py, pz, mm):
        if ax: box(sy, sx, sz, px if False else x + s * py, y + (px - x), pz, mm, 0.01)
        else: box(sx, sy, sz, px, y + s * py, pz, mm, 0.01)
    B(w, 0.04, h - w / 2, x, 0.02, z, m)
    for k in range(6):                                                   # arc en marches (lisible de loin)
        a0 = k / 6 * math.pi; ww = w * math.cos(a0 / 2 + 0.0) if False else w * math.sin(math.pi / 2 + (k / 6) * math.pi / 2 * 0)
    n = 8
    for k in range(n):
        t = (k + 0.5) / n; wx = w * math.sqrt(max(0, 1 - (2 * t - 1) ** 2)) * 0.5
        B(2 * wx, 0.04, w / 2 / n + 0.01, x, 0.02, z + h - w / 2 + (k / n) * w / 2, m)
    B(0.12, 0.1, h, x - w / 2 - 0.06, 0.05, z, M['trim']); B(0.12, 0.1, h, x + w / 2 + 0.06, 0.05, z, M['trim'])
    B(w + 0.4, 0.16, 0.12, x, 0.08, z - 0.12, M['trim'])

# esplanade et marches (face mer, -Y)
box(70, 60, 0.6, 0, 4, -0.6, M['pave'], 0.02)
for k in range(5): box(30, 0.9, 0.25, 0, -26.45 - k * 0.9, -0.85 - k * 0.25, M['pave'], 0.0)
# salle de prière : bloc blanc, corniche grise, acrotère, baies cintrées sur deux niveaux
HX, HY, HH = 40, 32, 11
box(HX, HY, HH, 0, 6, 0, M['white'], 0.05)
box(HX + 0.6, HY + 0.6, 0.35, 0, 6, HH - 0.2, M['trim'], 0.03); box(HX + 0.2, HY + 0.2, 1.1, 0, 6, HH + 0.15, M['white'], 0.03)
for lvl, (zz, hh) in enumerate([(1.2, 3.4), (6.0, 3.2)]):
    for i in range(9):
        x = -16 + i * 4
        arch_window(x, 6 - HY / 2, zz, 1.5, hh, '-y'); arch_window(x, 6 + HY / 2, zz, 1.5, hh, '+y')
    for j in range(7):
        yv = 6 - 12 + j * 4
        arch_window(-HX / 2, yv, zz, 1.5, hh, '-x'); arch_window(HX / 2, yv, zz, 1.5, hh, '+x')
# porche d'entrée à trois arcs entre les minarets
box(14, 4, 7.5, 0, 6 - HY / 2 - 2, 0, M['white'], 0.04); box(14.4, 4.4, 0.35, 0, 6 - HY / 2 - 2, 7.4, M['trim'], 0.02)
for x in (-4.2, 0, 4.2): arch_window(x, 6 - HY / 2 - 4, 0, 2.8, 6.2, '-y', M['slot'])
# dôme central vert sur tambour
cyl(7.2, 3.0, 0, 8, HH + 1.2, M['white'], 48)
for k in range(16):
    a = k / 16 * 2 * math.pi; box(0.5, 0.25, 1.6, 7.25 * math.cos(a), 8 + 7.25 * math.sin(a), HH + 1.8, M['slot'], 0.005)
cyl(7.5, 0.35, 0, 8, HH + 4.2, M['trim'], 48)
ogive(7.2, 8.5, 0, 8, HH + 4.5, M['green'], 36)
cyl(0.25, 2.2, 0, 8, HH + 13, M['gold'], 12); bpy.ops.mesh.primitive_uv_sphere_add(radius=0.5, location=(0, 8, HH + 13.6)); o = bpy.context.active_object; o.data.materials.append(M['gold']); parts.append(o)
# petits dômes aux angles
for (x, y) in [(-15, 15), (15, 15), (-15, -5), (15, -5)]:
    cyl(2.4, 1.6, x, 6 + (y - 6) * 0.9, HH + 1.2, M['white'], 24); ogive(2.4, 3.2, x, 6 + (y - 6) * 0.9, HH + 2.8, M['green'], 24)
# les deux minarets jumeaux
MH = 34.0
for sx in (-1, 1):
    mx, my = sx * 4.2, 6 - HY / 2 - 4.5
    box(5.2, 5.2, MH, mx, my, 0, M['white'], 0.06)
    for (ox, oy, fw) in [(0, -2.61, '-y'), (0, 2.61, '+y'), (-2.61, 0, '-x'), (2.61, 0, '+x')]:
        # rainures verticales sombres (deux par face) et bandeaux
        for d in (-0.9, 0.9):
            if fw[1] == 'y': box(0.45, 0.06, MH - 10, mx + d, my + ox + oy, 5, M['slot'], 0.0)
            else: box(0.06, 0.45, MH - 10, mx + ox, my + d, 5, M['slot'], 0.0)
    for zz in (4.0, MH - 4.5): box(5.5, 5.5, 0.4, mx, my, zz, M['trim'], 0.02)
    # balcon à arcatures rouges
    box(6.6, 6.6, 0.45, mx, my, MH, M['trim'], 0.03)
    box(6.4, 6.4, 1.6, mx, my, MH + 0.45, M['white'], 0.03)
    for k in range(4):
        for (dx, dy) in [((k - 1.5) * 1.5, -3.21), ((k - 1.5) * 1.5, 3.21), (-3.21, (k - 1.5) * 1.5), (3.21, (k - 1.5) * 1.5)]:
            box(0.9 if abs(dy) > 3 else 0.06, 0.06 if abs(dy) > 3 else 0.9, 0.9, mx + dx, my + dy, MH + 0.7, M['red'], 0.0)
    # tambour cylindrique, second balcon, dôme ogival vert, flèche dorée
    cyl(2.4, 4.0, mx, my, MH + 2.05, M['white'], 32)
    for k in range(8):
        a = k / 8 * 2 * math.pi; box(0.35, 0.3, 1.6, mx + 2.42 * math.cos(a), my + 2.42 * math.sin(a), MH + 3.0, M['slot'], 0.0)
    cyl(2.9, 0.3, mx, my, MH + 6.05, M['trim'], 32)
    for k in range(16):
        a = k / 16 * 2 * math.pi; box(0.35, 0.35, 0.45, mx + 2.75 * math.cos(a), my + 2.75 * math.sin(a), MH + 6.35, M['red'], 0.0)
    ogive(2.5, 5.4, mx, my, MH + 6.35, M['green'], 32)
    cyl(0.12, 1.6, mx, my, MH + 11.6, M['gold'], 10)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.3, location=(mx, my, MH + 12.2)); o = bpy.context.active_object; o.data.materials.append(M['gold']); parts.append(o)
# mur d'enceinte bas
for (x0, y0, x1, y1) in [(-33, -24, 33, -24), (-33, 33, 33, 33), (-33, -24, -33, 33), (33, -24, 33, 33)]:
    L = math.hypot(x1 - x0, y1 - y0); bx = box(L if y0 == y1 else 0.4, 0.4 if y0 == y1 else L, 1.4, (x0 + x1) / 2, (y0 + y1) / 2, 0, M['white'], 0.02)

# assemblage : UV « boîte » (1 répétition / 3 m), un seul objet
for o in parts:
    bpy.context.view_layer.objects.active = o
    for md in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=md.name)
    me = o.data
    if not me.uv_layers: me.uv_layers.new()
    uv = me.uv_layers.active.data
    for p in me.polygons:
        n = p.normal
        for li in p.loop_indices:
            co = o.matrix_world @ me.vertices[me.loops[li].vertex_index].co
            u, v = (co.x, co.y) if abs(n.z) > 0.7 else ((co.y, co.z) if abs(n.x) > abs(n.y) else (co.x, co.z))
            uv[li].uv = (u / 3, v / 3)
bpy.ops.object.select_all(action='DESELECT')
for o in parts: o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]; bpy.ops.object.join()
mq = bpy.context.active_object; mq.name = 'mosquee_divinite'
print('tris', sum(len(p.vertices) - 2 for p in mq.data.polygons))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_image_format='WEBP')
if PREVIEW:
    w = bpy.data.worlds.new('w'); scn.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.65, 0.8, 1)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); scn.collection.objects.link(sun); sun.data.energy = 4; sun.data.color = (1, 0.88, 0.75)
    sun.rotation_euler = (math.radians(55), 0, math.radians(-140))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cam); scn.camera = cam
    cam.location = (-55, -85, 22); cam.rotation_euler = (Vector((0, 0, 16)) - cam.location).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = 38
    scn.render.engine = 'CYCLES'; scn.cycles.samples = 40; scn.render.resolution_x, scn.render.resolution_y = 1100, 1100; scn.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
