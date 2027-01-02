import { Piece } from './Scenery.jsx';
import { ambience, fluidLights } from '../domain/ambience.js';
import { useBoardReducedMotion } from '../hooks/useBoardReducedMotion.js';
import { useRef, Suspense, useEffect, useLayoutEffect, useMemo } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import { disabledCellsToSet, cellKey } from '../domain/cells.js';
import { FLUID_TYPE_KEYS } from '../domain/fluids.js';
import { ArtRockMaterial, BoardMaterials, FloorMaterial, ImageFloorMaterial, RockMaterial, useBoardUniforms } from './BoardMaterials.jsx';
import {
  buildElevationGeometry,
  buildObstacleGeometry,
  buildWallGeometry,
  isDenseBoard,
  normalizeTerrainStyle,
  wallEdgeKey,
} from '../lib/structureGeometry.js';
import { buildTerrainSurface } from '../lib/terrainGeometry.js';
import { ravineProfile } from '../lib/ravine.js';
import { fluidFragmentShader, fluidVertexShader } from '../lib/fluidShader.js';
import { cellGroundY } from '../domain/elevation.js';
import DungeonDepth from './DungeonDepth.jsx';
import TorchGlow from './TorchGlow.jsx';

// Construye la geometría del suelo de una sala: un cuadrado por casilla
// activa (las desactivadas se omiten, quedando como vacío/oscuro). Las UV de
// cada casilla apuntan a su porción de la textura de la sala, para que una
// imagen rectangular se "recorte" a la forma de la sala.
function useRoomGeometry(room, gridSize, stone = false) {
  const geometry = useMemo(
    () => buildTerrainSurface(room, gridSize, stone),
    [room.col, room.row, room.width, room.height, room.tint ? null : room.disabledCells,
      room.tint ? null : room.elevationCells, room.tint ? null : room.nightCells, room.tint, gridSize, stone]
  );
  useEffect(() => () => geometry.dispose(), [geometry]);
  return geometry;
}

// Las salas sin revelar solo llegan al DM: se pintan atenuadas para que
// sepa qué parte del mapa no están viendo los jugadores
function dimmedProps(room) {
  return room.revealed === false ? { transparent: true, opacity: 0.4 } : {};
}

function boardDoorEdges(doors = []) {
  const edges = new Set();
  for (const door of doors) {
    if (door.kind !== 'puerta' || !door.edge || (!door.dirX && !door.dirY)) continue;
    edges.add(
      door.dirX
        ? `v:${door.col + (door.dirX > 0 ? 1 : 0)},${door.row}`
        : `h:${door.col},${door.row + (door.dirY > 0 ? 1 : 0)}`
    );
  }
  return edges;
}

