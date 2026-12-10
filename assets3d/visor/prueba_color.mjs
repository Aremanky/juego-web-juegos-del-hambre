import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const require = createRequire(new URL('../../package.json', import.meta.url)); const { chromium } = require('playwright');
const raiz = path.dirname(new URL(import.meta.url).pathname);
const srv = http.createServer((q, s) => { const f = path.join(raiz, q.url.split('?')[0]); if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : 'text/javascript' }); fs.createReadStream(f).pipe(s); }).listen(0);
for (const args of [['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], ['--use-gl=angle', '--use-angle=swiftshader-webgl']]) {
  const b = await chromium.launch({ channel: 'chrome', headless: true, args });
  const p = await b.newPage(); await p.goto(`http://127.0.0.1:${srv.address().port}/prueba_color.html`);
  await p.waitForFunction(() => window.listo); console.log(args.join(' '), '→', await p.evaluate(() => window.res), '(esperado 2f 5d 6b ff en los dos)');
  await b.close();
}
srv.close();
