import { db } from '../db.js';
import { conditionsPreventActions, parseConditions } from './combatRules.js';
import { gridDistance, monsterAttackGeometry, weaponGeometry } from './combatGeometry.js';
import { lineOfSightFor } from './vision.js';
import { primordial } from './primordial.js';
import { bodyHeight, bodyPose, zoneCells } from './dragonFootprint.js';
import { abilityModifier, proficiencyBonus } from '../rules/abilities.js';
import { isProficientWithWeapon } from '../rules/proficiency.js';

function json(value, fallback) {
  try {
    return JSON.parse(value || JSON.stringify(fallback));
  } catch {
    return fallback;
  }
}

function equipmentData(index) {
  if (!index || String(index).startsWith('custom:')) return null;
  const row = db.prepare("SELECT data FROM srd_entries WHERE category = 'equipment' AND idx = ?").get(index);
  return row ? json(row.data, null) : null;
}

function propertySet(weapon, data) {
  return new Set(
    (weapon?.properties?.length ? weapon.properties : data?.properties ?? [])
      .map((property) => (typeof property === 'string' ? property : property?.index))
      .filter(Boolean)
  );
}

export function characterOpportunityOptions(character) {
  const inventory = json(character.inventory, []);
  const abilities = json(character.abilities, {});
  const options = [];
  for (const item of inventory) {
    if (!item?.weapon || (item.slot !== 'mano-principal' && item.slot !== 'mano-secundaria')) continue;
    const data = equipmentData(item.srdIndex);
    const geometry = weaponGeometry(item.weapon, data);
    if (geometry.ranged) continue;
    const properties = propertySet(item.weapon, data);
    const strength = abilityModifier(abilities.str ?? 10);
    const dexterity = abilityModifier(abilities.dex ?? 10);
    const ability = properties.has('finesse') && dexterity > strength ? dexterity : strength;
    const weaponCategory = item.weapon.weaponCategory ?? data?.weapon_category ?? null;
    const proficient =
      character.kind === 'boss' ||
      isProficientWithWeapon(json(character.weapon_proficiencies, []), item.srdIndex, weaponCategory);
    options.push({
      id: `arma:${item.id}`,
      name: item.name,
      attackBonus: ability + (proficient ? proficiencyBonus(character.level) : 0),
      reach: geometry.reach,
      damage: [
        {
          dice: item.weapon.damageDice ?? data?.damage?.damage_dice ?? null,
          amount: item.weapon.damageDice ? undefined : Math.max(0, ability),
          modifier: ability,
          type: item.weapon.damageType ?? data?.damage?.damage_type?.index ?? null,
        },
      ],
      magical: Boolean(item.weapon.magical),
      silvered: Boolean(item.weapon.silvered),
      adamantine: Boolean(item.weapon.adamantine),
    });
  }
  const strength = abilityModifier(abilities.str ?? 10);
  options.push({
    id: 'desarmado',
    name: 'Golpe desarmado',
    attackBonus: strength + proficiencyBonus(character.level),
    reach: 1,
    damage: [{ dice: null, amount: Math.max(1, 1 + strength), modifier: 0, type: 'bludgeoning' }],
    magical: false,
    silvered: false,
    adamantine: false,
  });
  return options;
}

function monsterData(index) {
  const row = index
    ? db.prepare("SELECT data FROM srd_entries WHERE category = 'monsters' AND idx = ?").get(index)
    : null;
  return row ? json(row.data, null) : null;
}

export function monsterOpportunityOptions(combatant) {
  const data = primordial(combatant) ?? monsterData(combatant.monster_index);
  if (!data) return [];
  const overrides = json(combatant.overrides, {});
  const magical = (data.special_abilities ?? []).some((ability) =>
    /magic weapons|weapon attacks are magical/i.test(`${ability.name ?? ''} ${ability.desc ?? ''}`)
  );
  return (data.actions ?? [])
    .filter((action) => Number.isInteger(action.attack_bonus))
    .map((action) => ({ action, geometry: monsterAttackGeometry(action) }))
    .filter(({ geometry }) => !geometry.ranged)
    .map(({ action, geometry }) => ({
      id: `monstruo:${action.name}`,
      name: action.name,
      attackBonus: action.attack_bonus + (Number.isInteger(overrides.attackBonus) ? overrides.attackBonus : 0),
      reach: geometry.reach,
      ...(action.origins && { origins: action.origins }),
      damage: (action.damage ?? []).map((component, index) => ({
        dice: component.damage_dice,
        modifier: index === 0 && Number.isInteger(overrides.damageBonus) ? overrides.damageBonus : 0,
        type: component.damage_type?.index ?? null,
      })),
      magical,
      silvered: false,
      adamantine: false,
    }));
}

