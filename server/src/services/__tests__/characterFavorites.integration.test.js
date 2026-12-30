// Equipar y combinaciones favoritas (#80) contra el servidor real: referencias
// en vez de copias, todo o nada, y el mismo coste de turno por cualquier vía.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, registerUser, startTestServer } from './helpers/liveServer.js';

const weapon = (id, name, properties = [], slot = null) => ({
  id, name, qty: 1, slot, armor: null, weapon: { damageDice: '1d8', damageType: 'slashing', properties },
});
const SWORD = weapon('espada', 'Espada larga', ['versatile'], 'mano-principal');
const SHIELD = { id: 'escudo', name: 'Escudo', qty: 1, slot: 'escudo', weapon: null, armor: { category: 'Shield', base: 2, dexBonus: false } };
const MAUL = weapon('mazo', 'Mazo', ['two-handed']);
const DAGGER = weapon('daga', 'Daga', ['light']);
const MAIL = { id: 'malla', name: 'Cota de malla', qty: 1, slot: null, weapon: null, armor: { category: 'Heavy', base: 16, dexBonus: false } };

async function withHero(run) {
  const server = await startTestServer();
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    const dm = await registerUser(server.baseUrl, { username: 'direccion' });
    const player = await registerUser(server.baseUrl, { username: 'jugadora' });
    const { id: campaignId, inviteCode } = (await apiFetch(server.baseUrl, dm, 'POST', '/api/campaigns', { campaignType: 'escaramuza' })).body.campaign;
    await apiFetch(server.baseUrl, player, 'POST', '/api/campaigns/join', { code: inviteCode });
    const hero = Number(db.prepare(`INSERT INTO characters (user_id,campaign_id,name,level,class_index,hp_max,hp_current,ac,status,kind,abilities,inventory)
      SELECT id,?,'Brena',3,'fighter',28,28,14,'complete','pj','{"str":16,"dex":14}',? FROM users WHERE username='jugadora'`)
      .run(campaignId, JSON.stringify([SWORD, SHIELD, MAUL, DAGGER, MAIL])).lastInsertRowid);
    const call = (method, route, body, cookie = player) => apiFetch(server.baseUrl, cookie, method, `/api/characters/${hero}${route}`, body);
    const inventory = () => JSON.parse(db.prepare('SELECT inventory FROM characters WHERE id=?').get(hero).inventory);
    const slots = () => Object.fromEntries(inventory().filter((item) => item.slot).map((item) => [item.slot, item.id]));
    const wear = (worn) => db.prepare('UPDATE characters SET inventory=? WHERE id=?')
      .run(JSON.stringify([SWORD, SHIELD, MAUL, DAGGER, MAIL].map((item) => ({ ...item, slot: worn[item.id] ?? null }))), hero);
    const fight = () => {
      const own = Number(db.prepare("INSERT INTO combatants (campaign_id,character_id,kind,name,initiative) VALUES (?,?,'pj','Brena',10)").run(campaignId, hero).lastInsertRowid);
      const rival = Number(db.prepare("INSERT INTO combatants (campaign_id,kind,name,initiative,hp_current,hp_max) VALUES (?,'enemigo','Rival',5,9,9)").run(campaignId).lastInsertRowid);
      const turn = (id = own) => {
        db.prepare('INSERT INTO game_tables (campaign_id) SELECT ? WHERE NOT EXISTS (SELECT 1 FROM game_tables WHERE campaign_id=?)').run(campaignId, campaignId);
        db.prepare('UPDATE game_tables SET combat_active=1, combat_turn_id=? WHERE campaign_id=?').run(id, campaignId);
        db.prepare('UPDATE combatants SET action_used=0, object_used=0 WHERE id=?').run(own);
      };
      const spent = () => db.prepare('SELECT action_used, object_used FROM combatants WHERE id=?').get(own);
      const spendAction = () => db.prepare('UPDATE combatants SET action_used=1 WHERE id=?').run(own);
      return { own, rival, turn, spent, spendAction };
    };
    await run({ db, dm, hero, call, inventory, slots, wear, fight });
  } finally {
    db.close();
    await server.stop();
  }
}

