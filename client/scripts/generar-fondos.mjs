// Dibuja los fondos incluidos de los mapas del mundo (client/public/fondos).
// Todo sale de este código, sin imágenes de partida ni servicios externos, y
// cada semilla da siempre el mismo dibujo:
//   node client/scripts/generar-fondos.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/fondos');
const W = 1500;
const H = 1000;
const STEP = 10;
const r1 = (value) => Math.round(value * 10) / 10;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (value) => Math.min(1, Math.max(0, value));

const INK = '#4b3a28';
const LAND = '#d9c598';
const SEA = '#93a8a0';

function randomFrom(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Ruido de valor con varias octavas, entre -1 y 1
function noiseFrom(seed) {
  const hash = (x, y) => randomFrom((x * 374761393 + y * 668265263 + seed * 1274126177) | 0)();
  const smooth = (t) => t * t * (3 - 2 * t);
  const single = (x, y) => {
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [smooth(x - ix), smooth(y - iy)];
    return lerp(lerp(hash(ix, iy), hash(ix + 1, iy), fx), lerp(hash(ix, iy + 1), hash(ix + 1, iy + 1), fx), fy) * 2 - 1;
  };
  return (x, y, size = 300, octaves = 5) => {
    let [sum, weight, total] = [0, 1, 0];
    for (let octave = 0; octave < octaves; octave += 1) {
      sum += single((x / size) * 2 ** octave + octave * 17, (y / size) * 2 ** octave) * weight;
      total += weight;
      weight *= 0.5;
    }
    return (sum / total) * 1.6;
  };
}

// Contornos cerrados de `field(x, y) > level` (cuadrados en marcha)
function contours(field, level) {
  const [cols, rows] = [W / STEP + 3, H / STEP + 3];
  const at = (i, j) => (i <= 0 || j <= 0 || i >= cols - 1 || j >= rows - 1 ? -9 : field((i - 1) * STEP, (j - 1) * STEP) - level);
  const grid = Array.from({ length: cols }, (_, i) => Array.from({ length: rows }, (_, j) => at(i, j)));
  const next = new Map();
  const cut = (i1, j1, i2, j2) => {
    const [a, b] = [grid[i1][j1], grid[i2][j2]];
    const t = a / (a - b);
    return [(lerp(i1, i2, t) - 1) * STEP, (lerp(j1, j2, t) - 1) * STEP];
  };
  for (let i = 0; i < cols - 1; i += 1) {
    for (let j = 0; j < rows - 1; j += 1) {
      const corners = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      const edges = corners.map((corner, side) => {
        const other = corners[(side + 1) % 4];
        const [a, b] = [grid[corner[0]][corner[1]] > 0, grid[other[0]][other[1]] > 0];
        if (a === b) return null;
        const key = side === 0 ? `h${i},${j}` : side === 1 ? `v${i + 1},${j}` : side === 2 ? `h${i},${j + 1}` : `v${i},${j}`;
        return { key, enters: b, point: cut(...corner, ...other) };
      });
      // Cada entrada se une a la salida siguiente: la tierra queda a un lado
      for (let side = 0; side < 4; side += 1) {
        if (!edges[side]?.enters) continue;
        for (let ahead = 1; ahead < 4; ahead += 1) {
          const exit = edges[(side + ahead) % 4];
          if (exit && !exit.enters) {
            next.set(exit.key, { to: edges[side].key, point: exit.point });
            break;
          }
        }
      }
    }
  }
  const loops = [];
  while (next.size) {
    let key = next.keys().next().value;
    const loop = [];
    while (next.has(key)) {
      const { to, point } = next.get(key);
      next.delete(key);
      loop.push(point);
      key = to;
    }
    if (loop.length > 7) loops.push(loop);
  }
  return loops;
}

// Curva suave por los puntos medios
function curve(points, closed) {
  const middle = (a, b) => `${r1((a[0] + b[0]) / 2)} ${r1((a[1] + b[1]) / 2)}`;
  const at = (point) => `${r1(point[0])} ${r1(point[1])}`;
  if (closed) {
    const last = points[points.length - 1];
    return `M${middle(last, points[0])}${points.map((point, i) => `Q${at(point)} ${middle(point, points[(i + 1) % points.length])}`).join('')}Z`;
  }
  const inner = points.slice(1, -1).map((point, i) => `Q${at(point)} ${i === points.length - 3 ? at(points[points.length - 1]) : middle(point, points[i + 2])}`);
  return `M${at(points[0])}${inner.join('')}`;
}

const outline = (field, level) => contours(field, level).map((loop) => curve(loop.filter((_, i) => i % 2 === 0), true)).join('');

// Puntos repartidos sin amontonarse
function scatter(random, gap, accept) {
  const points = [];
  for (let tries = 0; tries < 9000; tries += 1) {
    const point = [random() * W, random() * H];
    if (points.every(([x, y]) => Math.hypot(x - point[0], (y - point[1]) * 1.4) > gap) && accept(...point)) points.push(point);
  }
  return points.sort((a, b) => a[1] - b[1]);
}

// Ríos: caminos más baratos hasta el agua, cuesta abajo siempre que se puede
function rivers(height, sources, wander) {
  const cell = 20;
  const [cols, rows] = [W / cell + 1, H / cell + 1];
  const id = (i, j) => j * cols + i;
  const cost = new Float64Array(cols * rows).fill(Infinity);
  const parent = new Int32Array(cols * rows).fill(-1);
  const queue = [];
  for (let i = 0; i < cols; i += 1) {
    for (let j = 0; j < rows; j += 1) {
      if (height(i * cell, j * cell) < 0) {
        cost[id(i, j)] = 0;
        queue.push(id(i, j));
      }
    }
  }
  while (queue.length) {
    let best = 0;
    for (let k = 1; k < queue.length; k += 1) if (cost[queue[k]] < cost[queue[best]]) best = k;
    const [node] = queue.splice(best, 1);
    const [i, j] = [node % cols, Math.floor(node / cols)];
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const [ni, nj] = [i + di, j + dj];
      if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
      const total = cost[node] + Math.hypot(di, dj) * (0.05 + Math.max(0, height(ni * cell, nj * cell)) ** 2 + clamp(wander(ni * cell, nj * cell, 90, 2) + 0.6) * 0.5);
      if (total < cost[id(ni, nj)] - 1e-9) {
        if (cost[id(ni, nj)] === Infinity) queue.push(id(ni, nj));
        cost[id(ni, nj)] = total;
        parent[id(ni, nj)] = node;
      }
    }
  }
  return sources.map(([x, y]) => {
    const points = [];
    for (let node = id(Math.round(x / cell), Math.round(y / cell)); node !== -1; node = parent[node]) {
      const [px, py] = [(node % cols) * cell, Math.floor(node / cols) * cell];
      points.push([px + Math.sin(py / 23) * 7, py + Math.cos(px / 19) * 7]);
    }
    return points;
  }).filter((points) => points.length > 6);
}

