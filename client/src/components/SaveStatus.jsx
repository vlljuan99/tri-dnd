const LABELS = {
  saved: 'Guardado ✓',
  dirty: 'Sin guardar',
  saving: 'Guardando…',
  error: 'No se pudo guardar',
};
const TONES = { saved: 'text-sage', dirty: 'text-ochre', saving: 'text-gold', error: 'text-blood' };

// Estado visible de un autoguardado, con reintento si ha fallado
export default function SaveStatus({ status }) {
  return (
    <span ref={status.ref} className="flex flex-wrap items-center gap-2 text-xs">
      <span role="status" aria-live="polite" className={TONES[status.state]}>
        {LABELS[status.state]}
        {status.error && `: ${status.error}`}
      </span>
      {status.state === 'error' && (
        <button type="button" onClick={status.retry} className="text-gold underline">
          Reintentar
        </button>
      )}
    </span>
  );
}
