import { writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { avatarSvg } from '../packages/shared/src/game/avatar';

const SHOTS = 'e2e/.artifacts/screens';
const shot = (page: Page, name: string, fullPage = true) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });

/** Imagen de prueba (un retrato generado rasterizado) para subir como «foto». */
async function fakePhoto(seed: string, color: string): Promise<Buffer> {
  const svg = avatarSvg(seed, color).replace('viewBox="0 0 128 128"', 'viewBox="0 0 128 128" width="900" height="700" preserveAspectRatio="xMidYMid slice"');
  return sharp(Buffer.from(svg)).jpeg({ quality: 88 }).toBuffer();
}

async function registerViaUi(page: Page, username: string) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Los Juegos/ })).toBeVisible();
  await page.getByRole('link', { name: 'Crear cuenta' }).click();
  await page.getByLabel('Usuario').fill(username);
  await page.getByLabel('Contraseña').fill('contraseña-larga');
  await page.getByRole('button', { name: 'Crear cuenta' }).click();
  await expect(page.getByRole('heading', { name: `Hola, ${username}` })).toBeVisible();
}

test('dos amigos preparan una sala juntos en tiempo real y empieza el juego', async ({ browser }) => {
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const a = await ctxA.newPage();
  const b = await ctxB.newPage();

  // ── Portada y registro
  await a.goto('/');
  await a.waitForTimeout(1500);
  await shot(a, '01-inicio');
  await registerViaUi(a, 'Aremanky');
  await shot(a, '02-menu');

  // ── Biblioteca de fotos: subir, recortar y guardar
  await a.getByRole('link', { name: 'Fotos', exact: true }).click();
  await a.locator('input[type=file]').first().setInputFiles({ name: 'yo.jpg', mimeType: 'image/jpeg', buffer: await fakePhoto('aremanky', '#3f88c5') });
  await expect(a.getByRole('heading', { name: 'Ajusta tu foto' })).toBeVisible();
  await a.getByLabel('Nombre de la foto').fill('Retrato serio');
  await a.waitForTimeout(400);
  await shot(a, '03-recorte');
  await a.getByRole('button', { name: 'Guardar foto' }).click();
  await expect(a.getByText('Retrato serio')).toBeVisible();
  await expect(a.getByText('Predeterminada')).toBeVisible();
  await shot(a, '04-fotos');

  // ── Plantilla de personaje con la foto
  await a.getByRole('link', { name: 'Personajes', exact: true }).click();
  await a.getByRole('link', { name: 'Nuevo personaje' }).first().click();
  // El editor solo tiene Identidad y Apariencia (lo del juego antiguo ya no está).
  await expect(a.getByRole('tab')).toHaveText(['Identidad', 'Apariencia']);
  await a.getByLabel('Nombre del personaje').fill('Kael');
  await a.getByLabel('Epíteto (opcional)').fill('el Implacable');
  await a.getByRole('button', { name: 'VII Aserraderos' }).click();
  await shot(a, '06-editor-identidad');
  // Apariencia en el mapa: peinado, ropa y complemento elegidos a mano.
  await a.getByRole('tab', { name: 'Apariencia' }).click();
  // Desde la 0.9 la apariencia va por pestañas: «Cuerpo y ropa» (ropa y complemento) y «Pelo».
  await a.getByRole('group', { name: 'Ropa' }).getByRole('button', { name: 'Capa' }).click();
  await a.getByRole('group', { name: 'Complemento' }).getByRole('button', { name: 'Carcaj' }).click();
  await a.getByRole('tab', { name: 'Pelo', exact: true }).click();
  await a.getByRole('group', { name: 'Peinado' }).getByRole('button', { name: 'Trenza' }).click();
  await a.getByRole('radio', { name: 'Pelo 9' }).click();
  await shot(a, '06b-editor-apariencia');
  await a.locator('.appearance-head').screenshot({ path: `${SHOTS}/06c-figura.png` });
  await a.getByRole('button', { name: 'Guardar personaje' }).click();
  await expect(a.getByRole('heading', { name: 'Kael' })).toBeVisible();

  // ── Crear sala
  await a.getByRole('link', { name: 'Menú', exact: true }).click();
  await a.getByRole('link', { name: 'Crear sala' }).first().click();
  await shot(a, '08-crear-sala');
  await a.getByRole('button', { name: 'Crear sala' }).click();
  await expect(a.getByRole('heading', { name: 'Tablero de distritos' })).toBeVisible();
  const code = (await a.locator('.code-big').textContent())!.trim();
  expect(code).toMatch(/^[A-Z2-9]{6}$/);
  // La plantilla se aplica sola al entrar, con su distrito preferido
  await expect(a.locator('.slot.mine')).toBeVisible();

  // ── El amigo entra desde el móvil con el enlace de invitación
  await registerViaUi(b, 'Lucia');
  await b.goto(`/r/${code}`);
  await expect(b.getByText('Te han invitado a una sala')).toBeVisible();
  await b.getByRole('button', { name: 'Unirme a la sala' }).click();
  await expect(b.getByRole('tab', { name: /Sala \(2\// })).toBeVisible();
  await expect(a.locator('.prow')).toHaveCount(2);

  // ── Cualquiera añade bots
  await b.getByRole('button', { name: 'AÑADIR BOT' }).click();
  await expect(a.locator('.prow')).toHaveCount(3);
  await b.waitForTimeout(400);
  await b.getByRole('button', { name: 'AÑADIR BOT' }).click();
  await expect(a.locator('.prow')).toHaveCount(4);
  await expect(a.getByText('Lo añadió Lucia').first()).toBeVisible();

  // ── El anfitrión edita un bot que añadió la amiga (nombre); ella ve el cambio. «Otro al azar» lo cambia entero.
  await a.locator('.prow', { hasText: 'Lo añadió Lucia' }).first().locator('.prow-main').click();
  await expect(a.getByRole('tab', { name: 'Identidad' })).toBeVisible();
  await a.getByLabel('Nombre del personaje').fill('Bot Editado');
  await shot(a, '09-editor-bot');
  await a.getByRole('button', { name: 'Guardar cambios' }).click();
  await a.locator('.modal-foot').getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(b.getByText('Bot Editado').first()).toBeVisible();
  await a.locator('.prow', { hasText: 'Bot Editado' }).getByRole('button', { name: 'Otro al azar' }).click();
  await expect(b.getByText('Bot Editado')).toHaveCount(0);

  // ── La amiga crea su personaje en la sala y ocupa plaza
  await b.getByRole('tab', { name: 'Mi personaje' }).click();
  await b.getByRole('button', { name: 'Crear personaje' }).click();
  await b.getByLabel('Nombre del personaje').fill('Nara');
  await b.getByRole('button', { name: 'Femenino' }).click();
  await b.getByRole('button', { name: 'Guardar en la sala' }).click();
  await expect(b.locator('.mychar-name')).toHaveText('Nara');
  await b.getByRole('tab', { name: /Sala/ }).click();
  await b.locator('.slot.claimable').first().click();
  await expect(b.locator('.slot.mine')).toBeVisible();
  await shot(b, '10-sala-movil');

  // ── Chat de sala en tiempo real
  await b.getByRole('tab', { name: 'Chat' }).click();
  await b.getByLabel('Mensaje').fill('¡Que empiecen los juegos!');
  await b.getByRole('button', { name: 'Enviar' }).click();
  await expect(a.locator('.lobby-chat').getByText('¡Que empiecen los juegos!')).toBeVisible();
  await a.setViewportSize({ width: 1440, height: 1380 });
  await a.evaluate(() => window.scrollTo(0, 0));
  await a.waitForTimeout(500);
  await shot(a, '11-sala-escritorio', false);
  await a.setViewportSize({ width: 1440, height: 900 });
  await shot(b, '12-chat-movil');

  // ── Reconexión: recargar la página no saca de la sala ni pierde el personaje
  await b.reload();
  await expect(b.getByRole('tab', { name: /Sala \(4\// })).toBeVisible();
  await b.getByRole('tab', { name: 'Mi personaje' }).click();
  await expect(b.locator('.mychar-name')).toHaveText('Nara');

  // ── La sesión se recuerda en el mismo navegador
  const fresh = await ctxA.newPage();
  await fresh.goto('/');
  await expect(fresh).toHaveURL(/\/menu$/);
  await expect(fresh.getByText('Tus salas abiertas')).toBeVisible();
  await fresh.close();

  // ── Ambos se preparan: cuenta atrás de sala y empieza el juego de acción solo
  await b.getByRole('button', { name: 'Estoy listo' }).click();
  await a.getByRole('button', { name: 'Estoy listo' }).click();
  await expect(a.getByText(/Empieza en/)).toBeVisible();
  await expect(b.getByText(/Empieza en/)).toBeVisible();
  // Quedan huecos (la sala es de 12): el anfitrión decide si se rellenan con bots; aquí, que no.
  await expect(a.getByRole('heading', { name: '¿Rellenamos con bots?' })).toBeVisible({ timeout: 10_000 });
  await a.getByRole('button', { name: 'No, jugar con 4' }).click();
  await expect(a.getByRole('heading', { name: 'La Cosecha' })).toBeVisible({ timeout: 10_000 });
  await expect(a.locator('.accion-lienzo')).toBeVisible({ timeout: 15_000 });
  await expect(b.locator('.accion-lienzo')).toBeVisible({ timeout: 15_000 });
  await a.waitForTimeout(800);
  await shot(a, '13-juego', false);
  await shot(b, '13-juego-movil', false);
});
