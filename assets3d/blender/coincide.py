import bpy, bmesh, sys, collections
from mathutils import kdtree
import os
K=os.environ.get('KAYKIT_DIR', '../kaykit-character-pack-adventures-1.0') + '/addons/kaykit_character_pack_adventures/Characters/gltf'
bpy.ops.wm.read_factory_settings(use_empty=True)
def islas_de(o, celda):
    bm=bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table(); uvl=bm.loops.layers.uv.active
    visto=set(); res=[]
    for f in bm.faces:
        if f.index in visto: continue
        pila=[f]; isla={f.index}; visto.add(f.index)
        while pila:
            g=pila.pop()
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in visto: visto.add(h.index); isla.add(h.index); pila.append(h)
        res.append(isla)
    return bm, res
bpy.ops.import_scene.gltf(filepath=f'{K}/Barbarian.glb'); barb=bpy.data.objects['Barbarian_Head']
bpy.ops.import_scene.gltf(filepath=f'{K}/Mage.glb'); mage=bpy.data.objects['Mage_Head']
bmb, ib = islas_de(barb, None); craneo=max(ib,key=len)
bmm, im = islas_de(mage, None)
# isla de piel de la cara de la maga: la de 156 caras
cara=[i for i in im if len(i)==156][0]
kd=kdtree.KDTree(len(bmb.verts))
vs_cr={v.index for f in craneo for v in bmb.faces[f].verts}
for v in bmb.verts:
    if v.index in vs_cr: kd.insert(barb.matrix_world @ v.co, v.index)
kd.balance()
bmm.verts.ensure_lookup_table(); bmb.verts.ensure_lookup_table()
vs_cara={v.index for f in cara for v in bmm.faces[f].verts}
cerca=0; dist=[]
for vi in vs_cara:
    p=mage.matrix_world @ bmm.verts[vi].co
    co,idx,d=kd.find(p); dist.append(d)
    if d<0.002: cerca+=1
dist.sort()
print('verts cara', len(vs_cara), 'coinciden', cerca, 'mediana', round(dist[len(dist)//2],4), 'p90', round(dist[int(len(dist)*0.9)],4))
