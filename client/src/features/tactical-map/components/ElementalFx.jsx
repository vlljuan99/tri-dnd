import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { arcSegments, elementalSites, lightningEnd, spellPoint } from '../domain/spellFx.js';

const ignore = () => null;
const clamp = (t) => Math.min(1, Math.max(0, t));
const colors = {
  fire: ['#ff4a0b', '#ff9123', '#ffe89b'],
  cold: ['#308bee', '#75e7ff', '#edfaff'],
  poison: ['#42732b', '#8fbd36', '#d2f581'],
  acid: ['#71bd22', '#b5eb42', '#e7ff80'],
};

// Dos capas de un mismo arco ramificado, un núcleo blanco y su resplandor.
// En una línea el frente eléctrico sigue la onda de las casillas.
function Lightning({ fx, source, end, size }) {
  const root = useRef(null);
  const segments = useMemo(() => {
    const up = new THREE.Vector3(0, 1, 0);
    return arcSegments(source, end, size).map(({ a, b, t, width }) => {
      const axis = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
      const length = axis.length();
      const transform = new THREE.Object3D();
      transform.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      transform.quaternion.setFromUnitVectors(up, axis.normalize());
      return { t, width, length, transform };
    });
  }, [source, end, size]);

  useFrame(() => {
    if (!root.current) return;
    const age = Date.now() - fx.createdAt;
    const travel = fx.travel || 380;
    const front = fx.reduced ? 1 : clamp(age / travel);
    const fade = fx.reduced ? 0.78 : clamp(1 - (age - travel) / 650);
    root.current.visible = fade > 0;
    if (!root.current.visible) return;
    root.current.children.forEach((mesh, layer) => {
      let count = 0;
      for (const { t, width, length, transform } of segments) {
        if (t > front) break;
        const radius = width * size * (layer ? 0.04 : 0.135) * fade;
        transform.scale.set(radius, length + radius, radius);
        transform.updateMatrix();
        mesh.setMatrixAt(count++, transform.matrix);
      }
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.material.opacity = (layer ? 1 : 0.32) * fade;
    });
  });
  if (!segments.length) return null;
  return (
    <group ref={root}>
      {[fx.color, '#ffffed'].map((color, i) => (
        <instancedMesh key={i} args={[null, null, segments.length]} frustumCulled={false} raycast={ignore}>
          <cylinderGeometry args={[1, 1, 1, 5]} />
          <meshBasicMaterial color={color} transparent depthWrite={false} toneMapped={false} blending={THREE.AdditiveBlending} />
        </instancedMesh>
      ))}
    </group>
  );
}

// Un solo lote de fragmentos por conjuro. El presupuesto se reparte entre
// las casillas para que un cono grande no multiplique las llamadas de dibujo.
function Fragments({ fx, sites, size }) {
  const ref = useRef(null);
  const transform = useMemo(() => new THREE.Object3D(), []);
  const palette = useMemo(() => colors[fx.element].map((c) => new THREE.Color(c)), [fx.element]);
  const single = sites.length === 1;
  const perSite = single ? 18 : Math.min(7, Math.floor(800 / sites.length));
  const ice = fx.element === 'cold';
  const fire = fx.element === 'fire';
  const poison = fx.element === 'poison';
  const pieces = useMemo(() => sites.flatMap(({ x, y, z, seed, delay }) =>
    Array.from({ length: perSite }, (_, i) => {
      const angle = seed + i * 2.39996;
      return {
        x, y, z, delay: delay + i % 4 * 39, angle,
        dx: Math.cos(angle), dz: Math.sin(angle),
        spread: size * (single ? 1.15 : 0.56) * (0.32 + (i % 5) * 0.16),
        height: size * (0.62 + 0.58 * Math.sin(angle * 4) ** 2),
      };
    })
  ), [sites, size, perSite, single]);

  useFrame(() => {
    const age = Date.now() - fx.createdAt - fx.travel;
    const mesh = ref.current;
    mesh.visible = age >= 0;
    if (!mesh.visible) return;
    let used = 0;
    for (const piece of pieces) {
      const { x, y, z, delay, dx, dz, angle, spread, height } = piece;
      const t = fx.reduced ? 0.38 : (age - delay) / (poison ? 970 : 790);
      if (t <= 0 || t >= 1) continue;
      const life = Math.sin(Math.PI * Math.sqrt(t));
      const radius = spread * (1 - (1 - t) ** 4);
      const width = size * life;
      transform.position.set(x + dx * radius, y + 0.07, z + dz * radius);
      if (ice) {
        // Agujas que brotan del suelo, inclinadas hacia fuera.
        transform.position.y += height * life * 0.39;
        transform.rotation.set(0, -angle, -0.75, 'YXZ');
        transform.scale.set(width * 0.15, height * life * 0.75, width * 0.15);
      } else if (fire) {
        transform.position.y += height * (0.42 * life + t * 0.52);
        transform.rotation.set(0, -angle, -0.28 + 0.35 * Math.sin(angle + t * 8), 'YXZ');
        transform.scale.set(width * 0.23, height * life * 1.32, width * 0.23);
      } else if (poison) {
        transform.position.y += height * t * 0.8;
        transform.position.x += Math.sin(angle + t * 4) * size * 0.09;
        transform.scale.setScalar(width * (0.22 + 0.38 * t));
      } else {
        // Una salpicadura ácida se dispersa y cae, en vez de flotar.
        transform.position.y += height * 4 * t * (1 - t);
        transform.scale.set(width * 0.085, width * 0.14, width * 0.085);
      }
      transform.updateMatrix();
      mesh.setMatrixAt(used, transform.matrix);
      mesh.setColorAt(used, palette[used % palette.length]);
      used++;
    }
    mesh.count = used;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[null, null, pieces.length]} frustumCulled={false} raycast={ignore}>
      {ice ? <octahedronGeometry args={[1]} /> : fire ? <coneGeometry args={[1, 1, 7]} /> : <sphereGeometry args={[1, 9, 6]} />}
      <meshBasicMaterial transparent opacity={poison ? 0.29 : 0.85} depthWrite={false} toneMapped={false}
        blending={fire ? THREE.AdditiveBlending : THREE.NormalBlending} />
    </instancedMesh>
  );
}

export default function ElementalFx({ fx, wave, size, elevation }) {
  const sites = useMemo(() => elementalSites(fx, wave, size, elevation), [fx, wave, size, elevation]);
  if (!sites.length) return null;
  if (fx.element === 'lightning' && fx.origin) {
    const source = spellPoint(fx.origin, size, elevation);
    return <Lightning fx={fx} source={source} end={lightningEnd(source, sites)} size={size} />;
  }
  return colors[fx.element] ? <Fragments fx={fx} sites={sites} size={size} /> : null;
}
