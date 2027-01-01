import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  HERO_ID, aimSpell, attack, attackBlock, attackOptions, cast, createSession, damage, move, nextTurn, previewAttack, previewCast,
  previewInvestigation, investigate, previewMove, reachableCells, spareWeapons, takeHit, tokenOf, trainingHero, trainingSpells,
} from '../session.js';

const weapon = (id, fields) => ({
  id, srdIndex: id, name: id, qty: 1, slot: null, armor: null,
  weapon: { damageDice: '1d8', damageType: 'slashing', properties: [], weaponCategory: 'Martial', weaponRange: 'Melee', ...fields },
});
const base = {
  id: 7, name: 'Alda', level: 1, class_index: 'fighter', speed: 30, status: 'draft', hp_max: 1,
  abilities: { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 10 },
  save_proficiencies: ['str', 'con'], skill_proficiencies: [], weapon_proficiencies: ['simple-weapons', 'martial-weapons'],
  armor_proficiencies: ['all-armor', 'shield'], spells: { known: [], prepared: [] },
  inventory: [
    { ...weapon('espada'), slot: 'mano-principal' },
    { id: 'escudo', name: 'Escudo', qty: 1, slot: 'escudo', weapon: null, armor: { category: 'Shield', base: 2 } },
    weapon('jabalina', { damageDice: '1d6', damageType: 'piercing', weaponCategory: 'Simple', properties: ['thrown'], throwRange: { normal: 30, long: 120 } }),
    weapon('arco', { damageDice: '1d8', weaponRange: 'Ranged', properties: ['two-handed'], range: { normal: 80, long: 320 } }),
  ],
};
const fighterDetail = { hit_die: 10, saving_throws: [{ index: 'str' }, { index: 'con' }] };

const die = (kept, bonus = 0) => ({
  total: kept + bonus, modifier: bonus, crit: kept === 20, fumble: kept === 1, groups: [{ sides: 20, results: [{ rolls: [kept], kept }] }],
});
/** Dados trucados: los d20 salen en orden y todo daño suma `hurt` antes del modificador. */
function rigged(d20s, hurt = 3) {
  const queue = [...d20s];
  const log = [];
  return {
    log,
    d20: (bonus, options) => { log.push(['d20', bonus, options.advantage]); return die(queue.shift(), bonus); },
    damage: (dice, options) => { log.push(['daño', dice, options.modifier, options.crit]); return { total: hurt + options.modifier, formula: dice, groups: [] }; },
  };
}
const session = (char = base, context = { classDetail: fighterDetail }) => createSession(trainingHero(char, context));

test('el estilo Defensa también cuenta en el turno, y solo con armadura (#63)', () => {
  const styled = { ...base, wizard_data: { fightingStyles: ['fighter-fighting-style-defense'] } };
  const mail = { id: 'malla', name: 'Cota de malla', qty: 1, slot: 'armadura', weapon: null, armor: { category: 'Heavy', base: 16, dexBonus: false } };
  const ac = (char) => tokenOf(session(char), HERO_ID).ac;
  assert.equal(ac({ ...base, inventory: [...base.inventory, mail] }), 18);
  assert.equal(ac({ ...styled, inventory: [...base.inventory, mail] }), 19);
  assert.equal(ac(styled), ac(base));
});
const option = (state, id) => attackOptions(state.hero).find((entry) => entry.id === id);
const beside = { col: 3, row: 4 };

test('la copia calcula PG y CA y no toca el borrador en diez reinicios', () => {
  const before = JSON.stringify(base);
  for (let run = 0; run < 10; run += 1) {
    let state = session();
    assert.deepEqual([tokenOf(state, HERO_ID).hp, state.hero.ac, state.movement], [12, 14, 6]);
    state = move(state, beside);
    state = damage(attack(state, option(state, 'espada'), 'trasgo', rigged([15])), rigged([]));
    assert.equal(tokenOf(state, 'trasgo').hp, 1);
    state.hero.inventory[0].name = 'cambiado';
  }
  assert.equal(JSON.stringify(base), before);
  assert.equal(tokenOf(session(), 'trasgo').hp, 7);
});

