// Captura del probador en Chrome sin ventana: node foto.mjs "<query>" salida.png [ancho] [alto] [página]
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(new URL('../../package.json', import.meta.url));
const { chromium } = require('playwright');

const [query = '', salida = 'foto.png', ancho = '1400', alto = '700', pagina = 'index.html'] = process.argv.slice(2);
const raiz = path.dirname(new URL(import.meta.url).pathname);
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png' };
const srv = http.createServer((req, res) => {
  const f = path.join(raiz, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(raiz) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': tipos[path.extname(f)] ?? 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(0);
const puerto = srv.address().port;
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: Number(ancho), height: Number(alto) }, deviceScaleFactor: 1 });
const errores = [];
p.on('pageerror', (e) => errores.push(e.message));
p.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });
await p.goto(`http://127.0.0.1:${puerto}/${pagina}?${query}`);
await p.waitForFunction(() => window.listo === true, null, { timeout: 60000 }).catch(() => {});
await p.screenshot({ path: salida });
if (errores.length) console.log('ERRORES:\n' + errores.join('\n'));
console.log('ok', salida);
await b.close();
srv.close();
