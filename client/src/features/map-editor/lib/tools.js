// Herramientas del editor. A la vista, las cinco con las que se monta un
// tablero; el resto espera en «Más». La capa decide qué se atenúa en el lienzo
// mientras la herramienta está activa.
export const BASIC_TOOLS = [
  { id: 'sala', mode: 'add-room', layer: 'estructura', label: 'Sala', glyph: '▦' },
  { id: 'puerta', mode: 'door', layer: 'estructura', label: 'Puerta', glyph: '🚪', doorPlacement: 'edge' },
  { id: 'criatura', mode: 'token', layer: 'contenido', label: 'Criatura', glyph: '👹', kinds: ['enemigo', 'aliado'] },
  { id: 'objeto', mode: 'token', layer: 'contenido', label: 'Objeto', glyph: '🎁', kinds: ['objeto'] },
  { id: 'inicio', mode: 'spawn', layer: 'contenido', label: 'Inicio del grupo', glyph: '⚑' },
];

export const MORE_TOOLS = [
  {
    label: 'Estructura',
    tools: [
      { id: 'pared', mode: 'wall', layer: 'estructura', label: 'Paredes' },
      { id: 'escalera', mode: 'door', layer: 'estructura', label: 'Escaleras y portales', doorPlacement: 'link' },
    ],
  },
  {
    label: 'Contenido',
    tools: [
      { id: 'obstaculo', mode: 'obstacle', layer: 'contenido', label: 'Obstáculos' },
      { id: 'trampa', mode: 'token', layer: 'contenido', label: 'Trampas', kinds: ['trampa'] },
    ],
  },
  {
    label: 'Ambiente',
    tools: [
      { id: 'luz', mode: 'light', layer: 'ambiente', label: 'Luces' },
      { id: 'fluido', mode: 'fluid', layer: 'ambiente', label: 'Fluidos' },
      { id: 'elevacion', mode: 'elevation', layer: 'ambiente', label: 'Elevación' },
      { id: 'terreno', mode: 'terrain', layer: 'ambiente', label: 'Terreno difícil' },
    ],
  },
];

const EXTRA = MORE_TOOLS.flatMap((group) => group.tools);
const ALL = [...BASIC_TOOLS, ...EXTRA];

export const toolById = (id) => ALL.find((tool) => tool.id === id) ?? null;
export const isExtraTool = (id) => EXTRA.some((tool) => tool.id === id);
