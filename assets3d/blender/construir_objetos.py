"""
Construye objetos.glb: armas, objetos del suelo y piezas del escenario de la partida en 3D.

- Del pack CC0 de KayKit (cocina, mazmorra y aventureros): sartén, pan, cofres con tapa, flecha, haz de flechas,
  carcaj, antorcha y barril.
- Modelados aquí, con colores por vértice (atributo «Col») y el mismo aire de dibujo: arco, lanza, bomba,
  botiquín, plataforma, Obelisco, rocas, árboles (tronco y copa por separado), arbusto, hierba, flor, tablón y
  poste del puente, mina y lápida.

Convenios (el juego los da por hechos):
- Las armas van en la escala del personaje de KayKit y con el origen en la empuñadura, como las del pack: se
  cuelgan tal cual del hueso «handslot.r». Hacia delante es −Y de Blender.
- El escenario va en unidades del juego, con el origen en el suelo (z = 0).
- Los materiales que empiezan por «luz_» se dibujan sin luz (brillan): runas, luz de la plataforma, mecha.

Uso: KAYKIT_BASE=/ruta/a/los/packs blender -b -P construir_objetos.py -- salida
"""
import bpy, bmesh, math, os, sys, random
from mathutils import Vector, Matrix, noise

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = ARGS[0] if ARGS else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'salida')
BASE = os.environ.get('KAYKIT_BASE', '..')
ADV = f'{BASE}/kaykit-character-pack-adventures-1.0/addons/kaykit_character_pack_adventures/Assets/gltf'
RES = f'{BASE}/KayKit-Restaurant-Bits-1.0/addons/kaykit_restaurant_bits/Assets/gltf'
DUN = f'{BASE}/KayKit-Dungeon-Remastered-1.0/addons/kaykit_dungeon_remastered/Assets/gltf'

random.seed(11)
bpy.ops.wm.read_factory_settings(use_empty=True)
SC = bpy.context.scene
COL = SC.collection

# ---------------------------------------------------------------- colores


def hx(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def lin(c):
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def mezcla(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


C = {k: hx(v) for k, v in dict(
    madera='#9a6a3a', madera_osc='#5b3d20', madera_cl='#c08a52', cuero='#6b4026', cuerda='#d8c08e',
    metal='#c4c8ce', metal_osc='#70747b', oro='#d4a943', oro_cl='#f0d68a', piedra='#7a7166', piedra_osc='#4a443d',
    piedra_cl='#9c9284', musgo='#5f8a45', hoja='#3f7a3c', hoja_cl='#6fae4f', hoja_osc='#2d5530', pino='#2f6a4a',
    pino_cl='#4f9a62', tronco='#6e4a2c', tronco_osc='#4a311d', blanco='#efe7da', rojo='#c8303c', bomba='#2b2f3a',
    bomba_cl='#4a5163', holo='#5fe3d0', ascua='#f26a2e', chispa='#ffd25a', obelisco='#3b3530', obelisco_osc='#24201c',
    tierra='#6b4a30', acero='#8f969f', acero_osc='#565b63', flor_a='#e86a8a', flor_b='#f2d45a', flor_c='#8fb6ff', hierba='#5d9a45', hierba_cl='#8cc45a',
).items()}

MATS = {}


def mat_vc():
    if 'vc' in MATS:
        return MATS['vc']
    m = bpy.data.materials.new('vc')
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    ca = nt.nodes.new('ShaderNodeVertexColor')
    ca.layer_name = 'Col'
    nt.links.new(ca.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.9
    MATS['vc'] = m
    return m


def mat_luz(nombre, h):
    clave = 'luz_' + nombre
    if clave in MATS:
        return MATS[clave]
    m = bpy.data.materials.new(clave)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    c = lin(hx(h))
    bsdf.inputs['Base Color'].default_value = (*c, 1)
    bsdf.inputs['Emission Color'].default_value = (*c, 1)
    bsdf.inputs['Emission Strength'].default_value = 1.0
    MATS[clave] = m
    return m

# ---------------------------------------------------------------- construcción con bmesh


class Pieza:
    """Malla hecha de partes; cada cara recuerda su parte para pintarla después."""

    def __init__(self):
        self.bm = bmesh.new()
        self.tag = self.bm.faces.layers.int.new('parte')

    def parte(self, n, crear):
        # Las envolturas de bmesh no sirven en conjuntos: se marca con la bandera «tag» de cada elemento.
        for f in self.bm.faces:
            f.tag = True
        crear(self.bm)
        caras = [f for f in self.bm.faces if not f.tag]
        for f in caras:
            f[self.tag] = n
        return caras

    def verts(self, caras):
        for v in self.bm.verts:
            v.tag = False
        out = []
        for f in caras:
            for v in f.verts:
                if not v.tag:
                    v.tag = True
                    out.append(v)
        return out


def con_marca(crear):
    """Envuelve un creador para que sus transformaciones toquen solo lo nuevo."""
    def f(bm):
        for v in bm.verts:
            v.tag = True
        crear(bm)
    return f


def nuevos(bm):
    return [v for v in bm.verts if not v.tag]


def caja(sx, sy, sz, pos=(0, 0, 0), bisel=0.0, rot=None):
    def f(bm):
        r = bmesh.ops.create_cube(bm, size=1)
        vs = r['verts']
        bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=vs)
        if rot is not None:
            bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=rot, verts=vs)
        bmesh.ops.translate(bm, vec=pos, verts=vs)
        if bisel > 0:
            es = _aristas(vs)
            bmesh.ops.bevel(bm, geom=es, offset=bisel, segments=1, affect='EDGES', profile=0.5)
    return con_marca(f)


def _aristas(vs):
    for v in vs:
        for e in v.link_edges:
            e.tag = False
    out = []
    for v in vs:
        for e in v.link_edges:
            if not e.tag:
                e.tag = True
                out.append(e)
    return out


def cilindro(r1, r2, h, pos=(0, 0, 0), seg=8, rot=None, base=True):
    """Cilindro o cono a lo largo de Z; con base=True empieza en z=0 (antes de girar y mover)."""
    def f(bm):
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r1, radius2=r2, depth=h)
        vs = nuevos(bm)
        if base:
            bmesh.ops.translate(bm, vec=(0, 0, h / 2), verts=vs)
        if rot is not None:
            bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=rot, verts=vs)
        bmesh.ops.translate(bm, vec=pos, verts=vs)
    return con_marca(f)


