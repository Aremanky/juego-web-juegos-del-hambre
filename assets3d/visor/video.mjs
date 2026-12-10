// Graba una secuencia de animaciones del probador: node video.mjs "<query>" carpeta
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const require = createRequire(new URL('../../package.json', import.meta.url)); const { chromium } = require('playwright');
const [query, carpeta, ancho = '760', alto = '520'] = process.argv.slice(2);
fs.mkdirSync(carpeta, { recursive: true });
const raiz = path.dirname(new URL(import.meta.url).pathname);
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary' };
const srv = http.createServer((req, res) => { const f = path.join(raiz, decodeURIComponent(req.url.split('?')[0])); if (!f.startsWith(raiz) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'content-type': tipos[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(res); }).listen(0);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: Number(ancho), height: Number(alto) } });
await p.goto(`http://127.0.0.1:${srv.address().port}/index.html?${query}`);
await p.waitForFunction(() => window.listo === true, null, { timeout: 60000 });
const SEC = [['Unarmed_Idle', 1.0], ['Unarmed_Melee_Attack_Punch_A', 0.9], ['Unarmed_Melee_Attack_Punch_B', 1.0], ['Unarmed_Melee_Attack_Kick', 0.8], ['Dodge_Forward', 0.45], ['Running_A', 0.8], ['Throw', 1.0], ['Cheer', 1.3]];
const FPS = 15; let n = 0;
for (const [clip, dur] of SEC) {
  for (let t = 0; t < dur; t += 1 / FPS) {
    await p.evaluate(([c, s]) => window.pose(c, s), [clip, t]);
    await p.screenshot({ path: `${carpeta}/f${String(n++).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 90 });
  }
}
console.log('fotogramas', n);
await b.close(); srv.close();
