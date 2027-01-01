// Turno de entrenamiento: estado y resolución, sin servidor. Todo ocurre sobre
// una copia de la ficha y se pierde al salir. Las reglas son las del dominio
// del tablero y las de shared/turnRules.mjs; aquí solo se encadenan. `dice`
// permite fijar las tiradas en las pruebas.
import {
  attacksPerAction, castingNotation, concentrationDC, resolveConcentrationSave, slotsFor, spellDamageEntries, spellDamageParts, spellRays,
  unarmedStrike, wearsArmor,
} from '../../../../shared/turnRules.mjs';
import {
  DAMAGE_TYPE_NAMES, abilityModifier, estimateHitPoints, formatModifier, saveBonus, spellAttackBonus, spellSaveDC, spellcastingAbility,
  proficiencyBonus, skillBonus, weaponDamageModifier, ABILITIES, SKILLS,
} from '../../lib/dnd.js';
import { rollAttack, rollDamage } from '../../lib/dice.js';
import { computeArmorClass, equipItem } from '../../lib/equipment.js';
import { wearingUnproficientArmor } from '../../lib/proficiency.js';
import { knownSpell, rankSpells } from '../../lib/spellChoices.js';
import { slotLevels } from '../../lib/spellSlots.js';
import { hasChosenName } from '../../lib/wizard.js';
import { awaitingDamage, hasAttackLeft } from '../tactical-map/domain/attackFlow.js';
import { describeCharacterAttack } from '../tactical-map/domain/attackSummary.js';
import { cellKey } from '../tactical-map/domain/cells.js';
import { gridDistance, spellRangeSquares, weaponGeometry } from '../tactical-map/domain/combatGeometry.js';
import { resolveAttackEffects } from '../tactical-map/domain/combatRules.js';
import { boardSpells, canBeHealed, previewSpell, spellAvailability } from '../tactical-map/domain/hud.js';
import { buildBoardWalkable, findBoardPath, reachableWithin } from '../tactical-map/domain/pathfinding.js';
import { spellArea } from '../tactical-map/domain/spellAreas.js';
import { hasBoardLineOfSight } from '../tactical-map/domain/vision.js';
import { targetRangeState, weaponSlots } from '../tactical-map/domain/weaponSlots.js';
import { ARROW, BRIDGE, CREATURES, INSCRIPTION, START } from './scene.js';

export const HERO_ID = 'heroe';
export const defaultDice = { d20: rollAttack, damage: rollDamage };

const feet = (squares) => `${squares * 5} pies`;
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

/** Copia jugable del borrador: nada de lo que pase aquí vuelve a `char`. */
export function trainingHero(char, { classDetail = null, levelRow = null, equipped = null } = {}) {
  const copy = structuredClone(char);
  const inventory = equipped ? equipItem(copy.inventory ?? [], equipped, 'mano-principal') : copy.inventory ?? [];
  const level = copy.level ?? 1;
  const hero = {
    ...copy, level, inventory,
    name: hasChosenName(copy) ? copy.name : 'Tu héroe',
    skill_proficiencies: copy.skill_proficiencies ?? [],
    save_proficiencies: classDetail?.saving_throws?.map((save) => save.index) ?? copy.save_proficiencies ?? [],
    weapon_proficiencies: classDetail?.weapon_proficiencies_resolved ?? copy.weapon_proficiencies ?? [],
    armor_proficiencies: classDetail?.armor_proficiencies_resolved ?? copy.armor_proficiencies ?? [],
    spellcasting_ability: classDetail?.spellcasting?.spellcasting_ability?.index ?? null,
    spell_slots: levelRow?.spellSlots?.length ? slotsFor(copy.class_index, levelRow) : null,
    unarmed: unarmedStrike({ classIndex: copy.class_index, level, abilities: copy.abilities, armored: wearsArmor(inventory) }),
  };
  return {
    ...hero,
    ac: computeArmorClass(hero),
    hp_max: classDetail?.hit_die
      ? estimateHitPoints(classDetail.hit_die, abilityModifier(hero.abilities.con), level)
      : Math.max(1, copy.hp_max ?? 1),
  };
}

