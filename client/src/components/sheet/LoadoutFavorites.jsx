import { useState } from 'react';
import { useFavorites } from '../../hooks/useFavorites.js';
import { isWearing, lostItems } from '../../lib/equipmentCompare.js';
import './interior.css';

/** Combinaciones de equipo guardadas (#80). Elegir una abre la vista previa. */
export default function LoadoutFavorites({ characterId, inventory, beforeSave, onApply }) {
  const { equipment, error, saveLoadout, removeLoadout } = useFavorites(characterId);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const worn = inventory.some((item) => item.slot);

  async function save(event) {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    await beforeSave?.();
    if (await saveLoadout(name)) setName('');
    setBusy(false);
  }

  return (
    <section className="loadouts" aria-label="Combinaciones favoritas">
      <h3 className="sheet-subtitle">Combinaciones favoritas</h3>
      {equipment.length > 0 && (
        <ul>
          {equipment.map((favorite) => {
            const lost = lostItems(favorite, inventory);
            const wearing = isWearing(favorite, inventory);
            return (
              <li key={favorite.id}>
                <button type="button" className="loadout-apply" onClick={() => onApply(favorite)} aria-label={`Equipar combinación ${favorite.name}`}>
                  <strong>{favorite.name}{wearing && <small> · puesta</small>}</strong>
                  <span>{favorite.items.map((item) => item.name).join(', ')}</span>
                  {lost.length > 0 && <span className="loadout-lost">Falta: {lost.join(', ')}</span>}
                </button>
                <button type="button" className="sheet-discard" onClick={() => removeLoadout(favorite.id)} aria-label={`Borrar combinación ${favorite.name}`}>✕</button>
              </li>
            );
          })}
        </ul>
      )}
      <form onSubmit={save}>
        <input value={name} maxLength={40} onChange={(event) => setName(event.target.value)} disabled={!worn}
          placeholder={worn ? 'Nombre (ej. Espada y escudo)' : 'Equipa algo para guardarlo'} aria-label="Combinación nueva" />
        <button type="submit" className="sheet-action" disabled={!worn || !name.trim() || busy}>Guardar lo que llevo</button>
      </form>
      {error && <p role="alert" className="interior-error">{error}</p>}
    </section>
  );
}
