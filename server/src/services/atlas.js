// Operaciones del Atlas sobre lugares (world_locations). Cada una deja un
// estado completo: nunca un tablero sin su lugar ni un grupo dentro de un mapa
// al que ya no se llega.
import { db } from '../db.js';
import { contentOf, freeSpot } from '../rules/atlas.js';
import { createMap, getMap } from './mapLibrary.js';

const fail = (status, message) => Object.assign(new Error(message), { status });

export function getWorldMap(campaignId, worldMapId) {
  return db.prepare('SELECT * FROM world_maps WHERE id = ? AND campaign_id = ?').get(worldMapId, campaignId);
}

// El padre de un submapa es el pin que salta a él (no hay parent_id en la tabla)
export function getParentLocation(campaignId, worldMapId) {
  return db
    .prepare('SELECT * FROM world_locations WHERE campaign_id = ? AND target_world_map_id = ? ORDER BY id LIMIT 1')
    .get(campaignId, worldMapId);
}

// ¿Está `mapId` en `ancestorId` o en algo que cuelga de él? Sirve para no crear
// ciclos (un mapa dentro de sí mismo) y para saber si el grupo está dentro.
export function isInside(campaignId, mapId, ancestorId) {
  let cursor = mapId ?? null;
  const seen = new Set();
  while (cursor != null && !seen.has(cursor)) {
    if (cursor === ancestorId) return true;
    seen.add(cursor);
    cursor = getParentLocation(campaignId, cursor)?.world_map_id ?? null;
  }
  return false;
}

const pinsOf = (worldMapId) => db.prepare('SELECT x, y FROM world_locations WHERE world_map_id = ?').all(worldMapId);

const groupOf = (campaignId) =>
  db.prepare('SELECT current_location_id, current_world_map_id FROM game_tables WHERE campaign_id = ?').get(campaignId);

function moveGroup(campaignId, locationId, worldMapId) {
  db.prepare(
    "UPDATE game_tables SET current_location_id = ?, current_world_map_id = ?, updated_at = datetime('now') WHERE campaign_id = ?"
  ).run(locationId, worldMapId, campaignId);
}

function setActiveBoard(campaignId, boardId) {
  db.prepare("UPDATE game_tables SET active_map_id = ?, updated_at = datetime('now') WHERE campaign_id = ?").run(
    boardId,
    campaignId
  );
}

// Coloca al grupo en un lugar de cualquier nivel sin que sea un viaje: ni ruta,
// ni jornadas, ni eventos. El DM puede cambiar de idea mientras prepara, así
// que el lugar no queda descubierto hasta que se juega en él (discoverGroupPlace).
export function placeGroup(campaignId, location) {
  moveGroup(campaignId, location.id, location.target_world_map_id ?? location.world_map_id);
  setActiveBoard(campaignId, location.map_id ?? null);
}

// Donde está el grupo, y los mapas por los que se llega, dejan de ser secretos
export function discoverGroupPlace(campaignId) {
  const discover = db.prepare('UPDATE world_locations SET hidden = 0, visited = 1 WHERE id = ?');
  const group = groupOf(campaignId);
  const seen = new Set();
  let place = db
    .prepare('SELECT * FROM world_locations WHERE id = ? AND campaign_id = ?')
    .get(group?.current_location_id ?? null, campaignId);
  while (place && !seen.has(place.id)) {
    seen.add(place.id);
    discover.run(place.id);
    place = getParentLocation(campaignId, place.world_map_id);
  }
  return seen.size > 0;
}

// Llevar un tablero a la mesa cuando el grupo aún no está en ningún sitio lo
// coloca en el lugar de ese tablero
export function placeGroupAtBoard(campaignId, boardId) {
  if (groupOf(campaignId)?.current_location_id) return false;
  const place = db
    .prepare('SELECT * FROM world_locations WHERE campaign_id = ? AND map_id = ? ORDER BY id LIMIT 1')
    .get(campaignId, boardId);
  if (place) placeGroup(campaignId, place);
  return Boolean(place);
}

// Un mapa al que deja de saltar su pin queda sin colocar. Con el grupo dentro
// se quedaría sin camino de vuelta.
export function assertGroupOutside(campaignId, worldMapId) {
  if (worldMapId && isInside(campaignId, groupOf(campaignId)?.current_world_map_id, worldMapId)) {
    throw fail(409, 'El grupo está ahora dentro de este mapa. Sácalo desde la mesa antes de cambiarlo.');
  }
}

