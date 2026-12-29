// Dónde puede saltar cada disparador. Espejo de server/src/rules/eventTargets.js:
// aquí solo decide qué se ofrece; el servidor revalida siempre.
const TARGETS_BY_TRIGGER = {
  manual: ['campana', 'sala', 'marcador', 'ubicacion'],
  rondas: ['campana', 'sala', 'marcador', 'ubicacion'],
  revelar: ['sala', 'ubicacion', 'ruta'],
};
const WORLD_TARGETS = new Set(['ubicacion', 'ruta']);

export function targetTypesFor(triggerKind, { allowWorldLocations = true } = {}) {
  const types = TARGETS_BY_TRIGGER[triggerKind] ?? TARGETS_BY_TRIGGER.manual;
  return allowWorldLocations ? types : types.filter((type) => !WORLD_TARGETS.has(type));
}
