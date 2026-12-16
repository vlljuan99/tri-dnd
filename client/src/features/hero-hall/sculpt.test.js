import test from 'node:test';
import assert from 'node:assert/strict';
import { sculpt } from './sculpt.js';
import { SPECIES_ART_INDICES } from '../../lib/creatorArt.js';

test('las nueve especies generan figuras finitas y ligeras en el tablero y el Salón', () => {
  const weapons = ['axe','dagger','crossbow','hammer','staff','spear','sword','bow',null];
  for (const [i,race] of SPECIES_ART_INDICES.entries()) {
    for (const small of [true,false]) {
      const geometry = sculpt({ race, style:'wizard', primary: weapons[i], secondary:'shield',
        paint: { hair:'braid', beard:'long', physique:'stout', height:'tall', pose:'advance' } },small);
      assert.ok(Number.isFinite(geometry.boundingSphere.radius));
      for (const attr of Object.values(geometry.attributes)) assert.ok(attr.array.every(Number.isFinite));
      assert.ok(geometry.index.count/3 <= (small ? 5000 : 30000), race);
      geometry.dispose();
    }
  }
});

test('la pintura de la peana y la ropa no cambia las dimensiones de la escultura', () => {
  const a = sculpt({ race:'elf', style:'ranger' },true);
  const b = sculpt({ race:'elf', style:'ranger', paint:{ base:'snow', cloth:'wine' } },true);
  assert.deepEqual(a.attributes.position.array,b.attributes.position.array);
  assert.notDeepEqual(a.attributes.color.array,b.attributes.color.array);
  a.dispose();
  b.dispose();
});
