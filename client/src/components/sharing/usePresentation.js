import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
import { useAutosave } from '../../hooks/useAutosave.js';
import { toastError } from '../../store/toast.js';

/**
 * Presentación propia: respuestas, qué se comparte y qué se puede compartir.
 * `version` cambia cuando la ficha obliga a volver a leerla (otra campaña, una
 * competencia nueva) y `flush` guarda antes esos cambios pendientes.
 */
export function usePresentation(characterId, { version = '', flush = null } = {}) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const flushRef = useRef(flush);
  flushRef.current = flush;

  useEffect(() => {
    let cancelled = false;
    Promise.resolve(flushRef.current?.())
      .then(() => api(`/characters/${characterId}/presentacion`))
      .then((response) => { if (!cancelled) { setData(response); setError(''); } })
      .catch((cause) => { if (!cancelled) setError(cause.message || 'No se pudo cargar.'); });
    return () => { cancelled = true; };
  }, [characterId, version, attempt]);

  return { data, error, retry: useCallback(() => setAttempt((n) => n + 1), []) };
}

/** Borrador que se guarda solo; `toBody` elige qué apartados se envían. */
export function usePresentationDraft(characterId, source, snapshot, toBody) {
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  return useAutosave({
    source,
    snapshot,
    save: async (draft) => {
      try {
        await api(`/characters/${characterId}/presentacion`, { method: 'PUT', body: toBody(draft) });
      } catch (cause) {
        // Al salir del paso ya no queda aviso en pantalla que lo cuente.
        if (!mounted.current) toastError('No se pudo guardar lo que compartes. Revísalo en tu ficha.');
        throw cause;
      }
    },
  });
}
