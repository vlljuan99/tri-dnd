// Dónde puede saltar cada disparador: el espejo de lo que consultan las
// funciones fire* de services/events.js. Lo que no esté aquí se aceptaba y no saltaba nunca.
// Los manuales no saltan solos: son un recordatorio y valen en cualquier sitio
// menos en una ruta, que solo tiene contexto mientras se recorre.
const TARGETS_BY_TRIGGER = {
  manual: new Set(['campana', 'sala', 'marcador', 'ubicacion']),
  rondas: new Set(['campana', 'sala', 'marcador', 'ubicacion']),
  revelar: new Set(['sala', 'ubicacion', 'ruta']),
};

export function eventFitsTarget(triggerKind, targetType) {
  return Boolean(TARGETS_BY_TRIGGER[triggerKind]?.has(targetType));
}
