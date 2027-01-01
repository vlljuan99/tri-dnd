// Estilo de combate (#63): se valida contra clase y nivel, Defensa suma a la CA
// en el servidor y la subida de nivel lo ofrece a quien le toca.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, registerUser, startTestServer } from './helpers/liveServer.js';
import { seedCreatorSrd } from './helpers/creatorSrd.js';

const armor = (slot = 'armadura') => ({ id: 'malla', name: 'Cota de malla', qty: 1, slot, weapon: null, armor: { category: 'Heavy', base: 16, dexBonus: false, maxBonus: null } });
const shield = { id: 'escudo', name: 'Escudo', qty: 1, slot: 'escudo', weapon: null, armor: { category: 'Shield', base: 2, dexBonus: false, maxBonus: null } };
const abilities = { str: 16, dex: 10, con: 14, int: 10, wis: 10, cha: 14 };

async function table(run) {
  const server = await startTestServer();
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    seedCreatorSrd(db, new URL('./helpers/creatorSrd.json', import.meta.url));
    const dm = await registerUser(server.baseUrl, { username: 'dama' });
    const player = await registerUser(server.baseUrl, { username: 'jugadora' });
    const as = Object.fromEntries(Object.entries({ dm, player }).map(([who, cookie]) => [who, (method, url, body) => apiFetch(server.baseUrl, cookie, method, `/api${url}`, body)]));
    const { id: campaignId, inviteCode } = (await as.dm('POST', '/campaigns', { campaignType: 'campana', name: 'Mesa' })).body.campaign;
    await as.player('POST', '/campaigns/join', { code: inviteCode });
    const draft = async (fields) => {
      const { id } = (await as.player('POST', '/characters', { name: 'Brunilda', campaign_id: campaignId })).body.character;
      const saved = await as.player('PUT', `/characters/${id}`, { race_index: 'human', abilities, inventory: [armor()], ...fields });
      assert.equal(saved.status, 200, JSON.stringify(saved.body));
      return { id, url: `/characters/${id}`, body: saved.body.character };
    };
    await run({ as, db, draft, campaignId });
  } finally {
    db.close();
    await server.stop();
  }
}

test('el creador valida el estilo contra la clase y el nivel, y la ficha lo recupera', { timeout: 40000 }, () => table(async ({ as, draft }) => {
  const { data } = (await as.player('GET', '/srd/classes/fighter')).body;
  assert.deepEqual(data.fighting_styles_resolved.map(({ level, subclass, options }) => [level, subclass, options.length]), [[1, null, 6], [10, 'champion', 6]]);
  assert.deepEqual(data.fighting_styles_resolved[0].options.filter(({ automatic }) => automatic).map(({ name }) => name), ['Defensa']);

  const rejected = [
    ['fighter', ['fighting-style-defense'], /no está entre los de tu clase/],
    ['fighter', ['fighter-fighting-style-defense', 'fighter-fighting-style-archery'], /Solo puedes elegir un estilo/],
    ['fighter', ['fighter-fighting-style-defense', 'fighter-fighting-style-defense'], /dos veces/],
    ['paladin', ['fighting-style-defense'], /a nivel 2/],
    ['wizard', ['fighter-fighting-style-defense'], /no elige estilo/],
  ];
  for (const [classIndex, fightingStyles, reason] of rejected) {
    const { url, body } = await draft({ class_index: classIndex, wizard_data: { fightingStyles } });
    if (classIndex !== 'fighter') assert.equal(body.ac, 16, 'un estilo que no toca no suma');
    const answer = await as.player('PUT', url, { status: 'complete' });
    assert.equal(answer.status, 400);
    assert.match(answer.body.error, reason);
  }

  const { url, body } = await draft({ class_index: 'fighter', wizard_data: { fightingStyles: ['fighter-fighting-style-defense'] } });
  assert.equal(body.ac, 17);
  assert.equal((await as.player('PUT', url, { status: 'complete' })).status, 200);
  const sheet = (await as.dm('GET', url)).body.character;
  assert.deepEqual(sheet.wizard_data.fightingStyles, ['fighter-fighting-style-defense']);
  assert.equal(sheet.ac, 17);

  const change = async (fields) => (await as.player('PUT', url, fields)).body;
  assert.equal((await change({ inventory: [armor(null), shield] })).character.ac, 12, 'un escudo solo no es llevar armadura');
  assert.equal((await change({ inventory: [armor(), shield] })).character.ac, 19);
  assert.equal((await change({ ac_override: 15 })).character.ac, 15);
  await change({ ac_override: null });
  assert.equal((await change({ wizard_data: { fightingStyles: ['fighter-fighting-style-dueling'] } })).character.ac, 18, 'los demás estilos no tocan la CA');
  assert.match((await change({ wizard_data: { fightingStyles: ['ranger-fighting-style-archery'] } })).error, /no está entre los de tu clase/);
}));

