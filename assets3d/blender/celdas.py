"""Qué celdas de la paleta (8x4) usa cada malla de un personaje KayKit, con su color medio."""
import bpy, sys, collections
from PIL import Image
args = sys.argv[sys.argv.index('--') + 1:]
path, tex = args[0], args[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=path)
im = Image.open(tex).convert('RGB'); W, H = im.size
def color(cx, cy):
    # Centro de la celda (UV con origen abajo-izquierda; la imagen, arriba-izquierda).
    px = int((cx + 0.5) * W / 8); py = int(H - (cy + 0.5) * H / 4)
    r, g, b = im.getpixel((px, min(H - 1, py)))
    return f'#{r:02x}{g:02x}{b:02x}'
for o in bpy.data.objects:
    if o.type != 'MESH' or o.name == 'Icosphere': continue
    me = o.data; uv = me.uv_layers.active.data
    cnt = collections.Counter()
    for p in me.polygons:
        u = sum(uv[li].uv[0] for li in p.loop_indices) / p.loop_total
        v = sum(uv[li].uv[1] for li in p.loop_indices) / p.loop_total
        cnt[(int(u * 8) % 8, int(v * 4) % 4)] += 1
    print(o.name.ljust(22), ' '.join(f'{c}:{n}{color(*c)}' for c, n in cnt.most_common()))
