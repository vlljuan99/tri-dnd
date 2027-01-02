import { ambience } from '../domain/ambience.js';
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { useBoardReducedMotion } from '../hooks/useBoardReducedMotion.js';
import { patchSkyShader } from '../lib/boardSky.js';
import { mistField, patchRavineMist } from '../lib/ravineMist.js';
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
function patchBank(shader) {
  patchSkyShader(shader);
  shader.vertexShader = 'attribute vec2 outward;\n' + shader.vertexShader.replace(
    '#include <begin_vertex>',
    `#include <begin_vertex>
    float toward = dot(outward, vec2(viewMatrix[0].z, viewMatrix[2].z));
    transformed.y -= max(transformed.y, 0.) * smoothstep(.40, .82, toward) * .93;`
  );
}

function Ravine({ profile, gridSize, uniforms }) {
  const { stone, plants } = useMemo(() => buildRavine(profile), [profile]);
  useEffect(() => () => { stone.dispose(); plants.dispose(); }, [stone, plants]);
  return (
    <group scale={gridSize}>
      <mesh geometry={stone} receiveShadow raycast={() => null}>
        <RockMaterial vertexColors flatShading side={THREE.DoubleSide} onBeforeCompile={shader => {
          patchBank(shader);
          patchRavineMist(shader, uniforms);
        }} />
      </mesh>
      <mesh geometry={plants} receiveShadow raycast={() => null}>
        <meshStandardMaterial vertexColors flatShading side={THREE.DoubleSide} roughness={0.96} onBeforeCompile={patchBank} />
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
  const reduced = useBoardReducedMotion();
  const mist = useMemo(mistTexture, []);
  useEffect(() => () => mist.dispose(), [mist]);
  const valley = Boolean(ravine);
  const uniforms = useMemo(() => ({
    haze: { value: mist },
    mistTint: { value: new THREE.Color() },
    mistView: { value: new THREE.Vector3(1, 1, 0) },
    valley: { value: valley ? 1 : 0 },
  }), [mist, valley]);
  const twilight = ['amanecer', 'atardecer'].includes(map.timeOfDay);
  uniforms.mistTint.value.set(map.timeOfDay === 'noche' ? '#223951' :
    twilight ? (ravine ? '#54475b' : '#534153') : '#395261');
  const theme = ambience(map);
  if (theme === 'forja') uniforms.mistTint.value.lerp(new THREE.Color('#892e24'), .52);
  if (theme === 'cripta') uniforms.mistTint.value.lerp(new THREE.Color('#184445'), .48);
  if (map.weather === 'lluvia' || map.weather === 'niebla' || map.weather === 'nieve') {
    uniforms.mistTint.value.lerp(new THREE.Color(map.weather === 'nieve' ? '#a4b9cb' : '#51627a'),
      .45 * (map.weatherIntensity ?? .55));
  }
  useFrame(({ clock, gl }) => {
    uniforms.mistView.value.set(gl.domElement.width, gl.domElement.height, reduced ? 0 : clock.elapsedTime);
  });

  return (
    <>
      {ravine ? <Ravine profile={ravine} gridSize={map.gridSize} uniforms={uniforms} /> : <Cliffs map={map} />}
      {/* Al fondo del búfer de profundidad, por detrás de todo el tablero.
          No vela pasillos, casillas, texto ni indicadores de alcance. */}
      <mesh frustumCulled={false} renderOrder={100} raycast={() => null}>
        <planeGeometry args={[2, 2]} />
        <shaderMaterial uniforms={uniforms} depthWrite={false} toneMapped={false}
          vertexShader={`
            void main() {
              gl_Position = vec4(position.xy, 1., 1.);
            }
          `}
          fragmentShader={`
            ${mistField}
            void main() {
              gl_FragColor = vec4(readMist().rgb, 1.);
              #include <colorspace_fragment>
            }
          `}
        />
      </mesh>
    </>
  );
}
