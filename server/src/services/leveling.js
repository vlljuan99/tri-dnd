// Subida de nivel por milestone (Fase D de la rebanada vertical).
//
// El nivel de un PJ no es un campo que escriba nadie a mano: la campaña
// concede hasta qué nivel puede subir el grupo y el jugador completa la
// subida desde su ficha. Aquí viven el borrador (decisiones a medias, sin
// efecto en la ficha), el dado de PG y la confirmación, que entra entera o no
// entra. Qué cambia en cada nivel lo calcula `levelPlan.js`.
//
// Las fichas del DM (jefes, enemigos, PNJ: `kind = 'boss'`) no pasan por aquí
// y conservan su nivel editable a mano, igual que su CA.
import crypto from 'node:crypto';
import { db } from '../db.js';
import { compareCharacters } from './levelComparison.js';
import { planLevel } from './levelPlan.js';
import { MAX_LEVEL } from '../rules/leveling.js';

export { hitDieForClass } from './levelPlan.js';

const read = (id) => db.prepare('SELECT * FROM characters WHERE id = ?').get(id);

/** Nivel máximo al que puede subir un personaje: el que su campaña haya concedido. */
export function grantedLevelFor(character) {
  if (!character?.campaign_id) return character?.level ?? 1;
  const campaign = db.prepare('SELECT granted_level FROM campaigns WHERE id = ?').get(character.campaign_id);
  return campaign?.granted_level ?? character.level ?? 1;
}

/** Por qué no puede subir ahora mismo, o null si le toca. */
export function levelBlock(character) {
  if (character.kind !== 'pj') return 'Las fichas del DM llevan el nivel a mano, no por milestone';
  if (character.status !== 'complete') return 'Termina de crear el personaje antes de subirlo';
  if (character.level >= MAX_LEVEL) return 'Ya estás al nivel máximo';
  if (!character.campaign_id) return 'Este personaje no está en ninguna campaña: nadie puede concederle el nivel';
  if (character.level >= grantedLevelFor(character)) return 'Tu DM todavía no ha concedido ese nivel';
  return null;
}

export const canLevelUp = (character) => Boolean(character) && levelBlock(character) === null;

const milestoneReason = (campaignId, level) =>
  db.prepare('SELECT reason FROM level_milestones WHERE campaign_id = ? AND level = ?').get(campaignId, level)?.reason || null;

const rollFor = (character) =>
  db.prepare('SELECT roll FROM level_hp_rolls WHERE character_id = ? AND to_level = ?').get(character.id, character.level + 1)?.roll ?? null;

// Borrador del nivel que toca. Uno de otro nivel o de otra clase ya no sirve:
// se aparta y se cuenta, sin tocar la ficha.
function draftFor(character) {
  const row = db.prepare('SELECT * FROM level_drafts WHERE character_id = ?').get(character.id);
  if (!row) return { choices: {}, notes: [] };
  if (row.class_index !== character.class_index) return { choices: {}, notes: ['Has cambiado de clase: hay que volver a elegir.'] };
  if (row.to_level !== character.level + 1) return { choices: {}, notes: [] };
  return { choices: JSON.parse(row.choices), notes: [], savedAt: row.updated_at };
}

// Una vez tirado, el dado manda: no se vuelve al valor fijo.
const withRoll = (choices, roll) => (roll == null ? choices : { ...choices, hpMethod: 'tirada' });

/** Resumen corto que acompaña a la ficha. Null si no le toca subir. */
export function levelUpPreview(character) {
  if (!canLevelUp(character)) return null;
  const { choices, savedAt } = draftFor(character);
  const plan = planLevel(character, {});
  return {
    fromLevel: character.level,
    toLevel: plan.toLevel,
    hitDie: plan.hitDie,
    conModifier: plan.hp.conModifier,
    hpFixed: plan.hp.fixed,
    progression: plan.gains,
    draft: Boolean(savedAt && Object.keys(choices).length),
    reason: milestoneReason(character.campaign_id, plan.toLevel),
  };
}

// Los rasgos de la clase y los de la subclase elegida, no los de las demás.
function newFeatures({ gains, next }) {
  const own = JSON.parse(next.subclass || 'null')?.index;
  return [...(gains?.features ?? []), ...(gains?.subclassFeatures ?? []).filter(({ subclass }) => subclass === own)];
}

/** Todo lo que necesita el asistente: opciones legales, borrador y antes/después. */
export function levelUpState(character) {
  const roll = rollFor(character);
  const { choices, notes, savedAt } = draftFor(character);
  const plan = planLevel(character, withRoll(choices, roll), { roll, options: true });
  return {
    fromLevel: character.level,
    toLevel: plan.toLevel,
    grantedLevel: grantedLevelFor(character),
    reason: milestoneReason(character.campaign_id, plan.toLevel),
    hitDie: plan.hitDie,
    hp: plan.hp,
    choices: plan.clean,
    options: plan.options,
    spellsLeft: plan.spellsLeft,
    features: newFeatures(plan),
    changes: compareCharacters(character, plan.next),
    missing: plan.missing,
    // Lo que el borrador guardaba y ya no vale, con su porqué.
    discarded: [...notes, ...plan.invalid.map(({ text }) => text)],
    savedAt: savedAt ?? null,
  };
}

