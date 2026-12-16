import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { arcSegments, elementalSites, flightPath, lightningEnd, spellFlightMs, spellPoint, spellWave } from '../domain/spellFx.js';

test('el arco ramificado acaba sobre la última casilla de la línea y respeta el relieve', () => {
  const origin = { col: 0, row: 1 };
  const aim = { col: 1, row: 1 };
  const fx = { origin, aim, areaType: 'line', cells: [aim, { col: 5, row: 1 }, { col: 2, row: 1 }] };
  const sites = elementalSites(fx, spellWave(fx), 1, new Map([['5,1', 2]]));
  const source = spellPoint(origin, 1);
  const end = lightningEnd(source, sites);
  assert.equal(end.x, 5.5);
  assert.equal(end.y, 0.8);
  const segments = arcSegments(source, end, 1);
  assert.ok(segments.some((part) => part.width < 1));
  assert.equal(segments.at(-1).b.x, end.x);
  assert.ok(segments.at(-1).b.y > end.y);
  assert.deepEqual(arcSegments(source, source, 1), []);
});

test('un fallo no deja ningún efecto elemental y un impacto individual solo ocupa su objetivo', () => {
  const fx = { aim: { col: 2, row: 3 }, cells: [], impact: { type: 'miss' } };
  assert.deepEqual(elementalSites(fx, spellWave(fx), 1), []);
  const hit = { ...fx, impact: { type: 'hit' } };
  const sites = elementalSites(hit, spellWave(hit), 1);
  assert.equal(sites.length, 1);
  assert.equal(sites[0].delay, 0);
  assert.equal(sites[0].z, 3.5);
});

test('la trayectoria de impacto llega a la cornisa y el fallo pasa a un lado y la rebasa', () => {
  const elevation = new Map([['6,7', 2]]);
  const origin = spellPoint({ col: 1, row: 7 }, 1, elevation);
  const target = spellPoint({ col: 6, row: 7 }, 1, elevation);
  const point = new Vector3();
  flightPath(origin, target, 1, false)(1, point);
  assert.equal(point.x, target.x);
  assert.equal(point.z, target.z);
  assert.ok(point.y > 0.8);
  const miss = flightPath(origin, target, 1, true);
  for (let i = 0; i <= 100; i++) {
    miss(i / 100, point);
    assert.ok(Math.hypot(point.x - target.x, point.z - target.z) > 0.8);
  }
  assert.ok(point.x > target.x);
});

test('la duración del vuelo se calcula antes de convertir las coordenadas del servidor', () => {
  const fx = { projectile: true, origin: { x: 7, y: 1 }, aim: { x: 10, y: 5 } };
  assert.equal(spellFlightMs(fx), 440);
  assert.equal(spellFlightMs({ ...fx, aim: fx.origin }), 0);
  assert.equal(spellFlightMs({ ...fx, projectile: false }), 0);
  assert.equal(spellFlightMs({ ...fx, aim: { x: 99, y: 1 } }), 640);
});

test('el cono se abre desde el lanzador y una esfera desde el centro señalado', () => {
  const cells = [{ col: 2, row: 0 }, { col: 5, row: 0 }];
  const fx = { origin: cells[0], aim: cells[1], cells };
  assert.deepEqual(spellWave({ ...fx, areaType: 'cone' }).delays, [0, 380]);
  assert.deepEqual(spellWave({ ...fx, areaType: 'sphere' }).delays, [380, 0]);
});
