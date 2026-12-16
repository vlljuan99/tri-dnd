import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useBoardReducedMotion } from '../hooks/useBoardReducedMotion.js';

// Marcador 3D de una puerta sobre el tablero compuesto. Cerrada se ve
// sólida; abierta, translúcida. Dorada si la abre el jugador, roja si la
// controla el DM; las escaleras/portales se distinguen por la forma.
const COLORS = { jugador: '#c9a86a', dm: '#b33939' };

export default function MapDoor({ door, gridSize, onOpen, ground = 0 }) {
  // Puerta en muro: se sitúa sobre la arista compartida (medio paso hacia la
  // casilla vecina) y su barra se orienta a lo largo del borde. El resto de
  // puertas (y escaleras/portales) van centradas en su casilla.
  const x = (door.col + 0.5 + (door.edge ? door.dirX * 0.5 : 0)) * gridSize;
  const z = (door.row + 0.5 + (door.edge ? door.dirY * 0.5 : 0)) * gridSize;
  const color = COLORS[door.control] ?? COLORS.jugador;
  const opacity = door.isOpen ? 0.35 : 0.95;
  // Arista vertical (vecina en horizontal) → barra alargada en z; horizontal → en x
  const edgeVertical = door.edge && door.dirX !== 0;
  const doorBox = door.edge
    ? edgeVertical
      ? [gridSize * 0.18, 0.16, gridSize * 0.62]
      : [gridSize * 0.62, 0.16, gridSize * 0.18]
    : [gridSize * 0.62, 0.16, gridSize * 0.3];

  const hinge = useRef(null);
  const reduced = useBoardReducedMotion();
  const angle = door.isOpen ? Math.PI * 0.49 : 0;
  const initial = useRef(angle);
  useFrame((_, dt) => {
    if (!hinge.current) return;
    hinge.current.rotation.y += (angle - hinge.current.rotation.y) * (reduced ? 1 : 1 - Math.exp(-7 * dt));
  });

  function handleClick(event) {
    event.stopPropagation();
    onOpen?.(door);
  }

  return (
    <group position={[x, ground + 0.07, z]} onClick={handleClick}>
      {door.kind === 'portal' ? (
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[gridSize * 0.18, gridSize * 0.3, 24]} />
          <meshStandardMaterial color={color} transparent opacity={opacity} />
        </mesh>
      ) : door.kind === 'escalera' ? (
        <group>
          {[-0.18, 0, 0.18].map((offset) => (
            <mesh key={offset} position={[0, 0, offset * gridSize]}>
              <boxGeometry args={[gridSize * 0.55, 0.05, gridSize * 0.1]} />
              <meshStandardMaterial color={color} transparent opacity={opacity} />
            </mesh>
          ))}
        </group>
      ) : (
        <group rotation={[0, edgeVertical ? -Math.PI / 2 : 0, 0]}>
          <group ref={hinge} position={[-0.31 * gridSize, 0, 0]} rotation={[0, initial.current, 0]}>
            <mesh position={[0.31 * gridSize, 0.08, 0]}>
              <boxGeometry args={[0.62 * gridSize, 0.32, doorBox[edgeVertical ? 0 : 2]]} />
              <meshStandardMaterial color={color} transparent opacity={opacity} />
            </mesh>
            <mesh position={[0.52 * gridSize, 0.25, 0]}>
              <sphereGeometry args={[0.052, 8, 6]} />
              <meshStandardMaterial color="#ffd382" metalness={0.55} />
            </mesh>
          </group>
        </group>
      )}
      {/* Zona de clic generosa e invisible */}
      <mesh onClick={handleClick} visible={false}>
        <boxGeometry args={[gridSize * 0.9, 0.4, gridSize * 0.9]} />
        <meshBasicMaterial />
      </mesh>
    </group>
  );
}
