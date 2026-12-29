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

export const TARGET_LABELS = {
  campana: 'Toda la campaña',
  sala: 'Una sala',
  marcador: 'Un marcador',
  ubicacion: 'Una ubicación del mundo',
  ruta: 'Una ruta del mundo',
};

const TARGET_LISTS = { sala: 'rooms', marcador: 'tokens', ubicacion: 'locations', ruta: 'routes' };

/** Sitios concretos de un tipo; null si el tipo no necesita elegir ninguno. */
export const targetOptions = (type, targets) => (TARGET_LISTS[type] ? targets?.[TARGET_LISTS[type]] ?? [] : null);

/**
 * Sitio que vale de verdad para ese disparador: conserva lo elegido si sigue
 * teniendo sentido y, si no, pasa al primer tipo que tenga dónde colgarlo.
 * `ready` indica si ya se puede guardar.
 */
export function resolveTarget({ type, id }, triggerKind, targets, options) {
  const types = targetTypesFor(triggerKind, options);
  const usable = (candidate) => targetOptions(candidate, targets)?.length !== 0;
  const nextType = types.includes(type) ? type : types.find(usable) ?? types[0];
  const list = targetOptions(nextType, targets);
  if (!list) return { types, type: nextType, id: null, ready: true };
  const chosen = list.find((item) => item.id === Number(id)) ?? (list.length === 1 ? list[0] : null);
  return { types, type: nextType, id: chosen?.id ?? null, ready: Boolean(chosen) };
}

export function triggerSummary(event, targetType = null) {
  if (event.triggerKind === 'rondas') return `cada ${event.triggerEvery} ronda${event.triggerEvery === 1 ? '' : 's'}`;
  if (event.triggerKind !== 'revelar') return 'manual';
  return { ruta: 'al recorrer la ruta', ubicacion: 'al llegar', sala: 'al revelarse' }[targetType] ?? 'al revelarse o viajar';
}
