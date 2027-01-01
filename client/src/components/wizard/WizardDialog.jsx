import { useEffect, useId, useRef } from 'react';
import './comparison.css';

/** Ventana nativa del asistente: retiene el foco y lo devuelve al cerrar. */
export default function WizardDialog({ title, onClose, wide = false, children }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={titleId} className={`wizard-dialog ${wide ? 'is-wide' : ''}`}
      onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <header>
        <h2 id={titleId}>{title}</h2>
        <button type="button" onClick={onClose} aria-label="Cerrar" className="wizard-action">✕</button>
      </header>
      {children}
    </dialog>
  );
}
