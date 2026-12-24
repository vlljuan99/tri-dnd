import { useState } from 'react';
import { castSpellRoll, castWithSlot, spellRollFrom } from '../lib/spellcasting.js';
import { slotLevels, slotReason } from '../lib/spellSlots.js';

const rollButton = 'rounded-sm border px-2 py-0.5 text-xs disabled:opacity-30';

/**
 * Botones de un conjuro fuera del tablero. Un truco tira directamente. Los
 * demás se lanzan primero, y el servidor gasta el espacio. «Ataque» y «Daño»
 * pertenecen a ese lanzamiento y no vuelven a gastar.
 */
export default function SpellCast({ char, spell, blocked, onRoll, onCast, beforeCast }) {
  // Lo recuerda el servidor: sobrevive a una recarga y a cambiar de dispositivo.
  const cast = char.last_cast?.spellIndex === spell.index ? char.last_cast : null;
  const [chosen, setChosen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const attack = async () => onRoll(await castSpellRoll(char, spell, 'attack'));

  if (!Number(spell.level)) {
    return (
      <>
        {spell.attackType && <button type="button" onClick={attack} disabled={Boolean(blocked)} title={blocked ?? undefined}
          className={`${rollButton} border-gold/40 text-gold hover:bg-gold/10`}>Ataque</button>}
        {spell.hasDamage && <button type="button" onClick={async () => onRoll(await castSpellRoll(char, spell, 'damage'))}
          disabled={Boolean(blocked)} title={blocked ?? undefined}
          className={`${rollButton} border-bone/30 hover:bg-bone/10`}>Daño</button>}
      </>
    );
  }

  const levels = slotLevels(char.spell_slots, spell.level);
  const slotLevel = levels.includes(chosen) ? chosen : levels[0];
  const reason = blocked ?? slotReason(char.spell_slots, spell.level);

  async function launch() {
    setBusy(true);
    setNotice('');
    try {
      await beforeCast?.();
      const result = await castWithSlot(char.id, spell.index, slotLevel);
      onCast(result.resources);
      if (spell.attackType) await attack();
      else {
        const roll = spellRollFrom(char, spell, result);
        if (roll) onRoll(roll);
        else if (result.roll) setNotice(`${result.roll.dice[0]} PG`);
      }
    } catch (error) {
      setNotice(error.message || 'No se pudo lanzar.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {notice && <span role="status" className="text-xs text-ochre">{notice}</span>}
      {cast && spell.attackType && (
        <>
          <button type="button" onClick={attack} title="Otra tirada de este lanzamiento"
            className={`${rollButton} border-gold/40 text-gold hover:bg-gold/10`}>Ataque</button>
          {cast.roll && <button type="button" onClick={() => onRoll(spellRollFrom(char, spell, cast))}
            title={`Daño con el espacio de nivel ${cast.slotLevel}`}
            className={`${rollButton} border-bone/30 hover:bg-bone/10`}>Daño</button>}
        </>
      )}
      {!reason && levels.length > 1 && (
        <select value={slotLevel} onChange={(event) => setChosen(Number(event.target.value))}
          aria-label={`Espacio para ${spell.name}`}
          className="rounded-sm border border-bone/20 bg-night-950 px-1 py-0.5 text-xs text-bone">
          {levels.map((level) => <option key={level} value={level}>N{level}</option>)}
        </select>
      )}
      <span title={reason ?? undefined}>
        <button type="button" onClick={launch} disabled={busy || Boolean(reason)}
          aria-label={`Lanzar ${spell.name}`} aria-description={reason ?? undefined}
          className={`${rollButton} border-violet-300/50 text-violet-200 hover:bg-violet-300/10`}>Lanzar</button>
      </span>
    </>
  );
}
