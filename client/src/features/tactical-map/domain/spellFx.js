import { cellGroundY } from './elevation.js';

// La animación consume el veredicto recibido. La distancia solo cambia
// cuánto tarda el vuelo en pantalla, nunca el alcance ni el daño.
export function spellFlightMs(fx) {
  if (!fx.projectile || !fx.origin || !fx.aim) return 0;
  const distance = Math.hypot(fx.aim.x - fx.origin.x, fx.aim.y - fx.origin.y);
  if (!distance) return 0;
  return Math.min(640, 280 + Math.round(32 * distance));
}

export function spellPoint(cell, gridSize, elevation) {
  return {
    x: (cell.col + 0.5) * gridSize,
    y: cellGroundY(elevation, cell.col, cell.row) + (cell.altitude ?? 0) * gridSize,
    z: (cell.row + 0.5) * gridSize,
  };
}

// El fallo se desvía ANTES de llegar al objetivo y sigue de largo.
// Se usa la misma trayectoria para el núcleo y cada tramo de la estela.
export function flightPath(start, target, gridSize, missed) {
  const dx = target.x - start.x;
  const dz = target.z - start.z;
  const length = Math.hypot(dx, dz) || gridSize;
  const overshoot = missed ? 1.45 * gridSize : 0;
  const offset = missed ? gridSize * 0.94 : 0;
  const arc = Math.min(gridSize * 1.4, length * 0.14);
  return (t, position) => {
    const bend = Math.sin(Math.min(1, t * 1.6) * Math.PI / 2);
    position.set(
      start.x + t * (dx + overshoot * dx / length) + bend * offset * dz / length,
      start.y + (target.y - start.y) * t + gridSize * 0.45 + arc * 4 * t * (1 - t),
      start.z + t * (dz + overshoot * dz / length) - bend * offset * dx / length
    );
  };
}

export function spellWave(fx) {
  const directional = ['cone', 'line'].includes(fx.areaType);
  const center = directional && fx.origin ? fx.origin : fx.aim;
  const distances = fx.cells.map((cell) => Math.hypot(cell.col - center.col, cell.row - center.row));
  const radius = Math.max(1, ...distances);
  return { directional, radius, delays: distances.map((d) => 380 * d / radius) };
}

// Distribución determinista: una descarga compartida cae sobre las mismas
// casillas en todas las pantallas. Los adornos nunca añaden estados o daño.
export function elementalSites(fx, wave, size, elevation) {
  if (fx.impact?.type === 'miss') return [];
  const cells = fx.cells.length ? fx.cells : [fx.aim];
  return cells.map((cell, index) => ({
    ...spellPoint(cell, size, elevation),
    delay: wave.delays[index] ?? 0,
    seed: cell.col * 31 + cell.row * 17,
  }));
}

// Las líneas terminan en la última casilla afectada, aunque el jugador
// haya apuntado a una casilla cercana para fijar solo la dirección.
export function lightningEnd(source, sites) {
  return sites.reduce((far, point) => {
    const distance = (p) => Math.hypot(p.x - source.x, p.z - source.z);
    return !far || distance(point) > distance(far) ? point : far;
  }, null);
}

export function arcSegments(source, target, size) {
  const dx = target.x - source.x;
  const dz = target.z - source.z;
  const length = Math.hypot(dx, dz);
  if (length === 0) return [];
  const count = Math.min(140, Math.max(6, Math.ceil(length / size * 5)));
  const segments = [];
  const point = (t, lateral) => ({
    x: source.x + dx * t - dz / length * lateral * size,
    y: source.y + (target.y - source.y) * t + size * (0.36 + 0.3 * Math.sin(t * Math.PI)),
    z: source.z + dz * t + dx / length * lateral * size,
  });
  let a = point(0, 0);
  for (let i = 1; i <= count; i++) {
    const t = i / count;
    const b = point(t, i === count ? 0 : Math.sin(i * 42.5) * 0.16 + Math.cos(i * 1.8) * 0.09);
    segments.push({ a, b, t, width: 1 });
    if (i % 5 === 2 && i + 2 < count) {
      const side = i % 2 ? -1 : 1;
      const joint = point(t + 0.6 / count, side * 0.43);
      segments.push({ a: b, b: joint, t, width: 0.6 });
      segments.push({ a: joint, b: point(t + 2 / count, side * 0.62), t, width: 0.35 });
    }
    a = b;
  }
  return segments;
}
