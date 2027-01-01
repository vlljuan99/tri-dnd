import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

const NONE = { equipment: [], actions: [] };

/** Favoritos de una ficha propia. Quien llama enseña el error de cada cambio. */
export function useFavorites(characterId, enabled = true) {
  const [favorites, setFavorites] = useState(NONE);
  const [error, setError] = useState('');
  // Lo guardado manda sobre una carga inicial que llegue más tarde
  const saved = useRef(false);
  const url = `/characters/${characterId}/favoritos`;

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    saved.current = false;
    setFavorites(NONE);
    api(url)
      .then((response) => { if (!cancelled && !saved.current) setFavorites(response.favorites); })
      .catch((e) => { if (!cancelled && !saved.current) setError(e.message || 'No se pudieron cargar los favoritos.'); });
    return () => { cancelled = true; };
  }, [url, enabled]);

  const send = useCallback(async (path, options) => {
    setError('');
    try {
      const { favorites: next } = await api(`${url}${path}`, options);
      saved.current = true;
      setFavorites(next);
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
