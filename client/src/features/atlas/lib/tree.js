// El mundo como árbol de lugares. El servidor manda mapas con sus pins; aquí
// solo se ordenan para pintarlos y se anticipa qué movimientos aceptará.

export const PLACE_CONTENTS = [
  { value: 'tablero', glyph: '⚔', label: 'Un tablero', hint: 'Para jugar escenas y combates' },
  { value: 'mapa', glyph: '🗺', label: 'Otro mapa', hint: 'Una región o ciudad con sus lugares' },
  { value: 'descripcion', glyph: '✎', label: 'Solo una descripción', hint: 'Un sitio que narras tú' },
];

export function contentOf(place) {
  if (place.targetMapId) return 'mapa';
  return place.mapId ? 'tablero' : 'descripcion';
}

export function buildAtlasTree(world, boards) {
  const worldMaps = world?.maps ?? [];
  const mapsById = new Map(worldMaps.map((map) => [map.id, map]));
  const boardsById = new Map((boards ?? []).map((board) => [board.id, board]));
  const seen = new Set();

  function childrenOf(map) {
    if (!map || seen.has(map.id)) return [];
    seen.add(map.id);
    return (map.locations ?? []).map((place) => {
      const worldMap = mapsById.get(place.targetMapId) ?? null;
      return {
        key: `lugar-${place.id}`,
        name: place.name,
        content: contentOf(place),
        place,
        worldMap,
        board: boardsById.get(place.mapId) ?? null,
        children: childrenOf(worldMap),
      };
    });
  }

  const root = mapsById.get(world?.rootMapId) ?? null;
  const placedBoards = new Set(worldMaps.flatMap((map) => map.locations ?? []).map((place) => place.mapId));
  return {
    root: { key: 'mundo', name: root?.name ?? 'Mapa de mundo', content: 'mapa', place: null, worldMap: root, children: childrenOf(root) },
    loose: [
      ...worldMaps
        .filter((map) => map.id !== root?.id && !map.parent)
        .map((map) => ({ key: `mapa-${map.id}`, name: map.name, content: 'mapa', place: null, worldMap: map, children: childrenOf(map) })),
      ...(boards ?? [])
        .filter((board) => !placedBoards.has(board.id))
        .map((board) => ({ key: `tablero-${board.id}`, name: board.name, content: 'tablero', place: null, board, children: [] })),
    ],
  };
}

const plain = (text) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

// Deja las ramas que coinciden y el camino hasta ellas
export function filterNodes(nodes, query) {
  const wanted = plain(query.trim());
  if (!wanted) return nodes;
  return nodes.flatMap((node) => {
    if (plain(node.name).includes(wanted)) return [node];
    const children = filterNodes(node.children, query);
    return children.length ? [{ ...node, children }] : [];
  });
}

// Cadena de mapas desde el de arriba del todo hasta `mapId`
export function pathTo(world, mapId) {
  const chain = [];
  let cursor = world?.maps.find((map) => map.id === mapId);
  while (cursor && !chain.includes(cursor)) {
    chain.unshift(cursor);
    const parentId = cursor.parent?.mapId;
    cursor = parentId ? world.maps.find((map) => map.id === parentId) : null;
  }
  return chain;
}

// Mapas donde puede ir algo: cualquiera menos el que se mueve y los de dentro
export function destinationsFor(world, movedMapId = null) {
  return (world?.maps ?? [])
    .map((map) => ({ id: map.id, path: pathTo(world, map.id) }))
    .filter(({ path }) => movedMapId == null || !path.some((map) => map.id === movedMapId))
    .map(({ id, path }) => ({ id, label: path.map((map) => map.name).join(' › ') }));
}

export function canDrop(world, node, mapId) {
  if (!node || mapId == null || node.place?.worldMapId === mapId) return false;
  return destinationsFor(world, node.worldMap?.id).some((destination) => destination.id === mapId);
}

export function routesOf(world, place) {
  const map = world?.maps.find((candidate) => candidate.id === place.worldMapId);
  return (map?.routes ?? []).filter((route) => [route.fromLocationId, route.toLocationId].includes(place.id));
}
