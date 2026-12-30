// Turno de entrenamiento del creador (ENS1 a ENS4).
import { createRequire } from 'node:module';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { WIZARD_FLOW_VERSION } from '../client/src/lib/wizard.js';
import { E2E_DATA_DIR, createSkirmish, joinCampaign, registerInContext, uniqueUser, vigilarConexion } from './helpers.js';

const Database = createRequire(path.resolve('server/package.json'))('better-sqlite3');
const shot = (page, name) => process.env.TRAINING_SHOTS && page.screenshot({ path: `${process.env.TRAINING_SHOTS}/${name}.png` });

const ref = (index) => ({ index, name: index });
const CLASSES = {
  fighter: { index: 'fighter', name: 'Guerrero', hit_die: 10, saving_throws: [ref('str'), ref('con')],
    weapon_proficiencies_resolved: ['simple-weapons', 'martial-weapons'], armor_proficiencies_resolved: ['all-armor', 'shield'] },
  wizard: { index: 'wizard', name: 'Mago', hit_die: 6, saving_throws: [ref('int'), ref('wis')], spellcasting: { spellcasting_ability: ref('int') },
    weapon_proficiencies_resolved: ['dagger'], armor_proficiencies_resolved: [] },
};
const spell = (index, name, meta, data) => ({ index, name, translated: true,
  meta: { level: 1, castingTime: '1 action', ...meta },
  data: { index, name, level: meta.level ?? 1, casting_time: '1 action', range: meta.range, concentration: Boolean(meta.concentration), area_of_effect: meta.area, ...data } });
const SPELLS = [
  spell('sleep', 'Dormir', { range: '90 feet', hasDamage: true, area: { type: 'sphere', size: 20 } }, { damage: { damage_at_slot_level: { 1: '5d8' } } }),
  spell('fire-bolt', 'Descarga de fuego', { level: 0, range: '120 feet', hasDamage: true, attackType: 'ranged' },
    { attack_type: 'ranged', damage: { damage_type: ref('fire'), damage_at_character_level: { 1: '1d10' } } }),
  spell('fog-cloud', 'Nube de niebla', { range: '120 feet', concentration: true, area: { type: 'sphere', size: 20 } }),
];

async function mockCompendium(page) {
  await page.route(/\/api\/srd\//, (route) => {
    const [category, index, extra] = new URL(route.request().url()).pathname.replace('/api/srd/', '').split('/');
    if (category === 'classes' && extra) {
      return route.fulfill({ json: { level: { spellSlots: index === 'wizard' ? [2, 0, 0, 0, 0, 0, 0, 0, 0] : [], cantripsKnown: index === 'wizard' ? 1 : null } } });
    }
    if (category === 'classes') {
      return route.fulfill({ json: index ? { index, data: CLASSES[index] } : { results: Object.values(CLASSES).map(({ index: idx, name }) => ({ index: idx, name })) } });
    }
    if (category === 'races') return route.fulfill({ json: index ? { index, data: { speed: 30 } } : { results: [{ index: 'human', name: 'Humano' }] } });
    if (category === 'spells') return route.fulfill({ json: index ? SPELLS.find((entry) => entry.index === index) : { results: SPELLS } });
    return route.fulfill({ status: 404, json: { error: 'Entrada no encontrada' } });
  });
}

const weapon = (id, name, fields) => ({ id, srdIndex: id, name, qty: 1, slot: null, armor: null,
  weapon: { damageDice: '1d8', damageType: 'slashing', properties: [], weaponCategory: 'Martial', weaponRange: 'Melee', ...fields } });

