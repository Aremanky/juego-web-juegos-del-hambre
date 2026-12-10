"""Piezas sueltas (islas) de las mallas de una cabeza KayKit, con su celda de paleta y su posición."""
import bpy, bmesh, sys, collections
args = sys.argv[sys.argv.index('--') + 1:]
path, nombres = args[0], args[1].split(',')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=path)
for o in bpy.data.objects:
    if o.type != 'MESH' or o.name not in nombres: continue
    bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table()
    uvl = bm.loops.layers.uv.active
    seen = set(); islas = []
    for f in bm.faces:
        if f.index in seen: continue
        pila = [f]; isla = []; seen.add(f.index)
        while pila:
            g = pila.pop(); isla.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen: seen.add(h.index); pila.append(h)
        islas.append(isla)
    print('==', o.name, 'islas', len(islas), 'verts', len(bm.verts))
    for isla in sorted(islas, key=lambda i: -len(i)):
        cnt = collections.Counter()
        for g in isla:
            u = sum(l[uvl].uv[0] for l in g.loops) / len(g.loops); v = sum(l[uvl].uv[1] for l in g.loops) / len(g.loops)
            cnt[(int(u * 8) % 8, int(v * 4) % 4)] += 1
        vs = {v for g in isla for v in g.verts}
        c = sum((o.matrix_world @ v.co for v in vs), start=o.matrix_world @ next(iter(vs)).co * 0) / len(vs)
        xs = [(o.matrix_world @ v.co).x for v in vs]; zs = [(o.matrix_world @ v.co).z for v in vs]; ys = [(o.matrix_world @ v.co).y for v in vs]
        print(f'  caras={len(isla):4d} celdas={dict(cnt)} centro=({c.x:+.2f},{c.y:+.2f},{c.z:+.2f}) x[{min(xs):+.2f},{max(xs):+.2f}] y[{min(ys):+.2f},{max(ys):+.2f}] z[{min(zs):.2f},{max(zs):.2f}]')
