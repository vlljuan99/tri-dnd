import { spellAreaCells } from './spellAreas.js';
import { snoutReach } from './dragonFootprint.js';
import { lineOfSightFor } from './vision.js';

// Gran aliento del Primordial (reglas acordadas en #163). Se prepara gastando
// la acción, marca su zona y se descarga al empezar el siguiente turno. El
// estado viaja en primordial_parts.breath:
//   sin valor         disponible
//   { cells: [...] }  preparado, con la zona ya anunciada
//   { spent: true }   gastado, pendiente de recarga
export const greatBreath = {
  name: 'Gran aliento', origins: ['head'], squares: 12, dc: 16, ability: 'dex', dice: '8d6', type: 'fire',
};
export function breathReady(wounds) {
  return !wounds.breath && greatBreath.origins.every((id) => wounds[id] !== 0);
}

/** Cancela la preparación si cae cualquiera de las partes que necesita. */
export function interruptBreath(wounds) {
  if (!wounds.breath?.cells || greatBreath.origins.every((id) => wounds[id] !== 0)) return false;
  wounds.breath = { spent: true };
  return true;
}

// Sale del hocico en la dirección en la que mira el cuerpo. Para apuntar a
// otro lado hay que girar. Las paredes y las puertas cerradas lo cortan.
export function snoutOf(at, { facing, size }) {
  const [dx, dy] = [[0, 1], [1, 0], [0, -1], [-1, 0]][facing];
  const reach = snoutReach(size);
  return { x: at.x + dx * reach, y: at.y + dy * reach, dx, dy };
}

export function breathCells(at, body, rooms, doors) {
  const { dx, dy, ...origin } = snoutOf(at, body);
  const visible = lineOfSightFor(rooms, doors);
  return spellAreaCells({
    origin, aim: { x: origin.x + dx, y: origin.y + dy }, area: { type: 'cone', size: greatBreath.squares },
  }).filter((cell) => rooms.some((room) => cell.x >= room.x && cell.x < room.x + room.width &&
    cell.y >= room.y && cell.y < room.y + room.height) && visible(origin, cell));
}

/** Quita de la zona lo que caiga en salas que los jugadores no han descubierto. */
export function revealedCells(rooms, cells) {
  const open = rooms.filter((room) => room.revealed);
  return cells.filter(({ x, y }) => open.some((room) =>
    x >= room.x && x < room.x + room.width && y >= room.y && y < room.y + room.height));
}
