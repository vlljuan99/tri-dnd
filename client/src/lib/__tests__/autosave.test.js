import test from 'node:test';
import assert from 'node:assert/strict';
import { createAutosaver } from '../autosave.js';

function setup(overrides = {}) {
  const sent = [];
  const states = [];
  const saver = createAutosaver({
    initial: { text: 'uno' },
    snapshot: (value) => value.text.trim(),
    save: async (value) => sent.push(value.text),
    onStatus: (state, error) => states.push(error ? `${state}: ${error}` : state),
    delay: 5,
    ...overrides,
  });
  return { saver, sent, states };
}

test('guarda solo tras una pausa, y una sola vez', async () => {
  const { saver, sent, states } = setup();
  saver.edit({ text: 'dos' });
  saver.edit({ text: 'tres' });
  assert.deepEqual(sent, []);
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.deepEqual(sent, ['tres']);
  assert.equal(states.at(-1), 'saved');
});

test('salir no espera a la pausa: envía lo pendiente', async () => {
  const { saver, sent } = setup({ delay: 60_000 });
  saver.edit({ text: 'dos' });
  assert.equal(await saver.flush(), true);
  assert.deepEqual(sent, ['dos']);
  assert.equal(saver.pending(), false);
});

test('lo escrito durante un guardado se envía después, nunca a la vez', async () => {
  let release;
  const sent = [];
  const { saver } = setup({
    delay: 60_000,
    save: (value) => {
      sent.push(value.text);
      return sent.length === 1 ? new Promise((resolve) => { release = resolve; }) : Promise.resolve();
    },
  });
  saver.edit({ text: 'dos' });
  const first = saver.flush();
  saver.edit({ text: 'tres' });
  const second = saver.flush();
  assert.deepEqual(sent, ['dos']);
  release();
  assert.deepEqual(await Promise.all([first, second]), [true, true]);
  assert.deepEqual(sent, ['dos', 'tres']);
});

test('un fallo conserva el texto, impide salir y se puede reintentar', async () => {
  let fail = true;
  const { saver, states } = setup({
    delay: 60_000,
    save: async () => { if (fail) throw new Error('sin conexión'); },
  });
  saver.edit({ text: 'dos' });
  assert.equal(await saver.flush(), false);
  assert.equal(states.at(-1), 'error: sin conexión');
  assert.equal(saver.pending(), true);
  fail = false;
  assert.equal(await saver.flush(), true);
});

test('un borrador no válido no se envía', async () => {
  const { saver, sent, states } = setup({ delay: 60_000, validate: (value) => (value.text ? '' : 'vacío') });
  saver.edit({ text: '' });
  assert.equal(await saver.flush(), false);
  assert.deepEqual(sent, []);
  assert.equal(states.at(-1), 'dirty: vacío');
});

test('una recarga no pisa lo que se está escribiendo, ni un espacio final', async () => {
  const { saver } = setup({ delay: 60_000 });
  saver.edit({ text: 'mío' });
  assert.equal(saver.adopt({ text: 'del servidor' }), false);
  await saver.flush();
  assert.equal(saver.adopt({ text: 'mío ' }), false);
  assert.equal(saver.adopt({ text: 'cambiado en otra pestaña' }), true);
  assert.equal(saver.pending(), false);
});
