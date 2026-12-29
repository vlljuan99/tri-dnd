import SaveStatus from '../../../components/SaveStatus.jsx';
import { useAutosave } from '../../../hooks/useAutosave.js';

const inputClass =
  'w-full rounded-sm border border-gold/20 bg-night-950 px-2 py-1.5 text-sm text-bone focus:border-gold focus:outline-none';
const labelClass = 'mb-1 block text-xs text-bone/60';

const bodyOf = (draft) => ({ cost: Number(draft.cost), label: draft.label.trim(), oneWay: draft.oneWay });

// Inspector de una ruta. El orden de los extremos define el sentido cuando es
// de solo ida; invertirlo no recrea la ruta ni pierde su coste.
export default function RoutePanel({ route, locations, busy, registerGuard, onSave, onReverse, onDelete }) {
  const { draft, change, status, flush } = useAutosave({
    source: { cost: route.cost, label: route.label ?? '', oneWay: route.oneWay },
    snapshot: (value) => JSON.stringify(bodyOf(value)),
    validate: (value) => {
      const cost = Number(value.cost);
      return Number.isInteger(cost) && cost >= 1 && cost <= 3650 ? '' : 'las jornadas van de 1 a 3650';
    },
    save: (value) => onSave(bodyOf(value)),
    registerGuard,
  });
  const from = locations.find((location) => location.id === route.fromLocationId);
  const to = locations.find((location) => location.id === route.toLocationId);

  return (
    <div className="space-y-4">
      <div>
        <p className="font-display text-sm text-gold">
          {from?.name ?? 'Origen'} {draft.oneWay ? '→' : '↔'} {to?.name ?? 'Destino'}
        </p>
        <SaveStatus status={status} />
      </div>

      <div>
        <label className={labelClass} htmlFor="route-label">Nombre opcional</label>
        <input
          id="route-label"
          className={inputClass}
          value={draft.label}
          maxLength={120}
          onChange={(event) => change({ label: event.target.value })}
          placeholder="Camino viejo, paso del norte…"
        />
      </div>

      <div>
        <label className={labelClass} htmlFor="route-cost">Jornadas de viaje</label>
        <input
          id="route-cost"
          className={inputClass}
          type="number"
          min="1"
          max="3650"
          step="1"
          value={draft.cost}
          onChange={(event) => change({ cost: event.target.value })}
        />
        <p className="mt-1 text-xs text-bone/45">Se suman al reloj de campaña cada vez que el grupo la recorre.</p>
      </div>

      <label className="flex items-start gap-2 text-sm text-bone/80">
        <input className="mt-0.5" type="checkbox" checked={draft.oneWay} onChange={(event) => change({ oneWay: event.target.checked })} />
        <span>
          Solo de ida
          <span className="block text-xs text-bone/45">De {from?.name} hacia {to?.name}.</span>
        </span>
      </label>

      {route.oneWay && (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            if (await flush()) onReverse();
          }}
          className="w-full rounded-sm border border-sage/50 px-3 py-1.5 text-sm text-sage hover:bg-sage/10 disabled:opacity-40"
        >
          Invertir sentido
        </button>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={onDelete}
        className="w-full rounded-sm border border-blood/40 px-3 py-1.5 text-sm text-blood hover:bg-blood/10 disabled:opacity-40"
      >
        Borrar ruta
      </button>
    </div>
  );
}
