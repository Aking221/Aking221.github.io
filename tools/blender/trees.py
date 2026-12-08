# Arbres de Dakar, générés dans Blender : squelette de branches récursif habillé par le modificateur Skin,
# feuillage en cartes alpha (atlas peint par leaf_atlas.py) avec normales « en dôme » pour un éclairage doux.
# blender -b -P tools/blender/trees.py -- <leaf_atlas.png> <out.glb> [preview.png]
# Espèces : neem (Azadirachta indica, l'arbre des rues de Dakar), manguier, flamboyant en fleurs, bougainvillier.
import bpy, bmesh, math, sys, random
from mathutils import Vector, Matrix, Quaternion

argv = sys.argv[sys.argv.index('--') + 1:]
ATLAS, OUT = argv[0], argv[1]; PREVIEW = argv[2] if len(argv) > 2 else None
bpy.ops.wm.read_factory_settings(use_empty=True)
scn = bpy.context.scene

bark = bpy.data.materials.new('tree_bark'); bark.use_nodes = True
bb = bark.node_tree.nodes['Principled BSDF']; bb.inputs['Base Color'].default_value = (0.21, 0.16, 0.12, 1); bb.inputs['Roughness'].default_value = 0.95
leafm = bpy.data.materials.new('tree_leaf'); leafm.use_nodes = True
nt = leafm.node_tree; lb = nt.nodes['Principled BSDF']
im = nt.nodes.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(ATLAS)
nt.links.new(im.outputs['Color'], lb.inputs['Base Color']); nt.links.new(im.outputs['Alpha'], lb.inputs['Alpha'])
lb.inputs['Roughness'].default_value = 0.8
try: leafm.surface_render_method = 'DITHERED'
except Exception: pass
leafm.use_backface_culling = False

SPECIES = {
    #        tronc  rayon  prof  enfants  écart  montée  long.fac  carte  cartes  tuile           hauteur
    'neem':  dict(trunk=3.2, r=0.24, depth=4, kids=3, spread=38, up=0.55, lf=0.72, card=1.7, per=6, tile=(0.0, 0.5), flat=0.3),
    'mango': dict(trunk=2.0, r=0.32, depth=4, kids=3, spread=52, up=0.35, lf=0.74, card=2.3, per=8, tile=(0.5, 0.5), flat=0.15),
    'flamb': dict(trunk=2.8, r=0.3, depth=4, kids=3, spread=66, up=0.16, lf=0.78, card=1.7, per=8, tile=(0.0, 0.0), flat=0.4),
    'shrub': dict(trunk=0.3, r=0.06, depth=2, kids=3, spread=45, up=0.6, lf=0.8, card=1.1, per=7, tile=(0.0, 0.5), flat=0.25),
    'bougain': dict(trunk=0.4, r=0.08, depth=3, kids=3, spread=35, up=0.7, lf=0.75, card=1.25, per=6, tile=(0.5, 0.0), flat=0.2),
}

