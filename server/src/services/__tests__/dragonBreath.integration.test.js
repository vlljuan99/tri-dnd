import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, collect, connectSocket, emitAck, joinRoom, registerUser, startTestServer, waitForEvent } from './helpers/liveServer.js';
import { breathCells } from '../dragonBreath.js';
import { primordial, strikePart } from '../primordial.js';

const rooms = [{ x: 0, y: 0, width: 48, height: 40, revealed: 1 }];

test('el cono sale del hocico, gira con el cuerpo y no atraviesa la sala', () => {
  const south = breathCells({ x: 24, y: 18 }, { facing: 0 }, rooms, []).map((c) => `${c.x},${c.y}`);
  assert.ok(south.includes('24,29') && south.includes('24,39') && !south.includes('24,28'));
  assert.ok(south.includes('25,29') && !south.includes('27,29'));
  assert.ok(south.every((c) => Number(c.split(',')[1]) < 40));
  const east = breathCells({ x: 24, y: 18 }, { facing: 1 }, rooms, []);
  assert.ok(east.every((c) => c.x >= 35 && c.x <= 46));
});

test('solo inutilizar la cabeza interrumpe la preparación', () => {
  const body = (wounds) => primordial({ hp_current: 95, hp_max: 95, primordial_parts: JSON.stringify({ facing: 0, breath: { cells: [[24, 29]] }, ...wounds }) });
  const strike = (id, amount, wounds) => { const b = body(wounds); return strikePart(b, b.parts.find((p) => p.id === id), amount); };
  assert.equal(strike('head', 29).interrupted, false);
  assert.equal(strike('tail', 99).interrupted, false);
  const cut = strike('head', 1, { head: 1 });
  assert.equal(cut.interrupted, true);
  assert.deepEqual(cut.wounds.breath, { spent: true });
  assert.equal(body({ breath: undefined, head: 0 }).breath.ready, false);
});

