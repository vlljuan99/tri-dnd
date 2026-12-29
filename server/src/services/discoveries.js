import { db } from '../db.js';
import { creatureIdentity } from './bestiary.js';
import { ensureCharacterTokens, getActiveMapId, getMap, playerVisibilityForMap } from './mapLibrary.js';

// Descubrimientos persistentes de la mesa (issue #88):
// - Primeras criaturas visibles (y presentaciones de jefe) filtradas por la
//   misma visión/niebla del servidor que `/mapa-activo`.
// - Detalle de botín autorizado tras saquear un cofre o recibir reparto del DM.
// - Sin anticipar secretos: los nombres ocultos (`true_name`) jamás envían el
//   nombre real, el índice SRD, la especie ni la imagen del monstruo; un
//   jugador sin visión no recibe evento, nombre, imagen ni sonido.

const SIZE_ES = {
  Tiny: 'Diminuta',
  Small: 'Pequeña',
  Medium: 'Mediana',
  Large: 'Grande',
  Huge: 'Enorme',
  Gargantuan: 'Gargantuesca',
};

const TYPE_ES = {
  aberration: 'aberración',
  beast: 'bestia',
  celestial: 'celestial',
  construct: 'constructo',
  dragon: 'dragón',
  elemental: 'elemental',
  fey: 'feérico',
  fiend: 'infernal',
  giant: 'gigante',
  humanoid: 'humanoide',
  monstrosity: 'monstruosidad',
  ooze: 'cieno',
  plant: 'planta',
  undead: 'muerto viviente',
};

export function creatureDiscoveryKey(token) {
  if (token?.true_name) return `creature:disguised:${token.id}`;
  return `creature:${creatureIdentity(token).key}`;
}

export function bossDiscoveryKey(tokenId) {
  return `boss:${tokenId}`;
}

/**
 * Registra un descubrimiento una sola vez por campaña y usuario. Devuelve true
 * solo la primera vez, de modo que cerrar y volver (o disparar dos rutas a la
 * vez) nunca repite el aviso ni el sonido.
 */
export function recordDiscovery(campaignId, userId, discoveryKey) {
  if (!campaignId || !userId || !discoveryKey) return false;
  const info = db
    .prepare(
      'INSERT OR IGNORE INTO table_discoveries (campaign_id, user_id, discovery_key) VALUES (?, ?, ?)'
    )
    .run(campaignId, userId, discoveryKey);
  return info.changes > 0;
}

export function clearBossDiscoveries(campaignId, tokenId) {
  db.prepare('DELETE FROM table_discoveries WHERE campaign_id = ? AND discovery_key = ?').run(
    campaignId,
    bossDiscoveryKey(tokenId)
  );
}

function ensureBestiaryEntry(campaignId, token) {
  if (!token || token.true_name) return false;
  const identity = creatureIdentity(token);
  const info = db
    .prepare(
      `INSERT OR IGNORE INTO campaign_bestiary
         (campaign_id, creature_key, monster_index, display_name)
       VALUES (?, ?, ?, ?)`
    )
    .run(campaignId, identity.key, identity.monsterIndex, identity.name);
  return info.changes > 0;
}

function srdCreatureFlavor(monsterIndex) {
  if (!monsterIndex) return { subtitle: null, imageUrl: null };
  const row = db
    .prepare("SELECT data FROM srd_entries WHERE category = 'monsters' AND idx = ?")
    .get(monsterIndex);
  if (!row) return { subtitle: null, imageUrl: null };
  let data = {};
  try {
    data = JSON.parse(row.data || '{}');
  } catch {
    data = {};
  }
  const size = SIZE_ES[data.size] ?? data.size ?? null;
  const type = TYPE_ES[data.type] ?? data.type ?? null;
  const subtitle = [size, type].filter(Boolean).join(' · ') || null;
  const imageUrl = typeof data.image === 'string' && data.image.startsWith('http') ? data.image : null;
  return { subtitle, imageUrl };
}

export function bossIntroPayload(token) {
  return {
    id: token.id,
    name: token.name,
    title: token.boss_title ?? null,
    imageUrl: token.true_name
      ? token.boss_avatar_path ?? null
      : token.boss_avatar_path ?? token.figure_avatar_path ?? token.monster_avatar_path ?? null,
  };
}

export function creatureDiscoveryPayload(token, roomById = null) {
  const floorId = roomById?.get(token.room_id)?.floor_id ?? token.floor_id ?? null;
  // Con nombre oculto (`true_name`), nunca enviamos especie, tamaño ni imagen
  // de monstruo/escenario para no delatar la identidad antes de revelarla.
  const flavor = token.true_name ? { subtitle: null, imageUrl: null } : srdCreatureFlavor(token.monster_index);
  const imageUrl = token.true_name
    ? token.boss_avatar_path ?? null
    : token.boss_avatar_path ?? token.figure_avatar_path ?? token.monster_avatar_path ?? flavor.imageUrl ?? null;
  return {
    id: `creature-${token.id}-${Date.now()}`,
    dedupeKey: creatureDiscoveryKey(token),
    kind: 'criatura',
    tokenId: token.id,
    floorId,
    x: token.x,
    y: token.y,
    name: token.name,
    imageUrl,
    subtitle: flavor.subtitle,
  };
}

