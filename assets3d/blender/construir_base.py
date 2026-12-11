"""Construye el personaje base de la Ceniza a partir de los personajes KayKit (CC0).

Salida (carpeta indicada):
  personaje.glb    esqueleto + todas las piezas (sin animaciones), UV reasignadas a la paleta de roles
  animaciones.glb  esqueleto + todas las animaciones
  piezas.json      qué pieza es cada malla y a qué hueco pertenece

La paleta por personaje (8x4 celdas) la genera el juego; aquí solo se mueven las UV a la celda del rol
que toca, conservando la posición dentro de la celda (el degradado de KayKit).
"""
import bpy, bmesh, sys, os, json, math, collections
from mathutils import Vector, Matrix

K = os.environ.get('KAYKIT_DIR', '../kaykit-character-pack-adventures-1.0') + '/addons/kaykit_character_pack_adventures/Characters/gltf'
OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'salida')
os.makedirs(OUT, exist_ok=True)

# Paleta de roles: celda (columna, fila) en una rejilla de 8x4. Fila 3 = arriba de la imagen.
ROLES = {
    'piel': (0, 3), 'pelo': (1, 3), 'ojos': (2, 3), 'boca': (3, 3), 'mechas': (4, 3), 'blanco': (5, 3), 'labios': (6, 3), 'barba': (7, 3),
    'ropa': (0, 2), 'ropa2': (1, 2), 'ribete': (2, 2), 'pantalon': (3, 2), 'cuero': (4, 2), 'cuero2': (5, 2), 'metal': (6, 2), 'metal2': (7, 2),
    'oro': (0, 1), 'tela': (1, 1), 'madera': (2, 1), 'cuerda': (3, 1), 'manos': (4, 1), 'calzado': (5, 1), 'sombrero': (6, 1), 'sombrero2': (7, 1),
    'cristal': (0, 0), 'joya': (1, 0), 'pintura': (2, 0), 'tinta': (3, 0), 'capa': (4, 0), 'capa2': (5, 0), 'gema': (6, 0), 'negro': (7, 0),
}

# Celdas de cada textura KayKit -> rol (lo que no está aquí se queda en 'metal').
CELDAS = {
    'cabeza': {(0, 3): 'piel', (1, 3): 'pelo', (2, 3): 'ojos', (3, 3): 'metal', (1, 2): 'ribete'},
    'Rogue': {(0, 2): 'ropa', (1, 2): 'ribete', (5, 1): 'cuero', (5, 3): 'cuero2', (6, 3): 'cuero', (7, 2): 'cuero2',
              (3, 3): 'metal', (3, 1): 'pantalon', (0, 3): 'piel'},
    'Barbarian': {(0, 2): 'ropa', (1, 2): 'ropa', (2, 2): 'tela', (6, 3): 'cuero', (7, 3): 'cuero2', (7, 2): 'cuero2',
                  (7, 1): 'tela', (3, 3): 'metal', (3, 1): 'pantalon'},
    'Mage': {(0, 2): 'ropa', (1, 2): 'ropa', (2, 2): 'capa', (7, 2): 'ribete', (2, 1): 'gema', (0, 1): 'tela',
             (3, 3): 'metal', (4, 3): 'metal', (5, 3): 'cuero', (7, 1): 'piel', (3, 1): 'pantalon'},
    'Knight': {(3, 3): 'metal', (7, 3): 'metal', (4, 3): 'metal2', (7, 2): 'metal2', (6, 3): 'cuero', (2, 2): 'metal',
               (0, 2): 'ropa', (1, 2): 'ribete', (0, 3): 'piel'},
}

bpy.ops.wm.read_factory_settings(use_empty=True)
COL = bpy.context.scene.collection


def importar(nombre):
    antes = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f'{K}/{nombre}.glb')
    nuevos = [o for o in bpy.data.objects if o not in antes]
    rig = next(o for o in nuevos if o.type == 'ARMATURE')
    mallas = {o.name.split('.')[0]: o for o in nuevos if o.type == 'MESH'}
    return rig, mallas, nuevos


