import { Scenery } from './Scenery.jsx';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useBoardReducedMotion } from '../hooks/useBoardReducedMotion.js';
import * as THREE from 'three';
import { celebrationPhase, continueWalk, damageWeight, defensePose, motionPhase, strikePhase, tokenWalk, walkPose } from '../domain/tokenMotion.js';
import { Sparks } from './SpellFx.jsx';
import SelectionIndicator from './SelectionIndicator.jsx';
import { enemyVisual } from '../../hero-hall/enemies.js';
import DragonFootprint from './DragonFootprint.jsx';
import { zoneForBone } from '../domain/dragon.js';
import Miniature from '../../hero-hall/Miniature.jsx';
import TokenIcon from './TokenIcon.jsx';
import TokenFeedback from './TokenFeedback.jsx';
import { shielded } from '../domain/combatFeedback.js';
import TokenLabel, { LabelSprite } from './TokenLabel.jsx';
import { collapsePose, fallPose, figureTransition, lifeChange, lifeState } from '../domain/defeat.js';
import { stepSound } from '../hooks/useTableAudio.js';
import StatusMagic from './StatusMagic.jsx';
import FallenMark from './FallenMark.jsx';
import { play } from '../../../lib/sfx/index.js';

function tokenShapeSegments(type) {
  if (type === 'enemy') return 6;
  if (type === 'npc') return 4;
  return 64;
}

function makeTokenSurfaces() {
  const grainCanvas = document.createElement('canvas');
  grainCanvas.width = 96;
  grainCanvas.height = 96;
  const grainContext = grainCanvas.getContext('2d');
  const pixels = grainContext.createImageData(96, 96);
  for (let index = 0; index < 96 * 96; index += 1) {
    const x = index % 96;
    const y = Math.floor(index / 96);
    const noise = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    const value = 160 + Math.floor((noise - Math.floor(noise)) * 60);
    pixels.data.set([value, value, value, 255], index * 4);
  }
  grainContext.putImageData(pixels, 0, 0);
  const grain = new THREE.CanvasTexture(grainCanvas);
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;

  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 64;
  shadowCanvas.height = 64;
  const shadowContext = shadowCanvas.getContext('2d');
  const gradient = shadowContext.createRadialGradient(32, 32, 13, 32, 32, 31);
  gradient.addColorStop(0, 'rgba(0, 0, 0, .5)');
  gradient.addColorStop(0.6, 'rgba(0, 0, 0, .22)');
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  shadowContext.fillStyle = gradient;
  shadowContext.fillRect(0, 0, 64, 64);
  const shadow = new THREE.CanvasTexture(shadowCanvas);
  return { grain, shadow };
}

function TurnIndicator({ size, reducedMotion }) {
  const materialRef = useRef(null);
  const meshRef = useRef(null);
  useFrame(({ clock }) => {
    if (reducedMotion) return;
    const wave = (Math.sin(clock.elapsedTime * 2.4) + 1) / 2;
    if (materialRef.current) materialRef.current.opacity = 0.4 + wave * 0.2;
    if (meshRef.current) {
      const scale = 0.99 + wave * 0.035;
      meshRef.current.scale.setScalar(scale);
    }
  });
  return (
    <mesh ref={meshRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.075, 0]} raycast={() => null}>
      <ringGeometry args={[size * 0.54, size * 0.59, 64]} />
      <meshBasicMaterial ref={materialRef} color="#edcc8e" transparent opacity={0.6} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

// Aro bajo el objetivo mientras apuntas: verde si el golpe llega, ámbar si
// sale a distancia larga (desventaja) y rojo si no llega o no lo ves. Es la
// respuesta a "¿le alcanzo desde aquí?" sin abrir ningún panel.
const RANGE_COLORS = {
  alcance: '#7bb661',
  larga: '#d8a13a',
  fuera: '#c2452d',
  'sin-vision': '#7a6f66',
};

function RangeIndicator({ size, state, reducedMotion }) {
  const materialRef = useRef(null);
  const color = state ? RANGE_COLORS[state] ?? RANGE_COLORS.fuera : null;

  useFrame(({ clock }) => {
    if (!materialRef.current || reducedMotion) return;
    materialRef.current.opacity = 0.55 + Math.sin(clock.elapsedTime * 3.2) * 0.2;
  });

  if (!color) return null;
  return (
    <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.05, 0]} raycast={() => null}>
      <torusGeometry args={[size * 0.58, 0.05, 8, 40]} />
      <meshBasicMaterial ref={materialRef} color={color} transparent opacity={0.6} toneMapped={false} />
    </mesh>
  );
}

