// La niebla recorta en el servidor todas las capas por casilla de una sala vista
// en parte: el jugador no recibe la geometría de lo que no ve.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tridnd-niebla-'));
process.env.TRIDND_DATA_DIR = dataDir;
const { db, runMigrations } = await import('../../db.js');
const { serializeFullMap, serializeMapForPlayer } = await import('../mapLibrary.js');
const { movementRoute } = await import('../movementRoute.js');
runMigrations();

after(() => {
  db.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const id = (sql, ...values) => Number(db.prepare(sql).run(...values).lastInsertRowid);

const user = id("INSERT INTO users (username, password_hash, display_name) VALUES ('ana', 'x', 'Ana')");
const campaign = id("INSERT INTO campaigns (name, dm_user_id, invite_code) VALUES ('Niebla', ?, 'NIEBLA')", user);
const character = id(
  "INSERT INTO characters (user_id, campaign_id, name, abilities) VALUES (?, ?, 'Vigía', '{}')",
  user,
  campaign
);
const mapId = id(
  "INSERT INTO maps (campaign_id, name, vision_mode, vision_radius) VALUES (?, 'Cripta', 'individual', 2)",
  campaign
);
const floor = id("INSERT INTO map_floors (map_id, name, position) VALUES (?, 'Planta', 0)", mapId);

function addRoom(name, x, y, width, height, layers = {}, revealed = 1) {
  const roomId = id(
    'INSERT INTO map_rooms (floor_id, name, x, y, width, height, revealed) VALUES (?, ?, ?, ?, ?, ?, ?)',
    floor, name, x, y, width, height, revealed
  );
  for (const [column, value] of Object.entries(layers)) {
    db.prepare(`UPDATE map_rooms SET ${column} = ? WHERE id = ?`).run(JSON.stringify(value), roomId);
  }
  return roomId;
}

// El PJ está en (0,0) con alcance 2: ve las columnas 0 a 2.
const hall = addRoom('Nave', 0, 0, 6, 2, {
  terrain_cells: [[1, 0, 2], [4, 0, 2]],
  obstacle_cells: [[2, 0], [4, 1]],
  spawn_cells: [[1, 1], [5, 0]],
  elevation_cells: [[2, 1, 1], [3, 0, 2]],
  fluid_cells: [[1, 0, 'agua'], [3, 1, 'agua']],
  light_cells: [[0, 1], [5, 1]],
  wall_edges: [
    [0, 0, 'n'], // casilla visible
    [3, 1, 'o'], // guardada en la casilla oculta, limita la visible (2,1)
    [2, 1, 'e'], // la misma pared, guardada también desde el lado visible
    [4, 0, 'n'], // entre dos casillas en niebla
  ],
});
// Sala vecina entera en niebla, dueña de la pared que comparte con la nave
addRoom('Cripta', 3, -2, 3, 2, { wall_edges: [[0, 1, 's']] });
addRoom('Capilla', 6, 0, 2, 2, { wall_edges: [[0, 0, 'o']] });
// Vecina al norte de la columna 2: su pared inferior limita una casilla visible
addRoom('Alero', 2, -3, 1, 2, {});
addRoom('Osario', 2, -1, 4, 1, { wall_edges: [[1, 0, 'o'], [0, 0, 's'], [3, 0, 's']] });
addRoom('Secreta', 0, 2, 3, 1, { wall_edges: [[0, 0, 'n']] }, 0);

id(
  'INSERT INTO map_character_tokens (map_id, character_id, room_id, x, y) VALUES (?, ?, ?, 0, 0)',
  mapId, character, hall
);

const map = () => db.prepare('SELECT * FROM maps WHERE id = ?').get(mapId);
const roomsOf = (view) => view.floors[0].rooms;
const named = (view, name) => roomsOf(view).find((room) => room.name === name);

// Paredes en coordenadas de la planta, sin depender de en qué sala viajen
function edges(view) {
  return new Set(
    roomsOf(view).flatMap((room) => room.wallEdges.map(([c, r, side]) => {
      const x = room.x + c;
      const y = room.y + r;
      if (side === 'n') return `h:${x},${y}`;
      if (side === 's') return `h:${x},${y + 1}`;
      return `v:${side === 'o' ? x : x + 1},${y}`;
    }))
  );
}

const layers = [
  ['terrainCells', 'el terreno difícil', [[1, 0, 2]]],
  ['obstacleCells', 'los obstáculos', [[2, 0]]],
  ['spawnCells', 'las casillas de aparición', [[1, 1]]],
  ['elevationCells', 'la elevación', [[2, 1, 1]]],
  ['fluidCells', 'los fluidos', [[1, 0, 'agua']]],
  ['lightCells', 'las luces', [[0, 1]]],
];

for (const [field, label, seen] of layers) {
  test(`el jugador solo recibe ${label} de las casillas que ve`, () => {
    const full = named(serializeFullMap(map(), campaign), 'Nave')[field];
    assert.equal(full.length, 2, 'el DM recibe la capa completa');
    assert.deepEqual(named(serializeMapForPlayer(map(), user), 'Nave')[field], seen);
  });
}

test('las paredes del jugador son solo las que limitan una casilla visible', () => {
  const view = serializeMapForPlayer(map(), user);
  assert.deepEqual(
    [...edges(view)].sort(),
    [
      'h:0,0', // borde norte de la casilla del PJ
      'h:2,0', // guardada en el Osario, entre su casilla (2,-1) y la (2,0) de la nave
      'v:3,1', // guardada desde la casilla oculta de la propia nave
    ]
  );
});

test('cada pared viaja anclada a una casilla visible y sin repetirse', () => {
  const view = serializeMapForPlayer(map(), user);
  let total = 0;
  for (const room of roomsOf(view)) {
    const disabled = new Set(room.disabledCells.map(([c, r]) => `${c},${r}`));
    for (const [c, r] of room.wallEdges) {
      total += 1;
      assert.ok(c >= 0 && r >= 0 && c < room.width && r < room.height, `${room.name}: ${c},${r}`);
      assert.ok(!disabled.has(`${c},${r}`), `${room.name}: ${c},${r} está en niebla`);
    }
  }
  assert.equal(total, edges(view).size);
});

test('una pared guardada en una sala que el jugador no recibe llega por el lado visible', () => {
  // Solo queda la pared de la Capilla, pegada ahora a la columna visible
  db.prepare("UPDATE map_rooms SET x = 3 WHERE name = 'Capilla'").run();
  db.prepare('UPDATE map_rooms SET disabled_cells = ? WHERE id = ?')
    .run(JSON.stringify([[3, 0], [3, 1], [4, 0], [4, 1]]), hall);
  try {
    const view = serializeMapForPlayer(map(), user);
    assert.equal(named(view, 'Capilla'), undefined);
    assert.ok(edges(view).has('v:3,0'));
    assert.ok(named(view, 'Nave').wallEdges.some(([c, r, side]) => c === 2 && r === 0 && side === 'e'));
  } finally {
    db.prepare("UPDATE map_rooms SET x = 6 WHERE name = 'Capilla'").run();
    db.prepare("UPDATE map_rooms SET disabled_cells = '[]' WHERE id = ?").run(hall);
  }
});

test('el DM y los mapas sin niebla reciben las salas tal como están guardadas', () => {
  const full = named(serializeFullMap(map(), campaign), 'Nave');
  assert.equal(full.wallEdges.length, 4);
  assert.deepEqual(full.disabledCells, []);

  db.prepare("UPDATE maps SET vision_mode = 'sala' WHERE id = ?").run(mapId);
  try {
    const player = named(serializeMapForPlayer(map(), user), 'Nave');
    for (const [field] of layers) assert.deepEqual(player[field], full[field]);
    assert.deepEqual(player.wallEdges, full.wallEdges);
  } finally {
    db.prepare("UPDATE maps SET vision_mode = 'individual' WHERE id = ?").run(mapId);
  }
});

test('el servidor sigue validando el movimiento con la sala completa', () => {
  const room = db.prepare('SELECT * FROM map_rooms WHERE id = ?').get(hall);
  serializeMapForPlayer(map(), user);
  // (4,1) es un obstáculo que el jugador no recibe
  assert.equal(movementRoute(map(), room, { x: 0, y: 0 }, { x: 4, y: 1 }, { player: true }), null);
});

test('una zona de peligro solo llega en las casillas que ve el jugador', () => {
  const secret = db.prepare("SELECT x, y FROM map_rooms WHERE name = 'Secreta'").get();
  const addZone = (name, cells) => id(
    `INSERT INTO combat_zones (campaign_id, map_id, name, cells, save_ability, save_dc, damage_dice, damage_type, expires_round)
     VALUES (?, ?, ?, ?, 'dex', 12, '1d6', 'fire', 99)`,
    campaign, mapId, name, JSON.stringify(cells.map(([x, y]) => ({ floorId: floor, x, y })))
  );
  const partial = addZone('Llamas', [[1, 0], [5, 0]]);
  const hidden = addZone('Fuego de la cripta secreta', [[secret.x, secret.y]]);
  const zones = () => serializeMapForPlayer(map(), user).hazardZones;
  try {
    assert.deepEqual(zones().map(({ id: zoneId, cells }) => [zoneId, cells]), [[partial, [{ floorId: floor, x: 1, y: 0 }]]]);
    // Sin niebla se ven enteras las salas reveladas, pero no la oculta
    db.prepare("UPDATE maps SET vision_mode = 'sala' WHERE id = ?").run(mapId);
    assert.deepEqual(zones().map(({ id: zoneId, cells }) => [zoneId, cells.length]), [[partial, 2]]);
    assert.equal(serializeFullMap(map(), campaign).hazardZones.length, 2);
  } finally {
    db.prepare("UPDATE maps SET vision_mode = 'individual' WHERE id = ?").run(mapId);
    db.prepare('DELETE FROM combat_zones WHERE id IN (?, ?)').run(partial, hidden);
  }
});
