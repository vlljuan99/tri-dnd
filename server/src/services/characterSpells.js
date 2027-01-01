// Conjuros de una ficha: definición, característica y tirada. Lo comparten el
// tablero (sockets.js) y la ficha (routes/characters.js).
import { db } from '../db.js';
import { normalizeSpell } from '../rules/spellDamage.js';
import { abilityModifier, proficiencyBonus } from './concentration.js';
import { isRaging } from './rage.js';
import { spellDamageParts } from './spellAreas.js';
import { castingNotation } from '../../../shared/turnRules.mjs';

const SPELLCASTING_FALLBACK = {
  bard: 'cha', cleric: 'wis', druid: 'wis', paladin: 'cha', ranger: 'wis',
  sorcerer: 'cha', warlock: 'cha', wizard: 'int',
};

export function jsonValue(value, fallback) {
  try {
    return JSON.parse(value || JSON.stringify(fallback));
  } catch {
    return fallback;
  }
}

export function spellDataForCharacter(character, spellIndex) {
  const spellbook = jsonValue(character.spells, { known: [], prepared: [] });
  const known = (spellbook.known ?? []).find((spell) => spell.index === spellIndex);
  if (!known) return { error: 'Ese conjuro no está en la ficha' };
  if (isRaging(character)) return { error: 'No puedes lanzar conjuros en furia' };

  let row;
  if (String(spellIndex).startsWith('custom:')) {
    const customId = Number(String(spellIndex).slice('custom:'.length));
    row = Number.isInteger(customId)
      ? db
          .prepare(
            `SELECT spell.data FROM custom_spells spell
             WHERE spell.id = ? AND spell.user_id = ?`
          )
          .get(customId, character.user_id)
      : null;
  } else {
    row = db
      .prepare("SELECT data FROM srd_entries WHERE category = 'spells' AND idx = ?")
      .get(spellIndex);
  }
  if (!row) return { error: 'No se encuentra la definición del conjuro' };
  const data = normalizeSpell(jsonValue(row.data, null));
  if (Number(data?.level) > 0 && !(spellbook.prepared ?? []).includes(spellIndex)) {
    return { error: 'Ese conjuro no está preparado' };
  }
  return data ? { data, known } : { error: 'La definición del conjuro no es válida' };
}

export function spellcastingAbilityFor(character) {
  const classIndex = character.class_index;
  let data = null;
  if (typeof classIndex === 'string' && classIndex.startsWith('custom:')) {
    const id = Number(classIndex.slice('custom:'.length));
    const row = Number.isInteger(id)
      ? db
          .prepare(
            `SELECT custom_class.data FROM custom_classes custom_class
             JOIN campaigns campaign ON campaign.id = ?
             WHERE custom_class.id = ? AND custom_class.user_id IN (?, campaign.dm_user_id)`
          )
          .get(character.campaign_id, id, character.user_id)
      : null;
    data = row ? jsonValue(row.data, null) : null;
  } else if (classIndex) {
    const row = db
      .prepare("SELECT data FROM srd_entries WHERE category = 'classes' AND idx = ?")
      .get(classIndex);
    data = row ? jsonValue(row.data, null) : null;
  }
  return data?.spellcasting?.spellcasting_ability?.index ?? SPELLCASTING_FALLBACK[classIndex] ?? 'int';
}

export function spellProfile(character) {
  const abilities = jsonValue(character.abilities, {});
  const ability = spellcastingAbilityFor(character);
  const bonus = abilityModifier(abilities[ability] ?? 10) + proficiencyBonus(character.level);
  return { ability, attackBonus: bonus, saveDc: 8 + bonus };
}

/** Sustituye el MOD de una notación del SRD por el modificador de lanzamiento. */
export function withCastingModifier(notation, character) {
  const abilities = jsonValue(character.abilities, {});
  const modifier = abilityModifier(abilities[spellcastingAbilityFor(character)] ?? 10);
  return castingNotation(notation, modifier);
}

/** Lanzamiento de la ficha cuyo ataque y daño aún se pueden tirar, o null. */
export function lastCast(character) {
  const cast = jsonValue(character.spells, {}).lastCast;
  if (!cast) return null;
  const { data, error } = spellDataForCharacter(character, cast.spellIndex);
  return error ? null : { ...cast, roll: spellRoll(data, character, cast.slotLevel) };
}

/** Dados de curación o daño con ese espacio, o null si el conjuro no tira ninguno. */
export function spellRoll(data, character, slotLevel) {
  const heal = data.heal_at_slot_level;
  if (heal) {
    return { kind: 'curacion', dice: [withCastingModifier(heal[slotLevel] ?? heal[data.level] ?? Object.values(heal)[0], character)] };
  }
  const parts = spellDamageParts(data, character.level, slotLevel);
  return parts.length ? { kind: 'dano', dice: parts.map(({ dice }) => withCastingModifier(dice, character)) } : null;
}

/** Lo que hace falta para filtrar el libro, por índice de conjuro. */
export function spellFacts(character) {
  const facts = {};
  for (const { index } of jsonValue(character.spells, {}).known ?? []) {
    const row = String(index).startsWith('custom:')
      ? db.prepare('SELECT data FROM custom_spells WHERE id = ? AND user_id = ?').get(Number(String(index).slice('custom:'.length)), character.user_id)
      : db.prepare("SELECT data FROM srd_entries WHERE category = 'spells' AND idx = ?").get(index);
    const data = row && jsonValue(row.data, null);
    if (!data) continue;
    facts[index] = {
      range: data.range ?? null, duration: data.duration ?? null, ritual: Boolean(data.ritual), concentration: Boolean(data.concentration),
    };
  }
  return facts;
}
