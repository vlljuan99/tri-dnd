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
    <group position={[x, ground + 0.012, z]} onClick={handleClick}>
      {door.kind === 'portal' ? (
        <group scale={gridSize}>
          <mesh rotation={[-Math.PI/2,0,0]} position={[0,.045,0]}>
            <torusGeometry args={[.365,.044,7,32]} />
            <meshStandardMaterial color={color} emissive={color} emissiveIntensity={.5} />
          </mesh>
          <mesh rotation={[-Math.PI/2,0,0]} position={[0,.04,0]}>
            <circleGeometry args={[.32,32]} />
            <meshBasicMaterial color="#9b74de" transparent opacity={door.isOpen ? .66 : .21} />
          </mesh>
          {[0,1,2,3].map(i => <mesh key={i} position={[.36*Math.cos(i*Math.PI/2),.16,.36*Math.sin(i*Math.PI/2)]}>
            <octahedronGeometry args={[.103]} />
            <meshStandardMaterial color={color} emissive={color} emissiveIntensity={door.isOpen ? 1 : .15} />
          </mesh>)}
        </group>
      ) : door.kind === 'escalera' ? (
        <group>
          {[-.3,-.15,0,.15,.3].map((offset,i) => (
            <mesh key={offset} position={[0, (5-i)*.043, offset * gridSize]}>
              <boxGeometry args={[gridSize * .67, (5-i)*.086, gridSize * .15]} />
              <meshStandardMaterial color={i % 2 ? '#998877' : color} roughness={.84}
                transparent opacity={door.isOpen ? .75 : 1} />
            </mesh>
          ))}
        </group>
      ) : (
        <group rotation={[0, edgeVertical ? -Math.PI / 2 : 0, 0]}>
          {[-1,1].map(side => <mesh key={side} position={[side*.373*gridSize,.32,0]} castShadow>
            <boxGeometry args={[.11*gridSize,.64,.19*gridSize]} />
            <meshStandardMaterial color="#958573" />
          </mesh>)}
          <group ref={hinge} position={[-0.31 * gridSize, 0, 0]} rotation={[0, initial.current, 0]}>
            <mesh position={[0.31 * gridSize, 0.26, 0]}>
              <boxGeometry args={[0.62 * gridSize, 0.52, gridSize * .098]} />
              <meshStandardMaterial color="#774025" transparent opacity={opacity} />
            </mesh>
            {[.08,.43].map(y => <mesh key={y} position={[.31*gridSize,y,0]}>
              <boxGeometry args={[.64*gridSize,.075,.122*gridSize]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={.32} />
            </mesh>)}
            <mesh position={[0.52 * gridSize, 0.25, .063]}>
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