/** Principio del ensayo. Reiniciar es volver a llamar aquí. */
export function createSession(hero) {
  return {
    hero,
    turn: 1,
    tokens: [
      { id: HERO_ID, name: hero.name, kind: 'pj', ...START, hp: hero.hp_max, hpMax: hero.hp_max, ac: hero.ac },
      ...CREATURES.map((creature) => ({ ...creature })),
    ],
    slots: hero.spell_slots?.map((slot) => ({ ...slot })) ?? null,
    movement: Math.floor((hero.speed ?? 30) / 5),
    actionUsed: false,
    bonusUsed: false,
    attacksLeft: 0,
    loadingFired: false,
    concentration: null,
    inscriptionRead: false,
    pending: null, // impacto a la espera de su daño
    result: null, // { tone, title, cause, cost, effect }
  };
}

/** Otro turno: vuelven movimiento y acciones. Espacios, PG y concentración, no. */
export function nextTurn(state) {
  const fresh = createSession(state.hero);
  return {
    ...state,
    turn: state.turn + 1,
    movement: fresh.movement,
    actionUsed: false, bonusUsed: false, attacksLeft: 0, loadingFired: false, pending: null,
    result: {
      tone: 'info', title: `Turno ${state.turn + 1}`, cause: 'Empieza otro turno tuyo.', cost: 'Nada.',
      effect: 'Recuperas el movimiento y las acciones. Los espacios de conjuro gastados y la concentración siguen igual.',
    },
  };
}

export const tokenOf = (state, id) => state.tokens.find((token) => token.id === id) ?? null;
export const tokenAt = (state, { col, row }) => state.tokens.find((token) => token.col === col && token.row === row && token.hp > 0)
  ?? state.tokens.find((token) => token.col === col && token.row === row) ?? null;
const heroOf = (state) => tokenOf(state, HERO_ID);
const updateToken = (state, id, fields) => ({
  ...state, tokens: state.tokens.map((token) => (token.id === id ? { ...token, ...fields } : token)),
});

/** El mapa como lo espera el dominio del tablero. */
export function boardOf(state) {
  return {
    ...BRIDGE,
    tokens: state.tokens.map((token) => ({
      ...token, visible: true, characterId: token.kind === 'pj' ? HERO_ID : null,
      position: { x: token.col + 0.5, z: token.row + 0.5 },
    })),
  };
}

const downed = (state) => (heroOf(state).hp <= 0 ? 'Has caído a 0 PG. Reinicia el ensayo.' : null);

// --- Movimiento ---------------------------------------------------------

// Un enemigo en pie corta el paso. Un aliado se atraviesa, sin quedarse en su casilla.
function walkableFor(state) {
  const walkable = buildBoardWalkable(BRIDGE);
  for (const token of state.tokens) if (token.kind === 'enemigo' && token.hp > 0) walkable.delete(cellKey(token.col, token.row));
  return walkable;
}

const occupied = (state, cell) => state.tokens.some((token) => token.hp > 0 && token.col === cell.col && token.row === cell.row);

export function reachableCells(state) {
  if (downed(state)) return [];
  return reachableWithin(walkableFor(state), heroOf(state), state.movement).filter((cell) => !occupied(state, cell));
}

export function previewMove(state, cell) {
  const blocked = downed(state);
  if (blocked) return { ok: false, error: blocked };
  if (occupied(state, cell)) return { ok: false, error: 'Esa casilla está ocupada.' };
  const route = findBoardPath(walkableFor(state), heroOf(state), cell);
  if (!route) return { ok: false, error: 'No hay paso hasta ahí.' };
  if (route.cost > state.movement) {
    return { ok: false, error: `Cuesta ${feet(route.cost)} y te quedan ${feet(state.movement)}.`, ...route };
  }
  return { ok: true, ...route };
}

export function move(state, cell) {
  const route = previewMove(state, cell);
  if (!route.ok) return state;
  const left = state.movement - route.cost;
  const slow = route.cost > route.path.length;
  return {
    ...updateToken(state, HERO_ID, { col: cell.col, row: cell.row }),
    movement: left,
    result: {
      tone: 'info',
      title: 'Te mueves',
      cause: `${plural(route.path.length, 'casilla', 'casillas')} de 5 pies${slow ? ', con terreno que cuesta el doble' : ''}.`,
      cost: `${feet(route.cost)} de movimiento.`,
      effect: `Te quedan ${feet(left)}. Moverte no gasta la acción.`,
    },
  };
}

