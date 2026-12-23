// Gasto de espacios de conjuro contra el servidor real, desde la ficha y desde
// el tablero (criterios de la Fase 1 del programa de gameplay).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, connectSocket, emitAck, joinRoom, registerUser, startTestServer } from './helpers/liveServer.js';

const spells = [
  { index: 'magic-missile', name: 'Proyectil mágico', level: 1, range: '120 feet', damage: { damage_type: { index: 'force' }, damage_at_slot_level: { 1: '3d4 + 3', 2: '4d4 + 4' } } },
  { index: 'fire-bolt', name: 'Descarga de fuego', level: 0, range: '120 feet', attack_type: 'ranged', damage: { damage_type: { index: 'fire' }, damage_at_character_level: { 1: '1d10' } } },
  { index: 'cure-wounds', name: 'Curar heridas', level: 1, range: 'Touch', heal_at_slot_level: { 1: '1d8 + MOD', 2: '2d8 + MOD' } },
  { index: 'eyebite', name: 'Mirada penetrante', level: 6, range: 'Self' },
];
const levels = [
  ['wizard', 2, [3]], ['cleric', 3, [4, 2]], ['warlock', 2, [2]], ['warlock', 3, [0, 2]],
  ['warlock', 11, [0, 0, 0, 0, 3], { mystic_arcanum_level_6: 1 }], ['paladin', 1, []],
];

