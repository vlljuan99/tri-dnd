import { useBoardReducedMotion } from '../hooks/useBoardReducedMotion.js';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { cellGroundY, tokenGroundY } from '../domain/elevation.js';

// Se distingue al atacante (mira partida) del primer paso que abandona
// su alcance (triángulo). Varios rivales pueden compartir el mismo paso.
export function ThreatMarkers({ threats, size, elevation }) {
  const steps = new Map(threats.map(({ step, cell }) => [step, cell]));
  return (
    <group>
      {threats.map(({ attacker }) => (
        <group key={attacker.id} position={[attacker.position.x, tokenGroundY(elevation, attacker.position, size) + 0.13, attacker.position.z]}>
          {[0, 1, 2, 3].map((i) => (
            <mesh key={i} rotation={[-Math.PI / 2, 0, i * Math.PI / 2 + 0.13]} raycast={() => null}>
              <ringGeometry args={[size * 0.54, size * 0.63, 18, 1, 0, 1.31]} />
              <meshBasicMaterial color="#ff633c" toneMapped={false} />
            </mesh>
          ))}
        </group>
      ))}
      {[...steps].map(([step, { col, row }]) => (
        <group key={step} scale={size} rotation={[-Math.PI / 2, 0, 0]}
          position={[(col + 0.5) * size, cellGroundY(elevation, col, row) + 0.085, (row + 0.5) * size]}>
          <mesh raycast={() => null}>
            <circleGeometry args={[0.43, 3, Math.PI / 2]} />
            <meshBasicMaterial color="#ff8b42" toneMapped={false} />
          </mesh>
          {[0.096, -0.116].map((y) => (
            <mesh key={y} position={[0, y, 0.012]} raycast={() => null}>
              <planeGeometry args={[0.086, y > 0 ? 0.232 : 0.085]} />
              <meshBasicMaterial color="#301718" toneMapped={false} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

// Una sola malla para todos los giros del recorrido. La punta señala la
// siguiente casilla y el aro marca el destino, incluso con la cámara girada.
export function PathMarkers({ cells, gridSize, tooFar, elevation }) {
  const arrows = useRef(null);
  const shape = useMemo(() => new THREE.Shape()
    .moveTo(-0.3, -0.07).lineTo(0, 0.21).lineTo(0.3, -0.07)
    .lineTo(0.3, -0.23).lineTo(0, 0.03).lineTo(-0.3, -0.23).closePath(), []);
  const color = tooFar ? '#ff8264' : '#ffe4a0';
  const end = cells.at(-1);
  useLayoutEffect(() => {
    if (!arrows.current) return;
    const transform = new THREE.Object3D();
    transform.scale.setScalar(gridSize);
    for (let i = 0; i < cells.length - 1; i++) {
      const { col, row } = cells[i];
      const next = cells[i + 1];
      transform.rotation.set(-Math.PI / 2, 0, Math.atan2(col - next.col, row - next.row));
      transform.position.set((col + 0.5) * gridSize, cellGroundY(elevation, col, row) + 0.06, (row + 0.5) * gridSize);
      transform.updateMatrix();
      arrows.current.setMatrixAt(i, transform.matrix);
    }
    arrows.current.instanceMatrix.needsUpdate = true;
  }, [cells, elevation, gridSize]);
  return (
    <>
      <MovementRange cells={cells} gridSize={gridSize} color={tooFar ? '#c3371c' : '#e8b44e'}
        opacity={0.28} y={0.028} elevation={elevation} />
      {cells.length > 1 && (
        <instancedMesh ref={arrows} args={[null, null, cells.length - 1]} frustumCulled={false} raycast={() => null}>
          <shapeGeometry args={[shape]} />
          <meshBasicMaterial color={color} toneMapped={false} />
        </instancedMesh>
      )}
      <mesh position={[(end.col + 0.5) * gridSize, cellGroundY(elevation, end.col, end.row) + 0.06, (end.row + 0.5) * gridSize]}
        rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <ringGeometry args={[0.29 * gridSize, 0.37 * gridSize, 36]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>
    </>
  );
}

function OverlayCell({ col, row, gridSize, color, opacity, y, animated, index, shape }) {
  const meshRef = useRef(null);
  const materialRef = useRef(null);
  const startRef = useRef(null);
  useFrame(({ clock }) => {
    if (!animated || !meshRef.current || !materialRef.current) return;
    if (startRef.current == null) startRef.current = clock.elapsedTime;
    const age = Math.max(0, (clock.elapsedTime - startRef.current) * 2.7 - index * 0.045);
    const reveal = Math.min(1, age);
    const pulse = 0.92 + Math.sin(clock.elapsedTime * 3.4 + index * 0.31) * 0.06;
    meshRef.current.scale.setScalar(reveal * pulse);
    materialRef.current.opacity = opacity * reveal * (0.82 + Math.sin(clock.elapsedTime * 2.5 + index) * 0.12);
  });
  return (
    <mesh
      ref={meshRef}
      rotation={[-Math.PI / 2, 0, 0]}
      position={[(col + 0.5) * gridSize, y, (row + 0.5) * gridSize]}
      scale={animated ? 0.01 : 1}
      raycast={() => null}
    >
      {shape === 'vision' ? <ringGeometry args={[gridSize * .31,gridSize * .43,24]} />
        : shape === 'peligro' ? <ringGeometry args={[gridSize * .22,gridSize * .48,3,1,Math.PI/2]} />
        : <planeGeometry args={[gridSize * .92,gridSize * .92]} />}
      <meshBasicMaterial ref={materialRef} color={color} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  );
}

// Overlay de casillas sobre el suelo, sin capturar clics. Se usa para el
// área de movimiento del combatiente activo (verde musgo), el camino de la
// vista previa de movimiento (dorado) y el terreno difícil (ocre).
export default function MovementRange({
  cells,
  gridSize,
  color = '#5e8c4a',
  opacity = 0.28,
  y = 0.018,
  animated = false,
  shape,
  // Relieve del tablero: sobre una cornisa el overlay se pinta a la altura de
  // la plataforma; a ras de suelo quedaría tapado por ella.
  elevation = null,
}) {
  const reduced = useBoardReducedMotion();
  if (!cells?.length) return null;
  return (
    <group>
      {cells.map(({ col, row }, index) => (
        <OverlayCell
          key={`${col}-${row}`}
          col={col}
          row={row}
          index={index}
          gridSize={gridSize}
          color={color}
          opacity={opacity}
          y={y + cellGroundY(elevation, col, row)}
          shape={shape}
          animated={animated && !reduced}
        />
      ))}
    </group>
  );
}
