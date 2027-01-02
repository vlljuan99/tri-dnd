import { tableMiniature } from './miniature.js';
import { db } from '../db.js';
import { computeFloorVision } from './vision.js';
import { wallEdgeKey } from './walls.js';
import { rollInitiativeDetailed, ensureTurnStarted, activateTurnMode } from './turnEconomy.js';
import { fluidTypeAtRoomPosition, normalizeFluidEffects } from './fluidRules.js';
import { syncBossResources } from './bossActions.js';
import { discoverCreatures } from './bestiary.js';
import { applySkirmishFigureImages } from './skirmishImages.js';

// Consultas y serialización de la biblioteca de mapas (Fase 7.5),
// compartidas entre el editor del DM (routes/maps.js) y la vista de la mesa
// (routes/campaigns.js). La regla de seguridad vive aquí: lo que un jugador
// no debe ver (salas sin revelar, notas del DM, puertas secretas cerradas)
// se filtra en el servidor, nunca en el cliente.

export function serializeRoom(row, { forPlayer = false } = {}) {
  return {
    id: row.id,
    floorId: row.floor_id,
    name: row.name,
    x: row.x,
    y: row.y,
    width: row.width,
    height: row.height,
    backgroundUrl: row.background_url,
    // Aspecto del suelo cuando no hay imagen; null = según el estilo del mapa
    floorMaterial: row.floor_material ?? null,
    disabledCells: JSON.parse(row.disabled_cells || '[]'),
    obstacleCells: JSON.parse(row.obstacle_cells || '[]'),
    // Los que la ilustración ya trae pintados: bloquean igual, sin pieza 3D
    paintedCells: JSON.parse(row.painted_cells || '[]'),
    spawnCells: JSON.parse(row.spawn_cells || '[]'),
    // Terreno difícil ([col, fila, coste]): visible también para el jugador,
    // el coste de moverse no es información oculta
    terrainCells: JSON.parse(row.terrain_cells || '[]'),
    // Paredes por arista ([col, fila, lado]): geometría visible del mapa,
    // el jugador las ve igual que ve los obstáculos
    wallEdges: JSON.parse(row.wall_edges || '[]'),
    // Elevación por casilla ([col, fila, nivel]): geometría visible; subir de
    // nivel cuesta movimiento extra (no es información oculta)
    elevationCells: JSON.parse(row.elevation_cells || '[]'),
    // Fuentes de luz manuales ([col, fila]): braseros/velas del DM, visibles
    // para todos (son decorado; la niebla por luz llegará en la fase 12)
    lightCells: JSON.parse(row.light_cells || '[]'),
    // Fluidos ([col, fila, tipo]): sus casillas y reglas son visibles para
    // todos; las tiradas, el daño y los estados se resuelven en servidor.
    fluidCells: JSON.parse(row.fluid_cells || '[]'),
    notes: forPlayer ? '' : row.notes,
    // Para el jugador, toda sala que recibe es visible (aunque el DM la
    // tenga sin revelar y solo la vea él por tener ahí su personaje)
    revealed: forPlayer ? true : Boolean(row.revealed),
  };
}

// dc (dificultad de la tirada para forzarla) es secreto para el jugador,
// igual que la CA de un enemigo: solo se revela al resolver el intento.
// skill (qué habilidad tira) sí es público, para que sepa qué le espera.
export function serializeDoor(row, { forPlayer = false } = {}) {
  return {
    id: row.id,
    fromRoomId: row.from_room_id,
    toRoomId: row.to_room_id,
    fromX: row.from_x,
    fromY: row.from_y,
    toX: row.to_x,
    toY: row.to_y,
    kind: row.kind,
    control: row.control,
    isOpen: Boolean(row.is_open),
    skill: row.skill ?? null,
    dc: forPlayer ? undefined : row.dc ?? null,
  };
}