def esfera(r, pos=(0, 0, 0), sub=2, esc=(1, 1, 1), ruido=0.0, frec=1.5, semilla=0.0):
    def f(bm):
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
        vs = nuevos(bm)
        if ruido:
            for v in vs:
                d = noise.noise(v.co * frec / max(r, 1e-3) + Vector((semilla, semilla * 1.7, 0.3)))
                v.co *= 1 + ruido * d
        bmesh.ops.scale(bm, vec=esc, verts=vs)
        bmesh.ops.translate(bm, vec=pos, verts=vs)
    return con_marca(f)


def esfera_uv(r, pos=(0, 0, 0), u=16, v=10, esc=(1, 1, 1)):
    def f(bm):
        bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=r)
        vs = nuevos(bm)
        bmesh.ops.scale(bm, vec=esc, verts=vs)
        bmesh.ops.translate(bm, vec=pos, verts=vs)
    return con_marca(f)


def tubo(puntos, radios, seg=6, cerrar=True):
    """Tubo por una lista de puntos (anillos perpendiculares al camino)."""
    def f(bm):
        anillos = []
        n = len(puntos)
        for i, p in enumerate(puntos):
            p = Vector(p)
            t = (Vector(puntos[min(n - 1, i + 1)]) - Vector(puntos[max(0, i - 1)])).normalized()
            ref = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
            u = t.cross(ref).normalized()
            w = t.cross(u).normalized()
            r = radios[i] if isinstance(radios, (list, tuple)) else radios
            anillos.append([bm.verts.new(p + (u * math.cos(a) + w * math.sin(a)) * r) for a in [2 * math.pi * k / seg for k in range(seg)]])
        for a, b in zip(anillos, anillos[1:]):
            for k in range(seg):
                bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
        if cerrar:
            bm.faces.new(list(reversed(anillos[0])))
            bm.faces.new(anillos[-1])
    return con_marca(f)