def make_tree(name, sp, seed):
    P = SPECIES[sp]; rnd = random.Random(seed)
    verts, edges, radii, tips = [Vector((0, 0, 0))], [], [P['r'] * 1.25], []
    def grow(i0, d, L, r, depth):
        a = i0; p = verts[i0]
        for s in range(3):                                   # un segment en trois, légèrement courbé
            d = (d + Vector((rnd.uniform(-0.12, 0.12), rnd.uniform(-0.12, 0.12), rnd.uniform(-0.04, 0.06)))).normalized()
            p = p + d * (L / 3); verts.append(p); radii.append(r * (1 - 0.18 * (s + 1) / 3)); edges.append((a, len(verts) - 1)); a = len(verts) - 1
        if depth == 0: tips.append((p, d)); return
        n = P['kids'] if depth < P['depth'] else max(2, P['kids'] - 1 + rnd.randint(0, 1))
        base_az = rnd.uniform(0, 6.28)
        for k in range(n):
            az = base_az + k / n * 6.28 + rnd.uniform(-0.4, 0.4)
            sp_ = math.radians(P['spread'] * rnd.uniform(0.75, 1.2))
            side = Vector((math.cos(az), math.sin(az), 0))
            nd = (d * math.cos(sp_) + side * math.sin(sp_)); nd.z += P['up'] * 0.5; nd.normalize()
            grow(a, nd, L * P['lf'] * rnd.uniform(0.85, 1.1), r * 0.62, depth - 1)
        if depth <= 2: tips.append((p, d))
    if sp in ('bougain', 'shrub'):
        for k in range(5):
            az = k / 5 * 6.28 + rnd.uniform(0, 1); d = Vector((math.cos(az) * 0.4, math.sin(az) * 0.4, 1)).normalized()
            grow(0, d, 1.2 * rnd.uniform(0.8, 1.2), P['r'], P['depth'])
    else:
        grow(0, Vector((rnd.uniform(-0.05, 0.05), rnd.uniform(-0.05, 0.05), 1)).normalized(), P['trunk'], P['r'], P['depth'])
    # bois : squelette + Skin + Subdivision
    me = bpy.data.meshes.new(name + '_wood'); me.from_pydata([tuple(v) for v in verts], edges, [])
    o = bpy.data.objects.new(name + '_wood', me); scn.collection.objects.link(o)
    sk = o.modifiers.new('skin', 'SKIN'); sk.use_smooth_shade = True
    for i, sv in enumerate(me.skin_vertices[0].data): sv.radius = (max(radii[i], 0.02),) * 2
    me.skin_vertices[0].data[0].use_root = True
    sd = o.modifiers.new('sub', 'SUBSURF'); sd.levels = 1; sd.render_levels = 1
    bpy.context.view_layer.objects.active = o
    for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
    nt_ = sum(len(p.vertices) - 2 for p in o.data.polygons); target = 1100 if sp not in ('bougain', 'shrub') else (700 if sp == 'bougain' else 300)
    if nt_ > target:
        dm = o.modifiers.new('dec', 'DECIMATE'); dm.ratio = target / nt_; bpy.ops.object.modifier_apply(modifier='dec')
    for p in o.data.polygons: p.use_smooth = True
    o.data.materials.append(bark)
    # feuillage : cartes autour des extrémités
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new('UVMap'); cards = []
    for (p, d) in tips:
        for k in range(P['per']):
            c = p + Vector((rnd.gauss(0, 0.5), rnd.gauss(0, 0.5), rnd.gauss(0.15, 0.35))) * P['card'] * 0.8
            s = P['card'] * rnd.uniform(0.75, 1.25)
            nrm = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1)))
            nrm = nrm.lerp(Vector((0, 0, 1)), P['flat']).normalized()
            t1 = nrm.orthogonal().normalized(); t1.rotate(Quaternion(nrm, rnd.uniform(0, 6.28))); t2 = nrm.cross(t1)
            vs = [bm.verts.new(c + (t1 * a + t2 * b) * s / 2) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            f = bm.faces.new(vs); u0, v0 = P['tile']
            for l, (a, b) in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): l[uvl].uv = (u0 + 0.02 + a * 0.46, v0 + 0.02 + b * 0.46)
            cards.append(f)
    lm = bpy.data.meshes.new(name + '_leaf'); bm.to_mesh(lm); bm.free()
    lo = bpy.data.objects.new(name + '_leaf', lm); scn.collection.objects.link(lo); lo.data.materials.append(leafm)
    # normales en dôme : depuis le centre du houppier, mêlées à la verticale
    cen = sum((v.co for v in lm.vertices), Vector()) / max(1, len(lm.vertices)); cen.z -= 0.6
    ext = max((v.co - cen).length for v in lm.vertices) or 1
    nl = [((v.co - cen) / ext * 1.0 + Vector((0, 0, 0.5))).normalized() for v in lm.vertices]
    lm.normals_split_custom_set_from_vertices(nl)
    return o, lo

objs = []
for sp in SPECIES:
    for k in range(2):
        objs += make_tree(f'{sp}{k}', sp, hash((sp, k)) & 0xffff)
print('tris', {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objs})
bpy.ops.object.select_all(action='DESELECT')
for o in objs: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_image_format='WEBP')

if PREVIEW:
    for i, o in enumerate(objs): o.location.x = (i // 2) * 11 - 38
    w = bpy.data.worlds.new('w'); scn.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.6, 0.7, 0.85, 1)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); scn.collection.objects.link(sun); sun.data.energy = 4; sun.rotation_euler = (math.radians(50), 0, math.radians(30))
    bpy.ops.mesh.primitive_plane_add(size=200); g = bpy.context.active_object
    gm = bpy.data.materials.new('g'); gm.use_nodes = True; gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.5, 0.42, 0.32, 1); g.data.materials.append(gm)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scn.collection.objects.link(cam); scn.camera = cam
    cam.location = (0, -55, 9); cam.rotation_euler = (Vector((0, 0, 4)) - cam.location).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = 32
    scn.render.engine = 'CYCLES'; scn.cycles.samples = 32; scn.render.resolution_x, scn.render.resolution_y = 1600, 600; scn.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
