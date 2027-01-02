import { db } from '../db.js';
import { recordRecovery } from './combatLedger.js';
import { getActiveMapId } from './mapLibrary.js';

// Puente entre las rutas HTTP del editor y la sala de Socket.io de cada
// campaña: cuando el mapa activo cambia (revelar sala, abrir puerta, activar
// otro mapa...), los clientes de la mesa reciben 'mapa:actualizado' y
// vuelven a pedir /mapa-activo, que ya filtra por rol en el servidor.
// Solo se emite una señal, nunca datos del mapa: así ningún socket recibe
// más de lo que su rol le permite ver.
let ioRef = null;
let combatBroadcaster = null;
let campaignMemberEvicter = null;

export function bindIo(io) {
  ioRef = io;
}

// sockets.js registra aquí su broadcastCombat (emite a cada socket la vista
// de combate que corresponde a su rol) para que las rutas HTTP puedan
// avisar cuando el mapa mete enemigos en el tracker
export function bindCombatBroadcaster(fn) {
  combatBroadcaster = fn;
}

// Las rutas HTTP de administración pueden retirar a un jugador mientras su
// socket sigue unido a la sala. El callback vive en sockets.js, donde existe
// el conocimiento de presencia necesario para sacarlo y recalcular la lista
// online sin enviarle ninguna actualización posterior.
export function bindCampaignMemberEvicter(fn) {
  campaignMemberEvicter = fn;
}

export function evictCampaignMember(campaignId, userId) {
  campaignMemberEvicter?.(Number(campaignId), Number(userId));
}

// Reiniciar una aventura en solitario: sockets.js corta el turno enemigo en
// marcha, las tiradas pendientes y las notas del combate anterior.
let liveCombatResetter = null;
export function bindLiveCombatResetter(fn) {
  liveCombatResetter = fn;
}
export function resetLiveCombat(campaignId) {
  liveCombatResetter?.(Number(campaignId));
}

// sockets.js registra aquí su inserción+difusión de mensajes de chat, para
// que los servicios (eventos con disparador, Fase 19) puedan publicar
// mensajes de sistema respetando el filtrado de ocultos (solo DM y autor).
let chatPoster = null;
export function bindChatPoster(fn) {
  chatPoster = fn;
}
export function postSystemMessage(campaignId, body, { hidden = false, userId = null, detail = null } = {}) {
  chatPoster?.(campaignId, { body, hidden, userId, detail });
}

// Lo mismo para tiradas (Fase 4c): una salvación contra una zona de peligro o
// una prueba pedida por el DM se publica como tirada, para que ruede en todas
// las pantallas en vez de quedarse en una línea de texto.
let rollPoster = null;
export function bindRollPoster(fn) {
  rollPoster = fn;
}
export function postRollMessage(campaignId, roll, { hidden = false, userId = null } = {}) {
  rollPoster?.(campaignId, { roll, hidden, userId });
}

// Una trampa se dispara (Fase 4c): «¡clic!» y el tablero se oscurece un
// instante en todas las pantallas. Solo nombre y afectado, que ya se narran.
export function notifyTrapTriggered(campaignId, trap) {
  ioRef?.to(`campaign:${campaignId}`).emit('trampa:activada', trap);
}

// Reacciones enemigas en solitario: la ruta HTTP confirma el paso del PJ y
// sockets.js tira por el enemigo, que no tiene un DM que decida por él.
let enemyReactor = null;
export function bindEnemyReactor(fn) {
  enemyReactor = fn;
}
export function reactToMovement(campaignId, opportunityIds) {
  if (opportunityIds.length) enemyReactor?.(Number(campaignId), opportunityIds);
}

export function notifyCombat(campaignId) {
  combatBroadcaster?.(campaignId);
}

// Señal de "acaba de empezar el combate": el cartel de aviso a pantalla en la
// mesa (todos los clientes) y el mensaje de sistema en el chat. Se emite tanto
// desde el arranque manual del DM como desde el automático al descubrir
// enemigos o al pasar a turnos una escaramuza con enemigos ya desplegados,
// para que el aviso sea el mismo por cualquier vía.
let combatAlertSeq = 0;

export function notifyCombatStarted(campaignId) {
  const alertId = ++combatAlertSeq;
  ioRef?.to(`campaign:${campaignId}`).emit('combat:started', { alertId });
  postSystemMessage(campaignId, 'El combate ha comenzado.');
  return alertId;
}

// Presentación de jefes y primeras criaturas (Fase 4d + #88): cada vez que el
// mapa cambia (sala revelada, marcador destapado, movimiento con niebla)
// sockets.js comprueba qué jefes o criaturas nuevas ve cada socket autorizado.
let bossIntroChecker = null;
export function bindBossIntroChecker(fn) {
  bossIntroChecker = fn;
}

let lootRevealNotifier = null;
export function bindLootRevealNotifier(fn) {
  lootRevealNotifier = fn;
}

export function notifyLootRevealed(campaignId, payload) {
  lootRevealNotifier?.(Number(campaignId), payload);
}

