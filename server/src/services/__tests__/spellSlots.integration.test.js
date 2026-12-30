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
  { index: 'chromatic-orb', name: 'Orbe', level: 1, range: '90 feet', attack_type: 'ranged', damage: { damage_type: { index: 'cold' }, damage_at_slot_level: { 1: '3d8', 2: '4d8' } } },
  { index: 'burning-hands', name: 'Onda', level: 1, range: '60 feet', area_of_effect: { type: 'sphere', size: 20 }, dc: { dc_type: { index: 'dex' }, dc_success: 'half' }, damage: { damage_type: { index: 'thunder' }, damage_at_slot_level: { 1: '2d8' } } },
  { index: 'eyebite', name: 'Mirada penetrante', level: 6, range: 'Self' },
];
const levels = [
  ['wizard', 2, [3]], ['cleric', 3, [4, 2]], ['warlock', 2, [2]], ['warlock', 3, [0, 2]],
  ['warlock', 11, [0, 0, 0, 0, 3], { mystic_arcanum_level_6: 1 }], ['paladin', 1, []], ['fighter', 2, null],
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
        .run(name, level, JSON.stringify(slots ? Array.from({ length: 9 }, (_, i) => slots[i] ?? 0) : []), JSON.stringify(specific));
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
  await cast(warlock, 'magic-missile');
  await rest('largo');
  assert.deepEqual([used(mage), used(warlock)], [{}, {}]);

  // El espacio que se gasta es el elegido, y la curación crece con él.
  const cleric = create('Bera', 'cleric', 3);
  assert.deepEqual((await cast(cleric, 'cure-wounds', 2)).body.roll, { kind: 'curacion', dice: ['2d8 + 3'] });
  assert.deepEqual(used(cleric), { 2: 1 });
}));

test('el ataque lanzado desde la ficha sigue abierto al recargar y no se cobra otra vez', { timeout: 40000 }, () => setup(async ({ campaignId, create, asDm, asPlayer, cast, used }) => {
  const cleric = create('Bera', 'cleric', 3);
  const open = async () => (await asPlayer('GET', `/characters/${cleric}`)).body.character;
  await cast(cleric, 'chromatic-orb', 2);
  const expected = { spellIndex: 'chromatic-orb', slotLevel: 2, roll: { kind: 'dano', dice: ['4d8'] } };
  const reopened = await open();
  assert.deepEqual(reopened.last_cast, expected);
  await cast(cleric, 'fire-bolt');
  await asPlayer('PUT', `/characters/${cleric}`, { spells: { ...reopened.spells, lastCast: { spellIndex: 'chromatic-orb', slotLevel: 9 } } });
  assert.deepEqual((await open()).last_cast, expected, 'ni un truco ni un guardado lo cambian');
  assert.deepEqual(used(cleric), { 2: 1 });
  await cast(cleric, 'cure-wounds');
  assert.equal((await open()).last_cast, null, 'otro conjuro lo cierra');
  await cast(cleric, 'chromatic-orb');
  await asDm('POST', `/campaigns/${campaignId}/descanso`, { tipo: 'largo' });
  assert.equal((await open()).last_cast, null);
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

  // Una clase sin magia no tiene tabla de espacios, y su ficha antigua sigue abriéndose.
  const fighter = create('Gor', 'fighter', 2);
  assert.equal((await asPlayer('GET', `/characters/${fighter}`)).body.character.spell_slots, null);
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
  const other = await registerUser(server.baseUrl, { username: 'otra-mesa' });
  await apiFetch(server.baseUrl, other, 'POST', '/api/campaigns', { campaignType: 'campana', name: 'Otra' });
  assert.equal((await apiFetch(server.baseUrl, other, 'PUT', `/api${url}`, { level: 1, used: 0, reason: 'x' })).status, 403);
  assert.equal((await asDm('PUT', url, { level: 1, used: 1, reason: '  ' })).body.error, 'Escribe el motivo del ajuste');
  assert.equal((await asDm('PUT', url, { level: 1, used: 4, reason: 'x' })).status, 400);
  assert.deepEqual(used(mage), { 1: 3 });
  assert.equal((await asDm('PUT', url, { level: 1, used: 1, reason: 'Amuleto' })).status, 200);
  assert.equal(last(), `${db.prepare("SELECT display_name AS name FROM users WHERE username='direccion'").get().name} ajusta los espacios de Elda: nivel 1, de 0 a 2 de 3. Motivo: Amuleto`);
  assert.deepEqual(used(mage), { 1: 1 });
  assert.equal((await asDm('GET', `/characters/${mage}`)).body.canAdjustSlots, true);
  assert.equal((await asPlayer('GET', `/characters/${mage}`)).body.canAdjustSlots, false);
}));

