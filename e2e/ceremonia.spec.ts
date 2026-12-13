import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { io, type Socket } from 'socket.io-client';
import { defaultCharacter } from '../packages/shared/src/schemas/character';

/**
 * Fase 2, bloque 3: el patio y la galería de tiro de la sala de espera, «¿rellenar con bots?», la Cosecha con una
 * voluntaria y la Entrevista con su votación, en el PC (3D) y en el móvil.
 */
const SHOTS = 'e2e/.artifacts/screens';
const shot = (page: Page, name: string) => page.screenshot({ path: `${SHOTS}/${name}.png` });

/** Reutiliza las cuentas de las otras pruebas (la tanda comparte el límite de registros). */
async function entrar(ctx: BrowserContext, usuario: string): Promise<string> {
  let r = await ctx.request.post('/api/auth/login', { data: { username: usuario, password: 'contraseña-larga' } });
  if (r.status() !== 200) {
    r = await ctx.request.post('/api/auth/register', { data: { username: usuario, displayName: usuario, password: 'contraseña-larga' } });
    expect(r.status()).toBe(201);
  }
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

test('sala de espera, Cosecha y Entrevista: patio, galería, bots de relleno, voluntaria y votación', async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const ckA = await entrar(ctxA, 'Kael');
  const ckB = await entrar(ctxB, 'Nara');
  const sala = await ctxA.request.post('/api/rooms', { data: { name: 'La Cosecha', config: { maxParticipants: 4, fill: 'preguntar' } } });
  expect(sala.status()).toBe(201);
  const code = (await sala.json()).room.code as string;
  const A = await conectar(baseURL!, ckA);
  const B = await conectar(baseURL!, ckB);
  await ack(A, 'room:join', { code });
  await ack(B, 'room:join', { code });
  // Dos chicas: así una se puede presentar voluntaria por la otra.
  await ack(A, 'lobby:setCharacter', { character: { ...defaultCharacter({ name: 'Orla', gender: 'F', color: '#b23a3f' }), district: 2, look: { hairStyle: 'trenza', hat: 'sombrero' } } });
  await ack(B, 'lobby:setCharacter', { character: { ...defaultCharacter({ name: 'Nara', gender: 'F', color: '#e0b03f' }), district: 7 } });
  // El PC dibuja en 3D (en la máquina de pruebas WebGL va por software y «automático» se quedaría en 2D).
  await ctxA.addInitScript(() => localStorage.setItem('ceniza.accion.opciones', JSON.stringify({ graficos: 'alta', sonido: false })));

  const a = await ctxA.newPage();
  const b = await ctxB.newPage();
  const errores: string[] = [];
  a.on('pageerror', (e) => errores.push(`pc: ${e.message}`));
  b.on('pageerror', (e) => errores.push(`móvil: ${e.message}`));
  await a.goto(`/sala/${code}`);
  await b.goto(`/sala/${code}`);
  await b.getByRole('tab', { name: /Sala/ }).click();

  // ── El patio: la misma arena de la partida, sin final.
  await a.getByRole('button', { name: 'Salir al patio' }).click();
  await expect(a.getByRole('button', { name: 'Galería de tiro (30 s)' })).toBeVisible({ timeout: 15_000 });
  await expect(b.getByText('En el patio')).toBeVisible();
  await expect.poll(async () => (await estado(a)).yo?.vivo, { timeout: 15_000 }).toBe(true);
  await expect.poll(async () => (await estado(a)).graficos, { timeout: 60_000 }).toBe('3d');
  const antes = (await estado(a)).yo;
  await a.keyboard.down('d');
  await a.waitForTimeout(700);
  await a.keyboard.up('d');
  await expect.poll(async () => Math.abs((await estado(a)).yo.x - antes.x)).toBeGreaterThan(1);
  await shot(a, 'bloque3-01-patio');

  // ── La galería de tiro: cuatro muñecos que pasean; se dispara el arco hacia ellos.
  await a.getByRole('button', { name: 'Galería de tiro (30 s)' }).click();
  await expect(a.getByText('Galería de tiro', { exact: true })).toBeVisible();
  await expect.poll(async () => (await estado(a)).rivales.length).toBe(4);
  await expect.poll(async () => (await estado(a)).modo, { timeout: 8000 }).toBe('juego');
  await shot(a, 'bloque3-02-galeria');
  const centro = { x: 720, y: 450 };
  for (let i = 0; i < 6; i++) {
    // Apunta hacia el muñeco más cercano (aproximado: la cámara sigue al tirador) y suelta el arco cargado.
    const s = await estado(a);
    // La galería dura 6 s en las pruebas: al acabar se vuelve al patio (sin muñecos).
    if (!s.rivales?.length || !s.yo) break;
    const m = [...s.rivales].sort((p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - s.yo.x, p.y - s.yo.y) - Math.hypot(q.x - s.yo.x, q.y - s.yo.y))[0];
    const d = Math.hypot(m.x - s.yo.x, m.y - s.yo.y) || 1;
    await a.mouse.move(centro.x + ((m.x - s.yo.x) / d) * 200, centro.y + ((m.y - s.yo.y) / d) * 200);
    await a.mouse.down();
    await a.waitForTimeout(500);
    await a.mouse.up();
    await a.waitForTimeout(200);
  }
  await expect(a.getByText('Nota de los jueces')).toBeVisible({ timeout: 20_000 });
  await shot(a, 'bloque3-03-nota');
  const nota = Number(await a.locator('.acc-nota-n').textContent());
  expect(nota).toBeGreaterThanOrEqual(1);
  await a.getByRole('button', { name: 'Seguir en el patio' }).click();
  await a.locator('.acc-patio').getByRole('button', { name: 'Volver a la sala' }).click();
  await expect(a.getByText(`Nota ${nota}`).first()).toBeVisible();
  await expect(b.getByText(`Nota ${nota}`).first()).toBeVisible();

  // ── Empezar con huecos: el anfitrión decide.
  await a.getByRole('button', { name: 'Empezar ya' }).click();
  await expect(a.getByRole('heading', { name: '¿Rellenamos con bots?' })).toBeVisible();
  await b.getByRole('tab', { name: 'Mi personaje' }).click();
  await expect(b.getByText(/el anfitrión decide si se rellenan/)).toBeVisible();
  await shot(a, 'bloque3-04-rellenar');
  await a.getByRole('button', { name: 'Sí, añadir 2 bots' }).click();

  // ── La Cosecha: Nara se presenta voluntaria por Orla.
  await expect(a.getByRole('heading', { name: 'La Cosecha' })).toBeVisible({ timeout: 10_000 });
  await expect(b.getByRole('heading', { name: 'La Cosecha' })).toBeVisible();
  await b.getByRole('button', { name: '¡Me presento voluntaria!' }).first().click();
  await expect(a.getByText('Le sustituye Nara')).toBeVisible();
  await expect(a.locator('.cer-trib', { hasText: 'Orla' }).getByText(`Nota ${nota}`)).toBeVisible();
  await shot(a, 'bloque3-05-cosecha');
  await shot(b, 'bloque3-06-cosecha-movil');

  // ── La Entrevista: cada una responde y vota la otra.
  await expect(a.getByRole('heading', { name: 'La Entrevista' })).toBeVisible({ timeout: 15_000 });
  await a.getByLabel('Tu respuesta').fill('Una gallina de goma. Para negociar.');
  await a.getByRole('button', { name: 'Responder' }).click();
  await expect(a.getByText('Faltan 1 por responder.')).toBeVisible();
  await b.getByLabel('Tu respuesta').fill('Mi sartén, se llama Kevin');
  await b.getByRole('button', { name: 'Responder' }).click();
  await expect(a.getByText(/Vota la respuesta más graciosa/)).toBeVisible({ timeout: 10_000 });
  await shot(b, 'bloque3-07-votar-movil');
  await a.locator('button.cer-resp:not([disabled])', { hasText: 'Kevin' }).click();
  await b.locator('button.cer-resp:not([disabled])', { hasText: 'gallina' }).first().click();
  await expect(a.getByText('Favor del público')).toBeVisible({ timeout: 10_000 });
  await expect(a.getByText(/¡La más graciosa!/).first()).toBeVisible();
  await shot(a, 'bloque3-08-resultado');

  // ── Y el episodio, con los cuatro (dos bots de relleno) y los distritos cambiados.
  await expect(a.locator('.cer')).toHaveCount(0, { timeout: 15_000 });
  await expect.poll(async () => (await estado(a)).rivales.length, { timeout: 15_000 }).toBe(3);
  await expect(a.getByText(/en pie/)).toBeVisible();
  await shot(a, 'bloque3-09-episodio');
  expect(errores).toEqual([]);
  A.disconnect();
  B.disconnect();
  await ctxA.close();
  await ctxB.close();
});