function useRoomArt(room) {
  const texture = useLoader(THREE.TextureLoader, room.backgroundUrl);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function RoomImageFloor({ room, gridSize }) {
  const texture = useRoomArt(room);
  const geometry = useRoomGeometry(room, gridSize);

  return (
    <mesh geometry={geometry} receiveShadow raycast={() => null}>
      {/* La misma textura emite una parte de sí: la ilustración mantiene un
          detalle mínimo de noche sin convertirse en un plano sin luz. */}
      <ImageFloorMaterial texture={texture} {...dimmedProps(room)} />
    </mesh>
  );
}

function RoomPlainFloor({ room, gridSize }) {
  const geometry = useRoomGeometry(room, gridSize, true);
  return (
    <mesh geometry={geometry} receiveShadow raycast={() => null}>
      <FloorMaterial material={room.floorMaterial} vertexColors {...dimmedProps(room)} />
    </mesh>
  );
}

// Una malla por familia y sala, con materiales/texturas compartidos. El
// detalle de cada piedra no añade draw calls ni captura clics del tablero. El
// tono de cada pieza viaja en el color de vértice, así que el material es blanco.
function StructureMesh({ geometry, room, gridSize }) {
  useEffect(() => () => geometry.dispose(), [geometry]);
  if (!geometry.getAttribute('position')?.count) return null;
  const mesh = { geometry, castShadow: room.revealed !== false, receiveShadow: true, raycast: () => null };
  const plain = <mesh {...mesh}><RockMaterial vertexColors {...dimmedProps(room)} /></mesh>;
  if (!room.backgroundUrl) return plain;
  return <Suspense fallback={plain}><ArtStructureMesh mesh={mesh} room={room} gridSize={gridSize} /></Suspense>;
}

function ArtStructureMesh({ mesh, room, gridSize }) {
  const texture = useRoomArt(room);
  return (
    <mesh {...mesh}>
      <ArtRockMaterial texture={texture} room={room} gridSize={gridSize} vertexColors {...dimmedProps(room)} />
    </mesh>
  );
}

// Rocas (estilo natural) o columnas (construido) sobre cada casilla de
// obstáculo. Bloquean paso y visión en el servidor; aquí solo se pintan.
function RoomObstacles({ room, gridSize, look }) {
  const geometry = useMemo(() => buildObstacleGeometry(room, gridSize, look),
    [room.col, room.row, room.width, room.height, room.obstacleCells, room.paintedCells, room.disabledCells, room.elevationCells, gridSize, look]);
  return <StructureMesh geometry={geometry} room={room} gridSize={gridSize} />;
}

// Paredes por arista de la sala: sillería o piedra seca según el estilo del
// mapa, con el color de piedra que elige el DM (wallColor).
function RoomWalls({ room, gridSize, doorEdges, look }) {
  const geometry = useMemo(() => buildWallGeometry(room, gridSize, doorEdges, look),
    [room.col, room.row, room.wallEdges, room.elevationCells, gridSize, doorEdges, look]);
  return <StructureMesh geometry={geometry} room={room} gridSize={gridSize} />;
}

// El suelo ya sigue la altura: aquí se cierran los desniveles expuestos con un
// muro de contención o un risco. Las casillas contiguas forman una plataforma
// sin costuras ni caras interiores.
function RoomElevation({ room, gridSize, look }) {
  const geometry = useMemo(() => buildElevationGeometry(room, gridSize, look),
    [room.col, room.row, room.width, room.height, room.disabledCells, room.elevationCells, gridSize, look]);
  return <StructureMesh geometry={geometry} room={room} gridSize={gridSize} />;
}

// Los fluidos comparten un único shader barato. Cada tipo presente construye
// una sola geometría fusionada para todo el tablero: cuatro vértices por
// casilla, pero solo un draw-call por tipo y sin texturas, luces ni ruido.
const FLUID_LAYER_Y = 0.045;
const FLUID_CONFIG = {
  agua: { kind: 0, colorA: '#0c3038', colorB: '#4f7d7a', opacity: 0.86 },
  lava: { kind: 1, colorA: '#5e0e08', colorB: '#ff7a18', opacity: 0.94 },
  niebla: { kind: 2, colorA: '#315b32', colorB: '#a4cf68', opacity: 0.3 },
  veneno: { kind: 3, colorA: '#26351d', colorB: '#71823b', opacity: 0.64 },
  arcana: { kind: 4, colorA: '#155da0', colorB: '#d5f8ff', opacity: 0.68 },
};

function buildFluidGeometries(rooms, gridSize) {
  const buffers = new Map();
  for (const type of FLUID_TYPE_KEYS) {
    buffers.set(type, { positions: [], uvs: [], opacities: [], indices: [], vertex: 0, seen: new Set() });
  }

  for (const room of rooms) {
    const disabled = disabledCellsToSet(room.disabledCells);
    const opacity = room.revealed === false ? 0.4 : room.backgroundUrl ? 0.84 : 1;
    for (const [c, r, type] of room.fluidCells ?? []) {
      if (!FLUID_TYPE_KEYS.has(type) || c < 0 || r < 0 || c >= room.width || r >= room.height) continue;
      if (disabled.has(cellKey(c, r))) continue;
      const buffer = buffers.get(type);
      const worldCellKey = cellKey(room.col + c, room.row + r);
      if (buffer.seen.has(worldCellKey)) continue;
      buffer.seen.add(worldCellKey);

      const x0 = (room.col + c) * gridSize;
      const x1 = (room.col + c + 1) * gridSize;
      const z0 = (room.row + r) * gridSize;
      const z1 = (room.row + r + 1) * gridSize;
      buffer.positions.push(
        x0, FLUID_LAYER_Y, z0,
        x1, FLUID_LAYER_Y, z0,
        x1, FLUID_LAYER_Y, z1,
        x0, FLUID_LAYER_Y, z1
      );
      // Coordenadas en unidades de casilla: el patrón cruza sus bordes sin
      // costuras y conserva la misma escala aunque cambie gridSize.
      buffer.uvs.push(
        room.col + c, room.row + r,
        room.col + c + 1, room.row + r,
        room.col + c + 1, room.row + r + 1,
        room.col + c, room.row + r + 1
      );
      buffer.opacities.push(opacity, opacity, opacity, opacity);
      buffer.indices.push(
        buffer.vertex,
        buffer.vertex + 2,
        buffer.vertex + 1,
        buffer.vertex,
        buffer.vertex + 3,
        buffer.vertex + 2
      );
      buffer.vertex += 4;
    }
  }

  const geometries = [];
  for (const [type, buffer] of buffers) {
    if (!buffer.vertex) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(buffer.positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(buffer.uvs, 2));
    geometry.setAttribute('aOpacity', new THREE.Float32BufferAttribute(buffer.opacities, 1));
    geometry.setIndex(buffer.indices);
    geometry.computeBoundingSphere();
    geometries.push({ type, geometry });
  }
  return geometries;
}

function FluidMesh({ type, geometry }) {
  const board = useBoardUniforms();
  const reduced = useBoardReducedMotion();
  const material = useMemo(() => {
    const config = FLUID_CONFIG[type];
    return new THREE.ShaderMaterial({
      uniforms: {
        ...board,
        uTime: { value: 0 },
        uKind: { value: config.kind },
        uOpacity: { value: config.opacity },
        uColorA: { value: new THREE.Color(config.colorA) },
        uColorB: { value: new THREE.Color(config.colorB) },
      },
      vertexShader: fluidVertexShader,
      fragmentShader: fluidFragmentShader,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
  }, [type, board]);

  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ clock }) => {
    material.uniforms.uTime.value = reduced ? 0 : clock.elapsedTime;
  });

  return <mesh geometry={geometry} material={material} raycast={() => null} renderOrder={1} />;
}

