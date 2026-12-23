import { gridDistance } from './combatGeometry.js';
import { bodyPose, zoneCells } from './dragonFootprint.js';
import { wallBlocksStep } from './walls.js';

// Maniobras del Primordial. Son siempre explícitas: andar, girar o animarse no
// hace daño a nadie. Afectan por igual a los dos bandos. Homebrew de #163, con
// cifras de prueba. `points` es su coste como acción legendaria.
const frontLegs = ['frontLeft', 'frontRight'];
export const maneuvers = {
  empujar: { name: 'Empellón', lost: 'Necesita una pata delantera', parts: ['head', ...frontLegs], needs: frontLegs, reach: 2, ability: 'str',
    dice: '2d6', type: 'bludgeoning', push: 2, action: true,
    desc: 'Empuja 10 pies a todo lo que tenga delante' },
  aplastar: { name: 'Pisotón', lost: 'Patas inutilizadas', parts: [...frontLegs, 'hindLeft', 'hindRight'], reach: 1, ability: 'dex',
    dice: '4d6', type: 'bludgeoning', prone: true, grounded: true, action: true, points: 2,
    desc: 'Aplasta y derriba a quien esté junto a una pata' },
  coletazo: { name: 'Coletazo', lost: 'Cola inutilizada', parts: ['tail'], reach: 2, ability: 'dex',
    dice: '2d6', type: 'bludgeoning', prone: true, points: 1,
    desc: 'Barre y derriba alrededor de la cola' },
  vendaval: { name: 'Vendaval', lost: 'Necesita las dos alas', parts: ['leftWing', 'rightWing'], all: true, reach: 2, ability: 'str',
    dice: '2d6', type: 'thunder', push: 2, points: 2,
    desc: 'Bate las alas y aleja lo que haya debajo' },
};
export const maneuverDc = 15;

function workingParts(body, spec) {
  const alive = (id) => body.wounds[id] !== 0;
  const parts = spec.parts.filter(alive);
  if (body.stunned || (spec.all && parts.length < spec.parts.length)) return [];
  return spec.needs && !spec.needs.some(alive) ? [] : parts;
}

/** Maniobras que permite el cuerpo ahora mismo, según sus partes y su altura. */
export function availableManeuvers(body, altitude = 0) {
  return maneuverOptions(body, altitude).filter((option) => !option.blocked);
}

/** Todas las maniobras, con el motivo que impide usar cada una. */
export function maneuverOptions(body, altitude = 0) {
  return Object.entries(maneuvers).map(([id, spec]) => {
    let blocked = null;
    if (body.stunned) blocked = 'Caído hasta acabar su próximo turno';
    else if (!workingParts(body, spec).length) blocked = spec.lost;
    else if (spec.grounded && altitude > 0) blocked = 'Solo desde el suelo';
    return { id, ...spec, blocked };
  });
}

/** Criaturas alcanzadas y la casilla del cuerpo desde la que sale cada golpe. */
export function maneuverTargets(at, body, id, creatures) {
  const spec = maneuvers[id];
  const pose = bodyPose(body);
  // El cuerpo mide desde el suelo de la casilla hasta su altura.
  if (!spec || !pose || (spec.grounded && at.altitude > 0)) return [];
  const cells = workingParts(body, spec).flatMap((part) => zoneCells(at, pose, part));
  return creatures.flatMap((creature) => {
    let from = null;
    let best = spec.reach + 1;
    for (const cell of cells) {
      const d = gridDistance(cell, creature);
      if (d < best) [from, best] = [cell, d];
    }
    return from ? [{ creature, from }] : [];
  });
}

/**
 * Recorrido de un empujón en línea recta desde el cuerpo. Se detiene ante la
 * primera casilla ocupada o infranqueable y devuelve cuántas quedaron sin
 * recorrer, que se pagan como choque.
 */
export function pushPath({ walkable, walls, occupied }, from, at, squares) {
  let [dx, dy] = [Math.sign(at.x - from.x), Math.sign(at.y - from.y)];
  if (!dx && !dy) dy = 1;
  const path = [];
  let cell = { x: at.x, y: at.y };
  while (path.length < squares) {
    const next = { x: cell.x + dx, y: cell.y + dy };
    const key = `${next.x},${next.y}`;
    if (!walkable.has(key) || occupied.has(key) || wallBlocksStep(walls, cell.x, cell.y, next.x, next.y)) break;
    path.push(next);
    cell = next;
  }
  return { path, blocked: squares - path.length };
}

/** Casilla libre más próxima para quien queda debajo de un cuerpo que cae. */
export function nearestFree({ walkable, occupied }, at, limit = 14) {
  for (let r = 0; r <= limit; r++) {
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const key = `${at.x + dx},${at.y + dy}`;
      if (walkable.has(key) && !occupied.has(key)) return { x: at.x + dx, y: at.y + dy };
    }
  }
  return null;
}

/** La IA prefiere una maniobra cuando rinde más que su mejor ataque. */
export function chooseManeuver(at, body, creatures, { attackDamage = 0, legendary = null, bias = 1, minFoes = 1 } = {}) {
  const average = (dice) => { const [n, s] = dice.split('d').map(Number); return n * (s + 1) / 2; };
  let best = null;
  for (const spec of availableManeuvers(body, at.altitude ?? 0)) {
    if (legendary == null ? !spec.action : !spec.points || spec.points > legendary) continue;
    const hit = maneuverTargets(at, body, spec.id, creatures);
    const foes = hit.filter(({ creature }) => creature.foe).length;
    const score = average(spec.dice) * 0.75 * (foes - (hit.length - foes)) * bias;
    if (foes >= minFoes && score > attackDamage * 0.65 && (!best || score > best.score)) best = { id: spec.id, score };
  }
  return best?.id ?? null;
}
