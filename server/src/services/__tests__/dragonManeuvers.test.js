import test from 'node:test';
import assert from 'node:assert/strict';
import { footprint, snoutReach } from '../dragonFootprint.js';
import { availableManeuvers, maneuverOptions, chooseManeuver, maneuverTargets, nearestFree, pushPath } from '../dragonManeuvers.js';
import { groupFactor, primordial, reachedPhase } from '../primordial.js';
import { gridDistance, verticalGap } from '../combatGeometry.js';
import { decideDragonTurn, interest } from '../dragonTurn.js';
import { normalizeEnemyAttacks } from '../enemyAi.js';

const body = (state = {}, hp = 95) => primordial({ hp_current: hp, hp_max: 95, primordial_parts: JSON.stringify({ facing: 0, ...state }) });
const ids = (list) => list.map((entry) => entry.id);

test('la altura cuenta como una dimensión más de la distancia', () => {
  assert.equal(gridDistance({ x: 0, y: 0 }, { x: 1, y: 1 }), 1);
  assert.equal(gridDistance({ x: 0, y: 0 }, { x: 1, y: 1, altitude: 4 }), 4);
  // Un cuerpo alto acorta la separación con quien vuela por encima.
  assert.equal(verticalGap({ altitude: 0, tall: 2 }, { altitude: 3 }), 1);
  assert.equal(verticalGap({ altitude: 3 }, { altitude: 0, tall: 2 }), 1);
  assert.equal(verticalGap({ altitude: 3, tall: 2 }, { altitude: 0 }), 3);
});

test('cada tamaño conserva las zonas y es menor que el anterior', () => {
  const [small, medium, titan] = ['joven', 'adulto', 'titanico'].map((size) => footprint(1, size));
  assert.ok(small.all.length < medium.all.length && medium.all.length < titan.all.length);
  for (const pose of [small, medium]) {
    assert.deepEqual(Object.keys(pose.zones).sort(), Object.keys(titan.zones).sort());
    assert.ok(Object.values(pose.zones).every((cells) => cells.length));
  }
  assert.ok(snoutReach('joven') < snoutReach('titanico'));
  assert.equal(footprint(0).all.length, footprint(0, 'titanico').all.length);
});

test('los PG crecen con el grupo y las fases no retroceden', () => {
  assert.deepEqual([1, 2, 5, 9].map(groupFactor), [1, 1.75, 4, 4]);
  assert.equal(body({ group: 3 }).parts.find((part) => part.id === 'head').hpMax, 75);
  assert.deepEqual([95, 63, 31].map((hp) => reachedPhase(hp, 95)), [1, 2, 3]);
  assert.equal(reachedPhase(95, 95, 3), 3);
  const fury = body({ phase: 3 });
  assert.equal(fury.parts[0].ac, 13);
  assert.equal(fury.speed, 40);
  assert.equal(fury.actions[0].damage[0].damage_dice, '2d8+6');
  assert.ok(body({ fallen: 1 }).parts.every((part, i) => part.ac === body().parts[i].ac - 2));
});

test('las maniobras dependen de las partes, la altura y el aturdimiento', () => {
  assert.deepEqual(ids(availableManeuvers(body())), ['empujar', 'aplastar', 'coletazo', 'vendaval']);
  assert.deepEqual(ids(availableManeuvers(body({ tail: 0, leftWing: 0 }))), ['empujar', 'aplastar']);
  assert.ok(!ids(availableManeuvers(body(), 2)).includes('aplastar'));
  assert.deepEqual(availableManeuvers(body({ fallen: 1 })), []);
  const why = (wounds, altitude) => Object.fromEntries(maneuverOptions(body(wounds), altitude).map(({ id, blocked }) => [id, blocked]));
  assert.deepEqual(why({ tail: 0, leftWing: 0, frontLeft: 0, frontRight: 0 }), {
    empujar: 'Necesita una pata delantera', aplastar: null, coletazo: 'Cola inutilizada', vendaval: 'Necesita las dos alas' });
  assert.equal(why({}, 2).aplastar, 'Solo desde el suelo');
  assert.match(why({ fallen: 1 }).vendaval, /Caído/);
  assert.deepEqual(body({ leftWing: 0, head: 0 }).lostActions.map(({ name, reason }) => [name, reason]), [
    ['Mordisco', 'Cabeza inutilizada'], ['Aliento ígneo', 'Cabeza inutilizada'], ['Aleteo', 'Ala izquierda inutilizada']]);
  assert.equal(body({ leftWing: 0 }).flySpeed, 0);
  assert.equal(body().flySpeed, 60);
});