# El esqueleto principal (y sus animaciones) es el del bárbaro; los demás se tiran.
RIG, B, _ = importar('Barbarian')
RIG.name = 'Rig'
acciones_base = set(bpy.data.actions)
otros = {}
for n in ['Rogue', 'Mage', 'Knight', 'Rogue_Hooded']:
    rig, mallas, nuevos = importar(n)
    otros[n] = mallas
    for o in mallas.values():
        mw = o.matrix_world.copy()
        if o.parent == rig:
            o.parent = RIG
            o.matrix_world = mw
        for m in o.modifiers:
            if m.type == 'ARMATURE':
                m.object = RIG
    bpy.data.objects.remove(rig)
for a in list(bpy.data.actions):
    if a not in acciones_base:
        bpy.data.actions.remove(a)
for o in list(bpy.data.objects):
    if o.type == 'MESH' and o.name.startswith('Icosphere'):
        bpy.data.objects.remove(o)

# Pose de reposo para reparentar sin moverse.
RIG.animation_data.action = None
for pb in RIG.pose.bones:
    pb.matrix_basis = Matrix()
RIG.data.pose_position = 'REST'
bpy.context.view_layer.update()


# ------------------------------------------------------------------ utilidades de malla

def islas(obj):
    bm = bmesh.new(); bm.from_mesh(obj.data); bm.faces.ensure_lookup_table()
    uvl = bm.loops.layers.uv.active
    visto = set(); res = []
    for f in bm.faces:
        if f.index in visto:
            continue
        pila = [f]; isla = []; visto.add(f.index)
        while pila:
            g = pila.pop(); isla.append(g.index)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in visto:
                        visto.add(h.index); pila.append(h)
        caras = [bm.faces[i] for i in isla]
        vs = {v for g in caras for v in g.verts}
        pts = [obj.matrix_world @ v.co for v in vs]
        cnt = collections.Counter()
        for g in caras:
            u = sum(l[uvl].uv[0] for l in g.loops) / len(g.loops); v = sum(l[uvl].uv[1] for l in g.loops) / len(g.loops)
            cnt[(int(u * 8) % 8, int(v * 4) % 4)] += 1
        res.append({
            'caras': set(isla), 'n': len(isla), 'celda': cnt.most_common(1)[0][0],
            'c': sum(pts, Vector()) / len(pts),
            'min': Vector(tuple(min(p[i] for p in pts) for i in range(3))),
            'max': Vector(tuple(max(p[i] for p in pts) for i in range(3))),
        })
    bm.free()
    return res


def extraer(obj, caras, nombre):
    """Copia de obj solo con esas caras (índices). El original no se toca: así los índices de las demás
    extracciones siguen valiendo; se borra entero al final."""
    assert caras, f'{nombre}: sin caras'
    nuevo = obj.copy(); nuevo.data = obj.data.copy(); nuevo.name = nombre; nuevo.data.name = nombre
    COL.objects.link(nuevo)
    bm = bmesh.new(); bm.from_mesh(nuevo.data); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index not in caras], context='FACES')
    bm.to_mesh(nuevo.data); bm.free()
    return nuevo


def remapear(obj, tabla, por_hueso=None):
    """Mueve las UV de cada cara a la celda de su rol, conservando la posición dentro de la celda."""
    me = obj.data; uv = me.uv_layers.active.data
    grupos = {g.index: g.name for g in obj.vertex_groups}
    for p in me.polygons:
        u = sum(uv[li].uv[0] for li in p.loop_indices) / p.loop_total
        v = sum(uv[li].uv[1] for li in p.loop_indices) / p.loop_total
        celda = (int(u * 8) % 8, int(v * 4) % 4)
        rol = tabla.get(celda, 'metal') if isinstance(tabla, dict) else tabla
        if por_hueso and grupos:
            pesos = collections.Counter()
            for vi in p.vertices:
                for g in me.vertices[vi].groups:
                    pesos[grupos.get(g.group, '')] += g.weight
            if pesos:
                hueso = pesos.most_common(1)[0][0]
                for prefijo, r in por_hueso.items():
                    if hueso.startswith(prefijo) and (r != 'calzado' or rol in ('cuero', 'cuero2', 'pantalon')):
                        rol = r
        cx, cy = ROLES[rol]
        for li in p.loop_indices:
            fu = (uv[li].uv[0] * 8) % 1.0
            fv = (uv[li].uv[1] * 4) % 1.0
            # Lejos del borde de la celda para que el filtrado no mezcle celdas.
            fu = 0.1 + 0.8 * fu; fv = 0.06 + 0.88 * fv
            uv[li].uv = ((cx + fu) / 8, (cy + fv) / 4)


