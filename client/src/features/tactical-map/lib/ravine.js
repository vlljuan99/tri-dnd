import { BufferGeometry, Float32BufferAttribute, MathUtils } from 'three';
import { cellKey, disabledCellsToSet } from '../domain/cells.js';
import { cellGroundY } from '../domain/elevation.js';
import { exposedTerrainSides } from './terrainGeometry.js';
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
  function tint(x, z, plain) {
    const grain = noise(x, z, 17);
    const d = Math.abs(z - trail(x) + (grain - 0.5) * 0.15);
    const dirt = 1 - smoothstep(d + 0.7 * noise(x, z, 27), 0.65, 2.45);
    const rut = 1 - smoothstep(Math.abs(d - 0.54), 0, 0.26);
    const moss = smoothstep(d, 1.5, 3.2) * fbm(x, 2, z, 2);
    const v = (0.79 + grain * 0.28 + dirt * 0.68 - rut * 0.39);
    const strength = plain ? 1 : 0.55;
    return [lerp(1, v * (1 + dirt * 0.32 - moss * 0.53), strength),
      lerp(1, v * (1 + dirt * 0.13 + moss * 0.32), strength), lerp(1, v * (1 - moss * 0.48), strength)];
  }
  const ledges = exposedTerrainSides(room, map.gridSize);
  return { north, south, tint, trail, ledges, gridSize: map.gridSize,
    height: (x, z) => cellGroundY(levels, x, z) / map.gridSize };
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
function batch() {
  const positions = [], colors = [], uvs = [], indices = [], outward = [];
  let nx = 0, nz = 0;
  function face(x, z) { nx = x; nz = z; }
  function point(x, y, z, color, light = 1) {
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
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }
  return { point, quad, indices, finish, face, uvs };
}

// Bloques de pizarra con base ancha, veta inclinada y coronación quebrada.
function slab(mesh, x, y, z, radius, height, seed, tint) {
  const n = 6;
  const lean = (noise(seed, 9) - 0.5) * 0.87;
  const center = mesh.point(x + lean * radius, y + height, z, tint, 1.24);
  for (let j = 0; j < n; j++) {
    const angle = j * 2 * Math.PI / n + seed;
    const size = radius * (0.72 + noise(seed, j) * 0.44);
    const dx = Math.sin(angle) * size, dz = Math.cos(angle) * size * 0.79;
    const top = 0.46 + noise(j, seed) * 0.48;
    mesh.point(x + dx, y - height * 0.75, z + dz, tint, 0.25);
    mesh.point(x + dx * 1.06, y + height * 0.26, z + dz, tint, 0.7);
    mesh.point(x + dx * top + lean * radius, y + height * (top + 0.11), z + dz * top, tint, 1.1);
    const a = center + 1 + j * 3, b = center + 1 + ((j + 1) % n) * 3;
    mesh.quad(a, b, b + 1, a + 1);
    mesh.quad(a + 1, b + 1, b + 2, a + 2);
    mesh.indices.push(a + 2, b + 2, center);
  }
}

function fir(mesh, x, y, z, size, seed) {
  const green = noise(seed, 11) < 0.5 ? [0.018, 0.075, 0.073] : [0.064, 0.104, 0.063];
  slab(mesh, x, y, z, size * 0.052, size * 0.46, seed, [0.2, 0.086, 0.045]);
  for (let layer = 0; layer < 5; layer++) {
    const h = size * (0.17 + layer * 0.143);
    const tip = mesh.point(x, y + h + 0.36 * size, z, green, 1 + layer * 0.21);
    for (let i = 0; i < 14; i++) {
      const angle = Math.PI * i / 7 + seed + layer;
      const r = (0.245 - 0.032 * layer) * size * (i % 2 ? 0.58 : 0.9 + noise(seed, i) * 0.4);
      mesh.point(x + r * Math.sin(angle), y + h + (i % 2 ? 0.06 : -0.02) * size,
        z + r * Math.cos(angle), green, 0.16 + layer * 0.13 + noise(i, seed) * 0.45);
      mesh.indices.push(tip, tip + 1 + i, tip + 1 + (i + 1) % 14);
    }
  }
}

