import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../../api.js';
import LevelUpDialog from '../../../components/LevelUpDialog.jsx';
import { CLASS_NAMES } from '../../../lib/dnd.js';
import { useRoom } from '../../../store/socket.js';

// Avisos de la mesa que esperan una decisión del jugador: elegir personaje al
// unirse, subir al nivel concedido y reintentar una aventura perdida.

const bar = 'flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-gold/30 bg-night-900 px-4 py-2 text-sm text-bone';
const primary = 'min-h-9 rounded-sm bg-gold px-4 py-1.5 font-display text-sm text-night-950 hover:bg-gold/90 disabled:opacity-50';

export function DefeatNotice({ onRetry }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <div role="status" className={bar}>
      <span>La aventura terminó en derrota.{error && <span className="ml-2 text-red-300">{error}</span>}</span>
      <button type="button" disabled={busy} className={primary}
        onClick={async () => { setBusy(true); setError((await onRetry()) ?? ''); setBusy(false); }}>
        {busy ? 'Montando la mesa…' : 'Reintentar'}
      </button>
    </div>
  );
}

export function LevelUpNotice({ characterId }) {
  const version = useRoom((s) => s.grantedLevelVersion);
  const [sheet, setSheet] = useState(null);
  const [open, setOpen] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api(`/characters/${characterId}`)
      .then((response) => { if (!cancelled) setSheet(response); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [characterId, version, reload]);

  const leveling = sheet?.leveling;
  if (!leveling?.canLevelUp || !leveling.preview) return null;
  return (
    <>
      <div role="status" className={bar}>
        <span>
          {sheet.character.name} es de nivel {sheet.character.level} y esta partida llega al {leveling.grantedLevel}. Sube antes de empezar a pelear.
        </span>
        <button type="button" className={primary} onClick={() => setOpen(true)}>Subir al nivel {leveling.preview.toLevel}</button>
      </div>
      {open && (
        <LevelUpDialog
          key={leveling.preview.toLevel}
          characterId={characterId}
          character={sheet.character}
          preview={leveling.preview}
          onClose={() => setOpen(false)}
          onDone={() => { setOpen(false); setReload((n) => n + 1); }}
        />
      )}
    </>
  );
}

export function ChooseCharacter({ campaignId, startingLevel, onJoined }) {
  const [characters, setCharacters] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/characters')
      .then(({ characters: rows }) => setCharacters(rows.filter((row) => row.kind === 'pj' && row.status === 'complete' && !row.campaign_id)))
      .catch(() => setCharacters([]));
  }, []);

  async function join(id) {
    setBusy(true);
    setError('');
    try {
      await api(`/characters/${id}`, { method: 'PUT', body: { campaign_id: campaignId } });
      await onJoined();
    } catch (cause) {
      setError(cause.message || 'No se pudo unir el personaje.');
      setBusy(false);
    }
  }

  if (characters === null) return null;
  return (
    <section aria-label="Elige tu personaje" className="border-b border-gold/30 bg-night-900 px-4 py-3 text-bone">
      <h2 className="font-display text-lg text-gold">¿Con quién juegas?</h2>
      <p className="mt-0.5 text-sm text-bone/70">
        {characters.length ? 'Elige un personaje para entrar en el tablero.' : 'No tienes personajes libres. Crea uno y elige esta campaña en el primer paso.'}
        {startingLevel > 1 && ` Esta mesa empieza en nivel ${startingLevel}.`}
      </p>
      {error && <p role="alert" className="mt-1 text-sm text-red-300">{error}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {characters.map((character) => (
          <button key={character.id} type="button" disabled={busy} onClick={() => join(character.id)} className={primary}>
            {character.name} · {[CLASS_NAMES[character.class_index], `nivel ${character.level}`].filter(Boolean).join(' ')}
          </button>
        ))}
        <Link to="/personajes" className="px-2 py-1.5 text-sm text-gold underline underline-offset-4">Crear personaje</Link>
      </div>
    </section>
  );
}
