// Lo que pidieron las partidas de prueba: final y reintento en solitario,
// enemigos colocados que entran en combate, y conjuros al crear la ficha.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { getSkirmishPreset, soloMap } from '../skirmishPresets.js';
import { apiFetch, connectSocket, emitAck, joinRoom, registerUser, startTestServer, waitForEvent } from './helpers/liveServer.js';

test('el mapa en solitario recorta la escolta y ajusta al jefe sin tocar el original', () => {
  const foes = (map) => map.floors.map((floor) => floor.rooms.map((room) => (room.tokens ?? []).filter((t) => (t.kind ?? 'enemigo') === 'enemigo')));
  const original = getSkirmishPreset('cripta-anegada').map;
  const [[, nave, sagrario]] = foes(soloMap(original));
  assert.equal(nave.length, 2);
  assert.deepEqual(sagrario.map(({ name, monsterIndex, solo }) => [name, monsterIndex, solo]), [['El Duodécimo Silente', 'ghast', undefined]]);
  assert.equal(foes(original)[0][2].length, 3);
  assert.equal(foes(soloMap(getSkirmishPreset('paso-del-cuervo').map))[0][0].at(-1).monsterIndex, 'thug');
  assert.equal(foes(soloMap(getSkirmishPreset('puente-igneo').map))[0][0].at(-1).overrides.hp, 60);
});

async function withServer(run) {
  const server = await startTestServer();
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  const sockets = [];
  try {
    await run({ server, db, call: (cookie, method, url, body) => apiFetch(server.baseUrl, cookie, method, url, body),
      connect: async (cookie, campaignId) => {
        const socket = await connectSocket(server, cookie);
        sockets.push(socket);
        await joinRoom(socket, campaignId);
        return socket;
      } });
  } finally {
    for (const socket of sockets) socket.close();
    db.close();
    await server.stop();
  }
}

test('la derrota en solitario termina el combate y se puede reintentar', { timeout: 30000 }, () => withServer(async ({ server, db, call, connect }) => {
  const player = await registerUser(server.baseUrl, { username: 'solitaria' });
  const other = await registerUser(server.baseUrl, { username: 'ajena' });
  const hero = Number(db.prepare(`INSERT INTO characters (user_id,name,level,class_index,hp_max,hp_current,ac,status,kind,spells,class_resources)
    SELECT id,'Gor',1,'fighter',12,12,16,'complete','pj','{}','{"segundo-aliento":1}' FROM users WHERE username='solitaria'`).run().lastInsertRowid);
  const { id } = (await call(player, 'POST', '/api/campaigns', { campaignType: 'escaramuza', presetId: 'paso-del-cuervo', characterId: hero })).body.campaign;
  const firstMap = db.prepare('SELECT active_map_id AS id FROM game_tables WHERE campaign_id=?').get(id).id;
  assert.deepEqual(JSON.parse(db.prepare('SELECT class_resources AS r FROM characters WHERE id=?').get(hero).r)['segundo-aliento'] ?? 0, 0, 'entra con sus recursos');
  const sheet = await call(player, 'GET', `/api/characters/${hero}`);
  assert.equal(sheet.body.leveling.grantedLevel, 3);
  assert.equal(sheet.body.leveling.canLevelUp, true);

  // El último golpe: el PJ muere y el turno pasa al enemigo
  db.prepare('UPDATE characters SET hp_current=0 WHERE id=?').run(hero);
  db.prepare("UPDATE combatants SET death_state='dying', death_failures=2 WHERE character_id=?").run(hero);
  const socket = await connect(player, id);
  const summary = waitForEvent(socket, 'combate:resumen');
  await emitAck(socket, 'combat:death-save', { campaignId: id, combatantId: db.prepare('SELECT id FROM combatants WHERE character_id=?').get(hero).id, d20: 2 });
  assert.equal((await summary).result, 'derrota');
  const table = () => db.prepare('SELECT * FROM game_tables WHERE campaign_id=?').get(id);
  assert.equal(table().combat_active, 0);
  assert.equal(table().enemy_ai_enabled, 1);

  assert.equal((await call(other, 'POST', `/api/campaigns/${id}/reintentar`)).status, 403);
  assert.equal((await call(player, 'POST', `/api/campaigns/${id}/reintentar`)).status, 200);
  assert.notEqual(table().active_map_id, firstMap);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM maps WHERE campaign_id=?').get(id).n, 1);
  const own = db.prepare('SELECT * FROM combatants WHERE character_id=?').get(hero);
  assert.equal(table().combat_turn_id, own.id, 'vuelve a tener el primer turno');
  assert.equal(own.death_state, 'normal');
  assert.equal(db.prepare('SELECT hp_current FROM characters WHERE id=?').get(hero).hp_current, 12);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM combatants WHERE campaign_id=? AND kind='enemigo'").get(id).n, 2);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM map_character_tokens WHERE character_id=? AND map_id=?').get(hero, table().active_map_id).n, 1);
}));

