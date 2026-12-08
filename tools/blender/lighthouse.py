# Le phare des Mamelles, modélisé d'après les photos de Wikimedia Commons (catégorie « Phare des Mamelles »).
# blender -b -P tools/blender/lighthouse.py -- <tex_dir> <out.glb> [preview.png]
# Unités : mètres. Blender : X est, Y nord, Z haut (l'export glTF donne x est, y haut, z sud, comme la scène).
# Origine : pied de la tour, au sommet de la colline. Les cotes sont estimées sur les photos (tour d'environ 16 m au-dessus du sol, Wikipedia).
import bpy, bmesh, math, sys
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:]
TEX, OUT = argv[0], argv[1]
PREVIEW = argv[2] if len(argv) > 2 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene

# ---------- matériaux ----------
def mat(name, color, rough=0.8, metal=0.0, tex=None, normal=None, emis=None, scale=1.0, alpha=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if tex:
        im = nt.nodes.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(f'{TEX}/{tex}')
        mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs['Factor'].default_value = 1
        nt.links.new(im.outputs['Color'], mix.inputs['A']); mix.inputs['B'].default_value = (*color, 1)
        nt.links.new(mix.outputs['Result'], b.inputs['Base Color'])
    if normal:
        im = nt.nodes.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(f'{TEX}/{normal}'); im.image.colorspace_settings.name = 'Non-Color'
        nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = 0.6
        nt.links.new(im.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    if emis:
        b.inputs['Emission Color'].default_value = (*emis, 1); b.inputs['Emission Strength'].default_value = 1.0
    if alpha is not None:
        b.inputs['Alpha'].default_value = alpha; m.blend_method = 'BLEND' if hasattr(m, 'blend_method') else None
    return m

M = {
    'plaster': mat('lh_plaster', (0.93, 0.92, 0.89), 0.92, tex='stucco.webp', normal='stucco_n.webp'),
    'plaster2': mat('lh_plaster_shade', (0.84, 0.83, 0.8), 0.92, tex='stucco.webp', normal='stucco_n.webp'),
    'stone': mat('lh_stone', (0.62, 0.55, 0.46), 0.95, tex='wall.webp', normal='wall_n.webp'),
    'iron': mat('lh_iron', (0.05, 0.06, 0.06), 0.5, 0.7),
    'dome': mat('lh_dome', (0.16, 0.2, 0.18), 0.45, 0.8),
    'brass': mat('lh_brass', (0.6, 0.45, 0.2), 0.35, 1.0),
    'lamp': mat('lh_lamp_glass', (0.55, 0.42, 0.2), 0.08, 0.0, emis=(1.0, 0.72, 0.35)),
    'win': mat('lh_window', (0.04, 0.05, 0.06), 0.15, 0.2),
    'door': mat('lh_door', (0.22, 0.14, 0.09), 0.7),
    'steel': mat('lh_steel', (0.55, 0.56, 0.58), 0.4, 0.9),
    'radome': mat('lh_radome', (0.92, 0.92, 0.9), 0.5),
    'sign': mat('lh_sign', (0.03, 0.03, 0.03), 0.6),
    'signtxt': mat('lh_sign_text', (0.95, 0.95, 0.95), 0.6),
    'leaf': mat('lh_leaf', (0.13, 0.2, 0.08), 0.9),
}

parts = []   # (bmesh-built objects)
def obj_from_bm(bm, name, m, bevel=0.0, smooth=False):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); scn.collection.objects.link(o); o.data.materials.append(m)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    if bevel > 0:
        md = o.modifiers.new('bev', 'BEVEL'); md.width = bevel; md.segments = 2; md.limit_method = 'ANGLE'; md.angle_limit = math.radians(40)
        md.harden_normals = True
    parts.append(o); return o

def box(name, sx, sy, sz, x, y, z, m, bevel=0.03, rot=0.0, taper=0.0):
    """Boîte posée sur z (base). taper : retrait du haut, pour les murs en talus."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co.x *= sx; v.co.y *= sy; v.co.z = (v.co.z + 0.5) * sz
        if taper and v.co.z > 0.01: v.co.x -= math.copysign(taper, v.co.x) if abs(v.co.x) > 0.01 else 0; v.co.y -= math.copysign(taper, v.co.y) if abs(v.co.y) > 0.01 else 0
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(rot, 3, 'Z'))
    bmesh.ops.translate(bm, verts=bm.verts, vec=(x, y, z))
    return obj_from_bm(bm, name, m, bevel)

def cyl(name, r, h, x, y, z, m, seg=32, r2=None, bevel=0.0, smooth=True, cap=True):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=cap, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(x, y, z + h / 2))
    return obj_from_bm(bm, name, m, bevel, smooth)

def bar(name, a, b, r, m, seg=6):
    a, b = Vector(a), Vector(b); d = b - a
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=d.length)
    rot = d.to_track_quat('Z', 'Y').to_matrix()
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=rot)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(a + b) / 2)
    return obj_from_bm(bm, name, m, 0, True)

def sphere(name, r, x, y, z, m, sz=1.0, half=False, seg=32):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=r)
    if half:
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -1e-4], context='VERTS')
    for v in bm.verts: v.co.z *= sz
    bmesh.ops.translate(bm, verts=bm.verts, vec=(x, y, z))
    return obj_from_bm(bm, name, m, 0, True)

def ring(name, R, r, x, y, z, m, seg=48):
    bm = bmesh.new()
    me = bpy.data.meshes.new('tmp')
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=seg, minor_segments=6, location=(x, y, z))
    o = bpy.context.active_object; o.name = name; o.data.materials.append(m)
    for p in o.data.polygons: p.use_smooth = True
    parts.append(o); return o

def railing(name, pts, h=1.0, step=0.14, closed=False):
    """Garde-corps : barreaux fins, lisse basse et main courante, le long d'une polyligne."""
    P = [Vector(p) for p in pts] + ([Vector(pts[0])] if closed else [])
    for i in range(len(P) - 1):
        a, b = P[i], P[i + 1]; L = (b - a).length; n = max(1, int(L / step))
        for k in range(n + (0 if (closed or i < len(P) - 2) else 1)):
            p = a + (b - a) * (k / n); bar(f'{name}_b', p, p + Vector((0, 0, h)), 0.011, M['iron'], 4)
        bar(f'{name}_t', a + Vector((0, 0, h)), b + Vector((0, 0, h)), 0.025, M['iron'])
        bar(f'{name}_m', a + Vector((0, 0, 0.1)), b + Vector((0, 0, 0.1)), 0.018, M['iron'])

def window(name, x, y, z, w, h, facing, depth=0.18):
    """Fenêtre en retrait dans un mur orienté selon facing (+x, -x, +y, -y) : tableau, vitrage sombre, appui, petits bois."""
    nx, ny = {'+x': (1, 0), '-x': (-1, 0), '+y': (0, 1), '-y': (0, -1)}[facing]
    rot = math.atan2(ny, nx) - math.pi / 2
    tx, ty = -ny, nx
    # vitrage, enfoncé
    box(f'{name}_g', w, 0.04, h, x + nx * 0.015, y + ny * 0.015, z, M['win'], 0, rot)
    # tableau : quatre joues qui donnent l'épaisseur du mur autour de la vitre
    for s in (-1, 1): box(f'{name}_rv', 0.06, depth, h, x + tx * s * (w / 2 + 0.03) + nx * depth / 2, y + ty * s * (w / 2 + 0.03) + ny * depth / 2, z, M['plaster2'], 0, rot)
    box(f'{name}_rh', w + 0.12, depth, 0.06, x + nx * depth / 2, y + ny * depth / 2, z + h - 0.06, M['plaster2'], 0, rot)
    # encadrement (chambranle) en saillie
    for s in (-1, 1): box(f'{name}_j', 0.12, 0.08, h + 0.12, x + tx * s * (w / 2 + 0.06) + nx * (depth + 0.03), y + ty * s * (w / 2 + 0.06) + ny * (depth + 0.03), z - 0.06, M['plaster'], 0.015, rot)
    box(f'{name}_l', w + 0.36, 0.1, 0.14, x + nx * (depth + 0.04), y + ny * (depth + 0.04), z + h, M['plaster'], 0.015, rot)
    box(f'{name}_s', w + 0.3, 0.22, 0.07, x + nx * (depth + 0.09), y + ny * (depth + 0.09), z - 0.08, M['plaster2'], 0.01, rot)
    box(f'{name}_mu', 0.035, 0.03, h, x + nx * 0.04, y + ny * 0.04, z, M['iron'], 0, rot)
    box(f'{name}_tr', w, 0.03, 0.035, x + nx * 0.04, y + ny * 0.04, z + h * 0.62, M['iron'], 0, rot)

# ---------- 1. Terrasses en talus qui descendent la colline (photos : murs blancs inclinés en gradins) ----------
box('base_A', 34, 20, 3.2, -4, 0, -3.2, M['plaster2'], 0.05, taper=0.6)          # socle supérieur
box('base_B', 46, 9, 2.8, -6, -13, -6.0, M['plaster2'], 0.05, taper=0.6)          # gradin sud
box('base_C', 20, 26, 2.6, -24, -4, -5.8, M['plaster2'], 0.05, taper=0.6)         # gradin ouest
box('cope_A', 34.3, 20.3, 0.18, -4, 0, 0, M['plaster'], 0.03)
# rampe d'accès en lacet (vue sur la photo aérienne : un chemin bordé de murets blancs)
for i, (x0, x1, y, z) in enumerate([(-2, 22, -19.5, -6.8), (22, 2, -23.5, -9.6)]):
    L = abs(x1 - x0); box(f'ramp{i}', L, 3.2, 0.4, (x0 + x1) / 2, y, z, M['stone'], 0.03)
    box(f'rampw{i}', L, 0.3, 0.9, (x0 + x1) / 2, y - 1.75, z + 0.4, M['plaster'], 0.03)

# ---------- 2. Logements des gardiens : long bâtiment blanc à toit-terrasse, fenêtres en retrait ----------
BX, BY, BW, BD, BH = -9, -1, 22, 8.5, 4.4
box('house', BW, BD, BH, BX, BY, 0, M['plaster'], 0.04)
box('house_cornice', BW + 0.4, BD + 0.4, 0.22, BX, BY, BH - 0.05, M['plaster'], 0.03)
for s, f in ((1, '+y'), (-1, '-y')):
    box(f'parapet{s}', BW + 0.4, 0.22, 0.75, BX, BY + s * (BD / 2 + 0.09), BH + 0.15, M['plaster'], 0.03)
    for i in range(7):
        x = BX - BW / 2 + 1.9 + i * 3.05
        if f == '-y' and i == 3: continue
        window(f'w{s}{i}', x, BY + s * BD / 2, 1.05, 1.1, 1.7, f)
for s in (-1, 1): box(f'parapetE{s}', 0.22, BD + 0.4, 0.75, BX + s * (BW / 2 + 0.09), BY, BH + 0.15, M['plaster'], 0.03)
# porte d'entrée, auvent béton, marches
box('door', 1.3, 0.1, 2.35, BX + 0.25, BY - BD / 2 - 0.02, 0, M['door'], 0.01)
box('door_frame', 1.7, 0.16, 2.6, BX + 0.25, BY - BD / 2 + 0.02, 0, M['plaster2'], 0.02)
box('canopy', 2.6, 1.3, 0.14, BX + 0.25, BY - BD / 2 - 0.6, 2.75, M['plaster'], 0.02)
for k in range(3): box(f'step{k}', 2.2 - k * 0.0, 0.32, 0.15, BX + 0.25, BY - BD / 2 - 0.95 + k * 0.3, k * 0.15 - 0.45, M['stone'], 0.01)
# cage d'escalier en toiture et réservoir
box('stair', 3, 3, 2.4, BX - 7, BY + 1.5, BH, M['plaster'], 0.03); box('stair_cap', 3.3, 3.3, 0.14, BX - 7, BY + 1.5, BH + 2.4, M['plaster'], 0.02)
window('ws', BX - 7, BY + 3, BH + 0.9, 0.7, 0.9, '+y', 0.12)
cyl('tank', 0.65, 1.6, BX - 3, BY + 2.4, BH, M['sign'], 24)
railing('roofrail', [(BX + 2, BY - BD / 2 + 0.3, BH + 0.9), (BX + BW / 2 - 0.3, BY - BD / 2 + 0.3, BH + 0.9)], 0.9)

# ---------- 3. Le phare : tour ronde, chambre de veille, galerie, lanterne, coupole ----------
TX, TY = 3.2, 1.0
cyl('tower', 2.25, 9.2, TX, TY, 0, M['plaster'], 40, r2=2.05, bevel=0.0)       # fût légèrement conique
cyl('tower_plinth', 2.55, 0.7, TX, TY, 0, M['plaster2'], 40, bevel=0.02)
for zc in (3.2, 6.4): cyl(f'tower_band{zc}', 2.24 - zc * 0.022 + 0.06, 0.16, TX, TY, zc, M['plaster2'], 40)
for k, (zc, a) in enumerate([(1.4, -90), (4.6, -60), (7.6, -95)]):          # petites fenêtres de l'escalier, tournées vers le sud
    r = 2.25 - (zc + 0.5) * 0.022; ax, ay = math.cos(math.radians(a)), math.sin(math.radians(a))
    box(f'tw{k}', 0.55, 0.3, 1.0, TX + ax * (r - 0.1), TY + ay * (r - 0.1), zc, M['win'], 0, math.radians(a) - math.pi / 2)
    box(f'twl{k}', 0.8, 0.16, 0.12, TX + ax * (r + 0.02), TY + ay * (r + 0.02), zc + 1.0, M['plaster2'], 0.01, math.radians(a) - math.pi / 2)
    box(f'tws{k}', 0.75, 0.24, 0.07, TX + ax * (r + 0.05), TY + ay * (r + 0.05), zc - 0.07, M['plaster2'], 0.01, math.radians(a) - math.pi / 2)
# corniche à consoles sous la galerie
cyl('corbel_ring', 2.25, 0.35, TX, TY, 9.2, M['plaster'], 40, r2=2.75, smooth=True)
for k in range(20):
    a = k / 20 * 2 * math.pi
    box(f'corbel{k}', 0.22, 0.5, 0.5, TX + math.cos(a) * 2.25, TY + math.sin(a) * 2.25, 8.75, M['plaster'], 0.02, a - math.pi / 2, taper=0)
cyl('gallery', 3.0, 0.22, TX, TY, 9.55, M['plaster2'], 48, bevel=0.02)
railing('gal', [(TX + math.cos(a) * 2.9, TY + math.sin(a) * 2.9, 9.77) for a in [k / 32 * 2 * math.pi for k in range(32)]], 1.05, 0.13, closed=True)
cyl('watch_room', 1.95, 1.5, TX, TY, 9.77, M['plaster'], 40)                     # chambre de veille
for k in range(4):
    a = k / 4 * 2 * math.pi + 0.4
    box(f'vent{k}', 0.32, 0.1, 0.32, TX + math.cos(a) * 1.96, TY + math.sin(a) * 1.96, 10.4, M['iron'], 0.005, a - math.pi / 2)
cyl('lantern_floor', 2.05, 0.16, TX, TY, 11.27, M['iron'], 40)
cyl('lantern_glass', 1.72, 2.3, TX, TY, 11.43, M['lamp'], 24, smooth=False, cap=False)
cyl('lens', 0.7, 1.5, TX, TY, 11.8, M['brass'], 24, r2=0.5)                       # l'optique de Fresnel derrière la vitre
for k in range(12):                                                              # montants de la lanterne
    a = k / 12 * 2 * math.pi
    bar(f'mull{k}', (TX + math.cos(a) * 1.74, TY + math.sin(a) * 1.74, 11.43), (TX + math.cos(a) * 1.74, TY + math.sin(a) * 1.74, 13.73), 0.045, M['iron'])
for zc in (11.43, 12.58, 13.73): ring(f'lring{zc}', 1.74, 0.045, TX, TY, zc, M['iron'])
railing('lantern_rail', [(TX + math.cos(a) * 2.0, TY + math.sin(a) * 2.0, 11.43) for a in [k / 24 * 2 * math.pi for k in range(24)]], 0.55, 0.3, closed=True)
cyl('roof_eave', 1.98, 0.14, TX, TY, 13.73, M['dome'], 40)
sphere('dome', 1.9, TX, TY, 13.86, M['dome'], sz=0.62, half=True, seg=40)
cyl('vent_neck', 0.22, 0.35, TX, TY, 15.0, M['dome'], 16)
sphere('vent_ball', 0.42, TX, TY, 15.6, M['dome'], seg=20)
bar('finial', (TX, TY, 15.9), (TX, TY, 17.4), 0.03, M['iron'])
bar('vane_ns', (TX, TY - 0.45, 17.0), (TX, TY + 0.45, 17.0), 0.012, M['iron'], 4)
bar('vane_ew', (TX - 0.45, TY, 17.0), (TX + 0.45, TY, 17.0), 0.012, M['iron'], 4)
box('vane_flag', 0.6, 0.02, 0.22, TX + 0.25, TY, 17.15, M['iron'], 0)
# échelle extérieure de la galerie à la lanterne
for k in range(6): bar(f'lad{k}', (TX + 2.3, TY - 0.2, 9.9 + k * 0.28), (TX + 2.3, TY + 0.2, 9.9 + k * 0.28), 0.015, M['iron'], 4)

# ---------- 4. Antennes, mât, radôme (très visibles sur toutes les photos) ----------
def mast(name, x, y, z, h, arms=()):
    bar(name, (x, y, z), (x, y, z + h), 0.05, M['steel'])
    for (zz, L, ang) in arms:
        dx, dy = math.cos(ang) * L / 2, math.sin(ang) * L / 2
        bar(f'{name}_a', (x - dx, y - dy, z + zz), (x + dx, y + dy, z + zz), 0.02, M['steel'], 4)
mast('m1', -2.5, 3.2, BH + 0.0, 11, [(8, 1.6, 0.3), (9, 1.2, 0.3), (10, 0.8, 0.3)])
mast('m2', -15, 1.8, BH, 8, [(6.5, 1.0, 1.2)])
mast('m3', 6.5, -2.8, 0, 13, [(11, 1.8, 2.0), (12, 1.0, 2.0)])
mast('m4', -12, -3.5, BH, 6.5, [])
mast('m5', 8.5, 4.5, 0, 9.5, [(9, 0.6, 0.0)])
for k in range(3):                                                               # pylône en treillis
    a = k / 3 * 2 * math.pi
    bar(f'lat{k}', (-6 + math.cos(a) * 0.5, 5.5 + math.sin(a) * 0.5, BH), (-6 + math.cos(a) * 0.15, 5.5 + math.sin(a) * 0.15, BH + 14), 0.035, M['steel'])
for k in range(10):
    z0 = BH + k * 1.4; r0 = 0.5 - k * 0.035
    for j in range(3):
        a, b = j / 3 * 2 * math.pi, (j + 1) / 3 * 2 * math.pi
        bar(f'latx{k}{j}', (-6 + math.cos(a) * r0, 5.5 + math.sin(a) * r0, z0), (-6 + math.cos(b) * (r0 - 0.035), 5.5 + math.sin(b) * (r0 - 0.035), z0 + 1.4), 0.015, M['steel'], 4)
sphere('radome', 1.25, -13.5, -2.2, BH + 2.3, M['radome'], seg=28)
for k in range(4):
    a = k / 4 * 2 * math.pi + 0.78
    bar(f'rleg{k}', (-13.5 + math.cos(a) * 0.9, -2.2 + math.sin(a) * 0.9, BH), (-13.5 + math.cos(a) * 0.5, -2.2 + math.sin(a) * 0.5, BH + 1.3), 0.03, M['steel'])

# ---------- 5. Enceinte, portail et panneau « PHARE DES MAMELLES » ----------
def wall(name, x0, y0, x1, y1, h=1.6):
    L = math.hypot(x1 - x0, y1 - y0); r = math.atan2(y1 - y0, x1 - x0)
    box(name, L, 0.35, h, (x0 + x1) / 2, (y0 + y1) / 2, 0, M['plaster'], 0.03, r)
    box(name + '_cap', L + 0.1, 0.5, 0.1, (x0 + x1) / 2, (y0 + y1) / 2, h, M['plaster2'], 0.02, r)
wall('wN', -21, 9.8, 13, 9.8); wall('wE', 13, 9.8, 13, -9.8); wall('wW', -21, 9.8, -21, -9.8)
wall('wS1', -21, -9.8, 3, -9.8); wall('wS2', 7.5, -9.8, 13, -9.8)
for x in (3.4, 7.1): box(f'gatep{x}', 0.75, 0.75, 3.3, x, -9.8, 0, M['plaster'], 0.03)
for k in range(17): bar(f'gate{k}', (3.85 + k * 0.17, -9.8, 0.05), (3.85 + k * 0.17, -9.8, 2.3), 0.016, M['iron'], 4)
bar('gate_top', (3.8, -9.8, 2.3), (6.75, -9.8, 2.3), 0.03, M['iron']); bar('gate_mid', (3.8, -9.8, 1.0), (6.75, -9.8, 1.0), 0.025, M['iron'])
box('sign', 4.3, 0.12, 0.75, 5.25, -9.85, 3.3, M['sign'], 0.01)
bpy.ops.object.text_add(location=(5.25, -9.93, 3.48), rotation=(math.pi / 2, 0, 0))
t = bpy.context.active_object; t.data.body = 'PHARE  DES  MAMELLES'; t.data.align_x = 'CENTER'; t.data.size = 0.36; t.data.extrude = 0.01
t.data.materials.append(M['signtxt']); bpy.ops.object.convert(target='MESH'); parts.append(bpy.context.active_object)
# un arbre dans la cour (sur les photos, un arbre sombre dépasse du mur à l'est)
bar('trunk', (10, 6, 0), (10.3, 6.2, 3.2), 0.18, M['door'])
for (dx, dy, dz, r) in [(0, 0, 4.3, 1.7), (0.9, 0.5, 3.8, 1.2), (-0.8, -0.3, 3.9, 1.3), (0.2, 0.2, 5.2, 1.1)]:
    sphere('crown', r, 10.3 + dx, 6.2 + dy, dz, M['leaf'], sz=0.8, seg=12)

# ---------- assemblage, export ----------
for o in parts:
    o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
for o in parts:
    bpy.context.view_layer.objects.active = o
    for md in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=md.name)