// --- Ataque con armas -----------------------------------------------------

/** Con qué puede atacar ahora: lo empuñado, lo arrojadizo lanzado y el golpe desarmado. */
export function attackOptions(hero) {
  return weaponSlots(hero).flatMap((slot) => {
    const item = slot.unarmed ? slot : hero.inventory.find((entry) => entry.id === slot.id);
    const option = { id: slot.id, name: slot.name, row: item, geometry: slot.geometry, thrown: false };
    return slot.thrown && !slot.geometry.ranged
      ? [option, { ...option, id: `${slot.id}:lanzar`, name: `${slot.name} (lanzar)`, thrown: true, geometry: weaponGeometry(slot.weapon, { thrown: true }) }]
      : [option];
  });
}

/** Armas de la mochila con las que repetir el ensayo. */
export function spareWeapons(char, hero) {
  const wielded = new Set(hero.inventory.filter((item) => item.slot === 'mano-principal').map((item) => item.id));
  return (char.inventory ?? []).filter((item) => item.weapon && !wielded.has(item.id));
}

const isLoading = (option) => Boolean(option.row.weapon?.properties?.includes('loading'));

export function attackBlock(state, option) {
  if (downed(state)) return downed(state);
  if (state.pending) return 'Tira antes el daño del último impacto.';
  if (!hasAttackLeft({ combatActive: true, combatant: state })) return 'Ya has usado tu acción.';
  if (state.attacksLeft > 0 && state.loadingFired && isLoading(option)) return 'Esa arma solo dispara una vez por acción.';
  return null;
}

/** Lo que pasaría al atacar: alcance, ventaja y desglose, antes de tirar. */
export function previewAttack(state, option, targetId) {
  const hero = heroOf(state);
  const target = tokenOf(state, targetId);
  const blocked = attackBlock(state, option);
  if (!target || target.kind !== 'enemigo' || target.hp <= 0) return { ok: false, error: 'Elige a un enemigo en pie.' };
  const distance = gridDistance({ x: hero.col, y: hero.row }, { x: target.col, y: target.row });
  const range = targetRangeState(distance, option.geometry, { lineOfSight: hasBoardLineOfSight(boardOf(state), hero, target) });
  const effects = resolveAttackEffects({
    attackerConditions: wearingUnproficientArmor(state.hero) ? ['armadura-no-competente'] : [],
    distance, ranged: option.geometry.ranged, longRange: range.state === 'larga',
  });
  const summary = describeCharacterAttack(state.hero, option.row, { thrown: option.thrown, geometry: option.geometry, advantage: effects.advantage });
  return { ok: !blocked && range.canAttack, error: blocked ?? (range.canAttack ? null : `${range.label}.`), target, distance, range, effects, summary };
}

const natural = (roll) => roll.groups?.find((group) => group.sides === 20)?.results[0]?.kept;

function hitCause(roll, ac, hit) {
  const die = natural(roll);
  if (roll.crit) return `20 natural: acierta siempre y dobla los dados de daño.`;
  if (roll.fumble) return `1 natural: falla siempre, aunque el total llegue a la CA ${ac}.`;
  return `${die} en el d20 ${formatModifier(roll.modifier)} = ${roll.total}, ${hit ? 'iguala o supera' : 'no llega a'} la CA ${ac}.`;
}

const modeText = ({ advantage, advantageReasons, disadvantageReasons }) => (advantage === 'adv'
  ? ` Con ventaja: ${advantageReasons.join(', ')}.`
  : advantage === 'dis' ? ` Con desventaja: ${disadvantageReasons.join(', ')}.` : '');

const hits = (roll, ac) => roll.crit || (!roll.fumble && roll.total >= ac);

