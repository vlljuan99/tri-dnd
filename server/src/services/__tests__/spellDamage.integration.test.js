// El mismo conjuro hace el mismo daño en la mesa con las dos formas que ha
// tenido `damage` en la API del SRD: objeto (antes) y lista (ahora).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, connectSocket, emitAck, joinRoom, registerUser, startTestServer } from './helpers/liveServer.js';

const type = (index) => ({ index, name: index });
const spells = [
  { index: 'fireball', name: 'Fireball', level: 3, range: '150 feet', dc: { dc_type: type('dex'), dc_success: 'half' }, area_of_effect: { type: 'sphere', size: 20 },
    damage: { damage_type: type('fire'), damage_at_slot_level: { 3: '8d6', 4: '9d6' } } },
  { index: 'fire-bolt', name: 'Fire Bolt', level: 0, range: '120 feet', attack_type: 'ranged',
    damage: { damage_type: type('fire'), damage_at_character_level: { 1: '1d10', 5: '2d10' } } },
];

test('bola de fuego y un truco hacen el mismo daño con los dos formatos', { timeout: 40000 }, async () => {
  const server = await startTestServer({ azar: 0.6 });
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    const cookie = await registerUser(server.baseUrl, { username: 'maga' });
    db.prepare('UPDATE users SET auto_rolls=1').run();
    db.prepare("INSERT INTO srd_entries (category, idx, name_en, data) VALUES ('monsters', 'saco', 'Saco', ?)").run(JSON.stringify({ index: 'saco', dexterity: 1 }));
    db.prepare("INSERT INTO class_levels (class_index, level, prof_bonus, ability_score_bonuses, spell_slots, class_specific) VALUES ('wizard', 5, 3, 1, '[4,3,2,0,0,0,0,0,0]', '{}')").run();
    const book = JSON.stringify({ known: spells.map(({ index, name, level }) => ({ index, name, level })), prepared: ['fireball'] });
    const id = Number(db.prepare(`INSERT INTO characters (user_id,name,level,class_index,hp_max,hp_current,ac,status,kind,abilities,spells)
      SELECT id,'Elda',5,'wizard',300,300,12,'complete','pj','{"int":20}',? FROM users WHERE username='maga'`).run(book).lastInsertRowid);
    const { id: campaignId } = (await apiFetch(server.baseUrl, cookie, 'POST', '/api/campaigns', { campaignType: 'escaramuza', presetId: 'paso-del-cuervo', characterId: id })).body.campaign;
    const enemy = db.prepare("SELECT * FROM map_tokens WHERE kind='enemigo' ORDER BY id").get();
    db.prepare('UPDATE map_character_tokens SET x=1, y=7, room_id=? WHERE character_id=?').run(enemy.room_id, id);
    db.prepare("UPDATE map_tokens SET x=2, y=7, hidden=0, monster_index='saco' WHERE id=?").run(enemy.id);
    const own = db.prepare('SELECT id FROM combatants WHERE character_id=?').get(id).id;
    const socket = await connectSocket(server, cookie);
    await joinRoom(socket, campaignId);

    const store = db.prepare("INSERT OR REPLACE INTO srd_entries (category, idx, name_en, data) VALUES ('spells', ?, ?, ?)");
    async function cast(spell, damage) {
      store.run(spell.index, spell.name, JSON.stringify({ casting_time: '1 action', ...spell, damage }));
      db.prepare('UPDATE characters SET hp_current=300, spells=? WHERE id=?').run(book, id);
      db.prepare("UPDATE combatants SET hp_current=200, hp_max=200, hp_temp=0, ac=5, conditions='[]', monster_index='saco' WHERE map_token_id=?").run(enemy.id);
      db.prepare('UPDATE game_tables SET combat_active=1, combat_turn_id=?, enemy_ai_enabled=0 WHERE campaign_id=?').run(own, campaignId);
      db.prepare('UPDATE combatants SET action_used=0, bonus_used=0 WHERE id=?').run(own);
      const last = db.prepare('SELECT COALESCE(MAX(id), 0) FROM chat_messages').pluck().get();
      const reply = await emitAck(socket, 'combate:lanzar-conjuro', {
        campaignId, characterId: id, spellIndex: spell.index, target: { kind: 'marcador', id: enemy.id },
        ...(spell.level && { slotLevel: spell.level, aim: { x: 2, y: 7 } }),
      });
      assert.equal(reply.error, undefined);
      const roll = db.prepare("SELECT body FROM chat_messages WHERE id > ? AND type='roll'").pluck().all(last)
        .map((body) => JSON.parse(body)).find(({ kind }) => kind === 'damage');
      const { body: entry } = await apiFetch(server.baseUrl, cookie, 'GET', `/api/srd/spells/${spell.index}`);
      return { lost: 200 - db.prepare('SELECT hp_current FROM combatants WHERE map_token_id=?').pluck().get(enemy.id), formula: roll?.formula, total: roll?.total, entry };
    }

    // Con azar 0,6: 8d6 a 4 por dado y 2d10 a 7 por dado.
    for (const [spell, expected] of [[spells[0], 32], [spells[1], 14]]) {
      const before = await cast(spell, spell.damage);
      const now = await cast(spell, [spell.damage]);
      assert.equal(before.lost, expected, spell.index);
      assert.deepEqual(now, before, `${spell.index}: mesa y ficha reciben lo mismo`);
      assert.equal(now.entry.meta.hasDamage, true);
    }
  } finally {
    db.close();
    await server.stop();
  }
});
