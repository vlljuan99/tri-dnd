import { useMemo, useEffect, useRef } from 'react';
import { createPortal, useFrame, useThree } from '@react-three/fiber';
import { DoubleSide } from 'three';
import { poseFigure, previewMotion, rigFigure } from './motion.js';
import { sculpt } from './sculpt.js';
import { magmaShader } from './magma.js';
import Cinders from './Cinders.jsx';

// Las alas son decorativas. Las casillas bajo ellas conservan sus propios clics.
const ignoreWings = () => null;

// Pigmento mate adherido al modelo. El grano se calcula en coordenadas
// locales para que no se deslice al girar y solo se usa en el Salón.
function pigment(shader) {
  shader.vertexShader =
    'varying vec3 modelPoint;\n' +
    shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nmodelPoint = position;');
  shader.fragmentShader =
    'varying vec3 modelPoint;\n' +
    shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
     vec3 granule = fract(floor(modelPoint * 132.0) * vec3(0.1031,0.1030,0.0973));
     granule += dot(granule,granule.yzx + 33.33);
     float pigment = fract((granule.x + granule.y) * granule.z);
     diffuseColor.rgb *= 0.88 + 0.24 * pigment;
     diffuseColor.rgb += 0.022 * smoothstep(0.95,1.0,pigment);`,
    );
}

// Los paquetes de sala recrean objetos aunque la apariencia no haya cambiado.
export default function Miniature({
  visual,
  anatomy, onBone,
  board = false,
  invisible = false,
  motion,
  preview = 0,
  reduced = false,
  compact = board,
  titan = false,
}) {
  const dragon = visual.creature === 'primordial';
  const disabled = useMemo(() => new Set(anatomy?.parts.filter(p => p.state === 'inutilizada').map(p => p.id)), [anatomy]);
  const glow = useRef({ value: 1 });
  const detailed = titan || (!board && !compact);
  const magma = useMemo(() => magmaShader(glow.current, detailed), [detailed]);
  const key = JSON.stringify(visual);
  const geometry = useMemo(() => sculpt(JSON.parse(key), compact), [key, compact]);
  const rig = useMemo(() => rigFigure(geometry), [geometry]);
  const moving = useRef(false);
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    if (!board) invalidate();
  }, [preview, board, invalidate]);
  useEffect(
    () => () => {
      rig.skeleton.dispose();
      geometry.dispose();
    },
    [geometry, rig],
  );
  useFrame(() => {
    const elapsed = (performance.now() - preview) / 1000;
    const demo = preview > 0 && elapsed >= 0 && elapsed < 2.6;
    const action = demo ? previewMotion(elapsed, visual) : motion?.current;
    const active = Boolean((dragon && !reduced) || demo || action?.walk || action?.attack || action?.recoil);
    if (dragon || active || moving.current) {
      const time = reduced ? 0 : performance.now() / 1000;
      poseFigure(rig, visual, action ?? {}, time, disabled);
      if (dragon)
        glow.current.value =
          // La lava arde más en cada fase. Es solo aspecto.
          1.65 + 0.9 * ((anatomy?.phase?.id ?? 1) - 1) + 0.46 * Math.sin(time * 1.65) + 3 * Math.max(0, Math.sin((action?.attack || 0) * Math.PI));
    }
    moving.current = active;
    if (demo || (dragon && !board && !reduced)) invalidate();
  });
  return (
    <skinnedMesh
      geometry={geometry}
      skeleton={rig.skeleton}
      castShadow={!invisible}
      receiveShadow
      {...(dragon && board && !onBone ? { raycast: ignoreWings } : {})}
      onPointerDown={onBone ? event => {
        if (!event.face || event.button !== 0) return;
        event.stopPropagation();
        const index = geometry.attributes.skinIndex.getX(event.face.a);
        onBone(rig.skeleton.bones[index].name);
      } : undefined}
    >
      <primitive object={rig.root} />
      {!board && detailed && dragon && !reduced && createPortal(<Cinders />, rig.byName.get('head').bone)}
      <meshStandardMaterial
        key={dragon ? 'magma-' + detailed : 'paint'}
        vertexColors
        roughness={0.74}
        metalness={0.08}
        {...(dragon
          ? {
              onBeforeCompile: magma,
              customProgramCacheKey: () => 'magma-' + detailed,
              side: DoubleSide,
              roughness: 0.57,
              metalness: 0.19,
              forceSinglePass: true,
            }
          : board
            ? { emissive: '#191411' }
            : { onBeforeCompile: pigment })}
        transparent={invisible}
        opacity={invisible ? 0.34 : 1}
        depthWrite={!invisible}
      />
    </skinnedMesh>
  );
}
