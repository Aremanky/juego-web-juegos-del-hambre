import { randomUUID } from 'node:crypto';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { io, type Socket } from 'socket.io-client';
import { defaultCharacter } from '../packages/shared/src/schemas/character';

/** Fase 1 del rediseño: la prueba de acción en PC (teclado y ratón) y en el móvil (controles táctiles). */
const SHOTS = 'e2e/.artifacts/screens';
const shot = (page: Page, name: string) => page.screenshot({ path: `${SHOTS}/${name}.png` });

async function cuenta(ctx: BrowserContext, usuario: string): Promise<string> {
  const r = await ctx.request.post('/api/auth/register', { data: { username: usuario, displayName: usuario, password: 'contraseña-larga' } });
  expect(r.status()).toBe(201);
  const ck = (await ctx.cookies()).find((c) => c.name === 'ceniza_sid');
  expect(ck).toBeTruthy();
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

test('prueba de acción: dos humanos y bots en la arena, con teclado y con el joystick táctil', async ({ browser, baseURL }) => {
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const ckA = await cuenta(ctxA, 'Kael');
  const ckB = await cuenta(ctxB, 'Nara');
  // La sala se crea con el juego de siempre; el anfitrión elige la prueba de acción desde «Configurar».
  const sala = await ctxA.request.post('/api/rooms', { data: { name: 'Prueba de acción', config: { maxParticipants: 5 } } });
  expect(sala.status()).toBe(201);
  const code = (await sala.json()).room.code as string;

  // Los preparativos de la sala van por el socket (la sala ya tiene su propia prueba de punta a punta).
  const A = await conectar(baseURL!, ckA);
  const B = await conectar(baseURL!, ckB);
  await ack(A, 'room:join', { code });
  await ack(B, 'room:join', { code });
  await ack(A, 'lobby:setCharacter', { character: { ...defaultCharacter({ name: 'Kael', gender: 'M', color: '#3f88c5' }), district: 3 } });
  await ack(B, 'lobby:setCharacter', { character: { ...defaultCharacter({ name: 'Nara', gender: 'F', color: '#e0b03f' }), district: null } });
  for (let i = 0; i < 3; i++) {
    await ack(A, 'lobby:addBot', { cid: randomUUID() });
    await new Promise((r) => setTimeout(r, 320));
  }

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
  await expect(a.getByRole('button', { name: 'Prueba de acción (nuevo)' })).toHaveAttribute('aria-pressed', 'true');
  await shot(a, 'accion-00-configurar');
  await a.getByRole('button', { name: 'Guardar configuración' }).click();
  await expect(a.getByText(/Prueba de acción \(rediseño\)/)).toBeVisible();
  await expect(b.getByText(/Prueba de acción \(rediseño\)/)).toBeVisible();

  await ack(A, 'lobby:setReady', { ready: true });
  await ack(B, 'lobby:setReady', { ready: true });
  await expect(a.locator('.accion-lienzo')).toBeVisible({ timeout: 20_000 });
  await expect(b.locator('.accion-lienzo')).toBeVisible({ timeout: 20_000 });
  await expect(a.getByText(/Quieto en tu plataforma/)).toBeVisible();
  // En el móvil salen los controles táctiles; en el PC, no.
  await expect(b.getByRole('button', { name: 'Atacar' })).toBeVisible();
  await expect(a.getByRole('button', { name: 'Atacar' })).toHaveCount(0);
  const ini = await estado(a);
  expect(ini.modo).toBe('plataformas');
  expect(ini.yo.hp).toBe(8);
  await a.waitForTimeout(600);
  await shot(a, 'accion-01-plataformas');
  await shot(b, 'accion-01-plataformas-movil');

  // Gong y a moverse con el teclado.
  await expect.poll(async () => (await estado(a)).modo, { timeout: 15_000 }).toBe('juego');
  const pa = (await estado(a)).yo;
  await a.keyboard.down('KeyD');
  await a.waitForTimeout(700);
  await a.keyboard.up('KeyD');
  await expect.poll(async () => (await estado(a)).yo.x - pa.x, { timeout: 3000 }).toBeGreaterThan(1.5);
  await a.mouse.move(1000, 420);
  await a.mouse.down();
  await a.waitForTimeout(60);
  await a.mouse.up();
  await shot(a, 'accion-02-pc');

  // Y en el móvil, con el joystick (aparece donde se pone el dedo).
  const pb = (await estado(b)).yo;
  await b.mouse.move(90, 690);
  await b.mouse.down();
  await b.mouse.move(150, 690, { steps: 6 });
  await b.waitForTimeout(700);
  await shot(b, 'accion-02-movil');
  await b.mouse.up();
  await expect.poll(async () => {
    const y = (await estado(b)).yo;
    return Math.hypot(y.x - pb.x, y.y - pb.y);
  }, { timeout: 3000 }).toBeGreaterThan(1);

  // El anfitrión devuelve a todos a la sala: se vuelve a la preparación.
  await ack(A, 'accion:control', { cmd: 'sala' });
  await expect(a.locator('.accion-lienzo')).toHaveCount(0, { timeout: 10_000 });
  await expect(b.locator('.accion-lienzo')).toHaveCount(0, { timeout: 10_000 });
  expect(errores).toEqual([]);
  A.close();
  B.close();
});
