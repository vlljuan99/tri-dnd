import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useRoom } from '../../store/socket.js';
import SharedPresentation from './SharedPresentation.jsx';
import './sharing.css';

/** Hoja de grupo de una campaña. Se vuelve a pedir con cada aviso de la mesa y al reconectar. */
export default function GroupSheet({ campaignId, exceptId = null }) {
  const membersVersion = useRoom((s) => s.membersVersion);
  const removedCampaignId = useRoom((s) => s.removedCampaignId);
  const [characters, setCharacters] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    api(`/campaigns/${campaignId}/hoja-de-grupo`)
      .then((response) => { if (!cancelled) { setCharacters(response.characters); setError(''); } })
      .catch((cause) => {
        if (cancelled) return;
        // Sin permiso o sin respuesta no se deja a la vista nada que quizá ya no se comparta.
        setCharacters(null);
        setError(cause.message || 'No se pudo cargar la hoja de grupo.');
      });
    return () => { cancelled = true; };
  }, [campaignId, membersVersion, removedCampaignId]);

  if (error) return <p role="alert" className="sharing-status is-error">{error}</p>;
  if (!characters) return <p className="sharing-status">Cargando…</p>;
  const shown = characters.filter(({ characterId }) => characterId !== Number(exceptId));
  if (!shown.length) return <p className="sharing-hint">Todavía no hay compañeros con personaje.</p>;
  return (
    <ul className="sharing-group" aria-label="Hoja de grupo">
      {shown.map((character) => (
        <li key={character.characterId}>
          <h3>{character.name}</h3>
          <SharedPresentation presentation={character} />
        </li>
      ))}
    </ul>
  );
}
