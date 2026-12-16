import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Sparks } from './SpellFx.jsx';

const ignore = () => null;
const colors = { dying: '#ff6854', stable: '#94dfb0', down: '#efc38a', defeated: '#d8b697', dead: '#ada6a0' };

// Sello dibujado en la propia mesa. La silueta también distingue los
// estados en escala de grises y desde una cámara casi horizontal.
function makeSeal(state, boss, color, successes, failures) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  const ctx = canvas.getContext('2d');
  ctx.translate(96, 96);
  const circle = (x, y, r, fill) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const path = (d, fill) => {
    ctx.fillStyle = fill;
    ctx.fill(new Path2D(d));
  };
  const ink = '#161216';
  circle(0, 0, 91, color);
  circle(0, 0, 84, ink);
  if (state === 'defeated') {
    if (boss) {
      path('M-65 -36 L-29 -6 L0 -59 L29 -6 L65 -36 L48 24 H-48Z M-46 33 H46 V46 H-46Z', color);
      path('M8 -52 L-14 3 L3 7 L-9 49 L22 -2 L3 -7 L19 -52Z', ink);
    } else {
      path('M-44 1 C-65 -84 65 -84 44 1 Q50 21 24 24 L20 45 H-20 L-24 24 Q-50 21 -44 1Z', color);
      for (const side of [-1, 1]) {
        circle(side * 22, -4, 14, ink);
        ctx.fillStyle = ink;
        ctx.fillRect(side * 8 - 3, 32, 6, 16);
      }
      path('M0 5 L-7 20 H7Z', ink);
    }
  } else if (state === 'dead') {
    path('M-39 40 V-16 A39 39 0 0 1 39 -16 V40 H50 V53 H-50 V40Z', '#d2cdbe');
    path('M-7 -37 H7 V-18 H25 V-5 H7 V28 H-7 V-5 H-25 V-18 H-7Z', ink);
  } else if (state === 'stable') {
    path('M-17 -50 H17 V-17 H50 V17 H17 V50 H-17 V17 H-50 V-17 H-17Z', color);
  } else {
    path('M0 40 C-93 -21 -34 -71 0 -33 C34 -71 93 -21 0 40Z', color);
    path('M-60 -7 H-23 L-10 -26 L3 5 L13 -11 H60 V-1 H19 L1 24 L-12 -6 L-17 3 H-60Z', ink);
    if (state === 'dying') {
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * 28;
        circle(x, -60, 9, i < successes ? '#92edbc' : '#554f4c');
        circle(x, 60, 9, i < failures ? '#ff6045' : '#554f4c');
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export default function FallenMark({ state, size, boss, saves, reduced, start }) {
  const seal = useRef(null);
  const ring = useRef(null);
  const color = boss ? '#ffcb60' : colors[state];
  const successes = saves?.successes ?? 0;
  const failures = saves?.failures ?? 0;
  const texture = useMemo(() => makeSeal(state, boss, color, successes, failures),
    [state, boss, color, successes, failures]);
  useEffect(() => () => texture.dispose(), [texture]);
  const contact = boss ? 629 : 370;

  useFrame(({ camera }) => {
    const age = start && !reduced ? Date.now() - start : Infinity;
    const reveal = Math.min(1, Math.max(0, (age - contact) / 160));
    const wave = state === 'dying' && !reduced ? (1 + Math.cos(Date.now() / (failures >= 2 ? 110 : 180))) / 2 : 0;
    ring.current.scale.setScalar(size * (0.95 + 0.13 * wave + (1 - reveal) * 0.5));
    ring.current.material.opacity = reveal * (0.5 + 0.45 * wave);
    if (seal.current) {
      const width = THREE.MathUtils.clamp(size * camera.zoom * (boss ? 0.83 : 0.7), 23, 74);
      seal.current.scale.setScalar(width / camera.zoom * reveal * (1 + 0.07 * wave));
    }
  });

  return (
    <group>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.07, 0]} raycast={ignore}>
        <ringGeometry args={[0.47, 0.51, 48]} />
        <meshBasicMaterial transparent color={color} toneMapped={false} depthWrite={false} />
      </mesh>
      <sprite ref={seal} position={[0, 0.15, 0]} renderOrder={4} raycast={ignore}>
        <spriteMaterial map={texture} transparent depthWrite={false} depthTest={false} toneMapped={false} />
      </sprite>
      {start && !reduced && (
        <Sparks fx={{ createdAt: start, travel: contact, color }} size={size}
          radius={size * (boss ? 2.45 : 1.03)} duration={boss ? 950 : 530} count={boss ? 44 : 15} />
      )}
    </group>
  );
}
