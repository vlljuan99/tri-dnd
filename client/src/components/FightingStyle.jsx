import { useId, useState } from 'react';
import { defenseStyleBonus, fightingStyleSlots, withStyle } from '../lib/fightingStyles.js';

function EffectTag({ automatic }) {
  return (
    <span className={`shrink-0 rounded-sm border px-1.5 py-0.5 text-[11px] ${automatic ? 'border-moss/60 bg-moss/15 text-emerald-200' : 'border-bone/25 text-bone/70'}`}>
      {automatic ? '✓ Lo calcula la app' : 'Lo aplica la mesa'}
    </span>
  );
}

/** Opciones de un hueco de estilo. Son radios nativos: se recorren con las flechas. */
export function FightingStyleOptions({ slot, legend = 'Estilo de combate', onChoose, onPreview, error }) {
  const id = useId();
  return (
    <fieldset className="min-w-0" aria-describedby={error ? `${id}-error` : undefined}>
      <legend className="mb-2 text-xs font-semibold uppercase tracking-[0.15em] text-gold">{legend}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {slot.options.map((option) => {
          const checked = slot.chosen?.index === option.index;
          return (
            <label key={option.index} onMouseEnter={() => onPreview?.(option)} onMouseLeave={() => onPreview?.(null)}
              className={`flex cursor-pointer items-start gap-2.5 rounded-md border p-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-gold ${checked ? 'border-gold/60 bg-gold/10' : 'border-bone/15 hover:border-gold/50'}`}>
              <input type="radio" name={id} checked={checked} onChange={() => { onPreview?.(null); onChoose(option.index); }} className="mt-1 shrink-0 accent-gold" />
              <span className="min-w-0 space-y-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-bone">{option.name}<EffectTag automatic={option.automatic} /></span>
                <span className="block text-xs leading-relaxed text-bone/70">{option.effect}</span>
              </span>
            </label>
          );
        })}
      </div>
      {error && <p id={`${id}-error`} role="alert" className="mt-2 text-xs text-red-300">{error}</p>}
    </fieldset>
  );
}

function defenseNote(char) {
  if (char.ac_override != null) return 'Tu CA está forzada a mano: el +1 no se suma.';
  return defenseStyleBonus(char) ? 'Tu CA ya incluye este +1.' : 'Ahora no suma: no llevas armadura.';
}

/** Estilos elegidos en la ficha y, si es tuya, dónde elegirlos o cambiarlos. */
export default function FightingStylePanel({ char, classDetail, readOnly, patch }) {
  const [editing, setEditing] = useState(null);
  const slots = fightingStyleSlots(char, classDetail);
  if (!slots.length) return null;
  const choose = (position, index) => patch({ wizard_data: { ...char.wizard_data, fightingStyles: withStyle(slots, position, index) } });
  return (
    <div className="space-y-3">
      {slots.map((slot, position) => {
        const open = !readOnly && (!slot.chosen || editing === position);
        const legend = slots.length > 1 ? `Estilo de combate ${position + 1}` : 'Estilo de combate';
        return (
          <div key={slot.feature} className="space-y-2">
            {slot.chosen && (
              <div className="rounded-sm border border-gold/20 bg-gold/5 p-3">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-bone">{slot.chosen.name}<EffectTag automatic={slot.chosen.automatic} /></p>
                <p className="mt-1 text-xs leading-relaxed text-bone/70">
                  {slot.chosen.effect} {slot.chosen.automatic ? defenseNote(char) : 'La app no lo suma: acuérdate al tirar.'}
                </p>
              </div>
            )}
            {!slot.chosen && <p className="text-sm text-bone/70">{readOnly ? 'Todavía sin elegir.' : 'Tu clase te concede un estilo y aún no lo has elegido.'}</p>}
            {!readOnly && slot.chosen && (
              <button type="button" aria-expanded={open} onClick={() => setEditing(open ? null : position)}
                className="min-h-11 text-xs text-gold underline underline-offset-4">{open ? 'Cerrar opciones' : 'Cambiar estilo'}</button>
            )}
            {open && <FightingStyleOptions slot={slot} legend={legend} onChoose={(index) => { setEditing(position); choose(position, index); }} />}
          </div>
        );
      })}
    </div>
  );
}
