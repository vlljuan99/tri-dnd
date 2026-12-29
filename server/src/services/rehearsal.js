// Ensayo de una campaña (issue #195): una copia desechable que el DM juega con
// un héroe de prueba. Es una campaña más, enlazada a la original por
// `rehearsal_of`, así que la mesa funciona igual y nada de lo que pase en ella
// puede tocar la real. Al salir se borra entera.
//
// Las fichas de la copia llevan `characters.rehearsal = 1`: es lo que las aparta
// de los listados y lo único que se borra al terminar.
import crypto from 'node:crypto';
import { db } from '../db.js';
import { abilityModifier } from '../rules/abilities.js';
import { computeArmorClass, inventoryItemFromEntry } from '../rules/equipment.js';
import { startingHitPoints } from '../rules/leveling.js';
import { discoverGroupPlace } from './atlas.js';
import { restoreResources } from './classResources.js';
import { spawnRoomEnemies } from './mapLibrary.js';

export const findRehearsal = (campaignId) =>
  db.prepare('SELECT * FROM campaigns WHERE rehearsal_of = ?').get(campaignId);

export function serializeRehearsal(row) {
  if (!row) return null;
  const hero = db.prepare("SELECT name FROM characters WHERE campaign_id = ? AND kind = 'pj' ORDER BY id LIMIT 1").get(row.id);
  return { campaignId: row.id, heroName: hero?.name ?? null, createdAt: row.created_at };
}