function BoardFluids({ rooms, gridSize }) {
  const geometries = useMemo(() => buildFluidGeometries(rooms, gridSize), [rooms, gridSize]);
  useEffect(
    () => () => {
      for (const { geometry } of geometries) geometry.dispose();
    },
    [geometries]
  );
  if (!geometries.length) return null;
  return geometries.map(({ type, geometry }) => (
    <FluidMesh key={type} type={type} geometry={geometry} />
  ));
}

// Luces del tablero: antorchas automáticas en las paredes (una cada
// `wallLightEvery` casillas, determinista por posición) más las fuentes
// manuales del DM (braseros/velas en lightCells). Cada luz es una brasa
// emisiva; solo las primeras llevan una pointLight REAL, porque el coste de
// render de three.js crece con cada luz — el resto queda como brasa
// decorativa. La niebla por niveles de luz llegará en la fase 12.
const MAX_REAL_LIGHTS = 16;

function collectBoardLights(map, elevation) {
  const lights = [];
  const every = map.wallLightEvery ?? 0;
  const doorEdges = boardDoorEdges(map.doors);
  for (const room of map.rooms ?? []) {
    if (every > 0) {
      for (const [c, r, side] of room.wallEdges ?? []) {
        if (doorEdges.has(wallEdgeKey(room, c, r, side))) continue;
        const x = room.col + c;
        const y = room.row + r;
        // Determinista y ~1 por cada `every` casillas a lo largo de un muro
        // recto: sobre una pared horizontal varía x, sobre una vertical varía y
        if ((x + y) % every !== 0) continue;
        const horizontal = side === 'n' || side === 's';
        // En el punto medio de la arista, un pelín hacia dentro de la casilla
        const inset = 0.16;
        const px = horizontal ? x + 0.5 : side === 'o' ? x + inset : x + 1 - inset;
        const pz = horizontal ? (side === 'n' ? y + inset : y + 1 - inset) : y + 0.5;
        lights.push({ x: px * map.gridSize, y: cellGroundY(elevation, x, y) + 0.62, z: pz * map.gridSize, dim: room.revealed === false });
      }
    }
    for (const [c, r] of room.lightCells ?? []) {
      lights.push({
        x: (room.col + c + 0.5) * map.gridSize,
        y: cellGroundY(elevation, room.col + c, room.row + r) + 0.3,
        z: (room.row + r + 0.5) * map.gridSize,
        dim: room.revealed === false,
      });
    }
  }
  return lights;
}

