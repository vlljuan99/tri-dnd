export const TACTICAL_CAMERA_DISTANCE = 60;

const TIME_COLORS = {
  amanecer: '#202022',
  dia: '#15191b',
  atardecer: '#1d1b20',
  noche: '#080e17',
};

// De dónde viene la luz principal, en casillas y desde el centro del tablero.
// Al amanecer y al atardecer entra rasante y alarga las sombras; el sol cruza
// de este a oeste y la luna queda alta y fría.
const SUNS = {
  amanecer: { direction: [0.86, 0.46, -0.24], color: '#ffc6a0', strength: 3, fill: 0.85 },
  dia: { direction: [-0.38, 0.86, -0.34], color: '#fff3dc', strength: 2.5, fill: 0.62 },
  atardecer: { direction: [-0.88, 0.4, 0.2], color: '#ffab70', strength: 3.6, fill: 0.9 },
  noche: { direction: [-0.42, 0.84, -0.32], color: '#bfcce4', strength: 2.3, fill: 0.62 },
};
// Un cielo cubierto reparte la luz: menos sombra marcada y más relleno.
const COVER = { lluvia: 0.5, niebla: 0.6 };

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function sceneLighting(map, hasLights) {
  const time = map.timeOfDay ?? 'dia';
  const nightFactor = time === 'noche' ? 0.34 : time === 'atardecer' || time === 'amanecer' ? 0.68 : 1;
  // La hora sigue marcando el objetivo, pero ninguna escena visible cae por
  // debajo de este suelo. Las antorchas suman una pequeña base global y sus
  // pointLight aportan después las pozas cálidas locales: nunca oscurecen el
  // ambiente por el mero hecho de existir.
  const ambientTarget = 0.95 * nightFactor + (hasLights ? 0.05 : 0);
  const directionalTarget = 0.7 * nightFactor + (hasLights ? 0.03 : 0);
  return {
    background: TIME_COLORS[time] ?? TIME_COLORS.dia,
    ambient: Math.max(0.56, ambientTarget),
    directional: Math.max(0.42, directionalTarget),
    sun: SUNS[time] ?? SUNS.dia,
    cover: COVER[map.weather] ?? 1,
  };
}

export function weatherFog(map) {
  const weather = map.weather ?? 'despejado';
  if (weather !== 'niebla' && weather !== 'lluvia') return null;

  const parsedIntensity = Number(map.weatherIntensity ?? 0.55);
  const intensity = clamp(Number.isFinite(parsedIntensity) ? parsedIntensity : 0.55, 0, 1);
  const width = Math.max(Number(map.width) || 0, 1);
  const height = Math.max(Number(map.height) || 0, 1);
  const boardRadius = Math.hypot(width, height) / 2;

  // La cámara orbita a 60 unidades del centro. El límite lejano debe superar
  // además el radio del tablero o Three.js lo reemplaza entero por el color
  // de la niebla, que fue lo que ocultó mapa, rejilla y tokens en producción.
  const farthestBoardPoint = TACTICAL_CAMERA_DISTANCE + boardRadius;

  if (weather === 'lluvia') {
    return {
      color: '#283039',
      near: TACTICAL_CAMERA_DISTANCE - 10 - intensity * 4,
      far: farthestBoardPoint + 18 - intensity * 4,
    };
  }

  return {
    color: '#6e7471',
    near: TACTICAL_CAMERA_DISTANCE - 18 - intensity * 5,
    far: farthestBoardPoint + 9 - intensity * 4,
  };
}