const FIELDS = ['hpMethod', 'abilityIncreases', 'subclass', 'fightingStyle', 'spells', 'forget'];

/** Guarda decisiones a medias. La ficha no cambia. */
export function saveLevelDraft(characterId, patch) {
  return db.transaction(() => {
    const character = read(characterId);
    const blocked = levelBlock(character);
    if (blocked) return { error: blocked };
    if (patch?.toLevel !== character.level + 1) return { error: 'Ese nivel ya está completado', stale: true };
    const roll = rollFor(character);
    const given = Object.fromEntries(FIELDS.filter((key) => key in patch).map((key) => [key, patch[key]]));
    if (roll != null && given.hpMethod === 'fijo') return { error: `Ya has tirado: te quedas con el ${roll}` };
    const before = draftFor(character).choices;
    const known = planLevel(character, withRoll(before, roll), { roll, options: true });
    const merged = { ...known.clean, ...given };
    const plan = planLevel(character, withRoll(merged, roll), { roll, options: true });
    // Lo que acaba de mandar tiene que ser legal; lo viejo que ya no lo sea se retira solo.
    const wrong = plan.invalid.find(({ field }) => field in given);
    if (wrong) return { error: wrong.text };
    db.prepare(`INSERT INTO level_drafts (character_id, to_level, class_index, choices) VALUES (?, ?, ?, ?)
      ON CONFLICT(character_id) DO UPDATE SET to_level = excluded.to_level, class_index = excluded.class_index,
        choices = excluded.choices, updated_at = datetime('now')`)
      .run(character.id, plan.toLevel, character.class_index, JSON.stringify(plan.clean));
    return { state: levelUpState(character) };
  })();
}

/** Tira el dado de golpe de ese nivel. Pedirlo otra vez devuelve el mismo. */
export function rollLevelHitPoints(characterId, toLevel) {
  return db.transaction(() => {
    const character = read(characterId);
    const blocked = levelBlock(character);
    if (blocked) return { error: blocked };
    if (toLevel !== character.level + 1) return { error: 'Ese nivel ya está completado', stale: true };
    const { hitDie } = planLevel(character, {});
    db.prepare('INSERT OR IGNORE INTO level_hp_rolls (character_id, to_level, die, roll) VALUES (?, ?, ?, ?)')
      .run(character.id, toLevel, hitDie, crypto.randomInt(1, hitDie + 1));
    return { state: levelUpState(character) };
  })();
}

export const LEVEL_FIELDS = ['level', 'hp_max', 'hp_current', 'abilities', 'spells', 'subclass', 'wizard_data', 'ac'];

/** Escribe en la ficha el resultado de un plan. */
export function writeLevelled(next) {
  db.prepare(`UPDATE characters SET ${LEVEL_FIELDS.map((key) => `${key} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`)
    .run(...LEVEL_FIELDS.map((key) => next[key]), next.id);
}

/** Lo que el histórico guarda de un plan. */
export function decisionsOf({ clean, hp, learned, forgotten, fightingStyle }) {
  return {
    hpMethod: hp.method,
    hpRoll: hp.method === 'tirada' ? hp.roll : null,
    abilityIncreases: clean.abilityIncreases,
    subclass: clean.subclass,
    fightingStyle: fightingStyle && { index: fightingStyle.index, name: fightingStyle.name },
    spells: learned.map(({ index, name }) => ({ index, name })),
    forgotten,
  };
}

/**
 * Confirma el nivel que toca con lo que guarda el borrador. Transaccional:
 * nivel, PG, características, subclase, conjuros e histórico entran juntos.
 * `toLevel` dice cuál se está confirmando: si dos pantallas confirman a la
 * vez, la segunda llega tarde y no vuelve a sumar.
 */
export function levelUpCharacter(characterId, { toLevel } = {}) {
  return db.transaction(() => {
    const character = read(characterId);
    if (!character) return { ok: false, error: 'Personaje no encontrado' };
    if (Number.isInteger(toLevel) && character.kind === 'pj' && toLevel <= character.level) {
      return { ok: false, stale: true, error: `El nivel ${toLevel} ya está completado` };
    }
    const blocked = levelBlock(character);
    if (blocked) return { ok: false, error: blocked };
    if (!Number.isInteger(toLevel)) return { ok: false, error: 'Indica qué nivel confirmas' };
    if (toLevel !== character.level + 1) return { ok: false, error: `Primero completa el nivel ${character.level + 1}` };

    const roll = rollFor(character);
    const plan = planLevel(character, withRoll(draftFor(character).choices, roll), { roll });
    if (plan.invalid.length) return { ok: false, error: `${plan.invalid[0].text}. Revisa tu elección.` };
    if (plan.missing.length) return { ok: false, error: `${plan.missing[0].text}.` };

    const changes = compareCharacters(character, plan.next);
    writeLevelled(plan.next);
    const decisions = decisionsOf(plan);
    db.prepare(
      `INSERT INTO character_levelups (character_id, from_level, to_level, hp_gained, hp_method, hp_roll, ability_increases, decisions, changes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(character.id, character.level, toLevel, plan.hp.gain, decisions.hpMethod, decisions.hpRoll,
      JSON.stringify(decisions.abilityIncreases), JSON.stringify(decisions), JSON.stringify(changes));
    db.prepare('DELETE FROM level_drafts WHERE character_id = ?').run(character.id);

    return {
      ok: true,
      error: null,
      gained: {
        fromLevel: character.level,
        toLevel,
        hpGained: plan.hp.gain,
        hpMax: plan.next.hp_max,
        ...decisions,
        features: newFeatures(plan),
        changes,
      },
    };
  })();
}

