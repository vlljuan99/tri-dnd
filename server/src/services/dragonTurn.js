import { footprint, canTurn, fitsDragon, zoneCells } from './dragonFootprint.js';
import { normalizeEnemyAttacks } from './enemyAi.js';
import { rangeValidation } from './combatGeometry.js';
import { lineOfSightFor } from './vision.js';
import { breathCells } from './dragonBreath.js';

const distance = (a,b) => Math.max(Math.abs(a.x-b.x), Math.abs(a.y-b.y));
const key = p => p.x+','+p.y;

// La misma selección para la planificación y para la comprobación al gastar la acción.
export function attackOrigin(at, facing, origins, target, geometry, visible) {
  const pose = footprint(facing);
  const candidates = origins.flatMap(id => zoneCells(at, pose, id));
  let nearest = null;
  let best = Infinity;
  for (const cell of candidates) {
    const d = distance(cell,target);
    if (d >= best || !rangeValidation(d, geometry).ok || !visible(cell, target)) continue;
    best = d;
    nearest = cell;
  }
  return nearest;
}

// La caldera es una sala llana de coste uniforme. Explorar solo el presupuesto
// del turno y validar la silueta completa en cada paso, incluido el giro inicial.
export function decideDragonTurn(context, dragon, budget) {
  const { attacker, targets, rooms, doors } = context;
  const occupied = new Set(context.occupied);
  occupied.delete(key(attacker));
  const ctx = { ...context, occupied };
  const visible = lineOfSightFor(rooms, doors);
  // Con el gran aliento listo lo prepara en cuanto un PJ queda en su zona, sin
  // moverse del sitio. Como mucho gira antes un cuarto de vuelta.
  if (dragon.breath?.ready && !attacker.actionUsed) {
    for (const dir of [0, -1, 1]) {
      if (dir && (budget < 1 || !canTurn(ctx, attacker, dragon.facing, dir))) continue;
      const facing = (dragon.facing + dir + 4) % 4;
      const zone = new Set(breathCells(attacker, facing, rooms, doors).map(key));
      const target = targets.find((t) => zone.has(key(t)));
      if (target) return { breath: true, target, attack: null, facing, path: [],
        destination: { x: attacker.x, y: attacker.y }, moveCost: Math.abs(dir) };
    }
  }
  const attacks = normalizeEnemyAttacks(dragon).map((attack,i) =>
    ({ ...attack, origins: dragon.actions[i].origins })).sort((a,b) => b.expectedDamage-a.expectedDamage);
  const queue = [{ x: attacker.x, y: attacker.y, facing: dragon.facing, cost: 0, path: [] }];
  const seen = new Set(queue.map(p => key(p)+','+p.facing));
  let best;
  for (const cell of queue) {
    if (best?.attack && best.moveCost < cell.cost) break;
    for (const target of targets) {
      const attack = attacks.find(a => attackOrigin(cell, cell.facing, a.origins, target, a.geometry, visible));
      const gap = Math.min(...attacks.flatMap(a => a.origins.flatMap(origin =>
        zoneCells(cell, footprint(cell.facing), origin).map(p => distance(p,target)))));
      const score = attack ? -1000 + cell.cost * 20 - attack.expectedDamage : gap + cell.cost/100;
      if (!best || score < best.score) best = {
        score, target, attack: attack ?? null, destination: {x: cell.x, y: cell.y},
        path: cell.path, moveCost: cell.cost, facing: cell.facing,
      };
    }
    if (cell.cost >= budget || best?.attack) continue;
    if (!cell.cost) {
      for (const dir of [-1,1]) {
        if (canTurn(ctx, cell, cell.facing, dir)) {
          const facing = (cell.facing+dir+4)%4;
          seen.add(key(cell)+','+facing);
          queue.push({ ...cell, facing, cost: 1 });
        }
      }
    }
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const next = { x: cell.x+dx, y: cell.y+dy };
      if (seen.has(key(next)+','+cell.facing) || !fitsDragon(ctx, next, cell.facing, cell)) continue;
      if (dx && dy && (!fitsDragon(ctx, {x:next.x,y:cell.y},cell.facing,cell) ||
          !fitsDragon(ctx, {x:cell.x,y:next.y},cell.facing,cell))) continue;
      seen.add(key(next)+','+cell.facing);
      queue.push({ ...next, facing: cell.facing, cost: cell.cost+1, path: [...cell.path, next] });
    }
  }
  return best;
}
