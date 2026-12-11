import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { register, resetDatabase, startServer, type TestServer, type TestUser } from './helpers';

let srv: TestServer;
let ana: TestUser;
let models: string;

beforeAll(async () => {
  await resetDatabase();
  models = await mkdtemp(join(tmpdir(), 'ceniza-models-'));
  await mkdir(join(models, 'lib/ort'), { recursive: true });
  await writeFile(join(models, 'manifest.json'), JSON.stringify({ v: 1, at: 'ahora', models: { portraitStyle: { group: 'estilo', files: [] } } }));
  await writeFile(join(models, 'lib/ort/ort-wasm-simd-threaded.wasm'), Buffer.from([0, 97, 115, 109]));
  srv = await startServer({ modelsDir: models });
  ana = await register(srv.url, 'pintora');
});

afterAll(async () => {
  await srv.close();
});

describe('modelos de la GPU en /models (GDD §17)', () => {
  it('solo con sesión; el manifiesto se revalida y los .wasm van con su tipo', async () => {
    expect((await fetch(`${srv.url}/models/manifest.json`)).status).toBe(401);
    const m = await fetch(`${srv.url}/models/manifest.json`, { headers: { cookie: ana.cookie } });
    expect(m.status).toBe(200);
    expect(m.headers.get('cache-control')).toContain('no-cache');
    expect(((await m.json()) as { models: Record<string, { group: string }> }).models.portraitStyle.group).toBe('estilo');
    const w = await fetch(`${srv.url}/models/lib/ort/ort-wasm-simd-threaded.wasm`, { headers: { cookie: ana.cookie } });
    expect(w.status).toBe(200);
    expect(w.headers.get('content-type')).toContain('application/wasm');
    // Lo que no está da 404 (no la página de la web).
    expect((await fetch(`${srv.url}/models/nada.onnx`, { headers: { cookie: ana.cookie } })).status).toBe(404);
  });
});