// `attacker` es una casilla o todas las que ocupa la parte que ataca. Con
// varias, se abandona el alcance al alejarse de la última que llegaba.
export function reachCrossing(path, attacker, reach, visible = () => true) {
  const cells = [attacker].flat();
  const distance = (point) => Math.min(...cells.map((cell) => gridDistance(cell, point)));
  for (let index = 1; index < path.length; index += 1) {
    const before = path[index - 1];
    const after = path[index];
    if (distance(before) <= reach && distance(after) > reach &&
        cells.some((cell) => gridDistance(cell, before) <= reach && visible(cell, before))) {
      return { before, after, step: index, distance: distance(before) };
    }
  }
  return null;
}

function attackerRows(campaignId, moverKind, floorId, mapId) {
  const combatants = db
    .prepare(`SELECT * FROM combatants WHERE campaign_id = ? AND kind = ?`)
    .all(campaignId, moverKind === 'personaje' ? 'enemigo' : 'pj');
  const rows = [];
  for (const combatant of combatants) {
    let token;
    let character = null;
    if (combatant.kind === 'pj') {
      character = db.prepare('SELECT * FROM characters WHERE id = ?').get(combatant.character_id);
      token = db
        .prepare(
          `SELECT t.*, r.floor_id FROM map_character_tokens t
           JOIN map_rooms r ON r.id = t.room_id WHERE t.map_id = ? AND t.character_id = ?`
        )
        .get(mapId, combatant.character_id);
      if (!character || Number(character.hp_current) <= 0) continue;
    } else {
      if (Number.isInteger(combatant.hp_current) && combatant.hp_current <= 0) continue;
      token = db
        .prepare('SELECT t.*, r.floor_id FROM map_tokens t JOIN map_rooms r ON r.id = t.room_id WHERE t.id = ?')
        .get(combatant.map_token_id);
    }
    if (!token || token.floor_id !== floorId) continue;
    rows.push({ combatant, character, token });
  }
  return rows;
}

// Vista previa y movimiento confirmado comparten el cálculo. La consulta
// no crea oportunidades ni gasta la reacción. El paso 1 sale del origen.
function opportunityCandidates({
  campaignId,
  moverKind,
  moverCharacterId = null,
  moverCombatant,
  floorId,
  path,
  visibleMarkers,
}) {
  const table = db
    .prepare('SELECT combat_active, combat_round FROM game_tables WHERE campaign_id = ?')
    .get(campaignId);
  if (!table?.combat_active || path.length < 2 || moverCombatant?.stance === 'destrabarse') return [];
  if (Number.isInteger(moverCombatant?.hp_current) && moverCombatant.hp_current <= 0) return [];
  if (
    moverKind === 'personaje' &&
    moverCharacterId &&
    (db.prepare('SELECT hp_current FROM characters WHERE id = ?').get(moverCharacterId)?.hp_current ?? 1) <= 0
  ) return [];
  const moverConditions = parseConditions(moverCombatant?.conditions);
  if (moverConditions.includes('invisible')) return [];
  const mapId = db.prepare('SELECT active_map_id FROM game_tables WHERE campaign_id = ?').get(campaignId)?.active_map_id;
  if (!mapId) return [];
  const rooms = db.prepare('SELECT * FROM map_rooms WHERE floor_id = ?').all(floorId);
  const doors = db.prepare('SELECT * FROM map_doors WHERE map_id = ?').all(mapId);
  const visible = lineOfSightFor(rooms, doors);
  const body = bodyPose(primordial(moverCombatant));
  const level = moverKind === 'personaje'
    ? db.prepare('SELECT altitude FROM map_character_tokens WHERE map_id = ? AND character_id = ?').get(mapId, moverCharacterId)?.altitude
    : db.prepare('SELECT altitude FROM map_tokens WHERE id = ?').get(moverCombatant?.map_token_id)?.altitude;
  const route = path.map((point) => ({ altitude: level ?? 0, ...point, ...(body && { tall: bodyHeight }) }));
  const candidates = [];

  for (const { combatant, character, token } of attackerRows(campaignId, moverKind, floorId, mapId)) {
    if (visibleMarkers && !visibleMarkers.has(token.id)) continue;
    if (combatant.reaction_used_round === table.combat_round || conditionsPreventActions(combatant.conditions)) continue;
    const attackerConditions = parseConditions(combatant.conditions);
    if (attackerConditions.includes('cegado')) continue;
    const options = combatant.kind === 'pj'
      ? characterOpportunityOptions(character)
      : monsterOpportunityOptions(combatant);
    const pose = bodyPose(primordial(combatant));
    const eligible = [];
    let step = Infinity;
    for (const option of options) {
      const { origins, ...attack } = option;
      const from = pose && origins
        ? origins.flatMap((part) => zoneCells(token, pose, part))
        // Si quien se mueve es el dragón, medir hasta cualquiera de sus casillas
        // equivale a desplazar al atacante en sentido contrario.
        : (body?.all ?? [{ x: 0, y: 0 }]).map((cell) => ({ x: token.x - cell.x, y: token.y - cell.y, altitude: token.altitude }));
      const sees = body
        ? (cell, point) => visible(token, { x: point.x + token.x - cell.x, y: point.y + token.y - cell.y })
        : visible;
      const crossing = reachCrossing(route, from, option.reach, sees);
      if (!crossing) continue;
      eligible.push({ ...attack, triggerDistance: crossing.distance });
      step = Math.min(step, crossing.step);
    }
    if (!eligible.length) continue;
    candidates.push({ combatant, eligible, step, round: table.combat_round });
  }
  return candidates;
}