def malla(nombre, pieza, pintar, mats=None, liso=False):
    me = bpy.data.meshes.new(nombre)
    pieza.bm.normal_update()
    bmesh.ops.recalc_face_normals(pieza.bm, faces=pieza.bm.faces)
    pieza.bm.to_mesh(me)
    pieza.bm.free()
    ob = bpy.data.objects.new(nombre, me)
    COL.objects.link(ob)
    at = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    me.color_attributes.active_color = at
    partes = me.attributes['parte'].data
    for p in me.polygons:
        col = pintar(Vector(p.center), Vector(p.normal), partes[p.index].value)
        for li in p.loop_indices:
            at.data[li].color_srgb = (*col, 1.0)
    me.materials.append(mat_vc())
    for m in (mats or []):
        me.materials.append(m)
    # Las partes de luz usan su propio material (índice 1…).
    if mats:
        for p in me.polygons:
            v = partes[p.index].value
            if v >= 100:
                p.material_index = 1 + (v - 100)
    for p in me.polygons:
        p.use_smooth = liso
    me.attributes.remove(me.attributes['parte'])
    return ob


def degradado(base, oscuro, zmin, zmax, sombra_abajo=0.35):
    """Color por altura: más oscuro abajo, como el degradado de KayKit."""
    def f(c, n, parte):
        t = (c.z - zmin) / max(1e-6, zmax - zmin)
        col = mezcla(oscuro, base, 0.5 + 0.5 * t)
        if n.z < -0.5:
            col = mezcla(col, oscuro, sombra_abajo)
        return col
    return f

# ---------------------------------------------------------------- armas (escala del personaje, origen en la mano)


def arco():
    p = Pieza()
    largo, curva = 0.82, 0.24
    pts_sup = [(0, curva * (t ** 1.6), largo * t) for t in [i / 8 for i in range(9)]]
    pts_inf = [(0, curva * (t ** 1.6), -largo * t) for t in [i / 8 for i in range(9)]]
    p.parte(0, tubo(pts_sup, [0.05 - 0.028 * (i / 8) for i in range(9)], seg=6))
    p.parte(0, tubo(pts_inf, [0.05 - 0.028 * (i / 8) for i in range(9)], seg=6))
    p.parte(1, cilindro(0.062, 0.062, 0.26, pos=(0, 0, -0.13), seg=8))  # empuñadura de cuero
    for s in (1, -1):
        p.parte(2, esfera(0.04, pos=(0, curva, s * largo), sub=1))  # puntas
    p.parte(3, tubo([(0, curva, largo), (0, curva + 0.005, 0), (0, curva, -largo)], 0.009, seg=4))  # cuerda
    colores = {0: C['madera'], 1: C['cuero'], 2: C['oro'], 3: C['cuerda']}
    return malla('arco', p, lambda c, n, k: mezcla(colores[k], C['madera_osc'], 0.25 if n.y > 0.3 else 0))


def lanza():
    p = Pieza()
    p.parte(0, cilindro(0.045, 0.04, 2.25, pos=(0, 0, -0.85), seg=7))
    p.parte(1, cilindro(0.055, 0.055, 0.14, pos=(0, 0, 1.2), seg=7))  # atadura
    p.parte(1, cilindro(0.052, 0.052, 0.08, pos=(0, 0, -0.08), seg=7))  # agarre
    # Punta en hoja: rombo aplanado.
    def punta(bm):
        z0, z1, z2 = 1.33, 1.5, 1.86
        a, b = 0.13, 0.035
        anillo0 = [bm.verts.new((x, y, z0)) for x, y in ((0.05, 0), (0, b * 0.8), (-0.05, 0), (0, -b * 0.8))]
        anillo1 = [bm.verts.new((x, y, z1)) for x, y in ((a, 0), (0, b), (-a, 0), (0, -b))]
        tip = bm.verts.new((0, 0, z2))
        for k in range(4):
            bm.faces.new((anillo0[k], anillo0[(k + 1) % 4], anillo1[(k + 1) % 4], anillo1[k]))
            bm.faces.new((anillo1[k], anillo1[(k + 1) % 4], tip))
        bm.faces.new(list(reversed(anillo0)))
    p.parte(2, con_marca(punta))
    p.parte(3, cilindro(0.05, 0.03, 0.09, pos=(0, 0, -0.94), seg=7))  # regatón
    colores = {0: C['madera'], 1: C['cuero'], 2: C['metal'], 3: C['metal_osc']}
    def pintar(c, n, k):
        col = colores[k]
        if k == 2 and abs(n.x) > 0.6:
            col = mezcla(col, C['blanco'], 0.35)
        return col
    return malla('lanza', p, pintar)


