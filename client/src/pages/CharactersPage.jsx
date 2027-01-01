import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import HeroHall, { FigureBoundary, supportsFigure } from '../features/hero-hall/HeroHall.jsx';
import ConfirmationDialog from '../components/ConfirmationDialog.jsx';
import { SECTION_TITLE, recoverFocus } from '../lib/focus.js';
import { srdCampaignPath } from '../lib/srdCampaign.js';

const PrimordialGallery = lazy(() => import('../features/hero-hall/PrimordialGallery.jsx'));
const DM_CATEGORY_LABELS = {
  enemigo: 'Enemigo',
  jefe: 'Jefe',
  pnj: 'PNJ',
};

const DM_CATEGORY_STYLES = {
  enemigo: 'border-blood/50 bg-blood/10 text-blood',
  jefe: 'border-ochre/50 bg-ochre/10 text-ochre',
  pnj: 'border-moss/50 bg-moss/10 text-moss',
};

function dmCategory(character) {
  return DM_CATEGORY_LABELS[character.dm_category] ? character.dm_category : 'jefe';
}

function AvatarBadge({ character }) {
  if (character.avatar_path) {
    return (
      <img
        src={character.avatar_path}
        alt={`Icono de ${character.name}`}
        className="h-16 w-16 shrink-0 rounded-full border-2 border-ember/50 object-cover shadow-sm"
      />
    );
  }
  return (
    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-2 border-ember/30 bg-ember/10 font-display text-2xl text-ember">
      {character.name?.trim()?.[0]?.toUpperCase() ?? '?'}
    </div>
  );
}

function HpBar({ current, max }) {
  if (!Number.isInteger(max) || max <= 0) return null;
  const ratio = Math.max(0, Math.min(1, current / max));
  const color = ratio > 0.5 ? 'bg-moss' : ratio > 0.25 ? 'bg-ochre' : 'bg-ember';
  return (
    <div className="flex items-center gap-1.5">
      <div className="h-2 w-20 overflow-hidden rounded-sm bg-ink/10">
        <div className={`h-full ${color}`} style={{ width: `${ratio * 100}%` }} />
      </div>
      <span className="font-mono text-xs text-ink/60">
        {current}/{max}
      </span>
    </div>
  );
}

