// Elegir por escena, comparar dos personajes y revisar cambios que invalidan
// elecciones. El servidor de pruebas no tiene compendio: se simula con las
// clases y especies reales del SRD que ya usan las pruebas del asistente.
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { registerInContext, uniqueUser } from './helpers.js';
import { CLASS_NAMES } from '../client/src/lib/dnd.js';
import { WIZARD_FLOW_VERSION, emptyWizardData } from '../client/src/lib/wizard.js';

// Con la máquina cargada, el primer arranque de Vite se come medio minuto
test.describe.configure({ timeout: 60_000 });

const SRD = JSON.parse(readFileSync('client/src/lib/__tests__/fixtures/wizard-srd-2014.json', 'utf8'));
const RACE_NAMES = { human: 'Humano', elf: 'Elfo', 'half-elf': 'Semielfo' };
const ITEMS = {
  'chain-mail': ['Cota de malla', { armorCategory: 'Heavy', armorClass: { base: 16, dex_bonus: false }, stealthDisadvantage: true }],
  shield: ['Escudo', { armorCategory: 'Shield', armorClass: { base: 2 } }],
  battleaxe: ['Hacha de batalla', { damage: { dice: '1d8', type: 'slashing' }, weaponCategory: 'Martial', weaponRange: 'Melee', properties: ['versatile'] }],
  longsword: ['Espada larga', { damage: { dice: '1d8', type: 'slashing' }, weaponCategory: 'Martial', weaponRange: 'Melee', properties: ['versatile'] }],
  quarterstaff: ['Bastón', { damage: { dice: '1d6', type: 'bludgeoning' }, weaponCategory: 'Simple', weaponRange: 'Melee', properties: ['versatile'] }],
};
const SPELLS = [
  { index: 'fire-bolt', name: 'Saeta de fuego', translated: true, meta: { level: 0, hasDamage: true, range: '120 feet', attackType: 'ranged' } },
  { index: 'light', name: 'Luz', translated: true, meta: { level: 0, range: 'Touch' } },
  { index: 'sleep', name: 'Dormir', translated: true, meta: { level: 1, range: '90 feet' } },
];
const entry = (index, name) => ({ index, name, translated: true });
const levelRow = (classIndex, level) => {
  const magic = Boolean(SRD.classes[classIndex].spellcasting) && !['paladin', 'ranger'].includes(classIndex);
  return { classIndex, level, abilityScoreBonuses: level >= 4 ? 1 : 0, cantripsKnown: magic ? 3 : null, spellsKnown: null,
    spellSlots: magic ? (level < 3 ? [level + 1, 0] : [4, 2]) : [], classSpecific: {}, subclassFeatures: [],
    features: level === 1 ? [entry(`${classIndex}-1`, `Rasgo inicial de ${CLASS_NAMES[classIndex]}`)] : level === 2 ? [entry(`${classIndex}-2`, `Rasgo futuro de ${CLASS_NAMES[classIndex]}`)] : [] };
};

async function mockSrd(page) {
  await page.route('**/api/srd/**', (route) => {
    const url = new URL(route.request().url());
    const [category, rawIndex, extra] = url.pathname.split('/srd/')[1].split('/');
    const index = rawIndex && decodeURIComponent(rawIndex);
    const json = (body) => route.fulfill({ json: body });
    if (extra === 'recursos') return route.fallback();
    if (extra === 'niveles') {
      const level = Number(url.searchParams.get('nivel'));
      return json(level ? { level: levelRow(index, level) } : { levels: [1, 2, 3, 4, 5, 6].map((value) => levelRow(index, value)) });
    }
    if (category === 'classes') return json(index ? { ...entry(index, CLASS_NAMES[index]), data: SRD.classes[index] }
      : { results: Object.keys(SRD.classes).map((key) => entry(key, CLASS_NAMES[key])) });
    if (category === 'races') return json(index ? { ...entry(index, RACE_NAMES[index]), data: SRD.races[index] }
      : { results: Object.keys(RACE_NAMES).map((key) => entry(key, RACE_NAMES[key])) });
    if (category === 'equipment-categories' && index) return json({ ...entry(index, index), data: { equipment: SRD.categoryMembers[index] ?? [] } });
    if (category === 'equipment' && index) return json({ ...entry(index, ITEMS[index]?.[0] ?? index), meta: ITEMS[index]?.[1] ?? {} });
    if (category === 'spells' && !index) return json({ results: SPELLS });
    if (index) return json({ ...entry(index, index), data: { desc: ['Texto'] } });
    return json({ results: [] });
  });
}

