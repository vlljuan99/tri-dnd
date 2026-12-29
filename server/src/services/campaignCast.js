import { db } from '../db.js';
import { buildMeta } from './srdShape.js';

// Elenco de una campaña: lo que el DM ha apuntado en Reparto y lo que ya ha
// colocado en sus tableros. Lo colocado se lee de los marcadores, sin copiarlo:
// si se borra el marcador, deja de contar.

// Criaturas de los tableros, contadas por ficha, por monstruo o, si no tienen
// ninguna de las dos, por nombre.
function placedCreatures(campaignId) {
  const placed = { characters: new Map(), monsters: new Map(), unlinked: new Map() };
  const rows = db
    .prepare(
      `SELECT t.name, t.kind, t.monster_index, t.character_id, m.name AS map_name
       FROM map_tokens t JOIN map_rooms r ON r.id = t.room_id
       JOIN map_floors f ON f.id = r.floor_id JOIN maps m ON m.id = f.map_id
       WHERE m.campaign_id = ? AND t.kind IN ('enemigo', 'aliado') ORDER BY t.id`
    )
    .all(campaignId);
  for (const row of rows) {
    const [group, key] = row.character_id
      ? [placed.characters, row.character_id]
      : row.monster_index
        ? [placed.monsters, row.monster_index]
        : [placed.unlinked, row.name.trim().toLocaleLowerCase('es')];
    const entry = group.get(key) ?? { name: row.name, count: 0, maps: [], hostile: false };
    entry.count += 1;
    entry.hostile ||= row.kind === 'enemigo';
    if (!entry.maps.includes(row.map_name)) entry.maps.push(row.map_name);
    group.set(key, entry);
  }
  return placed;
}

const placement = (entry) => ({ placed: entry?.count ?? 0, maps: entry?.maps ?? [] });

export function campaignCast(campaignId, dmUserId) {
  const placed = placedCreatures(campaignId);

  // Personajes del DM (kind='boss'): sirven como jefes hostiles y como PNJ.
  // `assigned` = ya vinculado a esta campaña (characters.campaign_id).
  const characters = db
    .prepare(
      `SELECT id, name, level, hp_max, ac, avatar_path, campaign_id, dm_category
       FROM characters WHERE user_id = ? AND kind = 'boss' AND (rehearsal = 0 OR campaign_id = ?) ORDER BY name`
    )
    .all(dmUserId, campaignId)
    .map((c) => ({
      id: c.id,
      name: c.name,
      level: c.level,
      hpMax: c.hp_max,
      ac: c.ac,
      avatarUrl: c.avatar_path,
      dmCategory: c.dm_category ?? 'jefe',
      assigned: c.campaign_id === campaignId,
      otherCampaign: c.campaign_id != null && c.campaign_id !== campaignId,
      ...placement(placed.characters.get(c.id)),
    }));

  const chosen = new Set(
    db.prepare('SELECT monster_index FROM campaign_creatures WHERE campaign_id = ?').all(campaignId).map((r) => r.monster_index)
  );
  const findMonster = db.prepare("SELECT name_en, name_es, data FROM srd_entries WHERE category = 'monsters' AND idx = ?");
  const findImage = db.prepare('SELECT avatar_path FROM monster_images WHERE user_id = ? AND monster_idx = ?');
  const creatures = [...new Set([...chosen, ...placed.monsters.keys()])].map((index) => {
    const row = findMonster.get(index);
    const onBoard = placed.monsters.get(index);
    return {
      index,
      name: row?.name_es || row?.name_en || onBoard?.name || index,
      translated: Boolean(row?.name_es),
      meta: row ? buildMeta('monsters', JSON.parse(row.data)) : null,
      imageUrl: findImage.get(dmUserId, index)?.avatar_path ?? null,
      dmCategory: onBoard && !onBoard.hostile ? 'pnj' : 'enemigo',
      assigned: chosen.has(index),
      ...placement(onBoard),
    };
  });
  for (const entry of placed.unlinked.values()) {
    creatures.push({
      index: null,
      name: entry.name,
      translated: true,
      meta: null,
      imageUrl: null,
      dmCategory: entry.hostile ? 'enemigo' : 'pnj',
      assigned: false,
      ...placement(entry),
    });
  }
  creatures.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  return { characters, creatures };
}

export function addCastCreature(campaignId, monsterIndex) {
  const known = db.prepare("SELECT 1 FROM srd_entries WHERE category = 'monsters' AND idx = ?").get(monsterIndex);
  if (!known) return false;
  db.prepare('INSERT OR IGNORE INTO campaign_creatures (campaign_id, monster_index) VALUES (?, ?)').run(campaignId, monsterIndex);
  return true;
}

export function removeCastCreature(campaignId, monsterIndex) {
  db.prepare('DELETE FROM campaign_creatures WHERE campaign_id = ? AND monster_index = ?').run(campaignId, monsterIndex);
}
