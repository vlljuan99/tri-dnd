import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useDialog } from '../hooks/useDialog.jsx';
import { resolveTarget, triggerSummary } from '../lib/eventTargets.js';
import EventForm, { EventTargetFields, inputClass, labelClass } from './EventForm.jsx';

// Eventos del DM (Fases 18/19) en la gestión de la campaña: biblioteca
// reutilizable (crear/editar/borrar) y enlaces a esta campaña (toda la
// campaña, una sala, un marcador, una ubicación o una ruta del mundo). Los
// disparadores automáticos ('rondas', 'revelar' — que en una ubicación/ruta
// significa "al viajar") publican un mensaje de sistema en el chat al
// cumplirse; los 'manual' son recordatorios a la vista del DM.

const NO_TARGETS = { rooms: [], tokens: [], locations: [], routes: [] };

export default function CampaignEventsPanel({
  campaignId,
  campaignData = null,
  refreshCampaignData = null,
  allowWorldLocations = true,
  registerGuard = null,
}) {
  const { ask, dialog } = useDialog();
  const [events, setEvents] = useState([]);
  const [links, setLinks] = useState(() => campaignData?.links ?? []);
  const [targets, setTargets] = useState(() => campaignData?.targets ?? NO_TARGETS);
  const [editing, setEditing] = useState(null); // null | 'new' | event
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Formulario de enlace: qué evento y dónde
  const [linkEventId, setLinkEventId] = useState('');
  const [linkTarget, setLinkTarget] = useState({ type: 'campana', id: '' });

  function applyCampaignData(data) {
    if (!data) return;
    setLinks(data.links ?? []);
    setTargets(data.targets ?? NO_TARGETS);
  }

  async function reload() {
    const campaignRequest = refreshCampaignData
      ? refreshCampaignData()
      : api(`/campaigns/${campaignId}/eventos`);
    const [{ events: loadedEvents }, loadedCampaignData] = await Promise.all([
      api('/eventos'),
      campaignRequest,
    ]);
    setEvents(loadedEvents);
    applyCampaignData(loadedCampaignData);
  }

  useEffect(() => {
    setError('');
    api('/eventos')
      .then(({ events: loadedEvents }) => setEvents(loadedEvents))
      .catch((loadError) => setError(loadError.message));
    // Normalmente TallerLayout ya trajo estos enlaces para calcular el
    // progreso. Solo reintentamos el endpoint si aquella carga falló.
    if (!campaignData) {
      api(`/campaigns/${campaignId}/eventos`)
        .then(applyCampaignData)
        .catch((loadError) => setError(loadError.message));
    }
  }, [campaignId]);

  useEffect(() => {
    applyCampaignData(campaignData);
  }, [campaignData]);

  async function run(action) {
    setBusy(true);
    setError('');
    try {
      await action();
      await reload();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const saveEvent = (event, target) =>
    run(async () => {
      if (editing === 'new') await api(`/campaigns/${campaignId}/eventos`, { method: 'POST', body: { event, ...target } });
      else await api(`/eventos/${editing.id}`, { method: 'PUT', body: event });
      setEditing(null);
    });

  const deleteEvent = async (event) => {
    const accepted = await ask({
      title: `Borrar «${event.name}»`,
      description: 'Se borrará de tu biblioteca y de todos los sitios donde esté colgado.',
      confirmLabel: 'Borrar evento',
    });
    if (!accepted) return;
    run(() => api(`/eventos/${event.id}`, { method: 'DELETE' }));
  };

  // Solo se ofrecen los sitios donde el evento elegido puede saltar
  const linkTrigger = events.find((event) => event.id === Number(linkEventId))?.triggerKind;
  const where = resolveTarget(linkTarget, linkTrigger, targets, { allowWorldLocations });

  const addLink = () =>
    run(() =>
      api(`/campaigns/${campaignId}/eventos`, {
        method: 'POST',
        body: { eventId: Number(linkEventId), targetType: where.type, targetId: where.id },
      })
    );

  return (
    <section>
      {dialog}
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-display text-lg tracking-wide text-gold">Eventos y efectos</h2>
        <button
          onClick={() => setEditing('new')}
          className="rounded-sm bg-gold px-3 py-1.5 font-display text-sm tracking-wide text-night-950 hover:bg-gold/90"
        >
          + Crear evento
        </button>
      </div>
      <p className="mb-3 text-xs text-bone/50">
        {allowWorldLocations
          ? 'Pasivas y consecuencias reutilizables (ej.: «oscuridad total: −1 a percepción»). Al crearlos eliges cuándo y dónde, y quedan activos; los de rondas, revelado y viaje saltan solos como mensaje en el chat.'
          : 'Pasivas y consecuencias reutilizables (ej.: «oscuridad total: −1 a percepción»). Al crearlos eliges cuándo y dónde, y quedan activos; los de rondas y revelado saltan solos como mensaje en el chat.'}
      </p>

      {error && <p className="mb-3 text-sm text-blood">{error}</p>}
      {editing && (
        <div className="mb-4">
          <EventForm
            key={editing === 'new' ? 'new' : editing.id}
            initial={editing === 'new' ? null : editing}
            targets={targets}
            busy={busy}
            allowWorldLocations={allowWorldLocations}
            registerGuard={registerGuard}
            onSave={saveEvent}
            onCancel={() => setEditing(null)}
          />
        </div>
      )}

      {/* Biblioteca de eventos */}
      {events.length === 0 ? (
        <p className="mb-4 text-xs italic text-bone/40">Sin eventos todavía: crea el primero arriba.</p>
      ) : (
        <ul className="mb-4 space-y-1.5">
          {events.map((event) => (
            <li key={event.id} className="flex items-center gap-3 rounded-sm border border-bone/10 bg-night-900/60 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-bone">
                  {event.name}
                  {event.hidden && <span className="ml-1.5 text-[0.6rem] uppercase tracking-widest text-bone/40">oculto</span>}
                </p>
                <p className="truncate text-xs text-bone/50">
                  {triggerSummary(event)}
                  {event.effect ? ` · ${event.effect}` : ''}
                </p>
              </div>
              <button onClick={() => setEditing(event)} className="rounded-sm border border-bone/25 px-2 py-1 text-xs text-bone/70 hover:border-gold hover:text-gold">
                Editar
              </button>
              <button onClick={() => deleteEvent(event)} disabled={busy} className="rounded-sm border border-blood/40 px-2 py-1 text-xs text-blood hover:bg-blood/10 disabled:opacity-40">
                Borrar
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Reutilizar un evento que ya existe */}
      {events.length > 0 && (
        <div className="mb-4 flex flex-wrap items-end gap-2 rounded-sm border border-gold/15 bg-night-950/40 p-3">
          <p className="w-full text-xs text-bone/50">Reutiliza un evento que ya tienes en otro sitio:</p>
          <label className="block">
            <span className={labelClass}>Evento</span>
            <select className={inputClass} value={linkEventId} onChange={(e) => setLinkEventId(e.target.value)}>
              <option value="">— elegir —</option>
              {events.map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </select>
          </label>
          <EventTargetFields where={where} targets={targets} onChange={setLinkTarget} />
          <button
            onClick={addLink}
            disabled={busy || !linkEventId || !where.ready}
            className="rounded-sm border border-gold/30 px-3 py-1.5 text-sm text-gold hover:bg-gold/10 disabled:opacity-40"
          >
            Colgar en la campaña
          </button>
        </div>
      )}

      {/* Enlaces activos */}
      <h3 className="mb-2 font-display text-sm uppercase tracking-widest text-gold/70">En esta campaña</h3>
      {links.length === 0 ? (
        <p className="text-xs italic text-bone/40">Nada colgado todavía.</p>
      ) : (
        <ul className="space-y-1.5">
          {links.map((link) => (
            <li key={link.id} className="flex items-center gap-3 rounded-sm border border-bone/10 bg-night-900/60 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-bone">
                  {link.event.name} <span className="text-bone/40">→</span>{' '}
                  <span className="text-bone/70">{link.targetName}</span>
                </p>
                <p className="text-xs text-bone/50">
                  {triggerSummary(link.event, link.targetType)}
                  {link.fired && ' · ya disparado'}
                  {link.lastFiredRound != null && ` · última ronda ${link.lastFiredRound}`}
                </p>
                {link.canFire === false && (
                  <p className="mt-0.5 text-xs text-ochre">
                    ⚠ Aquí no saltará nunca. Quítalo y cuélgalo{' '}
                    {link.event.triggerKind === 'revelar'
                      ? allowWorldLocations
                        ? 'de una sala, una ubicación o una ruta.'
                        : 'de una sala.'
                      : 'de la campaña, una sala, un marcador o una ubicación.'}
                  </p>
                )}
              </div>
              {(link.fired || link.lastFiredRound != null) && (
                <button
                  onClick={() => run(() => api(`/campaigns/${campaignId}/eventos/${link.id}/rearmar`, { method: 'POST' }))}
                  disabled={busy}
                  className="rounded-sm border border-sage/60 px-2 py-1 text-xs text-sage hover:bg-sage/10 disabled:opacity-40"
                >
                  Rearmar
                </button>
              )}
              <button
                onClick={() => run(() => api(`/campaigns/${campaignId}/eventos/${link.id}`, { method: 'DELETE' }))}
                disabled={busy}
                className="rounded-sm border border-blood/40 px-2 py-1 text-xs text-blood hover:bg-blood/10 disabled:opacity-40"
              >
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