test('fallar, abarcar a varios o lanzar dos veces a la vez gasta lo justo', { timeout: 40000 }, () => setup(async ({ server, db, campaignId, create, player, asDm, cast, used }) => {
  const mage = create('Elda', 'wizard', 2);
  const allies = [create('Bruno', 'fighter', 2), create('Cira', 'fighter', 2)];
  db.prepare('UPDATE users SET auto_rolls=1').run();
  await asDm('GET', `/campaigns/${campaignId}/mapa-activo`);
  db.prepare('UPDATE game_tables SET combat_active=0 WHERE campaign_id=?').run(campaignId);
  const place = db.prepare('UPDATE map_character_tokens SET x=?, y=? WHERE character_id=?');
  place.run(24, 29, mage);
  allies.forEach((id, i) => place.run(23 + i, 24, id));
  const dragon = db.prepare('SELECT id, map_token_id FROM combatants WHERE campaign_id=? AND primordial_parts IS NOT NULL').get(campaignId);
  const socket = await connectSocket(server, player);
  await joinRoom(socket, campaignId);
  const board = (spellIndex, extra) => emitAck(socket, 'combate:lanzar-conjuro', { campaignId, characterId: mage, spellIndex, slotLevel: 1, ...extra });
  const target = { kind: 'marcador', id: dragon.map_token_id };

  // Contra CA 99 solo acierta un 20 natural: se repite hasta ver un fallo. En el
  // Primordial cuenta la CA de cada zona, no la del combatiente.
  const { primordial_parts: raw } = db.prepare('SELECT primordial_parts FROM combatants WHERE id=?').get(dragon.id);
  const body = JSON.parse(raw);
  for (const part of body.parts ?? body) part.ac = 99;
  db.prepare('UPDATE combatants SET primordial_parts=?, hp_current=900, hp_max=900 WHERE id=?').run(JSON.stringify(body), dragon.id);
  let outcome;
  for (let i = 0; i < 6 && outcome?.hit !== false; i++) {
    db.prepare("UPDATE characters SET spells=json_remove(spells,'$.slotsUsed') WHERE id=?").run(mage);
    db.prepare('UPDATE combatants SET hp_current=900 WHERE id=?').run(dragon.id);
    [outcome] = (await board('chromatic-orb', { target })).outcomes;
  }
  assert.equal(outcome.hit, false, JSON.stringify(outcome));
  assert.deepEqual(used(mage), { 1: 1 });
  assert.equal(db.prepare('SELECT hp_current FROM combatants WHERE id=?').get(dragon.id).hp_current, 900);

  const area = await board('burning-hands', { aim: { x: 24, y: 23 } });
  assert.ok(area.outcomes.length >= 3, JSON.stringify(area.outcomes));
  assert.deepEqual(used(mage), { 1: 2 });

  // Ficha y tablero compiten por el último: solo uno se lo lleva.
  const race = await Promise.allSettled([
    board('magic-missile', { target }), board('magic-missile', { target }),
    cast(mage, 'magic-missile', 1).then((response) => { if (response.status !== 200) throw new Error(response.body.error); }),
  ]);
  assert.equal(race.filter(({ status }) => status === 'fulfilled').length, 1);
  assert.deepEqual(used(mage), { 1: 3 });
}));