export function previewOpportunities(movement) {
  return opportunityCandidates(movement).map(({ combatant, step }) => ({
    step,
    ...(combatant.kind === 'pj' ? { characterId: combatant.character_id } : { mapTokenId: combatant.map_token_id }),
  })).sort((a, b) => a.step - b.step);
}

export function queueOpportunityAttacks(movement) {
  const { campaignId, moverKind, moverCharacterId = null, moverMapTokenId = null, moverName } = movement;
  const created = [];
  for (const { combatant, eligible, round } of opportunityCandidates(movement)) {
    if (moverKind === 'personaje') {
      db.prepare(
        'DELETE FROM opportunity_attacks WHERE attacker_combatant_id = ? AND target_character_id = ?'
      ).run(combatant.id, moverCharacterId);
    } else {
      db.prepare(
        'DELETE FROM opportunity_attacks WHERE attacker_combatant_id = ? AND target_map_token_id = ?'
      ).run(combatant.id, moverMapTokenId);
    }
    const info = db.prepare(
      `INSERT INTO opportunity_attacks
       (campaign_id, attacker_combatant_id, target_kind, target_character_id, target_map_token_id,
        attacker_name, target_name, attacks, created_round)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      campaignId,
      combatant.id,
      moverKind,
      moverCharacterId,
      moverMapTokenId,
      combatant.name,
      moverName,
      JSON.stringify(eligible),
      round
    );
    created.push(Number(info.lastInsertRowid));
  }
  return created;
}

function serialize(row) {
  return {
    id: row.id,
    attackerCombatantId: row.attacker_combatant_id,
    attackerName: row.attacker_name,
    targetName: row.target_name,
    attacks: json(row.attacks, []).map(({ damage, ...attack }) => ({
      ...attack,
      damage: damage.map((component) => ({ dice: component.dice, type: component.type })),
    })),
  };
}

export function opportunitiesForViewer(campaignId, { userId, isDm }) {
  const rows = db
    .prepare(
      `SELECT o.*, c.kind, c.character_id, c.reaction_used_round, gt.combat_round,
              ch.user_id AS character_user_id
       FROM opportunity_attacks o
       JOIN combatants c ON c.id = o.attacker_combatant_id
       JOIN game_tables gt ON gt.campaign_id = o.campaign_id
       LEFT JOIN characters ch ON ch.id = c.character_id
       WHERE o.campaign_id = ? AND o.created_round = gt.combat_round
         AND (c.reaction_used_round IS NULL OR c.reaction_used_round <> gt.combat_round)
       ORDER BY o.id`
    )
    .all(campaignId);
  return rows
    .filter((row) => isDm || (row.kind === 'pj' && row.character_user_id === userId))
    .map(serialize);
}

export function getOpportunity(campaignId, opportunityId) {
  const row = db
    .prepare('SELECT * FROM opportunity_attacks WHERE id = ? AND campaign_id = ?')
    .get(opportunityId, campaignId);
  return row ? { ...row, attacks: json(row.attacks, []) } : null;
}

export function dismissOpportunity(campaignId, opportunityId) {
  return db
    .prepare('DELETE FROM opportunity_attacks WHERE id = ? AND campaign_id = ?')
    .run(opportunityId, campaignId).changes > 0;
}

export function clearOpportunitiesForAttacker(attackerCombatantId) {
  db.prepare('DELETE FROM opportunity_attacks WHERE attacker_combatant_id = ?').run(attackerCombatantId);
}
