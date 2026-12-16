import { worldToGrid, gridToWorld } from './grid.js';
import { cellKey } from './cells.js';
import { cellGroundY } from './elevation.js';
import { findBoardPath } from './pathfinding.js';
import { flightDuration } from './projectiles.js';

// Solo la presentación. Reconstruimos el mismo recorrido que en la vista
// previa con las salas disponibles en esta planta. Los saltos largos del DM
// y los cambios sin camino se colocan directamente en su destino.
export function tokenWalk(board, start, end, now) {
  const { gridSize, walkable, walls, elevation } = board;
  const from = worldToGrid(start, gridSize);
  const to = worldToGrid(end, gridSize);
  if (!walkable.has(cellKey(from.col, from.row)) ||
      Math.max(Math.abs(from.col - to.col), Math.abs(from.row - to.row)) > 12) return null;
  const route = findBoardPath(walkable, from, to, 24, walls, elevation);
  if (!route?.path.length || route.path.length > 12) return null;
  const points = [from, ...route.path].map((cell) => ({
    ...gridToWorld(cell, gridSize),
    y: cellGroundY(elevation, cell.col, cell.row) + 0.12,
  }));
  const duration = Math.min(1150, 100 + 155 * route.path.length);
  return { points, start: now, duration };
}

const smooth = (t) => t * t * (3 - 2 * t);

// El desplazamiento horizontal sigue el camino. Al subir, la ficha gana
// altura antes del borde y, al bajar, conserva el apoyo hasta rebasarlo.
export function walkPose(walk, now, position) {
  const { points, start, duration } = walk;
  const t = Math.max(0, Math.min(1, (now - start) / duration)) * (points.length - 1);
  const index = Math.min(Math.floor(t), points.length - 2);
  const a = points[index];
  const b = points[index + 1];
  const phase = t - index;
  const step = phase * 0.72 + smooth(phase) * 0.28;
  const rise = b.y > a.y ? Math.min(1, step * 2) : Math.max(0, step * 2 - 1);
  position.x = a.x + (b.x - a.x) * step;
  position.z = a.z + (b.z - a.z) * step;
  position.y = a.y + (b.y - a.y) * smooth(rise);
  return Math.sin(Math.PI * phase);
}

// El fallo esquiva hacia el lado opuesto al desvío de flightPath. El
// impacto empuja en la dirección del ataque y vuelve a la misma casilla.
export function attackReaction(visual, source, target, gridSize) {
  const x = target.x - source.x;
  const z = target.z - source.z;
  const distance = Math.hypot(x, z);
  if (!distance) return null;
  const miss = visual.type === 'miss' && !visual.deflected;
  const delay = visual.spell ? 0 : visual.projectileKind
    ? flightDuration(distance / gridSize, visual.projectileKind) : 115;
  const strength = visual.deflected ? 0.1 : miss ? 0.34 : visual.critical ? 0.42 : 0.24;
  return {
    start: visual.createdAt + delay,
    dx: (miss ? -z : x) * strength / distance,
    dz: (miss ? x : z) * strength / distance,
    pause: visual.critical ? 85 : 0,
    duration: visual.critical ? 520 : 390,
  };
}

// El valor es el ya publicado en la mesa. No se estiman los PG del rival.
export function damageWeight(event) {
  const absorbed = typeof event.absorbed === 'number' ? event.absorbed : 0;
  const amount = Math.max(0, event.value - absorbed);
  return Math.min(1.32, 0.94 + Math.sqrt(amount) * 0.055 + (event.strong ? 0.12 : 0));
}

export function reactionWeight(reaction, now) {
  // Solo se retiene la pose del impacto. Dados, controles y reloj siguen.
  const age = now - reaction.start;
  const pause = Math.min(reaction.pause ?? 0, Math.max(0, age - reaction.duration * 0.22));
  const t = (age - pause) / reaction.duration;
  if (t <= 0 || t >= 1) return 0;
  return t < 0.22 ? 1 - (1 - t / 0.22) ** 2 : 1 - smooth((t - 0.22) / 0.78);
}