export function serializeToken(row, { forPlayer = false } = {}) {
  const loot = JSON.parse(row.loot || '[]');
  // La caldera comunica las heridas por estado. Conservar el cero para el cadáver.
  const hideDragonHp = forPlayer && row.is_primordial;
  return {
    id: row.id,
    roomId: row.room_id,
    kind: row.kind,
    name: row.name,
    // El índice permite consultar la ficha SRD completa, así que solo viaja
    // al DM. El jugador recibe nombre, avatar y barra, pero no los stats base.
    monsterIndex: forPlayer ? undefined : row.monster_index,
    x: row.x,
    y: row.y,
    altitude: row.altitude ?? 0,
    hidden: Boolean(row.hidden),
    // HP del tracker si el marcador está enlazado a un combatiente. Solo
    // viaja para marcadores visibles: un enemigo a la vista muestra su barra
    // de vida (decisión de producto), uno oculto o sin revelar ni se envía.
    hp: hideDragonHp && row.combatant_hp !== 0 ? null : Number.isInteger(row.combatant_hp) ? row.combatant_hp : null,
    hpMax: !hideDragonHp && Number.isInteger(row.combatant_hp_max) ? row.combatant_hp_max : null,
    // Jefe (personaje kind='boss') enlazado, si lo hay: se pinta con su
    // avatar en vez del marcador genérico. Sin jefe, la figura de un escenario
    // de fábrica usa la imagen del administrador, y un monstruo del compendio
    // la personalizada que el DM le puso en el bestiario. Con nombre oculto
    // (`true_name`), la imagen de monstruo/escenario no viaja al jugador para
    // no delatar qué criatura es antes de revelarla.
    characterId: forPlayer ? undefined : row.character_id ?? null,
    avatarUrl:
      forPlayer && row.true_name
        ? row.boss_avatar_path ?? null
        : row.boss_avatar_path ?? row.figure_avatar_path ?? row.monster_avatar_path ?? null,
    // Igual que en la puerta: skill público (sabes qué tiras), dc secreto
    // hasta resolver el intento de interactuar (trampa/objeto).
    skill: row.skill ?? null,
    dc: forPlayer ? undefined : row.dc ?? null,
    // Las dos ramas son notas privadas de preparación del DM. La ruta de
    // interacción devuelve al jugador solo la consecuencia ya resuelta.
    successConsequence: forPlayer ? undefined : row.success_consequence ?? '',
    failureConsequence: forPlayer ? undefined : row.failure_consequence ?? '',
    consequenceScope: forPlayer ? undefined : row.consequence_scope ?? 'player',
    // La CD de detección y el alcance de criaturas son herramientas del DM.
    // Una trampa oculta ni siquiera llega al jugador; al descubrirse tampoco
    // se filtra su CD, para no revelar más información de la necesaria.
    perceptionDc: forPlayer ? undefined : row.perception_dc ?? null,
    visionRadius: forPlayer ? undefined : row.vision_radius ?? 6,
    // Variantes por instancia y botín (Fases 17/20): información de DM. El
    // jugador nunca ve los stats retocados de un enemigo ni su botín antes de
    // saquearlo; `hasLoot` sí viaja para poder pintar un marcador saqueable.
    overrides: forPlayer ? undefined : JSON.parse(row.overrides || '{}'),
    loot: forPlayer ? undefined : loot,
    hasLoot: loot.length > 0,
    // Fase 4d, solo para el DM: nombre real (si la mesa ve otro) y la
    // presentación de jefe. Al jugador no le llega ni que existan.
    trueName: forPlayer ? undefined : row.true_name ?? null,
    bossIntro: forPlayer ? undefined : Boolean(row.boss_intro),
    bossTitle: forPlayer ? undefined : row.boss_title ?? null,
    bossIntroShown: forPlayer ? undefined : Boolean(row.boss_intro_shown),
  };
}

export function getActiveMapId(campaignId) {
  return db.prepare('SELECT active_map_id FROM game_tables WHERE campaign_id = ?').get(campaignId)
    ?.active_map_id;
}

// Tablero nuevo en blanco, con su primera planta
export const createMap = db.transaction((campaignId, name) => {
  const { lastInsertRowid } = db
    .prepare('INSERT INTO maps (campaign_id, name) VALUES (?, ?)')
    .run(campaignId, name.slice(0, 80));
  db.prepare("INSERT INTO map_floors (map_id, name, position) VALUES (?, 'Planta 1', 0)").run(lastInsertRowid);
  return Number(lastInsertRowid);
});

export function getMap(campaignId, mapId) {
  return db.prepare('SELECT * FROM maps WHERE id = ? AND campaign_id = ?').get(mapId, campaignId);
}

export function getFloor(mapId, floorId) {
  return db.prepare('SELECT * FROM map_floors WHERE id = ? AND map_id = ?').get(floorId, mapId);
}

// Sala solo si pertenece al mapa indicado (a través de su planta)
export function getRoom(mapId, roomId) {
  return db
    .prepare(
      `SELECT r.* FROM map_rooms r JOIN map_floors f ON f.id = r.floor_id
       WHERE r.id = ? AND f.map_id = ?`
    )
    .get(roomId, mapId);
}

// Marcador solo si pertenece al mapa indicado (sala → planta → mapa)
export function getToken(mapId, tokenId) {
  return db
    .prepare(
      `SELECT t.* FROM map_tokens t
       JOIN map_rooms r ON r.id = t.room_id
       JOIN map_floors f ON f.id = r.floor_id
       WHERE t.id = ? AND f.map_id = ?`
    )
    .get(tokenId, mapId);
}