const save = async (call, name) => {
  const response = await call('POST', '/favoritos/equipo', { name });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.body.favorites.equipment.find((entry) => entry.name === name);
};

test('equipar cuenta el estilo Defensa en la CA', { timeout: 40000 }, async () => {
  await withHero(async ({ db, hero, call }) => {
    db.prepare("UPDATE characters SET wizard_data='{\"fightingStyles\":[\"fighter-fighting-style-defense\"]}' WHERE id=?").run(hero);
    const response = await call('POST', '/equipo', { itemId: 'malla', slot: 'armadura' });
    assert.equal(response.body.character.ac, 19, 'malla 16, escudo 2 y Defensa 1');
  });
});

test('una combinación guarda referencias, libera las manos y no duplica lo perdido', { timeout: 40000 }, async () => {
  await withHero(async ({ db, dm, hero, call, inventory, slots, wear }) => {
    const guard = await save(call, 'Guardia');
    assert.deepEqual(guard.items, [{ id: 'espada', name: 'Espada larga', slot: 'mano-principal' }, { id: 'escudo', name: 'Escudo', slot: 'escudo' }]);

    // Manos ocupadas: el arma a dos manos manda las dos a la mochila.
    const plan = await call('POST', '/equipo', { itemId: 'mazo', slot: 'mano-principal', preview: true });
    assert.deepEqual(plan.body.stowed.map((item) => item.name), ['Espada larga', 'Escudo']);
    assert.deepEqual(slots(), { 'mano-principal': 'espada', escudo: 'escudo' }, 'la vista previa no toca nada');
    const maul = await call('POST', '/equipo', { itemId: 'mazo', slot: 'mano-principal' });
    assert.equal(maul.status, 200);
    assert.equal(maul.body.character.ac, 12, 'sin escudo, la CA baja');
    assert.deepEqual(slots(), { 'mano-principal': 'mazo' });
    assert.equal((await call('POST', '/equipo', { itemId: 'mazo', slot: 'mano-secundaria' })).status, 409);

    assert.equal((await call('POST', '/equipo', { favoriteId: guard.id })).body.character.ac, 14);
    assert.deepEqual(slots(), { 'mano-principal': 'espada', escudo: 'escudo' });

    // Objeto perdido: lo dice por su nombre, no cambia nada ni lo recrea.
    wear({ mazo: 'mano-principal' });
    db.prepare('UPDATE characters SET inventory=? WHERE id=?').run(JSON.stringify(inventory().filter((item) => item.id !== 'espada')), hero);
    const lost = await call('POST', '/equipo', { favoriteId: guard.id });
    assert.equal(lost.status, 409);
    assert.match(lost.body.error, /Ya no tienes: Espada larga/);
    assert.deepEqual(slots(), { 'mano-principal': 'mazo' });
    assert.equal(inventory().length, 4);

    // El mismo nombre sustituye. Sin nombre o sin equipo no se guarda.
    assert.equal((await save(call, 'Guardia')).id, guard.id);
    assert.equal((await call('POST', '/favoritos/equipo', { name: ' ' })).status, 400);
    wear({});
    assert.equal((await call('POST', '/favoritos/equipo', { name: 'Nada' })).status, 400);

    // Es del dueño: ni el DM los lee ni equipa por nadie.
    for (const [method, route, body] of [['GET', '/favoritos'], ['POST', '/equipo', { itemId: 'daga', slot: 'mano-principal' }], ['PUT', '/favoritos/acciones', { actions: [] }]]) {
      assert.equal((await call(method, route, body, dm)).status, 403, route);
    }
    assert.deepEqual((await call('DELETE', `/favoritos/equipo/${guard.id}`)).body.favorites.equipment, []);
  });
});

