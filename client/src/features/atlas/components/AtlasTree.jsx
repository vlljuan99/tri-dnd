import { useEffect, useRef, useState } from 'react';
import { buildAtlasTree, canDrop, filterNodes, PLACE_CONTENTS } from '../lib/tree.js';
import { kindGlyph } from '../../world-map/kinds.js';

const contentGlyph = (content) => PLACE_CONTENTS.find((item) => item.value === content).glyph;

// Árbol de lugares del mundo y, debajo, lo que aún no tiene sitio. Arrastrar
// una fila sobre un mapa la lleva allí; el panel del lugar ofrece lo mismo sin
// arrastrar.
export default function AtlasTree({ world, boards, selectedKey, viewedMapId, onSelect, onDrop }) {
  const [query, setQuery] = useState('');
  const [closed, setClosed] = useState(() => new Set());
  const [dropMapId, setDropMapId] = useState(null);
  const draggedRef = useRef(null);
  const { root, loose } = buildAtlasTree(world, boards);
  const searching = Boolean(query.trim());
  const rows = filterNodes(root.children, query);
  const looseRows = filterNodes(loose, query);

  // Lo que se abre desde el mapa o las migas tiene que verse en el árbol
  useEffect(() => {
    document.getElementById(`atlas-${selectedKey}`)?.scrollIntoView({ block: 'nearest' });
  }, [selectedKey]);

  const toggle = (key) =>
    setClosed((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  function dropProps(node) {
    const mapId = node.worldMap?.id;
    if (mapId == null) return {};
    return {
      onDragOver: (event) => {
        event.stopPropagation();
        if (!canDrop(world, draggedRef.current, mapId)) return;
        event.preventDefault();
        setDropMapId(mapId);
      },
      onDragLeave: () => setDropMapId((current) => (current === mapId ? null : current)),
      onDrop: (event) => {
        event.preventDefault();
        event.stopPropagation();
        setDropMapId(null);
        if (canDrop(world, draggedRef.current, mapId)) onDrop(draggedRef.current, mapId);
      },
    };
  }

  function row(node, depth) {
    const isMap = node.content === 'mapa';
    const open = searching || !closed.has(node.key);
    const selected = node.key === selectedKey;
    return (
      <li key={node.key}>
        <div
          {...dropProps(node)}
          draggable={node.key !== 'mundo'}
          onDragStart={(event) => {
            draggedRef.current = node;
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', node.name);
          }}
          onDragEnd={() => {
            draggedRef.current = null;
            setDropMapId(null);
          }}
          style={{ paddingLeft: `${depth * 0.9}rem` }}
          className={`flex items-center rounded-sm ${
            isMap && node.worldMap?.id === dropMapId
              ? 'bg-sage/20 ring-1 ring-sage'
              : selected
                ? 'bg-gold/15 text-gold'
                : 'text-bone/75 hover:bg-bone/5 hover:text-bone'
          }`}
        >
          {node.children.length > 0 ? (
            <button
              type="button"
              onClick={() => toggle(node.key)}
              aria-expanded={open}
              aria-label={`${open ? 'Plegar' : 'Desplegar'} ${node.name}`}
              className="h-8 w-6 shrink-0 text-xs text-bone/45 hover:text-gold"
            >
              {open ? '▾' : '▸'}
            </button>
          ) : (
            <span className="w-6 shrink-0" />
          )}
          <button
            type="button"
            id={`atlas-${node.key}`}
            onClick={() => onSelect(node)}
            aria-current={selected ? 'true' : undefined}
            className="flex min-w-0 flex-1 items-center gap-1.5 py-1.5 pr-2 text-left text-sm"
          >
            <span aria-hidden>{node.place ? kindGlyph(node.place.kind) : node.key === 'mundo' ? '🌍' : contentGlyph(node.content)}</span>
            <span className={`truncate ${isMap && node.worldMap?.id === viewedMapId ? 'font-semibold' : ''}`}>{node.name}</span>
            {node.place?.hidden && <span className="shrink-0 text-[0.65rem] text-bone/40">oculto</span>}
            {node.place && node.place.id === world.currentLocationId ? (
              <span className="shrink-0 text-[0.65rem] text-sage">● inicio</span>
            ) : (
              node.board?.isActive && <span className="shrink-0 text-[0.65rem] text-sage">● en la mesa</span>
            )}
          </button>
        </div>
        {open && node.children.length > 0 && <ul>{node.children.map((child) => row(child, depth + 1))}</ul>}
      </li>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="p-2">
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar un lugar…"
          aria-label="Buscar un lugar"
          className="w-full rounded-sm border border-gold/20 bg-night-950 px-2 py-1.5 text-sm text-bone placeholder:text-bone/30 focus:border-gold focus:outline-none"
        />
      </div>
      <nav aria-label="Lugares del mundo" className="min-h-0 flex-1 overflow-y-auto px-1 pb-3">
        <ul>{row({ ...root, children: rows }, 0)}</ul>
        {searching && rows.length === 0 && looseRows.length === 0 && (
          <p className="px-3 py-2 text-xs text-bone/45">Ningún lugar se llama así.</p>
        )}
        {looseRows.length > 0 && (
          <>
            <p className="mt-4 px-2 text-[0.65rem] uppercase tracking-widest text-ochre/80">Sin colocar</p>
            <p className="px-2 pb-1 text-[0.65rem] text-bone/40">Arrástralo a un mapa para darle sitio.</p>
            <ul>{looseRows.map((node) => row(node, 0))}</ul>
          </>
        )}
      </nav>
    </div>
  );
}
