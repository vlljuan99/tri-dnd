import { useEffect } from 'react';
import { Navigate, useOutletContext, useParams } from 'react-router-dom';
import { useAuth } from '../../../store/auth.js';
import { stepsForCampaign } from '../steps.js';
import { lastStep, rememberStep, stepToResume } from '../lib/lastStep.js';
import IdentidadStep from '../components/IdentidadStep.jsx';
import LoreStep from '../components/LoreStep.jsx';
import AtlasStep from '../../atlas/components/AtlasStep.jsx';
import RepartoStep from '../components/RepartoStep.jsx';
import MapasStep from '../components/MapasStep.jsx';
import EventosStep from '../components/EventosStep.jsx';
import JugadoresStep from '../components/JugadoresStep.jsx';

const PANELS = {
  identidad: IdentidadStep,
  lore: LoreStep,
  atlas: AtlasStep,
  reparto: RepartoStep,
  mapas: MapasStep,
  eventos: EventosStep,
  jugadores: JugadoresStep,
};

/** Resuelve /taller/:seccion al panel del paso; secciones desconocidas o no
 *  aplicables al tipo de campaña vuelven al inicio del taller. */
export default function TallerStepPage() {
  const { id, seccion } = useParams();
  const progress = useOutletContext();
  const steps = stepsForCampaign(progress.campaign);
  const step = steps.find((candidate) => candidate.id === seccion);
  const userId = useAuth((state) => state.user?.id);
  useEffect(() => {
    if (!step) return;
    rememberStep(userId, id, step.id);
    // «Siguiente» desaparece con su paso: el foco pasa al nuevo, no se pierde
    if (document.activeElement === document.body) document.getElementById('taller-paso')?.focus({ preventScroll: true });
  }, [userId, id, step?.id]);
  // Mundo y Mapas eran dos pasos antes del Atlas: sus enlaces siguen valiendo
  if (!step && ['mundo', 'mapas'].includes(seccion) && steps.some((candidate) => candidate.id === 'atlas')) {
    return <Navigate to={`/campanas/${id}/taller/atlas`} replace />;
  }
  if (!step) return <Navigate to={`/campanas/${id}/taller`} replace />;
  const Panel = PANELS[step.id];
  return <Panel progress={progress} />;
}

/** Índice del taller: retoma el último paso abierto o el primero por hacer. */
export function TallerIndexRedirect() {
  const { id } = useParams();
  const progress = useOutletContext();
  const steps = stepsForCampaign(progress.campaign);
  const userId = useAuth((state) => state.user?.id);
  const target = stepToResume(steps, progress.statuses, lastStep(userId, id));
  return <Navigate to={`/campanas/${id}/taller/${target.id}`} replace />;
}
