import { useId, useState } from 'react';
import { PLAY_STYLES, playStyleOptions } from '../../lib/playStyles.js';
import { CreatorEmblem } from './CreatorSelection.jsx';
import './comparison.css';

/** Entrada opcional: propone clases por escena. La galería sigue debajo. */
export default function PlayStyleGuide({ classes, selected, onChoose, onCompare }) {
  const [open, setOpen] = useState(false);
  const [styleId, setStyleId] = useState(null);
  const panelId = useId();
  const style = PLAY_STYLES.find((entry) => entry.id === styleId);
  const options = playStyleOptions(styleId, classes);

  return (
    <section className="wizard-guide" aria-label="Ayuda por estilo de juego">
      <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)} className="wizard-action">
        {open ? 'Ocultar la ayuda' : '¿No sabes cuál? Elige por una escena'}
      </button>
      {open && <div id={panelId} className="wizard-guide-panel">
        <p id={`${panelId}-label`}>¿Qué te apetece hacer?</p>
        <div role="group" aria-labelledby={`${panelId}-label`} className="wizard-guide-styles">
          {PLAY_STYLES.map((entry) => (
            <button key={entry.id} type="button" aria-pressed={entry.id === styleId} onClick={() => setStyleId(entry.id)} className="wizard-action">
              {entry.id === styleId ? '✓ ' : ''}{entry.name}
            </button>
          ))}
        </div>
        <div aria-live="polite">
          {style && <>
            <p className="wizard-guide-scene">{style.scene}</p>
            {options.length === 0 && <p>Tu campaña no ofrece clases para esta escena. Elige abajo.</p>}
            <ul>
              {options.map((option) => (
                <li key={option.index}>
                  <h3><CreatorEmblem category="classes" index={option.index} className="size-6" />{option.entry.name}</h3>
                  <p>{option.reason}</p>
                  <p><b>Turno típico.</b> {option.turn}</p>
                  <p><b>Tendrás que gestionar.</b> {option.manage}</p>
                  {option.index === selected
                    ? <p className="wizard-guide-chosen">✓ Es tu clase</p>
                    : <button type="button" onClick={() => onChoose(option.index)} className="wizard-action">Elegir {option.entry.name}</button>}
                </li>
              ))}
            </ul>
            {options.length > 1 && <button type="button" className="wizard-action"
              onClick={() => onCompare({ a: { classIndex: options[0].index }, b: { classIndex: options[1].index } })}>
              Comparar {options[0].entry.name} y {options[1].entry.name}
            </button>}
          </>}
        </div>
      </div>}
    </section>
  );
}