test('cambiar de concentración se confirma: cancelar no gasta y aceptar quita solo lo propio', { timeout: 40000 }, () => setup(async ({ server, db, campaignId, create, player, asDm, asPlayer, used }) => {
  for (const [index, name] of [['hex', 'Maleficio'], ['witch-bolt', 'Rayo de bruja']]) {
    db.prepare("INSERT INTO srd_entries (category, idx, name_en, data) VALUES ('spells', ?, ?, ?)")
      .run(index, name, JSON.stringify({ index, name, level: 1, range: '90 feet', duration: 'Up to 1 hour', ritual: false, concentration: true, casting_time: '1 action' }));
  }
  const book = JSON.stringify({ known: [{ index: 'hex', name: 'Maleficio', level: 1 }, { index: 'witch-bolt', name: 'Rayo de bruja', level: 1 }, { index: 'magic-missile', name: 'Proyectil mágico', level: 1 }], prepared: ['hex', 'witch-bolt', 'magic-missile'] });
  const mage = create('Elda', 'wizard', 2);
  const other = create('Vael', 'wizard', 2);
  db.prepare('UPDATE characters SET spells=? WHERE id IN (?,?)').run(book, mage, other);
  await asDm('GET', `/campaigns/${campaignId}/mapa-activo`);
  db.prepare('UPDATE game_tables SET combat_active=0 WHERE campaign_id=?').run(campaignId);
  db.prepare('UPDATE map_character_tokens SET x=24, y=29 WHERE character_id=?').run(mage);
  const dragon = db.prepare('SELECT id, map_token_id AS token FROM combatants WHERE campaign_id=? AND primordial_parts IS NOT NULL').get(campaignId);
  const fighter = (id, spell) => {
    db.prepare('DELETE FROM combatants WHERE character_id=?').run(id);
    return Number(db.prepare("INSERT INTO combatants (campaign_id,kind,character_id,name,hp_max,hp_current,concentration_spell) SELECT campaign_id,'pj',id,name,20,20,? FROM characters WHERE id=?").run(spell, id).lastInsertRowid);
  };
  const [own, ally] = [fighter(mage, 'Maleficio'), fighter(other, 'Maleficio')];
  const timer = (condition, casterId) => ({ condition, remaining: 10, timing: 'end', spell: { name: 'Maleficio', casterId, dc: 13, ability: 'wis' } });
  db.prepare('UPDATE combatants SET conditions=?, condition_timers=? WHERE id=?')
    .run(JSON.stringify(['asustado', 'envenenado']), JSON.stringify([timer('asustado', own), timer('envenenado', ally)]), dragon.id);
  const state = () => ({
    held: db.prepare('SELECT concentration_spell AS spell FROM combatants WHERE id=?').get(own).spell,
    conditions: JSON.parse(db.prepare('SELECT conditions FROM combatants WHERE id=?').get(dragon.id).conditions), used: used(mage),
  });
  const before = { held: 'Maleficio', conditions: ['asustado', 'envenenado'], used: {} };
  assert.deepEqual(state(), before);

  const socket = await connectSocket(server, player);
  await joinRoom(socket, campaignId);
  const board = (spellIndex, replaceConcentration) => new Promise((resolve) => socket.emit('combate:lanzar-conjuro',
    { campaignId, characterId: mage, spellIndex, slotLevel: 1, target: { kind: 'marcador', id: dragon.token }, replaceConcentration }, resolve));
  const sheet = (replaceConcentration) => asPlayer('POST', `/characters/${mage}/lanzar`, { spellIndex: 'witch-bolt', slotLevel: 1, replaceConcentration });

  assert.deepEqual((await board('witch-bolt')).concentration, { current: 'Maleficio', next: 'Rayo de bruja' });
  const fromSheet = await sheet();
  assert.deepEqual([fromSheet.status, fromSheet.body.concentration.current], [409, 'Maleficio']);
  assert.ok((await board('witch-bolt', 'Otro')).concentration, 'aceptar perder otra cosa no vale');
  assert.deepEqual(state(), before, 'sin confirmar se conservan el efecto y los espacios');
  assert.equal((await board('magic-missile')).error, undefined, 'uno sin concentración no pregunta');
  assert.equal(state().held, 'Maleficio');

  const done = await board('witch-bolt', 'Maleficio');
  assert.equal(done.error, undefined);
  assert.deepEqual(state(), { held: 'Rayo de bruja', conditions: ['envenenado'], used: { 1: 2 } });
  assert.equal(db.prepare('SELECT concentration_spell AS spell FROM combatants WHERE id=?').get(ally).spell, 'Maleficio');
  assert.equal((await sheet('Rayo de bruja')).status, 200);
  assert.deepEqual(state().used, { 1: 3 });

  const { spells: facts } = (await asPlayer('GET', `/characters/${mage}/conjuros`)).body;
  assert.deepEqual(facts.hex, { range: '90 feet', duration: 'Up to 1 hour', ritual: false, concentration: true });
}));
