import { db } from '../db.js';
import { bodyHeight, bodyPose } from './dragonFootprint.js';
import { dragonFitsAt } from './dragonMovement.js';
import { primordial } from './primordial.js';
import { conditionsPreventMovement, parseConditions } from './combatRules.js';

// Un solo sistema de vuelo para PJ, PNJ, monstruos y jefes. La altura se guarda
// en la ficha del tablero, en casillas de 5 pies. Subir y bajar cuesta lo mismo
// que moverse en horizontal.
export const maxAltitude = 12;

function monsterSpeed(index) {
  const row = index && db.prepare("SELECT data FROM srd_entries WHERE category = 'monsters' AND idx = ?").get(index);
  try {
    return row ? JSON.parse(row.data).speed ?? {} : {};
  } catch {
    return {};
  }
}

/** Velocidad de vuelo en pies. 0 si no vuela. */
export function flySpeedOf(combatant) {
  if (!combatant) return 0;
  const dragon = primordial(combatant);
  if (dragon) return dragon.flySpeed;
  const natural = Number(/\d+/.exec(monsterSpeed(combatant.monster_index).fly ?? '')?.[0] ?? 0);
  return Math.max(natural, combatant.fly_speed ?? 0);
}

/** SRD: cae quien pierde el vuelo, queda derribado o con velocidad 0, salvo que levite. */
export function staysAloft(combatant, hp) {
  if (!flySpeedOf(combatant) || !(hp > 0)) return false;
  if (monsterSpeed(combatant.monster_index).hover) return true;
  return !conditionsPreventMovement(combatant.conditions) && !parseConditions(combatant.conditions).includes('derribado');
}

export function altitudeOf(combatant) {
  if (!combatant) return 0;
  return (combatant.map_token_id
    ? db.prepare('SELECT altitude FROM map_tokens WHERE id = ?').get(combatant.map_token_id)
    : db.prepare(`SELECT t.altitude FROM map_character_tokens t JOIN game_tables g ON g.active_map_id = t.map_id
        WHERE g.campaign_id = ? AND t.character_id = ?`).get(combatant.campaign_id, combatant.character_id))?.altitude ?? 0;
}

/** Fichas en el aire en el mapa activo, con su combatiente si lo tienen. */
export function airborneTokens(campaignId) {
  const mapId = db.prepare('SELECT active_map_id FROM game_tables WHERE campaign_id = ?').get(campaignId)?.active_map_id;
  if (!mapId) return [];
  return [
    ...db.prepare(`SELECT t.*, r.floor_id FROM map_tokens t JOIN map_rooms r ON r.id = t.room_id
      JOIN map_floors f ON f.id = r.floor_id WHERE f.map_id = ? AND t.altitude > 0`).all(mapId)
      .map((token) => ({ kind: 'marcador', id: token.id, token })),
    ...db.prepare(`SELECT t.*, r.floor_id FROM map_character_tokens t JOIN map_rooms r ON r.id = t.room_id
      WHERE t.map_id = ? AND t.altitude > 0`).all(mapId)
      .map((token) => ({ kind: 'personaje', id: token.character_id, token })),
  ].map((entry) => {
    const combatant = entry.kind === 'marcador'
      ? db.prepare('SELECT * FROM combatants WHERE campaign_id = ? AND map_token_id = ?').get(campaignId, entry.id)
      : db.prepare("SELECT * FROM combatants WHERE campaign_id = ? AND kind = 'pj' AND character_id = ?").get(campaignId, entry.id);
    const hp = entry.kind === 'marcador' ? combatant?.hp_current ?? 1
      : db.prepare('SELECT hp_current FROM characters WHERE id = ?').get(entry.id)?.hp_current ?? 0;
    return { ...entry, combatant, hp };
  });
}

export function storeAltitude(kind, token, altitude) {
  db.prepare(`UPDATE ${kind === 'marcador' ? 'map_tokens' : 'map_character_tokens'} SET altitude = ? WHERE id = ?`)
    .run(altitude, token.id);
}

