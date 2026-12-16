import test from 'node:test';
import assert from 'node:assert/strict';
import { fallPose, lifeChange, lifeState } from '../domain/defeat.js';
import { nextTurnPreview } from '../domain/turnOrder.js';
import { buildInitiativeStrip } from '../domain/initiativeStrip.js';
import { statusChanges } from '../domain/combatFeedback.js';

const enemy = { id: 1, kind: 'enemigo', healthLabel: 'caído', conditions: ['inconsciente'] };
const dying = { id: 2, kind: 'pj', downed: true, dying: true };
const stable = { id: 3, kind: 'pj', downed: true, stable: true };
const dead = { id: 4, kind: 'pj', downed: true, dead: true };

test('la etiqueta pública del tracker basta para indicar la derrota mientras llega el mapa', () => {
  assert.equal(lifeState(enemy, { hp: 7 }), 'defeated');
  assert.equal(lifeState({ ...enemy, healthLabel: 'herido' }, { hp: 0 }), 'up');
  const [entry] = buildInitiativeStrip({ combatants: [enemy] });
  assert.equal(entry.state, 'dead');
  assert.equal(entry.hp, null);
  assert.deepEqual(entry.conditions, []);
  assert.deepEqual(statusChanges({ combatants: [{ ...enemy, healthLabel: 'ileso', conditions: [] }] },
    { combatants: [enemy] }), []);
});

test('la previsión salta los derrotados y los PJ muertos o estables pero conserva las salvaciones', () => {
  const combatants = [enemy, dying, stable, dead, { id: 5, kind: 'enemigo', hpCurrent: 2 }];
  assert.deepEqual(nextTurnPreview(combatants, 5), { next: dying, closesRound: true });
  assert.equal(nextTurnPreview(combatants, 2).next.id, 5);
  assert.equal(nextTurnPreview(combatants, 1).next.id, 2);
  assert.deepEqual(nextTurnPreview([enemy, stable, dead], 1), { next: null, closesRound: false });
});

test('cero PG no implica la muerte del PJ y volver a cargar no repite los efectos', () => {
  assert.equal(lifeState(null, { type: 'player', hp: 0 }), 'down');
  assert.deepEqual([dying, stable, dead].map((actor) => lifeState(actor)), ['dying', 'stable', 'dead']);
  assert.equal(lifeChange(null, 'defeated'), null);
  assert.equal(lifeChange('dead', 'dead'), null);
  assert.equal(lifeChange('dying', 'stable').text, 'Estable');
  assert.equal(lifeChange('stable', 'up').text, 'En pie');
  assert.equal(lifeChange('dying', 'dead').sound, 'death');
  assert.equal(lifeChange('up', 'defeated', true).text, 'Jefe derrotado');
});

test('las dos caídas parten en plano, se inclinan, rebotan y terminan en la peana', () => {
  for (const boss of [true, false]) {
    const duration = boss ? 850 : 500;
    assert.equal(fallPose(0, boss).angle, 0);
    assert.ok(fallPose(duration * 0.4, boss).angle > 0.8);
    assert.ok(fallPose(duration * 0.85, boss).angle > 0);
    assert.ok(Math.abs(fallPose(duration, boss).angle) < 1e-8);
    assert.equal(fallPose(duration, boss).progress, 1);
  }
});
