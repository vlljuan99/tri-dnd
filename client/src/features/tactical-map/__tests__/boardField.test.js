import test from 'node:test';
import assert from 'node:assert/strict';
import { ShaderChunk, ShaderLib } from 'three';
import { FIELD_RES, MAX_SAMPLES, buildBoardField, fieldKey, fieldScale } from '../lib/boardField.js';
import { patchArtShader, patchFloorShader } from '../lib/surfaceShader.js';

const room = (extra = {}) => ({ col: 0, row: 0, width: 6, height: 6, disabledCells: [], ...extra });
const at = (field, x, z) => {
  const i = (Math.floor((z + 1) * FIELD_RES) * field.width + Math.floor((x + 1) * FIELD_RES)) * 4;
  return { contact: field.data[i], edge: field.data[i + 1], shore: field.data[i + 2] };
};

test('el campo cubre el tablero con un margen y deja limpio el centro de una sala vacía', () => {
  const field = buildBoardField([room()], 6, 6);
  assert.deepEqual([field.width, field.height], fieldScale(6, 6).map((n) => n * FIELD_RES));
  assert.deepEqual(at(field, 3, 3), { contact: 255, edge: 255, shore: 0 });
  assert.ok(at(field, 0.05, 3).edge < 170);
});

test('muros y obstáculos oscurecen su pie y no el resto del suelo', () => {
  const field = buildBoardField([room({ obstacleCells: [[1, 1]], wallEdges: [[4, 4, 'e']] })], 6, 6);
  assert.ok(at(field, 1.5, 1.5).contact < 90);
  assert.ok(at(field, 4.95, 4.5).contact < 180);
  assert.equal(at(field, 3, 3.5).contact, 255);
});

test('un desnivel sombrea lo que queda debajo y nunca su propia cima', () => {
  const field = buildBoardField([room({ elevationCells: [[2, 2, 1], [3, 2, 2]] })], 6, 6);
  assert.ok(at(field, 1.95, 2.5).contact < 220);
  assert.ok(at(field, 2.95, 2.5).contact < 220);
  assert.equal(at(field, 3.5, 2.5).contact, 255);
});

test('el agua tiene orilla con el suelo seco pero no con el borde de la niebla', () => {
  const field = buildBoardField([room({
    disabledCells: [[2, 0], [2, 1], [2, 2], [2, 3], [2, 4], [2, 5]],
    fluidCells: [0, 1, 2, 3, 4, 5].flatMap((r) => [[3, r, 'agua'], [4, r, 'agua']]),
  })], 6, 6);
  assert.equal(at(field, 3.05, 3).shore, 255);
  assert.ok(at(field, 4.95, 3).shore < 190);
});

test('lo que hay en una casilla oculta no deja rastro en el campo', () => {
  const disabledCells = [[1, 1]];
  const secret = buildBoardField([room({
    disabledCells, obstacleCells: [[1, 1]], elevationCells: [[1, 1, 3]], fluidCells: [[1, 1, 'lava']], wallEdges: [[1, 1, 'n']],
  })], 6, 6);
  assert.deepEqual(secret.data, buildBoardField([room({ disabledCells })], 6, 6).data);
});

test('un tablero grande baja el detalle sin perder la posición de las cosas', () => {
  const field = buildBoardField([room({ width: 100, height: 100, obstacleCells: [[70, 30]] })], 100, 100);
  assert.ok(field.width * field.height <= MAX_SAMPLES);
  const contact = (x, z) => {
    const [across, down] = fieldScale(100, 100);
    const column = Math.floor(((x + 1) / across) * field.width);
    return field.data[(Math.floor(((z + 1) / down) * field.height) * field.width + column) * 4];
  };
  assert.ok(contact(70.5, 30.5) < 120);
  assert.equal(contact(30.5, 70.5), 255);
});

test('salas separadísimas no reservan memoria y se pintan sin sombra', () => {
  const field = buildBoardField([room(), room({ col: 2000, row: 2000 })], 2006, 2006);
  assert.deepEqual(field, { data: new Uint8Array([255, 255, 0, 255]), width: 1, height: 1 });
  const corridor = buildBoardField([room({ width: 700, height: 2 })], 700, 2);
  assert.ok(corridor.width <= 2048 && corridor.width > 1);
});

test('el campo solo se rehace si cambia la geometría', () => {
  const before = fieldKey([room({ tokens: [1], notes: 'a' })]);
  assert.equal(before, fieldKey([room({ tokens: [2], notes: 'b' })]));
  for (const change of [{ col: 1 }, { disabledCells: [[1, 1]] }, { obstacleCells: [[2, 2]] }, { wallEdges: [[1, 1, 'n']] }]) {
    assert.notEqual(before, fieldKey([room(change)]));
  }
});

// El acabado se inserta buscando texto de three: si una versión lo cambia,
// el parche dejaría de aplicarse en silencio.
test('los puntos de inserción del suelo existen en la versión instalada de three', () => {
  const { vertexShader, fragmentShader } = ShaderLib.physical;
  for (const stone of [true, false]) {
    const shader = { uniforms: {}, vertexShader, fragmentShader };
    patchFloorShader(shader, { boardField: { value: null } }, stone);
    assert.ok(shader.uniforms.boardField);
    assert.match(shader.vertexShader, /night = nightVision/);
    assert.match(shader.fragmentShader, /outgoingLight \*= field\.r/);
    if (stone) {
      for (const read of ['boardRead( map,', 'boardRead( roughnessMap,', 'boardRead( aoMap,', 'boardReadNormal( normalMap,', 'float damp', 'uniform float floorMix']) {
        assert.ok(shader.fragmentShader.includes(read), read);
      }
    }
  }
  assert.ok(ShaderChunk.map_fragment);
});

test('el tono de la ilustración se inserta en la piedra y lo pintado no sombrea dos veces', () => {
  const { vertexShader, fragmentShader } = ShaderLib.physical;
  const shader = { uniforms: {}, vertexShader, fragmentShader };
  patchArtShader(shader, { artMap: { value: null } });
  assert.match(shader.vertexShader, /vArt = \(position/);
  assert.match(shader.fragmentShader, /textureLod\(artMap/);
  const painted = room({ obstacleCells: [[1, 1]], paintedCells: [[1, 1]] });
  assert.deepEqual(buildBoardField([painted], 6, 6).data, buildBoardField([room()], 6, 6).data);
  assert.notEqual(fieldKey([painted]), fieldKey([room({ obstacleCells: [[1, 1]] })]));
});
