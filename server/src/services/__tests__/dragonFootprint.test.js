import test from 'node:test';
import assert from 'node:assert/strict';
import { footprint, canTurn, fitsDragon, touchesArea } from '../dragonFootprint.js';
import { decideDragonTurn } from '../dragonTurn.js';
import { primordial } from '../primordial.js';
import { buildWalkableGrid } from '../pathfinding.js';

const anchor = {x:24,y:18};
function arena() {
  const rooms = [{x:0,y:0,width:48,height:40}];
  return { rooms, walkable:buildWalkableGrid(rooms), walls:new Set(), occupied:new Set(), doors:[], attacker:anchor };
}

test('la cola vuelve sobre sí misma, hay huecos y las áreas cuentan al dragón una sola vez', () => {
  const pose = footprint(0);
  assert.equal(footprint(undefined), null);
  assert.equal(Object.keys(pose.zones).length,9);
  assert.ok(pose.zones.tail.some(([x,y]) => x >= 6 && y >= -4));
  assert.equal(touchesArea(anchor,pose,new Set(['10,27'])),false);
  assert.equal(touchesArea(anchor,pose,new Set(['10,13','11,13','24,28'])),true);
  assert.equal(touchesArea(anchor,pose,new Set(['28,7'])),true);
  assert.equal(touchesArea(anchor,footprint(1),new Set(['34,18'])),true);
  assert.ok(footprint(1).zones.head.some(([x,y]) => x === 10 && y === 0));
});

test('la huella completa no atraviesa paredes ni pisa fichas al trasladarse o girar', () => {
  const ctx=arena();
  const next={x:24,y:19};
  assert.ok(canTurn(ctx,anchor,0,1));
  assert.ok(fitsDragon(ctx,next,0,anchor));
  assert.ok(!fitsDragon(ctx,{x:10,y:15},0));
  ctx.occupied.add('10,13');
  assert.ok(fitsDragon(ctx,anchor,0));
  ctx.occupied.add('24,29');
  assert.ok(!fitsDragon(ctx,next,0,anchor));
  ctx.occupied.add('31,25');
  assert.ok(!canTurn(ctx,anchor,0,1));
  ctx.occupied.clear();
  ctx.walls.add('h:24,29');
  assert.ok(!fitsDragon(ctx,next,0,anchor));
  ctx.walls.add('v:25,28');
  assert.ok(!canTurn(ctx,anchor,0,1));
});

test('la IA paga el giro, respeta el presupuesto y no confunde la cola con la mandíbula', () => {
  const ctx=arena();
  ctx.targets=[{x:24,y:4}];
  ctx.occupied.add('24,4');
  const body=primordial({primordial_parts:'{"facing":0}'});
  const fixed=decideDragonTurn(ctx,body,0);
  assert.equal(fixed.attack,null);
  const turn=decideDragonTurn(ctx,body,1);
  assert.equal(turn.moveCost,1);
  assert.notEqual(turn.facing,0);
  assert.equal(turn.attack.name,'Aleteo');
});
