// Corregir una subida ya confirmada (issue #74). El jugador propone, el DM ve
// qué cambiaría y decide. La subida original se conserva siempre: lo aprobado
// se apunta al lado y la ficha se rehace desde ese nivel sin sumar dos veces.
import { db } from '../db.js';
import { compareCharacters } from './levelComparison.js';
import { decisionsOf, levelupDecisions, writeLevelled } from './leveling.js';
import { planLevel } from './levelPlan.js';

const read = (id) => db.prepare('SELECT * FROM characters WHERE id = ?').get(id);
const FIELDS = ['hpMethod', 'abilityIncreases', 'subclass', 'fightingStyle', 'spells', 'forget'];

const asChoices = (current) => ({
  hpMethod: current.hpMethod,
  abilityIncreases: current.abilityIncreases,
  subclass: current.subclass,
  fightingStyle: current.fightingStyle?.index ?? null,
  spells: current.spells.map(({ index }) => index),
  forget: current.forgotten?.index ?? null,
});

// La ficha justo antes de esa subida, deshaciendo solo lo que dieron las
// subidas: lo que se haya añadido a mano se queda.
function rewind(character, steps) {
  const abilities = JSON.parse(character.abilities || '{}');
  const spells = JSON.parse(character.spells || '{}');
  const wizardData = JSON.parse(character.wizard_data || '{}');
  const improvements = { ...(wizardData.abilityImprovements ?? {}) };
  let known = [...(spells.known ?? [])];
  let hpMax = character.hp_max;
  let subclass = character.subclass;
  let styles = wizardData.fightingStyles;
  for (const { current } of [...steps].reverse()) {
    hpMax -= current.hpGained;
    for (const [key, value] of Object.entries(current.abilityIncreases)) {
      abilities[key] = (abilities[key] ?? 10) - value;
      improvements[key] = (improvements[key] ?? 0) - value;
      if (improvements[key] <= 0) delete improvements[key];
    }
    if (current.subclass) subclass = null;
    if (current.fightingStyle) styles = styles?.filter((index) => index !== current.fightingStyle.index);
    const learned = new Set(current.spells.map(({ index }) => index));
    known = known.filter(({ index }) => !learned.has(index));
    if (current.forgotten && !known.some(({ index }) => index === current.forgotten.index)) known.push(current.forgotten);
  }
  const kept = new Set(known.map(({ index }) => index));
  const before = new Set((spells.known ?? []).map(({ index }) => index));
  const prepared = (spells.prepared ?? []).filter((index) => kept.has(index));
  // Quien los aprende los tiene siempre listos: el olvidado vuelve listo.
  for (const { index, level } of known) if (!before.has(index) && Number(level) > 0) prepared.push(index);
  return {
    ...character,
    level: steps[0].row.from_level,
    hp_max: hpMax,
    abilities: JSON.stringify(abilities),
    subclass,
    spells: JSON.stringify({ ...spells, known, prepared }),
    wizard_data: JSON.stringify({ ...wizardData, abilityImprovements: improvements, ...(styles && { fightingStyles: styles }) }),
  };
}

function stepsFrom(character, levelupId) {
  const rows = db.prepare('SELECT * FROM character_levelups WHERE character_id = ? ORDER BY to_level, id').all(character.id);
  const start = rows.findIndex(({ id }) => id === levelupId);
  return start < 0 ? [] : rows.slice(start).map((row) => ({ row, ...levelupDecisions(row) }));
}

/** Rehace la ficha desde una subida con otras decisiones. No escribe nada. */
function rebuild(character, levelupId, choices) {
  const steps = stepsFrom(character, levelupId);
  if (!steps.length) return { error: 'Esa subida no está en tu historial' };
  let sheet = rewind(character, steps);
  const plans = [];
  for (const [position, { row, current }] of steps.entries()) {
    const own = asChoices(current);
    const wanted = position === 0 ? { ...own, ...choices } : own;
    if (position === 0 && wanted.hpMethod === 'tirada' && current.hpRoll == null) return { error: 'Ese nivel se subió con el valor fijo: ya no se puede tirar' };
    const plan = planLevel(sheet, wanted, { roll: wanted.hpMethod === 'tirada' ? current.hpRoll : null, keepSpells: current.spells.length });
    // Una subida anterior a los estilos de combate no lo tiene: se elige en la ficha.
    const wrong = plan.invalid[0] ?? plan.missing.find(({ field }) => field !== 'fightingStyle' || current.fightingStyle);
    if (wrong) return { error: position === 0 ? `${wrong.text}.` : `El nivel ${row.to_level} dejaría de ser válido: ${wrong.text.toLowerCase()}.` };
    plans.push({ id: row.id, effective: { ...decisionsOf(plan), hpGained: plan.hp.gain } });
    sheet = plan.next;
  }
  const difference = sheet.hp_max - character.hp_max;
  sheet.hp_current = character.hp_current <= 0 ? 0 : Math.max(1, Math.min(sheet.hp_max, character.hp_current + difference));
  return { sheet, plans, impact: compareCharacters(character, sheet) };
}

