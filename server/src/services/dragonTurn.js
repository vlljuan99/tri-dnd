import { footprint, bodyPose, canTurn, fitsDragon, zoneCells } from './dragonFootprint.js';
import { normalizeEnemyAttacks } from './enemyAi.js';
import { gridDistance, rangeValidation } from './combatGeometry.js';
import { lineOfSightFor } from './vision.js';
import { breathCells } from './dragonBreath.js';

const distance = gridDistance;
const key = p => p.x+','+p.y;

// La misma selección para la planificación y para la comprobación al gastar la acción.
export function attackOrigin(at, body, origins, target, geometry, visible) {
  const pose = bodyPose(body);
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

/**
 * Cuánto atrae cada PJ al director. El equilibrado recuerda quién le ha hecho
 * más daño, el cazador busca al más herido y el territorial, al más cercano. En
 * Furia todos van a por quien más daño ha hecho.
 */
export function interest(dragon, target) {
  const total = Object.values(dragon.threat ?? {}).reduce((sum, n) => sum + n, 0);
  const memory = total ? (dragon.threat[target.id] ?? 0) / total : 0;
  if (dragon.phase === 3) return memory * 15;
  if (dragon.personality === 'cazador') return (1 - target.hpCurrent / (target.hpMax || 1)) * 15;
  return dragon.personality === 'territorial' ? 0 : memory * 8;
}

// La caldera es una sala llana de coste uniforme. Explorar solo el presupuesto
// del turno y validar la silueta completa en cada paso, incluido el giro inicial.
export function decideDragonTurn(context, dragon, budget) {
  const { attacker, targets, rooms, doors } = context;
  const occupied = new Set(context.occupied);
  occupied.delete(key(attacker));
  const { size } = dragon;
  const altitude = attacker.altitude ?? 0;
  const ctx = { ...context, occupied, size };
  // En un vuelo corto recorre el aire, pero solo cuenta dónde podría posarse.
  const ground = context.landing && { ...ctx, occupied: context.landing };
  const visible = lineOfSightFor(rooms, doors);
  // Con el gran aliento listo lo prepara en cuanto un PJ queda en su zona, sin
  // moverse del sitio. Como mucho gira antes un cuarto de vuelta.
  if (!ground && dragon.breath?.ready && !attacker.actionUsed) {
    for (const dir of [0, -1, 1]) {
      if (dir && (budget < 1 || !canTurn(ctx, attacker, dragon.facing, dir))) continue;
      const facing = (dragon.facing + dir + 4) % 4;
      const zone = new Set(breathCells(attacker, { facing, size }, rooms, doors).map(key));
      const target = targets.filter((t) => zone.has(key(t))).sort((a, b) => interest(dragon, b) - interest(dragon, a))[0];
      if (target) return { breath: true, target, attack: null, facing, path: [],
        destination: { x: attacker.x, y: attacker.y }, moveCost: Math.abs(dir) };
    }
  }
  const attacks = normalizeEnemyAttacks(dragon).map((attack,i) =>
    ({ ...attack, origins: dragon.actions[i].origins })).sort((a,b) => b.expectedDamage-a.expectedDamage);
  const queue = [{ x: attacker.x, y: attacker.y, altitude, facing: dragon.facing, cost: 0, path: [] }];
  const seen = new Set(queue.map(p => key(p)+','+p.facing));
  let best;
  for (const cell of queue) {
    if (best?.attack && best.moveCost < cell.cost) break;
    const stands = !ground || fitsDragon(ground, cell, cell.facing);
    const at = ground ? { ...cell, altitude: 0 } : cell;
    if (stands) for (const target of targets) {
      const attack = attacks.find(a => attackOrigin(at, { facing: cell.facing, size }, a.origins, target, a.geometry, visible));
      const gap = Math.min(...attacks.flatMap(a => a.origins.flatMap(origin =>
        zoneCells(at, footprint(cell.facing, size), origin).map(p => distance(p,target)))));
      const score = (attack ? -1000 + cell.cost * 20 - attack.expectedDamage : gap + cell.cost/100) - interest(dragon, target);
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
      queue.push({ ...next, altitude, facing: cell.facing, cost: cell.cost+1, path: [...cell.path, next] });
    }
  }
  return best;
}
