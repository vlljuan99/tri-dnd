import { BufferGeometry, Float32BufferAttribute, MathUtils } from 'three';
import { cellKey, disabledCellsToSet } from '../domain/cells.js';
import { cellGroundY } from '../domain/elevation.js';
import { exposedTerrainSides } from './terrainGeometry.js';
import { plantBank, tuft } from './ravinePlants.js';
import { fbm, noise } from './structureGeometry.js';

const { lerp, smoothstep } = MathUtils;

// Solo el desfiladero de una sala, sin huecos interiores. Si el DM cambia su
// forma, el tablero vuelve al corte habitual en vez de rellenar huecos.
export function ravineProfile(map) {
  const room = map.rooms?.[0];
  if (map.landscape !== 'desfiladero' || map.terrainStyle !== 'natural' ||
      map.rooms?.length !== 1 || !room.revealed || room.nightCells?.length) return null;
  const disabled = disabledCellsToSet(room.disabledCells);
  const levels = new Map(room.elevationCells.map(([x, z, h]) => [cellKey(x, z), h]));
  const north = [], south = [];
  for (let x = 0; x < room.width; x++) {
    let a = 0, b = room.height;
    const blocked = z => disabled.has(cellKey(x, z));
    while (a < b && blocked(a)) a++;
    while (b > a && blocked(b - 1)) b--;
    if (b - a < 3 || (x && (a >= south[x - 1] || b <= north[x - 1]))) return null;
    for (let z = a; z < b; z++) if (blocked(z)) return null;
    north.push(a);
    south.push(b);
  }
  // Promediar los márgenes evita que las rodadas salten al cambiar de fila.
  const at = i => Math.max(0, Math.min(north.length - 1, i));
  const centre = i => (north[at(i)] + south[at(i)]) / 2;
  const mid = north.map((_, i) => (centre(i - 1) + 2 * centre(i) + centre(i + 1)) / 4);
  function trail(x) {
    const i = Math.floor(x - 0.5);
    return lerp(mid[at(i)], mid[at(i + 1)], x - 0.5 - i) + 0.25 * Math.sin(x * 1.17);
  }
  const height = (x, z) => cellGroundY(levels, x, z) / map.gridSize;
  const painted = disabledCellsToSet(room.paintedCells);
  const obstacles = (room.obstacleCells ?? []).filter(([x, z]) =>
    z >= north[x] && z < south[x] && !painted.has(cellKey(x, z)));
  const ledges = exposedTerrainSides(room, map.gridSize);
  // Marcar los pies de roca en cada casilla vecina. Se guarda la huella
  // solo del lado bajo del escalón, sin volver a oscurecer toda la pared.
  const feet = new Map();
  function mark(u, v, y) {
    // Incluir a ambos lados de cada junta las muestras que alcanzan el
    // mismo vértice, salvo que haya un cambio de altura.
    const radius = 0.6;
    for (let col = Math.floor(u - radius); col <= Math.floor(u + radius); col++) {
      for (let row = Math.floor(v - radius); row <= Math.floor(v + radius); row++) {
        if (!(row >= north[col] && row < south[col]) || height(col, row) !== y) continue;
        const key = cellKey(col, row);
        if (!feet.has(key)) feet.set(key, []);
        feet.get(key).push([u, v]);
      }
    }
  }
  for (const { start, end, bottom } of ledges) {
    for (let j = 0; j < 4; j++) {
      const t = (j + 0.5) / 4;
      const u = lerp(start[0], end[0], t) / map.gridSize, v = lerp(start[1], end[1], t) / map.gridSize;
      mark(u, v, bottom / map.gridSize);
    }
  }
  for (const [x, z] of obstacles) {
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      const u = x + 0.5 + Math.cos(a) * 0.46, v = z + 0.5 + Math.sin(a) * 0.46;
      mark(u, v, height(x, z));
    }
  }
  function tint(x, z, plain, col, row) {
    const grain = noise(x, z, 17);
    const d = Math.abs(z - trail(x) + (grain - 0.5) * 0.15);
    const dirt = 1 - smoothstep(d + 0.7 * noise(x, z, 27), 0.65, 2.45);
    const rut = 1 - smoothstep(Math.abs(d - 0.54), 0, 0.26);
    const moss = smoothstep(d, 1.5, 3.2) * fbm(x, 2, z, 2);
    let foot = 0;
    for (const [u, v] of feet.get(cellKey(col, row)) ?? []) {
      foot = Math.max(foot, 1 - smoothstep((u - x) ** 2 + (v - z) ** 2, 0, 0.23 + grain * 0.11));
    }
    const v = (0.79 + grain * 0.28 + dirt * 0.68 - rut * 0.39) * (1 - 0.36 * foot);
    const strength = plain ? 1 : 0.55;
    return [lerp(1, v * (1 + dirt * 0.32 - moss * 0.53 - foot * 0.07), strength),
      lerp(1, v * (1 + dirt * 0.13 + moss * 0.32 + foot * 0.23), strength), lerp(1, v * (1 - moss * 0.48), strength)];
  }
  return { north, south, tint, trail, ledges, obstacles, gridSize: map.gridSize, height };
}

