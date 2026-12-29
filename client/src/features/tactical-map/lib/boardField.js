import { cellKey, disabledCellsToSet } from '../domain/cells.js';

// Sombra de contacto, borde y orillas del tablero, horneados en una textura
// pequeña. Es oclusión ambiental sin posproceso: el coste no depende de la
// resolución de la pantalla y funciona igual en un teléfono.
//
// Solo lee casillas recibidas y visibles. Ninguna regla consulta este campo.
export const FIELD_RES = 10;
const MARGIN = 1;
// Las salas pueden estar a miles de casillas unas de otras: a partir de unas
// 50 × 50 casillas baja el detalle en vez de crecer la textura.
export const MAX_SAMPLES = 250_000;
const MAX_SIDE = 2048;
// Con menos muestras por casilla la sombra taparía salas enteras: mejor ninguna.
const MIN_RES = 2.5;
const NEUTRAL = [255, 255, 0, 255];

// Media móvil separable. Dos pasadas dan una caída suave, casi gaussiana.
function blur(source, width, height, radius) {
  let from = source;
  for (let pass = 0; pass < 2; pass += 1) {
    for (const [count, length, step, stride] of [[height, width, 1, width], [width, height, width, 1]]) {
      const to = new Float32Array(from.length);
      for (let line = 0; line < count; line += 1) {
        const start = line * stride;
        const at = (i) => from[start + Math.min(length - 1, Math.max(0, i)) * step];
        let sum = 0;
        for (let i = -radius; i <= radius; i += 1) sum += at(i);
        for (let i = 0; i < length; i += 1) {
          to[start + i * step] = sum / (radius * 2 + 1);
          sum += at(i + radius + 1) - at(i - radius);
        }
      }
      from = to;
    }
  }
  return from;
}

/**
 * Canales: R luz que llega al pie de muros, obstáculos y desniveles;
 * G cercanía al borde del suelo; B cercanía a la orilla de un fluido.
 */
export function buildBoardField(rooms, cols, rows) {
  const [across, down] = fieldScale(cols, rows);
  const res = Math.min(FIELD_RES, Math.sqrt(MAX_SAMPLES / (across * down)), MAX_SIDE / Math.max(across, down));
  if (res < MIN_RES) return { data: new Uint8Array(NEUTRAL), width: 1, height: 1 };
  const width = Math.floor(across * res);
  const height = Math.floor(down * res);
  const reach = (samples) => Math.max(1, Math.round((samples * res) / FIELD_RES));
  const size = width * height;
  const floor = new Float32Array(size);
  const solid = new Float32Array(size);
  const wet = new Float32Array(size).fill(1);
  const levels = new Uint8Array(size);
  const heights = new Set();

  const paint = (target, x0, z0, x1, z1, value) => {
    const left = Math.max(0, Math.round((x0 + MARGIN) * res));
    const top = Math.max(0, Math.round((z0 + MARGIN) * res));
    // Un muro fino ocupa al menos una muestra aunque el detalle sea bajo.
    const right = Math.min(width, Math.max(left + 1, Math.round((x1 + MARGIN) * res)));
    const bottom = Math.min(height, Math.max(top + 1, Math.round((z1 + MARGIN) * res)));
    for (let z = top; z < bottom; z += 1) {
      target.fill(value, z * width + left, z * width + Math.max(left, right));
    }
  };

  for (const room of rooms) {
    const disabled = disabledCellsToSet(room.disabledCells);
    const active = (c, r) => c >= 0 && r >= 0 && c < room.width && r < room.height && !disabled.has(cellKey(c, r));
    const cell = (target, c, r, value) =>
      paint(target, room.col + c, room.row + r, room.col + c + 1, room.row + r + 1, value);
    for (let r = 0; r < room.height; r += 1) {
      for (let c = 0; c < room.width; c += 1) {
        if (!active(c, r)) continue;
        cell(floor, c, r, 1);
        cell(wet, c, r, 0);
      }
    }
    for (const [c, r] of room.fluidCells ?? []) if (active(c, r)) cell(wet, c, r, 1);
    for (const [c, r, value] of room.elevationCells ?? []) {
      const level = Math.min(255, Math.max(0, Math.trunc(Number(value) || 0)));
      if (!level || !active(c, r)) continue;
      cell(levels, c, r, level);
      heights.add(level);
    }
    // La ilustración ya sombrea los obstáculos que trae pintados.
    const painted = disabledCellsToSet(room.paintedCells ?? []);
    for (const [c, r] of room.obstacleCells ?? []) {
      if (!active(c, r) || painted.has(cellKey(c, r))) continue;
      const x = room.col + c;
      const z = room.row + r;
      paint(solid, x + 0.12, z + 0.12, x + 0.88, z + 0.88, 1);
    }
    for (const [c, r, side] of room.wallEdges ?? []) {
      if (!active(c, r)) continue;
      const x = room.col + c + (side === 'e' ? 1 : 0);
      const z = room.row + r + (side === 's' ? 1 : 0);
      if (side === 'n' || side === 's') paint(solid, x, z - 0.12, x + 1, z + 0.12, 1);
      else paint(solid, x - 0.12, z, x + 0.12, z + 1, 1);
    }
  }

  const contact = blur(solid, width, height, reach(2));
  // Cada escalón solo oscurece lo que queda por debajo, nunca su propia cima.
  for (const level of heights) {
    const mask = blur(Float32Array.from(levels, (value) => (value >= level ? 1 : 0)), width, height, reach(3));
    for (let i = 0; i < size; i += 1) if (levels[i] < level) contact[i] = Math.max(contact[i], mask[i] * 1.4);
  }
  const edge = blur(floor, width, height, reach(3));
  const shore = blur(wet, width, height, reach(3));
  const data = new Uint8Array(size * 4);
  for (let i = 0; i < size; i += 1) {
    data[i * 4] = Math.round(255 * (1 - Math.min(1, contact[i] * 1.15) * 0.78));
    data[i * 4 + 1] = Math.round(255 * edge[i]);
    data[i * 4 + 2] = Math.round(255 * shore[i]);
    data[i * 4 + 3] = 255;
  }
  return { data, width, height };
}

// Lo que determina el campo. Mover una ficha o cambiar una nota recompone las
// salas, pero no obliga a hornearlo otra vez.
export const fieldKey = (rooms) => JSON.stringify(rooms.map((room) => [
  room.col, room.row, room.width, room.height, [...disabledCellsToSet(room.disabledCells)],
  room.fluidCells, room.elevationCells, room.obstacleCells, room.paintedCells, room.wallEdges,
]));

// Para convertir una coordenada en casillas a la textura: (casilla + margen) / tamaño
export const fieldScale = (cols, rows) => [cols + MARGIN * 2, rows + MARGIN * 2];
