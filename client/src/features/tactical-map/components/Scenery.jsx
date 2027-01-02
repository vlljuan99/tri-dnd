import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Vector3 } from 'three';
import { objectModel } from '../../../../../shared/scenery.mjs';
import { cellGroundY } from '../domain/elevation.js';
import { useBoardReducedMotion } from '../hooks/useBoardReducedMotion.js';
import { patchSkyShader } from '../lib/boardSky.js';
import { sceneryGeometry } from '../lib/scenery.js';

const ignore = () => null;

export function Piece({ model, empty, fade }) {
  const geo = useMemo(() => sceneryGeometry(model, empty), [model, empty]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <mesh geometry={geo} castShadow receiveShadow {...(empty ? { raycast: ignore } : {})}>
      <meshStandardMaterial vertexColors roughness={0.76} onBeforeCompile={patchSkyShader}
        ref={fade} transparent={Boolean(fade)} />
    </mesh>
  );
}

function Lid({ open, animate }) {
  const reduced = useBoardReducedMotion();
  const hinge = useRef();
  const angle = open ? -1.78 : 0;
  const initial = useRef(animate && !reduced ? 0 : angle);
  useFrame((_, dt) => {
    const turn = hinge.current.rotation;
    turn.x += (angle - turn.x) * (reduced ? 1 : 1 - Math.exp(-6 * dt));
  });
  return (
    <group ref={hinge} position={[0,.36,-.25]} rotation={[initial.current,0,0]}>
      <Piece model="tapa" empty={open} />
    </group>
  );
}

// Si una pieza alta tapa una figura, atenuar solo esa pieza y conservar la cámara manual.
function TallPiece({ model, empty, figures }) {
  const material = useRef();
  const anchor = useRef();
  const point = useMemo(() => new Vector3(), []);
  const center = useMemo(() => new Vector3(), []);
  useFrame(({ camera }) => {
    anchor.current.getWorldPosition(center).applyMatrix4(camera.matrixWorldInverse);
    const covers = figures.some(({ x, y, z }) => {
      point.set(x,y,z).applyMatrix4(camera.matrixWorldInverse);
      return point.z < center.z && Math.hypot(point.x - center.x, point.y - center.y) < .68;
    });
    material.current.opacity = covers ? .29 : 1;
    material.current.depthWrite = !covers;
  });
  return <><group ref={anchor} position={[0,.79,0]} /><Piece model={model} empty={empty} fade={material} /></>;
}

export function Scenery({ token, model, selected, animate, figures, size }) {
  const empty = !token;
  const trap = token?.kind === 'trampa';
  const type = model ?? (trap ? 'trampa' : objectModel(token.name, token.hasLoot));
  const near = token && figures.some(({x,z}) => Math.hypot(x-token.position.x,z-token.position.z) < 1.5*size);
  return (
    <group scale={size} rotation={[0,-.25,0]}>
      {['arbol','columna','armario','tienda'].includes(type)
        ? <TallPiece model={type} empty={empty} figures={figures} />
        : <Piece model={type} empty={empty} />}
      {type === 'cofre' && <Lid open={empty} animate={animate} />}
      {!empty && (
        <mesh rotation={[-Math.PI/2,0,0]} position={[0,.038,0]}>
          <ringGeometry args={[selected || near ? .423 : .458,.48,32]} />
          <meshBasicMaterial color={trap ? '#ff7555' : token.hasLoot ? '#ffd465' : '#9ee1de'}
            transparent opacity={selected || near ? .96 : .55} toneMapped={false} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}

export function Remains({ map, elevation, figures }) {
  const last = useRef(new Set());
  const size = map.gridSize;
  const occupied = new Set(map.tokens.filter(t => t.visible && t.kind === 'objeto')
    .map(t => Math.floor(t.position.x/size) + ',' + Math.floor(t.position.z/size)));
  useEffect(() => { last.current = occupied; });
  return map.scenery?.map(({ col, row, model }) => {
    const key = col + ',' + row;
    if (occupied.has(key)) return null;
    return (
      <group key={key + model} position={[(col+.5)*size,cellGroundY(elevation,col,row),(row+.5)*size]}>
        <Scenery model={model} size={size} animate={last.current.has(key)} figures={figures} />
      </group>
    );
  });
}
