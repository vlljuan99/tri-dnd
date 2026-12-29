import test from 'node:test';
import assert from 'node:assert/strict';
import {
  blockDraftFrom,
  blockSnapshot,
  entryDraftFrom,
  entrySnapshot,
  urlProblem,
} from '../lib/drafts.js';

test('el borrador normaliza la visibilidad de una entrada', () => {
  assert.equal(entryDraftFrom({ visibility: 'players' }).visibility, 'players');
  assert.equal(entryDraftFrom({}).visibility, 'private');
});

test('el borrador distingue el icono automático de uno elegido', () => {
  assert.equal(entryDraftFrom({ icon: 'book', iconAutomatic: true }).icon, '');
  assert.equal(entryDraftFrom({ icon: 'crown', iconAutomatic: false }).icon, 'crown');
});

test('un espacio final no cuenta como cambio de la entrada, pero sí del texto', () => {
  const draft = entryDraftFrom({ title: 'El faro', summary: 'Apagado', parentId: 2 });
  assert.equal(entrySnapshot({ ...draft, title: 'El faro ' }), entrySnapshot(draft));
  assert.equal(entrySnapshot({ ...draft, parentId: '2' }), entrySnapshot(draft));
  const block = blockDraftFrom({ content: 'Niebla' });
  assert.notEqual(blockSnapshot({ ...block, content: 'Niebla ' }), blockSnapshot(block));
});

test('una URL a medio escribir se avisa antes de enviarla', () => {
  assert.equal(urlProblem(''), '');
  assert.equal(urlProblem(' https://ejemplo.es/a.png '), '');
  assert.match(urlProblem('htt'), /https/);
  assert.match(urlProblem('javascript:alert(1)'), /https/);
});
