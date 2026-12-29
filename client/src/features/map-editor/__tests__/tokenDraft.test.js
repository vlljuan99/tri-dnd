import test from 'node:test';
import assert from 'node:assert/strict';
import { bodyOfToken, changedFields, draftOfToken } from '../lib/tokenDraft.js';

const token = { name: 'Bestia', trueName: 'Dragón', overrides: { hp: 90 }, loot: null };

test('solo viaja lo que cambia', () => {
  const draft = draftOfToken(token);
  const before = bodyOfToken(draft);
  assert.deepEqual(changedFields(before, bodyOfToken(draft)), {});
  assert.deepEqual(changedFields(before, bodyOfToken({ ...draft, name: ' Dragón rojo ' })), { name: 'Dragón rojo' });
  assert.deepEqual(changedFields(before, bodyOfToken({ ...draft, visibleName: ' ' })), { visibleName: null });
});

test('las acciones legendarias escritas se guardan y los números a medias no', () => {
  const draft = draftOfToken(token);
  const legendaryActions = [{ name: 'Coletazo', desc: '2d8', cost: 1 }];
  const body = bodyOfToken({ ...draft, overrides: { hp: null, ac: 1.5, legendaryActions } });
  assert.deepEqual(body.overrides, { legendaryActions });
});
