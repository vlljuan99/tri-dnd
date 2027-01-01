import test from 'node:test';
import assert from 'node:assert/strict';
import { turnControl } from '../domain/turnControl.js';
import { turnHelp } from '../domain/turnHelp.js';
import { targetRangeState } from '../domain/weaponSlots.js';

const hero = { id: 1, kind: 'pj', characterId: 1, name: 'Brisa', speed: 30, movedSquares: 0, conditions: [], reactionAvailable: true };
const sword = { id: 'e', name: 'Espada larga', geometry: { ranged: false, reach: 1 } };

function help(combatant, extra = {}, turnId = combatant.id) {
  const control = turnControl({ combatant, combatActive: true, turnId });
  const { target, weapon } = extra;
  const range = target && weapon ? targetRangeState(target.distance, weapon.geometry, target) : null;
  return turnHelp({ combatant, control, isMyTurn: turnId === combatant.id, range, ...extra });
}
const text = (entry) => Object.values(entry).filter(Boolean).join(' ');

test('el aliado que espera sabe qué puede gastar y cuándo vuelve', () => {
  const waiting = help(hero, { slot: { label: 'Correr', cost: 'accion', reason: 'Todavía no es tu turno.' } }, 99);
  assert.equal(waiting.title, 'Todavía no es tu turno');
  assert.match(waiting.cost, /reacción/);
  assert.match(waiting.cause, /Correr se usa en tu turno/);
  assert.match(waiting.recover, /cuando te toque/);
  assert.match(help({ ...hero, reactionAvailable: false }, {}, 99).cost, /Ya has gastado tu reacción/);
});

test('un objetivo fuera de alcance dice cuánto falta y qué queda para llegar', () => {
  const goblin = { name: 'Goblin', distance: 6, height: 0, lineOfSight: true };
  const far = help({ ...hero, movedSquares: 2 }, { weapon: sword, target: goblin });
  assert.equal(far.cause, 'Está a 30 pies y llegas a 5.');
  assert.match(far.recover, /Acércate al menos 25 pies: te quedan 20/);
  assert.match(far.cost, /solo gastas la acción al atacar/);
  assert.match(help({ ...hero, movedSquares: 6 }, { weapon: sword, target: goblin }).recover, /no puedes acercarte/);
  assert.match(help(hero, { weapon: sword, target: { ...goblin, height: 6 } }).recover, /altura/);
  assert.match(help(hero, { weapon: sword, target: { ...goblin, lineOfSight: false } }).cause, /obstáculo/);
  assert.equal(help(hero, { weapon: sword, target: { ...goblin, distance: 1 } }).cause, undefined);
});

test('un recurso agotado distingue lo que vuelve por turno de lo que pide descanso', () => {
  const spent = { ...hero, actionUsed: true };
  const run = help(spent, { slot: { label: 'Correr', cost: 'accion', reason: 'Ya has usado tu acción este turno.' } });
  assert.equal(run.cost, 'Tu acción.');
  assert.equal(run.cause, 'Ya has usado tu acción este turno.');
  assert.match(run.recover, /próximo turno. Aún tienes la acción adicional y 30 pies/);
  assert.match(help({ ...spent, bonusUsed: true, movedSquares: 6 }).recover, /termina el turno/);
  // La adicional también está gastada, pero lo que falta aquí son usos
  const rage = help({ ...hero, bonusUsed: true }, { slot: { label: 'Furia', cost: 'adicional', reason: 'Ya has usado Furia. Vuelve con un descanso largo.' } });
  assert.doesNotMatch(rage.recover, /próximo turno/);
  assert.match(rage.cause, /descanso largo/);
});

test('con ataques pendientes no da la acción por perdida', () => {
  const again = help({ ...hero, actionUsed: true, attacksLeft: 1 });
  assert.equal(again.title, 'Es tu turno');
  assert.match(again.recover, /un ataque/);
});

test('inconsciente, muerto o con un estado que bloquea, explica la salida', () => {
  const dying = { ...hero, downed: true, dying: true, hpCurrent: 0 };
  assert.match(help(dying).recover, /salvación de muerte/);
  assert.doesNotMatch(help(dying, {}, 99).recover, /salvación/);
  assert.match(help({ ...dying, dying: false, dead: true }).title, /muerto/);
  assert.match(help({ ...hero, conditions: ['aturdido'] }).recover, /retrato/);
});

test('la ayuda no cambia si quien actúa está oculto en la niebla', () => {
  // Con un turno oculto el servidor manda turnId nulo
  assert.deepEqual(help(hero, {}, null), help(hero, {}, 99));
  assert.doesNotMatch(text(help(hero, {}, null)), /oculto|niebla|invisible|enemigo|criatura/i);
});