def a_hueso(obj, hueso='head'):
    """Pieza rígida colgada de un hueso (sin piel): así el juego puede moverla, escalarla o girarla."""
    mw = obj.matrix_world.copy()
    for m in list(obj.modifiers):
        if m.type == 'ARMATURE':
            obj.modifiers.remove(m)
    obj.vertex_groups.clear()
    obj.parent = RIG; obj.parent_type = 'BONE'; obj.parent_bone = hueso
    bpy.context.view_layer.update()
    obj.matrix_world = mw


def unir(objs, nombre):
    objs = [o for o in objs if o]
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    objs[0].name = nombre; objs[0].data.name = nombre
    return objs[0]


def origen_en(obj, punto):
    """Mueve el origen de la malla a `punto` (coordenadas del mundo) sin mover la geometría."""
    inv = obj.matrix_world.inverted()
    local = inv @ punto
    obj.data.transform(Matrix.Translation(-local))
    obj.matrix_world = obj.matrix_world @ Matrix.Translation(local)


PIEZAS = []


def registrar(obj, hueco, variante, **extra):
    obj['hueco'] = hueco; obj['variante'] = variante
    PIEZAS.append({'malla': obj.name, 'hueco': hueco, 'variante': variante, **extra})


# ------------------------------------------------------------------ cabeza base

def es_ceja(i):
    return i['n'] < 100 and abs(i['c'].x) > 0.05 and i['c'].y < -0.25 and 1.64 < i['c'].z < 1.82


cab_barb = B['Barbarian_Head']
I = islas(cab_barb)
craneo_idx = max(I, key=lambda i: i['n'])['caras']
orejas_idx = set().union(*[i['caras'] for i in I if i['celda'] == (0, 3) and abs(i['c'].x) > 0.4])
nariz_ancha_idx = set().union(*[i['caras'] for i in I if i['celda'] == (0, 3) and abs(i['c'].x) < 0.05 and i['c'].y < -0.4])
cejas_pob_idx = set().union(*[i['caras'] for i in I if i['celda'] == (1, 3) and es_ceja(i)])
barba_idx = set().union(*[i['caras'] for i in I if i['celda'] == (1, 3) and not es_ceja(i)])

craneo_barb = extraer(cab_barb, craneo_idx, 'craneo_barb')
orejas = extraer(cab_barb, orejas_idx, 'orejas')
nariz_ancha = extraer(cab_barb, nariz_ancha_idx, 'nariz_ancha')
cejas_pob = extraer(cab_barb, cejas_pob_idx, 'cejas_pobladas')
barba_larga = extraer(cab_barb, barba_idx, 'barba_larga')
bpy.data.objects.remove(cab_barb)

