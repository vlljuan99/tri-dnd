import { useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
import { availableSlotsFor, SLOT_LABELS } from '../../lib/equipment.js';
import { compareEquip, suggestedSlot } from '../../lib/equipmentCompare.js';
import Modal from '../level-up/Modal.jsx';
import './interior.css';

const COST = {
  gratis: 'Gasta tu interacción gratuita con objetos de este turno.',
  accion: 'Gasta la acción de este turno.',
};
const TREND = { mejor: ['▲', 'mejora'], peor: ['▼', 'empeora'] };

function Comparison({ char, item, slot }) {
  const { current, rows } = compareEquip(char, item, slot);
  return (
    <table className="interior-compare">
      <caption className="sr-only">Comparación en {SLOT_LABELS[slot]}</caption>
      <thead>
        <tr>
          <td />
          <th scope="col"><small>Ahora</small>{current?.name ?? 'Vacía'}</th>
          <th scope="col"><small>Después</small>{item.name}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ label, from, to, better }) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            <td>{from}</td>
            <td data-trend={better ?? undefined}>
              {to}
              {better && <><span aria-hidden="true"> {TREND[better][0]}</span><span className="sr-only"> ({TREND[better][1]})</span></>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Antes de cambiar el equipo: compara, dice qué se saca, qué se guarda y qué
 * cuesta. `request` es { item, slot } (slot null = guardar) o { favorite }.
 * Cancelar no toca nada. Un rechazo se queda a la vista en el propio diálogo.
 */
export default function EquipDialog({ char, request, beforeEquip, onDone, onClose }) {
  const { item, favorite } = request;
  const slots = item && request.slot !== null ? availableSlotsFor(item) : [];
  const [slot, setSlot] = useState(() => (slots.length ? request.slot ?? suggestedSlot(char.inventory, item) : null));
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const cancel = useRef(null);
  const body = favorite ? { favoriteId: favorite.id } : { itemId: item.id, slot };

  useEffect(() => { cancel.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    let stale = false;
    setPlan(null);
    setError('');
    Promise.resolve(beforeEquip?.())
      .then(() => api(`/characters/${char.id}/equipo`, { method: 'POST', body: { ...body, preview: true } }))
      .then((result) => { if (!stale) setPlan(result); })
      .catch((e) => { if (!stale) setError(e.message || 'No se pudo comprobar el cambio.'); });
    return () => { stale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [char.id, item?.id, favorite?.id, slot]);

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      const { character } = await api(`/characters/${char.id}/equipo`, { method: 'POST', body });
      onDone(character, item?.id ?? null);
    } catch (e) {
      setError(e.message || 'No se pudo equipar.');
      setBusy(false);
    }
  }

  const title = favorite ? favorite.name : slots.length ? item.name : `Guardar ${item.name}`;
  const same = plan?.ok && !plan.equipped.length && !plan.stowed.length;
  const problem = error || plan?.error;
  return (
    <Modal label={title} className="interior-modal" onClose={() => { if (!busy) onClose(); }} dismissable>
      <header className="interior-head">
        <h2>{title}</h2>
        <button type="button" className="interior-close" disabled={busy} onClick={onClose} aria-label="Cerrar">✕</button>
      </header>
      <div className="interior-body">
        {slots.length > 1 && (
          <div role="group" aria-label="Dónde llevarlo" className="interior-slots">
            {slots.map((option) => (
              <button key={option} type="button" aria-pressed={slot === option} disabled={busy} onClick={() => setSlot(option)}>
                {SLOT_LABELS[option]}
              </button>
            ))}
          </div>
        )}
        {slots.length > 0 && <Comparison char={char} item={item} slot={slot} />}
        <div aria-live="polite">
          {!plan && !problem && <p className="interior-hint">Comprobando el cambio…</p>}
          {same && <p>Ya lo llevas así.</p>}
          {(plan?.equipped?.length > 0 || plan?.stowed?.length > 0) && (
            <ul className="interior-plan">
              {plan.stowed.map(({ name }) => <li key={`g-${name}`}><b>Guardas</b> {name}</li>)}
              {plan.equipped.map(({ name, slot: place }) => <li key={`s-${name}`}><b>Sacas</b> {name} <small>({SLOT_LABELS[place]})</small></li>)}
            </ul>
          )}
          {COST[plan?.cost] && !same && <p className="interior-cost">{COST[plan.cost]}</p>}
        </div>
        {problem && <p role="alert" className="interior-error">{problem}</p>}
      </div>
      <footer className="interior-foot">
        <button ref={cancel} type="button" disabled={busy} onClick={onClose}>Cancelar</button>
        <button type="button" className="is-primary" disabled={busy || !plan?.ok || same} onClick={confirm}>
          {busy ? 'Cambiando…' : slot || favorite ? 'Equipar' : 'Guardar'}
        </button>
      </footer>
    </Modal>
  );
}
