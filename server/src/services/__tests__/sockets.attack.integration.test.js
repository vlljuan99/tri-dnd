import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, collect, connectSocket, emitAck, joinRoom, registerUser, startTestServer } from './helpers/liveServer.js';

test('un fallo no habilita daño y el impacto solo vale una vez para su atacante y objetivo', { timeout: 30000 }, async () => {
  const server = await startTestServer();
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    const cookie = await registerUser(server.baseUrl, { username: 'lanzador' });
    const owner = db.prepare("SELECT id FROM users WHERE username = 'lanzador'").get();
    const characterId = Number(db.prepare(
      `INSERT INTO characters (user_id,name,level,hp_max,hp_current,ac,status,kind,abilities)
       VALUES (?, 'Elara', 3, 32, 32, 12, 'complete', 'pj', '{}')`
    ).run(owner.id).lastInsertRowid);
    const created = await apiFetch(server.baseUrl, cookie, 'POST', '/api/campaigns', {
      campaignType: 'escaramuza', presetId: 'paso-del-cuervo', characterId,
    });
    assert.equal(created.status, 201);
    const campaignId = created.body.campaign.id;
    const table = db.prepare('SELECT active_map_id FROM game_tables WHERE campaign_id = ?').get(campaignId);
    const [first, second] = db.prepare("SELECT * FROM map_tokens WHERE kind = 'enemigo' ORDER BY id").all();
    db.prepare("UPDATE campaign_members SET role = 'dm' WHERE campaign_id = ? AND user_id = ?").run(campaignId, owner.id);
    db.prepare('UPDATE campaigns SET solo_mode = 0 WHERE id = ?').run(campaignId);
    db.prepare('UPDATE game_tables SET combat_active = 0, combat_turn_id = NULL WHERE campaign_id = ?').run(campaignId);
    db.prepare('UPDATE map_character_tokens SET x=1, y=7, room_id=? WHERE character_id=? AND map_id=?')
      .run(first.room_id, characterId, table.active_map_id);
    db.prepare("UPDATE map_tokens SET x=2, y=7, hidden=0, monster_index=NULL WHERE id=?").run(first.id);
    db.prepare("UPDATE map_tokens SET x=2, y=8, hidden=0 WHERE id=?").run(second.id);
    db.prepare('UPDATE combatants SET hp_current=32, hp_max=32, ac=12, monster_index=NULL WHERE map_token_id=?').run(first.id);
    const socket = await connectSocket(server, cookie);
    await joinRoom(socket, campaignId);
    const messages = collect(socket, 'chat:new');
    const visuals = collect(socket, 'combat:visual');
    const marker = { kind: 'marcador', id: first.id };
    const pj = { kind: 'personaje', id: characterId };
    for (const [suffix, params] of [
      ['', { characterId, weaponId: 'desarmado', target: marker }],
      ['-marcador', { tokenId: first.id, actionName: 'Ataque manual', manualMelee: true, target: pj }],
    ]) {
      const attack = (total) => emitAck(socket, 'combate:atacar' + suffix, {
        campaignId, ...params, roll: { kind: 'attack', total, advantage: 'none' },
      });
      const damage = (attackId, extra = {}) => emitAck(socket, 'combate:danio' + suffix, {
        campaignId, ...params, attackId, ...extra, roll: { kind: 'damage', total: 3 },
      });
      const hp = () => suffix
        ? db.prepare('SELECT hp_current FROM characters WHERE id=?').get(characterId).hp_current
        : db.prepare('SELECT hp_current FROM combatants WHERE map_token_id=?').get(first.id).hp_current;
      const before = hp();
      const old = await attack(16);
      const miss = await attack(4);
      assert.equal(miss.hit, false);
      assert.equal(miss.attackId, null);
      await assert.rejects(damage(miss.attackId), /impacto pendiente/);
      await assert.rejects(damage(old.attackId), /impacto pendiente/);
      assert.equal(hp(), before);
      const glance = await attack(11);
      assert.equal(glance.hit, false);
      assert.equal(visuals.at(-1).deflected, true);
      await assert.rejects(damage(glance.attackId), /impacto pendiente/);
      const hit = await attack(16);
      assert.ok(hit.hit && hit.attackId);
      await assert.rejects(damage(hit.attackId, { target: { kind: 'marcador', id: second.id } }), /impacto pendiente/);
      await damage(hit.attackId);
      await assert.rejects(damage(hit.attackId), /impacto pendiente/);
      assert.equal(hp(), before - 3);
      const expired = await attack(16);
      db.prepare('UPDATE game_tables SET combat_round = combat_round + 1 WHERE campaign_id = ?').run(campaignId);
      await assert.rejects(damage(expired.attackId), /impacto pendiente/);
    }
    assert.equal(messages.filter((m) => m.type === 'roll' && m.body.kind === 'damage').length, 2);
  } finally {
    db.close();
    await server.stop();
  }
});
