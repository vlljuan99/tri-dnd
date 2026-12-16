import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useReducedMotion } from 'framer-motion';
import * as THREE from 'three';
import { mistTexture, RockMaterial } from './BoardMaterials.jsx';
import { disabledCellsToSet, cellKey, gridDimensions } from '../domain/cells.js';

// El corte de roca se genera solo en el contorno del suelo recibido. No
// depende de puertas, obstáculos ni de la forma de salas por descubrir.
function buildCliffs(map) {
  const { cols, rows } = gridDimensions(map);
  const blocked = disabledCellsToSet(map.disabledCells);
  const active = (x, z) => x >= 0 && z >= 0 && x < cols && z < rows && !blocked.has(cellKey(x, z));
  const vertices = [], colors = [], uv = [], indices = [];
  function edge(x, z, dx, dz) {
    const index = vertices.length / 3;
    for (const side of [0, 1]) {
      const px = x + dx * side;
      const pz = z + dz * side;
      const depth = 1.15 + Math.sin(px * 32 + pz * 73) * 0.34;
      const shade = 0.32 + Math.sin(px * 7 - pz * 5) * 0.09;
      vertices.push(px, 0, pz, px, -depth, pz);
      colors.push(shade, shade * 0.93, shade * 0.82, 0.017, 0.021, 0.032);
      uv.push(side * 0.45, 0, side * 0.45, depth * 0.29);
    }
    indices.push(index, index + 1, index + 2, index + 2, index + 1, index + 3);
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

export default function DungeonDepth({ map }) {
  const reduced = useReducedMotion();
  const material = useRef(null);
  const cliffs = useMemo(() => buildCliffs(map), [map.width, map.height, map.gridSize, map.disabledCells]);
  useEffect(() => () => cliffs.dispose(), [cliffs]);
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
      <mesh geometry={cliffs} scale={map.gridSize} raycast={() => null}>
        <RockMaterial vertexColors side={THREE.DoubleSide} />
      </mesh>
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
