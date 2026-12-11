// Copia los modelos del juego al visor (visor/modelos/), que no se sube al repo.
import { cpSync, mkdirSync } from 'node:fs';
const origen = new URL('../../apps/web/public/modelos/', import.meta.url);
const destino = new URL('./modelos/', import.meta.url);
mkdirSync(destino, { recursive: true });
for (const f of ['personaje.glb', 'animaciones.glb', 'piezas.json', 'objetos.glb']) cpSync(new URL(f, origen), new URL(f, destino));
console.log('Modelos copiados a visor/modelos/');