test('moverse cobra el terreno, no atraviesa enemigos y respeta lo que queda', () => {
  const state = session();
  assert.equal(previewMove(state, beside).cost, 4);
  assert.equal(previewMove(state, { col: 4, row: 5 }).cost, 4); // tres pasos, el último de tablas rotas
  assert.match(previewMove(state, { col: 3, row: 3 }).error, /ocupada/);
  assert.match(previewMove(state, { col: 0, row: 0 }).error, /te quedan 30 pies/);
  assert.ok(!reachableCells(state).some(({ col, row }) => (col === 3 && row === 3) || (col === 4 && row === 4)));
  const moved = move(state, beside);
  assert.deepEqual([moved.movement, moved.actionUsed], [2, false]);
  assert.match(moved.result.cost, /20 pies/);
  assert.equal(move(moved, { col: 0, row: 9 }), moved);
});

test('un fallo gasta la acción y no habilita el daño', () => {
  let state = move(session(), beside);
  state = attack(state, option(state, 'espada'), 'trasgo', rigged([5]));
  assert.equal(state.result.title, 'Fallo');
  assert.match(state.result.cause, /5 en el d20 \+5 = 10, no llega a la CA 15/);
  assert.match(state.result.cost, /acción/);
  assert.match(state.result.effect, /Sin daño/);
  assert.equal(state.pending, null);
  assert.equal(damage(state, rigged([])), state);
  assert.equal(tokenOf(state, 'trasgo').hp, 7);
  assert.match(attackBlock(state, option(state, 'espada')), /acción/);
  // Un 1 natural falla aunque el total llegue
  const sharp = { ...base, abilities: { ...base.abilities, str: 40 } };
  const fumble = move(session(sharp), beside);
  assert.equal(attack(fumble, option(fumble, 'espada'), 'trasgo', rigged([1])).pending, null);
});

test('un acierto permite un único daño, y el crítico dobla los dados', () => {
  let state = move(session(), beside);
  state = attack(state, option(state, 'espada'), 'trasgo', rigged([10]));
  assert.equal(state.result.title, '¡Impacta!');
  assert.match(attackBlock(state, option(state, 'espada')), /daño/);
  const dice = rigged([]);
  const done = damage(state, dice);
  assert.deepEqual(dice.log, [['daño', '1d8', 3, false]]);
  assert.equal(tokenOf(done, 'trasgo').hp, 1);
  assert.equal(damage(done, dice), done);
  assert.equal(dice.log.length, 1);

  const crit = attack(move(session(), beside), option(state, 'espada'), 'trasgo', rigged([20]));
  const critDice = rigged([]);
  damage(crit, critDice);
  assert.equal(critDice.log[0][3], true);
});

test('el alcance manda: lejos no hay ataque y a larga distancia hay desventaja', () => {
  const state = session();
  assert.match(previewAttack(state, option(state, 'espada'), 'trasgo').error, /Demasiado lejos/);
  assert.equal(attack(state, option(state, 'espada'), 'trasgo', rigged([20])), state);
  assert.equal(previewAttack(state, option(state, 'espada'), 'guardia').ok, false);
  const thrower = createSession(trainingHero(base, { classDetail: fighterDetail, equipped: 'jabalina' }));
  const thrown = option(thrower, 'jabalina:lanzar');
  assert.equal(previewAttack(thrower, thrown, 'trasgo').effects.advantage, 'none');
  assert.equal(previewAttack(thrower, thrown, 'arquero').effects.advantage, 'dis');
});

test('se repite con otra arma sin cambiar el equipo real', () => {
  const first = session();
  assert.deepEqual(spareWeapons(base, first.hero).map(({ id }) => id), ['jabalina', 'arco']);
  const bow = createSession(trainingHero(base, { classDetail: fighterDetail, equipped: 'arco' }));
  // A dos manos: suelta el escudo y la CA baja
  assert.equal(bow.hero.ac, 12);
  assert.deepEqual(attackOptions(bow.hero).map(({ id }) => id), ['arco', 'desarmado']);
  const done = damage(attack(bow, option(bow, 'arco'), 'arquero', rigged([12])), rigged([]));
  assert.equal(tokenOf(done, 'arquero').hp, 2);
  assert.equal(base.inventory[0].slot, 'mano-principal');
  assert.deepEqual(spareWeapons(base, bow.hero).map(({ id }) => id), ['espada', 'jabalina']);
});

