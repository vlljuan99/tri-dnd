import { db } from '../db.js';
import { bodyHeight, footprint, fitsDragon, canTurn } from './dragonFootprint.js';
import { buildWalkableGrid, findPath } from './pathfinding.js';
import { buildWallSet } from './walls.js';

// Movimiento manual del dragón. Usa la misma silueta y las mismas
// comprobaciones que el director automático en dragonTurn.js.
const RANGE = 12;

function dragonOf(tokenId) {
  const row = db.prepare('SELECT * FROM combatants WHERE map_token_id = ? AND primordial_parts IS NOT NULL').get(tokenId);
  const { facing, size } = row && row.hp_current > 0 ? JSON.parse(row.primordial_parts) : {};
  return footprint(facing, size) ? { row, facing, size } : null;
}

// Solo estorban los que están a la altura del cuerpo.
function arena(map, floorId, tokenId, size, altitude = 0) {
  const rooms = db.prepare('SELECT * FROM map_rooms WHERE floor_id = ?').all(floorId);
  const doors = db.prepare('SELECT * FROM map_doors WHERE map_id = ?').all(map.id);
  const tokens = [
    ...db.prepare(`SELECT t.x, t.y, t.altitude FROM map_tokens t JOIN map_rooms r ON r.id = t.room_id
      WHERE r.floor_id = ? AND t.id <> ?`).all(floorId, tokenId),
    ...db.prepare(`SELECT t.x, t.y, t.altitude FROM map_character_tokens t JOIN map_rooms r ON r.id = t.room_id
      WHERE t.map_id = ? AND r.floor_id = ?`).all(map.id, floorId),
  ];
  return {
    size,
    walkable: buildWalkableGrid(rooms, map.fluid_effects),
    walls: buildWallSet(rooms, doors),
    occupied: new Set(tokens.filter((t) => t.altitude >= altitude && t.altitude <= altitude + bodyHeight).map((t) => t.x + ',' + t.y)),
  };
}

/** Undefined si el marcador no es un dragón con huella; null si no cabe. */
export function dragonRoute(map, floorId, token, destination) {
  const dragon = dragonOf(token.id);
  if (!dragon) return undefined;
  const ctx = arena(map, floorId, token.id, dragon.size, token.altitude);
  // Casillas donde puede apoyar el centro sin que ninguna parte se salga.
  const anchors = new Map([[token.x + ',' + token.y, 1]]);
  for (let x = token.x - RANGE; x <= token.x + RANGE; x++) {
    for (let y = token.y - RANGE; y <= token.y + RANGE; y++) {
      if (fitsDragon(ctx, { x, y }, dragon.facing)) anchors.set(x + ',' + y, 1);
    }
  }
  const route = findPath(anchors, { x: token.x, y: token.y }, destination, 150);
  if (!route) return null;
  let from = token;
  for (const step of route.path) {
    if (!fitsDragon(ctx, step, dragon.facing, from)) return null;
    from = step;
  }
  return route;
}

/** Orientación tras un cuarto de vuelta, o un motivo para rechazarlo. */
export function dragonQuarterTurn(map, token, dir) {
  const dragon = dragonOf(token.id);
  if (!dragon || (dir !== 1 && dir !== -1)) return { error: 'Giro no válido' };
  if (!canTurn(arena(map, token.floor_id, token.id, dragon.size, token.altitude), token, dragon.facing, dir)) {
    return { error: 'No hay espacio para girar el cuerpo entero' };
  }
  return { facing: (dragon.facing + dir + 4) % 4 };
}

/** ¿Cabe el dragón aquí con este tamaño y a esta altura? */
export function dragonFitsAt(map, token, { facing, size }, altitude = token.altitude) {
  return fitsDragon(arena(map, token.floor_id, token.id, size, altitude), token, facing);
}
