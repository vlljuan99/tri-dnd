import { availableSlotsFor } from '../../../lib/equipment.js';
import { slotReason } from '../../../lib/spellSlots.js';
import { wearingUnproficientArmor } from '../../../lib/proficiency.js';
import { spellRangeSquares } from './combatGeometry.js';
import { spellAimValidation, spellAreaCells } from './spellAreas.js';
import { hasBoardLineOfSight, sightFrom } from './vision.js';
import { worldToGrid } from './grid.js';

export function vitality(combatant, ratio) {
  if (combatant?.dead || (combatant?.kind === 'enemigo' && ratio === 0)) return 'muerto';
  if (combatant?.dying) return 'agonizando';
  if (combatant?.stable) return 'estable';
  return ratio != null && ratio < 0.5 ? 'herido' : 'normal';
}

export function usableItems(inventory = []) {
  return inventory.filter((item) => item.qty > 0 && !item.weapon && !availableSlotsFor(item).length);
}

export function boardSpells(character) {
  const prepared = new Set(character?.spells?.prepared ?? []);
  return (character?.spells?.known ?? [])
    .filter((spell) => Number(spell.level) === 0 || prepared.has(spell.index))
    .filter((spell) => spell.attackType || spell.hasDamage || spell.area || spell.heals)
    .sort((a, b) => Number(a.level) - Number(b.level) || a.name.localeCompare(b.name, 'es'));
}

// Espejo de la elección del recurso en sockets.js. Una reacción no
// necesita que sea tu turno y gastar la acción no agota la adicional.
export function spellAvailability(castingTime, { character, combatant, control, combatActive }, spellLevel = 0) {
  const cost = /bonus action|acci[oó]n adicional/i.test(castingTime) ? 'Adicional'
    : /reaction|reacci[oó]n/i.test(castingTime) ? 'Reacción' : 'Acción';
  if (wearingUnproficientArmor(character)) {
    return { cost, reason: 'No tienes competencia con la armadura o el escudo equipados.' };
  }
  const slot = slotReason(character?.spell_slots, spellLevel);
  if (slot) return { cost, reason: slot };
  const action = control?.act;
  if (['inconsciente', 'condiciones'].includes(action?.reason)) return { cost, reason: action.message };
  if (!combatActive) return { cost: 'Libre', reason: null };
  // Las fichas antiguas pueden carecer del tiempo. El detalle del SRD
  // se consulta antes de habilitar el lanzamiento.
  if (!castingTime) return { cost: 'Consultar', reason: null };
  if (cost === 'Reacción') {
    return { cost, reason: combatant?.reactionAvailable === false ? 'Ya has usado tu reacción.' : null };
  }
  if (cost === 'Adicional') {
    if (action?.reason === 'turno') return { cost, reason: action.message };
    return { cost, reason: combatant?.bonusUsed ? 'Ya has usado tu acción adicional.' : null };
  }
  return { cost, reason: action?.message ?? null };
}

// La geometría de mapa trabaja con col/fila, las plantillas con x/y.
// Las dos usan aquí el mismo origen local de la planta visible.
export function previewSpell(map, origin, selection) {
  const { data, aim, area } = selection;
  const from = { x: origin.col, y: origin.row, altitude: origin.altitude };
  const sight = hasBoardLineOfSight(map, origin, { col: aim.x, row: aim.y });
  const validation = spellAimValidation(data, from, aim, sight);
  const cells = area ? spellAreaCells({ origin: from, aim, area, self: spellRangeSquares(data) === 0 }) : [];
  return { validation, cells: cells.map(({ x, y }) => ({ col: x, row: y })) };
}

/** ¿A quién puede curar un conjuro de curación? A los tuyos, nunca a un rival. */
export const canBeHealed = (token) => Boolean(token.characterId || token.kind === 'aliado');

export function spellTargets(map, origin, selection, affectedCells, validAim = true) {
  if (!origin || !selection?.data) return null;
  const states = new Map();
  const from = { x: origin.col, y: origin.row, altitude: origin.altitude };
  const self = spellRangeSquares(selection.data) === 0;
  const footprint = new Set(affectedCells.map(({ col, row }) => `${col},${row}`));
  const checkSight = selection.area && (selection.aim || self) ? null : sightFrom(map, origin);
  for (const token of map.tokens) {
    if (!token.visible || !(selection.spell?.heals ? canBeHealed(token) : token.kind === 'enemigo')) continue;
    const cell = worldToGrid(token.position, map.gridSize);
    const aim = { x: cell.col, y: cell.row, altitude: token.altitude };
    // Para áreas ya apuntadas importa quién queda dentro, no la
    // distancia del lanzador a una criatura en el borde de la plantilla.
    if (!checkSight) {
      const area = selection.area;
      const cells = selection.aim ? null : spellAreaCells({ origin: from, aim, area, self });
      const inside = cells ? cells.some((p) => p.x === aim.x && p.y === aim.y) : footprint.has(`${cell.col},${cell.row}`);
      states.set(token.id, inside && validAim ? 'alcance' : 'fuera');
    } else {
      const sight = checkSight(cell);
      const valid = spellAimValidation(selection.data, from, aim, sight);
      states.set(token.id, valid.ok ? 'alcance' : sight ? 'fuera' : 'sin-vision');
    }
  }
  return states;
}
