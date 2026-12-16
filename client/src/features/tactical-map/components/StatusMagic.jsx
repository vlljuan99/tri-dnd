import { useMemo, useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const ignore = () => null;
const colors = { focus: '#c19aff', bless: '#ffe696', fear: '#492351', chains: '#d7e4f4', shock: '#80efff', mist: '#b2e545' };

function glyphTexture(kind) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const g = canvas.getContext('2d');
  g.translate(128, 128);
  g.strokeStyle = g.fillStyle = g.shadowColor = colors[kind];
  g.shadowBlur = 7;
  g.lineWidth = 4;
  if (kind === 'focus') {
    for (const r of [78, 111]) {
      g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke();
    }
  }
  for (let i = 0; i < 16; i++) {
    g.rotate(Math.PI / 8);
    if (kind === 'chains') {
      g.beginPath(); g.ellipse(0, -89, 21, i % 2 ? 5 : 12, 0, 0, 2 * Math.PI); g.stroke();
    } else if (kind === 'focus') {
      g.stroke(new Path2D(i % 2 ? 'M0 -84V-104L9 -95L0 -89' : 'M-8 -101L0 -85L8 -101M0 -106V-85'));
    } else if (kind === 'fear') {
      g.fill(new Path2D('M-20 -71Q-24 -104 5 -124Q-8 -94 19 -76Z'));
    } else if (kind === 'shock') {
      g.fill(new Path2D('M-23 -86L0 -108L-4 -89L24 -95L-12 -72L-8 -91Z'));
    } else if (kind === 'bless') {
      g.fill(new Path2D('M0 -117L4 -98L15 -94L4 -91L0 -77L-4 -91L-15 -94L-4 -98Z'));
    } else {
      g.beginPath(); g.arc(0, -90 + 12 * Math.sin(i * 8), 5 + i % 4 * 3, 0, Math.PI * 2); g.fill();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function Glyph({ kind, index, reduced }) {
  const ref = useRef(null);
  const texture = useMemo(() => glyphTexture(kind), [kind]);
  useEffect(() => () => texture.dispose(), [texture]);
  useFrame(({ clock }) => {
    const t = reduced ? 0 : clock.elapsedTime;
    const mesh = ref.current;
    mesh.rotation.z = kind === 'chains' ? 0 : t * (kind === 'mist' ? -0.75 : 0.39);
    mesh.position.y = 0.13 + index * 0.012 + (kind === 'mist' ? 0.1 * (1 + Math.sin(t * 3)) : 0);
    mesh.material.opacity = kind === 'shock' ? 0.72 + Math.sin(8 * t) * 0.23 : 0.85 + 0.14 * Math.sin(t * 3);
  });
  return <mesh ref={ref} rotation={[-Math.PI / 2, 0, 0]} raycast={ignore} renderOrder={2}>
    <planeGeometry args={[1.56 + index * 0.16, 1.56 + index * 0.16]} />
    <meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} />
  </mesh>;
}

export default function StatusMagic({ actor, size, reduced }) {
  if (!actor) return null;
  const has = (key) => actor.conditions?.includes(key);
  const blessing = has('bendecido') || /^(bless|bendición)$/i.test(actor.concentration);
  const glyphs = [has('asustado') && 'fear', has('envenenado') && 'mist', has('paralizado') && 'shock',
    has('apresado') && 'chains', actor.concentration && 'focus', blessing && 'bless'].filter(Boolean);
  if (!glyphs.length && !actor.hpTemp) return null;
  return <group scale={size}>
    {glyphs.map((kind, index) => <Glyph key={kind} kind={kind} index={index} reduced={reduced} />)}
    {actor.hpTemp > 0 && <mesh position={[0, -0.05, 0]} raycast={ignore}>
      <sphereGeometry args={[0.59, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
      <shaderMaterial transparent depthWrite={false} toneMapped={false}
        vertexShader={`varying float side;
          void main(){side=abs(normalize(normalMatrix*normal).z);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`}
        fragmentShader={`varying float side;
          void main(){gl_FragColor=vec4(.19,.7,1.,.04+.95*pow(1.-side,2.));}`} />
    </mesh>}
  </group>;
}
