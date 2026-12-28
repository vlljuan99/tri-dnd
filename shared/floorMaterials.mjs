// Materiales de suelo para las salas sin imagen. Es puro aspecto: ninguna
// regla de movimiento, visión o terreno los consulta.
export const FLOOR_MATERIALS = [
  { key: 'losa', label: 'Losa de piedra' },
  { key: 'roca', label: 'Roca viva' },
  { key: 'tierra', label: 'Tierra' },
  { key: 'hierba', label: 'Hierba' },
  { key: 'madera', label: 'Madera' },
  { key: 'nieve', label: 'Nieve' },
];

export const isFloorMaterial = (value) => FLOOR_MATERIALS.some(({ key }) => key === value);

// Sin elección del DM, el suelo acompaña al aspecto de muros y relieve.
export const resolveFloorMaterial = (material, terrainStyle) =>
  isFloorMaterial(material) ? material : terrainStyle === 'natural' ? 'tierra' : 'losa';
