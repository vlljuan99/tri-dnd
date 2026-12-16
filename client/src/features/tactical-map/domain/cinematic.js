import { MAX_ZOOM } from './camera.js';
import { walkPose } from './tokenMotion.js';

const smooth = (v) => {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

// Encajar ambos extremos en los ejes de pantalla, incluso al girar el mapa.
// Dejamos sitio para las dos peanas y las franjas de iniciativa y acciones.
export function duelFrame(a, b, zoom, size, view, grid, intensity, critical) {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  const c = Math.cos(view.azimuth);
  const s = Math.sin(view.azimuth);
  const width = Math.abs(dx * c - dz * s) + 2.4 * grid;
  const height = Math.abs(dx * s + dz * c) * Math.cos(view.tilt) + 2.4 * grid;
  return {
    x: (a.x + b.x) / 2, z: (a.z + b.z) / 2,
    zoom: Math.min(MAX_ZOOM, zoom * (1 + intensity * (critical ? 0.32 : 0.14)),
      size.width * 0.84 / width, Math.max(size.height * 0.36, size.height - 430) / height),
  };
}

// Cada toma conserva la vista previa a la primera acción. Si se solapan,
// la siguiente parte del fotograma actual sin acumular aumentos de zoom.
export function cinematicPose(shot, now) {
  const { home, start, from, walk, intensity } = shot;
  const elapsed = now - start;
  const hold = walk ? walk.duration + 110 : Math.max(380, shot.contact - start + 310);
  if (elapsed >= hold + 460) return null;
  let goal = shot.goal;
  if (walk) {
    const point = {};
    walkPose(walk, now, point);
    const first = walk.points[0];
    goal = {
      x: home.x + (point.x - first.x) * intensity,
      z: home.z + (point.z - first.z) * intensity,
      zoom: home.zoom,
    };
  }
  const enter = smooth(elapsed / (walk ? 125 : 290));
  const leave = smooth((elapsed - hold) / 460);
  const pose = {};
  for (const k of ['x', 'z', 'zoom']) pose[k] = mix(mix(from[k], goal[k], enter), home[k], leave);
  return pose;
}

// Vibración amortiguada en píxeles para que el zoom no amplifique el golpe.
export function tremor(age, intensity, zoom) {
  if (age < 0 || age >= 290) return null;
  const amplitude = 5 * intensity * (1 - age / 290) ** 2 / zoom;
  return { x: amplitude * Math.sin(age * 0.105), z: amplitude * Math.sin(age * 0.153) };
}
