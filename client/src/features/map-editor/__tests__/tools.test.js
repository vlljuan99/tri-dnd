import test from 'node:test';
import assert from 'node:assert/strict';
import { BASIC_TOOLS, isExtraTool, MORE_TOOLS, toolById } from '../lib/tools.js';

test('cinco herramientas a la vista y ninguna del editor completo se pierde', () => {
  assert.equal(BASIC_TOOLS.length, 5);
  const all = [...BASIC_TOOLS, ...MORE_TOOLS.flatMap((group) => group.tools)];
  assert.equal(new Set(all.map((tool) => tool.id)).size, all.length);
  assert.deepEqual(
    [...new Set(all.map((tool) => tool.mode))].sort(),
    ['add-room', 'door', 'elevation', 'fluid', 'light', 'obstacle', 'spawn', 'terrain', 'token', 'wall']
  );
  assert.deepEqual(all.flatMap((tool) => tool.kinds ?? []).sort(), ['aliado', 'enemigo', 'objeto', 'trampa']);
  assert.ok(isExtraTool('pared') && !isExtraTool('sala') && toolById('nada') === null);
});
