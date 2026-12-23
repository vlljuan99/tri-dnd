import { worldToGrid } from './grid.js';
import { sightFrom } from './vision.js';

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
      cells.set(col+','+row, { col, row, part, solid: !part.endsWith('Wing') });
    }
  }
  return cells;
}

// Casillas donde puede apoyar el centro del dragón sin que el cuerpo pise a
// nadie ni se salga. Espejo de server/src/services/dragonMovement.js. Las
// paredes las comprueba el servidor al confirmar.
export function dragonAnchors(map, token, cells, walkable) {
  const center = worldToGrid(token.position, map.gridSize);
  const occupied = new Set(map.tokens.filter((other) => other !== token).map((other) => {
    const cell = worldToGrid(other.position, map.gridSize);
    return cell.col+','+cell.row;
  }));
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
    const distance = Math.max(Math.abs(target.col-cell.col), Math.abs(target.row-cell.row));
    if ((best == null || distance < best) && visible(cell)) best = distance;
  }
  return best;
}

export function closestZones(map, cells, from) {
  if (!from || !cells.size) return {};
  const visible = sightFrom(map, from);
  const result = {};
  for (const cell of cells.values()) {
    const distance = Math.max(Math.abs(from.col-cell.col), Math.abs(from.row-cell.row));
    if (distance >= (result[cell.part]?.distance ?? Infinity) || !visible(cell)) continue;
    result[cell.part] = { ...cell, distance };
  }
  return result;
}
