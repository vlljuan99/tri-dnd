import { Fragment, useCallback, useState } from 'react';
import {
  Link,
  NavLink,
  Navigate,
  Outlet,
  useNavigate,
  useParams,
} from 'react-router-dom';
import { api } from '../../../api.js';
import ConfirmationDialog from '../../../components/ConfirmationDialog.jsx';
import { moveFocus } from '../../../components/SectionNav.jsx';
import { SceneFade } from '../../main-menu/GameArt.jsx';
import TallerMenu from '../components/TallerMenu.jsx';
import RehearsalDialog from '../components/RehearsalDialog.jsx';
import { useTallerProgress } from '../hooks/useTallerProgress.js';
import { campaignTypeOf, stepsForCampaign } from '../steps.js';
import '../taller.css';

// El Taller de campaña: el único lugar de preparación del DM. La barra
// lateral con los pasos numerados y su estado no desaparece nunca; cada paso
// es un panel a la derecha. Sustituye al asistente, la gestión y las
// cabeceras cruzadas de las pantallas antiguas.

function StepIcon({ status, active }) {
  if (status === 'done') {
    return (
      <span
        aria-hidden
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[0.65rem] ${
          active ? 'border-gold bg-gold text-night-950' : 'border-sage/60 text-sage'
        }`}
      >
        ✓
      </span>
    );
  }
  if (status === 'started') {
    return (
      <span
        aria-hidden
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-base leading-none ${
          active ? 'border-gold bg-gold/20 text-gold' : 'border-ochre/70 text-ochre'
        }`}
      >
        ·
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className={`h-5 w-5 shrink-0 rounded-full border ${
        active ? 'border-gold bg-gold/20' : 'border-bone/25'
      }`}
    />
  );
}