function FlameLight({ size, seed, type }) {
  const ref = useRef(null);
  const reduced = useBoardReducedMotion();
  useFrame(({ clock }) => {
    const t = clock.elapsedTime + seed;
    ref.current.intensity = reduced ? 2.8 : 2.8 + 0.26 * Math.sin(t * 7) + 0.14 * Math.sin(t * 13);
  });
  const color = type === 'lava' ? '#ff501c' : type === 'arcana' ? '#68cbff' : '#ffb668';
  return <pointLight ref={ref} color={color} intensity={2.8} distance={size * 4.5} decay={1.7} />;
}

// Anclar los adornos a estructuras existentes, sin ocupar casillas libres.
function Details({ map, elevation, doorEdges }) {
  const anchors = useMemo(() => {
    const theme = ambience(map);
    const items = [];
    for (const room of map.rooms ?? []) {
      if (room.revealed === false) continue;
      const disabled = disabledCellsToSet(room.disabledCells);
      const forest = theme === 'bosque';
      if (!forest && theme !== 'castillo') continue;
      const candidates = forest ? room.obstacleCells : room.wallEdges;
      for (const [c,r,side] of candidates ?? []) {
        if (disabled.has(cellKey(c,r))) continue;
        const col = room.col + c, row = room.row + r;
        if (!forest && doorEdges.has(wallEdgeKey(room,c,r,side))) continue;
        if (items.some(p => Math.hypot(p.col-col,p.row-row) < 3)) continue;
        const dx = side === 'e' ? .34 : side === 'o' ? -.34 : 0;
        const dz = side === 's' ? .34 : side === 'n' ? -.34 : 0;
        items.push({
          col, row, model: forest ? 'raices' : items.length % 2 ? 'ventana' : 'estandarte',
          position: [(col+.5+dx)*map.gridSize,cellGroundY(elevation,col,row),(row+.5+dz)*map.gridSize],
          angle: forest ? col+row : Math.atan2(-dx,-dz),
        });
        if (items.length >= 12) return items;
      }
    }
    return items;
  }, [map,elevation,doorEdges]);
  return anchors.map(({ col,row,position,angle,model }) => (
    <group key={col+','+row} position={position} rotation={[0,angle,0]} scale={[map.gridSize,1,map.gridSize]}>
      <Piece model={model} empty />
    </group>
  ));
}

function BoardLights({ map, elevation }) {
  const lights = useMemo(() => collectBoardLights(map, elevation), [map, elevation]);
  const pools = useMemo(() => fluidLights(map, elevation), [map, elevation]);
  const theme = ambience(map);
  const limit = MAX_REAL_LIGHTS - pools.length;
  if (!lights.length && !pools.length) return null;
  return (
    <group>
      {pools.map(({ x, y, z, type }) => (
        <group key={type + x + ',' + z} position={[x,y,z]}>
          <FlameLight size={map.gridSize} type={type} seed={x+z} />
        </group>
      ))}
      <TorchGlow lights={lights} size={map.gridSize} />
      {lights.map((light, index) => (
        <group key={`${light.x},${light.z}`} position={[light.x, light.y, light.z]}>
          {/* Cazoleta de hierro: ancla la brasa al escenario. Las fuentes
              decorativas lejanas conservan una sola malla. */}
          {index < limit && (
            <mesh position={[0, -0.095, 0]} raycast={() => null}>
              <cylinderGeometry args={[map.gridSize * 0.1, map.gridSize * 0.06, 0.1, 10]} />
              <meshStandardMaterial color="#39352e" metalness={0.62} roughness={0.65} />
            </mesh>
          )}
          {/* La llama encendida la dibuja TorchGlow; aquí solo la brasa que ve el
              DM en las salas sin revelar. */}
          {theme === 'cripta' && index < limit && (
            <mesh position={[0,-.18,0]} raycast={() => null}>
              <cylinderGeometry args={[.054,.067,.25,9]} />
              <meshStandardMaterial color="#fae2ad" />
            </mesh>
          )}
          {light.dim && (
            <mesh scale={[0.75, 1.45, 0.75]} raycast={() => null}>
              <sphereGeometry args={[map.gridSize * 0.08, 8, 8]} />
              <meshStandardMaterial color="#ffcf6e" emissive="#ff8c1a" emissiveIntensity={0.6} />
            </mesh>
          )}
          {index < limit && !light.dim && (
            <FlameLight size={map.gridSize} seed={light.x + light.z * 7} />
          )}
        </group>
      ))}
    </group>
  );
}

