import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, collect, waitForEvent, connectSocket, emitAck, joinRoom, registerUser, startTestServer } from './helpers/liveServer.js';
import { primordial, strikePart, anatomyView } from '../primordial.js';
import { normalizeEnemyAttacks } from '../enemyAi.js';

test('heridas, redondeo, exposición y acciones del Primordial', () => {
  const boss = wounds => primordial({ primordial_parts: JSON.stringify(wounds), hp_current: 95, hp_max: 95 });
  const healthy = boss({});
  assert.equal(primordial({ name: 'Dragón primordial' }), null);
  assert.deepEqual(healthy.parts.map(part => strikePart(healthy, part, 19).damage), [19,28,7,7,11,11,11,11,9]);
  const fallen = boss({ frontLeft: 0, hindRight: 0, rightWing: 0, tail: 0 });
  assert.equal(fallen.speed, 20);
  assert.equal(fallen.parts[1].ac, 15);
  assert.equal(healthy.parts[1].ac, 18);
  assert.equal(anatomyView(fallen, true).parts[1].hp, 30);
  const attacks = normalizeEnemyAttacks(fallen);
  assert.deepEqual(attacks.map(a => a.name), ['Mordisco', 'Aliento ígneo', 'Embestida']);
  assert.ok(attacks.every(a => a.expectedDamage > 0));
  assert.deepEqual(anatomyView(boss({ head: 0 }), false).attacks, ['Barrido', 'Aleteo', 'Embestida']);
});

test('la escaramuza protege las zonas y vincula el daño al impacto hasta la victoria', { timeout: 30000 }, async () => {
  // El gran aliento tiene su propia prueba: aquí está gastado y no se recarga.
  process.env.TRIDND_TEST_RECHARGE = '1';
  const server = await startTestServer();
  delete process.env.TRIDND_TEST_RECHARGE;
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    const cookie = await registerUser(server.baseUrl, { username: 'cazador' });
    const characterId = Number(db.prepare(`INSERT INTO characters (user_id,name,level,hp_max,hp_current,ac,status,kind,abilities)
       SELECT id,'Elara',9,150,150,16,'complete','pj','{}' FROM users WHERE username='cazador'`).run().lastInsertRowid);
    const created = await apiFetch(server.baseUrl, cookie, 'POST', '/api/campaigns', {
      campaignType: 'escaramuza', presetId: 'primordial', characterId,
    });
    assert.equal(created.status, 201);
    const campaignId = created.body.campaign.id;
    const row = () => db.prepare("SELECT * FROM combatants WHERE kind='enemigo'").get();
    assert.equal(row().hp_current, 95);
    db.prepare(`UPDATE combatants SET primordial_parts=json_set(primordial_parts,'$.breath',json('{"spent":true}')) WHERE id=?`).run(row().id);
    db.prepare('UPDATE game_tables SET combat_turn_id=(SELECT id FROM combatants WHERE character_id=?)').run(characterId);
    const place = (x,y) => db.prepare('UPDATE map_character_tokens SET x=?, y=? WHERE character_id=?').run(x,y,characterId);
    const mapUrl = '/api/campaigns/' + campaignId + '/mapa-activo';
    const map = (await apiFetch(server.baseUrl, cookie, 'GET', mapUrl)).body.map;
    assert.equal(map.tokens[0].hp, null);
    assert.equal(map.tokens[0].hpMax, null);
    const move = (x,y) => apiFetch(server.baseUrl, cookie, 'POST', mapUrl+'/personajes/'+characterId+'/mover', {x,y});
    place(24,29);
    const blocked = await move(24,28);
    assert.equal(blocked.status,400);
    assert.match(blocked.body.error,/camino/);
    place(9,13);
    assert.equal((await move(10,13)).status,200);
    const socket = await connectSocket(server, cookie);
    const view = async () => (await joinRoom(socket, campaignId)).combat.combatants.find(c => c.kind === 'enemigo').anatomy;
    const messages = collect(socket, 'chat:new');
    const visuals = collect(socket, 'combat:visual');
    async function nextRound() {
      const turn = waitForEvent(socket, 'combat:state',
        state => state.combatants.some(c => c.characterId === characterId && c.id === state.turnId), 9000);
      await emitAck(socket, 'combat:end-turn', { campaignId });
      await turn;
    }
    const anatomy = await view();
    assert.equal(anatomy.parts.length, 9);
    assert.ok(anatomy.parts.every(p => !('hp' in p || 'hpMax' in p || 'ac' in p)));
    const params = part => ({ campaignId, characterId, weaponId: 'desarmado', target: { kind: 'marcador', id: row().map_token_id, part } });
    const attack = (part, total) => emitAck(socket, 'combate:atacar', { ...params(part), roll: { kind: 'attack', total, advantage: 'none' } });
    const damage = (part, attackId, total) => emitAck(socket, 'combate:danio', { ...params(part), attackId, roll: { kind: 'damage', total } });
    await assert.rejects(attack('inventada', 19), /Zona/);
    assert.equal(anatomy.facing, 0);
    assert.ok(anatomy.zones.tail.length > 10);
    await assert.rejects(attack('head',19), /lejos/);
    // Alejarse del hocico provoca la reacción, aunque el centro quede a 11 casillas.
    place(24,29);
    const floorId = db.prepare('SELECT floor_id FROM map_rooms').get().floor_id;
    const { threats } = (await apiFetch(server.baseUrl, cookie, 'POST', mapUrl+'/amenazas',
      { characterId, floorId, path: [{x:24,y:29},{x:24,y:30}] })).body;
    assert.deepEqual(threats, [{ step: 1, mapTokenId: row().map_token_id }]);
    const reactions = () => db.prepare("SELECT COUNT(*) n FROM chat_messages WHERE body LIKE '%aprovecha su reacción%'").get().n;
    assert.equal((await move(24,30)).status,200);
    assert.equal(reactions(),1);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM chat_messages WHERE body LIKE '%oportunidad: Mordisco%'").get().n,1);
    place(24,29);
    assert.equal((await move(24,30)).status,200);
    assert.equal(reactions(),1);
    place(10,13);
    const hit = await attack('leftWing', 16);
    await assert.rejects(damage('head', hit.attackId, 20), /impacto pendiente/);
    await damage('leftWing', hit.attackId, 20);
    assert.equal(row().hp_current, 87);
    assert.equal(visuals.find(v => v.type === 'damage' && v.mapTokenId === row().map_token_id)?.value, 8);
    assert.ok(!(await view()).attacks.includes('Aleteo'));
    await assert.rejects(attack('leftWing', 19), /Zona/);
    place(24,29);
    await nextRound();
    assert.ok(messages.some(m => m.type === 'system' && m.body.includes('con Mordisco')));
    const miss = await attack('head', 17);
    assert.equal(miss.hit, false);
    await assert.rejects(damage('head', miss.attackId, 30), /impacto pendiente/);
    await nextRound();
    await damage('head', (await attack('head', 19)).attackId, 31);
    assert.equal(row().hp_current, 41);
    assert.equal((await view()).parts[1].state, 'inutilizada');
    place(28,6);
    await nextRound();
    assert.ok(messages.some(m => m.type === 'system' && m.body.includes('con Barrido')));
    place(21,19);
    await damage('torso', (await attack('torso', 16)).attackId, 41);
    assert.equal(row().hp_current, 0);
    assert.equal((await joinRoom(socket, campaignId)).combat.active, false);
  } finally {
    db.close();
    await server.stop();
  }
});
