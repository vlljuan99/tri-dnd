import { api } from '../api.js';
import { ABILITIES, spellAttackBonus, spellSaveDC, cantripDamageAtLevel } from './dnd.js';
import { rollAttack, rollDamage } from './dice.js';

/**
 * Calcula la tirada de un hechizo conocido: ataque de conjuro o daño (leyendo
 * la notación de dados del compendio SRD). Devuelve null si no hay tirada
 * aplicable (hechizo de salvación sin daño, o sin conexión al compendio).
 * Compartida por la ficha completa y la vista rápida.
 */
export async function castSpellRoll(char, spell, mode) {
  const dcText = spell.dc
    ? ` (CD ${spellSaveDC(char)} ${ABILITIES.find((a) => a.key === spell.dc)?.short ?? ''})`
    : '';

  if (mode === 'attack') {
    return rollAttack(spellAttackBonus(char), {
      label: `${spell.name} — ataque de conjuro`,
      actorName: char.name,
    });
  }

  try {
    const detail = await api(`/srd/spells/${spell.index}`);
    const data = detail.data;
    let notation = null;
    if (data.damage?.damage_at_slot_level) {
      notation = data.damage.damage_at_slot_level[data.level] ?? Object.values(data.damage.damage_at_slot_level)[0];
    } else if (data.damage?.damage_at_character_level) {
      notation = cantripDamageAtLevel(data.damage.damage_at_character_level, char.level);
    }
    if (!notation) return null;
    // Notaciones tipo "8d6" o "3d4 + 3" (bonificador plano incluido)
    const m = /(\d+)d(\d+)(?:\s*\+\s*(\d+))?/.exec(notation);
    if (!m) return null;
    return rollDamage(`${m[1]}d${m[2]}`, {
      modifier: m[3] ? Number(m[3]) : 0,
      label: `${spell.name} — daño${dcText}`,
      actorName: char.name,
    });
  } catch {
    return null; // sin conexión al compendio
  }
}

/** Pide al servidor que gaste el espacio. Falla con el motivo si no se puede. */
export function castWithSlot(characterId, spellIndex, slotLevel) {
  return api(`/characters/${characterId}/lanzar`, { method: 'POST', body: { spellIndex, slotLevel } });
}

/** Tira los dados que devolvió el lanzamiento («2d8», «4d6 + 3»), o null si es una cifra fija. */
export function spellRollFrom(char, spell, { roll, slotLevel }) {
  const parts = (roll?.dice ?? []).map((notation) => {
    const match = /^(\d+d\d+)(?:\s*([+-])\s*(\d+))?$/.exec(notation.trim());
    return match && rollDamage(match[1], { modifier: match[3] ? Number(match[2] + match[3]) : 0 });
  });
  if (!parts.length || parts.some((part) => !part)) return null;
  const higher = slotLevel > Number(spell.level) ? ` (espacio de nivel ${slotLevel})` : '';
  return {
    ...parts[0],
    label: `${spell.name} — ${roll.kind === 'curacion' ? 'curación' : 'daño'}${higher}`,
    actorName: char.name,
    formula: parts.map((part) => part.formula).join(' + '),
    groups: parts.flatMap((part) => part.groups),
    modifier: parts.reduce((sum, part) => sum + part.modifier, 0),
    total: parts.reduce((sum, part) => sum + part.total, 0),
  };
}