export function lootDiscoveryPayload({ token, floorId = null, items = [], recipientName = null, source = 'cofre' }) {
  return {
    id: `loot-${token.id}-${Date.now()}`,
    dedupeKey: `loot:${token.id}`,
    kind: 'botin',
    source,
    tokenId: token.id,
    floorId: floorId ?? token.floor_id ?? null,
    x: Number.isInteger(token.x) ? token.x : null,
    y: Number.isInteger(token.y) ? token.y : null,
    name: token.name,
    recipientName,
    items: (items ?? []).map(({ name, qty, equipable, detail }) => ({
      name,
      qty: Math.max(1, Number(qty) || 1),
      equipable: Boolean(equipable),
      ...(detail ? { detail } : {}),
    })),
  };
}

/**
 * Claves del bestiario autorizadas para un jugador: las que ya descubrió en
 * `table_discoveries`, las criaturas no disfrazadas que tiene a la vista ahora
 * mismo en el mapa activo y los enemigos añadidos a mano sin marcador de mapa.
 */
export function allowedBestiaryKeysForUser(campaignId, userId) {
  const keys = new Set();
  const seen = db
    .prepare(
      "SELECT discovery_key FROM table_discoveries WHERE campaign_id = ? AND user_id = ? AND discovery_key LIKE 'creature:%'"
    )
    .all(campaignId, userId);
  for (const row of seen) {
    if (row.discovery_key.startsWith('creature:disguised:')) continue;
    keys.add(row.discovery_key.slice('creature:'.length));
  }

  // Enemigos añadidos a mano al tracker sin marcador físico en el mapa.
  const manual = db
    .prepare("SELECT name, monster_index FROM combatants WHERE campaign_id = ? AND kind = 'enemigo' AND map_token_id IS NULL")
    .all(campaignId);
  for (const row of manual) keys.add(creatureIdentity(row).key);

  const activeMapId = getActiveMapId(campaignId);
  const activeMap = activeMapId ? getMap(campaignId, activeMapId) : null;
  if (activeMap) {
    ensureCharacterTokens(activeMap, campaignId);
    const vis = playerVisibilityForMap(activeMap, userId, { strictIndividual: true });
    for (const token of vis.tokens) {
      if (token.kind !== 'enemigo' || token.true_name || !vis.isTokenVisible(token)) continue;
      keys.add(creatureIdentity(token).key);
    }
  }
  return keys;
}

/**
 * Comprueba si un usuario concreto tiene visión de un punto `(roomId, x, y)`
 * del mapa activo (misma niebla y línea de visión que `/mapa-activo`).
 */
export function userSeesMapPoint(map, userId, { roomId, x, y, hidden = false }) {
  if (!map || hidden) return false;
  const vis = playerVisibilityForMap(map, userId, { strictIndividual: true });
  return vis.cellVisible(roomId, x, y);
}

/**
 * Evalúa qué presentaciones de jefe y qué primeras criaturas acaba de ver un
 * usuario concreto en el mapa activo. Solo emite una vez por `(campaña,
 * usuario, clave)` y nunca para marcadores fuera de su visión.
 */
export function collectUserMapDiscoveries(campaignId, map, { userId, isDm }) {
  const bosses = [];
  const discoveries = [];
  let bestiaryUpdated = false;
  if (!map || !userId) return { bosses, discoveries, bestiaryUpdated };

  if (isDm) {
    const vis = playerVisibilityForMap(map, null);
    for (const token of vis.tokens) {
      if (token.kind !== 'enemigo' || !token.boss_intro || token.hidden) continue;
      const room = vis.roomById.get(token.room_id);
      if (!room?.revealed) continue;
      if (!recordDiscovery(campaignId, userId, bossDiscoveryKey(token.id))) continue;
      db.prepare('UPDATE map_tokens SET boss_intro_shown = 1 WHERE id = ?').run(token.id);
      bosses.push(bossIntroPayload(token));
    }
    return { bosses, discoveries, bestiaryUpdated };
  }

  const vis = playerVisibilityForMap(map, userId, { strictIndividual: true });
  for (const token of vis.tokens) {
    if (token.kind !== 'enemigo' || !vis.isTokenVisible(token)) continue;
    if (token.boss_intro) {
      if (!recordDiscovery(campaignId, userId, bossDiscoveryKey(token.id))) continue;
      db.prepare('UPDATE map_tokens SET boss_intro_shown = 1 WHERE id = ?').run(token.id);
      // Un jefe presentado no dispara además una tarjeta genérica superpuesta.
      recordDiscovery(campaignId, userId, creatureDiscoveryKey(token));
      if (!token.true_name) {
        ensureBestiaryEntry(campaignId, token);
        bestiaryUpdated = true;
      }
      bosses.push(bossIntroPayload(token));
      continue;
    }
    const key = creatureDiscoveryKey(token);
    if (!recordDiscovery(campaignId, userId, key)) continue;
    if (!token.true_name) {
      ensureBestiaryEntry(campaignId, token);
      bestiaryUpdated = true;
    }
    discoveries.push(creatureDiscoveryPayload(token, vis.roomById));
  }
  return { bosses, discoveries, bestiaryUpdated };
}
