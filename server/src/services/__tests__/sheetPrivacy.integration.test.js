// Quién lee cada dato de una ficha: su dueña, el DM actual, una compañera de
// campaña y una ajena. Lo privado no sale del servidor, ni por HTTP ni por socket.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apiFetch, connectSocket, emitAck, joinRoom, registerUser, startTestServer, waitForEvent } from './helpers/liveServer.js';

const NOTES = 'SECRETO-NOTAS';
const COMPANION_HIDDEN = [NOTES, 'SECRETO-SECCION', 'SECRETO-TRASFONDO', 'SECRETO-ALINEAMIENTO', 'SECRETO-MOCHILA'];
const COMPANION_SHOWN = ['TEXTO-RASGOS', 'Espada corta', 'Luz'];
const without = (value, words, who) => { const text = JSON.stringify(value); for (const word of words) assert.ok(!text.includes(word), `${who} recibe ${word}`); };
const includes = (value, words, who) => { const text = JSON.stringify(value); for (const word of words) assert.ok(text.includes(word), `${who} no recibe ${word}`); };

const SHEET = {
  class_index: 'rogue', race_index: 'elf', pronouns: 'ella',
  notes: NOTES, background: 'SECRETO-TRASFONDO', alignment: 'SECRETO-ALINEAMIENTO', features: 'TEXTO-RASGOS',
  custom_sections: [{ id: 's', title: 'Diario', type: 'texto', content: 'SECRETO-SECCION' }],
  inventory: [
    { id: 'arma', name: 'Espada corta', qty: 1, slot: 'mano-principal', weapon: { damageDice: '1d6', damageType: 'piercing', weaponRange: 'Melee', properties: ['finesse', 'light'] } },
    { id: 'mochila', name: 'SECRETO-MOCHILA', qty: 1, slot: null },
  ],
  spells: { known: [{ index: 'light', name: 'Luz', level: 0 }], prepared: [] },
};

async function setup(run) {
  const server = await startTestServer();
  try {
    const cookies = {};
    const as = {};
    await Promise.all(['dm', 'duena', 'companera', 'ajena'].map(async (name) => {
      cookies[name] = await registerUser(server.baseUrl, { username: `${name}-ficha`, displayName: name });
      as[name] = (method, url, body) => apiFetch(server.baseUrl, cookies[name], method, `/api${url}`, body);
    }));
    const { campaign } = (await as.dm('POST', '/campaigns', { campaignType: 'campana', name: 'Faro', start: 'aventura' })).body;
    for (const name of ['duena', 'companera']) await as[name]('POST', '/campaigns/join', { code: campaign.inviteCode });
    const { character } = (await as.duena('POST', '/characters', { name: 'Lía', campaign_id: campaign.id })).body;
    const saved = await as.duena('PUT', `/characters/${character.id}`, SHEET);
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    await run({ server, cookies, as, campaignId: campaign.id, id: character.id });
  } finally {
    await server.stop();
  }
}

test('cada lector recibe lo suyo y a una ajena la ficha no le existe', () => setup(async ({ as, id }) => {
  const read = async (viewer) => (await as[viewer]('GET', `/characters/${id}`)).body;

  const own = await read('duena');
  assert.equal(own.editable, true);
  includes(own, [...COMPANION_HIDDEN, ...COMPANION_SHOWN], 'la dueña');

  const dm = await read('dm');
  assert.equal(dm.editable, false);
  assert.ok(!('notes' in dm.character));
  without(dm, [NOTES], 'el DM');
  includes(dm, [...COMPANION_HIDDEN.filter((word) => word !== NOTES), ...COMPANION_SHOWN], 'el DM');

  const mate = await read('companera');
  without(mate, COMPANION_HIDDEN, 'la compañera');
  includes(mate, COMPANION_SHOWN, 'la compañera');
  assert.deepEqual(mate.character.inventory.map((item) => item.id), ['arma']);
  // Lo que la ficha de solo lectura y sus cálculos necesitan.
  for (const key of ['name', 'pronouns', 'level', 'abilities', 'hp_current', 'hp_max', 'ac', 'speed', 'save_proficiencies', 'visual', 'unarmed']) {
    assert.deepEqual(mate.character[key], own.character[key], key);
  }
  // Lista cerrada: una columna nueva no puede llegar a un compañero sin decidirlo.
  const extra = ['all_proficiencies', 'wizard_data', 'presentation'];
  const hidden = ['notes', 'custom_sections', 'background', 'alignment', 'wizard_step', 'dm_category', 'hit_dice_spent', 'miniature_favorites'];
  assert.deepEqual(Object.keys(own.character).filter((key) => !(key in mate.character)).sort(), [...hidden].sort());
  assert.deepEqual(Object.keys(mate.character).filter((key) => !(key in own.character)).sort(), ['all_proficiencies', 'presentation']);
  assert.ok(extra.every((key) => key in mate.character));

  const missing = await as.ajena('GET', '/characters/999999');
  const stranger = await as.ajena('GET', `/characters/${id}`);
  assert.equal(stranger.status, 404);
  assert.deepEqual(stranger.body, missing.body, 'no se distingue de una ficha que no existe');
}));

