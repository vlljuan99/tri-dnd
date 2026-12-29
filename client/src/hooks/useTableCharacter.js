import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { buildMesaReturnSearch } from '../lib/characterReturn.js';

// Crear un personaje desde la mesa: nace asignado a ella y el asistente
// devuelve aquí al terminar.
export function useTableCharacter(campaignId) {
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  async function create() {
    setCreating(true);
    setError('');
    try {
      const { character } = await api('/characters', { method: 'POST', body: { kind: 'pj', campaign_id: Number(campaignId) } });
      navigate(`/personajes/${character.id}/asistente${buildMesaReturnSearch(campaignId)}`);
    } catch (cause) {
      setError(cause.message || 'No se pudo crear el personaje.');
      setCreating(false);
    }
  }

  return { create, creating, error };
}
