import bpy, bmesh, sys
args = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=args[0])
o = bpy.data.objects[args[1]]
bm = bmesh.new(); bm.from_mesh(o.data)
# Solo la isla más grande de piel (el cráneo / la cara)
bm.faces.ensure_lookup_table()
visto=set(); islas=[]
for f in bm.faces:
    if f.index in visto: continue
    pila=[f]; isla=set([f.index]); visto.add(f.index)
    while pila:
        g=pila.pop()
        for e in g.edges:
            for h in e.link_faces:
                if h.index not in visto: visto.add(h.index); isla.add(h.index); pila.append(h)
    islas.append(isla)
mayor=max(islas,key=len)
bordes=[e for e in bm.edges if sum(1 for f in e.link_faces if f.index in mayor)==1]
# agrupar en lazos
from collections import defaultdict
adj=defaultdict(list)
for e in bordes:
    a,b=e.verts; adj[a.index].append(b.index); adj[b.index].append(a.index)
vist=set(); lazos=[]
for v in adj:
    if v in vist: continue
    pila=[v]; l=[]; vist.add(v)
    while pila:
        x=pila.pop(); l.append(x)
        for y in adj[x]:
            if y not in vist: vist.add(y); pila.append(y)
    lazos.append(l)
bm.verts.ensure_lookup_table()
for l in lazos:
    pts=[o.matrix_world @ bm.verts[i].co for i in l]
    c=sum(pts, pts[0]*0)/len(pts)
    print(f'lazo verts={len(l)} centro=({c.x:+.2f},{c.y:+.2f},{c.z:+.2f}) z[{min(p.z for p in pts):.2f},{max(p.z for p in pts):.2f}] x[{min(p.x for p in pts):+.2f},{max(p.x for p in pts):+.2f}]')
print('caras isla', len(mayor))
