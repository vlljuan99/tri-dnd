import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending } from 'three';

// Una sola nube de partículas para las dos fosas nasales. El hueso mueve el
// emisor y el shader resuelve toda la trayectoria sin actualizar búferes.
export default function Cinders() {
  const material = useRef(null);
  const seeds = useMemo(() => {
    const data = new Float32Array(96 * 3);
    for (let i = 0; i < 96; i++) data.set([i % 2 ? 1 : -1, (i * 0.618034) % 1, (i * 0.754878) % 1], i * 3);
    return data;
  }, []);
  const uniforms = useMemo(() => ({ clock: { value: 0 }, pixel: { value: 1 } }), []);
  useFrame(({ clock, gl, camera }) => {
    if (!material.current) return;
    uniforms.clock.value = clock.elapsedTime;
    uniforms.pixel.value = gl.getPixelRatio() * camera.zoom;
  });
  return (
    <points frustumCulled={false} renderOrder={2}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[seeds, 3]} />
      </bufferGeometry>
      <shaderMaterial
        ref={material}
        uniforms={uniforms}
        transparent
        blending={AdditiveBlending}
        depthWrite={false}
        vertexShader={`
        uniform float clock, pixel;
        varying float opacity, spark;
        void main(){
          float t=fract(position.y+clock*(.45+.22*position.z));
          float side=position.x;
          spark=step(.73,position.z);
          vec3 pos=vec3(.143*side,.052,.96);
          pos+=vec3(.16*side+.16*sin(7.*t+position.z*57.),.18+.48*t+.44*position.z,.47+.47*position.z)*t;
          float unit=length(modelViewMatrix[0].xyz);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
          gl_PointSize=clamp(pixel*unit*mix(.18+.43*t,.016,spark),1.,96.);
          opacity=sin(t*3.14159)*mix(.065,.95,spark);
        }
      `}
        fragmentShader={`
        varying float opacity, spark;
        void main(){
          float r=length(gl_PointCoord-.5);
          gl_FragColor=vec4(mix(vec3(.74,.49,.42),vec3(1.,.51,.06),spark),opacity*(1.-smoothstep(.0,.5,r)));
        }
      `}
      />
    </points>
  );
}