test('el acceso sigue a la campaña: antiguos DM y compañeras pierden la ficha', () => setup(async ({ as, id, campaignId }) => {
  const status = async (viewer) => (await as[viewer]('GET', `/characters/${id}`)).status;
  const { campaign: other } = (await as.ajena('POST', '/campaigns', { campaignType: 'escaramuza' })).body;
  await as.duena('POST', '/campaigns/join', { code: other.inviteCode });
  assert.equal((await as.duena('PUT', `/characters/${id}`, { campaign_id: other.id })).status, 200);
  assert.deepEqual([await status('dm'), await status('companera'), await status('ajena')], [404, 404, 200]);

  await as.duena('PUT', `/characters/${id}`, { campaign_id: null });
  assert.deepEqual([await status('ajena'), await status('duena')], [404, 200]);

  await as.duena('PUT', `/characters/${id}`, { campaign_id: campaignId });
  assert.deepEqual([await status('dm'), await status('companera')], [200, 200]);

  // Un enemigo del DM sigue sin existir para la mesa.
  const { character: boss } = (await as.dm('POST', '/characters', { name: 'Ogro', kind: 'boss', campaign_id: campaignId })).body;
  assert.equal((await as.companera('GET', `/characters/${boss.id}`)).status, 404);
}));

test('ni los sockets ni los listados llevan datos privados', () => setup(async ({ server, cookies, as, id, campaignId }) => {
  await as.duena('PUT', `/characters/${id}`, { status: 'complete' });
  const traffic = { dm: [], companera: [], ajena: [] };
  const sockets = {};
  for (const viewer of Object.keys(traffic)) {
    sockets[viewer] = await connectSocket(server, cookies[viewer]);
    sockets[viewer].onAny((...event) => traffic[viewer].push(event));
  }
  for (const viewer of ['dm', 'companera']) traffic[viewer].push(await joinRoom(sockets[viewer], campaignId));
  const owner = await connectSocket(server, cookies.duena);
  await joinRoom(owner, campaignId);

  await emitAck(sockets.dm, 'combat:add', { campaignId, kind: 'pj', name: 'Lía', characterId: id, initiative: 12 });
  await emitAck(sockets.dm, 'combat:start', { campaignId, rerollAll: false });
  await as.duena('PUT', `/characters/${id}`, { ...SHEET, hp_current: 3 });
  await as.duena('PUT', `/characters/${id}`, { inventory: SHEET.inventory.map((item) => ({ ...item, slot: null })) });
  const last = Promise.all(['dm', 'companera'].map((viewer) => waitForEvent(sockets[viewer], 'chat:new', ({ body }) => body === 'CENTINELA')));
  await emitAck(owner, 'chat:send', { campaignId, text: 'CENTINELA' });
  await last;

  assert.ok(traffic.companera.length > 3);
  for (const [viewer, events] of Object.entries(traffic)) without(events, COMPANION_HIDDEN, `el socket de ${viewer}`);
  without(traffic.ajena, ['Lía', 'CENTINELA'], 'el socket de la ajena');

  const base = `/campaigns/${campaignId}`;
  const lists = ['/characters', '/campaigns', base, ...['hoja-de-grupo', 'mapa-activo', 'bestiario', 'archivo', 'mundo'].map((tail) => `${base}/${tail}`)];
  for (const viewer of ['dm', 'companera', 'ajena']) {
    for (const path of lists) without((await as[viewer]('GET', path)).body, COMPANION_HIDDEN, `${viewer} en ${path}`);
    for (const tail of ['notas', 'favoritos', 'conjuros', 'presentacion', 'progresion']) {
      assert.equal((await as[viewer]('GET', `/characters/${id}/${tail}`)).status, 403, `${viewer} ${tail}`);
    }
  }
}));
