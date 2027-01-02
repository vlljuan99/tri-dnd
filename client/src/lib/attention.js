// «¡Tu turno!» aunque estés en otra ventana (Fase 3, añadido): con la voz en
// Discord, la pestaña de la mesa suele estar detrás y el turno se pierde. Si
// la pestaña no está visible, el título parpadea hasta que vuelves, y hay una
// notificación del navegador si la has activado (se pide con un botón, nunca
// al entrar).

const AVISO_KEY = 'tri-dnd:aviso-turno';
export const TITULO_TURNO = '⚔ ¡Tu turno! · TriDnD';

let avisoActivo = null;

function storage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** El título que toca en cada tic del parpadeo. */
export function tituloParpadeo(original, tic) {
  return tic % 2 === 0 ? TITULO_TURNO : original;
}

export function notificacionesActivadas() {
  try {
    return (
      storage()?.getItem(AVISO_KEY) === '1' &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted'
    );
  } catch {
    return false;
  }
}

/** Pide permiso y recuerda la preferencia. Devuelve si quedó activado. */
export async function activarNotificaciones(activo) {
  const store = storage();
  try {
    if (!activo) {
      try {
        store?.setItem(AVISO_KEY, '0');
      } catch {
        // Sin almacenamiento persistente: se mantiene desactivado en memoria.
      }
      return false;
    }
    if (typeof Notification === 'undefined') return false;
    if (Notification.permission === 'denied') {
      try {
        store?.setItem(AVISO_KEY, '0');
      } catch {
        // Sin almacenamiento persistente.
      }
      return false;
    }
    const permiso =
      Notification.permission === 'granted'
        ? 'granted'
        : typeof Notification.requestPermission === 'function'
          ? await Notification.requestPermission()
          : 'denied';
    const ok = permiso === 'granted';
    try {
      store?.setItem(AVISO_KEY, ok ? '1' : '0');
    } catch {
      // Sin almacenamiento persistente.
    }
    return ok;
  } catch {
    try {
      store?.setItem(AVISO_KEY, '0');
    } catch {
      // Sin almacenamiento persistente.
    }
    return false;
  }
}

/**
 * Llama la atención sobre tu turno si la pestaña está oculta. Devuelve la
 * función que lo cancela (al volver a la pestaña se cancela solo).
 *
 * Si ya había un aviso activo, se detiene antes para restaurar el título real
 * y no acumular temporizadores ni notificaciones duplicadas.
 */
export function avisarTurno({ nombre = null, notificar = true } = {}) {
  if (typeof document === 'undefined' || !document.hidden) return () => {};
  avisoActivo?.();
  const original = document.title;
  let tic = 1;
  let detenido = false;
  const timer = setInterval(() => {
    document.title = tituloParpadeo(original, tic);
    tic += 1;
  }, 1000);
  document.title = TITULO_TURNO;
  let notificacion = null;
  if (notificar && notificacionesActivadas()) {
    try {
      notificacion = new Notification('¡Tu turno!', {
        body: nombre ? `${nombre} puede actuar.` : 'Es hora de actuar.',
        tag: 'tridnd-turno',
      });
    } catch {
      notificacion = null;
    }
  }
  function parar() {
    if (detenido) return;
    detenido = true;
    clearInterval(timer);
    document.title = original;
    try {
      notificacion?.close?.();
    } catch {
      // Algunos navegadores ignoran close() sobre notificaciones ya cerradas.
    }
    document.removeEventListener('visibilitychange', alVolver);
    if (avisoActivo === parar) avisoActivo = null;
  }
  function alVolver() {
    if (!document.hidden) parar();
  }
  document.addEventListener('visibilitychange', alVolver);
  avisoActivo = parar;
  return parar;
}