// Copia filas tal cual, columna a columna, para que una columna nueva no se
// quede fuera. `patch` cambia los enlaces; devuelve id antiguo → id nuevo.
function copyRows(table, rows, patch) {
  const ids = new Map();
  for (const { id, ...row } of rows) {
    const copy = { ...row, ...patch(row) };
    const columns = Object.keys(copy);
    const info = db
      .prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`)
      .run(...Object.values(copy));
    if (id !== undefined) ids.set(id, Number(info.lastInsertRowid));
  }
  return ids;
}

const copyOf = (ids, id) => (id == null ? null : ids.get(id) ?? null);

const FIGHTER_IMPROVEMENTS = [4, 6, 8, 12, 14, 16, 19];

// Guerrero humano del SRD con lo recomendado en cada nivel: aguanta un combate
// y no obliga a elegir conjuros para probar un tablero.
function testHero(level) {
  const abilities = { str: 16, dex: 14, con: 15, int: 9, wis: 13, cha: 11 };
  const improvements = FIGHTER_IMPROVEMENTS.filter((each) => each <= level).length;
  for (let point = 0; point < improvements * 2; point += 1) {
    const ability = ['str', 'con', 'dex'].find((key) => abilities[key] < 20);
    if (ability) abilities[ability] += 1;
  }
  const inventory = [
    { ...inventoryItemFromEntry({ index: 'longsword', name: 'Espada larga', meta: {
      damage: { dice: '1d8', type: 'slashing' }, twoHandedDamage: { dice: '1d10' }, properties: ['versatile'],
      weaponCategory: 'Martial', weaponRange: 'Melee', range: { normal: 5, long: null },
    } }), slot: 'mano-principal' },
    { ...inventoryItemFromEntry({ index: 'chain-mail', name: 'Cota de malla', meta: {
      armorCategory: 'Heavy', armorClass: { base: 16, dex_bonus: false }, strMinimum: 13, stealthDisadvantage: true,
    } }), slot: 'armadura' },
    { ...inventoryItemFromEntry({ index: 'shield', name: 'Escudo', meta: {
      armorCategory: 'Shield', armorClass: { base: 2, dex_bonus: false },
    } }), slot: 'escudo' },
    inventoryItemFromEntry({ index: 'light-crossbow', name: 'Ballesta ligera', meta: {
      damage: { dice: '1d8', type: 'piercing' }, properties: ['ammunition', 'loading', 'two-handed'],
      weaponCategory: 'Simple', weaponRange: 'Ranged', range: { normal: 80, long: 320 },
    } }),
    inventoryItemFromEntry({ index: 'crossbow-bolt', name: 'Virote', meta: {} }, 20),
  ];
  const hp = startingHitPoints(10, abilityModifier(abilities.con), level);
  return {
    name: 'Héroe de prueba',
    kind: 'pj',
    status: 'complete',
    class_index: 'fighter',
    race_index: 'human',
    subclass: level >= 3 ? JSON.stringify({ index: 'champion', name: 'Campeón' }) : null,
    level,
    hp_max: hp,
    hp_current: hp,
    ac: computeArmorClass({ abilities, inventory }),
    abilities: JSON.stringify(abilities),
    inventory: JSON.stringify(inventory),
    save_proficiencies: JSON.stringify(['str', 'con']),
    skill_proficiencies: JSON.stringify(['athletics', 'perception']),
    weapon_proficiencies: JSON.stringify(['simple-weapons', 'martial-weapons']),
    armor_proficiencies: JSON.stringify(['all-armor', 'shields']),
  };
}

/** Personaje propio que puede entrar como copia, o undefined. */
export const rehearsalHero = (userId, characterId) =>
  db
    .prepare("SELECT * FROM characters WHERE id = ? AND user_id = ? AND kind = 'pj' AND status = 'complete' AND rehearsal = 0")
    .get(characterId, userId);

/** Copia la campaña y mete al héroe. `hero` es una ficha propia o null. */
export function startRehearsal(campaign, hero = null) {
  return db.transaction(() => {
    const { id: sourceId, dm_user_id: userId } = campaign;
    const all = (table) => db.prepare(`SELECT * FROM ${table} WHERE campaign_id = ? ORDER BY id`).all(sourceId);
    const inMaps = (table, join = '') =>
      db.prepare(`SELECT t.* FROM ${table} t ${join} JOIN maps m ON m.id = f.map_id WHERE m.campaign_id = ? ORDER BY t.id`).all(sourceId);

    const [id] = copyRows('campaigns', [campaign], () => ({
      // Nadie puede teclearlo: los códigos de verdad tienen seis caracteres
      invite_code: `ensayo-${crypto.randomUUID()}`,
      rehearsal_of: sourceId,
      root_world_map_id: null,
      status: 'complete',
      created_at: new Date().toISOString().slice(0, 19).replace('T', ' '),
    })).values();
    const own = { campaign_id: id };
    db.prepare("INSERT INTO campaign_members (campaign_id, user_id, role) VALUES (?, ?, 'dm')").run(id, userId);

    // Fichas del DM: las de la campaña y las colocadas en sus tableros
    const cast = copyRows(
      'characters',
      db
        .prepare(
          `SELECT * FROM characters WHERE user_id = ? AND kind = 'boss' AND (campaign_id = ? OR id IN (
             SELECT t.character_id FROM map_tokens t JOIN map_rooms r ON r.id = t.room_id
               JOIN map_floors f ON f.id = r.floor_id JOIN maps m ON m.id = f.map_id WHERE m.campaign_id = ?))`
        )
        .all(userId, sourceId, sourceId),
      () => ({ ...own, rehearsal: 1 })
    );

    const maps = copyRows('maps', all('maps'), () => own);
    const floors = copyRows('map_floors', inMaps('map_floors', 'JOIN map_floors f ON f.id = t.id'), (row) => ({ map_id: maps.get(row.map_id) }));
    const rooms = copyRows('map_rooms', inMaps('map_rooms', 'JOIN map_floors f ON f.id = t.floor_id'), (row) => ({ floor_id: floors.get(row.floor_id) }));
    copyRows(
      'map_doors',
      db.prepare('SELECT d.* FROM map_doors d JOIN maps m ON m.id = d.map_id WHERE m.campaign_id = ? ORDER BY d.id').all(sourceId),
      (row) => ({ map_id: maps.get(row.map_id), from_room_id: rooms.get(row.from_room_id), to_room_id: rooms.get(row.to_room_id) })
    );
    const tokens = copyRows(
      'map_tokens',
      inMaps('map_tokens', 'JOIN map_rooms r ON r.id = t.room_id JOIN map_floors f ON f.id = r.floor_id'),
      (row) => ({ room_id: rooms.get(row.room_id), character_id: copyOf(cast, row.character_id), boss_intro_shown: 0 })
    );

    const worldMaps = copyRows('world_maps', all('world_maps'), () => own);
    const places = copyRows('world_locations', all('world_locations'), (row) => ({
      ...own,
      world_map_id: copyOf(worldMaps, row.world_map_id),
      target_world_map_id: copyOf(worldMaps, row.target_world_map_id),
      map_id: copyOf(maps, row.map_id),
    }));
    const routes = copyRows('world_routes', all('world_routes'), (row) => ({
      ...own,
      world_map_id: worldMaps.get(row.world_map_id),
      from_location_id: places.get(row.from_location_id),
      to_location_id: places.get(row.to_location_id),
    }));

    // Los eventos vuelven a estar por saltar: se ensayan como la primera vez.
    // Un enlace a algo que ya no existe no se copia.
    const targets = { sala: rooms, marcador: tokens, ubicacion: places, ruta: routes };
    copyRows(
      'event_links',
      all('event_links').filter((link) => link.target_type === 'campana' || targets[link.target_type]?.has(link.target_id)),
      (row) => ({ ...own, target_id: copyOf(targets[row.target_type] ?? new Map(), row.target_id), fired: 0, last_fired_round: null })
    );
    for (const table of ['campaign_creatures', 'campaign_library']) {
      copyRows(table, db.prepare(`SELECT * FROM ${table} WHERE campaign_id = ?`).all(sourceId), () => own);
    }

    const table = db.prepare('SELECT * FROM game_tables WHERE campaign_id = ?').get(sourceId);
    const activeMapId = copyOf(maps, table?.active_map_id);
    db.prepare(
      `INSERT INTO game_tables (campaign_id, is_live, combat_active, active_map_id, current_location_id, current_world_map_id, enemy_ai_enabled)
       VALUES (?, 1, 1, ?, ?, ?, ?)`
    ).run(id, activeMapId, copyOf(places, table?.current_location_id), copyOf(worldMaps, table?.current_world_map_id), table?.enemy_ai_enabled ?? 0);
    db.prepare('UPDATE campaigns SET root_world_map_id = ? WHERE id = ?').run(copyOf(worldMaps, campaign.root_world_map_id), id);
    discoverGroupPlace(id);

    // El héroe entra recuperado: es una prueba, no la continuación de su partida
    const [heroId] = copyRows('characters', [{ id: 0, ...(hero ?? testHero(campaign.starting_level ?? 1)) }], () => ({
      user_id: userId,
      ...own,
      rehearsal: 1,
      ...(hero && {
        hp_current: hero.hp_max,
        hp_temp: 0,
        death_state: 'normal',
        spells: JSON.stringify({ ...JSON.parse(hero.spells || '{}'), slotsUsed: {}, lastCast: undefined }),
      }),
    })).values();
    restoreResources(heroId, 'largo');

    // Los enemigos ya a la vista entran en iniciativa, como al revelar su sala
    if (activeMapId) {
      const revealed = db
        .prepare('SELECT r.id FROM map_rooms r JOIN map_floors f ON f.id = r.floor_id WHERE f.map_id = ? AND r.revealed = 1')
        .all(activeMapId)
        .map((room) => room.id);
      spawnRoomEnemies(id, revealed, { startCombat: false });
    }
    return findRehearsal(sourceId);
  })();
}

/** Borra el ensayo y sus copias de ficha. Las imágenes son de la original. */
export function discardRehearsal(rehearsalId) {
  db.transaction(() => {
    db.prepare('UPDATE game_tables SET active_map_id = NULL WHERE campaign_id = ?').run(rehearsalId);
    db.prepare('DELETE FROM characters WHERE campaign_id = ? AND rehearsal = 1').run(rehearsalId);
    db.prepare('DELETE FROM campaigns WHERE id = ? AND rehearsal_of IS NOT NULL').run(rehearsalId);
  })();
}