test('Ataque adicional reparte la acción y otro turno la devuelve', () => {
  let state = move(session({ ...base, level: 5 }), beside);
  const sword = option(state, 'espada');
  state = attack(state, sword, 'trasgo', rigged([2]));
  assert.equal(state.attacksLeft, 1);
  state = attack(state, sword, 'trasgo', rigged([2]));
  assert.match(attackBlock(state, sword), /Ya has usado/);
  state = nextTurn(state);
  assert.deepEqual([state.turn, state.movement, attackBlock(state, sword)], [2, 6, null]);
});

test('sin armas ni magia queda el golpe desarmado, también con dado de monje', () => {
  const monk = session({ ...base, class_index: 'monk', inventory: [] }, {});
  const [fist] = attackOptions(monk.hero);
  assert.equal(fist.row.die, '1d4');
  let state = move(monk, beside);
  state = damage(attack(state, fist, 'trasgo', rigged([15])), rigged([]));
  assert.equal(tokenOf(state, 'trasgo').hp, 1);
  const rogue = move(session({ ...base, class_index: 'rogue', inventory: [] }, {}), beside);
  const punch = damage(attack(rogue, attackOptions(rogue.hero)[0], 'trasgo', rigged([15])), rigged([]));
  assert.equal(tokenOf(punch, 'trasgo').hp, 3); // 1 + FUE, sin dado
});

// --- Mago ---

const known = (index, fields) => ({ index, name: index, level: 1, castingTime: '1 action', range: '120 feet', ...fields });
const SPELLS = {
  bola: { spell: known('bola', { hasDamage: true, area: { type: 'sphere', size: 20 } }), data: {
    index: 'bola', level: 1, range: '120 feet', casting_time: '1 action', area_of_effect: { type: 'sphere', size: 20 },
    dc: { dc_type: { index: 'dex' }, dc_success: 'half' }, damage: { damage_type: { index: 'fire' }, damage_at_slot_level: { 1: '2d6', 2: '3d6' } },
  } },
  niebla: { spell: known('niebla', { area: { type: 'sphere', size: 10 } }), data: {
    index: 'niebla', level: 1, range: '120 feet', casting_time: '1 action', concentration: true, area_of_effect: { type: 'sphere', size: 10 },
  } },
  rayo: { spell: known('rayo', { level: 0, attackType: 'ranged', hasDamage: true }), data: {
    index: 'rayo', level: 0, range: '120 feet', casting_time: '1 action', attack_type: 'ranged',
    damage: { damage_type: { index: 'fire' }, damage_at_character_level: { 1: '1d10', 5: '2d10' } },
  } },
  cura: { spell: known('cura', { heals: true, range: '60 feet' }), data: {
    index: 'cura', level: 1, range: '60 feet', casting_time: '1 bonus action', heal_at_slot_level: { 1: '1d4 + MOD' },
  } },
};
const mage = {
  ...base, class_index: 'wizard', hp_max: 8, inventory: [], abilities: { ...base.abilities, int: 16 }, save_proficiencies: ['int', 'wis'],
  spells: { known: Object.values(SPELLS).map(({ spell }) => spell), prepared: ['bola', 'niebla', 'cura'] },
};
const levelRow = { spellSlots: [2, 0, 0, 0, 0, 0, 0, 0, 0] };
const mageSession = () => session(mage, { levelRow });
const aimed = (state, name, x, y) => ({ ...aimSpell(state, SPELLS[name]), aim: { x, y } });
const names = (preview) => preview.affected.map(({ id }) => id);

