import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import {
  apiFetch,
  connectSocket,
  joinRoom,
  registerUser,
  startTestServer,
  waitForEvent,
} from './helpers/liveServer.js';

// Mover el personaje gasta casillas del turno (`trySpendMovement`), pero eso
// solo se avisaba a la mesa si además saltaba un ataque de oportunidad o un
// fluido. Sin el aviso, el HUD del jugador seguía pintando el movimiento
// intacto y el área de alcance entera hasta el siguiente evento de combate:
// parecía que el movimiento "volvía" después de gastarlo.
test('mover un personaje difunde el movimiento gastado al resto de la mesa', { timeout: 30000 }, async () => {
  const server = await startTestServer();
  try {
    const cookie = await registerUser(server.baseUrl, {
      username: 'jugadora-movimiento',
      displayName: 'Jugadora Movimiento',
    });

    // Un escenario sin DM (preset) deja al creador jugando como aventurero, que
    // es justo el rol cuyo movimiento pasa por el presupuesto del turno.
    const setup = new Database(path.join(server.dataDir, 'tri-dnd.db'));
    let characterId;
    try {
      const user = setup.prepare("SELECT id FROM users WHERE username = 'jugadora-movimiento'").get();
      characterId = Number(
        setup
          .prepare(
            `INSERT INTO characters (user_id, name, level, hp_max, hp_current, speed, ac, status, kind)
             VALUES (?, 'Alda andarina', 3, 24, 24, 30, 15, 'complete', 'pj')`
          )
          .run(user.id).lastInsertRowid
      );
    } finally {
      setup.close();
    }

    const created = await apiFetch(server.baseUrl, cookie, 'POST', '/api/campaigns', {
      campaignType: 'escaramuza',
      presetId: 'paso-del-cuervo',
      characterId,
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(created.body.campaign.role, 'jugador');
    const campaignId = created.body.campaign.id;

    const board = new Database(path.join(server.dataDir, 'tri-dnd.db'));
    let origin;
    let combatantId;
    try {
      origin = board
        .prepare('SELECT x, y FROM map_character_tokens WHERE character_id = ?')
        .get(characterId);
      combatantId = board
        .prepare("SELECT id FROM combatants WHERE campaign_id = ? AND kind = 'pj' AND character_id = ?")
        .get(campaignId, characterId).id;
      const table = board.prepare('SELECT combat_active, combat_turn_id FROM game_tables WHERE campaign_id = ?').get(campaignId);
      assert.equal(table.combat_active, 1);
      assert.equal(table.combat_turn_id, combatantId, 'el escenario en solitario da el primer turno al PJ');
      const { floor_id: floorId } = board.prepare(
        'SELECT floor_id FROM map_rooms WHERE id = (SELECT room_id FROM map_character_tokens WHERE character_id = ?)'
      ).get(characterId);
      const pathCells = [0, 1, 2].map((dx) => ({ x: origin.x + dx, y: origin.y }));
      const preview = (params = {}) => apiFetch(server.baseUrl, cookie, 'POST',
        `/api/campaigns/${campaignId}/mapa-activo/amenazas`, { characterId, floorId, path: pathCells, ...params });
      board.prepare("INSERT INTO srd_entries (category,idx,name_en,data) VALUES ('monsters','guard-test','Guard',?)")
        .run(JSON.stringify({ actions: [{ name: 'Guardia', attack_bonus: 4, desc: 'Melee Weapon Attack: reach 5 ft.' }] }));
      const enemy = board.prepare("SELECT id,map_token_id AS token FROM combatants WHERE kind='enemigo' AND campaign_id=? LIMIT 1").get(campaignId);
      board.prepare("UPDATE combatants SET monster_index='guard-test',hp_current=15 WHERE id=?").run(enemy.id);
      board.prepare("UPDATE map_tokens SET x=?, y=?, hidden=0 WHERE id=?").run(origin.x, origin.y + 1, enemy.token);
      const expected = { threats: [{ step: 2, mapTokenId: enemy.token }] };
      assert.deepEqual((await preview()).body, expected);
      assert.equal((await preview({ characterId: characterId + 100 })).status, 400);
      assert.equal((await preview({ path: [origin, pathCells[2]] })).status, 400);
      board.prepare("UPDATE map_tokens SET hidden=1 WHERE id=?").run(enemy.token);
      assert.deepEqual((await preview()).body, { threats: [] }, 'no se filtra la presencia de un enemigo oculto');
      board.prepare("UPDATE map_tokens SET hidden=0 WHERE id=?").run(enemy.token);
      board.prepare("UPDATE combatants SET stance='destrabarse' WHERE id=?").run(combatantId);
      assert.deepEqual((await preview()).body, { threats: [] });
      board.prepare("UPDATE combatants SET stance=NULL WHERE id=?").run(combatantId);
      board.prepare("UPDATE combatants SET reaction_used_round=(SELECT combat_round FROM game_tables WHERE campaign_id=?) WHERE id=?")
        .run(campaignId, enemy.id);
      assert.deepEqual((await preview()).body, { threats: [] });
      board.prepare('UPDATE combatants SET reaction_used_round=NULL WHERE id=?').run(enemy.id);
      assert.deepEqual((await preview()).body, expected);
      const enemyMove = { characterId: null, mapTokenId: enemy.token,
        path: pathCells.map(({ x, y }) => ({ x, y: y + 1 })) };
      assert.equal((await preview(enemyMove)).status, 400, 'el jugador no puede consultar recorridos de enemigos');
      const setRole = board.prepare('UPDATE campaign_members SET role=? WHERE campaign_id=?');
      const setSolo = board.prepare('UPDATE campaigns SET solo_mode=? WHERE id=?');
      setRole.run('dm', campaignId);
      setSolo.run(0, campaignId);
      assert.deepEqual((await preview(enemyMove)).body, { threats: [{ step: 2, characterId }] });
      setSolo.run(1, campaignId);
      setRole.run('jugador', campaignId);
      assert.equal(board.prepare('SELECT count(*) AS n FROM opportunity_attacks').get().n, 0);
    } finally {
      board.close();
    }

    const socket = await connectSocket(server, cookie);
    const joined = await joinRoom(socket, campaignId);
    assert.equal(
      joined.combat.combatants.find((c) => c.id === combatantId).movedSquares,
      0,
      'el turno empieza con el movimiento intacto'
    );

    const pending = waitForEvent(socket, 'combat:state', (state) =>
      state.combatants.some((c) => c.id === combatantId && c.movedSquares > 0)
    );
    const moved = await apiFetch(
      server.baseUrl,
      cookie,
      'POST',
      `/api/campaigns/${campaignId}/mapa-activo/personajes/${characterId}/mover`,
      { x: origin.x + 2, y: origin.y }
    );
    assert.equal(moved.status, 200, JSON.stringify(moved.body));

    const state = await pending;
    const combatant = state.combatants.find((c) => c.id === combatantId);
    assert.equal(combatant.movedSquares, 2, 'la mesa recibe las casillas ya gastadas');
    const check = new Database(path.join(server.dataDir, 'tri-dnd.db'), { readonly: true });
    try {
      // Sin DM, el director resuelve la reacción del enemigo en el acto.
      assert.equal(check.prepare('SELECT count(*) AS n FROM opportunity_attacks WHERE target_character_id=?').get(characterId).n, 0);
      assert.equal(check.prepare("SELECT count(*) AS n FROM combatants WHERE monster_index='guard-test' AND reaction_used_round IS NOT NULL").get().n, 1);
      assert.equal(check.prepare("SELECT count(*) AS n FROM chat_messages WHERE body LIKE '%aprovecha su reacción%'").get().n, 1);
    } finally {
      check.close();
    }
  } finally {
    await server.stop();
  }
});