export function attack(state, option, targetId, dice = defaultDice) {
  const preview = previewAttack(state, option, targetId);
  if (!preview.ok) return state;
  const { target, effects, summary } = preview;
  const attacksLeft = (state.attacksLeft > 0 ? state.attacksLeft : attacksPerAction(state.hero.class_index, state.hero.level)) - 1;
  const roll = dice.d20(summary.hitBonus, { advantage: effects.advantage, label: `${option.name} contra ${target.name}` });
  const hit = hits(roll, target.ac);
  const canDamage = Boolean(option.row.unarmed || option.row.weapon?.damageDice);
  const pending = { type: 'attack', weaponId: option.id, option, targetId, hit, crit: hit && Boolean(roll.crit), canDamage };
  return {
    ...state,
    actionUsed: true,
    attacksLeft,
    loadingFired: state.loadingFired || isLoading(option),
    pending: awaitingDamage(pending) ? pending : null,
    result: {
      tone: hit ? 'hit' : 'miss',
      title: hit ? (roll.crit ? '¡Crítico!' : '¡Impacta!') : 'Fallo',
      cause: hitCause(roll, target.ac, hit) + modeText(effects),
      cost: state.actionUsed ? 'Uno de los ataques de tu acción.' : 'Tu acción.',
      effect: (hit ? (canDamage ? 'Ahora tira el daño, una sola vez.' : 'Esta arma no hace daño.') : 'Sin daño: un fallo no permite tirarlo.')
        + (attacksLeft > 0 ? ` Te ${attacksLeft === 1 ? 'queda' : 'quedan'} ${plural(attacksLeft, 'ataque', 'ataques')}.` : ''),
    },
  };
}

function hurt(state, id, amount) {
  const target = tokenOf(state, id);
  const hp = Math.max(0, target.hp - amount);
  return { state: updateToken(state, id, { hp }), text: hp ? `${target.name}: −${amount} PG, le quedan ${hp}.` : `${target.name}: −${amount} PG, queda fuera de combate.` };
}

/** Daño del impacto pendiente. Sin impacto, o con el daño ya tirado, no hace nada. */
export function damage(state, dice = defaultDice) {
  if (!awaitingDamage(state.pending)) return state;
  const { option, targetId, crit } = state.pending;
  const { row } = option;
  const modifier = row.unarmed ? row.modifier : weaponDamageModifier(state.hero, row.weapon, { thrown: option.thrown });
  const notation = row.unarmed ? row.die : row.weapon.damageDice;
  const roll = notation ? dice.damage(notation, { modifier, crit, label: `${option.name}: daño` }) : null;
  const total = Math.max(0, roll?.total ?? row.damageTotal ?? 0);
  const type = DAMAGE_TYPE_NAMES[row.unarmed ? 'bludgeoning' : row.weapon.damageType] ?? '';
  const { state: next, text } = hurt(state, targetId, total);
  return {
    ...next,
    pending: null,
    result: {
      tone: 'hit', title: `${total} de daño${type ? ` ${type}` : ''}`,
      cause: `${roll ? `${roll.formula} = ${total}` : `Daño fijo: 1 más tu Fuerza, ${total}`}. El impacto anterior permite tirarlo.`,
      cost: 'Nada más: va con el ataque.',
      effect: text,
    },
  };
}

// --- Conjuros ---------------------------------------------------------------

export const castableNow = (spell) => !spell.castingTime || (/action/i.test(spell.castingTime) && !/reaction/i.test(spell.castingTime));

/**
 * Conjuros que se pueden ensayar. Si a quien lanza le falta uno de área o uno
 * de concentración, se presta de la lista de su clase, marcado `practice`.
 */
export function trainingSpells(hero, entries = [], maxLevel = 0) {
  const own = boardSpells(hero).filter(castableNow);
  if (!maxLevel || !own.length) return own;
  const has = (test) => own.some((spell) => test(spell, entries.find((entry) => entry.index === spell.index)));
  const pool = rankSpells(hero.class_index, entries)
    .map((entry) => ({ entry, spell: knownSpell(entry) }))
    .filter(({ spell }) => spell.level > 0 && spell.level <= maxLevel && castableNow(spell) && !own.some((known) => known.index === spell.index))
    .filter(({ spell }) => boardSpells({ spells: { known: [spell], prepared: [spell.index] } }).length);
  const lent = [];
  const movable = ({ spell }) => Boolean(spell.area) && spellRangeSquares(spell) !== 0;
  if (!has((spell) => spell.area)) lent.push(pool.find(movable) ?? pool.find(({ spell }) => spell.area));
  if (!has((spell, entry) => entry?.meta?.concentration)) {
    const focus = pool.filter(({ entry }) => entry.meta?.concentration);
    lent.push(focus.find(movable) ?? focus[0]);
  }
  return [...own, ...new Set(lent.filter(Boolean).map(({ spell }) => spell))].map((spell) => (
    own.includes(spell) ? spell : { ...spell, practice: true }));
}

