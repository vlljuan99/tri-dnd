import { fbm, noise } from './structureGeometry.js';

const bark = [0.135, 0.073, 0.044];
const pine = [0.032, 0.123, 0.105];
const spruce = [0.085, 0.142, 0.066];
const copper = [0.245, 0.087, 0.037];
const amber = [0.335, 0.181, 0.051];
const sage = [0.165, 0.257, 0.082];
const straw = [0.48, 0.29, 0.072];

// Troncocono inclinado. El extremo fino queda dentro de la copa.
function stem(mesh, x, y, z, dx, dy, dz, radius) {
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 0.4;
    const u = radius * Math.cos(a), v = radius * Math.sin(a);
    const j = mesh.point(x + u, y, z + v, bark, 0.35);
    mesh.point(x + dx + u * 0.4, y + dy, z + dz + v * 0.4, bark, 1.4);
    const next = i === 4 ? j - 8 : j + 2;
    mesh.quad(j, j + 1, next + 1, next);
  }
}

// Ramas en pisos escalonados con claros entre agujas y caída en las puntas.
function conifer(mesh, x, y, z, size, seed) {
  const needles = noise(seed, 11) < 0.55 ? pine : spruce;
  const width = 0.2 + noise(seed, 18) * 0.105;
  const lean = (noise(seed, 43) - 0.5) * size * 0.18;
  stem(mesh, x, y - size * 0.12, z, lean * 0.75, size * 0.94, 0, size * 0.038);
  for (let layer = 0; layer < 5; layer++) {
    const h = size * (0.18 + layer * 0.144);
    const cx = x + lean * h / size;
    const tip = mesh.point(cx + lean * 0.31, y + h + 0.33 * size, z, needles, 1 + layer * 0.24);
    for (let j = 0; j < 16; j++) {
      const angle = Math.PI * j / 8 + seed + layer * 1.15;
      const t = noise(seed + layer, j);
      const r = width * (1 - 0.15 * layer) * size * (j % 2 ? 0.5 : 0.67 + t * 0.59);
      mesh.point(cx + r * Math.sin(angle), y + h + (j % 2 ? 0.06 : -t * 0.08) * size,
        z + r * Math.cos(angle), needles, 0.21 + layer * 0.122 + t * 0.55);
      mesh.indices.push(tip, tip + 1 + j, tip + 1 + (j + 1) % 16);
    }
  }
}

