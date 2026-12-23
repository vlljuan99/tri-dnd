// Perfil de la caldera. El eje +Y apunta hacia el hocico. Las coordenadas
// son relativas al pivote, independientes de la malla, la cámara y la animación.
import { wallBlocksStep } from './walls.js';

export const titanScale = 3.6;
// Tamaños que puede elegir el DM. El titánico es el perfil original.
export const dragonSizes = { joven: .5, adulto: .75, titanico: 1 };
// Altura del cuerpo en casillas: quien vuele justo encima sigue a su alcance.
export const bodyHeight = 2;
const poses = new Map();

function buildPose(turn) {
  const cells = new Map();
  function mark(id, x, y, solid = true) {
    for (let i = 0; i < turn; i++) [x, y] = [y, -x];
    cells.set(x + ',' + y, { id, x, y, solid });
  }
  function oval(id, cx, cy, rx, ry) {
    for (let x = Math.ceil(cx-rx); x <= cx+rx; x++) {
      for (let y = Math.ceil(cy-ry); y <= cy+ry; y++) {
        if (((x-cx)/rx)**2 + ((y-cy)/ry)**2 <= 1) mark(id, x, y);
      }
    }
  }
  // Filas de membrana elevada. En la proyección manda el cuerpo que hay debajo.
  for (const sign of [-1, 1]) {
    const rows = [[6,11],[5,13],[4,15],[3,16],[3,16],[3,15],[2,13],[2,11],[2,9]];
    rows.forEach(([min,max], i) => {
      for (let x = min; x <= max; x++) mark(sign < 0 ? 'leftWing' : 'rightWing', sign*x, i-8, false);
    });
  }
  // La cola vuelve sobre su flanco derecho y se estrecha en la punta.
  for (let i = 0; i <= 48; i++) {
    const t = i / 48, angle = 3.86*t;
    const r = 1.65 - .9*t;
    oval('tail', 3.64*(1-Math.cos(angle)), -3.35-5.54*Math.sin(angle)-2.09*t, r, r);
  }
  oval('torso', 0, 0, 2.85, 4.65);
  oval('head', 0, 7, 1.65, 3);
  for (const sign of [-1, 1]) {
    const side = sign < 0 ? 'Left' : 'Right';
    oval('front'+side, sign*3.3, 3.6+sign*.55, 1.4, 1.85);
    oval('hind'+side, sign*3.3, -3.1-sign*.45, 1.4, 1.7);
  }
  return [...cells.values()];
}

// Los tamaños menores muestrean la silueta completa sin girar. Así conservan
// las mismas zonas, los huecos y las casillas bajo las alas.
function scalePose(turn, scale) {
  const full = new Map(buildPose(0).map((c) => [c.x + ',' + c.y, c]));
  const all = [];
  for (let x = -17; x <= 17; x++) {
    for (let y = -17; y <= 17; y++) {
      const source = full.get(Math.round(x/scale) + ',' + Math.round(y/scale));
      if (!source) continue;
      let [px, py] = [x, y];
      for (let i = 0; i < turn; i++) [px, py] = [py, 0-px];
      all.push({ ...source, x: px, y: py });
    }
  }
  const zones = {};
  for (const c of all) (zones[c.id] ??= []).push([c.x, c.y]);
  return { all, zones };
}

export function footprint(facing, size = 'titanico') {
  if (!Number.isInteger(facing) || facing < 0 || facing > 3) return null;
  const key = facing + size;
  if (!poses.has(key)) poses.set(key, scalePose(facing, dragonSizes[size] ?? 1));
  return poses.get(key);
}

/** Silueta de un cuerpo con su orientación y su tamaño. Null sin huella. */
export function bodyPose(body) {
  return body ? footprint(body.facing, body.size) : null;
}

/** Distancia del centro a la punta del hocico. */
export function snoutReach(size) {
  return Math.max(...footprint(0, size).zones.head.map(([, y]) => y));
}

export function zoneCells(anchor, pose, id) {
  const altitude = anchor.altitude ?? 0;
  return pose.zones[id].map(([dx,dy]) => ({ x: anchor.x + dx, y: anchor.y + dy, altitude, tall: bodyHeight }));
}

export function touchesArea(anchor, pose, keys) {
  return pose ? pose.all.some(c => keys.has((anchor.x+c.x)+','+(anchor.y+c.y))) : keys.has(anchor.x+','+anchor.y);
}

export function fitsDragon(ctx, at, facing, from = at) {
  return footprint(facing, ctx.size).all.every(({x,y,solid}) => {
    const key = (at.x+x)+','+(at.y+y);
    return ctx.walkable.has(key) && !(solid && ctx.occupied.has(key)) &&
      !wallBlocksStep(ctx.walls, from.x+x, from.y+y, at.x+x, at.y+y);
  });
}

// Barrer un cuarto de vuelta en pasos de menos de una casilla. Las alas
// pueden pasar por encima de otra criatura, pero nunca cruzan una pared.
export function canTurn(ctx, at, facing, dir) {
  const steps = 32;
  for (const c of footprint(facing, ctx.size).all) {
    let x = at.x+c.x, y = at.y+c.y;
    for (let i = 1; i <= steps; i++) {
      const angle = dir*i*Math.PI/(2*steps);
      const nx = at.x + Math.round(c.x*Math.cos(angle)+c.y*Math.sin(angle));
      const ny = at.y + Math.round(c.y*Math.cos(angle)-c.x*Math.sin(angle));
      const key = nx+','+ny;
      if (!ctx.walkable.has(key) || (c.solid && ctx.occupied.has(key)) ||
          wallBlocksStep(ctx.walls,x,y,nx,ny)) return false;
      x = nx;
      y = ny;
    }
  }
  return true;
}