export default function CharactersPage() {
  const [characters, setCharacters] = useState(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [classifyingId, setClassifyingId] = useState(null);
  const [names, setNames] = useState({});
  const [dmView, setDmView] = useState(false);
  const [dragonOpen, setDragonOpen] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    api('/characters')
      .then(({ characters: loadedCharacters }) => {
        setCharacters(loadedCharacters);
        const campaignIds = [
          null,
          ...new Set(
            loadedCharacters
              .map((character) => character.campaign_id)
              .filter((campaignId) => Number.isInteger(campaignId))
          ),
        ];
        return Promise.all(
          campaignIds.map(async (campaignId) => {
            try {
              const [classResponse, raceResponse] = await Promise.all([
                api(srdCampaignPath('classes', campaignId)),
                api(srdCampaignPath('races', campaignId)),
              ]);
              return { campaignId, classes: classResponse.results, races: raceResponse.results };
            } catch {
              return { campaignId, classes: [], races: [] };
            }
          })
        );
      })
      .then((responses) => {
        if (!responses) return;
        const byIndex = (rows) => Object.fromEntries(rows.map((entry) => [entry.index, entry.name]));
        setNames(Object.fromEntries(responses.map(({ campaignId, classes, races }) =>
          [campaignId, { classes: byIndex(classes), races: byIndex(races) }])));
      })
      .catch((e) => setError(e.message));
  }, []);

  async function createCharacter(kind = 'pj', dmCategoryValue = null) {
    setCreating(true);
    try {
      // El PJ nace como borrador: el asistente guiado se encarga de
      // completarlo paso a paso, nunca se abre una ficha vacía directamente.
      // Un jefe no pasa por el asistente (no elige clase/raza del SRD): va
      // directo a la ficha completa para que el DM rellene sus stats.
      const body = kind === 'boss' ? { kind, dm_category: dmCategoryValue ?? 'jefe' } : { kind };
      const { character } = await api('/characters', { method: 'POST', body });
      navigate(kind === 'boss' ? `/personajes/${character.id}` : `/personajes/${character.id}/asistente`);
    } catch (err) {
      setError(err.message);
      setCreating(false);
    }
  }

  async function deleteCharacter() {
    setDeleting(true);
    try {
      await api('/characters/' + removing.id, { method: 'DELETE' });
      setCharacters((rows) => rows.filter((row) => row.id !== removing.id));
    } catch (cause) {
      setError(cause.message);
    } finally {
      setDeleting(false);
      setRemoving(null);
      recoverFocus();
    }
  }

  async function classifyDmCharacter(character, category) {
    if (category === dmCategory(character)) return;
    setClassifyingId(character.id);
    setError('');
    try {
      const { character: updated } = await api(`/characters/${character.id}`, {
        method: 'PUT',
        body: { dm_category: category },
      });
      setCharacters((list) => list.map((c) => (c.id === character.id ? updated : c)));
    } catch (err) {
      setError(err.message);
    } finally {
      setClassifyingId(null);
    }
  }

  const playerCharacters = characters?.filter((c) => c.kind !== 'boss') ?? [];
  const dmCharacters = characters?.filter((c) => c.kind === 'boss') ?? [];

  function dmCard(c) {
    const category = dmCategory(c);
    return (
      <li
        key={c.id}
        className="journal-hero group overflow-hidden rounded-md border border-ink/20 bg-parchment-100/70 shadow-sm transition-shadow hover:shadow-md"
      >
        <Link
          to={`/personajes/${c.id}`}
          className="flex gap-3 p-4"
        >
          <AvatarBadge character={c} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="min-w-0 flex-1 truncate font-display text-lg font-semibold text-ink">{c.name}</span>
              <span className={DM_CATEGORY_STYLES[category]}>{DM_CATEGORY_LABELS[category]}</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <HpBar current={c.hp_current} max={c.hp_max} />
              {c.hp_current <= 0 && c.death_state === 'dead' && <span className="font-semibold text-blood">Muerto</span>}
              <span>CA {c.ac}</span>
              <span>Nivel {c.level}</span>
            </div>
          </div>
        </Link>
        <div className="flex items-center gap-2 border-t border-ink/10 px-3 py-2">
            <label className="text-xs text-ink/55" htmlFor={`dm-category-${c.id}`}>
              Organizar como
            </label>
            <select
              id={`dm-category-${c.id}`}
              value={category}
              disabled={classifyingId === c.id}
              onChange={(e) => classifyDmCharacter(c, e.target.value)}
              className="min-w-0 flex-1 rounded-sm border border-ink/20 bg-parchment-100 px-2 py-1 text-xs text-ink focus:border-ember focus:outline-none disabled:opacity-40"
            >
              <option value="enemigo">Enemigo</option>
              <option value="pnj">PNJ</option>
              <option value="jefe">Jefe</option>
            </select>
        </div>
        <button
          onClick={() => setRemoving(c)}
          className="w-full border-t border-ink/10 py-1 text-xs text-ink/40 hover:text-ember"
        >
          Retirar ficha del DM
        </button>
      </li>
    );
  }

  return (
    <div className="hero-hall">
      <div className="hero-heading">
        <h2 {...SECTION_TITLE} className="font-display font-semibold">Salón de héroes</h2>
        <div className="hero-modes">
          <button aria-pressed={!dmView} onClick={() => setDmView(false)}>Aventureros</button>
          <button aria-pressed={dmView} onClick={() => setDmView(true)}>PNJ y enemigos</button>
        </div>
      </div>
      {error && <p role="alert" className="mb-4 text-sm text-ember">{error}</p>}
      {characters === null ? (
        !error && <p>Cargando…</p>
      ) : !dmView ? (
        <HeroHall heroes={playerCharacters} names={names} creating={creating} onCreate={() => createCharacter('pj')}
          onRemove={setRemoving} onUpdate={(updated) => setCharacters((rows) => rows.map((row) => row.id === updated.id ? updated : row))} />
      ) : (
          <section>
            <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h3 className="font-display text-xl font-semibold text-ink">PNJ y enemigos</h3>
                <p className="text-sm text-ink/55">
                  Fichas completas controladas por el DM, separadas de los personajes jugadores.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => createCharacter('boss', 'enemigo')}
                  disabled={creating}
                  className="rounded-sm border border-blood/40 px-3 py-2 font-display text-sm tracking-wide text-blood hover:bg-blood/10 disabled:opacity-40"
                >
                  + Enemigo
                </button>
                <button
                  onClick={() => createCharacter('boss', 'pnj')}
                  disabled={creating}
                  className="rounded-sm border border-moss/40 px-3 py-2 font-display text-sm tracking-wide text-moss hover:bg-moss/10 disabled:opacity-40"
                >
                  + PNJ
                </button>
                <button
                  onClick={() => createCharacter('boss', 'jefe')}
                  disabled={creating}
                  className="rounded-sm border border-ochre/40 px-3 py-2 font-display text-sm tracking-wide text-ochre hover:bg-ochre/10 disabled:opacity-40"
                >
                  + Jefe
                </button>
              </div>
            </div>
            <button type="button" className="hero-upgrade mb-4" disabled={!supportsFigure()}
              title={supportsFigure() ? 'Abrir exposición 3D' : 'La exposición necesita WebGL'} onClick={()=>setDragonOpen(true)}>
              Ver dragón primordial
            </button>
            {dragonOpen && <Suspense fallback={<p>Preparando la miniatura…</p>}>
              <FigureBoundary fallback={<p role="alert">No se pudo cargar la figura 3D.</p>}>
                <PrimordialGallery onClose={()=>setDragonOpen(false)} />
              </FigureBoundary>
            </Suspense>}
            {dmCharacters.length === 0 ? (
              <p className="rounded-md border border-dashed border-ink/20 p-4 text-sm italic text-ink/55">
                Aún no tienes PNJ, enemigos ni jefes con ficha propia.
              </p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {dmCharacters.map(dmCard)}
              </ul>
            )}
          </section>
      )}
      <ConfirmationDialog open={Boolean(removing)} busy={deleting}
        title={removing?.status === 'draft' ? 'Descartar borrador' : 'Retirar personaje'}
        description={'¿Eliminar a ' + removing?.name + ' para siempre?'}
        confirmLabel="Eliminar" onCancel={() => setRemoving(null)} onConfirm={deleteCharacter} />
    </div>
  );
}