const abilities = { str: 16, dex: 14, con: 15, int: 13, wis: 11, cha: 9 };
const FIGHTER = {
  name: 'Alda', class_index: 'fighter', race_index: 'human', speed: 30, background: 'Hija del molinero', avatar_path: '/uploads/avatars/e2e-alda.png', abilities,
  save_proficiencies: ['str', 'con'], skill_proficiencies: ['athletics', 'perception'],
  inventory: [{ id: 'cota', name: 'Cota de malla', qty: 1, slot: 'armadura', armor: { category: 'Heavy', base: 16, dexBonus: false } }],
  wizard_data: { ...emptyWizardData(), abilityMethod: 'array', spellsFor: 'fighter', raceLanguageChoice: 'elvish', appliedRaceSkillProficiencies: [],
    baseAbilities: { str: 15, dex: 13, con: 14, int: 12, wis: 10, cha: 8 },
    equipmentGroupChoice: { 'equip-0': 'equip-0-0', 'equip-1': 'equip-1-1' }, equipmentCategoryPicks: { 'equip-1-1-cat-0': ['longsword', 'battleaxe'] } },
};

async function openDraft(context, page, step, fields = {}) {
  await registerInContext(context, { username: uniqueUser('creador') });
  const { character } = await (await context.request.post('/api/characters', { data: { kind: 'pj' } })).json();
  const path = `/api/characters/${character.id}`;
  const saved = await context.request.put(path, { data: { wizard_data: { ...emptyWizardData(), flowVersion: WIZARD_FLOW_VERSION }, ...fields, wizard_step: step } });
  expect(saved.ok()).toBe(true);
  const read = async () => (await (await context.request.get(path)).json()).character;
  await mockSrd(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`/personajes/${character.id}/asistente`);
  await expect(page.getByRole('button', { name: 'Comparar dos personajes' }).or(page.getByText('Elección 1'))).toBeEnabled();
  // Lo que la propia carga normaliza (competencias, clase de los conjuros) se guarda antes de medir.
  await page.waitForTimeout(1200);
  await expect(page.locator('.wizard-save')).toHaveAttribute('data-state', 'saved');
  const puts = [];
  page.on('request', (request) => { if (request.method() === 'PUT') puts.push(request.postDataJSON()); });
  return { read, puts };
}
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth
  && [...document.querySelectorAll('dialog[open], .wizard-dialog-body')].every((el) => el.scrollWidth <= el.clientWidth + 1));

