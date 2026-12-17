import { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import Miniature from './Miniature.jsx';
import { enemyVisual } from './enemies.js';
import { useBoardReducedMotion } from '../tactical-map/hooks/useBoardReducedMotion.js';
import './primordial.css';

const visual = enemyVisual('Dragón primordial');
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

function Display({ angle, pitch, zoom, focus, preview, reduced }) {
  const size = useThree((state) => state.size);
  const close = focus === 'head';
  const scale = zoom * Math.min(size.width / (close ? 2.54 : 9.55), size.height / (close ? 2.54 : 5.72));
  const light = useRef(null);
  useFrame(() => {
    const t = (performance.now() - preview) / 1000;
    light.current.intensity = reduced
      ? 2.7
      : 3 +
        0.6 * Math.sin(performance.now() * 0.00165) +
        (preview && t > 1.6 && t < 2.58 ? 8 * Math.sin(((t - 1.6) * Math.PI) / 0.98) : 0);
  });
  return (
    <group scale={scale} rotation={[pitch, angle, 0]}>
      <group position={close ? [0, -2.46, -1.96] : [0, -1.86, 0]}>
        <pointLight ref={light} position={[0, 1.79, 2.52]} color="#ff5414" decay={2} />
        <Miniature visual={visual} compact={!close && scale < 68} preview={preview} reduced={reduced} />
        {!close && (
          <group position={[0, -0.12, 0]}>
            <mesh>
              <cylinderGeometry args={[3.18, 3.28, 0.21, 96]} />
              <meshStandardMaterial color="#18141b" metalness={0.15} roughness={0.9} />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.106, 0]}>
              <circleGeometry args={[3.17, 96]} />
              <shaderMaterial
                vertexShader={`
              varying vec2 floorUV;
              void main(){
                floorUV=position.xy;
                gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
              }`}
                fragmentShader={`
                varying vec2 floorUV;
                void main() {
                  vec2 p=floorUV;
                  float r=length(p);
                  float grain=fract(sin(dot(floor(p*123.),vec2(24.1,97.3)))*1532.);
                  float shadow=smoothstep(.35,2.4,length(p*vec2(1.35,.96)));
                  float marks=step(.95,cos(72.*atan(p.y,p.x)))*step(2.89,r)*step(r,3.04);
                  vec3 color=mix(vec3(.051,.031,.043),vec3(.22,.168,.17),shadow)*(.72+.38*grain);
                  gl_FragColor=vec4(mix(color,vec3(.86,.56,.27),marks),1.);
                }`}
              />
            </mesh>
            {[2.84, 3.1, 3.225].map((r, i) => (
              <mesh key={r} rotation={[Math.PI / 2, 0, 0]} position={[0, i === 2 ? 0 : 0.11, 0]}>
                <torusGeometry args={[r, i === 2 ? 0.025 : 0.011, 6, 96]} />
                <meshStandardMaterial color="#c58447" metalness={0.61} roughness={0.44} />
              </mesh>
            ))}
          </group>
        )}
      </group>
    </group>
  );
}

export default function PrimordialGallery({ onClose }) {
  const ref = useRef(null);
  const drag = useRef(null);
  const [angle, setAngle] = useState(-0.55);
  const [pitch, setPitch] = useState(0.22);
  const [zoom, setZoom] = useState(1);
  const [focus, setFocus] = useState('full');
  const [preview, setPreview] = useState(0);
  const reduced = useBoardReducedMotion();
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  function view(mode) {
    setFocus(mode);
    setZoom(1);
    setPitch(mode === 'head' ? 0.08 : 0.22);
    setAngle(mode === 'head' ? -0.75 : -0.55);
  }
  return (
    <dialog
      ref={ref}
      className="primordial"
      aria-labelledby="primordial-title"
      onCancel={onClose}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          setAngle((a) => a + (e.key === 'ArrowRight' ? 0.2 : -0.2));
        }
      }}
    >
      <header>
        <span>Bestiario · Colosos</span>
        <h2 id="primordial-title">Dragón primordial</h2>
        <button onClick={onClose} aria-label="Cerrar vista del dragón">
          ×
        </button>
      </header>
      <div
        className="primordial-stage"
        onPointerDown={(e) => {
          if (!e.isPrimary) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, angle, pitch };
        }}
        onLostPointerCapture={() => (drag.current = null)}
        onPointerMove={(e) => {
          const from = drag.current;
          if (!from || !e.isPrimary) return;
          setAngle(from.angle + (e.clientX - from.x) * 0.011);
          setPitch(clamp(from.pitch + (e.clientY - from.y) * 0.007, -0.15, 1.33));
        }}
      >
        <Canvas
          orthographic
          camera={{ position: [0, 0, 1000], zoom: 1, far: 3000 }}
          dpr={[1, 1.5]}
          frameloop="demand"
          gl={{ alpha: true, antialias: true }}
          fallback={<p>La vista de exposición necesita WebGL.</p>}
        >
          <hemisphereLight args={['#ffe3bd', '#81423d', 1.25]} />
          <directionalLight position={[-3, 5, 4]} color="#fff4d8" intensity={3.5} />
          <directionalLight position={[3, 3, -4]} color="#9abfff" intensity={5.5} />
          <directionalLight position={[-4, 1, -3]} color="#ff6322" intensity={4} />
          <Display {...{ angle, pitch, zoom, focus, reduced }} preview={reduced ? 0 : preview} />
        </Canvas>
      </div>
      <footer>
        <div>
          <button onClick={() => view('full')} aria-pressed={focus === 'full'}>
            Figura
          </button>
          <button onClick={() => view('head')} aria-pressed={focus === 'head'}>
            Cabeza
          </button>
          <button onClick={() => setZoom((z) => clamp(z / 1.2, 0.65, 3))} aria-label="Alejar">
            −
          </button>
          <button onClick={() => setZoom((z) => clamp(z * 1.2, 0.65, 3))} aria-label="Acercar">
            +
          </button>
          {!reduced && <button onClick={() => setPreview(performance.now())}>Animar</button>}
        </div>
        <p>Arrastra para girar · En el tablero, usa «Dragón primordial» como nombre visible del enemigo.</p>
      </footer>
    </dialog>
  );
}
