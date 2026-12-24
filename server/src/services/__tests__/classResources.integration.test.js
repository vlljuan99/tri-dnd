// Ataque adicional, Segundo aliento, Oleada de acción e Indomable.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { attacksPerAction, classResources } from '../../rules/classFeatures.js';
import { createPendingRolls } from '../pendingRolls.js';
import { apiFetch, connectSocket, emitAck, joinRoom, registerUser, startTestServer, waitForEvent } from './helpers/liveServer.js';

test('ataques por acción y usos por nivel, según el SRD', () => {
  assert.deepEqual([4, 5, 10, 11, 19, 20].map((level) => attacksPerAction('fighter', level)), [1, 2, 2, 3, 3, 4]);
  assert.deepEqual(['barbarian', 'monk', 'paladin', 'ranger', 'wizard', 'custom:3'].map((index) => attacksPerAction(index, 20)), [2, 2, 2, 2, 1, 1]);
  const max = (level) => Object.fromEntries(classResources('fighter', level).map((entry) => [entry.key, entry.max]));
  assert.deepEqual(max(1), { 'segundo-aliento': 1 });
  assert.deepEqual(max(9), { 'segundo-aliento': 1, oleada: 1, indomable: 1 });
  assert.deepEqual(max(17), { 'segundo-aliento': 1, oleada: 2, indomable: 3 });
  assert.deepEqual(classResources('wizard', 20), []);
});

test('una tirada opcional solo se hace si su jugador la acepta', async () => {
  const rolls = createPendingRolls({ plazoMs: 20 });
  let used = 0;
  const ask = () => rolls.solicitar({ campaignId: 1, ownerUserId: 7, tipo: 'indomable', opcional: true, tirar: () => { used += 1; return { total: 9 }; } });
  assert.equal((await ask()).roll, null, 'el plazo vence sin gastarla');
  const refused = ask();
  rolls.resolver(rolls.listar(1, { isDm: true })[0].id, { userId: 7, rechazar: true });
  assert.equal((await refused).motivo, 'rechazada');
  const byDm = ask();
  rolls.forzar(1);
  assert.equal((await byDm).roll, null, 'el DM no gasta el recurso de otro');
  assert.equal(used, 0);
  const accepted = ask();
  rolls.resolver(rolls.listar(1, { isDm: true })[0].id, { userId: 7 });
  assert.equal((await accepted).roll.total, 9);
});

