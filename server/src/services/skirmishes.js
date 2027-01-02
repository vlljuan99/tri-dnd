import { db } from '../db.js';
import { ensureCharacterTokens, getMap, spawnRoomEnemies } from './mapLibrary.js';
import { getSkirmishPreset, soloMap } from './skirmishPresets.js';
import { restoreResources } from './classResources.js';
import { instantiateMap } from './templates.js';
import { ensureCombatantForCharacter } from './turnEconomy.js';

// Sembrado de una escaramuza a partir de un snapshot de mapa: sirve tanto para
// los escenarios de fábrica (services/skirmishPresets.js) como para las
// plantillas propias del DM. La partida queda lista para jugar: tablero
// activo, salas de inicio abiertas y los enemigos a la vista ya en el tracker
// de iniciativa con su tirada hecha.
//
// Las plantillas propias pueden seguir naciendo sin PJ ni turno activo; los
// presets oficiales reciben el PJ durante la misma transacción y arrancan.

/**
 * Crea el mapa de la escaramuza en la campaña y la deja lista para jugar.
 * Devuelve `{ mapId, revealedRoomIds, enemies }`.
 */
export function seedSkirmishMap(
  campaignId,
  userId,
  mapData,
  { name, enemyAi = false, soloPartySize = null, presetId = null } = {}
) {
  // Los mapas conservan todos sus encuentros de diseño; una prueba con un único
  // PJ usa la versión recortada.
  const mapId = instantiateMap(campaignId, userId, soloPartySize === 1 ? soloMap(mapData) : mapData, name);
  // El mapa recuerda de qué escenario de fábrica salió para pintar sus
  // figuras con las imágenes del administrador (services/skirmishImages.js)
  if (presetId) db.prepare('UPDATE maps SET skirmish_preset_id = ? WHERE id = ?').run(presetId, mapId);

  // `instantiateMap` crea toda sala sin revelar (lo correcto para una
  // plantilla que el DM estampa en su dungeon). Una escaramuza sí abre las
  // salas de partida: se identifican por posición, porque las filas se
  // insertaron en el mismo orden que trae el snapshot.
  const floors = db
    .prepare('SELECT id FROM map_floors WHERE map_id = ? ORDER BY position, id')
    .all(mapId);
  const revealedRoomIds = [];
  floors.forEach((floor, floorIndex) => {
    const rooms = db.prepare('SELECT id FROM map_rooms WHERE floor_id = ? ORDER BY id').all(floor.id);
    (mapData.floors?.[floorIndex]?.rooms ?? []).forEach((room, roomIndex) => {
      if (room.revealed && rooms[roomIndex]) revealedRoomIds.push(rooms[roomIndex].id);
    });
  });

  // Un snapshot sin ninguna sala marcada (p. ej. una plantilla vieja) abriría
  // un tablero completamente a oscuras: en ese caso se revela la primera.
  if (!revealedRoomIds.length && floors.length) {
    const first = db.prepare('SELECT id FROM map_rooms WHERE floor_id = ? ORDER BY id LIMIT 1').get(floors[0].id);
    if (first) revealedRoomIds.push(first.id);
  }
  if (revealedRoomIds.length) {
    db.prepare(
      `UPDATE map_rooms SET revealed = 1 WHERE id IN (${revealedRoomIds.map(() => '?').join(', ')})`
    ).run(...revealedRoomIds);
  }

  db.prepare(
    'UPDATE game_tables SET active_map_id = ?, enemy_ai_enabled = ? WHERE campaign_id = ?'
  ).run(mapId, enemyAi ? 1 : 0, campaignId);
  // Las iniciativas quedan preparadas, pero todavía no existe un turno
  // activo: la escaramuza nace sin PJ y no debe avanzar entre enemigos solos.
  // «Añadir grupo» o activar el modo por turnos iniciará el orden después.
  const enemies = spawnRoomEnemies(campaignId, revealedRoomIds, { startCombat: false });
  if (presetId === 'primordial') {
    db.prepare(`UPDATE combatants SET primordial_parts = '{"facing":0}'
                WHERE campaign_id = ? AND map_token_id IN
                (SELECT t.id FROM map_tokens t JOIN map_rooms r ON r.id=t.room_id
                 JOIN map_floors f ON f.id=r.floor_id WHERE f.map_id = ? AND t.figure_key = 'enemigo-dragon-primordial')`)
      .run(campaignId, mapId);
  }
  return { mapId, revealedRoomIds, enemies };
}

/**
 * Monta la aventura en solitario: tablero, PJ recuperado y primer turno. Sirve
 * al crear la partida y al reintentarla.
 */
