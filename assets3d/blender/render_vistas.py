"""Render rápido (Cycles CPU) de un glb: frente, 3/4 y espalda, con solo los objetos cuyo nombre contenga un filtro."""
import bpy, sys, math, mathutils
args = sys.argv[sys.argv.index('--') + 1:]
path, out, filtro = args[0], args[1], (args[2] if len(args) > 2 else '')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=path)
for o in list(bpy.data.objects):
    if o.type == 'MESH' and (o.name == 'Icosphere' or (filtro and not any(f in o.name for f in filtro.split(',')))):
        bpy.data.objects.remove(o)
# Pose de descanso: quitar la animación activa.
for o in bpy.data.objects:
    if o.type == 'ARMATURE' and o.animation_data:
        o.animation_data.action = None
        for pb in o.pose.bones:
            pb.matrix_basis = mathutils.Matrix()
bpy.context.view_layer.update()
mins = mathutils.Vector((1e9,)*3); maxs = mathutils.Vector((-1e9,)*3)
for o in bpy.data.objects:
    if o.type != 'MESH': continue
    dg = bpy.context.evaluated_depsgraph_get(); ev = o.evaluated_get(dg)
    for v in ev.to_mesh().vertices:
        w = o.matrix_world @ v.co
        mins = mathutils.Vector(map(min, mins, w)); maxs = mathutils.Vector(map(max, maxs, w))
    ev.to_mesh_clear()
c = (mins + maxs) / 2; size = max(maxs - mins)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = False
sc.render.resolution_x = 420; sc.render.resolution_y = 420; sc.render.film_transparent = False
world = bpy.data.worlds.new('w'); sc.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (0.16, 0.16, 0.18, 1); world.node_tree.nodes['Background'].inputs[1].default_value = 1.0
sun = bpy.data.objects.new('sol', bpy.data.lights.new('sol', 'SUN')); sc.collection.objects.link(sun)
sun.data.energy = 3.5; sun.rotation_euler = (math.radians(50), 0, math.radians(30))
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = size * 1.15
from PIL import Image
tiles = []
for i, ang in enumerate([0, 35, 180]):
    a = math.radians(ang)
    # glTF: +Y arriba en Blender tras importar es +Z; el personaje mira a -Y.
    d = mathutils.Vector((math.sin(a), -math.cos(a), 0.15)).normalized()
    cam.location = c + d * size * 3
    cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = f'/tmp/_vista{i}.png'
    bpy.ops.render.render(write_still=True)
    tiles.append(Image.open(sc.render.filepath).convert('RGB'))
W = sum(t.width for t in tiles); im = Image.new('RGB', (W, tiles[0].height))
x = 0
for t in tiles: im.paste(t, (x, 0)); x += t.width
im.save(out, quality=88)
print('ok', out, 'bbox', [round(v, 3) for v in mins], [round(v, 3) for v in maxs])
