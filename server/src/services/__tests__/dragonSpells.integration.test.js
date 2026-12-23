import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, connectSocket, emitAck, joinRoom, registerUser, startTestServer } from './helpers/liveServer.js';

// Definiciones del SRD reducidas a los campos que lee el servidor.
const dc = (index, success = 'none') => ({ dc_type: { index }, dc_success: success });
const spells = [
  { index: 'fireball', name: 'Bola de fuego', level: 3, range: '150 feet', dc: dc('dex', 'half'), area_of_effect: { type: 'sphere', size: 20 }, damage: { damage_type: { index: 'fire' }, damage_at_slot_level: { 3: '8d6' } } },
  { index: 'ice-storm', name: 'Tormenta de hielo', level: 4, range: '300 feet', dc: dc('dex', 'half'), area_of_effect: { type: 'cylinder', size: 20 }, damage: { damage_type: { index: 'bludgeoning' }, damage_at_slot_level: { 4: '2d8 + 4d6' } } },
  { index: 'eldritch-blast', name: 'Explosión sobrenatural', level: 0, range: '120 feet', attack_type: 'ranged', damage: { damage_type: { index: 'force' }, damage_at_character_level: { 1: '1d10' } } },
  { index: 'hold-monster', name: 'Inmovilizar monstruo', level: 5, range: '90 feet', concentration: true, dc: dc('wis') },
  { index: 'hold-person', name: 'Inmovilizar persona', level: 2, range: '60 feet', concentration: true, dc: dc('wis') },
];

