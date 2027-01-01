import { useMemo, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal, useFrame, useThree } from '@react-three/fiber';
import { DoubleSide } from 'three';
import { demoSeconds } from './heroMotion.js';
import { poseFigure, previewMotion, rigFigure } from './motion.js';
import { miniatureFinish } from './finishes.js';
import { faceUniforms, updateFace } from './facePaint.js';
import { paintModel } from './palette.js';
import { sculpt } from './sculpt.js';
import { magmaShader } from './magma.js';
import { patchSkyShader } from '../tactical-map/lib/boardSky.js';
import Cinders from './Cinders.jsx';

// Las alas son decorativas. Las casillas bajo ellas conservan sus propios clics.
const ignoreWings = () => null;

// Los paquetes de sala recrean objetos aunque la apariencia no haya cambiado.
export default function Miniature({
  visual,
  anatomy, onBone,
  board = false,
  invisible = false,
  motion,
  phase = 0,
  preview = 0,
  reduced = false,
  compact = board,
  titan = false,
}) {
  const dragon = visual.creature === 'primordial';
  const disabled = useMemo(() => new Set(anatomy?.parts.filter(p => p.state === 'inutilizada').map(p => p.id)), [anatomy]);
  const glow = useRef({ value: 1 });
  const detailed = titan || (!board && !compact);
  const face = useMemo(faceUniforms, []);
  const finish = useMemo(() => miniatureFinish(detailed,face), [detailed,face]);
  const magma = useMemo(() => magmaShader(glow.current, detailed), [detailed]);
  const patch = (shader) => {
    (dragon ? magma : finish)(shader);
    patchSkyShader(shader);
  };
  const key = JSON.stringify(visual);
  const model = useMemo(() => JSON.parse(key), [key]);
  const geometry = useMemo(() => sculpt(model, compact), [model, compact]);
  useLayoutEffect(() => { if (!dragon) updateFace(face,paintModel(model)); },[face,model,dragon]);
  const rig = useMemo(() => rigFigure(geometry), [geometry]);
  const resetPose = useRef(false);
  const lastIdle = useRef(-Infinity);
  const animateIdle = !reduced && !visual.creature;
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    if (board) return;
    invalidate();
    // El visor usa renderizado bajo demanda. Sin actividad se duerme con
    // el retrato, la pestaña oculta o la preferencia de movimiento reducido.
    if (!animateIdle || preview) return;
    const timer=setInterval(()=>{if (!document.hidden) invalidate();},1000/24);
    return ()=>clearInterval(timer);
  }, [preview,board,animateIdle,invalidate]);
  const mountedGeometry = useRef(null);
  useEffect(() => {
    mountedGeometry.current = geometry;
    return () => {
      mountedGeometry.current = null;
      rig.skeleton.dispose();
      geometry.dispose();
      // dispose libera la GPU, pero una escena desmontada puede seguir
      // reteniendo los arrays de la escultura. Cada instancia tiene los suyos.
      // Esperar al remontaje inmediato de StrictMode antes de soltarlos.
      queueMicrotask(() => {
        if (mountedGeometry.current === geometry) return;
        for (const attr of Object.values(geometry.attributes)) attr.array = null;
        if (geometry.index) geometry.index.array = null;
      });
    };
  }, [geometry, rig]);
  useFrame(() => {
    const now=performance.now();
    const elapsed=(now-preview)/1000;
    const demo=!reduced && preview>0 && elapsed>=0 && elapsed<(dragon ? 2.6 : demoSeconds);
    const action=reduced ? null : demo ? previewMotion(elapsed,model) : motion?.current;
    const active=Boolean((dragon && !reduced) || demo || action?.walk || action?.attack ||
      action?.recoil || action?.block || action?.dodge || action?.victory || action?.collapse);
    const idle=animateIdle && (!board || now-lastIdle.current>=65);
    if (dragon || active || idle || (resetPose.current && !animateIdle)) {
      lastIdle.current=now;
      poseFigure(rig, model, action ?? {}, reduced ? undefined : now/1000+phase, disabled);
      if (dragon)
        glow.current.value =
          // La lava arde más en cada fase. Es solo aspecto.
          1.65 + 0.9 * ((anatomy?.phase?.id ?? 1) - 1) + 0.46 * Math.sin(now * .00165) + 3 * Math.max(0, Math.sin((action?.attack || 0) * Math.PI));
    }
    resetPose.current = active || animateIdle;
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
              onBeforeCompile: patch,
              customProgramCacheKey: () => 'magma-' + detailed,
              side: DoubleSide,
              roughness: 0.57,
              metalness: 0.19,
              forceSinglePass: true,
            }
          : {
              onBeforeCompile: patch,
              customProgramCacheKey: () => 'miniatura-' + detailed,
              emissive: board ? '#191411' : '#000000',
            })}
        transparent={invisible}
        opacity={invisible ? 0.34 : 1}
        depthWrite={!invisible}
      />
    </skinnedMesh>
  );
}