export function startSoloAdventure(campaignId, userId, source, characterId) {
  const { mapId } = seedSkirmishMap(campaignId, userId, source.mapData, {
    name: source.mapData.name,
    enemyAi: source.enemyAi,
    soloPartySize: 1,
    presetId: source.presetId ?? null,
  });
  // Es una prueba autocontenida, no una continuación de la aventura anterior:
  // el PJ entra recuperado aunque su ficha estuviera a 0 PG.
  db.prepare(
    `UPDATE characters
        SET hp_current = hp_max, hp_temp = 0,
            spells = json_remove(json_set(spells, '$.slotsUsed', json('{}')), '$.lastCast'), updated_at = datetime('now')
      WHERE id = ?`
  ).run(characterId);
  restoreResources(characterId, 'largo');
  ensureCharacterTokens(getMap(campaignId, mapId), campaignId);
  const joined = ensureCombatantForCharacter(campaignId, characterId, { firstTurn: true });
  return { mapId, encounterStarted: Boolean(joined?.encounterStarted) };
}

/**
 * Vuelve a empezar una aventura en solitario de un escenario de fábrica: tira
 * el tablero jugado y monta uno nuevo. Conserva el nivel ganado y lo que el
 * personaje llevaba encima; lo gastado en consumibles no vuelve.
 */
export function retrySoloAdventure(campaign, userId) {
  const presetId = db
    .prepare('SELECT skirmish_preset_id AS id FROM maps WHERE campaign_id = ? AND skirmish_preset_id IS NOT NULL ORDER BY id DESC')
    .get(campaign.id)?.id;
  const character = db
    .prepare("SELECT id FROM characters WHERE campaign_id = ? AND user_id = ? AND kind = 'pj' ORDER BY id LIMIT 1")
    .get(campaign.id, userId);
  if (!presetId) return { error: 'Esta partida no parte de un escenario preparado' };
  if (!character) return { error: 'Esta partida no tiene un aventurero asignado' };
  const source = resolveSkirmishSource({ presetId });
  if (source.error) return source;
  let started = null;
  db.transaction(() => {
    db.prepare('DELETE FROM opportunity_attacks WHERE campaign_id = ?').run(campaign.id);
    db.prepare('DELETE FROM combatants WHERE campaign_id = ?').run(campaign.id);
    db.prepare(
      'UPDATE game_tables SET active_map_id = NULL, combat_active = 1, combat_round = 1, combat_turn_id = NULL WHERE campaign_id = ?'
    ).run(campaign.id);
    db.prepare('DELETE FROM maps WHERE campaign_id = ? AND skirmish_preset_id IS NOT NULL').run(campaign.id);
    started = startSoloAdventure(campaign.id, userId, source, character.id);
  })();
  return { ok: true, characterId: character.id, encounterStarted: Boolean(started?.encounterStarted) };
}

/** Nivel inicial que declara un escenario: el extremo bajo de «3-4», o 1. */
export function suggestedLevelFloor(suggested) {
  const match = /\d+/.exec(String(suggested ?? ''));
  const level = match ? Number(match[0]) : 1;
  return Math.max(1, Math.min(20, level));
}

/**
 * Snapshot de mapa a instanciar y ajustes de la campaña, a partir de lo que
 * pidió el cliente: un escenario de fábrica (`presetId`) o una plantilla de
 * escaramuza propia (`templateId`). Devuelve `{ error }` si no vale.
 */
export function resolveSkirmishSource({ presetId, template, withDm = false }) {
  if (presetId) {
    const preset = getSkirmishPreset(presetId);
    if (!preset) return { error: 'Ese escenario predefinido no existe' };
    if (withDm && !preset.dmPlayers) return { error: 'Ese escenario solo se juega sin DM' };
    return {
      presetId: preset.id,
      mapData: preset.map,
      name: preset.name,
      maxPlayers: withDm ? preset.dmPlayers : preset.players,
      enemyAi: !withDm && preset.enemyAi === true,
      soloMode: !withDm && preset.soloMode === true,
      briefing: preset.briefing,
      objectives: preset.objectives,
      // Fase D: el escenario declara su nivel recomendado como texto
      // («3-4»); la mesa se monta con el extremo bajo como nivel inicial. Un
      // PJ que ya existe entra con el suyo y no se recalcula.
      startingLevel: suggestedLevelFloor(preset.suggestedLevel),
    };
  }
  if (template) {
    return {
      mapData: template.data,
      name: template.row.name,
      maxPlayers: null,
      enemyAi: false,
      soloMode: false,
    };
  }
  return {};
}