async function openSummary(context, page, fields) {
  await mockCompendium(page);
  const { character } = await (await context.request.post('/api/characters', { data: { kind: 'pj' } })).json();
  const url = `/api/characters/${character.id}`;
  const saved = await context.request.put(url, { data: {
    name: 'Alda', race_index: 'human', wizard_step: 8, wizard_data: { flowVersion: WIZARD_FLOW_VERSION, spellsFor: fields.class_index },
    abilities: { str: 16, dex: 14, con: 14, int: 16, wis: 10, cha: 10 }, ...fields,
  } });
  expect(saved.ok(), await saved.text()).toBe(true);
  await page.goto(`/personajes/${character.id}/asistente`);
  await expect(page.getByRole('heading', { name: 'Tu aventura empieza aquí' })).toBeVisible();
  const entry = page.getByRole('button', { name: 'Probar un turno' });
  await expect(entry).toBeEnabled(); // espera a que cargue la clase
  return { id: character.id, url, entry, training: page.getByRole('dialog', { name: 'El puente de entrenamiento' }) };
}

const FIGHTER = { class_index: 'fighter', inventory: [
  { ...weapon('longsword', 'Espada larga'), slot: 'mano-principal' },
  weapon('longbow', 'Arco largo', { weaponRange: 'Ranged', properties: ['two-handed'], range: { normal: 150, long: 600 }, damageType: 'piercing' }),
] };
const MAGE = { class_index: 'wizard', spells: {
  known: SPELLS.slice(0, 2).map(({ index, name, meta }) => ({ index, name, ...meta })), prepared: ['sleep'],
} };

/** Fija el azar: todos los d20 sacan `value` (0,72 da 15; 0,1 da 3). */
const fixDice = (page, value) => page.evaluate((next) => { Math.random = () => next; }, value);
const cell = (training, col, row) => training.locator(`[data-cell="${col},${row}"]`);
const button = (training, name) => training.getByRole('button', { name, exact: true });
const wideEnough = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('.training').scrollWidth <= innerWidth);

test('diez ensayos dejan la campaña y la ficha intactas y salir vuelve al resumen', async ({ browser, context, page }) => {
  test.setTimeout(90_000);
  const dm = await browser.newContext();
  const db = new Database(path.join(E2E_DATA_DIR, 'tri-dnd.db'), { timeout: 10_000 });
  try {
    await registerInContext(dm, { username: uniqueUser('dm') });
    const username = uniqueUser('alda');
    await registerInContext(context, { username });
    const send = async (method, url, data) => {
      const response = await dm.request[method](url, { data });
      expect(response.ok(), `${method} ${url}`).toBe(true);
      return response.json();
    };
    const { campaign } = await send('post', '/api/campaigns', { campaignType: 'campana' });
    await joinCampaign(context, campaign.inviteCode);
    const base = `/api/campaigns/${campaign.id}`;
    const { map } = await send('post', `${base}/mapas`, { name: 'Cripta' });
    const floor = map.floors[0].id;
    const { room } = await send('post', `${base}/mapas/${map.id}/plantas/${floor}/salas`, { name: 'Nave', x: 0, y: 0, width: 8, height: 6 });
    // Una partida a medias: héroe colocado, iniciativa, recursos gastados, chat y sala en niebla.
    const heroId = Number(db.prepare(`INSERT INTO characters (user_id, campaign_id, name, level, class_index, hp_max, hp_current, ac, status, kind, inventory, spells)
      SELECT id, ?, 'Bruna', 3, 'wizard', 18, 9, 12, 'complete', 'pj', '[]', '{"known":[],"prepared":[],"slotsUsed":{"1":2}}' FROM users WHERE username = ?`)
      .run(campaign.id, username).lastInsertRowid);
    db.prepare('INSERT INTO map_character_tokens (map_id, character_id, room_id, x, y) VALUES (?, ?, ?, 2, 3)').run(map.id, heroId, room.id);
    db.prepare("INSERT INTO combatants (campaign_id, character_id, kind, name, initiative) VALUES (?, ?, 'pj', 'Bruna', 14)").run(campaign.id, heroId);
    db.prepare("INSERT INTO chat_messages (campaign_id, body) VALUES (?, 'Seguimos el jueves')").run(campaign.id);

    const { id, url, entry, training } = await openSummary(context, page, { ...FIGHTER, campaign_id: campaign.id });
    await expect(page.locator('.wizard-save')).toHaveAttribute('data-state', 'saved');
    await page.waitForTimeout(1200); // último autoguardado del asistente
    // Todas las tablas: ficha, inventario, posiciones, iniciativa, recursos, chat y niebla.
    const snapshot = () => Object.fromEntries(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()
      .map(({ name }) => [name, db.prepare(`SELECT * FROM "${name}"`).all()]));
    const before = snapshot();
    expect(before.map_rooms.find((entryRow) => entryRow.id === room.id).revealed).toBe(0);
    const writes = [];
    page.on('request', (request) => { if (request.method() !== 'GET') writes.push(`${request.method()} ${request.url()}`); });

    await entry.click();
    await expect(training).toBeVisible();
    await shot(page, 'puente');
    await fixDice(page, 0.72);
    for (let run = 0; run < 10; run += 1) {
      await cell(training, 3, 4).click();
      await button(training, 'Mover aquí').click();
      await button(training, 'Espada larga').click();
      await cell(training, 3, 3).click();
      await button(training, 'Atacar').click();
      await button(training, 'Tirar daño').click();
      await expect(cell(training, 3, 3)).toHaveAccessibleName(/0 de 7 PG/);
      await button(training, 'Reiniciar').click();
      await expect(cell(training, 3, 3)).toHaveAccessibleName(/7 de 7 PG/);
      await expect(cell(training, 3, 8)).toHaveAccessibleName(/Alda, tú/);
    }
    await button(training, 'Volver al resumen').click();
    await expect(training).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Tu aventura empieza aquí' })).toBeVisible();
    await expect(entry).toBeFocused();
    await shot(page, 'resumen');
    await page.waitForTimeout(1200);
    expect(writes).toEqual([]);
    expect(snapshot()).toEqual(before);
    const { character } = await (await context.request.get(url)).json();
    expect([character.id, character.status, character.wizard_step]).toEqual([id, 'draft', 8]);
  } finally {
    db.close();
    await dm.close();
  }
});

