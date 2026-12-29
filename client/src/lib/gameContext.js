// El tirador flotante solo pertenece a pantallas donde se juega de verdad.
// Mantener esta lista positiva evita que reaparezca por accidente en nuevos
// pasos de preparación, archivos o editores.
export function isDiceContext(pathname) {
  const segments = String(pathname ?? '')
    .split('/')
    .filter(Boolean);

  return (
    ['campanas', 'personajes'].includes(segments[0]) &&
    segments.length === 2 && /^\d+$/.test(segments[1])
  );
}

// La entrada a una campaña nunca usa el campamento como antesala. Si el
// mundo tiene un tablero para la ubicación actual, se abre; en caso contrario
// se muestra el mapa de mundo para que el usuario decida adónde ir.
export function initialCampaignScreen({ hasWorldMap, currentLocationId, currentLocation }) {
  if (!hasWorldMap) return 'board';
  if (!currentLocationId || currentLocation?.targetMapId) return 'world';
  return currentLocation?.mapId ? 'board' : 'world';
}

// Toda mesa nace por turnos, así que `combat.active` no basta para anunciar un
// turno. Mismo criterio que `in_combat` en el hub: sesión abierta (o partida sin
// DM), alguien con el turno y algún enemigo en pie. El jugador no recibe los PG
// exactos, solo la etiqueta de salud.
export function announcesTurn({ combat, isLive, isSolo }) {
  if (!combat?.active || combat.turnId == null || !(isLive || isSolo)) return false;
  return (combat.combatants ?? []).some(
    (c) => c.kind === 'enemigo' && c.healthLabel !== 'caído' && (c.hpCurrent == null || c.hpCurrent > 0)
  );
}
