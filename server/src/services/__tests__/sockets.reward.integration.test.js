import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, waitForEvent, connectSocket, emitAck, joinRoom, registerUser, startTestServer } from './helpers/liveServer.js';

test('la victoria reparte botín solo una vez, con permiso del DM y sin divulgarlo al jugador', { timeout: 30000 }, async () => {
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
    const playerCookie = await registerUser(server.baseUrl, { username: 'testigo' });
    const guest = db.prepare("SELECT id FROM users WHERE username='testigo'").get();
    db.prepare("INSERT INTO campaign_members (campaign_id,user_id,role) VALUES (?,?,'jugador')").run(campaignId, guest.id);
    const player = await connectSocket(server, playerCookie);
    await joinRoom(player, campaignId);
    db.prepare("UPDATE combatants SET hp_current=0 WHERE kind='enemigo'").run();
    db.prepare("UPDATE combatants SET hp_current=1 WHERE map_token_id=?").run(first.id);
    db.prepare("UPDATE map_tokens SET loot=? WHERE id=?").run(JSON.stringify([{ name: 'Sello de jade', qty: 1 }]), first.id);
    db.prepare("UPDATE game_tables SET combat_active=1,combat_turn_id=(SELECT id FROM combatants WHERE character_id=?) WHERE campaign_id=?").run(characterId, campaignId);
    await emitAck(socket, 'combat:update', { campaignId, combatantId: db.prepare('SELECT id FROM combatants WHERE character_id=?').get(characterId).id, hpCurrent: 33 });
    const params = { campaignId, characterId, weaponId: 'desarmado', target: { kind: 'marcador', id: first.id } };
    const hit = await emitAck(socket, 'combate:atacar', { ...params, roll: { kind: 'attack', total: 17, advantage: 'none' } });
    const dmView = waitForEvent(socket, 'combate:resumen');
    const publicView = waitForEvent(player, 'combate:resumen');
    await emitAck(socket, 'combate:danio', { ...params, attackId: hit.attackId, roll: { kind: 'damage', total: 3 } });
    const summary = await dmView;
    assert.equal(summary.result, 'victoria');
    assert.equal(summary.party[0].recovered, 1);
    const seen = await publicView;
    for (const key of ['drops', 'recipients', 'enemies']) assert.equal(seen[key], undefined);
    const grant = { campaignId, characterId, tokenId: summary.drops[0].id };
    await assert.rejects(emitAck(player, 'combat:reward', grant), /Solo el DM/);
    await assert.rejects(emitAck(socket, 'combat:reward', { ...grant, characterId: 9999 }), /destinatario/);
    await emitAck(socket, 'combat:reward', grant);
    await assert.rejects(emitAck(socket, 'combat:reward', grant), /reparto/);
    const bag = JSON.parse(db.prepare('SELECT inventory FROM characters WHERE id=?').get(characterId).inventory);
    assert.equal(bag.filter((item) => item.name === 'Sello de jade').length, 1);
    assert.equal(db.prepare('SELECT id FROM map_tokens WHERE id=?').get(grant.tokenId), undefined);
  } finally {
    db.close();
    await server.stop();
  }
});
