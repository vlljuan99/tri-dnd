import test from 'node:test';
import assert from 'node:assert/strict';
import { cinematicPose, duelFrame, tremor } from '../domain/cinematic.js';
import { attackReaction, damageWeight, reactionWeight } from '../domain/tokenMotion.js';

const home = { x: 2, z: 5, zoom: 60 };
const end = { x: 20, z: 5 };
const view = { azimuth: 0, tilt: 0.4 };
const size = { width: 390, height: 844 };

test('el duelo encaja en el móvil al rotar y el crítico acerca si hay espacio', () => {
  const frame = (b, angle = 0, crit = false) => duelFrame(home, b, 60, size, { ...view, azimuth: angle }, 1, 1, crit);
  assert.ok(frame(end).zoom * 18 < size.width);
  assert.ok(frame(end, Math.PI / 2).zoom * 18 * Math.cos(view.tilt) < size.height - 430);
  assert.ok(frame(home, 0, true).zoom > frame(home).zoom);
  assert.equal(frame(end).x, 11);
});

test('la segunda toma sale de la primera, sin perder la vista original', () => {
  const from = { x: 12, z: 6, zoom: 74 };
  const goal = { ...end, zoom: 35 };
  const shot = { start: 100, contact: 800, from, goal, home };
  assert.deepEqual(cinematicPose(shot, 100), from);
  assert.deepEqual(cinematicPose(shot, 800), goal);
  assert.ok(Math.abs(cinematicPose(shot, 1569).zoom - home.zoom) < 0.01);
  assert.equal(cinematicPose(shot, 1570), null);
  assert.equal(tremor(-1, 1, 60), null);
  assert.equal(tremor(290, 1, 60), null);
  assert.equal(tremor(31, 1, 60).x, 2 * tremor(31, 0.5, 60).x);
});

test('la cámara sigue la curva de la marcha, con intensidad graduable', () => {
  const walk = { start: 0, duration: 600, points: [[0,0],[0,2],[2,2]].map(([x,z]) => ({x,z,y:0})) };
  const shot = { start: 0, from: home, home, walk, intensity: 0.5 };
  assert.deepEqual(cinematicPose(shot, 300), { ...home, z: 6 });
  assert.deepEqual(cinematicPose(shot, 600), { ...home, x: 3, z: 6 });
  assert.equal(cinematicPose(shot, 1190), null);
});

test('el roce frena de frente, el crítico retiene la pose y el daño escala con límite', () => {
  const react = (v) => attackReaction({ createdAt: 0, ...v }, home, end, 1);
  assert.ok(react({ type: 'miss', deflected: true }).dx > 0);
  const crit = react({ type: 'hit', critical: true });
  assert.equal(reactionWeight(crit, crit.start + 130), reactionWeight(crit, crit.start + 190));
  assert.ok(damageWeight({ value: 14 }) > damageWeight({ value: 14, absorbed: 12 }));
  assert.equal(damageWeight({ value: 9999 }), 1.32);
});
