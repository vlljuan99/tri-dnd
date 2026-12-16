import { useMemo, useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { poseFigure, previewMotion, rigFigure } from './motion.js';
import { sculpt } from './sculpt.js';

// Pigmento mate adherido al modelo. El grano se calcula en coordenadas
// locales para que no se deslice al girar y solo se usa en el Salón.
function pigment(shader) {
  shader.vertexShader = 'varying vec3 modelPoint;\n' + shader.vertexShader.replace(
    '#include <begin_vertex>', '#include <begin_vertex>\nmodelPoint = position;'
  );
  shader.fragmentShader = 'varying vec3 modelPoint;\n' + shader.fragmentShader.replace(
    '#include <color_fragment>',
    `#include <color_fragment>
     vec3 granule = fract(floor(modelPoint * 132.0) * vec3(0.1031,0.1030,0.0973));
     granule += dot(granule,granule.yzx + 33.33);
     float pigment = fract((granule.x + granule.y) * granule.z);
     diffuseColor.rgb *= 0.88 + 0.24 * pigment;
     diffuseColor.rgb += 0.022 * smoothstep(0.95,1.0,pigment);`
  );
}

// Los paquetes de sala recrean objetos aunque la apariencia no haya cambiado.
export default function Miniature({ visual, board = false, invisible = false, motion, preview = 0 }) {
  const key = JSON.stringify(visual);
  const geometry = useMemo(() => sculpt(JSON.parse(key), board), [key, board]);
  const rig = useMemo(() => rigFigure(geometry), [geometry]);
  const moving = useRef(false);
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => { if (!board) invalidate(); }, [preview,board,invalidate]);
  useEffect(() => () => {
    rig.skeleton.dispose();
    geometry.dispose();
  }, [geometry, rig]);
  useFrame(() => {
    const elapsed = (performance.now() - preview) / 1000;
    const demo = preview > 0 && elapsed >= 0 && elapsed < 2.6;
    const action = demo ? previewMotion(elapsed, visual) : motion?.current;
    const active = Boolean(demo || action?.walk || action?.attack || action?.recoil);
    if (active || moving.current) poseFigure(rig,visual,action ?? {});
    moving.current = active;
    if (demo) invalidate();
  });
  return (
    <skinnedMesh geometry={geometry} skeleton={rig.skeleton} castShadow={!invisible} receiveShadow>
      <primitive object={rig.root} />
      <meshStandardMaterial vertexColors roughness={.74} metalness={.08}
        {...(board ? { emissive: '#191411' } : { onBeforeCompile: pigment })}
        transparent={invisible} opacity={invisible ? .34 : 1} depthWrite={!invisible} />
    </skinnedMesh>
  );
}
