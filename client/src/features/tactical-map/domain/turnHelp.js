import { unspentTurnResources } from './endTurnWarning.js';

// Ayuda del turno: qué cuesta, por qué no se puede y cómo seguir. Solo lee lo
// que el HUD del propio personaje ya enseña. No sabe de quién es el turno ni
// qué más hay en el mapa: si actúa alguien oculto, dice lo mismo que siempre.

const COSTS = {
  accion: 'Tu acción.',
  adicional: 'Tu acción adicional.',
  reaccion: 'Tu reacción.',
};

const listed = (items) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} y ${items.at(-1)}` : items[0]);

/** Lo que aún se puede gastar en el turno, o cómo cerrarlo. */
function whatIsLeft(combatant, control) {
  const left = unspentTurnResources({
    combatant,
    canAct: control.act.reason !== 'condiciones',
    remaining: control.move.allowed ? control.remaining : 0,
  });
  return left.length ? `Aún tienes ${listed(left)}.` : 'No te queda nada por gastar: termina el turno.';
}

function reachOf(geometry) {
  return geometry?.ranged ? geometry.longRange ?? geometry.normalRange ?? 0 : geometry?.reach ?? 1;
}

function farTarget({ weapon, target, range, control }) {
  const name = `${target.name} · ${weapon.name}`;
  const cost = 'Nada todavía: solo gastas la acción al atacar.';
  if (range.state === 'sin-vision') {
    return { title: name, cost, cause: 'Hay un obstáculo en la línea de tiro.', recover: 'Muévete hasta tenerla despejada o elige otro objetivo.' };
  }
  const reach = reachOf(weapon.geometry);
  const cause = `Está a ${target.distance * 5} pies y llegas a ${reach * 5}.`;
  if (target.height > reach) {
    return { title: name, cost, cause, recover: 'La altura os separa: busca una posición más cercana en vertical o elige otro objetivo.' };
  }
  const missing = (target.distance - reach) * 5;
  const move = control.move.allowed && control.remaining != null
    ? `Acércate al menos ${missing} pies: te quedan ${control.remaining * 5}.`
    : control.move.allowed ? `Acércate al menos ${missing} pies.` : 'Ahora no puedes acercarte.';
  return { title: name, cost, cause, recover: `${move} También puedes elegir otra arma u otro objetivo.` };
}

/** Cómo salir de un botón apagado. `slot` trae { label, cost, reason }. */
function blockedSlot(slot, { combatant, control }) {
  const cost = COSTS[slot.cost] ?? null;
  const spentAction = control.act.reason === 'accion-gastada' && slot.reason === control.act.message;
  const spentBonus = slot.reason === 'Ya has usado tu acción adicional.';
  if (spentAction || spentBonus) {
    return { title: slot.label, cost, cause: slot.reason, recover: `Vuelve al empezar tu próximo turno. ${whatIsLeft(combatant, control)}` };
  }
  return { title: slot.label, cost, cause: slot.reason, recover: `Elige otra opción. ${whatIsLeft(combatant, control)}` };
}

/**
 * @param slot último botón apagado que se ha pulsado, o null
 * @param target objetivo ya elegido en el tablero (visible por definición)
 * @param range veredicto de `targetRangeState` para ese objetivo
 * @returns { title, cost, cause, recover } — `cost` y `cause` pueden faltar
 */
export function turnHelp({ combatant, control, isMyTurn, slot = null, weapon = null, target = null, range = null }) {
  if (combatant.dead) {
    return { title: 'Tu personaje ha muerto', cause: 'No puede moverse ni actuar.', recover: 'Habla con tu DM para decidir cómo sigue la historia.' };
  }
  if (control.act.reason === 'inconsciente') {
    const canRoll = combatant.dying && isMyTurn && !combatant.deathSaveRolled;
    return {
      title: 'Estás inconsciente',
      cause: 'Con 0 puntos de golpe no puedes moverte ni actuar.',
      recover: canRoll
        ? 'Tira la salvación de muerte: con 10 o más es un éxito. Cualquier curación te devuelve al combate.'
        : 'Cualquier curación te devuelve al combate.',
    };
  }
  if (!isMyTurn) {
    return {
      title: 'Todavía no es tu turno',
      cost: combatant.reactionAvailable === false
        ? 'Ya has gastado tu reacción. Vuelve al empezar tu turno.'
        : 'Fuera de tu turno solo puedes gastar la reacción, si algo la provoca.',
      cause: slot ? `${slot.label} se usa en tu turno.` : null,
      recover: 'Te avisaremos cuando te toque. Mientras, puedes mirar tu ficha y tu equipo.',
    };
  }
  if (control.act.reason === 'condiciones') {
    return { title: 'Un estado te impide actuar', cause: control.act.message, recover: 'Pulsa tu retrato para ver qué estado es y cuándo acaba. Después, termina el turno.' };
  }
  if (slot?.reason) return blockedSlot(slot, { combatant, control });
  if (weapon && target && range && !range.canAttack) return farTarget({ weapon, target, range, control });
  if (weapon) {
    return {
      title: weapon.name,
      cost: control.act.reason === 'accion-gastada' ? 'Uno de los ataques que te quedan.' : 'Tu acción, al atacar.',
      recover: target ? 'Tira el ataque en el panel del objetivo.' : 'Pulsa a un rival en el tablero o en el orden de iniciativa.',
    };
  }
  if (control.act.reason === 'accion-gastada' && !control.attack.allowed) {
    return { title: 'Acción gastada', cause: 'Solo tienes una por turno.', recover: `Vuelve al empezar tu próximo turno. ${whatIsLeft(combatant, control)}` };
  }
  return {
    title: 'Es tu turno',
    cost: 'Atacar, lanzar un conjuro o Correr suelen gastar la acción. Moverte gasta pies.',
    recover: `${whatIsLeft(combatant, control)} Pulsa tu ficha y una casilla para moverte.`,
  };
}