// Compartir los grupos de hojas entre los arbustos y las copas de los árboles.
// La cara superior recibe tonos dorados y el envés se queda en sombra.
function leaves(mesh, x, y, z, radius, seed, tint) {
  const top = mesh.point(x, y + radius, z, tint, 1.18);
  const base = mesh.point(x, y - radius * 0.8, z, tint, 0.19);
  for (let j = 0; j < 7; j++) {
    const a = seed + j * 2 * Math.PI / 7;
    const r = radius * (0.59 + noise(j, seed) * 0.52);
    const dx = Math.cos(a) * r, dz = Math.sin(a) * r;
    const lift = noise(seed, j);
    const p = mesh.point(x + dx, y + (lift - 0.6) * radius, z + dz, tint, 0.16 + lift * 0.43);
    mesh.point(x + dx * 0.74, y + (0.5 + lift * 0.35) * radius, z + dz * 0.74, tint, 0.45 + lift * 0.58);
    const next = j === 6 ? base + 1 : p + 2;
    mesh.indices.push(base, p, next, top, next + 1, p + 1);
    mesh.quad(p, p + 1, next + 1, next);
  }
  // Ramillas que sobresalen de la silueta y rompen las caras planas.
  for (let j = 0; j < 11; j++) {
    const a = seed + j * 2.4;
    const dx = Math.cos(a), dz = Math.sin(a);
    const h = noise(seed, j + 7);
    const width = radius * (0.18 + h * 0.13);
    const reach = radius * (1.08 - 0.34 * h);
    const u = x + dx * reach, v = z + dz * reach;
    const lift = y + (h - 0.21) * radius;
    const k = mesh.point(x + dx * radius * 0.42, y + h * radius * 0.42, z + dz * radius * 0.42, tint, 0.28);
    mesh.point(u - dz * width, lift, v + dx * width, tint, 0.51 + h * 0.37);
    mesh.point(u + dz * width, lift, v - dx * width, tint, 0.84 + h * 0.53);
    mesh.point(u + dx * width, lift + width, v + dz * width, tint, 1.21 + h * 0.43);
    mesh.indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
}

function broadleaf(mesh, x, y, z, size, seed) {
  const tint = noise(seed, 8) > 0.5 ? copper : amber;
  const lean = 0.09 * size;
  stem(mesh, x, y - size * 0.14, z, lean, 0.92 * size, 0, 0.044 * size);
  for (let j = 0; j < 4; j++) {
    const a = seed + 2.4 * j;
    const dx = Math.cos(a) * size * 0.22, dz = Math.sin(a) * size * 0.22;
    const lift = size * (0.21 + j * 0.067);
    stem(mesh, x + lean * 0.5, y + size * 0.32, z, dx, lift, dz, size * 0.022);
    leaves(mesh, x + lean * 0.5 + dx, y + size * 0.32 + lift, z + dz,
      size * (0.16 + 0.104 * noise(j, seed)), seed + j, j === 0 ? copper : tint);
  }
  leaves(mesh, x + lean, y + size * 0.89, z, 0.224 * size, seed + 5, tint);
}

// Hojas en arco, agrupadas en rosetas. Los manojos secos son más verticales.
export function tuft(mesh, x, y, z, size, seed) {
  const dry = noise(seed, 19) > 0.68;
  const tint = dry ? straw : sage;
  const root = mesh.point(x, y - 0.14 * size, z, tint, 0.15);
  for (let j = 0; j < 8; j++) {
    const a = seed + j * 2.4;
    const dx = Math.cos(a), dz = Math.sin(a);
    const h = size * (0.45 + noise(j, seed) * 0.66);
    const r = (dry ? 0.42 : 0.9) * h;
    const w = size * (dry ? 0.06 : 0.14);
    const p = mesh.point(x + dx * r * 0.46 - dz * w, y + h * 0.6, z + dz * r * 0.46 + dx * w, tint, 0.64);
    mesh.point(x + dx * r * 0.46 + dz * w, y + h * 0.6, z + dz * r * 0.46 - dx * w, tint, 0.86);
    mesh.point(x + dx * r, y + h * (dry ? 1 : 0.48), z + dz * r, tint, 1.68);
    mesh.indices.push(root, p, p + 1, p, p + 2, p + 1);
  }
}

export function plantBank(mesh, bank, crest, seed) {
  const [x, y, z] = bank[4];
  // El ruido continuo agrupa los árboles. La roca más alta queda despejada.
  const grove = fbm(x * 0.52, 16, z * 0.52, 2);
  if (crest < 0.61 && noise(seed, 42) < grove * 0.95) {
    const tall = noise(seed, 44);
    if (grove > 0.52 && noise(seed, 10) > 0.46) broadleaf(mesh, x, y, z, 1.05 + tall * 0.96, seed);
    else conifer(mesh, x, y, z, 0.95 + tall * 2.08, seed);
  }
  if (noise(seed, 37) < 0.34) {
    const [u, v, w] = bank[2];
    const tint = noise(seed, 7) > 0.67 ? copper : spruce;
    for (let j = 0; j < 3; j++) {
      const angle = seed + j * 2.1;
      leaves(mesh, u + 0.14 * Math.cos(angle), v + 0.09, w + 0.14 * Math.sin(angle),
        0.105 + noise(j, seed) * 0.14, seed + j, tint);
    }
  } else if (grove > 0.32) tuft(mesh, ...bank[2], 0.26 + 0.24 * noise(seed, 13), seed);
}
