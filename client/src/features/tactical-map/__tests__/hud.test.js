import test from 'node:test';
import assert from 'node:assert/strict';
import { boardSpells, previewSpell, spellAvailability, spellTargets, usableItems, vitality } from '../domain/hud.js';
import { combatFrame, combatZoom, fitBoardZoom } from '../domain/camera.js';
import { unspentTurnResources } from '../domain/endTurnWarning.js';

test('el aviso no sugiere acciones bloqueadas por una condición', () => {
  assert.deepEqual(unspentTurnResources({ combatant: {}, remaining: 0, canAct: false }), []);
});

test('el marco cambia por debajo de la mitad y prioriza los estados a cero PG', () => {
  assert.equal(vitality({}, 0.5), 'normal');
  assert.equal(vitality({}, 0.49), 'herido');
  assert.equal(vitality({ dying: true }, 0), 'agonizando');
  assert.equal(vitality({ stable: true }, 0), 'estable');
  assert.equal(vitality({ dead: true }, 0), 'muerto');
  assert.equal(vitality({ kind: 'enemigo' }, 0), 'muerto');
  assert.equal(vitality({}, null), 'normal');
});

test('la barra separa equipo y consumibles, y ordena los conjuros de tablero por nivel', () => {
  const potion = { qty: 2, name: 'Poción' };
  assert.deepEqual(usableItems([potion, { qty: 0 }, { qty: 1, weapon: {} }, { qty: 1, armor: {} }]), [potion]);
  const known = [
    { level: 2, index: 'a', area: 'esfera' },
    { level: 1, index: 'b', hasDamage: true },
    { level: 0, index: 'c', attackType: 'ranged' },
    { level: 0, index: 'd' },
  ];
  assert.deepEqual(boardSpells({ spells: { known, prepared: ['a'] } }), [known[2], known[0]]);
  assert.deepEqual(boardSpells(null), []);
});

test('cada conjuro consulta su propio recurso y conserva el bloqueo por armadura', () => {
  const context = {
    combatActive: true, combatant: { actionUsed: true },
    control: { act: { reason: 'accion-gastada', message: 'Acción gastada' } },
  };
  assert.equal(spellAvailability('1 action', context).reason, 'Acción gastada');
  assert.equal(spellAvailability('1 acción adicional', context).reason, null);
  assert.equal(spellAvailability(null, context).reason, null);
  context.combatant.bonusUsed = true;
  assert.match(spellAvailability('1 bonus action', context).reason, /adicional/);
  context.control.act = { reason: 'turno', message: 'Otro turno' };
  assert.equal(spellAvailability('1 bonus action', context).reason, 'Otro turno');
  assert.equal(spellAvailability('1 reaction', context).reason, null);
  context.combatant.reactionAvailable = false;
  assert.match(spellAvailability('1 reacción', context).reason, /reacción/);
  context.character = { inventory: [{ slot: 'escudo', armor: { category: 'Shield' } }] };
  assert.match(spellAvailability('1 acción', context).reason, /competencia/);
});

const origin = { col: 2, row: 2 };
const map = {
  width: 10, height: 10, gridSize: 1,
  rooms: [{ col: 0, row: 0, width: 10, height: 10 }],
  tokens: [
    { id: 'a', kind: 'enemigo', visible: true, position: { x: 4.5, z: 2.5 } },
    { id: 'b', kind: 'enemigo', visible: true, position: { x: 5.5, z: 2.5 } },
    { id: 'oculto', kind: 'enemigo', visible: false },
    { id: 'aliado', kind: 'aliado', visible: true },
  ],
};

test('el alcance usa las coordenadas del tablero, excluye ocultos y comprueba la visión', () => {
  const selection = { data: { range: '10 feet' }, aim: { x: 4, y: 2 } };
  assert.ok(previewSpell(map, origin, selection).validation.ok);
  assert.equal(previewSpell(map, origin, { ...selection, aim: { x: 5, y: 2 } }).validation.ok, false);
  assert.deepEqual([...spellTargets(map, origin, selection, [])], [['a', 'alcance'], ['b', 'fuera']]);
  const blocked = { ...map, rooms: [{ ...map.rooms[0], obstacleCells: [[3, 2]] }] };
  assert.equal(previewSpell(blocked, origin, selection).validation.ok, false);
  assert.equal(spellTargets(blocked, origin, selection, []).get('a'), 'sin-vision');
});

test('un área válida puede incluir un objetivo más allá del alcance de su centro', () => {
  const selection = { data: { range: '10 feet' }, aim: { x: 4, y: 2 }, area: { type: 'sphere', size: 1 } };
  const { cells } = previewSpell(map, origin, selection);
  assert.ok(cells.some(({ col, row }) => col === 5 && row === 2));
  assert.equal(spellTargets(map, origin, selection, cells).get('b'), 'alcance');
  assert.equal(spellTargets(map, origin, selection, cells, false).get('b'), 'fuera');
});

test('el encuadre inicial conserva el detalle y mantiene al actor dentro de la pantalla al girar', () => {
  const large = { width: 48, height: 38, gridSize: 1 };
  const actor = { x: 1.5, z: 7.5 };
  for (const viewport of [{ width: 390, height: 800 }, { width: 1366, height: 700 }]) {
    for (const azimuth of [0, Math.PI / 4, Math.PI, 1.5 * Math.PI]) {
      const view = { azimuth, tilt: 0.45 };
      const zoom = combatZoom(large, viewport, view);
      assert.ok(zoom >= fitBoardZoom(large, viewport, view));
      const target = combatFrame(large, viewport, actor, zoom, view);
      const dx = (target.x - actor.x) * zoom;
      const dz = (target.z - actor.z) * zoom;
      assert.ok(Math.abs(dx * Math.cos(azimuth) - dz * Math.sin(azimuth)) < viewport.width / 2 - 95);
      assert.ok(Math.abs(dx * Math.sin(azimuth) + dz * Math.cos(azimuth)) * Math.cos(view.tilt) < viewport.height / 2 - 240);
    }
  }
});
