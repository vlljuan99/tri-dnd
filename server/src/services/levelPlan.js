// Qué pasa al subir un nivel con unas decisiones concretas. No escribe nada:
// lo usan el borrador, la confirmación, las correcciones y la simulación, para
// que las cuatro apliquen exactamente las mismas reglas.
import { db } from '../db.js';
import { customIdFromIndex, isCustomIndex } from './customLibrary.js';
import { classLevel, levelUpGains } from './classProgression.js';
import { buildMeta } from './srdShape.js';
import { spellChoiceLimits } from '../rules/spellChoices.js';
import { chosenStyles } from '../rules/fightingStyles.js';
import { computeArmorClass } from '../rules/equipment.js';
import { openStyleSlots } from './fightingStyles.js';
import {
  ABILITY_KEYS,
  ABILITY_POINTS,
  MAX_ABILITY,
  applyAbilityIncreases,
  constitutionModifier,
  hitPointsGain,
  nextHitPoints,
  validateAbilityIncreases,
} from '../rules/leveling.js';

const json = (value, fallback) => JSON.parse(value || 'null') ?? fallback;

/** Dado de golpe de una clase, del SRD o de la biblioteca propia del DM. */
export function hitDieForClass(classIndex) {
  if (typeof classIndex !== 'string' || !classIndex) return null;
  const row = isCustomIndex(classIndex)
    ? db.prepare('SELECT data FROM custom_classes WHERE id = ?').get(customIdFromIndex(classIndex))
    : db.prepare("SELECT data FROM srd_entries WHERE category = 'classes' AND idx = ?").get(classIndex);
  if (!row) return null;
  const die = Number(JSON.parse(row.data || '{}').hit_die);
  return Number.isFinite(die) && die > 0 ? die : null;
}

/** Subclases del compendio y el nivel en que se eligen, o null si no hay datos. */
export function subclassChoice(classIndex) {
  const options = db.prepare(`SELECT idx, name_en, name_es, desc_es FROM srd_entries
    WHERE category = 'subclasses' AND json_extract(data, '$.class.index') = ? ORDER BY idx`).all(classIndex)
    .map((row) => ({ index: row.idx, name: row.name_es || row.name_en, translated: Boolean(row.name_es), desc: row.desc_es }));
  const level = db.prepare(`SELECT MIN(json_extract(data, '$.level')) level FROM srd_entries
    WHERE category = 'features' AND json_extract(data, '$.class.index') = ? AND json_extract(data, '$.subclass.index') IS NOT NULL`).get(classIndex).level;
  return options.length && level ? { level, options } : null;
}

const spellEntry = (index) => db.prepare("SELECT idx, name_en, name_es, data FROM srd_entries WHERE category = 'spells' AND idx = ?").get(index);
const shaped = (row) => ({ index: row.idx, name: row.name_es || row.name_en, translated: Boolean(row.name_es), meta: buildMeta('spells', JSON.parse(row.data)) });

function knownSpell({ index, name, meta }) {
  const { level, school, attackType, hasDamage, heals, dc, range, area, castingTime } = meta;
  return { index, name, level: level ?? 0, school, attackType, hasDamage, heals, dc, range, area, castingTime };
}

// Cuántos trucos y conjuros faltan por aprender a ese nivel.
function spellAllowance({ classIndex, level, abilities, levelRow, known }) {
  const limits = spellChoiceLimits({ classIndex, level, abilities, levelRow });
  if (!limits) return null;
  const own = known.filter(({ index }) => !String(index).startsWith('custom:'));
  const cantrips = own.filter((spell) => !Number(spell.level)).length;
  return {
    mode: limits.mode,
    maxLevel: limits.maxLevel,
    prepared: limits.prepared,
    cantrips: Math.max(0, limits.cantrips - cantrips),
    spells: Math.max(0, limits.spells - (own.length - cantrips)),
    canForget: limits.mode === 'conocidos' && own.length > cantrips,
  };
}

