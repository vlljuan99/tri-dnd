import test from 'node:test';
import assert from 'node:assert/strict';
import { enemyVisual } from './enemies.js';
import { sculpt } from './sculpt.js';
import { poseFigure, previewMotion, rigFigure } from './motion.js';

test('el paso alterna piernas y brazos, el equipo sigue la mano y la peana permanece fija', () => {
  const visual = { race:'dwarf', style:'fighter', primary:'sword', secondary:'shield' };
  const geometry = sculpt(visual);
  const rig = rigFigure(geometry);
  const joint = (name) => rig.byName.get(name).bone;
  poseFigure(rig,visual,previewMotion(.625,visual));
  assert.ok(joint('hip1').rotation.x * joint('hip-1').rotation.x < 0);
  assert.ok(joint('arm1').rotation.x * joint('hip1').rotation.x < 0);
  poseFigure(rig,visual,previewMotion(2.2,visual));
  assert.ok(joint('hand-1').rotation.x > .5);
  assert.equal(joint('hand-1').parent, joint('elbow-1'));
  assert.equal(joint('elbow-1').parent, joint('arm-1'));
  assert.equal(rig.root.rotation.x,0);
  poseFigure(rig,visual,{});
  for (const bone of rig.skeleton.bones) assert.equal(bone.quaternion.w,1);
  rig.skeleton.dispose();
  geometry.dispose();
});

test('las criaturas públicas generan articulaciones válidas también para nombres sin modelo propio', () => {
  const names = ['Lobo','Araña','Dragón','Bandido arquero','Esqueleto','Mefito de magma','Azer guardián',
    'Ghoul','Vhorra, la Escoria Roja','Caballero','Trasgo','Orco','Cultista','Figura extraña'];
  for (const name of names) {
    const visual = enemyVisual(name);
    const geometry = sculpt(visual,true);
    const rig = rigFigure(geometry);
    assert.ok(geometry.attributes.skinIndex.array.every((i) => i < rig.skeleton.bones.length), name);
    assert.ok(geometry.index.count/3 <= 5000,name);
    for (const kind of ['melee','ranged','cast']) {
      poseFigure(rig,visual,{kind,attack:.48,walk:.6,stride:1.8,recoil:.1});
      rig.root.updateMatrixWorld(true);
      rig.skeleton.update();
      assert.ok(rig.skeleton.boneMatrices.every(Number.isFinite), name);
    }
    geometry.dispose();
    rig.skeleton.dispose();
  }
  assert.equal(enemyVisual('Bandido arquero').primary,'bow');
  assert.equal(enemyVisual('Figura extraña').creature,'bandit');
});
