import { useRef } from 'react';
import WorldBackdrop from '../../world-map/components/WorldBackdrop.jsx';
import { kindGlyph } from '../../world-map/kinds.js';
import { routeGeometry } from '../../world-map/domain/routes.js';

// Un mapa del mundo con los lugares de ese nivel. `mode` decide qué hace un
// clic: `lugares` selecciona y arrastra, `nuevo` elige dónde irá el que se está
// creando y `rutas` une dos.
export default function AtlasCanvas({
  map, mode, selectedId, startId, selectedRouteId, routeStartId, draftPoint,
  onPickPoint, onSelect, onOpen, onMovePin, onRoutePin, onSelectRoute,
}) {
  const backdropRef = useRef(null);
  const viewportRef = useRef(null);
  const dragRef = useRef(null);
  const panRef = useRef(null);
  const locations = map.locations ?? [];
  const routes = map.routes ?? [];
  const connecting = mode === 'rutas';

  function toPercent(event) {
    const rect = backdropRef.current.getBoundingClientRect();
    const clamp = (value) => Math.min(100, Math.max(0, value));
    return {
      x: clamp(((event.clientX - rect.left) / rect.width) * 100),
      y: clamp(((event.clientY - rect.top) / rect.height) * 100),
    };
  }

  function startDrag(event, location) {
    event.stopPropagation();
    if (mode !== 'lugares' || event.button !== 0) return;
    dragRef.current = { id: location.id, pin: event.currentTarget, x: event.clientX, y: event.clientY, moved: false };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function drag(event) {
    const current = dragRef.current;
    if (current) {
      // Un clic con pulso no es un arrastre
      if (!current.moved && Math.hypot(event.clientX - current.x, event.clientY - current.y) < 4) return;
      current.moved = true;
      const { x, y } = toPercent(event);
      current.pin.style.left = `${x}%`;
      current.pin.style.top = `${y}%`;
    } else if (panRef.current) {
      viewportRef.current.scrollLeft = panRef.current.left - (event.clientX - panRef.current.x);
      viewportRef.current.scrollTop = panRef.current.top - (event.clientY - panRef.current.y);
    }
  }

  function endDrag(event) {
    const current = dragRef.current;
    dragRef.current = null;
    panRef.current = null;
    if (current?.moved) onMovePin(current.id, toPercent(event));
  }

  function cancelDrag() {
    const current = dragRef.current;
    dragRef.current = null;
    panRef.current = null;
    const location = current && locations.find((candidate) => candidate.id === current.id);
    if (!location) return;
    current.pin.style.left = `${location.x}%`;
    current.pin.style.top = `${location.y}%`;
  }

  return (
    <div ref={viewportRef} className="flex min-h-0 flex-1 overflow-auto p-4">
      <div
        className="relative mx-auto mb-auto max-w-full select-none md:mt-auto"
        onPointerMove={drag}
        onPointerUp={endDrag}
        onPointerCancel={cancelDrag}
      >
        <WorldBackdrop
          ref={backdropRef}
          map={map}
          heightClass="max-h-[calc(100vh-13rem)]"
          onClick={(event) => mode === 'nuevo' && onPickPoint(toPercent(event))}
          onPointerDown={(event) => {
            if (mode === 'nuevo' || event.button !== 0) return;
            const { scrollLeft: left, scrollTop: top } = viewportRef.current;
            panRef.current = { x: event.clientX, y: event.clientY, left, top };
          }}
          className={`rounded-md border ${mode === 'nuevo' ? 'cursor-crosshair border-gold/70 ring-2 ring-gold/15' : 'border-gold/20'}`}
        />
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <marker id="atlas-route-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
              <path d="M0,0 L7,3.5 L0,7 Z" fill="#d6b45d" />
            </marker>
          </defs>
          {routes.map((route) => {
            const geometry = routeGeometry(route, locations);
            if (!geometry) return null;
            const active = route.id === selectedRouteId;
            return (
              <line
                key={route.id}
                x1={geometry.from.x}
                y1={geometry.from.y}
                x2={geometry.to.x}
                y2={geometry.to.y}
                stroke={active ? '#f2cf70' : '#b89b55'}
                strokeWidth={active ? 3 : 2}
                strokeDasharray={route.oneWay ? 'none' : '5 3'}
                markerEnd={route.oneWay ? 'url(#atlas-route-arrow)' : undefined}
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
        </svg>
        {routes.map((route) => {
          const geometry = routeGeometry(route, locations);
          if (!geometry) return null;
          return (
            <button
              key={route.id}
              type="button"
              onClick={() => onSelectRoute(route.id)}
              style={{ left: `${geometry.midX}%`, top: `${geometry.midY}%` }}
              title={`Ruta de ${geometry.from.name} a ${geometry.to.name}`}
              className={`absolute z-[5] -translate-x-1/2 -translate-y-1/2 rounded-full border px-1.5 py-0.5 text-[0.65rem] shadow-md ${
                route.id === selectedRouteId
                  ? 'border-gold bg-gold text-night-950'
                  : 'border-gold/35 bg-night-950/85 text-gold/80 hover:border-gold'
              }`}
            >
              {route.oneWay ? '→ ' : '↔ '}{route.cost}j{route.label ? ` · ${route.label}` : ''}
            </button>
          );
        })}
        {locations.map((location) => {
          const active = location.id === (connecting ? routeStartId : selectedId);
          return (
            <button
              key={location.id}
              type="button"
              onPointerDown={(event) => startDrag(event, location)}
              onClick={() => (connecting ? onRoutePin(location) : onSelect(location))}
              onDoubleClick={() => !connecting && onOpen(location)}
              style={{ left: `${location.x}%`, top: `${location.y}%` }}
              aria-pressed={active}
              className={`absolute z-10 flex -translate-x-1/2 -translate-y-full touch-none flex-col items-center ${
                connecting ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
              } ${location.hidden && !active ? 'opacity-60' : ''}`}
            >
              <span
                className={`whitespace-nowrap rounded-sm border px-1.5 py-0.5 font-display text-xs tracking-wide ${
                  active ? 'border-gold bg-gold text-night-950' : 'border-gold/40 bg-night-900/90 text-gold'
                }`}
              >
                <span aria-hidden>{kindGlyph(location.kind)}</span> {location.name}
                {location.hidden && ' · oculto'}
                {location.id === startId && ' · inicio'}
              </span>
              <span className={`h-3 w-3 rotate-45 border ${active ? 'border-gold bg-gold' : 'border-gold/60 bg-blood'}`} />
            </button>
          );
        })}
        {draftPoint && (
          <span
            style={{ left: `${draftPoint.x}%`, top: `${draftPoint.y}%` }}
            className="pointer-events-none absolute z-20 flex -translate-x-1/2 -translate-y-full flex-col items-center"
          >
            <span className="whitespace-nowrap rounded-sm border border-dashed border-gold bg-night-950/90 px-1.5 py-0.5 font-display text-xs text-gold">
              Irá aquí
            </span>
            <span className="h-3 w-3 rotate-45 border border-gold bg-gold" />
          </span>
        )}
      </div>
    </div>
  );
}
