import { cellKey, disabledCellsToSet } from './cells.js';
import { cellGroundY } from './elevation.js';

// Solo usa la planta que ya ha recibido la vista. No inferir focos ni
// decorados a partir de las coordenadas del escenario de fábrica.
export function ambience(map) {
  if (map.ambience === 'forja' || map.ambience === 'cripta') return map.ambience;
  const rooms = map.rooms ?? [];
  const has = (fluid) => rooms.some(r => r.fluidCells?.some(cell => cell[2] === fluid));
  if (has('lava') || rooms.some(r => r.backgroundUrl === '/skirmishes/puente-igneo.webp')) return 'forja';
  if (map.landscape === 'desfiladero' || map.terrainStyle === 'natural' ||
      rooms.some(r => r.floorMaterial === 'hierba')) return 'bosque';
  if (has('agua') || rooms.some(r => r.backgroundUrl === '/skirmishes/cripta-anegada.webp')) return 'cripta';
  if (rooms.some(r => r.floorMaterial === 'madera') || /castillo|palacio|fortaleza/i.test(map.name)) return 'castillo';
  return 'mazmorra';
}

// Las pozas separadas comparten el presupuesto de antorchas. Elegir
// puntos espaciados dentro del fluido evita iluminar el centro seco de un anillo.
export function fluidLights(map, elevation) {
  const lights = [];
  const size = map.gridSize;
  for (const room of map.rooms ?? []) {
    if (room.revealed === false) continue;
    const disabled = disabledCellsToSet(room.disabledCells);
    for (const [c, r, type] of room.fluidCells ?? []) {
      if (type !== 'lava' && type !== 'arcana') continue;
      if (c < 0 || r < 0 || c >= room.width || r >= room.height || disabled.has(cellKey(c,r))) continue;
      const col = room.col + c, row = room.row + r;
      const x = (col + .5) * size, z = (row + .5) * size;
      if (lights.some(l => Math.hypot(l.x - x, l.z - z) < 4 * size)) continue;
      lights.push({ type, x, z, y: cellGroundY(elevation,col,row) + .58 * size });
      if (lights.length === 4) return lights;
    }
  }
  return lights;
}