/** Selección lista para apuntar. Un conjuro centrado en ti no pide casilla. */
export function aimSpell(state, { spell, data }) {
  const area = spellArea(data);
  const centered = area && spellRangeSquares(data) === 0 && !['cone', 'line', 'cube'].includes(area.type);
  const { col, row } = heroOf(state);
  return { spell, data, area, slotLevel: slotLevels(state.slots, spell.level)[0] ?? 0, aim: centered ? { x: col, y: row } : null };
}

export function spellCost(state, selection) {
  const { cost, reason } = spellAvailability(selection.data.casting_time, {
    character: { ...state.hero, spell_slots: state.slots },
    combatant: { bonusUsed: state.bonusUsed },
    control: { act: state.actionUsed ? { reason: 'accion', message: 'Ya has usado tu acción.' } : null },
    combatActive: true,
  }, selection.spell.level);
  const bonus = cost === 'Adicional';
  const level = Number(selection.spell.level) ? selection.slotLevel : 0;
  const slot = level ? state.slots?.find((entry) => entry.level === level) : null;
  const left = slot ? slot.total - slot.used : null;
  return {
    bonus, level,
    reason: downed(state) ?? (state.pending ? 'Tira antes el daño del último impacto.' : reason),
    text: `${bonus ? 'Tu acción adicional' : 'Tu acción'} y ${level
      ? `un espacio de nivel ${level}${slot ? ` (te ${left === 1 ? 'queda' : 'quedan'} ${left})` : ''}`
      : 'ningún espacio: es un truco'}.`,
  };
}

/** Casillas, afectados y coste con la mira donde está. No gasta nada. */
export function previewCast(state, selection) {
  const cost = spellCost(state, selection);
  if (!selection.aim) return { ok: false, cells: [], affected: [], allies: [], cost, error: cost.reason };
  const map = boardOf(state);
  const { validation, cells } = previewSpell(map, heroOf(state), selection);
  const inside = new Set(cells.map(({ col, row }) => cellKey(col, row)));
  const { heals } = selection.spell;
  const affected = map.tokens.filter((token) => (selection.area
    ? inside.has(cellKey(token.col, token.row))
    : token.col === selection.aim.x && token.row === selection.aim.y))
    .filter((token) => token.hp > 0 && (heals ? canBeHealed(token) : selection.area || token.kind === 'enemigo'));
  const harmful = Boolean(spellDamageEntries(selection.data).length || selection.data.dc);
  const error = cost.reason
    ?? (validation.ok ? null : `${validation.error}.`)
    ?? (!affected.length && (heals || !selection.area) ? (heals ? 'Elige a alguien de tu grupo.' : 'Elige a un enemigo en pie.') : null);
  return { ok: !error, error, cells, affected, cost, allies: heals || !harmful ? [] : affected.filter((token) => token.kind !== 'enemigo') };
}

function rollNotation(notation, dice, options = {}) {
  const match = /^(\d+d\d+)(?:\s*([+-])\s*(\d+))?$/.exec(String(notation).trim());
  return match ? dice.damage(match[1], { ...options, modifier: match[3] ? Number(match[2] + match[3]) : 0 }) : null;
}

const sum = (rolls) => rolls.reduce((total, roll) => total + roll.total, 0);
const saveOf = (state, token, ability) => (token.id === HERO_ID ? saveBonus(state.hero, ability) : abilityModifier(token.abilities[ability]));