# Rasgos de la maga: ojos, nariz, boca y cejas finas.
cab_mago = otros['Mage']['Mage_Head']
I = islas(cab_mago)
ojos_idx = set().union(*[i['caras'] for i in I if i['celda'] == (2, 3)])
nariz_idx = set().union(*[i['caras'] for i in I if i['celda'] == (0, 3) and abs(i['c'].x) < 0.05 and i['c'].y < -0.4 and i['c'].z > 1.44])
boca_idx = set().union(*[i['caras'] for i in I if i['celda'] == (0, 3) and abs(i['c'].x) < 0.05 and i['c'].z < 1.43 and i['c'].y < -0.3])
cejas_idx = set().union(*[i['caras'] for i in I if i['celda'] == (1, 3) and es_ceja(i)])
pelo_mono_idx = set().union(*[i['caras'] for i in I if (i['celda'] == (1, 3) and not es_ceja(i)) or i['celda'] == (1, 2)])
cara_mago = extraer(cab_mago, max((i for i in I if i['celda'] == (0, 3)), key=lambda i: i['n'])['caras'], 'cara_mago')
ojo_i = extraer(cab_mago, {f for i in I if i['celda'] == (2, 3) and i['c'].x > 0 for f in i['caras']}, 'ojo_i')
ojo_d = extraer(cab_mago, {f for i in I if i['celda'] == (2, 3) and i['c'].x < 0 for f in i['caras']}, 'ojo_d')
nariz = extraer(cab_mago, nariz_idx, 'nariz')
labio = extraer(cab_mago, boca_idx, 'labio')
ceja_i = extraer(cab_mago, {f for i in I if i['celda'] == (1, 3) and es_ceja(i) and i['c'].x > 0 for f in i['caras']}, 'ceja_i')
ceja_d = extraer(cab_mago, {f for i in I if i['celda'] == (1, 3) and es_ceja(i) and i['c'].x < 0 for f in i['caras']}, 'ceja_d')
pelo_mono = extraer(cab_mago, pelo_mono_idx, 'pelo_mono')
bpy.data.objects.remove(cab_mago)


