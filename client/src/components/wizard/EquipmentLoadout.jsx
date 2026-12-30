import { useId } from 'react';
import { itemQuantity } from '../../lib/wizardLoadout.js';

/** Diferencias de una opción frente al equipo elegido ahora. */
export function LoadoutChanges({ changes, only, id, className = '' }) {
  const shown = only ? changes.filter((change) => only.includes(change.id)) : changes;
  if (!shown.length) return only ? null : <span id={id} className={`block text-xs text-bone/60 ${className}`}>Sin cambios en defensa, manos ni acciones.</span>;
  return (
    <span id={id} className={`block space-y-0.5 text-xs leading-relaxed text-bone/70 ${className}`}>
      {shown.map((change) => (
        <span key={change.id} className="block"><span className="text-gold/80">{change.label}:</span> {change.text}</span>
      ))}
    </span>
  );
}

/** Lo que llevará puesto el personaje, lo que podrá hacer y lo que queda guardado. */
export default function EquipmentLoadout({ loadout }) {
  const id = useId();
  const worn = [
    ['Mano principal', loadout.mainHand],
    ['Mano secundaria', loadout.offHand],
    ['Armadura', loadout.armor],
  ];
  return (
    <section aria-labelledby={id} className="rounded-xl border border-gold/25 bg-gold/5 p-4">
      <h3 id={id} className="font-display text-sm text-gold">Así saldrás de aventura</h3>
      <div className="mt-3 grid gap-4 text-sm sm:grid-cols-2">
        <div className="min-w-0">
          <p className="mb-1 text-xs text-gold/75">Equipado</p>
          <dl className="space-y-1">
            {worn.map(([label, value]) => (
              <div key={label}><dt className="inline text-bone/60">{label}: </dt><dd className="inline text-bone/90">{value}</dd></div>
            ))}
          </dl>
        </div>
        <div className="min-w-0">
          <p className="mb-1 text-xs text-gold/75">En la mochila</p>
          {loadout.backpack.length
            ? <ul aria-label="En la mochila" className="space-y-1 text-bone/90">{loadout.backpack.map((item) => <li key={item.id}>{itemQuantity(item.name, item.qty)}</li>)}</ul>
            : <p className="text-bone/60">Nada guardado.</p>}
        </div>
      </div>
      <dl className="mt-3 space-y-1 border-t border-bone/10 pt-3 text-sm">
        <div><dt className="inline text-bone/60">Defensa: </dt><dd className="inline text-bone/90">CA {loadout.ac} <span className="text-xs text-bone/60">({loadout.acOrigin})</span></dd></div>
        {loadout.actions.map((action) => (
          <div key={action.label}><dt className="inline text-bone/60">{action.label}: </dt><dd className="inline text-bone/90">{action.text}</dd></div>
        ))}
      </dl>
    </section>
  );
}