export function cast(state, selection, dice = defaultDice) {
  const preview = previewCast(state, selection);
  if (!preview.ok) return state;
  const { spell, data, area } = selection;
  const { hero } = state;
  const { bonus, level } = preview.cost;
  const modifier = abilityModifier(hero.abilities[spellcastingAbility(hero)]);
  const damageParts = spellDamageParts(data, hero.level, level);
  const parts = damageParts.map((part) => castingNotation(part.dice, modifier));
  const type = [...new Set(damageParts.map((part) => DAMAGE_TYPE_NAMES[part.type]).filter(Boolean))].join(' y ');
  const rollParts = (crit) => parts.map((notation) => rollNotation(notation, dice, { crit, label: spell.name })).filter(Boolean);
  const causes = [];
  const effects = [];
  let tone = 'hit';
  let next = {
    ...state,
    actionUsed: state.actionUsed || !bonus,
    bonusUsed: state.bonusUsed || bonus,
    slots: level ? state.slots?.map((slot) => (slot.level === level ? { ...slot, used: slot.used + 1 } : slot)) ?? null : state.slots,
  };
  const wound = (id, amount) => {
    const applied = hurt(next, id, amount);
    next = applied.state;
    effects.push(applied.text);
  };

  if (spell.heals) {
    tone = 'heal';
    const heal = data.heal_at_slot_level ?? {};
    const notation = castingNotation(heal[level] ?? heal[data.level] ?? Object.values(heal)[0] ?? '0', modifier);
    const roll = rollNotation(notation, dice, { label: spell.name });
    const amount = roll?.total ?? (Number(notation) || 0);
    causes.push(`${roll ? `${roll.formula} = ${amount}` : `${amount} PG fijos`}. Curar no necesita tirada para acertar.`);
    for (const token of preview.affected) {
      const hp = Math.min(token.hpMax, token.hp + amount);
      next = updateToken(next, token.id, { hp });
      effects.push(`${token.name}: +${hp - token.hp} PG, ahora ${hp} de ${token.hpMax}.`);
    }
  } else if (data.attack_type && !area) {
    const [target] = preview.affected;
    const attackBonus = spellAttackBonus(hero);
    const rays = spellRays(data, hero.level, level);
    let landed = 0;
    for (let ray = 0; ray < rays && tokenOf(next, target.id).hp > 0; ray += 1) {
      const roll = dice.d20(attackBonus, { label: `${spell.name} contra ${target.name}` });
      const hit = hits(roll, target.ac);
      causes.push(`${rays > 1 ? `Rayo ${ray + 1}: ` : ''}${hitCause(roll, target.ac, hit)}`);
      if (!hit) continue;
      landed += 1;
      if (parts.length) wound(target.id, sum(rollParts(roll.crit)));
    }
    if (!landed) { tone = 'miss'; effects.push('Sin daño: el conjuro falla.'); }
  } else {
    const ability = data.dc?.dc_type?.index ?? null;
    const dc = spellSaveDC(hero);
    const saved = new Map();
    for (const token of preview.affected) {
      if (!ability) continue;
      const roll = dice.d20(saveOf(state, token, ability), { label: `Salvación de ${token.name}` });
      saved.set(token.id, roll.total >= dc);
      causes.push(`${token.name} saca ${roll.total} en ${ABILITIES.find(({ key }) => key === ability)?.name} contra CD ${dc}: ${roll.total >= dc ? 'se salva' : 'falla'}.`);
    }
    if (!ability) causes.push('No pide tirada de ataque ni salvación.');
    const rolls = preview.affected.length ? rollParts(false) : [];
    const total = sum(rolls);
    if (rolls.length) causes.push(`Daño${type ? ` ${type}` : ''}: ${rolls.map((roll) => roll.formula).join(' + ')} = ${total}.`);
    for (const token of preview.affected) {
      const safe = saved.get(token.id);
      if (!rolls.length) effects.push(safe ? `${token.name} lo evita.` : `${token.name} queda dentro.`);
      else if (!safe) wound(token.id, total);
      else if (data.dc?.dc_success === 'half') wound(token.id, Math.floor(total / 2));
      else effects.push(`${token.name} lo evita.`);
    }
    if (!preview.affected.length) { tone = 'info'; effects.push('No alcanza a nadie.'); }
    if (!parts.length) { tone = 'info'; effects.push('Aquí no se simula su efecto especial: en la mesa lo aplica el DM.'); }
  }

  const slot = level ? next.slots?.find((entry) => entry.level === level) : null;
  const cost = `${bonus ? 'Tu acción adicional' : 'Tu acción'}${level ? ` y un espacio de nivel ${level}` : ''}.${slot ? ` Te ${slot.total - slot.used === 1 ? 'queda' : 'quedan'} ${slot.total - slot.used} de ${slot.total}.` : ''}`;
  if (heroOf(next).hp <= 0) next.concentration = null;
  else if (data.concentration) {
    const previous = state.concentration?.name;
    next.concentration = { name: spell.name, cells: preview.cells };
    effects.push(`${previous ? `Se acaba ${previous}. ` : ''}Te concentras en ${spell.name}: seguirá activo mientras no pierdas la concentración.`);
  }
  return {
    ...next,
    result: { tone, title: spell.name, cause: causes.join(' '), cost, effect: effects.join(' ') },
  };
}

