"""Piezas modeladas aquí (propias) para que cada opción del editor tenga su versión 3D.

Peinados (rizos, cresta, coleta, trenza), tocados (gorro, sombrero, pañuelo, corona, velo, laurel), gafas
(redondas, cuadradas, parche, antifaz, de taller), barbas (sombra, perilla, corta), bigotes (fino, poblado,
herradura), joyas (collar, pendientes, brazalete, brújula, colmillos, insignia, medalla) y complementos
(bufanda, mochila, carcaj, cinta).

Se ejecuta desde construir_base.py, después de la cabeza y los trajes: usa sus RIG, ROLES, COL, registrar,
a_hueso, unir y las mallas craneo y pelo_corto. Todo se coloca en coordenadas del mundo con el esqueleto en
reposo (Z arriba, la cara mira a −Y, la mano derecha está en −X) y luego se cuelga del hueso que toca.
"""
import math, random
import bmesh
from mathutils import Vector, Matrix

random.seed(7)
CC = Vector((0.0, -0.015, 1.68))   # centro de la cabeza
RC = Vector((0.45, 0.43, 0.46))    # semiejes de la cabeza
OJO = (0.205, -0.47, 1.61)         # delante del ojo izquierdo (+X); el derecho es el simétrico


# ------------------------------------------------------------------ construcción

def objeto(nombre, bm):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(nombre)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(nombre, me)
    COL.objects.link(o)
    return o


def pintar(o, rol, suave=True, t_fijo=None):
    """UV de toda la malla en la celda del rol; la altura recorre el degradado de la celda."""
    me = o.data
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    uv = me.uv_layers.active.data
    zs = [v.co.z for v in me.vertices] or [0.0]
    z0, z1 = min(zs), max(zs)
    cx, cy = ROLES[rol]
    for p in me.polygons:
        p.use_smooth = suave
        for li in p.loop_indices:
            z = me.vertices[me.loops[li].vertex_index].co.z
            t = t_fijo if t_fijo is not None else (0.5 if z1 - z0 < 1e-6 else (z - z0) / (z1 - z0))
            uv[li].uv = ((cx + 0.5) / 8, (cy + 0.06 + 0.88 * (0.15 + 0.7 * t)) / 4)
    return o


def parte(nombre, bm, rol, suave=True, t_fijo=None):
    return pintar(objeto(nombre, bm), rol, suave, t_fijo)


def esfera(c, r, sub=2):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
    r = Vector(r) if not isinstance(r, (int, float)) else Vector((r, r, r))
    bmesh.ops.scale(bm, vec=r, verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(c), verts=bm.verts)
    return bm


def girar(bm, matriz):
    bmesh.ops.transform(bm, matrix=matriz, verts=bm.verts)
    return bm


def hacia(eje):
    """Matriz que lleva +Z al eje dado."""
    return Vector((0, 0, 1)).rotation_difference(Vector(eje).normalized()).to_matrix().to_4x4()


def cono(base, punta, r1, r2=0.0, seg=10):
    base, punta = Vector(base), Vector(punta)
    d = punta - base
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r1, radius2=max(r2, 1e-4), depth=d.length)
    return girar(bm, Matrix.Translation((base + punta) / 2) @ hacia(d))


def toro(c, R1, r2, eje=(0, 0, 1), seg=28, lados=8, escala=(1, 1, 1)):
    bm = bmesh.new()
    filas = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        filas.append([bm.verts.new(((R1 + r2 * math.cos(b)) * math.cos(a) * escala[0], (R1 + r2 * math.cos(b)) * math.sin(a) * escala[1], r2 * math.sin(b) * escala[2]))
                      for b in (2 * math.pi * j / lados for j in range(lados))])
    for i in range(seg):
        for j in range(lados):
            bm.faces.new((filas[i][j], filas[(i + 1) % seg][j], filas[(i + 1) % seg][(j + 1) % lados], filas[i][(j + 1) % lados]))
    return girar(bm, Matrix.Translation(Vector(c)) @ hacia(eje))