def bomba():
    p = Pieza()
    p.parte(0, esfera_uv(0.25, pos=(0, 0, 0), u=18, v=12))
    p.parte(1, cilindro(0.085, 0.085, 0.09, pos=(0, 0, 0.21), seg=10))
    mecha = [(0, 0, 0.29), (0.02, 0.0, 0.36), (0.07, 0.01, 0.41), (0.13, 0.0, 0.43)]
    p.parte(2, tubo(mecha, 0.018, seg=5))
    p.parte(100, esfera(0.045, pos=(0.14, 0, 0.44), sub=1))  # chispa (luz)

    def pintar(c, n, k):
        if k == 0:
            # Brillo de dibujo arriba a la izquierda.
            return C['bomba_cl'] if (n.z > 0.55 and n.x < 0.1) else C['bomba']
        return {1: C['metal_osc'], 2: C['cuerda'], 100: C['chispa']}[k]
    return malla('bomba', p, pintar, mats=[mat_luz('chispa', '#ffd25a')], liso=True)


def botiquin():
    p = Pieza()
    p.parte(0, caja(0.52, 0.32, 0.36, pos=(0, 0, 0.18), bisel=0.03))
    p.parte(1, caja(0.07, 0.022, 0.22, pos=(0, -0.165, 0.18)))
    p.parte(1, caja(0.22, 0.022, 0.07, pos=(0, -0.165, 0.18)))
    p.parte(1, caja(0.07, 0.22, 0.022, pos=(0, 0, 0.365)))
    p.parte(1, caja(0.22, 0.07, 0.022, pos=(0, 0, 0.365)))
    p.parte(2, tubo([(-0.12, 0, 0.36), (-0.1, 0, 0.44), (0.1, 0, 0.44), (0.12, 0, 0.36)], 0.02, seg=5))
    return malla('botiquin', p, lambda c, n, k: {0: C['blanco'] if n.z > -0.5 else mezcla(C['blanco'], C['piedra'], 0.4), 1: C['rojo'], 2: C['metal_osc']}[k])

# ---------------------------------------------------------------- escenario (unidades del juego)


def plataforma():
    p = Pieza()
    p.parte(0, cilindro(0.85, 0.92, 0.22, seg=20))
    p.parte(1, cilindro(0.72, 0.72, 0.03, pos=(0, 0, 0.22), seg=20))
    p.parte(100, cilindro(0.86, 0.86, 0.035, pos=(0, 0, 0.17), seg=24))  # aro de luz
    for k in range(6):
        a = k * math.pi / 3
        p.parte(2, esfera(0.035, pos=(0.79 * math.cos(a), 0.79 * math.sin(a), 0.23), sub=1))
    colores = {0: C['acero_osc'], 1: C['acero'], 2: C['oro'], 100: C['holo']}
    return malla('plataforma', p, lambda c, n, k: mezcla(colores[k], C['bomba'], 0.3) if (k == 0 and n.z < 0.5) else colores[k], mats=[mat_luz('holo', '#5fe3d0')])


