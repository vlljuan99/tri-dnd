const LABELS = { saved: 'Guardado', dirty: 'Cambios pendientes…', saving: 'Guardando…' };

/** Estado del guardado. Si falla, avisa de que los demás siguen viendo lo de antes. */
export function SaveNotice({ status }) {
  if (status.state === 'error') {
    return (
      <p ref={status.ref} role="alert" className="sharing-status is-error">
        No se ha guardado: tu grupo sigue viendo lo anterior.{' '}
        <button type="button" onClick={() => status.retry()}>Reintentar</button>
      </p>
    );
  }
  return <p ref={status.ref} role="status" className="sharing-status">{LABELS[status.state]}</p>;
}

export function LoadError({ message, retry }) {
  return (
    <p role="alert" className="sharing-status is-error">
      {message} <button type="button" onClick={retry}>Reintentar</button>
    </p>
  );
}