test('en el móvil se alternan guerrero y mago con el teclado sin perder la selección ni guardar nada', async ({ context, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { read, puts } = await openDraft(context, page, 2, FIGHTER);
  const before = await read();
  const open = page.getByRole('button', { name: 'Comparar dos personajes' });
  await open.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Comparar dos personajes' });
  const fighter = dialog.getByRole('button', { name: /^Guerrero/ });
  const wizard = dialog.getByRole('button', { name: /^Mago/ });
  await expect(fighter).toContainText('12 PG · CA 16 · 30 pies');
  await expect(wizard).toContainText('pies');
  await expect(dialog.getByText('Tu borrador', { exact: true })).toBeVisible();
  for (const area of ['Defensa', 'Movilidad', 'Alcance', 'Recursos', 'Fuera de combate']) await expect(dialog.getByRole('heading', { name: area })).toBeVisible();
  await expect(dialog.getByText('Segundo aliento')).toBeVisible();

  const second = dialog.getByRole('group', { name: 'Personaje 2' });
  await wizard.press('Space');
  await expect(wizard).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.getByText('Segundo aliento')).toBeHidden();
  await expect(dialog.getByText('Espacios de conjuro', { exact: true })).toBeVisible();
  await expect(dialog.getByText('120 pies · Saeta de fuego')).toBeVisible();
  await second.getByLabel('Especie').selectOption('elf');
  await expect(wizard).toContainText('Elfo');
  // Lo de hoy y lo que llegará van en apartados distintos. Los rasgos llegan después que la especie.
  await expect(dialog.getByText('Rasgo inicial de Mago')).toBeVisible();
  await expect(dialog.getByText('Rasgo futuro de Mago')).toBeVisible();
  const order = await dialog.locator('.compare-grid').evaluate((grid) => {
    const at = (text) => grid.innerText.indexOf(text);
    return [at('Rasgo inicial de Mago'), at('Más adelante'), at('Rasgo futuro de Mago')];
  });
  expect(order[0]).toBeGreaterThan(0);
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(await noOverflow(page)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('comparar-390.png') });

  await fighter.press('Space');
  await expect(dialog.getByRole('group', { name: 'Personaje 1' }).getByLabel('Especie')).toHaveValue('human');
  await wizard.press('Space');
  await expect(second.getByLabel('Especie')).toHaveValue('elf');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
  await open.press('Enter');
  await expect(wizard).toContainText('Elfo');

  await page.setViewportSize({ width: 1280, height: 850 });
  await expect(dialog.getByText('Segundo aliento')).toBeVisible();
  await expect(dialog.getByText('120 pies · Saeta de fuego')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('comparar.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1000);
  expect(puts).toEqual([]);
  expect(await read()).toEqual(before);
});

test('cancelar un cambio de clase deja el borrador exacto y aplicarlo sobrevive a la recarga', async ({ context, page }) => {
  const { read, puts } = await openDraft(context, page, 2, FIGHTER);
  const before = await read();
  const dialog = page.getByRole('dialog', { name: '¿Cambiar a Explorador?' });
  const card = page.getByRole('button', { name: /^Explorador/ });
  await card.press('Enter');
  await expect(dialog).toContainText('Cota de malla');
  await expect(dialog).toContainText('Nombre · Retrato · Historia y notas · Reparto de características · Atletismo · Percepción');
  await expect(dialog).toContainText('1 habilidad');
  await page.screenshot({ path: test.info().outputPath('cambio.png') });
  await page.waitForTimeout(1000);
  expect(puts).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(card).toBeFocused();
  await card.click();
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await page.waitForTimeout(1000);
  expect(puts).toEqual([]);
  expect(await read()).toEqual(before);

  await page.setViewportSize({ width: 390, height: 844 });
  await card.click();
  expect(await noOverflow(page)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('cambio-390.png') });
  await dialog.getByRole('button', { name: 'Aplicar cambio' }).click();
  await expect(page.getByText('Has cambiado a Explorador.')).toBeVisible();
  await expect.poll(async () => (await read()).class_index).toBe('ranger');
  await page.reload();
  await expect(page.getByRole('button', { name: /^Elegida.*Explorador/ })).toHaveAttribute('aria-pressed', 'true');
  const after = await read();
  for (const key of ['name', 'background', 'race_index', 'avatar_path', 'miniature', 'abilities', 'skill_proficiencies']) expect(after[key], key).toEqual(before[key]);
  expect(after.wizard_data.baseAbilities).toEqual(before.wizard_data.baseAbilities);
  expect(after.inventory).toEqual([]);
});

test('un cambio aplicado se deshace y también se puede probar desde la comparación', async ({ context, page }) => {
  const { read } = await openDraft(context, page, 2, FIGHTER);
  const before = await read();
  await page.getByRole('button', { name: 'Comparar dos personajes' }).click();
  await page.getByRole('button', { name: 'Llevar Mago a mi borrador' }).click();
  const dialog = page.getByRole('dialog', { name: '¿Cambiar a Mago?' });
  await expect(dialog).toContainText('Atletismo · Percepción');
  await dialog.getByRole('button', { name: 'Aplicar cambio' }).click();
  await expect.poll(async () => (await read()).class_index).toBe('wizard');
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect.poll(async () => (await read()).class_index).toBe('fighter');
  await page.waitForTimeout(1000);
  const { updated_at: _a, ...restored } = await read();
  const { updated_at: _b, ...original } = before;
  expect(restored).toEqual(original);
});