// Contorno horario en unidades de casilla. Se mantiene la arista interior
// exacta y solo se redondean los anillos exteriores hacia la bruma.
function rim({ north, south, height }) {
  const path = [];
  function line(x, z, dx, dz, h) {
    for (let i = 0; i < 3; i++) path.push({ x: x + dx * i / 3, z: z + dz * i / 3, h });
  }
  function join(x, a, b, h) {
    for (let z = a; z !== b; z += Math.sign(b - a)) line(x, z, 0, Math.sign(b - a), h);
  }
  const last = north.length - 1;
  for (let x = 0; x <= last; x++) {
    const h = height(x, north[x]);
    if (x) join(x, north[x - 1], north[x], h);
    line(x, north[x], 1, 0, h);
  }
  join(last + 1, north[last], south[last], 0);
  for (let x = last; x >= 0; x--) {
    const h = height(x, south[x] - 1);
    if (x < last) join(x + 1, south[x + 1], south[x], h);
    line(x + 1, south[x], -1, 0, h);
  }
  join(0, south[0], north[0], 0);
  return path;
}

// Roca, canchales y vegetación se agrupan en dos mallas para todo el paso.
// Ningún elemento necesita animación, textura propia o eventos de puntero.
function batch(rock = false) {
  const depths = [];
  const positions = [], colors = [], uvs = [], indices = [], outward = [];
  let nx = 0, nz = 0;
  function face(x, z) { nx = x; nz = z; }
  function point(x, y, z, color, light = 1, depth = 0) {
    if (rock) depths.push(Math.max(depth, smoothstep(-y, 0.02, 1.28)));
    positions.push(x, y, z);
    outward.push(nx, nz);
    colors.push(color[0] * light, color[1] * light, color[2] * light);
    uvs.push((x + y * 0.37) * 0.53, (z + y * 0.81) * 0.53);
    return positions.length / 3 - 1;
  }
  function quad(a, b, c, d) { indices.push(a, b, c, a, c, d); }
  function finish() {
    const geometry = new BufferGeometry();
    for (const [name, data, size] of [['position', positions, 3], ['color', colors, 3], ['uv', uvs, 2], ['outward', outward, 2]]) {
      geometry.setAttribute(name, new Float32BufferAttribute(data, size));
    }
    if (rock) geometry.setAttribute('mistDepth', new Float32BufferAttribute(depths, 1));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }
  return { point, quad, indices, finish, face, uvs };
}

// Bloques de pizarra con base ancha, veta inclinada y coronación quebrada.
function slab(mesh, x, y, z, radius, height, seed, tint, fog = 0) {
  const n = 6;
  const lean = (noise(seed, 9) - 0.5) * 0.87;
  const center = mesh.point(x + lean * radius, y + height, z, tint, 1.24);
  for (let j = 0; j < n; j++) {
    const angle = j * 2 * Math.PI / n + seed;
    const size = radius * (0.72 + noise(seed, j) * 0.44);
    const dx = Math.sin(angle) * size, dz = Math.cos(angle) * size * 0.79;
    const top = 0.46 + noise(j, seed) * 0.48;
    mesh.point(x + dx, y - height * 0.75, z + dz, tint, 0.25, fog);
    mesh.point(x + dx * 1.06, y + height * 0.26, z + dz, tint, 0.7);
    mesh.point(x + dx * top + lean * radius, y + height * (top + 0.11), z + dz * top, tint, 1.1);
    const a = center + 1 + j * 3, b = center + 1 + ((j + 1) % n) * 3;
    mesh.quad(a, b, b + 1, a + 1);
    mesh.quad(a + 1, b + 1, b + 2, a + 2);
    mesh.indices.push(a + 2, b + 2, center);
  }
}

