import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { flightPath, spellPoint, spellWave } from '../domain/spellFx.js';
import ElementalFx from './ElementalFx.jsx';

const ignore = () => null;
const clamp = (n) => Math.min(1, Math.max(0, n));
const glow = { transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending };

// Caída suave de intensidad para fundir las casillas vecinas. El núcleo
// del fuego es más claro, la periferia conserva el color del elemento.
function Aura({ color, opacity = 1 }) {
  const uniforms = useMemo(() => ({
    tint: { value: new THREE.Color(color) },
    strength: { value: opacity },
  }), [color, opacity]);
  return (
    <shaderMaterial {...glow} uniforms={uniforms}
      vertexShader={`
        varying vec2 coord;
        void main() {
          coord = uv * 2.0 - 1.0;
          vec4 p = vec4(position, 1.);
          #ifdef USE_INSTANCING
            p = instanceMatrix * p;
          #endif
          gl_Position = projectionMatrix * modelViewMatrix * p;
        }
      `}
      fragmentShader={`
        varying vec2 coord;
        uniform vec3 tint;
        uniform float strength;
        void main() {
          float light = max(0., 1. - dot(coord, coord));
          gl_FragColor = vec4(mix(tint, vec3(1.), 0.23 * light * light), light * light * strength);
          #include <colorspace_fragment>
        }
      `}
    />
  );
}

// El núcleo blanco y la cola de luz comparten la trayectoria del disparo.
// Los tramos más antiguos son más finos y se extinguen después del núcleo.
function Bolt({ fx, source, target, size, missed }) {
  const trail = useRef(null);
  const positionAt = useMemo(() => flightPath(source, target, size, missed), [source, target, size, missed]);
  useFrame(() => {
    const age = Date.now() - fx.createdAt;
    for (const [i, part] of trail.current.children.entries()) {
      const t = (age - i * 12) / fx.travel;
      part.visible = t >= 0 && t <= 1;
      if (!part.visible) continue;
      positionAt(t, part.position);
      const fade = missed ? clamp((1 - t) * 4) : 1;
      const scale = 1 - i / 15;
      part.scale.setScalar(size * scale * fade);
    }
  });
  return (
    <group ref={trail}>
      {Array.from({ length: 14 }, (_, i) => (
        <mesh key={i} visible={false} rotation={[-Math.PI / 2, 0, 0]} raycast={ignore}>
          <planeGeometry args={i === 0 ? [0.5, 0.5] : [0.96, 0.96]} />
          <Aura color={i === 0 ? '#fff8db' : fx.color} opacity={i === 0 ? 1 : 0.62} />
        </mesh>
      ))}
    </group>
  );
}

// Una única malla instanciada incluso para plantillas de 400 casillas.
// La onda nace en el lanzador para conos y líneas, en el centro para el resto.
function Wave({ fx, wave, size, elevation }) {
  const ref = useRef(null);
  const transform = useMemo(() => new THREE.Object3D(), []);
  const points = useMemo(() => fx.cells.map((cell) => spellPoint(cell, size, elevation)), [fx.cells, size, elevation]);
  useFrame(() => {
    const age = Date.now() - fx.createdAt;
    transform.rotation.x = -Math.PI / 2;
    points.forEach(({ x, y, z }, i) => {
      const t = clamp((age - wave.delays[i]) / 820);
      const intensity = fx.reduced ? 0.8 : Math.sin(Math.PI * Math.sqrt(t));
      transform.position.set(x, y + 0.08, z);
      transform.scale.setScalar(size * intensity);
      transform.updateMatrix();
      ref.current.setMatrixAt(i, transform.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[null, null, points.length]} frustumCulled={false} raycast={ignore}>
      <planeGeometry args={[2.75, 2.75]} />
      <Aura color={fx.color} opacity={fx.reduced ? 0.2 : 0.39} />
    </instancedMesh>
  );
}

// Partículas balísticas. Las brasas se elevan y los fragmentos de hielo
// vuelven al suelo. La semilla espacial es la misma para toda la mesa.
export function Sparks({ fx, size, radius, duration = 860, count = 26 }) {
  const ref = useRef(null);
  const transform = useMemo(() => new THREE.Object3D(), []);
  const ice = fx.element === 'cold';
  const fire = fx.element === 'fire';
  useFrame(() => {
    const age = Date.now() - fx.createdAt - fx.travel;
    const t = clamp(age / duration);
    ref.current.visible = age >= 0 && t < 1;
    if (!ref.current.visible) return;
    for (let i = 0; i < ref.current.count; i++) {
      const angle = i * 2.39996;
      const distance = radius * (1 - (1 - t) ** 3) * (0.52 + (i % 7) * 0.08);
      const rise = (0.7 + (i % 5) * 0.22) * size;
      transform.position.set(Math.cos(angle) * distance, 0.12 + rise * (fire ? t : 3 * t * (1 - t)), Math.sin(angle) * distance);
      const r = (1 - t) * size * 0.09;
      transform.scale.set(r, r * (ice ? 3 : 1.3), r);
      transform.rotation.set(angle + t, 0, t * 5 + angle);
      transform.updateMatrix();
      ref.current.setMatrixAt(i, transform.matrix);
    }
    ref.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[null, null, count]} visible={false} frustumCulled={false} raycast={ignore}>
      <octahedronGeometry args={[1]} />
      <meshBasicMaterial {...glow} color={fx.color} />
    </instancedMesh>
  );
}

export default function SpellFx({ fx, gridSize, elevation }) {
  const ring = useRef(null);
  const point = (cell) => spellPoint(cell, gridSize, elevation);
  const target = point(fx.aim);
  const source = fx.origin ? point(fx.origin) : target;
  const wave = useMemo(() => spellWave(fx), [fx]);
  const missed = fx.impact?.type === 'miss';
  const radius = gridSize * (fx.cells.length ? wave.radius + 0.3 : fx.impact?.critical ? 2 : 1.3);
  useFrame(() => {
    if (!ring.current) return;
    const age = Date.now() - fx.createdAt - fx.travel;
    const t = clamp(age / 760);
    ring.current.visible = age >= 0 && t < 1;
    ring.current.scale.setScalar(fx.reduced ? radius * 0.72 : radius * (1 - (1 - t) ** 3));
    ring.current.material.opacity = fx.reduced ? 0.65 : 1 - t;
  });

  return (
    <group>
      {fx.travel > 0 && (missed || fx.element !== 'lightning') &&
        <Bolt fx={fx} source={source} target={target} size={gridSize} missed={missed} />}
      {!missed && <ElementalFx fx={fx} wave={wave} size={gridSize} elevation={elevation} />}
      {!missed && !wave.directional && (
        <group position={[target.x, target.y + 0.1, target.z]}>
          <mesh ref={ring} visible={false} rotation={[-Math.PI / 2, 0, 0]} raycast={ignore}>
            <ringGeometry args={[wave.radius > 1 ? 0.965 : 0.9, 1, 64]} />
            <meshBasicMaterial {...glow} color={fx.color} />
          </mesh>
          {!fx.reduced && <Sparks fx={fx} size={gridSize} radius={radius} />}
        </group>
      )}
      {!missed && fx.cells.length > 0 && <Wave fx={fx} wave={wave} size={gridSize} elevation={elevation} />}
    </group>
  );
}