export function touchMap(mapId) {
  db.prepare("UPDATE maps SET updated_at = datetime('now') WHERE id = ?").run(mapId);
}

export function serializeCharacterToken(row) {
  return {
    id: row.id,
    characterId: row.character_id,
    roomId: row.room_id,
    name: row.character_name,
    ownerUserId: row.user_id,
    avatarUrl: row.avatar_path,
    miniature: tableMiniature(row),
    speed: row.speed,
    hp: row.hp_current,
    hpMax: row.hp_max,
    x: row.x,
    y: row.y,
    altitude: row.altitude ?? 0,
  };
}

function loadCharacterTokens(mapId) {
  return db
    .prepare(
      `SELECT t.*, c.name AS character_name, c.user_id, c.avatar_path, c.speed,
              c.hp_current, c.hp_max, c.darkvision, c.race_index, c.class_index, c.inventory, c.miniature
       FROM map_character_tokens t JOIN characters c ON c.id = t.character_id
       WHERE t.map_id = ? ORDER BY t.id`
    )
    .all(mapId);
}

// Crea el token de los personajes de la campaña que aún no lo tienen en
// este mapa, en la primera casilla libre de la primera sala revelada.
// Se llama al servir el mapa activo: si no hay salas reveladas, el
// personaje espera fuera del tablero sin token.
export function ensureCharacterTokens(map, campaignId) {
  // Solo PJ: un jefe (kind='boss') asignado por error a una campaña no debe
  // aparecer solo en el tablero como si fuera un personaje jugador — los
  // jefes se colocan a mano en el editor, enlazados a un marcador 'enemigo'.
  // Un personaje a medio crear tampoco: todavía no tiene PG ni clase.
  const characters = db
    .prepare("SELECT id FROM characters WHERE campaign_id = ? AND kind = 'pj' AND status = 'complete'")
    .all(campaignId);
  if (!characters.length) return;

  const existing = new Set(
    db.prepare('SELECT character_id FROM map_character_tokens WHERE map_id = ?').all(map.id).map((r) => r.character_id)
  );
  const missing = characters.filter((c) => !existing.has(c.id));
  if (!missing.length) return;

  const spawnRooms = db
    .prepare(
      `SELECT r.* FROM map_rooms r JOIN map_floors f ON f.id = r.floor_id
       WHERE f.map_id = ? AND r.revealed = 1 ORDER BY f.position, r.id`
    )
    .all(map.id);
  if (!spawnRooms.length) return;

  const occupied = new Set(
    [
      ...db.prepare('SELECT x, y FROM map_character_tokens WHERE map_id = ?').all(map.id),
      ...db
        .prepare(
          `SELECT t.x, t.y FROM map_tokens t JOIN map_rooms r ON r.id = t.room_id
           JOIN map_floors f ON f.id = r.floor_id WHERE f.map_id = ?`
        )
        .all(map.id),
    ].map((p) => `${p.x},${p.y}`)
  );

  const insert = db.prepare(
    'INSERT INTO map_character_tokens (map_id, character_id, room_id, x, y) VALUES (?, ?, ?, ?, ?)'
  );
  for (const character of missing) {
    let placed = false;
    // Pase 1: casillas de aparición marcadas por el DM (Fase 8.8), si las hay
    for (const room of spawnRooms) {
      const spawnCells = JSON.parse(room.spawn_cells || '[]');
      for (const [c, r] of spawnCells) {
        if (placed) break;
        const key = `${room.x + c},${room.y + r}`;
        if (occupied.has(key)) continue;
        insert.run(map.id, character.id, room.id, room.x + c, room.y + r);
        occupied.add(key);
        placed = true;
      }
      if (placed) break;
    }
    if (placed) continue;
    // Pase 2 (respaldo): primera casilla libre de la primera sala revelada
    for (const room of spawnRooms) {
      const disabled = new Set(
        [
          ...JSON.parse(room.disabled_cells || '[]'),
          ...JSON.parse(room.obstacle_cells || '[]'),
        ].map(([c, r]) => `${c},${r}`)
      );
      for (let r = 0; r < room.height && !placed; r += 1) {
        for (let c = 0; c < room.width && !placed; c += 1) {
          if (disabled.has(`${c},${r}`)) continue;
          const key = `${room.x + c},${room.y + r}`;
          if (occupied.has(key)) continue;
          insert.run(map.id, character.id, room.id, room.x + c, room.y + r);
          occupied.add(key);
          placed = true;
        }
      }
      if (placed) break;
    }
  }
}

