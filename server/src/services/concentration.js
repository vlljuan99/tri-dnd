// Reglas de concentración 5e. La app ya sabía qué hechizos la requieren (el
// compendio y la biblioteca propia guardan `concentration`), pero el combate
// la ignoraba por completo y la mesa tenía que acordarse a mano — que es
// justo la regla que más se olvida jugando.
//
// Como percepción y caída, la tirada se construye aquí y no en el cliente:
// quien concentra no elige su propio resultado. Todo el módulo es puro (el
// azar entra por parámetro) para poder probarlo sin base de datos; el estado
// vive en combatants.concentration_spell (ver turnEconomy.js).

function parseJson(value, fallback) {
  try {
    return JSON.parse(value || '') ?? fallback;
  } catch {
    return fallback;
  }
}

// Única definición real en rules/abilities.js (Fase B); se reexporta para no
// tocar los sitios que ya importan estas dos funciones desde aquí.
export { abilityModifier, proficiencyBonus } from '../rules/abilities.js';
import { abilityModifier, proficiencyBonus } from '../rules/abilities.js';
export { concentrationDC, resolveConcentrationSave } from '../../../shared/turnRules.mjs';

/**
 * Lanzar otro conjuro de concentración termina el anterior, así que se pide
 * confirmación antes de gastar nada. `replace` es el que acepta perder quien
 * lanza: si entretanto sostiene otro, se vuelve a preguntar.
 */
export function concentrationConflict(combatant, data, replace) {
  const current = combatant?.concentration_spell;
  if (!data?.concentration || !current || replace === current) return null;
  return { error: `Ya te concentras en ${current}`, concentration: { current, next: data.name } };
}

/** Bonificador de la salvación de Constitución de un PJ (mod. CON + competencia si la tiene). */
export function concentrationSaveBonus(character) {
  const abilities = parseJson(character?.abilities, {});
  const saves = parseJson(character?.save_proficiencies, []);
  return (
    abilityModifier(abilities.con) +
    (saves.includes('con') ? proficiencyBonus(character?.level) : 0)
  );
}

/** Tirada de salvación de concentración con el mismo formato que el resto del chat. */
export function buildConcentrationSaveRoll({ actorName, bonus, spell, random = Math.random }) {
  const kept = Math.floor(random() * 20) + 1;
  const modifier = Number.isFinite(bonus) ? bonus : 0;
  return {
    kind: 'check',
    formula: `1d20${modifier >= 0 ? '+' : ''}${modifier}`,
    label: spell ? `Concentración (${spell})` : 'Concentración',
    actorName,
    groups: [{ die: 'd20', sides: 20, results: [{ rolls: [kept], kept }] }],
    modifier,
    total: kept + modifier,
    natural: kept,
  };
}
