import { useCallback, useEffect, useRef, useState } from 'react';
import { createAutosaver } from '../lib/autosave.js';

// Borrador que se guarda solo. `source` es lo que hay en el servidor;
// `registerGuard` apunta el guardado pendiente para que la navegación lo espere.
export function useAutosave({ source, snapshot, validate, save, registerGuard }) {
  const [draft, setDraft] = useState(source);
  const [status, setStatus] = useState({ state: 'saved', error: '' });
  const draftRef = useRef(source);
  const latest = useRef({});
  latest.current = { validate, save, source };
  const saverRef = useRef(null);
  if (!saverRef.current) {
    saverRef.current = createAutosaver({
      initial: source,
      snapshot,
      validate: (value) => latest.current.validate?.(value) ?? '',
      save: (value) => latest.current.save(value),
      onStatus: (state, error) => setStatus({ state, error }),
    });
  }
  const saver = saverRef.current;

  const change = useCallback((patch) => {
    draftRef.current = { ...draftRef.current, ...patch };
    setDraft(draftRef.current);
    saver.edit(draftRef.current);
  }, [saver]);

  const sourceSnapshot = snapshot(source);
  useEffect(() => {
    if (!saver.adopt(latest.current.source)) return;
    draftRef.current = latest.current.source;
    setDraft(draftRef.current);
  }, [saver, sourceSnapshot]);

  // Si algo impide salir, que se vea qué: se lleva la vista hasta el aviso
  const statusRef = useRef(null);
  useEffect(
    () =>
      registerGuard?.(async () => {
        const saved = await saver.flush();
        if (!saved) requestAnimationFrame(() => statusRef.current?.scrollIntoView({ block: 'center' }));
        return saved;
      }),
    [registerGuard, saver]
  );

  useEffect(() => {
    // Cerrar o recargar no puede esperar a la petición: avisa el navegador
    function warnBeforeUnload(event) {
      if (!saver.pending()) return;
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', warnBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', warnBeforeUnload);
      // Salidas que no esperan (Atrás del navegador, cambiar de entrada)
      void saver.flush();
    };
  }, [saver]);

  return { draft, change, status: { ...status, ref: statusRef, retry: saver.flush }, flush: saver.flush };
}
