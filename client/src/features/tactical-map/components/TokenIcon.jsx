import { Component, Suspense, useEffect, useMemo } from 'react';
import { useLoader, useThree } from '@react-three/fiber';
import * as THREE from 'three';

class IconErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError() {
    return { error: true };
  }

  render() {
    return this.state.error ? this.props.fallback : this.props.children;
  }
}

function PortraitDisc({ texture, radius, translucent }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.12, 0]} raycast={() => null}>
      <circleGeometry args={[radius, 64]} />
      {/* El papel conserva el color del retrato bajo iluminación tenue. El
          bisel metálico que lo rodea sí responde a las luces de la escena. */}
      <meshBasicMaterial map={texture} opacity={translucent ? 0.32 : 1} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

function IconDisc({ imageUrl, radius, translucent }) {
  const source = useLoader(THREE.TextureLoader, imageUrl);
  const gl = useThree((state) => state.gl);
  const texture = useMemo(() => {
    // useLoader comparte la imagen: el recorte y su liberación pertenecen a
    // esta copia, nunca a la textura que pueda usar otra ficha.
    const portrait = source.clone();
    const aspect = source.image.width / source.image.height;
    portrait.colorSpace = THREE.SRGBColorSpace;
    portrait.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    if (aspect > 1) {
      portrait.repeat.set(1 / aspect, 1);
      portrait.offset.set((1 - 1 / aspect) / 2, 0);
    } else if (aspect < 1) {
      portrait.repeat.set(1, aspect);
      portrait.offset.set(0, (1 - aspect) / 2);
    }
    portrait.needsUpdate = true;
    return portrait;
  }, [gl, source]);
  useEffect(() => () => texture.dispose(), [texture]);

  return <PortraitDisc translucent={translucent} texture={texture} radius={radius} />;
}

function makeFallbackPortrait(color, kind) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  const backdrop = context.createRadialGradient(115, 93, 10, 128, 128, 145);
  backdrop.addColorStop(0, color);
  backdrop.addColorStop(1, '#100f15');
  context.fillStyle = backdrop;
  context.fillRect(0, 0, 256, 256);
  const gold = context.createLinearGradient(46, 39, 197, 216);
  gold.addColorStop(0, '#ffeabc');
  gold.addColorStop(0.55, '#deb272');
  gold.addColorStop(1, '#98623c');
  const paint = (path, fill) => {
    context.fillStyle = fill;
    context.fill(new Path2D(path));
  };
  context.strokeStyle = gold;
  context.lineWidth = 6;
  context.beginPath();
  context.arc(128, 128, 121, 0, Math.PI * 2);
  context.stroke();
  const dark = '#15121a';
  if (kind === 'objeto') {
    // Un rombo tallado no presupone que el objeto contenga botín.
    paint('M128 25 L224 128 128 231 32 128 Z', gold);
    paint('M128 49 L199 128 128 207 57 128 Z', dark);
    paint('M128 60 L146 111 188 128 146 145 128 196 110 145 68 128 110 111 Z', gold);
  } else if (kind === 'trampa') {
    paint('M128 26 L231 193 25 193 Z', gold);
    paint('M115 82 H141 L135 142 H121 Z M116 153 H140 V176 H116 Z', dark);
  } else {
    // Efigie encapuchada para las criaturas sin ilustración. El emblema
    // solo usa el bando público, nunca la especie ni la ficha del monstruo.
    paint('M22 185 L49 147 Q58 43 128 20 Q198 43 207 147 L234 185 128 237 Z', gold);
    paint('M28 193 L61 148 Q75 68 128 31 Q181 68 195 148 L228 193 128 237 Z', color);
    paint('M128 31 Q181 68 195 148 L228 193 128 237 Z', '#100f157a');
    paint('M49 159 L79 91 128 59 177 91 207 159 128 229 Z', gold);
    paint('M49 166 L89 101 128 79 167 101 207 166 128 231 Z', dark);
    paint('M80 119 L120 132 108 143 91 138 Z M176 119 L136 132 148 143 165 138 Z', '#fff1bb');
    paint('M51 157 L128 198 205 157 128 222 Z', color);
    paint('M28 186 L105 217 73 219 Z M228 186 L151 217 183 219 Z', gold);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function FallbackPortrait({ radius, color, kind, translucent }) {
  const texture = useMemo(() => makeFallbackPortrait(color, kind), [color, kind]);
  useEffect(() => () => texture.dispose(), [texture]);
  return <PortraitDisc translucent={translucent} texture={texture} radius={radius} />;
}

export default function TokenIcon({ translucent, imageUrl, radius, color = '#63775c', kind }) {
  const portraitUrl = typeof imageUrl === 'string' ? imageUrl.trim() : '';
  const fallback = <FallbackPortrait translucent={translucent} radius={radius} color={color} kind={kind} />;
  if (!portraitUrl) return fallback;
  return (
    <IconErrorBoundary key={portraitUrl} fallback={fallback}>
      <Suspense fallback={fallback}>
        <IconDisc translucent={translucent} imageUrl={portraitUrl} radius={radius} />
      </Suspense>
    </IconErrorBoundary>
  );
}
