import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../../api.js';
import { CLASS_NAMES } from '../../../lib/dnd.js';

const primary = 'rounded-sm bg-gold px-4 py-2 font-display text-sm text-night-950 hover:bg-gold/90 disabled:opacity-50';
const secondary = 'rounded-sm border border-gold/40 px-4 py-2 text-sm text-gold hover:bg-gold/10 disabled:opacity-50';

// Ensayar la campaña: elegir héroe y abrir la copia, o retomar la que se dejó a
// medias. El DM juega en una copia; aquí no se toca nada de la campaña.
export default function RehearsalDialog({ campaign, onClose }) {
  const navigate = useNavigate();
  const dialogRef = useRef(null);
  const url = `/campaigns/${campaign.id}/ensayo`;
  const [current, setCurrent] = useState(undefined); // undefined: cargando · null: no hay
  const [heroes, setHeroes] = useState([]);
  const [heroId, setHeroId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    dialogRef.current?.showModal();
    Promise.all([api(url), api('/characters')])
      .then(([{ rehearsal }, { characters }]) => {
        setCurrent(rehearsal);
        setHeroes(characters.filter((row) => row.kind === 'pj' && row.status === 'complete'));
      })
      .catch((cause) => setError(cause.message));
  }, [url]);

  const enter = (rehearsal) => navigate(`/campanas/${rehearsal.campaignId}`);

  async function run(action) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="rehearsal-title"
      onClose={onClose}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-lg border border-gold/25 bg-night-900 p-5 text-bone backdrop:bg-black/70"
    >
      <h2 id="rehearsal-title" className="font-display text-xl text-gold">Ensayar «{campaign.name}»</h2>
      {current ? (
        <>
          <p className="mt-2 text-sm leading-relaxed text-bone/80">
            Dejaste un ensayo a medias{current.heroName ? ` con ${current.heroName}` : ''}. Es una copia del{' '}
            {new Date(`${current.createdAt.replace(' ', 'T')}Z`).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' })}: lo que
            hayas cambiado después en el Taller no está en ella.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" className={primary} onClick={() => enter(current)}>Retomar el ensayo</button>
            <button
              type="button"
              disabled={busy}
              className={secondary}
              onClick={() => run(async () => { await api(url, { method: 'DELETE' }); setCurrent(null); })}
            >
              Descartarlo
            </button>
            <button type="button" className="px-2 text-sm text-bone/70 hover:text-bone" onClick={() => dialogRef.current.close()}>Cancelar</button>
          </div>
        </>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            run(async () => {
              const { rehearsal } = await api(url, { method: 'POST', body: { characterId: heroId ? Number(heroId) : null } });
              enter(rehearsal);
            });
          }}
        >
          <p className="mt-2 text-sm leading-relaxed text-bone/80">
            Juegas en una copia que se borra al salir. Tu campaña y tus personajes se quedan como están.
          </p>
          <label htmlFor="rehearsal-hero" className="mt-4 block text-sm text-bone/70">¿Con quién la recorres?</label>
          <select
            id="rehearsal-hero"
            value={heroId}
            onChange={(event) => setHeroId(event.target.value)}
            className="mt-1 w-full rounded-sm border border-bone/25 bg-night-950 px-3 py-2 text-bone focus:border-gold focus:outline-none"
          >
            <option value="">Héroe de prueba · Guerrero de nivel {campaign.startingLevel ?? 1}</option>
            {heroes.map((hero) => (
              <option key={hero.id} value={hero.id}>
                Copia de {hero.name} · {[CLASS_NAMES[hero.class_index], `nivel ${hero.level}`].filter(Boolean).join(' de ')}
              </option>
            ))}
          </select>
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="submit" className={primary} disabled={busy || current === undefined}>
              {busy ? 'Preparando la copia…' : 'Empezar el ensayo'}
            </button>
            <button type="button" className={secondary} onClick={() => dialogRef.current.close()}>Cancelar</button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
    </dialog>
  );
}
