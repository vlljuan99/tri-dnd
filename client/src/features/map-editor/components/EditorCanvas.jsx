import { useEffect, useMemo, useRef, useState } from 'react';
import {
  canonicalWallEdge,
  collectWallKeys,
  nearestWallSide,
  roomWallEdgeKey,
  samplePointerSegment,
} from '../lib/wallBrush.js';
import { FLUID_TYPES } from '../../tactical-map/domain/fluids.js';

// Lienzo 2D del editor: plano cenital de una planta con sus salas y puertas.
// Coordenadas en casillas del lienzo de la planta (pueden ser negativas);
// aquí se convierten a píxeles restando el origen visible (bounds).
const BASE_CELL = 28;
const PADDING_CELLS = 3;

function floorBounds(rooms) {
  if (!rooms.length) {
    return { minX: -PADDING_CELLS, minY: -PADDING_CELLS, maxX: 16 + PADDING_CELLS, maxY: 10 + PADDING_CELLS };
  }
  const minX = Math.min(...rooms.map((r) => r.x)) - PADDING_CELLS;
  const minY = Math.min(...rooms.map((r) => r.y)) - PADDING_CELLS;
  const maxX = Math.max(...rooms.map((r) => r.x + r.width)) + PADDING_CELLS;
  const maxY = Math.max(...rooms.map((r) => r.y + r.height)) + PADDING_CELLS;
  return { minX, minY, maxX, maxY };
}

function DoorMarker({ door, x, y, cell, toPx, selected, onSelect }) {
  const cx = toPx.x(x) + cell / 2;
  const cy = toPx.y(y) + cell / 2;
  const isDm = door.control === 'dm';
  const stroke = selected ? '#e8c368' : isDm ? '#b33939' : '#c9a86a';
  const fill = door.isOpen ? 'transparent' : stroke;

  return (
    <g
      onClick={(e) => {
        e.stopPropagation();
        onSelect({ type: 'door', id: door.id });
      }}
      className="cursor-pointer"
    >
      {door.kind === 'portal' ? (
        <circle cx={cx} cy={cy} r={cell * 0.3} fill={fill} stroke={stroke} strokeWidth={2} opacity={0.9} />
      ) : door.kind === 'escalera' ? (
        <g stroke={stroke} strokeWidth={2} opacity={0.9}>
          <rect x={cx - cell * 0.3} y={cy - cell * 0.3} width={cell * 0.6} height={cell * 0.6} fill="transparent" />
          <line x1={cx - cell * 0.3} y1={cy - cell * 0.1} x2={cx + cell * 0.3} y2={cy - cell * 0.1} />
          <line x1={cx - cell * 0.3} y1={cy + cell * 0.1} x2={cx + cell * 0.3} y2={cy + cell * 0.1} />
        </g>
      ) : (
        <rect
          x={cx - cell * 0.32}
          y={cy - cell * 0.14}
          width={cell * 0.64}
          height={cell * 0.28}
          fill={fill}
          stroke={stroke}
          strokeWidth={2}
          opacity={0.9}
          rx={2}
        />
      )}
      {selected && <circle cx={cx} cy={cy} r={cell * 0.45} fill="none" stroke="#e8c368" strokeDasharray="3 3" />}
    </g>
  );
}

// ¿Es una puerta apoyada en una arista (dos casillas ortogonalmente
// contiguas)? Esas se dibujan sobre el borde, no como dos marcadores.
function isEdgeDoor(door) {
  if (door.kind !== 'puerta') return false;
  const dx = door.toX - door.fromX;
  const dy = door.toY - door.fromY;
  return (dx === 0 && Math.abs(dy) === 1) || (dy === 0 && Math.abs(dx) === 1);
}

function edgeDoorKey(door) {
  if (!isEdgeDoor(door)) return null;
  return door.fromY === door.toY
    ? `v:${Math.max(door.fromX, door.toX)},${door.fromY}`
    : `h:${door.fromX},${Math.max(door.fromY, door.toY)}`;
}

// Marcador de una puerta en muro: barra sobre el borde compartido, a lo largo
// de la arista. Cerrada = rellena (bloquea), abierta = hueca (hueco abierto).
function EdgeDoorMarker({ door, cell, toPx, selected, onSelect }) {
  const vertical = door.fromY === door.toY; // vecinas en horizontal → borde vertical
  const isDm = door.control === 'dm';
  const stroke = selected ? '#e8c368' : isDm ? '#b33939' : '#c9a86a';
  const fill = door.isOpen ? 'transparent' : stroke;
  let cx;
  let cy;
  if (vertical) {
    cx = toPx.x(Math.max(door.fromX, door.toX));
    cy = toPx.y(door.fromY) + cell / 2;
  } else {
    cx = toPx.x(door.fromX) + cell / 2;
    cy = toPx.y(Math.max(door.fromY, door.toY));
  }
  const long = cell * 0.66;
  const thick = Math.max(4, cell * 0.2);
  const w = vertical ? thick : long;
  const h = vertical ? long : thick;
  return (
    <g
      onClick={(e) => {
        e.stopPropagation();
        onSelect({ type: 'door', id: door.id });
      }}
      className="cursor-pointer"
    >
      <rect
        x={cx - w / 2}
        y={cy - h / 2}
        width={w}
        height={h}
        fill={fill}
        stroke={stroke}
        strokeWidth={2}
        opacity={0.95}
        rx={2}
      />
      {selected && (
        <rect
          x={cx - w / 2 - 3}
          y={cy - h / 2 - 3}
          width={w + 6}
          height={h + 6}
          fill="none"
          stroke="#e8c368"
          strokeDasharray="3 3"
        />
      )}
    </g>
  );
}