/** Una subida tal y como está vigente: la original o la de su última corrección. */
export function levelupDecisions(row) {
  const original = {
    hpMethod: row.hp_method,
    hpRoll: row.hp_roll,
    abilityIncreases: JSON.parse(row.ability_increases || '{}'),
    subclass: null,
    fightingStyle: null,
    spells: [],
    forgotten: null,
    ...JSON.parse(row.decisions || '{}'),
    hpGained: row.hp_gained,
  };
  return { original, current: row.effective ? JSON.parse(row.effective) : original };
}

/** Histórico de subidas de un personaje, de la más reciente a la más antigua. */
export function levelHistory(characterId) {
  return db
    .prepare(`SELECT l.*, m.reason FROM character_levelups l JOIN characters c ON c.id = l.character_id
      LEFT JOIN level_milestones m ON m.campaign_id = c.campaign_id AND m.level = l.to_level
      WHERE l.character_id = ? ORDER BY l.to_level DESC, l.id DESC`)
    .all(characterId)
    .map((row) => {
      const { original, current } = levelupDecisions(row);
      return {
        id: row.id,
        fromLevel: row.from_level,
        toLevel: row.to_level,
        reason: row.reason || null,
        ...current,
        original: row.effective ? original : null,
        changes: JSON.parse(row.changes || '[]'),
        at: row.created_at,
      };
    });
}

/**
 * El DM concede un nivel al grupo. No toca ninguna ficha: solo sube el techo
 * de la campaña, y cada jugador completa su subida cuando quiera.
 */
export function grantCampaignLevel(campaignId, level, reason = '') {
  const campaign = db.prepare('SELECT granted_level FROM campaigns WHERE id = ?').get(campaignId);
  if (!campaign) return { ok: false, error: 'Campaña no encontrada' };
  const next = level ?? campaign.granted_level + 1;
  if (!Number.isInteger(next) || next < 1 || next > MAX_LEVEL) {
    return { ok: false, error: `El nivel debe estar entre 1 y ${MAX_LEVEL}` };
  }
  if (next < campaign.granted_level) {
    return { ok: false, error: 'Un nivel concedido no se retira: el grupo ya lo tiene' };
  }
  db.transaction(() => {
    db.prepare('UPDATE campaigns SET granted_level = ? WHERE id = ?').run(next, campaignId);
    for (let each = campaign.granted_level + 1; each <= next; each += 1) {
      db.prepare('INSERT OR REPLACE INTO level_milestones (campaign_id, level, reason) VALUES (?, ?, ?)').run(campaignId, each, reason);
    }
  })();
  return { ok: true, error: null, grantedLevel: next, previousLevel: campaign.granted_level };
}

/** Cómo va el grupo: nivel y si le queda subir, nunca lo que está decidiendo. */
export function levelProgress(campaignId) {
  const { granted_level: grantedLevel } = db.prepare('SELECT granted_level FROM campaigns WHERE id = ?').get(campaignId);
  return {
    grantedLevel,
    milestones: db.prepare('SELECT level, reason, created_at AS at FROM level_milestones WHERE campaign_id = ? ORDER BY level DESC').all(campaignId),
    members: db.prepare("SELECT id, name, level FROM characters WHERE campaign_id = ? AND kind = 'pj' AND status = 'complete' ORDER BY name").all(campaignId)
      .map((row) => ({ ...row, pending: Math.max(0, Math.min(MAX_LEVEL, grantedLevel) - row.level) })),
  };
}