const SYMBOLS = `
<symbol id="monte" viewBox="0 0 60 50" overflow="visible"><path d="M2 48Q14 30 27 4Q32 10 36 20Q44 32 58 48Z" fill="#c9b283"/><path d="M27 4Q26 20 32 27Q29 38 34 48H58Q44 32 36 20Q32 10 27 4Z" fill="#8f7a56" opacity=".75"/><path d="M2 48Q14 30 27 4Q32 10 36 20Q44 32 58 48M27 4Q26 20 32 27M16 30L13 40M21 24L19 33" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/></symbol>
<symbol id="loma" viewBox="0 0 40 20" overflow="visible"><path d="M2 18Q18 -6 38 18" fill="#cdb988" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/><path d="M24 9Q30 12 32 17" fill="none" stroke="${INK}" stroke-width="1"/></symbol>
<symbol id="arbol" viewBox="0 0 20 26" overflow="visible"><path d="M10 18V25" stroke="${INK}" stroke-width="1.8"/><path d="M10 1Q17 3 16 9Q20 15 14 18Q10 21 6 18Q0 15 4 9Q3 3 10 1Z" fill="#8a955f" stroke="${INK}" stroke-width="1.2"/><path d="M12 4Q16 9 12 17Q18 15 16 9Q16 5 12 4Z" fill="#66714a" opacity=".7"/></symbol>`;

const useSymbol = (name, [x, y], width, ratio) =>
  `<use href="#${name}" x="${r1(x - width / 2)}" y="${r1(y - width * ratio)}" width="${r1(width)}" height="${r1(width * ratio)}"/>`;