export function insertPlace({ campaignId, worldMapId, name, x, y, kind = 'dungeon', hidden = 0, visited = 0, boardId = null }) {
  const position =
    (db.prepare('SELECT MAX(position) AS p FROM world_locations WHERE campaign_id = ?').get(campaignId).p ?? -1) + 1;
  const spot = freeSpot(pinsOf(worldMapId));
  return Number(
    db
      .prepare(
        `INSERT INTO world_locations (campaign_id, world_map_id, name, x, y, position, kind, hidden, visited, map_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(campaignId, worldMapId, name, x ?? spot.x, y ?? spot.y, position, kind, hidden ? 1 : 0, visited ? 1 : 0, boardId)
      .lastInsertRowid
  );
}

const createWorldMap = (campaignId, name) =>
  Number(db.prepare('INSERT INTO world_maps (campaign_id, name) VALUES (?, ?)').run(campaignId, name).lastInsertRowid);

// Mapa existente que se quiere colgar de un lugar: suelto y sin ciclos
function assertPlaceableMap(campaign, location, worldMapId) {
  if (!getWorldMap(campaign.id, worldMapId)) throw fail(400, 'Ese mapa no pertenece a la campaña');
  if (worldMapId === campaign.root_world_map_id || isInside(campaign.id, location.world_map_id, worldMapId)) {
    throw fail(400, 'Un mapa no puede estar dentro de sí mismo');
  }
  const parent = getParentLocation(campaign.id, worldMapId);
  if (parent && parent.id !== location.id) throw fail(400, `Ese mapa ya está en «${parent.name}»`);
}

// Cambia qué hay en un lugar. No borra nada: el tablero o el mapa que deja de
// estar aquí queda sin colocar. La excepción es pasar de tablero a mapa, donde
// el tablero se conserva como primer lugar del mapa nuevo.
export function setPlaceContent(campaign, location, content, { boardId = null, worldMapId = null } = {}) {
  const current = contentOf(location);
  if (content === current && boardId == null && worldMapId == null) return;
  const group = groupOf(campaign.id);
  const groupIsHere = group?.current_location_id === location.id;
  // El icono de ciudad solo describe lugares con mapa propio
  const plainKind = location.kind === 'ciudad' ? 'dungeon' : location.kind;

  if (content === 'mapa') {
    if (worldMapId != null) assertPlaceableMap(campaign, location, worldMapId);
    if (location.target_world_map_id !== worldMapId) assertGroupOutside(campaign.id, location.target_world_map_id);
    const target = worldMapId ?? createWorldMap(campaign.id, location.name);
    let groupLocation = location.id;
    if (current === 'tablero') {
      const board = getMap(campaign.id, location.map_id);
      groupLocation = insertPlace({
        campaignId: campaign.id,
        worldMapId: target,
        name: board?.name ?? location.name,
        kind: plainKind,
        hidden: location.hidden,
        visited: location.visited,
        boardId: location.map_id,
      });
    }
    db.prepare("UPDATE world_locations SET kind = 'ciudad', map_id = NULL, target_world_map_id = ? WHERE id = ?").run(
      target,
      location.id
    );
    if (groupIsHere) moveGroup(campaign.id, groupLocation, target);
    return;
  }

  assertGroupOutside(campaign.id, location.target_world_map_id);
  let board = null;
  if (content === 'tablero') {
    if (boardId != null && !getMap(campaign.id, boardId)) throw fail(400, 'Ese tablero no pertenece a la campaña');
    board = boardId ?? createMap(campaign.id, location.name);
  }
  db.prepare('UPDATE world_locations SET kind = ?, map_id = ?, target_world_map_id = NULL WHERE id = ?').run(
    plainKind,
    board,
    location.id
  );
  if (groupIsHere) setActiveBoard(campaign.id, board);
}

// Lleva un lugar a otro mapa con todo lo que contiene. Sus rutas unían lugares
// del mapa anterior, así que desaparecen (y sus eventos, por el trigger de v52).
export function movePlace(campaign, location, worldMapId, { x, y } = {}) {
  if (!getWorldMap(campaign.id, worldMapId)) throw fail(400, 'Ese mapa no pertenece a la campaña');
  if (worldMapId === location.world_map_id) return { removedRoutes: 0 };
  if (location.target_world_map_id && isInside(campaign.id, worldMapId, location.target_world_map_id)) {
    throw fail(400, 'Un lugar no puede moverse dentro de sí mismo');
  }
  const removedRoutes = db
    .prepare('DELETE FROM world_routes WHERE campaign_id = ? AND (from_location_id = ? OR to_location_id = ?)')
    .run(campaign.id, location.id, location.id).changes;
  const spot = freeSpot(pinsOf(worldMapId));
  db.prepare('UPDATE world_locations SET world_map_id = ?, x = ?, y = ? WHERE id = ?').run(
    worldMapId,
    x ?? spot.x,
    y ?? spot.y,
    location.id
  );
  const group = groupOf(campaign.id);
  if (group?.current_location_id === location.id && !location.target_world_map_id) {
    moveGroup(campaign.id, location.id, worldMapId);
  }
  return { removedRoutes };
}

// El lugar, su tablero y su mapa se ven como una sola cosa: si se llamaban
// igual, siguen llamándose igual.
export function renamePlaceContent(campaignId, location, name) {
  db.prepare('UPDATE world_maps SET name = ? WHERE id = ? AND campaign_id = ? AND name = ?').run(
    name,
    location.target_world_map_id,
    campaignId,
    location.name
  );
  db.prepare('UPDATE maps SET name = ? WHERE id = ? AND campaign_id = ? AND name = ?').run(
    name.slice(0, 80),
    location.map_id,
    campaignId,
    location.name.slice(0, 80)
  );
}