/** Conjuros de la clase que todavía no se conocen y ya se alcanzan. */
function spellOptions(classIndex, maxLevel, known) {
  const have = new Set(known.map(({ index }) => index));
  return db.prepare(`SELECT idx, name_en, name_es, data FROM srd_entries WHERE category = 'spells'
    AND EXISTS (SELECT 1 FROM json_each(data, '$.classes') WHERE json_extract(value, '$.index') = ?)
    AND json_extract(data, '$.level') <= ?`).all(classIndex, maxLevel).filter(({ idx }) => !have.has(idx)).map(shaped)
    .sort((a, b) => a.meta.level - b.meta.level || a.name.localeCompare(b.name, 'es'));
}

const cleanName = (name) => (typeof name === 'string' ? name.trim().slice(0, 60) : '');

/**
 * Plan del nivel siguiente. `choices`: { hpMethod, abilityIncreases, subclass,
 * fightingStyle, spells, forget }. Lo que no sea legal se aparta y se explica en `invalid`;
 * lo que falte por decidir sale en `missing`. `keepSpells` son los conjuros que
 * esa subida ya concedió, para repetirla sin quedarse corta.
 */
export function planLevel(character, choices = {}, { roll = null, options: wantOptions = false, keepSpells = 0 } = {}) {
  const fromLevel = character.level;
  const toLevel = fromLevel + 1;
  const classIndex = character.class_index;
  const abilities = json(character.abilities, {});
  const spells = json(character.spells, { known: [], prepared: [] });
  const wizardData = json(character.wizard_data, {});
  const gains = levelUpGains(classIndex, fromLevel, toLevel);
  const hitDie = hitDieForClass(classIndex) ?? 8;
  const invalid = [];
  const missing = [];
  const clean = {};

  // Características: antes que los PG, porque la CON nueva ya cuenta.
  const improves = Boolean(gains?.abilityScoreImprovement);
  let increases = {};
  if (Object.keys(choices.abilityIncreases ?? {}).length) {
    const checked = improves ? validateAbilityIncreases(choices.abilityIncreases, abilities)
      : { ok: false, error: 'Este nivel no concede mejora de característica' };
    if (checked.ok) increases = Object.fromEntries(Object.entries(checked.increases).filter(([, value]) => value));
    else invalid.push({ field: 'abilityIncreases', text: checked.error });
  }
  clean.abilityIncreases = increases;
  const nextAbilities = applyAbilityIncreases(abilities, increases);
  const room = Math.min(ABILITY_POINTS, ABILITY_KEYS.reduce((sum, key) => sum + Math.max(0, MAX_ABILITY - (abilities[key] ?? 10)), 0));
  const spent = Object.values(increases).reduce((sum, value) => sum + value, 0);
  if (improves && spent < room) missing.push({ field: 'abilityIncreases', text: `Te quedan ${room - spent} ${room - spent === 1 ? 'punto' : 'puntos'} de característica` });

  // PG: si cambia el modificador de CON, cambia también el de los niveles que
  // ya tenías (SRD 5.1).
  const conBefore = constitutionModifier(abilities);
  const conAfter = constitutionModifier(nextAbilities);
  const retro = (conAfter - conBefore) * fromLevel;
  let hpMethod = choices.hpMethod ?? 'fijo';
  if (!['fijo', 'tirada'].includes(hpMethod)) {
    invalid.push({ field: 'hpMethod', text: 'Los PG se ganan por valor fijo o por tirada' });
    hpMethod = 'fijo';
  }
  if (hpMethod === 'tirada' && roll == null) missing.push({ field: 'hpMethod', text: 'Tira tu dado de golpe' });
  clean.hpMethod = hpMethod;
  const hpFixed = hitPointsGain(hitDie, conAfter) + retro;
  const hpRolled = roll == null ? null : hitPointsGain(hitDie, conAfter, { method: 'tirada', roll }) + retro;
  const gain = hpMethod === 'tirada' && hpRolled != null ? hpRolled : hpFixed;

  // Subclase, si toca y aún no la tiene.
  const own = json(character.subclass, null);
  const branch = own || isCustomIndex(classIndex) ? null : subclassChoice(classIndex);
  const picksSubclass = Boolean(branch && toLevel >= branch.level);
  let subclass = own;
  if (choices.subclass) {
    const option = branch?.options.find(({ index }) => index === choices.subclass.index);
    const name = cleanName(choices.subclass.name);
    if (!picksSubclass) invalid.push({ field: 'subclass', text: own ? `Ya elegiste ${own.name}` : 'Todavía no toca elegir subclase' });
    else if (option) subclass = { index: option.index, name: option.name };
    else if (!choices.subclass.index && name) subclass = { index: null, name };
    else invalid.push({ field: 'subclass', text: 'Esa subclase no está entre las de tu clase' });
  }
  clean.subclass = subclass === own ? null : subclass;
  if (picksSubclass && !subclass) missing.push({ field: 'subclass', text: 'Elige tu subclase' });

  // Estilo de combate, si este nivel lo concede y queda hueco. Quien ya lo
  // apuntó desde la ficha no vuelve a elegir.
  const styleSlots = openStyleSlots({ class_index: classIndex, level: toLevel, subclass });
  const styles = chosenStyles({ wizard_data: wizardData })
    .filter((index) => styleSlots.some(({ options }) => options.some((option) => option.index === index)));
  const grantsStyle = styleSlots.some(({ level }) => level === toLevel);
  const picksStyle = grantsStyle && styles.length < styleSlots.length;
  const styleOptions = picksStyle ? styleSlots.at(-1).options.filter(({ index }) => !styles.includes(index)) : [];
  let fightingStyle = null;
  if (choices.fightingStyle) {
    fightingStyle = styleOptions.find(({ index }) => index === choices.fightingStyle) ?? null;
    if (!grantsStyle) invalid.push({ field: 'fightingStyle', text: 'Este nivel no concede estilo de combate' });
    else if (picksStyle && !fightingStyle) {
      invalid.push({ field: 'fightingStyle', text: styles.includes(choices.fightingStyle) ? 'Ya tienes ese estilo de combate' : 'Ese estilo de combate no está entre los de tu clase' });
    }
  }
  clean.fightingStyle = fightingStyle?.index ?? null;
  if (picksStyle && !fightingStyle) missing.push({ field: 'fightingStyle', text: 'Elige tu estilo de combate' });

  // Conjuros nuevos y, si la clase los aprende, el cambio de uno por otro.
  const levelRow = classLevel(classIndex, toLevel);
  let known = [...(spells.known ?? [])];
  let prepared = [...(spells.prepared ?? [])];
  const spellContext = { classIndex, level: toLevel, abilities: nextAbilities, levelRow };
  const base = spellAllowance({ ...spellContext, known });
  let forgotten = null;
  if (choices.forget) {
    const target = known.find((spell) => spell.index === choices.forget && Number(spell.level) > 0);
    if (base?.canForget && target) {
      forgotten = target;
      known = known.filter((spell) => spell !== target);
      prepared = prepared.filter((index) => index !== target.index);
    } else invalid.push({ field: 'forget', text: base?.canForget ? 'Ya no conoces el conjuro que ibas a cambiar' : 'Tu clase no cambia conjuros al subir' });
  }
  clean.forget = forgotten?.index ?? null;
  const allowance = base && { ...base, spells: Math.max(base.spells + (forgotten ? 1 : 0), keepSpells) };
  const learned = [];
  const count = { cantrips: 0, spells: 0 };
  for (const index of Array.isArray(choices.spells) ? [...new Set(choices.spells)].slice(0, 40) : []) {
    const row = typeof index === 'string' ? spellEntry(index) : null;
    const entry = row && shaped(row);
    const kind = entry?.meta.level ? 'spells' : 'cantrips';
    const reason = !entry ? 'Un conjuro elegido ya no está en el compendio'
      : !allowance || !entry.meta.classes.includes(classIndex) ? `${entry.name} no está en la lista de tu clase`
      : entry.meta.level > allowance.maxLevel ? `${entry.name} es de un nivel que todavía no alcanzas`
      : known.some((spell) => spell.index === index) ? `Ya conoces ${entry.name}`
      : index === forgotten?.index ? `${entry.name} es el que vas a olvidar`
      : count[kind] >= allowance[kind] ? `${entry.name} supera los ${kind === 'spells' ? 'conjuros' : 'trucos'} que ganas` : null;
    if (reason) {
      invalid.push({ field: 'spells', text: reason });
      continue;
    }
    count[kind] += 1;
    learned.push(knownSpell(entry));
  }
  clean.spells = learned.map(({ index }) => index);
  for (const spell of learned) {
    known.push(spell);
    const free = allowance.mode !== 'libro' || prepared.length < allowance.prepared;
    if (spell.level > 0 && free) prepared.push(spell.index);
  }
  const pool = allowance && (allowance.cantrips || allowance.spells || allowance.canForget)
    ? wantOptions || allowance.cantrips || allowance.spells ? spellOptions(classIndex, allowance.maxLevel, spells.known ?? []) : [] : [];
  const spellsLeft = allowance ? {
    cantrips: Math.max(0, Math.min(allowance.cantrips, pool.filter(({ meta }) => !meta.level).length) - count.cantrips),
    spells: Math.max(0, Math.min(allowance.spells, pool.filter(({ meta }) => meta.level).length) - count.spells),
  } : { cantrips: 0, spells: 0 };

  const slots = {};
  levelRow?.spellSlots.forEach((total, index) => { if (total > 0) slots[index + 1] = total; });
  const improvements = { ...(wizardData.abilityImprovements ?? {}) };
  for (const [key, value] of Object.entries(increases)) improvements[key] = (improvements[key] ?? 0) + value;

  const nextWizardData = { ...wizardData, abilityImprovements: improvements };
  if (fightingStyle) nextWizardData.fightingStyles = [...styles, fightingStyle.index];

  const hp = nextHitPoints({ hpMax: character.hp_max, hpCurrent: character.hp_current }, gain);
  return {
    toLevel,
    hitDie,
    invalid,
    missing,
    clean,
    gains,
    spellsLeft,
    hp: { method: hpMethod, roll, fixed: hpFixed, rolled: hpRolled, gain, conModifier: conAfter, retro },
    forgotten,
    learned,
    fightingStyle,
    options: wantOptions ? {
      abilityPoints: improves ? room : 0,
      subclasses: picksSubclass ? branch.options : [],
      fightingStyles: styleOptions,
      spells: allowance ? { ...allowance, entries: pool } : null,
      forget: allowance?.canForget ? (spells.known ?? []).filter((spell) => Number(spell.level) > 0).map(({ index, name, level }) => ({ index, name, level })) : [],
    } : null,
    next: {
      ...character,
      level: toLevel,
      abilities: JSON.stringify(nextAbilities),
      hp_max: hp.hpMax,
      // Subir de nivel no levanta a quien está a 0 PG, vivo o muerto.
      hp_current: character.hp_max > 0 && character.hp_current <= 0 ? 0 : hp.hpCurrent,
      spells: JSON.stringify({ ...spells, known, prepared, ...(Object.keys(slots).length && { slots }) }),
      subclass: subclass ? JSON.stringify(subclass) : null,
      wizard_data: JSON.stringify(nextWizardData),
      ac: computeArmorClass({
        ...character, level: toLevel, abilities: nextAbilities, inventory: json(character.inventory, []), wizard_data: nextWizardData,
      }),
    },
  };
}