test('preparar, descargar, interrumpir y recargar con DM, dos jugadores y reconexión', { timeout: 60000 }, async () => {
  process.env.TRIDND_TEST_RECHARGE = '4';
  process.env.TRIDND_PLAZO_TIRADA_MS = '150';
  const server = await startTestServer();
  delete process.env.TRIDND_TEST_RECHARGE;
  delete process.env.TRIDND_PLAZO_TIRADA_MS;
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    const dm = await registerUser(server.baseUrl, { username: 'director' });
    const cookies = [await registerUser(server.baseUrl, { username: 'uno' }), await registerUser(server.baseUrl, { username: 'dos' })];
    const { id: campaignId, inviteCode } = (await apiFetch(server.baseUrl, dm, 'POST', '/api/campaigns',
      { campaignType: 'escaramuza', presetId: 'primordial', withDm: true })).body.campaign;
    const heroes = [];
    for (const [i, cookie] of cookies.entries()) {
      await apiFetch(server.baseUrl, cookie, 'POST', '/api/campaigns/join', { code: inviteCode });
      heroes.push(Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,hp_max,hp_current,ac,status,kind,abilities)
        SELECT id,?,?,9,150,150,16,'complete','pj','{}' FROM users WHERE username=?`).run(campaignId, 'PJ' + i, ['uno', 'dos'][i]).lastInsertRowid));
    }
    await apiFetch(server.baseUrl, dm, 'GET', `/api/campaigns/${campaignId}/mapa-activo`);
    const boss = await connectSocket(server, dm);
    const one = await connectSocket(server, cookies[0]);
    const two = await connectSocket(server, cookies[1]);
    for (const socket of [boss, one, two]) await joinRoom(socket, campaignId);
    const dragon = () => db.prepare("SELECT * FROM combatants WHERE kind='enemigo' AND primordial_parts IS NOT NULL").get();
    const pj = (i) => db.prepare('SELECT * FROM combatants WHERE character_id=?').get(heroes[i]);
    const hp = (i) => db.prepare('SELECT hp_current h FROM characters WHERE id=?').get(heroes[i]).h;
    const place = (i, x, y) => db.prepare('UPDATE map_character_tokens SET x=?, y=? WHERE character_id=?').run(x, y, heroes[i]);
    const view = async (socket) => (await joinRoom(socket, campaignId)).combat.combatants.find((c) => c.anatomy).anatomy.breath;
    const prepare = (socket) => emitAck(socket, 'combat:dragon-breath', { campaignId, combatantId: dragon().id });
    const next = () => emitAck(boss, 'combat:next', { campaignId });
    const count = (text) => db.prepare('SELECT COUNT(*) n FROM chat_messages WHERE body LIKE ?').get(`%${text}%`).n;
    const until = async (check) => { for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => { setTimeout(r, 50); }); assert.ok(check()); };
    const turnTo = (id) => db.prepare('UPDATE game_tables SET combat_active=1, combat_turn_id=? WHERE campaign_id=?').run(id, campaignId);

    // Un aliado del dragón también está en la zona. Orden: dragón, PJ0, PJ1, aliado.
    const token = db.prepare('SELECT * FROM map_tokens WHERE id=?').get(dragon().map_token_id);
    const minion = Number(db.prepare("INSERT INTO map_tokens (room_id,kind,name,x,y,hidden) VALUES (?,'enemigo','Acólito',25,32,0)").run(token.room_id).lastInsertRowid);
    db.prepare("INSERT INTO combatants (campaign_id,kind,name,initiative,hp_current,hp_max,ac,map_token_id) VALUES (?,'enemigo','Acólito',1,200,200,12,?)").run(campaignId, minion);
    const minionHp = () => db.prepare("SELECT hp_current h FROM combatants WHERE name='Acólito'").get().h;
    db.prepare('UPDATE combatants SET initiative=30 WHERE id=?').run(dragon().id);
    db.prepare('UPDATE combatants SET initiative=20 WHERE character_id=?').run(heroes[0]);
    db.prepare('UPDATE combatants SET initiative=10 WHERE character_id=?').run(heroes[1]);
    place(0, 24, 30);
    place(1, 40, 14);

    turnTo(pj(0).id);
    await assert.rejects(prepare(boss), /turno/);
    turnTo(dragon().id);
    await assert.rejects(prepare(one), /DM/);
    assert.equal((await prepare(boss)).ok, true);
    assert.equal(dragon().action_used, 1);
    await assert.rejects(prepare(boss), /recargando/);
    await assert.rejects(emitAck(boss, 'combat:turn-dragon', { campaignId, tokenId: token.id, dir: 1 }), /mientras prepara/);
    assert.ok((await view(one)).cells.length > 50, 'los jugadores ven la zona');

    // Se descarga una sola vez, al volver el turno del dragón, sobre los dos bandos.
    await next(); await next(); await next();
    assert.deepEqual([hp(0), minionHp()], [150, 200]);
    const effects = collect(one, 'combate:efecto');
    await next();
    await until(() => count('Daño de Gran aliento') === 1 && hp(0) < 150 && minionHp() < 200);
    assert.equal(hp(1), 150, 'fuera de la zona no hay daño');
    assert.equal(dragon().hp_current, 166, 'vida para dos jugadores, sin daño propio');
    assert.equal(dragon().action_used, 0, 'descargar no gasta la acción del turno');
    await until(() => effects.length === 1);
    assert.deepEqual(await view(one), { name: 'Gran aliento', ready: false, cells: null });
    await assert.rejects(prepare(boss), /recargando/);
    const after = hp(0);

    // Interrupción: cabeza a 1 PG mantiene la amenaza, a 0 la cancela y nadie sufre daño.
    db.prepare("UPDATE combatants SET primordial_parts='{\"facing\":0,\"head\":2}' WHERE id=?").run(dragon().id);
    await prepare(boss);
    await next();
    const strike = async (total) => {
      const base = { campaignId, characterId: heroes[0], weaponId: 'desarmado', target: { kind: 'marcador', id: token.id, part: 'head' } };
      db.prepare('UPDATE combatants SET action_used=0 WHERE character_id=?').run(heroes[0]);
      place(0, 24, 29);
      const hit = await emitAck(one, 'combate:atacar', { ...base, roll: { kind: 'attack', total: 19, advantage: 'none' } });
      return emitAck(one, 'combate:danio', { ...base, attackId: hit.attackId, roll: { kind: 'damage', total } });
    };
    const notices = collect(two, 'combat:visual');
    const interruptions = () => notices.filter(({ type }) => type === 'interrumpido');
    await strike(1);
    assert.ok((await view(two)).cells);
    assert.equal(interruptions().length, 0);
    await strike(1);
    await until(() => interruptions().length === 1);
    assert.deepEqual([interruptions()[0].text, interruptions()[0].reason], ['Ataque interrumpido', 'La cabeza ha quedado inutilizada']);
    assert.equal(count('Gran aliento interrumpido'), 1);
    for (const socket of [two, await connectSocket(server, cookies[1])]) assert.equal((await view(socket)).cells, null);
    await next(); await next(); await next();
    await new Promise((r) => { setTimeout(r, 400); });
    assert.equal(hp(0), after);
    assert.equal(effects.length, 1, 'interrumpirlo no lanza la llamarada');
    assert.equal(interruptions().length, 1);
    assert.equal(count('Daño de Gran aliento'), 1);

    // La IA lo prepara con un PJ en la zona. El DM recupera el control y se descarga igual, una vez.
    db.prepare("UPDATE combatants SET primordial_parts='{\"facing\":0}' WHERE id=?").run(dragon().id);
    db.prepare("DELETE FROM combatants WHERE name='Acólito'").run();
    db.prepare("UPDATE map_tokens SET y=5, x=5 WHERE id=?").run(minion);
    turnTo(pj(1).id);
    await emitAck(boss, 'combat:set-enemy-ai', { campaignId, enabled: true });
    const pjTurn = waitForEvent(one, 'combat:state', (s) => s.turnId === pj(0).id, 9000);
    await next();
    await pjTurn;
    assert.ok((await view(one)).cells);
    await emitAck(boss, 'combat:set-enemy-ai', { campaignId, enabled: false });
    await next(); await next();
    await until(() => count('Daño de Gran aliento') === 2);

    // Una caída también lo interrumpe, pero la mesa no recibe el aviso si no ve al dragón.
    const crash = async (hidden) => {
      const chat = count('La caída interrumpe');
      db.prepare('UPDATE map_tokens SET altitude=6, hidden=? WHERE id=?').run(hidden, token.id);
      db.prepare("UPDATE combatants SET primordial_parts='{\"facing\":0,\"leftWing\":0,\"breath\":{\"cells\":[[24,29]]}}' WHERE id=?").run(dragon().id);
      await emitAck(boss, 'combat:update', { campaignId, combatantId: dragon().id, name: dragon().name });
      await until(() => count('La caída interrumpe') === chat + 1);
      await new Promise((r) => { setTimeout(r, 200); });
    };
    await crash(1);
    assert.equal(interruptions().length, 1);
    await crash(0);
    assert.equal(interruptions().length, 2);
    assert.equal(interruptions()[1].reason, 'El dragón se ha estrellado');

    // Salir del modo por turnos olvida lo preparado.
    db.prepare("UPDATE combatants SET action_used=0, primordial_parts='{\"facing\":0}' WHERE id=?").run(dragon().id);
    await prepare(boss);
    await emitAck(boss, 'combat:toggle-mode', { campaignId });
    assert.equal(JSON.parse(dragon().primordial_parts).breath, undefined);
  } finally {
    db.close();
    await server.stop();
  }
});
