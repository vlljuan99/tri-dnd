/** Qué ataques ha perdido el dragón y por qué. Las partes inutilizadas ya son públicas. */
export function LostAttacks({ attacks }) {
  if (!attacks?.length) return null;
  return <p className="text-red-200">Perdidos · {attacks.map(({ name, reason }) => `${name} (${reason.toLowerCase()})`).join(', ')}</p>;
}

// El servidor decide qué zonas quedan y cuánto daño transmiten al cuerpo.
export default function DragonAim({ anatomy, value, onChange, locked, targets }) {
  if (!anatomy) return null;
  const selected = anatomy.parts.find(part => part.id === value);
  return (
    <fieldset disabled={locked} className="mb-3 border-y border-gold/25 py-2 text-xs">
      <legend className="font-display tracking-wide text-gold">Apuntar · {anatomy.speed} pies de movimiento</legend>
      <div className="grid grid-cols-3 gap-1">
        {anatomy.parts.map(part => {
          const down = part.state === 'inutilizada';
          return (
            <button type="button" key={part.id} disabled={down || (anatomy.zones && !targets?.[part.id])} aria-pressed={value === part.id}
              onClick={() => onChange(part.id)}
              className={`rounded-sm border px-1 py-1 leading-tight ${down ? 'border-red-900/50 text-red-300' :
                value === part.id ? 'border-gold bg-gold/15 text-gold' : 'border-gold/20 bg-black/25 hover:border-gold/60'}`}>
              <span className={down ? 'line-through' : ''}>{part.name}</span>
              <span className="block text-[11px]">
                {!down && '×' + String(part.multiplier).replace('.', ',') + ' · '}{part.state}
              </span>
              {anatomy.zones && !down && <span className="block text-[11px] text-bone/80">
                {targets?.[part.id] ? targets[part.id].distance * 5 + ' pies' : 'Sin visión'}
              </span>}
              {part.hp != null && <span>{part.hp}/{part.hpMax} PG · CA {part.ac}</span>}
            </button>
          );
        })}
      </div>
      <p aria-live="polite" className="mt-1 text-amber-200">{selected?.effect} · {anatomy.exposed ? 'Cabeza expuesta' : 'Dos patas caídas exponen la cabeza'}</p>
      {anatomy.phase && <p className="text-bone/80">Fase {anatomy.phase.id} · {anatomy.phase.name}</p>}
      {anatomy.stunned && <p className="text-emerald-200">Ha caído: es más fácil acertarle hasta que se levante.</p>}
      {anatomy.breath?.cells && <p className="text-orange-300">Prepara su gran aliento. Inutiliza la cabeza para interrumpirlo.</p>}
      <p className="text-bone/70">Ataques disponibles · {anatomy.attacks.join(', ')}</p>
      <LostAttacks attacks={anatomy.lostAttacks} />
    </fieldset>
  );
}
