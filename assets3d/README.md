# Assets 3D de los tributos

Estilo: tributos «cabezones», sombreado de dibujos (toon) con contorno, cámara diagonal. Base CC0 retocada.

## Qué hay

| Ruta | Contenido |
|---|---|
| `blender/construir_base.py` | Construye el kit desde KayKit Adventurers (CC0): cabeza propia cerrada, rasgos sueltos (ojos, cejas, nariz, boca, orejas), peinados, trajes, sombreros y UV reasignadas a la paleta de roles 8×4. |
| `blender/personaje.blend` | Escena resultante, para retocar a mano. |
| `blender/ver_glb.py`, `render_vistas.py`, `celdas.py`, `partes.py`, `bordes.py`, `coincide.py` | Inspección y análisis. |
| `../apps/web/public/modelos/` | Lo que usa el juego: `personaje.glb` (piezas, sin animaciones), `animaciones.glb` (esqueleto + 76 animaciones), `piezas.json` (roles y piezas por hueco/variante). |
| `visor/` | Probador en Three.js: `personaje.js` monta un tributo a partir de un `Look` (paleta por personaje, toon, contorno, rasgos continuos). |
| `muestras/` | Muestra de estilo aprobada y vídeo de animaciones. |
| `licencias/` | Licencia del pack base (CC0). |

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

Resto de peinados, trajes, gorros, gafas, joyas, guantes, barbas y bigotes, bocas, marcas, formas de cara, complexión por huesos, animaciones propias, armas, objetos y escenario, personaje desde foto e integración en el juego y el editor. Detalle en `PROGRESO.md`.