def obelisco():
    p = Pieza()
    p.parte(0, caja(3.2, 3.2, 0.5, pos=(0, 0, 0.25), bisel=0.06))
    p.parte(0, caja(2.9, 2.9, 0.3, pos=(0, 0, 0.65), bisel=0.04))
    def fuste(bm):
        b, t, z0, z1 = 1.25, 0.72, 0.8, 7.4
        abajo = [bm.verts.new((x * b, y * b, z0)) for x, y in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
        arriba = [bm.verts.new((x * t, y * t, z1)) for x, y in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
        for k in range(4):
            bm.faces.new((abajo[k], abajo[(k + 1) % 4], arriba[(k + 1) % 4], arriba[k]))
        bm.faces.new(list(reversed(abajo)))
        bm.faces.new(arriba)
    p.parte(1, con_marca(fuste))
    p.parte(2, caja(1.62, 1.62, 0.22, pos=(0, 0, 7.45)))
    def piramidion(bm):
        t, z0, z1 = 0.78, 7.56, 8.7
        base = [bm.verts.new((x * t, y * t, z0)) for x, y in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
        tip = bm.verts.new((0, 0, z1))
        for k in range(4):
            bm.faces.new((base[k], base[(k + 1) % 4], tip))
        bm.faces.new(list(reversed(base)))
    p.parte(3, con_marca(piramidion))
    # Runas de luz en las cuatro caras: una línea y glifos.
    for k in range(4):
        rot = Matrix.Rotation(k * math.pi / 2, 3, 'Z')
        for i, z in enumerate((1.6, 2.5, 3.3, 4.0, 4.6, 5.15, 5.65, 6.1)):
            ancho = 1.0 - (z - 0.8) / 6.6 * 0.42
            d = 1.25 - (z - 0.8) / 6.6 * 0.53 + 0.012
            w = (0.34 if i % 3 == 0 else 0.2) * ancho
            caras = p.parte(100, caja(w, 0.02, 0.09 if i % 2 else 0.15))
            vs = p.verts(caras)
            bmesh.ops.translate(p.bm, vec=(0.0, -d, z), verts=vs)
            bmesh.ops.rotate(p.bm, cent=(0, 0, 0), matrix=rot, verts=vs)
    colores = {0: C['piedra_osc'], 1: C['obelisco'], 2: C['oro'], 3: C['oro_cl'], 100: C['holo']}
    def pintar(c, n, k):
        col = colores[k]
        if k == 1:
            col = mezcla(C['obelisco_osc'], C['obelisco'], 0.4 + 0.6 * (c.z / 7.4))
        if k in (2, 3) and n.z < 0.3:
            col = mezcla(col, C['oro'], 0.6)
        return col
    return malla('obelisco', p, pintar, mats=[mat_luz('holo', '#5fe3d0')])


def roca(n_var):
    p = Pieza()
    sem = n_var * 3.1
    p.parte(0, esfera(1.0, pos=(0, 0, 0.35), sub=2, esc=(1, 0.92, 0.72), ruido=0.28, frec=1.2, semilla=sem))
    if n_var == 2:
        p.parte(0, esfera(0.55, pos=(0.7, -0.35, 0.15), sub=1, esc=(1, 1, 0.7), ruido=0.25, semilla=sem + 5))
    def pintar(c, n, k):
        col = mezcla(C['piedra_osc'], C['piedra_cl'], 0.35 + 0.5 * max(0.0, c.z) / 1.0)
        if n.z > 0.78 and (n_var + int(c.x * 3)) % 3 == 0:
            col = mezcla(col, C['musgo'], 0.7)
        return col
    return malla(f'roca_{n_var}', p, pintar)


def arbol(n_var):
    tronco = Pieza()
    alto = 1.9 if n_var != 2 else 1.4
    tronco.parte(0, cilindro(0.26, 0.13, alto, seg=7))
    for k in range(3):
        a = k * 2.1 + n_var
        tronco.parte(0, cilindro(0.11, 0.04, 0.42, pos=(0.2 * math.cos(a), 0.2 * math.sin(a), 0.02), seg=5,
                                 rot=Matrix.Rotation(math.radians(70), 3, Vector((-math.sin(a), math.cos(a), 0)))))
    t = malla(f'arbol_{n_var}', tronco, degradado(C['tronco'], C['tronco_osc'], 0, alto))
    copa = Pieza()
    if n_var == 2:  # pino: conos apilados
        for i, (r, z) in enumerate(((1.45, 1.1), (1.15, 2.0), (0.8, 2.85))):
            copa.parte(i, cilindro(r, 0.05, 1.35, pos=(0, 0, z), seg=9))
        base, oscuro = C['pino_cl'], C['pino']
        zmin, zmax = 1.1, 4.2
    else:
        blobs = ((1.35, (0, 0, alto + 0.9)), (1.0, (0.75, 0.3, alto + 0.5)), (0.95, (-0.6, -0.45, alto + 0.55)), (0.85, (0.1, -0.2, alto + 1.75)))
        if n_var == 1:
            blobs = ((1.5, (0, 0, alto + 1.0)), (1.05, (-0.7, 0.5, alto + 0.6)), (0.9, (0.55, -0.55, alto + 1.5)))
        for i, (r, pos) in enumerate(blobs):
            copa.parte(i, esfera(r, pos=pos, sub=2, ruido=0.12, frec=2.0, semilla=n_var * 7 + i))
        base, oscuro = C['hoja_cl'], C['hoja_osc']
        zmin, zmax = alto, alto + 2.8
    def pintar(c, n, k):
        col = mezcla(oscuro, base, 0.25 + 0.75 * (c.z - zmin) / (zmax - zmin))
        if n.z < -0.3:
            col = mezcla(col, oscuro, 0.5)
        return col
    cp = malla(f'arbol_{n_var}_copa', copa, pintar)
    cp.parent = t
    return t


def arbusto():
    p = Pieza()
    for i, (r, pos) in enumerate(((0.55, (0, 0, 0.32)), (0.42, (0.45, 0.15, 0.25)), (0.4, (-0.4, -0.1, 0.24)))):
        p.parte(i, esfera(r, pos=pos, sub=1, ruido=0.12, semilla=i * 3))
    return malla('arbusto', p, degradado(C['hoja_cl'], C['hoja_osc'], 0, 0.8))


def hierba():
    p = Pieza()
    def hojas(bm):
        for k in range(7):
            a = k * 2.4
            r = 0.05 + 0.06 * (k % 3)
            x, y = r * math.cos(a), r * math.sin(a)
            h = 0.22 + 0.1 * ((k * 7) % 3)
            inc = Vector((math.cos(a), math.sin(a), 0)) * 0.08
            v1 = bm.verts.new((x - 0.025 * math.sin(a), y + 0.025 * math.cos(a), 0))
            v2 = bm.verts.new((x + 0.025 * math.sin(a), y - 0.025 * math.cos(a), 0))
            v3 = bm.verts.new(Vector((x, y, h)) + inc)
            bm.faces.new((v1, v2, v3))  # una cara: el juego la dibuja por las dos
    p.parte(0, con_marca(hojas))
    return malla('hierba', p, lambda c, n, k: mezcla(C['hierba'], C['hierba_cl'], c.z / 0.3))


def flor():
    p = Pieza()
    p.parte(0, cilindro(0.012, 0.012, 0.22, seg=4))
    for k in range(5):
        a = k * 2 * math.pi / 5
        p.parte(1, esfera(0.035, pos=(0.04 * math.cos(a), 0.04 * math.sin(a), 0.23), sub=1, esc=(1, 1, 0.5)))
    p.parte(2, esfera(0.025, pos=(0, 0, 0.24), sub=1))
    return malla('flor', p, lambda c, n, k: {0: C['hierba'], 1: C['blanco'], 2: C['flor_b']}[k])


def puente():
    tabla = Pieza()
    tabla.parte(0, caja(0.34, 2.0, 0.07, pos=(0, 0, 0), bisel=0.015))
    for s in (1, -1):
        tabla.parte(1, esfera(0.018, pos=(0, s * 0.85, 0.036), sub=1))
    t = malla('puente_tabla', tabla, lambda c, n, k: mezcla(C['madera_cl'], C['madera_osc'], 0.45 if n.z < 0.5 else 0.0) if k == 0 else C['metal_osc'])
    poste = Pieza()
    poste.parte(0, cilindro(0.07, 0.06, 0.75, seg=6))
    poste.parte(1, cilindro(0.08, 0.08, 0.06, pos=(0, 0, 0.6), seg=6))
    malla('puente_poste', poste, lambda c, n, k: C['madera'] if k == 0 else C['cuerda'])
    return t


def mina():
    p = Pieza()
    p.parte(0, cilindro(0.34, 0.3, 0.09, seg=12))
    p.parte(1, cilindro(0.22, 0.22, 0.03, pos=(0, 0, 0.09), seg=12))
    p.parte(100, esfera_uv(0.07, pos=(0, 0, 0.12), u=8, v=6))
    return malla('mina', p, lambda c, n, k: {0: C['metal_osc'], 1: C['bomba'], 100: C['rojo']}[k], mats=[mat_luz('rojo', '#ff4a4a')])


def lapida():
    p = Pieza()
    def losa(bm):
        w, d, h = 0.32, 0.1, 0.55
        perfil = [(-w, 0), (w, 0), (w, h)] + [(w * math.cos(a), h + w * 0.75 * math.sin(a)) for a in [math.pi * k / 6 for k in range(1, 6)]] + [(-w, h)]
        fr = [bm.verts.new((x, -d, z)) for x, z in perfil]
        at = [bm.verts.new((x, d, z)) for x, z in perfil]
        bm.faces.new(list(reversed(fr)))
        bm.faces.new(at)
        m = len(perfil)
        for k in range(m):
            bm.faces.new((fr[k], fr[(k + 1) % m], at[(k + 1) % m], at[k]))
    p.parte(0, con_marca(losa))
    p.parte(1, caja(0.05, 0.03, 0.26, pos=(0, -0.11, 0.46)))
    p.parte(1, caja(0.18, 0.03, 0.05, pos=(0, -0.11, 0.52)))
    p.parte(2, esfera(0.42, pos=(0, -0.38, 0.0), sub=2, esc=(1, 0.75, 0.28), ruido=0.1))
    colores = {0: C['piedra_cl'], 1: C['piedra_osc'], 2: C['tierra']}
    return malla('lapida', p, lambda c, n, k: mezcla(colores[k], C['piedra_osc'], 0.3) if (k == 0 and n.y > 0.5) else colores[k])

# ---------------------------------------------------------------- KayKit


def importar(ruta, nombre, escala=1.0, mover=None, girar=None):
    antes = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=ruta)
    nuevos_ob = [o for o in bpy.data.objects if o not in antes]
    raiz = [o for o in nuevos_ob if o.parent is None]
    assert len(raiz) == 1, (ruta, [o.name for o in raiz])
    r = raiz[0]
    m = Matrix.Identity(4)
    if mover:
        m = Matrix.Translation(Vector(mover)) @ m
    if girar:
        m = girar.to_4x4() @ m
    m = Matrix.Scale(escala, 4) @ m
    # La transformación se aplica a la malla de la raíz; los hijos (la tapa) se recolocan igual.
    r.data.transform(m)
    for h in r.children:
        h.matrix_parent_inverse = Matrix.Identity(4)
        h.location = (m @ h.location.to_4d()).to_3d()
        h.scale = h.scale * escala
        h.data.transform(Matrix.Identity(4))
    r.name = nombre
    for h in r.children:
        h.name = nombre + '_tapa' if 'lid' in h.name else nombre + '_' + h.name
    return r


def main():
    os.makedirs(OUT, exist_ok=True)
    # Armas (escala del personaje).
    arco()
    lanza()
    bomba()
    botiquin()
    # Sartén: el mango hacia abajo y el fondo hacia delante (−Y); el origen, en el mango.
    importar(f'{RES}/pan_A.gltf', 'sarten', escala=0.95, mover=(0, 0.78, -0.12), girar=Matrix.Rotation(math.radians(-90), 3, 'X'))
    importar(f'{RES}/food_ingredient_bun.gltf', 'pan', escala=0.55)
    importar(f'{ADV}/arrow.gltf', 'flecha')
    importar(f'{ADV}/arrow_bundle.gltf', 'flechas')
    importar(f'{ADV}/quiver.gltf', 'carcaj')
    # Escenario (unidades del juego).
    importar(f'{DUN}/chest.glb', 'cofre', escala=0.55)
    importar(f'{DUN}/chest_gold.glb', 'cofre_bueno', escala=0.6)
    importar(f'{DUN}/torch_lit.gltf.glb', 'antorcha', escala=0.9)
    importar(f'{DUN}/barrel_small.gltf.glb', 'barril', escala=0.7)
    plataforma()
    obelisco()
    for k in range(3):
        roca(k)
        arbol(k)
    arbusto()
    hierba()
    flor()
    puente()
    mina()
    lapida()
    # Todo a su sitio: cada objeto en el origen (el juego los coloca).
    for o in bpy.data.objects:
        if o.parent is None:
            o.location = (0, 0, 0)
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/objetos.glb', export_format='GLB', export_vertex_color='ACTIVE',
                              export_apply=False, export_extras=False, export_yup=True)
    bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/objetos.blend')
    print('OBJETOS', sorted(o.name for o in bpy.data.objects if o.parent is None))


main()
