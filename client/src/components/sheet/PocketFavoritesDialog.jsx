import { useState } from 'react';
import { pocketActions, pocketOptions } from '../../lib/pocketSheet.js';
import Modal from '../level-up/Modal.jsx';
import './interior.css';

const MAX = 12; // el servidor aplica el mismo tope
const keyOf = ({ type, id }) => `${type}:${id}`;

/** Marca qué sale en la ficha de bolsillo. Cancelar deja la lista como estaba. */
export default function PocketFavoritesDialog({ char, chosen, error, onSave, onClose }) {
  const [draft, setDraft] = useState(chosen);
  const [busy, setBusy] = useState(false);
  const lost = chosen.length ? pocketActions(char, chosen).filter((entry) => !entry.source) : [];
  const groups = [
    ...pocketOptions(char),
    ...(lost.length ? [{ type: null, label: 'Ya no están', entries: lost }] : []),
  ];

  function toggle(entry) {
    setDraft((current) => (current.some((other) => keyOf(other) === keyOf(entry))
      ? current.filter((other) => keyOf(other) !== keyOf(entry))
      : [...current, entry]));
  }

  async function save() {
    setBusy(true);
    if (await onSave(draft)) onClose();
    else setBusy(false);
  }

  return (
    <Modal label="Elegir favoritos" className="interior-modal" onClose={() => { if (!busy) onClose(); }} dismissable>
      <header className="interior-head"><h2>Elegir favoritos</h2></header>
      <div className="interior-body pocket-options">
        {groups.map((group) => (
          <fieldset key={group.label}>
            <legend>{group.label}</legend>
            {group.entries.map(({ id, name, type = group.type }) => {
              const entry = { type, id, name };
              const checked = draft.some((other) => keyOf(other) === keyOf(entry));
              return (
                <label key={keyOf(entry)}>
                  <input type="checkbox" checked={checked} disabled={busy || (!checked && draft.length >= MAX)} onChange={() => toggle(entry)} />
                  {name}
                </label>
              );
            })}
          </fieldset>
        ))}
        {error && <p role="alert" className="interior-error">{error}</p>}
      </div>
      <footer className="interior-foot">
        <p role="status" className="pocket-count">{draft.length} de {MAX}</p>
        <button type="button" disabled={busy} onClick={onClose}>Cancelar</button>
        <button type="button" className="is-primary" disabled={busy} onClick={save}>{busy ? 'Guardando…' : 'Guardar'}</button>
      </footer>
    </Modal>
  );
}
