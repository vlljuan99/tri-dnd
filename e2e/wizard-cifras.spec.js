import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { E2E_DATA_DIR, registerInContext, uniqueUser } from './helpers.js';
import { WIZARD_FLOW_VERSION } from '../client/src/lib/wizard.js';

const Database = createRequire(path.resolve('server/package.json'))('better-sqlite3');
const CLASS = 'e2e-cifras-guerrera';
const RACE = 'e2e-cifras-humana';
const ref = (index, name) => ({ index: `e2e-cifras-${index}`, name });
const counted = (item, count = 1) => ({ option_type: 'counted_reference', count, of: item });
const martial = (choose) => ({ option_type: 'choice', choice: { choose, from: { option_set_type: 'equipment_category', equipment_category: ref('marciales', 'Armas marciales') } } });
const group = (...options) => ({ choose: 1, from: { option_set_type: 'options_array', options } });
const weapon = (dice, properties, more = {}) => ({ weapon_category: 'Martial', weapon_range: 'Melee', range: { normal: 5 },
  damage: { damage_dice: dice, damage_type: { index: 'slashing' } }, properties: properties.map((index) => ({ index })), ...more });
const armor = (category, base, dex) => ({ armor_category: category, armor_class: { base, dex_bonus: dex } });

const items = {
  cota: ['Cota de malla', armor('Heavy', 16, false)],
  cuero: ['Armadura de cuero', armor('Light', 11, true)],
  escudo: ['Escudo', armor('Shield', 2, false)],
  larga: ['Espada larga', weapon('1d8', ['versatile'], { two_handed_damage: { damage_dice: '1d10', damage_type: { index: 'slashing' } } })],
  corta: ['Espada corta', weapon('1d6', ['finesse', 'light'])],
  espadon: ['Espadón', weapon('2d6', ['heavy', 'two-handed'])],
  hacha: ['Hacha de mano', weapon('1d6', ['light', 'thrown'])],
  antorcha: ['Antorcha', {}],
  mazmorra: ['Equipo de mazmorra', {}],
};
const item = (key) => ref(key, items[key][0]);
const entries = [
  ['classes', CLASS, 'Guerrera de prueba', {
    index: CLASS, name: 'Guerrera de prueba', hit_die: 10, saving_throws: [{ index: 'str' }, { index: 'con' }],
    proficiencies: [ref('competencia', 'Armas marciales'), { index: 'all-armor', name: 'Toda armadura' }],
    proficiency_choices: [],
    starting_equipment: [{ equipment: item('antorcha'), quantity: 2 }],
    starting_equipment_options: [
      group(counted(item('cota')), counted(item('cuero'))),
      group({ option_type: 'multiple', items: [martial(1), counted(item('escudo'))] }, martial(2)),
      group(counted(item('hacha'), 2), counted(item('mazmorra'))),
    ],
  }],
  ['proficiencies', 'e2e-cifras-competencia', 'Armas marciales', { type: 'Weapons', reference: { index: 'martial-weapons' } }],
  ['races', RACE, 'Humana de prueba', { index: RACE, name: 'Humana de prueba', speed: 30, ability_bonuses: [] }],
  ['equipment-categories', 'e2e-cifras-marciales', 'Armas marciales', { equipment: ['larga', 'corta', 'espadon'].map(item) }],
  ...Object.entries(items).map(([key, [name, data]]) => ['equipment', item(key).index, name, { ...item(key), ...data }]),
];

// Compendio mínimo en la base de pruebas: las reglas y el guardado son los del servidor.
function withSrd(action) {
  const db = new Database(path.join(E2E_DATA_DIR, 'tri-dnd.db'), { fileMustExist: true });
  try { db.transaction(() => action(db))(); } finally { db.close(); }
}
const clean = (db) => entries.forEach(([category, index]) => db.prepare('DELETE FROM srd_entries WHERE category = ? AND idx = ?').run(category, index));

test.beforeAll(() => withSrd((db) => {
  clean(db);
  for (const [category, index, name, data] of entries) {
    db.prepare('INSERT INTO srd_entries (category, idx, name_en, name_es, data) VALUES (?,?,?,?,?)').run(category, index, name, name, JSON.stringify(data));
  }
}));
test.afterAll(() => withSrd(clean));

