import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../../api.js';
import ConfirmationDialog from '../../../components/ConfirmationDialog.jsx';
import { StepNav } from '../../taller/components/StepShell.jsx';
import { useBoardActivation } from '../../taller/hooks/useBoardActivation.jsx';
import RoutePanel from '../../world-map/components/RoutePanel.jsx';
import WorldMapSettings from '../../world-map/components/WorldMapSettings.jsx';
import { useAtlas } from '../hooks/useAtlas.js';
import { buildAtlasTree, contentOf, destinationsFor, pathTo, routesOf } from '../lib/tree.js';
import { WORLD_BACKDROPS } from '../../../../../shared/worldBackdrops.mjs';
import AtlasCanvas from './AtlasCanvas.jsx';
import AtlasTree from './AtlasTree.jsx';
import { dangerButton, mainButton, MapSelect, plainButton } from './fields.jsx';
import NewPlaceForm from './NewPlaceForm.jsx';
import PlacePanel from './PlacePanel.jsx';

const isIncluded = (url) => WORLD_BACKDROPS.some((backdrop) => backdrop.url === url);

const paneTab = (active) =>
  `flex-1 rounded-sm px-3 py-1.5 text-sm ${active ? 'bg-gold text-night-950' : 'text-bone/60'}`;
const toolButton = (active) =>
  `rounded-sm border px-2.5 py-1 text-sm ${
    active ? 'border-gold bg-gold/15 text-gold' : 'border-gold/25 text-gold/80 hover:border-gold hover:text-gold'
  }`;