export default function MapToken({
  figures,
  figurePositions = [],
  dragonSpan = 5, dragonPlan, dragonPart,
  token,
  board,
  selected,
  active,
  boss = false,
  combatant,
  movable,
  saving,
  visuals = [],
  // Golpes que da esta ficha (Fase 3, añadido): [{ start, to: { x, z } }]
  activeWalk,
  strikes = [],
  victoryAt,
  onSelect,
  // Altura del suelo bajo el token: sobre una cornisa, la ficha se apoya en la
  // plataforma. Sin esto quedaba enterrada dentro del bloque y desde la cámara
  // cenital solo asomaba su etiqueta.
  groundY = 0,
  // Veredicto del arma que llevas empuñada sobre ESTE objetivo, o null si no
  // estás apuntando: 'alcance' | 'larga' | 'fuera' | 'sin-vision'.
  rangeState = null,
}) {
  const reducedMotion = useBoardReducedMotion();
  const groupRef = useRef(null);
  const discRef = useRef(null);
  const baseMaterialRef = useRef(null);
  const rimMaterialRef = useRef(null);
  const grayOverlayMaterialRef = useRef(null);
  const walkRef = useRef(null);
  // Altura de vuelo dibujada. El suelo de la ficha no se mueve con ella.
  const height = (token.altitude ?? 0) * (board.gridSize ?? 1);
  const aloft = useRef(height);
  const groundRef = useRef(null);
  const tether = useRef(null);
  const previous = useRef(token.position);
  const mountedAt=useRef(Date.now());
  const phase=useMemo(()=>motionPhase(token.id),[token.id]);
  const life = lifeState(combatant, token);
  const downed = life != null && life !== 'up';
  const targetPosition = useMemo(
    () => new THREE.Vector3(token.position.x, groundY + 0.12, token.position.z),
    [groundY, token.position.x, token.position.z]
  );
  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = token.position;
    if (reducedMotion || downed || token.type === 'npc') {
      walkRef.current = null;
      if (activeWalk?.current?.id===token.id) activeWalk.current=null;
    } else if (from.x !== token.position.x || from.z !== token.position.z) {
      // Una actualización del socket con el mismo destino no reinicia el paso.
      const time=performance.now();
      walkRef.current=continueWalk(tokenWalk(board,from,token.position,time),walkRef.current,time);
      if (activeWalk) activeWalk.current = { id: token.id, walk: walkRef.current };
    }
  }, [board, token.position, token.type, reducedMotion, downed, activeWalk, token.id]);
  const segments = tokenShapeSegments(token.type);
  // El retrato circular queda dentro de la cara de las peanas cuadradas.
  const portraitRadius = token.size * (token.type === 'npc' ? 0.305 : 0.385);
  const surfaces = useMemo(makeTokenSurfaces, []);
  useEffect(() => () => {
    surfaces.grain.dispose();
    surfaces.shadow.dispose();
  }, [surfaces]);
  const model = useMemo(() => token.miniature ?? (token.kind === 'enemigo' ? enemyVisual(token.name) : null),
    [token.miniature, token.kind, token.name]);
  const anatomy = combatant?.anatomy;
  const titan = Boolean(anatomy?.zones && !downed);
  const previousLife = useRef(life);
  const [transition,setTransition]=useState(null);
  const articulated=figures && model && !model.creature && !reducedMotion;
  // Conservar la malla en el primer render mientras se inicia la caída.
  const falling=articulated && downed && (previousLife.current==='up' || transition?.to===1);
  const standing = figures && model && (!downed || falling) && !(titan && dragonPlan);
  useEffect(()=>{
    if (!transition) return;
    if (!articulated) { setTransition(null); return; }
    const timer=setTimeout(()=>setTransition(null),Math.max(0,transition.start+transition.duration-Date.now()));
    return ()=>clearTimeout(timer);
  },[transition,articulated]);
  const motion = useRef({});
  const figure = useRef(null);
  const facing = useRef(token.kind === 'enemigo' ? .41 : -.23);
  const [change, setChange] = useState(null);
  // Al montar una planta solo se dibuja su estado actual. No se repiten
  // caídas antiguas al reconectar ni al salir de la niebla.
  useLayoutEffect(() => {
    const before = previousLife.current;
    previousLife.current = life;
    const event = lifeChange(before, life, boss);
    if (!event) {
      setChange(null);
      return;
    }
    const start = Date.now();
    const falling = before === 'up';
    if (articulated && (falling || life==='up')) {
      setTransition(previous=>figureTransition(previous,falling,start,boss));
    }
    setChange({ ...event, type: 'status', id: 'vida-' + start, falling, start,
      createdAt: start + (falling && !reducedMotion ? (boss ? 630 : 370) : 0) });
    if (event.sound) play(event.sound);
    const timer = setTimeout(() => setChange(null), 2550);
    return () => clearTimeout(timer);
  }, [life]);
  const fallStart = change?.falling ? change.start : null;
  const baseColor = useMemo(() => new THREE.Color(token.color || '#6e7c55').lerp(new THREE.Color('#363a35'), 0.48), [token.color]);
  const rimColor = useMemo(() => new THREE.Color(movable ? '#b69b66' : '#77786e'), [movable]);
  const deadBaseColor = useMemo(() => new THREE.Color('#626462'), []);
  const deadRimColor = useMemo(() => new THREE.Color('#8a8c88'), []);
  const impactColor = useMemo(() => new THREE.Color('#ff3f32'), []);

  // El daño y la caída pueden llegar en el mismo lote de eventos.
  const finalBlow = life === 'defeated' && change && visuals.findLast((event) =>
    event.type === 'damage' && event.healthLabel === 'caído' && Math.abs(event.createdAt - change.start) < 1200);
  const feedback = finalBlow
    ? visuals.map((event) => event === finalBlow ? { ...event, healthLabel: change.text } : event)
    : change ? [...visuals, change] : visuals;
  const strike = strikes.findLast(event=>event.start>mountedAt.current);
  const incoming = visuals.findLast(event=>event.reaction && event.reaction.issuedAt>mountedAt.current)?.reaction;
  const shield = visuals.findLast(event=>event.createdAt>mountedAt.current && shielded(event));
  const impact = visuals.findLast((event) => event.type === 'hit' || event.type === 'damage');

  useFrame((_, delta) => {
    if (!groupRef.current) return;
    const position = groupRef.current.position;
    const now = Date.now();
    const walk = walkRef.current;
    const time = performance.now();
    const pose = motion.current;
    pose.walk = pose.stride = pose.attack = 0;
    pose.collapse = articulated ? collapsePose(transition,now) : 0;
    const ready=!reducedMotion && !downed && !pose.collapse;
    pose.victory = ready && victoryAt>mountedAt.current ? celebrationPhase(victoryAt,now) : 0;
    let lift = 0;
    if (walk && time < walk.start + walk.duration) {
      const progress = (time-walk.start)/walk.duration;
      const step = Math.floor(progress * (walk.points.length - 1)) + 1;
      pose.walk = Math.min(1,progress*7,(1-progress)*7);
      pose.stride = progress*Math.PI*2*Math.max(1,Math.round(walk.duration/365));
      if (walk.lastStep !== step && board.map && step > 0) {
        walk.lastStep = step;
        stepSound(board.map, walk.points[step]);
      }
      const a = walk.points[step-1], b = walk.points[step];
      if (a && b && (a.x !== b.x || a.z !== b.z)) facing.current = Math.atan2(b.x-a.x,b.z-a.z);
      lift = walkPose(walk, time, position) * token.size * 0.115;
    } else {
      walkRef.current = null;
      position.copy(targetPosition);
    }
    aloft.current = reducedMotion ? height : THREE.MathUtils.lerp(aloft.current, height, 1 - Math.exp(-7 * delta));
    if (Math.abs(aloft.current - height) < 0.005) aloft.current = height;
    position.y += aloft.current;
    if (groundRef.current) groundRef.current.position.y = -aloft.current;
    if (tether.current) tether.current.scale.y = Math.max(0.001, aloft.current);
    if (ready && strike) {
      const t=strikePhase(strike,now);
      if (t>0) {
        pose.attack = t;
        pose.kind = strike.kind;
        const dx = strike.to.x - targetPosition.x;
        const dz = strike.to.z - targetPosition.z;
        if (dx || dz) facing.current = Math.atan2(dx, dz);
        const reach = Number(strike.kind === 'melee') * Math.sin(Math.PI * t) * token.size * 0.36 / (Math.hypot(dx, dz) || 1);
        position.x += dx * reach;
        position.z += dz * reach;
      }
    }
    if (figure.current) {
      const desired = titan ? anatomy.facing * Math.PI / 2 : facing.current;
      const diff = desired - figure.current.rotation.y;
      figure.current.rotation.y += Math.atan2(Math.sin(diff), Math.cos(diff)) * (reducedMotion ? 1 : 1 - Math.exp(-16 * delta));
    }
    const reaction=defensePose(pose,ready && incoming,ready && shield,now);
    if (reaction) {
      position.x += reaction * token.size * incoming.dx;
      position.z += reaction * token.size * incoming.dz;
    }
    const recoil=pose.recoil;
    // El daño puede resolverse varios segundos después del ataque. Un
    // balanceo corto da peso al resultado sin repetir el desplazamiento.
    const age = now - impact?.createdAt;
    const stagger = ready && impact?.type === 'damage' && !shielded(impact) && age >= 0 && age < 360
      ? Math.sin(age / 360 * Math.PI * 2) * (1 - age / 360) * (damageWeight(impact) - 0.88) : 0;
    const flash = impact && !shielded(impact) && now >= impact.createdAt && now - impact.createdAt < 235;
    const blend = reducedMotion ? 1 : 1 - Math.exp(-11 * delta);
    if (discRef.current) {
      const disc = discRef.current;
      const fall = fallStart && !reducedMotion ? fallPose(now - fallStart, boss) : null;
      const angle = falling ? 0 : fall?.angle ?? 0;
      const progress = downed ? (fall?.progress ?? 1) : 0;
      const finalSize = life === 'defeated' || life === 'dead' ? 0.77 : 0.91;
      const scale = downed || reducedMotion ? 1 - progress * (1 - finalSize)
        : THREE.MathUtils.lerp(disc.scale.x, 1, blend);
      disc.scale.setScalar(scale);
      disc.position.y = lift + recoil * 0.09 + Math.sin(angle) * token.size * 0.48 * scale - (1 - scale) * 0.11;
      disc.rotation.x = angle;
      disc.rotation.z = stagger + (recoil ? -incoming.dx * recoil * 0.52 : 0);
    }
    baseMaterialRef.current?.color.lerp(
      flash ? impactColor : downed ? deadBaseColor : baseColor,
      flash ? 1 : blend
    );
    rimMaterialRef.current?.color.lerp(flash ? impactColor : downed ? deadRimColor : rimColor, flash ? 1 : blend);
    if (grayOverlayMaterialRef.current) {
      // Apuntando con un arma (Fase 5, añadido): lo que no alcanzas se apaga
      // un poco para que resalte lo que sí puedes atacar
      const outOfReach = rangeState === 'fuera' || rangeState === 'sin-vision';
      grayOverlayMaterialRef.current.opacity = THREE.MathUtils.lerp(
        grayOverlayMaterialRef.current.opacity,
        downed ? 0.8 : outOfReach ? 0.5 : 0,
        blend
      );
    }
  }, -1);

  return (
    <group
      ref={groupRef}
      position={[token.position.x, groundY + 0.12 + aloft.current, token.position.z]}
      onPointerDown={(event) => {
        event.stopPropagation();
        onSelect(token.id);
      }}
    >
      {selected && <SelectionIndicator size={token.size} />}
      <RangeIndicator size={token.size} state={rangeState} reducedMotion={reducedMotion} />
      {active && !downed && <TurnIndicator size={token.size} reducedMotion={reducedMotion} />}
      {/* Contacto suave incluso con sombras de resolución reducida;
          la peana conserva el mismo centro y huella lógica de la ficha. */}
      <group ref={groundRef} position={[0, -aloft.current, 0]}>
        {/* Al probar otro tamaño solo se pinta la huella nueva. */}
        {titan && dragonPlan !== 'prueba' && <DragonFootprint anatomy={anatomy} size={board.gridSize} selected={dragonPart} plan={!standing} />}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.113, 0]} raycast={() => null}>
          <planeGeometry args={[token.size * 1.24, token.size * 1.24]} />
          <meshBasicMaterial map={surfaces.shadow} transparent opacity={0.7} depthWrite={false} />
        </mesh>
        {height > 0 && <>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.1, 0]} raycast={() => null}>
            <ringGeometry args={[token.size * 0.3, token.size * 0.36, 32]} />
            <meshBasicMaterial color="#8fe3ec" transparent opacity={0.8} depthWrite={false} toneMapped={false} />
          </mesh>
          <group ref={tether} scale={[1, Math.max(0.001, aloft.current), 1]}>
            <mesh position={[0, 0.5, 0]} raycast={() => null}>
              <cylinderGeometry args={[0.018, 0.018, 1, 6]} />
              <meshBasicMaterial color="#8fe3ec" transparent opacity={0.65} depthWrite={false} toneMapped={false} />
            </mesh>
          </group>
        </>}
      </group>
      {figures && !token.imageUrl && ['objeto','trampa'].includes(token.kind) ? (
        <group position={[0,-.12,0]}>
          <Scenery token={token} size={board.gridSize} selected={selected} figures={figurePositions} />
        </group>
      ) : <group ref={discRef}>
        <mesh castShadow receiveShadow position={[0, -0.055, 0]}>
          <cylinderGeometry args={[token.size * 0.48, token.size * 0.45, 0.11, segments]} />
          <meshStandardMaterial color="#323632" roughness={0.95} bumpMap={surfaces.grain} bumpScale={0.018} />
        </mesh>
        <mesh castShadow receiveShadow position={[0, 0.02, 0]}>
          <cylinderGeometry args={[token.size * 0.46, token.size * 0.48, 0.1, segments]} />
          <meshStandardMaterial ref={baseMaterialRef} color={baseColor} roughness={0.76} metalness={0.18} bumpMap={surfaces.grain} bumpScale={0.01} />
        </mesh>
        <mesh castShadow receiveShadow position={[0, 0.092, 0]}>
          <cylinderGeometry args={[token.size * 0.447, token.size * 0.48, 0.045, segments]} />
          <meshStandardMaterial
            ref={rimMaterialRef}
            color={rimColor}
            roughness={0.4}
            metalness={0.64}
            roughnessMap={surfaces.grain}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.117, 0]} raycast={() => null}>
          <ringGeometry args={[portraitRadius, portraitRadius + token.size * 0.018, 64]} />
          <meshStandardMaterial color="#272b27" roughness={0.65} metalness={0.3} />
        </mesh>
        {standing ? (
          <group ref={figure} position={[0,.126,0]} scale={titan ? board.gridSize * anatomy.scale : token.size * (model.creature === 'primordial' ? dragonSpan / 9.12 : .359)}>
            <Miniature visual={model} anatomy={combatant?.anatomy} motion={motion} phase={phase} board reduced={reducedMotion}
              onBone={titan ? name => onSelect(token.id, zoneForBone(name)) : undefined}
              titan={titan || (model.creature === 'primordial' && dragonSpan === 9)}
              invisible={combatant?.conditions?.includes('invisible')} />
          </group>
        ) : <TokenIcon translucent={!downed && combatant?.conditions?.includes('invisible')} imageUrl={token.imageUrl} radius={portraitRadius} color={token.color} kind={token.kind} />}
        {/* Velo gris sobre el retrato: desatura también las texturas sin
            necesitar un shader adicional y desaparece al recuperar PG. */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.123, 0]} raycast={() => null}>
          <circleGeometry args={[portraitRadius, 64]} />
          <meshBasicMaterial
            ref={grayOverlayMaterialRef}
            color="#737773"
            transparent
            opacity={0}
            depthWrite={false}
          />
        </mesh>
      </group>}
      {!reducedMotion && visuals.filter((v) => (v.type === 'hit' || v.deflected) && !v.spell).map((hit) => (
        <Sparks key={hit.id} fx={{ createdAt: hit.createdAt, travel: 0, color: hit.deflected ? '#bceaff' : hit.critical ? '#ffce55' : '#ff9664' }}
          size={token.size} radius={token.size * (hit.critical ? 1.65 : 1.12)}
          duration={hit.critical ? 590 : 430} count={hit.critical ? 24 : 12} />
      ))}
      {!downed && <StatusMagic actor={combatant} size={token.size} reduced={reducedMotion} />}
      {downed && <FallenMark state={life} size={token.size} boss={boss} saves={combatant?.deathSaves}
        reduced={reducedMotion} start={fallStart} />}
      {saving && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.12, 0]} raycast={() => null}>
          <ringGeometry args={[token.size * 0.53, token.size * 0.61, 24]} />
          <meshBasicMaterial color="#e8dfc9" transparent opacity={0.55} depthWrite={false} toneMapped={false} />
        </mesh>
      )}
      {height > 0 && <LabelSprite text={`↑ ${token.altitude * 5} pies`} position={[0, 0.3, -token.size * 0.75]}
        scale={[2.2, 0.55, 1]} fontSize={46} color="#a8f0f6" />}
      <TokenLabel token={token} selected={selected} active={active} />
      <TokenFeedback raised={Boolean(standing)} visuals={feedback} combatant={combatant} size={token.size} reduced={reducedMotion} />
    </group>
  );
}
