import test from 'node:test';
import assert from 'node:assert/strict';
import { enemyVisual, isPrimordialToken } from './enemies.js';
import { sculpt } from './sculpt.js';
import { rigFigure, poseFigure } from './motion.js';

const dragon = enemyVisual('Dragón primordial');

test('solo el nombre público activa el Primordial sin reemplazar otros dragones', () => {
  assert.equal(dragon.creature, 'primordial');
  assert.equal(enemyVisual('Primordial Dragon').creature, 'primordial');
  assert.equal(enemyVisual('Dragón rojo').creature, 'dragon');
  const token = { visible: true, kind: 'enemigo', name: 'Dragón Primordial' };
  assert.ok(isPrimordialToken(token));
  assert.ok(!isPrimordialToken({ ...token, visible: false }));
  assert.ok(!isPrimordialToken({ ...token, name: 'Sombra', monsterIndex: 'primordial-dragon' }));
  assert.ok(!isPrimordialToken({ ...token, kind: 'objeto' }));
});

test('la malla de combate ahorra geometría conservando los huesos del Primordial', () => {
  const models = [sculpt(dragon), sculpt(dragon, true)];
  assert.deepEqual(models[0].userData.joints, models[1].userData.joints);
  assert.ok(models[1].index.count < models[0].index.count * 0.5);
  for (const [i, g] of models.entries()) {
    const n = g.attributes.position.count;
    assert.ok(g.index.count / 3 <= (i ? 14000 : 42000));
    assert.ok(g.index.array.every((v) => v < n));
    assert.equal(g.groups.length, 0);
    for (const attr of Object.values(g.attributes)) {
      assert.equal(attr.count, n);
      assert.ok(attr.array.every(Number.isFinite));
    }
    const rig = rigFigure(g);
    assert.ok(g.attributes.skinIndex.array.every((j) => j < rig.skeleton.bones.length));
    const bone = (name) => rig.byName.get(name).bone;
    assert.equal(bone('jaw').parent, bone('head'));
    assert.equal(bone('tail11').parent, bone('tail10'));
    poseFigure(rig, dragon, { attack: 0.5, walk: 0.6, stride: 1.2 }, 1.6);
    assert.ok(bone('jaw').rotation.x > 0.5);
    assert.ok(bone('wing1').rotation.z * bone('wing-1').rotation.z < 0);
    rig.root.updateMatrixWorld(true);
    rig.skeleton.update();
    assert.ok(rig.skeleton.boneMatrices.every(Number.isFinite));
    poseFigure(rig, dragon, {});
    assert.ok(bone('jaw').rotation.x < 0.15);
    rig.skeleton.dispose();
    g.dispose();
  }
});