// Al revelarse salas del mapa activo, sus enemigos visibles entran al
// tracker de iniciativa (una sola vez por marcador, enlazados por
// map_token_id). HP y CA salen del compendio SRD si el marcador tiene
// monster_index. `startCombat=false` permite preparar un escenario antes de
// que haya PJ sin crear un turno huérfano entre enemigos.
export function spawnEncounterTransition({
  added,
  startCombat,
  combatActiveBefore,
  activeEnemiesBefore,
}) {
  const canStart = added > 0 && startCombat;
  return {
    turnModeActivated: canStart && !combatActiveBefore,
    // Es un encuentro nuevo si la aparición reactiva una mesa libre O si es
    // el primer enemigo vivo que entra mientras la mesa ya contaba rondas. Si
    // ya había enemigos vivos, es un refuerzo y no repite el cartel.
    encounterStarted: canStart && (!combatActiveBefore || !activeEnemiesBefore),
  };
}

export function spawnRoomEnemies(campaignId, roomIds, { startCombat = true, tokenId = null } = {}) {
  if (!roomIds.length) return { added: 0, turnModeActivated: false, encounterStarted: false };
  const placeholders = roomIds.map(() => '?').join(', ');
  const enemies = db
    .prepare(
      `SELECT * FROM map_tokens WHERE room_id IN (${placeholders})
       AND kind = 'enemigo' AND hidden = 0`
    )
    .all(...roomIds)
    .filter((enemy) => tokenId === null || enemy.id === tokenId);
  if (!enemies.length) return { added: 0, turnModeActivated: false, encounterStarted: false };

  const tableBefore = db
    .prepare('SELECT combat_active FROM game_tables WHERE campaign_id = ?')
    .get(campaignId);
  const activeEnemiesBefore = Boolean(
    db
      .prepare(
        `SELECT 1 FROM combatants
         WHERE campaign_id = ? AND kind = 'enemigo'
           AND (hp_current IS NULL OR hp_current > 0)
         LIMIT 1`
      )
      .get(campaignId)
  );

  const already = new Set(
    db
      .prepare('SELECT map_token_id FROM combatants WHERE campaign_id = ? AND map_token_id IS NOT NULL')
      .all(campaignId)
      .map((r) => r.map_token_id)
  );
  const insert = db.prepare(
    `INSERT INTO combatants (campaign_id, kind, name, initiative, hp_current, hp_max, ac,
     monster_index, map_token_id, overrides, initiative_source, initiative_d20, initiative_mod)
     VALUES (?, 'enemigo', ?, ?, ?, ?, ?, ?, ?, ?, 'auto', ?, ?)`
  );

  let added = 0;
  const discovered = [];
  for (const enemy of enemies) {
    if (already.has(enemy.id)) continue;
    let hp = null;
    let ac = null;
    if (enemy.character_id) {
      // Jefe (ficha completa del DM): sus stats mandan sobre el compendio.
      // Entra a plena vida (hp_max), como cualquier monstruo del SRD.
      const boss = db.prepare('SELECT hp_max, ac FROM characters WHERE id = ?').get(enemy.character_id);
      if (boss) {
        hp = boss.hp_max;
        ac = boss.ac;
      }
    }
    if (hp == null && enemy.monster_index) {
      const entry = db
        .prepare("SELECT data FROM srd_entries WHERE category = 'monsters' AND idx = ?")
        .get(enemy.monster_index);
      if (entry) {
        try {
          const data = JSON.parse(entry.data);
          hp = Number.isInteger(data.hit_points) ? data.hit_points : null;
          ac = Array.isArray(data.armor_class)
            ? data.armor_class[0]?.value ?? null
            : Number.isInteger(data.armor_class)
              ? data.armor_class
              : null;
        } catch {
          // sin estadísticas: el DM las pone a mano
        }
      }
    }
    // Variante por instancia (miniboss, Fase 17): los stats de ESTE marcador
    // mandan sobre el jefe/SRD. Se copian al combatiente para que el bloque
    // de estadísticas del DM aplique también los deltas de ataque/daño.
    const overrides = JSON.parse(enemy.overrides || '{}');
    if (Number.isInteger(overrides.hp)) hp = overrides.hp;
    if (Number.isInteger(overrides.ac)) ac = overrides.ac;

    // Iniciativa tirada sola (1d20+DES del monstruo), como cualquier otro
    // combatiente que se une con el modo por turnos activo. Se guarda el
    // desglose y el origen 'auto': sin ellos el tracker mostraría a estos
    // enemigos como «sin tirar» pese a tener iniciativa, y «respetar las
    // existentes» al abrir el combate volvería a tirar por ellos.
    const roll = rollInitiativeDetailed({ kind: 'enemigo', monster_index: enemy.monster_index });
    const inserted = insert.run(
      campaignId,
      enemy.name,
      roll.total,
      hp,
      hp,
      ac,
      enemy.monster_index,
      enemy.id,
      enemy.overrides || '{}',
      roll.d20,
      roll.modifier
    );
    syncBossResources(Number(inserted.lastInsertRowid));
    // Con el nombre oculto (Fase 4d) no entra en el bestiario: la ficha del
    // SRD delataría quién es. Entra al revelarlo.
    if (!enemy.true_name) discovered.push(enemy);
    added += 1;
  }
  if (discovered.length) discoverCreatures(campaignId, discovered);
  const transition = spawnEncounterTransition({
    added,
    startCombat,
    combatActiveBefore: Boolean(tableBefore?.combat_active),
    activeEnemiesBefore,
  });
  if (added > 0 && startCombat) {
    if (transition.turnModeActivated) {
      activateTurnMode(campaignId);
    } else {
      ensureTurnStarted(campaignId);
    }
  }
  // encounterStarted es el contrato para cartel + chat. No depende solo de
  // activar el modo: en una escaramuza la mesa puede estar ya en turnos antes
  // del primer enemigo. Los refuerzos de un combate en marcha no lo repiten.
  return { added, ...transition };
}