// Atlas: el mundo, sus regiones y sus tableros en una sola pantalla. A la
// izquierda el árbol de lugares, en medio el mapa del nivel abierto y a la
// derecha lo que esté seleccionado.
export default function AtlasStep({ progress }) {
  const { id } = useParams();
  const campaignId = Number(id);
  const [searchParams] = useSearchParams();
  const { world, maps: boards } = progress;
  const atlas = useAtlas(campaignId, progress);

  const allPlaces = world?.maps.flatMap((map) => map.locations) ?? [];
  // La dirección abre un lugar o un mapa concretos: al volver del editor de
  // tableros o al venir de la mesa.
  const [selection, setSelection] = useState(() => {
    const placeId = Number(searchParams.get('lugar'));
    return placeId ? { type: 'lugar', id: placeId } : null;
  });
  const [mapId, setMapId] = useState(() => {
    const place = allPlaces.find((candidate) => candidate.id === Number(searchParams.get('lugar')));
    return place?.worldMapId ?? (Number(searchParams.get('mapa')) || null);
  });
  const [view, setView] = useState('mapa'); // mapa | rutas | ajustes
  const [routeStartId, setRouteStartId] = useState(null);
  const [draftPoint, setDraftPoint] = useState(null);
  const [pane, setPane] = useState('mapa'); // solo en pantallas estrechas
  const [confirmation, setConfirmation] = useState(null);
  const [templates, setTemplates] = useState([]);

  const loadTemplates = () =>
    api('/plantillas?tipo=ciudad').then((data) => setTemplates(data.templates)).catch(() => {});
  useEffect(() => {
    loadTemplates();
  }, []);

  // Cierra la confirmación tanto si sale bien como si no: el fallo se ve arriba
  const settle = (promise) =>
    promise.then(
      (result) => {
        setConfirmation(null);
        return result ?? {};
      },
      () => {
        setConfirmation(null);
        return null;
      }
    );
  const [activating, setActivating] = useState(false);
  const [activationError, setActivationError] = useState('');
  const { requestActivation, requestStart, activationDialog } = useBoardActivation({
    progress,
    busy: activating,
    run: async (action) => {
      setActivating(true);
      setActivationError('');
      try {
        const result = await action();
        // Llevar un tablero a la mesa también puede colocar al grupo
        if (result.world) progress.updateResource('world', result.world);
        else await progress.refreshResource('world');
        await progress.refreshResource('maps');
        return result;
      } catch (error) {
        setActivationError(error.message);
        return null;
      } finally {
        setActivating(false);
      }
    },
  });

  if (!world) {
    return <p className="p-6 text-bone/50">No se pudo cargar el mundo. Vuelve a entrar en este paso.</p>;
  }

  const map = world.maps.find((candidate) => candidate.id === mapId) ?? world.maps.find((candidate) => candidate.isRoot);
  if (!map) {
    // Campañas antiguas sin mapa raíz: nace con el primer lugar
    return (
      <div className="mx-auto w-full max-w-sm p-6">
        <h2 className="mb-4 font-display text-xl text-gold">Tu primer lugar</h2>
        {atlas.error && <p className="mb-3 text-sm text-blood">{atlas.error}</p>}
        <NewPlaceForm mapName="Mapa de mundo" busy={atlas.busy} onCreate={(body) => settle(atlas.createPlace(body))} />
      </div>
    );
  }

  const busy = atlas.busy || activating;
  const { loose } = buildAtlasTree(world, boards);
  const place = selection?.type === 'lugar' ? allPlaces.find((candidate) => candidate.id === selection.id) : null;
  const route = selection?.type === 'ruta' ? map.routes.find((candidate) => candidate.id === selection.id) : null;
  const looseNode = selection?.type === 'suelto' ? loose.find((node) => node.key === selection.key) : null;
  const path = pathTo(world, map.id);
  const creating = selection?.type === 'nuevo';
  const showSettings = view === 'ajustes';

  function openMap(nextMapId, nextSelection = null) {
    setMapId(nextMapId);
    setSelection(nextSelection);
    setView('mapa');
    setRouteStartId(null);
    setDraftPoint(null);
  }

  function selectNode(node) {
    setPane('mapa');
    if (node.place) openMap(node.worldMap?.id ?? node.place.worldMapId, { type: 'lugar', id: node.place.id });
    else if (node.key === 'mundo') openMap(node.worldMap.id);
    else openMap(node.worldMap?.id ?? map.id, { type: 'suelto', key: node.key });
  }

  async function createPlace(body) {
    const result = await settle(atlas.createPlace({ ...body, mapId: map.id, ...draftPoint }));
    if (result?.locationId) openMap(map.id, { type: 'lugar', id: result.locationId });
  }

  // Algo sin colocar pasa a ser un lugar del mapa elegido
  async function placeLoose(node, targetMapId) {
    const target = node.worldMap ? { worldMapId: node.worldMap.id } : { boardId: node.board.id };
    const result = await settle(
      atlas.createPlace({ name: node.name, contenido: node.content, mapId: targetMapId, ...target })
    );
    if (result?.locationId) openMap(targetMapId, { type: 'lugar', id: result.locationId });
  }

  function movePlace(moved, targetMapId) {
    const move = () =>
      settle(atlas.movePlace(moved.id, targetMapId)).then(
        (result) => result && openMap(targetMapId, { type: 'lugar', id: moved.id })
      );
    const lost = routesOf(world, moved).length;
    if (!lost) return move();
    const target = world.maps.find((candidate) => candidate.id === targetMapId);
    return setConfirmation({
      title: `Mover «${moved.name}»`,
      eyebrow: 'Se pierden rutas',
      description: `Irá a «${target.name}» con todo lo que contiene.`,
      detail:
        lost === 1
          ? 'Se quitará la ruta que lo unía a otro lugar de este mapa, con sus eventos.'
          : `Se quitarán las ${lost} rutas que lo unían a otros lugares de este mapa, con sus eventos.`,
      confirmLabel: 'Mover',
      onConfirm: move,
    });
  }

  function changeContent(contenido, target) {
    const apply = () => settle(atlas.setContent(place.id, { contenido, ...target }));
    const current = contentOf(place);
    if (current === contenido) return undefined;
    if (current === 'descripcion') return apply();
    const toMap = current === 'tablero' && contenido === 'mapa';
    return setConfirmation({
      title: `Cambiar «${place.name}»`,
      eyebrow: 'No se borra nada',
      tone: 'warning',
      description: toMap
        ? 'Pasará a ser un mapa donde añadir más lugares.'
        : `${current === 'mapa' ? 'Su mapa, con todos sus lugares,' : 'Su tablero'} quedará en «Sin colocar» por si lo quieres usar en otro sitio.`,
      detail: toMap ? `El tablero «${place.mapName}» será el primer lugar de ese mapa.` : null,
      confirmLabel: 'Cambiar',
      onConfirm: apply,
    });
  }

  function deletePlace() {
    const kept = { mapa: 'Su mapa y los lugares que tiene dentro quedarán', tablero: 'Su tablero quedará' }[contentOf(place)];
    setConfirmation({
      title: `Borrar «${place.name}»`,
      description: 'Se borrarán su descripción, sus rutas y los eventos colgados de él.',
      detail: kept ? `${kept} en «Sin colocar».` : null,
      confirmLabel: 'Borrar lugar',
      onConfirm: () => settle(atlas.deletePlace(place.id)).then((result) => result && openMap(place.worldMapId)),
    });
  }

  function deleteMap(target) {
    const parentId = target.parent?.mapId ?? world.rootMapId;
    setConfirmation({
      title: `Borrar el mapa «${target.name}»`,
      description: 'Se borrarán su imagen, sus lugares y sus rutas.',
      detail: 'Los tableros y mapas de esos lugares quedarán en «Sin colocar».',
      confirmLabel: 'Borrar mapa',
      onConfirm: () => settle(atlas.deleteMap(target.id)).then((result) => result && openMap(parentId)),
    });
  }

  function deleteBoard(board) {
    setConfirmation({
      title: `Borrar «${board.name}»`,
      description: 'Se eliminarán todas sus plantas, salas, puertas y marcadores. Esta acción no se puede deshacer.',
      detail: board.isActive ? 'Este es el tablero activo: la mesa se quedará sin mapa.' : null,
      confirmLabel: 'Borrar tablero',
      onConfirm: () => settle(atlas.deleteBoard(board.id)).then(() => setSelection(null)),
    });
  }

  async function connect(location) {
    if (!routeStartId || routeStartId === location.id) {
      setRouteStartId(routeStartId ? null : location.id);
      setSelection(null);
      return;
    }
    const known = new Set(map.routes.map((candidate) => candidate.id));
    const result = await settle(
      atlas.createRoute({ worldMapId: map.id, fromLocationId: routeStartId, toLocationId: location.id })
    );
    setRouteStartId(null);
    const created = result?.world?.maps
      .find((candidate) => candidate.id === map.id)
      ?.routes.find((candidate) => !known.has(candidate.id));
    if (created) setSelection({ type: 'ruta', id: created.id });
  }

  let panel = null;
  if (creating) {
    panel = {
      title: 'Nuevo lugar',
      body: <NewPlaceForm mapName={map.name} hasPoint={Boolean(draftPoint)} busy={busy} onCreate={createPlace} />,
    };
  } else if (place) {
    panel = {
      title: place.name,
      body: (
        <PlacePanel
          key={place.id}
          campaignId={campaignId}
          place={place}
          world={world}
          // Un mapa suelto que contiene este lugar no puede ir dentro de él
          loose={loose.filter((node) => !node.worldMap || !pathTo(world, place.worldMapId).includes(node.worldMap))}
          templates={templates}
          busy={busy}
          registerGuard={progress.registerLeaveGuard}
          onSave={(body) => atlas.savePlace(place.id, body, body.name !== place.name)}
          onSetIcon={(kind) => settle(atlas.savePlace(place.id, { kind }))}
          onSetContent={changeContent}
          onMove={(targetMapId) => movePlace(place, targetMapId)}
          onDelete={deletePlace}
          onOpenMap={(target) => openMap(target, selection)}
          onMapSettings={(target) => {
            openMap(target, selection);
            setView('ajustes');
          }}
          onUseTemplate={(templateId) => settle(atlas.placeTemplate(place.id, templateId))}
          onStart={() => requestStart(place)}
        />
      ),
    };
  } else if (route) {
    panel = {
      title: 'Ruta',
      body: (
        <RoutePanel
          key={route.id}
          route={route}
          locations={map.locations}
          busy={busy}
          registerGuard={progress.registerLeaveGuard}
          onSave={(body) => atlas.saveRoute(route.id, body)}
          onReverse={() => settle(atlas.saveRoute(route.id, { reverse: true }))}
          onDelete={() =>
            setConfirmation({
              title: 'Borrar esta ruta',
              description: 'También se quitarán los eventos colgados de ella.',
              confirmLabel: 'Borrar ruta',
              onConfirm: () => settle(atlas.deleteRoute(route.id)).then(() => setSelection(null)),
            })
          }
        />
      ),
    };
  } else if (looseNode) {
    panel = {
      title: looseNode.name,
      body: (
        <div className="space-y-3">
          <p className="text-sm text-bone/60">
            {looseNode.worldMap ? 'Este mapa' : 'Este tablero'} no está en ningún lugar del mundo todavía.
          </p>
          <MapSelect
            id="loose-target"
            label="Colocarlo en"
            value=""
            options={[{ id: '', label: 'Elegir mapa…' }, ...destinationsFor(world, looseNode.worldMap?.id)]}
            onChange={(targetMapId) => targetMapId && placeLoose(looseNode, targetMapId)}
            disabled={busy}
          />
          {looseNode.board && (
            <>
              <Link to={`/campanas/${campaignId}/editor?mapa=${looseNode.board.id}`} className={mainButton}>
                Editar el tablero →
              </Link>
              {looseNode.board.isActive ? (
                <p className="text-center text-xs text-sage">● Está en la mesa</p>
              ) : (
                <button type="button" disabled={busy} onClick={() => requestActivation(looseNode.board)} className={plainButton}>
                  Llevar a la mesa
                </button>
              )}
            </>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => (looseNode.board ? deleteBoard(looseNode.board) : deleteMap(looseNode.worldMap))}
            className={dangerButton}
          >
            Borrar {looseNode.board ? 'tablero' : 'mapa'}
          </button>
        </div>
      ),
    };
  }

  const error = atlas.error || activationError;
  const hint = creating
    ? null
    : view === 'rutas'
      ? routeStartId
        ? 'Ahora pulsa el otro extremo.'
        : 'Pulsa dos lugares para unirlos, o una ruta para editarla.'
      : map.locations.length === 0
        ? 'Este mapa está vacío. Añade su primer lugar.'
        : 'Arrastra un lugar para recolocarlo. Doble clic en una región para entrar.';

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 gap-1 border-b border-gold/15 p-1 lg:hidden">
        <button type="button" onClick={() => setPane('lugares')} aria-pressed={pane === 'lugares'} className={paneTab(pane === 'lugares')}>Lugares</button>
        <button type="button" onClick={() => setPane('mapa')} aria-pressed={pane === 'mapa'} className={paneTab(pane === 'mapa')}>Mapa</button>
      </div>
      <div className="flex min-h-0 flex-1">
        <section
          aria-label="Lugares"
          className={`${pane === 'lugares' ? 'flex' : 'hidden'} min-h-0 w-full flex-col bg-night-900/40 lg:flex lg:w-60 lg:shrink-0 lg:border-r lg:border-gold/15`}
        >
          <AtlasTree
            world={world}
            boards={boards}
            selectedKey={place ? `lugar-${place.id}` : looseNode?.key ?? (map.isRoot ? 'mundo' : `mapa-${map.id}`)}
            viewedMapId={map.id}
            onSelect={selectNode}
            onDrop={(node, targetMapId) => (node.place ? movePlace(node.place, targetMapId) : placeLoose(node, targetMapId))}
          />
          <StepNav progress={progress} stepId="atlas" className="border-t border-gold/15 p-2" />
        </section>

        <section aria-label="Mapa" className={`${pane === 'mapa' ? 'flex' : 'hidden'} min-h-0 min-w-0 flex-1 flex-col lg:flex`}>
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-gold/15 px-3 py-2">
            <nav aria-label="Camino hasta este mapa" className="mr-auto flex min-w-0 flex-wrap items-center gap-1 text-sm">
              {path.map((step, index) => (
                <span key={step.id} className="flex items-center gap-1">
                  {index > 0 && <span className="text-bone/30">›</span>}
                  {step.id === map.id ? (
                    <h2 className="font-display text-base text-gold">{step.name}</h2>
                  ) : (
                    <button type="button" onClick={() => openMap(step.id)} className="text-bone/60 underline decoration-bone/30 hover:text-gold">
                      {step.name}
                    </button>
                  )}
                </span>
              ))}
            </nav>
            {showSettings ? (
              <button type="button" onClick={() => setView('mapa')} className={toolButton(false)}>← Volver al mapa</button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    openMap(map.id, creating ? null : { type: 'nuevo' });
                  }}
                  className="rounded-sm bg-gold px-3 py-1 font-display text-sm text-night-950 hover:bg-gold/90"
                >
                  {creating ? 'Cancelar' : '+ Nuevo lugar'}
                </button>
                {map.locations.length > 1 && (
                  <button
                    type="button"
                    aria-pressed={view === 'rutas'}
                    onClick={() => {
                      const next = view === 'rutas' ? 'mapa' : 'rutas';
                      openMap(map.id);
                      setView(next);
                    }}
                    className={toolButton(view === 'rutas')}
                  >
                    Rutas
                  </button>
                )}
                <button type="button" onClick={() => setView('ajustes')} className={toolButton(false)}>
                  {map.imageUrl ? 'Fondo y plantillas' : 'Ponerle un fondo'}
                </button>
              </>
            )}
          </div>
          {error && <p role="alert" className="bg-blood/10 px-3 py-1.5 text-sm text-blood">{error}</p>}
          <div className="relative flex min-h-0 flex-1">
            {showSettings ? (
              <WorldMapSettings
                key={map.id}
                map={map}
                busy={busy}
                templates={templates}
                onUpload={(target, file) => settle(atlas.uploadImage(target, file))}
                onRemoveImage={() =>
                  setConfirmation({
                    title: `Quitar la imagen de «${map.name}»`,
                    description: 'Sus lugares se conservarán.',
                    confirmLabel: 'Quitar imagen',
                    onConfirm: () => settle(atlas.removeImage(map.id)),
                  })
                }
                onUseBackdrop={(target, backdrop) => {
                  const apply = () => settle(atlas.setBackdrop(target, backdrop.id));
                  if (!map.imageUrl || isIncluded(map.imageUrl)) return apply();
                  return setConfirmation({
                    title: `Usar el fondo «${backdrop.name}»`,
                    description: 'Sustituirá la imagen actual de este mapa. Sus lugares se quedan donde están.',
                    confirmLabel: 'Cambiar fondo',
                    onConfirm: apply,
                  });
                }}
                onGenerate={(target, body) => settle(atlas.generateImage(target, body))}
                onRename={(target, name) => settle(atlas.renameMap(target, name))}
                onDelete={() => deleteMap(map)}
                onSaveTemplate={(target) => atlas.saveTemplate(target).then(loadTemplates)}
                onApplyTemplate={(template) =>
                  setConfirmation({
                    title: `Aplicar «${template.name}»`,
                    description: `Sustituirá la imagen, los lugares y las rutas de «${map.name}».`,
                    detail: 'Los tableros y mapas de los lugares actuales quedarán en «Sin colocar».',
                    confirmLabel: 'Aplicar plantilla',
                    onConfirm: () => settle(atlas.applyTemplate(map.id, template.id)),
                  })
                }
              />
            ) : (
              <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                <AtlasCanvas
                  key={map.id}
                  map={map}
                  mode={creating ? 'nuevo' : view === 'rutas' ? 'rutas' : 'lugares'}
                  selectedId={place?.id}
                  startId={world.currentLocationId}
                  selectedRouteId={route?.id}
                  routeStartId={routeStartId}
                  draftPoint={creating ? draftPoint : null}
                  onPickPoint={setDraftPoint}
                  onSelect={(location) => setSelection({ type: 'lugar', id: location.id })}
                  onOpen={(location) => location.targetMapId && openMap(location.targetMapId, { type: 'lugar', id: location.id })}
                  onMovePin={(locationId, point) => settle(atlas.placePin(locationId, point))}
                  onRoutePin={connect}
                  onSelectRoute={(routeId) => setSelection({ type: 'ruta', id: routeId })}
                />
                {hint && <p className="shrink-0 px-3 pb-3 text-center text-xs text-bone/50">{hint}</p>}
              </div>
            )}
            {panel && !showSettings && (
              <aside
                aria-label={panel.title}
                className="absolute inset-x-0 bottom-0 z-30 max-h-[55%] overflow-y-auto border-t border-gold/25 bg-night-900 shadow-2xl shadow-black/40 md:inset-x-auto md:inset-y-0 md:right-0 md:max-h-none md:w-80 md:border-l md:border-t-0 xl:static xl:shrink-0 xl:shadow-none"
              >
                <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-gold/15 bg-night-900 px-3 py-2">
                  <p className="truncate font-display text-base text-gold">{panel.title}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelection(null);
                      setDraftPoint(null);
                    }}
                    aria-label="Cerrar panel"
                    className="rounded-sm px-2 py-1 text-bone/60 hover:bg-bone/5 hover:text-bone"
                  >
                    ✕
                  </button>
                </div>
                <div className="p-3">{panel.body}</div>
              </aside>
            )}
          </div>
        </section>
      </div>
      {activationDialog}
      <ConfirmationDialog
        open={Boolean(confirmation)}
        busy={busy}
        {...confirmation}
        onCancel={() => setConfirmation(null)}
      />
    </div>
  );
}