// --- Exploración --------------------------------------------------------------

const INVESTIGATION = SKILLS.find(({ index }) => index === 'investigation');

/** La prueba de Inteligencia (Investigación) antes de tirarla: bono, de dónde sale y qué la impide. */
export function previewInvestigation(state) {
  const { hero } = state;
  const { col, row } = heroOf(state);
  const ability = abilityModifier(hero.abilities.int);
  const proficient = hero.skill_proficiencies.includes('investigation');
  const error = downed(state)
    ?? (state.inscriptionRead ? 'Ya has leído la inscripción.' : null)
    ?? (state.pending ? 'Tira antes el daño del último impacto.' : null)
    ?? (gridDistance({ x: col, y: row }, { x: INSCRIPTION.col, y: INSCRIPTION.row }) > 1 ? 'Ponte junto a la piedra para leerla.' : null)
    ?? (state.actionUsed ? 'Ya has usado tu acción.' : null);
  return {
    ok: !error, error, bonus: skillBonus(hero, INVESTIGATION),
    breakdown: `Inteligencia ${formatModifier(ability)}${proficient ? `, competencia ${formatModifier(proficiencyBonus(hero.level))}` : ', sin competencia'}`,
  };
}

export function investigate(state, dice = defaultDice) {
  const { ok, bonus, breakdown } = previewInvestigation(state);
  if (!ok) return state;
  const roll = dice.d20(bonus, { label: 'Investigación' });
  const found = roll.total >= INSCRIPTION.dc;
  return {
    ...state,
    actionUsed: true,
    inscriptionRead: found,
    result: {
      tone: found ? 'heal' : 'miss',
      title: found ? 'Descifras la inscripción' : 'No la descifras',
      cause: `${natural(roll)} en el d20 ${formatModifier(bonus)} = ${roll.total}, ${found ? 'alcanza' : 'no llega a'} la CD ${INSCRIPTION.dc}. ${breakdown}.`,
      cost: 'Tu acción. Fuera de combate solo te costaría tiempo.',
      effect: found ? INSCRIPTION.text : 'Las letras están gastadas. Puedes intentarlo otra vez en tu próximo turno.',
    },
  };
}

// --- Concentración ------------------------------------------------------------

/** Una flecha te alcanza: salvación de Constitución para no perder el conjuro. */
export function takeHit(state, dice = defaultDice) {
  if (!state.concentration || downed(state)) return state;
  const { name } = state.concentration;
  const total = Math.max(0, dice.damage(ARROW.dice, { modifier: ARROW.modifier, label: 'Flecha' }).total);
  const { state: next, text } = hurt(state, HERO_ID, total);
  if (heroOf(next).hp <= 0) {
    return { ...next, concentration: null, result: { tone: 'miss', title: 'Caes', cause: `Una flecha te hace ${total} de daño.`, cost: 'Nada de tu turno.', effect: `A 0 PG pierdes la concentración en ${name}.` } };
  }
  const dc = concentrationDC(total);
  const roll = dice.d20(saveBonus(state.hero, 'con'), { label: 'Concentración' });
  const { held } = resolveConcentrationSave({ total: roll.total, natural: natural(roll), dc });
  return {
    ...next,
    concentration: held ? state.concentration : null,
    result: {
      tone: held ? 'heal' : 'miss',
      title: held ? 'Mantienes la concentración' : 'Pierdes la concentración',
      cause: `Una flecha te hace ${total} de daño. Salvación de Constitución: ${roll.total} contra CD ${dc} (10, o la mitad del daño si es más).`,
      cost: 'Nada de tu turno: se tira al recibir daño.',
      effect: `${text} ${held ? `${name} sigue activo.` : `${name} termina y el espacio no vuelve.`}`,
    },
  };
}

export function dropConcentration(state) {
  if (!state.concentration) return state;
  const { name } = state.concentration;
  return { ...state, concentration: null, result: { tone: 'info', title: `Sueltas ${name}`, cause: 'Puedes dejar de concentrarte cuando quieras.', cost: 'Nada.', effect: 'El conjuro termina. El espacio gastado no vuelve.' } };
}
