import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { cellGroundY } from '../domain/elevation.js';

// Terreno difícil: trazos sueltos, como grava dibujada en un plano, en vez de
// teñir la casilla. Se reconoce por la forma y deja ver el arte de debajo.
function strokeTexture(strokes) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  context.lineCap = context.lineJoin = 'round';
  for (const [width, style] of [[9, 'rgba(20,12,4,.55)'], [4.5, '#e2b266']]) {
    context.lineWidth = width;
    context.strokeStyle = style;
    for (const [start, ...points] of strokes) {
      context.beginPath();
      context.moveTo(...start);
      for (const point of points) context.lineTo(...point);
      context.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const GRAVEL = [[34, 40, 13], [88, 30, 9], [68, 72, 14], [28, 96, 9], [100, 98, 12]].map(([x, y, size]) => [
  [x - size, y + size * 0.55], [x - size * 0.1, y - size * 0.6], [x + size, y + size * 0.55],
]);
GRAVEL.push([[12,72],[62,22]], [[67,110],[116,61]]);
// Aspa entre esquinas: «aquí no se pisa», sin tapar la columna pintada
const BLOCKED = [
  [[14, 34], [14, 14], [34, 14]], [[94, 14], [114, 14], [114, 34]],
  [[114, 94], [114, 114], [94, 114]], [[34, 114], [14, 114], [14, 94]],
  [[46, 46], [82, 82]], [[82, 46], [46, 82]],
];

export default function DifficultTerrain(props) {
  return <CellMarks strokes={GRAVEL} opacity={0.5} {...props} />;
}

// Obstáculos que solo existen en la ilustración: siguen bloqueando el paso, así
// que se señalan mientras se planea un movimiento.
export function PaintedObstacles(props) {
  return <CellMarks strokes={BLOCKED} opacity={0.85} {...props} />;
}

function CellMarks({ cells, gridSize, elevation, strokes, opacity }) {
  const texture = useMemo(() => strokeTexture(strokes), [strokes]);
  useEffect(() => () => texture.dispose(), [texture]);
  const geometry = useMemo(() => {
    const positions = [];
    const uvs = [];
    const indices = [];
    for (const { col, row } of cells) {
      const y = 0.05 + cellGroundY(elevation, col, row);
      const index = positions.length / 3;
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        positions.push((col + u) * gridSize, y, (row + v) * gridSize);
        uvs.push(u, 1 - v);
      }
      indices.push(index, index + 2, index + 1, index, index + 3, index + 2);
    }
    const next = new THREE.BufferGeometry();
    next.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    next.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    next.setIndex(indices);
    return next;
  }, [cells, gridSize, elevation]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  if (!cells.length) return null;
  return (
    <mesh geometry={geometry} renderOrder={2} raycast={() => null}>
      <meshBasicMaterial map={texture} transparent opacity={opacity} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}