test('una ficha antigua sin estilo, o con uno que dejó de valer, se sigue guardando', { timeout: 40000 }, () => table(async ({ as, draft }) => {
  const { url } = await draft({ class_index: 'fighter' });
  assert.equal((await as.player('PUT', url, { status: 'complete' })).status, 200);
  assert.equal((await as.player('PUT', url, { wizard_data: { fightingStyles: ['fighter-fighting-style-defense'] } })).body.character.ac, 17);
  const changed = await as.player('PUT', url, { class_index: 'wizard' });
  assert.equal(changed.status, 200);
  assert.equal(changed.body.character.ac, 16, 'al cambiar de clase deja de sumar');
  assert.equal((await as.player('PUT', url, { wizard_data: { fightingStyles: ['fighter-fighting-style-defense'], nota: 'x' } })).status, 200);
}));

test('el paladín elige su estilo al subir a nivel 2 y puede corregirlo', { timeout: 40000 }, () => table(async ({ as, db, draft, campaignId }) => {
  const { id, url } = await draft({ class_index: 'paladin' });
  await as.player('PUT', url, { status: 'complete' });
  await as.dm('POST', `/campaigns/${campaignId}/nivel`, { level: 3 });
  const state = (await as.player('GET', `${url}/subida`)).body.state;
  assert.deepEqual(state.options.fightingStyles.map(({ name }) => name), ['Defensa', 'Duelo', 'Combate con armas a dos manos', 'Protección']);
  assert.match((await as.player('POST', `${url}/subir-nivel`, { toLevel: 2 })).body.error, /estilo de combate/);
  const save = (fightingStyle) => as.player('PUT', `${url}/subida`, { toLevel: 2, fightingStyle });
  assert.match((await save('fighter-fighting-style-archery')).body.error, /no está entre los de tu clase/);
  const draftState = (await save('fighting-style-defense')).body.state;
  assert.deepEqual(draftState.changes.filter(({ key }) => key === 'ca').map(({ before, after }) => [before, after]), [['16', '17']]);
  const done = await as.player('POST', `${url}/subir-nivel`, { toLevel: 2 });
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.equal(done.body.character.ac, 17);
  assert.deepEqual(done.body.gained.fightingStyle, { index: 'fighting-style-defense', name: 'Defensa' });

  // El nivel siguiente no vuelve a preguntarlo.
  assert.deepEqual((await as.player('GET', `${url}/subida`)).body.state.options.fightingStyles, []);
  assert.match((await as.player('PUT', `${url}/subida`, { toLevel: 3, fightingStyle: 'fighting-style-dueling' })).body.error, /no concede/);

  const { id: levelupId } = done.body.history[0];
  const proposed = await as.player('POST', `${url}/correcciones`, { levelupId, choices: { fightingStyle: 'fighting-style-dueling' }, reason: 'Llevo espada' });
  assert.equal(proposed.status, 201, JSON.stringify(proposed.body));
  assert.equal((await as.dm('POST', `${url}/correcciones/${proposed.body.corrections[0].id}/resolver`, { approve: true })).status, 200);
  const row = db.prepare('SELECT ac, wizard_data FROM characters WHERE id = ?').get(id);
  assert.equal(row.ac, 16);
  assert.deepEqual(JSON.parse(row.wizard_data).fightingStyles, ['fighting-style-dueling']);
}));

test('una subida anterior a los estilos se puede corregir sin elegir uno', { timeout: 40000 }, () => table(async ({ as, db, draft, campaignId }) => {
  const { id, url } = await draft({ class_index: 'paladin' });
  await as.player('PUT', url, { status: 'complete' });
  await as.dm('POST', `/campaigns/${campaignId}/nivel`, { level: 2 });
  await as.player('PUT', `${url}/subida`, { toLevel: 2, fightingStyle: 'fighting-style-dueling' });
  await as.player('POST', `${url}/subir-nivel`, { toLevel: 2 });
  const old = db.prepare('SELECT id, decisions FROM character_levelups WHERE character_id = ?').get(id);
  const { fightingStyle, ...decisions } = JSON.parse(old.decisions);
  db.prepare('UPDATE character_levelups SET decisions = ? WHERE id = ?').run(JSON.stringify(decisions), old.id);
  db.prepare("UPDATE characters SET wizard_data = '{}' WHERE id = ?").run(id);
  const preview = await as.player('POST', `${url}/correcciones`, { preview: true, levelupId: old.id, choices: { hpMethod: 'fijo' } });
  assert.equal(preview.status, 200, JSON.stringify(preview.body));
  // Y desde la ficha se apunta el que falta.
  assert.equal((await as.player('PUT', url, { wizard_data: { fightingStyles: ['fighting-style-defense'] } })).body.character.ac, 17);
}));
