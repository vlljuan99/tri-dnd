import { useEffect, useRef, useState } from 'react';
import { api } from '../../../api.js';
import EventForm from '../../../components/EventForm.jsx';
import { triggerSummary } from '../../../lib/eventTargets.js';

// Eventos colgados de la sala seleccionada. El formulario va en un <dialog>
// modal: así un clic en otra sala no se lleva lo que se estaba escribiendo.
export default function RoomEvents({ campaignId, room }) {
  const [links, setLinks] = useState([]);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialogRef = useRef(null);
  const url = `/campaigns/${campaignId}/eventos`;

  const reload = async () => {
    const data = await api(url);
    setLinks(data.links.filter((link) => link.targetType === 'sala' && link.targetId === room.id));
  };
  useEffect(() => {
    reload().catch((e) => setError(e.message));
    // RoomPanel se monta de nuevo con cada sala
  }, []);
  useEffect(() => {
    if (creating) dialogRef.current?.showModal();
  }, [creating]);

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

  return (
    <div className="border-t border-gold/15 pt-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[0.65rem] uppercase tracking-widest text-bone/50">Eventos de la sala</p>
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="rounded-sm border border-gold/30 px-2 py-1 text-xs text-gold hover:bg-gold/10"
        >
          + Crear evento
        </button>
      </div>
      {error && !creating && <p className="mt-2 text-xs text-blood">{error}</p>}
      {links.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {links.map((link) => (
            <li key={link.id} className="flex items-center gap-2 rounded-sm border border-bone/10 px-2 py-1.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm text-bone">{link.event.name}</span>
                <span className="block text-xs text-bone/50">
                  {triggerSummary(link.event, 'sala')}
                  {link.fired && ' · ya disparado'}
                </span>
              </span>
              <button
                type="button"
                disabled={busy}
                aria-label={`Quitar «${link.event.name}» de la sala`}
                onClick={() => run(() => api(`${url}/${link.id}`, { method: 'DELETE' }))}
                className="px-1 text-xs text-bone/50 hover:text-blood disabled:opacity-40"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      {creating && (
        <dialog
          ref={dialogRef}
          aria-label={`Nuevo evento en «${room.name}»`}
          onClose={() => setCreating(false)}
          className="m-auto w-full max-w-md rounded-lg border border-gold/25 bg-night-900 p-4 text-bone backdrop:bg-black/60"
        >
          <h2 className="mb-3 font-display text-lg text-gold">Nuevo evento en «{room.name}»</h2>
          {error && <p className="mb-2 text-sm text-blood">{error}</p>}
          <EventForm
            roomId={room.id}
            busy={busy}
            onCancel={() => dialogRef.current.close()}
            onSave={(event, target) => run(async () => {
              await api(url, { method: 'POST', body: { event, ...target } });
              dialogRef.current?.close();
            })}
          />
        </dialog>
      )}
    </div>
  );
}
