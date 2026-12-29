// Fondos incluidos para los mapas del mundo. Los dibuja
// client/scripts/generar-fondos.mjs y se sirven como archivos estáticos:
// no dependen de claves de IA ni de servicios externos.
export const WORLD_BACKDROPS = [
  { id: 'costa', name: 'Costa' },
  { id: 'archipielago', name: 'Archipiélago' },
  { id: 'interior', name: 'Tierras interiores' },
  { id: 'ciudad', name: 'Ciudad amurallada' },
  { id: 'cavernas', name: 'Cavernas' },
].map((backdrop) => ({ ...backdrop, url: `/fondos/${backdrop.id}.svg` }));
