import { useState } from 'react';
import { Sigil } from '../main-menu/GameArt.jsx';
import TrainingDialog from './TrainingDialog.jsx';

/** Entrada opcional desde el resumen del creador. Espera a la clase: sin ella faltarían competencias y PG. */
export default function TrainingEntry({ char, classDetail, levelRow, spellEntries, spellLimits, loading }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-3 border-y border-gold/30 py-3">
      <button type="button" className="wizard-action" disabled={loading} onClick={() => setOpen(true)}><Sigil name="die" size={18} />Probar un turno</button>
      <p className="min-w-0 flex-1 basis-48 text-sm text-bone/70">Opcional. Ensaya moverte y atacar en un puente, sin tocar tu ficha ni la campaña.</p>
      {open && <TrainingDialog char={char} classDetail={classDetail} levelRow={levelRow} spellEntries={spellEntries}
        maxSpellLevel={spellLimits?.maxLevel ?? 0} onClose={() => setOpen(false)} />}
    </div>
  );
}
