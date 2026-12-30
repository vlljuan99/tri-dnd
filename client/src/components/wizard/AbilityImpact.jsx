import { useId, useState } from 'react';
import { abilityModifier, formatModifier } from '../../lib/dnd.js';
import { abilityImpact, modifierChange, nextModifier, withBaseAbility } from '../../lib/abilityImpact.js';
import { deriveWizardPreview } from '../../lib/wizardPreview.js';

/** Qué ha supuesto el último cambio y de dónde sale cada cifra de esa característica. */
export default function AbilityImpact({ char, ability, from, current, context }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const { key, name } = ability;
  const before = from == null ? current : deriveWizardPreview(withBaseAbility(char, key, from), context);
  const score = current.abilities[key];
  const change = modifierChange(before.abilities[key], score);

  return (
    <div className="mt-2 border-t border-bone/10 pt-2 text-xs leading-relaxed text-bone/70">
      <p aria-live="polite" data-ability-change={key}>
        {change ?? `Modificador ${formatModifier(abilityModifier(score))}.`} {nextModifier(score)}
      </p>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}
        className="mt-1 inline-flex min-h-8 items-center gap-1 text-gold/80 underline decoration-dotted underline-offset-2 hover:text-gold">
        <span aria-hidden="true">{open ? '▾' : '▸'}</span> Desglose de {name}
      </button>
      {open && (
        <ul id={id} aria-label={`Cifras que usan ${name}`} className="mt-1 divide-y divide-bone/10 rounded-sm border border-gold/15 bg-night-950/60 px-2.5">
          {abilityImpact(key, before, current, context.classDetail).map((figure) => (
            <li key={figure.label} data-changed={figure.changed} className="py-1.5">
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 text-bone/90">{figure.label}</span>
                <span className={`shrink-0 text-right font-mono ${figure.changed ? 'text-gold' : ''}`}>
                  {figure.changed ? `${figure.from} → ${figure.to}` : figure.to}
                </span>
              </span>
              <span className="block text-[11px] text-bone/60">{figure.origin}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
