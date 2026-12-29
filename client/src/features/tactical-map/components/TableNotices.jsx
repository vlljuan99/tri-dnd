import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTableCharacter } from '../../../hooks/useTableCharacter.js';
import { buildMesaReturnSearch } from '../../../lib/characterReturn.js';
import { startingLevelText } from '../../../lib/startingLevel.js';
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
  // «Luego» encoge el aviso, no lo quita: sigue ahí hasta completar el nivel.
  const laterKey = `tridnd:nivel-luego:${characterId}`;
  const [later, setLater] = useState(() => { try { return Number(localStorage.getItem(laterKey)) || 0; } catch { return 0; } });

  useEffect(() => {
    let cancelled = false;
    api(`/characters/${characterId}`)
      .then((response) => { if (!cancelled) setSheet(response); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [characterId, version, reload]);

  const leveling = sheet?.leveling;
  // Al confirmar el último nivel la mesa refresca la ficha y el aviso se va,
  // pero la ventana abierta se queda hasta que se cierre.
  if (!leveling?.preview && !open) return null;
  const { grantedLevel, preview } = leveling;
  const close = () => { setOpen(false); setReload((n) => n + 1); };
  const postpone = () => {
    setLater(grantedLevel);
    try { localStorage.setItem(laterKey, String(grantedLevel)); } catch { /* Solo en esta visita. */ }
  };
  const action = preview && (preview.draft ? `Seguir con el nivel ${preview.toLevel}` : `Subir al nivel ${preview.toLevel}`);
  return (
    <>
      {preview && (later >= grantedLevel ? (
        <div className="flex justify-end border-b border-gold/20 bg-night-900 px-4 py-1">
          <button type="button" onClick={() => setOpen(true)} className="min-h-9 px-2 text-sm text-gold underline underline-offset-4">{action}</button>
        </div>
      ) : (
        <div role="status" className={bar}>
          <span>
            {sheet.character.name} puede subir al nivel {preview.toLevel}{grantedLevel > preview.toLevel && `, y después hasta el ${grantedLevel}`}.
            {preview.reason && ` ${preview.reason}.`}
          </span>
          <span className="flex gap-2">
            <button type="button" className="min-h-9 rounded-sm border border-bone/25 px-3 text-sm text-bone/80 hover:bg-bone/5" onClick={postpone}>Luego</button>
            <button type="button" className={primary} onClick={() => setOpen(true)}>{action}</button>
          </span>
        </div>
      ))}
      {open && <LevelUpDialog characterId={characterId} character={sheet.character} onClose={close} onDone={close} />}
    </>
  );
}

export function ChooseCharacter({ campaignId, startingLevel, draft = null, onJoined }) {
  const table = useTableCharacter(campaignId);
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

  if (draft) {
    return (
      <section aria-label="Tu personaje a medias" className={bar}>
        <span>«{draft.name}» está a medio crear. Entrará en el tablero cuando lo termines.</span>
        <Link to={`/personajes/${draft.id}/asistente${buildMesaReturnSearch(campaignId)}`} className={primary}>
          Seguir creándolo
        </Link>
      </section>
    );
  }
  if (characters === null) return null;
  return (
    <section aria-label="Elige tu personaje" className="border-b border-gold/30 bg-night-900 px-4 py-3 text-bone">
      <h2 className="font-display text-lg text-gold">¿Con quién juegas?</h2>
      <p className="mt-0.5 text-sm text-bone/70">
        {characters.length ? 'Elige un personaje para entrar en el tablero.' : 'No tienes personajes libres. Crea uno: quedará asignado a esta mesa y volverás aquí al terminar.'}
        {startingLevel > 1 && ` ${startingLevelText(startingLevel)}`}
      </p>
      {(error || table.error) && <p role="alert" className="mt-1 text-sm text-red-300">{error || table.error}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {characters.map((character) => (
          <button key={character.id} type="button" disabled={busy} onClick={() => join(character.id)} className={primary}>
            {character.name} · {[CLASS_NAMES[character.class_index], `nivel ${character.level}`].filter(Boolean).join(' ')}
          </button>
        ))}
        <button
          type="button"
          disabled={busy || table.creating}
          onClick={table.create}
          className={characters.length ? 'min-h-9 px-2 py-1.5 text-sm text-gold underline underline-offset-4 disabled:opacity-50' : primary}
        >
          {table.creating ? 'Creando…' : 'Crear personaje'}
        </button>
      </div>
    </section>
  );
}
