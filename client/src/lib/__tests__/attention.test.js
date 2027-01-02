import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TITULO_TURNO,
  activarNotificaciones,
  avisarTurno,
  notificacionesActivadas,
  tituloParpadeo,
} from '../attention.js';

function fakeDom({ title = 'Mesa · TriDnD', hidden = false } = {}) {
  const listeners = new Map();
  const doc = {
    title,
    hidden,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatch(type) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn();
    },
    listenerCount(type) {
      return listeners.get(type)?.size ?? 0;
    },
  };
  const data = {};
  const storage = {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = String(value);
    },
  };
  return { doc, win: { localStorage: storage }, storage };
}

function withGlobals(overrides, run) {
  const prev = new Map();
  for (const [key, value] of Object.entries(overrides)) {
    prev.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    if (value === undefined) {
      delete globalThis[key];
    } else {
      Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
    }
  }
  const restore = () => {
    for (const [key, desc] of prev.entries()) {
      if (desc) Object.defineProperty(globalThis, key, desc);
      else delete globalThis[key];
    }
  };
  try {
    const result = run();
    if (result && typeof result.then === 'function') {
      return result.finally(restore);
    }
    restore();
    return result;
  } catch (error) {
    restore();
    throw error;
  }
}

test('el título alterna entre el aviso y el original', () => {
  assert.equal(tituloParpadeo('Mesa · TriDnD', 0), TITULO_TURNO);
  assert.equal(tituloParpadeo('Mesa · TriDnD', 1), 'Mesa · TriDnD');
  assert.equal(tituloParpadeo('Mesa · TriDnD', 2), TITULO_TURNO);
});

test('sin documento (o con la pestaña a la vista) no hace nada', () => {
  const parar = avisarTurno({ nombre: 'Aria' });
  assert.equal(typeof parar, 'function');
  parar();

  const { doc, win } = fakeDom({ hidden: false });
  let created = 0;
  class FakeNotification {
    static permission = 'granted';
    constructor() {
      created += 1;
    }
  }
  withGlobals({ document: doc, window: win, Notification: FakeNotification }, () => {
    win.localStorage.setItem('tri-dnd:aviso-turno', '1');
    const stop = avisarTurno({ nombre: 'Aria' });
    assert.equal(doc.title, 'Mesa · TriDnD');
    assert.equal(created, 0);
    assert.equal(doc.listenerCount('visibilitychange'), 0);
    stop();
  });
});

test('con la pestaña oculta y permiso concedido emite una notificación y al volver restaura el título', () => {
  const { doc, win } = fakeDom({ title: 'Campaña · TriDnD', hidden: true });
  const created = [];
  class FakeNotification {
    static permission = 'granted';
    constructor(title, options) {
      this.title = title;
      this.options = options;
      this.closed = false;
      created.push(this);
    }
    close() {
      this.closed = true;
    }
  }

  withGlobals({ document: doc, window: win, Notification: FakeNotification }, () => {
    win.localStorage.setItem('tri-dnd:aviso-turno', '1');
    assert.equal(notificacionesActivadas(), true);

    const parar = avisarTurno({ nombre: 'Aria' });
    assert.equal(doc.title, TITULO_TURNO);
    assert.equal(created.length, 1);
    assert.equal(created[0].title, '¡Tu turno!');
    assert.equal(created[0].options.body, 'Aria puede actuar.');
    assert.equal(created[0].options.tag, 'tridnd-turno');
    assert.equal(doc.listenerCount('visibilitychange'), 1);

    // Al volver a la pestaña se restaura el título y se cierra la notificación.
    doc.hidden = false;
    doc.dispatch('visibilitychange');
    assert.equal(doc.title, 'Campaña · TriDnD');
    assert.equal(created[0].closed, true);
    assert.equal(doc.listenerCount('visibilitychange'), 0);

    // Llamar a parar() después de que el título cambiara no pisa el título nuevo.
    doc.title = 'Otra pantalla · TriDnD';
    parar();
    assert.equal(doc.title, 'Otra pantalla · TriDnD');
  });
});

test('dos avisos solapados no corrompen el título original ni acumulan escuchas', () => {
  const { doc, win } = fakeDom({ title: 'Cripta · TriDnD', hidden: true });
  const created = [];
  class FakeNotification {
    static permission = 'granted';
    constructor(title, options) {
      this.closed = false;
      created.push({ title, options, ref: this });
    }
    close() {
      this.closed = true;
    }
  }

  withGlobals({ document: doc, window: win, Notification: FakeNotification }, () => {
    win.localStorage.setItem('tri-dnd:aviso-turno', '1');
    const primero = avisarTurno({ nombre: 'Aria' });
    assert.equal(doc.title, TITULO_TURNO);
    assert.equal(created.length, 1);

    // El segundo aviso cierra el primero y conserva el título original real.
    const segundo = avisarTurno({ nombre: 'Aria', notificar: false });
    assert.equal(created.length, 1, 'notificar=false no emite una segunda notificación');
    assert.equal(created[0].ref.closed, true);
    assert.equal(doc.listenerCount('visibilitychange'), 1);

    doc.hidden = false;
    doc.dispatch('visibilitychange');
    assert.equal(doc.title, 'Cripta · TriDnD');
    primero();
    segundo();
  });
});

test('permisos denegados o API ausente nunca lanzan y siguen restaurando el título', async () => {
  const { doc, win, storage } = fakeDom({ title: 'Mesa · TriDnD', hidden: true });
  let requestCalls = 0;
  class DeniedNotification {
    static permission = 'denied';
    static async requestPermission() {
      requestCalls += 1;
      return 'denied';
    }
    constructor() {
      throw new Error('No debería instanciarse con permiso denegado');
    }
  }

  await withGlobals({ document: doc, window: win, Notification: DeniedNotification }, async () => {
    const ok = await activarNotificaciones(true);
    assert.equal(ok, false);
    assert.equal(requestCalls, 0, 'no vuelve a pedir permiso si ya está denegado');
    assert.equal(storage.data['tri-dnd:aviso-turno'], '0');
    assert.equal(notificacionesActivadas(), false);

    // Aunque las notificaciones estén denegadas, el título parpadea y se restaura.
    const parar = avisarTurno({ nombre: 'Aria' });
    assert.equal(doc.title, TITULO_TURNO);
    doc.hidden = false;
    doc.dispatch('visibilitychange');
    assert.equal(doc.title, 'Mesa · TriDnD');
    parar();
  });

  // Sin API Notification en absoluto.
  await withGlobals({ document: doc, window: win, Notification: undefined }, async () => {
    assert.equal(await activarNotificaciones(true), false);
    assert.equal(notificacionesActivadas(), false);
  });

  // Si requestPermission rechaza, se guarda desactivado sin romper.
  class RejectingNotification {
    static permission = 'default';
    static requestPermission() {
      return Promise.reject(new Error('bloqueado'));
    }
  }
  await withGlobals({ document: doc, window: win, Notification: RejectingNotification }, async () => {
    assert.equal(await activarNotificaciones(true), false);
    assert.equal(storage.data['tri-dnd:aviso-turno'], '0');
  });
});