test('una maniobra alcanza a los dos bandos y la IA no pisa a los suyos', () => {
  const at = { x: 24, y: 18 };
  const leg = footprint(0).zones.frontLeft[0];
  const near = { x: at.x + leg[0], y: at.y + leg[1] + 1, altitude: 0 };
  const hero = { ...near, id: 1, foe: true };
  const ally = { ...near, id: 2, foe: false };
  assert.equal(maneuverTargets(at, body(), 'aplastar', [hero, ally]).length, 2);
  assert.equal(maneuverTargets(at, body(), 'aplastar', [{ ...hero, altitude: 6 }]).length, 0);
  assert.equal(chooseManeuver(at, body(), [hero, ally]), null);
  assert.equal(chooseManeuver(at, body(), [hero], { minFoes: 2 }), null);
  assert.ok(chooseManeuver(at, body(), [hero, { ...hero, id: 3 }], { minFoes: 2 }));
  assert.equal(chooseManeuver(at, body(), [hero], { legendary: 0 }), null);
});

test('el empujón se detiene ante un obstáculo y nadie acaba en una casilla ocupada', () => {
  const walkable = new Map();
  for (let x = 0; x < 6; x++) for (let y = 0; y < 3; y++) walkable.set(`${x},${y}`, 1);
  const ground = { walkable, walls: null, occupied: new Set(['4,1']) };
  assert.deepEqual(pushPath(ground, { x: 1, y: 1 }, { x: 2, y: 1 }, 2), { path: [{ x: 3, y: 1 }], blocked: 1 });
  assert.equal(pushPath(ground, { x: 4, y: 0 }, { x: 5, y: 0 }, 2).blocked, 2);
  assert.notDeepEqual(nearestFree(ground, { x: 4, y: 1 }), { x: 4, y: 1 });
  assert.equal(nearestFree({ walkable: new Map(), occupied: new Set() }, { x: 0, y: 0 }), null);
});

test('la personalidad cambia a quién persigue', () => {
  const [hurt, enemy] = [{ id: 1, hpCurrent: 5, hpMax: 50 }, { id: 2, hpCurrent: 50, hpMax: 50 }];
  const dragon = (state) => body({ threat: { 2: 30 }, ...state });
  assert.ok(interest(dragon(), enemy) > interest(dragon(), hurt));
  assert.ok(interest(dragon({ personality: 'cazador' }), hurt) > interest(dragon({ personality: 'cazador' }), enemy));
  assert.equal(interest(dragon({ personality: 'territorial' }), enemy), 0);
  assert.ok(interest(dragon({ personality: 'cazador', phase: 3 }), enemy) > interest(dragon({ personality: 'cazador', phase: 3 }), hurt));
});

test('en vuelo solo cuentan los sitios donde cabe posado', () => {
  const rooms = [{ id: 1, x: 0, y: 0, width: 60, height: 60, revealed: 1, disabled_cells: '[]' }];
  const walkable = new Map();
  for (let x = 0; x < 60; x++) for (let y = 0; y < 60; y++) walkable.set(`${x},${y}`, 1);
  const attacker = { x: 24, y: 18, altitude: 3 };
  const target = { id: 1, x: 24, y: 40, altitude: 0, hpCurrent: 10, hpMax: 10 };
  const context = { attacker, targets: [target], rooms, doors: [], walkable, walls: null, occupied: new Set(), landing: new Set() };
  const free = decideDragonTurn(context, body(), 10);
  assert.ok(free.attack && free.path.length);
  const full = new Set(walkable.keys());
  assert.equal(decideDragonTurn({ ...context, landing: full }, body(), 2), undefined);
  assert.ok(normalizeEnemyAttacks(body()).length);
});
