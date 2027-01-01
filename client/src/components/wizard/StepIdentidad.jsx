import { useEffect, useState } from 'react';
import { ALIGNMENTS } from '../../lib/dnd.js';
import PortraitEditor from '../../features/hero-hall/PortraitEditor.jsx';
import { inputClass, labelClass, labelTextClass } from './styles.js';
import { hasChosenName, PLACEHOLDER_NAME } from '../../lib/wizard.js';
import { Showcase, supportsFigure } from '../../features/hero-hall/HeroHall.jsx';
import { Studio, useGuideFocus } from '../../features/hero-hall/Studio.jsx';
import { PaintControls } from '../../features/hero-hall/Workshop.jsx';
import { appearance } from '../../features/hero-hall/appearance.js';
import { starterPaint } from '../../features/hero-hall/wardrobe.js';
import InterpretationQuestions from '../sharing/InterpretationQuestions.jsx';

function MiniatureEditor({ char, patch }) {
  // La proyección visual del servidor corresponde a la última carga. El borrador
  // ya puede tener otra especie, clase o equipo aunque aún no se haya guardado.
  const [step,setStep] = useState(null);
  const {designRef,baseRef} = useGuideFocus(step);
  const { race_index, class_index, inventory, miniature } = char;
  const isEmpty = !miniature || Object.keys(miniature).length === 0;
  const effectiveMiniature = isEmpty ? starterPaint(class_index) : miniature;

  useEffect(() => {
    if (isEmpty) patch({ miniature: starterPaint(class_index) });
  }, [isEmpty, class_index, patch]);

  const look = appearance({ race_index, class_index, inventory, miniature: effectiveMiniature });
  const portrait = <PortraitEditor key={JSON.stringify(effectiveMiniature)} hero={char} visual={look.visual} onUpdate={({avatar_path})=>patch({avatar_path})} />;
  return (
    <section className="wizard-miniature" aria-label="Personalizar miniatura">
      <Studio key={step ?? 'preview'} initialStep={step ?? 'Figura'}>
        {step ? <PaintControls hero={char} webGL={supportsFigure()} visual={look.visual} starterMode
          viewer={<Showcase hero={char} look={look} editing starter />} onClose={()=>setStep(null)} review={portrait}
          favorites={char.miniature_favorites ?? []} setFavorites={miniature_favorites=>patch({miniature_favorites})}
          setPaint={miniature=>patch({ miniature })} /> :
          <div className="wizard-workbench">
            <Showcase hero={char} look={look} baseRef={baseRef} onBase={()=>setStep('Peana')} />
            <div className="wizard-design">
              <h3>Tu aspecto</h3>
              <p>Del rostro a la peana, personaliza tu miniatura paso a paso. Los cambios se guardan en el borrador.</p>
              <button type="button" ref={designRef} className="wizard-action is-primary" onClick={()=>setStep('Figura')}>Diseñar aspecto</button>
              {!supportsFigure() && <p>Este dispositivo muestra el retrato en lugar de la vista 3D.</p>}
            </div>
            {portrait}
          </div>}
      </Studio>
    </section>
  );
}

export default function StepIdentidad({ char, patch, errors }) {
  return (
    <div className="space-y-5">
      <label className={labelClass}>
        <span className={labelTextClass}>Nombre (obligatorio)</span>
        <input value={char.name === PLACEHOLDER_NAME ? '' : char.name ?? ''} maxLength={60} onChange={(e) => patch({ name: e.target.value, wizard_data: { ...char.wizard_data, identityName: e.target.value } })}
          required placeholder="¿Cómo se llamará tu héroe?" className={`${inputClass} font-display text-lg`}
          aria-invalid={Boolean(errors.name)} aria-describedby="wizard-name-help" />
        <span id="wizard-name-help" className={`text-xs ${errors.name ? 'text-red-300' : 'text-bone/50'}`}>
          {errors.name || 'Tu grupo verá este nombre en la mesa y en las tiradas.'}
        </span>
      </label>
      <MiniatureEditor char={char} patch={patch} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={labelClass}><span className={labelTextClass}>Pronombres (opcional)</span>
          <input value={char.pronouns ?? ''} onChange={(e) => patch({ pronouns: e.target.value })} placeholder="Ella, él, elle…" className={inputClass} /></label>
        <label className={labelClass}><span className={labelTextClass}>Alineamiento (opcional)</span>
          <select value={char.alignment ?? ''} onChange={(e) => patch({ alignment: e.target.value })} className={inputClass}>
            <option value="">Sin definir</option>{ALIGNMENTS.map((a) => <option key={a} value={a}>{a}</option>)}
          </select></label>
      </div>
      <label className={labelClass}><span className={labelTextClass}>Trasfondo narrativo (opcional)</span>
        <input value={char.background ?? ''} onChange={(e) => patch({ background: e.target.value })} placeholder="Una antigua guardiana, un viajero sin hogar…" className={inputClass} />
        <span className="text-xs text-bone/50">Forma parte de tu historia; no concede competencias ni equipo.</span></label>
      <label className={labelClass}><span className={labelTextClass}>Notas iniciales (opcional)</span>
        <textarea value={char.notes ?? ''} onChange={(e) => patch({ notes: e.target.value })} rows={4} placeholder="Aspecto, costumbres, por qué se unió al grupo…" className={`${inputClass} resize-y`} />
        <span className="text-xs text-bone/50">Tus compañeros pueden leerlas en tu ficha.</span></label>
      <section aria-label="Preguntas de interpretación">
        <h3 className="mb-2 font-display text-lg text-gold">Lo que mueve a tu héroe (opcional)</h3>
        <InterpretationQuestions characterId={char.id} version={char.campaign_id} />
      </section>
    </div>
  );
}
export function validateIdentidad(char) {
  if (char.name?.length > 60) return { name: 'Usa como máximo 60 caracteres para el nombre.' };
  return hasChosenName(char) ? {} : { name: 'Escribe un nombre: es lo que verá tu grupo en la mesa y en las tiradas.' };
}
