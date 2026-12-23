import { worldToGrid } from './grid.js';
import { sightFrom } from './vision.js';
import { placeOf, spaceDistance } from './flight.js';

// Altura del cuerpo en casillas, como en server/src/services/dragonFootprint.js.
export const bodyHeight = 2;

/** ¿Comparte altura con el cuerpo? Si no, se pasa por debajo o por encima. */
export function atBodyHeight(altitude, dragon) {
  return altitude >= dragon && altitude <= dragon + bodyHeight;
}

export function zoneForBone(name) {
  if (/^(jaw|head|neck)/.test(name)) return 'head';
  if (name.startsWith('tail')) return 'tail';
  const left = name.endsWith('-1');
  if (name.startsWith('wing')) return left ? 'leftWing' : 'rightWing';
  if (/^(arm|elbow|hand)/.test(name)) return left ? 'frontLeft' : 'frontRight';
  if (/^(hip|knee|foot)/.test(name)) return left ? 'hindLeft' : 'hindRight';
  return 'torso';
}

// La huella llega orientada desde el servidor. No leer la posición de los
// huesos para calcular el coste del camino ni la distancia de ataque.
export function dragonCells(token, anatomy, gridSize) {
  const cells = new Map();
  if (!token?.visible || !anatomy?.zones) return cells;
  const anchor = worldToGrid(token.position, gridSize);
  for (const [part, offsets] of Object.entries(anatomy.zones)) {
    for (const [dx,dy] of offsets) {
      const col = anchor.col+dx, row = anchor.row+dy;
      cells.set(col+','+row, { col, row, part, solid: !part.endsWith('Wing'), altitude: token.altitude ?? 0, tall: bodyHeight });
    }
  }
  return cells;
}

// Casillas donde puede apoyar el centro del dragón sin que el cuerpo pise a
// nadie ni se salga. Espejo de server/src/services/dragonMovement.js. Las
// paredes las comprueba el servidor al confirmar.
export function dragonAnchors(map, token, cells, walkable) {
  const center = worldToGrid(token.position, map.gridSize);
  const occupied = new Set(map.tokens.map((other) => ({ other, cell: placeOf(other, map.gridSize) }))
    .filter(({ other, cell }) => other !== token && atBodyHeight(cell.altitude, token.altitude ?? 0))
    .map(({ cell }) => cell.col+','+cell.row));
  const body = [...cells.values()];
  const anchors = new Map([[center.col+','+center.row, 1]]);
  for (let dx = -12; dx <= 12; dx++) {
    for (let dy = -12; dy <= 12; dy++) {
      if (body.every(({ col, row, solid }) => {
        const key = (col+dx)+','+(row+dy);
        return walkable.has(key) && !(solid && occupied.has(key));
      })) anchors.set((center.col+dx)+','+(center.row+dy), 1);
    }
  }
  return anchors;
}

// Distancia de cada ataque del dragón hasta su objetivo, desde la parte que
// golpea. Devuelve null si ninguna casilla de esas partes lo ve.
export function originDistance(map, cells, origins, target) {
  const visible = sightFrom(map, target);
  let best = null;
  for (const cell of cells.values()) {
    if (!origins.includes(cell.part)) continue;
    const distance = spaceDistance(target, cell);
    if ((best == null || distance < best) && visible(cell)) best = distance;
  }
  return best;
}

export function closestZones(map, cells, from) {
  if (!from || !cells.size) return {};
  const visible = sightFrom(map, from);
  const result = {};
  for (const cell of cells.values()) {
    const distance = spaceDistance(from, cell);
    if (distance >= (result[cell.part]?.distance ?? Infinity) || !visible(cell)) continue;
    result[cell.part] = { ...cell, distance };
  }
  return result;
}