test('un enemigo colocado o destapado entra en el tracker y al quitarlo sale', { timeout: 30000 }, () => withServer(async ({ server, db, call, connect }) => {
  const dm = await registerUser(server.baseUrl, { username: 'direccion' });
  const { id } = (await call(dm, 'POST', '/api/campaigns', { campaignType: 'escaramuza' })).body.campaign;
  const room = db.prepare('SELECT r.id, f.map_id FROM map_rooms r JOIN map_floors f ON f.id=r.floor_id JOIN maps m ON m.id=f.map_id WHERE m.campaign_id=?').get(id);
  const base = `/api/campaigns/${id}/mapas/${room.map_id}`;
  const place = async (body) => {
    const { status, body: created } = await call(dm, 'POST', `${base}/salas/${room.id}/fichas`, body);
    assert.equal(status, 201);
    return created.token;
  };
  const tracked = () => db.prepare("SELECT name FROM combatants WHERE campaign_id=? AND kind='enemigo' ORDER BY id").all(id).map(({ name }) => name);
  const goblin = await place({ name: 'Trasgo', x: 1, y: 1 });
  const hidden = await place({ name: 'Oculto', x: 2, y: 1, hidden: true });
  await place({ kind: 'objeto', name: 'Cofre', x: 3, y: 1 });
  assert.deepEqual(tracked(), ['Trasgo']);
  await call(dm, 'PATCH', `${base}/fichas/${hidden.id}`, { hidden: false });
  assert.deepEqual(tracked(), ['Trasgo', 'Oculto']);
  await call(dm, 'DELETE', `${base}/fichas/${hidden.id}`);
  assert.deepEqual(tracked(), ['Trasgo']);

  // Terminar el combate no resucita a los caídos en el siguiente
  const socket = await connect(dm, id);
  await place({ name: 'Superviviente', x: 4, y: 1 });
  db.prepare('UPDATE combatants SET hp_max=7, hp_current=0 WHERE map_token_id=?').run(goblin.id);
  await emitAck(socket, 'combat:end', { campaignId: id });
  await emitAck(socket, 'combat:start', { campaignId: id });
  assert.deepEqual(tracked(), ['Trasgo', 'Superviviente']);
  assert.equal(db.prepare('SELECT hp_current FROM combatants WHERE map_token_id=?').get(goblin.id).hp_current, 0);
}));

test('la ficha no se termina con más conjuros de los que concede la clase', { timeout: 30000 }, () => withServer(async ({ server, db, call }) => {
  const player = await registerUser(server.baseUrl, { username: 'maga' });
  db.prepare("INSERT OR REPLACE INTO class_levels (class_index,level,prof_bonus,cantrips_known,spells_known,spell_slots) VALUES ('wizard',1,2,1,NULL,'[2,0,0,0,0,0,0,0,0]')").run();
  const add = db.prepare("INSERT OR REPLACE INTO srd_entries (category,idx,name_en,data) VALUES ('spells',?,?,?)");
  const spell = (index, level, owner = 'wizard') => { add.run(index, index, JSON.stringify({ index, level, classes: [{ index: owner }] })); return { index, name: index, level }; };
  const [ray, light, missile, fireball, bless] = [spell('t-rayo', 0), spell('t-luz', 0), spell('t-proyectil', 1), spell('t-bola', 3), spell('t-bendicion', 1, 'cleric')];
  const { character } = (await call(player, 'POST', '/api/characters', { name: 'Ada' })).body;
  const finish = (known) => call(player, 'PUT', `/api/characters/${character.id}`, {
    class_index: 'wizard', race_index: 'elf', spells: { known, prepared: [] }, status: 'complete',
  });
  assert.match((await finish([ray, light])).body.error, /1 trucos/);
  assert.match((await finish([fireball])).body.error, /todavía no alcanzas/);
  // Falsear el nivel en la petición no sirve: manda el compendio
  assert.match((await finish([{ ...fireball, level: 1 }])).body.error, /todavía no alcanzas/);
  assert.match((await finish([bless])).body.error, /lista de tu clase/);
  const done = await finish([ray, missile]);
  assert.equal(done.status, 200, done.body.error);
  assert.equal(done.body.character.spells.known.length, 2);
}));
