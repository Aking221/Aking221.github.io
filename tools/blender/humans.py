# Passants : personnages « Universal Base Characters » et animations « Universal Animation Library » de Quaternius (CC0).
# Le corps est allégé (Decimate), habillé par zones (haut, bas, chaussures, cheveux/foulard) et les animations sont
# précalculées dans des textures (une ligne par image, une colonne par sommet) pour animer des centaines d'instances.
# blender -b -P tools/blender/humans.py -- <chars_dir> <hair_dir> <anim.glb> <out_dir>
import bpy, bmesh, math, sys, os, struct
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
CH, HAIR, ANIM, OUT = argv
os.makedirs(OUT, exist_ok=True)
ANIMS = ['Walk_Loop', 'Jog_Fwd_Loop', 'Idle_Talking_Loop', 'Sitting_Idle_Loop']
F = 24                       # images par cycle
TARGET = 1900                # triangles visés

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def build(name, gltf, hair):
    clear()
    bpy.ops.import_scene.gltf(filepath=ANIM)
    actions = {a.name: a for a in bpy.data.actions}
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    bpy.ops.import_scene.gltf(filepath=f'{CH}/{gltf}')
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    body = max((o for o in bpy.data.objects if o.type == 'MESH' and o.data.uv_layers), key=lambda o: len(o.data.vertices))
    for o in list(bpy.data.objects):
        if o.type == 'MESH' and o is not body: bpy.data.objects.remove(o, do_unlink=True)
    # cheveux (rigged sur l'os de la tête) : on les fusionne au corps
    nb = len(body.data.vertices)
    if hair:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=f'{HAIR}/{hair}')
        new = [o for o in bpy.data.objects if o not in before]
        hm = [o for o in new if o.type == 'MESH']
        for h in hm:
            mw = h.matrix_world.copy(); h.parent = None; h.matrix_world = mw
            for md in list(h.modifiers): h.modifiers.remove(md)
            if 'Head' not in h.vertex_groups:
                vg = h.vertex_groups.new(name='Head'); vg.add(list(range(len(h.data.vertices))), 1.0, 'REPLACE')
        for o in new:
            if o.type != 'MESH': bpy.data.objects.remove(o, do_unlink=True)
        bpy.ops.object.select_all(action='DESELECT')
        for h in hm: h.select_set(True)
        body.select_set(True); bpy.context.view_layer.objects.active = body
        if hm: bpy.ops.object.join()
    # zones d'habillage, calculées en pose de repos (en mètres, Z haut)
    me = body.data
    H = max(v.co.z for v in body.data.vertices) if True else 1.8
    zone = []
    for i, v in enumerate(me.vertices):
        p = body.matrix_world @ v.co; ax = abs(p.x); z = p.z / H * 1.8
        if i >= nb: zone.append(4)                       # cheveux
        elif z < 0.1: zone.append(3)                     # chaussures
        elif z < 0.98 and ax < 0.3: zone.append(2)       # pantalon / pagne
        elif z < 1.5 and (ax < 0.24 or (z > 1.3 and ax < 0.5)): zone.append(1)   # haut, manches courtes
        else: zone.append(0)                             # peau
    za = me.attributes.new('zone', 'FLOAT', 'POINT')
    for i, zz in enumerate(zone): za.data[i].value = zz
    # allègement : Decimate en premier, avant l'armature
    bpy.context.view_layer.objects.active = body
    tri = sum(len(p.vertices) - 2 for p in me.polygons)
    dm = body.modifiers.new('dec', 'DECIMATE'); dm.ratio = min(1, TARGET / tri)
    while body.modifiers[0].name != 'dec': bpy.ops.object.modifier_move_up(modifier='dec')
    bpy.ops.object.modifier_apply(modifier='dec')
    if not any(m.type == 'ARMATURE' for m in body.modifiers):
        am = body.modifiers.new('arm', 'ARMATURE'); am.object = arm
    me = body.data; me.calc_loop_triangles()
    # sommets « dépliés » par couple (sommet, uv) : c'est ce que le GPU voit
    uvl = me.uv_layers.active.data
    key, verts, idx = {}, [], []
    for t in me.loop_triangles:
        for li in t.loops:
            vi = me.loops[li].vertex_index; u, v = uvl[li].uv
            k = (vi, round(u, 4), round(v, 4))
            if k not in key: key[k] = len(verts); verts.append((vi, u, v))
            idx.append(key[k])
    idx = [idx[i + j] for i in range(0, len(idx), 3) for j in (0, 2, 1)]    # passage Z-haut → Y-haut : on garde l'orientation
    V = len(verts); vi_arr = np.array([a for a, _, _ in verts])
    zs = np.array([me.attributes['zone'].data[a].value for a, _, _ in verts], dtype=np.uint8)
    uv = np.array([(u, 1 - v) for _, u, v in verts], dtype=np.float32)
    # animations précalculées
    if not arm.animation_data: arm.animation_data_create()
    P = np.zeros((len(ANIMS) * F, V, 4), dtype=np.float16); N = np.zeros((len(ANIMS) * F, V, 4), dtype=np.int8)
    dg = bpy.context.evaluated_depsgraph_get(); scn = bpy.context.scene
    for ai, an in enumerate(ANIMS):
        act = actions[an]; arm.animation_data.action = act
        try:
            arm.animation_data.action_slot = act.slots[0]
        except Exception: pass
        f0, f1 = act.frame_range
        for k in range(F):
            scn.frame_set(int(round(f0 + (f1 - f0) * k / F)))
            dg.update(); ev = body.evaluated_get(dg); em = ev.to_mesh()
            co = np.array([em.vertices[i].co[:] for i in range(len(em.vertices))])
            no = np.array([em.vertices[i].normal[:] for i in range(len(em.vertices))])
            mw = np.array(body.matrix_world)
            co = (np.c_[co, np.ones(len(co))] @ mw.T)[:, :3]; no = no @ mw[:3, :3].T
            ev.to_mesh_clear()
            c = co[vi_arr]; n = no[vi_arr]; n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
            P[ai * F + k, :, 0] = c[:, 0]; P[ai * F + k, :, 1] = c[:, 2]; P[ai * F + k, :, 2] = -c[:, 1]
            N[ai * F + k, :, 0] = (n[:, 0] * 127).astype(np.int8); N[ai * F + k, :, 1] = (n[:, 2] * 127).astype(np.int8); N[ai * F + k, :, 2] = (-n[:, 1] * 127).astype(np.int8)
    # en-tête : V, nombre d'indices, nombre d'images, F ; puis uv f32, zone u8, indices u16, positions f16 (RGBA), normales i8 (RGBA)
    ix = np.array(idx, dtype=np.uint16 if V < 65536 else np.uint32)
    with open(f'{OUT}/{name}.bin', 'wb') as f:
        f.write(struct.pack('<4I', V, len(ix), len(ANIMS) * F, F))
        f.write(uv.tobytes()); f.write(zs.tobytes()); f.write(b'\0' * ((-len(zs)) % 4)); f.write(ix.tobytes()); f.write(b'\0' * ((-ix.nbytes) % 4))
        f.write(P.tobytes()); f.write(N.tobytes())
    print(name, 'V', V, 'tris', len(ix) // 3, 'bytes', os.path.getsize(f'{OUT}/{name}.bin'))

build('man', 'Superhero_Male_FullBody.gltf', 'Hair_Buzzed.gltf')
build('woman', 'Superhero_Female_FullBody.gltf', 'Hair_Buns.gltf')