function loadMapContents(map) {
  const floors = db
    .prepare('SELECT * FROM map_floors WHERE map_id = ? ORDER BY position, id')
    .all(map.id);
  const rooms = db
    .prepare(
      `SELECT r.* FROM map_rooms r JOIN map_floors f ON f.id = r.floor_id
       WHERE f.map_id = ? ORDER BY r.id`
    )
    .all(map.id);
  const doors = db.prepare('SELECT * FROM map_doors WHERE map_id = ? ORDER BY id').all(map.id);
  // El HP de los enemigos llega del combatiente enlazado del tracker; si el
  // marcador está enlazado a un jefe (personaje kind='boss'), se trae su
  // avatar, y si es un monstruo del compendio, la imagen personalizada que
  // el DM de la campaña le haya puesto en el bestiario
  const tokens = db
    .prepare(
      `SELECT t.*, cb.hp_current AS combatant_hp, cb.hp_max AS combatant_hp_max, cb.primordial_parts IS NOT NULL AS is_primordial,
              boss.avatar_path AS boss_avatar_path,
              mi.avatar_path AS monster_avatar_path
       FROM map_tokens t
       JOIN map_rooms r ON r.id = t.room_id
       JOIN map_floors f ON f.id = r.floor_id
       LEFT JOIN combatants cb ON cb.map_token_id = t.id AND cb.campaign_id = ?
       LEFT JOIN characters boss ON boss.id = t.character_id
       LEFT JOIN campaigns cp ON cp.id = ?
       LEFT JOIN monster_images mi ON mi.user_id = cp.dm_user_id AND mi.monster_idx = t.monster_index
       WHERE f.map_id = ? ORDER BY t.id`
    )
    .all(map.campaign_id, map.campaign_id, map.id);
  // Un mapa montado desde un escenario de fábrica pinta sus figuras con la
  // imagen que les haya puesto el administrador de la instalación
  applySkirmishFigureImages(map.skirmish_preset_id, tokens);
  return { floors, rooms, doors, tokens };
}

// Los restos nunca contienen IDs de marcador, nombres ni contenido del botín.
function visibleScenery(map, rooms, cellVisible) {
  const byId = new Map(rooms.map((room) => [room.id, room]));
  const disabled = new Map();
  return db.prepare(`SELECT s.room_id AS roomId, s.col, s.row, s.model
    FROM map_floors f JOIN map_rooms r ON r.floor_id = f.id
    JOIN map_scenery s ON s.room_id = r.id WHERE f.map_id = ?`).all(map.id)
    .filter(({ roomId, col, row }) => {
      const room = byId.get(roomId);
      if (!room || col < 0 || row < 0 || col >= room.width || row >= room.height) return false;
      if (cellVisible && !cellVisible(roomId, room.x + col, room.y + row)) return false;
      if (!disabled.has(roomId)) disabled.set(roomId, JSON.parse(room.disabled_cells || '[]'));
      return !disabled.get(roomId).some(([x, y]) => x === col && y === row);
    });
}

// El paisaje se identifica por el escenario de origen, aunque cambie la
// ilustración. Con niebla por casilla no se prolongan los bordes visibles.
function landscape(map) {
  if (map.skirmish_preset_id === 'primordial' || map.skirmish_preset_id === 'puente-igneo') {
    return { ambience: 'forja' };
  }
  if (map.skirmish_preset_id === 'cripta-anegada') return { ambience: 'cripta' };
  return map.skirmish_preset_id === 'paso-del-cuervo' && map.vision_mode === 'sala'
    ? { landscape: 'desfiladero' } : {};
}