test('recolocar el área saca al aliado y no gasta nada hasta lanzar', () => {
  const state = mageSession();
  const close = previewCast(state, aimed(state, 'bola', 3, 2));
  assert.deepEqual(names(close), ['trasgo', 'arquero', 'guardia']);
  assert.deepEqual(close.allies.map(({ id }) => id), ['guardia']);
  assert.match(close.cost.text, /Tu acción y un espacio de nivel 1 \(te quedan 2\)/);
  const away = previewCast(state, aimed(state, 'bola', 3, 0));
  assert.deepEqual(names(away), ['trasgo', 'arquero']);
  assert.deepEqual(away.allies, []);
  assert.deepEqual([state.slots[0].used, state.actionUsed], [0, false]);

  const done = cast(state, aimed(state, 'bola', 3, 0), rigged([1, 18], 5));
  assert.deepEqual([done.slots[0].used, done.actionUsed], [1, true]);
  assert.deepEqual(['trasgo', 'arquero', 'guardia'].map((id) => tokenOf(done, id).hp), [2, 5, 6]); // mitad al salvarse
  assert.equal(cast(done, aimed(done, 'bola', 3, 0), rigged([1, 1])), done);
  assert.equal(mageSession().slots[0].used, 0);
  assert.equal(state.slots[0].used, 0);
});

test('sin espacios no se lanza y el turno siguiente no los devuelve', () => {
  let state = mageSession();
  for (let turn = 0; turn < 2; turn += 1) state = nextTurn(cast(state, aimed(state, 'niebla', 3, 0)));
  assert.match(previewCast(state, aimed(state, 'niebla', 3, 0)).error, /No te quedan espacios/);
  assert.equal(previewCast(state, aimed(state, 'rayo', 3, 3)).ok, true);
});

test('el truco de ataque falla sin daño o acierta con uno', () => {
  const state = mageSession();
  const miss = cast(state, aimed(state, 'rayo', 3, 3), rigged([2]));
  assert.deepEqual([miss.result.tone, tokenOf(miss, 'trasgo').hp, miss.slots[0].used], ['miss', 7, 0]);
  const dice = rigged([18], 4);
  assert.equal(tokenOf(cast(state, aimed(state, 'rayo', 3, 3), dice), 'trasgo').hp, 3);
  assert.equal(dice.log.filter(([kind]) => kind === 'daño').length, 1);
  assert.match(previewCast(state, aimed(state, 'rayo', 4, 4)).error, /enemigo/);
});

test('la concentración se sostiene o se pierde al recibir daño y se sustituye', () => {
  const held = cast(mageSession(), aimed(mageSession(), 'niebla', 3, 0));
  assert.equal(held.concentration.name, 'niebla');
  assert.ok(held.concentration.cells.length);
  const kept = takeHit(held, rigged([15]));
  assert.equal(kept.concentration.name, 'niebla');
  assert.match(kept.result.cause, /contra CD 10/);
  const lost = takeHit(held, rigged([3]));
  assert.equal(lost.concentration, null);
  assert.equal(lost.slots[0].used, 1);
  assert.equal(takeHit(mageSession(), rigged([])).result, null);
  assert.match(cast(nextTurn(held), aimed(held, 'niebla', 5, 0)).result.effect, /Se acaba niebla/);
});

test('curar usa la acción adicional y llega solo a los tuyos', () => {
  const state = mageSession();
  assert.match(previewCast(state, aimed(state, 'cura', 3, 3)).error, /grupo/);
  const done = cast(state, aimed(state, 'cura', 4, 4), rigged([], 1));
  assert.deepEqual([tokenOf(done, 'guardia').hp, done.bonusUsed, done.actionUsed], [10, true, false]);
});