async function setup(run) {
  const server = await startTestServer();
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    const dm = await registerUser(server.baseUrl, { username: 'direccion' });
    const player = await registerUser(server.baseUrl, { username: 'jugadora' });
    const { id: campaignId, inviteCode } = (await apiFetch(server.baseUrl, dm, 'POST', '/api/campaigns', { campaignType: 'escaramuza', presetId: 'primordial', withDm: true })).body.campaign;
    await apiFetch(server.baseUrl, player, 'POST', '/api/campaigns/join', { code: inviteCode });
    for (const spell of spells) {
      db.prepare("INSERT INTO srd_entries (category, idx, name_en, data) VALUES ('spells', ?, ?, ?)").run(spell.index, spell.name, JSON.stringify({ casting_time: '1 action', ...spell }));
    }
    for (const [name, level, slots, specific = {}] of levels) {
      db.prepare(`INSERT INTO class_levels (class_index, level, prof_bonus, ability_score_bonuses, spell_slots, class_specific) VALUES (?, ?, 2, 0, ?, ?)`)
        .run(name, level, JSON.stringify(Array.from({ length: 9 }, (_, i) => slots[i] ?? 0)), JSON.stringify(specific));
    }
    const create = (name, classIndex, level) => Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,class_index,hp_max,hp_current,ac,status,kind,abilities,spells)
      SELECT id,?,?,?,?,20,20,12,'complete','pj','{"int":16,"wis":16}',? FROM users WHERE username='jugadora'`)
      .run(campaignId, name, level, classIndex, JSON.stringify({ known: spells.map(({ index, name: spell, level: each }) => ({ index, name: spell, level: each })), prepared: spells.map(({ index }) => index) })).lastInsertRowid);
    const as = (cookie) => (method, url, body) => apiFetch(server.baseUrl, cookie, method, `/api${url}`, body);
    await run({
      server, db, campaignId, create, player, asDm: as(dm), asPlayer: as(player),
      cast: (id, spellIndex, slotLevel) => as(player)('POST', `/characters/${id}/lanzar`, { spellIndex, slotLevel }),
      used: (id) => JSON.parse(db.prepare('SELECT spells FROM characters WHERE id=?').get(id).spells).slotsUsed ?? {},
      last: () => db.prepare('SELECT body FROM chat_messages ORDER BY id DESC LIMIT 1').get().body,
    });
  } finally {
    db.close();
    await server.stop();
  }
}

test('la ficha gasta espacios, escala la tirada y respeta los descansos', { timeout: 40000 }, () => setup(async ({ campaignId, create, asDm, asPlayer, cast, used, last }) => {
  const rest = (tipo) => asDm('POST', `/campaigns/${campaignId}/descanso`, { tipo });
  const mage = create('Elda', 'wizard', 2);
  const first = await cast(mage, 'magic-missile');
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.deepEqual([first.body.slotLevel, first.body.remaining, first.body.roll], [1, 2, { kind: 'dano', dice: ['3d4 + 3'] }]);
  assert.equal(last(), 'Elda lanza Proyectil mágico (espacio de nivel 1, quedan 2).');
  await cast(mage, 'magic-missile', 1);
  await cast(mage, 'magic-missile', 1);
  const empty = await cast(mage, 'magic-missile', 1);
  assert.deepEqual([empty.status, empty.body.error], [400, 'No te quedan espacios de nivel 1']);
  assert.equal((await cast(mage, 'magic-missile', 2)).body.error, 'No tienes espacios de nivel 2');
  // Los trucos no gastan nada.
  assert.equal((await cast(mage, 'fire-bolt')).status, 200);
  assert.deepEqual(used(mage), { 1: 3 });

  // Guardar el grimorio con una copia antigua no devuelve espacios.
  const { character } = (await asPlayer('GET', `/characters/${mage}`)).body;
  await asPlayer('PUT', `/characters/${mage}`, { spells: { ...character.spells, slotsUsed: {}, slots: { 1: 9 } } });
  assert.deepEqual(used(mage), { 1: 3 });

  // El descanso corto solo devuelve la magia de pacto.
  const warlock = create('Vex', 'warlock', 2);
  await cast(warlock, 'magic-missile');
  await rest('corto');
  assert.deepEqual([used(mage), used(warlock)], [{ 1: 3 }, {}]);
  assert.match(last(), /espacios de pacto: Vex\./);
  await rest('largo');
  assert.deepEqual(used(mage), {});

  // El espacio que se gasta es el elegido, y la curación crece con él.
  const cleric = create('Bera', 'cleric', 3);
  assert.deepEqual((await cast(cleric, 'cure-wounds', 2)).body.roll, { kind: 'curacion', dice: ['2d8 + 3'] });
  assert.deepEqual(used(cleric), { 2: 1 });
}));

test('pacto, arcanos, clases sin espacios y fichas sin límite', { timeout: 40000 }, () => setup(async ({ db, create, cast, used, asPlayer }) => {
  // El pacto lanza siempre a su nivel y no se rellena al subir.
  const warlock = create('Vex', 'warlock', 2);
  await cast(warlock, 'magic-missile');
  db.prepare('UPDATE characters SET level=3 WHERE id=?').run(warlock);
  assert.equal((await cast(warlock, 'magic-missile')).body.slotLevel, 2);
  assert.equal((await cast(warlock, 'magic-missile')).status, 400);
  assert.deepEqual(used(warlock), { 2: 2 });

  // El arcano místico es un uso aparte que no sirve para conjuros menores.
  const elder = create('Orm', 'warlock', 11);
  for (let i = 0; i < 3; i++) assert.equal((await cast(elder, 'magic-missile')).body.slotLevel, 5);
  assert.equal((await cast(elder, 'magic-missile')).status, 400);
  assert.equal((await cast(elder, 'eyebite')).body.slotLevel, 6);
  assert.equal((await cast(elder, 'eyebite')).status, 400);

  assert.equal((await cast(create('Pal', 'paladin', 1), 'cure-wounds')).body.error, 'No tienes espacios de nivel 1');
  const custom = create('Zia', 'custom:7', 2);
  assert.equal((await cast(custom, 'magic-missile')).body.remaining, null);
  assert.equal((await asPlayer('GET', `/characters/${custom}`)).body.character.spell_slots, null);
}));

test('el tablero gasta igual, y solo el DM corrige a mano', { timeout: 40000 }, () => setup(async ({ server, db, campaignId, create, player, asDm, asPlayer, cast, used, last }) => {
  const mage = create('Elda', 'wizard', 2);
  await asDm('GET', `/campaigns/${campaignId}/mapa-activo`);
  db.prepare('UPDATE game_tables SET combat_active=0 WHERE campaign_id=?').run(campaignId);
  db.prepare('UPDATE map_character_tokens SET x=24, y=29 WHERE character_id=?').run(mage);
  const targetId = db.prepare('SELECT map_token_id AS id FROM combatants WHERE campaign_id=? AND primordial_parts IS NOT NULL').get(campaignId).id;
  const socket = await connectSocket(server, player);
  await joinRoom(socket, campaignId);
  const signals = [];
  socket.on('personaje:recursos', ({ characterId }) => signals.push(characterId));
  const board = (id = targetId) => emitAck(socket, 'combate:lanzar-conjuro', { campaignId, characterId: mage, spellIndex: 'magic-missile', slotLevel: 1, target: { kind: 'marcador', id } });

  await assert.rejects(board(99999));
  assert.deepEqual(used(mage), {}, 'un lanzamiento rechazado no gasta');
  await board();
  await cast(mage, 'magic-missile');
  await board();
  assert.deepEqual(used(mage), { 1: 3 });
  assert.match(last(), /espacio de nivel 1, quedan 0/);
  assert.deepEqual(signals, [mage, mage, mage]);
  const hp = db.prepare('SELECT hp_current FROM combatants WHERE map_token_id=?').get(targetId).hp_current;
  await assert.rejects(board(), /No te quedan espacios de nivel 1/);
  assert.equal(db.prepare('SELECT hp_current FROM combatants WHERE map_token_id=?').get(targetId).hp_current, hp);

  const url = `/characters/${mage}/espacios`;
  assert.equal((await asPlayer('PUT', url, { level: 1, used: 0 })).status, 403);
  assert.equal((await asDm('PUT', url, { level: 1, used: 4 })).status, 400);
  assert.equal((await asDm('PUT', url, { level: 1, used: 1 })).status, 200);
  assert.equal(last(), 'El DM ajusta los espacios de Elda: nivel 1, quedan 2 de 3.');
  assert.deepEqual(used(mage), { 1: 1 });
  assert.equal((await asDm('GET', `/characters/${mage}`)).body.canAdjustSlots, true);
  assert.equal((await asPlayer('GET', `/characters/${mage}`)).body.canAdjustSlots, false);
}));