const TOKEN_COLORS = {
  enemigo: '#b33939',
  aliado: '#4a8bd6',
  objeto: '#c9a86a',
  trampa: '#8a5fb5',
};

const FLUID_COLORS = Object.fromEntries(FLUID_TYPES.map((type) => [type.key, type.color]));

export default function EditorCanvas({
  floor,
  doors,
  tokens = [],
  selection,
  mode,
  activeLayer = null,
  doorDraft,
  doorPlacement = 'edge',
  wallColor = '#9b8555',
  busy,
  onSelect,
  onPlaceRoom,
  onDoorCellClick,
  onDoorEdgeClick,
  onTokenCellClick,
  onObstacleCellClick,
  onTerrainCellClick,
  onSpawnCellClick,
  onWallStroke,
  onElevationCellClick,
  onLightCellClick,
  onFluidCellClick,
  onMoveRoom,
  onMoveToken,
}) {
  const [zoom, setZoom] = useState(1);
  // Al seleccionar en el móvil la cabecera puede crecer y desplazar el plano
  // antes del clic: el gesto que empezó en una pieza no la deselecciona.
  const pressedPieceRef = useRef(false);
  const waitingClicksRef = useRef([]);
  // { type: 'room'|'token', id, startX, startY, origX, origY, dx, dy, moved }
  const [drag, setDrag] = useState(null);
  // El trazo se conserva hasta que el guardado agrupado termina para que su
  // vista previa no parpadee mientras el servidor recarga el mapa.
  const [wallStroke, setWallStroke] = useState(null);
  const wallStrokeRef = useRef(null);
  const svgRef = useRef(null);
  const cell = BASE_CELL * zoom;

  const rooms = floor?.rooms ?? [];

  // Atenuación por capas: mientras hay una herramienta activa, los elementos
  // de las otras dos capas se apagan para destacar lo que se está tocando.
  // En modo selección todo luce a plena intensidad. Las salas y la rejilla
  // son la base y nunca se atenúan.
  const layerOpacity = (layer) =>
    mode !== 'select' && activeLayer && activeLayer !== layer ? 0.22 : 1;
  const structureDim = layerOpacity('estructura');
  const contentDim = layerOpacity('contenido');
  const ambientDim = layerOpacity('ambiente');

  const bounds = useMemo(() => floorBounds(rooms), [rooms]);
  const cols = bounds.maxX - bounds.minX;
  const rows = bounds.maxY - bounds.minY;
  const toPx = {
    x: (cx) => (cx - bounds.minX) * cell,
    y: (cy) => (cy - bounds.minY) * cell,
  };
  const roomById = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);
  const doorWallKeys = useMemo(() => {
    const keys = new Set();
    for (const door of doors) {
      if (!roomById.has(door.fromRoomId) && !roomById.has(door.toRoomId)) continue;
      const key = edgeDoorKey(door);
      if (key) keys.add(key);
    }
    return keys;
  }, [doors, roomById]);
  const openDoorWallKeys = useMemo(() => {
    const keys = new Set();
    for (const door of doors) {
      if (!door.isOpen || (!roomById.has(door.fromRoomId) && !roomById.has(door.toRoomId))) continue;
      const key = edgeDoorKey(door);
      if (key) keys.add(key);
    }
    return keys;
  }, [doors, roomById]);
  const wallKeys = useMemo(() => collectWallKeys(rooms), [rooms]);
  const removedWallKeys = useMemo(
    () =>
      wallStroke?.operation === 'remove'
        ? new Set(wallStroke.targets.map((target) => canonicalWallEdge(target.x, target.y, target.side)))
        : new Set(),
    [wallStroke]
  );

  useEffect(() => {
    wallStrokeRef.current = null;
    setWallStroke(null);
  }, [mode, floor?.id]);

  function eventCell(e) {
    const rect = svgRef.current.getBoundingClientRect();
    return {
      x: Math.floor((e.clientX - rect.left) / cell) + bounds.minX,
      y: Math.floor((e.clientY - rect.top) / cell) + bounds.minY,
    };
  }

  // Casilla pulsada + lado más cercano al punto del clic ('n'|'e'|'s'|'o'),
  // para el pincel de paredes: pulsar cerca de un borde alterna la pared de
  // ese lado de la casilla.
  function edgeAtClient(clientX, clientY, preferredSide = null) {
    const rect = svgRef.current.getBoundingClientRect();
    const fx = (clientX - rect.left) / cell + bounds.minX;
    const fy = (clientY - rect.top) / cell + bounds.minY;
    const x = Math.floor(fx);
    const y = Math.floor(fy);
    const dLeft = fx - x;
    const dTop = fy - y;
    return { x, y, side: nearestWallSide(dLeft, dTop, preferredSide) };
  }

  function eventEdge(e) {
    return edgeAtClient(e.clientX, e.clientY);
  }

  function wallTargetAt(clientX, clientY, preferredSide = null) {
    const edge = edgeAtClient(clientX, clientY, preferredSide);
    if (doorWallKeys.has(canonicalWallEdge(edge.x, edge.y, edge.side))) return null;
    // Las paredes pueden bordear también casillas desactivadas. Si hay salas
    // solapadas, la que está primero en la planta es la propietaria estable.
    const room = rooms.find(
      (candidate) =>
        edge.x >= candidate.x &&
        edge.x < candidate.x + candidate.width &&
        edge.y >= candidate.y &&
        edge.y < candidate.y + candidate.height
    );
    return room ? { roomId: room.id, x: edge.x, y: edge.y, side: edge.side } : null;
  }

  function publishWallStroke(stroke) {
    wallStrokeRef.current = stroke;
    setWallStroke(stroke);
  }

  function appendWallStroke(clientX, clientY) {
    const current = wallStrokeRef.current;
    if (!current || current.saving) return current;
    const next = {
      ...current,
      lastClient: { x: clientX, y: clientY },
      targets: [...current.targets],
      visited: new Set(current.visited),
    };
    let changed = false;
    const points = samplePointerSegment(current.lastClient, next.lastClient, Math.max(4, cell / 3));
    let preferredSide = next.targets.at(-1)?.side ?? null;
    for (const point of points) {
      const target = wallTargetAt(point.x, point.y, preferredSide);
      if (!target) continue;
      preferredSide = target.side;
      const key = canonicalWallEdge(target.x, target.y, target.side);
      if (!key || next.visited.has(key)) continue;
      next.visited.add(key);
      next.targets.push(target);
      changed = true;
    }
    // Aunque no aparezca una arista nueva, se avanza el origen de muestreo.
    wallStrokeRef.current = next;
    if (changed) setWallStroke(next);
    return next;
  }

  function beginWallStroke(e) {
    if (mode !== 'wall' || busy || wallStrokeRef.current) return;
    if (!e.isPrimary || e.button !== 0) return;
    const target = wallTargetAt(e.clientX, e.clientY);
    if (!target) return;

    e.preventDefault();
    const key = canonicalWallEdge(target.x, target.y, target.side);
    const stroke = {
      pointerId: e.pointerId,
      operation: wallKeys.has(key) ? 'remove' : 'add',
      targets: [target],
      visited: new Set([key]),
      lastClient: { x: e.clientX, y: e.clientY },
      saving: false,
    };
    svgRef.current.setPointerCapture?.(e.pointerId);
    publishWallStroke(stroke);
  }

  function finishWallStroke(e, includeLastPoint = true) {
    let current = wallStrokeRef.current;
    if (!current || current.pointerId !== e.pointerId || current.saving) return false;
    e.preventDefault();
    if (includeLastPoint) current = appendWallStroke(e.clientX, e.clientY) ?? current;

    // Se marca como guardando antes de liberar la captura: lostpointercapture
    // puede dispararse de forma síncrona y no debe confirmar dos veces.
    const committing = { ...current, saving: true };
    publishWallStroke(committing);
    if (svgRef.current.hasPointerCapture?.(e.pointerId)) {
      svgRef.current.releasePointerCapture?.(e.pointerId);
    }
    Promise.resolve()
      .then(() => onWallStroke?.({ operation: committing.operation, targets: committing.targets }))
      .catch(() => {})
      .finally(() => {
        if (wallStrokeRef.current === committing) {
          wallStrokeRef.current = null;
          setWallStroke(null);
        }
      });
    return true;
  }

  function roomAt(cellPos) {
    return rooms.find(
      (r) =>
        cellPos.x >= r.x &&
        cellPos.x < r.x + r.width &&
        cellPos.y >= r.y &&
        cellPos.y < r.y + r.height &&
        !r.disabledCells.some(([c, w]) => c === cellPos.x - r.x && w === cellPos.y - r.y)
    );
  }

  function handleCanvasClick(e) {
    // El gesto de pared se resuelve con Pointer Events; se ignora el click
    // sintético que el navegador emite después de soltar mouse o dedo.
    if (mode === 'wall' || drag?.moved) return;
    if (busy) {
      // Se guarda la pieza anterior: el clic espera. El segundo de un doble
      // clic no cuenta, o desharía el primero.
      if (mode !== 'select' && !(e.detail > 1)) {
        const rect = svgRef.current.getBoundingClientRect();
        waitingClicksRef.current.push({
          mode,
          x: (e.clientX - rect.left) / cell + bounds.minX,
          y: (e.clientY - rect.top) / cell + bounds.minY,
        });
      }
      return;
    }
    const cellPos = eventCell(e);
    const room = roomAt(cellPos);

    if (mode === 'add-room') {
      onPlaceRoom(cellPos);
    } else if (mode === 'door') {
      if (doorPlacement === 'edge') {
        // Puerta en muro: se coloca en la arista pulsada, como el pincel de
        // paredes (la validación de casilla transitable la hace la página)
        const edge = eventEdge(e);
        onDoorEdgeClick({ x: edge.x, y: edge.y, side: edge.side });
      } else if (room) {
        onDoorCellClick({ roomId: room.id, x: cellPos.x, y: cellPos.y });
      }
    } else if (mode === 'token') {
      if (room) onTokenCellClick({ roomId: room.id, x: cellPos.x, y: cellPos.y });
    } else if (mode === 'obstacle') {
      // El obstáculo puede pintarse también sobre una casilla ya ocupada por
      // un obstáculo (para quitarlo), por eso no usa roomAt (que las excluye)
      const target = rooms.find(
        (r) =>
          cellPos.x >= r.x &&
          cellPos.x < r.x + r.width &&
          cellPos.y >= r.y &&
          cellPos.y < r.y + r.height &&
          !r.disabledCells.some(([c, w]) => c === cellPos.x - r.x && w === cellPos.y - r.y)
      );
      if (target) onObstacleCellClick({ roomId: target.id, x: cellPos.x, y: cellPos.y });
    } else if (mode === 'terrain') {
      // Igual que el obstáculo: se pinta también sobre una casilla ya
      // marcada (para quitarla), por eso no usa roomAt
      const target = rooms.find(
        (r) =>
          cellPos.x >= r.x &&
          cellPos.x < r.x + r.width &&
          cellPos.y >= r.y &&
          cellPos.y < r.y + r.height &&
          !r.disabledCells.some(([c, w]) => c === cellPos.x - r.x && w === cellPos.y - r.y)
      );
      if (target) onTerrainCellClick({ roomId: target.id, x: cellPos.x, y: cellPos.y });
    } else if (mode === 'spawn') {
      // Igual que el obstáculo: se pinta también sobre una casilla ya
      // marcada (para quitarla), por eso no usa roomAt
      const target = rooms.find(
        (r) =>
          cellPos.x >= r.x &&
          cellPos.x < r.x + r.width &&
          cellPos.y >= r.y &&
          cellPos.y < r.y + r.height &&
          !r.disabledCells.some(([c, w]) => c === cellPos.x - r.x && w === cellPos.y - r.y)
      );
      if (target) onSpawnCellClick({ roomId: target.id, x: cellPos.x, y: cellPos.y });
    } else if (mode === 'elevation') {
      // Como el terreno: se pinta también sobre una casilla ya elevada (para
      // cambiar o quitar el nivel), por eso no usa roomAt
      const target = rooms.find(
        (r) =>
          cellPos.x >= r.x &&
          cellPos.x < r.x + r.width &&
          cellPos.y >= r.y &&
          cellPos.y < r.y + r.height &&
          !r.disabledCells.some(([c, w]) => c === cellPos.x - r.x && w === cellPos.y - r.y)
      );
      if (target) onElevationCellClick({ roomId: target.id, x: cellPos.x, y: cellPos.y });
    } else if (mode === 'light') {
      // Como el resto de pinceles por casilla: también sobre una ya marcada
      const target = rooms.find(
        (r) =>
          cellPos.x >= r.x &&
          cellPos.x < r.x + r.width &&
          cellPos.y >= r.y &&
          cellPos.y < r.y + r.height &&
          !r.disabledCells.some(([c, w]) => c === cellPos.x - r.x && w === cellPos.y - r.y)
      );
      if (target) onLightCellClick({ roomId: target.id, x: cellPos.x, y: cellPos.y });
    } else if (mode === 'fluid') {
      const target = rooms.find(
        (candidate) =>
          cellPos.x >= candidate.x &&
          cellPos.x < candidate.x + candidate.width &&
          cellPos.y >= candidate.y &&
          cellPos.y < candidate.y + candidate.height &&
          !candidate.disabledCells.some(
            ([c, r]) => c === cellPos.x - candidate.x && r === cellPos.y - candidate.y
          )
      );
      if (target) onFluidCellClick({ roomId: target.id, x: cellPos.x, y: cellPos.y });
    } else if (!room && !pressedPieceRef.current) {
      onSelect(null);
    }
  }

  // Clics hechos mientras se guardaba, de uno en uno y ya con el plano al día.
  // Cambiar de herramienta los descarta.
  useEffect(() => {
    if (busy) return;
    waitingClicksRef.current = waitingClicksRef.current.filter((click) => click.mode === mode);
    const click = waitingClicksRef.current.shift();
    if (!click) return;
    const rect = svgRef.current.getBoundingClientRect();
    handleCanvasClick({
      clientX: rect.left + (click.x - bounds.minX) * cell,
      clientY: rect.top + (click.y - bounds.minY) * cell,
    });
  }, [busy, mode]);

  function startDrag(e, type, id, origX, origY) {
    pressedPieceRef.current = true;
    onSelect({ type, id });
    svgRef.current.setPointerCapture?.(e.pointerId);
    setDrag({ type, id, startX: e.clientX, startY: e.clientY, origX, origY, dx: 0, dy: 0, moved: false });
  }

  function handleRoomPointerDown(e, room) {
    if (mode !== 'select' || busy) return;
    e.stopPropagation();
    startDrag(e, 'room', room.id, room.x, room.y);
  }

  function handleTokenPointerDown(e, token) {
    if (mode !== 'select' || busy) return;
    e.stopPropagation();
    startDrag(e, 'token', token.id, token.x, token.y);
  }

  function handlePointerMove(e) {
    const stroke = wallStrokeRef.current;
    if (stroke) {
      if (stroke.pointerId === e.pointerId && !stroke.saving) {
        e.preventDefault();
        appendWallStroke(e.clientX, e.clientY);
      }
      return;
    }
    if (!drag) return;
    const dx = Math.round((e.clientX - drag.startX) / cell);
    const dy = Math.round((e.clientY - drag.startY) / cell);
    if (dx !== drag.dx || dy !== drag.dy) {
      setDrag({ ...drag, dx, dy, moved: drag.moved || dx !== 0 || dy !== 0 });
    }
  }

  function handlePointerUp(e) {
    if (finishWallStroke(e)) return;
    if (!drag) return;
    if (drag.moved && (drag.dx !== 0 || drag.dy !== 0)) {
      const next = { x: drag.origX + drag.dx, y: drag.origY + drag.dy };
      if (drag.type === 'room') onMoveRoom(drag.id, next);
      else onMoveToken(drag.id, next);
    }
    setDrag(null);
  }

  function handlePointerCancel(e) {
    // Conserva lo ya pintado si el sistema interrumpe el gesto (por ejemplo,
    // al cambiar la orientación del móvil).
    finishWallStroke(e, false);
  }

  function handleLostPointerCapture(e) {
    // Respaldo para navegadores que pierdan la captura sin enviar pointerup.
    finishWallStroke(e, false);
  }

  function roomScreenPos(room) {
    const isDragging = drag?.type === 'room' && drag.id === room.id;
    const rx = isDragging ? room.x + drag.dx : room.x;
    const ry = isDragging ? room.y + drag.dy : room.y;
    return { left: toPx.x(rx), top: toPx.y(ry) };
  }

  function tokenScreenCenter(token) {
    const isDragging = drag?.type === 'token' && drag.id === token.id;
    const roomIsDragging = drag?.type === 'room' && drag.id === token.roomId;
    const dx = isDragging || roomIsDragging ? drag.dx : 0;
    const dy = isDragging || roomIsDragging ? drag.dy : 0;
    const tx = token.x + dx;
    const ty = token.y + dy;
    return { cx: toPx.x(tx) + cell / 2, cy: toPx.y(ty) + cell / 2 };
  }

  // Las puertas también guardan coordenadas absolutas. Esta copia solo se
  // usa para pintar la vista previa mientras se arrastra una de sus salas;
  // el servidor persiste el mismo desplazamiento al soltarla.
  function doorForScreen(door) {
    if (drag?.type !== 'room') return door;
    const moveFrom = drag.id === door.fromRoomId;
    const moveTo = drag.id === door.toRoomId;
    if (!moveFrom && !moveTo) return door;
    return {
      ...door,
      fromX: door.fromX + (moveFrom ? drag.dx : 0),
      fromY: door.fromY + (moveFrom ? drag.dy : 0),
      toX: door.toX + (moveTo ? drag.dx : 0),
      toY: door.toY + (moveTo ? drag.dy : 0),
    };
  }

  const gridLines = [];
  for (let c = 0; c <= cols; c += 1) {
    gridLines.push(<line key={`v${c}`} x1={c * cell} y1={0} x2={c * cell} y2={rows * cell} />);
  }
  for (let r = 0; r <= rows; r += 1) {
    gridLines.push(<line key={`h${r}`} x1={0} y1={r * cell} x2={cols * cell} y2={r * cell} />);
  }

  return (
    <div className="relative min-h-0 flex-1 overflow-auto bg-night-950">
      <svg
        ref={svgRef}
        width={cols * cell}
        height={rows * cell}
        onPointerDownCapture={() => {
          pressedPieceRef.current = false;
        }}
        onPointerDown={beginWallStroke}
        onClick={handleCanvasClick}
        onClickCapture={(e) => {
          if (mode === 'wall') {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onLostPointerCapture={handleLostPointerCapture}
        style={mode === 'wall' ? { touchAction: 'none' } : undefined}
        className={
          mode === 'add-room' || mode === 'token'
            ? 'cursor-copy'
            : mode === 'door' || mode === 'obstacle' || mode === 'terrain' || mode === 'spawn' || mode === 'wall' || mode === 'elevation' || mode === 'light' || mode === 'fluid'
              ? 'cursor-crosshair'
              : 'cursor-default'
        }
      >
        <g stroke="#e8dfc9" strokeOpacity={0.07}>{gridLines}</g>

        {rooms.map((room) => {
          const pos = roomScreenPos(room);
          const w = room.width * cell;
          const h = room.height * cell;
          const isSelected = selection?.type === 'room' && selection.id === room.id;
          return (
            <g
              key={room.id}
              onPointerDown={(e) => handleRoomPointerDown(e, room)}
              className={mode === 'select' ? 'cursor-move' : undefined}
            >
              {room.backgroundUrl ? (
                <image
                  href={room.backgroundUrl}
                  x={pos.left}
                  y={pos.top}
                  width={w}
                  height={h}
                  preserveAspectRatio="none"
                  opacity={room.revealed ? 1 : 0.45}
                />
              ) : (
                <rect
                  x={pos.left}
                  y={pos.top}
                  width={w}
                  height={h}
                  fill={room.revealed ? '#3a3128' : '#241f1a'}
                />
              )}
              {/* Fluidos: lámina tintada con una onda simple de referencia.
                  La animación procedimental completa vive en el tablero 3D. */}
              {(room.fluidCells ?? []).map(([c, r, type]) => (
                <g key={`fluid-${c},${r}`} className="pointer-events-none" opacity={ambientDim}>
                  <rect
                    x={pos.left + c * cell + 1}
                    y={pos.top + r * cell + 1}
                    width={cell - 2}
                    height={cell - 2}
                    fill={FLUID_COLORS[type] ?? '#4a8bd6'}
                    fillOpacity={type === 'niebla' ? 0.35 : 0.62}
                  />
                  <path
                    d={`M ${pos.left + c * cell + cell * 0.14} ${pos.top + r * cell + cell * 0.56}
                        Q ${pos.left + c * cell + cell * 0.34} ${pos.top + r * cell + cell * 0.38},
                          ${pos.left + c * cell + cell * 0.54} ${pos.top + r * cell + cell * 0.56}
                        T ${pos.left + c * cell + cell * 0.88} ${pos.top + r * cell + cell * 0.5}`}
                    fill="none"
                    stroke="#e8f7f2"
                    strokeOpacity={0.72}
                    strokeWidth={Math.max(1, cell * 0.06)}
                  />
                </g>
              ))}
              {room.disabledCells.map(([c, r]) => (
                <rect
                  key={`${c},${r}`}
                  x={pos.left + c * cell}
                  y={pos.top + r * cell}
                  width={cell}
                  height={cell}
                  fill="#14110f"
                  fillOpacity={0.92}
                />
              ))}
              {(room.obstacleCells ?? []).map(([c, r]) => (
                <rect
                  key={`obs-${c},${r}`}
                  x={pos.left + c * cell + cell * 0.12}
                  y={pos.top + r * cell + cell * 0.12}
                  width={cell * 0.76}
                  height={cell * 0.76}
                  rx={2}
                  {...((room.paintedCells ?? []).some(([pc, pr]) => pc === c && pr === r)
                    ? { fill: '#5a4632', fillOpacity: 0.2, stroke: '#e2b266', strokeDasharray: '4 3' }
                    : { fill: '#5a4632', stroke: '#2c2117' })}
                  strokeWidth={1.5}
                  opacity={contentDim}
                />
              ))}
              {(room.terrainCells ?? []).map(([c, r, cost]) => (
                <g key={`terr-${c},${r}`} className="pointer-events-none" opacity={ambientDim}>
                  <rect
                    x={pos.left + c * cell + 1}
                    y={pos.top + r * cell + 1}
                    width={cell - 2}
                    height={cell - 2}
                    fill="#9c6f2e"
                    fillOpacity={0.4}
                    stroke="#9c6f2e"
                    strokeOpacity={0.7}
                    strokeWidth={1}
                  />
                  <text
                    x={pos.left + c * cell + cell / 2}
                    y={pos.top + r * cell + cell * 0.66}
                    textAnchor="middle"
                    fill="#e8dfc9"
                    fontSize={cell * 0.4}
                    className="select-none font-mono"
                  >
                    {cost}
                  </text>
                </g>
              ))}
              {(room.spawnCells ?? []).map(([c, r]) => (
                <circle
                  key={`spawn-${c},${r}`}
                  cx={pos.left + c * cell + cell / 2}
                  cy={pos.top + r * cell + cell / 2}
                  r={cell * 0.28}
                  fill="none"
                  stroke="#e8c368"
                  strokeWidth={2}
                  strokeDasharray="3 2"
                  opacity={contentDim}
                />
              ))}
              {/* Elevación: tinte (azul foso / cálido plataforma) + número de nivel */}
              {(room.elevationCells ?? []).map(([c, r, level]) => (
                <g key={`elev-${c},${r}`} className="pointer-events-none" opacity={ambientDim}>
                  <rect
                    x={pos.left + c * cell + 1}
                    y={pos.top + r * cell + 1}
                    width={cell - 2}
                    height={cell - 2}
                    fill={level > 0 ? '#c98a3a' : '#3a6ea5'}
                    fillOpacity={Math.min(0.55, 0.18 + Math.abs(level) * 0.12)}
                  />
                  <text
                    x={pos.left + c * cell + cell / 2}
                    y={pos.top + r * cell + cell * 0.68}
                    textAnchor="middle"
                    fill="#f2ead8"
                    fontSize={cell * 0.42}
                    className="select-none font-mono"
                  >
                    {level > 0 ? `+${level}` : level}
                  </text>
                </g>
              ))}
              {/* Fuentes de luz manuales: brasa cálida con halo */}
              {(room.lightCells ?? []).map(([c, r]) => (
                <g key={`light-${c},${r}`} className="pointer-events-none" opacity={ambientDim}>
                  <circle
                    cx={pos.left + c * cell + cell / 2}
                    cy={pos.top + r * cell + cell / 2}
                    r={cell * 0.3}
                    fill="#ffb347"
                    fillOpacity={0.25}
                  />
                  <circle
                    cx={pos.left + c * cell + cell / 2}
                    cy={pos.top + r * cell + cell / 2}
                    r={cell * 0.13}
                    fill="#ffcf6e"
                    stroke="#b3661a"
                    strokeWidth={1.5}
                  />
                </g>
              ))}
              {/* Paredes por arista: trazo grueso sobre el borde de la casilla */}
              {(room.wallEdges ?? []).map(([c, r, side]) => {
                const key = roomWallEdgeKey(room, [c, r, side]);
                // El muro puede seguir guardado bajo una puerta abierta, pero
                // no debe cerrar visualmente ese hueco. Cerrada sí conserva muro.
                if (removedWallKeys.has(key) || openDoorWallKeys.has(key)) return null;
                const x0 = pos.left + c * cell;
                const y0 = pos.top + r * cell;
                const horizontal = side === 'n' || side === 's';
                const wx1 = side === 'e' ? x0 + cell : x0;
                const wy1 = side === 's' ? y0 + cell : y0;
                return (
                  <line
                    key={`wall-${c},${r},${side}`}
                    x1={wx1}
                    y1={wy1}
                    x2={horizontal ? wx1 + cell : wx1}
                    y2={horizontal ? wy1 : wy1 + cell}
                    stroke={wallColor}
                    strokeWidth={Math.max(4, cell * 0.22)}
                    strokeLinecap="round"
                    opacity={0.95 * structureDim}
                    className="pointer-events-none"
                  />
                );
              })}
              <rect
                x={pos.left}
                y={pos.top}
                width={w}
                height={h}
                fill="none"
                stroke={isSelected ? '#e8c368' : room.revealed ? '#c9a86a' : '#6b5d4a'}
                strokeWidth={isSelected ? 2.5 : 1.5}
                strokeDasharray={room.revealed ? undefined : '5 4'}
              />
              <text
                x={pos.left + 6}
                y={pos.top + 16}
                fill={room.revealed ? '#e8dfc9' : '#8a7c66'}
                fontSize={12}
                className="pointer-events-none select-none font-display"
              >
                {room.name}
                {!room.revealed && ' · oculta'}
              </text>
            </g>
          );
        })}

        {/* Vista previa del trazo. Al borrar, las paredes base ya se ocultan y
            esta guía roja deja claro por dónde está pasando el pincel. */}
        {wallStroke?.targets.map((target) => {
          const horizontal = target.side === 'n' || target.side === 's';
          const x1 = toPx.x(target.x + (target.side === 'e' ? 1 : 0));
          const y1 = toPx.y(target.y + (target.side === 's' ? 1 : 0));
          const key = canonicalWallEdge(target.x, target.y, target.side);
          if (doorWallKeys.has(key)) return null;
          return (
            <line
              key={`wall-stroke-${key}`}
              x1={x1}
              y1={y1}
              x2={horizontal ? x1 + cell : x1}
              y2={horizontal ? y1 : y1 + cell}
              stroke={wallStroke.operation === 'remove' ? '#b33939' : wallColor}
              strokeWidth={wallStroke.operation === 'remove' ? Math.max(2, cell * 0.1) : Math.max(4, cell * 0.22)}
              strokeLinecap="round"
              strokeDasharray={wallStroke.operation === 'remove' ? '4 3' : undefined}
              opacity={wallStroke.saving ? 0.65 : 0.95}
              className="pointer-events-none"
            />
          );
        })}

        {/* Línea entre los dos extremos de una escalera/portal (las puertas en
            muro se dibujan sobre su arista, sin línea) */}
        <g opacity={structureDim}>
        {doors.map((door) => {
          const displayDoor = doorForScreen(door);
          if (isEdgeDoor(displayDoor)) return null;
          const from = roomById.get(displayDoor.fromRoomId);
          const to = roomById.get(displayDoor.toRoomId);
          if (!from || !to) return null;
          return (
            <line
              key={`link-${door.id}`}
              x1={toPx.x(displayDoor.fromX) + cell / 2}
              y1={toPx.y(displayDoor.fromY) + cell / 2}
              x2={toPx.x(displayDoor.toX) + cell / 2}
              y2={toPx.y(displayDoor.toY) + cell / 2}
              stroke="#c9a86a"
              strokeOpacity={0.35}
              strokeDasharray="4 4"
            />
          );
        })}
        {doors.map((door) => {
          const displayDoor = doorForScreen(door);
          // Puerta en muro: un único marcador sobre la arista compartida
          if (isEdgeDoor(displayDoor)) {
            if (!roomById.has(displayDoor.fromRoomId) && !roomById.has(displayDoor.toRoomId)) return null;
            return (
              <EdgeDoorMarker
                key={`edge-${door.id}`}
                door={displayDoor}
                cell={cell}
                toPx={toPx}
                selected={selection?.type === 'door' && selection.id === door.id}
                onSelect={onSelect}
              />
            );
          }
          const markers = [];
          if (roomById.has(displayDoor.fromRoomId)) {
            markers.push(
              <DoorMarker
                key={`from-${door.id}`}
                door={displayDoor}
                x={displayDoor.fromX}
                y={displayDoor.fromY}
                cell={cell}
                toPx={toPx}
                selected={selection?.type === 'door' && selection.id === door.id}
                onSelect={onSelect}
              />
            );
          }
          if (roomById.has(displayDoor.toRoomId)) {
            markers.push(
              <DoorMarker
                key={`to-${door.id}`}
                door={displayDoor}
                x={displayDoor.toX}
                y={displayDoor.toY}
                cell={cell}
                toPx={toPx}
                selected={selection?.type === 'door' && selection.id === door.id}
                onSelect={onSelect}
              />
            );
          }
          return markers;
        })}
        </g>

        {/* Marcadores preparados: enemigos, aliados, objetos y trampas */}
        {tokens.map((token) => {
          const { cx, cy } = tokenScreenCenter(token);
          const color = TOKEN_COLORS[token.kind] ?? TOKEN_COLORS.enemigo;
          const isSelected = selection?.type === 'token' && selection.id === token.id;
          return (
            <g
              key={`token-${token.id}`}
              onPointerDown={(e) => handleTokenPointerDown(e, token)}
              className={mode === 'select' ? 'cursor-move' : 'pointer-events-none'}
              opacity={(token.hidden ? 0.55 : 1) * contentDim}
            >
              <circle
                cx={cx}
                cy={cy}
                r={cell * 0.34}
                fill={color}
                stroke={isSelected ? '#e8c368' : '#14110f'}
                strokeWidth={isSelected ? 2.5 : 1.5}
                strokeDasharray={token.hidden ? '3 3' : undefined}
              />
              <text
                x={cx}
                y={cy + cell * 0.13}
                textAnchor="middle"
                fill="#f2ead8"
                fontSize={cell * 0.36}
                className="pointer-events-none select-none font-display"
              >
                {token.name.charAt(0).toUpperCase()}
              </text>
            </g>
          );
        })}

        {/* Primer extremo de una puerta a medio crear */}
        {doorDraft && roomById.has(doorDraft.roomId) && (
          <circle
            cx={toPx.x(doorDraft.x + (drag?.type === 'room' && drag.id === doorDraft.roomId ? drag.dx : 0)) + cell / 2}
            cy={toPx.y(doorDraft.y + (drag?.type === 'room' && drag.id === doorDraft.roomId ? drag.dy : 0)) + cell / 2}
            r={cell * 0.35}
            fill="none"
            stroke="#e8c368"
            strokeWidth={2}
            strokeDasharray="4 3"
            className="animate-pulse"
          />
        )}
      </svg>

      <div className="absolute bottom-3 right-3 flex gap-1 rounded-sm border border-gold/20 bg-night-900/90 p-1">
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 4) / 4))}
          className="h-8 w-8 rounded-sm text-gold hover:bg-gold/10"
          aria-label="Alejar"
        >
          −
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(2, Math.round((z + 0.25) * 4) / 4))}
          className="h-8 w-8 rounded-sm text-gold hover:bg-gold/10"
          aria-label="Acercar"
        >
          +
        </button>
      </div>
    </div>
  );
}
