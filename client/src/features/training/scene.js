// El puente de entrenamiento: un mapa con la misma forma que los del tablero,
// así movimiento, visión y plantillas usan el dominio de siempre. Arriba
// esperan los trasgos; el agua se vadea a coste doble.

const COLS = 8;
const ROWS = 10;
export const BRIDGE_COLS = [3, 4];
export const RIVER_ROWS = [4, 5, 6];

const water = RIVER_ROWS.flatMap((row) => Array.from({ length: COLS }, (_, col) => [col, row, 'agua']))
  .filter(([col]) => !BRIDGE_COLS.includes(col));

export const BRIDGE = Object.freeze({
  gridSize: 1,
  width: COLS,
  height: ROWS,
  disabledCells: [],
  doors: [],
  rooms: [{
    col: 0, row: 0, width: COLS, height: ROWS,
    disabledCells: [],
    obstacleCells: [[1, 1], [6, 8], [0, 8]],
    terrainCells: [[4, 5, 2]],
    fluidCells: water,
  }],
});

export const START = Object.freeze({ col: 3, row: 8 });

const goblin = { kind: 'enemigo', hp: 7, hpMax: 7, ac: 15, abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } };

// Datos del SRD 5.1. El guardia empieza herido para poder ensayar curaciones.
export const CREATURES = Object.freeze([
  { ...goblin, id: 'trasgo', name: 'Trasgo', col: 3, row: 3 },
  { ...goblin, id: 'arquero', name: 'Trasgo arquero', col: 6, row: 1 },
  { id: 'guardia', name: 'Guardia', kind: 'aliado', col: 4, row: 4, hp: 6, hpMax: 11, ac: 16,
    abilities: { str: 13, dex: 12, con: 12, int: 10, wis: 11, cha: 10 } },
]);

/** Flecha del trasgo arquero, para ensayar la concentración. */
export const ARROW = Object.freeze({ dice: '1d6', modifier: 2 });

/** Piedra con una inscripción junto a la salida: se investiga desde una casilla contigua. */
export const INSCRIPTION = Object.freeze({
  col: 6, row: 8, dc: 12,
  text: '«Quien cruce, pise a la izquierda.» Ya sabes por qué: las tablas rotas de la derecha cuestan el doble.',
});

const at = (cells, col, row) => (cells ?? []).some(([c, r]) => c === col && r === row);

/** Qué hay en el suelo: 'inscripcion', 'roca', 'agua', 'rota', 'puente' u 'orilla'. */
export function groundAt(col, row) {
  const [room] = BRIDGE.rooms;
  if (col === INSCRIPTION.col && row === INSCRIPTION.row) return 'inscripcion';
  if (at(room.obstacleCells, col, row)) return 'roca';
  if (at(room.fluidCells, col, row)) return 'agua';
  if (at(room.terrainCells, col, row)) return 'rota';
  return RIVER_ROWS.includes(row) ? 'puente' : 'orilla';
}

export const GROUND_LABEL = {
  inscripcion: 'piedra con una inscripción, no se puede pasar', roca: 'roca, no se puede pasar', agua: 'agua, coste doble', rota: 'tablas rotas, coste doble', puente: 'puente', orilla: 'orilla',
};
