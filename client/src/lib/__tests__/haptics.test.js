import test from 'node:test';
import assert from 'node:assert/strict';
import { PATRONES, vibrar } from '../haptics.js';
import { layer, play, setSettings } from '../sfx/index.js';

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
    return run();
  } finally {
    restore();
  }
}

test('vibrar envía el patrón correcto cuando el audio no está silenciado', () => {
  const calls = [];
  withGlobals(
    {
      navigator: {
        vibrate(pattern) {
          calls.push(pattern);
          return true;
        },
      },
    },
    () => {
      setSettings({ volume: 0.7, muted: false });
      assert.equal(vibrar('turno'), true);
      assert.equal(vibrar('critico'), true);
      assert.equal(vibrar('impacto'), true);
      assert.equal(vibrar('dano'), true);
      assert.deepEqual(calls, [PATRONES.turno, PATRONES.critico, PATRONES.impacto, PATRONES.dano]);
    }
  );
});

test('silenciar evita la vibración y el audio normal', () => {
  const vibrateCalls = [];
  let audioCreated = 0;
  class SpyAudioContext {
    constructor() {
      audioCreated += 1;
    }
  }

  withGlobals(
    {
      window: { AudioContext: SpyAudioContext },
      document: { hidden: false },
      navigator: {
        vibrate(pattern) {
          vibrateCalls.push(pattern);
          return true;
        },
      },
    },
    () => {
      setSettings({ volume: 0.8, muted: true });
      assert.equal(vibrar('turno'), false);
      assert.equal(vibrateCalls.length, 0);
      assert.equal(play('turn.start'), false);
      assert.equal(play('turn.start', { gain: 0.5 }), false);
      assert.equal(layer({ kind: 'tone', from: 220, to: 110, duration: 0.2 }, 0.2), false);
      assert.equal(audioCreated, 0, 'en silencio no se llega a arrancar el contexto de audio');
      setSettings({ volume: 0.7, muted: false });
    }
  );
});

test('un navegador sin vibración o con vibrate fallando nunca rompe la partida', () => {
  setSettings({ volume: 0.7, muted: false });

  withGlobals({ navigator: {} }, () => {
    assert.equal(vibrar('turno'), false);
  });

  withGlobals({ navigator: undefined }, () => {
    assert.equal(vibrar('turno'), false);
  });

  withGlobals(
    {
      navigator: {
        vibrate() {
          throw new Error('sin permiso');
        },
      },
    },
    () => {
      assert.equal(vibrar('turno'), false);
    }
  );

  const calls = [];
  withGlobals(
    {
      navigator: {
        vibrate(pattern) {
          calls.push(pattern);
          return true;
        },
      },
    },
    () => {
      assert.equal(vibrar('clave-desconocida'), false);
      assert.equal(calls.length, 0);
    }
  );
});

test('layer se calla automáticamente cuando la pestaña está en segundo plano', () => {
  setSettings({ volume: 0.7, muted: false });
  withGlobals({ document: { hidden: true } }, () => {
    assert.equal(layer({ kind: 'tone', from: 220, to: 110, duration: 0.2 }, 0.2), false);
  });
});