def cabeza_nueva(craneo, cara, nombre='cabeza'):
    """Cabeza cerrada y limpia: una esfera de cuadros que se pega a la cara de la maga por delante (con boca y
    barbilla) y al cráneo del bárbaro por arriba y por detrás (donde encajan los peinados de KayKit)."""
    from mathutils.bvhtree import BVHTree
    def bvh(o):
        vs = [o.matrix_world @ v.co for v in o.data.vertices]
        return BVHTree.FromPolygons(vs, [list(p.vertices) for p in o.data.polygons])
    t_cara, t_craneo = bvh(cara), bvh(craneo)
    c = Vector((0.0, -0.02, 1.70))
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=9, use_grid_fill=True)
    for v in bm.verts:
        d = v.co.normalized()
        v.co = c + Vector((d.x * 0.62, d.y * 0.62, d.z * 0.62))
    def suave(a, b, x):
        t = max(0.0, min(1.0, (x - a) / (b - a)))
        return t * t * (3 - 2 * t)
    for v in bm.verts:
        d = (v.co - c).normalized()
        frente = -d.y
        w = suave(0.30, 0.62, frente)
        if v.co.z < 1.58 and frente > 0.0:
            w = max(w, suave(0.0, 0.25, frente))
        pc = t_cara.find_nearest(v.co)[0]
        pk = t_craneo.find_nearest(v.co)[0]
        if pc is None: w = 0.0
        if pk is None: w = 1.0
        v.co = (pk if w < 1 else pc) * (1 - w) + (pc if pc is not None else pk) * w
    # Un par de pasadas de suavizado quitan el escalón donde se juntan las dos superficies.
    for _ in range(2):
        bmesh.ops.smooth_vert(bm, verts=bm.verts[:], factor=0.35, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    me = bpy.data.meshes.new(nombre)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(nombre, me)
    COL.objects.link(o)
    for p in me.polygons:
        p.use_smooth = True
    # UV: toda la piel, con el degradado de KayKit por altura (arriba más claro).
    me.uv_layers.new(name='UVMap')
    uv = me.uv_layers.active.data
    zs = [v.co.z for v in me.vertices]; z0, z1 = min(zs), max(zs)
    cx, cy = ROLES['piel']
    for p in me.polygons:
        for li in p.loop_indices:
            z = me.vertices[me.loops[li].vertex_index].co.z
            fv = 0.06 + 0.88 * (z - z0) / (z1 - z0)
            uv[li].uv = ((cx + 0.5) / 8, (cy + fv) / 4)
    return o


craneo = cabeza_nueva(craneo_barb, cara_mago)
bpy.data.objects.remove(craneo_barb); bpy.data.objects.remove(cara_mago)

# Melena (pícara) y corto (caballero).
def pelo_de(obj, nombre):
    I = islas(obj)
    idx = set().union(*[i['caras'] for i in I if (i['celda'] == (1, 3) and not es_ceja(i)) or i['celda'] == (1, 2)])
    p = extraer(obj, idx, nombre)
    bpy.data.objects.remove(obj)
    return p

pelo_melena = pelo_de(otros['Rogue']['Rogue_Head'], 'pelo_melena')
pelo_corto = pelo_de(otros['Knight']['Knight_Head'], 'pelo_corto')
pelo_capucha = pelo_de(otros['Rogue_Hooded']['Rogue_Head_Hooded'], 'pelo_capucha')

for o in [orejas, nariz_ancha, cejas_pob, barba_larga, ojo_i, ojo_d, nariz, labio, ceja_i, ceja_d,
          pelo_mono, pelo_melena, pelo_corto]:
    remapear(o, CELDAS['cabeza'])
    a_hueso(o, 'head')
a_hueso(craneo, 'head')
remapear(pelo_capucha, {**CELDAS['cabeza'], (1, 2): 'ropa'})
a_hueso(pelo_capucha, 'head')

# Forma clave «bajo_pelo»: el cuero cabelludo se mete hacia dentro (por encima de las cejas y por detrás de
# las orejas) para que no asome a través del pelo, la capucha o el gorro. Sin pelo (rapado) se deja a 0.
pts = [craneo.matrix_world @ v.co for v in craneo.data.vertices]
centro = sum(pts, Vector()) / len(pts)
craneo.shape_key_add(name='Basis')
k = craneo.shape_key_add(name='bajo_pelo')
inv = craneo.matrix_world.inverted()
for i, v in enumerate(craneo.data.vertices):
    w = craneo.matrix_world @ v.co
    # Peso: 0 en la cara, 1 en la coronilla y la nuca.
    alto = max(0.0, min(1.0, (w.z - 1.66) / 0.18))
    nuca = max(0.0, min(1.0, (w.y - 0.05) / 0.2)) * max(0.0, min(1.0, (w.z - 1.3) / 0.2))
    peso = max(alto, nuca)
    if peso <= 0:
        continue
    d = (w - centro); d.normalize()
    k.data[i].co = inv @ (w - d * 0.045 * peso)

# Las cejas y la barba van con el color del pelo, pero con su propio rol por si se quieren distintas.
remapear(barba_larga, 'barba'); remapear(cejas_pob, 'pelo')
# La capucha es tela (color del traje), con un poco de pelo asomando.
I = islas(pelo_capucha)

# Puntos de apoyo de los rasgos (el juego los mueve, escala y gira desde ahí).
for o in [ojo_i, ojo_d, ceja_i, ceja_d, nariz, nariz_ancha, labio]:
    pts = [o.matrix_world @ v.co for v in o.data.vertices]
    origen_en(o, sum(pts, Vector()) / len(pts))
for o, x in ((orejas, 0),):
    pass

# Brillo de los ojos: un punto blanco arriba y hacia fuera, hijo del ojo para que lo siga al moverlo o escalarlo.
for ojo, lado in ((ojo_i, 1), (ojo_d, -1)):
    pts = [ojo.matrix_world @ v.co for v in ojo.data.vertices]
    ymin = min(p.y for p in pts); c = sum(pts, Vector()) / len(pts)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=1.0)
    me = bpy.data.meshes.new(f'brillo_{ojo.name}'); bm.to_mesh(me); bm.free()
    b = bpy.data.objects.new(f'brillo_{ojo.name}', me); COL.objects.link(b)
    b.scale = (0.019, 0.008, 0.019)
    b.location = (c.x + lado * 0.018, ymin + 0.004, c.z + 0.026)
    me.uv_layers.new(name='UVMap')
    cx, cy = ROLES['blanco']
    for l in me.uv_layers.active.data:
        l.uv = ((cx + 0.5) / 8, (cy + 0.5) / 4)
    for p in me.polygons:
        p.use_smooth = True
    bpy.context.view_layer.update()
    mw = b.matrix_world.copy()
    b.parent = ojo
    b.matrix_world = mw
    registrar(b, 'brillo', 'izquierdo' if lado == 1 else 'derecho')

