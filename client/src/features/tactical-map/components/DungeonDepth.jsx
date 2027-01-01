import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useReducedMotion } from 'framer-motion';
import * as THREE from 'three';
import { mistTexture, RockMaterial } from './BoardMaterials.jsx';
import { fbm } from '../lib/structureGeometry.js';
import { buildRavine } from '../lib/ravine.js';
import { disabledCellsToSet, cellKey, gridDimensions } from '../domain/cells.js';

const CLIFF_ROWS = 5;
const CLIFF_STEPS = 3;

// El corte de roca se genera solo en el contorno del suelo recibido. No
// depende de puertas, obstáculos ni de la forma de salas por descubrir.
function buildCliffs(map) {
  const { cols, rows } = gridDimensions(map);
  const blocked = disabledCellsToSet(map.disabledCells);
  const active = (x, z) => x >= 0 && z >= 0 && x < cols && z < rows && !blocked.has(cellKey(x, z));
  const vertices = [], colors = [], uv = [], indices = [];
  // El desplazamiento depende solo del punto: dos frentes comparten esquina
  // sin abrir grietas entre ellos.
  function point(x, y, z) {
    const swell = Math.min(1, -y * 1.6) * 0.34;
    return [x + (fbm(x * 1.7, y * 2.3, z * 1.7, 3) - 0.5) * swell, y,
      z + (fbm(x * 1.7 + 40, y * 2.3, z * 1.7 + 11, 3) - 0.5) * swell];
  }
  function edge(x, z, dx, dz) {
    const index = vertices.length / 3;
    for (let row = 0; row <= CLIFF_ROWS; row++) {
      for (let step = 0; step <= CLIFF_STEPS; step++) {
        const px = x + dx * step / CLIFF_STEPS;
        const pz = z + dz * step / CLIFF_STEPS;
        const depth = (1.5 + (fbm(px * 0.9, 3, pz * 0.9, 2) - 0.5) * 1.1) * row / CLIFF_ROWS;
        vertices.push(...point(px, -depth, pz));
        // Estratos arriba y roca que se pierde en la oscuridad al bajar.
        const fall = (1 - row / CLIFF_ROWS) ** 1.5;
        const shade = (0.16 + fbm(px * 2, depth * 7, pz * 2, 2) * 0.24) * fall;
        colors.push(shade * 1.02 + 0.002, shade * 0.97 + 0.003, shade * 0.9 + 0.006);
        uv.push((dx ? px : pz) * 0.5, -depth * 0.5);
      }
    }
    const line = CLIFF_STEPS + 1;
    for (let row = 0; row < CLIFF_ROWS; row++) {
      for (let step = 0; step < CLIFF_STEPS; step++) {
        const a = index + row * line + step;
        indices.push(a, a + line, a + 1, a + 1, a + line, a + line + 1);
      }
    }
  }
  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      if (!active(x, z)) continue;
      if (!active(x, z - 1)) edge(x, z, 1, 0);
      if (!active(x, z + 1)) edge(x + 1, z + 1, -1, 0);
      if (!active(x - 1, z)) edge(x, z + 1, 0, -1);
      if (!active(x + 1, z)) edge(x + 1, z, 0, 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Al inclinar la cámara, rebajar solo la ladera del primer plano. La
// dirección de salida de cada roca está en el espacio local del tablero.
function lowerNearBank(shader) {
  shader.vertexShader = 'attribute vec2 outward;\n' + shader.vertexShader.replace(
    '#include <begin_vertex>',
    `#include <begin_vertex>
    float toward = dot(outward, vec2(viewMatrix[0].z, viewMatrix[2].z));
    transformed.y -= max(transformed.y, 0.) * smoothstep(.40, .79, toward);`
  );
}

function Ravine({ profile, gridSize }) {
  const { stone, plants } = useMemo(() => buildRavine(profile), [profile]);
  useEffect(() => () => { stone.dispose(); plants.dispose(); }, [stone, plants]);
  return (
    <group scale={gridSize}>
      <mesh geometry={stone} receiveShadow raycast={() => null}>
        <RockMaterial vertexColors flatShading side={THREE.DoubleSide} onBeforeCompile={lowerNearBank} />
      </mesh>
      <mesh geometry={plants} receiveShadow raycast={() => null}>
        <meshStandardMaterial vertexColors flatShading side={THREE.DoubleSide} roughness={0.96} onBeforeCompile={lowerNearBank} />
      </mesh>
    </group>
  );
}

function Cliffs({ map }) {
  const cliffs = useMemo(() => buildCliffs(map), [map.width, map.height, map.gridSize, map.disabledCells]);
  useEffect(() => () => cliffs.dispose(), [cliffs]);
  return (
    <mesh geometry={cliffs} scale={map.gridSize} raycast={() => null}>
      <RockMaterial vertexColors flatShading side={THREE.DoubleSide} />
    </mesh>
  );
}

export default function DungeonDepth({ map, ravine }) {
  const reduced = useReducedMotion();
  const material = useRef(null);
  const mist = useMemo(mistTexture, []);
  useEffect(() => () => mist.dispose(), [mist]);
  const uniforms = useMemo(() => ({
    haze: { value: mist },
    tint: { value: new THREE.Color(map.timeOfDay === 'noche' ? '#223951' :
      ['amanecer', 'atardecer'].includes(map.timeOfDay) ? '#534153' : '#395261') },
    time: { value: 0 },
    aspect: { value: 1 },
  }), [mist, map.timeOfDay]);
  useFrame(({ clock, size }) => {
    material.current.uniforms.time.value = reduced ? 0 : clock.elapsedTime;
    material.current.uniforms.aspect.value = size.width / size.height;
  });

  return (
    <>
      {ravine ? <Ravine profile={ravine} gridSize={map.gridSize} /> : <Cliffs map={map} />}
      {/* Al fondo del búfer de profundidad, por detrás de todo el tablero.
          No vela pasillos, casillas, texto ni indicadores de alcance. */}
      <mesh frustumCulled={false} renderOrder={100} raycast={() => null}>
        <planeGeometry args={[2, 2]} />
        <shaderMaterial ref={material} uniforms={uniforms} depthWrite={false} toneMapped={false}
          vertexShader={`
            varying vec2 coord;
            void main() {
              coord = uv - 0.5;
              gl_Position = vec4(position.xy, 1., 1.);
            }
          `}
          fragmentShader={`
            varying vec2 coord;
            uniform sampler2D haze;
            uniform vec3 tint;
            uniform float time;
            uniform float aspect;
            void main() {
              vec2 uv = coord * vec2(aspect, 1.) * 0.72;
              vec2 drift = vec2(time * 0.005, -time * 0.001);
              float fog = texture2D(haze, uv + drift).r;
              fog = mix(fog, texture2D(haze, uv * 1.9 - drift + fog * 0.09).r, 0.42);
              float rim = 1. - smoothstep(0.14, 0.72, length(coord));
              vec3 shade = vec3(0.002, 0.003, 0.006) + tint * (0.12 + 0.88 * rim) * pow(fog, 2.7);
              gl_FragColor = vec4(shade, 1.);
              #include <colorspace_fragment>
            }
          `}
        />
      </mesh>
    </>
  );
}
