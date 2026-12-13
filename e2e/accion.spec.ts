import { randomUUID } from 'node:crypto';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { io, type Socket } from 'socket.io-client';
import { defaultCharacter } from '../packages/shared/src/schemas/character';
import { pasarCeremonia } from './ceremonia-util';

/** El juego de acción en PC (teclado y ratón) y en el móvil (controles táctiles), y lo que queda al acabar un episodio. */
const SHOTS = 'e2e/.artifacts/screens';
const shot = (page: Page, name: string) => page.screenshot({ path: `${SHOTS}/${name}.png` });

async function cuenta(ctx: BrowserContext, usuario: string): Promise<string> {
  const r = await ctx.request.post('/api/auth/register', { data: { username: usuario, displayName: usuario, password: 'contraseña-larga' } });
  expect(r.status()).toBe(201);
  const ck = (await ctx.cookies()).find((c) => c.name === 'ceniza_sid');
  expect(ck).toBeTruthy();
  return `ceniza_sid=${ck!.value}`;
}

/**
 * Entra con una cuenta que ya existe (la de la primera prueba) y, si no existe, la crea: la tanda E2E comparte el
 * límite de registros (5 cada 10 minutos).
 */
async function entrar(ctx: BrowserContext, usuario: string): Promise<string> {
  const r = await ctx.request.post('/api/auth/login', { data: { username: usuario, password: 'contraseña-larga' } });
  if (r.status() !== 200) return cuenta(ctx, usuario);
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

test('juego de acción: dos humanos y bots en la arena, con teclado y con el joystick táctil', async ({ browser, baseURL }) => {
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const ckA = await cuenta(ctxA, 'Kael');
  const ckB = await cuenta(ctxB, 'Nara');
  // El anfitrión cambia las opciones de la sala desde «Configurar».
  const sala = await ctxA.request.post('/api/rooms', { data: { name: 'Arena de pruebas', config: { maxParticipants: 5 } } });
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
  await a.getByRole('group', { name: 'Muro' }).getByRole('button', { name: 'Lento' }).click();
  await expect(a.getByRole('group', { name: 'Muro' }).getByRole('button', { name: 'Lento' })).toHaveAttribute('aria-pressed', 'true');
  await shot(a, 'accion-00-configurar');
  await a.getByRole('button', { name: 'Guardar configuración' }).click();
  await expect(a.getByText(/Arena normal, muro lento/)).toBeVisible();
  await expect(b.getByText(/Arena normal, muro lento/)).toBeVisible();

  const ceremonia = pasarCeremonia(A, B);
  await ack(A, 'lobby:setReady', { ready: true });
  await ack(B, 'lobby:setReady', { ready: true });
  // Antes del episodio, la Cosecha y la Entrevista (sus pruebas están en ceremonia.spec.ts).
  await ceremonia;
  await expect(a.locator('.accion-lienzo')).toBeVisible({ timeout: 20_000 });
  await expect(b.locator('.accion-lienzo')).toBeVisible({ timeout: 20_000 });
  await expect(a.getByText(/Quieto en tu plataforma/)).toBeVisible();
  // Sin gráfica que acelere el 3D (el Chrome de las pruebas), se avisa y se juega en 2D.
  await expect(a.getByText(/se juega en la vista 2D sencilla/)).toBeVisible();
  await a.getByRole('button', { name: 'Entendido' }).click();
  await expect(a.getByText(/se juega en la vista 2D sencilla/)).toHaveCount(0);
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

test('al acabar un episodio se guarda: logros, resumen, encuesta e historial', async ({ browser, baseURL }) => {
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const ckA = await entrar(ctxA, 'Kael');
  const ckB = await entrar(ctxB, 'Nara');
  const sala = await ctxA.request.post('/api/rooms', { data: { name: 'Arena del resumen', config: { maxParticipants: 2 } } });
  const code = (await sala.json()).room.code as string;
  const A = await conectar(baseURL!, ckA);
  const B = await conectar(baseURL!, ckB);
  await ack(A, 'room:join', { code });
  await ack(B, 'room:join', { code });
  await ack(A, 'lobby:setCharacter', { character: { ...defaultCharacter({ name: 'Orla', gender: 'F', color: '#b23a3f' }), district: 2 } });
  await ack(B, 'lobby:setCharacter', { character: { ...defaultCharacter({ name: 'Bram', gender: 'M', color: '#4b7bb0' }), district: 5 } });
  const a = await ctxA.newPage();
  const errores: string[] = [];
  a.on('pageerror', (e) => errores.push(e.message));
  await a.goto(`/sala/${code}`);
  const ceremonia = pasarCeremonia(A, B);
  await ack(A, 'lobby:setReady', { ready: true });
  await ack(B, 'lobby:setReady', { ready: true });
  // Antes del episodio, la Cosecha y la Entrevista (sus pruebas están en ceremonia.spec.ts).
  await ceremonia;
  await expect(a.locator('.accion-lienzo')).toBeVisible({ timeout: 20_000 });
  await expect.poll(async () => (await estado(a)).modo, { timeout: 15_000 }).toBe('juego');
  // Bram se va: cae y Orla gana sin bajas ni armas.
  await ack(B, 'room:leave', {});
  await expect(a.getByRole('heading', { name: 'Orla gana' })).toBeVisible({ timeout: 10_000 });
  // El panel final aparece con un fundido (empieza a los 0,9 s).
  await a.waitForTimeout(1400);
  await expect(a.getByText('Logros nuevos')).toBeVisible({ timeout: 10_000 });
  await expect(a.locator('.ep-unlocked').getByText('Campeón', { exact: true })).toBeVisible();
  await expect(a.locator('.ep-unlocked').getByText('Sombra', { exact: true })).toBeVisible();
  await a.getByRole('button', { name: 'Encuesta (medio minuto)' }).click();
  await a.getByRole('group', { name: '¿Cuándo te aburriste?' }).getByRole('button', { name: 'No me aburrí' }).click();
  await a.getByRole('group', { name: '¿Entendiste por qué caíste?' }).getByRole('button', { name: 'No caí' }).click();
  await a.getByRole('group', { name: '¿Qué tal la duración del episodio?' }).getByRole('button', { name: 'Corta' }).click();
  await a.getByRole('group', { name: '¿Volverías a jugar?' }).getByRole('button', { name: 'Sí' }).click();
  await shot(a, 'accion-03-final');
  await a.getByRole('button', { name: 'Enviar' }).click();
  await expect(a.getByText(/Gracias por contar qué tal/)).toBeVisible();
  const resumen = await a.getByRole('link', { name: 'Ver el resumen' }).getAttribute('href');
  expect(resumen).toMatch(/^\/partidas\/[0-9a-f-]{36}$/);

  // El resumen y el historial (en otra pestaña: la sala sigue).
  const h = await ctxA.newPage();
  h.on('pageerror', (e) => errores.push(`resumen: ${e.message}`));
  await h.goto(resumen!);
  await expect(h.getByRole('heading', { name: 'Arena del resumen · episodio 1' })).toBeVisible();
  await expect(h.locator('.ep-table tbody tr')).toHaveCount(2);
  await expect(h.locator('.ep-table tbody tr').nth(1)).toContainText('abandonó');
  await expect(h.getByText(/Gracias por contar qué tal/)).toBeVisible();
  await shot(h, 'accion-04-resumen');
  await h.goto('/historial');
  await expect(h.getByRole('heading', { name: 'Historial' })).toBeVisible();
  await expect(h.locator('.hist-tile').first()).toContainText('1');
  await expect(h.locator('.ach.owned')).toHaveCount(3);
  await expect(h.getByRole('link', { name: /Arena del resumen/ })).toBeVisible();
  await shot(h, 'accion-05-historial');
  expect(errores).toEqual([]);
  A.close();
  B.close();
});
