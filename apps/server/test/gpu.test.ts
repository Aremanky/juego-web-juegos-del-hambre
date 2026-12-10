import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { PIECE_PX } from '@ceniza/shared';
import { api, character, connect, register, resetDatabase, startServer, type TestServer, type TestUser } from './helpers';

let srv: TestServer;
let ana: TestUser;
let beto: TestUser;
let models: string;

/** PNG con transparencia del tamaño de la ranura: un círculo rojo sobre transparente. */
async function piecePng(px: number): Promise<Buffer> {
  const r = px / 3;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}"><circle cx="${px / 2}" cy="${px / 2}" r="${r}" fill="#a8282e"/></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

const upload = (cookie: string, slot: string, png: Buffer, label = 'Lobo') => {
  const fd = new FormData();
  fd.append('slot', slot);
  fd.append('label', label);
  fd.append('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'pieza.png');
  return api(srv.url, '/api/pieces', { method: 'POST', cookie, form: fd });
};

beforeAll(async () => {
  await resetDatabase();
  models = await mkdtemp(join(tmpdir(), 'ceniza-models-'));
  await mkdir(join(models, 'lib/ort'), { recursive: true });
  await writeFile(join(models, 'manifest.json'), JSON.stringify({ v: 1, at: 'ahora', models: { portraitStyle: { group: 'estilo', files: [] } } }));
  await writeFile(join(models, 'lib/ort/ort-wasm-simd-threaded.wasm'), Buffer.from([0, 97, 115, 109]));
  srv = await startServer({ modelsDir: models });
  ana = await register(srv.url, 'pintora');
  beto = await register(srv.url, 'miron');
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

describe('piezas generadas (GDD §5.9)', () => {
  let pieceId: string;

  it('se sube un PNG del tamaño de su ranura y la ve cualquiera con sesión', async () => {
    const r = await upload(ana.cookie, 'emblema', await piecePng(PIECE_PX.emblema));
    expect(r.status).toBe(201);
    pieceId = r.body.piece.id;
    expect(r.body.piece).toMatchObject({ slot: 'emblema', label: 'Lobo' });
    expect((await api(srv.url, '/api/pieces', { cookie: ana.cookie })).body.pieces).toHaveLength(1);
    const img = await fetch(`${srv.url}/api/pieces/${pieceId}.png`, { headers: { cookie: beto.cookie } });
    expect(img.status).toBe(200);
    expect(img.headers.get('content-type')).toBe('image/png');
    const meta = await sharp(Buffer.from(await img.arrayBuffer())).metadata();
    expect([meta.width, meta.height, meta.hasAlpha]).toEqual([PIECE_PX.emblema, PIECE_PX.emblema, true]);
    expect((await fetch(`${srv.url}/api/pieces/${pieceId}.png`)).status).toBe(401);
  });

  it('rechaza lo que no es de su ranura: otro tamaño, sin transparencia o que no es PNG', async () => {
    expect((await upload(ana.cookie, 'marca', await piecePng(PIECE_PX.emblema))).status).toBe(400);
    const opaque = await sharp({ create: { width: PIECE_PX.marca, height: PIECE_PX.marca, channels: 3, background: '#808080' } }).png().toBuffer();
    expect((await upload(ana.cookie, 'marca', opaque)).status).toBe(400);
    const jpg = await sharp({ create: { width: PIECE_PX.marca, height: PIECE_PX.marca, channels: 3, background: '#808080' } }).jpeg().toBuffer();
    expect((await upload(ana.cookie, 'marca', jpg)).status).toBe(400);
    expect((await upload(ana.cookie, 'sombrero', await piecePng(PIECE_PX.marca))).status).toBe(400);
  });

  it('un personaje solo lleva piezas suyas; al borrarla se quita de sus plantillas', async () => {
    const look = { decals: [{ id: pieceId, slot: 'emblema' as const, x: 0, y: 0 }] };
    const mine = await api(srv.url, '/api/characters', { method: 'POST', cookie: ana.cookie, body: { data: character({ name: 'Iria', look }) } });
    expect(mine.status).toBe(201);
    const theirs = await api(srv.url, '/api/characters', { method: 'POST', cookie: beto.cookie, body: { data: character({ name: 'Beto', look }) } });
    expect(theirs.status).toBe(400);
    expect((await api(srv.url, `/api/pieces/${pieceId}`, { method: 'DELETE', cookie: beto.cookie })).status).toBe(404);
    expect((await api(srv.url, `/api/pieces/${pieceId}`, { method: 'DELETE', cookie: ana.cookie })).status).toBe(200);
    const list = await api(srv.url, '/api/characters', { cookie: ana.cookie });
    const t = list.body.templates.find((x: { id: string }) => x.id === mine.body.template.id);
    expect(t.data.look.decals).toEqual([]);
    expect((await fetch(`${srv.url}/api/pieces/${pieceId}.png`, { headers: { cookie: ana.cookie } })).status).toBe(404);
  });
});

describe('piezas encargadas a quien presta su GPU en la sala (0.9.2)', () => {
  it('quien presta recibe la descripción ya armada y lo que devuelve se guarda en las piezas de quien la pidió', async () => {
    const r = await api(srv.url, '/api/rooms', { body: { name: 'Taller', config: { mapSize: 'pequeno' } }, cookie: ana.cookie });
    const code = r.body.room.code as string;
    const A = await connect(srv.url, ana.cookie);
    const B = await connect(srv.url, beto.cookie);
    expect((await A.emit('room:join', { code })).ok).toBe(true);
    expect((await B.emit('room:join', { code })).ok).toBe(true);
    // Sin nadie que preste la GPU para piezas, no se puede encargar.
    const none = await B.emit('compute:piece', { slot: 'gafas', desc: 'gafas de aviador' });
    expect(none.ok).toBe(false);
    expect((await A.emit('compute:caps', { lenguaje: false, pieza: true })).ok).toBe(true);
    const ok = await B.emit<{ ahead: number }>('compute:piece', { slot: 'gafas', desc: 'gafas de aviador' });
    expect(ok).toMatchObject({ ok: true, data: { ahead: 0 } });
    const job = await A.waitEvent('compute:job');
    expect(job).toMatchObject({ kind: 'pieza', slot: 'gafas', init: null });
    expect(job.prompt).toMatch(/^gafas de aviador, pair of glasses/);
    // Lo que devuelve quien presta pasa el mismo control que una subida.
    const png = (await piecePng(PIECE_PX.gafas)).toString('base64');
    expect((await A.emit('compute:result', { id: job.id, png })).ok).toBe(true);
    const done = await B.waitEvent('compute:pieceDone', 8000);
    expect(done).toMatchObject({ ok: true, piece: { slot: 'gafas', label: 'gafas de aviador' } });
    const mine = await api(srv.url, '/api/pieces', { cookie: beto.cookie });
    expect(mine.body.pieces.some((p: { id: string }) => p.id === done.piece.id)).toBe(true);
    A.close();
    B.close();
  });
});