/** Lo que se podía elegir en esa subida, para pintar el formulario. */
export function correctionOptions(character, levelupId) {
  const steps = stepsFrom(character, levelupId);
  if (!steps.length) return null;
  const [{ row, current }] = steps;
  const before = rewind(character, steps);
  const plan = planLevel(before, asChoices(current), { roll: current.hpRoll, options: true, keepSpells: current.spells.length });
  return { levelupId, abilities: JSON.parse(before.abilities), toLevel: row.to_level, hitDie: plan.hitDie, hp: plan.hp, choices: plan.clean, options: plan.options, spellsLeft: plan.spellsLeft };
}

function serialize(row, character) {
  const choices = JSON.parse(row.choices);
  const pending = row.status === 'pendiente';
  // Mientras está abierta se recalcula: la ficha ha podido cambiar.
  const fresh = pending ? rebuild(character, row.levelup_id, choices) : null;
  return {
    id: row.id,
    characterId: row.character_id,
    characterName: character.name,
    levelupId: row.levelup_id,
    toLevel: row.to_level,
    reason: row.reason,
    status: row.status,
    impact: fresh ? fresh.impact ?? [] : JSON.parse(row.impact),
    problem: fresh?.error ?? null,
    createdAt: row.created_at,
    decidedAt: row.decided_at,
  };
}

const withLevel = `SELECT c.*, l.to_level FROM level_corrections c JOIN character_levelups l ON l.id = c.levelup_id`;

export function correctionsFor(character) {
  return db.prepare(`${withLevel} WHERE c.character_id = ? ORDER BY c.id DESC`).all(character.id).map((row) => serialize(row, character));
}

export function pendingCorrections(campaignId) {
  return db.prepare(`${withLevel} JOIN characters p ON p.id = c.character_id WHERE p.campaign_id = ? AND c.status = 'pendiente' ORDER BY c.id`)
    .all(campaignId).map((row) => serialize(row, read(row.character_id)));
}

/** Qué cambiaría esa corrección, sin guardarla. */
export function previewCorrection(character, { levelupId, choices }) {
  const { error, impact } = rebuild(character, levelupId, pick(choices));
  return error ? { error } : { impact };
}

const pick = (choices) => Object.fromEntries(FIELDS.filter((key) => key in (choices ?? {})).map((key) => [key, choices[key]]));

export function proposeCorrection(character, { levelupId, choices, reason }) {
  const why = typeof reason === 'string' ? reason.trim().slice(0, 200) : '';
  if (!why) return { error: 'Escribe el motivo para tu DM' };
  if (!character.campaign_id) return { error: 'Sin campaña no hay DM que la apruebe' };
  if (db.prepare("SELECT 1 FROM level_corrections WHERE character_id = ? AND status = 'pendiente'").get(character.id)) {
    return { error: 'Ya tienes una corrección esperando respuesta' };
  }
  const clean = pick(choices);
  const { error, impact } = rebuild(character, levelupId, clean);
  if (error) return { error };
  if (!impact.length && !changesDecision(character, levelupId, clean)) return { error: 'Esa corrección no cambia nada' };
  db.prepare('INSERT INTO level_corrections (character_id, levelup_id, choices, reason, impact) VALUES (?, ?, ?, ?, ?)')
    .run(character.id, levelupId, JSON.stringify(clean), why, JSON.stringify(impact));
  return { ok: true };
}

function changesDecision(character, levelupId, choices) {
  const current = asChoices(stepsFrom(character, levelupId)[0].current);
  return FIELDS.some((key) => key in choices && JSON.stringify(choices[key] ?? null) !== JSON.stringify(current[key] ?? null));
}

export function withdrawCorrection(characterId, id) {
  return db.prepare("UPDATE level_corrections SET status = 'retirada', decided_at = datetime('now') WHERE id = ? AND character_id = ? AND status = 'pendiente'")
    .run(id, characterId).changes > 0;
}

/** El DM aprueba o rechaza. Una sola vez: la segunda ya no la encuentra abierta. */
export function resolveCorrection(id, { approve, userId }) {
  return db.transaction(() => {
    const row = db.prepare("SELECT * FROM level_corrections WHERE id = ? AND status = 'pendiente'").get(id);
    if (!row) return { error: 'Esa corrección ya está resuelta' };
    const character = read(row.character_id);
    let impact = JSON.parse(row.impact);
    if (approve) {
      const result = rebuild(character, row.levelup_id, JSON.parse(row.choices));
      if (result.error) return { error: `Ya no se puede aplicar. ${result.error}` };
      writeLevelled(result.sheet);
      for (const plan of result.plans) db.prepare('UPDATE character_levelups SET effective = ? WHERE id = ?').run(JSON.stringify(plan.effective), plan.id);
      impact = result.impact;
    }
    db.prepare("UPDATE level_corrections SET status = ?, impact = ?, decided_by = ?, decided_at = datetime('now') WHERE id = ?")
      .run(approve ? 'aprobada' : 'rechazada', JSON.stringify(impact), userId, id);
    return { ok: true, character, impact };
  })();
}