test('cambiar de especie avisa solo de lo que deja de valer', async ({ context, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { read, puts } = await openDraft(context, page, 1, { ...FIGHTER, race_index: 'half-elf',
    wizard_data: { ...FIGHTER.wizard_data, raceAbilityChoice: ['str', 'con'] } });
  const before = await read();
  await page.getByRole('button', { name: /^Elfo/ }).click();
  const dialog = page.getByRole('dialog', { name: '¿Cambiar a Elfo?' });
  await expect(dialog).toContainText('Fuerza · Constitución');
  await expect(dialog).toContainText('Equipo inicial');
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await page.waitForTimeout(1000);
  expect(puts).toEqual([]);
  expect(await read()).toEqual(before);
});

test('cambiar de equipo conserva el arma compatible y enumera la que sobra', async ({ context, page }) => {
  const { read, puts } = await openDraft(context, page, 5, FIGHTER);
  const before = await read();
  const option = page.getByRole('radio', { name: /Escudo/ });
  await option.click();
  const dialog = page.getByRole('dialog', { name: /^¿Cambiar a .*Escudo/ });
  await expect(dialog.locator('.wizard-change-lost')).toContainText('Hacha de batalla');
  await expect(dialog.locator('.wizard-change-lost')).not.toContainText('Espada larga');
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(option).not.toBeChecked();
  await page.waitForTimeout(1000);
  expect(puts).toEqual([]);
  expect(await read()).toEqual(before);
  await option.click();
  await dialog.getByRole('button', { name: 'Aplicar cambio' }).click();
  await expect(option).toBeChecked();
  await expect.poll(async () => (await read()).inventory.map((item) => item.name)).toEqual(expect.arrayContaining(['Espada larga', 'Escudo']));
  await page.reload();
  await expect(option).toBeChecked();
  await expect(page.getByRole('button', { name: /✓ Espada larga/ })).toBeVisible();
});

test('la ayuda por escena propone clases y saltarla no cambia nada', async ({ context, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { read, puts } = await openDraft(context, page, 2, { race_index: 'human' });
  const before = await read();
  const guide = page.getByRole('region', { name: 'Ayuda por estilo de juego' });
  const toggle = guide.getByRole('button').first();
  // Acceso directo: la galería está disponible sin abrir la ayuda
  await expect(page.getByRole('group', { name: 'Clases disponibles' }).getByRole('button')).toHaveCount(12);
  await toggle.press('Enter');
  for (const name of ['Proteger a alguien', 'Colarte sin que te vean', 'Resolver un misterio', 'Controlar a varios enemigos']) {
    await guide.getByRole('button', { name }).press('Enter');
    const proposals = guide.getByRole('listitem');
    await expect(proposals).toHaveCount(3);
    await expect(proposals.filter({ hasText: 'Turno típico.' })).toHaveCount(3);
  }
  expect(await noOverflow(page)).toBe(true);
  await guide.getByRole('button', { name: 'Proteger a alguien' }).click();
  await guide.screenshot({ path: test.info().outputPath('ayuda-390.png') });
  await toggle.press('Enter');
  await expect(guide.getByRole('listitem')).toHaveCount(0);
  await expect(toggle).toBeFocused();
  await page.waitForTimeout(1000);
  expect(puts).toEqual([]);
  expect(await read()).toEqual(before);

  await page.setViewportSize({ width: 1280, height: 850 });
  await toggle.click();
  await guide.getByRole('button', { name: 'Proteger a alguien' }).click();
  await page.screenshot({ path: test.info().outputPath('ayuda.png') });
  await guide.getByRole('button', { name: 'Comparar Guerrero y Paladín' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Llevar Paladín a mi borrador' })).toBeEnabled();
  await page.keyboard.press('Escape');
  await guide.getByRole('button', { name: 'Elegir Paladín' }).click();
  await expect(guide.getByText('✓ Es tu clase')).toBeVisible();
  await expect.poll(async () => (await read()).class_index).toBe('paladin');
  await page.getByRole('main').getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('heading', { name: 'Características', level: 2 })).toBeVisible();
});
