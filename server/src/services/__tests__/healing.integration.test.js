// Curar desde la mesa: a uno mismo, a un compañero caído y a varios a la vez.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, collect, connectSocket, emitAck, joinRoom, registerUser, startTestServer } from './helpers/liveServer.js';

const mod = (dice) => ({ 1: dice, 2: dice, 3: dice });
const spells = [
  { index: 'cure-wounds', name: 'Curar heridas', level: 1, range: 'Touch', casting_time: '1 action', heal_at_slot_level: mod('1d8 + MOD') },
  { index: 'healing-word', name: 'Palabra de curación', level: 1, range: '60 feet', casting_time: '1 bonus action', heal_at_slot_level: mod('1d4 + MOD') },
  { index: 'mass-healing-word', name: 'Palabra de curación en masa', level: 1, range: '60 feet', casting_time: '1 bonus action', heal_at_slot_level: mod('1d4 + MOD') },
  { index: 'aid', name: 'Auxilio', level: 1, range: '30 feet', casting_time: '1 action', heal_at_slot_level: mod('5') },
];

test('curar desde la mesa levanta a los caídos, respeta el máximo y no malgasta espacios', { timeout: 40000 }, async () => {
  const server = await startTestServer();
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    const dm = await registerUser(server.baseUrl, { username: 'direccion' });
    const player = await registerUser(server.baseUrl, { username: 'jugadora' });
    const { id: campaignId, inviteCode } = (await apiFetch(server.baseUrl, dm, 'POST', '/api/campaigns', { campaignType: 'escaramuza', presetId: 'primordial', withDm: true })).body.campaign;
    await apiFetch(server.baseUrl, player, 'POST', '/api/campaigns/join', { code: inviteCode });
    for (const spell of spells) {
      db.prepare("INSERT INTO srd_entries (category, idx, name_en, data) VALUES ('spells', ?, ?, ?)").run(spell.index, spell.name, JSON.stringify(spell));
    }
    db.prepare("INSERT INTO class_levels (class_index, level, prof_bonus, ability_score_bonuses, spell_slots, class_specific) VALUES ('cleric', 5, 3, 0, '[9,3,2,0,0,0,0,0,0]', '{}')").run();
    const create = (name, hp) => Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,class_index,hp_max,hp_current,ac,status,kind,abilities,spells)
      SELECT id,?,?,5,'cleric',20,?,12,'complete','pj','{"wis":16}',? FROM users WHERE username='jugadora'`)
      .run(campaignId, name, hp, JSON.stringify({ known: spells, prepared: spells.map(({ index }) => index) })).lastInsertRowid);
    const healer = create('Lía', 20);
    const fallen = create('Gor', 0);
    const far = create('Olmo', 5);
    await apiFetch(server.baseUrl, dm, 'GET', `/api/campaigns/${campaignId}/mapa-activo`);
    db.prepare('UPDATE game_tables SET combat_active=0 WHERE campaign_id=?').run(campaignId);
    const place = db.prepare('UPDATE map_character_tokens SET x=?, y=? WHERE character_id=?');
    place.run(24, 29, healer);
    place.run(24, 28, fallen);
    place.run(24, 24, far);
    const socket = await connectSocket(server, player);
    await joinRoom(socket, campaignId);
    const visuals = collect(socket, 'combat:visual');
    const heal = (spellIndex, target) => emitAck(socket, 'combate:lanzar-conjuro', { campaignId, characterId: healer, spellIndex, slotLevel: 1, target });
    const hp = (id) => db.prepare('SELECT hp_current FROM characters WHERE id=?').get(id).hp_current;
    const used = () => JSON.parse(db.prepare('SELECT spells FROM characters WHERE id=?').get(healer).spells).slotsUsed?.[1] ?? 0;
    const pj = (id) => ({ kind: 'personaje', id });
    const death = (state) => db.prepare('UPDATE combatants SET death_state=? WHERE character_id=?').run(state, fallen);

    const sheet = (await apiFetch(server.baseUrl, player, 'GET', `/api/characters/${healer}`)).body.character;
    assert.deepEqual(sheet.spells.known.map(({ heals }) => heals), [true, true, true, false], 'Auxilio no recupera PG');

    // Nada de esto cuesta un espacio.
    await assert.rejects(heal('cure-wounds', pj(healer)), /todos sus puntos de golpe/);
    await assert.rejects(heal('cure-wounds', pj(far)), /alcance|lejos/i);
    const dragon = db.prepare('SELECT map_token_id AS id FROM combatants WHERE campaign_id=? AND primordial_parts IS NOT NULL').get(campaignId);
    await assert.rejects(heal('healing-word', { kind: 'marcador', id: dragon.id }), /tu grupo/);
    death('dead');
    await assert.rejects(heal('cure-wounds', pj(fallen)), /ha muerto/);
    assert.equal(used(), 0);

    death('dying');
    const { outcomes: [first] } = await heal('cure-wounds', pj(fallen));
    assert.equal(first.revived, true);
    assert.equal(hp(fallen), first.healed);
    assert.ok(first.healed >= 4 && first.healed <= 11);
    assert.equal(db.prepare('SELECT death_state FROM combatants WHERE character_id=?').get(fallen).death_state, 'normal');
    assert.ok(visuals.some((visual) => visual.type === 'heal' && visual.characterId === fallen));

    // Uno mismo vale como objetivo, y nunca se pasa del máximo.
    db.prepare('UPDATE characters SET hp_current=19 WHERE id=?').run(healer);
    assert.equal((await heal('cure-wounds', pj(healer))).outcomes[0].healed, 1);
    assert.equal(hp(healer), 20);

    const before = [hp(fallen), hp(far)];
    const group = await heal('mass-healing-word', null);
    assert.deepEqual(group.outcomes.map(({ name }) => name).sort(), ['Gor', 'Olmo']);
    assert.ok(hp(fallen) > before[0] && hp(far) > before[1]);
    assert.equal(used(), 3);
  } finally {
    db.close();
    await server.stop();
  }
});
