import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useBoardReducedMotion } from '../hooks/useBoardReducedMotion.js';
import * as THREE from 'three';

// Un solo lote de llamas, halos y ascuas, por encima de los fluidos y sin añadir luces reales ni proyectar sombras.
export default function TorchGlow({ lights, size }) {
  const mesh = useRef(null);
  const reduced = useBoardReducedMotion();
  const sources = useMemo(() => lights.filter((light) => !light.dim), [lights]);
  const uniforms = useMemo(() => ({ time: { value: 0 } }), []);
  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4().makeScale(size, size, size);
    sources.forEach(({ x, y, z }, i) => {
      mesh.current.setMatrixAt(i, matrix.setPosition(x, y, z));
    });
    if (mesh.current) mesh.current.instanceMatrix.needsUpdate = true;
  }, [sources, size]);
  useFrame(({ clock }) => {
    if (mesh.current) mesh.current.material.uniforms.time.value = reduced ? 0 : clock.elapsedTime;
  });
  if (!sources.length) return null;
  return (
    <instancedMesh ref={mesh} args={[null, null, sources.length]} frustumCulled={false} renderOrder={3} raycast={() => null}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false}
        uniforms={uniforms}
        vertexShader={`
          varying vec2 coord;
          varying float seed;
          void main() {
            coord = position.xy;
            seed = dot(instanceMatrix[3].xz, vec2(3.7, 9.2));
            vec4 center = modelViewMatrix * instanceMatrix[3];
            center.xy += coord * instanceMatrix[0].x;
            gl_Position = projectionMatrix * center;
          }
        `}
        fragmentShader={`
          varying vec2 coord;
          varying float seed;
          uniform float time;
          void main() {
            float pulse = 0.88 + 0.08 * sin(seed + time * 8.) + 0.04 * sin(seed + time * 17.);
            float radius = length(coord) / pulse;
            float halo = pow(max(0., 1. - radius), 3.);
            vec3 color = vec3(1., 0.32, 0.048) * halo * 0.5;
            // Lengua de fuego: se estrecha y ondea más cuanto más sube.
            float rise = (coord.y + 0.09) / 0.42;
            float sway = (sin(seed + time * 6.3 + rise * 5.) * 0.6 + sin(seed * 2. + time * 11. + rise * 9.) * 0.4) * 0.045 * max(rise, 0.);
            float girth = 0.115 * sqrt(max(rise, 0.)) * pow(max(0., 1. - rise / pulse), 0.8) * 1.9;
            float tongue = smoothstep(girth, girth * 0.35, abs(coord.x + sway)) * step(0.001, girth);
            color += mix(vec3(1., 0.78, 0.36), vec3(0.95, 0.24, 0.03), clamp(rise * 1.15, 0., 1.)) * tongue;
            for (int i = 0; i < 4; i++) {
              float n = seed + float(i) * 2.4;
              float t = fract(n + time * 0.56);
              vec2 ember = vec2(sin(n + t * 5.) * t * 0.32, t * 0.8);
              float d = length((coord - ember) * vec2(1., 0.64));
              color += vec3(1., 0.6, 0.18) * (1. - smoothstep(0.01, 0.036, d)) * (1. - t);
            }
            gl_FragColor = vec4(color, 1.);
            #include <colorspace_fragment>
          }
        `}
      />
    </instancedMesh>
  );
}
