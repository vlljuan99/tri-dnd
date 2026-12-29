// Los pasos del Taller de campaña: la preparación del DM como estructura
// permanente y navegable, no como un asistente del que se sale. Cada paso
// sabe si aplica al tipo de campaña y cómo calcular su estado a partir de
// los datos que ya sirve la API (sin endpoints nuevos).

export const TALLER_STEPS = [
  {
    id: 'identidad',
    label: 'Identidad',
    hint: 'Nombre, sinopsis y plazas',
    essential: true,
  },
  {
    id: 'lore',
    label: 'Lore y trama',
    hint: 'Archivo privado y presentación pública',
    only: 'campana',
  },
  {
    id: 'reparto',
    label: 'Reparto',
    hint: 'PNJ, enemigos y su equipo',
  },
  {
    id: 'atlas',
    label: 'Atlas',
    hint: 'Mundo, regiones y tableros',
    essential: true,
    only: 'campana',
  },
  {
    id: 'mapas',
    label: 'Mapas',
    hint: 'Los tableros tácticos',
    essential: true,
    only: 'escaramuza',
  },
  {
    id: 'eventos',
    label: 'Eventos',
    hint: 'Efectos y disparadores',
  },
  {
    id: 'jugadores',
    label: 'Jugadores',
    hint: 'Invitación y grupo',
    essential: true,
  },
];

export function campaignTypeOf(campaign) {
  if (!campaign) return 'campana';
  return campaign.campaignType ?? (campaign.hasWorldMap ? 'campana' : 'escaramuza');
}

/**
 * Pasos visibles para una campaña concreta: una escaramuza no tiene lore ni
 * mundo. Con la guía van primero los imprescindibles para la primera sesión.
 */
export function stepsForCampaign(campaign) {
  const type = campaignTypeOf(campaign);
  const steps = TALLER_STEPS.filter((step) => !step.only || step.only === type);
  if (!campaign?.guided) return steps;
  return [...steps.filter((step) => step.essential), ...steps.filter((step) => !step.essential)];
}
