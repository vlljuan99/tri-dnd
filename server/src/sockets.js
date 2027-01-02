// Tiempo real de la mesa de juego: chat, tiradas compartidas (incluidas las
// ocultas del DM), presencia y estado "en vivo" de la sesión.
import { bodyHeight, bodyPose, dragonSizes, zoneCells, touchesArea } from './services/dragonFootprint.js';
import { decideDragonTurn, attackOrigin } from './services/dragonTurn.js';
import { breathCells, greatBreath, revealedCells, snoutOf } from './services/dragonBreath.js';
import { dropBreath, startBreathTurn, storePreparedBreath } from './services/dragonBreathState.js';
import { dragonFitsAt, dragonQuarterTurn } from './services/dragonMovement.js';
import {
  chooseManeuver, maneuverDc, maneuverOptions, maneuverTargets, maneuvers, nearestFree, pushPath,
} from './services/dragonManeuvers.js';
import {
  advancePhase, configureDragon, endDragonTurn, markFallen, rememberThreat, scaleDragonsForParty,
} from './services/dragonState.js';
import {
  airborneTokens, altitudeOf, dropUnsustainedFlight, floorBodies, flySpeedOf, grantFlight, maxAltitude,
  occupiedAt, roomAtAltitude, staysAloft, storeAltitude, tickFlight,
} from './services/flight.js';
import { primordial, primordialMonster, strikePart, anatomyView } from './services/primordial.js';
import { spellCondition } from './services/spellConditions.js';
import { jsonValue, spellDataForCharacter, spellProfile, spellRoll, withCastingModifier } from './services/characterSpells.js';
import { castNarration, chooseSlot, refundSlot, rememberCast, spendSlot } from './services/spellSlots.js';
import jwt from 'jsonwebtoken';
import { parseCookie } from 'cookie';
import { db } from './db.js';
import { JWT_SECRET, COOKIE_NAME } from './config.js';
import { getMembership, countPlayers, isSoloCampaign } from './routes/campaigns.js';
import {
  bindCampaignMemberEvicter,
  bindCombatBroadcaster,
  bindLiveCombatResetter,
  bindChatPoster,
  bindRollPoster,
  postRollMessage,
  bindBossIntroChecker,
  bindLootRevealNotifier,
  bindEnemyReactor,
  reactToMovement,
  postSystemMessage,
  tokenIsSecret,
  notifyCampaignMap,
  notifyCharacter,
  notifyCombatStarted,
  notifyCombatVisual,
  notifyBestiary,
  notifyCampaignWorld,
} from './services/liveMap.js';
import { discoverGroupPlace } from './services/atlas.js';
import {
  ensureCharacterTokens,
  getActiveMapId,
  getMap,
  playerVisibilityForMap,
  spawnRoomEnemies,
  touchMap,
} from './services/mapLibrary.js';
import { collectUserMapDiscoveries, lootDiscoveryPayload, userSeesMapPoint } from './services/discoveries.js';
import { projectileKind } from './services/projectiles.js';
import { rollLoot, dropLootMarker, lootMarkerInto } from './services/loot.js';
import { buildFallDamageRoll, fallDiceForFeet } from './services/fallDamage.js';
import { buildPerceptionRoll, discoverableTrapIds } from './services/perception.js';
import {
  abilityModifier,
  concentrationConflict,
  concentrationDC,
  concentrationSaveBonus,
  buildConcentrationSaveRoll,
  proficiencyBonus,
  resolveConcentrationSave,
} from './services/concentration.js';
import { attackNameEs } from './rules/attackNames.js';
import { isBoardHealing } from './rules/healing.js';
import { resourceLeft } from './services/classResources.js';
import { feedRage, rageResistances } from './services/rage.js';
import { closeWork, listWork, openWork, takeWork, updateWork } from './services/pendingWork.js';
import { offerIndomitable } from './services/indomitable.js';
import { rollGrantFor, rollGrants, setRollGrant, spendRollGrant, takeRollEdge } from './services/rollGrants.js';
import { endRage, rollInspiration, useClassResource } from './services/useClassResource.js';
import { applyHealing, healingBlock, vitalsOf } from './services/healing.js';
import { computeFloorVision, hasLineOfSight, lineOfSightFor } from './services/vision.js';
import {
  gridDistance,
  monsterAttackGeometry,
  rangeValidation,
  verticalGap,
  weaponGeometry,
} from './services/combatGeometry.js';
import {
  orderedCombatants,
  combatantTakesTurn,
  bindConditionExpirationNotifier,
  bindTurnStartEffectsNotifier,
  bindCombatEndedNotifier,
  rollInitiativeDetailed,
  rollInitiativeFor,
  storeRolledInitiative,
  setManualInitiative,
  initiativeSummary,
  replaceConcentration,
  setConcentration,
  monsterSpeedFeet,
  startTurnFor,
  ensureTurnStarted,
  hasActiveEnemies,
  turnStartOpensEncounter,
  activateTurnMode,
  deactivateTurnMode,
  trySpendAction,
  trySpendMonsterAttack,
  trySpendActionForCombatant,
  trySpendEnemyMovement,
  trySpendMovement,
  trySpendAttack,
  tryUseBonusAction,
  tryUseReaction,
  trySpecialAction,
  consumeHelp,
  toggleCondition,
  tickConditionsForTurn,
  dropUnsustainedConditions,
  endSpellCondition,
  startDeathSaves,
  resetDeathSaves,
  recordDamageAtZero,
  recordDeathSave,
  endCombatIfNoEnemiesLeft,
} from './services/turnEconomy.js';
import { DEATH_STATES, enteringDeathState, isMassiveDamage, normalizeConditionTimers } from './services/combatLifecycle.js';
import { parseConditions, resolveAttackEffects } from './services/combatRules.js';
import { wearingUnproficientArmor } from './rules/proficiency.js';
import {
  absorbTemporaryHitPoints,
  damageDetailForViewer,
  damageVisual,
  damageAdjustmentText,
  resolveDamageComponents,
  sanitizeDamageComponents,
} from './services/damageResolution.js';
import { buildMultiattackPlans, parseMultiattackState } from './services/monsterActions.js';
import { sanitizeChatReferences, standaloneChatReference } from './services/chatReferences.js';
import { buildServerD20Roll, buildServerDamageRoll, parseDiceNotation } from './services/serverDice.js';
import { attackOutcome, checkOutcome, rollWithOutcome, saveOutcome } from './services/rollOutcome.js';
import { healthLabel } from './services/healthLabels.js';
import { recordDrop, recordFall, recordFinalBlow, recordRoll, summaryForPlayer, takeSummary } from './services/combatLedger.js';
import { pendingRolls, TIPOS_TIRADA } from './services/pendingRolls.js';
import {
  ABILITY_KEYS,
  SKILLS as CHECK_SKILLS,
  abilityCheckBonus,
  abilityForCheck,
  characterSaveBonus,
  checkLabel,
  groupCheckSucceeds,
  skillCheckBonus,
} from './rules/checks.js';
import { recoverFluid, resolveFluidMovement, resolveFluidTurnEnd } from './services/fluidEffects.js';
import { recoverZone, resolveHazardMovement, resolveHazardTurnStart } from './services/hazardZones.js';
import { bossActionsFor, syncBossResources, useBossAction } from './services/bossActions.js';
import { discoverCreatures } from './services/bestiary.js';
import { messageDetail } from './services/heroIntroduction.js';
import {
  clearOpportunitiesForAttacker,
  dismissOpportunity,
  getOpportunity,
  opportunitiesForViewer,
  queueOpportunityAttacks,
} from './services/opportunityAttacks.js';
import {
  spellAimValidation,
  spellArea,
  spellAreaCells,
  spellDamageNotation,
  spellDamageParts,
  spellRays,
} from './services/spellAreas.js';
import { buildElevationMap, buildWalkableGrid } from './services/pathfinding.js';
import { buildWallSet } from './services/walls.js';
import { decideEnemyTurn, normalizeEnemyAttacks } from './services/enemyAi.js';
import { createPacer } from './services/turnPacing.js';

const roomName = (campaignId) => `campaign:${campaignId}`;

// Reacciones a las tiradas (Fase 4, añadido): un conjunto cerrado de emojis.
export const ROLL_REACTIONS = ['🔥', '😱', '😂', '👏', '💀'];

// { messageId: { '🔥': [userId, …] } } para los mensajes indicados
function reactionsFor(messageIds) {
  const ids = [...new Set(messageIds.map(Number).filter(Number.isInteger))];
  const result = new Map();
  if (!ids.length) return result;
  const rows = db
    .prepare(`SELECT message_id, user_id, emoji FROM roll_reactions WHERE message_id IN (${ids.map(() => '?').join(',')})`)
    .all(...ids);
  for (const row of rows) {
    const entry = result.get(row.message_id) ?? {};
    (entry[row.emoji] ??= []).push(row.user_id);
    result.set(row.message_id, entry);
  }
  return result;
}

// Sin combate en curso no hay nada que resumir: el libro solo apunta durante uno
function combatIsActive(campaignId) {
  return Boolean(db.prepare('SELECT combat_active FROM game_tables WHERE campaign_id = ?').get(campaignId)?.combat_active);
}

// Destinatario de un susurro: el miembro (por su nombre o el de su PJ) cuyo
// nombre encabeza el texto. Gana el nombre más largo, para que «Ana María …»
// no se lo quede «Ana».
function resolveWhisperTarget(campaignId, text) {
  const candidates = [
    ...db
      .prepare(
        `SELECT u.id AS userId, u.display_name AS name FROM campaign_members m
         JOIN users u ON u.id = m.user_id WHERE m.campaign_id = ?`
      )
      .all(campaignId),
    ...db
      .prepare("SELECT user_id AS userId, name FROM characters WHERE campaign_id = ? AND kind = 'pj' AND user_id IS NOT NULL")
      .all(campaignId),
  ].filter((candidate) => candidate.name && candidate.userId != null);
  const lower = text.toLowerCase();
  let best = null;
  for (const candidate of candidates) {
    const name = candidate.name.trim();
    const prefix = name.toLowerCase();
    if (!lower.startsWith(prefix)) continue;
    const rest = text.slice(name.length);
    if (rest && !/^\s/.test(rest)) continue;
    if (!best || name.length > best.name.length) best = { ...candidate, name, text: rest.trim() };
  }
  return best;
}

function serializeMessage(row, reactions = null) {
  let references = [];
  if (row.type === 'chat') {
    try {
      const parsed = JSON.parse(row.srd_references || '[]');
      if (Array.isArray(parsed)) references = parsed;
    } catch {
      references = [];
    }
  }
  return {
    id: row.id,
    type: row.type,
    author: row.user_id ? { id: row.user_id, name: row.author_name ?? '—' } : null,
    body: row.type === 'roll' ? JSON.parse(row.body) : row.body,
    references,
    hidden: Boolean(row.hidden),
    // Fase 4d: 'narracion' (el DM narra) o 'golpe-final' («¿cómo quieres
    // hacerlo?»). Se pintan como subtítulo sobre el tablero.
    style: row.style ?? null,
    round: row.combat_round ?? null,
    detail: messageDetail(row),
    // Susurro (Fase 4, añadido): a quién va. Solo lo reciben autor, destinatario y DM.
    recipient: row.recipient_user_id ? { id: row.recipient_user_id, name: row.recipient_name ?? '—' } : null,
    reactions: reactions ?? {},
    createdAt: row.created_at,
  };
}

function currentRound(campaignId) {
  const table = db.prepare('SELECT combat_active, combat_round FROM game_tables WHERE campaign_id = ?').get(campaignId);
  return table?.combat_active ? table.combat_round : null;
}