def tubo(puntos, radios, lados=10):
    """Tubo cerrado a lo largo de una polilínea, con su radio en cada punto."""
    bm = bmesh.new()
    pts = [Vector(p) for p in puntos]
    anillos = []
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        u = d.cross(Vector((1, 0, 0)))
        if u.length < 1e-3:
            u = d.cross(Vector((0, 1, 0)))
        u.normalize()
        v = d.cross(u)
        anillos.append([bm.verts.new(p + (u * math.cos(2 * math.pi * k / lados) + v * math.sin(2 * math.pi * k / lados)) * radios[i]) for k in range(lados)])
    for a, b in zip(anillos, anillos[1:]):
        for k in range(lados):
            bm.faces.new((a[k], b[k], b[(k + 1) % lados], a[(k + 1) % lados]))
    bm.faces.new(anillos[0][::-1])
    bm.faces.new(anillos[-1])
    return bm


def caja(c, tam, giro=Matrix.Identity(4)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(tam), verts=bm.verts)
    return girar(bm, Matrix.Translation(Vector(c)) @ giro)


def bezier(p0, p1, p2, n):
    p0, p1, p2 = Vector(p0), Vector(p1), Vector(p2)
    return [p0 * (1 - t) ** 2 + p1 * 2 * t * (1 - t) + p2 * t * t for t in (i / (n - 1) for i in range(n))]


def casquete(c, r, sobra, grosor=0.03, sub=3):
    """Esfera (o elipsoide) sin los vértices que `sobra(p)` descarta, con grosor."""
    bm = esfera(c, r, sub)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if sobra(v.co)], context='VERTS')
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=grosor)
    return bm


def en_mundo(obj, nombre):
    """Copia de una malla en coordenadas del mundo, sin padre ni claves de forma."""
    o = obj.copy()
    o.data = obj.data.copy()
    o.name = nombre
    o.data.name = nombre
    COL.objects.link(o)
    if o.data.shape_keys:
        o.shape_key_clear()
    mw = obj.matrix_world.copy()
    o.parent = None
    o.data.transform(mw)
    o.matrix_world = Matrix.Identity(4)
    for k in list(o.keys()):
        del o[k]
    return o


def de_la_cara(nombre, dentro, hueco_extra=0.0, grosor=0.02):
    """Capa sobre las caras de la cabeza que cumplen `dentro(centro)`, despegada `hueco_extra` y con grosor."""
    cab = en_mundo(craneo, nombre)
    bm = bmesh.new()
    bm.from_mesh(cab.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not dentro(f.calc_center_median())], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    for v in bm.verts:
        v.co += v.normal * hueco_extra
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=grosor)
    bm.to_mesh(cab.data)
    bm.free()
    return cab


def pieza(partes, nombre, hueco, variante, hueso='head', **extra):
    o = unir(partes, nombre) if len(partes) > 1 else partes[0]
    o.name = nombre
    o.data.name = nombre
    a_hueso(o, hueso)
    registrar(o, hueco, variante, **extra)
    return o


def sobre_cabeza(d, k=1.0):
    """Punto de la superficie de la cabeza (elipsoide) en la dirección d, a k veces su radio."""
    d = Vector(d).normalized()
    s = 1.0 / math.sqrt((d.x / RC.x) ** 2 + (d.y / RC.y) ** 2 + (d.z / RC.z) ** 2)
    return CC + d * s * k


# ------------------------------------------------------------------ peinados

def base_corta(nombre, k=1.0):
    o = en_mundo(pelo_corto, nombre)
    if k != 1.0:
        o.data.transform(Matrix.Translation(CC) @ Matrix.Scale(k, 4) @ Matrix.Translation(-CC))
    return o


# Rizos: el corto de base y bucles redondos por encima (sin tapar la frente).
bucles = []
intentos = 0
while len(bucles) < 44 and intentos < 4000:
    intentos += 1
    d = Vector((random.gauss(0, 1), random.gauss(0, 1), random.gauss(0, 1))).normalized()
    if d.z < -0.1 or (d.y < -0.5 and d.z < 0.55) or (abs(d.x) > 0.8 and d.z < 0.15):
        continue
    if any((d - b).length < 0.26 for b in bucles):
        continue
    bucles.append(d)
