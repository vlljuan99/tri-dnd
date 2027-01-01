import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, ShaderChunk, ShaderLib, Vector3 } from 'three';
import { GLOW, boardSky, patchSkyShader, setBoardSky, skyColor, skyDiffuse, uniforms } from '../lib/boardSky.js';
import { sceneLighting } from '../domain/weather.js';

const skyAt = (time) => boardSky(time, sceneLighting({ timeOfDay: time }).sun);

// Luz que recibe una superficie mate sumando el cielo punto a punto
function gathered(sky, normal) {
  const cosine = Math.sqrt(1 - (GLOW.radius / GLOW.distance) ** 2);
  const total = new Color(0, 0, 0);
  const color = new Color();
  const steps = 160;
  for (let i = 0; i < steps; i += 1) {
    const y = ((i + 0.5) / steps) * 2 - 1;
    for (let j = 0; j < steps * 2; j += 1) {
      const turn = ((j + 0.5) / steps) * Math.PI;
      const wide = Math.sqrt(1 - y * y);
      const from = new Vector3(Math.cos(turn) * wide, y, Math.sin(turn) * wide);
      const facing = from.dot(normal);
      if (facing <= 0) continue;
      const light = from.dot(sky.direction) > cosine ? sky.glow : skyColor(sky, y, color);
      total.add(light.clone().multiplyScalar(facing * 4 / (steps * steps * 2)));
    }
  }
  return total;
}

test('la fórmula da la misma luz que el cielo que ven las peanas, a cualquier hora', () => {
  for (const time of ['amanecer', 'dia', 'atardecer', 'noche']) {
    const sky = skyAt(time);
    const [base, x, y, z, curve] = skyDiffuse(sky);
    for (const normal of [new Vector3(0, 1, 0), new Vector3(1, 0, 0), new Vector3(0, 0, -1)]) {
      const value = base.clone();
      value.addScaledVector(x, normal.x).addScaledVector(y, normal.y).addScaledVector(z, normal.z)
        .addScaledVector(curve, 1.5 * normal.y ** 2 - 0.5);
      const real = gathered(sky, normal);
      for (const [i, channel] of ['r', 'g', 'b'].entries()) {
        const off = Math.abs(value.getComponent(i) - real[channel]);
        assert.ok(off < 0.06, `${time} ${normal.toArray()} ${channel}: ${value.getComponent(i)} frente a ${real[channel]}`);
      }
    }
  }
});

test('el parche encuentra su sitio en el material de three y sigue los cambios de hora', () => {
  // Si three renombra estas piezas, el tablero volvería a leer la textura
  assert.ok(ShaderLib.standard.fragmentShader.includes('#include <lights_fragment_maps>'));
  for (const name of ['geometryNormal', 'geometryViewDir', 'iblIrradiance', 'radiance']) {
    assert.ok(ShaderChunk.lights_fragment_begin.includes(name), name);
  }
  assert.ok(ShaderChunk.envmap_physical_pars_fragment.includes('PI * envMapColor.rgb * envMapIntensity'));
  const shader = { uniforms: {}, fragmentShader: ShaderLib.standard.fragmentShader };
  patchSkyShader(shader);
  assert.ok(!shader.fragmentShader.includes('#include <lights_fragment_maps>'));
  setBoardSky(skyAt('dia'));
  const noon = shader.uniforms.skyTop.value.getHex();
  setBoardSky(skyAt('noche'));
  assert.notEqual(shader.uniforms.skyTop.value.getHex(), noon);
  assert.equal(shader.uniforms.skyTop, uniforms.skyTop);
});