/** Todo lo que ocupa casillas en una planta, con el volumen de los dragones. */
export function floorBodies(campaignId, mapId, floorId) {
  return [
    ...db.prepare(`SELECT t.id, t.x, t.y, t.altitude, t.kind AS marker, t.name FROM map_tokens t JOIN map_rooms r ON r.id = t.room_id
      WHERE r.floor_id = ? AND t.kind IN ('enemigo', 'aliado')`).all(floorId).map((token) => {
      const combatant = db.prepare('SELECT * FROM combatants WHERE campaign_id = ? AND map_token_id = ?').get(campaignId, token.id);
      return { ...token, kind: 'marcador', combatant, hp: combatant?.hp_current ?? 1, body: primordial(combatant) };
    }),
    ...db.prepare(`SELECT t.id AS token_id, t.character_id AS id, t.x, t.y, t.altitude, c.name, c.hp_current AS hp
      FROM map_character_tokens t JOIN map_rooms r ON r.id = t.room_id JOIN characters c ON c.id = t.character_id
      WHERE t.map_id = ? AND r.floor_id = ?`).all(mapId, floorId).map((token) => ({ ...token, kind: 'personaje', body: null })),
  ];
}

/** Casillas ocupadas a una altura concreta. */
export function occupiedAt(bodies, altitude, except = () => false) {
  const cells = new Set();
  for (const body of bodies) {
    if (except(body)) continue;
    const pose = body.hp > 0 ? bodyPose(body.body) : null;
    if (!pose) {
      if (body.altitude === altitude) cells.add(`${body.x},${body.y}`);
    } else if (altitude >= body.altitude && altitude <= body.altitude + bodyHeight) {
      for (const cell of pose.all) if (cell.solid) cells.add(`${body.x + cell.x},${body.y + cell.y}`);
    }
  }
  return cells;
}

/** ¿Hay sitio para esta ficha a esa altura, sin moverse de su casilla? */
export function roomAtAltitude(campaignId, map, { kind, id, token, combatant }, altitude) {
  const dragon = primordial(combatant);
  if (bodyPose(dragon)) return dragonFitsAt(map, token, dragon, altitude);
  const bodies = floorBodies(campaignId, map.id, token.floor_id);
  return !occupiedAt(bodies, altitude, (body) => body.kind === kind && body.id === id).has(`${token.x},${token.y}`);
}

/** Vuelo prestado: por un conjuro con concentración o porque lo concede el DM. */
export function grantFlight(combatantId, feet, { rounds = null, casterId = null } = {}) {
  db.prepare('UPDATE combatants SET fly_speed = ?, fly_rounds = ?, fly_caster_id = ? WHERE id = ?')
    .run(feet || null, rounds, casterId, combatantId);
}

/** Descuenta una ronda al empezar el turno de quien vuela. */
export function tickFlight(combatantId) {
  db.prepare('UPDATE combatants SET fly_rounds = fly_rounds - 1 WHERE id = ? AND fly_rounds IS NOT NULL').run(combatantId);
  return db.prepare('UPDATE combatants SET fly_speed = NULL, fly_rounds = NULL, fly_caster_id = NULL WHERE id = ? AND fly_rounds <= 0')
    .run(combatantId).changes > 0;
}

/** El vuelo de un conjuro acaba cuando su lanzador deja de concentrarse. */
export function dropUnsustainedFlight(campaignId) {
  return db.prepare(`UPDATE combatants SET fly_speed = NULL, fly_rounds = NULL, fly_caster_id = NULL
    WHERE campaign_id = ? AND fly_caster_id IS NOT NULL AND NOT EXISTS
    (SELECT 1 FROM combatants c WHERE c.id = combatants.fly_caster_id AND c.concentration_spell IS NOT NULL)`).run(campaignId).changes > 0;
}
