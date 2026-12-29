import { PLACE_CONTENTS } from '../lib/tree.js';

export const inputClass =
  'w-full rounded-sm border border-gold/20 bg-night-950 px-2 py-1.5 text-sm text-bone placeholder:text-bone/30 focus:border-gold focus:outline-none';
export const labelClass = 'mb-1 block text-xs text-bone/60';
export const mainButton =
  'block w-full rounded-sm bg-gold px-3 py-2 text-center font-display text-sm text-night-950 hover:bg-gold/90 disabled:opacity-40';
export const plainButton =
  'block w-full rounded-sm border border-gold/30 px-3 py-1.5 text-center text-sm text-gold hover:bg-gold/10 disabled:opacity-40';
export const dangerButton =
  'block w-full rounded-sm border border-blood/40 px-3 py-1.5 text-center text-sm text-blood hover:bg-blood/10 disabled:opacity-40';

// La única pregunta de cada lugar
export function ContentChoice({ value, onChange, disabled }) {
  return (
    <fieldset disabled={disabled}>
      <legend className={labelClass}>¿Qué hay aquí?</legend>
      <div className="space-y-1.5">
        {PLACE_CONTENTS.map((item) => (
          <label
            key={item.value}
            className={`flex cursor-pointer items-center gap-2.5 rounded-sm border px-2.5 py-2 focus-within:ring-1 focus-within:ring-gold ${
              value === item.value ? 'border-gold bg-gold/10' : 'border-bone/15 hover:border-gold/40'
            }`}
          >
            <input
              type="radio"
              name="que-hay-aqui"
              value={item.value}
              checked={value === item.value}
              onChange={() => onChange(item.value)}
              className="sr-only"
            />
            <span aria-hidden className="w-5 text-center">{item.glyph}</span>
            <span className="min-w-0">
              <span className={`block text-sm ${value === item.value ? 'text-gold' : 'text-bone'}`}>{item.label}</span>
              <span className="block text-xs text-bone/45">{item.hint}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function MapSelect({ id, label, value, options, onChange, disabled }) {
  return (
    <div>
      <label className={labelClass} htmlFor={id}>{label}</label>
      <select id={id} className={inputClass} value={value} disabled={disabled} onChange={(event) => onChange(Number(event.target.value))}>
        {options.map((option) => (
          <option key={option.id} value={option.id}>{option.label}</option>
        ))}
      </select>
    </div>
  );
}
