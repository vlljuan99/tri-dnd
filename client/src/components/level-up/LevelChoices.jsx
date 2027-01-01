import { useState } from 'react';
import { ABILITIES, formatModifier } from '../../lib/dnd.js';

// Las decisiones de un nivel. Las comparten la subida y sus correcciones: cada
// una recibe el estado del servidor y avisa con `onChange` de lo que cambia.

export function HitPointChoice({ state, onChange, onRoll, locked = false }) {
  const { hp, hitDie } = state;
  const rolled = hp.roll != null;
  return (
    <fieldset className="level-choice">
      <legend>Puntos de golpe</legend>
      <div className="level-options">
        <button type="button" aria-pressed={hp.method === 'fijo'} disabled={rolled && !locked} onClick={() => onChange({ hpMethod: 'fijo' })}>
          <strong>Valor fijo</strong><span>+{hp.fixed} PG</span>
        </button>
        {(!locked || rolled) && (
          <button type="button" aria-pressed={hp.method === 'tirada'} disabled={rolled && !locked}
            onClick={() => (locked ? onChange({ hpMethod: 'tirada' }) : onRoll())}>
            <strong>{rolled ? `Sacaste un ${hp.roll}` : `Tirar 1d${hitDie}`}</strong>
            <span>{rolled ? `+${hp.rolled} PG` : 'Te quedas con lo que salga'}</span>
          </button>
        )}
      </div>
      <p className="level-hint">
        Incluye tu Constitución ({formatModifier(hp.conModifier)}).
        {hp.retro > 0 && ` Al subirla ganas además ${hp.retro} PG por los niveles que ya tenías.`}
        {!locked && !rolled && ' Si tiras, ya no podrás volver al valor fijo.'}
      </p>
    </fieldset>
  );
}

export function AbilityChoice({ state, abilities, onChange }) {
  const { abilityIncreases: increases } = state.choices;
  const left = state.options.abilityPoints - Object.values(increases).reduce((sum, value) => sum + value, 0);
  const set = (key, value) => onChange({ abilityIncreases: { ...increases, [key]: value } });
  return (
    <fieldset className="level-choice">
      <legend>Mejora de característica</legend>
      <p className="level-hint" aria-live="polite">{left ? `Te ${left === 1 ? 'queda 1 punto' : `quedan ${left} puntos`} por repartir.` : 'Puntos repartidos.'} Ninguna pasa de 20.</p>
      <div className="level-abilities">
        {ABILITIES.map(({ key, name }) => {
          const value = increases[key] ?? 0;
          const base = abilities?.[key] ?? 10;
          return (
            <div key={key} data-raised={value > 0 || undefined}>
              <span>{name}</span>
              <button type="button" onClick={() => set(key, value - 1)} disabled={!value} aria-label={`Quitar punto de ${name}`}>−</button>
              <strong>{base + value}</strong>
              <button type="button" onClick={() => set(key, value + 1)} disabled={!left || value >= 2 || base + value >= 20} aria-label={`Subir ${name}`}>+</button>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

export function SubclassChoice({ state, onChange }) {
  const chosen = state.choices.subclass;
  const [own, setOwn] = useState(chosen && !chosen.index ? chosen.name : '');
  return (
    <fieldset className="level-choice">
      <legend>Subclase</legend>
      <div className="level-options">
        {state.options.subclasses.map((option) => (
          <button key={option.index} type="button" aria-pressed={chosen?.index === option.index} onClick={() => onChange({ subclass: { index: option.index } })}>
            <strong>{option.name}{!option.translated && <small> EN</small>}</strong>
            {option.desc && <span className="level-clamp">{option.desc}</span>}
          </button>
        ))}
      </div>
      <form className="level-own" onSubmit={(event) => { event.preventDefault(); if (own.trim()) onChange({ subclass: { name: own } }); }}>
        <label>Otra acordada con tu DM
          <input value={own} maxLength={60} onChange={(event) => setOwn(event.target.value)} />
        </label>
        <button type="submit" disabled={!own.trim()}>{chosen && !chosen.index ? 'Elegida' : 'Usar esta'}</button>
      </form>
      <p className="level-hint">Sus rasgos los lleva la mesa.</p>
    </fieldset>
  );
}

export function StyleChoice({ state, onChange }) {
  return (
    <fieldset className="level-choice">
      <legend>Estilo de combate</legend>
      <div className="level-options">
        {state.options.fightingStyles.map((option) => (
          <button key={option.index} type="button" aria-pressed={state.choices.fightingStyle === option.index} onClick={() => onChange({ fightingStyle: option.index })}>
            <strong>{option.name}</strong>
            <span>{option.effect}</span>
            <small>{option.automatic ? '✓ Lo calcula la app' : 'Lo aplica la mesa'}</small>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function SpellChoice({ state, onChange }) {
  const [filter, setFilter] = useState('');
  const { spells: rules, forget: forgettable } = state.options;
  const chosen = state.choices.spells;
  const text = filter.trim().toLocaleLowerCase('es');
  const groups = Map.groupBy
    ? Map.groupBy(rules.entries, ({ meta }) => meta.level)
    : rules.entries.reduce((map, entry) => map.set(entry.meta.level, [...(map.get(entry.meta.level) ?? []), entry]), new Map());
  const left = state.spellsLeft;
  const toggle = (index) => onChange({ spells: chosen.includes(index) ? chosen.filter((each) => each !== index) : [...chosen, index] });
  return (
    <fieldset className="level-choice">
      <legend>Conjuros</legend>
      <p className="level-hint" aria-live="polite">
        {left.cantrips || left.spells
          ? `Puedes elegir ${[left.cantrips && `${left.cantrips} ${left.cantrips === 1 ? 'truco' : 'trucos'}`, left.spells && `${left.spells} ${left.spells === 1 ? 'conjuro' : 'conjuros'}`].filter(Boolean).join(' y ')} más, o añadirlos luego en la ficha.`
          : 'Selección completa.'}
      </p>
      {forgettable.length > 0 && (
        <label className="level-field">Cambiar uno que ya conoces
          <select value={state.choices.forget ?? ''} onChange={(event) => onChange({ forget: event.target.value || null, spells: chosen.slice(0, rules.cantrips + rules.spells - (state.choices.forget ? 1 : 0)) })}>
            <option value="">Los conservo todos</option>
            {forgettable.map(({ index, name }) => <option key={index} value={index}>Olvidar {name}</option>)}
          </select>
        </label>
      )}
      {rules.entries.length > 0 && (
        <>
          <input type="search" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Buscar conjuro" aria-label="Buscar conjuro" className="level-search" />
          <div className="level-spells">
            {[...groups].filter(([level]) => (level ? rules.spells > 0 || state.choices.forget : rules.cantrips > 0)).map(([level, entries]) => {
              const shown = entries.filter(({ name }) => name.toLocaleLowerCase('es').includes(text));
              const full = !(level ? left.spells : left.cantrips);
              return shown.length > 0 && (
                <div key={level} role="group" aria-label={level ? `Nivel ${level}` : 'Trucos'}>
                  <h4>{level ? `Nivel ${level}` : 'Trucos'}</h4>
                  {shown.map(({ index, name, translated }) => {
                    const on = chosen.includes(index);
                    return (
                      <button key={index} type="button" aria-pressed={on} disabled={!on && full} onClick={() => toggle(index)}>
                        {name}{!translated && <small> EN</small>}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </>
      )}
    </fieldset>
  );
}