function insertMessage({ campaignId, userId, type, body, hidden = false, references = [], style = null, recipientId = null, detail = null }) {
  // El golpe que cierra el combate sigue siendo de su ronda, aunque se narre después.
  const round = detail?.ronda ?? currentRound(campaignId);
  const info = db
    .prepare(
      'INSERT INTO chat_messages (campaign_id, user_id, type, body, hidden, srd_references, style, recipient_user_id, combat_round, detail) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .run(campaignId, userId, type, body, hidden ? 1 : 0, JSON.stringify(references), style, recipientId, round, detail ? JSON.stringify(detail) : null);
  const row = db
    .prepare(
      `SELECT m.*, u.display_name AS author_name, r.display_name AS recipient_name FROM chat_messages m
       LEFT JOIN users u ON u.id = m.user_id
       LEFT JOIN users r ON r.id = m.recipient_user_id WHERE m.id = ?`
    )
    .get(info.lastInsertRowid);
  // Resumen de combate (Fase 4, añadido): las tiradas públicas del combate
  // alimentan el libro. Las ocultas del DM no cuentan: la mesa no las vio.
  if (type === 'roll' && !hidden && combatIsActive(campaignId)) {
    try {
      recordRoll(campaignId, JSON.parse(body));
    } catch {
      // Una tirada ilegible no rompe el chat
    }
  }
  return serializeMessage(row);
}

function recentMessages(campaignId, { includeHidden, userId }) {
  // Un susurro también lo ve su destinatario (Fase 4, añadido)
  const rows = db
    .prepare(
      `SELECT m.*, u.display_name AS author_name, r.display_name AS recipient_name FROM chat_messages m
       LEFT JOIN users u ON u.id = m.user_id
       LEFT JOIN users r ON r.id = m.recipient_user_id
       WHERE m.campaign_id = ? AND (m.hidden = 0 OR ? OR m.user_id = ? OR m.recipient_user_id = ?)
       ORDER BY m.id DESC LIMIT 100`
    )
    .all(campaignId, includeHidden ? 1 : 0, userId, userId);
  const reactions = reactionsFor(rows.map((row) => row.id));
  return rows.reverse().map((row) => serializeMessage(row, reactions.get(row.id) ?? null));
}

// --- Tracker de iniciativa ------------------------------------------------

// Vista de un combatiente según quién la recibe: el HP/CA exacto de los
// enemigos solo llega al socket del DM, nunca al de los jugadores (mismo
// patrón que las tiradas ocultas: el filtrado ocurre en el backend). Los
// recursos del turno (movimiento/acción/acción adicional/reacción) sí
// viajan a todos: son necesarios para saber qué puede hacer cada cual.
function combatantView(row, context) {
  const view = baseCombatantView(row, context);
  // En el aire manda la velocidad de vuelo, también al contar lo que queda.
  if (view.speed != null && altitudeOf(row) > 0) view.speed = flySpeedOf(row);
  return view;
}

function baseCombatantView(row, { isDm, round }) {
  const dragon = primordial(row);
  let conditions = [];
  try {
    conditions = JSON.parse(row.conditions || '[]');
  } catch {
    conditions = [];
  }
  const base = {
    id: row.id,
    kind: row.kind,
    name: row.name,
    initiative: row.initiative,
    // De dónde sale la iniciativa: null = sin tirar todavía, 'auto' = la tiró
    // el servidor, 'manual' = la escribió el DM. Público para todos: el orden
    // de turnos ya lo es, y saber si un número está tirado o puesto a mano es
    // justo lo que hace auditable la automatización.
    initiativeSource: row.initiative_source ?? null,
    characterId: row.character_id,
    mapTokenId: row.map_token_id ?? null,
    movedSquares: row.moved_squares,
    actionUsed: Boolean(row.action_used),
    // Ataques que le quedan de una acción de Atacar ya empezada.
    attacksLeft: row.attacks_left,
    surged: Boolean(row.surged),
    attacked: Boolean(row.attacked),
    flurryLeft: row.flurry_left,
    // Público: la mesa entera ve al bárbaro fuera de sí.
    raging: row.raging > 0,
    rageRounds: row.raging,
    bonusUsed: Boolean(row.bonus_used),
    reactionAvailable: row.reaction_used_round !== round,
    dashed: Boolean(row.dashed),
    stance: row.stance ?? null,
    conditions,
    // La velocidad de vuelo de un enemigo es información del DM.
    flySpeed: isDm || row.kind === 'pj' ? flySpeedOf(row) : undefined,
    timedConditions: normalizeConditionTimers(row.condition_timers).map(({ spell, ...timer }) => timer),
    deathSaveRolled: row.death_save_round === round,
    // Qué hechizo concentra (null = ninguno). Público: la mesa entera ve al
    // mago apretando los dientes, y el grupo decide a quién protege.
    concentration: row.concentration_spell ?? null,
    // Ayudar (Fase 4c): quién le está ayudando. Público: la mesa lo ha visto.
    helpFrom: row.help_from_id
      ? {
          id: row.help_from_id,
          name: db.prepare('SELECT name FROM combatants WHERE id = ?').get(row.help_from_id)?.name ?? null,
        }
      : null,
    // Estado de salud con palabras (Fase 4d): de un enemigo el jugador recibe
    // solo la etiqueta, nunca los PG del tracker.
    healthLabel: row.kind === 'pj' ? null : healthLabel(row.hp_current, row.hp_max),
    // Ritual de iniciativa (Fase 4c): su jugador todavía no ha tirado
    initiativePending: Boolean(
      row.character_id && pendingRolls.buscar(row.campaign_id, { characterId: row.character_id, tipo: 'iniciativa' })
    ),
  };
  if (dragon && (isDm || db.prepare(`SELECT 1 FROM map_tokens t JOIN map_rooms r ON r.id=t.room_id
      JOIN map_floors f ON f.id=r.floor_id JOIN game_tables g ON g.active_map_id=f.map_id
      WHERE t.id=? AND g.campaign_id=? AND t.hidden=0 AND r.revealed=1`).get(row.map_token_id, row.campaign_id))) {
    base.anatomy = anatomyView(dragon, isDm);
    if (!isDm && base.anatomy.zones) {
      // Lo que asome a una sala sin revelar no llega a la mesa.
      const at = db.prepare('SELECT t.x, t.y, r.floor_id FROM map_tokens t JOIN map_rooms r ON r.id = t.room_id WHERE t.id = ?').get(row.map_token_id);
      const rooms = db.prepare('SELECT * FROM map_rooms WHERE floor_id = ?').all(at.floor_id);
      base.anatomy.zones = Object.fromEntries(Object.entries(base.anatomy.zones).map(([part, offsets]) =>
        [part, revealedCells(rooms, offsets.map(([dx, dy]) => ({ x: at.x + dx, y: at.y + dy }))).map(({ x, y }) => [x - at.x, y - at.y])]));
    }
    if (isDm) {
      base.anatomy.maneuvers = maneuverOptions(dragon, altitudeOf(row)).filter((spec) => spec.action)
        .map(({ id, name, desc, blocked }) => ({ id, name, desc, blocked }));
    }
    if (dragon.breath?.cells) {
      const cells = dragon.breath.cells.map(([x, y]) => ({ x, y }));
      base.anatomy.breath = { ...dragon.breath, cells: isDm ? cells : revealedCells(db.prepare(`SELECT * FROM map_rooms WHERE floor_id =
        (SELECT r.floor_id FROM map_tokens t JOIN map_rooms r ON r.id = t.room_id WHERE t.id = ?)`).all(row.map_token_id), cells) };
    }
  }
  if (row.kind === 'pj' && row.character_id) {
    const c = db.prepare('SELECT hp_current, hp_max, hp_temp, ac, speed FROM characters WHERE id = ?').get(row.character_id);
    if (c) {
      const downed = Number.isInteger(c.hp_current) && c.hp_current <= 0;
      Object.assign(base, {
        hpCurrent: c.hp_current,
        hpMax: c.hp_max,
        hpTemp: c.hp_temp ?? 0,
        ac: c.ac,
        speed: c.speed,
        // Desglose de la tirada (1d20 + DES). El del grupo es público: los
        // jugadores comprueban entre ellos que el servidor tiró limpio.
        initiativeRoll:
          row.initiative_d20 != null ? { d20: row.initiative_d20, modifier: row.initiative_mod } : null,
        downed,
        // Muerto de verdad (3 fallos): a diferencia de "agonizando", ya no
        // se pueden tirar más salvaciones de muerte ni volver con un 20.
        deathState: downed ? row.death_state : DEATH_STATES.NORMAL,
        dying: downed && row.death_state === DEATH_STATES.DYING,
        stable: downed && row.death_state === DEATH_STATES.STABLE,
        dead: downed && row.death_state === DEATH_STATES.DEAD,
        // Salvaciones de muerte: visibles para toda la mesa (el grupo ve caer
        // a un compañero), solo tienen sentido mientras está agonizando.
        deathSaves: downed && row.death_state !== DEATH_STATES.NORMAL
          ? { successes: row.death_successes, failures: row.death_failures }
          : null,
      });
    }
  } else if (row.kind === 'enemigo' && isDm) {
    const overrides = JSON.parse(row.overrides || '{}');
    const bossActions = bossActionsFor(row);
    Object.assign(base, {
      hpCurrent: row.hp_current,
      hpMax: row.hp_max,
      hpTemp: row.hp_temp ?? 0,
      ac: row.ac,
      // El desglose del enemigo es del DM, como sus PG y su CA: el modificador
      // de DES delata su ficha. El total sí lo ve todo el mundo (base.initiative):
      // el orden de turnos siempre ha sido público.
      initiativeRoll:
        row.initiative_d20 != null ? { d20: row.initiative_d20, modifier: row.initiative_mod } : null,
      monsterIndex: row.monster_index,
      // Fase 4d: el nombre real de un enemigo con nombre oculto, solo al DM
      trueName: row.map_token_id
        ? db.prepare('SELECT true_name FROM map_tokens WHERE id = ?').get(row.map_token_id)?.true_name ?? null
        : null,
      speed: dragon?.speed ?? (Number.isInteger(overrides.speed) ? overrides.speed : monsterSpeedFeet(row.monster_index)),
      // Variante por instancia (miniboss): el bloque de estadísticas del DM
      // aplica estos deltas a los ataques y muestra los rasgos añadidos.
      overrides,
      multiattackState: parseMultiattackState(row.multiattack_state),
      bossActions: {
        legendary: bossActions.legendary,
        lair: bossActions.lair,
        legendaryPoints: row.legendary_points,
        legendaryPointsMax: row.legendary_points_max || bossActions.maxPoints,
        lairUsedThisRound: row.lair_action_round === round,
      },
    });
  }
  return base;
}

// Un combatiente en el resumen de iniciativa: «Elara 19 (d20:17 +2 DES)».
function formatInitiativeRoll({ name, d20, modifier, total }) {
  const sign = modifier >= 0 ? '+' : '−';
  return `${name} ${total} (d20:${d20} ${sign}${Math.abs(modifier)} DES)`;
}

// Narra en el chat lo que acaba de tirar el servidor. La automatización solo
// es aceptable si la mesa puede ver de dónde sale cada número, así que el
// desglose del grupo va en un mensaje público; el de los enemigos delata su
// modificador de DES, así que va en uno oculto (solo DM), igual que sus PG y
// su CA. El total de todos, enemigos incluidos, siempre ha sido público.
function narrateInitiativeRolls(campaignId, rolls) {
  if (!rolls.length) return;

  const party = rolls.filter((r) => r.kind === 'pj');
  const enemies = rolls.filter((r) => r.kind !== 'pj');

  postSystemMessage(
    campaignId,
    `Iniciativa tirada por la mesa — ${[
      ...party.map(formatInitiativeRoll),
      ...enemies.map((r) => `${r.name} ${r.total}`),
    ].join(' · ')}`
  );

  if (enemies.length) {
    postSystemMessage(
      campaignId,
      `Iniciativa de los enemigos — ${enemies.map(formatInitiativeRoll).join(' · ')}`,
      { hidden: true }
    );
  }
}

function combatStateFor(campaignId, { isDm = false, userId = null } = {}) {
  const table = db
    .prepare(
      'SELECT combat_active, combat_round, combat_turn_id, enemy_ai_enabled FROM game_tables WHERE campaign_id = ?'
    )
    .get(campaignId);
  const round = table?.combat_round ?? 1;
  let activeMapTokenIds = null;
  let visibleTokens = null;
  if (!isDm && userId != null) {
    const activeMapId = getActiveMapId(campaignId);
    const activeMap = activeMapId ? getMap(campaignId, activeMapId) : null;
    if (activeMap) {
      const vis = playerVisibilityForMap(activeMap, userId, { strictIndividual: true });
      activeMapTokenIds = new Set(vis.tokens.map((t) => t.id));
      visibleTokens = new Set(vis.tokens.filter(vis.isTokenVisible).map((t) => t.id));
    }
  }
  const combatants = orderedCombatants(campaignId)
    .filter((row) => {
      if (isDm || row.kind === 'pj' || row.map_token_id == null || !activeMapTokenIds) return true;
      if (!activeMapTokenIds.has(row.map_token_id)) return true;
      return visibleTokens.has(row.map_token_id);
    })
    .map((r) => combatantView(r, { isDm, round }));
  const turnVisible =
    table?.combat_turn_id == null || isDm || combatants.some((c) => c.id === table.combat_turn_id);
  return {
    active: Boolean(table?.combat_active),
    round,
    turnId: turnVisible ? table?.combat_turn_id ?? null : null,
    enemyAiEnabled: Boolean(table?.enemy_ai_enabled),
    combatants,
    opportunities: opportunitiesForViewer(campaignId, { isDm, userId }),
    rollGrants: rollGrants(campaignId),
  };
}

// --- Combate en el tablero -------------------------------------------------

// Localiza y valida el objetivo de un ataque en el mapa activo. La CA nunca
// viaja al cliente: el impacto se decide aquí. Devuelve { error } o
// { ac, name, kind, token, combatant?, character? }.
function validateAttackGeometry(mapId, attacker, resolved, geometry) {
  const distance = gridDistance(attacker, resolved.token);
  if (!geometry) return { ok: true, distance, longRange: false };
  const range = rangeValidation(distance, geometry, { height: verticalGap(attacker, resolved.token) });
  if (!range.ok) return range;
  const rooms = db.prepare('SELECT * FROM map_rooms WHERE floor_id = ?').all(attacker.floor_id);
  const doors = db.prepare('SELECT * FROM map_doors WHERE map_id = ?').all(mapId);
  const visible = hasLineOfSight({
    rooms,
    doors,
    from: { x: attacker.x, y: attacker.y },
    to: { x: resolved.token.x, y: resolved.token.y },
  });
  return visible ? { ok: true, distance, longRange: range.longRange } : { ok: false, error: 'No hay línea de visión' };
}

function resolveCombatTarget(campaignId, attackerCharacter, target, { geometry = null } = {}) {
  const mapId = getActiveMapId(campaignId);
  if (!mapId) return { error: 'La mesa no tiene mapa activo' };

  const attacker = db
    .prepare(
      `SELECT t.*, r.floor_id FROM map_character_tokens t
       JOIN map_rooms r ON r.id = t.room_id
       WHERE t.map_id = ? AND t.character_id = ?`
    )
    .get(mapId, attackerCharacter.id);
  if (!attacker) return { error: 'Tu personaje no está en el tablero' };

  let resolved;
  if (target?.kind === 'marcador') {
    const row = db
      .prepare(
        `SELECT t.*, r.floor_id, r.revealed FROM map_tokens t
         JOIN map_rooms r ON r.id = t.room_id
         JOIN map_floors f ON f.id = r.floor_id
         WHERE t.id = ? AND f.map_id = ?`
      )
      .get(target.id, mapId);
    if (!row || row.hidden) return { error: 'Objetivo no encontrado' };
    // Misma regla que la vista del jugador: la sala vale como visible si está
    // revelada o si es donde está su propio personaje ahora mismo (nunca
    // pierde de vista su sala aunque el DM no la haya marcado revelada)
    if (!row.revealed && row.room_id !== attacker.room_id) {
      return { error: 'Objetivo no encontrado' };
    }
    if (row.kind !== 'enemigo' && row.kind !== 'aliado') return { error: 'Eso no se puede atacar' };
    const combatant = db
      .prepare('SELECT * FROM combatants WHERE campaign_id = ? AND map_token_id = ?')
      .get(campaignId, row.id);
    resolved = { ac: combatant?.ac ?? 10, name: row.name, kind: 'marcador', token: row, combatant };
  } else if (target?.kind === 'personaje') {
    if (Number(target.id) === attackerCharacter.id) return { error: 'No puedes atacarte a ti mismo' };
    const row = db
      .prepare(
        `SELECT t.*, r.floor_id FROM map_character_tokens t
         JOIN map_rooms r ON r.id = t.room_id
         WHERE t.map_id = ? AND t.character_id = ?`
      )
      .get(mapId, target.id);
    const character = db.prepare('SELECT * FROM characters WHERE id = ?').get(target.id);
    if (!row || !character) return { error: 'Objetivo no encontrado' };
    const combatant = db
      .prepare("SELECT * FROM combatants WHERE campaign_id = ? AND kind = 'pj' AND character_id = ?")
      .get(campaignId, character.id);
    resolved = { ac: character.ac ?? 10, name: character.name, kind: 'personaje', token: row, character, combatant };
  } else {
    return { error: 'Objetivo no válido' };
  }

  const dragon = primordial(resolved.combatant);
  const pose = bodyPose(dragon);
  if (target.part != null || pose) {
    const part = dragon?.parts.find(zone => zone.id === (target.part ?? 'torso'));
    if (!part || part.state === 'inutilizada' || resolved.combatant.hp_current <= 0) {
      return { error: 'Zona inexistente o inutilizada' };
    }
    if (pose) {
      // La parte es la intención. El servidor elige su punto visible más próximo.
      const rooms = db.prepare('SELECT * FROM map_rooms WHERE floor_id = ?').all(attacker.floor_id);
      const doors = db.prepare('SELECT * FROM map_doors WHERE map_id = ?').all(mapId);
      const visible = lineOfSightFor(rooms, doors);
      const dist = p => gridDistance(attacker, p);
      const point = zoneCells(resolved.token, pose, part.id).sort((a,b) => dist(a)-dist(b))
        .find(p => visible(attacker, p));
      if (!point) return { error: 'No hay línea de visión hasta esa zona' };
      resolved.offset = [point.x-resolved.token.x, point.y-resolved.token.y];
      resolved.token = { ...resolved.token, ...point };
    }
    resolved.part = part;
    resolved.ac = part.ac;
    resolved.name += ' · ' + part.name;
  }
  if (resolved.token.floor_id !== attacker.floor_id) {
    return { error: 'El objetivo está en otra planta' };
  }
  const validation = validateAttackGeometry(mapId, attacker, resolved, geometry);
  if (!validation.ok) return { error: validation.error };
  return {
    ...resolved,
    attackerToken: attacker,
    distance: validation.distance,
    longRange: validation.longRange,
  };
}

// Igual que resolveCombatTarget, pero el ATACANTE es un marcador del DM
// (enemigo/aliado), no un personaje: se usa cuando el DM ataca a un PJ (o a
// otro marcador) con un enemigo. Comparte la resolución del objetivo con
// resolveCombatTarget salvo la posición del atacante, que aquí sale de
// map_tokens en vez de map_character_tokens.
function resolveCombatTargetFromMarker(campaignId, attackerTokenId, target, { geometry = null, origins, body } = {}) {
  const mapId = getActiveMapId(campaignId);
  if (!mapId) return { error: 'La mesa no tiene mapa activo' };

  const attacker = db
    .prepare(
      `SELECT t.*, r.floor_id FROM map_tokens t
       JOIN map_rooms r ON r.id = t.room_id
       JOIN map_floors f ON f.id = r.floor_id
       WHERE t.id = ? AND f.map_id = ?`
    )
    .get(attackerTokenId, mapId);
  if (!attacker) return { error: 'El atacante no está en el tablero' };

  let resolved;
  if (target?.kind === 'marcador') {
    if (Number(target.id) === Number(attackerTokenId)) return { error: 'No puede atacarse a sí mismo' };
    const row = db
      .prepare(
        `SELECT t.*, r.floor_id, r.revealed FROM map_tokens t
         JOIN map_rooms r ON r.id = t.room_id
         JOIN map_floors f ON f.id = r.floor_id
         WHERE t.id = ? AND f.map_id = ?`
      )
      .get(target.id, mapId);
    if (!row || row.hidden) return { error: 'Objetivo no encontrado' };
    const combatant = db
      .prepare('SELECT * FROM combatants WHERE campaign_id = ? AND map_token_id = ?')
      .get(campaignId, row.id);
    resolved = { ac: combatant?.ac ?? 10, name: row.name, kind: 'marcador', token: row, combatant };
  } else if (target?.kind === 'personaje') {
    const row = db
      .prepare(
        `SELECT t.*, r.floor_id FROM map_character_tokens t
         JOIN map_rooms r ON r.id = t.room_id
         WHERE t.map_id = ? AND t.character_id = ?`
      )
      .get(mapId, target.id);
    const character = db.prepare('SELECT * FROM characters WHERE id = ?').get(target.id);
    if (!row || !character) return { error: 'Objetivo no encontrado' };
    const combatant = db
      .prepare("SELECT * FROM combatants WHERE campaign_id = ? AND kind = 'pj' AND character_id = ?")
      .get(campaignId, character.id);
    resolved = { ac: character.ac ?? 10, name: character.name, kind: 'personaje', token: row, character, combatant };
  } else {
    return { error: 'Objetivo no válido' };
  }

  if (resolved.token.floor_id !== attacker.floor_id) return { error: 'El objetivo está en otra planta' };
  if (origins && bodyPose(body)) {
    const visible = lineOfSightFor(db.prepare('SELECT * FROM map_rooms WHERE floor_id=?').all(attacker.floor_id),
      db.prepare('SELECT * FROM map_doors WHERE map_id=?').all(mapId));
    const point = attackOrigin(attacker, body, origins, resolved.token, geometry, visible);
    if (!point) return { error: 'La parte atacante no alcanza el objetivo' };
    resolved.originOffset = [point.x-attacker.x, point.y-attacker.y];
    Object.assign(attacker, point);
  }
  const validation = validateAttackGeometry(mapId, attacker, resolved, geometry);
  if (!validation.ok) return { error: validation.error };
  return {
    ...resolved,
    attackerToken: attacker,
    distance: validation.distance,
    longRange: validation.longRange,
  };
}

// Objetivo de daño ambiental elegido por el DM. A diferencia de un ataque,
// no hay atacante ni distancia que validar: basta con que la criatura siga
// existiendo en el mapa activo. Los objetos y trampas no reciben daño.
function resolveCombatDamageTarget(campaignId, target) {
  const mapId = getActiveMapId(campaignId);
  if (!mapId) return { error: 'La mesa no tiene mapa activo' };

  if (target?.kind === 'marcador') {
    const token = db
      .prepare(
        `SELECT t.*, r.floor_id FROM map_tokens t
         JOIN map_rooms r ON r.id = t.room_id
         JOIN map_floors f ON f.id = r.floor_id
         WHERE t.id = ? AND f.map_id = ?`
      )
      .get(target.id, mapId);
    if (!token || (token.kind !== 'enemigo' && token.kind !== 'aliado')) {
      return { error: 'Objetivo no encontrado' };
    }
    const combatant = db
      .prepare('SELECT * FROM combatants WHERE campaign_id = ? AND map_token_id = ?')
      .get(campaignId, token.id);
    return { name: token.name, kind: 'marcador', token, combatant };
  }

  if (target?.kind === 'personaje') {
    const token = db
      .prepare(
        `SELECT t.*, r.floor_id FROM map_character_tokens t
         JOIN map_rooms r ON r.id = t.room_id
         WHERE t.map_id = ? AND t.character_id = ?`
      )
      .get(mapId, target.id);
    const character = db.prepare('SELECT * FROM characters WHERE id = ?').get(target.id);
    if (!token || !character) return { error: 'Objetivo no encontrado' };
    return { name: character.name, kind: 'personaje', token, character };
  }

  return { error: 'Objetivo no válido' };
}

// El Primordial no tiene ficha en el compendio y usa la suya.
function creatureData({ combatant, token }) {
  return combatant?.primordial_parts ? primordialMonster : monsterData(combatant?.monster_index ?? token?.monster_index);
}

function monsterData(monsterIndex) {
  if (!monsterIndex) return null;
  const entry = db
    .prepare("SELECT data FROM srd_entries WHERE category = 'monsters' AND idx = ?")
    .get(monsterIndex);
  if (!entry) return null;
  try {
    return JSON.parse(entry.data);
  } catch {
    return null;
  }
}

const SAVE_LABELS = { str: 'FUE', dex: 'DES', con: 'CON', int: 'INT', wis: 'SAB', cha: 'CAR' };

function savingThrowBonus(resolved, ability) {
  if (resolved.kind === 'personaje') {
    const abilities = jsonValue(resolved.character.abilities, {});
    const proficient = jsonValue(resolved.character.save_proficiencies, []).includes(ability);
    return abilityModifier(abilities[ability] ?? 10) + (proficient ? proficiencyBonus(resolved.character.level) : 0);
  }
  const data = creatureData(resolved);
  const explicit = (data?.proficiencies ?? []).find(
    (entry) => entry.proficiency?.index === `saving-throw-${ability}`
  );
  return Number.isFinite(Number(explicit?.value))
    ? Number(explicit.value)
    : abilityModifier(data?.[{ str: 'strength', dex: 'dexterity', con: 'constitution', int: 'intelligence', wis: 'wisdom', cha: 'charisma' }[ability]] ?? 10);
}

// Se llama al tirar: gasta la ventaja que el DM hubiera concedido.
function savingThrowAdvantage(resolved, combatant, ability, { magical = true } = {}) {
  const conditions = parseConditions(combatant?.conditions);
  const monster = resolved.kind === 'marcador'
    ? monsterData(combatant?.monster_index ?? resolved.token.monster_index)
    : null;
  const magicResistance = magical && (monster?.special_abilities ?? []).some((feature) =>
    /magic resistance/i.test(feature.name ?? '')
  );
  const own = resolved.kind === 'personaje' ? takeRollEdge(resolved.character, ability) : {};
  const advantage = Boolean(magicResistance || own.advantage || (combatant?.stance === 'esquivar' && ability === 'dex'));
  const disadvantage = Boolean(own.disadvantage || (ability === 'dex' && conditions.includes('apresado')));
  if (advantage === disadvantage) return 'none';
  return advantage ? 'adv' : 'dis';
}

function spellDamageComponents(data, character, slotLevel, critical = false) {
  const components = spellDamageParts(data, character.level, slotLevel).map(({ dice, type }) => ({
    dice: withCastingModifier(dice, character),
    type,
    magical: true,
  }));
  if (!components.length || !components.every(({ dice }) => parseDiceNotation(dice))) return null;
  return buildServerDamageRoll({
    components,
    crit: critical,
    label: `Daño de ${data.name ?? 'conjuro'}`,
    actorName: character.name,
  });
}

// `height` es la altura del centro del área y `size`, hasta dónde llega en
// vertical. Sin ellos el área cubre toda la columna.
function spellAreaTargets(campaignId, attackerToken, cells, { isDm, height = 0, size = Infinity }) {
  const within = (token, tall = 0) => verticalGap({ altitude: height }, { altitude: token.altitude, tall }) <= size;
  const mapId = getActiveMapId(campaignId);
  const keys = new Set(cells.map((cell) => `${cell.x},${cell.y}`));
  const targets = [];
  const characters = db
    .prepare(
      `SELECT token.character_id AS id, token.x, token.y, token.altitude
       FROM map_character_tokens token
       JOIN map_rooms room ON room.id = token.room_id
       WHERE token.map_id = ? AND room.floor_id = ?`
    )
    .all(mapId, attackerToken.floor_id);
  for (const row of characters) {
    if (!keys.has(`${row.x},${row.y}`) || !within(row)) continue;
    const resolved = resolveCombatDamageTarget(campaignId, { kind: 'personaje', id: row.id });
    if (!resolved.error) targets.push(resolved);
  }
  const markers = db
    .prepare(
      // map_tokens no tiene map_id: el mapa se alcanza por la planta de la
      // sala (antes esta consulta fallaba y ningún conjuro de área resolvía)
      `SELECT token.id, token.x, token.y, token.altitude, token.hidden, room.revealed, token.room_id
       FROM map_tokens token
       JOIN map_rooms room ON room.id = token.room_id
       JOIN map_floors floor ON floor.id = room.floor_id
       WHERE floor.map_id = ? AND room.floor_id = ? AND token.kind IN ('enemigo', 'aliado')`
    )
    .all(mapId, attackerToken.floor_id);
  for (const row of markers) {
    if (!isDm && (row.hidden || (!row.revealed && row.room_id !== attackerToken.room_id))) continue;
    const resolved = resolveCombatDamageTarget(campaignId, { kind: 'marcador', id: row.id });
    if (resolved.error) continue;
    const pose = bodyPose(primordial(resolved.combatant));
    if (touchesArea(row, pose, keys) && within(row, pose ? bodyHeight : 0)) targets.push(resolved);
  }
  return targets;
}

// Conjuros de curación de grupo: hasta seis compañeros que el lanzador vea,
// empezando por los más graves. Nunca enemigos, ni quien ya está entero o muerto.
const MASS_HEAL_LIMIT = 6;

function massHealingTargets(campaignId, attackerToken, candidates) {
  return candidates
    .filter((target) => target.kind === 'personaje' || target.token.kind === 'aliado')
    .filter((target) => !healingBlock(campaignId, target, creatureData(target)?.type))
    .map((target) => ({ target, vitals: vitalsOf(campaignId, target) }))
    .sort((a, b) => a.vitals.hp / a.vitals.max - b.vitals.hp / b.vitals.max)
    .slice(0, MASS_HEAL_LIMIT)
    .map(({ target }) => target);
}

function halfDamage(components) {
  return components.map((component) => ({ ...component, amount: Math.floor(component.amount / 2) }));
}

function elevationAtToken(token) {
  if (!token?.room_id) return 0;
  const room = db.prepare('SELECT x, y, elevation_cells FROM map_rooms WHERE id = ?').get(token.room_id);
  if (!room) return 0;
  try {
    const localX = token.x - room.x;
    const localY = token.y - room.y;
    return JSON.parse(room.elevation_cells || '[]').find(([x, y]) => x === localX && y === localY)?.[2] ?? 0;
  } catch {
    return 0;
  }
}

// Ayudar (Fase 4c): ¿quien ayudó al atacante está a 5 pies o menos del
// objetivo? Devuelve su nombre (el motivo de la ventaja) o null.
function helperAdjacentTo(attackerCombatant, resolved) {
  if (!attackerCombatant?.help_from_id || !resolved?.token) return null;
  const helper = db.prepare('SELECT * FROM combatants WHERE id = ?').get(attackerCombatant.help_from_id);
  if (!helper) return null;
  const mapId = getActiveMapId(helper.campaign_id);
  if (!mapId) return null;
  const token = helper.character_id
    ? db
        .prepare(
          `SELECT t.x, t.y, t.altitude, r.floor_id FROM map_character_tokens t JOIN map_rooms r ON r.id = t.room_id
           WHERE t.map_id = ? AND t.character_id = ?`
        )
        .get(mapId, helper.character_id)
    : db
        .prepare('SELECT t.x, t.y, t.altitude, r.floor_id FROM map_tokens t JOIN map_rooms r ON r.id = t.room_id WHERE t.id = ?')
        .get(helper.map_token_id);
  if (!token) return null;
  if (resolved.token.floor_id != null && token.floor_id !== resolved.token.floor_id) return null;
  const distance = gridDistance(token, resolved.token);
  return distance <= 1 ? helper.name : null;
}

// La ayuda se gasta con el ataque al que dio ventaja (SRD: «el siguiente»).
function consumeHelpIfUsed(attackerCombatant, effects, characterId = attackerCombatant?.character_id) {
  spendRollGrant(characterId);
  if (!attackerCombatant?.id || effects?.advantage !== 'adv') return;
  if (effects.advantageReasons.some((reason) => reason.startsWith('te ayuda'))) consumeHelp(attackerCombatant.id);
}

// `characterId`: quien ataca puede no estar en el orden de combate.
function attackEffectsFor(attackerCombatant, resolved, {
  melee, manualAdvantage = 'none', armorPenalty = false, characterId = attackerCombatant?.character_id,
}) {
  const grant = rollGrantFor(characterId);
  const attackerConditions = parseConditions(attackerCombatant?.conditions);
  const targetConditions = parseConditions(resolved.combatant?.conditions);
  if (attackerCombatant?.kind === 'pj' && attackerCombatant?.downed && !attackerConditions.includes('inconsciente')) {
    attackerConditions.push('inconsciente');
  }
  if (armorPenalty) attackerConditions.push('armadura-no-competente');
  if (
    resolved.kind === 'personaje' &&
    Number(resolved.character?.hp_current) <= 0 &&
    !targetConditions.includes('inconsciente')
  ) {
    targetConditions.push('inconsciente');
  }
  return resolveAttackEffects({
    attackerConditions,
    targetConditions,
    targetStance: resolved.combatant?.stance ?? null,
    distance: resolved.distance,
    highGround: !melee && elevationAtToken(resolved.attackerToken) > elevationAtToken(resolved.token),
    ranged: !melee,
    longRange: Boolean(resolved.longRange),
    manualAdvantage: grant?.mode ?? manualAdvantage,
    manualReason: grant?.reason ?? null,
    helpedBy: helperAdjacentTo(attackerCombatant, resolved),
  });
}

function characterWeapon(character, weaponId, { thrown = false } = {}) {
  if (weaponId === 'desarmado') {
    return {
      id: 'desarmado',
      name: 'Golpe desarmado',
      melee: true,
      damageTypes: ['bludgeoning'],
      magical: false,
      silvered: false,
      adamantine: false,
      geometry: { ranged: false, reach: 1, normalRange: null, longRange: null },
    };
  }
  let inventory;
  try {
    inventory = JSON.parse(character.inventory || '[]');
  } catch {
    inventory = [];
  }
  const item = inventory.find(
    (candidate) =>
      candidate.id === weaponId &&
      candidate.weapon &&
      (candidate.slot === 'mano-principal' || candidate.slot === 'mano-secundaria')
  );
  if (!item) return null;
  let equipmentData = null;
  if (item.srdIndex && !String(item.srdIndex).startsWith('custom:')) {
    const entry = db
      .prepare("SELECT data FROM srd_entries WHERE category = 'equipment' AND idx = ?")
      .get(item.srdIndex);
    try {
      equipmentData = entry ? JSON.parse(entry.data) : null;
    } catch {
      equipmentData = null;
    }
  }
  const geometry = weaponGeometry(item.weapon, equipmentData, { thrown });
  if (thrown && !geometry.thrown) return null;
  return {
    id: item.id,
    name: item.name,
    srdIndex: item.srdIndex ?? null,
    melee: !geometry.ranged,
    damageTypes: [item.weapon.damageType ?? null],
    magical: Boolean(item.weapon.magical),
    silvered: Boolean(item.weapon.silvered),
    adamantine: Boolean(item.weapon.adamantine),
    geometry,
    loading: [...(item.weapon.properties ?? []), ...(equipmentData?.properties ?? [])]
      .some((property) => (property?.index ?? property) === 'loading'),
  };
}

function monsterAction(data, actionName) {
  if (!data || typeof actionName !== 'string') return null;
  const action = (data.actions ?? []).find(
    (candidate) => candidate.name?.toLowerCase() === actionName.trim().toLowerCase()
  );
  if (!action || !Number.isInteger(action.attack_bonus)) return null;
  const geometry = monsterAttackGeometry(action);
  return {
    action,
    name: action.name,
    melee: !geometry.ranged,
    geometry,
    damageTypes: (action.damage ?? [])
      .filter((component) => typeof component.damage_dice === 'string')
      .map((component) => component.damage_type?.index ?? null),
  };
}

function monsterUsesMagicalAttacks(data) {
  return (data?.special_abilities ?? []).some((ability) =>
    /magic weapons|weapon attacks are magical/i.test(`${ability.name ?? ''} ${ability.desc ?? ''}`)
  );
}

function characterRaceData(character) {
  const index = character?.race_index;
  if (typeof index !== 'string' || !index) return null;
  let row;
  if (index.startsWith('custom:')) {
    const id = Number(index.slice('custom:'.length));
    if (!Number.isInteger(id)) return null;
    row = db
      .prepare(
        `SELECT race.data
         FROM custom_races race
         LEFT JOIN campaigns campaign ON campaign.id = ?
         WHERE race.id = ?
           AND (race.user_id = ? OR race.user_id = campaign.dm_user_id)`
      )
      .get(character.campaign_id, id, character.user_id);
  } else {
    row = db
      .prepare("SELECT data FROM srd_entries WHERE category = 'races' AND idx = ?")
      .get(index);
  }
  if (!row) return null;
  try {
    return JSON.parse(row.data);
  } catch {
    return null;
  }
}

function targetDamageProfile(resolved) {
  const data =
    resolved.kind === 'personaje'
      ? characterRaceData(resolved.character)
      : creatureData(resolved);
  const conditions = parseConditions(resolved.combatant?.conditions);
  return {
    resistances: [...(data?.damage_resistances ?? []), ...(resolved.kind === 'personaje' ? rageResistances(resolved.character) : [])],
    vulnerabilities: data?.damage_vulnerabilities ?? [],
    immunities: data?.damage_immunities ?? [],
    petrified: conditions.includes('petrificado'),
  };
}

// Aplica daño ya resuelto a un objetivo (personaje o marcador), sea cual sea
// quien ataca (un PJ o un enemigo controlado por el DM): la resolución del
// objetivo puede venir de cualquiera de los dos caminos de arriba, pero
// aplicar el daño es exactamente lo mismo. Devuelve el mensaje de sistema a
// narrar y el detalle para quien preguntó (remainingHp, maxHp, defeated).
// Recibir daño concentrando obliga a una salvación de Constitución (CD 10 o
// la mitad del daño). La app no la tira sola: avisa a la mesa con la CD ya
// calculada y deja el botón en el tracker, porque quien concentra puede tener
// rasgos que la modifiquen y eso vive en texto libre de la ficha. Sin este
// aviso la regla simplemente se olvidaba.
//
// Desde la Fase 4c, si quien concentra es un PJ, su jugador recibe la
// salvación como tirada pendiente (pulsa «Tirar» o se tira sola a los ocho
// segundos). El botón del tracker sigue existiendo para el DM y los PNJ.
let concentrationRequester = null;

function promptConcentrationCheck(campaignId, combatant, damage) {
  if (!combatant?.concentration_spell) return '';
  const dc = concentrationDC(damage);
  postSystemMessage(
    campaignId,
    `${combatant.name} concentra en ${combatant.concentration_spell} y recibe ${damage} de daño: salvación de Constitución CD ${dc}.`
  );
  if (combatant.kind === 'pj' && combatant.character_id) concentrationRequester?.(campaignId, combatant, dc);
  return ` Debe salvar concentración (CD ${dc}).`;
}

// Caer inconsciente rompe la concentración sin salvación posible.
function dropConcentrationOnDowned(campaignId, combatant) {
  if (!combatant?.concentration_spell) return '';
  db.prepare('UPDATE combatants SET concentration_spell = NULL WHERE id = ?').run(combatant.id);
  postSystemMessage(
    campaignId,
    `${combatant.name} cae inconsciente: pierde la concentración en ${combatant.concentration_spell}.`
  );
  return '';
}

function combatVisualTarget(resolved) {
  return resolved.kind === 'personaje'
    ? { characterId: resolved.character.id }
    : { mapTokenId: resolved.token.id, ...(resolved.offset && { offset: resolved.offset }) };
}

// Referencia pública de quien dispara, en el mismo formato que la del objetivo:
// el cliente resuelve ambas puntas contra los tokens que ya tiene pintados.
function combatVisualSource({ character = null, token = null } = {}) {
  if (character) return { characterId: character.id };
  return token ? { mapTokenId: token.id } : null;
}

/**
 * Efecto del ataque. Además del impacto o el fallo sobre el objetivo, un ataque
 * a distancia manda volar su proyectil: sin él, el enemigo perdía vida al otro
 * lado del mapa sin que nada lo cruzara.
 *
 * `attacker` y `weapon` son opcionales: sin ellos se emite solo el impacto,
 * como hasta ahora (fluidos, trampas y demás fuentes sin tirador).
 */
function emitAttackVisual(campaignId, resolved, { hit, roll, crit = false, attacker = null, weapon = null } = {}) {
  const from = attacker ? combatVisualSource(attacker) : null;
  if (from && resolved.originOffset) from.offset = resolved.originOffset;
  const kind = weapon
    ? projectileKind({ geometry: weapon.geometry, srdIndex: weapon.srdIndex, name: weapon.name })
    : null;
  // Roce puramente visual. La CA y el total ya se muestran con la tirada.
  const deflected = !hit && roll && !roll.fumble && resolved.ac - roll.total <= 2;
  if (from && kind) {
    notifyCombatVisual(campaignId, {
      type: 'proyectil',
      ...(deflected ? { deflected: true } : {}),
      kind,
      from,
      to: combatVisualTarget(resolved),
      hit: Boolean(hit),
    });
  }
  notifyCombatVisual(campaignId, {
    type: hit ? 'hit' : 'miss',
    ...(weapon && !kind ? { timbre: /martillo|maza|hammer|mace|club|mazo|puño|desarmado/i.test(weapon.srdIndex || weapon.name) ? 'grave' : 'metal' } : {}),
    ...combatVisualTarget(resolved),
    // Quién golpea (Fase 3, añadido): su ficha embiste hacia el objetivo y, si
    // el objetivo eres tú, la mesa te dice quién te ataca. Es la misma
    // referencia pública que ya viajaba con los proyectiles.
    from: from ?? null,
    // El receptor sincroniza el retroceso con el vuelo que acaba de salir.
    ...(from && kind ? { projectileKind: kind } : {}),
    ...(deflected ? { deflected: true } : {}),
    critical: Boolean(crit),
    strong: Boolean(crit),
  });
}

// Una criatura que la mesa no ve ataca: se publican los dados, no quién es.
const HIDDEN_ACTOR = 'Alguien oculto';
function hiddenRoll({ label, actorName, ...roll }, text) {
  return { ...roll, label: text, actorName: HIDDEN_ACTOR };
}

// El motivo solo viaja si la mesa ve al dragón.
function announceInterruption(campaignId, tokenId, reason) {
  const visible = db.prepare(`SELECT 1 FROM map_tokens t JOIN map_rooms r ON r.id = t.room_id
    WHERE t.id = ? AND t.hidden = 0 AND r.revealed = 1`).get(tokenId);
  if (visible) notifyCombatVisual(campaignId, { type: 'interrumpido', mapTokenId: tokenId, text: 'Ataque interrumpido', reason });
}

function applyCombatDamage(campaignId, resolved, incoming, { source = 'attack', critical = false, save = null, by = resolved.attackerToken?.character_id } = {}) {
  const ronda = currentRound(campaignId);
  const resolution = resolveDamageComponents(incoming.components, targetDamageProfile(resolved), { source });
  let damage = resolution.appliedTotal;
  const adjustments = damageAdjustmentText(resolution.components);
  let injuries = null;
  const defenses = adjustments.length;
  if (resolved.part) {
    const result = strikePart(primordial(resolved.combatant), resolved.part, damage);
    injuries = JSON.stringify(result.wounds);
    adjustments.push('homebrew ×' + String(resolved.part.multiplier).replace('.', ','));
    if (result.disabled) adjustments.push('Zona inutilizada. ' + resolved.part.effect);
    if (result.interrupted) {
      adjustments.push('Gran aliento interrumpido');
      announceInterruption(campaignId, resolved.combatant.map_token_id, 'La cabeza ha quedado inutilizada');
    }
    damage = result.damage;
  }
  let body;
  const detail = {
    damage,
    rolledDamage: resolution.rolledTotal,
    components: resolution.components,
    adjustments,
    tempAbsorbed: 0,
    remainingTempHp: null,
    remainingHp: null,
    maxHp: null,
    defeated: false,
  };
  const adjustmentSuffix = adjustments.length ? ` (${adjustments.join('; ')})` : '';

  if (resolved.kind === 'marcador') {
    const combatant = resolved.combatant;
    if (combatant && Number.isInteger(combatant.hp_current)) {
      const absorption = absorbTemporaryHitPoints(damage, combatant.hp_temp);
      const newHp = combatant.hp_current - absorption.hitPointDamage;
      detail.tempAbsorbed = absorption.absorbed;
      detail.remainingTempHp = absorption.remainingTemporaryHitPoints;
      detail.maxHp = combatant.hp_max ?? null;
      if (damage > 0 && newHp <= 0) {
        // El cadáver permanece a 0 PG: así se ve la animación de muerte y
        // el DM puede revivirlo. El botín cae en un marcador separado para
        // que saquearlo no borre el token de la criatura.
        const firstDefeat = combatant.hp_current > 0;
        const rolledLoot = firstDefeat ? rollLoot(JSON.parse(resolved.token.loot || '[]')) : [];
        const conditions = parseConditions(combatant.conditions);
        const defeatedConditions = conditions.includes('inconsciente')
          ? conditions
          : [...conditions, 'inconsciente'];
        db.transaction(() => {
          db.prepare('UPDATE combatants SET primordial_parts = COALESCE(?, primordial_parts), hp_current = 0, hp_temp = ?, conditions = ? WHERE id = ?').run(
            injuries,
            absorption.remainingTemporaryHitPoints,
            JSON.stringify(defeatedConditions),
            combatant.id
          );
          dropBreath(combatant.id);
          if (firstDefeat) db.prepare("UPDATE map_tokens SET loot = '[]' WHERE id = ?").run(resolved.token.id);
          const table = db
            .prepare('SELECT combat_turn_id FROM game_tables WHERE campaign_id = ?')
            .get(campaignId);
          if (table?.combat_turn_id === combatant.id) {
            db.prepare('UPDATE game_tables SET combat_turn_id = NULL WHERE campaign_id = ?').run(campaignId);
          }
          if (firstDefeat) {
            const drop = dropLootMarker(resolved.token, rolledLoot);
            if (drop && combatIsActive(campaignId)) recordDrop(campaignId, drop);
          }
        })();
        detail.remainingHp = 0;
        detail.defeated = true;
        body = `${resolved.name} recibe ${damage} puntos de daño${adjustmentSuffix} y cae derrotado.`;
        if (absorption.absorbed) body += ' Sus PG temporales absorben parte del golpe.';
        if (rolledLoot.length) body += ' Deja algo tras de sí.';
        // Sin enemigos que queden, se acabó el encuentro: vuelta a
        // movimiento libre sola, sin esperar a que el DM lo pulse
        if (endCombatIfNoEnemiesLeft(campaignId)) {
          body += ' Sin enemigos: movimiento libre.';
        } else {
          // Si seguía siendo su turno (o nadie tenía turno), que el
          // siguiente combatiente pueda actuar en vez de quedar bloqueada la mesa
          ensureTurnStarted(campaignId);
        }
      } else {
        db.prepare('UPDATE combatants SET primordial_parts = COALESCE(?, primordial_parts), hp_current = ?, hp_temp = ? WHERE id = ?').run(
          injuries,
          newHp,
          absorption.remainingTemporaryHitPoints,
          combatant.id
        );
        detail.remainingHp = newHp;
        body = `${resolved.name} recibe ${damage} puntos de daño${adjustmentSuffix}.`;
        if (combatant.primordial_parts) {
          if (resolved.kind === 'marcador' && by) rememberThreat(combatant.id, by, damage);
          const phase = advancePhase(combatant.id);
          if (phase) body += ` Entra en ${phase.name}. ${phase.note}`;
        }
        if (absorption.absorbed) body += ' Sus PG temporales absorben parte del golpe.';
        // Un PNJ lanzador también concentra: mismo aviso que para el grupo
        if (damage > 0) body += promptConcentrationCheck(campaignId, combatant, damage);
      }
    } else {
      // Sin ficha en el tracker (p. ej. un aliado): solo se narra
      body = `${resolved.name} recibe ${damage} puntos de daño${adjustmentSuffix}.`;
    }
  } else {
    const prevHp = resolved.character.hp_current ?? 0;
    const absorption = absorbTemporaryHitPoints(damage, resolved.character.hp_temp);
    // En 5e los PG no bajan de 0: el daño sobrante solo importa para decidir
    // si la criatura muere al instante por daño masivo.
    const newHp = Math.max(0, prevHp - absorption.hitPointDamage);
    db.prepare("UPDATE characters SET hp_current = ?, hp_temp = ?, updated_at = datetime('now') WHERE id = ?").run(
      newHp,
      absorption.remainingTemporaryHitPoints,
      resolved.character.id
    );
    detail.tempAbsorbed = absorption.absorbed;
    detail.remainingTempHp = absorption.remainingTemporaryHitPoints;
    detail.remainingHp = newHp;
    detail.maxHp = resolved.character.hp_max ?? null;
    detail.defeated = newHp <= 0;

    // Salvaciones de muerte: al caer por primera vez, empieza a agonizar
    // (0/0). Si ya estaba a 0 y recibe más daño, cuenta como un fallo de
    // salvación, o dos si el golpe fue crítico.
    const pjCombatant = db
      .prepare("SELECT * FROM combatants WHERE campaign_id = ? AND kind = 'pj' AND character_id = ?")
      .get(campaignId, resolved.character.id);
    if (damage > 0) feedRage(pjCombatant?.id);
    if (damage > 0 && newHp <= 0) {
      const massive = isMassiveDamage({
        previousHp: prevHp,
        hpMax: resolved.character.hp_max,
        hitPointDamage: absorption.hitPointDamage,
      });
      if (prevHp > 0) {
        if (pjCombatant) {
          if (massive) recordDamageAtZero(pjCombatant.id, { massive: true });
          else startDeathSaves(pjCombatant.id);
        }
        if (combatIsActive(campaignId)) recordFall(campaignId, resolved.name);
        dropConcentrationOnDowned(campaignId, pjCombatant);
        body = massive
          ? `${resolved.name} recibe ${damage} puntos de daño${adjustmentSuffix} y muere al instante por daño masivo.`
          : `${resolved.name} recibe ${damage} puntos de daño${adjustmentSuffix} y cae inconsciente.`;
      } else if (pjCombatant) {
        const transition = recordDamageAtZero(pjCombatant.id, { critical, massive });
        const addedFailures = transition?.addedFailures ?? (critical ? 2 : 1);
        const failures = transition?.failures ?? Math.min(3, pjCombatant.death_failures + addedFailures);
        body =
          massive
            ? `${resolved.name} recibe daño estando a 0 PG y muere al instante por daño masivo.`
            : transition?.died
            ? `${resolved.name} recibe daño estando inconsciente y muere.`
            : `${resolved.name} recibe daño estando inconsciente: falla ${addedFailures === 2 ? 'dos salvaciones' : 'una salvación'} de muerte (${failures}/3).`;
      } else {
        body = `${resolved.name} recibe ${damage} puntos de daño${adjustmentSuffix} y cae inconsciente.`;
      }
    } else {
      body = `${resolved.name} recibe ${damage} puntos de daño${adjustmentSuffix}.`;
      if (damage > 0) body += promptConcentrationCheck(campaignId, pjCombatant, damage);
    }
    if (absorption.absorbed) body += ` Sus PG temporales absorben ${absorption.absorbed}.`;
  }

  const visual = damageVisual(resolved, { ...resolution, appliedTotal: damage }, { absorbed: detail.tempAbsorbed, save });
  if (visual) {
    notifyCombatVisual(campaignId, {
      ...visual,
      // Fase 4d: tras el «−8», cómo ha quedado (solo la palabra, nunca los PG)
      healthLabel: resolved.kind === 'marcador' ? healthLabel(detail.remainingHp, detail.maxHp) : null,
      critical: Boolean(critical),
      strong: damage > 0 && !(resolved.kind === 'personaje' && detail.tempAbsorbed === damage) &&
        Boolean(critical || (detail.maxHp && damage >= Math.max(10, detail.maxHp / 3))),
    });
  }
  // Lo que guarda el registro: público, así que de un enemigo solo dice que
  // algo absorbió el golpe, nunca cuánto.
  const log = {
    ronda,
    objetivo: resolved.name,
    componentes: resolution.components.map(({ type, amount, applied, adjustment }) => ({ tipo: type, tirado: amount, aplicado: applied, ajuste: adjustment })),
    mitad: save === 'half',
    critico: Boolean(critical),
    absorbido: resolved.kind === 'marcador' ? Boolean(detail.tempAbsorbed) : detail.tempAbsorbed,
    notas: adjustments.slice(defenses),
    final: damage,
  };
  return { body, detail, log };
}

// Valida al atacante de un evento de combate: personaje de la campaña, del
// propio usuario (o cualquiera si eres el DM), con tirada razonable
function validateCombatEvent({ campaignId, characterId, roll, user, membershipRole }) {
  const character = db
    .prepare('SELECT * FROM characters WHERE id = ? AND campaign_id = ?')
    .get(characterId, campaignId);
  if (!character) return { error: 'Personaje no encontrado en esta campaña' };
  if (membershipRole !== 'dm' && character.user_id !== user.id) {
    return { error: 'Solo puedes atacar con tu propio personaje' };
  }
  if (!Number.isFinite(Number(roll?.total))) return { error: 'Tirada no válida' };
  if (JSON.stringify(roll ?? {}).length > 8000) return { error: 'Tirada demasiado grande' };
  return { character };
}

function validateAttackMode(roll, effects) {
  if (effects.blocked) return { error: 'Las condiciones actuales impiden atacar' };
  if ((roll?.advantage ?? 'none') !== effects.advantage) {
    return { error: 'Las condiciones del ataque han cambiado; vuelve a tirar' };
  }
  return { ok: true };
}

export function setupSockets(io) {
  // Entre el d20 y el daño solo queda abierto el último impacto de cada
  // atacante. El id del mensaje distingue dos golpes del mismo multiataque.
  // El servidor decide el crítico y consume el impacto antes de publicar daño.
  // Se guarda en la base: un reinicio entre el impacto y su daño no lo pierde
  // ni permite cobrarlo dos veces.
  const pendingDamage = new Map(listWork('impacto').map(({ id, campaignId, key, ...hit }) => [key, { ...hit, workId: id }]));
  function forgetHit(key) {
    const hit = pendingDamage.get(key);
    if (hit) closeWork(hit.workId);
    pendingDamage.delete(key);
  }
  function damageKey(campaignId, actor) {
    return `${Number(campaignId)}:${actor}`;
  }
  function damageTurn(campaignId) {
    const table = db.prepare('SELECT combat_active, combat_round, combat_turn_id FROM game_tables WHERE campaign_id = ?').get(campaignId);
    return `${table.combat_active}:${table.combat_round}:${table.combat_turn_id}`;
  }
  function resetDamage(campaignId) {
    for (const key of pendingDamage.keys()) {
      if (key.startsWith(`${Number(campaignId)}:`)) forgetHit(key);
    }
  }
  function rememberHit(campaignId, actor, userId, target, action, attackId, hit, crit) {
    const key = damageKey(campaignId, actor);
    forgetHit(key);
    if (!hit) return null;
    const impact = {
      userId, attackId, action, crit, part: target.part ?? null, kind: target.kind, targetId: Number(target.id),
      turn: damageTurn(campaignId),
    };
    pendingDamage.set(key, { ...impact, workId: openWork(campaignId, 'impacto', { key, ...impact }) });
    return attackId;
  }
  function consumeHit(campaignId, actor, userId, target, action, attackId) {
    const key = damageKey(campaignId, actor);
    const hit = pendingDamage.get(key);
    if (!hit || hit.userId !== userId || hit.attackId !== attackId || hit.action !== action ||
        hit.part !== (target.part ?? null) || hit.kind !== target.kind || hit.targetId !== Number(target.id) || hit.turn !== damageTurn(campaignId)) return null;
    forgetHit(key);
    return hit;
  }
  // Un enemigo oculto o en una sala sin descubrir ni reacciona ni provoca.
  function enemyInSight(tokenId) {
    return Boolean(db.prepare(`SELECT 1 FROM map_tokens t JOIN map_rooms r ON r.id = t.room_id
      WHERE t.id = ? AND t.hidden = 0 AND r.revealed = 1`).get(tokenId));
  }

  // Resolución única de una reacción, la pida un jugador, el DM o el director
  // automático. La oportunidad ya guarda la casilla y los ataques legales.
  function strikeOpportunity({ campaignId, opportunity, attacker, option, userId, isDm }) {
    const target = {
      kind: opportunity.target_kind,
      id:
        opportunity.target_kind === 'personaje'
          ? opportunity.target_character_id
          : opportunity.target_map_token_id,
    };
    const resolved = resolveCombatDamageTarget(campaignId, target);
    if (resolved.error) {
      dismissOpportunity(campaignId, opportunity.id);
      broadcastCombat(campaignId);
      return { error: resolved.error };
    }
    if (!resolved.combatant) {
      resolved.combatant =
        resolved.kind === 'personaje'
          ? db
              .prepare("SELECT * FROM combatants WHERE campaign_id = ? AND kind = 'pj' AND character_id = ?")
              .get(campaignId, resolved.character.id)
          : null;
    }
    resolved.ac =
      resolved.kind === 'personaje'
        ? resolved.character.ac ?? 10
        : resolved.combatant?.ac ?? 10;
    const mapId = getActiveMapId(campaignId);
    const attackerToken =
      attacker.kind === 'pj'
        ? db
            .prepare(
              `SELECT t.*, r.floor_id FROM map_character_tokens t
               JOIN map_rooms r ON r.id = t.room_id
               WHERE t.map_id = ? AND t.character_id = ?`
            )
            .get(mapId, attacker.character_id)
        : db
            .prepare(
              `SELECT t.*, r.floor_id FROM map_tokens t
               JOIN map_rooms r ON r.id = t.room_id WHERE t.id = ?`
            )
            .get(attacker.map_token_id);
    if (!attackerToken) {
      dismissOpportunity(campaignId, opportunity.id);
      broadcastCombat(campaignId);
      return { error: 'El atacante ya no está en el tablero' };
    }

    const triggerResolved = {
      ...resolved,
      attackerToken,
      distance: option.triggerDistance,
      longRange: false,
    };
    const effects = attackEffectsFor(attacker, triggerResolved, {
      melee: true,
    });
    if (effects.blocked) return { error: 'Las condiciones actuales impiden atacar' };
    const reaction = tryUseReaction(campaignId, attacker.id);
    if (!reaction.ok) {
      clearOpportunitiesForAttacker(attacker.id);
      broadcastCombat(campaignId);
      return reaction;
    }

    // A quien la mesa no ve, la reacción no lo delata.
    const secret = tokenIsSecret(attacker.map_token_id);
    const actorName = secret ? HIDDEN_ACTOR : attacker.name;
    const attackRoll = buildServerD20Roll({
      bonus: option.attackBonus,
      advantage: effects.advantage,
      label: secret ? 'Ataque de oportunidad' : `Ataque de oportunidad: ${option.name}`,
      actorName,
    });
    consumeHelpIfUsed(attacker, effects);
    if (attacker.kind === 'pj' && resolved.token?.kind === 'enemigo') feedRage(attacker.id);
    const naturalCrit = attackRoll.crit;
    const hit = naturalCrit || (!attackRoll.fumble && attackRoll.total >= resolved.ac);
    const critical = hit && (naturalCrit || effects.autoCrit);
    const sharedAttack = rollWithOutcome(
      critical && !naturalCrit ? { ...attackRoll, crit: true, forcedCrit: true } : attackRoll,
      attackOutcome({ hit, crit: critical, fumble: attackRoll.fumble, targetName: resolved.name, ac: resolved.ac, effects })
    );
    const attackMessage = insertMessage({
      campaignId,
      userId,
      type: 'roll',
      body: JSON.stringify(sharedAttack),
    });
    io.to(roomName(campaignId)).emit('chat:new', attackMessage);
    emitAttackVisual(campaignId, resolved, {
      hit, crit: critical, attacker: attacker.character_id ? { character: { id: attacker.character_id } } : { token: { id: attacker.map_token_id } },
    });

    let damage = null;
    if (hit && option.damage.length) {
      const built = buildServerDamageRoll({
        components: option.damage,
        crit: critical,
        label: secret ? 'Daño' : `Daño de ${option.name}`,
        actorName,
      });
      built.components = built.components.map((component) => ({
        ...component,
        magical: Boolean(option.magical),
        silvered: Boolean(option.silvered),
        adamantine: Boolean(option.adamantine),
      }));
      const damageMessage = insertMessage({
        campaignId,
        userId,
        type: 'roll',
        body: JSON.stringify(built.roll),
      });
      io.to(roomName(campaignId)).emit('chat:new', damageMessage);
      const applied = applyCombatDamage(campaignId, resolved, built, {
        source: 'attack',
        critical,
      });
      damage = damageDetailForViewer(applied.detail, {
        enemy: resolved.kind === 'marcador',
        isDm,
      });
      const damageNote = insertMessage({
        campaignId,
        userId,
        type: 'system',
        body: applied.body,
        detail: applied.log,
      });
      io.to(roomName(campaignId)).emit('chat:new', damageNote);
      if (mapId) touchMap(mapId);
      notifyCampaignMap(campaignId);
    }

    const resultNote = insertMessage({
      campaignId,
      userId,
      type: 'system',
      body: hit
        ? `${actorName} aprovecha su reacción contra ${resolved.name}: impacta${critical ? ' (crítico)' : ''}.`
        : `${actorName} aprovecha su reacción contra ${resolved.name}: falla.`,
    });
    io.to(roomName(campaignId)).emit('chat:new', resultNote);
    clearOpportunitiesForAttacker(attacker.id);
    broadcastCombat(campaignId);
    return { ok: true, hit, crit: critical, ac: resolved.ac, damage };
  }

  // Sin DM, el director decide las reacciones enemigas. El jugador ya ha visto
  // el aviso de riesgo antes de mover. Elige el ataque de más daño. Con DM la
  // ventana le llega a él, aunque la IA lleve los turnos.
  bindEnemyReactor((campaignId, opportunityIds) => {
    const table = db.prepare('SELECT enemy_ai_enabled FROM game_tables WHERE campaign_id = ?').get(campaignId);
    if (!table?.enemy_ai_enabled || !isSoloCampaign(campaignId)) return;
    for (const id of opportunityIds) {
      const opportunity = getOpportunity(campaignId, id);
      const attacker = opportunity &&
        db.prepare('SELECT * FROM combatants WHERE id = ?').get(opportunity.attacker_combatant_id);
      if (!attacker || !enemyInSight(attacker.map_token_id)) continue;
      const target = db.prepare('SELECT hp_current FROM characters WHERE id = ?').get(opportunity.target_character_id);
      if (!(target?.hp_current > 0)) break;
      const best = normalizeEnemyAttacks(primordial(attacker) ?? monsterData(attacker.monster_index), jsonValue(attacker.overrides, {}))
        .sort((a, b) => b.expectedDamage - a.expectedDamage)
        .map((attack) => opportunity.attacks.find((option) => option.name === attack.name))
        .find(Boolean);
      if (best) strikeOpportunity({ campaignId, opportunity, attacker, option: best, userId: null, isDm: false });
    }
  });

  // Una sola jugada pendiente por campaña aunque haya varios sockets unidos.
  // El temporizador corto deja que la interfaz pinte el turno y permite al DM
  // pausarlo o adelantarlo antes de que la IA actúe.
  const enemyAiTimers = new Map();
  const enemyAiRunning = new Set();
  // El turno automático se resuelve por tiempos (ver services/turnPacing.js), así
  // que deja de ser instantáneo: entre moverse y atacar hay esperas reales. Si
  // durante una de ellas el DM pausa la IA, termina el combate o adelanta el
  // turno, la secuencia en vuelo tiene que abortar sin aplicar lo que quedaba.
  // Cada campaña lleva un contador: la secuencia captura el suyo al empezar y
  // se detiene en cuanto no coincide.
  const enemyAiEpochs = new Map();

  bindConditionExpirationNotifier((campaignId, expirations) => {
    emitConditionExpirations(campaignId, expirations);
  });
  bindTurnStartEffectsNotifier((campaignId, combatantId, round) => {
    if (tickFlight(combatantId)) broadcastCombat(campaignId);
    const result = resolveHazardTurnStart(campaignId, combatantId, round);
    if (result.changed) broadcastCombat(campaignId);
    if (result.changed || result.expired) notifyCampaignMap(campaignId);
    // El gran aliento preparado se descarga antes de que el dragón actúe.
    const row = db.prepare('SELECT * FROM combatants WHERE id = ?').get(combatantId);
    const breath = startBreathTurn(row);
    if (!breath) return;
    const hidden = !enemyInSight(row.map_token_id);
    trackEffect(campaignId, async () => {
      if (breath.cells) await releaseBreath(campaignId, row, breath.cells);
      if (breath.recharged) postSystemMessage(campaignId, `${row.name} vuelve a tener listo su gran aliento (recarga: ${breath.roll}).`, { hidden });
    });
  });

  // El director espera aquí a que se resuelvan las salvaciones.
  const effectsInFlight = new Map();

  // Salvaciones de todo un grupo contra el mismo efecto. Cada PJ tira la suya;
  // el resto las tira el servidor. Las de FUE y DES fallan solas sin poder moverse.
  function groupSaves(campaignId, targets, { ability, dc, name, source, magical = false, hidden: hiddenSource = false }) {
    return Promise.all(targets.map(async (target) => {
      const isPj = target.kind === 'personaje';
      const combatant = target.combatant ?? (isPj
        ? db.prepare("SELECT * FROM combatants WHERE campaign_id = ? AND kind = 'pj' AND character_id = ?").get(campaignId, target.character.id)
        : null);
      const helpless = ['str', 'dex'].includes(ability) && ((isPj && target.character.hp_current <= 0) || parseConditions(combatant?.conditions)
        .some((condition) => ['paralizado', 'aturdido', 'inconsciente', 'petrificado'].includes(condition)));
      const hidden = !isPj && !enemyInSight(target.token.id);
      const label = `Salvación de ${SAVE_LABELS[ability]} contra ${name}`;
      const outcome = { target, hidden, saved: false };
      const build = () => buildServerD20Roll({
        bonus: savingThrowBonus({ ...target, combatant }, ability),
        advantage: savingThrowAdvantage(target, combatant, ability, { magical }),
        label, actorName: target.name,
      });
      const publish = (roll) => {
        outcome.saved = !helpless && roll.total >= dc;
        postRollMessage(campaignId, rollWithOutcome({ ...roll, kind: 'save', crit: false, fumble: false },
          saveOutcome({ saved: outcome.saved, dc, targetName: target.name })),
        { hidden, userId: isPj ? target.character.user_id : null });
        return outcome.saved;
      };
      if (isPj && !helpless) {
        await requestCharacterRoll({ campaignId, character: target.character, tipo: 'salvacion', etiqueta: label,
          caracteristica: ability, origen: `${name} de ${source}`, build, publish, recuperar: () => ({ tipo: 'efecto', name, source, hidden: hiddenSource }) });
      } else publish(build());
      return outcome;
    }));
  }

  // Al acabar su turno, el afectado repite la salvación del conjuro.
  function repeatSpellSaves(campaignId, combatantId) {
    const read = () => db.prepare('SELECT * FROM combatants WHERE id = ?').get(combatantId);
    for (const timer of normalizeConditionTimers(read()?.condition_timers).filter((entry) => entry.spell?.save)) {
      trackEffect(campaignId, async () => {
        const row = read();
        const target = row && resolveCombatDamageTarget(campaignId,
          row.character_id ? { kind: 'personaje', id: row.character_id } : { kind: 'marcador', id: row.map_token_id });
        if (!target || target.error) return;
        const [outcome] = await groupSaves(campaignId, [target], { ...timer.spell.save, name: timer.spell.name, source: 'un conjuro', magical: true });
        const after = read();
        const active = normalizeConditionTimers(after?.condition_timers)
          .find((entry) => entry.condition === timer.condition && entry.spell?.name === timer.spell.name);
        if (outcome.saved && active) emitConditionExpirations(campaignId, [endSpellCondition(after, active)]);
      });
    }
  }

  // Un solo daño para todos, la mitad para quien salva. `after` añade el
  // empujón o el derribo de quien ha fallado.
  function hurtGroup(campaignId, outcomes, { dice, type, name, source, hidden }, after = null) {
    if (!outcomes.length) return;
    const damage = buildServerDamageRoll({
      components: [{ dice, type, magical: false }], label: `Daño de ${name}`, actorName: source,
    });
    postRollMessage(campaignId, damage.roll, { hidden });
    for (const { target, saved, hidden: secret } of outcomes) {
      const reference = target.kind === 'personaje'
        ? { kind: 'personaje', id: target.character.id } : { kind: 'marcador', id: target.token.id };
      // Los PG han podido cambiar durante la salvación.
      const fresh = resolveCombatDamageTarget(campaignId, reference);
      if (fresh.error) continue;
      const components = saved ? halfDamage(damage.components) : damage.components.map((component) => ({ ...component }));
      const applied = applyCombatDamage(campaignId, fresh, { ...damage, components }, { save: saved ? 'half' : null });
      postSystemMessage(campaignId, applied.body, { hidden: secret, detail: applied.log });
      const defeated = target.kind === 'marcador' && applied.detail.defeated;
      if (after && !saved && !defeated) after(resolveCombatDamageTarget(campaignId, reference), target, secret);
    }
  }

  function knockProne(campaignId, target) {
    const row = target.kind === 'personaje'
      ? db.prepare("SELECT * FROM combatants WHERE campaign_id = ? AND kind = 'pj' AND character_id = ?").get(campaignId, target.character.id)
      : target.combatant;
    if (row && !parseConditions(row.conditions).includes('derribado')) toggleCondition(campaignId, row.id, 'derribado');
  }

  // Suelo pisable de una planta. Un PJ no puede acabar en una sala sin revelar.
  function floorGround(mapId, token, isPj) {
    const map = db.prepare('SELECT * FROM maps WHERE id = ?').get(mapId);
    const rooms = db.prepare('SELECT * FROM map_rooms WHERE floor_id = ?').all(token.floor_id)
      .filter((room) => !isPj || room.revealed || room.id === token.room_id);
    const doors = db.prepare('SELECT * FROM map_doors WHERE map_id = ?').all(mapId);
    return { rooms, walkable: buildWalkableGrid(rooms, map.fluid_effects), walls: buildWallSet(rooms, doors) };
  }

  // Desplazamiento forzado: no gasta movimiento ni provoca ataques de
  // oportunidad, pero sí sufre los fluidos y peligros por los que pasa.
  function relocate(campaignId, mapId, { kind, id, token }, rooms, path) {
    const cell = path.at(-1);
    const room = rooms.find((candidate) => buildWalkableGrid([candidate]).has(`${cell.x},${cell.y}`));
    if (!room) return;
    db.prepare(`UPDATE ${kind === 'marcador' ? 'map_tokens' : 'map_character_tokens'} SET x = ?, y = ?, room_id = ? WHERE id = ?`)
      .run(cell.x, cell.y, room.id, token.id);
    const positions = path.map(({ x, y }) => ({ floorId: token.floor_id, x, y }));
    resolveFluidMovement({ campaignId, mapId, targetKind: kind, targetId: id, positions });
    resolveHazardMovement({ campaignId, mapId, targetKind: kind, targetId: id, positions });
  }

  function shove(campaignId, mapId, target, from, squares, hidden) {
    const isPj = target.kind === 'personaje';
    const id = isPj ? target.character.id : target.token.id;
    const { rooms, walkable, walls } = floorGround(mapId, target.token, isPj);
    const occupied = occupiedAt(floorBodies(campaignId, mapId, target.token.floor_id), target.token.altitude,
      (body) => body.kind === target.kind && body.id === id);
    const { path, blocked } = pushPath({ walkable, walls, occupied }, from, target.token, squares);
    if (path.length) relocate(campaignId, mapId, { kind: target.kind, id, token: target.token }, rooms, path);
    if (path.length) postSystemMessage(campaignId, `${target.name} sale despedido ${path.length * 5} pies.`, { hidden });
    if (!blocked) return;
    const crash = buildServerDamageRoll({
      components: [{ dice: `${blocked}d6`, type: 'bludgeoning', magical: false }], label: 'Daño del choque', actorName: target.name,
    });
    postRollMessage(campaignId, crash.roll, { hidden });
    const fresh = resolveCombatDamageTarget(campaignId, { kind: target.kind, id });
    if (!fresh.error) postSystemMessage(campaignId, `Choca. ${applyCombatDamage(campaignId, fresh, crash).body}`, { hidden });
  }

  // Lo que se resuelve por tiempos porque espera salvaciones. El director
  // aguarda a que termine antes de actuar.
  function trackEffect(campaignId, work) {
    const key = Number(campaignId);
    const previous = effectsInFlight.get(key) ?? Promise.resolve();
    const run = previous.then(work)
      .catch((error) => console.error('[dragón] no se pudo resolver el efecto', error))
      .then(() => {
        if (effectsInFlight.get(key) === run) effectsInFlight.delete(key);
        const mapId = getActiveMapId(key);
        if (mapId) touchMap(mapId);
        notifyCampaignMap(key);
        broadcastCombat(key);
      });
    effectsInFlight.set(key, run);
  }

  function markerOnBoard(campaignId, tokenId) {
    const mapId = getActiveMapId(campaignId);
    const token = mapId && db.prepare(`SELECT t.*, r.floor_id FROM map_tokens t JOIN map_rooms r ON r.id = t.room_id
      JOIN map_floors f ON f.id = r.floor_id WHERE t.id = ? AND f.map_id = ?`).get(tokenId, mapId);
    return token ? { mapId, token } : null;
  }

  function dragonScene(campaignId, combatantId) {
    const row = db.prepare('SELECT * FROM combatants WHERE id = ? AND campaign_id = ?').get(combatantId, campaignId);
    const body = primordial(row);
    const board = bodyPose(body) && markerOnBoard(campaignId, row.map_token_id);
    if (!board) return null;
    const creatures = floorBodies(campaignId, board.mapId, board.token.floor_id)
      .filter((other) => !(other.kind === 'marcador' && other.id === board.token.id) && (other.kind === 'personaje' || other.hp > 0))
      .map((other) => ({ ...other, foe: other.kind === 'personaje' && other.hp > 0 }));
    return { ...board, row, body, creatures };
  }

  /** Maniobra explícita. `pay` cobra la acción o los puntos legendarios. */
  function performManeuver(campaignId, combatantId, id, pay) {
    const scene = dragonScene(campaignId, combatantId);
    if (!scene || !(scene.row.hp_current > 0)) return { error: 'Este enemigo no puede maniobrar' };
    if (!combatIsActive(campaignId)) return { error: 'Las maniobras requieren combate por turnos' };
    const { token, body, row, mapId } = scene;
    const spec = maneuvers[id];
    const { blocked } = maneuverOptions(body, token.altitude).find((option) => option.id === id);
    if (blocked) return { error: `${spec.name}: ${blocked.toLowerCase()}` };
    const hits = maneuverTargets(token, body, id, scene.creatures);
    if (!hits.length) return { error: `${spec.name} no alcanza a nadie` };
    const paid = pay();
    if (!paid.ok) return paid;
    const hidden = !enemyInSight(token.id);
    postSystemMessage(campaignId, `${row.name} usa ${spec.name}. ${spec.desc}.`, { hidden });
    if (!hidden) notifyCombatVisual(campaignId, { type: 'legendary', mapTokenId: token.id, text: spec.name, strong: true });
    // Primero los más alejados, para que no bloqueen a quien viene detrás.
    const targets = hits.sort((a, b) => gridDistance(token, b.creature) - gridDistance(token, a.creature))
      .map(({ creature, from }) => ({
        ...resolveCombatDamageTarget(campaignId, { kind: creature.kind, id: creature.id }),
        from: from.x === creature.x && from.y === creature.y ? token : from,
      })).filter((target) => !target.error);
    trackEffect(campaignId, async () => {
      const outcomes = await groupSaves(campaignId, targets, { ability: spec.ability, dc: maneuverDc, name: spec.name, source: row.name, hidden });
      if (!combatIsActive(campaignId)) return;
      hurtGroup(campaignId, outcomes, { dice: spec.dice, type: spec.type, name: spec.name, source: row.name, hidden }, (fresh, target, secret) => {
        if (spec.push) shove(campaignId, mapId, fresh, target.from, spec.push, secret);
        if (spec.prone) knockProne(campaignId, fresh);
      });
    });
    broadcastCombat(campaignId);
    return { ok: true, name: spec.name };
  }

  // Cuánto se inclina el director por maniobrar. Cambia con la fase.
  const maneuverBias = (body) => ({ 1: 0.8, 2: 1.3, 3: 1 })[body.phase] * (body.personality === 'territorial' ? 1.3 : 1);

  // Al acabar el turno de otro, el director gasta sus acciones legendarias.
  function legendaryByAi(campaignId, endedId) {
    const table = db.prepare('SELECT * FROM game_tables WHERE campaign_id = ?').get(campaignId);
    if (!table?.combat_active || !table.enemy_ai_enabled || effectsInFlight.has(Number(campaignId))) return;
    for (const row of db.prepare(`SELECT * FROM combatants WHERE campaign_id = ? AND primordial_parts IS NOT NULL
        AND hp_current > 0 AND legendary_points > 0`).all(campaignId)) {
      if (row.id === endedId || row.id === table.combat_turn_id) continue;
      const scene = dragonScene(campaignId, row.id);
      const id = scene && chooseManeuver(scene.token, scene.body, scene.creatures,
        { legendary: row.legendary_points, bias: maneuverBias(scene.body) });
      if (id) performManeuver(campaignId, row.id, id, () => useBossAction(campaignId, row.id, 'legendary', id));
    }
  }

  // --- Vuelo --------------------------------------------------------------

  /** Sube o baja una ficha gastando movimiento de vuelo. */
  function shiftAltitude(campaignId, entry, altitude, { free = false } = {}) {
    const { kind, id, token, combatant, hp } = entry;
    if (!Number.isInteger(altitude) || altitude < 0 || altitude > maxAltitude) return { error: `La altura va de 0 a ${maxAltitude * 5} pies` };
    if (altitude === token.altitude) return { ok: true, altitude, provoked: [] };
    if (!flySpeedOf(combatant)) return { error: `${combatant?.name ?? token.name ?? 'Esta criatura'} no puede volar` };
    if (!staysAloft(combatant, hp)) return { error: 'En su estado actual no puede volar' };
    const mapId = getActiveMapId(campaignId);
    const map = db.prepare('SELECT * FROM maps WHERE id = ?').get(mapId);
    if (!roomAtAltitude(campaignId, map, entry, altitude)) {
      return { error: altitude ? 'Esa altura está ocupada' : 'No hay sitio libre para aterrizar' };
    }
    if (!free) {
      const cost = Math.abs(altitude - token.altitude);
      const spend = kind === 'marcador'
        ? trySpendEnemyMovement(campaignId, id, cost, { flying: true })
        : trySpendMovement(campaignId, id, cost, { flying: true });
      if (!spend.ok) return spend;
    }
    storeAltitude(kind, token, altitude);
    const positions = [{ floorId: token.floor_id, x: token.x, y: token.y }];
    if (!altitude) resolveFluidMovement({ campaignId, mapId, targetKind: kind, targetId: id, positions });
    const visible = kind === 'personaje' || enemyInSight(id);
    postSystemMessage(campaignId, altitude
      ? `${combatant.name} ${altitude > token.altitude ? 'asciende' : 'desciende'} a ${altitude * 5} pies.`
      : `${combatant.name} aterriza.`, { hidden: !visible });
    const provoked = free || !visible ? [] : queueOpportunityAttacks({
      campaignId, moverKind: kind,
      ...(kind === 'marcador' ? { moverMapTokenId: id } : { moverCharacterId: id }),
      moverName: combatant.name,
      moverCombatant: db.prepare('SELECT * FROM combatants WHERE id = ?').get(combatant.id),
      floorId: token.floor_id,
      path: [{ x: token.x, y: token.y, altitude: token.altitude }, { x: token.x, y: token.y, altitude }],
    });
    touchMap(mapId);
    notifyCampaignMap(campaignId);
    broadcastCombat(campaignId);
    return { ok: true, altitude, provoked };
  }

  // Cualquier cambio de combate pasa por aquí: quien ya no puede sostenerse
  // en el aire cae en ese momento, venga la causa de donde venga.
  const settling = new Set();
  function settleFlight(campaignId) {
    const key = Number(campaignId);
    if (settling.has(key)) return;
    settling.add(key);
    try {
      dropUnsustainedFlight(key);
      emitConditionExpirations(key, dropUnsustainedConditions(key));
      for (const entry of airborneTokens(key)) {
        if (!entry.combatant) storeAltitude(entry.kind, entry.token, 0);
        else if (staysAloft(entry.combatant, entry.hp)) continue;
        else if (bodyPose(primordial(entry.combatant))) crashDragon(key, entry);
        else dropFromAir(key, entry);
        touchMap(getActiveMapId(key));
        notifyCampaignMap(key);
      }
    } finally {
      settling.delete(key);
    }
  }

  function fallDamage(campaignId, { kind, id, token, combatant, hp }, hidden) {
    const feet = Math.floor(token.altitude * 5 / 10) * 10;
    // Un enemigo ya derrotado no vuelve a morir ni a soltar botín.
    if (!fallDiceForFeet(feet) || (kind === 'marcador' && !(hp > 0))) {
      return postSystemMessage(campaignId, `${combatant.name} cae al suelo.`, { hidden });
    }
    const roll = buildFallDamageRoll({ feet, targetName: combatant.name });
    postRollMessage(campaignId, roll, { hidden });
    const resolved = resolveCombatDamageTarget(campaignId, { kind, id });
    if (resolved.error) return undefined;
    const incoming = sanitizeDamageComponents([{ amount: roll.total, type: 'bludgeoning', magical: false }], roll.total, { forcedTypes: ['bludgeoning'] });
    const { body, log } = applyCombatDamage(campaignId, resolved, incoming, { source: 'fall' });
    return postSystemMessage(campaignId, `${combatant.name} cae ${feet} pies. ${body}`, { hidden, detail: log });
  }

  function dropFromAir(campaignId, entry) {
    const { kind, id, token } = entry;
    const mapId = getActiveMapId(campaignId);
    storeAltitude(kind, token, 0);
    const { rooms, walkable } = floorGround(mapId, token, kind === 'personaje');
    const occupied = occupiedAt(floorBodies(campaignId, mapId, token.floor_id), 0, (body) => body.kind === kind && body.id === id);
    const spot = occupied.has(`${token.x},${token.y}`) ? nearestFree({ walkable, occupied }, token) : token;
    if (spot) relocate(campaignId, mapId, entry, rooms, [spot]);
    fallDamage(campaignId, entry, kind === 'marcador' && !enemyInSight(id));
    const fresh = resolveCombatDamageTarget(campaignId, { kind, id });
    if (token.altitude >= 2 && !fresh.error) knockProne(campaignId, fresh);
  }

  // Con un ala útil, a 20 pies o menos y con la huella libre, planea hasta el
  // suelo. Si no, se estrella: sufre la caída, queda expuesto y aplasta a
  // cualquiera que esté debajo, sea del bando que sea.
  function crashDragon(campaignId, entry) {
    const { token, combatant, id, hp } = entry;
    const mapId = getActiveMapId(campaignId);
    const map = db.prepare('SELECT * FROM maps WHERE id = ?').get(mapId);
    const { wounds } = primordial(combatant);
    const hidden = !enemyInSight(id);
    const glides = hp > 0 && (wounds.leftWing !== 0 || wounds.rightWing !== 0) && token.altitude <= 4 &&
      roomAtAltitude(campaignId, map, entry, 0);
    storeAltitude('marcador', token, 0);
    if (glides) return postSystemMessage(campaignId, `${combatant.name} pierde el vuelo y aterriza a duras penas.`, { hidden });

    const solid = new Set(bodyPose(primordial(combatant)).all.filter((cell) => cell.solid).map((cell) => `${token.x + cell.x},${token.y + cell.y}`));
    const bodies = floorBodies(campaignId, mapId, token.floor_id).filter((body) => !(body.kind === 'marcador' && body.id === id));
    const crushed = bodies.filter((body) => body.altitude <= bodyHeight && solid.has(`${body.x},${body.y}`) && (body.kind === 'personaje' || body.hp > 0));
    const occupied = new Set([...solid, ...occupiedAt(bodies, 0)]);
    const targets = [];
    for (const body of crushed) {
      const target = resolveCombatDamageTarget(campaignId, { kind: body.kind, id: body.id });
      if (target.error) continue;
      const { rooms, walkable } = floorGround(mapId, target.token, body.kind === 'personaje');
      const spot = nearestFree({ walkable, occupied }, target.token);
      if (spot) {
        occupied.add(`${spot.x},${spot.y}`);
        relocate(campaignId, mapId, { kind: body.kind, id: body.id, token: target.token }, rooms, [spot]);
      }
      targets.push(target);
    }
    const prepared = primordial(combatant).breath?.cells;
    dropBreath(combatant.id);
    if (prepared && hp > 0) {
      postSystemMessage(campaignId, 'La caída interrumpe su gran aliento.', { hidden });
      announceInterruption(campaignId, id, 'El dragón se ha estrellado');
    }
    fallDamage(campaignId, entry, hidden);
    const after = db.prepare('SELECT hp_current FROM combatants WHERE id = ?').get(combatant.id);
    if (after?.hp_current > 0) {
      const turn = db.prepare('SELECT combat_turn_id FROM game_tables WHERE campaign_id = ?').get(campaignId)?.combat_turn_id;
      markFallen(combatant.id, turn === combatant.id);
      postSystemMessage(campaignId, `${combatant.name} queda expuesto hasta el final de su próximo turno.`, { hidden });
    }
    if (!hidden) notifyCombatVisual(campaignId, { type: 'legendary', mapTokenId: id, text: 'Se estrella', strong: true });
    if (!targets.length) return undefined;
    return trackEffect(campaignId, async () => {
      const outcomes = await groupSaves(campaignId, targets, { ability: 'dex', dc: maneuverDc, name: 'Caída del dragón', source: combatant.name, hidden });
      hurtGroup(campaignId, outcomes, { dice: '4d6', type: 'bludgeoning', name: 'Caída del dragón', source: combatant.name, hidden },
        (fresh) => knockProne(campaignId, fresh));
    });
  }

  function prepareBreath(campaignId, combatantId) {
    const row = db.prepare('SELECT * FROM combatants WHERE id = ? AND campaign_id = ?').get(combatantId, campaignId);
    const dragon = primordial(row);
    if (!dragon?.breath || !(row.hp_current > 0)) return { error: 'Este enemigo no tiene gran aliento' };
    if (!combatIsActive(campaignId)) return { error: 'El gran aliento requiere combate por turnos' };
    if (dragon.wounds.head === 0) return { error: 'Con la cabeza inutilizada no puede usar el gran aliento' };
    if (!dragon.breath.ready) return { error: 'El gran aliento se está recargando' };
    const token = db.prepare(`SELECT t.*, r.floor_id FROM map_tokens t JOIN map_rooms r ON r.id = t.room_id
      JOIN map_floors f ON f.id = r.floor_id WHERE t.id = ? AND f.map_id = ?`).get(row.map_token_id, getActiveMapId(campaignId));
    if (!token) return { error: 'El dragón no está en el tablero' };
    const cells = breathCells(token, dragon,
      db.prepare('SELECT * FROM map_rooms WHERE floor_id = ?').all(token.floor_id),
      db.prepare('SELECT * FROM map_doors WHERE map_id = ?').all(getActiveMapId(campaignId)));
    if (!cells.length) return { error: 'No hay espacio delante de la cabeza' };
    const spend = trySpendActionForCombatant(campaignId, row.id);
    if (!spend.ok) return spend;
    storePreparedBreath(row.id, cells);
    postSystemMessage(campaignId,
      `${row.name} prepara su gran aliento. Arrasará la zona marcada al empezar su próximo turno, salvo que su cabeza quede inutilizada antes.`,
      { hidden: !enemyInSight(token.id) });
    broadcastCombat(campaignId);
    return { ok: true };
  }

  // Afecta a todo el que siga en la zona anunciada, sea del bando que sea.
  async function releaseBreath(campaignId, row, cells) {
    const mapId = getActiveMapId(campaignId);
    const token = db.prepare(`SELECT t.*, r.floor_id FROM map_tokens t JOIN map_rooms r ON r.id = t.room_id
      JOIN map_floors f ON f.id = r.floor_id WHERE t.id = ? AND f.map_id = ?`).get(row.map_token_id, mapId);
    if (!token) return;
    const inSight = enemyInSight(token.id);
    const targets = spellAreaTargets(campaignId, token, cells, { isDm: true, height: token.altitude, size: greatBreath.squares }).filter((target) =>
      target.kind === 'personaje' || (target.token.id !== token.id && !(target.combatant?.hp_current <= 0)));
    postSystemMessage(campaignId, `${row.name} descarga su gran aliento${targets.length ? '' : ' sin alcanzar a nadie'}.`, { hidden: !inSight });

    const outcomes = await groupSaves(campaignId, targets, {
      ability: greatBreath.ability, dc: greatBreath.dc, name: greatBreath.name, source: row.name, hidden: !inSight,
    });
    // Mientras se tiraba, el DM ha podido cerrar el encuentro.
    if (!combatIsActive(campaignId)) return;

    if (inSight) {
      const dragon = primordial(row);
      const { dx, dy, ...origin } = snoutOf(token, dragon);
      io.to(roomName(campaignId)).emit('combate:efecto', {
        casterId: null, floorId: token.floor_id, origin,
        aim: { x: origin.x + dx * greatBreath.squares, y: origin.y + dy * greatBreath.squares },
        cells: revealedCells(db.prepare('SELECT * FROM map_rooms WHERE floor_id = ?').all(token.floor_id), cells).slice(0, 400),
        element: greatBreath.type, projectile: false, areaType: 'cone', impact: null, spellName: greatBreath.name,
      });
    }
    hurtGroup(campaignId, outcomes, { dice: greatBreath.dice, type: greatBreath.type, name: greatBreath.name, source: row.name, hidden: !inSight });
    touchMap(mapId);
    notifyCampaignMap(campaignId);
  }
  // Autenticación por la misma cookie de sesión que la API
  io.use((socket, next) => {
    try {
      const cookies = parseCookie(socket.handshake.headers.cookie ?? '');
      const payload = jwt.verify(cookies[COOKIE_NAME] ?? '', JWT_SECRET);
      const user = db.prepare('SELECT id, display_name FROM users WHERE id = ?').get(payload.sub);
      if (!user) return next(new Error('Sesión no válida'));
      socket.data.user = { id: user.id, name: user.display_name };
      next();
    } catch {
      next(new Error('Sesión no válida'));
    }
  });

  function onlineMembers(campaignId) {
    const room = io.sockets.adapter.rooms.get(roomName(campaignId));
    const seen = new Map();
    for (const sid of room ?? []) {
      const s = io.sockets.sockets.get(sid);
      if (s) seen.set(s.data.user.id, s.data.user);
    }
    return [...seen.values()];
  }

  // Si el DM expulsa a alguien, abandonar la sala es parte de la operación
  // de seguridad: eliminar la membresía en SQLite impediría nuevas acciones,
  // pero el socket ya unido todavía podría recibir broadcasts.
  bindCampaignMemberEvicter((campaignId, userId) => {
    const room = roomName(campaignId);
    for (const sid of io.sockets.adapter.rooms.get(room) ?? []) {
      const memberSocket = io.sockets.sockets.get(sid);
      if (memberSocket?.data.user.id !== userId) continue;
      memberSocket.leave(room);
      memberSocket.data.campaigns?.delete(campaignId);
      memberSocket.emit('campaign:removed', { campaignId });
    }
    io.to(room).emit('room:members', onlineMembers(campaignId));
  });

  // Emite un mensaje a la sala; los ocultos solo llegan al DM y a su autor
  // Quién puede ver un mensaje oculto: su autor, el DM y, si es un susurro,
  // su destinatario. Mismo criterio para el mensaje y para sus reacciones.
  function hiddenAudience(message, { senderId, dmUserId }) {
    return new Set([senderId, dmUserId, message.recipient?.id].filter((id) => id != null).map(Number));
  }

  function emitToAudience(campaignId, message, event, payload, { senderId, dmUserId }) {
    if (!message.hidden) {
      io.to(roomName(campaignId)).emit(event, payload);
      return;
    }
    const audience = hiddenAudience(message, { senderId, dmUserId });
    const room = io.sockets.adapter.rooms.get(roomName(campaignId));
    for (const sid of room ?? []) {
      const s = io.sockets.sockets.get(sid);
      if (s && audience.has(Number(s.data.user.id))) s.emit(event, payload);
    }
  }

  function broadcastMessage(campaignId, message, { senderId, dmUserId }) {
    emitToAudience(campaignId, message, 'chat:new', message, { senderId, dmUserId });
  }

  // Emite el estado de combate a cada socket de la sala con la vista que le
  // corresponde según su rol (el DM ve HP/CA exactos de los enemigos)
  function presentBossesLater(campaignId) {
    setImmediate(() => {
      try {
        presentBosses(campaignId);
      } catch (error) {
        console.error('[jefes] no se pudo comprobar la presentación:', error);
      }
    });
  }

  function broadcastCombat(campaignId) {
    settleFlight(campaignId);
    // Un jefe que acaba de entrar en el tracker a la vista se presenta (Fase 4d)
    presentBossesLater(campaignId);
    const room = io.sockets.adapter.rooms.get(roomName(campaignId));
    for (const sid of room ?? []) {
      const s = io.sockets.sockets.get(sid);
      if (!s) continue;
      const membership = getMembership(campaignId, s.data.user.id);
      if (!membership) continue;
      s.emit(
        'combat:state',
        combatStateFor(campaignId, { isDm: membership.role === 'dm', userId: s.data.user.id })
      );
    }
  }

  function emitConditionExpirations(campaignId, expirations = []) {
    for (const expiration of expirations) {
      io.to(roomName(campaignId)).emit('combat:condition-expired', expiration);
    }
  }
  // Las rutas HTTP del mapa también meten enemigos en el tracker al
  // revelarse una sala
  bindCombatBroadcaster(broadcastCombat);

  // Los eventos con disparador (Fase 19) publican mensajes de sistema desde
  // los servicios: firmados por el DM de la campaña y, si el evento es
  // oculto, filtrados igual que una tirada oculta (solo DM/autor los reciben)
  bindChatPoster((campaignId, { body, hidden, userId, detail }) => {
    const campaign = db
      .prepare('SELECT dm_user_id, solo_mode FROM campaigns WHERE id = ?')
      .get(campaignId);
    const dmUserId = campaign?.dm_user_id;
    if (!dmUserId) return;
    // En modo sin DM no existe un receptor legítimo para una nota secreta
    // del director. Las consecuencias privadas con autor sí llegan a ese PJ.
    if (campaign.solo_mode && hidden && userId == null) return;
    const senderId = userId ?? dmUserId;
    const message = insertMessage({ campaignId, userId: senderId, type: 'system', body, hidden, detail });
    broadcastMessage(campaignId, message, { senderId, dmUserId });
  });

  // --- Tiradas pendientes (Fase 4c) -------------------------------------
  // El aviso de una tirada pendiente solo llega a quien tiene que tirar y al
  // DM (que ve el panel de pendientes); el resultado, en cambio, se publica
  // como una tirada más y lo ve toda la mesa.
  function campaignDmId(campaignId) {
    return db.prepare('SELECT dm_user_id FROM campaigns WHERE id = ?').get(campaignId)?.dm_user_id ?? null;
  }

  function emitToUsers(campaignId, userIds, event, payload) {
    const wanted = new Set(userIds.filter((id) => id != null).map(Number));
    for (const sid of io.sockets.adapter.rooms.get(roomName(campaignId)) ?? []) {
      const memberSocket = io.sockets.sockets.get(sid);
      if (memberSocket && wanted.has(Number(memberSocket.data.user.id))) memberSocket.emit(event, payload);
    }
  }

  bindRollPoster((campaignId, { roll, hidden, userId }) => {
    const dmUserId = campaignDmId(campaignId);
    const message = insertMessage({ campaignId, userId: userId ?? null, type: 'roll', body: JSON.stringify(roll), hidden });
    if (hidden) broadcastMessage(campaignId, message, { senderId: userId ?? dmUserId, dmUserId });
    else io.to(roomName(campaignId)).emit('chat:new', message);
  });

  pendingRolls.configurar({
    guardar: ({ campaignId, nombre, etiqueta, tipo }, recuperar) => openWork(campaignId, 'tirada', { nombre, etiqueta, tirada: tipo, recuperar }),
    borrar: closeWork,
    creada: (pending) =>
      emitToUsers(pending.campaignId, [pending.ownerUserId, campaignDmId(pending.campaignId)], 'tirada:pendiente', pending),
    // El jugador sabe que su tirada salió; el DM además ve el total y si superó
    // la CD (aunque esté oculta): es su panel de pendientes.
    resuelta: (pending, { motivo, total, exito }) => {
      const dmUserId = campaignDmId(pending.campaignId);
      emitToUsers(pending.campaignId, [dmUserId], 'tirada:resuelta', { ...pending, motivo, total, exito });
      if (pending.ownerUserId !== dmUserId) {
        emitToUsers(pending.campaignId, [pending.ownerUserId], 'tirada:resuelta', { id: pending.id, motivo });
      }
    },
    // No se espera a quien prefiere tirar solo ni a quien no está en la mesa:
    // esperar ocho segundos a un jugador desconectado solo frena a los demás.
    debeTirarSola: (pending) => {
      const owner = db.prepare('SELECT auto_rolls FROM users WHERE id = ?').get(pending.ownerUserId);
      // Una opcional gasta un recurso: se pregunta aunque prefiera tirar solo.
      if (owner?.auto_rolls && !pending.opcional) return true;
      return !onlineMembers(pending.campaignId).some((member) => Number(member.id) === Number(pending.ownerUserId));
    },
  });

  // Pide la tirada al dueño del PJ si lo tiene (y tira al instante si no):
  // devuelve la promesa del servicio. `publicar` recibe la tirada ya hecha.
  // En una salvación, `publish` devuelve si se supera: si falla, quien tenga
  // Indomable puede repetirla antes de que el efecto se resuelva. `recuperar`
  // dice cómo acabar si el servidor se reinicia; recibe la tirada fallida, si la hay.
  async function requestCharacterRoll({ campaignId, character, tipo, etiqueta, build, publish, evaluar = null, cd = null, revelarCd = false, origen = null, grupoId = null, caracteristica = null, habilidad = null, recuperar = () => null }) {
    let saved = null;
    const ownerUserId = character?.kind === 'pj' ? character.user_id ?? null : null;
    const first = await pendingRolls.solicitar({
      campaignId,
      characterId: character?.id ?? null,
      // Solo se espera al dueño de un PJ; las fichas del DM (jefes, PNJ) tiran solas
      ownerUserId,
      tipo,
      etiqueta,
      nombre: character?.name ?? null,
      caracteristica,
      habilidad,
      cd,
      revelarCd,
      origen,
      grupoId,
      recuperar: recuperar(null),
      tirar: build,
      alTirar: (roll, meta) => { saved = publish(roll, meta) ?? null; },
      evaluar,
    });
    if (!['salvacion', 'concentracion'].includes(tipo) || saved !== false || first.cancelada) return first;
    const roll = await offerIndomitable({ campaignId, character, etiqueta, caracteristica, tirar: build, alTirar: publish, evaluar, recuperar: recuperar(first.roll) });
    return roll ? { ...first, roll } : first;
  }

  // Salvación de concentración: la tirada (bonificador de la ficha si es un
  // PJ; un PNJ del DM tira a pelo y el DM ajusta) y su resolución, compartidas
  // por el botón del tracker y la pendiente del jugador.
  function buildConcentrationRoll(row, character) {
    return buildConcentrationSaveRoll({
      actorName: row.name,
      bonus: character ? concentrationSaveBonus(character) : 0,
      spell: row.concentration_spell,
    });
  }

  // Enseña la tirada. Lo que pasa con el conjuro va aparte: entre medias, un
  // guerrero puede repetirla con Indomable.
  function postConcentrationRoll(campaignId, row, roll, targetDc, authorId) {
    const outcome = resolveConcentrationSave({ total: roll.total, natural: roll.natural, dc: targetDc });
    const rollNote = insertMessage({
      campaignId,
      userId: authorId,
      type: 'roll',
      body: JSON.stringify(
        rollWithOutcome(roll, saveOutcome({ saved: outcome.held, dc: targetDc, targetName: row.name, tipo: 'concentracion' }))
      ),
    });
    io.to(roomName(campaignId)).emit('chat:new', rollNote);
    return outcome;
  }

  function settleConcentration(campaignId, row, roll, outcome, targetDc) {
    const spell = row.concentration_spell;
    const current = db.prepare('SELECT concentration_spell FROM combatants WHERE id = ?').get(row.id);
    if (!outcome.held && current?.concentration_spell === spell) {
      db.prepare('UPDATE combatants SET concentration_spell = NULL WHERE id = ?').run(row.id);
    }
    postSystemMessage(
      campaignId,
      outcome.held
        ? `${row.name} aguanta la concentración en ${spell} (${roll.total} contra CD ${targetDc}).`
        : `${row.name} pierde la concentración en ${spell} (${roll.total} contra CD ${targetDc}).`
    );
    broadcastCombat(campaignId);
  }

  concentrationRequester = (campaignId, combatant, dc) => {
    const character = db.prepare('SELECT * FROM characters WHERE id = ?').get(combatant.character_id);
    if (!character) return;
    let settle = null;
    // Una pendiente por cada golpe: el SRD pide una salvación por cada fuente
    // de daño. Si la primera falla, las siguientes ya no tienen nada que salvar.
    requestCharacterRoll({
      campaignId,
      character,
      tipo: 'concentracion',
      etiqueta: `Concentración en ${combatant.concentration_spell}`,
      caracteristica: 'con',
      cd: dc,
      revelarCd: true,
      origen: 'Has recibido daño mientras concentras',
      recuperar: (roll) => ({ tipo: 'concentracion', combatantId: combatant.id, dc, roll }),
      build: () => {
        const row = db.prepare('SELECT * FROM combatants WHERE id = ?').get(combatant.id) ?? combatant;
        return buildConcentrationRoll(row, character);
      },
      publish: (roll) => {
        const row = db.prepare('SELECT * FROM combatants WHERE id = ?').get(combatant.id);
        // Si entretanto cayó inconsciente o dejó de concentrar, ya no hay nada que salvar
        if (!row?.concentration_spell) return null;
        const outcome = postConcentrationRoll(campaignId, row, roll, dc, character.user_id);
        settle = () => settleConcentration(campaignId, row, roll, outcome, dc);
        return outcome.held;
      },
    }).then(() => settle?.());
  };

  // Ritual de iniciativa (Fase 4c): al empezar el combate cada jugador tira la
  // de su PJ. La tira de iniciativa se reordena según llegan los resultados y
  // el primer turno arranca cuando han llegado todas (u ocho segundos).
  function initiativeRollBody(name, detail) {
    const sign = detail.modifier >= 0 ? '+' : '−';
    return {
      kind: 'check',
      label: 'Iniciativa',
      actorName: name,
      formula: '1d20 ' + sign + ' ' + Math.abs(detail.modifier),
      groups: [{ die: 'd20', sides: 20, results: [{ rolls: [detail.d20], kept: detail.d20 }] }],
      modifier: detail.modifier,
      advantage: 'none',
      total: detail.total,
      crit: false,
      fumble: false,
    };
  }

  // `onReady` arranca la IA enemiga si le toca: su programador vive dentro de
  // cada conexión, así que lo pasa quien llama.
  async function runInitiativeRitual(campaignId, deferred, onReady) {
    const requests = deferred.map((combatant) => {
        const character = db.prepare('SELECT * FROM characters WHERE id = ?').get(combatant.character_id);
        let detail = null;
        return requestCharacterRoll({
          campaignId,
          character,
          tipo: 'iniciativa',
          etiqueta: 'Iniciativa',
          caracteristica: 'dex',
          origen: '¡Comienza el combate!',
          recuperar: () => ({ tipo: 'iniciativa', combatantId: combatant.id }),
          build: () => {
            detail = rollInitiativeDetailed(combatant);
            return initiativeRollBody(combatant.name, detail);
          },
          publish: (roll) => {
            if (!db.prepare('SELECT id FROM combatants WHERE id = ?').get(combatant.id)) return;
            storeRolledInitiative(combatant.id, detail);
            const message = insertMessage({
              campaignId,
              userId: character?.user_id ?? null,
              type: 'roll',
              body: JSON.stringify(roll),
            });
            io.to(roomName(campaignId)).emit('chat:new', message);
            broadcastCombat(campaignId);
          },
        });
    });
    // Ya hay pendientes: la tira de iniciativa enseña quién falta por tirar
    broadcastCombat(campaignId);
    await Promise.all(requests);
    const table = db
      .prepare('SELECT combat_active, combat_turn_id FROM game_tables WHERE campaign_id = ?')
      .get(campaignId);
    // Si el DM cerró el combate mientras tanto, o ya arrancó a mano, nada más
    if (!table?.combat_active || table.combat_turn_id) return;
    ensureTurnStarted(campaignId);
    broadcastCombat(campaignId);
    onReady?.();
  }

  // Lo asíncrono nunca puede tumbar el servidor: una promesa rechazada sin
  // capturar mata el proceso de Node, y con él la mesa de todos.
  function startInitiativeRitual(campaignId, deferred, onReady) {
    runInitiativeRitual(campaignId, deferred, onReady).catch((error) => {
      console.error('[iniciativa] el ritual falló; se arranca el turno igualmente:', error);
      ensureTurnStarted(campaignId);
      broadcastCombat(campaignId);
    });
  }

  // Los PJ con dueño tiran su iniciativa en el ritual; los demás, el servidor.
  const deferPjInitiative = (combatant) => combatant.kind === 'pj' && Boolean(combatant.character_id);

  // Al arrancar: lo que un reinicio dejó a medias se termina con lo ya tirado o
  // se cancela, y se cuenta en el chat cómo seguir. Nada se repite: cada
  // apunte se borra antes de atenderlo.
  function recoverPendingWork() {
    const rolls = takeWork('tirada');
    const casts = takeWork('conjuro');
    const say = (campaignId, body, hidden = false) => postSystemMessage(campaignId, `El servidor se ha reiniciado. ${body}`, { hidden });
    const attempt = (work) => {
      try {
        work();
      } catch (error) {
        console.error('[reinicio] no se pudo recuperar algo pendiente:', error);
      }
    };
    for (const { campaignId, name, characterId, caster, slot, rolled, combatantId, cost } of casts) attempt(() => {
      if (rolled) return say(campaignId, `${name}, de ${caster}, quedó a medias y no hizo efecto. Ya había salvaciones tiradas: el DM decide cómo acaba.`);
      refundSlot(characterId, slot);
      if (combatantId) db.prepare(`UPDATE combatants SET ${cost} = ${cost === 'reaction_used_round' ? 'NULL' : '0'} WHERE id = ?`).run(combatantId);
      say(campaignId, `${name}, de ${caster}, no llegó a resolverse. Recupera lo que había gastado y puede lanzarlo otra vez.`);
    });
    const told = new Set();
    const asked = new Map();
    const starting = new Map();
    for (const { campaignId, nombre, etiqueta, recuperar } of rolls) attempt(() => {
      const row = recuperar?.combatantId ? db.prepare('SELECT * FROM combatants WHERE id = ?').get(recuperar.combatantId) : null;
      if (recuperar?.tipo === 'zona' || recuperar?.tipo === 'fluido') {
        const done = recuperar.tipo === 'zona' ? recoverZone(campaignId, recuperar) : recoverFluid(campaignId, recuperar);
        if (done) say(campaignId, `La salvación pendiente de ${nombre} ya está resuelta.`);
      } else if (recuperar?.tipo === 'concentracion') {
        if (!row?.concentration_spell) return;
        const character = row.character_id ? db.prepare('SELECT * FROM characters WHERE id = ?').get(row.character_id) : null;
        const roll = recuperar.roll ?? buildConcentrationRoll(row, character);
        const outcome = recuperar.roll ? { held: false } : postConcentrationRoll(campaignId, row, roll, recuperar.dc, character?.user_id ?? null);
        settleConcentration(campaignId, row, roll, outcome, recuperar.dc);
      } else if (recuperar?.tipo === 'muerte') {
        if (row?.death_state !== DEATH_STATES.DYING) return;
        const { outcome, failures } = recordDeathSave(campaignId, row.id, recuperar.die);
        say(campaignId, `Cuenta la salvación de muerte que ${row.name} ya había fallado: ${outcome === 'muere' ? 'muere' : `lleva ${failures} de 3 fallos`}.`);
      } else if (recuperar?.tipo === 'iniciativa') {
        if (row) starting.set(campaignId, [...(starting.get(campaignId) ?? []), row]);
      } else if (recuperar?.tipo === 'efecto') {
        const key = `${campaignId}:${recuperar.name}`;
        if (!told.has(key)) say(campaignId, `«${recuperar.name}», de ${recuperar.source}, se interrumpió y no ha hecho daño. El DM decide cómo sigue.`, recuperar.hidden);
        told.add(key);
      } else if (recuperar?.tipo === 'pedida' && !recuperar.hecha) {
        const key = `${campaignId}:${etiqueta}`;
        asked.set(key, { campaignId, etiqueta, names: [...(asked.get(key)?.names ?? []), nombre] });
      }
    });
    for (const { campaignId, etiqueta, names } of asked.values()) say(campaignId, `Quedó sin tirar ${etiqueta} (${names.join(', ')}). El DM puede pedirla de nuevo.`);
    for (const [campaignId, rows] of starting) attempt(() => {
      if (!combatIsActive(campaignId)) return;
      for (const row of rows) {
        const detail = rollInitiativeDetailed(row);
        storeRolledInitiative(row.id, detail);
        postRollMessage(campaignId, initiativeRollBody(row.name, detail));
      }
      ensureTurnStarted(campaignId);
      say(campaignId, 'Las iniciativas que faltaban se han tirado solas y el combate empieza.');
    });
    for (const { key, campaignId, turn } of listWork('impacto')) attempt(() => {
      if (turn !== damageTurn(campaignId)) return forgetHit(key);
      const [, kind, id] = key.split(':');
      const name = db.prepare(kind === 'pj' ? 'SELECT name FROM characters WHERE id = ?' : 'SELECT name FROM map_tokens WHERE id = ?').get(id)?.name;
      say(campaignId, `El golpe de ${name} sigue valiendo: falta tirar su daño. Si se ha cerrado la ventana, aplícalo a mano sin volver a atacar.`, kind !== 'pj');
    });
  }

  // --- El DM como narrador (Fase 4d) ------------------------------------

  // «¿Cómo quieres hacerlo?»: quien derriba a un enemigo puede describir el
  // golpe final en una frase. La petición caduca al minuto y solo la puede
  // contestar quien la recibió.
  const finisherRequests = new Map();
  const FINISHER_TTL_MS = 60_000;

  function requestFinisher(campaignId, userId, enemyName) {
    const key = `${campaignId}:${userId}`;
    finisherRequests.set(key, { enemyName, expires: Date.now() + FINISHER_TTL_MS });
    emitToUsers(campaignId, [userId], 'golpe-final:pedir', { campaignId: Number(campaignId), enemyName });
  }

  // Presentación de jefes y descubrimiento de primeras criaturas (Fase 4d +
  // issue #88): se evalúa por usuario con la misma visibilidad/niebla que
  // `/mapa-activo`. Un jugador sin visión no recibe nombre, imagen, sonido ni
  // evento, y lo ya visto queda persistido en `table_discoveries`.
  function presentBosses(campaignId) {
    const mapId = getActiveMapId(campaignId);
    const map = mapId ? getMap(campaignId, mapId) : null;
    if (!map) return;
    ensureCharacterTokens(map, campaignId);
    const byUser = new Map();
    for (const sid of io.sockets.adapter.rooms.get(roomName(campaignId)) ?? []) {
      const memberSocket = io.sockets.sockets.get(sid);
      if (!memberSocket) continue;
      const uid = Number(memberSocket.data.user.id);
      const membership = getMembership(campaignId, uid);
      if (!membership) continue;
      if (!byUser.has(uid)) byUser.set(uid, { isDm: membership.role === 'dm', sockets: [] });
      byUser.get(uid).sockets.push(memberSocket);
    }
    let anyBestiary = false;
    for (const [uid, entry] of byUser) {
      const { bosses, discoveries, bestiaryUpdated } = collectUserMapDiscoveries(campaignId, map, {
        userId: uid,
        isDm: entry.isDm,
      });
      if (bestiaryUpdated) anyBestiary = true;
      for (const memberSocket of entry.sockets) {
        for (const boss of bosses) memberSocket.emit('jefe:presentacion', boss);
        for (const item of discoveries) memberSocket.emit('mesa:descubrimiento', item);
        if (bestiaryUpdated) memberSocket.emit('bestiario:actualizado');
      }
    }
    if (anyBestiary) {
      const dmEntry = byUser.get(Number(campaignDmId(campaignId)));
      if (dmEntry?.isDm) {
        for (const dmSocket of dmEntry.sockets) dmSocket.emit('bestiario:actualizado');
      }
    }
  }
  bindBossIntroChecker(presentBosses);

  // Detalle de botín autorizado (issue #88): solo llega al DM, al dueño del
  // personaje que recibe el botín y a los jugadores con visión de esa casilla.
  function broadcastLootReveal(
    campaignId,
    { map = null, token = null, actorUserId = null, recipientName = null, items = [], source = 'cofre' } = {}
  ) {
    if (!token || !items?.length) return;
    const activeMapId = getActiveMapId(campaignId);
    const activeMap = map ?? (activeMapId ? getMap(campaignId, activeMapId) : null);
    const payload = lootDiscoveryPayload({ token, floorId: token.floor_id, items, recipientName, source });
    for (const sid of io.sockets.adapter.rooms.get(roomName(campaignId)) ?? []) {
      const memberSocket = io.sockets.sockets.get(sid);
      if (!memberSocket) continue;
      const uid = Number(memberSocket.data.user.id);
      const membership = getMembership(campaignId, uid);
      if (!membership) continue;
      const allowed =
        membership.role === 'dm' ||
        (actorUserId != null && uid === Number(actorUserId)) ||
        (activeMap &&
          userSeesMapPoint(activeMap, uid, {
            roomId: token.room_id,
            x: token.x,
            y: token.y,
            hidden: Boolean(token.hidden),
          }));
      if (allowed) memberSocket.emit('mesa:descubrimiento', payload);
    }
  }
  bindLootRevealNotifier(broadcastLootReveal);

  // --- Resumen de combate (Fase 4, añadido) -----------------------------
  // Al acabar el combate, una tarjeta para toda la mesa. Los números de los
  // enemigos solo los recibe el DM.
  // Solo el último encuentro puede repartir sus propios marcadores.
  const unclaimed = new Map();
  function publishCombatSummary(campaignId, { rounds = null, result = 'neutral' } = {}) {
    const pcNames = db
      .prepare("SELECT name FROM characters WHERE campaign_id = ? AND kind = 'pj'")
      .all(campaignId)
      .map((row) => row.name);
    const round =
      rounds ?? db.prepare('SELECT combat_round FROM game_tables WHERE campaign_id = ?').get(campaignId)?.combat_round ?? null;
    const summary = takeSummary(campaignId, { pcNames, rounds: round })
      ?? { rounds: round, party: [], enemies: [], fallen: [], finalBlows: [], drops: [] };
    summary.result = result;
    const drops = summary.drops.flatMap((id) => {
      const row = db.prepare('SELECT name, loot FROM map_tokens WHERE id=? AND hidden=0').get(id);
      return row ? [{ id, name: row.name, items: JSON.parse(row.loot).map(({ name, qty }) => ({ name, qty })) }] : [];
    });
    unclaimed.delete(Number(campaignId));
    if (drops.length && !isSoloCampaign(campaignId)) {
      unclaimed.set(Number(campaignId), new Set(drops.map((drop) => drop.id)));
    }
    summary.drops = drops;
    summary.recipients = db.prepare("SELECT id,name FROM characters WHERE campaign_id=? AND kind='pj' AND status='complete'").all(campaignId);
    const dmUserId = campaignDmId(campaignId);
    const forPlayers = summaryForPlayer(summary);
    for (const sid of io.sockets.adapter.rooms.get(roomName(campaignId)) ?? []) {
      const memberSocket = io.sockets.sockets.get(sid);
      if (!memberSocket) continue;
      const isDm = Number(memberSocket.data.user.id) === Number(dmUserId) && !isSoloCampaign(campaignId);
      memberSocket.emit('combate:resumen', isDm ? summary : forPlayers);
    }
  }
  bindCombatEndedNotifier((campaignId) => setImmediate(() => publishCombatSummary(campaignId, { result: 'victoria' })));

  function cancelEnemyAiTurn(campaignId) {
    const key = Number(campaignId);
    const timer = enemyAiTimers.get(key);
    if (timer) clearTimeout(timer);
    enemyAiTimers.delete(key);
    // Cancela también la jugada que ya esté a medias: al subir el contador,
    // la secuencia en vuelo deja de reconocerse como vigente y se detiene
    // antes del siguiente tramo.
    enemyAiEpochs.set(key, (enemyAiEpochs.get(key) ?? 0) + 1);
  }
  bindLiveCombatResetter((campaignId) => {
    cancelEnemyAiTurn(campaignId);
    pendingRolls.cancelar(campaignId);
    takeSummary(campaignId);
  });

  // El libro solo apunta durante un combate
  function whileInCombat(campaignId, fn) {
    if (combatIsActive(campaignId)) fn();
  }

  io.on('connection', (socket) => {
    const user = socket.data.user;

    socket.on('room:join', ({ campaignId }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });

      const campaign = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(campaignId);
      const table = db.prepare('SELECT is_live FROM game_tables WHERE campaign_id = ?').get(campaignId);

      socket.join(roomName(campaignId));
      socket.data.campaigns = socket.data.campaigns ?? new Set();
      socket.data.campaigns.add(Number(campaignId));

      const activeMapId = getActiveMapId(campaignId);
      const activeMap = activeMapId ? getMap(campaignId, activeMapId) : null;
      if (activeMap) {
        ensureCharacterTokens(activeMap, campaignId);
        const { bosses, discoveries, bestiaryUpdated } = collectUserMapDiscoveries(campaignId, activeMap, {
          userId: user.id,
          isDm: membership.role === 'dm',
        });
        for (const boss of bosses) socket.emit('jefe:presentacion', boss);
        for (const item of discoveries) socket.emit('mesa:descubrimiento', item);
        if (bestiaryUpdated) socket.emit('bestiario:actualizado');
      }

      io.to(roomName(campaignId)).emit('room:members', onlineMembers(campaignId));
      cb?.({
        role: membership.role,
        isLive: Boolean(table?.is_live),
        campaignName: campaign.name,
        messages: recentMessages(campaignId, {
          includeHidden: membership.role === 'dm',
          userId: user.id,
        }),
        members: onlineMembers(campaignId),
        combat: combatStateFor(campaignId, { isDm: membership.role === 'dm', userId: user.id }),
        // Tiradas que le esperan (las suyas; el DM, todas): al recargar la
        // página el aviso de «¡Salvación de DES!» no se pierde.
        pendingRolls: pendingRolls.listar(campaignId, { userId: user.id, isDm: membership.role === 'dm' }),
      });
      scheduleEnemyAiTurn(campaignId);
    });

    socket.on('room:leave', ({ campaignId }) => {
      socket.leave(roomName(campaignId));
      socket.data.campaigns?.delete(Number(campaignId));
      io.to(roomName(campaignId)).emit('room:members', onlineMembers(campaignId));
    });

    socket.on('chat:send', ({ campaignId, text, references, style = null, whisper = false }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });
      const clean = typeof text === 'string' ? text.trim().slice(0, 2000) : '';
      if (!clean) return cb?.({ error: 'Mensaje vacío' });
      // Narración en pantalla (Fase 4d): solo el DM narra
      if (style != null && style !== 'narracion') return cb?.({ error: 'Estilo de mensaje no válido' });
      if (style === 'narracion' && membership.role !== 'dm') return cb?.({ error: 'Solo el DM puede narrar' });

      // Susurro (Fase 4, añadido): «/s Aria El posadero miente». El nombre es
      // el de un miembro o el de su personaje; gana el más largo que encaje.
      if (whisper) {
        const target = resolveWhisperTarget(campaignId, clean);
        if (!target) {
          return cb?.({ error: 'No encuentro a quién susurrar: escribe /s y el nombre de un jugador o de su personaje.' });
        }
        if (Number(target.userId) === Number(user.id)) return cb?.({ error: 'No hace falta susurrarte a ti' });
        if (!target.text) return cb?.({ error: 'Escribe qué le susurras.' });
        const campaign = db.prepare('SELECT dm_user_id FROM campaigns WHERE id = ?').get(campaignId);
        const message = insertMessage({
          campaignId,
          userId: user.id,
          type: 'chat',
          body: target.text,
          hidden: true,
          recipientId: target.userId,
        });
        broadcastMessage(campaignId, message, { senderId: user.id, dmUserId: campaign.dm_user_id });
        return cb?.({ ok: true });
      }

      const checked = sanitizeChatReferences(clean, references, (category, index) =>
        db
          .prepare('SELECT category, idx, name_es, name_en FROM srd_entries WHERE category = ? AND idx = ?')
          .get(category, index)
      );
      if (checked.error) return cb?.({ error: checked.error });

      const message = insertMessage({
        campaignId,
        userId: user.id,
        type: 'chat',
        body: clean,
        references: checked.references,
        style,
      });
      io.to(roomName(campaignId)).emit('chat:new', message);
      cb?.({ ok: true });
    });

    // Reacción a una tirada (Fase 4, añadido): una por usuario, de un conjunto
    // cerrado; `emoji: null` la quita. Solo sobre tiradas que puedes ver, y
    // el recuento solo llega a quien puede ver esa tirada.
    socket.on('reaccion:poner', ({ campaignId, messageId, emoji = null }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });
      if (emoji != null && !ROLL_REACTIONS.includes(emoji)) return cb?.({ error: 'Reacción no válida' });
      const row = db
        .prepare(
          `SELECT m.*, r.display_name AS recipient_name FROM chat_messages m
           LEFT JOIN users r ON r.id = m.recipient_user_id WHERE m.id = ? AND m.campaign_id = ?`
        )
        .get(messageId, campaignId);
      if (!row || row.type !== 'roll') return cb?.({ error: 'Solo se reacciona a tiradas' });
      const dmUserId = campaignDmId(campaignId);
      const message = serializeMessage(row);
      if (message.hidden && !hiddenAudience(message, { senderId: row.user_id, dmUserId }).has(Number(user.id))) {
        return cb?.({ error: 'Esa tirada no está a tu vista' });
      }
      if (emoji == null) {
        db.prepare('DELETE FROM roll_reactions WHERE message_id = ? AND user_id = ?').run(row.id, user.id);
      } else {
        db.prepare(
          `INSERT INTO roll_reactions (message_id, user_id, emoji) VALUES (?, ?, ?)
           ON CONFLICT(message_id, user_id) DO UPDATE SET emoji = excluded.emoji, created_at = datetime('now')`
        ).run(row.id, user.id, emoji);
      }
      const reactions = reactionsFor([row.id]).get(row.id) ?? {};
      emitToAudience(campaignId, message, 'reaccion:actualizada', { messageId: row.id, reactions }, {
        senderId: row.user_id,
        dmUserId,
      });
      cb?.({ ok: true, reactions });
    });

    // «¿Cómo quieres hacerlo?» (Fase 4d): la frase del golpe final, solo de
    // quien acaba de derribar a un enemigo y mientras no caduque la petición.
    socket.on('golpe-final:narrar', ({ campaignId, text }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });
      const key = `${campaignId}:${user.id}`;
      const request = finisherRequests.get(key);
      if (!request || request.expires < Date.now()) {
        finisherRequests.delete(key);
        return cb?.({ error: 'Ese golpe final ya no espera descripción' });
      }
      const clean = typeof text === 'string' ? text.trim().slice(0, 240) : '';
      finisherRequests.delete(key);
      if (!clean) return cb?.({ ok: true, skipped: true });
      const message = insertMessage({ campaignId, userId: user.id, type: 'chat', body: clean, style: 'golpe-final' });
      io.to(roomName(campaignId)).emit('chat:new', message);
      cb?.({ ok: true });
    });

    // Nombre oculto (Fase 4d): el DM revela quién era de verdad. Desde aquí
    // el nombre real es el de todos los que tienen visión de la criatura y la
    // criatura entra en el bestiario (filtrado por visión en el servidor).
    socket.on('combat:revelar-nombre', ({ campaignId, tokenId }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (membership?.role !== 'dm') return cb?.({ error: 'Solo el DM puede revelar un nombre' });
      const mapId = getActiveMapId(campaignId);
      const activeMap = mapId ? getMap(campaignId, mapId) : null;
      const token = db
        .prepare(
          `SELECT t.*, r.revealed FROM map_tokens t JOIN map_rooms r ON r.id = t.room_id JOIN map_floors f ON f.id = r.floor_id
           JOIN maps m ON m.id = f.map_id WHERE t.id = ? AND m.campaign_id = ?`
        )
        .get(tokenId, campaignId);
      if (!token) return cb?.({ error: 'Marcador no encontrado' });
      if (!token.true_name) return cb?.({ error: 'Ese marcador ya muestra su nombre real' });
      const shownAs = token.name;
      db.transaction(() => {
        db.prepare('UPDATE map_tokens SET name = true_name, true_name = NULL WHERE id = ?').run(token.id);
        db.prepare('UPDATE combatants SET name = ? WHERE campaign_id = ? AND map_token_id = ?').run(
          token.true_name,
          campaignId,
          token.id
        );
      })();
      const isSecretOnBoard = Boolean(token.hidden || !token.revealed);
      const members = db.prepare('SELECT user_id, role FROM campaign_members WHERE campaign_id = ?').all(campaignId);
      const players = members.filter((m) => m.role !== 'dm');
      const seeingPlayers = isSecretOnBoard || !activeMap
        ? []
        : players.filter((m) =>
            userSeesMapPoint(activeMap, m.user_id, { roomId: token.room_id, x: token.x, y: token.y })
          );
      const allPlayersSee = !isSecretOnBoard && (players.length === 0 || seeingPlayers.length === players.length);
      if (token.monster_index) {
        discoverCreatures(campaignId, [{ ...token, name: token.true_name }]);
        notifyBestiary(campaignId, { userIds: [user.id, ...seeingPlayers.map((m) => m.user_id)] });
      }
      postSystemMessage(campaignId, `${shownAs} se revela: es ${token.true_name}.`, {
        hidden: !allPlayersSee,
      });
      if (mapId) touchMap(mapId);
      notifyCampaignMap(campaignId);
      broadcastCombat(campaignId);
      cb?.({ ok: true });
    });

    // Compartir desde la página global del compendio no cambia la sala a la
    // que está unido el navegador: el servidor comprueba membresía, que la
    // sesión esté en vivo y que la clave pertenezca al SRD público.
    socket.on('srd:share', ({ campaignId, category, index }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });
      const table = db.prepare('SELECT is_live FROM game_tables WHERE campaign_id = ?').get(campaignId);
      if (!table?.is_live) return cb?.({ error: 'La mesa ya no está en vivo' });

      const row = db
        .prepare('SELECT category, idx, name_es, name_en FROM srd_entries WHERE category = ? AND idx = ?')
        .get(category, index);
      const shared = standaloneChatReference(row);
      if (!shared) return cb?.({ error: 'Entrada del compendio no encontrada' });

      const message = insertMessage({
        campaignId,
        userId: user.id,
        type: 'chat',
        body: shared.text,
        references: shared.references,
      });
      io.to(roomName(campaignId)).emit('chat:new', message);
      cb?.({ ok: true, message });
    });

    socket.on('roll:send', ({ campaignId, roll, hidden }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });
      const body = JSON.stringify(rollWithOutcome(roll ?? {}));
      if (body.length > 8000) return cb?.({ error: 'Tirada demasiado grande' });

      // Solo el DM puede ocultar tiradas
      const isHidden = Boolean(hidden) && membership.role === 'dm';
      const campaign = db.prepare('SELECT dm_user_id FROM campaigns WHERE id = ?').get(campaignId);
      const message = insertMessage({ campaignId, userId: user.id, type: 'roll', body, hidden: isHidden });
      broadcastMessage(campaignId, message, { senderId: user.id, dmUserId: campaign.dm_user_id });
      cb?.({ ok: true });
    });

    // Percepción activa: el jugador elige únicamente su personaje. Posición,
    // alcance, d20, bonificador, trampas y CD se resuelven en servidor para
    // que un cliente modificado no pueda inspeccionar ni descubrir de más.
    socket.on('percepcion:buscar', ({ campaignId, characterId }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });
      if (!Number.isInteger(characterId)) return cb?.({ error: 'Personaje no válido' });

      const character = db
        .prepare('SELECT * FROM characters WHERE id = ? AND user_id = ? AND campaign_id = ?')
        .get(characterId, user.id, campaignId);
      if (!character) return cb?.({ error: 'Ese personaje no te pertenece' });

      const mapId = getActiveMapId(campaignId);
      if (!mapId) return cb?.({ error: 'La mesa no tiene mapa activo' });
      const viewer = db
        .prepare(
          `SELECT t.*, r.floor_id FROM map_character_tokens t
           JOIN map_rooms r ON r.id = t.room_id
           WHERE t.map_id = ? AND t.character_id = ?`
        )
        .get(mapId, character.id);
      if (!viewer) return cb?.({ error: 'Tu personaje no está en el tablero' });

      const map = db.prepare('SELECT vision_radius FROM maps WHERE id = ?').get(mapId);
      const rooms = db.prepare('SELECT * FROM map_rooms WHERE floor_id = ?').all(viewer.floor_id);
      const doors = db
        .prepare(
          `SELECT d.* FROM map_doors d
           JOIN map_rooms fr ON fr.id = d.from_room_id
           JOIN map_rooms tr ON tr.id = d.to_room_id
           WHERE d.map_id = ? AND fr.floor_id = ? AND tr.floor_id = ?`
        )
        .all(mapId, viewer.floor_id, viewer.floor_id);
      const traps = db
        .prepare(
          `SELECT t.* FROM map_tokens t
           JOIN map_rooms r ON r.id = t.room_id
           WHERE r.floor_id = ? AND t.kind = 'trampa' AND t.hidden = 1`
        )
        .all(viewer.floor_id);

      const spend = trySpendAction(campaignId, character.id);
      if (!spend.ok) return cb?.({ error: spend.error });

      const roll = buildPerceptionRoll(character, Math.random, takeRollEdge(character, 'wis').mode);
      const visibleCells = computeFloorVision({
        rooms,
        doors,
        viewers: [{
          x: viewer.x,
          y: viewer.y,
          radius: Math.max(map?.vision_radius ?? 6, character.darkvision ?? 0),
        }],
      });
      const foundIds = discoverableTrapIds(traps, visibleCells, roll.total);
      const found = traps.filter((trap) => foundIds.includes(trap.id));

      if (foundIds.length) {
        const placeholders = foundIds.map(() => '?').join(',');
        db.transaction(() => {
          db.prepare(`UPDATE map_tokens SET hidden = 0 WHERE id IN (${placeholders})`).run(...foundIds);
          touchMap(mapId);
        })();
      }

      const campaign = db.prepare('SELECT dm_user_id FROM campaigns WHERE id = ?').get(campaignId);
      const rollMessage = insertMessage({
        campaignId,
        userId: user.id,
        type: 'roll',
        body: JSON.stringify(roll),
      });
      broadcastMessage(campaignId, rollMessage, { senderId: user.id, dmUserId: campaign.dm_user_id });

      const narration = found.length
        ? `${character.name} descubre ${found.length === 1 ? found[0].name : `${found.length} trampas`}.`
        : `${character.name} busca trampas, pero no encuentra ninguna.`;
      const note = insertMessage({ campaignId, userId: user.id, type: 'system', body: narration });
      io.to(roomName(campaignId)).emit('chat:new', note);
      if (foundIds.length) notifyCampaignMap(campaignId);
      broadcastCombat(campaignId);
      cb?.({ ok: true, found: found.map((trap) => ({ id: trap.id, name: trap.name })), roll });
    });

    // Ping efímero sobre el tablero: no toca la base de datos, solo rebota
    // a la sala con coordenadas absolutas de planta (cada cliente lo dibuja
    // en su propio tablero compuesto)
    socket.on('mapa:ping', ({ campaignId, floorId, x, y }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });
      if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(floorId)) {
        return cb?.({ error: 'Ping no válido' });
      }
      io.to(roomName(campaignId)).emit('mapa:ping', { floorId, x, y, by: user.name });
      cb?.({ ok: true });
    });

    // Ping efímero sobre el mapa de mundo: la única voz del jugador en la
    // exploración (viajar sigue siendo solo del DM). Coordenadas en % (0-100)
    // sobre la imagen de la capa (worldMapId). Se rebota a toda la sala. Si el
    // jugador señaló un pin, el nombre se resuelve EN SERVIDOR desde locationId
    // y solo si no es una ubicación oculta (no revelamos ocultas por el ping).
    socket.on('mundo:ping', ({ campaignId, worldMapId, x, y, locationId }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });
      if (!Number.isInteger(worldMapId) || !Number.isFinite(x) || !Number.isFinite(y)) {
        return cb?.({ error: 'Ping no válido' });
      }
      const clamp = (n) => Math.min(100, Math.max(0, n));
      let locationName = null;
      if (Number.isInteger(locationId)) {
        const loc = db
          .prepare('SELECT name, hidden FROM world_locations WHERE id = ? AND campaign_id = ?')
          .get(locationId, campaignId);
        if (loc && !loc.hidden) locationName = loc.name;
      }
      io.to(roomName(campaignId)).emit('mundo:ping', {
        worldMapId,
        x: clamp(x),
        y: clamp(y),
        locationName,
        by: user.name,
      });
      cb?.({ ok: true });
    });

    socket.on('table:set-live', ({ campaignId, isLive }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (membership?.role !== 'dm') return cb?.({ error: 'Solo el DM puede abrir o cerrar la sesión' });
      if (isLive && countPlayers(campaignId) < 1) {
        return cb?.({ error: 'Necesitas al menos un jugador para iniciar la partida' });
      }

      db.prepare("UPDATE game_tables SET is_live = ?, updated_at = datetime('now') WHERE campaign_id = ?").run(
        isLive ? 1 : 0,
        campaignId
      );
      // Al abrir la sesión, el sitio donde está el grupo deja de ser secreto
      if (isLive && discoverGroupPlace(campaignId)) notifyCampaignWorld(campaignId);
      io.to(roomName(campaignId)).emit('table:live', { isLive: Boolean(isLive) });
      const note = insertMessage({
        campaignId,
        userId: user.id,
        type: 'system',
        body: isLive ? 'La sesión ha comenzado' : 'La sesión ha terminado',
      });
      io.to(roomName(campaignId)).emit('chat:new', note);
      cb?.({ ok: true });
    });

    // --- Tracker de iniciativa ---------------------------------------

    socket.on('combat:add', ({ campaignId, kind, name, initiative, hpCurrent, hpMax, ac, characterId, monsterIndex }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (membership?.role !== 'dm') return cb?.({ error: 'Solo el DM puede añadir combatientes' });

      const cleanKind = kind === 'pj' ? 'pj' : 'enemigo';
      const cleanName = typeof name === 'string' ? name.trim().slice(0, 60) : '';
      if (!cleanName) return cb?.({ error: 'El combatiente necesita un nombre' });

      let charId = null;
      let deathState = DEATH_STATES.NORMAL;
      if (cleanKind === 'pj' && Number.isInteger(characterId)) {
        // Una ficha del DM puede estar asignada a la campaña, pero nunca debe
        // entrar por el flujo de PJ: expondría sus PG/CA al resto del grupo.
        const char = db
          .prepare("SELECT id, hp_current, death_state FROM characters WHERE id = ? AND campaign_id = ? AND kind = 'pj'")
          .get(characterId, campaignId);
        if (char) {
          charId = char.id;
          deathState = enteringDeathState(char);
        }
      }
      const hpC = cleanKind === 'enemigo' && Number.isInteger(hpCurrent) ? hpCurrent : null;
      const hpM = cleanKind === 'enemigo' && Number.isInteger(hpMax) ? hpMax : null;
      const acVal = cleanKind === 'enemigo' && Number.isInteger(ac) ? ac : null;

      let monsterIdx = null;
      if (cleanKind === 'enemigo' && typeof monsterIndex === 'string' && monsterIndex) {
        const monster = db.prepare('SELECT idx FROM srd_entries WHERE category = ? AND idx = ?').get('monsters', monsterIndex);
        if (monster) monsterIdx = monster.idx;
      }

      // Si el DM no fija una iniciativa concreta, se tira sola (1d20+DES)
      // Sin iniciativa explícita se tira sola (1d20 + DES) y se guarda el
      // desglose; con un número del DM, se respeta y se marca como 'manual'.
      const manual = Number.isInteger(initiative);
      const detail = manual
        ? null
        : rollInitiativeDetailed({ kind: cleanKind, character_id: charId, monster_index: monsterIdx });

      const activeEnemiesBefore = hasActiveEnemies(campaignId);
      const inserted = db.prepare(
        `INSERT INTO combatants (campaign_id, character_id, kind, name, initiative, hp_current,
         hp_max, ac, monster_index, initiative_source, initiative_d20, initiative_mod, death_state)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        campaignId,
        charId,
        cleanKind,
        cleanName,
        manual ? initiative : detail.total,
        hpC,
        hpM,
        acVal,
        monsterIdx,
        manual ? 'manual' : 'auto',
        detail?.d20 ?? null,
        detail?.modifier ?? null,
        deathState
      );
      if (cleanKind === 'enemigo') {
        syncBossResources(Number(inserted.lastInsertRowid));
        discoverCreatures(campaignId, [{ monster_index: monsterIdx, name: cleanName }]);
        notifyBestiary(campaignId);
      }
      const turn = ensureTurnStarted(campaignId);
      const encounterStarted = turnStartOpensEncounter({
        turnStarted: turn.started,
        activeEnemiesBefore,
      });
      broadcastCombat(campaignId);
      if (encounterStarted) notifyCombatStarted(campaignId);
      if (detail) narrateInitiativeRolls(campaignId, [{ name: cleanName, kind: cleanKind, ...detail }]);
      scheduleEnemyAiTurn(campaignId);
      cb?.({ ok: true });
    });

    socket.on('combat:boss-action', ({ campaignId, combatantId, type, actionId }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (membership?.role !== 'dm') return cb?.({ error: 'Solo el DM controla las acciones de jefe' });
      if (type === 'legendary' && dragonScene(campaignId, combatantId)) {
        return cb?.(performManeuver(campaignId, combatantId, actionId, () => useBossAction(campaignId, combatantId, type, actionId)));
      }
      const result = useBossAction(campaignId, combatantId, type, actionId);
      if (!result.ok) return cb?.(result);
      const boss = db.prepare('SELECT name FROM combatants WHERE id = ?').get(combatantId);
      postSystemMessage(
        campaignId,
        result.type === 'lair'
          ? `La guarida de ${boss?.name ?? 'el jefe'} actúa: ${result.action.name}. ${result.action.desc}`.trim()
          : `${boss?.name ?? 'El jefe'} usa una acción legendaria: ${result.action.name}. ${result.action.desc}`.trim()
      );
      broadcastCombat(campaignId);
      notifyCombatVisual(campaignId, {
        type: result.type === 'lair' ? 'lair' : 'legendary',
        mapTokenId: db.prepare('SELECT map_token_id FROM combatants WHERE id = ?').get(combatantId)?.map_token_id,
        text: result.action.name,
        strong: true,
      });
      cb?.({ ok: true, ...result });
    });

    // Tira (o vuelve a tirar) la iniciativa de un combatiente en el servidor.
    // Sustituye a que el cliente tirase por su cuenta: mismo código para
    // todos, y la tirada se narra sola. El DM puede pedirla para cualquiera;
    // un jugador, solo para su propio personaje.
    socket.on('combat:roll-initiative', ({ campaignId, combatantId }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });

      const row = db
        .prepare('SELECT * FROM combatants WHERE id = ? AND campaign_id = ?')
        .get(combatantId, campaignId);
      if (!row) return cb?.({ error: 'Combatiente no encontrado' });

      if (membership.role !== 'dm') {
        if (row.kind !== 'pj' || !row.character_id) return cb?.({ error: 'No puedes tirar por este combatiente' });
        const char = db.prepare('SELECT user_id FROM characters WHERE id = ?').get(row.character_id);
        if (!char || char.user_id !== user.id) return cb?.({ error: 'No puedes tirar por este combatiente' });
      }

      const result = rollInitiativeFor(campaignId, combatantId);
      if (!result.ok) return cb?.(result);
      broadcastCombat(campaignId);
      narrateInitiativeRolls(campaignId, [result]);
      cb?.({ ok: true, total: result.total });
    });

    socket.on('combat:add-party', ({ campaignId }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (membership?.role !== 'dm') return cb?.({ error: 'Solo el DM puede añadir al grupo' });

      // «Añadir grupo» significa únicamente personajes jugadores. Los PNJ,
      // enemigos y jefes del DM se añaden por su flujo propio de combatiente.
      const characters = db
        .prepare("SELECT id, name, hp_current, death_state FROM characters WHERE campaign_id = ? AND kind = 'pj'")
        .all(campaignId);
      const existingIds = new Set(
        db
          .prepare("SELECT character_id FROM combatants WHERE campaign_id = ? AND kind = 'pj'")
          .all(campaignId)
          .map((r) => r.character_id)
      );
      const insert = db.prepare(
        `INSERT INTO combatants (campaign_id, character_id, kind, name, initiative,
         initiative_source, initiative_d20, initiative_mod, death_state)
         VALUES (?, ?, 'pj', ?, ?, 'auto', ?, ?, ?)`
      );
      const activeEnemiesBefore = hasActiveEnemies(campaignId);
      const rolls = [];
      for (const c of characters) {
        if (existingIds.has(c.id)) continue;
        const detail = rollInitiativeDetailed({ kind: 'pj', character_id: c.id });
        insert.run(
          campaignId,
          c.id,
          c.name,
          detail.total,
          detail.d20,
          detail.modifier,
          enteringDeathState(c)
        );
        rolls.push({ name: c.name, kind: 'pj', ...detail });
      }
      scaleDragonsForParty(campaignId);
      const turn = ensureTurnStarted(campaignId);
      const encounterStarted = turnStartOpensEncounter({
        turnStarted: turn.started,
        activeEnemiesBefore,
      });
      broadcastCombat(campaignId);
      if (encounterStarted) notifyCombatStarted(campaignId);
      narrateInitiativeRolls(campaignId, rolls);
      scheduleEnemyAiTurn(campaignId);
      cb?.({ ok: true });
    });

    socket.on('combat:set-initiative', ({ campaignId, combatantId, initiative }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });

      const row = db.prepare('SELECT * FROM combatants WHERE id = ? AND campaign_id = ?').get(combatantId, campaignId);
      if (!row) return cb?.({ error: 'Combatiente no encontrado' });

      if (membership.role !== 'dm') {
        if (row.kind !== 'pj' || !row.character_id) return cb?.({ error: 'No puedes editar este combatiente' });
        const char = db.prepare('SELECT user_id FROM characters WHERE id = ?').get(row.character_id);
        if (!char || char.user_id !== user.id) return cb?.({ error: 'No puedes editar este combatiente' });
      }

      const init = Number(initiative);
      if (!Number.isInteger(init) || init < -20 || init > 60) return cb?.({ error: 'Iniciativa no válida' });
      // A mano: sin desglose que auditar, y marcada como 'manual' para que
      // "respetar las tiradas existentes" no la pise al abrir el combate.
      setManualInitiative(campaignId, row.id, init);
      broadcastCombat(campaignId);
      cb?.({ ok: true });
    });

    socket.on('combat:update', ({ campaignId, combatantId, name, hpCurrent, hpMax, hpTemp, ac }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (membership?.role !== 'dm') return cb?.({ error: 'Solo el DM puede editar combatientes' });

      const row = db.prepare('SELECT * FROM combatants WHERE id = ? AND campaign_id = ?').get(combatantId, campaignId);
      if (!row) return cb?.({ error: 'Combatiente no encontrado' });
      let previousHpForVisual = null;
      let nextHpForVisual = null;

      if (typeof name === 'string' && name.trim()) {
        db.prepare('UPDATE combatants SET name = ? WHERE id = ?').run(name.trim().slice(0, 60), row.id);
      }

      if (row.kind === 'pj' && row.character_id) {
        const previousCharacter = db.prepare('SELECT hp_current FROM characters WHERE id = ?').get(row.character_id);
        previousHpForVisual = previousCharacter?.hp_current ?? null;
        const patch = {};
        if (Number.isInteger(hpCurrent)) patch.hp_current = Math.max(0, Math.min(999, hpCurrent));
        if (Number.isInteger(hpMax)) patch.hp_max = Math.max(0, Math.min(999, hpMax));
        if (Number.isInteger(hpTemp)) patch.hp_temp = Math.max(0, Math.min(999, hpTemp));
        if (Object.keys(patch).length) {
          const sets = Object.keys(patch).map((k) => `${k} = ?`).join(', ');
          db.prepare(`UPDATE characters SET ${sets}, updated_at = datetime('now') WHERE id = ?`).run(
            ...Object.values(patch),
            row.character_id
          );
        }
        if (Number.isInteger(patch.hp_current)) {
          nextHpForVisual = patch.hp_current;
          if (patch.hp_current > 0) resetDeathSaves(row.id);
          else if ((previousCharacter?.hp_current ?? 1) > 0 || row.death_state === DEATH_STATES.NORMAL) {
            startDeathSaves(row.id);
          }
        }
      } else {
        if (hpCurrent === 0) dropBreath(row.id);
        previousHpForVisual = row.hp_current;
        const patch = {};
        if (Number.isInteger(hpCurrent)) patch.hp_current = Math.max(0, Math.min(999, hpCurrent));
        if (Number.isInteger(hpMax)) patch.hp_max = Math.max(0, Math.min(999, hpMax));
        if (Number.isInteger(hpTemp)) patch.hp_temp = Math.max(0, Math.min(999, hpTemp));
        if (Number.isInteger(ac)) patch.ac = Math.max(0, Math.min(40, ac));
        if (Number.isInteger(hpCurrent)) {
          const conditions = parseConditions(row.conditions);
          patch.conditions = JSON.stringify(
            hpCurrent > 0
              ? conditions.filter((condition) => condition !== 'inconsciente')
              : [...new Set([...conditions, 'inconsciente'])]
          );
        }
        if (Object.keys(patch).length) {
          const sets = Object.keys(patch).map((k) => `${k} = ?`).join(', ');
          db.prepare(`UPDATE combatants SET ${sets} WHERE id = ?`).run(...Object.values(patch), row.id);
          const phase = advancePhase(row.id);
          if (phase) postSystemMessage(campaignId, `${row.name} entra en ${phase.name}. ${phase.note}`, { hidden: !enemyInSight(row.map_token_id) });
        }
        if (Number.isInteger(patch.hp_current)) nextHpForVisual = patch.hp_current;
      }
      if (Number.isInteger(previousHpForVisual) && Number.isInteger(nextHpForVisual) && nextHpForVisual > previousHpForVisual) {
        notifyCombatVisual(campaignId, {
          type: 'heal',
          ...(row.character_id ? { characterId: row.character_id } : { mapTokenId: row.map_token_id }),
          value: nextHpForVisual - previousHpForVisual,
        });
      }
      broadcastCombat(campaignId);
      // El HP editado en el tracker también actualiza las barras del tablero
      notifyCampaignMap(campaignId);
      cb?.({ ok: true });
    });

    socket.on('combat:remove', ({ campaignId, combatantId }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (membership?.role !== 'dm') return cb?.({ error: 'Solo el DM puede quitar combatientes' });

      db.prepare('DELETE FROM combatants WHERE id = ? AND campaign_id = ?').run(combatantId, campaignId);
      const table = db.prepare('SELECT combat_turn_id FROM game_tables WHERE campaign_id = ?').get(campaignId);
      if (table?.combat_turn_id === combatantId) {
        db.prepare('UPDATE game_tables SET combat_turn_id = NULL WHERE campaign_id = ?').run(campaignId);
      }
      broadcastCombat(campaignId);
      cb?.({ ok: true });
    });

    socket.on('combat:start', ({ campaignId, rerollAll = true }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (membership?.role !== 'dm') return cb?.({ error: 'Solo el DM puede iniciar el combate' });

      // Arranque fresco: resetea los recursos de todos y tira iniciativa según
      // lo que haya elegido el DM (por todos, o solo por quien no tenga)
      resetDamage(campaignId);
      // Si no queda ningún enemigo en pie de este mapa en el tracker, entran los
      // que están a la vista (los colocados antes de abrir el mapa en la mesa).
      // Con alguno dentro se respeta la lista del DM, que pudo quitar al resto.
      const mapId = getActiveMapId(campaignId) ?? 0;
      const visibleRooms = db.prepare(
        `SELECT 1 FROM combatants c JOIN map_tokens t ON t.id = c.map_token_id JOIN map_rooms r ON r.id = t.room_id
          JOIN map_floors f ON f.id = r.floor_id
         WHERE c.campaign_id = ? AND f.map_id = ? AND c.kind = 'enemigo' AND (c.hp_current IS NULL OR c.hp_current > 0)`
      ).get(campaignId, mapId) ? [] : db
        .prepare('SELECT r.id FROM map_rooms r JOIN map_floors f ON f.id = r.floor_id WHERE f.map_id = ? AND r.revealed = 1')
        .all(mapId);
      if (spawnRoomEnemies(campaignId, visibleRooms.map(({ id }) => id), { startCombat: false }).added) notifyBestiary(campaignId);
      const { rolls, deferred } = activateTurnMode(campaignId, {
        rerollAll: rerollAll !== false,
        deferPj: deferPjInitiative,
      });
      // Primero el estado (para que el cartel ya tenga el orden), luego el
      // aviso: cartel a pantalla + mensaje de chat, igual que el automático
      broadcastCombat(campaignId);
      notifyCombatStarted(campaignId);
      narrateInitiativeRolls(campaignId, rolls);
      if (deferred.length) startInitiativeRitual(campaignId, deferred, () => scheduleEnemyAiTurn(campaignId));
      else scheduleEnemyAiTurn(campaignId);
      cb?.({ ok: true });
    });

    // Avanza al siguiente combatiente por iniciativa, saltando de ronda al
    // dar la vuelta, y resetea sus recursos del turno. Compartido por
    // combat:next (solo DM) y combat:end-turn (el propio jugador o el DM).
    function advanceTurn(campaignId) {
      resetDamage(campaignId);
      const table = db.prepare('SELECT combat_round, combat_turn_id FROM game_tables WHERE campaign_id = ?').get(campaignId);
      if (table?.combat_turn_id && endDragonTurn(table.combat_turn_id)) {
        const { name, map_token_id: tokenId } = db.prepare('SELECT name, map_token_id FROM combatants WHERE id = ?').get(table.combat_turn_id);
        postSystemMessage(campaignId, `${name} se recompone de la caída.`, { hidden: !enemyInSight(tokenId) });
      }
      const endExpirations = table?.combat_turn_id
        ? tickConditionsForTurn(campaignId, table.combat_turn_id, 'end')
        : [];
      if (table?.combat_turn_id) repeatSpellSaves(campaignId, table.combat_turn_id);
      const fluidResult = table?.combat_turn_id
        ? resolveFluidTurnEnd(campaignId, table.combat_turn_id)
        : { changed: false };
      // Un fluido puede volver a aplicar en la misma casilla una condición
      // cuyo temporizador acaba de terminar. En ese caso no anunciamos que
      // «se cae», porque mecánicamente continúa activa por la otra fuente.
      const actualEndExpirations = endExpirations.filter((expiration) => {
        const current = db.prepare('SELECT conditions FROM combatants WHERE id = ?').get(expiration.combatantId);
        return !parseConditions(current?.conditions).includes(expiration.condition);
      });
      const tableAfterFluid = db
        .prepare('SELECT combat_active FROM game_tables WHERE campaign_id = ?')
        .get(campaignId);
      if (!tableAfterFluid?.combat_active) {
        return { ok: true, fluidChanged: fluidResult.changed, expiredConditions: actualEndExpirations };
      }
      // Los agonizantes sí conservan turno para su salvación. Solo se saltan
      // enemigos derrotados y PJs estables o muertos.
      const ordered = orderedCombatants(campaignId);
      const list = ordered.filter(combatantTakesTurn);
      if (list.length === 0) {
        db.prepare('UPDATE game_tables SET combat_turn_id = NULL WHERE campaign_id = ?').run(campaignId);
        return { ok: true, fluidChanged: fluidResult.changed, expiredConditions: actualEndExpirations };
      }

      const currentIdx = ordered.findIndex((combatant) => combatant.id === table?.combat_turn_id);
      let next = list[0];
      let wrapped = currentIdx === -1;
      if (currentIdx !== -1) {
        for (let step = 1; step <= ordered.length; step += 1) {
          const candidateIndex = (currentIdx + step) % ordered.length;
          const candidate = ordered[candidateIndex];
          if (!list.some((combatant) => combatant.id === candidate.id)) continue;
          next = candidate;
          wrapped = currentIdx + step >= ordered.length;
          break;
        }
      }
      const nextRound = (table?.combat_round ?? 1) + (wrapped ? 1 : 0);

      startTurnFor(campaignId, next.id, nextRound);
      return {
        ok: true,
        fluidChanged: fluidResult.changed,
        expiredConditions: actualEndExpirations,
      };
    }

    function enemyTurnContext(campaignId, combatant) {
      const mapId = getActiveMapId(campaignId);
      if (!mapId || !combatant?.map_token_id) return null;
      const attacker = db
        .prepare(
          `SELECT token.*, room.floor_id
           FROM map_tokens token
           JOIN map_rooms room ON room.id = token.room_id
           JOIN map_floors floor ON floor.id = room.floor_id
           WHERE token.id = ? AND floor.map_id = ?`
        )
        .get(combatant.map_token_id, mapId);
      if (!attacker) return null;

      const map = db.prepare('SELECT * FROM maps WHERE id = ?').get(mapId);
      const rooms = db.prepare('SELECT * FROM map_rooms WHERE floor_id = ?').all(attacker.floor_id);
      const doors = db.prepare('SELECT * FROM map_doors WHERE map_id = ?').all(mapId);
      const targets = db
        .prepare(
          `SELECT character.id, character.name,
                  character.hp_current AS hpCurrent, character.hp_max AS hpMax,
                  token.x, token.y, token.altitude, token.room_id AS roomId, room.floor_id AS floorId
           FROM characters character
           JOIN map_character_tokens token
             ON token.character_id = character.id AND token.map_id = ?
           JOIN map_rooms room ON room.id = token.room_id
           WHERE character.campaign_id = ? AND character.hp_current > 0
             AND room.floor_id = ?`
        )
        .all(mapId, campaignId, attacker.floor_id);

      // Solo estorba lo que está a su altura.
      const altitude = attacker.altitude;
      const reach = combatant.primordial_parts ? bodyHeight : 0;
      const blocks = (token) => token.altitude >= altitude && token.altitude <= altitude + reach;
      const occupied = new Set();
      for (const token of db
        .prepare(
          `SELECT token.x, token.y, token.altitude FROM map_tokens token
           JOIN map_rooms room ON room.id = token.room_id
           JOIN map_floors floor ON floor.id = room.floor_id
           WHERE floor.map_id = ? AND room.floor_id = ?`
        )
        .all(mapId, attacker.floor_id)) {
        if (blocks(token)) occupied.add(`${token.x},${token.y}`);
      }
      for (const token of db
        .prepare(
          `SELECT token.x, token.y, token.altitude FROM map_character_tokens token
           JOIN map_rooms room ON room.id = token.room_id
           WHERE token.map_id = ? AND room.floor_id = ?`
        )
        .all(mapId, attacker.floor_id)) {
        if (blocks(token)) occupied.add(`${token.x},${token.y}`);
      }

      const walkable = buildWalkableGrid(rooms, map?.fluid_effects);
      if (altitude > 0) for (const key of walkable.keys()) walkable.set(key, 1);

      return {
        map,
        mapId,
        attacker,
        rooms,
        doors,
        targets,
        occupied,
        walkable,
        walls: buildWallSet(rooms, doors),
        elevation: altitude > 0 ? null : buildElevationMap(rooms),
      };
    }

    // Antes de decidir, el director ajusta la altura: el dragón se posa si puede
    // y cualquier otro volador se pone al nivel de su PJ más cercano.
    function aiAltitude(campaignId, combatant, context) {
      const fly = Math.floor(flySpeedOf(combatant) / 5) - combatant.moved_squares;
      if (fly <= 0) return false;
      const { attacker } = context;
      const nearest = [...context.targets].sort((a, b) => gridDistance(attacker, a) - gridDistance(attacker, b))[0];
      const wanted = combatant.primordial_parts ? 0 : nearest?.altitude ?? 0;
      if (wanted === attacker.altitude || Math.abs(wanted - attacker.altitude) > fly) return false;
      return Boolean(shiftAltitude(campaignId, { kind: 'marcador', id: attacker.id, token: attacker, combatant,
        hp: combatant.hp_current ?? 1 }, wanted).ok);
    }

    // Vuelo corto por encima de los PJ hasta un sitio donde quepa posado.
    function dragonLeap(context, dragon, combatant) {
      const { altitude } = context.attacker;
      const cruise = Math.max(altitude, 3);
      const climb = cruise - altitude + cruise;
      const budget = Math.floor(dragon.flySpeed / 5) - combatant.moved_squares - climb;
      if (budget <= 0) return null;
      const bodies = floorBodies(combatant.campaign_id, context.mapId, context.attacker.floor_id)
        .filter((body) => !(body.kind === 'marcador' && body.id === context.attacker.id));
      const taken = (from) => new Set(bodies.filter((body) => body.altitude >= from && body.altitude <= from + bodyHeight)
        .map((body) => `${body.x},${body.y}`));
      const leap = decideDragonTurn({ ...context, attacker: { ...context.attacker, altitude: cruise },
        occupied: taken(cruise), landing: taken(0) }, dragon, budget);
      if (!leap?.path.length || !(leap.attack || altitude > 0)) return null;
      return { ...leap, moveCost: leap.moveCost + climb, cruise };
    }

    function moveEnemyWithAi(campaignId, combatant, context, decision) {
      if (!decision.moveCost || (!decision.path?.length && decision.facing == null)) return { ok: true, moved: false };
      const destination = decision.destination;
      const room = context.rooms.find(
        (candidate) =>
          destination.x >= candidate.x && destination.x < candidate.x + candidate.width &&
          destination.y >= candidate.y && destination.y < candidate.y + candidate.height
      );
      if (!room) return { ok: false, error: 'La IA no encuentra una sala de destino válida' };
      const spend = trySpendEnemyMovement(campaignId, context.attacker.id, decision.moveCost, { flying: Boolean(decision.cruise) });
      if (!spend.ok) return spend;

      db.prepare('UPDATE map_tokens SET room_id = ?, x = ?, y = ? WHERE id = ?').run(
        room.id,
        destination.x,
        destination.y,
        context.attacker.id
      );
      if (decision.cruise) storeAltitude('marcador', context.attacker, 0);
      if (decision.facing != null) {
        db.prepare("UPDATE combatants SET primordial_parts=json_set(primordial_parts, '$.facing', ?) WHERE id=?")
          .run(decision.facing, combatant.id);
        broadcastCombat(campaignId);
      }
      const positions = decision.path.map((position) => ({
        floorId: context.attacker.floor_id,
        x: position.x,
        y: position.y,
      }));
      resolveFluidMovement({
        campaignId,
        mapId: context.mapId,
        targetKind: 'marcador',
        targetId: context.attacker.id,
        positions: decision.cruise ? positions.slice(-1) : positions,
      });
      resolveHazardMovement({
        campaignId,
        mapId: context.mapId,
        targetKind: 'marcador',
        targetId: context.attacker.id,
        positions: decision.cruise ? positions.slice(-1) : positions,
      });
      touchMap(context.mapId);
      notifyCampaignMap(campaignId);
      postSystemMessage(
        campaignId,
        decision.cruise
          ? `${combatant.name} alza el vuelo y se posa junto a ${decision.target.name}.`
          : decision.facing != null && decision.facing !== primordial(combatant)?.facing
          ? `${combatant.name} gira hacia ${decision.target.name}.`
          : `${combatant.name} avanza ${decision.moveCost} ${decision.moveCost === 1 ? 'casilla' : 'casillas'} hacia ${decision.target.name}.`
      );
      const provoked = positions.length && enemyInSight(context.attacker.id)
        ? queueOpportunityAttacks({
            campaignId,
            moverKind: 'marcador',
            moverMapTokenId: context.attacker.id,
            moverName: combatant.name,
            moverCombatant: db.prepare('SELECT * FROM combatants WHERE id = ?').get(combatant.id),
            floorId: context.attacker.floor_id,
            path: decision.cruise
              ? [{ x: context.attacker.x, y: context.attacker.y, altitude: context.attacker.altitude },
                  ...positions.map((position) => ({ ...position, altitude: decision.cruise })),
                  { ...positions.at(-1), altitude: 0 }]
              : [{ x: context.attacker.x, y: context.attacker.y }, ...positions],
          })
        : [];
      if (provoked.length) broadcastCombat(campaignId);
      return { ok: true, moved: true, provoked };
    }

    // Lo que no se decida a tiempo se deja pasar, para no congelar la mesa.
    async function waitForReactions(campaignId, ids, { pacer, keepActing }) {
      const until = Date.now() + pacer.ms('esperaReaccion');
      const pending = () => ids.filter((id) => getOpportunity(campaignId, id));
      while (Date.now() < until && keepActing() && pending().length) {
        await new Promise((resolve) => { setTimeout(resolve, 150); });
      }
      const expired = pending();
      for (const id of expired) dismissOpportunity(campaignId, id);
      if (expired.length) broadcastCombat(campaignId);
    }

    function publishEnemyRoll(campaignId, roll) {
      const message = insertMessage({
        campaignId,
        userId: null,
        type: 'roll',
        body: JSON.stringify(roll),
      });
      io.to(roomName(campaignId)).emit('chat:new', message);
    }

    async function performEnemyAiAttacks(
      campaignId,
      combatant,
      tokenId,
      data,
      firstAttack,
      firstTarget,
      { pacer, keepActing }
    ) {
      const attacks = normalizeEnemyAttacks(data, jsonValue(combatant.overrides, {}));
      if (!firstAttack || !firstTarget || attacks.length === 0) return { attacks: 0 };
      const plans = buildMultiattackPlans(data);
      const initialPlan = plans.find((plan) =>
        plan.actions.some((entry) => entry.actionName.toLowerCase() === firstAttack.name.toLowerCase())
      );
      let planId = initialPlan?.id ?? null;
      let attackName = firstAttack.name;
      let target = firstTarget;
      let count = 0;

      while (attackName && target && count < 20) {
        if (count > 0) {
          // Multiataque: cada golpe llega a la mesa por separado. Sin esta
          // espera, tres ataques se publicaban en el mismo instante y no había
          // forma de saber cuál había hecho qué daño.
          await pacer.wait('entreAtaques');
          if (!keepActing()) break;
        }
        const currentCombatant = db
          .prepare('SELECT * FROM combatants WHERE id = ? AND campaign_id = ?')
          .get(combatant.id, campaignId);
        if (!currentCombatant || (Number.isInteger(currentCombatant.hp_current) && currentCombatant.hp_current <= 0)) break;
        const normalized = attacks.find((attack) => attack.name.toLowerCase() === attackName.toLowerCase());
        const actionData = monsterAction(primordial(currentCombatant) ?? data, attackName);
        if (!normalized || !actionData) break;
        const liveTarget = db.prepare('SELECT hp_current FROM characters WHERE id = ?').get(target.id);
        if (!liveTarget || liveTarget.hp_current <= 0) break;

        const resolved = resolveCombatTargetFromMarker(
          campaignId,
          tokenId,
          { kind: 'personaje', id: target.id },
          { geometry: normalized.geometry, origins: actionData.action.origins, body: primordial(currentCombatant) }
        );
        if (resolved.error) break;
        const effects = attackEffectsFor(currentCombatant, resolved, {
          melee: !normalized.geometry.ranged,
          manualAdvantage: 'none',
        });
        if (effects.blocked) break;
        const spend = trySpendMonsterAttack(campaignId, currentCombatant.id, {
          actionName: attackName,
          planId,
          plans,
        });
        if (!spend.ok) break;

        const attackLabel = attackNameEs(actionData.name);
        const attackRoll = buildServerD20Roll({
          bonus: normalized.bonus,
          advantage: effects.advantage,
          label: attackLabel,
          actorName: currentCombatant.name,
        });
        const naturalCrit = attackRoll.crit;
        const hit = naturalCrit || (!attackRoll.fumble && attackRoll.total >= resolved.ac);
        const critical = hit && (naturalCrit || effects.autoCrit);
        publishEnemyRoll(
          campaignId,
          rollWithOutcome(
            critical && !naturalCrit ? { ...attackRoll, crit: true, forcedCrit: true } : attackRoll,
            attackOutcome({ hit, crit: critical, fumble: attackRoll.fumble, targetName: resolved.name, ac: resolved.ac, effects })
          )
        );
        emitAttackVisual(campaignId, resolved, {
          hit, roll: attackRoll,
          crit: critical,
          attacker: { token: { id: currentCombatant.map_token_id } },
          weapon: actionData,
        });
        postSystemMessage(
          campaignId,
          hit
            ? `${currentCombatant.name} ataca a ${resolved.name} con ${attackLabel}: impacta${critical ? ' (crítico)' : ''}.`
            : `${currentCombatant.name} ataca a ${resolved.name} con ${attackLabel}: falla${attackRoll.fumble ? ' (pifia)' : ''}.`
        );

        if (hit && normalized.damage.length) {
          const magical = monsterUsesMagicalAttacks(data);
          const damageRoll = buildServerDamageRoll({
            components: normalized.damage.map((component) => ({
              ...component,
              magical,
              silvered: false,
              adamantine: false,
            })),
            crit: critical,
            label: `Daño de ${attackLabel}`,
            actorName: currentCombatant.name,
          });
          publishEnemyRoll(campaignId, damageRoll.roll);
          const applied = applyCombatDamage(campaignId, resolved, damageRoll, {
            source: 'attack',
            critical,
          });
          postSystemMessage(campaignId, applied.body, { detail: applied.log });
          const mapId = getActiveMapId(campaignId);
          if (mapId) touchMap(mapId);
          notifyCampaignMap(campaignId);
        }

        count += 1;
        const remaining = spend.multiattackState?.remaining ?? [];
        attackName = remaining[0]?.actionName ?? null;
        planId = spend.multiattackState?.planId ?? null;
      }
      // Que el último impacto se vea antes de que el turno pase de manos.
      if (count > 0) await pacer.wait('trasAtaque');
      return { attacks: count };
    }

    // Resuelve el turno de un enemigo POR TIEMPOS: se anuncia, camina, respira
    // y ataca, con esperas reales entre cada cosa (services/turnPacing.js). Las
    // reglas y los resultados son los mismos que cuando se resolvía de golpe;
    // lo único que cambia es que ahora el turno se puede seguir con la vista.
    //
    // `keepActing()` se consulta antes de cada tramo: si el DM pausa la IA o
    // termina el combate mientras el enemigo camina, lo que quedaba no se
    // aplica.
    async function runEnemyAiTurn(campaignId, startingRow, { pacer, keepActing }) {
      let combatant = startingRow;
      if (effectsInFlight.has(Number(campaignId))) {
        await effectsInFlight.get(Number(campaignId));
        if (!keepActing()) return { acted: false, reason: 'cancelado durante el gran aliento' };
        combatant = db.prepare('SELECT * FROM combatants WHERE id = ?').get(startingRow.id);
      }
      let context = enemyTurnContext(campaignId, combatant);
      if (!context) return { acted: false, reason: 'sin mapa' };
      const startedAloft = context.attacker.altitude > 0;
      if (context.targets.length && aiAltitude(campaignId, combatant, context)) {
        combatant = db.prepare('SELECT * FROM combatants WHERE id = ?').get(combatant.id);
        context = enemyTurnContext(campaignId, combatant);
      }
      if (!context.targets.length) {
        postSystemMessage(campaignId, `${combatant.name} no encuentra ningún PJ consciente al que atacar.`);
        return { acted: false, reason: 'sin objetivos' };
      }
      const dragon = primordial(combatant);
      const data = dragon ?? monsterData(combatant.monster_index ?? context.attacker.monster_index);
      if (!data) {
        postSystemMessage(campaignId, `${combatant.name} no tiene estadísticas de combate disponibles; la IA pasa su turno.`);
        return { acted: false, reason: 'sin estadísticas' };
      }
      const overrides = jsonValue(combatant.overrides, {});
      const speedFeet = context.attacker.altitude > 0 ? flySpeedOf(combatant) : dragon?.speed ?? (Number.isInteger(overrides.speed)
        ? overrides.speed
        : monsterSpeedFeet(combatant.monster_index) ?? 30);
      const maxMove = Math.max(0, Math.floor(speedFeet / 5) - (combatant.moved_squares ?? 0));
      let decision = bodyPose(dragon) ? decideDragonTurn(
        { ...context, attacker: { ...context.attacker, actionUsed: combatant.action_used } }, dragon, maxMove) : decideEnemyTurn({
        attacker: context.attacker,
        targets: context.targets,
        monsterData: data,
        overrides,
        walkable: context.walkable,
        walls: context.walls,
        elevation: context.elevation,
        rooms: context.rooms,
        doors: context.doors,
        occupied: context.occupied,
        maxMove,
      });
      if (bodyPose(dragon) && dragon.flySpeed && (context.attacker.altitude > 0 || !(decision?.attack || decision?.breath))) {
        decision = dragonLeap(context, dragon, combatant) ?? decision;
      }
      if (!decision) return { acted: false, reason: 'sin jugada' };

      // Primer tiempo: se avisa de quién actúa ANTES de que se mueva nada, para
      // que la mesa pueda mirar al enemigo correcto. Solo viaja el id, que ya es
      // público en el tracker: la posición no, porque revelaría por dónde anda
      // un enemigo que el jugador quizá no ve.
      io.to(roomName(campaignId)).emit('combat:acting', { combatantId: combatant.id });
      await pacer.wait('telegrafia');
      if (!keepActing()) return { acted: false, reason: 'cancelado antes de moverse' };

      if (decision.facing != null) {
        // Durante el aviso puede cambiar la posición de un PJ o quedar inutilizada una pata.
        const current = db.prepare('SELECT * FROM combatants WHERE id=?').get(combatant.id);
        const fresh = enemyTurnContext(campaignId, current);
        if (!fresh?.targets.length || current.primordial_parts !== combatant.primordial_parts ||
            JSON.stringify(fresh.targets) !== JSON.stringify(context.targets) ||
            JSON.stringify([...fresh.occupied]) !== JSON.stringify([...context.occupied])) {
          return { acted: false, reason: 'Ha cambiado la posición de combate' };
        }
      }
      const movement = moveEnemyWithAi(campaignId, combatant, context, decision);
      if (!movement.ok) return { acted: false, reason: movement.error };

      if (movement.moved) {
        // El recorrido dura en función de las casillas del camino: un enemigo
        // que cruza la sala tarda más que uno que da un paso.
        await pacer.wait('caminata', { cells: decision.path?.length ?? 0 });
        if (movement.provoked.length) await waitForReactions(campaignId, movement.provoked, { pacer, keepActing });
        await pacer.wait('trasMovimiento');
        if (!keepActing()) return { acted: true, reason: 'cancelado tras moverse' };
      }

      const stillStanding = db
        .prepare('SELECT hp_current FROM combatants WHERE id = ?')
        .get(combatant.id);
      if (Number.isInteger(stillStanding?.hp_current) && stillStanding.hp_current <= 0) {
        return { acted: movement.moved, reason: 'derrotado durante el movimiento' };
      }
      if (decision.breath) return { acted: Boolean(prepareBreath(campaignId, combatant.id).ok) };
      if (bodyPose(dragon)) {
        // Una maniobra sale a cuenta contra varios PJ. El territorial la usa siempre.
        const scene = dragonScene(campaignId, combatant.id);
        const maneuver = scene && chooseManeuver(scene.token, scene.body, scene.creatures, {
          attackDamage: decision.attack?.expectedDamage ?? 0, bias: maneuverBias(scene.body),
          minFoes: scene.body.personality === 'territorial' ? 1 : 2,
        });
        if (maneuver && performManeuver(campaignId, combatant.id, maneuver, () => trySpendActionForCombatant(campaignId, combatant.id)).ok) {
          await effectsInFlight.get(Number(campaignId));
          return { acted: true };
        }
      }
      const attacks = await performEnemyAiAttacks(
        campaignId,
        combatant,
        context.attacker.id,
        data,
        decision.attack,
        decision.target,
        { pacer, keepActing }
      );
      // En Devastación, contra un grupo, alterna un turno en el aire y otro en tierra.
      const last = keepActing() && dragonScene(campaignId, combatant.id);
      if (last && last.row.hp_current > 0 && last.body.phase === 2 && last.body.group > 1 && !startedAloft &&
          last.token.altitude === 0 && last.body.flySpeed) {
        shiftAltitude(campaignId, { kind: 'marcador', id: last.token.id, token: last.token, combatant: last.row, hp: last.row.hp_current }, 2);
      }
      return { acted: movement.moved || attacks.attacks > 0 };
    }

    function scheduleEnemyAiTurn(campaignId, delay = 700) {
      const key = Number(campaignId);
      if (!Number.isInteger(key) || enemyAiTimers.has(key) || enemyAiRunning.has(key)) return;
      const table = db
        .prepare('SELECT combat_active, combat_turn_id, enemy_ai_enabled FROM game_tables WHERE campaign_id = ?')
        .get(key);
      if (!table?.combat_active) return;
      const adventurers = isSoloCampaign(key) ? orderedCombatants(key).filter((combatant) => combatant.kind === 'pj') : [];
      if (adventurers.length && !adventurers.some(combatantTakesTurn)) {
        // Sin nadie en pie ni tirando contra la muerte, la aventura ha terminado
        publishCombatSummary(key, { result: 'derrota' });
        cancelEnemyAiTurn(key);
        deactivateTurnMode(key);
        postSystemMessage(key, 'La aventura termina en derrota. Puedes reintentarla desde el principio.');
        broadcastCombat(key);
        return;
      }
      if (!table.enemy_ai_enabled || !table.combat_turn_id) return;
      const active = db
        .prepare("SELECT * FROM combatants WHERE id = ? AND campaign_id = ? AND kind = 'enemigo'")
        .get(table.combat_turn_id, key);
      if (!active || (Number.isInteger(active.hp_current) && active.hp_current <= 0)) return;

      enemyAiTimers.set(
        key,
        setTimeout(async () => {
          enemyAiTimers.delete(key);
          enemyAiRunning.add(key);
          // El turno ya no es instantáneo: se comprueba antes de cada tramo que
          // la mesa sigue queriendo esta jugada. Cubre a la vez que el DM pause
          // la IA, que termine el combate y que el turno haya pasado a otro.
          const epoch = enemyAiEpochs.get(key) ?? 0;
          const pacer = createPacer();
          const keepActing = () => {
            if ((enemyAiEpochs.get(key) ?? 0) !== epoch) return false;
            const table = db
              .prepare('SELECT combat_active, combat_turn_id, enemy_ai_enabled FROM game_tables WHERE campaign_id = ?')
              .get(key);
            return Boolean(
              table?.combat_active && table.enemy_ai_enabled && table.combat_turn_id === active.id
            );
          };
          try {
            if (!keepActing()) return;
            await runEnemyAiTurn(key, active, { pacer, keepActing });
            if (keepActing()) {
              await pacer.wait('antesDeCerrar');
              if (keepActing()) {
                const advanced = advanceTurn(key);
                legendaryByAi(key, active.id);
                emitConditionExpirations(key, advanced.expiredConditions);
                if (advanced.fluidChanged) notifyCampaignMap(key);
              }
            }
            broadcastCombat(key);
          } catch (error) {
            console.error('[ia-enemiga] no se pudo resolver el turno', error);
            db.prepare('UPDATE game_tables SET enemy_ai_enabled = 0 WHERE campaign_id = ?').run(key);
            postSystemMessage(
              key,
              isSoloCampaign(key)
                ? 'El director automático se ha pausado por un error. Puedes reanudarlo desde la mesa.'
                : 'La IA enemiga no pudo resolver este turno. El DM conserva el control manual.'
            );
            broadcastCombat(key);
          } finally {
            enemyAiRunning.delete(key);
            scheduleEnemyAiTurn(key);
          }
        }, delay)
      );
    }

    // Secuencia única para cerrar un turno: cambia el activo, publica el
    // tracker, anuncia expiraciones, refresca el mapa cuando haga falta y
    // deja preparada la IA si el siguiente combatiente es suyo.
    function advanceAndPublishTurn(campaignId, { mapChanged = false } = {}) {
      const ended = db.prepare('SELECT combat_turn_id FROM game_tables WHERE campaign_id = ?').get(campaignId)?.combat_turn_id;
      const result = advanceTurn(campaignId);
      if (result.error) return result;
      legendaryByAi(campaignId, ended);
      broadcastCombat(campaignId);
      emitConditionExpirations(campaignId, result.expiredConditions);
      if (mapChanged || result.fluidChanged) notifyCampaignMap(campaignId);
      scheduleEnemyAiTurn(campaignId);
      return result;
    }

    socket.on('combat:next', ({ campaignId }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (membership?.role !== 'dm') return cb?.({ error: 'Solo el DM puede avanzar el turno' });

      const result = advanceAndPublishTurn(campaignId);
      if (result.error) return cb?.(result);
      cb?.({ ok: true });
    });

    // Termina tu propio turno: lo puede pulsar quien tiene el turno (el
    // dueño del PJ activo) o siempre el DM, por si controla el combatiente
    // activo (un enemigo) o el jugador no está disponible.
    socket.on('combat:end-turn', ({ campaignId }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });

      if (membership.role !== 'dm') {
        const table = db.prepare('SELECT combat_turn_id FROM game_tables WHERE campaign_id = ?').get(campaignId);
        const active = table?.combat_turn_id
          ? db.prepare('SELECT * FROM combatants WHERE id = ?').get(table.combat_turn_id)
          : null;
        const owns =
          active?.kind === 'pj' &&
          active.character_id &&
          db.prepare('SELECT 1 FROM characters WHERE id = ? AND user_id = ?').get(active.character_id, user.id);
        if (!owns) return cb?.({ error: 'No es tu turno' });
      }

      const result = advanceAndPublishTurn(campaignId);
      if (result.error) return cb?.(result);
      cb?.({ ok: true });
    });

    // El DM gira al dragón un cuarto de vuelta. Cuesta una casilla y barre el
    // arco con el cuerpo entero, igual que cuando decide el director.
    socket.on('combat:turn-dragon', ({ campaignId, tokenId, dir } = {}, cb) => {
      if (getMembership(campaignId, user.id)?.role !== 'dm') return cb?.({ error: 'Solo el DM controla a los enemigos' });
      const mapId = getActiveMapId(campaignId);
      const token = mapId && db.prepare(`SELECT t.*, r.floor_id FROM map_tokens t JOIN map_rooms r ON r.id = t.room_id
        JOIN map_floors f ON f.id = r.floor_id WHERE t.id = ? AND f.map_id = ?`).get(tokenId, mapId);
      if (!token) return cb?.({ error: 'Marcador no encontrado' });
      const turn = dragonQuarterTurn(db.prepare('SELECT * FROM maps WHERE id = ?').get(mapId), token, dir);
      if (turn.error) return cb?.(turn);
      const spend = trySpendEnemyMovement(campaignId, token.id, 1);
      if (!spend.ok) return cb?.(spend);
      db.prepare("UPDATE combatants SET primordial_parts = json_set(primordial_parts, '$.facing', ?) WHERE map_token_id = ?")
        .run(turn.facing, token.id);
      touchMap(mapId);
      notifyCampaignMap(campaignId);
      broadcastCombat(campaignId);
      cb?.({ ok: true, facing: turn.facing });
    });

    socket.on('combat:dragon-breath', ({ campaignId, combatantId } = {}, cb) => {
      if (getMembership(campaignId, user.id)?.role !== 'dm') return cb?.({ error: 'Solo el DM controla a los enemigos' });
      cb?.(prepareBreath(campaignId, combatantId));
    });

    socket.on('combat:dragon-maneuver', ({ campaignId, combatantId, maneuver } = {}, cb) => {
      if (getMembership(campaignId, user.id)?.role !== 'dm') return cb?.({ error: 'Solo el DM controla a los enemigos' });
      if (!Object.hasOwn(maneuvers, maneuver) || !maneuvers[maneuver].action) return cb?.({ error: 'Maniobra no válida' });
      cb?.(performManeuver(campaignId, combatantId, maneuver, () => trySpendActionForCombatant(campaignId, combatantId)));
    });

    // Ajustes del encuentro. Con `preview` solo devuelve qué ocuparía.
    socket.on('combat:dragon-config', ({ campaignId, combatantId, size, group, personality, preview = false } = {}, cb) => {
      if (getMembership(campaignId, user.id)?.role !== 'dm') return cb?.({ error: 'Solo el DM configura a los enemigos' });
      const scene = dragonScene(campaignId, combatantId);
      if (!scene) return cb?.({ error: 'Este enemigo no es un Primordial del tablero' });
      const { body, token, row, mapId } = scene;
      if (size !== undefined && size !== body.size) {
        const pose = bodyPose({ ...body, size });
        if (!Object.hasOwn(dragonSizes, size)) return cb?.({ error: 'Tamaño no válido' });
        const fits = dragonFitsAt(db.prepare('SELECT * FROM maps WHERE id = ?').get(mapId), token, { ...body, size });
        if (preview) return cb?.({ ok: true, fits, cells: pose.all.map(({ x, y }) => ({ x: token.x + x, y: token.y + y })) });
        if (body.breath?.cells) return cb?.({ error: 'No puede cambiar de tamaño mientras prepara el gran aliento' });
        if (!fits) return cb?.({ error: 'Con ese tamaño no cabe donde está' });
      }
      if (preview) return cb?.({ ok: true, fits: true, cells: [] });
      const result = configureDragon(row.id, { size, group, personality });
      if (result.error) return cb?.(result);
      syncBossResources(row.id);
      touchMap(mapId);
      notifyCampaignMap(campaignId);
      broadcastCombat(campaignId);
      cb?.({ ok: true });
    });

    socket.on('combat:altitude', ({ campaignId, characterId, tokenId, altitude } = {}, cb) => {
      const membership = getMembership(campaignId, user.id);
      const isDm = membership?.role === 'dm';
      const kind = characterId != null ? 'personaje' : 'marcador';
      const resolved = membership && resolveCombatDamageTarget(campaignId, { kind, id: characterId ?? tokenId });
      if (!resolved || resolved.error) return cb?.({ error: 'Esa ficha no está en el tablero' });
      if (!isDm && resolved.character?.user_id !== user.id) return cb?.({ error: 'Solo puedes mover tu propio personaje' });
      const combatant = resolved.combatant ?? db
        .prepare("SELECT * FROM combatants WHERE campaign_id = ? AND kind = 'pj' AND character_id = ?").get(campaignId, characterId ?? null);
      const result = shiftAltitude(campaignId, { kind, id: characterId ?? resolved.token.id, token: resolved.token, combatant,
        hp: resolved.character?.hp_current ?? combatant?.hp_current ?? 1 }, altitude, { free: isDm && kind === 'personaje' });
      if (result.error) return cb?.({ error: result.error });
      cb?.({ ok: true, altitude: result.altitude });
      if (kind === 'personaje') reactToMovement(campaignId, result.provoked);
    });

    // Objetos mágicos, transformaciones y demás fuentes que decide el DM.
    socket.on('combat:grant-flight', ({ campaignId, combatantId, feet } = {}, cb) => {
      if (getMembership(campaignId, user.id)?.role !== 'dm') return cb?.({ error: 'Solo el DM concede el vuelo' });
      const row = db.prepare('SELECT * FROM combatants WHERE id = ? AND campaign_id = ?').get(combatantId, campaignId);
      if (!row || row.primordial_parts) return cb?.({ error: 'Combatiente no válido' });
      if (!Number.isInteger(feet) || feet < 0 || feet > 120 || feet % 5) return cb?.({ error: 'La velocidad debe ser un múltiplo de 5 entre 0 y 120 pies' });
      grantFlight(row.id, feet);
      postSystemMessage(campaignId, feet ? `${row.name} puede volar ${feet} pies.` : `${row.name} deja de poder volar.`,
        { hidden: row.kind !== 'pj' && !enemyInSight(row.map_token_id) });
      broadcastCombat(campaignId);
      cb?.({ ok: true });
    });

    // Marca a mano un recurso del turno como gastado: la acción adicional
    // (solo en tu turno) o la reacción (una por ronda). Las oportunidades y
    // los conjuros también la consumen solos, pero el control manual se conserva.
    socket.on('combat:use-resource', ({ campaignId, combatantId, resource }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });

      const row = db.prepare('SELECT * FROM combatants WHERE id = ? AND campaign_id = ?').get(combatantId, campaignId);
      if (!row) return cb?.({ error: 'Combatiente no encontrado' });

      if (membership.role !== 'dm') {
        const owns =
          row.kind === 'pj' &&
          row.character_id &&
          db.prepare('SELECT 1 FROM characters WHERE id = ? AND user_id = ?').get(row.character_id, user.id);
        if (!owns) return cb?.({ error: 'Ese combatiente no es tuyo' });
      }

      const result =
        resource === 'reaccion'
          ? tryUseReaction(campaignId, row.id)
          : resource === 'adicional'
            ? tryUseBonusAction(campaignId, row.id)
            : { ok: false, error: 'Recurso no válido' };
      if (!result.ok) return cb?.(result);
      if (resource === 'reaccion') clearOpportunitiesForAttacker(row.id);

      const note = insertMessage({
        campaignId,
        userId: user.id,
        type: 'system',
        body:
          resource === 'reaccion'
            ? `${row.name} usa su reacción.`
            : `${row.name} usa su acción adicional.`,
      });
      io.to(roomName(campaignId)).emit('chat:new', note);
      broadcastCombat(campaignId);
      cb?.({ ok: true });
    });

    // Acción especial del turno que gasta la acción: Correr (dobla el
    // movimiento), Esquivar (ya altera ataques) o Destrabarse. La puede
    // lanzar el dueño del PJ activo o el DM (controla enemigos/ausentes).
    socket.on('combat:special-action', ({ campaignId, combatantId, kind, targetId = null }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });

      const row = db.prepare('SELECT * FROM combatants WHERE id = ? AND campaign_id = ?').get(combatantId, campaignId);
      if (!row) return cb?.({ error: 'Combatiente no encontrado' });
      if (membership.role !== 'dm') {
        const owns =
          row.kind === 'pj' &&
          row.character_id &&
          db.prepare('SELECT 1 FROM characters WHERE id = ? AND user_id = ?').get(row.character_id, user.id);
        if (!owns) return cb?.({ error: 'Ese combatiente no es tuyo' });
      }

      const result = trySpecialAction(campaignId, row.id, kind, { targetId });
      if (!result.ok) return cb?.(result);

      const verb =
        kind === 'correr'
          ? 'corre'
          : kind === 'esquivar'
            ? 'se prepara para esquivar'
            : kind === 'ayudar'
              ? `ayuda a ${result.target.name}`
              : 'se destraba';
      const note = insertMessage({ campaignId, userId: user.id, type: 'system', body: `${row.name} ${verb}.` });
      io.to(roomName(campaignId)).emit('chat:new', note);
      broadcastCombat(campaignId);
      cb?.({ ok: true });
    });

    // Recursos de clase que se activan en la mesa. Indomable no pasa por aquí:
    // se ofrece solo al fallar una salvación.
    socket.on('combate:recurso-clase', ({ campaignId, characterId, resource, option, amount, targetId, level, slots }, cb) => {
      const membership = getMembership(campaignId, user.id);
      const character = membership && db
        .prepare("SELECT id, user_id FROM characters WHERE id = ? AND campaign_id = ? AND kind = 'pj'").get(characterId, campaignId);
      if (!character) return cb?.({ error: 'Personaje no encontrado en esta campaña' });
      if (membership.role !== 'dm' && character.user_id !== user.id) return cb?.({ error: 'Ese personaje no es tuyo' });
      if (resource === 'inspiracion-recibida') return cb?.(rollInspiration(user.id, character.id));
      if (resource === 'furia' && option === 'terminar') return cb?.(endRage(user.id, character.id));
      cb?.(useClassResource(user.id, { characterId: character.id, resource, option, amount, targetId, level, slots }));
    });

    // Pone o quita una condición de combate a un combatiente (envenenado,
    // derribado…). Solo el DM: es su llamada narrativa. Persiste entre turnos.
    // Marca o levanta la concentración. A diferencia de las condiciones (que
    // gestiona solo el DM), quien concentra suele ser un PJ y es su jugador
    // quien sabe lo que acaba de lanzar: puede marcarlo él mismo.
    socket.on('combat:set-concentration', ({ campaignId, combatantId, spell }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });

      const row = db
        .prepare('SELECT * FROM combatants WHERE id = ? AND campaign_id = ?')
        .get(combatantId, campaignId);
      if (!row) return cb?.({ error: 'Combatiente no encontrado' });

      if (membership.role !== 'dm') {
        if (row.kind !== 'pj' || !row.character_id) return cb?.({ error: 'No puedes concentrar por este combatiente' });
        const char = db.prepare('SELECT user_id FROM characters WHERE id = ?').get(row.character_id);
        if (!char || char.user_id !== user.id) return cb?.({ error: 'No puedes concentrar por este combatiente' });
      }

      const previous = row.concentration_spell;
      const result = setConcentration(campaignId, combatantId, spell);
      if (!result.ok) return cb?.(result);

      if (result.spell && result.spell !== previous) {
        postSystemMessage(campaignId, `${row.name} empieza a concentrarse en ${result.spell}.`);
      } else if (!result.spell && previous) {
        postSystemMessage(campaignId, `${row.name} deja de concentrarse en ${previous}.`);
      }
      broadcastCombat(campaignId);
      cb?.({ ok: true, spell: result.spell });
    });

    // Salvación de concentración: la tira el SERVIDOR (1d20 + CON, con
    // competencia si la ficha la tiene) y decide, igual que percepción o
    // caída. Quien concentra no elige su propio resultado.
    socket.on('combat:concentration-save', ({ campaignId, combatantId, dc }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });

      const row = db
        .prepare('SELECT * FROM combatants WHERE id = ? AND campaign_id = ?')
        .get(combatantId, campaignId);
      if (!row) return cb?.({ error: 'Combatiente no encontrado' });
      if (!row.concentration_spell) return cb?.({ error: 'Ese combatiente no está concentrando' });

      if (membership.role !== 'dm') {
        if (row.kind !== 'pj' || !row.character_id) return cb?.({ error: 'No puedes tirar por este combatiente' });
        const char = db.prepare('SELECT user_id FROM characters WHERE id = ?').get(row.character_id);
        if (!char || char.user_id !== user.id) return cb?.({ error: 'No puedes tirar por este combatiente' });
      }

      const targetDc = Number.isInteger(dc) && dc >= 10 && dc <= 40 ? dc : 10;
      // Si el jugador ya tiene la salvación pendiente, el botón la adelanta en
      // vez de tirar otra distinta (Fase 4c).
      const pendingSave = row.character_id
        ? pendingRolls.buscar(campaignId, { characterId: row.character_id, tipo: 'concentracion' })
        : null;
      if (pendingSave) {
        const resolvedPending = pendingRolls.resolver(pendingSave.id, { userId: user.id, isDm: membership.role === 'dm' });
        return cb?.(resolvedPending.error ? resolvedPending : { ok: true, pending: true });
      }
      const character = row.character_id
        ? db.prepare('SELECT * FROM characters WHERE id = ?').get(row.character_id)
        : null;
      const roll = buildConcentrationRoll(row, character);
      const outcome = postConcentrationRoll(campaignId, row, roll, targetDc, user.id);
      if (outcome.held || !character || !resourceLeft(character.id, 'indomable')) settleConcentration(campaignId, row, roll, outcome, targetDc);
      else {
        offerIndomitable({
          campaignId, character, etiqueta: `Concentración en ${row.concentration_spell}`, caracteristica: 'con',
          tirar: () => buildConcentrationRoll(row, character),
          recuperar: { tipo: 'concentracion', combatantId: row.id, dc: targetDc, roll },
        }).then((again) => settleConcentration(
          campaignId, row, again ?? roll, again ? postConcentrationRoll(campaignId, row, again, targetDc, user.id) : outcome, targetDc
        ));
      }
      cb?.({ ok: true, held: outcome.held, total: roll.total, dc: targetDc });
    });

    socket.on('combat:toggle-condition', ({ campaignId, combatantId, condition, duration, timing }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (membership?.role !== 'dm') return cb?.({ error: 'Solo el DM gestiona las condiciones' });

      const result = toggleCondition(campaignId, combatantId, condition, { duration, timing });
      if (!result.ok) return cb?.(result);
      broadcastCombat(campaignId);
      cb?.({ ok: true, conditions: result.conditions });
    });

    // Salvación de muerte de un PJ a 0 PG: el cliente tira un d20 (sin
    // modificador salvo rasgos que la mesa aplique) y el servidor decide según
    // las reglas 5e. La puede tirar el dueño del PJ o el DM.
    socket.on('combat:death-save', ({ campaignId, combatantId, roll, d20 }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });

      const row = db
        .prepare("SELECT * FROM combatants WHERE id = ? AND campaign_id = ? AND kind = 'pj'")
        .get(combatantId, campaignId);
      if (!row) return cb?.({ error: 'Combatiente no encontrado' });
      if (membership.role !== 'dm') {
        const owns =
          row.character_id &&
          db.prepare('SELECT 1 FROM characters WHERE id = ? AND user_id = ?').get(row.character_id, user.id);
        if (!owns) return cb?.({ error: 'Ese personaje no es tuyo' });
      }

      const character = db.prepare('SELECT * FROM characters WHERE id = ?').get(row.character_id);
      if (!character || character.hp_current > 0) {
        return cb?.({ error: 'Ese personaje no está agonizando' });
      }
      if (row.death_state === DEATH_STATES.STABLE) {
        return cb?.({ error: 'Ese personaje ya está estable' });
      }
      if (row.death_state === DEATH_STATES.DEAD) return cb?.({ error: 'Ese personaje ya ha muerto' });
      if (row.death_state !== DEATH_STATES.DYING) return cb?.({ error: 'Ese personaje no está agonizando' });

      const table = db
        .prepare('SELECT combat_active, combat_turn_id, combat_round FROM game_tables WHERE campaign_id = ?')
        .get(campaignId);
      if (!table?.combat_active || table.combat_turn_id !== row.id) {
        return cb?.({ error: 'La salvación de muerte se tira durante el turno del personaje' });
      }
      if (row.death_save_round === table.combat_round) {
        return cb?.({ error: 'Ya se ha tirado la salvación de muerte de este turno' });
      }

      // Veredicto de la salvación de muerte: CD 10, sin objetivo que revelar;
      // el 20 y el 1 naturales tienen su propio sello.
      const publishDeathRoll = (shown, die, outcome) => {
        const deathOutcome = {
          tipo: 'muerte',
          objetivo: row.name,
          contra: { etiqueta: 'CD', valor: 10 },
          resultado: outcome === 'revive' ? 'critico' : die === 1 ? 'pifia' : ['exito', 'estable'].includes(outcome) ? 'supera' : 'no-supera',
        };
        postRollMessage(campaignId, rollWithOutcome(shown, deathOutcome), { userId: user.id });
      };

      // Apunta el resultado, lo cuenta y pasa el turno. `shown`, la tirada que
      // falta por enseñar.
      const settleDeathSave = (die, shown) => {
        const result = recordDeathSave(campaignId, row.id, die);
        if (!result.ok) return result;

        // Con un 20 natural el personaje recupera 1 PG (vuelve en sí). En ese
        // caso conserva el turno para poder actuar; es la excepción deliberada
        // al avance automático de la salvación de muerte.
        if (result.outcome === 'revive') {
          db.prepare("UPDATE characters SET hp_current = 1, updated_at = datetime('now') WHERE id = ?").run(row.character_id);
        }

        if (shown) publishDeathRoll(shown, die, result.outcome);

        const bodies = {
          revive: `${row.name} saca un 20 natural en su salvación de muerte y vuelve en sí con 1 PG.`,
          estable: `${row.name} logra su tercera salvación de muerte y se estabiliza.`,
          exito: `${row.name} supera una salvación de muerte (${result.successes}/3).`,
          fallo: `${row.name} falla una salvación de muerte (${result.failures}/3).`,
          muere: `${row.name} falla su tercera salvación de muerte y muere.`,
        };
        const note = insertMessage({ campaignId, userId: user.id, type: 'system', body: bodies[result.outcome] });
        io.to(roomName(campaignId)).emit('chat:new', note);

        const mapId = getActiveMapId(campaignId);
        if (mapId) touchMap(mapId);
        if (result.outcome === 'revive') {
          notifyCampaignMap(campaignId);
          broadcastCombat(campaignId);
          return { ok: true, outcome: result.outcome, turnAdvanced: false };
        }

        // Si el turno ya ha pasado mientras decidía, no se avanza dos veces.
        const turnId = db.prepare('SELECT combat_turn_id FROM game_tables WHERE campaign_id = ?').get(campaignId)?.combat_turn_id;
        if (turnId !== row.id) {
          broadcastCombat(campaignId);
          return { ok: true, outcome: result.outcome, turnAdvanced: false };
        }
        const advanceResult = advanceAndPublishTurn(campaignId, { mapChanged: true });
        return {
          ok: true,
          outcome: result.outcome,
          turnAdvanced: !advanceResult.error,
          turnError: advanceResult.error,
        };
      };

      const die = Number.isInteger(d20) ? d20 : Math.round(Number(roll?.total)) || 1;
      if (die >= 10 || !resourceLeft(character.id, 'indomable')) return cb?.(settleDeathSave(die, roll));

      // Falla con Indomable disponible: se enseña la tirada, se bloquea otra en
      // este turno y el fallo no cuenta hasta que decida.
      db.prepare('UPDATE combatants SET death_save_round = ? WHERE id = ?').run(table.combat_round, row.id);
      if (roll) publishDeathRoll(roll, die, 'fallo');
      broadcastCombat(campaignId);
      cb?.({ ok: true, outcome: 'pendiente', turnAdvanced: false });
      offerIndomitable({
        campaignId, character, etiqueta: 'Salvación de muerte',
        tirar: () => buildServerD20Roll({ label: 'Salvación de muerte', actorName: row.name }),
        recuperar: { tipo: 'muerte', combatantId: row.id, die },
      }).then((again) => {
        // Pudieron curarlo o rematarlo mientras decidía.
        const now = db.prepare('SELECT death_state FROM combatants WHERE id = ?').get(row.id);
        if (now?.death_state !== DEATH_STATES.DYING) return;
        settleDeathSave(again ? again.groups[0].results[0].kept : die, again);
      });
    });

    // Alterna entre modo por turnos (bloquea movimiento/acción fuera de tu
    // turno) y modo libre (sin restricciones), sin vaciar el tracker.
    // `rerollAll` solo se mira al ENCENDER el modo por turnos: true tira por
    // todos, false respeta a quien ya tenga iniciativa propia. Lo elige el DM
    // en el diálogo de la mesa; el valor por defecto conserva el
    // comportamiento histórico (tirar por todos).
    socket.on('combat:toggle-mode', ({ campaignId, rerollAll = true }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (membership?.role !== 'dm') return cb?.({ error: 'Solo el DM puede cambiar el modo de la mesa' });

      const table = db.prepare('SELECT combat_active FROM game_tables WHERE campaign_id = ?').get(campaignId);
      const turningOn = !table?.combat_active;
      resetDamage(campaignId);

      let body;
      let rolls = [];
      let deferred = [];
      if (turningOn) {
        ({ rolls, deferred } = activateTurnMode(campaignId, {
          rerollAll: rerollAll !== false,
          deferPj: deferPjInitiative,
        }));
        body = 'Modo por turnos activado: movimiento y acciones solo en tu turno.';
      } else {
        deactivateTurnMode(campaignId);
        pendingRolls.cancelar(campaignId, { tipos: ['iniciativa'] });
        body = 'Modo libre: movimiento y acciones sin restricción de turno.';
      }
      const note = insertMessage({ campaignId, userId: user.id, type: 'system', body });
      io.to(roomName(campaignId)).emit('chat:new', note);
      broadcastCombat(campaignId);
      // Cartel de aviso tras difundir el estado, para que ya tenga el orden
      if (turningOn) io.to(roomName(campaignId)).emit('combat:started');
      narrateInitiativeRolls(campaignId, rolls);
      if (turningOn && deferred.length) {
        startInitiativeRitual(campaignId, deferred, () => scheduleEnemyAiTurn(campaignId));
      }
      else if (turningOn) scheduleEnemyAiTurn(campaignId);
      else cancelEnemyAiTurn(campaignId);
      cb?.({ ok: true, active: turningOn });
    });

    // Automatización optativa y reversible. Solo cambia quién resuelve los
    // turnos de enemigos; todas las reglas, tiradas y daños siguen pasando por
    // las mismas validaciones del servidor que cuando los controla el DM.
    socket.on('combat:set-enemy-ai', ({ campaignId, enabled }, cb) => {
      const membership = getMembership(campaignId, user.id);
      const campaign = db
        .prepare('SELECT dm_user_id, solo_mode FROM campaigns WHERE id = ?')
        .get(campaignId);
      const ownsSoloGame = Boolean(
        membership && campaign?.solo_mode && campaign.dm_user_id === user.id
      );
      if (membership?.role !== 'dm' && !ownsSoloGame) {
        return cb?.({ error: 'No puedes controlar el director automático de esta partida' });
      }
      if (typeof enabled !== 'boolean') return cb?.({ error: 'Estado de IA no válido' });

      db.prepare('UPDATE game_tables SET enemy_ai_enabled = ? WHERE campaign_id = ?').run(
        enabled ? 1 : 0,
        campaignId
      );
      if (enabled) scheduleEnemyAiTurn(campaignId, 350);
      else cancelEnemyAiTurn(campaignId);
      postSystemMessage(
        campaignId,
        enabled
          ? campaign?.solo_mode
            ? 'Director automático reanudado.'
            : 'IA enemiga activada.'
          : campaign?.solo_mode
            ? 'Director automático pausado.'
            : 'IA enemiga pausada: el DM recupera el control.'
      );
      broadcastCombat(campaignId);
      cb?.({ ok: true, enabled });
    });

    // Cuántas iniciativas conservaría "respetar las existentes": el diálogo
    // del DM lo necesita para no ofrecer una opción que no cambia nada.
    socket.on('combat:initiative-summary', ({ campaignId }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (membership?.role !== 'dm') return cb?.({ error: 'Solo el DM' });
      cb?.({ ok: true, ...initiativeSummary(campaignId) });
    });

    socket.on('combat:reward', ({ campaignId, tokenId, characterId } = {}, cb) => {
      if (getMembership(campaignId, user.id)?.role !== 'dm') return cb?.({ error: 'Solo el DM puede repartir el botín' });
      const ids = unclaimed.get(Number(campaignId));
      if (!ids?.has(tokenId) || combatIsActive(campaignId) || !Number.isInteger(characterId)) {
        return cb?.({ error: 'Este reparto ya no está disponible' });
      }
      const target = db.prepare("SELECT id, user_id, name FROM characters WHERE id=? AND kind='pj' AND campaign_id=? AND status='complete'").get(characterId, campaignId);
      const activeMapId = getActiveMapId(campaignId);
      const marker = db.prepare(`SELECT t.*, r.floor_id FROM map_tokens t JOIN map_rooms r ON r.id=t.room_id JOIN map_floors f ON f.id=r.floor_id
        WHERE t.id=? AND t.kind='objeto' AND t.hidden=0 AND f.map_id=?`).get(tokenId, activeMapId);
      if (!target || !marker) return cb?.({ error: 'El destinatario o el botín ya no está disponible' });
      const transfer = lootMarkerInto(tokenId, characterId);
      if (!transfer.ok) return cb?.({ error: transfer.error });
      ids.delete(tokenId);
      const activeMap = activeMapId ? getMap(campaignId, activeMapId) : null;
      const restrictChat = activeMap?.vision_mode === 'individual';
      postSystemMessage(
        campaignId,
        target.name + ' recibe ' + transfer.looted.map((item) => item.name + ' ×' + item.qty).join(', ') + '.',
        restrictChat ? { hidden: true, userId: target.user_id } : undefined
      );
      broadcastLootReveal(campaignId, {
        map: activeMap,
        token: marker,
        actorUserId: target.user_id,
        recipientName: target.name,
        items: transfer.details,
        source: 'recompensa',
      });
      notifyCampaignMap(campaignId);
      cb?.({ ok: true });
    });

    socket.on('combat:end', ({ campaignId, result = 'neutral' }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (membership?.role !== 'dm') return cb?.({ error: 'Solo el DM puede terminar el combate' });

      // El resumen sale antes de vaciar el tracker (Fase 4, añadido)
      if (!['victoria', 'derrota', 'neutral'].includes(result)) return cb?.({ error: 'Resultado no válido' });
      publishCombatSummary(campaignId, { result });
      // Los enemigos derrotados conservan su fila, como tras una victoria: así
      // el próximo combate no los vuelve a levantar.
      db.prepare(
        `DELETE FROM combatants WHERE campaign_id = ?
          AND NOT (kind = 'enemigo' AND map_token_id IS NOT NULL AND hp_current IS NOT NULL AND hp_current <= 0)`
      ).run(campaignId);
      db.prepare(
        'UPDATE game_tables SET combat_active = 0, combat_round = 1, combat_turn_id = NULL WHERE campaign_id = ?'
      ).run(campaignId);
      cancelEnemyAiTurn(campaignId);
      // Sin combate, una iniciativa o una concentración pendientes ya no significan nada
      pendingRolls.cancelar(campaignId, { tipos: ['iniciativa', 'concentracion'] });

      const note = insertMessage({ campaignId, userId: user.id, type: 'system', body: 'El combate ha terminado' });
      io.to(roomName(campaignId)).emit('chat:new', note);
      broadcastCombat(campaignId);
      cb?.({ ok: true });
    });

    // El movimiento ya ha sucedido cuando aparece esta ventana: 5e deja al
    // dueño decidir si gasta su reacción. La tirada y el daño se resuelven
    // enteramente en servidor porque la casilla que disparó la oportunidad
    // y las opciones legales quedaron auditadas al confirmar el camino.
    socket.on('combat:opportunity', ({ campaignId, opportunityId, attackId, accept = true }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });

      const opportunity = getOpportunity(campaignId, opportunityId);
      if (!opportunity) return cb?.({ error: 'La oportunidad ya no está disponible' });
      const attacker = db
        .prepare('SELECT * FROM combatants WHERE id = ? AND campaign_id = ?')
        .get(opportunity.attacker_combatant_id, campaignId);
      if (!attacker) {
        dismissOpportunity(campaignId, opportunityId);
        broadcastCombat(campaignId);
        return cb?.({ error: 'El atacante ya no está en combate' });
      }
      const ownsAttacker =
        attacker.kind === 'pj' &&
        attacker.character_id &&
        Boolean(
          db.prepare('SELECT 1 FROM characters WHERE id = ? AND user_id = ?').get(attacker.character_id, user.id)
        );
      if (membership.role !== 'dm' && !ownsAttacker) {
        return cb?.({ error: 'Esa reacción no te pertenece' });
      }

      if (!accept) {
        dismissOpportunity(campaignId, opportunityId);
        broadcastCombat(campaignId);
        return cb?.({ ok: true, declined: true });
      }

      const option = opportunity.attacks.find((candidate) => candidate.id === attackId);
      if (!option) return cb?.({ error: 'Ataque de oportunidad no válido' });
      cb?.(strikeOpportunity({
        campaignId, opportunity, attacker, option, userId: user.id, isDm: membership.role === 'dm',
      }));
    });

    // Apuntado visible: mientras alguien coloca una plantilla o elige objetivo,
    // el resto de la mesa ve su mira en el tablero. Es información puramente
    // visual (el conjuro se resuelve entero al lanzarlo), así que solo se
    // comprueba que quien apunta maneje ese personaje y se recortan las
    // casillas; nada de lo que llega aquí influye en ninguna regla.
    let lastAimAt = 0;
    socket.on('combate:apuntar', (payload) => {
      const { campaignId, characterId, clear, floorId, origin, aim, cells, valid, spellName, element } = payload ?? {};
      const now = Date.now();
      if (now - lastAimAt < 50) return;
      lastAimAt = now;
      const membership = getMembership(campaignId, user.id);
      if (!membership) return;
      const character = db
        .prepare('SELECT id, name, user_id FROM characters WHERE id = ? AND campaign_id = ?')
        .get(characterId, campaignId);
      if (!character) return;
      if (membership.role !== 'dm' && character.user_id !== user.id) return;

      if (clear) {
        socket.to(roomName(campaignId)).emit('combate:apuntando', { casterId: character.id, clear: true });
        return;
      }
      const cleanCell = (value) =>
        Number.isInteger(value?.x) && Number.isInteger(value?.y) ? { x: value.x, y: value.y } : null;
      const cleanAim = cleanCell(aim);
      if (!cleanAim) return;
      socket.to(roomName(campaignId)).emit('combate:apuntando', {
        casterId: character.id,
        casterName: character.name,
        floorId: Number.isInteger(floorId) ? floorId : null,
        origin: cleanCell(origin),
        aim: cleanAim,
        cells: (Array.isArray(cells) ? cells : []).map(cleanCell).filter(Boolean).slice(0, 400),
        valid: valid !== false,
        spellName: typeof spellName === 'string' ? spellName.slice(0, 60) : '',
        element: typeof element === 'string' ? element.slice(0, 20) : null,
      });
    });

    // Conjuros lanzados desde el tablero: el cliente solo elige conjuro,
    // centro/dirección y espacio. Alcance, visión, objetivos de la plantilla,
    // CA, salvaciones y daño salen de la ficha y del SRD en el servidor.
    // Asíncrono desde la Fase 4c: las salvaciones de los PJ afectados esperan a
    // que cada jugador pulse «Tirar» (u ocho segundos). El conjuro se resuelve
    // UNA vez, con todas las salvaciones dentro.
    socket.on('combate:lanzar-conjuro', (payload, cb) => {
      castBoardSpell(payload ?? {}, cb).catch((error) => {
        console.error('[conjuros] error al resolver un conjuro:', error);
        cb?.({ error: 'No se pudo resolver el conjuro' });
      });
    });

    async function castBoardSpell({ campaignId, characterId, spellIndex, aim, target, slotLevel, replaceConcentration: replace }, cb) {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });
      const character = db
        .prepare('SELECT * FROM characters WHERE id = ? AND campaign_id = ?')
        .get(characterId, campaignId);
      if (!character) return cb?.({ error: 'Personaje no encontrado en esta campaña' });
      if (membership.role !== 'dm' && character.user_id !== user.id) {
        return cb?.({ error: 'Solo puedes lanzar con tu propio personaje' });
      }
      if (
        wearingUnproficientArmor({
          kind: character.kind,
          inventory: JSON.parse(character.inventory || '[]'),
          armor_proficiencies: JSON.parse(character.armor_proficiencies || '[]'),
        })
      ) {
        return cb?.({ error: 'Llevas armadura sin competencia: no puedes lanzar conjuros mientras la lleves.' });
      }
      const spellResult = spellDataForCharacter(character, spellIndex);
      if (spellResult.error) return cb?.(spellResult);
      const data = { ...spellResult.data, name: spellResult.known.name ?? spellResult.data.name };
      const slot = chooseSlot(character, Number(data.level) || 0, slotLevel);
      if (slot.error) return cb?.({ error: slot.error });
      const requestedSlot = slot.level;

      const mapId = getActiveMapId(campaignId);
      const attackerToken = mapId
        ? db
            .prepare(
              `SELECT token.*, room.floor_id FROM map_character_tokens token
               JOIN map_rooms room ON room.id = token.room_id
               WHERE token.map_id = ? AND token.character_id = ?`
            )
            .get(mapId, character.id)
        : null;
      if (!attackerToken) return cb?.({ error: 'Tu personaje no está en el tablero' });

      const area = spellArea(data);
      const healing = isBoardHealing(data, spellIndex);
      const massHealing = healing && /^mass-/.test(spellIndex);
      let targets = [];
      let targetForAttack = null;
      let aimCell;
      let areaCells = [];
      if (area) {
        if (!Number.isInteger(aim?.x) || !Number.isInteger(aim?.y)) {
          return cb?.({ error: 'Elige un centro o una dirección para el conjuro' });
        }
        // La altura del centro la elige quien lanza al apuntar a una criatura.
        aimCell = { x: aim.x, y: aim.y,
          altitude: Number.isInteger(aim.altitude) ? Math.max(0, Math.min(maxAltitude, aim.altitude)) : 0 };
        const rooms = db.prepare('SELECT * FROM map_rooms WHERE floor_id = ?').all(attackerToken.floor_id);
        const liesOnFloor = rooms.some(
          (room) =>
            aimCell.x >= room.x && aimCell.x < room.x + room.width &&
            aimCell.y >= room.y && aimCell.y < room.y + room.height
        );
        if (!liesOnFloor) return cb?.({ error: 'El centro del conjuro debe estar sobre el tablero' });
        const doors = db.prepare('SELECT * FROM map_doors WHERE map_id = ?').all(mapId);
        const sight = hasLineOfSight({
          rooms,
          doors,
          from: { x: attackerToken.x, y: attackerToken.y },
          to: aimCell,
        });
        const aimCheck = spellAimValidation(
          data,
          { x: attackerToken.x, y: attackerToken.y, altitude: attackerToken.altitude },
          aimCell,
          sight
        );
        if (!aimCheck.ok) return cb?.({ error: aimCheck.error });
        areaCells = spellAreaCells({
          origin: { x: attackerToken.x, y: attackerToken.y },
          aim: aimCell,
          area,
          self: aimCheck.range === 0,
        });
        targets = spellAreaTargets(campaignId, attackerToken, areaCells, {
          isDm: membership.role === 'dm',
          height: aimCheck.range === 0 ? attackerToken.altitude : aimCell.altitude,
          size: area.size,
        });
        if (healing) targets = massHealingTargets(campaignId, attackerToken, targets);
      } else if (massHealing) {
        const rooms = db.prepare('SELECT * FROM map_rooms WHERE floor_id = ?').all(attackerToken.floor_id);
        const doors = db.prepare('SELECT * FROM map_doors WHERE map_id = ?').all(mapId);
        const cells = rooms.flatMap((room) => Array.from({ length: room.width * room.height }, (_, n) => (
          { x: room.x + (n % room.width), y: room.y + Math.floor(n / room.width) }
        )));
        aimCell = attackerToken;
        targets = massHealingTargets(campaignId, attackerToken,
          spellAreaTargets(campaignId, attackerToken, cells, { isDm: false }).filter(({ token }) =>
            spellAimValidation(data, attackerToken, token, hasLineOfSight({ rooms, doors, from: attackerToken, to: token })).ok));
      } else if (healing) {
        // Curar no es atacar: vale uno mismo y vale quien está inconsciente.
        const ally = resolveCombatDamageTarget(campaignId, target);
        if (ally.error) return cb?.({ error: ally.error });
        if (ally.kind === 'marcador' && (ally.token.kind !== 'aliado' || ally.token.hidden)) {
          return cb?.({ error: 'Elige a alguien de tu grupo para curarlo' });
        }
        if (ally.token.floor_id !== attackerToken.floor_id) return cb?.({ error: 'Está en otra planta' });
        const block = healingBlock(campaignId, ally, creatureData(ally)?.type);
        if (block) return cb?.({ error: block });
        aimCell = ally.token;
        const rooms = db.prepare('SELECT * FROM map_rooms WHERE floor_id = ?').all(attackerToken.floor_id);
        const doors = db.prepare('SELECT * FROM map_doors WHERE map_id = ?').all(mapId);
        const aimCheck = spellAimValidation(data, attackerToken, aimCell,
          hasLineOfSight({ rooms, doors, from: attackerToken, to: aimCell }));
        if (!aimCheck.ok) return cb?.({ error: aimCheck.error });
        targets = [ally];
      } else {
        if (target?.part != null && !data.attack_type) return cb?.({ error: 'Solo puedes apuntar con una tirada de ataque' });
        targetForAttack = spellIndex === 'fly' && target?.kind === 'personaje' && Number(target.id) === character.id
          ? resolveCombatDamageTarget(campaignId, target)
          : resolveCombatTarget(campaignId, character, target);
        if (targetForAttack.error) return cb?.({ error: targetForAttack.error });
        aimCell = targetForAttack.token;
        const rooms = db.prepare('SELECT * FROM map_rooms WHERE floor_id = ?').all(attackerToken.floor_id);
        const doors = db.prepare('SELECT * FROM map_doors WHERE map_id = ?').all(mapId);
        const aimCheck = spellAimValidation(
          data,
          attackerToken,
          aimCell,
          hasLineOfSight({
            rooms,
            doors,
            from: { x: attackerToken.x, y: attackerToken.y },
            to: aimCell,
          })
        );
        if (!aimCheck.ok) return cb?.({ error: aimCheck.error });
        targets = [targetForAttack];
      }

      if (healing && !targets.length) return cb?.({ error: 'No hay nadie de tu grupo a quien curar ahí' });

      const attackerCombatant = db
        .prepare("SELECT * FROM combatants WHERE campaign_id = ? AND kind = 'pj' AND character_id = ?")
        .get(campaignId, character.id);
      const profile = spellProfile(character);
      const attackType = data.attack_type === 'melee' ? 'melee' : data.attack_type ? 'ranged' : null;
      let attackEffects = null;
      if (attackType && targetForAttack) {
        attackEffects = attackEffectsFor(attackerCombatant, {
          ...targetForAttack,
          attackerToken,
          distance: gridDistance(attackerToken, targetForAttack.token),
          longRange: false,
        }, { melee: attackType === 'melee', characterId: character.id });
        if (attackEffects.blocked) {
          return cb?.({ error: 'Las condiciones actuales impiden lanzar este ataque' });
        }
      }
      const conflict = concentrationConflict(attackerCombatant, data, replace);
      if (conflict) return cb?.(conflict);
      const combatActive = Boolean(
        db.prepare('SELECT combat_active FROM game_tables WHERE campaign_id = ?').get(campaignId)?.combat_active
      );
      let resourceSpend;
      if (!combatActive) {
        resourceSpend = { ok: true };
      } else if (/bonus action|acción adicional|accion adicional/i.test(data.casting_time ?? '')) {
        resourceSpend = attackerCombatant
          ? tryUseBonusAction(campaignId, attackerCombatant.id)
          : { ok: false, error: 'El lanzador no está en el orden de combate' };
      } else if (/reaction|reacción|reaccion/i.test(data.casting_time ?? '')) {
        resourceSpend = attackerCombatant
          ? tryUseReaction(campaignId, attackerCombatant.id)
          : { ok: false, error: 'El lanzador no está en el orden de combate' };
        if (resourceSpend.ok) clearOpportunitiesForAttacker(attackerCombatant.id);
      } else {
        resourceSpend = trySpendAction(campaignId, character.id);
      }
      if (!resourceSpend.ok) return cb?.({ error: resourceSpend.error });
      // Con todo validado y antes de esperar a nadie: el espacio se gasta una
      // vez, acierte o no el conjuro.
      const remainingSlots = spendSlot(character.id, requestedSlot);
      // Lanzar otro conjuro de nivel cierra el que quedara abierto en la ficha.
      if (requestedSlot) rememberCast(character.id, null);
      notifyCharacter(campaignId, character.id);

      const publicOutcomes = [];
      const affected = [];
      let finisherAsked = false;
      let caster = attackerCombatant;
      const rays = attackType && targetForAttack ? spellRays(data, character.level, requestedSlot) : 1;
      for (let ray = 0; ray < rays; ray += 1) {
        const shown = rays > 1 ? { ...data, name: `${data.name} (${ray + 1} de ${rays})` } : data;
        if (ray) {
          // El rayo anterior pudo derrotarlo o inutilizar la zona. En ese caso
          // los que quedan van al torso.
          let next = resolveCombatTarget(campaignId, character, target);
          if (next.error && target.part) next = resolveCombatTarget(campaignId, character, { ...target, part: 'torso' });
          if (next.error || (next.combatant ?? next.character)?.hp_current === 0) break;
          targetForAttack = next;
          caster = caster && db.prepare('SELECT * FROM combatants WHERE id = ?').get(caster.id);
          attackEffects = attackEffectsFor(caster, {
            ...next, attackerToken, distance: gridDistance(attackerToken, next.token), longRange: false,
          }, { melee: attackType === 'melee', characterId: character.id });
        }
        const outcomes = [];
        let damageRoll = null;
        let spellAttackCritical = false;
        let impact = null;

        if (attackType && targetForAttack) {
          forgetHit(damageKey(campaignId, `pj:${character.id}`));
          const attackRoll = buildServerD20Roll({
            bonus: profile.attackBonus,
            advantage: attackEffects.advantage,
            label: `${shown.name} — ataque de conjuro`,
            actorName: character.name,
          });
          consumeHelpIfUsed(caster, attackEffects, character.id);
          const naturalCrit = attackRoll.crit;
          const hit = naturalCrit || (!attackRoll.fumble && attackRoll.total >= targetForAttack.ac);
          spellAttackCritical = hit && (naturalCrit || attackEffects.autoCrit);
          const shared = rollWithOutcome(
            spellAttackCritical && !naturalCrit ? { ...attackRoll, crit: true, forcedCrit: true } : attackRoll,
            attackOutcome({
              hit,
              crit: spellAttackCritical,
              fumble: attackRoll.fumble,
              targetName: targetForAttack.name,
              ac: targetForAttack.ac,
              effects: attackEffects,
            })
          );
          const message = insertMessage({ campaignId, userId: user.id, type: 'roll', body: JSON.stringify(shared) });
          io.to(roomName(campaignId)).emit('chat:new', message);
          outcomes.push({ target: targetForAttack, hit, saved: null, critical: spellAttackCritical });
          // Un solo vuelo. El impacto se presenta al llegar el conjuro, no
          // como un segundo proyectil de arma que sale a la vez.
          impact = {
            type: hit ? 'hit' : 'miss',
            ...combatVisualTarget(targetForAttack),
            from: { characterId: character.id },
            critical: spellAttackCritical,
            strong: spellAttackCritical,
            spell: true,
          };
        } else {
          const pendingSaves = [];
          // Hasta aquí solo se ha pagado: si el servidor se reinicia mientras se
          // espera a los demás, al volver se sabe qué devolver.
          const cast = {
            name: data.name, characterId: character.id, caster: character.name, slot: requestedSlot, rolled: false,
            combatantId: combatActive ? attackerCombatant?.id ?? null : null,
            cost: /bonus action|acción adicional|accion adicional/i.test(data.casting_time ?? '') ? 'bonus_used'
              : /reaction|reacción|reaccion/i.test(data.casting_time ?? '') ? 'reaction_used_round' : 'action_used',
          };
          const work = data.dc?.dc_type ? openWork(campaignId, 'conjuro', cast) : null;
          const markRolled = () => {
            if (cast.rolled) return;
            cast.rolled = true;
            if (work) updateWork(work, cast);
          };
          for (const resolved of targets) {
            const saveAbility = data.dc?.dc_type?.index ?? null;
            if (!saveAbility) {
              outcomes.push({ target: resolved, hit: true, saved: null, critical: false });
              continue;
            }
            const targetCombatant = resolved.combatant ?? (
              resolved.kind === 'personaje'
                ? db
                    .prepare("SELECT * FROM combatants WHERE campaign_id = ? AND kind = 'pj' AND character_id = ?")
                    .get(campaignId, resolved.character.id)
                : null
            );
            const conditions = parseConditions(targetCombatant?.conditions);
            const automaticFailure =
              ['str', 'dex'].includes(saveAbility) &&
              conditions.some((condition) => ['paralizado', 'aturdido', 'inconsciente'].includes(condition));
            const saveBonus = savingThrowBonus({ ...resolved, combatant: targetCombatant }, saveAbility);
            const saveLabel = `Salvación de ${SAVE_LABELS[saveAbility] ?? saveAbility.toUpperCase()} contra ${data.name}`;
            const entry = {
              target: { ...resolved, combatant: targetCombatant },
              hit: true,
              saved: false,
              critical: false,
            };
            outcomes.push(entry);
            const buildSave = () =>
              buildServerD20Roll({
                bonus: saveBonus,
                advantage: savingThrowAdvantage(resolved, targetCombatant, saveAbility),
                label: saveLabel,
                actorName: resolved.name,
              });
            // La salvación de un PJ la firma su jugador: es él quien ha pulsado
            const saveAuthor = resolved.kind === 'personaje' ? resolved.character.user_id ?? user.id : user.id;
            const publishSave = (saveRoll) => {
              entry.saved = !automaticFailure && saveRoll.total >= profile.saveDc;
              markRolled();
              const sharedSave = rollWithOutcome(
                { ...saveRoll, kind: 'save', crit: false, fumble: false },
                saveOutcome({ saved: entry.saved, dc: profile.saveDc, targetName: resolved.name })
              );
              const saveMessage = insertMessage({
                campaignId,
                userId: saveAuthor,
                type: 'roll',
                body: JSON.stringify(sharedSave),
              });
              io.to(roomName(campaignId)).emit('chat:new', saveMessage);
              return entry.saved;
            };
            if (resolved.kind === 'personaje') {
              pendingSaves.push(
                requestCharacterRoll({
                  campaignId,
                  character: resolved.character,
                  tipo: 'salvacion',
                  etiqueta: saveLabel,
                  caracteristica: saveAbility,
                  origen: `${data.name} de ${character.name}`,
                  recuperar: () => ({ tipo: 'conjuro' }),
                  build: buildSave,
                  publish: publishSave,
                })
              );
            } else {
              publishSave(buildSave());
            }
          }
          if (pendingSaves.length) await Promise.all(pendingSaves);
          if (work) closeWork(work);
        }

        // Va detrás del d20 o de las salvaciones y ANTES de la tirada de
        // daño. Cada pantalla lo sincroniza con su propio ritmo de dados.
        io.to(roomName(campaignId)).emit('combate:efecto', {
          casterId: character.id,
          floorId: attackerToken.floor_id,
          origin: { x: attackerToken.x, y: attackerToken.y },
          aim: { x: aimCell.x, y: aimCell.y },
          cells: areaCells.slice(0, 400),
          element: healing ? 'healing' : data.damage?.damage_type?.index ?? null,
          projectile: !area && !massHealing && aimCell !== attackerToken && !(aimCell.x === attackerToken.x && aimCell.y === attackerToken.y),
          areaType: area?.type ?? null,
          impact,
          spellName: data.name,
        });

        const hasDamage = Boolean(spellDamageNotation(data, character.level, requestedSlot));
        if (hasDamage && (!attackType || outcomes[0]?.hit)) {
          damageRoll = spellDamageComponents(shown, character, requestedSlot, spellAttackCritical);
          if (damageRoll) {
            const damageMessage = insertMessage({
              campaignId,
              userId: user.id,
              type: 'roll',
              body: JSON.stringify(damageRoll.roll),
            });
            io.to(roomName(campaignId)).emit('chat:new', damageMessage);
          }
        }

        if (healing) {
          const [notation] = spellRoll(data, character, requestedSlot).dice;
          // «Curar» (70 PG) y «Curación en masa» (700 a repartir) no tiran dados.
          let amount = Number(notation);
          if (!Number.isInteger(amount)) {
            const { roll } = buildServerDamageRoll({
              components: [{ dice: notation }], label: `Curación de ${data.name}`, actorName: character.name,
            });
            amount = roll.total;
            io.to(roomName(campaignId)).emit('chat:new',
              insertMessage({ campaignId, userId: user.id, type: 'roll', body: JSON.stringify(roll) }));
          }
          for (const outcome of outcomes) {
            const { healed, revived } = applyHealing(campaignId, outcome.target, amount);
            if (spellIndex === 'mass-heal') amount -= healed;
            if (!healed) continue;
            io.to(roomName(campaignId)).emit('chat:new', insertMessage({
              campaignId, userId: user.id, type: 'system',
              body: `${outcome.target.name} recupera ${healed} PG${revived ? ' y vuelve en sí' : ''}.`,
            }));
            publicOutcomes.push({ name: outcome.target.name, healed, revived });
          }
          break;
        }

        for (const outcome of outcomes) {
          let detail = null;
          const avoidsDamage = outcome.saved && data.dc?.dc_success !== 'half';
          if (damageRoll && avoidsDamage) {
            notifyCombatVisual(campaignId, damageVisual(outcome.target, null, { save: 'avoid' }));
          }
          if (damageRoll && outcome.hit && !avoidsDamage) {
            const components = outcome.saved
              ? halfDamage(damageRoll.components)
              : damageRoll.components.map((component) => ({ ...component }));
            const applied = applyCombatDamage(
              campaignId,
              outcome.target,
              { ...damageRoll, components },
              { source: 'spell', critical: outcome.critical, save: outcome.saved ? 'half' : null, by: character.id }
            );
            const note = insertMessage({ campaignId, userId: user.id, type: 'system', body: applied.body, detail: applied.log });
            io.to(roomName(campaignId)).emit('chat:new', note);
            if (applied.detail.defeated && outcome.target.kind === 'marcador') {
              recordFinalBlow(campaignId, { by: character.name, target: outcome.target.name });
            }
            if (applied.detail.defeated && outcome.target.kind === 'marcador' && !finisherAsked) {
              finisherAsked = true;
              requestFinisher(campaignId, user.id, outcome.target.name);
            }
            detail = damageDetailForViewer(applied.detail, {
              enemy: outcome.target.kind === 'marcador',
              isDm: membership.role === 'dm',
            });
          }
          publicOutcomes.push({
            name: outcome.target.name,
            hit: outcome.hit,
            saved: outcome.saved,
            critical: outcome.critical,
            damage: detail,
          });
        }
        affected.push(...outcomes.filter((outcome) => outcome.saved === false));
      }

      // Volver a lanzar un conjuro de concentración suelta a quien sostenía.
      if (data.concentration && attackerCombatant) {
        emitConditionExpirations(campaignId, replaceConcentration(campaignId, attackerCombatant.id, data.name));
      }
      for (const outcome of affected) {
        const row = outcome.target.combatant && db.prepare('SELECT * FROM combatants WHERE id = ?').get(outcome.target.combatant.id);
        const effect = row && row.hp_current !== 0 && spellCondition(data, {
          dc: profile.saveDc,
          casterId: attackerCombatant?.id,
          creatureType: outcome.target.kind === 'personaje' ? 'humanoid' : creatureData(outcome.target)?.type,
        });
        if (!effect || parseConditions(row.conditions).includes(effect.condition)) continue;
        const result = effect.immune ? { ok: false } : toggleCondition(campaignId, row.id, effect.condition, effect.options);
        if (!result.ok) postSystemMessage(campaignId, `${data.name} no afecta a ${row.name}.`, { hidden: row.map_token_id != null && !enemyInSight(row.map_token_id) });
      }
      // SRD: 60 pies de vuelo durante 10 minutos, mientras dure la concentración.
      if (spellIndex === 'fly' && attackerCombatant) {
        for (const target of targets) {
          const flyer = target.combatant ?? db.prepare("SELECT * FROM combatants WHERE campaign_id = ? AND kind = 'pj' AND character_id = ?")
            .get(campaignId, target.character?.id);
          if (flyer) grantFlight(flyer.id, 60, { rounds: 100, casterId: attackerCombatant.id });
        }
      }
      const castNote = insertMessage({
        campaignId,
        userId: user.id,
        type: 'system',
        body: castNarration(character.name, data, requestedSlot, remainingSlots),
      });
      io.to(roomName(campaignId)).emit('chat:new', castNote);
      io.to(roomName(campaignId)).emit('combate:apuntando', { casterId: character.id, clear: true });
      if (mapId) touchMap(mapId);
      notifyCampaignMap(campaignId);
      broadcastCombat(campaignId);
      cb?.({ ok: true, outcomes: publicOutcomes });
    }

    // --- Combate en el tablero: atacar y aplicar daño -----------------

    // El cliente tira el d20 (mismos dados que el resto de la app) y el
    // servidor decide el impacto contra la CA, que el jugador nunca ve.
    socket.on('combate:atacar', ({ campaignId, characterId, target, weaponId, thrown, roll }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });
      const checked = validateCombatEvent({ campaignId, characterId, roll, user, membershipRole: membership.role });
      if (checked.error) return cb?.({ error: checked.error });

      const weaponData = characterWeapon(checked.character, weaponId, { thrown: Boolean(thrown) });
      if (!weaponData) return cb?.({ error: 'El arma no está equipada o ya no existe' });
      const resolved = resolveCombatTarget(campaignId, checked.character, target, { geometry: weaponData.geometry });
      if (resolved.error) return cb?.({ error: resolved.error });
      const attackerCombatant = db
        .prepare("SELECT * FROM combatants WHERE campaign_id = ? AND kind = 'pj' AND character_id = ?")
        .get(campaignId, checked.character.id);
      const armorPenalty = wearingUnproficientArmor({
        kind: checked.character.kind,
        inventory: JSON.parse(checked.character.inventory || '[]'),
        armor_proficiencies: JSON.parse(checked.character.armor_proficiencies || '[]'),
      });
      const effects = attackEffectsFor(attackerCombatant, resolved, {
        melee: weaponData.melee,
        characterId: checked.character.id,
        armorPenalty,
      });
      const modeCheck = validateAttackMode(roll, effects);
      if (modeCheck.error) return cb?.(modeCheck);

      // Atacar (tirada + daño) es la acción del turno: se gasta aquí, ya
      // validado el objetivo, para no penalizar un intento inválido
      const actionSpend = trySpendAttack(campaignId, checked.character, { loading: weaponData.loading, unarmed: weaponData.id === 'desarmado' });
      if (!actionSpend.ok) return cb?.({ error: actionSpend.error });
      // La ayuda recibida se gasta con este ataque si le dio ventaja
      consumeHelpIfUsed(attackerCombatant, effects, checked.character.id);
      if (resolved.token?.kind === 'enemigo') feedRage(attackerCombatant?.id);

      const naturalCrit = Boolean(roll.crit);
      const hit = naturalCrit || (!roll.fumble && Number(roll.total) >= resolved.ac);
      const crit = hit && (naturalCrit || effects.autoCrit);
      const outcome = attackOutcome({ hit, crit, fumble: roll.fumble, targetName: resolved.name, ac: resolved.ac, effects });

      // La tirada sale ANTES que su efecto: la mesa retiene el destello y el
      // «−N» hasta que el dado cae, y para eso tiene que saber de qué tirada son.
      const sharedRoll = rollWithOutcome(crit && !naturalCrit ? { ...roll, crit: true, forcedCrit: true } : roll, outcome);
      const rollMessage = insertMessage({ campaignId, userId: user.id, type: 'roll', body: JSON.stringify(sharedRoll) });
      io.to(roomName(campaignId)).emit('chat:new', rollMessage);
      emitAttackVisual(campaignId, resolved, {
        hit, roll,
        crit,
        attacker: { character: checked.character },
        weapon: weaponData,
      });

      const weapon = ` con ${weaponData.name.slice(0, 40)}`;
      const note = insertMessage({
        campaignId,
        userId: user.id,
        type: 'system',
        body: hit
          ? `${checked.character.name} ataca a ${resolved.name}${weapon}: ¡impacta!${crit ? ' (crítico)' : ''}`
          : `${checked.character.name} ataca a ${resolved.name}${weapon}: falla.${roll.fumble ? ' (pifia)' : ''}`,
      });
      io.to(roomName(campaignId)).emit('chat:new', note);
      broadcastCombat(campaignId);
      // La CA viaja solo tras resolver el ataque: es el feedback de por qué
      // impacta o falla (en la mesa real también se acaba deduciendo)
      const attackId = rememberHit(campaignId, `pj:${checked.character.id}`, user.id, target, weaponId, rollMessage.id, hit, crit);
      cb?.({ ok: true, hit, crit, attackId, ac: resolved.ac, total: Number(roll.total), effects, outcome });
    });

    // Aplica el daño al objetivo: enemigos por el tracker (y si caen,
    // desaparecen del tablero y del tracker), personajes por su ficha.
    // El mensaje de sistema nunca revela el HP restante de un enemigo.
    socket.on('combate:danio', ({ campaignId, characterId, target, weaponId, attackId, components, roll }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });
      const checked = validateCombatEvent({ campaignId, characterId, roll, user, membershipRole: membership.role });
      if (checked.error) return cb?.({ error: checked.error });

      // Sin exigencia de adyacencia aquí: la posición se validó al atacar
      const resolved = resolveCombatTarget(campaignId, checked.character, target);
      if (resolved.error) return cb?.({ error: resolved.error });

      const weaponData = characterWeapon(checked.character, weaponId);
      if (!weaponData) return cb?.({ error: 'El arma no está equipada o ya no existe' });
      const incoming = sanitizeDamageComponents(components, roll.total, { forcedTypes: weaponData.damageTypes });
      if (incoming.error) return cb?.({ error: incoming.error });
      const impact = consumeHit(campaignId, `pj:${checked.character.id}`, user.id, target, weaponId, attackId);
      if (!impact) return cb?.({ error: 'Necesitas un impacto pendiente contra ese objetivo para tirar daño.' });
      // El jugador no decide si un arma ignora defensas no mágicas: las
      // propiedades mecánicas salen del objeto equipado guardado en servidor.
      incoming.components = incoming.components.map((component) => ({
        ...component,
        magical: weaponData.magical,
        silvered: weaponData.silvered,
        adamantine: weaponData.adamantine,
      }));
      const rollMessage = insertMessage({ campaignId, userId: user.id, type: 'roll', body: JSON.stringify(rollWithOutcome(roll)) });
      io.to(roomName(campaignId)).emit('chat:new', rollMessage);

      const { body, detail, log } = applyCombatDamage(campaignId, resolved, incoming, {
        source: 'attack',
        critical: impact.crit,
      });
      broadcastCombat(campaignId);

      // Las barras de vida del tablero se refrescan en toda la mesa
      const mapId = getActiveMapId(campaignId);
      if (mapId) touchMap(mapId);
      notifyCampaignMap(campaignId);

      const note = insertMessage({ campaignId, userId: user.id, type: 'system', body, detail: log });
      io.to(roomName(campaignId)).emit('chat:new', note);
      // Fase 4d: quien derriba a un enemigo describe el golpe final
      if (detail.defeated && resolved.kind === 'marcador') {
        recordFinalBlow(campaignId, { by: checked.character.name, target: resolved.name });
        requestFinisher(campaignId, user.id, resolved.name);
      }
      const visibleDetail = damageDetailForViewer(detail, {
        enemy: resolved.kind === 'marcador',
        isDm: membership.role === 'dm',
      });
      cb?.({ ok: true, ...visibleDetail });
    });

    // --- Combate en el tablero: enemigo/aliado controlado por el DM ---
    // Mismo patrón que combate:atacar/combate:danio, pero el atacante es un
    // marcador (map_tokens), no un personaje: es lo que permite que un
    // enemigo controlado por el DM ataque de verdad a un PJ (antes solo se
    // podía "tirar a chat" desde la ficha del monstruo, sin aplicar daño).
    socket.on('combate:atacar-marcador', ({
      campaignId,
      tokenId,
      target,
      actionName,
      manualMelee,
      manualNormalRange,
      manualLongRange,
      manualAdvantage,
      multiattackPlanId,
      multiattackCounts,
      roll,
    }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (membership?.role !== 'dm') return cb?.({ error: 'Solo el DM controla a los enemigos' });
      if (!Number.isFinite(Number(roll?.total))) return cb?.({ error: 'Tirada no válida' });
      if (JSON.stringify(roll ?? {}).length > 8000) return cb?.({ error: 'Tirada demasiado grande' });

      const attackerCombatant = db
        .prepare('SELECT * FROM combatants WHERE campaign_id = ? AND map_token_id = ?')
        .get(campaignId, tokenId);
      const attackerToken = db.prepare('SELECT * FROM map_tokens WHERE id = ?').get(tokenId);
      const data = primordial(attackerCombatant) ?? monsterData(attackerCombatant?.monster_index ?? attackerToken?.monster_index);
      const attackRows = (data?.actions ?? []).filter(
        (action) => Number.isInteger(action.attack_bonus)
      );
      const actionData = monsterAction(data, actionName);
      if (data && attackRows.length > 0 && !actionData) return cb?.({ error: 'Ataque de monstruo no válido' });
      const attackName = actionData?.name ?? 'Ataque manual';
      const plans = buildMultiattackPlans(data);
      const storedSequence = parseMultiattackState(attackerCombatant?.multiattack_state);
      const requestedPlanId =
        storedSequence.planId ??
        (typeof multiattackPlanId === 'string' && multiattackPlanId ? multiattackPlanId : null);
      const requestedPlan = plans.find((plan) => plan.id === requestedPlanId);
      const sequenceActions = storedSequence.planId ? storedSequence.remaining ?? [] : requestedPlan?.actions ?? [];
      const sequenceType = sequenceActions.find(
        (entry) => entry.actionName?.toLowerCase() === attackName.toLowerCase()
      )?.type;
      const melee =
        sequenceType === 'melee' ? true : sequenceType === 'ranged' ? false : actionData?.melee ?? Boolean(manualMelee);
      const baseGeometry = actionData?.geometry ?? {
        ranged: !melee,
        reach: melee ? 1 : 0,
        normalRange: melee ? null : Math.max(1, Math.min(200, Math.ceil((Number(manualNormalRange) || 60) / 5))),
        longRange: melee ? null : Math.max(1, Math.min(400, Math.ceil((Number(manualLongRange) || 120) / 5))),
      };
      const geometry = {
        ...baseGeometry,
        ranged: !melee,
        reach: melee ? baseGeometry.reach || 1 : 0,
        longRange:
          !melee && baseGeometry.longRange != null
            ? Math.max(baseGeometry.normalRange ?? 1, baseGeometry.longRange)
            : baseGeometry.longRange,
      };
      const resolved = resolveCombatTargetFromMarker(campaignId, tokenId, target, { geometry, origins: actionData?.action.origins, body: primordial(attackerCombatant) });
      if (resolved.error) return cb?.({ error: resolved.error });
      const effects = attackEffectsFor(attackerCombatant, resolved, { melee, manualAdvantage });
      const modeCheck = validateAttackMode(roll, effects);
      if (modeCheck.error) return cb?.(modeCheck);

      let multiattackState = {};
      let multiattackCompleted = false;
      let multiattackResolved = null;
      if (attackerCombatant) {
        const spend = trySpendMonsterAttack(campaignId, attackerCombatant.id, {
          actionName: attackName,
          planId: requestedPlanId,
          plans,
          countOverrides: multiattackCounts,
        });
        if (!spend.ok) return cb?.(spend);
        multiattackState = spend.multiattackState;
        multiattackCompleted = Boolean(spend.multiattackCompleted);
        multiattackResolved = spend.multiattackResolved;
      }

      consumeHelpIfUsed(attackerCombatant, effects);
      const naturalCrit = Boolean(roll.crit);
      const hit = naturalCrit || (!roll.fumble && Number(roll.total) >= resolved.ac);
      const crit = hit && (naturalCrit || effects.autoCrit);
      const outcome = attackOutcome({ hit, crit, fumble: roll.fumble, targetName: resolved.name, ac: resolved.ac, effects });

      const secret = tokenIsSecret(tokenId);
      const shown = secret ? hiddenRoll(roll, 'Ataque') : roll;
      const sharedRoll = rollWithOutcome(crit && !naturalCrit ? { ...shown, crit: true, forcedCrit: true } : shown, outcome);
      const rollMessage = insertMessage({ campaignId, userId: user.id, type: 'roll', body: JSON.stringify(sharedRoll) });
      io.to(roomName(campaignId)).emit('chat:new', rollMessage);
      emitAttackVisual(campaignId, resolved, {
        hit, roll,
        crit,
        attacker: { token: attackerToken },
        weapon: actionData,
      });

      const attackerName = secret ? HIDDEN_ACTOR : attackerToken?.name ?? 'El enemigo';
      const weapon = secret ? '' : ` con ${attackName.slice(0, 40)}`;
      const note = insertMessage({
        campaignId,
        userId: user.id,
        type: 'system',
        body: `${
          hit
            ? `${attackerName} ataca a ${resolved.name}${weapon}: ¡impacta!${crit ? ' (crítico)' : ''}`
            : `${attackerName} ataca a ${resolved.name}${weapon}: falla.${roll.fumble ? ' (pifia)' : ''}`
        }${
          multiattackResolved?.length && !secret
            ? ` Multiataque resuelto: ${multiattackResolved
                .map((entry) => `${entry.count}× ${entry.actionName}`)
                .join(' + ')}.`
            : ''
        }`,
      });
      io.to(roomName(campaignId)).emit('chat:new', note);
      broadcastCombat(campaignId);
      const attackId = rememberHit(campaignId, `marcador:${Number(tokenId)}`, user.id, target, attackName, rollMessage.id, hit, crit);
      cb?.({
        ok: true,
        hit,
        crit,
        attackId,
        ac: resolved.ac,
        total: Number(roll.total),
        effects,
        outcome,
        multiattackState,
        multiattackCompleted,
        multiattackResolved,
      });
    });

    socket.on('combate:danio-marcador', ({ campaignId, tokenId, target, actionName, attackId, components, roll }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (membership?.role !== 'dm') return cb?.({ error: 'Solo el DM controla a los enemigos' });
      if (!Number.isFinite(Number(roll?.total))) return cb?.({ error: 'Tirada no válida' });
      if (JSON.stringify(roll ?? {}).length > 8000) return cb?.({ error: 'Tirada demasiado grande' });

      // Sin exigencia de adyacencia aquí: la posición se validó al atacar
      const resolved = resolveCombatTargetFromMarker(campaignId, tokenId, target);
      if (resolved.error) return cb?.({ error: resolved.error });

      const attackerCombatant = db
        .prepare('SELECT * FROM combatants WHERE campaign_id = ? AND map_token_id = ?')
        .get(campaignId, tokenId);
      const attackerToken = db.prepare('SELECT monster_index FROM map_tokens WHERE id = ?').get(tokenId);
      const data = primordial(attackerCombatant) ?? monsterData(attackerCombatant?.monster_index ?? attackerToken?.monster_index);
      const actionData = monsterAction(data, actionName);
      const forcedTypes = actionData?.damageTypes?.length ? actionData.damageTypes : null;
      const incoming = sanitizeDamageComponents(components, roll.total, { forcedTypes });
      if (incoming.error) return cb?.({ error: incoming.error });
      const impact = consumeHit(campaignId, `marcador:${Number(tokenId)}`, user.id, target, actionData?.name ?? 'Ataque manual', attackId);
      if (!impact) return cb?.({ error: 'Necesitas un impacto pendiente contra ese objetivo para tirar daño.' });
      const magical = monsterUsesMagicalAttacks(data);
      incoming.components = incoming.components.map((component) => ({
        ...component,
        magical,
        silvered: false,
        adamantine: false,
      }));
      const rollMessage = insertMessage({ campaignId, userId: user.id, type: 'roll', body: JSON.stringify(rollWithOutcome(tokenIsSecret(tokenId) ? hiddenRoll(roll, 'Daño') : roll)) });
      io.to(roomName(campaignId)).emit('chat:new', rollMessage);

      const { body, detail, log } = applyCombatDamage(campaignId, resolved, incoming, {
        source: 'attack',
        critical: impact.crit,
      });
      broadcastCombat(campaignId);

      const mapId = getActiveMapId(campaignId);
      if (mapId) touchMap(mapId);
      notifyCampaignMap(campaignId);

      const note = insertMessage({ campaignId, userId: user.id, type: 'system', body, detail: log });
      io.to(roomName(campaignId)).emit('chat:new', note);
      cb?.({ ok: true, ...detail });
    });

    // Daño ambiental manual del DM. No consume una acción: el DM decide que
    // una criatura cae, el servidor tira 1d6 por cada 10 pies y reutiliza el
    // mismo núcleo de daño que ataques y monstruos (inconsciencia, botín,
    // salvaciones de muerte y fin automático del combate incluidos).
    socket.on('combate:hacer-caer', ({ campaignId, target, feet }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (membership?.role !== 'dm') return cb?.({ error: 'Solo el DM puede resolver una caída' });

      const dice = fallDiceForFeet(feet);
      if (!dice) return cb?.({ error: 'La altura debe ser un múltiplo de 10 entre 10 y 200 pies' });

      const resolved = resolveCombatDamageTarget(campaignId, target);
      if (resolved.error) return cb?.({ error: resolved.error });

      const roll = buildFallDamageRoll({ feet, targetName: resolved.name });
      const rollMessage = insertMessage({ campaignId, userId: user.id, type: 'roll', body: JSON.stringify(rollWithOutcome(roll)) });
      io.to(roomName(campaignId)).emit('chat:new', rollMessage);

      const incoming = sanitizeDamageComponents(
        [{ amount: roll.total, type: 'bludgeoning', magical: false }],
        roll.total,
        { forcedTypes: ['bludgeoning'] }
      );
      const { body, detail, log } = applyCombatDamage(campaignId, resolved, incoming, { source: 'fall' });
      broadcastCombat(campaignId);

      const mapId = getActiveMapId(campaignId);
      if (mapId) touchMap(mapId);
      notifyCampaignMap(campaignId);

      const note = insertMessage({
        campaignId,
        userId: user.id,
        type: 'system',
        body: `${resolved.name} cae ${feet} pies. ${body}`,
        detail: log,
      });
      io.to(roomName(campaignId)).emit('chat:new', note);
      cb?.({ ok: true, feet, dice, roll, ...detail });
    });

    // Usar un objeto del inventario en tu turno (Fase 8.6): gasta la acción,
    // igual que atacar (no hay acción adicional para objetos por ahora). No
    // resuelve ningún efecto automático (una poción de curación no cura
    // sola): solo descuenta cantidad y lo narra, como el resto de la mesa.
    socket.on('objeto:usar', ({ campaignId, characterId, itemId }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });

      const character = db
        .prepare('SELECT * FROM characters WHERE id = ? AND campaign_id = ?')
        .get(characterId, campaignId);
      if (!character) return cb?.({ error: 'Personaje no encontrado en esta campaña' });
      if (membership.role !== 'dm' && character.user_id !== user.id) {
        return cb?.({ error: 'Solo puedes usar objetos de tu propio personaje' });
      }

      const inventory = JSON.parse(character.inventory || '[]');
      const item = inventory.find((i) => i.id === itemId);
      if (!item) return cb?.({ error: 'Objeto no encontrado en el inventario' });
      if (!item.qty || item.qty < 1) return cb?.({ error: 'No queda ninguno' });

      const actionSpend = trySpendAction(campaignId, character.id);
      if (!actionSpend.ok) return cb?.({ error: actionSpend.error });

      const nextInventory =
        item.qty <= 1
          ? inventory.filter((i) => i.id !== itemId)
          : inventory.map((i) => (i.id === itemId ? { ...i, qty: i.qty - 1 } : i));
      db.prepare("UPDATE characters SET inventory = ?, updated_at = datetime('now') WHERE id = ?").run(
        JSON.stringify(nextInventory),
        character.id
      );

      const note = insertMessage({
        campaignId,
        userId: user.id,
        type: 'system',
        body: `${character.name} usa ${item.name}.`,
      });
      io.to(roomName(campaignId)).emit('chat:new', note);
      broadcastCombat(campaignId);
      cb?.({ ok: true, remainingQty: item.qty <= 1 ? 0 : item.qty - 1 });
    });

    // --- Tiradas pendientes y tiradas pedidas por el DM (Fase 4c) ---------

    // El dueño pulsa «Tirar» (o el DM adelanta una ajena: «Tirar ya»). El
    // servidor tira en ese instante; el cliente nunca manda el número.
    socket.on('tirada:resolver', ({ campaignId, id, rechazar = false }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });
      const pending = pendingRolls.listar(campaignId, { isDm: true }).find((item) => item.id === Number(id));
      if (!pending) return cb?.({ error: 'Esa tirada ya no está pendiente' });
      cb?.(pendingRolls.resolver(id, { userId: user.id, isDm: membership.role === 'dm', rechazar: rechazar === true }));
    });

    // «Tirar ya» por todas (o por varias) las pendientes de la mesa: solo el DM.
    socket.on('tirada:forzar', ({ campaignId, ids = null }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (membership?.role !== 'dm') return cb?.({ error: 'Solo el DM puede tirar por los demás' });
      const list = Array.isArray(ids) ? ids.map(Number).filter(Number.isInteger) : null;
      cb?.({ ok: true, count: pendingRolls.forzar(campaignId, { ids: list }) });
    });

    // El DM pide una tirada: prueba de característica, de habilidad o
    // salvación, a unos PJ o a todo el grupo, con CD opcional (oculta salvo
    // que la revele) y, si es de grupo, con el resultado colectivo al final.
    // Ventaja o desventaja para la próxima tirada: la decide el DM, o quien
    // juega en solitario. `modo` null la retira.
    socket.on('tirada:conceder', ({ campaignId, characterId, modo = null } = {}, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (!membership) return cb?.({ error: 'No perteneces a esta campaña' });
      cb?.(setRollGrant({ campaignId, characterId: Number(characterId), mode: modo, user, role: membership.role }));
    });

    socket.on('tirada:pedir', ({
      campaignId,
      tipo,
      caracteristica = null,
      habilidad = null,
      characterIds = [],
      cd = null,
      revelarCd = false,
      grupal = false,
    }, cb) => {
      const membership = getMembership(campaignId, user.id);
      if (membership?.role !== 'dm') return cb?.({ error: 'Solo el DM puede pedir tiradas' });
      if (!['prueba', 'salvacion'].includes(tipo)) return cb?.({ error: 'Tipo de tirada no válido' });
      const skill = tipo === 'prueba' && habilidad && CHECK_SKILLS[habilidad] ? habilidad : null;
      if (habilidad && !skill) return cb?.({ error: 'Habilidad no válida' });
      const ability = abilityForCheck({ caracteristica, habilidad: skill });
      if (!ability || !ABILITY_KEYS.includes(ability)) return cb?.({ error: 'Elige una característica o una habilidad' });
      const dc = cd == null || cd === '' ? null : Number(cd);
      if (dc != null && (!Number.isInteger(dc) || dc < 1 || dc > 40)) {
        return cb?.({ error: 'La CD debe estar entre 1 y 40' });
      }
      if (grupal && dc == null) return cb?.({ error: 'Una tirada de grupo necesita una CD' });

      const wanted = Array.isArray(characterIds) ? characterIds.map(Number).filter(Number.isInteger) : [];
      const characters = db
        .prepare("SELECT * FROM characters WHERE campaign_id = ? AND kind = 'pj' ORDER BY name")
        .all(campaignId)
        .filter((character) => !wanted.length || wanted.includes(character.id));
      if (!characters.length) return cb?.({ error: 'No hay personajes a los que pedir la tirada' });

      const label = checkLabel({ tipo, caracteristica: ability, habilidad: skill });
      const grupoId = `pedida-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const everyone = !wanted.length;
      postSystemMessage(
        campaignId,
        `El DM pide ${grupal ? 'una tirada de grupo de' : 'una tirada de'} ${label}${
          everyone ? ' a todo el grupo' : ` a ${characters.map((character) => character.name).join(', ')}`
        }${dc != null && revelarCd ? ` (CD ${dc})` : ''}.`
      );

      const results = [];
      const requests = characters.map((character) => {
        const combatant = db
          .prepare("SELECT * FROM combatants WHERE campaign_id = ? AND kind = 'pj' AND character_id = ?")
          .get(campaignId, character.id);
        return requestCharacterRoll({
          campaignId,
          character,
          tipo: tipo === 'salvacion' ? 'salvacion' : 'prueba',
          etiqueta: label,
          caracteristica: ability,
          habilidad: skill,
          cd: dc,
          revelarCd,
          origen: grupal ? 'Tirada de grupo que pide el DM' : 'El DM pide una tirada',
          grupoId,
          recuperar: (roll) => ({ tipo: 'pedida', hecha: Boolean(roll) }),
          build: () => {
            const bonus =
              tipo === 'salvacion'
                ? characterSaveBonus(character, ability)
                : skill
                  ? skillCheckBonus(character, skill)
                  : abilityCheckBonus(character, ability);
            // Ayudar (SRD): ventaja en la siguiente prueba de característica
            // del ayudado. Se consume aquí, al tirarla.
            const current = combatant
              ? db.prepare('SELECT help_from_id FROM combatants WHERE id = ?').get(combatant.id)
              : null;
            const helped = tipo === 'prueba' && Boolean(current?.help_from_id);
            if (helped) db.prepare('UPDATE combatants SET help_from_id = NULL WHERE id = ?').run(combatant.id);
            const advantage = takeRollEdge(character, ability, { helped }).mode;
            return buildServerD20Roll({ bonus, advantage, label, actorName: character.name });
          },
          evaluar: (roll) => (dc == null ? null : roll.total >= dc),
          publish: (roll) => {
            const success = dc == null ? null : roll.total >= dc;
            const previous = results.findIndex((result) => result.id === character.id);
            results.splice(previous < 0 ? results.length : previous, previous < 0 ? 0 : 1,
              { id: character.id, name: character.name, total: roll.total, success });
            const outcome = checkOutcome({
              success,
              dc,
              reveal: revelarCd,
              targetName: character.name,
              tipo: tipo === 'salvacion' ? 'salvacion' : 'prueba',
            });
            const message = insertMessage({
              campaignId,
              userId: character.user_id ?? null,
              type: 'roll',
              body: JSON.stringify(rollWithOutcome({ ...roll, kind: 'check' }, outcome)),
            });
            io.to(roomName(campaignId)).emit('chat:new', message);
            return success;
          },
        });
      });

      // El resultado colectivo, cuando han tirado todos (sin bloquear la respuesta)
      Promise.all(requests).then(() => {
        if (!results.length) return;
        if (grupal) {
          const successes = results.filter((result) => result.success).length;
          const passed = groupCheckSucceeds(successes, results.length);
          postSystemMessage(
            campaignId,
            `Tirada de grupo de ${label}: el grupo ${passed ? 'la supera' : 'no la supera'} (${successes} de ${results.length}${
              revelarCd ? `, CD ${dc}` : ''
            }).`
          );
        } else if (dc != null && !revelarCd) {
          // Con la CD oculta, el reparto de éxitos es del DM: nota privada
          postSystemMessage(
            campaignId,
            `Resultados de ${label} (CD ${dc}): ${results
              .map((result) => `${result.name} ${result.total} ${result.success ? '✓' : '✗'}`)
              .join(', ')}.`,
            { hidden: true }
          );
        }
      });

      cb?.({ ok: true, grupoId, count: characters.length });
    });

    socket.on('disconnecting', () => {
      for (const campaignId of socket.data.campaigns ?? []) {
        // La sala aún incluye este socket; recalcular tras salir
        setImmediate(() => io.to(roomName(campaignId)).emit('room:members', onlineMembers(campaignId)));
      }
    });
  });

  return { recoverPendingWork };
}
