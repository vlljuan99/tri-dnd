import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { cellGroundY } from '../domain/elevation.js';

// Terreno difícil: trazos sueltos, como grava dibujada en un plano, en vez de
// teñir la casilla. Se reconoce por la forma y deja ver el arte de debajo.
function strokeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  context.lineCap = context.lineJoin = 'round';
  for (const [width, style] of [[9, 'rgba(20,12,4,.55)'], [4.5, '#e2b266']]) {
    context.lineWidth = width;
    context.strokeStyle = style;
    for (const [x, y, size] of [[34, 40, 13], [88, 30, 9], [68, 72, 14], [28, 96, 9], [100, 98, 12]]) {
      context.beginPath();
      context.moveTo(x - size, y + size * 0.55);
      context.lineTo(x - size * 0.1, y - size * 0.6);
      context.lineTo(x + size, y + size * 0.55);
      context.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export default function DifficultTerrain({ cells, gridSize, elevation }) {
  const texture = useMemo(strokeTexture, []);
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
      <meshBasicMaterial map={texture} transparent opacity={0.5} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}
