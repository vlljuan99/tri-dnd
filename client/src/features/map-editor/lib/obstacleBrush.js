// Un clic con el pincel de obstáculos. `painted` marca los que la ilustración ya
// trae dibujados: bloquean igual, pero el tablero no les pone pieza 3D.
// Repetir el mismo pincel borra; con el otro, el obstáculo cambia de tipo.
export function brushObstacle(room, [col, row], painted) {
  const same = ([c, r]) => c === col && r === row;
  const obstacles = room.obstacleCells ?? [];
  const drawn = room.paintedCells ?? [];
  const exists = obstacles.some(same);
  const erase = exists && drawn.some(same) === painted;
  const others = drawn.filter((cell) => !same(cell));
  return {
    obstacleCells: erase ? obstacles.filter((cell) => !same(cell)) : exists ? obstacles : [...obstacles, [col, row]],
    paintedCells: painted && !erase ? [...others, [col, row]] : others,
  };
}
