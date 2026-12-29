import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAtlasTree, canDrop, contentOf, destinationsFor, filterNodes, pathTo, routesOf } from '../lib/tree.js';

const place = (id, name, worldMapId, extra = {}) => ({ id, name, worldMapId, mapId: null, targetMapId: null, ...extra });
const world = {
  rootMapId: 1,
  maps: [
    { id: 1, name: 'Mundo', parent: null, routes: [{ id: 5, fromLocationId: 10, toLocationId: 11 }],
      locations: [place(10, 'Costa de Salmuera', 1, { targetMapId: 2 }), place(11, 'Mirador', 1)] },
    { id: 2, name: 'Costa', parent: { locationId: 10, mapId: 1 }, locations: [place(20, 'Cripta Anegada', 2, { mapId: 7 })] },
    { id: 3, name: 'Olvidado', parent: null, locations: [place(30, 'Torreón', 3, { mapId: 8 })] },
  ],
};
const boards = [{ id: 7, name: 'Cripta' }, { id: 8, name: 'Torreón' }, { id: 9, name: 'Taberna' }];
const names = (nodes) => nodes.map((node) => node.name);

test('el árbol separa lo colocado de lo suelto', () => {
  const { root, loose } = buildAtlasTree(world, boards);
  assert.deepEqual(names(root.children), ['Costa de Salmuera', 'Mirador']);
  assert.deepEqual(names(root.children[0].children), ['Cripta Anegada']);
  assert.equal(root.children[0].children[0].board.id, 7);
  // El tablero del mapa olvidado ya tiene lugar: solo está suelto su mapa
  assert.deepEqual(names(loose), ['Olvidado', 'Taberna']);
  assert.deepEqual([...root.children, ...root.children[0].children].map((node) => contentOf(node.place)), ['mapa', 'descripcion', 'tablero']);
});

test('una campaña sin mapa raíz todavía se puede pintar', () => {
  const { root, loose } = buildAtlasTree({ rootMapId: null, maps: [] }, null);
  assert.deepEqual([root.children, loose], [[], []]);
});

test('la búsqueda ignora acentos y conserva el camino', () => {
  const { root, loose } = buildAtlasTree(world, boards);
  const found = filterNodes(root.children, 'crípta');
  assert.deepEqual([names(found), names(found[0].children)], [['Costa de Salmuera'], ['Cripta Anegada']]);
  assert.deepEqual(names(filterNodes(loose, 'torreon')), ['Olvidado']);
  assert.deepEqual(filterNodes(root.children, 'nada'), []);
});

test('un mapa no se puede soltar dentro de sí mismo ni donde ya está', () => {
  const { root, loose } = buildAtlasTree(world, boards);
  const [coast, lookout] = root.children;
  assert.equal(canDrop(world, coast, 2), false);
  assert.equal(canDrop(world, coast, 1), false);
  assert.equal(canDrop(world, coast, 3), true);
  assert.equal(canDrop(world, lookout, 2), true);
  assert.equal(canDrop(world, loose[0], 3), false);
  assert.equal(canDrop(world, loose[1], 2), true);
  assert.deepEqual(destinationsFor(world, 2).map((item) => item.id), [1, 3]);
});

test('camino y rutas de un lugar', () => {
  assert.deepEqual(names(pathTo(world, 2)), ['Mundo', 'Costa']);
  assert.equal(routesOf(world, world.maps[0].locations[0]).length, 1);
  assert.equal(routesOf(world, world.maps[1].locations[0]).length, 0);
});