async function draft(context, step, baseAbilities) {
  await registerInContext(context, { username: uniqueUser('cifras') });
  const { character } = await (await context.request.post('/api/characters', { data: { kind: 'pj' } })).json();
  const url = `/api/characters/${character.id}`;
  const saved = await context.request.put(url, { data: { name: 'Brena', class_index: CLASS, race_index: RACE, abilities: baseAbilities, wizard_step: step,
    wizard_data: { flowVersion: WIZARD_FLOW_VERSION, abilityMethod: 'point-buy', baseAbilities, spellsFor: CLASS } } });
  expect(saved.ok()).toBe(true);
  return { read: async () => (await (await context.request.get(url)).json()).character, page: `/personajes/${character.id}/asistente` };
}
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);

for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  test(`el impacto de 12 → 13 → 14 se explica y se recorre con teclado a ${viewport.width} px`, async ({ page, context }) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const hero = await draft(context, 3, { str: 12, dex: 12, con: 12, int: 8, wis: 8, cha: 8 });
    await page.goto(hero.page);
    const raise = page.getByRole('button', { name: 'Aumentar Fuerza' });
    const note = page.locator('[data-ability-change="str"]');
    const origin = page.getByRole('button', { name: 'Desglose de Fuerza' });
    const figures = page.getByRole('list', { name: 'Cifras que usan Fuerza' });

    await raise.focus();
    await expect(page.getByText(/Mod\. FUE sigue en \+1/).filter({ visible: true })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(note).toHaveText('12 → 13: el modificador sigue en +1 y tus tiradas no cambian. Pasa a +2 con 14.');
    await page.keyboard.press('Tab');
    await expect(origin).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(figures).toBeVisible();
    await expect(figures.locator('[data-changed="true"]')).toHaveCount(0);
    await expect(figures).not.toContainText('→');

    await page.keyboard.press('Shift+Tab');
    await expect(raise).toBeFocused();
    await expect(page.getByText(/Mod\. FUE \+1 → \+2/).filter({ visible: true })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(note).toHaveText('13 → 14: el modificador pasa de +1 a +2. Pasa a +3 con 16.');
    await page.keyboard.press('Tab');
    await expect(origin).toBeFocused();
    await expect(figures.getByRole('listitem').filter({ hasText: 'Salvación' })).toContainText('+3 → +4');
    await expect(figures.getByRole('listitem').filter({ hasText: 'Salvación' })).toContainText('FUE +2 · competencia +2');
    await expect(figures.getByRole('listitem').filter({ hasText: 'Atletismo' })).toContainText('+1 → +2');
    await noOverflow(page);
    if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/caracteristicas-${viewport.width}.png` });
    await expect.poll(async () => (await hero.read()).abilities.str).toBe(14);
  });

  test(`escudo frente a dos manos, y el inventario creado es el del resumen a ${viewport.width} px`, async ({ page, context }) => {
    test.setTimeout(60_000);
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const hero = await draft(context, 5, { str: 15, dex: 14, con: 13, int: 8, wis: 8, cha: 8 });
    await page.goto(hero.page);
    const next = page.getByRole('button', { name: /^Continuar/ }).filter({ visible: true });
    const loadout = page.getByRole('region', { name: 'Así saldrás de aventura' });
    const backpack = loadout.getByRole('list', { name: 'En la mochila' });

    await page.getByRole('radio', { name: 'Cota de malla' }).check();
    const pair = page.getByRole('radio', { name: 'Elige 2 de Armas marciales' });
    const guarded = page.getByRole('radio', { name: 'Elige 1 de Armas marciales + Escudo' });
    await expect(guarded).toHaveAccessibleDescription('Escudo: CA +2 · una mano Falta elegir: Armas marciales');
    // Primero la pareja de armas, con teclado; después se compara con el escudo
    await pair.focus();
    await page.keyboard.press('Space');
    const slots = page.getByRole('group', { name: /Armas marciales/ });
    await slots.nth(0).getByRole('button', { name: /Espadón/ }).press('Enter');
    await slots.nth(1).getByRole('button', { name: /Espada larga/ }).press('Enter');
    await expect(loadout).toContainText('Mano secundaria: Ocupada por Espadón');
    await expect(loadout).toContainText('Defensa: CA 16');
    await expect(backpack).toContainText('Espada larga');

    await pair.focus();
    await page.keyboard.press('ArrowUp');
    // Solo cabe un arma: se conserva la primera y se avisa de la que sobra (#55)
    const change = page.getByRole('dialog', { name: /^¿Cambiar a/ });
    await expect(change).toContainText('Espada larga');
    await expect(change).not.toContainText('Espadón ·');
    await change.getByRole('button', { name: 'Aplicar cambio' }).press('Enter');
    await expect(guarded).toBeChecked();
    await expect(slots.first().getByRole('button', { name: /Espadón/ })).toHaveAttribute('aria-pressed', 'true');
    await slots.first().getByRole('button', { name: /Espada larga/ }).press('Enter');
    await expect(loadout).toContainText('Mano secundaria: Escudo');
    await expect(loadout).toContainText('Defensa: CA 18');
    await expect(loadout).toContainText('Acción: Espada larga +4 · 1d8+2 cortante');
    await expect(backpack).not.toContainText('Escudo');
    // La espada elegida pasaría a la pareja: solo queda otra por elegir
    await expect(pair).toHaveAccessibleDescription('Falta elegir: Armas marciales');
    if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/equipo-${viewport.width}.png`, fullPage: true });

    // Un arma a dos manos con escudo: el escudo no se pierde, se guarda
    const heavy = slots.first().getByRole('button', { name: /Espadón/ });
    await expect(heavy).toContainText('CA 18 → 16');
    await expect(heavy).toContainText('A la mochila: Escudo');
    await heavy.press('Enter');
    await expect(loadout).toContainText('Mano secundaria: Ocupada por Espadón');
    await expect(backpack).toContainText('Escudo');
    await page.getByRole('radio', { name: 'Hacha de mano ×2' }).check();
    await expect(backpack.getByRole('listitem')).toHaveText(['Antorcha ×2', 'Escudo', 'Hacha de mano ×2']);
    await noOverflow(page);

    const expected = [
      ['Antorcha', 2, null], ['Cota de malla', 1, 'armadura'], ['Escudo', 1, null], ['Espadón', 1, 'mano-principal'], ['Hacha de mano', 2, null],
    ];
    const inventory = async () => (await hero.read()).inventory.map(({ name, qty, slot }) => [name, qty, slot]);
    await expect.poll(inventory).toEqual(expected);
    // Recargar y volver a pasar por el paso no añade nada
    await page.reload();
    await expect(loadout).toContainText('Mano secundaria: Ocupada por Espadón');
    await next.click();
    await expect(page.getByRole('heading', { name: 'Dale vida a tu héroe' })).toBeVisible();
    await next.click();
    const summary = page.getByText('Equipo inicial', { exact: true }).locator('xpath=following-sibling::ul[1]').getByRole('listitem');
    await expect(summary).toHaveText([
      'Antorcha ×2 — mochila', 'Cota de malla — Armadura', 'Escudo — mochila', 'Espadón — Mano principal', 'Hacha de mano ×2 — mochila',
    ]);
    await expect(page.getByText('Clase de armadura: 16')).toBeVisible();
    await page.getByRole('button', { name: 'Finalizar personaje' }).filter({ visible: true }).first().click();
    await expect.poll(async () => (await hero.read()).status).toBe('complete');
    expect(await inventory()).toEqual(expected);
    const created = await hero.read();
    expect(created.ac).toBe(16);
    expect(new Set(created.inventory.map(({ id }) => id)).size).toBe(expected.length);
  });
}

// Los ajustes automáticos del borrador podían deshacer una elección hecha nada
// más cargar. Fallaba la mitad de las veces: por eso se repite con cuentas nuevas.
test('subir una característica nada más abrir el asistente no se pierde', async ({ browser }) => {
  test.setTimeout(60_000);
  for (let round = 0; round < 8; round += 1) {
    const context = await browser.newContext();
    const hero = await draft(context, 3, { str: 12, dex: 12, con: 12, int: 8, wis: 8, cha: 8 });
    const page = await context.newPage();
    await page.goto(hero.page);
    await page.getByRole('button', { name: 'Aumentar Fuerza' }).focus();
    await expect(page.getByText(/Mod\. FUE sigue en \+1/).filter({ visible: true })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-ability-change="str"]')).toContainText('12 → 13');
    await expect.poll(async () => (await hero.read()).abilities.str).toBe(13);
    await context.close();
  }
});
