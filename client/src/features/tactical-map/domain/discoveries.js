// Lógica de dominio para los destellos y avisos de descubrimiento (issue #88).
// Pura y sin dependencias de React ni Three.js: reutilizada por el store,
// RevealEffects y DiscoveryNotice.

export const GLOW_COLORS = {
  trampa: '#ef9055',
  botin: '#e8c368',
  puerta: '#80d8cc',
  criatura: '#e06253',
};

const MAX_DISCOVERY_QUEUE = 6;

/**
 * Extrae los elementos visibles del mapa que merecen destello al aparecer por
 * primera vez: trampas, botín, puertas y criaturas enemigas visibles.
 * Solo lee el mapa ya filtrado por el servidor.
 */
export function collectRevealGlows(map) {
  const glows = [];
  for (const token of map?.tokens ?? []) {
    if (token.visible === false) continue;
    if (token.kind === 'trampa') {
      glows.push({ id: `t${token.id}`, kind: 'trampa', position: token.position, color: GLOW_COLORS.trampa });
    } else if (token.kind === 'objeto' && token.hasLoot) {
      glows.push({ id: `t${token.id}`, kind: 'botin', position: token.position, color: GLOW_COLORS.botin });
    } else if (token.kind === 'enemigo') {
      glows.push({ id: `c${token.id}`, kind: 'criatura', position: token.position, color: GLOW_COLORS.criatura });
    }
  }
  const gridSize = map?.gridSize || 1;
  for (const door of map?.doors ?? []) {
    if (door.visible === false) continue;
    glows.push({
      id: `d${door.id}`,
      kind: 'puerta',
      color: GLOW_COLORS.puerta,
      position: {
        x: (door.col + 0.5 + (door.edge ? door.dirX * 0.5 : 0)) * gridSize,
        z: (door.row + 0.5 + (door.edge ? door.dirY * 0.5 : 0)) * gridSize,
      },
    });
  }
  return glows;
}

/**
 * Encola un descubrimiento evitando duplicados por clave estable (`dedupeKey` o
 * `id`) y acotando la cola para que una sala grande nunca bloquee la mesa.
 */
export function enqueueDiscovery(queue, incoming) {
  if (!incoming || !incoming.name) return queue ?? [];
  const list = Array.isArray(queue) ? queue : [];
  const key = incoming.dedupeKey ?? incoming.id;
  if (key && list.some((entry) => (entry.dedupeKey ?? entry.id) === key)) return list;
  return [...list, incoming].slice(-MAX_DISCOVERY_QUEUE);
}

/**
 * Formatea una línea de botín autorizado a partir de los datos confirmados por
 * el servidor (nunca inventa ni lee datos ocultos).
 */
export function formatLootLine(item) {
  if (!item?.name) return '';
  const qty = Number(item.qty) > 1 ? ` ×${Number(item.qty)}` : '';
  const detail = item.detail ? ` · ${item.detail}` : '';
  return `${item.name}${qty}${detail}`;
}

/** Duración visible en ms, proporcional al contenido para poder leerlo bien. */
export function discoveryDurationMs(discovery) {
  if (!discovery) return 5500;
  if (discovery.kind === 'botin') {
    const count = discovery.items?.length ?? 1;
    return Math.min(9500, 5200 + count * 900);
  }
  return 5600;
}

/**
 * Posición en el tablero compuesto del descubrimiento si pertenece a la planta
 * abierta; devuelve null si falta o está en otra planta.
 */
export function discoveryPointOnBoard(discovery, map) {
  if (!discovery || !map?.origin) return null;
  if (discovery.floorId != null && map.floorId != null && Number(discovery.floorId) !== Number(map.floorId)) {
    return null;
  }
  if (!Number.isInteger(discovery.x) || !Number.isInteger(discovery.y)) return null;
  const gridSize = map.gridSize || 1;
  return {
    x: (discovery.x - map.origin.x + 0.5) * gridSize,
    z: (discovery.y - map.origin.y + 0.5) * gridSize,
  };
}