const compass = (x, y) => `<g transform="translate(${x} ${y})" stroke="${INK}" fill="none" stroke-width="1.6" opacity=".8"><circle r="34"/><circle r="28" stroke-width=".8"/><path d="M0 -52L7 -7L52 0L7 7L0 52L-7 7L-52 0L-7 -7Z" fill="${LAND}"/><path d="M0 -52L7 -7L0 0ZM52 0L7 7L0 0ZM0 52L-7 7L0 0ZM-52 0L-7 -7L0 0Z" fill="${INK}" stroke="none"/></g>`;

// Papel envejecido, bordes oscuros y marco
function sheet({ base, body, defs = '', frame = INK }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<!-- Generado por client/scripts/generar-fondos.mjs -->
<defs>${defs}
<filter id="papel" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".012 .016" numOctaves="4" seed="4"/><feColorMatrix values="0 0 0 0 .25 0 0 0 0 .17 0 0 0 0 .08 .9 .5 0 0 -.52"/></filter>
<radialGradient id="borde" cx=".5" cy=".5" r=".75"><stop offset=".55" stop-color="#2a1c0d" stop-opacity="0"/><stop offset="1" stop-color="#2a1c0d" stop-opacity=".5"/></radialGradient></defs>
<rect width="${W}" height="${H}" fill="${base}"/>
${body}
<rect width="${W}" height="${H}" filter="url(#papel)" opacity=".55"/>
<rect width="${W}" height="${H}" fill="url(#borde)"/>
<rect x="14" y="14" width="${W - 28}" height="${H - 28}" fill="none" stroke="${frame}" stroke-width="3" opacity=".7"/>
<rect x="22" y="22" width="${W - 44}" height="${H - 44}" fill="none" stroke="${frame}" stroke-width="1" opacity=".7"/>
</svg>
`;
}

// Mapa de tierras: `shape` dice la altura base y el ruido hace el resto
function lands({ seed, shape, peaks = 0.52, forest = 0.18, riverCount = 4, rose }) {
  const noise = noiseFrom(seed);
  const random = randomFrom(seed * 7919);
  const height = (x, y) => shape(x, y) + noise(x, y, 330) * 0.62;
  const ridge = (x, y) => clamp(height(x, y) * 1.4) * (1 - Math.abs(noise(x + 900, y, 420, 3)) * 1.7);
  const inside = (x, y) => x > 50 && y > 70 && x < W - 50 && y < H - 40;
  const summits = scatter(random, 46, (x, y) => inside(x, y) && height(x, y) > 0.16 && ridge(x, y) > peaks);
  const sources = summits.filter((_, i) => i % 3 === 0).sort((a, b) => height(...b) - height(...a));
  const streams = [];
  for (const source of sources) {
    if (streams.length >= riverCount) break;
    if (streams.every((stream) => Math.hypot(stream[0][0] - source[0], stream[0][1] - source[1]) > 230)) {
      streams.push(...rivers(height, [source], noise));
    }
  }
  const clear = (x, y, gap) =>
    streams.every((stream) => stream.every(([a, b]) => Math.hypot(a - x, b - y) > gap)) &&
    summits.every(([a, b]) => Math.hypot(a - x, b - y) > gap * 1.7);
  const hills = scatter(random, 52, (x, y) => inside(x, y) && height(x, y) > 0.12 && ridge(x, y) > peaks - 0.2 && clear(x, y, 24));
  const trees = scatter(random, 19, (x, y) => inside(x, y) && height(x, y) > 0.08 && noise(x, y + 700, 240, 3) > forest && clear(x, y, 20));
  const pieces = [
    ...summits.map((point) => [point[1], useSymbol('monte', point, 52 + ridge(...point) * 34, 0.85)]),
    ...hills.map((point) => [point[1], useSymbol('loma', point, 36, 0.5)]),
    ...trees.map((point) => [point[1], useSymbol('arbol', point, 17 + random() * 4, 1.3)]),
  ].sort((a, b) => a[0] - b[0]);
  const coast = outline(height, 0);
  const water = [-0.05, -0.1, -0.16].map((level, i) =>
    `<path d="${outline(height, level)}" fill="none" stroke="#3f5a58" stroke-width="1.4" opacity="${0.55 - i * 0.16}"/>`);
  return sheet({
    base: SEA,
    defs: SYMBOLS,
    body: `${water.join('')}
<path d="${coast}" fill="${LAND}" fill-rule="evenodd" stroke="${INK}" stroke-width="3.2" stroke-linejoin="round"/>
<path d="${outline(height, 0.3)}" fill="#cfb882" fill-rule="evenodd" opacity=".55"/>
<path d="${outline(height, 0.55)}" fill="#bfa670" fill-rule="evenodd" opacity=".5"/>
${streams.map((stream) => `<path d="${curve(stream, false)}" fill="none" stroke="${INK}" stroke-width="6.5" stroke-linecap="round"/><path d="${curve(stream, false)}" fill="none" stroke="${SEA}" stroke-width="4" stroke-linecap="round"/>`).join('')}
${pieces.map(([, piece]) => piece).join('')}
${rose ? compass(...rose) : ''}`,
  });
}

function city(seed) {
  const noise = noiseFrom(seed);
  const random = randomFrom(seed * 7919);
  const [cx, cy] = [760, 470];
  const wallAt = (angle, scale = 1) => {
    const radius = (370 + noise(Math.cos(angle) * 200, Math.sin(angle) * 200, 160, 2) * 45) * scale;
    return [cx + Math.cos(angle) * radius * 1.32, cy + Math.sin(angle) * radius];
  };
  const riverX = (y) => 1010 + noise(40, y, 260, 2) * 110;
  const inWall = (x, y, scale) => {
    const [wx, wy] = wallAt(Math.atan2(y - cy, (x - cx) / 1.32), scale);
    return Math.hypot(x - cx, y - cy) < Math.hypot(wx - cx, wy - cy);
  };
  const gates = [0.06, 1.62, 3.2, 4.66];
  const roads = gates.map((angle) => [[cx, cy], wallAt(angle, 0.55), wallAt(angle), wallAt(angle + 0.08, 1.7), wallAt(angle + 0.05, 2.6)]);
  const nearRoad = (x, y) => roads.some((road) => road.slice(1).some((end, i) => {
    const start = road[i];
    const [dx, dy] = [end[0] - start[0], end[1] - start[1]];
    const t = clamp(((x - start[0]) * dx + (y - start[1]) * dy) / (dx * dx + dy * dy));
    return Math.hypot(x - start[0] - dx * t, y - start[1] - dy * t) < 26;
  }));
  const free = (x, y) => Math.abs(x - riverX(y)) > 46 && !nearRoad(x, y);
  // Manzanas: una retícula torcida cuyas celdas se parten en casas
  const corner = (i, j) => {
    const [x, y] = [i * 62, j * 54];
    return [x + noise(x, y, 190, 2) * 46, y + noise(x + 500, y, 190, 2) * 46];
  };
  const roofs = ['#b98a5e', '#a9774e', '#c49a6c', '#9b6a48', '#b5946e'];
  const houses = [];
  const farms = [];
  for (let i = -1; i < 26; i += 1) {
    for (let j = -1; j < 20; j += 1) {
      const [a, b, c, d] = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)];
      const inBlock = (u, v) => [0, 1].map((axis) => lerp(lerp(a[axis], b[axis], u), lerp(d[axis], c[axis], u), v));
      const [mx, my] = inBlock(0.5, 0.5);
      const outside = !inWall(mx, my, 0.93);
      if (outside && (inWall(mx, my, 1.12) || mx < 90 || my < 90 || mx > W - 200 || my > H - 90 || random() > 0.09)) continue;
      if (Math.hypot(mx - cx, my - cy) < 75) continue;
      if (outside) farms.push([mx, my]);
      const parts = 2 + Math.round(random());
      for (let p = 0; p < parts; p += 1) {
        for (let q = 0; q < 2; q += 1) {
          if (random() < 0.08) continue;
          const [u0, u1] = [0.1 + (0.82 * p) / parts, 0.06 + (0.82 * (p + 1)) / parts + random() * 0.03];
          const [v0, v1] = [0.12 + q * 0.4, 0.46 + q * 0.4 + random() * 0.03];
          const shape = [inBlock(u0, v0), inBlock(u1, v0), inBlock(u1, v1), inBlock(u0, v1)];
          if (!shape.every(([x, y]) => free(x, y) && (outside || inWall(x, y, 0.95)))) continue;
          const text = (points) => points.map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L');
          const [left, right] = [inBlock(u0, (v0 + v1) / 2), inBlock(u1, (v0 + v1) / 2)];
          houses.push(`<path d="M${text(shape)}Z" fill="${roofs[Math.floor(random() * roofs.length)]}"/><path d="M${text([left, right])}" stroke-width=".7"/>`);
        }
      }
    }
  }
  const wall = Array.from({ length: 72 }, (_, i) => wallAt((i / 72) * Math.PI * 2));
  const towers = Array.from({ length: 22 }, (_, i) => wallAt((i / 22) * Math.PI * 2 + 0.14));
  const stream = Array.from({ length: 24 }, (_, i) => [riverX(i * 46 - 30), i * 46 - 30]);
  const trees = scatter(random, 21, (x, y) => !inWall(x, y, 1.12) && noise(x, y + 700, 210, 3) > 0.12 && free(x, y) && x > 40 && x < W - 40 && y > 60 && y < H - 40
    && Math.hypot(x - 1390, y - 880) > 80 && farms.every(([a, b]) => Math.hypot(a - x, b - y) > 52));
  const bridges = roads.slice(0, 1).map((road) => {
    const x = riverX(cy + 8);
    return `<path d="M${r1(x - 38)} ${r1(lerp(cy, road[1][1], 0.9))}h76" stroke="${INK}" stroke-width="22"/><path d="M${r1(x - 38)} ${r1(lerp(cy, road[1][1], 0.9))}h76" stroke="#c7b48c" stroke-width="16"/>`;
  });
  const well = `<circle cx="${cx}" cy="${cy}" r="58" fill="#cdb98c" stroke="${INK}" stroke-width="1.6"/><circle cx="${cx}" cy="${cy}" r="15" fill="${SEA}" stroke="${INK}" stroke-width="2.4"/><circle cx="${cx}" cy="${cy}" r="5" fill="${LAND}" stroke="${INK}"/>`;
  return sheet({
    base: '#cfc08f',
    defs: SYMBOLS,
    body: `<path d="${curve(wall, true)}" fill="#d8c69c"/>
${roads.map((road) => `<path d="${curve(road, false)}" fill="none" stroke="#a8936a" stroke-width="27"/><path d="${curve(road, false)}" fill="none" stroke="#dccba2" stroke-width="23"/>`).join('')}
<path d="${curve(stream, false)}" fill="none" stroke="${INK}" stroke-width="66"/><path d="${curve(stream, false)}" fill="none" stroke="${SEA}" stroke-width="60"/>
<path d="${curve(stream.map(([x, y]) => [x - 14, y]), false)}${curve(stream.map(([x, y]) => [x + 12, y]), false)}" fill="none" stroke="#3f5a58" stroke-width="1.2" opacity=".45" stroke-dasharray="60 34"/>
${bridges.join('')}${well}
<g stroke="${INK}" stroke-width="1.1" fill="none" stroke-linejoin="round">${houses.join('')}</g>
<path d="${curve(wall, true)}" fill="none" stroke="${INK}" stroke-width="15"/><path d="${curve(wall, true)}" fill="none" stroke="#a99b80" stroke-width="10"/>
${roads.slice(1).map((road) => `<circle cx="${r1(road[2][0])}" cy="${r1(road[2][1])}" r="17" fill="#dccba2"/>`).join('')}
${towers.map(([x, y]) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="13" fill="#b9ab8f" stroke="${INK}" stroke-width="2.4"/><circle cx="${r1(x)}" cy="${r1(y)}" r="7" fill="#978a70"/>`).join('')}
${trees.map((point) => useSymbol('arbol', point, 19, 1.3)).join('')}
${compass(1390, 880)}`,
  });
}