// Vista completa del DM: todas las salas, notas, puertas y marcadores
export function serializeFullMap(map, campaignId) {
  const { floors, rooms, doors, tokens } = loadMapContents(map);
  const round = db.prepare('SELECT combat_round FROM game_tables WHERE campaign_id = ?').get(campaignId)?.combat_round ?? 1;
  const zones = db
    .prepare('SELECT * FROM combat_zones WHERE map_id = ? AND expires_round >= ? ORDER BY id')
    .all(map.id, round)
    .map((zone) => ({
      id: zone.id,
      name: zone.name,
      visualType: zone.visual_type,
      cells: JSON.parse(zone.cells || '[]'),
      triggerTiming: zone.trigger_timing,
      saveAbility: zone.save_ability,
      saveDc: zone.save_dc,
      damageDice: zone.damage_dice,
      damageType: zone.damage_type,
      halfOnSave: Boolean(zone.half_on_save),
      condition: zone.condition,
      expiresRound: zone.expires_round,
    }));
  return {
    id: map.id,
    name: map.name,
    gridSize: map.grid_size,
    visionMode: map.vision_mode,
    visionRadius: map.vision_radius,
    wallColor: map.wall_color,
    wallLightEvery: map.wall_light_every,
    terrainStyle: map.terrain_style ?? 'construido',
    ...landscape(map),
    scenery: visibleScenery(map, rooms),
    fluidEffects: normalizeFluidEffects(map.fluid_effects),
    weather: map.weather ?? 'despejado',
    timeOfDay: map.time_of_day ?? 'dia',
    weatherIntensity: map.weather_intensity ?? 0.55,
    hazardZones: zones,
    isActive: getActiveMapId(campaignId) === map.id,
    floors: floors.map((f) => ({
      id: f.id,
      name: f.name,
      position: f.position,
      rooms: rooms.filter((r) => r.floor_id === f.id).map((r) => serializeRoom(r)),
    })),
    doors: doors.map(serializeDoor),
    tokens: tokens.map(serializeToken),
    characterTokens: loadCharacterTokens(map.id).map(serializeCharacterToken),
  };
}

// Capas de una sala con una entrada por casilla ([col, fila, ...])
const CELL_LAYERS = [
  'terrainCells', 'obstacleCells', 'paintedCells', 'spawnCells', 'elevationCells', 'fluidCells', 'lightCells',
];

// Casilla al otro lado de cada borde, y cómo se llama ese borde desde ella
const ACROSS = { n: [0, -1, 's'], s: [0, 1, 'n'], e: [1, 0, 'o'], o: [-1, 0, 'e'] };

// Paredes de una planta con niebla: solo las que limitan una casilla visible,
// cada una anclada a una casilla visible. Una pared compartida puede estar
// guardada en la casilla vecina oculta (incluso en una sala que no se envía):
// en ese caso viaja descrita desde el lado que sí se ve.
// - rooms: filas de map_rooms que el jugador conoce en esa planta
// - seen: Map de id de sala a Set de sus casillas visibles ('col,fila')
function fogWalls(rooms, seen) {
  const roomAt = new Map();
  for (const room of rooms) {
    for (const cell of seen.get(room.id) ?? []) {
      const [c, r] = cell.split(',').map(Number);
      roomAt.set(`${room.x + c},${room.y + r}`, room);
    }
  }
  const byRoom = new Map();
  const added = new Set();
  for (const room of rooms) {
    for (const [c, r, side] of JSON.parse(room.wall_edges || '[]')) {
      let anchor = room;
      let entry = [c, r, side];
      if (!seen.get(room.id)?.has(`${c},${r}`)) {
        const [dc, dr, opposite] = ACROSS[side];
        const x = room.x + c + dc;
        const y = room.y + r + dr;
        anchor = roomAt.get(`${x},${y}`);
        if (!anchor) continue;
        entry = [x - anchor.x, y - anchor.y, opposite];
      }
      const key = wallEdgeKey(room.x + c, room.y + r, side);
      if (added.has(key)) continue;
      added.add(key);
      if (!byRoom.has(anchor.id)) byRoom.set(anchor.id, []);
      byRoom.get(anchor.id).push(entry);
    }
  }
  return byRoom;
}

