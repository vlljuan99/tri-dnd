import { worldToGrid } from './grid.js';
import { gridDistance } from './combatGeometry.js';

// Espejo de server/src/services/flight.js. La altura va en casillas de 5 pies
// y el servidor decide siempre si se puede subir, bajar o aterrizar.
export const maxAltitude = 12;

/** Casilla y altura de una ficha, listas para medir distancias. */
export function placeOf(token, gridSize) {
  const { col, row } = worldToGrid(token.position, gridSize);
  return { col, row, x: col, y: row, altitude: token.altitude ?? 0 };
}

/** Distancia en casillas contando la altura. Vale para `col,row` y para `x,y`. */
export function spaceDistance(a, b) {
  const flat = (cell) => ({ ...cell, x: cell.x ?? cell.col, y: cell.y ?? cell.row });
  return gridDistance(flat(a), flat(b));
}

/**
 * Qué cuesta cambiar de altura ahora. Volar tiene su propia velocidad, así que
 * quien ya gastó lo que anda puede tener todavía vuelo por delante.
 */
export function climbControl({ combatant, altitude, target, gate, combatActive, freeMovement = false }) {
  const fly = combatant?.flySpeed ?? 0;
  const cost = Math.abs(target - altitude);
  if (!fly) return { allowed: false, cost, message: 'No puede volar.' };
  if (!combatActive || freeMovement) return { allowed: cost > 0, cost, remaining: null };
  const remaining = Math.max(0, Math.floor(fly / 5) * (combatant.dashed ? 2 : 1) - (combatant.movedSquares ?? 0));
  if (!gate.move.allowed && gate.move.reason !== 'sin-movimiento') {
    return { allowed: false, cost, remaining, message: gate.move.message };
  }
  if (cost > remaining) return { allowed: false, cost, remaining, message: `Faltan ${(cost - remaining) * 5} pies de vuelo.` };
  return { allowed: cost > 0, cost, remaining };
}

/** Fichas visibles que comparten la vertical con otra, de arriba abajo. */
export function tokenStack(map, token, footprint = null) {
  if (!token) return [];
  const at = placeOf(token, map.gridSize);
  const stack = map.tokens.filter((other) => {
    if (!other.visible) return false;
    if (other === token) return true;
    const cell = placeOf(other, map.gridSize);
    if (cell.col === at.col && cell.row === at.row) return cell.altitude !== at.altitude;
    if (!footprint?.token) return false;
    if (token === footprint.token) return footprint.cells.has(cell.col + ',' + cell.row);
    return other === footprint.token && footprint.cells.has(at.col + ',' + at.row);
  });
  return stack.length > 1 ? stack.sort((a, b) => (b.altitude ?? 0) - (a.altitude ?? 0)) : [];
}