partes = [base_corta('pelo_rizos', 0.97)]
for i, d in enumerate(bucles):
    r = 0.085 + random.random() * 0.03
    partes.append(parte(f'rizo_{i}', esfera(sobre_cabeza(d, 1.12), r, 2), 'pelo'))
pieza(partes, 'pelo_rizos', 'pelo', 'rizos')

# Cresta: hojas planas a lo largo de la línea del centro, de la frente a la nuca. Sin pelo de base (rapado).
partes = []
for i in range(8):
    th = math.radians(-50 + i * 17)
    d = Vector((0, math.sin(th), math.cos(th)))
    raiz = sobre_cabeza(d, 0.96)
    alto = 0.24 + 0.13 * math.sin(math.pi * (i + 0.5) / 8)
    punta = raiz + (d + Vector((0, 0.35, 0))).normalized() * alto
    bm = cono(raiz, punta, 0.11, 0.0, 10)
    bmesh.ops.scale(bm, vec=(0.6, 1, 1), verts=bm.verts, space=Matrix.Translation(-raiz))
    partes.append(parte(f'cresta_{i}', bm, 'pelo'))
pieza(partes, 'pelo_cresta', 'pelo', 'cresta')

# Coleta: el corto y una cola que cae desde la coronilla, con su lazo.
p = bezier((0, 0.44, 1.92), (0, 0.78, 1.8), (0, 0.66, 1.32), 9)
cola = parte('coleta_cola', tubo(p, [0.075, 0.095, 0.1, 0.095, 0.085, 0.07, 0.055, 0.035, 0.01], 10), 'pelo')
lazo = parte('coleta_lazo', toro((0, 0.47, 1.9), 0.075, 0.025, eje=(0, 1, 0.6)), 'cuerda')
pieza([base_corta('pelo_coleta'), cola, lazo], 'pelo_coleta', 'pelo', 'coleta')

# Trenza: el corto y una trenza de cuentas alternas por la espalda, con su lazo y su borla.
camino = bezier((0, 0.42, 1.78), (0, 0.66, 1.5), (0.06, 0.6, 1.05), 9)
partes = [base_corta('pelo_trenza')]
for i, q in enumerate(camino[:-1]):
    lado = 0.035 if i % 2 else -0.035
    r = 0.085 - i * 0.004
    partes.append(parte(f'trenza_{i}', esfera(q + Vector((lado, 0, 0)), (r, r * 0.9, r * 1.15), 2), 'pelo'))
fin = camino[-1]
partes.append(parte('trenza_lazo', toro(fin + Vector((0, 0, 0.07)), 0.05, 0.02, eje=(0, 0.3, 1)), 'cuerda'))
partes.append(parte('trenza_borla', cono(fin + Vector((0, 0, 0.06)), fin - Vector((0, 0, 0.1)), 0.05, 0.015), 'pelo'))
pieza(partes, 'pelo_trenza', 'pelo', 'trenza')


# ------------------------------------------------------------------ tocados

def corte_inclinado(z_frente, z_nuca):
    """Plano que baja de la frente a la nuca: sobra lo que queda por debajo."""
    return lambda q: q.z < z_frente + (z_nuca - z_frente) * (q.y + 0.5)


# Gorro de lana: casquete con vuelta y pompón.
cop = parte('gorro_copa', casquete((0, 0.01, 1.82), (0.56, 0.57, 0.6), corte_inclinado(1.93, 1.68), 0.035), 'sombrero')
vuelta = toro((0, 0.01, 1.82), 0.555, 0.06, eje=(0, -math.sin(math.radians(14)), math.cos(math.radians(14))), lados=10)
bmesh.ops.translate(vuelta, vec=(0, 0, -0.01), verts=vuelta.verts)
vuelta = parte('gorro_vuelta', vuelta, 'sombrero2')
pom = parte('gorro_pompon', esfera((0, 0.06, 2.43), 0.12, 2), 'sombrero2')
pieza([cop, vuelta, pom], 'sombrero_gorro', 'sombrero', 'gorro')