// Calcula exactamente qué salas, casillas y marcadores ve un usuario en este
// mapa. Lo reutilizan la serialización de `/mapa-activo`, el saqueo y los
// descubrimientos de criaturas/jefes para que ningún canal discrepe sobre la
// niebla de guerra.
export function playerVisibilityForMap(map, userId, { strictIndividual = false } = {}) {
  const { floors, rooms, doors, tokens } = loadMapContents(map);
  const characterTokens = loadCharacterTokens(map.id);
  const visible = new Set(rooms.filter((r) => r.revealed).map((r) => r.id));
  for (const t of characterTokens) {
    if (t.user_id === userId) visible.add(t.room_id);
  }
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const fluidEffects = normalizeFluidEffects(map.fluid_effects);

  // Niebla fina: con visión 'compartida' o 'individual', dentro de las
  // salas visibles solo se ve lo que alcanzan los tokens (la del grupo o
  // solo los del propio usuario). La visión nunca añade salas: solo recorta.
  // Sin tokens propios (espectador), `/mapa-activo` enseña a nivel de sala;
  // con `strictIndividual` (eventos de descubrimiento), un usuario sin ojos
  // propios en modo individual no recibe descubrimientos privados.
  const viewers =
    map.vision_mode === 'compartida' || (map.vision_mode === 'individual' && userId == null)
      ? characterTokens
      : map.vision_mode === 'individual'
        ? characterTokens.filter((t) => t.user_id === userId)
        : [];
  const blindInIndividual = strictIndividual && map.vision_mode === 'individual' && userId != null && viewers.length === 0;
  const useFog = blindInIndividual || ((map.vision_mode === 'compartida' || map.vision_mode === 'individual') && viewers.length > 0);

  const normalByFloor = new Map();
  let visionByFloor = null;
  if (useFog) {
    visionByFloor = new Map();
    for (const floor of floors) {
      const floorRooms = rooms.filter((r) => r.floor_id === floor.id && visible.has(r.id));
      const floorViewers = viewers.filter(
        (t) => roomById.get(t.room_id)?.floor_id === floor.id
      );
      if (!floorRooms.length || !floorViewers.length) {
        visionByFloor.set(floor.id, new Set());
        continue;
      }
      // Puertas cuyos extremos tocan alguna sala visible de esta planta: sus
      // aristas abren o cierran el muro para el cálculo de la línea de visión.
      const floorRoomIds = new Set(floorRooms.map((r) => r.id));
      const floorDoors = doors.filter(
        (d) => floorRoomIds.has(d.from_room_id) || floorRoomIds.has(d.to_room_id)
      );
      const eyes = floorViewers.map((t) => {
        const room = roomById.get(t.room_id);
        const fluidType = room ? fluidTypeAtRoomPosition(room, t.x, t.y) : null;
        const limit = fluidType ? fluidEffects[fluidType]?.visionRadius : null;
        const radius = Math.max(map.vision_radius, t.darkvision || 0);
        return { x: t.x, y: t.y, radius: limit ? Math.min(radius, limit) : radius };
      });
      const project = (list) => computeFloorVision({ rooms: floorRooms, doors: floorDoors, viewers: list });
      visionByFloor.set(floor.id, project(eyes));
      // Diferencia de proyecciones. En visión compartida basta que un
      // miembro vea en color. Nunca se envían radios ni casillas ocultas.
      if (eyes.some((v) => v.radius > map.vision_radius)) {
        normalByFloor.set(floor.id, project(eyes.map((v) => ({ ...v, radius: Math.min(v.radius, map.vision_radius) }))));
      }
    }
  }

  const cellVisible = (roomId, x, y) => {
    const room = roomById.get(roomId);
    if (!room || !visible.has(roomId)) return false;
    if (!useFog) return true;
    return visionByFloor.get(room.floor_id)?.has(`${x},${y}`) ?? false;
  };

  const isTokenVisible = (token) => Boolean(token && !token.hidden && cellVisible(token.room_id, token.x, token.y));

  return {
    floors,
    rooms,
    doors,
    tokens,
    characterTokens,
    roomById,
    fluidEffects,
    visible,
    useFog,
    visionByFloor,
    normalByFloor,
    cellVisible,
    isTokenVisible,
  };
}