// Suelo del tablero compuesto: cada sala visible se pinta por separado, con
// su imagen (subida o generada en el editor) o con piedra lisa si no tiene.
// El suelo de piedra permite jugar aunque la ilustración tarde en llegar.
// Cada Suspense cuenta solo mientras su textura está pendiente.
function PendingFloor({ pending, room, gridSize }) {
  useLayoutEffect(() => {
    pending.current++;
    return () => { pending.current--; };
  }, [pending]);
  return <RoomPlainFloor room={room} gridSize={gridSize} />;
}

export default function MapFloor({ map, pending, elevation, focus }) {
  // El socket también renueva las listas de casillas al mover un PJ. Mantener
  // las mallas del paisaje hasta que cambien las capas que las definen.
  const shape = useMemo(() => map.landscape === 'desfiladero' && JSON.stringify(map.rooms?.map(room => [
    room.width, room.height, room.revealed, room.disabledCells, room.elevationCells, room.nightCells,
    room.obstacleCells, room.paintedCells,
  ])), [map.rooms, map.landscape]);
  const ravine = useMemo(() => ravineProfile(map), [shape, map.gridSize, map.terrainStyle]);
  // Compatibilidad con mapas sin salas (datos de prueba): un solo rectángulo
  const rooms = useMemo(() => map.rooms?.length
    ? (ravine ? [{ ...map.rooms[0], tint: ravine.tint }] : map.rooms)
    : [
        {
          id: 'board',
          col: 0,
          row: 0,
          width: Math.ceil(map.width / map.gridSize),
          height: Math.ceil(map.height / map.gridSize),
          backgroundUrl: map.backgroundUrl || null,
          disabledCells: map.disabledCells ?? [],
        },
      ], [map, ravine]);
  const doorEdges = useMemo(() => boardDoorEdges(map.doors), [map.doors]);
  // Estilo y color de la piedra, y si el tablero es tan grande que conviene
  // aligerar los muros. Un objeto estable: cambiarlo reconstruye las mallas.
  const dense = isDenseBoard(rooms);
  const look = useMemo(
    () => ({ style: normalizeTerrainStyle(map.terrainStyle), color: map.wallColor, dense }),
    [map.terrainStyle, map.wallColor, dense]
  );

  return (
    <BoardMaterials map={map} rooms={rooms} focus={focus}>
      <DungeonDepth map={map} ravine={ravine} />
      {rooms.map((room) => (
        <group key={room.id}>
          {room.backgroundUrl ? (
            <Suspense fallback={<PendingFloor pending={pending} room={room} gridSize={map.gridSize} />}>
              <RoomImageFloor room={room} gridSize={map.gridSize} />
            </Suspense>
          ) : (
            <RoomPlainFloor room={room} gridSize={map.gridSize} />
          )}
          <RoomObstacles room={room} gridSize={map.gridSize} look={look} />
          <RoomWalls room={room} gridSize={map.gridSize} doorEdges={doorEdges} look={look} />
          <RoomElevation room={room} gridSize={map.gridSize} look={look} />
        </group>
      ))}
      <BoardFluids rooms={rooms} gridSize={map.gridSize} />
      <Details map={map} elevation={elevation} doorEdges={doorEdges} />
      <BoardLights map={map} elevation={elevation} />
    </BoardMaterials>
  );
}
