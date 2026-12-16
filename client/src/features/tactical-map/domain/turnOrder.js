// Anticipación del turno siguiente. Replica lo que hace el servidor al
// avanzar (advanceTurn en sockets.js) para poder enseñarle al DM lo que va a
// pasar ANTES de que pulse: «Siguiente» no tiene deshacer y, al dar la vuelta
// al orden, sube la ronda y dispara sus eventos en el chat.
//
// Vive aparte del componente porque es la única lógica del tracker que puede
// divergir del servidor sin que nadie se entere: si un día cambia el criterio
// de avance allí, este test es el que lo canta.

import { lifeState } from './defeat.js';

function hasTurn(actor) {
  const life = lifeState(actor);
  if (actor.kind === 'enemigo') return life !== 'defeated';
  if (actor.kind === 'pj') return !life || life === 'up' || life === 'dying';
  return true;
}

/**
 * @param combatants lista ya ordenada por iniciativa (como la sirve el socket)
 * @param turnId id del combatiente activo, o null si no hay ninguno
 * @returns { next, closesRound } — `next` es a quién le tocaría; `closesRound`
 *   indica si ese salto cierra la ronda en curso y empieza la siguiente.
 */
export function nextTurnPreview(combatants, turnId) {
  if (!combatants?.length) return { next: null, closesRound: false };

  const index = combatants.findIndex((c) => c.id === turnId);
  // Buscar desde la posición original incluso si acaba de caer el activo.
  // Los agonizantes conservan turno para hacer su salvación.
  for (let step = 1; step <= combatants.length; step++) {
    const next = combatants[(index + step) % combatants.length];
    if (hasTurn(next)) return { next, closesRound: index + step >= combatants.length };
  }
  return { next: null, closesRound: false };
}
