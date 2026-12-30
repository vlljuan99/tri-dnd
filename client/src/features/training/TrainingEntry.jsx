import { useState } from 'react';
import { Sigil } from '../main-menu/GameArt.jsx';
import HeroIntro from './HeroIntro.jsx';
import TrainingDialog from './TrainingDialog.jsx';

/** Entrada opcional desde el resumen del creador. Espera a la clase: sin ella faltarían competencias y PG. */
export default function TrainingEntry({ char, classDetail, levelRow, spellEntries, spellLimits, loading }) {
  const [open, setOpen] = useState(null); // 'ensayo' | 'heroe'
  const close = () => setOpen(null);
  return (
    <div className="flex flex-wrap items-center gap-3 border-y border-gold/30 py-3">
      <button type="button" className="wizard-action" disabled={loading} onClick={() => setOpen('ensayo')}><Sigil name="die" size={18} />Probar un turno</button>
      <button type="button" className="wizard-action" disabled={loading} onClick={() => setOpen('heroe')}><Sigil name="hero" size={18} />Conocer a tu héroe</button>
      <p className="min-w-0 flex-1 basis-48 text-sm text-bone/70">Opcional. Ensaya en un puente o mira tres acciones para empezar, sin tocar tu ficha ni la campaña.</p>
      {open === 'ensayo' && <TrainingDialog char={char} classDetail={classDetail} levelRow={levelRow} spellEntries={spellEntries}
        maxSpellLevel={spellLimits?.maxLevel ?? 0} onClose={close} onPresent={() => setOpen('heroe')} />}
      {open === 'heroe' && <HeroIntro char={char} classDetail={classDetail} levelRow={levelRow} onClose={close} />}
    </div>
  );
}