test('el guerrero ataca varias veces, gana acciones, se cura y repite salvaciones', { timeout: 40000 }, async () => {
  const server = await startTestServer();
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    const dm = await registerUser(server.baseUrl, { username: 'direccion' });
    const player = await registerUser(server.baseUrl, { username: 'jugadora' });
    const { id: campaignId, inviteCode } = (await apiFetch(server.baseUrl, dm, 'POST', '/api/campaigns', { campaignType: 'escaramuza', presetId: 'primordial', withDm: true })).body.campaign;
    await apiFetch(server.baseUrl, player, 'POST', '/api/campaigns/join', { code: inviteCode });
    const inventory = [
      { id: 'arco', name: 'Arco largo', qty: 1, slot: 'mano-principal', weapon: { damageDice: '1d8', damageType: 'piercing', weaponRange: 'Ranged', properties: [], range: { normal: 150, long: 600 } } },
      { id: 'ballesta', name: 'Ballesta', qty: 1, slot: 'mano-secundaria', weapon: { damageDice: '1d8', damageType: 'piercing', weaponRange: 'Ranged', properties: ['loading'], range: { normal: 80, long: 320 } } },
    ];
    const gor = Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,class_index,hp_max,hp_current,ac,status,kind,abilities,inventory)
      SELECT id,?,'Gor',11,'fighter',90,40,16,'complete','pj','{"str":16,"dex":14}',? FROM users WHERE username='jugadora'`).run(campaignId, JSON.stringify(inventory)).lastInsertRowid);
    await apiFetch(server.baseUrl, dm, 'GET', `/api/campaigns/${campaignId}/mapa-activo`);
    db.prepare('UPDATE map_character_tokens SET x=24, y=29 WHERE character_id=?').run(gor);
    const own = db.prepare('SELECT id FROM combatants WHERE character_id=?').get(gor).id;
    const dragon = db.prepare('SELECT id, map_token_id FROM combatants WHERE primordial_parts IS NOT NULL').get();
    const myTurn = () => {
      db.prepare('UPDATE game_tables SET combat_active=1, combat_turn_id=? WHERE campaign_id=?').run(own, campaignId);
      db.prepare('UPDATE combatants SET action_used=0, bonus_used=0, attacks_left=0, loading_fired=0, surged=0 WHERE id=?').run(own);
    };
    myTurn();
    const socket = await connectSocket(server, player);
    await joinRoom(socket, campaignId);
    const attack = (weaponId) => emitAck(socket, 'combate:atacar', {
      campaignId, characterId: gor, weaponId, target: { kind: 'marcador', id: dragon.map_token_id }, manualAdvantage: 'none',
      roll: { kind: 'attack', total: 3, advantage: 'none', crit: false, fumble: false, groups: [] },
    });
    const use = (resource) => emitAck(socket, 'combate:recurso-clase', { campaignId, characterId: gor, resource });
    const state = () => db.prepare('SELECT action_used, attacks_left, surged FROM combatants WHERE id=?').get(own);

    // Nivel 11: tres ataques por acción, y uno más de otra acción con la Oleada.
    await assert.rejects(use('oleada'), /Todavía tienes tu acción/);
    await attack('arco');
    assert.deepEqual(state(), { action_used: 1, attacks_left: 2, surged: 0 });
    await assert.rejects(emitAck(socket, 'combat:special-action', { campaignId, combatantId: own, kind: 'esquivar' }), /Ya has usado tu acción/);
    await attack('arco');
    await attack('arco');
    await assert.rejects(attack('arco'), /Ya has usado tu acción/);
    await use('oleada');
    await attack('ballesta');
    await assert.rejects(attack('ballesta'), /recargarse/);
    await attack('arco');
    await assert.rejects(use('oleada'), /Ya has usado Oleada/);

    // Segundo aliento: acción adicional, una vez por descanso.
    await use('segundo-aliento');
    const hp = db.prepare('SELECT hp_current FROM characters WHERE id=?').get(gor).hp_current;
    assert.ok(hp >= 52 && hp <= 61, `1d10 + 11: ${hp}`);
    await assert.rejects(use('segundo-aliento'), /descanso corto/);
    const left = async () => Object.fromEntries((await apiFetch(server.baseUrl, player, 'GET', `/api/characters/${gor}`)).body.character.class_resources.map((r) => [r.key, r.left]));
    assert.deepEqual(await left(), { 'segundo-aliento': 0, oleada: 0, indomable: 1 });

    // Indomable se ofrece al fallar, y la nueva tirada es la que vale.
    db.prepare("UPDATE users SET auto_rolls=1 WHERE username='jugadora'").run();
    const dmSocket = await connectSocket(server, dm);
    await joinRoom(dmSocket, campaignId);
    const offer = waitForEvent(socket, 'tirada:pendiente', ({ tipo }) => tipo === 'indomable');
    await emitAck(dmSocket, 'tirada:pedir', { campaignId, tipo: 'salvacion', caracteristica: 'cha', cd: 40, characterIds: [gor] });
    const { id } = await offer;
    await emitAck(socket, 'tirada:resolver', { campaignId, id });
    assert.deepEqual(await left(), { 'segundo-aliento': 0, oleada: 0, indomable: 0 });

    await apiFetch(server.baseUrl, dm, 'POST', `/api/campaigns/${campaignId}/descanso`, { tipo: 'corto' });
    assert.deepEqual(await left(), { 'segundo-aliento': 1, oleada: 1, indomable: 0 });
    await apiFetch(server.baseUrl, dm, 'POST', `/api/campaigns/${campaignId}/descanso`, { tipo: 'largo' });
    assert.deepEqual(await left(), { 'segundo-aliento': 1, oleada: 1, indomable: 1 });
  } finally {
    db.close();
    await server.stop();
  }
});