test('el Primordial responde a los conjuros con sus defensas, sus zonas y sus condiciones', { timeout: 60000 }, async () => {
  const server = await startTestServer();
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  const until = async (check, label) => {
    for (let i = 0; i < 100; i++) {
      if (check()) return;
      await new Promise((resolve) => { setTimeout(resolve, 50); });
    }
    assert.fail(label);
  };
  try {
    const dm = await registerUser(server.baseUrl, { username: 'director' });
    const cookie = await registerUser(server.baseUrl, { username: 'maga' });
    db.prepare('UPDATE users SET auto_rolls=1').run();
    const { id: campaignId, inviteCode } = (await apiFetch(server.baseUrl, dm, 'POST', '/api/campaigns', { campaignType: 'escaramuza', presetId: 'primordial', withDm: true })).body.campaign;
    await apiFetch(server.baseUrl, cookie, 'POST', '/api/campaigns/join', { code: inviteCode });
    for (const spell of spells) {
      db.prepare("INSERT INTO srd_entries (category, idx, name_en, data) VALUES ('spells', ?, ?, ?)").run(spell.index, spell.name, JSON.stringify({ casting_time: '1 action', ...spell }));
    }
    // Inteligencia desmedida: sus ataques y su CD no dependen de la suerte.
    const heroId = Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,class_index,hp_max,hp_current,ac,status,kind,abilities,spells)
      SELECT id,?,'Maga',17,'wizard',400,400,16,'complete','pj','{"int":90}',? FROM users WHERE username='maga'`)
      .run(campaignId, JSON.stringify({ known: spells.map(({ index, name, level }) => ({ index, name, level })), prepared: spells.map(({ index }) => index) })).lastInsertRowid);
    await apiFetch(server.baseUrl, dm, 'GET', `/api/campaigns/${campaignId}/mapa-activo`);
    const dragon = () => db.prepare('SELECT * FROM combatants WHERE primordial_parts IS NOT NULL').get();
    const altitude = () => db.prepare('SELECT altitude FROM map_tokens WHERE id=?').get(dragon().map_token_id).altitude;
    const caster = () => db.prepare('SELECT * FROM combatants WHERE character_id=?').get(heroId);
    const conditions = () => JSON.parse(dragon().conditions);
    const turnOf = (id) => db.prepare('UPDATE game_tables SET combat_active=1, combat_turn_id=? WHERE campaign_id=?').run(id, campaignId);
    const reset = (parts = {}, height = 0) => {
      db.prepare('UPDATE map_tokens SET x=24, y=18, altitude=? WHERE id=?').run(height, dragon().map_token_id);
      db.prepare('UPDATE map_character_tokens SET x=24, y=29 WHERE character_id=?').run(heroId);
      db.prepare("UPDATE combatants SET action_used=0, conditions='[]', condition_timers='[]', concentration_spell=NULL").run();
      db.prepare('UPDATE combatants SET hp_max=900, hp_current=900, primordial_parts=? WHERE id=?').run(JSON.stringify({ facing: 0, ...parts }), dragon().id);
      turnOf(caster().id);
    };
    const [boss, one] = [await connectSocket(server, dm), await connectSocket(server, cookie)];
    await joinRoom(boss, campaignId);
    await joinRoom(one, campaignId);
    const cast = (spellIndex, extra = {}) => emitAck(one, 'combate:lanzar-conjuro', { campaignId, characterId: heroId, spellIndex, target: { kind: 'marcador', id: dragon().map_token_id }, ...extra });
    const rolls = (text) => db.prepare("SELECT body FROM chat_messages WHERE type='roll' ORDER BY id").all().map(({ body }) => JSON.parse(body)).filter(({ label }) => label.includes(text));
    const next = () => emitAck(boss, 'combat:next', { campaignId });

    // Defensas: inmune al fuego y con salvaciones propias.
    reset();
    await cast('fireball', { aim: { x: 24, y: 18 } });
    assert.equal(dragon().hp_current, 900);
    assert.equal(rolls('Bola de fuego').find(({ kind }) => kind === 'save').modifier, 2);
    // El hielo sí le afecta, con sus dos tipos en la misma tirada.
    reset();
    await cast('ice-storm', { aim: { x: 24, y: 18 } });
    assert.ok(dragon().hp_current <= 894);
    assert.equal(rolls('Daño de Tormenta')[0].groups.length, 2);

    // Cuatro rayos a nivel 17. Al caer la cabeza, el resto va al torso.
    reset({ head: 1, breath: { cells: [[24, 29]] } });
    let blast;
    for (let i = 0; i < 6 && blast?.outcomes.filter(({ hit }) => hit).length !== 4; i++) {
      reset({ head: 1, breath: { cells: [[24, 29]] } });
      blast = await cast('eldritch-blast', { target: { kind: 'marcador', id: dragon().map_token_id, part: 'head' } });
    }
    assert.deepEqual(blast.outcomes.map(({ name }) => name.split(' · ')[1]), ['Cabeza', 'Torso', 'Torso', 'Torso']);
    assert.deepEqual(JSON.parse(dragon().primordial_parts).breath, { spent: true });
    assert.equal(dragon().action_used, 0);
    assert.equal(caster().action_used, 1, 'los cuatro rayos cuestan una acción');

    // Paralizarlo en vuelo lo derriba. Repite la salvación al acabar su turno.
    reset({}, 6);
    await cast('hold-monster');
    assert.ok(conditions().includes('paralizado'));
    assert.equal(altitude(), 0);
    const seen = (await joinRoom(one, campaignId)).combat.combatants.find(({ anatomy }) => anatomy);
    assert.deepEqual(seen.timedConditions, [{ condition: 'paralizado', remaining: 10, timing: 'end' }]);
    turnOf(dragon().id);
    await next();
    await until(() => rolls('SAB contra Inmovilizar monstruo').length === 2, 'no repitió la salvación');
    assert.ok(conditions().includes('paralizado'), 'fallar la mantiene');
    db.prepare("UPDATE combatants SET condition_timers=json_set(condition_timers,'$[0].spell.save.dc',1) WHERE id=?").run(dragon().id);
    turnOf(dragon().id);
    await next();
    await until(() => !conditions().includes('paralizado'), 'superarla no lo liberó');
    assert.deepEqual(JSON.parse(dragon().condition_timers), []);

    // Perder la concentración también lo libera, y no cualquier conjuro le sirve.
    reset();
    await cast('hold-monster');
    assert.ok(conditions().includes('paralizado'));
    await emitAck(boss, 'combat:set-concentration', { campaignId, combatantId: caster().id, spell: null });
    assert.ok(!conditions().includes('paralizado'));
    reset();
    await cast('hold-person');
    assert.ok(!conditions().includes('paralizado'), 'no es humanoide');
  } finally {
    db.close();
    await server.stop();
  }
});
