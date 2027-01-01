// Ayudas del paso «Conjuros» (#60): propuestas por intención y comparación de
// cómo funciona la magia del mago, el clérigo y el bardo al mismo nivel.
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api.js';
import { SPELL_INTENTS, magicSummary, matchingIntents, recommendedSpells } from '../../lib/spellChoices.js';

export function SpellIntents({ char, patch, entries, limits }) {
  const [undo, setUndo] = useState(null);
  const groupRef = useRef(null);
  const active = useMemo(
    () => matchingIntents({ classIndex: char.class_index, entries, limits, spells: char.spells }),
    [char.class_index, char.spells, entries, limits]
  );

  function apply(intent) {
    if (active.includes(intent.id)) return;
    setUndo({ spells: char.spells, intent });
    patch({ spells: { ...char.spells, ...recommendedSpells({ classIndex: char.class_index, entries, limits, intent: intent.id }) } });
  }
  function restore() {
    patch({ spells: undo.spells });
    // «Deshacer» desaparece: el foco vuelve a la propuesta que se probó.
    groupRef.current?.querySelector(`[data-intent="${undo.intent.id}"]`)?.focus();
    setUndo(null);
  }

  return (
    <div>
      <p className="mb-1.5 text-xs uppercase tracking-wider text-bone/50">¿Qué quieres hacer con tu magia?</p>
      <div ref={groupRef} role="group" aria-label="Propuestas de conjuros" className="grid gap-1.5 sm:grid-cols-3">
        {SPELL_INTENTS.map((intent) => {
          const pressed = active.includes(intent.id);
          return (
            <button key={intent.id} type="button" data-intent={intent.id} aria-pressed={pressed} onClick={() => apply(intent)}
              className={`min-h-11 rounded-md border px-3 py-2 text-left text-sm ${pressed ? 'border-gold bg-gold/15 text-gold' : 'border-bone/20 text-bone/85 hover:border-gold/50'}`}>
              {pressed && <span aria-hidden="true">✓ </span>}{intent.label}
              <span className="block text-xs text-bone/60">{intent.help}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-bone/70">
        <p role="status">{undo ? `Elegidos para «${undo.intent.label}». Cambia los que quieras.` : 'Cada propuesta rellena la lista; luego puedes cambiarla.'}</p>
        {undo && <button type="button" onClick={restore} className="min-h-11 px-1 text-gold underline underline-offset-4">Deshacer</button>}
      </div>
    </div>
  );
}

const COMPARED = [['wizard', 'Mago', 'int'], ['cleric', 'Clérigo', 'wis'], ['bard', 'Bardo', 'cha']];
const OWN_ABILITY = { druid: 'wis', paladin: 'cha', ranger: 'wis', sorcerer: 'cha', warlock: 'cha' };
const ROWS = [['cantrips', 'Trucos'], ['spells', 'Conjuros'], ['ready', 'Puede lanzar'], ['change', 'Los cambia'], ['slots', 'Espacios'], ['ability', 'Usa']];

export function MagicComparison({ char, classDisplayName }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState(null);
  const own = char.class_index;
  const columns = useMemo(() => (COMPARED.some(([index]) => index === own) ? COMPARED : [[own, classDisplayName ?? 'Tu clase', OWN_ABILITY[own]], ...COMPARED]), [own, classDisplayName]);

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    setRows(null);
    Promise.all(columns.map(([index]) => api(`/srd/classes/${encodeURIComponent(index)}/niveles?nivel=${char.level}`).then(({ level }) => level).catch(() => null)))
      .then((levels) => { if (!cancelled) setRows(levels); });
    return () => { cancelled = true; };
  }, [open, columns, char.level]);

  const shown = rows && columns.map(([index, name, ability], position) => ({
    index, name, summary: magicSummary({ classIndex: index, level: char.level, abilities: char.abilities, levelRow: rows[position], ability }),
  })).filter(({ summary }) => summary);

  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)} className="rounded-md border border-bone/15 px-3 py-2">
      <summary className="cursor-pointer py-1 text-sm text-gold">Comparar la magia de mago, clérigo y bardo a nivel {char.level}</summary>
      {!shown && <p className="py-2 text-sm text-bone/60">Consultando…</p>}
      {shown?.length === 0 && <p className="py-2 text-sm text-bone/60">No se pudo leer la progresión de estas clases.</p>}
      {shown?.length > 0 && (
        <div className="mt-2 overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla comparativa">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead><tr><td />{shown.map(({ index, name }) => (
              <th key={index} scope="col" className="px-1.5 py-1 align-bottom text-gold">{name}{index === own && <span className="block text-[10px] font-normal text-bone/60">Tu clase</span>}</th>
            ))}</tr></thead>
            <tbody>
              {ROWS.map(([key, label]) => (
                <tr key={key} className="border-t border-bone/10 align-top">
                  <th scope="row" className="whitespace-nowrap py-1.5 pr-1.5 font-normal text-bone/60">{label}</th>
                  {shown.map(({ index, summary }) => <td key={index} className="px-1.5 py-1.5 text-bone/85">{summary[key]}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-bone/60">Calculado con las características de tu personaje.</p>
        </div>
      )}
    </details>
  );
}
