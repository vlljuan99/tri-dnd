// Diálogos de inventario (#79) y combinaciones favoritas (#80), en la ficha y en la mesa.
import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { E2E_DATA_DIR, createSkirmish, joinCampaign, registerInContext, uniqueUser } from './helpers.js';

const Database = createRequire(path.resolve('server/package.json'))('better-sqlite3');
const weapon = (id, name, damageDice, properties = [], slot = null) => ({
  id, name, qty: 1, slot, armor: null, weapon: { damageDice, damageType: 'slashing', properties, weaponCategory: 'Martial', weaponRange: 'Melee' },
});
const GEAR = [
  weapon('espada', 'Espada larga', '1d8', ['versatile'], 'mano-principal'),
  { id: 'escudo', name: 'Escudo', qty: 1, slot: 'escudo', weapon: null, armor: { category: 'Shield', base: 2, dexBonus: false } },
  weapon('mazo', 'Mazo', '2d6', ['heavy', 'two-handed']),
  weapon('daga', 'Daga', '1d4', ['light']),
  ...Array.from({ length: 10 }, (_, i) => ({ id: `trasto${i}`, name: `Trasto ${i}`, qty: 1, slot: null, weapon: null, armor: null })),
];

async function setup(browser, viewport) {
  const dmContext = await browser.newContext({ reducedMotion: 'reduce' });
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce', hasTouch: true });
  const db = new Database(path.join(E2E_DATA_DIR, 'tri-dnd.db'), { fileMustExist: true });
  const username = uniqueUser('brena');
  await registerInContext(dmContext, { username: uniqueUser('dm') });
  await registerInContext(context, { username });
  const { id: campaignId, inviteCode } = await createSkirmish(dmContext);
  await joinCampaign(context, inviteCode);
  const heroId = Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,class_index,hp_max,hp_current,ac,speed,status,kind,abilities,weapon_proficiencies,armor_proficiencies,inventory)
    SELECT id,?,'Brena',3,'fighter',28,28,14,30,'complete','pj','{"str":16,"dex":14,"con":14,"int":10,"wis":12,"cha":8}','["martial-weapons"]','["all-armor","shield"]',? FROM users WHERE username=?`)
    .run(campaignId, JSON.stringify(GEAR), username).lastInsertRowid);
  const inventory = () => JSON.parse(db.prepare('SELECT inventory FROM characters WHERE id=?').get(heroId).inventory);
  const worn = () => Object.fromEntries(inventory().filter((item) => item.slot).map((item) => [item.slot, item.id]));
  const close = async () => { db.close(); await dmContext.close(); await context.close(); };
  return { context, db, campaignId, heroId, inventory, worn, close };
}

for (const [device, viewport] of [['escritorio', { width: 1280, height: 800 }], ['móvil', { width: 390, height: 844 }]]) {
  test(`comparar, cancelar y equipar desde la ficha en ${device}`, async ({ browser }) => {
    test.setTimeout(60000);
    const { context, heroId, worn, close } = await setup(browser, viewport);
    try {
      const page = await context.newPage();
      await page.goto(`/personajes/${heroId}?seccion=equipo`);
      const compare = page.getByRole('button', { name: 'Comparar Mazo' });
      await expect(compare).toBeVisible();
      await page.waitForLoadState('networkidle'); // lo que carga tarde empuja la página
      await compare.scrollIntoViewIfNeeded();
      await compare.focus();
      const scroll = () => page.evaluate(() => Math.round(window.scrollY));
      const before = await scroll();
      await page.screenshot({ path: test.info().outputPath('mochila.png') });
      const dialog = page.getByRole('dialog', { name: 'Mazo' });

      // Teclado: abre con Intro, enseña lo que gana y lo que pierde, y Escape cancela.
      await page.keyboard.press('Enter');
      await expect(dialog.getByRole('row', { name: /Tu CA/ })).toContainText('empeora');
      await expect(dialog.getByRole('row', { name: /Daño/ })).toContainText('mejora');
      await expect(dialog.getByRole('listitem').filter({ hasText: 'Guardas' })).toHaveText(['Guardas Espada larga', 'Guardas Escudo']);
      await expect(dialog.getByRole('button', { name: 'Cancelar' })).toBeFocused();
      await page.screenshot({ path: test.info().outputPath('comparar.png') });
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(compare).toBeFocused();
      expect(await scroll()).toBe(before);

      // Táctil: con el botón y tocando fuera.
      await compare.tap();
      await dialog.getByRole('button', { name: 'Cancelar' }).tap();
      await expect(dialog).toHaveCount(0);
      expect(await scroll()).toBe(before);
      await compare.tap();
      await expect(dialog).toBeVisible();
      await page.touchscreen.tap(viewport.width / 2, 8);
      await expect(dialog).toHaveCount(0);
      expect(worn()).toEqual({ 'mano-principal': 'espada', escudo: 'escudo' });

      // Un rechazo se queda a la vista en el diálogo, sin cerrarlo.
      await compare.click();
      await expect(dialog.getByRole('button', { name: 'Equipar', exact: true })).toBeEnabled();
      await page.route(`**/api/characters/${heroId}/equipo`, (route) => route.fulfill({ status: 409, json: { error: 'No es tu turno' } }));
      await dialog.getByRole('button', { name: 'Equipar', exact: true }).click();
      await expect(dialog.getByRole('alert')).toHaveText('No es tu turno');
      await page.keyboard.press('Escape');
      // También al equipar directamente.
      await page.getByRole('button', { name: 'Equipar Mazo: Mano principal' }).click();
      await expect(page.getByRole('alert')).toHaveText('No es tu turno');
      await expect(page.getByRole('alert')).toBeInViewport();
      await page.unroute(`**/api/characters/${heroId}/equipo`);

      await compare.click();
      await dialog.getByRole('button', { name: 'Equipar', exact: true }).click();
      await expect(page.getByRole('list', { name: 'Equipo en uso' }).getByRole('listitem').filter({ hasText: 'Mano principal' })).toBeFocused();
      expect(worn()).toEqual({ 'mano-principal': 'mazo' });
      await expect(page.getByRole('alert')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);

      // El buscador de objetos se cierra y devuelve el foco igual.
      const add = page.getByRole('button', { name: '+ Arma' });
      await add.click();
      await expect(page.getByLabel('Buscar en el compendio')).toBeFocused();
      await page.screenshot({ path: test.info().outputPath('buscador.png') });
      await page.keyboard.press('Escape');
      await expect(add).toBeFocused();
    } finally {
      await close();
    }
  });
}

test('las combinaciones favoritas anticipan el cambio y avisan de lo perdido', async ({ browser }) => {
  test.setTimeout(60000);
  const { context, db, heroId, inventory, worn, close } = await setup(browser, { width: 390, height: 844 });
  try {
    const page = await context.newPage();
    // Con la red lenta, la lista vacía del principio llega después de guardar.
    let arrive;
    const late = new Promise((resolve) => { arrive = resolve; });
    await page.route('**/favoritos', async (route) => {
      const response = await route.fetch();
      await late;
      await route.fulfill({ response });
    });
    const empty = page.waitForResponse('**/favoritos');
    const asked = page.waitForRequest('**/favoritos');
    await page.goto(`/personajes/${heroId}?seccion=equipo`);
    await asked;
    await page.getByLabel('Combinación nueva').fill('Guardia');
    await page.keyboard.press('Enter');
    const guard = page.getByRole('button', { name: 'Equipar combinación Guardia' });
    await expect(guard).toContainText('puesta');
    arrive();
    await (await empty).finished();
    await page.waitForTimeout(300);
    await expect(guard).toContainText('puesta');
    await page.unroute('**/favoritos');
    await page.getByRole('button', { name: 'Equipar Mazo: Mano principal' }).click();
    await expect.poll(worn).toEqual({ 'mano-principal': 'mazo' });

    // Aguanta la recarga y dice qué se guarda y qué se saca antes de tocar nada.
    await page.reload();
    await guard.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Guardia' });
    await expect(dialog.getByRole('listitem')).toHaveText(['Guardas Mazo', 'Sacas Espada larga (Mano principal)', 'Sacas Escudo (Escudo)']);
    await page.screenshot({ path: test.info().outputPath('favorito.png') });
    await dialog.getByRole('button', { name: 'Equipar', exact: true }).click();
    await expect.poll(worn).toEqual({ 'mano-principal': 'espada', escudo: 'escudo' });
    await expect(guard).toContainText('puesta');

    // La espada se pierde fuera de la ficha.
    db.prepare('UPDATE characters SET inventory=? WHERE id=?').run(JSON.stringify(inventory().filter((item) => item.id !== 'espada')), heroId);
    await page.reload();
    await expect(guard).toContainText('Falta: Espada larga');
    await guard.scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath('perdido.png') });
    await guard.click();
    await expect(dialog.getByRole('alert')).toContainText('Ya no tienes: Espada larga');
    await expect(dialog.getByRole('button', { name: 'Equipar', exact: true })).toBeDisabled();
    await page.keyboard.press('Escape');
    expect(inventory().filter((item) => item.name === 'Espada larga')).toHaveLength(0);
    expect(worn()).toEqual({ escudo: 'escudo' });
  } finally {
    await close();
  }
});

for (const [device, viewport] of [['escritorio', { width: 1280, height: 800 }], ['móvil', { width: 390, height: 844 }]]) {
  test(`el inventario de la mesa enseña el coste del turno y no se lo salta en ${device}`, async ({ browser }) => {
    test.setTimeout(150000);
    const { context, db, campaignId, heroId, worn, close } = await setup(browser, viewport);
    try {
      const page = await context.newPage();
      await page.goto(`/campanas/${campaignId}`);
      const opener = page.locator('.tactical-hud').getByRole('button', { name: /^(Inventario|Mochila|Objetos)/ });
      await expect(opener).toBeVisible({ timeout: 20000 });
      const combatant = db.prepare('SELECT id FROM combatants WHERE character_id=?').get(heroId)?.id
        ?? Number(db.prepare("INSERT INTO combatants (campaign_id,character_id,kind,name,initiative) VALUES (?,?,'pj','Brena',10)").run(campaignId, heroId).lastInsertRowid);
      db.prepare('UPDATE game_tables SET combat_active=1, combat_turn_id=? WHERE campaign_id=?').run(combatant, campaignId);
      const spend = (action) => db.prepare('UPDATE combatants SET action_used=?, object_used=0 WHERE id=?').run(action, combatant);
      const spent = () => db.prepare('SELECT action_used FROM combatants WHERE id=?').get(combatant).action_used;
      spend(0);
      await page.reload();

      await opener.focus();
      await page.keyboard.press('Enter');
      const panel = page.getByRole('dialog', { name: 'Inventario de Brena' });
      await expect(panel).toBeFocused();
      await expect(panel.getByRole('list', { name: 'Equipo en uso' })).toContainText('Espada larga', { timeout: 30000 });
      await page.screenshot({ path: test.info().outputPath('mesa.png') });
      const equip = panel.getByRole('button', { name: 'Comparar y equipar Daga' });
      await equip.scrollIntoViewIfNeeded();
      const scroll = () => panel.evaluate((node) => Math.round(node.scrollTop));
      const before = await scroll();
      await equip.click();
      const dialog = page.getByRole('dialog', { name: 'Daga' });
      await dialog.getByRole('button', { name: 'Mano principal' }).click();
      await expect(dialog).toContainText('Gasta la acción de este turno.');
      await page.screenshot({ path: test.info().outputPath('mesa-comparar.png') });
      // Escape cierra solo el diálogo: el panel sigue donde estaba.
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(equip).toBeFocused();
      expect(await scroll()).toBe(before);

      // Turno sin acciones: lo explica y no deja seguir.
      spend(1);
      await equip.click();
      await dialog.getByRole('button', { name: 'Mano principal' }).click();
      await expect(dialog.getByRole('alert')).toContainText('ya la has usado');
      await expect(dialog.getByRole('button', { name: 'Equipar', exact: true })).toBeDisabled();
      await page.screenshot({ path: test.info().outputPath('mesa-sin-accion.png') });
      await dialog.getByRole('button', { name: 'Cancelar' }).click();
      expect(worn()).toEqual({ 'mano-principal': 'espada', escudo: 'escudo' });

      spend(0);
      await equip.click();
      await dialog.getByRole('button', { name: 'Mano principal' }).click();
      await dialog.getByRole('button', { name: 'Equipar', exact: true }).click();
      await expect.poll(worn).toEqual({ 'mano-principal': 'daga', escudo: 'escudo' });
      expect(spent()).toBe(1);
      await expect(panel.getByRole('list', { name: 'Equipo en uso' }).getByRole('listitem').filter({ hasText: 'Daga' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(panel).toHaveCount(0);
      await expect(opener).toBeFocused();
    } finally {
      await close();
    }
  });
}
