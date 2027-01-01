import { useEffect, useMemo, useState } from 'react';
import { SpellIntents, MagicComparison } from './SpellGuide.jsx';
import { api } from '../../api.js';
import { spellRowFacts, splitSpells, toggleSpell, validateSpellChoice } from '../../lib/spellChoices.js';
import { errorTextClass, inputClass } from './styles.js';

export function validateConjuros(char, spellLimits) {
  return validateSpellChoice(char.spells, spellLimits);
}

const MODE_HELP = {
  conocidos: 'Los conjuros que elijas son los que conoces, y puedes lanzarlos siempre que te queden espacios.',
  libro: 'Van a tu libro de conjuros. Cada día preparas unos cuantos: solo puedes lanzar los preparados.',
  preparados: 'Estos son los que llevas preparados hoy. Tras un descanso largo puedes cambiarlos desde la ficha.',
};

function SpellRow({ entry, chosen, prepared, blocked, onToggle, onPrepare, prepareFull }) {
  const [text, setText] = useState(null);
  const [open, setOpen] = useState(false);
  const { meta = {} } = entry;
  const facts = spellRowFacts(meta);

  async function toggleText() {
    setOpen(!open);
    if (text) return;
    try {
      const { descEs, data } = await api(`/srd/spells/${encodeURIComponent(entry.index)}`);
      setText([descEs || data?.desc || []].flat());
    } catch {
      setText(['No se pudo leer la descripción.']);
    }
  }

  return (
    <li className={`rounded-md border ${chosen ? 'border-gold/60 bg-gold/10' : 'border-bone/10 bg-night-950/40'}`}>
      <div className="flex items-center gap-2 px-3">
        <label className={`flex min-h-11 min-w-0 flex-1 items-center gap-3 py-2 ${blocked ? 'opacity-45' : 'cursor-pointer'}`}>
          <input type="checkbox" checked={chosen} disabled={blocked} onChange={onToggle} className="size-4 shrink-0 accent-gold" />
          <span className="min-w-0 text-sm text-bone">
            {entry.name}
            {!entry.translated && <span className="ml-2 rounded border border-bone/25 px-1 text-[9px] text-bone/60">EN</span>}
            {(meta.hasDamage || meta.heals) && (
              <span className={`ml-2 text-xs ${meta.heals ? 'text-emerald-300' : 'text-red-300'}`}>{meta.heals ? 'Cura' : 'Daño'}</span>
            )}
            {facts && <span className="block text-xs text-bone/60">{facts}</span>}
          </span>
        </label>
        {onPrepare && (
          <label className="flex min-h-11 items-center gap-1.5 text-xs text-bone/70">
            <input type="checkbox" checked={prepared} disabled={prepareFull && !prepared} onChange={onPrepare} aria-label={`Preparar ${entry.name}`} className="accent-gold" /> Preparado
          </label>
        )}
        <button type="button" onClick={toggleText} aria-expanded={open} aria-label={`Qué hace ${entry.name}`}
          className="min-h-11 px-2 text-xs text-gold underline underline-offset-4">{open ? 'Ocultar' : 'Qué hace'}</button>
      </div>
      {open && (
        <div className="space-y-2 border-t border-bone/10 px-3 py-2 text-sm leading-relaxed text-bone/70">
          {text ? text.map((paragraph, index) => <p key={index}>{paragraph}</p>) : <p>Consultando el compendio…</p>}
        </div>
      )}
    </li>
  );
}

export default function StepConjuros({ char, patch, errors, spellLimits: limits, spellEntries: entries, spellsLoading, classDisplayName }) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState(0);
  const { cantrips, spells } = splitSpells(char.spells?.known);
  const levels = useMemo(
    () => (limits ? [...(limits.cantrips ? [0] : []), ...Array.from({ length: limits.maxLevel }, (_, i) => i + 1)] : []),
    [limits]
  );
  useEffect(() => {
    if (levels.length && !levels.includes(tab)) setTab(levels[0]);
  }, [levels, tab]);

  if (spellsLoading) return <p className="text-sm text-bone/60">Consultando los conjuros de tu clase…</p>;
  if (!limits) {
    return <p className="text-sm text-bone/70">{classDisplayName ?? 'Tu clase'} no elige conjuros a nivel {char.level}. Continúa con el siguiente paso.</p>;
  }

  const chosen = new Set((char.spells?.known ?? []).map((spell) => spell.index));
  const prepared = new Set(char.spells?.prepared ?? []);
  const needle = query.trim().toLowerCase();
  const visible = entries.filter((entry) => (entry.meta?.level ?? 0) === tab && (!needle || entry.name.toLowerCase().includes(needle)));
  const full = tab === 0 ? cantrips.length >= limits.cantrips : spells.length >= limits.spells;

  function togglePrepared(index) {
    if (!prepared.has(index) && prepared.size >= limits.prepared) return;
    patch({ spells: { ...char.spells, prepared: prepared.has(index) ? [...prepared].filter((other) => other !== index) : [...prepared, index] } });
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-bone/70">{MODE_HELP[limits.mode]}</p>
      <SpellIntents char={char} patch={patch} entries={entries} limits={limits} />
      <MagicComparison char={char} classDisplayName={classDisplayName} />
      <div>
        <p aria-live="polite" className="text-sm text-gold">
          {[limits.cantrips > 0 && `Trucos ${cantrips.length} de ${limits.cantrips}`,
            limits.maxLevel > 0 && `Conjuros ${spells.length} de ${limits.spells}`,
            limits.mode === 'libro' && `Preparados ${prepared.size} de ${limits.prepared}`].filter(Boolean).join(' · ')}
        </p>
      </div>
      {Object.values(errors).map((message) => <p key={message} role="alert" className={errorTextClass}>{message}</p>)}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Nivel del conjuro">
        {levels.map((level) => (
          <button key={level} type="button" aria-pressed={tab === level} onClick={() => setTab(level)}
            className={`rounded border px-3 py-2 text-sm ${tab === level ? 'border-gold bg-gold/15 text-gold' : 'border-bone/20 text-bone/70'}`}>
            {level === 0 ? 'Trucos' : `Nivel ${level}`}
          </button>
        ))}
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar conjuro" aria-label="Buscar conjuro"
          className={`${inputClass} min-w-0 flex-1 basis-40 text-sm`} />
      </div>
      <p className="text-xs text-bone/60">Componentes: V, hablar; S, gesticular; M, un material. Solo puedes mantener una concentración a la vez.</p>
      <ul className="space-y-1.5">
        {visible.map((entry) => (
          <SpellRow key={entry.index} entry={entry} chosen={chosen.has(entry.index)} prepared={prepared.has(entry.index)}
            blocked={full && !chosen.has(entry.index)} prepareFull={prepared.size >= limits.prepared}
            onToggle={() => patch({ spells: toggleSpell(char.spells, entry, limits) })}
            onPrepare={limits.mode === 'libro' && tab > 0 && chosen.has(entry.index) ? () => togglePrepared(entry.index) : null} />
        ))}
        {visible.length === 0 && <li className="text-sm text-bone/55">Ningún conjuro coincide.</li>}
      </ul>
    </div>
  );
}
