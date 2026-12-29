import test from 'node:test';
import assert from 'node:assert/strict';
import { artUniforms, patchArtShader, updateArtUniforms } from '../lib/surfaceShader.js';

test('el material ya compilado sigue a la ilustración y a la sala cuando cambian', () => {
  const uniforms = artUniforms();
  updateArtUniforms(uniforms, { image: { width: 1024 } }, { col: 0, row: 0, width: 8, height: 6 }, 2);
  const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <color_fragment>' };
  patchArtShader(shader, uniforms);

  const nueva = { image: { width: 2048 } };
  updateArtUniforms(uniforms, nueva, { col: 3, row: 1, width: 4, height: 5 }, 2);

  assert.equal(shader.uniforms.artMap.value, nueva);
  assert.deepEqual(shader.uniforms.artRoom.value.toArray(), [6, 2, 8, 10]);
  assert.equal(shader.uniforms.artLod.value, 9);
});