function caves(seed) {
  const noise = noiseFrom(seed);
  const random = randomFrom(seed * 7919);
  const rooms = [[210, 220, 110], [560, 190, 95], [930, 250, 135], [1290, 200, 105], [330, 560, 130], [730, 560, 165], [1130, 600, 110], [1330, 790, 95], [230, 830, 90], [600, 850, 90], [940, 850, 100]];
  const links = [[0, 1], [1, 2], [2, 3], [0, 4], [4, 5], [2, 5], [5, 6], [6, 7], [4, 8], [5, 9], [9, 10], [6, 3], [10, 7]];
  const toLink = (x, y, [a, b]) => {
    const [[x1, y1], [x2, y2]] = [rooms[a], rooms[b]];
    const [dx, dy] = [x2 - x1, y2 - y1];
    const t = clamp(((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy));
    return Math.hypot(x - x1 - dx * t, y - y1 - dy * t);
  };
  const floor = (x, y) => {
    const [px, py] = [x + noise(x, y, 170, 3) * 48, y + noise(x + 800, y, 170, 3) * 48];
    const room = Math.max(...rooms.map(([a, b, radius]) => radius - Math.hypot((px - a) * 0.85, py - b)));
    const passage = Math.max(...links.map((link) => 33 - toLink(px, py, link)));
    return Math.max(room, passage) + noise(x, y + 300, 70, 3) * 16;
  };
  const lake = (x, y) => Math.min(floor(x, y) - 26, 92 - Math.hypot((x - 760) * 0.8, y - 580) + noise(x, y, 90, 3) * 24);
  const rocks = scatter(random, 24, (x, y) => floor(x, y) > 14 && floor(x, y) < 40 && lake(x, y) < -14 && random() > 0.45);
  const hatch = scatter(random, 15, (x, y) => floor(x, y) < -8 && floor(x, y) > -34);
  const slope = (x, y) => Math.atan2(floor(x, y + 6) - floor(x, y - 6), floor(x + 6, y) - floor(x - 6, y));
  return sheet({
    base: '#3a342d',
    frame: '#c9b283',
    body: `<path d="${outline(floor, -44)}" fill="#4a4238" fill-rule="evenodd"/>
<path d="${hatch.map(([x, y]) => { const a = slope(x, y); return `M${r1(x)} ${r1(y)}l${r1(Math.cos(a) * 13)} ${r1(Math.sin(a) * 13)}`; }).join('')}" stroke="#1f1a15" stroke-width="2" stroke-linecap="round"/>
<path d="${outline(floor, 0)}" fill="#b9a67f" fill-rule="evenodd" stroke="#1a1510" stroke-width="6" stroke-linejoin="round"/>
<path d="${outline(floor, 9)}" fill="#c8b68e" fill-rule="evenodd"/>
<path d="${outline(floor, 60)}" fill="#d3c39c" fill-rule="evenodd" opacity=".7"/>
<path d="${outline(lake, 0)}" fill="#5f8480" fill-rule="evenodd" stroke="#2c3f3d" stroke-width="3"/>
<path d="${outline(lake, 12)}${outline(lake, 28)}" fill="none" stroke="#a9c2b8" stroke-width="1.3" opacity=".6"/>
${rocks.map(([x, y]) => { const s = 5 + random() * 6; return `<path d="M${r1(x - s)} ${r1(y + s * 0.5)}L${r1(x - s * 0.3)} ${r1(y - s)}L${r1(x + s * 0.7)} ${r1(y - s * 0.5)}L${r1(x + s)} ${r1(y + s * 0.6)}Z" fill="#93815f" stroke="#2b231a" stroke-width="1.4" stroke-linejoin="round"/>`; }).join('')}`,
  });
}

const maps = {
  costa: () => lands({ seed: 21, shape: (x, y) => (x - 560) / 620 - (y - 500) / 1500, rose: [170, 820] }),
  archipielago: () => lands({
    seed: 5,
    shape: (x, y) => {
      const isles = [[300, 300, 210], [740, 220, 140], [1190, 330, 220], [600, 660, 200], [1080, 790, 150], [210, 780, 110], [880, 480, 70]];
      return Math.max(...isles.map(([a, b, radius]) => (1 - Math.hypot((x - a) * 0.85, y - b) / radius) * 1.1), -0.9) - 0.12;
    },
    peaks: 0.34, riverCount: 3, rose: [1370, 830],
  }),
  interior: () => lands({
    seed: 12,
    shape: (x, y) => 0.42 + Math.max(0, 420 - y) / 900 - Math.max(0, 1 - Math.hypot((x - 820) * 0.7, y - 640) / 210) * 1.35,
    riverCount: 5,
  }),
  ciudad: () => city(8),
  cavernas: () => caves(3),
};

fs.mkdirSync(OUT, { recursive: true });
for (const [name, draw] of Object.entries(maps)) {
  const svg = draw();
  fs.writeFileSync(path.join(OUT, `${name}.svg`), svg);
  console.log(`${name}.svg · ${Math.round(svg.length / 1024)} KB`);
}