export function notifyCampaignMap(campaignId) {
  ioRef?.to(`campaign:${campaignId}`).emit('mapa:actualizado');
  // La lista de combate se recorta con la misma visión que el mapa: si cambia
  // el mapa (puertas, luces, marcadores ocultos), también cambia la lista.
  setImmediate(() => {
    try {
      combatBroadcaster?.(campaignId);
    } catch (error) {
      console.error('[combate] no se pudo actualizar tras el mapa:', error);
    }
  });
  if (bossIntroChecker) {
    setImmediate(() => {
      try {
        bossIntroChecker(campaignId);
      } catch (error) {
        console.error('[jefes] no se pudo comprobar la presentación:', error);
      }
    });
  }
}

// El DM ha concedido un nivel (Fase D): el aviso es público —el grupo entero
// sube— y solo lleva el número, nunca las fichas. Cada cliente vuelve a pedir
// la suya para saber si le toca subir.
export function notifyCampaignLevel(campaignId, grantedLevel) {
  ioRef?.to(`campaign:${campaignId}`).emit('campana:nivel', { grantedLevel });
}

// Han cambiado los recursos de una ficha (espacios de conjuro). Solo viaja el
// id: cada cliente vuelve a pedir la ficha con sus permisos.
export function notifyCharacter(campaignId, characterId) {
  ioRef?.to(`campaign:${campaignId}`).emit('personaje:recursos', { characterId });
}

// Eventos visuales efímeros: nunca contienen estadísticas privadas, solo el
// objetivo público y el número ya narrado en mesa.
export function notifyCombatVisual(campaignId, visual) {
  if (visual.type === 'heal' && visual.characterId) {
    const pj = db.prepare(`SELECT c.name FROM characters c JOIN game_tables g ON g.campaign_id=c.campaign_id
      WHERE c.id=? AND c.kind='pj' AND c.campaign_id=? AND g.combat_active=1`).get(visual.characterId, campaignId);
    if (pj) recordRecovery(campaignId, pj.name, visual.value);
  }
  const room = `campaign:${campaignId}`;
  const shown = publicVisual(visual);
  if (shown === visual) {
    ioRef?.to(room).emit('combat:visual', visual);
    return;
  }
  // Algo de esta acción está oculto: entera solo la ve quien dirige.
  const { dm_user_id: dmUserId, solo_mode: solo } = db.prepare('SELECT dm_user_id, solo_mode FROM campaigns WHERE id = ?').get(campaignId);
  for (const id of ioRef?.sockets.adapter.rooms.get(room) ?? []) {
    const socket = ioRef.sockets.sockets.get(id);
    const own = !solo && socket?.data.user.id === dmUserId ? visual : shown;
    if (own) socket?.emit('combat:visual', own);
  }
}

/** Una criatura escondida o en una sala sin revelar no existe para la mesa. */
export function tokenIsSecret(tokenId) {
  return tokenId != null && Boolean(db.prepare(`SELECT 1 FROM map_tokens t LEFT JOIN map_rooms r ON r.id = t.room_id
    WHERE t.id = ? AND (t.hidden = 1 OR COALESCE(r.revealed, 1) = 0)`).get(tokenId));
}

// Ni quién actúa ni desde dónde: sin la referencia tampoco queda proyectil que
// dibujar. Si lo oculto es el objetivo, no se enseña nada.
function publicVisual(visual) {
  if (tokenIsSecret(visual.mapTokenId) || tokenIsSecret(visual.to?.mapTokenId)) return null;
  if (!tokenIsSecret(visual.from?.mapTokenId)) return visual;
  if (visual.type === 'proyectil') return null;
  const { from, projectileKind, ...rest } = visual;
  return { ...rest, from: null };
}

export function notifyBestiary(campaignId, { userIds = null } = {}) {
  const room = `campaign:${campaignId}`;
  if (!Array.isArray(userIds)) {
    ioRef?.to(room).emit('bestiario:actualizado');
    return;
  }
  const wanted = new Set(userIds.filter((id) => id != null).map(Number));
  for (const sid of ioRef?.sockets.adapter.rooms.get(room) ?? []) {
    const socket = ioRef.sockets.sockets.get(sid);
    if (socket && wanted.has(Number(socket.data.user.id))) socket.emit('bestiario:actualizado');
  }
}

// Notifica solo si el mapa tocado es el que está en la mesa
export function notifyIfActive(campaignId, mapId) {
  if (getActiveMapId(campaignId) === Number(mapId)) notifyCampaignMap(campaignId);
}

// Señal para el mapa de mundo: cuando el DM viaja o edita las ubicaciones, los
// clientes de la mesa reciben 'mundo:actualizado' y vuelven a pedir /mundo. Al
// cambiar la ubicación actual, la mesa muestra la pantalla de lore de destino.
export function notifyCampaignWorld(campaignId) {
  ioRef?.to(`campaign:${campaignId}`).emit('mundo:actualizado');
}

// Alguien se ha unido o ha salido. Solo es una señal: cada cliente vuelve a
// pedir la campaña, que ya filtra por rol lo que devuelve.
export function notifyCampaignMembers(campaignId) {
  ioRef?.to(`campaign:${campaignId}`).emit('campana:miembros');
}

// Animación efímera de un trayecto por una arista. La actualización persistida
// llega después por `mundo:actualizado` y vuelve a pasar por el filtro por rol.
export function notifyWorldTravel(campaignId, travel) {
  ioRef?.to(`campaign:${campaignId}`).emit('mundo:viaje', travel);
}