# Sombrero de ala ancha: copa, cinta y ala con el borde levantado.
copa = cono((0, 0, 2.0), (0, 0, 2.38), 0.5, 0.42, 20)
ala = bmesh.new()
bmesh.ops.create_circle(ala, cap_ends=True, segments=32, radius=0.98)
bmesh.ops.subdivide_edges(ala, edges=ala.edges[:], cuts=2, use_grid_fill=True)
for v in ala.verts:
    rr = math.hypot(v.co.x, v.co.y)
    v.co.z = 2.02 + max(0.0, rr - 0.7) ** 2 * 0.9
bmesh.ops.solidify(ala, geom=ala.faces[:], thickness=0.035)
cinta = cono((0, 0, 2.03), (0, 0, 2.12), 0.505, 0.49, 20)
inclina = Matrix.Translation(Vector((0, 0, 2.0))) @ Matrix.Rotation(math.radians(-7), 4, 'X') @ Matrix.Translation(Vector((0, 0, -2.0)))
partes = [parte('sombrero_copa', girar(copa, inclina), 'sombrero'), parte('sombrero_ala', girar(ala, inclina), 'sombrero'),
          parte('sombrero_cinta', girar(cinta, inclina), 'sombrero2')]
pieza(partes, 'sombrero_sombrero', 'sombrero', 'sombrero')

# Pañuelo: casquete ceñido que tapa la nuca, con nudo y dos puntas.
cas = parte('panuelo_tela', casquete((0, 0.0, 1.78), (0.53, 0.55, 0.57), corte_inclinado(1.9, 1.56), 0.025), 'sombrero')
nudo = parte('panuelo_nudo', esfera((0, 0.56, 1.62), (0.08, 0.06, 0.07), 2), 'sombrero')
puntas = [parte(f'panuelo_punta_{k}', cono((0.03 * s, 0.57, 1.6), (0.12 * s, 0.66, 1.34), 0.06, 0.01, 8), 'sombrero') for k, s in enumerate((1, -1))]
pieza([cas, nudo, *puntas], 'sombrero_panuelo', 'sombrero', 'panuelo')

# Corona: aro con cinco puntas rematadas y piedras.
aro = cono((0, 0, 2.13), (0, 0, 2.29), 0.43, 0.47, 24)
bmesh.ops.delete(aro, geom=[f for f in aro.faces if abs(f.normal.z) > 0.9], context='FACES_ONLY')
bmesh.ops.solidify(aro, geom=aro.faces[:], thickness=0.03)
partes = [parte('corona_aro', aro, 'oro')]
for k in range(5):
    a = 2 * math.pi * k / 5 - math.pi / 2
    b = Vector((math.cos(a) * 0.47, math.sin(a) * 0.47, 2.27))
    partes.append(parte(f'corona_punta_{k}', cono(b, b + Vector((math.cos(a) * 0.03, math.sin(a) * 0.03, 0.16)), 0.065, 0.0, 6), 'oro'))
    partes.append(parte(f'corona_bola_{k}', esfera(b + Vector((math.cos(a) * 0.03, math.sin(a) * 0.03, 0.17)), 0.028, 1), 'oro'))
    g = Vector((math.cos(a + math.pi / 5) * 0.465, math.sin(a + math.pi / 5) * 0.465, 2.21))
    partes.append(parte(f'corona_gema_{k}', esfera(g, (0.035, 0.035, 0.04), 1), 'gema', suave=False))
pieza(partes, 'sombrero_corona', 'sombrero', 'corona')

# Velo: tela sobre la cabeza que cae por detrás y por los lados, con la cara al aire.
def sin_cara(q):
    return (q.y < -0.18 and q.z < 2.02) or q.z < 1.66 and q.y < 0.05
velo = parte('velo_tela', casquete((0, 0.02, 1.8), (0.56, 0.57, 0.6), sin_cara, 0.02), 'tela')
cola = bmesh.new()
filas = []
for i in range(7):
    z = 1.82 - i * 0.1
    rr = 0.56 + i * 0.03
    filas.append([cola.verts.new((math.cos(a) * rr, 0.04 + math.sin(a) * rr, z)) for a in (math.radians(-20 + j * 220 / 12) for j in range(13))])
for f1, f2 in zip(filas, filas[1:]):
    for j in range(12):
        cola.faces.new((f1[j], f1[j + 1], f2[j + 1], f2[j]))