registrar(craneo, 'cabeza', 'base')
registrar(orejas, 'orejas', 'normales')
registrar(ojo_i, 'ojo', 'izquierdo'); registrar(ojo_d, 'ojo', 'derecho')
registrar(ceja_i, 'ceja', 'izquierda'); registrar(ceja_d, 'ceja', 'derecha')
registrar(cejas_pob, 'cejas', 'pobladas')
registrar(nariz, 'nariz', 'recta'); registrar(nariz_ancha, 'nariz', 'ancha')
registrar(labio, 'labio', 'base')
registrar(barba_larga, 'barba', 'larga')
registrar(pelo_mono, 'pelo', 'mono'); registrar(pelo_melena, 'pelo', 'melena')
registrar(pelo_corto, 'pelo', 'corto'); registrar(pelo_capucha, 'pelo', 'capucha', tela=True)

# ------------------------------------------------------------------ cuerpos (trajes)

MANOS = {'hand': 'manos', 'wrist': 'manos'}
PIES = {'foot': 'calzado', 'toes': 'calzado'}
TRAJES = {'Rogue': 'tunica', 'Barbarian': 'cruzada', 'Mage': 'vestido', 'Knight': 'peto'}
for origen, traje in TRAJES.items():
    mallas = B if origen == 'Barbarian' else otros[origen]
    tabla = CELDAS[origen]
    for parte, sufijo in (('Body', 'cuerpo'), ('ArmLeft', 'brazo_i'), ('ArmRight', 'brazo_d'), ('LegLeft', 'pierna_i'), ('LegRight', 'pierna_d')):
        o = mallas.get(f'{origen}_{parte}')
        if not o:
            continue
        o.name = f'{sufijo}_{traje}'; o.data.name = o.name
        remapear(o, tabla, por_hueso={**MANOS, **PIES})
        registrar(o, sufijo, traje)
    capa = mallas.get(f'{origen}_Cape')
    if capa:
        capa.name = f'capa_{traje}'; capa.data.name = capa.name
        remapear(capa, 'capa')
        registrar(capa, 'capa', traje)
    for nombre in ('Barbarian_Hat', 'Mage_Hat', 'Knight_Helmet'):
        o = mallas.get(nombre)
        if o:
            variante = {'Barbarian_Hat': 'oso', 'Mage_Hat': 'mago', 'Knight_Helmet': 'yelmo'}[nombre]
            o.name = f'sombrero_{variante}'; o.data.name = o.name
            remapear(o, {**tabla, (3, 3): 'metal', (7, 3): 'metal'} if variante == 'yelmo' else {**tabla, (1, 2): 'sombrero', (0, 2): 'sombrero', (7, 3): 'sombrero'})
            registrar(o, 'sombrero', variante)

# Piezas propias para el resto de opciones del editor (peinados, tocados, gafas, barbas, bigotes, joyas, complementos).
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'piezas_extra.py'), encoding='utf-8').read())

# Fuera armas y restos de los personajes (las armas de la partida se hacen aparte).
for o in list(bpy.data.objects):
    if o.type == 'MESH' and 'hueco' not in o:
        bpy.data.objects.remove(o)

# ------------------------------------------------------------------ material y exportación

mat = bpy.data.materials.new('paleta')
for o in bpy.data.objects:
    if o.type == 'MESH':
        o.data.materials.clear(); o.data.materials.append(mat)

RIG.data.pose_position = 'POSE'
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.data.objects:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=f'{OUT}/personaje.glb', export_format='GLB', use_selection=True,
                          export_animations=False, export_yup=True, export_apply=False, export_extras=True,
                          export_texcoords=True, export_normals=True, export_materials='EXPORT')
# Animaciones aparte: solo el esqueleto.
bpy.ops.object.select_all(action='DESELECT')
RIG.select_set(True)
bpy.ops.export_scene.gltf(filepath=f'{OUT}/animaciones.glb', export_format='GLB', use_selection=True,
                          export_animations=True, export_animation_mode='ACTIONS', export_yup=True)
json.dump({'roles': {k: list(v) for k, v in ROLES.items()}, 'piezas': PIEZAS}, open(f'{OUT}/piezas.json', 'w'), indent=1, ensure_ascii=False)
bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/personaje.blend')
print('LISTO', len(PIEZAS), 'piezas')
