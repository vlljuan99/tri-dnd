// Reglas del Atlas que no tocan la base: qué puede haber en un lugar y dónde
// se coloca uno nuevo cuando el DM no elige punto.
export const PLACE_CONTENTS = new Set(['descripcion', 'tablero', 'mapa']);

export function contentOf(location) {
  if (location.target_world_map_id) return 'mapa';
  return location.map_id ? 'tablero' : 'descripcion';
}

// Primer hueco libre empezando por el centro. Las filas van alternas para que
// los nombres, que son anchos, no se tapen entre sí.
const row = (y, xs) => xs.map((x) => ({ x, y }));
const SPOTS = [
  ...row(50, [50]), ...row(30, [34, 66]), ...row(70, [34, 66]), ...row(50, [18, 82]),
  ...row(15, [50, 18, 82]), ...row(88, [50, 18, 82]),
  ...row(40, [50, 18, 82]), ...row(60, [50, 18, 82]), ...row(22, [50, 18, 82]), ...row(80, [50, 18, 82]),
];

export function freeSpot(pins) {
  const isFree = (spot) => pins.every((pin) => Math.abs(pin.x - spot.x) >= 12 || Math.abs(pin.y - spot.y) >= 7);
  return SPOTS.find(isFree) ?? SPOTS[pins.length % SPOTS.length];
}
