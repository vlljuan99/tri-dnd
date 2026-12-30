// Último paso abierto del Taller, por cuenta y campaña en este dispositivo:
// retomar un borrador vuelve a donde se dejó.
const stepKey = (userId, campaignId) => `tri-dnd:taller-paso:${userId}:${campaignId}`;

export function rememberStep(userId, campaignId, stepId) {
  try {
    localStorage.setItem(stepKey(userId, campaignId), stepId);
  } catch {
    // Sin almacenamiento se vuelve al primer paso por hacer
  }
}

export function lastStep(userId, campaignId) {
  try {
    return localStorage.getItem(stepKey(userId, campaignId));
  } catch {
    return null;
  }
}

/** Paso que se abre al entrar: el último visitado, el primero vacío o el primero en marcha. */
export function stepToResume(steps, statuses, remembered) {
  return steps.find((step) => step.id === remembered)
    ?? steps.find((step) => statuses[step.id] === 'empty')
    ?? steps.find((step) => statuses[step.id] === 'started')
    ?? steps[0];
}
