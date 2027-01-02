import { Remains } from './Scenery.jsx';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useBoardReducedMotion } from '../hooks/useBoardReducedMotion.js';
import { GameLoading } from '../../main-menu/GameArt.jsx';
import * as THREE from 'three';
import { spellPoint } from '../domain/spellFx.js';
import { tokenGroundY } from '../domain/elevation.js';
import { attackReaction } from '../domain/tokenMotion.js';
import { canMoveToken } from '../domain/permissions.js';
import { sceneLighting } from '../domain/weather.js';
import AimOverlay, { Obstruction } from './AimOverlay.jsx';
import DifficultTerrain, { PaintedObstacles } from './DifficultTerrain.jsx';
import MapDoor from './MapDoor.jsx';
import MapFloor from './MapFloor.jsx';
import MapGrid from './MapGrid.jsx';
import MapToken from './MapToken.jsx';
import MeasureOverlay from './MeasureOverlay.jsx';
import MovementOutline from './MovementOutline.jsx';
import MovementRange, { PathMarkers, ThreatMarkers } from './MovementRange.jsx';
import PingMarker from './PingMarker.jsx';
import Projectiles from './Projectiles.jsx';
import AimLine from './AimLine.jsx';
import SpellFx from './SpellFx.jsx';
import TacticalCamera from './TacticalCamera.jsx';
import WeatherLayer from './WeatherLayer.jsx';
import SceneLighting from './SceneLighting.jsx';
import RevealEffects from './RevealEffects.jsx';

const HAZARD_COLORS = {
  fuego: '#ff6a2a',
  telarana: '#d8d4c8',
  nube: '#8eb064',
  arcana: '#9a74ff',
};

// Doble clic en el suelo = ping para toda la mesa
function DoubleClickPing({ onPing }) {
  const { camera, gl } = useThree();

  useEffect(() => {
    if (!onPing) return undefined;
    function handleDoubleClick(event) {
      const rect = gl.domElement.getBoundingClientRect();
      const pointer = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(pointer, camera);
      const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const point = new THREE.Vector3();
      if (!raycaster.ray.intersectPlane(ground, point)) return;
      onPing({ x: point.x, z: point.z });
    }
    gl.domElement.addEventListener('dblclick', handleDoubleClick);
    return () => gl.domElement.removeEventListener('dblclick', handleDoubleClick);
  }, [camera, gl.domElement, onPing]);

  return null;
}

