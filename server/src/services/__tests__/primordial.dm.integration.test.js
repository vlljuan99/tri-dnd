import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, connectSocket, emitAck, joinRoom, registerUser, startTestServer, waitForEvent } from './helpers/liveServer.js';

// El DM lleva al dragón a mano contra dos PJ, y las reacciones funcionan en
// los dos sentidos tanto en manual como con el director automático.
test('el Primordial se puede dirigir con DM y grupo', { timeout: 60000 }, async () => {
  process.env.TRIDND_TURN_PACE = '0.1';
  const server = await startTestServer();
  delete process.env.TRIDND_TURN_PACE;
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    const dm = await registerUser(server.baseUrl, { username: 'director' });
    const cookies = [
      await registerUser(server.baseUrl, { username: 'uno' }),
      await registerUser(server.baseUrl, { username: 'dos' }),
    ];
    const post = (cookie, url, body, method = 'POST') => apiFetch(server.baseUrl, cookie, method, url, body);
    assert.equal((await post(dm, '/api/campaigns', { campaignType: 'escaramuza', presetId: 'cripta-anegada', withDm: true })).status, 404);
    const created = await post(dm, '/api/campaigns', { campaignType: 'escaramuza', presetId: 'primordial', withDm: true });
    assert.equal(created.status, 201);
    const { id: campaignId, inviteCode, soloMode, role, maxPlayers } = created.body.campaign;
    assert.deepEqual([soloMode, role, maxPlayers], [false, 'dm', 5]);
    assert.equal(db.prepare('SELECT enemy_ai_enabled e FROM game_tables').get().e, 0);
    const heroes = [];
    for (const [i, cookie] of cookies.entries()) {
      assert.ok((await post(cookie, '/api/campaigns/join', { code: inviteCode })).status < 300);
      heroes.push(Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,hp_max,hp_current,ac,status,kind,abilities)
        SELECT id,?,?,9,150,150,16,'complete','pj','{}' FROM users WHERE username=?`).run(campaignId, 'PJ' + i, ['uno', 'dos'][i]).lastInsertRowid));
    }
    const mapUrl = `/api/campaigns/${campaignId}/mapa-activo`;
    const { map } = (await apiFetch(server.baseUrl, dm, 'GET', mapUrl)).body;
    const dragon = () => db.prepare("SELECT * FROM combatants WHERE kind='enemigo'").get();
    const token = () => db.prepare('SELECT * FROM map_tokens WHERE id=?').get(dragon().map_token_id);
    const place = (i, x, y) => db.prepare('UPDATE map_character_tokens SET x=?, y=? WHERE character_id=?').run(x, y, heroes[i]);
    const reset = () => {
      db.prepare('UPDATE map_tokens SET x=24, y=18 WHERE id=?').run(token().id);
      db.prepare('UPDATE combatants SET moved_squares=0, action_used=0, reaction_used_round=NULL, primordial_parts=? WHERE id=?').run('{"facing":0}', dragon().id);
      db.prepare('UPDATE game_tables SET combat_active=1, combat_turn_id=? WHERE campaign_id=?').run(dragon().id, campaignId);
      db.prepare('DELETE FROM opportunity_attacks').run();
    };
    const patch = (cookie, x, y) => post(cookie, `/api/campaigns/${campaignId}/mapas/${map.id}/fichas/${token().id}`, { x, y, applyFluidEffects: true }, 'PATCH');
    const [boss, one] = [await connectSocket(server, dm), await connectSocket(server, cookies[0])];
    assert.ok((await joinRoom(boss, campaignId)).combat.combatants.find((c) => c.kind === 'enemigo').anatomy.actions.length === 5);
    const seen = (await joinRoom(one, campaignId)).combat.combatants.find((c) => c.kind === 'enemigo').anatomy;
    assert.ok(!('actions' in seen) && !('hp' in seen.parts[0]));
    place(0, 24, 29);
    place(1, 40, 33);
    reset();

    // Mover: ni un jugador, ni encima de un PJ, ni más allá del presupuesto.
    assert.equal((await patch(cookies[0], 24, 17)).status, 403);
    const blocked = await patch(dm, 24, 19);
    assert.equal(blocked.status, 400);
    assert.match(blocked.body.error, /no cabe/);
    assert.equal(dragon().moved_squares, 0);

    // Girar cuesta una casilla y lo rechaza quien no dirige.
    const turn = (socket, dir) => emitAck(socket, 'combat:turn-dragon', { campaignId, tokenId: token().id, dir });
    await assert.rejects(turn(one, 1), /DM/);
    await assert.rejects(turn(boss, 2), /Giro/);
    assert.ok([1, 3].includes((await turn(boss, 1)).facing));
    assert.equal(dragon().moved_squares, 1);
    reset();

    // Retroceder ante el PJ: la ruta avisa y el jugador recibe su reacción.
    const back = { x: 24, y: 17 };
    const warned = await post(dm, mapUrl + '/amenazas', { mapTokenId: token().id, floorId: map.floors[0].id, path: [{ x: 24, y: 18 }, back] });
    assert.deepEqual(warned.body.threats, [{ step: 1, characterId: heroes[0] }]);
    assert.equal((await patch(dm, back.x, back.y)).status, 200);
    assert.equal(dragon().moved_squares, 1);
    const offered = (await joinRoom(one, campaignId)).combat.opportunities;
    assert.equal(offered.length, 1);
    assert.equal((await emitAck(one, 'combat:opportunity', { campaignId, opportunityId: offered[0].id, attackId: 'desarmado' })).ok, true);
    assert.equal(db.prepare("SELECT reaction_used_round r FROM combatants WHERE character_id=?").get(heroes[0]).r, 1);

    // Ataque manual desde la cabeza; el barrido no llega desde la cola.
    reset();
    const strike = (actionName) => emitAck(boss, 'combate:atacar-marcador', { campaignId, tokenId: token().id,
      target: { kind: 'personaje', id: heroes[0] }, actionName, manualAdvantage: 'none',
      roll: { kind: 'attack', total: 25, advantage: 'none' } });
    await assert.rejects(strike('Barrido'), /no alcanza/);
    assert.equal((await strike('Mordisco')).hit, true);

    // Con DM, la reacción del dragón la decide el DM aunque la IA lleve turnos.
    reset();
    db.prepare('UPDATE game_tables SET enemy_ai_enabled=1, combat_turn_id=(SELECT id FROM combatants WHERE character_id=?)').run(heroes[0]);
    assert.equal((await post(cookies[0], `${mapUrl}/personajes/${heroes[0]}/mover`, { x: 24, y: 30 })).status, 200);
    assert.equal(dragon().reaction_used_round, null);
    assert.equal((await joinRoom(boss, campaignId)).combat.opportunities.length, 1);

    // El director espera a que el jugador decida antes de seguir con el turno.
    // Solo queda la embestida: al ir a por el segundo PJ se aleja del primero.
    db.prepare('UPDATE combatants SET reaction_used_round=NULL').run();
    reset();
    db.prepare("UPDATE combatants SET primordial_parts=? WHERE kind='enemigo'")
      .run('{"facing":0,"head":0,"tail":0,"leftWing":0,"rightWing":0}');
    place(0, 19, 21);
    place(1, 31, 18);
    db.prepare('UPDATE game_tables SET combat_turn_id=(SELECT id FROM combatants WHERE character_id=?)').run(heroes[0]);
    db.prepare('UPDATE combatants SET initiative=CASE WHEN character_id=? THEN 30 WHEN character_id=? THEN 1 ELSE 20 END').run(heroes[0], heroes[1]);
    const attacks = () => db.prepare("SELECT COUNT(*) n FROM chat_messages WHERE body LIKE '%con Embestida%'").get().n;
    const window = waitForEvent(one, 'combat:state', (state) => state.opportunities?.length === 1, 9000);
    const next = waitForEvent(one, 'combat:state', (state) => state.combatants.some((c) => c.id === state.turnId && c.characterId === heroes[1]), 15000);
    await emitAck(one, 'combat:end-turn', { campaignId });
    const { opportunities } = await window;
    await new Promise((resolve) => { setTimeout(resolve, 500); });
    assert.equal(attacks(), 0);
    assert.equal((await emitAck(one, 'combat:opportunity', { campaignId, opportunityId: opportunities[0].id, accept: false })).declined, true);
    await next;
    assert.equal(attacks(), 1);
  } finally {
    db.close();
    await server.stop();
  }
});
