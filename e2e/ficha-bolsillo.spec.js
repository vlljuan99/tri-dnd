// Ficha de bolsillo (#78): lo de cada turno al alcance del pulgar.
import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { E2E_DATA_DIR, createSkirmish, joinCampaign, registerInContext, uniqueUser } from './helpers.js';

const Database = createRequire(path.resolve('server/package.json'))('better-sqlite3');
const sword = {
  id: 'espada', srdIndex: 'longsword', name: 'Espada larga', qty: 1, slot: 'mano-principal', armor: null,
  weapon: { damageDice: '1d8', damageType: 'slashing', properties: [], weaponCategory: 'Martial', weaponRange: 'Melee' },
};
const bow = { ...sword, id: 'arco', name: 'Arco corto', slot: null };

async function hero(browser, { campaign = true } = {}) {
  const dm = await browser.newContext({ reducedMotion: 'reduce' });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', hasTouch: true });
  const db = new Database(path.join(E2E_DATA_DIR, 'tri-dnd.db'), { fileMustExist: true });
  const username = uniqueUser('brena');
  await registerInContext(dm, { username: uniqueUser('dm') });
  await registerInContext(context, { username });
  let campaignId = null;
  if (campaign) {
    const created = await createSkirmish(dm);
    campaignId = created.id;
    await joinCampaign(context, created.inviteCode);
  }
  const heroId = Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,class_index,hp_max,hp_current,hp_temp,ac,speed,status,kind,abilities,save_proficiencies,inventory)
    SELECT id,?,'Brena',3,'fighter',28,20,3,12,30,'complete','pj','{"str":16,"dex":14,"con":14,"int":10,"wis":12,"cha":8}','["str","con"]',? FROM users WHERE username=?`)
    .run(campaignId, JSON.stringify([sword, bow]), username).lastInsertRowid);
  const close = async () => { db.close(); await dm.close(); await context.close(); };
  return { db, dm, context, campaignId, heroId, close, hp: () => db.prepare('SELECT hp_current, hp_temp FROM characters WHERE id=?').get(heroId) };
}

// Al llegar la tipografía la cabecera pasa a dos líneas: un toque a la vez cae fuera
const openSheet = async (page, url) => {
  await page.goto(url);
  await page.waitForLoadState('networkidle');
};

const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('a 390 px los mandos quedan junto al pulgar, con favoritos propios y acceso a la ficha completa', async ({ browser }) => {
  test.setTimeout(60000);
  const { db, context, campaignId, heroId, close } = await hero(browser);
  try {
    db.prepare("INSERT INTO combatants (campaign_id,character_id,kind,name,initiative,conditions) VALUES (?,?,'pj','Brena',10,'[\"envenenado\"]')").run(campaignId, heroId);
    const page = await context.newPage();
    await openSheet(page, `/personajes/${heroId}`);
    await page.getByRole('button', { name: 'Ficha de bolsillo' }).tap();
    await expect(page.getByRole('list', { name: 'Condiciones' })).toContainText('Envenenado');
    await expect(page.getByRole('list', { name: 'Acciones favoritas' })).toContainText('Espada larga');

    // Mitad inferior de la pantalla y objetivos de 44 px o más.
    const sections = page.getByRole('navigation', { name: 'Ficha de bolsillo' });
    const controls = [
      ...['Quitar 5 PG', 'Quitar 1 PG', 'Curar 1 PG', 'Curar 5 PG'].map((name) => page.getByRole('button', { name })),
      ...['Favoritos', 'Salvaciones', 'Recursos'].map((name) => sections.getByRole('button', { name })),
    ];
    for (const control of controls) {
      const box = await control.boundingBox();
      expect(box.y).toBeGreaterThan(422);
      expect(box.y + box.height).toBeLessThanOrEqual(844);
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      await control.click({ trial: true }); // nada lo tapa
    }
    await page.screenshot({ path: test.info().outputPath('bolsillo.png') });

    await page.getByRole('button', { name: 'Elegir favoritos' }).click();
    const dialog = page.getByRole('dialog', { name: 'Elegir favoritos' });
    await dialog.getByRole('checkbox', { name: 'Arco corto' }).check();
    await dialog.getByRole('checkbox', { name: 'Percepción' }).check();
    await page.screenshot({ path: test.info().outputPath('elegir.png') });
    await dialog.getByRole('button', { name: 'Guardar' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Elegir favoritos' })).toBeFocused();
    await page.reload();
    const actions = page.getByRole('list', { name: 'Acciones favoritas' });
    await expect(actions.getByRole('listitem')).toHaveCount(2);
    await expect(actions).toContainText('En la mochila');
    await actions.getByRole('button', { name: /Percepción/ }).tap();
    await expect(page.locator('.sheet-roll')).toContainText('Percepción');

    // Teclado: sección con Intro y salvación a un toque.
    await sections.getByRole('button', { name: 'Salvaciones' }).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: /^Constitución/ }).press('Enter');
    await expect(page.locator('.sheet-roll')).toContainText('Salvación de Constitución');
    await page.screenshot({ path: test.info().outputPath('salvaciones.png') });
    await sections.getByRole('button', { name: 'Recursos' }).click();
    await expect(page.getByRole('button', { name: 'Usar Segundo aliento' })).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('recursos.png') });
    await expect(page.getByText(/dados? físicos?/i)).toHaveCount(0);

    await page.getByRole('button', { name: 'Ficha completa' }).click();
    await expect(page.getByRole('tab', { name: 'Combate' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Ficha de bolsillo' })).toHaveCount(0);
  } finally {
    await close();
  }
});

test('con zoom y al girar el móvil sigue el mismo personaje con sus PG', async ({ browser }) => {
  test.setTimeout(60000);
  const { context, heroId, hp, close } = await hero(browser);
  try {
    const page = await context.newPage();
    await openSheet(page, `/personajes/${heroId}?vista=bolsillo`);
    // El daño se lleva antes los temporales.
    await page.getByRole('button', { name: 'Quitar 5 PG' }).tap();
    await expect.poll(hp).toEqual({ hp_current: 18, hp_temp: 0 });
    const status = page.getByRole('status', { name: '18 de 28 PG' });
    await expect(status).toBeVisible();

    await page.getByRole('button', { name: 'Quitar 1 PG' }).tap();
    await page.setViewportSize({ width: 844, height: 390 }); // gira antes de que se guarde
    await expect(page.getByRole('heading', { level: 1, name: 'Brena' })).toBeVisible();
    await expect(page.getByRole('status', { name: '17 de 28 PG' })).toBeInViewport();
    expect(await fits(page)).toBe(true);
    await page.screenshot({ path: test.info().outputPath('apaisado.png') });
    await expect.poll(hp).toEqual({ hp_current: 17, hp_temp: 0 });

    // 200 % de zoom en un móvil de 390 px: la mitad de píxeles CSS.
    await page.setViewportSize({ width: 195, height: 422 });
    expect(await fits(page)).toBe(true);
    await page.getByRole('button', { name: 'Quitar 1 PG' }).tap();
    await expect(page.getByRole('status', { name: '16 de 28 PG' })).toBeInViewport();
    await page.screenshot({ path: test.info().outputPath('zoom.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('status', { name: '16 de 28 PG' })).toBeVisible();
    await expect(page).toHaveURL(/vista=bolsillo/);
  } finally {
    await close();
  }
});

for (const campaign of [true, false]) {
  test(`los PG se sincronizan con otra pestaña ${campaign ? 'en campaña' : 'sin campaña'}`, async ({ browser }) => {
    test.setTimeout(60000);
    const { context, heroId, hp, close } = await hero(browser, { campaign });
    try {
      const pocket = await context.newPage();
      await openSheet(pocket, `/personajes/${heroId}?vista=bolsillo`);
      const full = await context.newPage();
      await openSheet(full, `/personajes/${heroId}`);
      await expect(full.getByLabel('Puntos de golpe actuales')).toHaveValue('20');
      await pocket.getByRole('button', { name: 'Quitar 5 PG' }).click();
      await expect(full.getByLabel('Puntos de golpe actuales')).toHaveValue('18');
      await expect(full.getByLabel('PG temporales')).toHaveValue('0');
      await full.getByRole('button', { name: 'Sumar HP' }).click();
      await expect(pocket.getByRole('status', { name: '19 de 28 PG' })).toBeVisible();
      await expect.poll(hp).toEqual({ hp_current: 19, hp_temp: 0 });
    } finally {
      await close();
    }
  });
}