function PointerMissedMovement({ register, measureMode, onGroundClick, onMeasurePoint }) {
  const { camera, gl } = useThree();

  useEffect(() => {
    register((event) => {
      const rect = gl.domElement.getBoundingClientRect();
      const pointer = new THREE.Vector2(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(pointer, camera);
      const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const point = new THREE.Vector3();
      if (!raycaster.ray.intersectPlane(ground, point)) return;

      if (measureMode) {
        onMeasurePoint({ x: point.x, z: point.z });
      } else {
        // La decisión (vista previa de movimiento, deselección…) vive arriba
        onGroundClick({ x: point.x, y: 0, z: point.z });
      }
    });
    return () => register(null);
  }, [camera, gl.domElement, measureMode, onMeasurePoint, onGroundClick, register]);

  return null;
}

function FirstFrame({ pending, onReady }) {
  useFrame(() => {
    if (pending.current === 0) onReady(true);
  });
  return null;
}

export default function TacticalMapCanvas({
  map,
  board,
  campaignName,
  user,
  role,
  selectedTokenId,
  figures,
  dragonSpan, dragonPlan, dragonPart,
  showGrid,
  savingTokenId,
  cameraCommand, cinema,
  onViewChange,
  onSelectToken,
  onGroundClick,
  onOpenDoor,
  onPing,
  pings = [],
  measureMode = false,
  measurePoints = [],
  onMeasurePoint,
  reachableCells = [],
  // Apuntado con un arma: contorno de su alcance (normal y distancia larga) y
  // veredicto por objetivo (llega / distancia larga / fuera).
  aimRangeCells = null,
  aimTargetStates = null,
  // Línea recta hasta el objetivo apuntado: { from, to, state } en casillas
  aimLine = null,
  terrainCells = [],
  blockedCells = [],
  pathCells = [],
  pathTooFar = false,
  threats = [],
  visionCells = [],
  // Miras de conjuro (la propia y las de la mesa) y destellos de los ya
  // lanzados, todo en coordenadas del tablero
  aims = [],
  spellFx = [],
  activeTokenId = null,
  presentedBossIds = [],
  motionEpoch, victoryAt,
  combatVisuals = [],
  combatants = [],
}) {
  const missedHandlerRef = useRef(null);
  const activeWalk = useRef(null);
  const pending = useRef(0);
  const reduced = useBoardReducedMotion();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (ready) return;
    // Una textura lenta no debe ocultar el tablero ni retrasar la partida.
    const timer = setTimeout(() => setReady(true), 3000);
    return () => clearTimeout(timer);
  }, [ready]);
  // Relieve del tablero: todo lo que se apoya en el suelo (fichas, contorno de
  // alcance, camino, terreno) sube con la cornisa en la que cae. Es el mismo
  // mapa de niveles que usa el pathfinding para cobrar la subida.
  const { elevation } = board;
  const visible = map.tokens.filter((token) => token.visible);
  const figurePositions = visible.filter(t => !['objeto','trampa'].includes(t.kind)).map(t => ({
    ...t.position, id: t.id, y: tokenGroundY(elevation, t.position, map.gridSize) + .45 + (t.altitude ?? 0) * map.gridSize,
  }));
  const findToken = (ref) => visible.find((candidate) =>
    ref.characterId != null ? candidate.characterId === ref.characterId : candidate.serverId === ref.mapTokenId
  );

  // Las antorchas suman luz cálida sobre una base siempre legible.
  const hasLights =
    (map.rooms ?? []).some((room) => room.lightCells?.length) ||
    ((map.wallLightEvery ?? 0) > 0 && (map.rooms ?? []).some((room) => room.wallEdges?.length));
  const lighting = sceneLighting(map, hasLights);

  const scene = (
    <Canvas
      className="h-full w-full"
      dpr={[1, 1.5]}
      frameloop="always"
      shadows="percentage"
      gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.1 }}
      onPointerMissed={(event) => missedHandlerRef.current?.(event)}
    >
      <color attach="background" args={[lighting.background]} />
      <SceneLighting map={map} lighting={lighting} />
      <WeatherLayer map={map} />
      <TacticalCamera map={map} intensity={reduced ? 0 : cinema} activeWalk={activeWalk}
        activeId={activeTokenId} visuals={combatVisuals} spell={spellFx.at(-1)} command={cameraCommand} onViewChange={onViewChange} />
      <PointerMissedMovement
        measureMode={measureMode}
        onGroundClick={onGroundClick}
        onMeasurePoint={onMeasurePoint}
        register={(handler) => {
          missedHandlerRef.current = handler;
        }}
      />
      <MapFloor map={map} pending={pending} elevation={elevation}
        focus={figurePositions.find(t => t.id === (selectedTokenId ?? activeTokenId))} />
      {!ready && <FirstFrame pending={pending} onReady={setReady} />}
      <Remains map={map} elevation={elevation} figures={figurePositions} />
      <MapGrid map={map} visible={showGrid} elevation={elevation}
        planning={measureMode || reachableCells.length > 0 || pathCells.length > 0 ||
          aimRangeCells?.normal?.length > 0 || aimRangeCells?.long?.length > 0 || aims.length > 0} />
      {/* Fase 3 (añadido): barrido al revelar una sala y brillo de trampa descubierta */}
      <RevealEffects map={map} />
      {/* Trama para el terreno, anillos para la visión y triángulos para los peligros. */}
      <DifficultTerrain cells={terrainCells} gridSize={map.gridSize} elevation={elevation} />
      <PaintedObstacles cells={blockedCells} gridSize={map.gridSize} elevation={elevation} />
      <MovementRange shape="vision" cells={visionCells} gridSize={map.gridSize} color="#6cb7d9" opacity={0.24} y={0.018} elevation={elevation} />
      <MovementOutline cells={reachableCells} gridSize={map.gridSize} elevation={elevation} />
      {/* Naranja para el alcance del arma, frente al verde del movimiento: son
          dos preguntas distintas ("hasta dónde ando" / "hasta dónde disparo") y
          a menudo se ven a la vez. La distancia larga va detrás, apagada y sin
          latido, porque dispara con desventaja. */}
      <MovementOutline
        cells={aimRangeCells?.long ?? []}
        gridSize={map.gridSize}
        color="#a8532c"
        opacity={0.42}
        y={0.019}
        elevation={elevation}
        pulse={false}
      />
      <MovementOutline
        cells={aimRangeCells?.normal ?? []}
        gridSize={map.gridSize}
        color="#ff8a3d"
        opacity={0.8}
        y={0.022}
        elevation={elevation}
      />
      {pathCells.length > 0 && (
        <PathMarkers cells={pathCells} gridSize={map.gridSize} tooFar={pathTooFar} elevation={elevation} />
      )}
      {threats.length > 0 && <ThreatMarkers threats={threats} size={map.gridSize} elevation={elevation} />}
      {(map.hazardZones ?? []).map((zone, index) => (
        <MovementRange
          key={zone.id}
          shape="peligro"
          cells={zone.cells}
          gridSize={map.gridSize}
          color={HAZARD_COLORS[zone.visualType] ?? HAZARD_COLORS.arcana}
          opacity={0.28}
          y={0.027 + index * 0.0001}
          elevation={elevation}
          animated
        />
      ))}
      {aims.map((aim) => (
        <AimOverlay key={aim.id} aim={aim} gridSize={map.gridSize} elevation={elevation} />
      ))}
      {spellFx.map((fx) => (
        <SpellFx key={fx.id} fx={fx} gridSize={map.gridSize} elevation={elevation} />
      ))}
      {(map.doors ?? []).map((door, index) => (
        <MapDoor ground={tokenGroundY(elevation, { x: (door.col + 0.5) * map.gridSize, z: (door.row + 0.5) * map.gridSize }, map.gridSize)} key={`${door.id}-${index}`} door={door} gridSize={map.gridSize} onOpen={onOpenDoor} />
      ))}
      {aimLine?.block && <Obstruction cell={aimLine.block} size={map.gridSize} />}
      {aimLine && (
        <AimLine from={aimLine.from} to={aimLine.block ?? aimLine.to} y={0.17} state={aimLine.state} gridSize={map.gridSize} />
      )}
      {/* Los disparos vuelan por encima de las fichas, entre las dos puntas que
          manda el servidor: los ve toda la mesa, no solo quien tira. */}
      <Projectiles visuals={combatVisuals} tokens={visible} gridSize={map.gridSize} elevation={elevation} />
      <DoubleClickPing onPing={onPing} />
      {measureMode && <MeasureOverlay points={measurePoints} gridSize={map.gridSize} />}
      {pings
        .filter((ping) => ping.floorId === map.floorId)
        .map((ping) => (
          <PingMarker key={ping.id} ping={ping} gridSize={map.gridSize} origin={map.origin} />
        ))}
      {visible
        .map((token) => {
          // El mismo emparejamiento alimenta los efectos de combate y el
          // estado de muerte; así un PJ y un marcador nunca divergen.
          const matchesToken = (entry) => token.characterId
            ? entry.characterId === token.characterId
            : entry.mapTokenId === token.serverId;
          // Cada gesto sigue al lanzamiento original, sin repetirlo al llegar el daño.
          const ownStrikes = combatVisuals
            .filter((entry) => !entry.spell && (entry.type === 'hit' || entry.type === 'miss') && entry.from && matchesToken(entry.from))
            .map((entry) => {
              const target = findToken(entry);
              return target ? { start: entry.createdAt, to: target.position, critical: entry.critical, kind: entry.projectileKind ? 'ranged' : 'melee' } : null;
            })
            .filter(Boolean);
          const cast = token.characterId && spellFx.findLast((fx) => fx.casterId === token.characterId);
          if (cast && cast.createdAt >= (ownStrikes.at(-1)?.start ?? 0)) {
            ownStrikes.push({ start: cast.createdAt, to: spellPoint(cast.aim, map.gridSize, elevation), kind: 'cast' });
          }
          const visuals = combatVisuals.filter(matchesToken).map((entry) => {
            if (reduced || !entry.from || !['hit', 'miss'].includes(entry.type)) return entry;
            const source = findToken(entry.from);
            if (!source) return entry;
            const reaction = attackReaction(entry, source.position, token.position, map.gridSize);
            return reaction ? { ...entry, reaction, createdAt: reaction.start } : entry;
          });
          const combatant = combatants.find(matchesToken);
          return (
            <MapToken figurePositions={figurePositions}
              figures={figures}
              dragonSpan={dragonSpan} dragonPlan={dragonPlan} dragonPart={dragonPart}
              key={`${motionEpoch}/${map.floorId}/${map.origin?.x}/${map.origin?.y}/${token.id}`}
              board={board}
              token={token}
              groundY={tokenGroundY(elevation, token.position, map.gridSize)}
              rangeState={aimTargetStates?.get(token.id) ?? null}
              selected={token.id === selectedTokenId}
              active={token.id === activeTokenId}
              activeWalk={token.id === activeTokenId ? activeWalk : null}
              combatant={combatant}
              boss={token.kind === 'enemigo' && (token.presentedBoss || presentedBossIds.includes(token.serverId))}
              visuals={visuals}
              strikes={ownStrikes}
              victoryAt={token.type==='player' ? victoryAt : null}
              movable={canMoveToken({ token, user, role })}
              saving={token.id === savingTokenId}
              onSelect={onSelectToken}
            />
          );
        })}
    </Canvas>
  );
  return (
    <>
      {scene}
      <AnimatePresence>
        {!ready && (
          <motion.div className="absolute inset-0 z-30" exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.22 }}>
            <GameLoading name={campaignName}>Preparando el tablero</GameLoading>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
