import { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';

const SKIES = {
  amanecer: ['#8fa3c4', '#e8a878', '#3a2f2c'],
  dia: ['#a9c4de', '#dcdccf', '#4a4238'],
  atardecer: ['#6f7298', '#f09a58', '#33282a'],
  noche: ['#4a5f80', '#2b3646', '#1a1714'],
};

// Entorno de reflejos: un cielo de tres tonos y una ventana de luz. Da volumen
// a la piedra y brillo al metal y a la humedad sin descargar ningún archivo.
function BoardEnvironment({ time, sun }) {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  useEffect(() => {
    const [top, horizon, ground] = (SKIES[time] ?? SKIES.dia).map((color) => new THREE.Color(color));
    const sky = new THREE.Scene();
    const geometry = new THREE.SphereGeometry(10, 24, 16);
    const points = geometry.getAttribute('position');
    const colors = new Float32Array(points.count * 3);
    const color = new THREE.Color();
    for (let i = 0; i < points.count; i += 1) {
      const y = points.getY(i) / 10;
      color.copy(horizon).lerp(y > 0 ? top : ground, Math.min(1, Math.abs(y) * 1.7)).toArray(colors, i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const dome = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }));
    const glow = new THREE.Mesh(new THREE.SphereGeometry(1.6, 12, 8), new THREE.MeshBasicMaterial());
    glow.material.color.copy(top).lerp(new THREE.Color(sun.color), 0.6).multiplyScalar(7);
    glow.position.set(...sun.direction).setLength(8.6);
    sky.add(dome, glow);
    const generator = new THREE.PMREMGenerator(gl);
    const target = generator.fromScene(sky, 0.03);
    scene.environment = target.texture;
    scene.environmentIntensity = 0.7;
    return () => {
      if (scene.environment === target.texture) scene.environment = null;
      target.dispose();
      generator.dispose();
      for (const mesh of [dome, glow]) { mesh.geometry.dispose(); mesh.material.dispose(); }
    };
  }, [gl, scene, time, sun]);
  return null;
}

// Una sola luz proyecta sombras. El resto aporta ambiente: el coste no crece
// con cada antorcha y el suelo nocturno conserva la legibilidad del mapa.
export default function SceneLighting({ map, lighting }) {
  const width = Math.max(map.width, 1);
  const height = Math.max(map.height, 1);
  const radius = Math.hypot(width, height) / 2 + 4;
  const target = useMemo(() => {
    const object = new THREE.Object3D();
    object.position.set(width / 2, 0, height / 2);
    return object;
  }, [width, height]);
  const viewport = useThree((state) => state.size);
  const shadowSize = viewport.width < 768 ? 1024 : 2048;
  const night = map.timeOfDay === 'noche';
  const { sun, cover } = lighting;
  // Lo bastante lejos para que ninguna pieza quede detrás de la luz, sea cual
  // sea su ángulo.
  const reach = radius + 8;
  return (
    <>
      <BoardEnvironment time={map.timeOfDay ?? 'dia'} sun={sun} />
      {/* El entorno ya rellena las sombras: la luz ambiente baja para que haya
          contraste entre las caras de cada piedra. */}
      <ambientLight intensity={lighting.ambient * (cover < 1 ? Math.max(sun.fill, 0.8) : sun.fill)} color={night ? '#c0cce0' : '#e0e6e6'} />
      <hemisphereLight args={['#c7d9e5', '#514638', 0.4]} />
      <primitive object={target} />
      <directionalLight
        key={shadowSize}
        position={[width / 2 + sun.direction[0] * reach, sun.direction[1] * reach, height / 2 + sun.direction[2] * reach]}
        target={target}
        intensity={lighting.directional * sun.strength * cover}
        color={sun.color}
        castShadow
        shadow-mapSize={[shadowSize, shadowSize]}
        shadow-camera-left={-radius}
        shadow-camera-right={radius}
        shadow-camera-top={radius}
        shadow-camera-bottom={-radius}
        shadow-camera-near={0.5}
        shadow-camera-far={reach + radius + 6}
        shadow-bias={-0.00025}
        shadow-normalBias={0.025}
        onUpdate={(light) => light.shadow.camera.updateProjectionMatrix()}
      />
    </>
  );
}
