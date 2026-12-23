import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, connectSocket, emitAck, joinRoom, registerUser, startTestServer } from './helpers/liveServer.js';
import { footprint } from '../dragonFootprint.js';

// Encuentro completo con DM: ajustes, maniobras, fases, vuelo y caída, con un
// PJ y un aliado del dragón compartiendo la zona.
test('maniobras, fases, tamaño y vuelo del Primordial con DM', { timeout: 60000 }, async () => {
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
    const cookies = [await registerUser(server.baseUrl, { username: 'uno' }), await registerUser(server.baseUrl, { username: 'dos' })];
    db.prepare('UPDATE users SET auto_rolls=1').run();
    const post = (cookie, url, body, method = 'POST') => apiFetch(server.baseUrl, cookie, method, url, body);
    const { id: campaignId, inviteCode } = (await post(dm, '/api/campaigns', { campaignType: 'escaramuza', presetId: 'primordial', withDm: true })).body.campaign;
    const heroes = [];
    for (const [i, cookie] of cookies.entries()) {
      await post(cookie, '/api/campaigns/join', { code: inviteCode });
      heroes.push(Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,hp_max,hp_current,ac,status,kind,abilities)
        SELECT id,?,?,9,400,400,16,'complete','pj','{}' FROM users WHERE username=?`).run(campaignId, 'PJ' + i, ['uno', 'dos'][i]).lastInsertRowid));
    }
    const mapUrl = `/api/campaigns/${campaignId}/mapa-activo`;
    const { map } = (await apiFetch(server.baseUrl, dm, 'GET', mapUrl)).body;
    const dragon = () => db.prepare('SELECT * FROM combatants WHERE primordial_parts IS NOT NULL').get();
    const state = () => JSON.parse(dragon().primordial_parts);
    const token = () => db.prepare('SELECT * FROM map_tokens WHERE id=?').get(dragon().map_token_id);
    const hero = (i) => db.prepare('SELECT t.*, c.hp_current hp FROM map_character_tokens t JOIN characters c ON c.id=t.character_id WHERE character_id=?').get(heroes[i]);
    const row = (i) => db.prepare('SELECT * FROM combatants WHERE character_id=?').get(heroes[i]);
    const place = (i, x, y, altitude = 0) => db.prepare('UPDATE map_character_tokens SET x=?, y=?, altitude=? WHERE character_id=?').run(x, y, altitude, heroes[i]);
    const turnOf = (id) => db.prepare('UPDATE game_tables SET combat_active=1, combat_turn_id=? WHERE campaign_id=?').run(id, campaignId);
    const reset = (parts = {}, altitude = 0) => {
      db.prepare('UPDATE map_tokens SET x=24, y=18, altitude=? WHERE id=?').run(altitude, token().id);
      db.prepare('UPDATE combatants SET moved_squares=0, action_used=0, reaction_used_round=NULL, conditions=\'[]\'').run();
      db.prepare('UPDATE combatants SET hp_current=hp_max, primordial_parts=? WHERE id=?').run(JSON.stringify({ facing: 0, group: 2, ...parts }), dragon().id);
      db.prepare('DELETE FROM opportunity_attacks').run();
      turnOf(dragon().id);
    };
    const said = (text) => db.prepare('SELECT COUNT(*) n FROM chat_messages WHERE body LIKE ?').get(`%${text}%`).n;
    const [boss, one] = [await connectSocket(server, dm), await connectSocket(server, cookies[0])];
    await joinRoom(boss, campaignId);
    await joinRoom(one, campaignId);
    const ask = (socket, event, payload) => emitAck(socket, event, { campaignId, combatantId: dragon().id, ...payload });

    // Dos PJ: 1,75 veces los PG y un punto legendario.
    assert.deepEqual([dragon().hp_max, dragon().hp_current, state().group, dragon().legendary_points_max], [166, 166, 2, 1]);

    // Un aliado del dragón a sus pies.
    const tokenColumns = db.prepare('SELECT room_id FROM map_tokens WHERE id=?').get(token().id);
    const allyToken = Number(db.prepare("INSERT INTO map_tokens (room_id, kind, name, x, y) VALUES (?, 'enemigo', 'Sectario', 2, 38)").run(tokenColumns.room_id).lastInsertRowid);
    db.prepare("INSERT INTO combatants (campaign_id, kind, name, map_token_id, hp_current, hp_max, ac, initiative, conditions) VALUES (?, 'enemigo', 'Sectario', ?, 100, 100, 10, 1, '[]')").run(campaignId, allyToken);
    const ally = () => db.prepare('SELECT t.x, t.y, c.hp_current hp, c.conditions FROM map_tokens t JOIN combatants c ON c.map_token_id=t.id WHERE t.id=?').get(allyToken);

    // Ajustes: solo el DM, con vista previa y conservando lo anterior si no cabe.
    place(0, 5, 36); place(1, 44, 36); reset();
    await assert.rejects(ask(one, 'combat:dragon-config', { size: 'joven' }), /DM/);
    const preview = await ask(boss, 'combat:dragon-config', { size: 'joven', preview: true });
    assert.ok(preview.fits && preview.cells.length === footprint(0, 'joven').all.length);
    assert.equal(state().size, undefined);
    await ask(boss, 'combat:dragon-config', { size: 'joven', personality: 'cazador' });
    assert.deepEqual([state().size, state().personality], ['joven', 'cazador']);
    const anatomy = async (socket) => (await joinRoom(socket, campaignId)).combat.combatants.find((c) => c.anatomy).anatomy;
    const seen = await anatomy(one);
    assert.equal(seen.size, 'joven');
    assert.ok(!('personality' in seen) && !('group' in seen));
    const wall = footprint(0, 'titanico').all.find((c) => c.solid && !footprint(0, 'joven').all.some((s) => s.x === c.x && s.y === c.y));
    place(0, 24 + wall.x, 18 + wall.y);
    await assert.rejects(ask(boss, 'combat:dragon-config', { size: 'titanico' }), /no cabe/);
    assert.equal(state().size, 'joven');
    await assert.rejects(ask(boss, 'combat:dragon-config', { size: '__proto__' }), /Tamaño/);

    // Empellón contra un PJ y el aliado. Fallan la salvación con FUE mínima.
    reset();
    const [fx, fy] = footprint(0).zones.head.reduce((a, b) => (b[1] > a[1] ? b : a));
    place(0, 24 + fx, 18 + fy + 1);
    db.prepare('UPDATE map_tokens SET x=?, y=? WHERE id=?').run(25 + fx, 18 + fy + 1, allyToken);
    db.prepare(`UPDATE characters SET abilities='{"str":-40,"dex":-40}'`).run();
    const before = { y: hero(0).y, hp: hero(0).hp, ally: ally().hp };
    await assert.rejects(ask(one, 'combat:dragon-maneuver', { maneuver: 'empujar' }), /DM/);
    await assert.rejects(ask(boss, 'combat:dragon-maneuver', { maneuver: 'constructor' }), /no válida/);
    assert.equal((await ask(boss, 'combat:dragon-maneuver', { maneuver: 'empujar' })).ok, true);
    await until(() => hero(0).hp < before.hp && ally().hp < before.ally, 'el empellón no hizo daño a los dos');
    await until(() => hero(0).y === before.y + 2, 'el empellón no desplazó al PJ');
    assert.equal(dragon().action_used, 1);
    place(0, 24 + fx, 18 + fy + 1);
    await assert.rejects(ask(boss, 'combat:dragon-maneuver', { maneuver: 'empujar' }), /acción/);

    // Acción legendaria: fuera de su turno, con un punto y una sola vez.
    reset();
    const [tx, ty] = footprint(0).zones.tail.reduce((a, b) => (b[1] < a[1] ? b : a));
    place(0, 24 + tx, 18 + ty - 1);
    const legendary = () => ask(boss, 'combat:boss-action', { type: 'legendary', actionId: 'coletazo' });
    await assert.rejects(legendary(), /fuera del turno/);
    turnOf(row(0).id);
    db.prepare('UPDATE combatants SET legendary_points=1 WHERE id=?').run(dragon().id);
    const legHp = hero(0).hp;
    assert.equal((await legendary()).ok, true);
    await until(() => hero(0).hp < legHp && row(0).conditions.includes('derribado'), 'el coletazo no derribó');
    assert.equal(dragon().legendary_points, 0);
    await assert.rejects(legendary(), /suficientes/);

    // Las fases avanzan con los PG y conservan las heridas.
    reset({ tail: 0 });
    await ask(boss, 'combat:update', { hpCurrent: 90 });
    assert.deepEqual([state().phase, state().tail], [2, 0]);
    await ask(boss, 'combat:update', { hpCurrent: 160 });
    assert.equal(state().phase, 2);
    await assert.rejects(ask(boss, 'combat:dragon-config', { group: 4 }), /herido/);

    // Vuelo: sube, pasa por encima de un PJ y no puede posarse sobre él.
    reset();
    place(0, 5, 36);
    const height = (socket, payload) => emitAck(socket, 'combat:altitude', { campaignId, ...payload });
    await assert.rejects(height(one, { tokenId: token().id, altitude: 3 }), /propio/);
    await assert.rejects(height(boss, { tokenId: token().id, altitude: 13 }), /altura/);
    await height(boss, { tokenId: token().id, altitude: 3 });
    assert.deepEqual([token().altitude, dragon().moved_squares], [3, 3]);
    place(0, 24, 18);
    const move = (x, y) => post(dm, `/api/campaigns/${campaignId}/mapas/${map.id}/fichas/${token().id}`, { x, y, applyFluidEffects: true }, 'PATCH');
    assert.equal((await move(24, 17)).status, 200);
    await assert.rejects(height(boss, { tokenId: token().id, altitude: 0 }), /sitio libre/);
    assert.equal(token().altitude, 3);
    const board = (await apiFetch(server.baseUrl, cookies[0], 'GET', mapUrl)).body.map;
    assert.equal(board.tokens.find((t) => t.id === token().id).altitude, 3);

    // Desde el suelo no se alcanza a quien vuela a 15 pies con un arma normal.
    turnOf(row(0).id);
    const punch = () => emitAck(one, 'combate:atacar', { campaignId, characterId: heroes[0], weaponId: 'desarmado',
      target: { kind: 'marcador', id: token().id, part: 'torso' }, manualAdvantage: 'none', roll: { kind: 'attack', total: 5, advantage: 'none' } });
    await assert.rejects(punch(), /lejos|alcance/);

    // Pierde un ala a 15 pies con el suelo ocupado: se estrella y aplasta.
    db.prepare("UPDATE combatants SET conditions='[]'").run();
    db.prepare('UPDATE map_tokens SET x=23, y=18 WHERE id=?').run(allyToken);
    const falls = { hp: dragon().hp_current, hero: hero(0).hp, ally: ally().hp };
    db.prepare("UPDATE combatants SET primordial_parts=json_set(primordial_parts,'$.leftWing',0) WHERE id=?").run(dragon().id);
    await ask(boss, 'combat:update', { name: dragon().name });
    assert.equal(token().altitude, 0);
    assert.ok(dragon().hp_current < falls.hp && state().fallen);
    await until(() => hero(0).hp < falls.hero && ally().hp < falls.ally, 'la caída no aplastó a los dos bandos');
    const solid = new Set(footprint(0).all.filter((c) => c.solid).map((c) => `${token().x + c.x},${token().y + c.y}`));
    assert.ok(!solid.has(`${hero(0).x},${hero(0).y}`) && !solid.has(`${ally().x},${ally().y}`));
    await assert.rejects(height(boss, { tokenId: token().id, altitude: 2 }), /no puede volar/);
    // La exposición dura hasta el final de su próximo turno.
    turnOf(dragon().id);
    await emitAck(boss, 'combat:next', { campaignId });
    assert.equal(state().fallen, undefined);

    // Con el suelo libre y a poca altura, planea sin sufrir daño.
    place(0, 5, 36); db.prepare('UPDATE map_tokens SET x=2, y=38 WHERE id=?').run(allyToken);
    reset({ rightWing: 0 }, 3);
    const glide = dragon().hp_current;
    await ask(boss, 'combat:update', { name: dragon().name });
    assert.deepEqual([token().altitude, dragon().hp_current, state().fallen], [0, glide, undefined]);
    assert.ok(said('aterriza a duras penas'));

    // Un PJ usa el mismo sistema cuando el DM le concede el vuelo.
    reset();
    turnOf(row(0).id);
    await assert.rejects(height(one, { characterId: heroes[0], altitude: 2 }), /no puede volar/);
    await assert.rejects(emitAck(one, 'combat:grant-flight', { campaignId, combatantId: row(0).id, feet: 60 }), /DM/);
    await emitAck(boss, 'combat:grant-flight', { campaignId, combatantId: row(0).id, feet: 60 });
    await assert.rejects(height(one, { characterId: heroes[1], altitude: 2 }), /propio/);
    await height(one, { characterId: heroes[0], altitude: 6 });
    assert.deepEqual([hero(0).altitude, row(0).moved_squares], [6, 6]);
    assert.equal((await post(cookies[0], `${mapUrl}/personajes/${heroes[0]}/mover`, { x: 11, y: 36 })).status, 200);
    assert.equal((await post(cookies[0], `${mapUrl}/personajes/${heroes[0]}/mover`, { x: 12, y: 36 })).status, 400);
    const rejoined = (await joinRoom(one, campaignId)).combat.combatants;
    assert.equal(rejoined.find((c) => c.characterId === heroes[0]).flySpeed, 60);
    assert.equal(rejoined.find((c) => c.anatomy).flySpeed, undefined);
    // Derribado en el aire cae, sufre 3d6 y no se queda flotando.
    const air = hero(0).hp;
    await emitAck(boss, 'combat:toggle-condition', { campaignId, combatantId: row(0).id, condition: 'derribado' });
    assert.equal(hero(0).altitude, 0);
    assert.ok(hero(0).hp <= air - 3 && hero(0).hp >= air - 18);
    // Vuelo sostenido por concentración ajena: al perderla, cae.
    db.prepare("UPDATE combatants SET conditions='[]'").run();
    db.prepare("UPDATE combatants SET concentration_spell='Volar' WHERE id=?").run(row(1).id);
    db.prepare('UPDATE combatants SET fly_speed=60, fly_rounds=100, fly_caster_id=? WHERE id=?').run(row(1).id, row(0).id);
    place(0, 5, 36, 2);
    await emitAck(boss, 'combat:set-concentration', { campaignId, combatantId: row(1).id, spell: null });
    assert.deepEqual([hero(0).altitude, row(0).fly_speed], [0, null]);
    // El conjuro Volar, lanzado sobre uno mismo, dura lo que la concentración.
    db.prepare("INSERT INTO srd_entries (category, idx, name_en, name_es, data) VALUES ('spells','fly','Fly','Volar',?)")
      .run(JSON.stringify({ index: 'fly', name: 'Volar', level: 3, range: 'Touch', concentration: true, casting_time: '1 action', duration: 'Up to 10 minutes' }));
    db.prepare('UPDATE characters SET spells=? WHERE id=?').run(JSON.stringify({ known: [{ index: 'fly', name: 'Volar', level: 3 }], prepared: ['fly'] }), heroes[0]);
    reset();
    turnOf(row(0).id);
    await emitAck(one, 'combate:lanzar-conjuro', { campaignId, characterId: heroes[0], spellIndex: 'fly', slotLevel: 3,
      target: { kind: 'personaje', id: heroes[0] } });
    assert.deepEqual([row(0).fly_speed, row(0).action_used, Boolean(row(0).concentration_spell)], [60, 1, true]);
    await height(one, { characterId: heroes[0], altitude: 3 });
    await emitAck(boss, 'combat:set-concentration', { campaignId, combatantId: row(0).id, spell: null });
    assert.deepEqual([hero(0).altitude, row(0).fly_speed], [0, null]);
    // Una parte en una sala sin revelar no llega a los jugadores; al DM, sí.
    const shown = async (socket) => Object.values((await joinRoom(socket, campaignId)).combat.combatants.find((c) => c.anatomy).anatomy.zones).flat();
    const whole = await shown(boss);
    assert.equal((await shown(one)).length, whole.length);
    const room = db.prepare('SELECT * FROM map_rooms WHERE id=?').get(token().room_id);
    db.prepare('UPDATE map_rooms SET height=? WHERE id=?').run(token().y - room.y + 1, room.id);
    const partial = await shown(one);
    assert.equal((await shown(boss)).length, whole.length);
    assert.equal(partial.length, whole.filter(([, dy]) => dy <= 0).length);
    db.prepare('UPDATE map_rooms SET height=? WHERE id=?').run(room.height, room.id);
    // Derrotado en el aire: cae, no muere dos veces.
    reset({}, 4);
    place(0, 5, 36);
    await ask(boss, 'combat:update', { hpCurrent: 0 });
    assert.deepEqual([token().altitude, dragon().hp_current], [0, 0]);
  } finally {
    db.close();
    await server.stop();
  }
});

// El director salta por encima de un PJ para llegar a otro y gasta sus puntos.
test('el director vuela, maniobra y usa acciones legendarias', { timeout: 60000 }, async () => {
  process.env.TRIDND_TURN_PACE = '0.05';
  const server = await startTestServer();
  delete process.env.TRIDND_TURN_PACE;
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    const dm = await registerUser(server.baseUrl, { username: 'director' });
    const cookies = [await registerUser(server.baseUrl, { username: 'uno' }), await registerUser(server.baseUrl, { username: 'dos' })];
    db.prepare('UPDATE users SET auto_rolls=1').run();
    const post = (cookie, url, body) => apiFetch(server.baseUrl, cookie, 'POST', url, body);
    const { id: campaignId, inviteCode } = (await post(dm, '/api/campaigns', { campaignType: 'escaramuza', presetId: 'primordial', withDm: true })).body.campaign;
    const heroes = [];
    for (const [i, cookie] of cookies.entries()) {
      await post(cookie, '/api/campaigns/join', { code: inviteCode });
      heroes.push(Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,hp_max,hp_current,ac,status,kind,abilities)
        SELECT id,?,?,9,900,900,16,'complete','pj','{"str":-40,"dex":-40}' FROM users WHERE username=?`).run(campaignId, 'PJ' + i, ['uno', 'dos'][i]).lastInsertRowid));
    }
    await apiFetch(server.baseUrl, dm, 'GET', `/api/campaigns/${campaignId}/mapa-activo`);
    const boss = await connectSocket(server, dm);
    await joinRoom(boss, campaignId);
    const dragon = db.prepare('SELECT * FROM combatants WHERE primordial_parts IS NOT NULL').get();
    const place = (i, x, y) => db.prepare('UPDATE map_character_tokens SET x=?, y=?, altitude=0 WHERE character_id=?').run(x, y, heroes[i]);
    const seat = (state, combatant) => {
      db.prepare('UPDATE map_tokens SET x=24, y=18, altitude=0 WHERE id=?').run(dragon.map_token_id);
      db.prepare("UPDATE combatants SET moved_squares=0, action_used=0, conditions='[]', primordial_parts=CASE WHEN id=? THEN ? ELSE NULL END").run(dragon.id, JSON.stringify({ facing: 0, group: 2, ...state }));
      db.prepare('UPDATE game_tables SET combat_turn_id=?, enemy_ai_enabled=0').run(combatant);
    };
    const wait = async (text, label) => {
      for (let i = 0; i < 160; i++) {
        if (db.prepare('SELECT 1 FROM chat_messages WHERE body LIKE ?').get(`%${text}%`)) return;
        await new Promise((resolve) => { setTimeout(resolve, 50); });
      }
      const log = db.prepare("SELECT body FROM chat_messages WHERE type='system' ORDER BY id DESC LIMIT 8").all().map((m) => m.body);
      assert.fail(`${label}: ${log.join(' | ')}`);
    };

    // Joven, sin cabeza ni cola: andando no llega a nadie, volando sí.
    place(0, 3, 38); place(1, 3, 37);
    seat({ size: 'joven', head: 0, tail: 0, breath: { spent: true } }, dragon.id);
    db.prepare('UPDATE map_tokens SET x=13, y=30 WHERE id=?').run(dragon.map_token_id);
    place(0, 13, 37); place(1, 13, 38);
    db.prepare("UPDATE combatants SET primordial_parts=json_set(primordial_parts,'$.frontLeft',0,'$.frontRight',0,'$.hindLeft',0,'$.hindRight',0) WHERE id=?").run(dragon.id);
    db.prepare('UPDATE map_tokens SET x=30, y=18 WHERE id=?').run(dragon.map_token_id);
    place(0, 30, 31); place(1, 31, 31);
    await emitAck(boss, 'combat:set-enemy-ai', { campaignId, enabled: true });
    await wait('alza el vuelo', 'no voló');
    await emitAck(boss, 'combat:set-enemy-ai', { campaignId, enabled: false });

    // Acaba el turno de un PJ junto a la cola: responde con un coletazo.
    const { footprint } = await import('../dragonFootprint.js');
    const [tx, ty] = footprint(0).zones.tail.reduce((a, b) => (b[1] < a[1] ? b : a));
    const rows = heroes.map((id) => db.prepare('SELECT id FROM combatants WHERE character_id=?').get(id).id);
    db.prepare('UPDATE combatants SET initiative=CASE id WHEN ? THEN 30 WHEN ? THEN 20 ELSE 1 END').run(...rows);
    place(0, 5, 38); place(1, 24 + tx, 18 + ty - 1);
    seat({ breath: { spent: true }, phase: 2 }, rows[0]);
    db.prepare('UPDATE combatants SET legendary_points=1, legendary_points_max=1 WHERE id=?').run(dragon.id);
    db.prepare('UPDATE game_tables SET enemy_ai_enabled=1').run();
    await emitAck(boss, 'combat:next', { campaignId });
    await wait('usa Coletazo', 'no usó la legendaria');
    assert.equal(db.prepare('SELECT legendary_points p FROM combatants WHERE id=?').get(dragon.id).p, 0);
  } finally {
    db.close();
    await server.stop();
  }
});