export function buildRavine(profile) {
  const stone = batch(), plants = batch();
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
    function ring(offset, y, light, blend) {
      const px = lerp(x, cx, blend) + nx * width * offset;
      const pz = lerp(z, cz, blend) + nz * width * offset;
      const a = stone.point(px, y, pz, tint, light);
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
    ring(0.91, rise * 0.7, 0.46, 1);
    ring(1.02, -0.17 - r * 0.48, 0.29, 1);
    ring(0.99 + r * 0.08, -0.74 - crest, 0.14, 1);
    ring(0.89, -1.46 - crest, 0.066, 1);
    return { bank, side, tint, crest, nx, nz };
  });
  banks.pop(); // La costura de las UV no necesita dos juegos de piedras.
  banks.forEach(({ bank, side, tint, crest, nx, nz }, i) => {
    stone.face(nx, nz);
    plants.face(nx, nz);
    const seed = i + 71;
    const r = noise(seed, 42);
    if (side < 0.4) {
      slab(stone, ...bank[3], 0.1 + r * 0.2, 0.06 + r * 0.17, seed, ochre);
      return;
    }
    if (i % 2 === 0) {
      const crag = Math.max(0, crest - 0.39) * 2;
      slab(stone, ...bank[3], 0.32 + r * 0.56, 0.16 + crag * 1.87, seed, tint);
      slab(stone, ...bank[4], 0.19 + r * 0.55, 0.36 + crag * r * 1.64, seed + 17, shale);
    }
    if (r > 0.3) slab(stone, ...bank[1], 0.16 + r * 0.22, 0.11 + r * 0.38, seed, r > 0.6 ? shale : lichen);
    if (r > 0.55) slab(stone, ...bank[2], 0.24 + r * 0.17, 0.16 + crest * 0.36, seed, shale);
    if (crest < 0.6 && r > 0.43) fir(plants, ...bank[4], 0.88 + noise(i, 3) * 2.05, seed);
    if (noise(i, 38) > 0.24) {
      const scrub = r > 0.56 ? [0.39, 0.135, 0.032] : [0.21, 0.24, 0.051];
      const [x, y, z] = bank[2];
      for (let j = 0; j < 20; j++) {
        const a = i + j * 2.4;
        const dx = Math.cos(a), dz = Math.sin(a);
        const d = 0.23 * noise(seed, j);
        const h = 0.09 + noise(j, i) * 0.29;
        const start = plants.point(x + dx * d, y - 0.09, z + dz * d, scrub, 0.08);
        plants.point(x + dx * d - dz * 0.08, y - 0.09, z + dz * d + dx * 0.08, scrub, 0.1);
        plants.point(x + dx * (d + h * 0.6), y + h, z + dz * (d + h * 0.6), scrub, 0.8 + r);
        plants.indices.push(start, start + 1, start + 2);
      }
    }
  });
  stone.face(0, 0);
  // Estratos cortos al pie de las repisas. No rebasan el plano de apoyo
  // superior ni llegan al centro de la casilla contigua.
  for (const { start, end, bottom, top } of profile.ledges) {
    const scale = profile.gridSize;
    for (let n = 0; n < 3; n++) {
      const t = (n + 0.5) / 3;
      const x = lerp(start[0], end[0], t) / scale;
      const z = lerp(start[1], end[1], t) / scale;
      const r = noise(x, z, 46);
      const h = (top - bottom) / scale;
      slab(stone, x, bottom / scale + h * 0.14, z, 0.13 + r * 0.15,
        h * (0.25 + 0.5 * noise(z, x, 47)), r * 13, r > 0.63 ? ochre : shale);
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
    const a = stone.point(x, y + 0.012, z, tint, 1.6);
    for (let j = 0; j < 5; j++) {
      const angle = j * Math.PI * 0.4 + i;
      stone.point(x + Math.sin(angle) * size, y, z + Math.cos(angle) * size * 0.68, tint, 0.6);
      stone.indices.push(a, a + 1 + j, a + 1 + (j + 1) % 5);
    }
  }
  return { stone: stone.finish(), plants: plants.finish() };
}
