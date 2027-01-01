// El Taller comparte emblema y secciones con el Salón (UI1): un borrador se
// retoma donde se dejó y volver al menú no pierde lo escrito ni lo calla.
import { test, expect } from '@playwright/test';
import { registerInContext, uniqueUser } from './helpers.js';

const shot = (page, name) => process.env.TALLER_SHOTS && page.screenshot({ path: `${process.env.TALLER_SHOTS}/${name}.png` });

async function createDraft(context) {
  await registerInContext(context, { username: uniqueUser('dm'), displayName: 'DM E2E' });
  const { campaign } = await (await context.request.post('/api/campaigns', { data: { campaignType: 'campana' } })).json();
  return {
    id: campaign.id,
    read: async () => (await (await context.request.get(`/api/campaigns/${campaign.id}`)).json()).campaign,
  };
}

// Nada se pone encima: en su centro responde el propio control
async function expectReachable(locator) {
  await expect(locator).toBeInViewport({ ratio: 1 });
  expect(await locator.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  })).toBe(true);
}

async function tabTo(page, locator, limit = 60) {
  for (let step = 0; step < limit; step += 1) {
    if (await locator.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(locator).toBeFocused();
}

test('con teclado: el borrador vuelve a su paso, y el foco no se pierde al avanzar', async ({ page, context }) => {
  const { id } = await createDraft(context);
  await page.goto('/');
  const resume = page.getByRole('link', { name: 'Seguir preparando' });
  await expect(resume).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/campanas/${id}/taller/identidad`));
  await expect(page.getByLabel('Nombre *')).toBeFocused();
  await page.waitForTimeout(process.env.TALLER_SHOTS ? 500 : 0);
  await shot(page, 'taller-escritorio');

  // Un borrador intacto no tiene nada que guardar: deja pasar
  await tabTo(page, page.getByRole('link', { name: 'Lore y trama →' }));
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/taller\/lore/);
  await expect(page.locator('#taller-paso')).toBeFocused();

  const steps = page.getByRole('navigation', { name: 'Pasos del taller' });
  await steps.getByRole('link', { name: /Lore/ }).focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/taller\/reparto/);
  await expect(steps.getByRole('link', { name: /Reparto/ })).toBeFocused();
  // La dirección cambia antes que la pantalla, y solo se recuerda un paso ya mostrado
  await expect(steps.getByRole('link', { name: /Reparto/ })).toHaveAttribute('aria-current', 'page');

  // Menú principal y vuelta: sigue en Reparto
  await page.getByRole('link', { name: 'Menú principal' }).focus();
  await page.keyboard.press('Enter');
  await expect(resume).toBeVisible();
  await resume.press('Enter');
  await expect(page).toHaveURL(/taller\/reparto/);

  // Las secciones del Salón, con flechas
  const sections = page.getByRole('navigation', { name: 'Secciones del juego' });
  await sections.getByRole('link', { name: 'Campañas' }).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Salón de héroes' })).toBeVisible();
});

test('volver al menú guarda lo escrito y, si no puede, pregunta', async ({ page, context }) => {
  const { id, read } = await createDraft(context);
  await page.goto(`/campanas/${id}/taller/identidad`);
  await page.getByLabel('Nombre *').fill('La corona hundida');
  // Sin esperar al autoguardado
  await page.getByRole('link', { name: 'Menú principal' }).click();
  await expect(page).toHaveURL(/\/$/);
  expect((await read()).name).toBe('La corona hundida');

  // El servidor falla: no se va en silencio
  await page.goto(`/campanas/${id}/taller`);
  await expect(page).toHaveURL(/taller\/identidad/);
  await page.route(`**/api/campaigns/${id}`, (route) => route.request().method() === 'PATCH'
    ? route.fulfill({ status: 500, json: { error: 'Fallo de prueba' } }) : route.fallback());
  await page.getByLabel(/Sinopsis privada/).fill('Una marea que no baja');
  const dialog = page.getByRole('dialog', { name: '¿Salir del taller?' });
  const compendium = page.getByRole('link', { name: 'Compendio' });
  await compendium.press('Enter');
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/taller\/identidad/);
  await shot(page, 'salida-bloqueada');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(compendium).toBeFocused();
  await expect(page.getByRole('alert')).toHaveText('Fallo de prueba');
  await expect(page.getByLabel(/Sinopsis privada/)).toHaveValue('Una marea que no baja');
  // Recuperado el servidor, salir guarda
  await page.unroute(`**/api/campaigns/${id}`);
  await compendium.click();
  await expect(page).toHaveURL(/compendio/);
  expect((await read()).description).toBe('Una marea que no baja');

  // Sin nombre no hay forma de guardar: se puede salir sabiéndolo
  await page.goto(`/campanas/${id}/taller/identidad`);
  await page.getByLabel('Nombre *').fill('');
  await compendium.click();
  await dialog.getByRole('button', { name: 'Salir sin guardar' }).click();
  await expect(page).toHaveURL(/compendio/);
  expect((await read()).name).toBe('La corona hundida');

  // Un evento a medias tampoco se pierde sin avisar
  await page.goto(`/campanas/${id}/taller/eventos`);
  await page.getByRole('button', { name: '+ Crear evento' }).click();
  await page.getByPlaceholder('Oscuridad total').fill('Marea');
  await page.getByRole('link', { name: 'Menú principal' }).click();
  await dialog.getByRole('button', { name: 'Seguir aquí' }).click();
  await expect(page.getByText(/Este evento está sin guardar/)).toBeInViewport();
  await expect(page.getByPlaceholder('Oscuridad total')).toHaveValue('Marea');
});

for (const reducedMotion of ['reduce', 'no-preference']) {
  test.describe(`táctil a 390 px · ${reducedMotion}`, () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, contextOptions: { reducedMotion } });

    test('el borrador se retoma en su paso y el menú no tapa los controles', async ({ page, context }) => {
      const { id } = await createDraft(context);
      await context.request.patch(`/api/campaigns/${id}`, { data: { name: 'La corona hundida bajo la marea' } });
      await page.goto(`/campanas/${id}/taller/reparto`);
      const steps = page.getByRole('navigation', { name: 'Pasos del taller' }).getByRole('link');
      await steps.filter({ hasText: 'Jugadores' }).tap();
      await expect(page).toHaveURL(/taller\/jugadores/);

      const toggle = page.getByRole('button', { name: 'Menú', exact: true });
      const sections = page.getByRole('navigation', { name: 'Secciones del juego' });
      await expect(sections).toBeHidden();
      await shot(page, `taller-390-${reducedMotion}`);
      await toggle.tap();
      await shot(page, `taller-390-menu-${reducedMotion}`);
      for (const link of await sections.getByRole('link').all()) await expectReachable(link);
      for (const step of await steps.all()) await expectReachable(step);
      for (const name of ['← Hub', 'Abrir la mesa →']) await expectReachable(page.getByRole('link', { name }));
      await expectReachable(page.getByRole('button', { name: 'Ensayar' }).filter({ visible: true }));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.keyboard.press('Escape');
      await expect(sections).toBeHidden();

      await page.getByRole('link', { name: 'Menú principal' }).tap();
      await page.getByRole('link', { name: 'Seguir preparando' }).tap();
      await expect(page).toHaveURL(/taller\/jugadores/);
      await toggle.tap();
      await sections.getByRole('link', { name: 'Campañas' }).tap();
      await expect(page.getByRole('heading', { name: 'Tus campañas' })).toBeVisible();
    });
  });
}
