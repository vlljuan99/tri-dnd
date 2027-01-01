// Presentar a un personaje en el registro de su campaña (issue #67).
//
// El mensaje guarda solo de quién es. El contenido se compone con
// `publicPresentation` cada vez que se sirve: lo que el dueño deje de compartir
// también desaparece de los mensajes antiguos.
import { db } from '../db.js';
import { postSystemMessage } from './liveMap.js';
import { publicPresentation } from './presentation.js';

const alreadyShared = (character) => Boolean(db
  .prepare("SELECT 1 FROM chat_messages WHERE campaign_id = ? AND json_extract(detail, '$.presentacion') = ?")
  .get(character.campaign_id, character.id));

function blockedReason(character) {
  if (character.status !== 'complete') return 'Finaliza el personaje antes de presentarlo.';
  if (character.rehearsal) return 'Las copias de ensayo no se presentan.';
  if (!character.campaign_id) return 'Tu personaje no está en ninguna campaña.';
  return null;
}

/** Lo que vería el grupo, si ya se ha presentado y, si no se puede, por qué. Solo para su dueño. */
export function introductionState(character) {
  return {
    presentation: publicPresentation(character),
    shared: Boolean(character.campaign_id) && alreadyShared(character),
    blocked: blockedReason(character),
  };
}

/** Un solo mensaje por personaje y campaña: repetir la petición no publica otro. */
export function shareIntroduction(character) {
  const error = blockedReason(character);
  if (error) return { error };
  if (!alreadyShared(character)) {
    postSystemMessage(character.campaign_id, `${character.name} se presenta al grupo.`, {
      userId: character.user_id, detail: { presentacion: character.id },
    });
  }
  return { ok: true };
}

/** Detalle de un mensaje, con la presentación al día. Sale vacía si el personaje ya no está en esa campaña. */
export function messageDetail(message) {
  const detail = message.detail ? JSON.parse(message.detail) : null;
  if (!detail?.presentacion) return detail;
  const character = db.prepare('SELECT * FROM characters WHERE id = ? AND campaign_id = ?').get(detail.presentacion, message.campaign_id);
  return { ...detail, presentacion: publicPresentation(character) };
}
