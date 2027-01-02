import test from 'node:test';
import assert from 'node:assert/strict';
import { objectModel } from '../../../../../shared/scenery.mjs';
import { composeBoardFromMap } from '../domain/composite.js';
import { ambience, fluidLights } from '../domain/ambience.js';
import { sceneryGeometry } from '../lib/scenery.js';

test('los objetos de fábrica mantienen su silueta y hay alternativa para nombres libres', () => {
  assert.equal(objectModel('Carro volcado', true), 'carro');
  assert.equal(objectModel('Sarcófago reventado', true), 'sarcofago');
  assert.equal(objectModel('Arcón del sagrario', true), 'cofre');
  assert.equal(objectModel('Yunque del capataz', true), 'yunque');
  assert.equal(objectModel('Alacena del herrero', true), 'armario');
  assert.equal(objectModel('Mis provisiones', true), 'cofre');
  assert.equal(objectModel('Mis provisiones', false), 'caja');
});

test('piezas completas y vacías tienen vértices, normales y colores válidos', () => {
  for (const model of ['carro','cofre','tapa','sarcofago','caja','barril','yunque','armario','mesa','silla',
    'tienda','arbol','columna','ruina','escombros','batalla','trampa','estandarte','ventana','raices']) {
    for (const empty of [true,false]) {
      const geo = sceneryGeometry(model,empty);
      const { position, normal, color } = geo.attributes;
      assert.ok(position.count > 0 && position.count % 3 === 0, model);
      for (const attr of [position,normal,color]) {
        assert.equal(attr.count,position.count);
        assert.ok(attr.array.every(Number.isFinite),model);
      }
      geo.dispose();
    }
  }
});

test('un resto sigue la sala, queda en su planta y nunca se convierte en marcador', () => {
  const room = { id: 2, x: 43, y: 7, width: 3, height: 3, disabledCells: [] };
  const map = { gridSize: 1, floors: [
    { id: 10, rooms: [{ ...room, id: 1, x: 40 }, room] },
    { id: 20, rooms: [{ ...room, id: 3 }] },
  ], scenery: [{ roomId: 2, col: 1, row: 2, model: 'carro' }] };
  const floor = composeBoardFromMap(map,10);
  assert.deepEqual(floor.scenery,[{ col: 4, row: 2, model: 'carro' }]);
  assert.deepEqual(floor.serverTokens,[]);
  assert.deepEqual(composeBoardFromMap(map,20).scenery,[]);
  room.x += 3;
  assert.equal(composeBoardFromMap(map,10).scenery[0].col,7);
});

test('los reflejos solo nacen en focos visibles, a su altura y con límite', () => {
  const room = { col: 0, row: 0, width: 40, height: 5, disabledCells: [[1,1]],
    fluidCells: [[1,1,'lava'],[2,1,'agua'],[3,1,'arcana'],[4,1,'lava'],[10,1,'lava']] };
  const map = { rooms: [room], gridSize: 1 };
  assert.deepEqual(fluidLights(map, new Map([['3,1',1]])), [
    { x: 3.5, y: .98, z: 1.5, type: 'arcana' }, { x: 10.5, y: .58, z: 1.5, type: 'lava' },
  ]);
  room.fluidCells.push([16,1,'lava'],[22,1,'lava'],[28,1,'lava']);
  assert.equal(fluidLights(map).length,4);
  room.revealed = false;
  assert.deepEqual(fluidLights(map),[]);
});

test('la ambientación de fábrica sobrevive al cambio de ilustración y el editor admite suelos libres', () => {
  assert.equal(ambience({ ambience: 'forja', rooms: [] }), 'forja');
  assert.equal(ambience({ rooms: [{ fluidCells: [[1,1,'agua']] }] }), 'cripta');
  assert.equal(ambience({ rooms: [{ floorMaterial: 'madera' }] }), 'castillo');
  assert.equal(ambience({ terrainStyle: 'natural' }), 'bosque');
  assert.equal(ambience({}), 'mazmorra');
});
