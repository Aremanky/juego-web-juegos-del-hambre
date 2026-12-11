import { randomUUID } from 'node:crypto';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { io, type Socket } from 'socket.io-client';
import { defaultCharacter } from '../packages/shared/src/schemas/character';

/** Fase 2, bloque 1: la partida de acción se dibuja en 3D (tributos, escenario, armas) en PC y en el móvil. */
const SHOTS = 'e2e/.artifacts/screens';
const shot = (page: Page, name: string) => page.screenshot({ path: `${SHOTS}/${name}.png` });

// Sin GPU en la máquina de pruebas: WebGL por software.
test.use({ launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } });

async function cuenta(ctx: BrowserContext, usuario: string): Promise<string> {
  const datos = { username: usuario, displayName: usuario, password: 'contraseña-larga' };
  let r = await ctx.request.post('/api/auth/register', { data: datos });
  // La tanda E2E comparte la base de datos y el límite de registros (5 cada 10 minutos): si la cuenta ya existe
  // (la creó la prueba de la fase 1) o se ha llegado al límite, se entra con ella.
  if (r.status() === 409 || r.status() === 429) r = await ctx.request.post('/api/auth/login', { data: { username: usuario, password: datos.password } });
  expect([200, 201]).toContain(r.status());
  const ck = (await ctx.cookies()).find((c) => c.name === 'ceniza_sid');
  return `ceniza_sid=${ck!.value}`;
}

const conectar = (url: string, cookie: string) =>
  new Promise<Socket>((resolve, reject) => {
    const s = io(url, { transports: ['websocket'], extraHeaders: { cookie }, forceNew: true, reconnection: false });
    s.once('connect', () => resolve(s));
    s.once('connect_error', reject);
  });

async function ack(s: Socket, event: string, payload: unknown = {}) {
  const r = await s.timeout(8000).emitWithAck(event, payload);
  expect(r.ok, `${event}: ${JSON.stringify(r.error ?? null)}`).toBe(true);
  return r.data;
}

const estado = async (p: Page) => JSON.parse(await p.evaluate(() => (window as unknown as { render_game_to_text: () => string }).render_game_to_text()));

test('la partida de acción se ve en 3D en el PC y en el móvil', async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const ckA = await cuenta(ctxA, 'Kael');
  const ckB = await cuenta(ctxB, 'Nara');
  const sala = await ctxA.request.post('/api/rooms', { data: { name: 'Prueba 3D', config: { maxParticipants: 8 } } });
  const code = (await sala.json()).room.code as string;
  const A = await conectar(baseURL!, ckA);
  const B = await conectar(baseURL!, ckB);
  await ack(A, 'room:join', { code });
  await ack(B, 'room:join', { code });
  const kael = defaultCharacter({ name: 'Kael', gender: 'M', color: '#3f88c5' });
  const nara = defaultCharacter({ name: 'Nara', gender: 'F', color: '#c2263a' });
  await ack(A, 'lobby:setCharacter', { character: { ...kael, district: 3, look: { hairStyle: 'melena', beard: 'larga', brows: 'pobladas', outfitStyle: 'cruzada', hairColor: 2 } } });
  await ack(B, 'lobby:setCharacter', { character: { ...nara, district: null, look: { hairStyle: 'mono', outfitStyle: 'vestido', hat: 'gorro' } } });
  for (let i = 0; i < 6; i++) {
    await ack(A, 'lobby:addBot', { cid: randomUUID() });
    await new Promise((r) => setTimeout(r, 300));
  }
  // En la máquina de pruebas WebGL va por software y «automático» se quedaría en 2D: se pide el 3D a mano.
  await ctxA.addInitScript(() => localStorage.setItem('ceniza.accion.opciones', JSON.stringify({ graficos: 'alta' })));
  await ctxB.addInitScript(() => localStorage.setItem('ceniza.accion.opciones', JSON.stringify({ graficos: 'baja' })));
  const a = await ctxA.newPage();
  const b = await ctxB.newPage();
  const errores: string[] = [];
  a.on('pageerror', (e) => errores.push(`pc: ${e.message}`));
  b.on('pageerror', (e) => errores.push(`móvil: ${e.message}`));
  for (const p of [a, b]) {
    await p.goto(`/r/${code}`);
    await p.getByRole('button', { name: /sala/ }).first().click();
  }
  await a.getByRole('button', { name: 'Configurar' }).click();
  await a.getByRole('button', { name: 'Prueba de acción (nuevo)' }).click();
  await a.getByRole('button', { name: 'Guardar configuración' }).click();
  await ack(A, 'lobby:setReady', { ready: true });
  await ack(B, 'lobby:setReady', { ready: true });
  await expect(a.locator('.accion-lienzo')).toBeVisible({ timeout: 20_000 });

  // El 3D carga aparte: se espera a que dibuje en 3D en los dos.
  for (const p of [a, b]) await expect.poll(async () => (await estado(p)).graficos, { timeout: 60_000 }).toBe('3d');
  await a.waitForTimeout(1500);
  await shot(a, '3d-01-plataformas-pc');
  await shot(b, '3d-02-plataformas-movil');

  // Tras el gong: a por el cofre más cercano y a pelear.
  await expect.poll(async () => (await estado(a)).modo, { timeout: 30_000 }).toBe('juego');
  await a.mouse.move(900, 300);
  await a.keyboard.down('w');
  await a.waitForTimeout(1600);
  await shot(a, '3d-03-corriendo');
  await a.keyboard.up('w');
  await a.keyboard.press('Space');
  await a.waitForTimeout(150);
  await shot(a, '3d-04-rodando');
  await a.mouse.down();
  await a.waitForTimeout(120);
  await a.mouse.up();
  await a.waitForTimeout(120);
  await shot(a, '3d-05-punetazo');
  // Esperar a que haya peleas entre bots y fotos.
  for (let k = 0; k < 4; k++) {
    await a.waitForTimeout(5000);
    await shot(a, `3d-06-partida-${k}`);
  }
  await shot(b, '3d-07-movil-partida');
  const fin = await estado(a);
  expect(fin.graficos).toBe('3d');
  expect(errores, errores.join('\n')).toEqual([]);
  A.close();
  B.close();
});
