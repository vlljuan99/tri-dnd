import { useState } from 'react';
import { Link } from 'react-router-dom';
import SaveStatus from '../../../components/SaveStatus.jsx';
import { useAutosave } from '../../../hooks/useAutosave.js';
import { LOCATION_KINDS } from '../../world-map/kinds.js';
import { contentOf, destinationsFor } from '../lib/tree.js';
import { ContentChoice, dangerButton, inputClass, labelClass, mainButton, MapSelect, plainButton } from './fields.jsx';

// El icono va aparte: el servidor lo cambia con el contenido, y reenviar uno
// antiguo al guardar el texto soltaría el mapa recién creado.
const bodyOf = (draft) => ({ name: draft.name.trim(), lore: draft.lore, hidden: draft.hidden });

// Todo lo de un lugar. Se guarda solo; `key` por lugar, para que al cambiar de
// uno a otro el desmontaje guarde lo pendiente.
export default function PlacePanel({
  campaignId, place, world, loose, templates, busy, registerGuard,
  onSave, onSetIcon, onSetContent, onMove, onDelete, onOpenMap, onMapSettings, onUseTemplate, onStart,
}) {
  const [more, setMore] = useState(false);
  const { draft, change, status, flush } = useAutosave({
    source: { name: place.name, lore: place.lore, hidden: place.hidden },
    snapshot: (value) => JSON.stringify(bodyOf(value)),
    validate: (value) => (value.name.trim() ? '' : 'el lugar necesita un nombre'),
    save: (value) => onSave(bodyOf(value)),
    registerGuard,
  });
  const content = contentOf(place);
  const isStart = world.currentLocationId === place.id;
  const start = world.maps.flatMap((map) => map.locations).find((candidate) => candidate.id === world.currentLocationId);
  const submap = world.maps.find((map) => map.id === place.targetMapId) ?? null;

  // Lo que se esté escribiendo se guarda antes de cambiar nada más
  const afterSaving = (action) => async (...args) => {
    if (await flush()) action(...args);
  };

  return (
    <div className="space-y-4">
      <div>
        <label className={labelClass} htmlFor="place-name">Nombre</label>
        <input id="place-name" maxLength={80} value={draft.name} onChange={(event) => change({ name: event.target.value })} className={inputClass} />
        <div className="mt-1"><SaveStatus status={status} /></div>
      </div>

      <ContentChoice value={content} onChange={afterSaving(onSetContent)} disabled={busy} />

      {content === 'tablero' && (
        <div className="space-y-2">
          <Link to={`/campanas/${campaignId}/editor?mapa=${place.mapId}&lugar=${place.id}`} className={mainButton}>
            {place.roomCount ? 'Editar el tablero →' : 'Dibujar el tablero →'}
          </Link>
          <p className="text-center text-xs text-bone/45">
            {place.mapName !== place.name && `«${place.mapName}» · `}
            {place.floorCount} {place.floorCount === 1 ? 'planta' : 'plantas'} · {place.roomCount} {place.roomCount === 1 ? 'sala' : 'salas'}
          </p>
        </div>
      )}
      {content === 'mapa' && submap && (
        <div className="space-y-2">
          <button type="button" onClick={() => onOpenMap(submap.id)} className={mainButton}>Abrir este mapa</button>
          <button type="button" onClick={() => onMapSettings(submap.id)} className={plainButton}>
            {submap.imageUrl ? 'Fondo y plantillas' : 'Ponerle un fondo'}
          </button>
          <p className="text-center text-xs text-bone/45">
            {submap.locations.length === 0
              ? 'Todavía no tiene lugares'
              : `${submap.locations.length} ${submap.locations.length === 1 ? 'lugar' : 'lugares'} dentro`}
          </p>
        </div>
      )}
      {content === 'descripcion' && (loose.length > 0 || templates.length > 0) && (
        <div>
          <label className={labelClass} htmlFor="place-reuse">O usa algo que ya tienes</label>
          <select
            id="place-reuse"
            value=""
            disabled={busy}
            className={inputClass}
            onChange={(event) => {
              const [type, id] = event.target.value.split(':');
              if (type === 'plantilla') afterSaving(onUseTemplate)(Number(id));
              else afterSaving(onSetContent)(type, { [type === 'mapa' ? 'worldMapId' : 'boardId']: Number(id) });
            }}
          >
            <option value="" disabled>Elegir…</option>
            {loose.length > 0 && (
              <optgroup label="Sin colocar">
                {loose.map((node) => (
                  <option key={node.key} value={`${node.content}:${(node.worldMap ?? node.board).id}`}>{node.name}</option>
                ))}
              </optgroup>
            )}
            {templates.length > 0 && (
              <optgroup label="Plantillas de mapas">
                {templates.map((template) => (
                  <option key={template.id} value={`plantilla:${template.id}`}>{template.name}</option>
                ))}
              </optgroup>
            )}
          </select>
        </div>
      )}

      {/* En un mapa se elige el sitio concreto de dentro */}
      {isStart ? (
        <p className="text-center text-sm text-sage">● El grupo empieza aquí</p>
      ) : (
        content !== 'mapa' && (
          <div>
            <button type="button" disabled={busy} onClick={afterSaving(onStart)} className={plainButton}>Empezar aquí</button>
            <p className="mt-1 text-center text-xs text-bone/45">
              {start ? `Ahora el grupo empieza en «${start.name}».` : 'El grupo aparecerá aquí al abrir la mesa.'}
            </p>
          </div>
        )
      )}

      <div>
        <label className={labelClass} htmlFor="place-lore">Lo que lee el grupo al llegar</label>
        <textarea id="place-lore" rows={5} maxLength={5000} value={draft.lore} onChange={(event) => change({ lore: event.target.value })} className={`${inputClass} resize-y`} />
      </div>

      <label className="flex items-start gap-2 text-sm text-bone/80">
        <input type="checkbox" className="mt-0.5" checked={draft.hidden} onChange={(event) => change({ hidden: event.target.checked })} />
        <span>
          Oculto para los jugadores
          <span className="block text-xs text-bone/45">Aparece cuando el grupo llega aquí.</span>
        </span>
      </label>

      <div className="border-t border-gold/15 pt-3">
        <button type="button" aria-expanded={more} onClick={() => setMore((open) => !open)} className="text-sm text-gold/80 hover:text-gold">
          {more ? '▾' : '▸'} Más opciones
        </button>
        {more && (
          <div className="mt-3 space-y-3">
            <MapSelect
              id="place-parent"
              label="Está en"
              value={place.worldMapId}
              options={destinationsFor(world, place.targetMapId)}
              onChange={afterSaving(onMove)}
              disabled={busy}
            />
            {content !== 'mapa' && (
              <div>
                <label className={labelClass} htmlFor="place-kind">Icono en el mapa</label>
                <select id="place-kind" value={place.kind} disabled={busy} onChange={(event) => onSetIcon(event.target.value)} className={inputClass}>
                  {LOCATION_KINDS.map((kind) => (
                    <option key={kind.value} value={kind.value}>{kind.glyph} {kind.label}</option>
                  ))}
                </select>
              </div>
            )}
            <button type="button" disabled={busy} onClick={onDelete} className={dangerButton}>Borrar lugar</button>
          </div>
        )}
      </div>
    </div>
  );
}