test('a quien le falta área o concentración se le presta un conjuro de su clase', () => {
  const entry = (index, meta) => ({ index, name: index, meta: { level: 1, castingTime: '1 action', range: '60 feet', ...meta } });
  const entries = [
    entry('detectar', { concentration: true, range: 'Self', area: { type: 'sphere', size: 30 } }),
    entry('nube', { concentration: true, area: { type: 'sphere', size: 20 } }),
    entry('escudo', { castingTime: '1 reaction', area: { type: 'sphere', size: 5 } }),
    entry('alto', { level: 5, concentration: true, area: { type: 'sphere', size: 20 } }),
  ];
  const hero = trainingHero({ ...mage, spells: { known: [SPELLS.rayo.spell], prepared: [] } }, { levelRow });
  assert.deepEqual(trainingSpells(hero, entries, 1).map(({ index, practice }) => [index, Boolean(practice)]), [['rayo', false], ['nube', true]]);
  assert.deepEqual(trainingSpells(trainingHero(base), entries, 0), []);
});

test('investigar la inscripción usa las competencias de la copia, gasta la acción y explica el resultado', () => {
  const start = session();
  assert.match(previewInvestigation(start).error, /junto a la piedra/);
  assert.equal(investigate(start, rigged([20])), start);
  const near = move(start, { col: 5, row: 8 });
  assert.deepEqual([previewInvestigation(near).ok, previewInvestigation(near).bonus], [true, 0]);
  const failed = investigate(near, rigged([11]));
  assert.deepEqual([failed.actionUsed, failed.inscriptionRead, failed.result.tone], [true, false, 'miss']);
  assert.match(failed.result.cause, /11 en el d20 \+0 = 11, no llega a la CD 12.*sin competencia/);
  assert.match(failed.result.cost, /Tu acción/);
  assert.match(previewInvestigation(failed).error, /acción/);
  assert.equal(attackBlock(failed, option(failed, 'espada')), 'Ya has usado tu acción.');

  const sage = move(session({ ...base, abilities: { ...base.abilities, int: 14 }, skill_proficiencies: ['investigation'] }), { col: 5, row: 8 });
  const read = investigate(sage, rigged([8]));
  assert.equal(read.inscriptionRead, true);
  assert.match(read.result.cause, /8 en el d20 \+4 = 12, alcanza la CD 12\. Inteligencia \+2, competencia \+2/);
  assert.match(previewInvestigation(nextTurn(read)).error, /Ya has leído/);
  assert.equal(previewInvestigation(nextTurn(failed)).ok, true);
});

// --- Conjuros con la forma real del SRD: `damage` es una lista ---

const { entries } = JSON.parse(readFileSync(
  new URL('../../../../../server/src/services/__tests__/helpers/creatorSrd.json', import.meta.url), 'utf8',
));
const srdSpell = (index) => {
  const { data } = entries.find((entry) => entry.data.index === index && entry.data.casting_time);
  return { spell: known(index, { level: data.level, range: data.range, attackType: data.attack_type }), data };
};
const srdCast = (index, d20s, hurt) => {
  const state = mageSession();
  const selection = { ...aimSpell(state, srdSpell(index)), aim: { x: tokenOf(state, 'trasgo').col, y: tokenOf(state, 'trasgo').row } };
  return { state, selection, done: cast(state, selection, rigged(d20s, hurt)) };
};

test('los conjuros del SRD hacen daño aunque llegue como lista', () => {
  const missile = srdCast('magic-missile', [], 1);
  assert.ok(Array.isArray(missile.selection.data.damage));
  assert.equal(missile.done.slots[0].used, 1);
  assert.equal(tokenOf(missile.done, 'trasgo').hp, tokenOf(missile.state, 'trasgo').hp - 4); // 1 + 3 fijos
  assert.match(missile.done.result.cause, /Daño fuerza/i);
  const bolt = srdCast('fire-bolt', [15], 2);
  assert.equal(tokenOf(bolt.done, 'trasgo').hp, tokenOf(bolt.state, 'trasgo').hp - 2);
});

test('una lista de daño vacía no convierte el conjuro en dañino', () => {
  const state = mageSession();
  const { col, row } = tokenOf(state, 'guardia');
  const selection = aimed(state, 'niebla', col, row);
  const preview = previewCast(state, { ...selection, data: { ...selection.data, damage: [] } });
  assert.ok(names(preview).includes('guardia'));
  assert.deepEqual(preview.allies, []);
});
