import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { ambience } from '../domain/ambience.js';
import { weatherFog } from '../domain/weather.js';
import { useBoardReducedMotion } from '../hooks/useBoardReducedMotion.js';

// Tamaño en píxeles para la cámara ortográfica. La lluvia y las hojas
// tienen una silueta propia incluso sobre las ilustraciones oscuras.
const particles = {
  lluvia: ['#b2d8ea', 10, 11, 0],
  nieve: ['#fbfbff', 4, 1.8, 1],
  hojas: ['#cb863a', 7, .59, 2],
  ceniza: ['#ff9142', 3, -.48, 1],
  polvo: ['#f2dba3', 2, .14, 1],
};

function Drift({ map, type }) {
  const ref = useRef();
  const [color, size, speed, shape] = particles[type];
  const count = type === 'lluvia' || type === 'nieve'
    ? Math.round(120 + (map.weatherIntensity ?? .55) * 460)
    : Math.min(140, Math.ceil(map.width * map.height * .11));
  const positions = useMemo(() => {
    const data = new Float32Array(count * 3);
    for (let i = 0; i < data.length; i++) {
      const n = Math.sin(i * 35.33 + .23) * 41443;
      data[i] = (n - Math.floor(n)) * [map.width, 7, map.height][i%3];
    }
    return data;
  }, [count,map.height,map.width]);

  useFrame(({ clock }, dt) => {
    const attr = ref.current.geometry.attributes.position;
    for (let i = 0; i < attr.array.length; i += 3) {
      attr.array[i+1] = (attr.array[i+1] - dt * speed + 7) % 7;
      const wind = shape === 0 ? 1.25 : Math.sin(clock.elapsedTime + i) * .27;
      attr.array[i] = (attr.array[i] + wind * dt + map.width) % map.width;
    }
    attr.needsUpdate = true;
  });
  return (
    <points name="particulas-clima" ref={ref} raycast={() => null} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions,3]} />
      </bufferGeometry>
      <pointsMaterial color={color} size={size} transparent opacity={shape === 0 ? .29 : .68}
        depthWrite={false} toneMapped={false} customProgramCacheKey={() => 'clima' + shape}
        onBeforeCompile={shader => {
          shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', `
            vec2 p = gl_PointCoord - .5;
            ${shape === 0 ? 'p.x = (p.x - p.y * .14) * 7.;' : shape === 2 ? 'p.x = (p.x + p.y * .68) * 2.2;' : ''}
            diffuseColor.a *= 1. - smoothstep(.16, .5, length(p));
            #include <alphatest_fragment>
          `);
        }} />
    </points>
  );
}

export default function WeatherLayer({ map }) {
  const reduced = useBoardReducedMotion();
  const fog = weatherFog(map);
  const theme = ambience(map);
  const motes = theme === 'forja' ? 'ceniza' : theme === 'bosque' ? 'hojas' : 'polvo';
  return (
    <>
      {fog && <fog attach="fog" args={[fog.color, fog.near, fog.far]} />}
      {!reduced && map.weather !== 'nieve' && <Drift key={motes} map={map} type={motes} />}
      {!reduced && (map.weather === 'lluvia' || map.weather === 'nieve') &&
        <Drift key={map.weather} map={map} type={map.weather} />}
    </>
  );
}