test('en combate equipar cuesta lo mismo a mano, con un favorito o guardando la ficha', { timeout: 40000 }, async () => {
  await withHero(async ({ db, call, inventory, slots, wear, fight }) => {
    const guard = await save(call, 'Guardia');
    wear({ daga: 'mano-principal' });
    const dagger = await save(call, 'Daga');
    wear({ mazo: 'mano-principal' });
    const maul = await save(call, 'Mazo');
    const { own, rival, turn, spent, spendAction } = fight();
    const apply = (body) => call('POST', '/equipo', body);

    // Fuera de turno no se cambia nada.
    turn(rival);
    assert.match((await apply({ favoriteId: dagger.id })).body.error, /No es tu turno/);

    // Guardar una y sacar otra son dos interacciones: la gratuita y la acción.
    turn();
    const preview = await apply({ favoriteId: dagger.id, preview: true });
    assert.equal(preview.body.cost, 'accion');
    assert.deepEqual(spent(), { action_used: 0, object_used: 0 }, 'mirar no gasta');
    assert.equal((await apply({ favoriteId: dagger.id })).status, 200);
    assert.deepEqual(spent(), { action_used: 1, object_used: 1 });
    // Repetirlo no cobra ni cambia nada.
    assert.equal((await apply({ favoriteId: dagger.id })).body.cost, 'ninguno');

    // Turno sin acciones: rechazado entero, sin medias tintas.
    const before = slots();
    assert.match((await apply({ favoriteId: maul.id })).body.error, /acción/);
    assert.deepEqual(slots(), before);

    // Sin acción todavía queda la interacción gratuita, una sola vez.
    turn();
    spendAction();
    assert.equal((await apply({ itemId: 'daga', slot: null })).body.cost, 'gratis');
    assert.equal((await apply({ itemId: 'daga', slot: 'mano-principal' })).status, 409);

    // El escudo cuesta la acción y la armadura no cabe en un turno.
    turn();
    assert.equal((await apply({ itemId: 'escudo', slot: 'escudo' })).body.cost, 'accion');
    turn();
    assert.match((await apply({ itemId: 'malla', slot: 'armadura' })).body.error, /minutos/);
    wear({ mazo: 'mano-principal' });
    assert.match((await apply({ favoriteId: guard.id })).body.error, /no cabe en un turno/);
    assert.deepEqual(slots(), { 'mano-principal': 'mazo' });

    // Guardar la ficha con el equipo cambiado no se salta el coste.
    turn();
    spendAction();
    const swapped = inventory().map((item) => ({ ...item, slot: item.id === 'daga' ? 'mano-principal' : null }));
    assert.equal((await call('PUT', '', { inventory: swapped, hp_current: 5 })).status, 409);
    assert.equal(db.prepare('SELECT hp_current FROM characters WHERE name=?').get('Brena').hp_current, 28);
    assert.equal((await call('PUT', '', { inventory: inventory().map((item) => ({ ...item, qty: 2 })) })).status, 200, 'sin cambiar ranuras no cuesta');

    // Una condición que impide actuar también impide equipar.
    turn();
    db.prepare(`UPDATE combatants SET conditions='["aturdido"]' WHERE id=?`).run(own);
    assert.match((await apply({ itemId: 'mazo', slot: null })).body.error, /condiciones/);
    // Sin turnos, gratis.
    db.prepare('UPDATE game_tables SET combat_active=0').run();
    assert.equal((await apply({ favoriteId: guard.id })).body.cost, 'ninguno');
  });
});

test('las acciones favoritas se guardan sin repetir y rechazan lo que no conocen', { timeout: 40000 }, async () => {
  await withHero(async ({ call }) => {
    assert.deepEqual((await call('GET', '/favoritos')).body.favorites, { equipment: [], actions: [] });
    const sword = { type: 'arma', id: 'espada', name: 'Espada larga' };
    const saved = await call('PUT', '/favoritos/acciones', { actions: [sword, sword, { type: 'habilidad', id: 'perception', name: 'Percepción', extra: 1 }] });
    assert.deepEqual(saved.body.favorites.actions, [sword, { type: 'habilidad', id: 'perception', name: 'Percepción' }]);
    for (const actions of [null, [{ type: 'dado', id: 'd20', name: 'd20' }], Array.from({ length: 13 }, (_, i) => ({ ...sword, id: `a${i}` }))]) {
      assert.equal((await call('PUT', '/favoritos/acciones', { actions })).status, 400);
    }
    assert.equal((await call('GET', '/favoritos')).body.favorites.actions.length, 2);
  });
});
