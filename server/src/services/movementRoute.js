import { footprint } from './dragonFootprint.js';
import { dragonRoute } from './dragonMovement.js';
import { db } from '../db.js';
import { buildWalkableGrid, findPath, buildElevationMap } from './pathfinding.js';
import { buildWallSet } from './walls.js';

// Mismo camino para el aviso de riesgo y para el movimiento real. El DM
// mueve marcadores por toda la planta. El PJ solo recorre salas reveladas
// y aquella en la que empieza.
export function movementRoute(map, room, token, destination, { player = false } = {}) {
  if (!player) {
    const route = dragonRoute(map, room.floor_id, token, destination);
    if (route !== undefined) return route;
  }
  const rooms = player
    ? db.prepare('SELECT * FROM map_rooms WHERE floor_id = ? AND (revealed = 1 OR id = ?)').all(room.floor_id, room.id)
    : db.prepare('SELECT * FROM map_rooms WHERE floor_id = ?').all(room.floor_id);
  const ids = new Set(rooms.map((r) => r.id));
  const doors = db.prepare('SELECT * FROM map_doors WHERE map_id = ?').all(map.id)
    .filter((d) => ids.has(d.from_room_id) || ids.has(d.to_room_id));
  const grid = buildWalkableGrid(rooms, map.fluid_effects);
  const dragons = db.prepare(`SELECT t.x,t.y,c.primordial_parts FROM combatants c
    JOIN map_tokens t ON t.id=c.map_token_id JOIN map_rooms r ON r.id=t.room_id
    WHERE r.floor_id=? AND c.primordial_parts IS NOT NULL AND c.hp_current>0`).all(room.floor_id);
  for (const dragon of dragons) {
    const pose = footprint(JSON.parse(dragon.primordial_parts).facing);
    for (const c of pose?.all ?? []) {
      if (c.solid) grid.delete((dragon.x+c.x)+','+(dragon.y+c.y));
    }
  }
  return findPath(grid, { x: token.x, y: token.y }, destination,
    150, buildWallSet(rooms, doors), buildElevationMap(rooms));
}

// La niebla de la proyección del jugador también recorta las casillas
// consultables. Nunca mandar coordenadas calculadas fuera de su vista.
export function pathInView(view, floorId, path) {
  const rooms = view.floors.find((floor) => floor.id === floorId)?.rooms ?? [];
  const areas = rooms.map((room) => ({
    ...room, blocked: new Set(room.disabledCells.map(([x, y]) => x + ',' + y)),
  }));
  return path.every(({ x, y }) => areas.some((r) => x >= r.x && x < r.x + r.width &&
    y >= r.y && y < r.y + r.height && !r.blocked.has((x - r.x) + ',' + (y - r.y))));
}