bmesh.ops.solidify(cola, geom=cola.faces[:], thickness=0.02)
pieza([velo, parte('velo_cola', cola, 'tela')], 'sombrero_velo', 'sombrero', 'velo')

# Laurel: aro fino con hojas a los lados que se juntan delante.
partes = [parte('laurel_aro', toro((0, 0.0, 1.95), 0.5, 0.016, eje=(0, -0.2, 1)), 'oro')]
for k in range(26):
    a = math.radians(-80 + (k // 2) * 26 + (13 if k % 2 else 0))
    lado = 1 if k < 13 else -1
    a = math.radians(-90) + lado * math.radians(15 + (k % 13) * 12)
    c = Vector((math.cos(a) * 0.5, math.sin(a) * 0.5, 1.95 + 0.1 * math.sin(a)))  # sigue la inclinación del aro (más bajo delante)
    hoja = esfera((0, 0, 0), (0.075, 0.032, 0.014), 1)
    tang = Vector((-math.sin(a), math.cos(a), 0)) * lado
    giro = tang.to_track_quat('X', 'Z').to_matrix().to_4x4() @ Matrix.Rotation(math.radians(35), 4, 'X' if k % 2 else 'Y')
    partes.append(parte(f'laurel_hoja_{k}', girar(hoja, Matrix.Translation(c + Vector((0, 0, 0.025 if k % 2 else -0.02))) @ giro), 'oro', suave=False))
pieza(partes, 'sombrero_laurel', 'sombrero', 'laurel')


# ------------------------------------------------------------------ gafas

def patillas(rol, z=1.63):
    return [parte(f'patilla_{s}', tubo([(0.3 * s, -0.45, z), (0.46 * s, -0.25, z), (0.47 * s, 0.0, z - 0.03)], [0.012, 0.012, 0.012], 6), rol) for s in (1, -1)]


def aros(nombre, forma, rol_aro='negro', rol_cristal='cristal'):
    partes = []
    for s in (1, -1):
        c = Vector((OJO[0] * s, OJO[1], OJO[2]))
        if forma == 'redondas':
            partes.append(parte(f'{nombre}_aro_{s}', toro(c, 0.09, 0.013, eje=(0, 1, 0), seg=24, lados=6), rol_aro))
            cr = bmesh.new()
            bmesh.ops.create_circle(cr, cap_ends=True, segments=20, radius=0.085)
        else:
            marco = bmesh.new()
            v = [marco.verts.new(q) for q in ((-0.1, -0.08, 0), (0.1, -0.08, 0), (0.1, 0.075, 0), (-0.1, 0.075, 0))]
            f = marco.faces.new(v)
            hecho = bmesh.ops.inset_individual(marco, faces=[f], thickness=0.022)
            bmesh.ops.delete(marco, geom=[f], context='FACES_ONLY')
            bmesh.ops.solidify(marco, geom=marco.faces[:], thickness=0.02)
            partes.append(parte(f'{nombre}_aro_{s}', girar(marco, Matrix.Translation(c) @ Matrix.Rotation(math.radians(90), 4, 'X')), rol_aro, suave=False))
            cr = bmesh.new()
            vv = [cr.verts.new(q) for q in ((-0.08, -0.06, 0), (0.08, -0.06, 0), (0.08, 0.055, 0), (-0.08, 0.055, 0))]
            cr.faces.new(vv)
        partes.append(parte(f'{nombre}_cristal_{s}', girar(cr, Matrix.Translation(c + Vector((0, 0.005, 0))) @ Matrix.Rotation(math.radians(90), 4, 'X')), rol_cristal, t_fijo=0.75))
    partes.append(parte(f'{nombre}_puente', tubo([(0.11, -0.475, 1.625), (0, -0.49, 1.64), (-0.11, -0.475, 1.625)], [0.012] * 3, 6), rol_aro))
    return partes + patillas(rol_aro)


pieza(aros('gafas_redondas', 'redondas'), 'gafas_redondas', 'gafas', 'redondas')
pieza(aros('gafas_cuadradas', 'cuadradas'), 'gafas_cuadradas', 'gafas', 'cuadradas')

# Parche en el ojo derecho y su cinta en diagonal.
parche = parte('parche_tapa', esfera((-OJO[0], -0.465, OJO[2]), (0.1, 0.03, 0.085), 2), 'negro')
cinta = parte('parche_cinta', toro((0, -0.015, 1.72), 0.465, 0.014, eje=(0.32, 0, 1), escala=(1, 0.96, 1)), 'negro')
pieza([parche, cinta], 'gafas_parche', 'gafas', 'parche')

# Antifaz: banda curva sobre los ojos con dos agujeros.
anti = bmesh.new()
cols, filas_n = 22, 6
rejilla = []
for i in range(filas_n):
    z = 1.53 + i * 0.033
    rejilla.append([anti.verts.new((math.sin(a) * 0.475, -math.cos(a) * 0.475 - 0.015, z)) for a in (math.radians(-62 + j * 124 / (cols - 1)) for j in range(cols))])
for i in range(filas_n - 1):
    for j in range(cols - 1):
        q = [rejilla[i][j], rejilla[i][j + 1], rejilla[i + 1][j + 1], rejilla[i + 1][j]]
        c = sum((v.co for v in q), Vector()) / 4
        if min((Vector((OJO[0] * s, -0.45, OJO[2])) - c).length for s in (1, -1)) < 0.07:
            continue
        anti.faces.new(q)
bmesh.ops.solidify(anti, geom=anti.faces[:], thickness=0.02)
pieza([parte('antifaz_banda', anti, 'negro'), parte('antifaz_cinta', toro((0, -0.015, 1.61), 0.465, 0.012), 'negro')], 'gafas_antifaz', 'gafas', 'antifaz')

# Gafas de taller: dos tubos con cristal, cinta de cuero alrededor de la cabeza.
partes = []
for s in (1, -1):
    c = Vector((OJO[0] * s, -0.47, OJO[2]))
    partes.append(parte(f'taller_tubo_{s}', cono(c + Vector((0, 0.03, 0)), c - Vector((0, 0.05, 0)), 0.095, 0.085, 14), 'metal'))
    cr = bmesh.new()
    bmesh.ops.create_circle(cr, cap_ends=True, segments=16, radius=0.08)
    partes.append(parte(f'taller_cristal_{s}', girar(cr, Matrix.Translation(c - Vector((0, 0.052, 0))) @ Matrix.Rotation(math.radians(90), 4, 'X')), 'cristal', t_fijo=0.8))
partes.append(parte('taller_cinta', toro((0, -0.015, 1.62), 0.475, 0.03, eje=(0, 0, 1), lados=6), 'cuero'))
partes.append(parte('taller_puente', tubo([(0.11, -0.48, 1.62), (0, -0.5, 1.63), (-0.11, -0.48, 1.62)], [0.02] * 3, 6), 'metal'))
pieza(partes, 'gafas_taller', 'gafas', 'taller')


# ------------------------------------------------------------------ barbas y bigotes

def es_labio(q):
    return abs(q.x) < 0.2 and 1.33 < q.z < 1.46 and q.y < -0.25


pieza([pintar(de_la_cara('barba_sombra', lambda q: q.z < 1.47 and q.y < 0.15 and not es_labio(q) and q.z > 1.23, 0.004, 0.006), 'barba')],
      'barba_sombra', 'barba', 'sombra')
pieza([pintar(de_la_cara('barba_corta', lambda q: q.z < 1.49 and q.y < 0.12 and not es_labio(q) and q.z > 1.22, 0.012, 0.035), 'barba')],
      'barba_corta', 'barba', 'corta')
perilla = de_la_cara('barba_perilla', lambda q: abs(q.x) < 0.14 and 1.22 < q.z < 1.35 and q.y < -0.2, 0.01, 0.04)
pieza([pintar(perilla, 'barba')], 'barba_perilla', 'barba', 'perilla')


def bigote(nombre, puntos, radios):
    return parte(nombre, tubo(puntos, radios, 8), 'pelo')


pieza([bigote('bigote_fino', [(-0.17, -0.44, 1.415), (-0.08, -0.48, 1.44), (0, -0.49, 1.445), (0.08, -0.48, 1.44), (0.17, -0.44, 1.415)], [0.006, 0.016, 0.018, 0.016, 0.006])],
      'bigote_fino', 'bigote', 'fino')
pieza([bigote('bigote_poblado', [(-0.2, -0.42, 1.4), (-0.11, -0.48, 1.435), (0, -0.5, 1.45), (0.11, -0.48, 1.435), (0.2, -0.42, 1.4)], [0.02, 0.04, 0.042, 0.04, 0.02])],
      'bigote_poblado', 'bigote', 'poblado')
herr = [bigote('herradura_arriba', [(-0.15, -0.46, 1.43), (0, -0.495, 1.45), (0.15, -0.46, 1.43)], [0.026, 0.03, 0.026])]
herr += [bigote(f'herradura_lado_{s}', [(0.15 * s, -0.46, 1.43), (0.19 * s, -0.43, 1.36), (0.2 * s, -0.4, 1.27)], [0.026, 0.024, 0.016]) for s in (1, -1)]
pieza(herr, 'bigote_herradura', 'bigote', 'herradura')


# ------------------------------------------------------------------ joyas

CUELLO = (0, -0.03, 1.2)
GIRO_CUELLO = (0, -0.38, 1)  # el collar baja por delante


def cordon(nombre, rol='oro', grosor=0.016):
    return parte(nombre, toro(CUELLO, 0.29, grosor, eje=GIRO_CUELLO, seg=32, lados=6), rol)


frente = Vector((0, -0.33, 1.1))
pieza([cordon('collar_cordon'), parte('collar_gema', esfera(frente, (0.045, 0.03, 0.055), 1), 'gema', suave=False),
       parte('collar_engaste', toro(frente, 0.05, 0.012, eje=(0, 1, 0)), 'oro')], 'joya_collar', 'joya', 'collar', hueso='chest')
pieza([parte(f'pendiente_{s}', toro((0.52 * s, 0.0, 1.34), 0.035, 0.01, eje=(1, 0, 0), lados=6), 'oro') for s in (1, -1)]
      + [parte(f'pendiente_bola_{s}', esfera((0.52 * s, 0.0, 1.3), 0.022, 1), 'gema') for s in (1, -1)], 'joya_pendientes', 'joya', 'pendientes')
pieza([parte('brazalete_aro', toro((-0.66, 0.0, 1.11), 0.088, 0.024, eje=(1, 0, 0), lados=6), 'oro')], 'joya_brazalete', 'joya', 'brazalete', hueso='lowerarm.r')
brujula = bmesh.new()
bmesh.ops.create_cone(brujula, cap_ends=True, cap_tris=False, segments=18, radius1=0.075, radius2=0.075, depth=0.03)
pieza([cordon('brujula_cordon', 'cuero', 0.012), parte('brujula_caja', girar(brujula, Matrix.Translation(frente + Vector((0, -0.01, -0.04))) @ hacia((0, -1, 0))), 'metal'),
       parte('brujula_aguja', cono(frente + Vector((0, -0.03, -0.08)), frente + Vector((0.0, -0.03, 0.0)), 0.012, 0.0, 4), 'pintura')], 'joya_brujula', 'joya', 'brujula', hueso='chest')
pieza([cordon('colmillos_cordon', 'cuero', 0.012)] + [parte(f'colmillo_{k}', cono(frente + Vector((0.07 * k, 0.0, 0.03)), frente + Vector((0.08 * k, -0.04, -0.09 + 0.02 * abs(k))), 0.024, 0.0, 6), 'blanco')
                                                      for k in (-1, 0, 1)], 'joya_colmillos', 'joya', 'colmillos', hueso='chest')
escudo = bmesh.new()
pts = [escudo.verts.new(q) for q in ((-0.06, 0, 0.06), (0.06, 0, 0.06), (0.06, 0, -0.01), (0, 0, -0.07), (-0.06, 0, -0.01))]
escudo.faces.new(pts)
bmesh.ops.solidify(escudo, geom=escudo.faces[:], thickness=0.02)
pieza([parte('insignia_escudo', girar(escudo, Matrix.Translation((0.17, -0.355, 1.06))), 'oro', suave=False)], 'joya_insignia', 'joya', 'insignia', hueso='chest')
medalla = bmesh.new()
bmesh.ops.create_cone(medalla, cap_ends=True, cap_tris=False, segments=18, radius1=0.07, radius2=0.07, depth=0.025)
pieza([cordon('medalla_cinta', 'ribete', 0.02), parte('medalla_disco', girar(medalla, Matrix.Translation(frente + Vector((0, -0.01, -0.05))) @ hacia((0, -1, 0))), 'oro')],
      'joya_medalla', 'joya', 'medalla', hueso='chest')


# ------------------------------------------------------------------ complementos

bufanda = [parte('bufanda_vuelta', toro((0, -0.02, 1.22), 0.3, 0.075, eje=(0, -0.2, 1), seg=24, lados=10), 'tela'),
           parte('bufanda_caida', tubo([(-0.16, -0.3, 1.2), (-0.2, -0.36, 1.0), (-0.21, -0.35, 0.82)], [0.07, 0.065, 0.06], 8), 'tela')]
for o in bufanda[1:]:
    o.data.transform(Matrix.Translation((-0.2, -0.35, 1.0)) @ Matrix.Scale(1.0, 4) @ Matrix.Translation((0.2, 0.35, -1.0)))
pieza(bufanda, 'accesorio_bufanda', 'accesorio', 'bufanda', hueso='chest')

morral = [parte('mochila_cuerpo', caja((0, 0.4, 0.96), (0.46, 0.24, 0.5)), 'cuero', suave=False),
          parte('mochila_tapa', caja((0, 0.4, 1.17), (0.48, 0.27, 0.14)), 'cuero2', suave=False),
          parte('mochila_bolsillo', caja((0, 0.53, 0.9), (0.28, 0.08, 0.22)), 'cuero2', suave=False)]
morral += [parte(f'mochila_correa_{s}', tubo([(0.17 * s, 0.3, 1.18), (0.2 * s, -0.05, 1.28), (0.2 * s, -0.33, 1.1), (0.18 * s, -0.3, 0.8)], [0.025] * 4, 6), 'cuero2') for s in (1, -1)]
pieza(morral, 'accesorio_mochila', 'accesorio', 'mochila', hueso='chest')

eje_carcaj = Matrix.Translation((0.05, 0.36, 1.0)) @ Matrix.Rotation(math.radians(-28), 4, 'Y')
carcaj = [parte('carcaj_tubo', girar(cono((0, 0, -0.32), (0, 0, 0.3), 0.1, 0.11, 14), eje_carcaj), 'cuero'),
          parte('carcaj_boca', girar(toro((0, 0, 0.3), 0.11, 0.02), eje_carcaj), 'cuero2')]
for k in range(4):
    x = (k - 1.5) * 0.045
    carcaj.append(parte(f'carcaj_flecha_{k}', girar(tubo([(x, 0.01 * k, 0.25), (x, 0.01 * k, 0.48)], [0.012, 0.012], 5), eje_carcaj), 'madera'))
    carcaj.append(parte(f'carcaj_pluma_{k}', girar(cono((x, 0.01 * k, 0.42), (x, 0.01 * k, 0.54), 0.03, 0.0, 4), eje_carcaj), 'blanco', suave=False))
carcaj.append(parte('carcaj_correa', toro((0, -0.02, 0.98), 0.36, 0.02, eje=(0.75, 0, 1), escala=(1, 0.9, 1), lados=5), 'cuero2'))
pieza(carcaj, 'accesorio_carcaj', 'accesorio', 'carcaj', hueso='chest')

cinta = [parte('cinta_aro', toro((0, -0.015, 1.86), 0.5, 0.03, eje=(0, 0.22, 1), lados=6), 'ribete')]
cinta += [parte(f'cinta_punta_{s}', cono((0.03 * s, 0.5, 1.9), (0.1 * s, 0.62, 1.66), 0.035, 0.01, 6), 'ribete') for s in (1, -1)]
pieza(cinta, 'accesorio_cinta', 'accesorio', 'cinta')

print('PIEZAS EXTRA', len([p for p in PIEZAS if p['hueco'] in ('gafas', 'joya', 'accesorio', 'bigote')]), 'complementos')
