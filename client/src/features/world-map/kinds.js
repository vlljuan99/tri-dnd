// Icono de cada lugar en el mapa. Qué hay en él (tablero, otro mapa o solo una
// descripción) lo dicen sus enlaces, no el icono; un lugar con mapa propio
// lleva siempre el de ciudad.
export const LOCATION_KINDS = [
  { value: 'lugar', label: 'Lugar', glyph: '📍' },
  { value: 'dungeon', label: 'Peligro', glyph: '⚔' },
  { value: 'ciudad', label: 'Ciudad o región', glyph: '🏰' },
  { value: 'campamento', label: 'Campamento', glyph: '⛺' },
  { value: 'evento', label: 'Evento de camino', glyph: '❗' },
];

export function kindGlyph(kind) {
  return LOCATION_KINDS.find((k) => k.value === kind)?.glyph ?? '⚔';
}

export function kindLabel(kind) {
  return LOCATION_KINDS.find((k) => k.value === kind)?.label ?? 'Peligro';
}