// Los fragmentos van perdiendo altura hasta quedar a ras de tierra.
function chips(mesh, x, y, z, size, seed, tint, height = size * 0.44) {
  const a = mesh.point(x, y + height, z, tint, 1.35);
  for (let j = 0; j < 5; j++) {
    const angle = j * Math.PI * 0.4 + seed;
    mesh.point(x + Math.sin(angle) * size, y - size * 0.04, z + Math.cos(angle) * size * 0.68, tint, 0.49);
    mesh.indices.push(a, a + 1 + j, a + 1 + (j + 1) % 5);
  }
}

export function buildRavine(profile) {
  const stone = batch(true), plants = batch();
  const path = rim(profile);
  const sample = i => path[(i + path.length) % path.length];
  const shale = [0.056, 0.067, 0.101], ochre = [0.115, 0.073, 0.049], lichen = [0.046, 0.061, 0.046];
  const rows = 8;
  // Primero toda la banda, para que los índices de anillos vecinos sean contiguos.
  const banks = [...path, path[0]].map(({ x, z, h }, i) => {
    const before = sample(i - 5), after = sample(i + 5);
    const dx = after.z - before.z, dz = before.x - after.x;
    const length = Math.hypot(dx, dz) || 1;
    const nx = dx / length, nz = dz / length;
    const cx = (before.x + after.x + 2 * x) / 4, cz = (before.z + after.z + 2 * z) / 4;
    const side = Math.abs(nz);
    const crest = fbm(x * 0.54, 7, z * 0.55, 3);
    const r = noise(x, z, 8);
    const width = (0.19 + r * 0.31 + side * 1.87) * (0.55 + crest * 0.98 + r * 0.18);
    const rise = side * (0.02 + crest ** 2 * 2.95) + h * 0.75;
    const tint = crest < 0.4 ? lichen : r < 0.25 ? ochre : shale;
    stone.face(nx, nz);
    const bank = [];
    function ring(offset, y, light, blend, depth = 0) {
      const px = lerp(x, cx, blend) + nx * width * offset;
      const pz = lerp(z, cz, blend) + nz * width * offset;
      const a = stone.point(px, y, pz, tint, light, depth);
      // Desplegar la roca a lo largo del risco evita estirar la textura
      // en los cortes verticales. La vuelta completa cierra en un periodo.
      stone.uvs[a * 2] = i / path.length * Math.round(path.length / 6);
      stone.uvs[a * 2 + 1] = offset + Math.abs(y) * 0.53;
      bank.push([px, y, pz]);
      const b = a + rows;
      if (bank.length > 1 && i < path.length) stone.quad(a - 1, b - 1, b, a);
    }
    ring(0, 0, 0.42, 0);
    ring(0.13, rise * 0.17, 0.42, 0.18);
    ring(0.34, rise * (0.47 + r * 0.19), 0.98, 0.54);
    ring(0.65, rise, 1.14, 0.88);
    ring(0.91, rise * 0.7, 0.54, 1, 0.13);
    ring(1.07, -0.12 - r * 0.28, 0.39, 1, 0.24 + 0.16 * r);
    ring(1.23 + r * 0.04, -0.52 - crest * 0.6, 0.3, 1, 0.68);
    ring(1.47, -1.46 - crest, 0.12, 1, 1);
    return { bank, side, tint, crest, nx, nz };
  });
  banks.pop(); // La costura de las UV no necesita dos juegos de piedras.
  banks.forEach(({ bank, side, tint, crest, nx, nz }, i) => {
    stone.face(nx, nz);
    plants.face(nx, nz);
    const seed = i + 71;
    const r = noise(seed, 42);
    if (side < 0.4) {
      slab(stone, ...bank[3], 0.1 + r * 0.2, 0.06 + r * 0.17, seed, ochre, 0.5);
      return;
    }
    if (i % 2 === 0) {
      const crag = Math.max(0, crest - 0.39) * 2;
      slab(stone, ...bank[3], 0.32 + r * 0.56, 0.16 + crag * 1.87, seed, tint);
      slab(stone, ...bank[4], 0.19 + r * 0.55, 0.36 + crag * r * 1.64, seed + 17, shale, 0.87);
    }
    if (r > 0.3) slab(stone, ...bank[1], 0.16 + r * 0.22, 0.11 + r * 0.38, seed, r > 0.6 ? shale : lichen);
    if (r > 0.55) slab(stone, ...bank[2], 0.24 + r * 0.17, 0.16 + crest * 0.36, seed, shale);
    plantBank(plants, bank, crest, seed);
    if (r > 0.48) tuft(plants, ...bank[1], 0.15 + r * 0.13, seed);
  });
  stone.face(0, 0);
  plants.face(0, 0);
  // Estratos cortos al pie de las repisas. No rebasan el plano de apoyo
  // superior ni llegan al centro de la casilla contigua.
  for (const { start, end, bottom, top, normal } of profile.ledges) {
    const scale = profile.gridSize;
    for (let n = 0; n < 3; n++) {
      const t = (n + 0.5) / 3;
      const x = lerp(start[0], end[0], t) / scale;
      const z = lerp(start[1], end[1], t) / scale;
      const r = noise(x, z, 46);
      const h = (top - bottom) / scale;
      const y = bottom / scale;
      const lichenPatch = fbm(x * 1.6, 8, z * 1.6, 2) > 0.5;
      const tint = lichenPatch ? lichen : r > 0.63 ? ochre : shale;
      slab(stone, x, y + h * 0.08, z, 0.145 + r * 0.15,
        h * (0.21 + 0.6 * noise(z, x, 47)), r * 13, tint);
      // Cascajo y vegetación al pie de las repisas que dan a la senda.
      const col = Math.floor(x + normal[0] * 0.1), row = Math.floor(z + normal[2] * 0.1);
      if (!(row >= profile.north[col] && row < profile.south[col])) continue;
      for (let j = 0; j < 4; j++) {
        const d = 0.13 + noise(r, j) * 0.23;
        const across = (noise(j, r) - 0.5) * 0.25;
        const u = x + d * normal[0] + across * normal[2];
        const v = z + d * normal[2] + across * normal[0];
        chips(stone, u, y, v, 0.026 + (0.36 - d) * 0.41, j + r, tint);
      }
      if (lichenPatch && r > 0.36) tuft(plants, x + normal[0] * 0.21, y, z + normal[2] * 0.21,
        Math.min(h * 0.6, 0.23), r * 19);
    }
  }
  for (const [col, row] of profile.obstacles) {
    const y = profile.height(col, row);
    for (let j = 0; j < 23; j++) {
      const a = j * 2.4 + col;
      const d = 0.34 + 0.27 * noise(col, j, row);
      const x = col + 0.5 + Math.cos(a) * d, z = row + 0.5 + Math.sin(a) * d;
      const u = Math.floor(x), v = Math.floor(z);
      if (!(v >= profile.north[u] && v < profile.south[u]) || profile.height(u, v) !== y) continue;
      if (j % 5 === 0) tuft(plants, x, y, z, 0.18 + noise(row, j) * 0.12, a);
      else chips(stone, x, y, z, 0.043 + (0.61 - d) * 0.49, a, j % 3 ? ochre : lichen);
    }
  }
  // Grava a ambos lados de la senda. Queda por debajo de las ayudas tácticas.
  for (let i = 0; i < profile.north.length * 8; i++) {
    const x = (i + 0.5) / 8;
    const z = profile.trail(x) + (i % 2 ? 1 : -1) * (0.91 + noise(i, 6) * 0.92);
    const col = Math.floor(x);
    if (z <= profile.north[col] || z >= profile.south[col]) continue;
    const y = profile.height(col, Math.floor(z));
    const size = 0.021 + noise(i, 2) * 0.074;
    const tint = i % 2 ? shale : ochre;
    chips(stone, x, y, z, size, i, tint, 0.012);
  }
  return { stone: stone.finish(), plants: plants.finish() };
}
