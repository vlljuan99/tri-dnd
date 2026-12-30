import { deriveWizardPreview, previewCharacter, wizardPreviewDeltas } from '../../lib/wizardPreview.js';
import WizardDialog from './WizardDialog.jsx';

/** Qué pasaría con el borrador si se aplica el cambio. Solo informa. */
export default function ChangePreview({ char, candidate, context, onApply, onCancel }) {
  const { label, loading, fields, lost = [], kept = [], redo = [] } = candidate;
  const deltas = loading ? [] : wizardPreviewDeltas(
    deriveWizardPreview(char, context), deriveWizardPreview(previewCharacter(char, fields), context),
  );
  return (
    <WizardDialog title={`¿Cambiar a ${label}?`} onClose={onCancel}>
      <div className="wizard-dialog-body" aria-live="polite">
        {loading ? <p>Comprobando tus conjuros…</p> : <>
          {lost.length > 0 && <section className="wizard-change-lost">
            <h3>Se pierde</h3>
            <dl>{lost.map((entry) => <div key={entry.label}><dt>{entry.label}</dt><dd>{entry.items.join(' · ')}</dd></div>)}</dl>
          </section>}
          {kept.length > 0 && <section><h3>Se conserva</h3><p>{kept.join(' · ')}</p></section>}
          {redo.length > 0 && <section><h3>Tendrás que elegir</h3><p>{redo.join(' · ')}</p></section>}
          <section><h3>Tus cifras</h3><p>{deltas.join(' · ') || 'Sin cambios en las estadísticas.'}</p></section>
        </>}
      </div>
      <footer>
        <button type="button" onClick={onCancel} className="wizard-action">Cancelar</button>
        <button type="button" onClick={onApply} disabled={loading} className="wizard-action is-primary">Aplicar cambio</button>
      </footer>
    </WizardDialog>
  );
}
