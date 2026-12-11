# Assets 3D de los tributos

Estilo: tributos «cabezones», sombreado de dibujos (toon) con contorno, cámara diagonal. Base CC0 retocada.

## Qué hay

| Ruta | Contenido |
|---|---|
| `blender/construir_base.py` | Construye el kit desde KayKit Adventurers (CC0): cabeza propia cerrada, rasgos sueltos (ojos, cejas, nariz, boca, orejas), peinados, trajes, sombreros y UV reasignadas a la paleta de roles 8×4. |
| `blender/piezas_extra.py` | Piezas propias para el resto del editor (lo ejecuta `construir_base.py`): peinados, tocados, gafas, barbas, bigotes, joyas y complementos. |
| `blender/personaje.blend` | Escena resultante, para retocar a mano. |
| `blender/construir_objetos.py` | Construye `objetos.glb`: sartén, pan, cofres, flechas y carcaj de los packs CC0 de KayKit (cocina, mazmorra, aventureros) y, modelados en el script, arco, lanza, bomba, botiquín, plataforma, Obelisco, rocas, árboles (copa aparte para aclararla), arbusto, hierba, flor, puente, mina y lápida. |
| `blender/objetos.blend` | Escena de los objetos, para retocar a mano. |
| `blender/ver_glb.py`, `render_vistas.py`, `celdas.py`, `partes.py`, `bordes.py`, `coincide.py` | Inspección y análisis. |
| `../apps/web/public/modelos/` | Lo que usa el juego: `personaje.glb` (piezas, sin animaciones), `animaciones.glb` (esqueleto + 76 animaciones), `piezas.json` (roles y piezas por hueco/variante) y `objetos.glb` (armas, objetos y escenario). |
| `../apps/web/src/features/accion/tres/` | El 3D de la partida (Three.js): `kit` carga los modelos, `tributo` monta y anima cada tributo, `escenario` construye la arena y el valle, `render3d` lo junta con cámara, sombras y partículas, `capa` dibuja nombres y textos encima. |
| `../apps/web/qa/escena3d.html` | Banco de pruebas visual con `npm run dev` (rejilla de poses, focos en el lago, la cascada o el puente). |
| `visor/` | Probador en Three.js: `personaje.js` monta un tributo a partir de un `Look` (paleta por personaje, toon, contorno, rasgos continuos). |
| `muestras/` | Muestra de estilo aprobada y vídeo de animaciones. |
| `licencias/` | Licencias de los packs de KayKit usados (todos CC0). |

## Regenerar los objetos

```bash
KAYKIT_BASE=/ruta/con/los/tres/packs blender -b -P blender/construir_objetos.py -- salida
cp salida/objetos.glb ../apps/web/public/modelos/
```

## Regenerar el kit

```bash
# Blender 4.2+ (o el módulo bpy). KAYKIT_DIR apunta al pack descomprimido.
KAYKIT_DIR=/ruta/kaykit-character-pack-adventures-1.0 \
  blender -b -P blender/construir_base.py -- salida
cp salida/{personaje.glb,animaciones.glb,piezas.json} ../apps/web/public/modelos/
```

## Probar el visor

```bash
cd visor && npm install && npm run preparar
npx serve .   # o cualquier servidor estático; abrir index.html
npm run foto  # captura sin ventana (usa Playwright del monorepo)
```

Parámetros de `index.html`: `vista=juego|retrato|cenital`, `anim`, `t`, `quien`, `giro`, `sinluz`.

## Pendiente

Marcas (cicatriz, pecas, tatuajes…) y pelo paramétrico en 3D, más trajes propios y animaciones propias (llevar, nadar, burlas, poses). Detalle en `PROGRESO.md`.
