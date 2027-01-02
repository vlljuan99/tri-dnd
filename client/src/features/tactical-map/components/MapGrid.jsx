import { cellGroundY } from '../domain/elevation.js';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { cellKey, disabledCellsToSet } from '../domain/cells.js';

export default function MapGrid({ map, visible, elevation, planning }) {
  const geometry = useMemo(() => {
    const positions = [];
    const cols = Math.ceil(map.width / map.gridSize);
    const rows = Math.ceil(map.height / map.gridSize);
    const disabled = disabledCellsToSet(map.disabledCells);
    const enabled = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && !disabled.has(cellKey(c, r));
    // La rejilla sigue las casillas existentes y no dibuja una hoja infinita
    // sobre el vacío entre salas. Cada arista compartida se pinta una sola vez.
    const height = (c,r) => enabled(c,r) ? cellGroundY(elevation,c,r) : 0;
    for (let row = 0; row <= rows; row += 1) {
      for (let col = 0; col <= cols; col += 1) {
        const x = Math.min(col * map.gridSize, map.width);
        const z = Math.min(row * map.gridSize, map.height);
        if (enabled(col, row) || enabled(col, row - 1)) {
          const y = .035 + Math.max(height(col,row), height(col,row-1));
          positions.push(x, y, z, Math.min(x + map.gridSize, map.width), y, z);
        }
        if (enabled(col, row) || enabled(col - 1, row)) {
          const y = .035 + Math.max(height(col,row), height(col-1,row));
          positions.push(x, y, z, x, y, Math.min(z + map.gridSize, map.height));
        }
      }
    }

    const nextGeometry = new THREE.BufferGeometry();
    nextGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    return nextGeometry;
  }, [map.gridSize, map.height, map.width, map.disabledCells, elevation]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  if (!visible) return null;

  return (
    <lineSegments name="rejilla" geometry={geometry} raycast={() => null}>
      <lineBasicMaterial color="#ddd4b8" transparent opacity={planning ? .34 : .095} depthWrite={false} />
    </lineSegments>
  );
}