// Vista del jugador: solo salas reveladas (sin notas del DM) y las puertas
// que tocan una sala visible, siempre que no sean de control del DM aún
// cerradas (una puerta secreta cerrada no existe para el jugador). La sala
// donde está un personaje del propio usuario siempre es visible para él,
// aunque el DM la tenga sin revelar: nunca pierdes de vista a tu personaje.
export function serializeMapForPlayer(map, userId) {
  const {
    floors,
    rooms,
    doors,
    tokens,
    characterTokens,
    fluidEffects,
    visible,
    useFog,
    visionByFloor,
    normalByFloor,
    cellVisible,
    isTokenVisible,
  } = playerVisibilityForMap(map, userId);
  const round = db.prepare('SELECT combat_round FROM game_tables WHERE campaign_id = ?').get(map.campaign_id)?.combat_round ?? 1;
  // Una zona de peligro solo existe para el jugador en las casillas que ve:
  // ni su nombre ni su forma pueden anticipar una sala oculta.
  const seesCell = ({ floorId, x, y }) => rooms.some((room) =>
    room.floor_id === floorId &&
    x >= room.x && x < room.x + room.width && y >= room.y && y < room.y + room.height &&
    cellVisible(room.id, x, y));
  const hazardZones = db
    .prepare('SELECT id, name, visual_type, cells, expires_round FROM combat_zones WHERE map_id = ? AND expires_round >= ? ORDER BY id')
    .all(map.id, round)
    .map((zone) => ({
      id: zone.id,
      name: zone.name,
      visualType: zone.visual_type,
      cells: JSON.parse(zone.cells || '[]').filter(seesCell),
      expiresRound: zone.expires_round,
    }))
    .filter((zone) => zone.cells.length);

  // Con niebla, las casillas de la sala fuera de visión viajan como
  // desactivadas (el cliente las pinta como vacío) y sin nada de lo que haya
  // en ellas; una sala sin ninguna casilla visible no se envía.
  const serializeFoggedRoom = (room, seen) => {
    const base = serializeRoom(room, { forPlayer: true });
    const vision = visionByFloor.get(room.floor_id) ?? new Set();
    const disabled = new Set(base.disabledCells.map(([c, r]) => `${c},${r}`));
    const normal = normalByFloor.get(room.floor_id);
    const nightCells = [];
    const visibleCells = new Set();
    for (let r = 0; r < room.height; r += 1) {
      for (let c = 0; c < room.width; c += 1) {
        if (disabled.has(`${c},${r}`)) continue;
        const key = (room.x + c) + ',' + (room.y + r);
        if (vision.has(key)) {
          visibleCells.add(c + ',' + r);
          if (normal && !normal.has(key)) nightCells.push([c, r]);
        } else disabled.add(c + ',' + r);
      }
    }
    if (!visibleCells.size) return null;
    seen.set(room.id, visibleCells);
    return {
      ...base,
      ...(nightCells.length ? { nightCells } : {}),
      ...Object.fromEntries(CELL_LAYERS.map((layer) => [
        layer,
        base[layer].filter(([c, r]) => visibleCells.has(c + ',' + r)),
      ])),
      disabledCells: [...disabled].map((entry) => entry.split(',').map(Number)),
    };
  };

  const serializeFloorRooms = (floorId) => {
    const floorRooms = rooms.filter((r) => r.floor_id === floorId && visible.has(r.id));
    if (!useFog) return floorRooms.map((r) => serializeRoom(r, { forPlayer: true }));
    const seen = new Map();
    const fogged = floorRooms.map((r) => serializeFoggedRoom(r, seen)).filter(Boolean);
    const walls = fogWalls(floorRooms, seen);
    return fogged.map((r) => ({ ...r, wallEdges: walls.get(r.id) ?? [] }));
  };

  return {
    id: map.id,
    name: map.name,
    gridSize: map.grid_size,
    wallColor: map.wall_color,
    wallLightEvery: map.wall_light_every,
    terrainStyle: map.terrain_style ?? 'construido',
    ...landscape(map),
    scenery: visibleScenery(map, rooms, cellVisible),
    fluidEffects,
    weather: map.weather ?? 'despejado',
    timeOfDay: map.time_of_day ?? 'dia',
    weatherIntensity: map.weather_intensity ?? 0.55,
    hazardZones,
    floors: floors.map((f) => ({
      id: f.id,
      name: f.name,
      position: f.position,
      rooms: serializeFloorRooms(f.id),
    })),
    doors: doors
      .filter(
        (d) =>
          (visible.has(d.from_room_id) || visible.has(d.to_room_id)) &&
          (d.control === 'jugador' || d.is_open) &&
          (cellVisible(d.from_room_id, d.from_x, d.from_y) ||
            cellVisible(d.to_room_id, d.to_x, d.to_y))
      )
      .map((d) => serializeDoor(d, { forPlayer: true })),
    // Un marcador oculto (trampa, tesoro) no existe para el jugador aunque
    // la sala esté visible; con niebla, tampoco los que quedan fuera de visión
    tokens: tokens
      .filter(isTokenVisible)
      .map((t) => serializeToken(t, { forPlayer: true })),
    characterTokens: characterTokens
      .filter(
        (t) =>
          visible.has(t.room_id) &&
          (t.user_id === userId || cellVisible(t.room_id, t.x, t.y))
      )
      .map(serializeCharacterToken),
  };
}
