import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';

const NONE = { equipment: [], actions: [] };

/** Favoritos de una ficha propia. Quien llama enseña el error de cada cambio. */
export function useFavorites(characterId, enabled = true) {
  const [favorites, setFavorites] = useState(NONE);
  const [error, setError] = useState('');
  const url = `/characters/${characterId}/favoritos`;

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    setFavorites(NONE);
    api(url)
      .then((response) => { if (!cancelled) setFavorites(response.favorites); })
      .catch((e) => { if (!cancelled) setError(e.message || 'No se pudieron cargar los favoritos.'); });
    return () => { cancelled = true; };
  }, [url, enabled]);

  const send = useCallback(async (path, options) => {
    setError('');
    try {
      setFavorites((await api(`${url}${path}`, options)).favorites);
      return true;
    } catch (e) {
      setError(e.message || 'No se pudo guardar.');
      return false;
    }
  }, [url]);

  return {
    ...favorites,
    error,
    saveLoadout: (name) => send('/equipo', { method: 'POST', body: { name } }),
    removeLoadout: (id) => send(`/equipo/${id}`, { method: 'DELETE' }),
    saveActions: (actions) => send('/acciones', { method: 'PUT', body: { actions } }),
  };
}
