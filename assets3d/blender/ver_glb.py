import bpy, sys
path = sys.argv[sys.argv.index('--') + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=path)
for o in bpy.data.objects:
    extra = ''
    if o.type == 'MESH':
        me = o.data
        tris = sum(len(p.vertices) - 2 for p in me.polygons)
        extra = f'tris={tris} mats={[m.name for m in me.materials]} parent={o.parent.name if o.parent else None} parent_bone={o.parent_bone} vgroups={len(o.vertex_groups)}'
    elif o.type == 'ARMATURE':
        extra = f'bones={len(o.data.bones)}'
    print(o.type, o.name, extra)
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE']
if arm:
    print('BONES:', ', '.join(b.name for b in arm[0].data.bones))
print('ACTIONS', len(bpy.data.actions))
print(', '.join(f'{a.name}({int(a.frame_range[1]-a.frame_range[0])})' for a in bpy.data.actions))
for im in bpy.data.images:
    print('IMG', im.name, im.size[:])