# projection UV « boîte » à 1 répétition / 3 m pour l'enduit
for o in parts:
    me = o.data
    if not me.uv_layers: me.uv_layers.new()
    uv = me.uv_layers.active.data
    for p in me.polygons:
        n = p.normal
        for li in p.loop_indices:
            co = o.matrix_world @ me.vertices[me.loops[li].vertex_index].co
            if abs(n.z) > 0.7: u, v = co.x, co.y
            elif abs(n.x) > abs(n.y): u, v = co.y, co.z
            else: u, v = co.x, co.z
            uv[li].uv = (u / 3, v / 3)
bpy.ops.object.select_all(action='DESELECT')
for o in parts: o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
lh = bpy.context.active_object; lh.name = 'phare_des_mamelles'
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.mesh.customdata_custom_splitnormals_clear() if False else None
print('tris', sum(len(p.vertices) - 2 for p in lh.data.polygons))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_image_format='WEBP', export_apply=True, export_yup=True)

if PREVIEW:
    w = bpy.data.worlds.new('w'); scn.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.62, 0.75, 1); w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.8
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); scn.collection.objects.link(sun)
    sun.data.energy = 4; sun.data.color = (1, 0.85, 0.7); sun.rotation_euler = (math.radians(60), 0, math.radians(-120))
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -6)); g = bpy.context.active_object; g.data.materials.append(mat('ground', (0.42, 0.33, 0.24), 1))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cam); scn.camera = cam
    cam.location = (30, -42, 16); cam.rotation_euler = (Vector((-3, 0, 6)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = 40
    scn.render.engine = 'CYCLES'; scn.cycles.samples = 48; scn.cycles.device = 'CPU'
    scn.render.resolution_x, scn.render.resolution_y = 1280, 800; scn.render.filepath = PREVIEW
    scn.view_settings.view_transform = 'AgX'
    bpy.ops.render.render(write_still=True)
