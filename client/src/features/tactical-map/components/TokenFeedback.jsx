import { damageWeight } from '../domain/tokenMotion.js';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { combatCaption, shielded, tokenStatuses } from '../domain/combatFeedback.js';
import { glyphs } from '../icons/HudIcon.jsx';

const colors = {
  harm: '#ff8770', heal: '#94ffb6', ward: '#91e6ff', arcane: '#d3b1ff',
  gold: '#ffcf77', poison: '#c4eb6b', neutral: '#f1dfbf',
};
const ignore = () => null;

function canvasTexture(draw) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  draw(canvas, ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// La insignia usa el mismo grabado que la iniciativa. Se mantiene junto
// a la ficha cuando desaparece el texto que anunció el cambio.
function StatusBadges({ icons, size }) {
  const ref = useRef(null);
  const texture = useMemo(() => canvasTexture((canvas, ctx) => {
    const list = icons.split(',');
    canvas.width = Math.min(3, list.length) * 64;
    canvas.height = 64;
    list.slice(0, 3).forEach((item, index) => {
      const [icon, tone] = item.split('/');
      const color = colors[tone];
      ctx.save();
      ctx.translate(index * 64 + 32, 32);
      ctx.fillStyle = '#14141a';
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 29, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (index === 2 && list.length > 3) {
        ctx.fillStyle = color;
        ctx.font = 'bold 33px Georgia';
        ctx.textAlign = 'center';
        ctx.fillText('+' + (list.length - 2), 0, 11);
      } else {
        ctx.scale(1.95, 1.95);
        ctx.translate(-12, -12);
        ctx.lineWidth = 2.2;
        ctx.lineCap = ctx.lineJoin = 'round';
        ctx.stroke(new Path2D(glyphs[icon] ?? glyphs.estado));
      }
      ctx.restore();
    });
  }), [icons]);
  useEffect(() => () => texture.dispose(), [texture]);
  useFrame(({ camera }) => {
    const height = THREE.MathUtils.clamp(size * camera.zoom * 0.39, 13, 24) / camera.zoom;
    ref.current.scale.set(height * texture.image.width / 64, height, 1);
    ref.current.center.y = 0.5 - size * 0.46 / height;
  });
  return (
    <sprite ref={ref} position={[0, 0.14, 0]} renderOrder={6} raycast={ignore}>
      <spriteMaterial map={texture} transparent depthTest={false} depthWrite={false} toneMapped={false} />
    </sprite>
  );
}

function captionTexture(text, detail, tone) {
  return canvasTexture((canvas, ctx) => {
    const font = text.length > 8 ? 'bold 44px Georgia' : 'bold 56px Georgia';
    ctx.font = font;
    const main = ctx.measureText(text).width;
    ctx.font = 'bold 36px Georgia';
    canvas.width = Math.ceil(Math.min(630, Math.max(main, ctx.measureText(detail).width))) + 44;
    canvas.height = detail ? 124 : 80;
    const x = canvas.width / 2;
    ctx.fillStyle = '#0c0b10dc';
    ctx.beginPath();
    ctx.roundRect(4, 4, canvas.width - 8, canvas.height - 8, 14);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = font;
    ctx.fillStyle = colors[tone];
    ctx.fillText(text, x, 43, 630);
    if (detail) {
      ctx.font = 'bold 36px Georgia';
      ctx.fillStyle = '#fff0d3';
      ctx.fillText(detail, x, 94, 630);
    }
  });
}

function Caption({ emphasis, text, detail = '', tone, start, lane, size, reduced, badges }) {
  const ref = useRef(null);
  const screen = useMemo(() => new THREE.Vector3(), []);
  const texture = useMemo(() => captionTexture(text, detail, tone), [text, detail, tone]);
  useEffect(() => () => texture.dispose(), [texture]);
  useFrame(({ camera, size: viewport }) => {
    const age = Date.now() - start;
    const sprite = ref.current;
    sprite.visible = age >= 0 && age < 1800;
    if (!sprite.visible) return;
    const zoom = camera.zoom;
    const scale = emphasis * THREE.MathUtils.clamp(size * zoom / 46, 0.94, 1.25) / (3 * zoom);
    const height = texture.image.height * scale;
    const width = Math.min(texture.image.width * scale, (viewport.width - 12) / zoom);
    sprite.scale.set(width, height, 1);
    // Dentro de la pantalla, anclar el rótulo por el lado más próximo
    // al borde. Una ficha fuera del encuadre no deja texto flotando.
    sprite.getWorldPosition(screen).project(camera);
    const x = (screen.x + 1) * viewport.width / 2;
    const pixels = width * zoom;
    sprite.center.x = Math.abs(screen.x) <= 1
      ? THREE.MathUtils.clamp(0.5, 1 - (viewport.width - x - 5) / pixels, (x - 5) / pixels)
      : 0.5;
    // El desplazamiento es vertical en pantalla incluso en vista cenital.
    const lift = reduced ? 0 : 25 * (1 - Math.exp(-age / 670));
    sprite.center.y = -(size * 0.51 + ((badges ? 14 : 4) + lift + lane * 68) / zoom) / height;
    sprite.material.opacity = Math.min(1, (1800 - age) / 490);
  });
  return (
    <sprite ref={ref} position={[0, 0.18, 0]} renderOrder={8} raycast={ignore}>
      <spriteMaterial map={texture} transparent depthTest={false} depthWrite={false} toneMapped={false} />
    </sprite>
  );
}

// Una cúpula azul al absorber un golpe, dos ondas verdes al curarse.
// El borde responde a la cámara y el centro deja visible el retrato.
function Aura({ start, size, heal, reduced }) {
  const ref = useRef(null);
  const uniforms = useMemo(() => ({
    tint: { value: new THREE.Color(heal ? colors.heal : colors.ward) },
    progress: { value: 0 }, strength: { value: 0 },
  }), [heal]);
  useFrame(() => {
    const t = (Date.now() - start) / 1140;
    const mesh = ref.current;
    mesh.visible = t >= 0 && t < 1;
    if (!mesh.visible) return;
    const phase = reduced ? 0.35 : t;
    mesh.scale.setScalar(size * (0.54 + 0.28 * (1 - (1 - phase) ** 4)));
    mesh.material.uniforms.progress.value = phase;
    mesh.material.uniforms.strength.value = reduced ? 0.62 : Math.min(1, (1 - t) * 1.7);
  });
  return (
    <mesh ref={ref} raycast={ignore} position={[0, -0.07, 0]}>
      <sphereGeometry args={[1, 36, 16, 0, 2 * Math.PI, 0, Math.PI / 2]} />
      <shaderMaterial transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false}
        uniforms={uniforms}
        vertexShader={`
          varying float height;
          varying float rim;
          void main() {
            height = position.y;
            rim = 1. - abs((normalMatrix * normal).z / length(normalMatrix * normal));
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
          }
        `}
        fragmentShader={`
          varying float height;
          varying float rim;
          uniform float progress;
          uniform float strength;
          uniform vec3 tint;
          void main() {
            float wave = abs(fract(height * 1.4 - progress * 2.) - .5);
            float light = .07 + pow(max(0., rim), 2.) + .42 * (1. - smoothstep(.01, .07, wave));
            gl_FragColor = vec4(tint, light * strength);
            #include <colorspace_fragment>
          }
        `}
      />
    </mesh>
  );
}

export default function TokenFeedback({ raised, visuals, combatant, size, reduced }) {
  const icons = tokenStatuses(combatant).map(({ icon, tone }) => icon + '/' + tone).join(',');
  const captions = visuals.map((event) => ({ event, caption: combatCaption(event) }))
    .filter(({ caption }) => caption).slice(-3);
  const pulse = visuals.findLast((event) => event.type === 'heal' || event.type === 'defense' || event.absorbed);
  return (
    <>
      {pulse && <Aura start={pulse.createdAt} size={size} reduced={reduced} heal={pulse.type === 'heal'} />}
      <group position={[0, raised ? size * .82 : 0, 0]}>
        {icons && <StatusBadges icons={icons} size={size} />}
        {captions.map(({ event, caption }, i) => (
        <Caption key={event.id} {...caption} start={event.createdAt}
          emphasis={event.type === 'damage' && !shielded(event) ? damageWeight(event) : 1}
          lane={captions.length - i - 1} size={size} reduced={reduced} badges={Boolean(icons)} />
        ))}
      </group>
    </>
  );
}