export default function TallerLayout() {
  const { id } = useParams();
  const campaignId = Number(id);
  const progress = useTallerProgress(campaignId);
  const { campaign, statuses, readiness, error, loading } = progress;
  const navigate = useNavigate();
  const [rehearsing, setRehearsing] = useState(false);
  const [guideError, setGuideError] = useState('');
  // Destino al que se quería ir cuando algo no se pudo guardar
  const [blockedExit, setBlockedExit] = useState(null);

  const guardedNavigation = useCallback(
    (event, destination) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      event.preventDefault();
      void progress.prepareNavigation().then((canLeave) => {
        if (canLeave) navigate(destination);
        // Entre pasos basta el aviso del propio paso. Fuera del Taller, que decida quien escribe.
        else if (!destination.startsWith(`/campanas/${campaignId}/taller`)) setBlockedExit(destination);
      });
    },
    [campaignId, navigate, progress.prepareNavigation]
  );

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-night-950 text-bone">
        <p className="font-display text-xl text-blood">{error}</p>
        <Link to="/campanas" className="text-gold underline">Volver al hub</Link>
      </div>
    );
  }
  if (loading || !campaign) {
    return (
      <div className="flex h-full items-center justify-center bg-night-950 text-bone">
        <p className="font-display text-lg text-gold">Abriendo el taller…</p>
      </div>
    );
  }
  if (campaign.role !== 'dm') {
    return <Navigate to={`/campanas/${campaignId}`} replace />;
  }
  // Un ensayo no se prepara: las correcciones van a la campaña de verdad
  if (campaign.rehearsalOf) {
    return <Navigate to={`/campanas/${campaign.rehearsalOf}/taller`} replace />;
  }

  const steps = stepsForCampaign(campaign);
  const doneCount = steps.filter((step) => statuses[step.id] === 'done').length;
  const startedCount = steps.filter((step) => statuses[step.id] === 'started').length;
  const isCampaign = campaignTypeOf(campaign) === 'campana';

  // Lo que quede por guardar entra en la copia
  async function openRehearsal() {
    if (await progress.prepareNavigation()) setRehearsing(true);
  }

  async function toggleGuide() {
    setGuideError('');
    try {
      const { campaign: updated } = await api(`/campaigns/${campaignId}`, {
        method: 'PATCH',
        body: { guided: !campaign.guided },
      });
      progress.updateCampaign((current) => ({ ...current, guided: updated.guided }));
    } catch (cause) {
      setGuideError(cause.message);
    }
  }

  const stepItem = (step, index) => (
    <NavLink
      to={`/campanas/${campaignId}/taller/${step.id}`}
      onClick={(event) =>
        guardedNavigation(event, `/campanas/${campaignId}/taller/${step.id}`)
      }
      aria-label={`${index + 1}. ${step.label}: ${
        statuses[step.id] === 'done'
          ? 'completo'
          : statuses[step.id] === 'started'
            ? 'en marcha'
            : 'vacío'
      }`}
      className={({ isActive }) =>
        `flex min-w-0 items-center gap-1.5 rounded-sm px-1.5 py-1.5 text-left md:flex-1 lg:w-full lg:flex-none lg:gap-2.5 lg:px-3 lg:py-2 ${
          isActive
            ? 'border border-gold/40 bg-gold/10 text-gold'
            : 'border border-transparent text-bone/70 hover:bg-bone/5 hover:text-bone'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <StepIcon status={statuses[step.id]} active={isActive} />
          <span className="min-w-0">
            <span className="block truncate font-display text-xs lg:text-sm lg:tracking-wide">
              <span className="hidden lg:inline">{index + 1} · </span>{step.label}
            </span>
            <span className="hidden truncate text-[0.65rem] text-bone/40 lg:block">{step.hint}</span>
          </span>
        </>
      )}
    </NavLink>
  );

  return (
    <SceneFade className="taller flex h-full min-h-0 flex-col text-bone lg:flex-row">
      {/* Barra lateral (en pantallas estrechas, franja superior con todos los pasos a la vista) */}
      <aside className="taller-rail flex shrink-0 flex-col border-b lg:w-64 lg:border-b-0 lg:border-r">
        <div className="taller-head border-b px-4 py-2">
          <TallerMenu onNavigate={guardedNavigation} />
          <div className="taller-title">
            <p className="hidden font-mono text-[0.6rem] uppercase tracking-[0.22em] text-gold/60 lg:block">
              Taller · {isCampaign ? 'Campaña' : 'Escaramuza'}
            </p>
            <h1 className="truncate font-display text-lg tracking-wide text-gold" title={campaign.name}>
              {campaign.name}
            </h1>
          </div>
          <div className="taller-ready">
            {readiness.ready ? (
              <p className="mt-1 text-[0.68rem] leading-snug text-sage">
                ✓ Primera sesión lista: {readiness.start ? `el grupo empieza en «${readiness.start.name}».` : 'tablero activo y grupo preparado.'}
              </p>
            ) : (
              <p className="mt-1 text-[0.68rem] leading-snug text-bone/55">
                Para la primera sesión:{' '}
                {readiness.missing.map((requirement, index) => (
                  <span key={requirement.id}>
                    {index > 0 && ' · '}
                    <Link
                      to={`/campanas/${campaignId}/taller/${requirement.id}`}
                      onClick={(event) =>
                        guardedNavigation(
                          event,
                          `/campanas/${campaignId}/taller/${requirement.id}`
                        )
                      }
                      className="text-gold/80 underline decoration-gold/30 underline-offset-2 hover:text-gold"
                    >
                      {requirement.label}
                    </Link>
                  </span>
                ))}
                .
              </p>
            )}
            <p className="hidden text-[0.7rem] text-bone/45 lg:block">
              {doneCount} de {steps.length} pasos completos
              {startedCount > 0 ? ` · ${startedCount} en marcha` : ''}
            </p>
          </div>
        </div>

        <nav
          aria-label="Pasos del taller"
          onKeyDown={moveFocus}
          className="taller-steps grid grid-cols-3 gap-1 px-2 py-1.5 md:flex lg:flex-1 lg:flex-col lg:overflow-y-auto lg:py-2"
        >
          {steps.map((step, index) => (
            <Fragment key={step.id}>
              {campaign.guided && (index === 0 || step.essential !== steps[index - 1].essential) && (
                <h2 className="col-span-full shrink-0 px-1.5 pt-1 font-display text-xs text-gold/80 md:self-center lg:self-auto lg:px-3 lg:pt-2">
                  {step.essential ? 'Para la primera sesión' : 'Opcional'}
                </h2>
              )}
              {stepItem(step, index)}
            </Fragment>
          ))}
          <button
            type="button"
            onClick={toggleGuide}
            // En móvil esa línea se la quita al paso: ahí solo sale para cerrar la guía
            className={`col-span-full shrink-0 px-1.5 py-1 text-left text-xs text-bone/55 underline underline-offset-2 hover:text-bone lg:block lg:px-3 lg:py-2 ${campaign.guided ? '' : 'hidden'}`}
          >
            {campaign.guided ? 'Ocultar la guía' : 'Separar lo imprescindible'}
          </button>
          {guideError && <p role="alert" className="col-span-full px-3 text-xs text-red-300">{guideError}</p>}
        </nav>

        <div className="hidden border-t border-gold/15 p-3 lg:block">
          <Link
            to={`/campanas/${campaignId}`}
            onClick={(event) => guardedNavigation(event, `/campanas/${campaignId}`)}
            className="block rounded-sm bg-gold px-3 py-2 text-center font-display text-sm tracking-wide text-night-950 hover:bg-gold/90"
          >
            Abrir la mesa de juego →
          </Link>
          <button
            type="button"
            onClick={openRehearsal}
            className="mt-2 block w-full rounded-sm border border-gold/40 px-3 py-2 text-center font-display text-sm text-gold hover:bg-gold/10"
          >
            Ensayar
          </button>
          <Link
            to="/campanas"
            onClick={(event) => guardedNavigation(event, '/campanas')}
            className="mt-2 block text-center text-xs text-bone/50 hover:text-bone"
          >
            ← Volver al hub
          </Link>
        </div>
      </aside>

      {/* Panel del paso activo */}
      <main id="taller-paso" tabIndex={-1} className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <Outlet context={progress} />
      </main>

      <ConfirmationDialog
        open={Boolean(blockedExit)}
        tone="warning"
        eyebrow="Cambios sin guardar"
        title="¿Salir del taller?"
        description="Lo último que has escrito está sin guardar. Quédate para ver el motivo y resolverlo."
        detail="Si sales ahora, puedes perderlo."
        cancelLabel="Seguir aquí"
        confirmLabel="Salir sin guardar"
        onCancel={() => setBlockedExit(null)}
        onConfirm={() => navigate(blockedExit)}
      />
      {rehearsing && <RehearsalDialog campaign={campaign} onClose={() => setRehearsing(false)} />}

      {/* Acceso a la mesa en móvil */}
      <div className="flex items-center justify-between gap-2 border-t border-gold/20 bg-night-900 px-3 py-2 lg:hidden">
        <Link
          to="/campanas"
          onClick={(event) => guardedNavigation(event, '/campanas')}
          className="text-xs text-bone/50"
        >
          ← Hub
        </Link>
        <button
          type="button"
          onClick={openRehearsal}
          className="ml-auto rounded-sm border border-gold/40 px-3 py-1.5 font-display text-sm text-gold"
        >
          Ensayar
        </button>
        <Link
          to={`/campanas/${campaignId}`}
          onClick={(event) => guardedNavigation(event, `/campanas/${campaignId}`)}
          className="rounded-sm bg-gold px-3 py-1.5 font-display text-sm tracking-wide text-night-950"
        >
          Abrir la mesa →
        </Link>
      </div>
    </SceneFade>
  );
}