test('el guerrero se mueve, falla, acierta y repite con otra arma, solo con teclado a 390 px', async ({ context, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await registerInContext(context, { username: uniqueUser('guerrero') });
  const { entry, training } = await openSummary(context, page, FIGHTER);
  await entry.press('Enter');
  const result = training.getByRole('region', { name: 'Resultado' });
  const press = (name) => button(training, name).press('Enter');

  // Fuera de alcance no se puede atacar
  await press('Espada larga');
  await cell(training, 3, 8).focus();
  for (let step = 0; step < 5; step += 1) await page.keyboard.press('ArrowUp');
  await expect(cell(training, 3, 3)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(training.getByText(/Demasiado lejos/)).toBeVisible();
  await expect(button(training, 'Atacar')).toBeDisabled();
  // Escape cancela la acción antes de cerrar
  await page.keyboard.press('Escape');
  await expect(training).toBeVisible();

  await cell(training, 3, 3).focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(training.getByText('Mover hasta ahí cuesta 20 pies de 30.')).toBeVisible();
  await shot(page, 'movil-mover');
  await page.keyboard.press('Tab');
  await expect(button(training, 'Mover aquí')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(result).toContainText('20 pies de movimiento');
  await expect(result).toBeFocused();

  // Fallo: causa, coste y sin daño
  await fixDice(page, 0.1);
  await press('Espada larga');
  await cell(training, 3, 3).press('Enter');
  await press('Atacar');
  await expect(result).toContainText('3 en el d20 +5 = 8, no llega a la CA 15');
  await expect(result).toContainText('Tu acción');
  await expect(result).toContainText('Sin daño');
  await expect(button(training, 'Tirar daño')).toHaveCount(0);
  await shot(page, 'movil-fallo');
  await cell(training, 3, 3).press('Enter');
  await expect(button(training, 'Atacar')).toBeDisabled();

  // Acierto: un único daño
  await press('Empezar otro turno');
  await fixDice(page, 0.72);
  await press('Espada larga');
  await cell(training, 3, 3).press('Enter');
  await press('Atacar');
  await expect(button(training, 'Tirar daño')).toBeFocused();
  await shot(page, 'movil-acierto');
  await page.keyboard.press('Enter');
  await expect(result).toContainText('9 de daño cortante');
  await expect(button(training, 'Tirar daño')).toHaveCount(0);
  await expect(cell(training, 3, 3)).toHaveAccessibleName(/0 de 7 PG/);
  expect(await wideEnough(page)).toBe(true);

  // Otro equipo: empieza de nuevo y dispara desde la orilla
  await press('Arco largo');
  await expect(cell(training, 3, 3)).toHaveAccessibleName(/7 de 7 PG/);
  await expect(button(training, 'Espada larga')).toBeVisible();
  await training.getByRole('region', { name: 'Acciones', exact: true }).getByRole('button', { name: 'Arco largo' }).press('Enter');
  await cell(training, 6, 1).press('Enter');
  await press('Atacar');
  await expect(result).toContainText('¡Impacta!');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(training).toHaveCount(0);
  await expect(entry).toBeFocused();
});

test('el mago recoloca el área, cancela sin gastar y practica la concentración', async ({ context, page }) => {
  await registerInContext(context, { username: uniqueUser('mago') });
  const { entry, training } = await openSummary(context, page, MAGE);
  await entry.click();
  await fixDice(page, 0.72);
  const aim = training.getByRole('region', { name: 'Lo que vas a hacer' });
  const result = training.getByRole('region', { name: 'Resultado' });
  const slots = (left) => training.getByRole('img', { name: `Nivel 1: quedan ${left} de 2 espacios` });

  await training.getByRole('button', { name: /^Dormir/ }).click();
  await expect(aim).toContainText('Tu acción y un espacio de nivel 1 (te quedan 2)');
  await cell(training, 3, 2).click();
  await expect(aim).toContainText('También alcanza a los tuyos: Guardia');
  await expect(cell(training, 4, 4)).toHaveAccessibleName(/dentro del área/);
  await shot(page, 'mago-dentro');
  await cell(training, 3, 0).click();
  await expect(aim).toContainText('Dentro: Trasgo, Trasgo arquero.');
  await expect(aim).not.toContainText('alcanza a los tuyos');
  await expect(cell(training, 4, 4)).not.toHaveAccessibleName(/dentro del área/);
  await button(training, 'Cancelar').click();
  await expect(slots(2)).toBeVisible();
  await expect(training.getByText('Libre')).toHaveCount(2);

  // Conjuro de concentración prestado de su clase
  await training.getByRole('button', { name: /^Nube de niebla.*de práctica/ }).click();
  await expect(aim).toContainText('Pide concentración');
  await cell(training, 3, 1).click();
  await button(training, 'Lanzar').click();
  await expect(slots(1)).toBeVisible();
  await expect(result).toContainText('un espacio de nivel 1. Te queda 1 de 2.');
  await expect(result).toContainText('Te concentras en Nube de niebla');
  await expect(cell(training, 3, 1)).toHaveAccessibleName(/zona de Nube de niebla/);
  await shot(page, 'mago-concentracion');
  await fixDice(page, 0.1);
  await button(training, 'Recibir una flecha').click();
  await expect(result).toContainText('Pierdes la concentración');
  await expect(result).toContainText('contra CD 10');
  await expect(cell(training, 3, 1)).not.toHaveAccessibleName(/zona/);

  await page.setViewportSize({ width: 390, height: 844 });
  await button(training, 'Reiniciar').click();
  await expect(slots(2)).toBeVisible();
  await training.getByRole('button', { name: /^Dormir/ }).click();
  await cell(training, 3, 2).click();
  await expect(button(training, 'Lanzar')).toBeInViewport();
  await expect(button(training, 'Cancelar')).toBeInViewport({ ratio: 1 });
  await page.waitForTimeout(300);
  await shot(page, 'movil-mago');
  expect(await wideEnough(page)).toBe(true);
});

test('investiga la inscripción y sale a conocer a su héroe, con teclado a 390 px', async ({ context, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await registerInContext(context, { username: uniqueUser('ensayo') });
  const { url, entry, training } = await openSummary(context, page, { ...FIGHTER, skill_proficiencies: ['investigation', 'athletics'] });
  await entry.scrollIntoViewIfNeeded();
  await shot(page, 'movil-resumen');
  await entry.press('Enter');
  const aim = training.getByRole('region', { name: 'Lo que vas a hacer' });
  const result = training.getByRole('region', { name: 'Resultado' });
  await button(training, 'Investigar la inscripción').press('Enter');
  await expect(aim).toContainText('1d20 +5 contra CD 12 (Inteligencia +3, competencia +2)');
  await expect(aim).toContainText('Ponte junto a la piedra');
  await expect(button(training, 'Investigar')).toBeDisabled();
  await button(training, 'Moverte').press('Enter');
  await cell(training, 5, 8).press('Enter');
  await button(training, 'Mover aquí').press('Enter');
  await cell(training, 6, 8).press('Enter');
  await fixDice(page, 0.1);
  await shot(page, 'movil-inscripcion');
  await button(training, 'Investigar').press('Enter');
  await expect(result).toContainText('3 en el d20 +5 = 8, no llega a la CD 12');
  await expect(result).toContainText('Tu acción');
  await button(training, 'Empezar otro turno').press('Enter');
  await fixDice(page, 0.72);
  await cell(training, 6, 8).press('Enter');
  await button(training, 'Investigar').press('Enter');
  await expect(result).toContainText('Descifras la inscripción');
  await expect(result).toBeFocused();
  await shot(page, 'movil-descifrada');
  expect(await wideEnough(page)).toBe(true);

  await button(training, 'Terminar y conocer a tu héroe').press('Enter');
  const intro = page.getByRole('dialog', { name: 'Alda' });
  await expect(training).toHaveCount(0);
  await expect(intro.getByRole('listitem')).toHaveCount(3);
  await expect(intro.getByRole('listitem').first()).toContainText('Espada larga');
  await expect(intro).toContainText('Prueba de Atletismo');
  // Un borrador no se puede compartir
  await expect(intro).toContainText('Es un borrador: solo lo ves tú');
  await expect(intro.getByRole('button', { name: 'Compartir en la mesa' })).toHaveCount(0);
  expect((await context.request.post(`${url}/presentacion/mesa`)).status()).toBe(409);
  await shot(page, 'movil-heroe-borrador');
  await page.keyboard.press('Escape');
  await expect(intro).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Tu aventura empieza aquí' })).toBeVisible();
});

test('finalizar sin ensayar funciona como siempre; compartir es aparte y no filtra lo privado', async ({ browser, context, page }) => {
  test.setTimeout(90_000);
  const dm = await browser.newContext();
  const mate = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  try {
    const conexion = await vigilarConexion(mate);
    const bodies = [];
    mate.on('response', (response) => { if (new URL(response.url()).pathname.startsWith('/api/')) bodies.push(response.text().catch(() => '')); });
    await registerInContext(dm, { username: uniqueUser('dm') });
    await registerInContext(mate, { username: uniqueUser('bruno') });
    await registerInContext(context, { username: uniqueUser('alda') });
    const { id: campaignId, inviteCode } = await createSkirmish(dm);
    await joinCampaign(context, inviteCode);
    await joinCampaign(mate, inviteCode);
    const theirs = await mate.newPage();
    await theirs.goto(`/campanas/${campaignId}`);

    const { id, url } = await openSummary(context, page, { ...FIGHTER, campaign_id: campaignId, skill_proficiencies: ['athletics', 'perception'],
      wizard_data: { flowVersion: WIZARD_FLOW_VERSION, spellsFor: 'fighter', abilityMethod: 'manual', baseAbilities: { str: 16, dex: 14, con: 14, int: 16, wis: 10, cha: 10 } } });
    await context.request.put(`${url}/presentacion`, { data: {
      answers: { deudas: 'SECRETO: debo oro a Marsa', temores: 'El mar de noche' }, shared: { answers: ['temores'], strengths: ['perception'] },
    } });
    const shares = [];
    page.on('request', (request) => { if (request.url().includes('/presentacion/mesa')) shares.push(request.method()); });
    await page.getByRole('button', { name: 'Finalizar personaje' }).click();
    await page.waitForURL(new RegExp(`/personajes/${id}(\\?|$)`), { timeout: 60_000 });
    await page.keyboard.press('Escape'); // guía de la ficha
    const offer = page.getByRole('region', { name: 'Personaje terminado' });
    await expect(offer).toBeVisible();
    await page.waitForTimeout(800);
    expect(shares).toEqual([]);
    expect(await conexion.trafico()).not.toContain('se presenta al grupo');
    const skip = page.getByRole('dialog').getByRole('button', { name: /Saltar|Cerrar|Omitir/ });
    if (await skip.count()) await skip.first().click();
    await shot(page, 'ficha-oferta');

    const open = offer.getByRole('button', { name: 'Presentar a tu héroe' });
    await open.press('Enter');
    const intro = page.getByRole('dialog', { name: 'Alda' });
    const share = intro.getByRole('region', { name: 'Compartir con tu grupo' });
    await expect(share).toContainText('El mar de noche');
    await expect(share).toContainText('Percepción');
    await expect(share).not.toContainText('SECRETO');
    expect(shares).not.toContain('POST');
    await shot(page, 'heroe-compartir');
    await intro.getByRole('button', { name: 'Compartir en la mesa' }).dblclick();
    await expect(share.getByRole('status')).toContainText('Ya está en el registro');
    await expect(intro.getByRole('button', { name: 'Compartir en la mesa' })).toHaveCount(0);
    expect(shares.filter((method) => method === 'POST')).toHaveLength(1);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.querySelector('.hero-intro').scrollWidth <= innerWidth)).toBe(true);
    await shot(page, 'movil-heroe-compartido');
    await page.keyboard.press('Escape');
    await expect(open).toBeFocused();

    // El compañero lo lee en el registro: una vez y solo lo elegido.
    await expect.poll(() => conexion.trafico()).toContain('se presenta al grupo');
    await theirs.reload();
    await theirs.getByRole('button', { name: /^Abrir mesa/ }).filter({ visible: true }).first().click({ timeout: 30_000 });
    const card = theirs.getByRole('region', { name: 'Presentación de Alda' });
    await expect(card).toHaveCount(1);
    await expect(card).toContainText('El mar de noche');
    await card.scrollIntoViewIfNeeded();
    await shot(theirs, 'movil-registro');
    const seen = await conexion.trafico() + (await Promise.all(bodies)).join('\n')
      + await (await mate.request.get(url)).text() + await (await mate.request.get(`/api/campaigns/${campaignId}/hoja-de-grupo`)).text();
    for (const hidden of ['SECRETO', 'Atletismo', 'athletics']) expect(seen).not.toContain(hidden);

    // La oferta no vuelve; el botón sigue en Historia.
    await page.goto(`/personajes/${id}?seccion=historia`);
    await expect(page.getByRole('button', { name: 'Presentar a tu héroe' })).toHaveCount(1);
    await expect(offer).toHaveCount(0);
  } finally {
    await dm.close();
    await mate.close();
  }
});
