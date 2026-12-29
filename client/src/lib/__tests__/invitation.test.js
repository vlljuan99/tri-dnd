import test from 'node:test';
import assert from 'node:assert/strict';
import { inviteUrl, isInvitation } from '../invitation.js';
import { startingLevelText } from '../startingLevel.js';

test('solo un enlace de invitación sobrevive al paso por el acceso', () => {
  assert.equal(inviteUrl('ABC234', 'https://mesa.example'), 'https://mesa.example/unirse/ABC234');
  assert.equal(isInvitation('/unirse/ABC234'), true);
  for (const path of [undefined, '/', '/campanas/3', '//evil.example/unirse/A', 'https://evil.example', '/unirse/../campanas']) {
    assert.equal(isInvitation(path), false, String(path));
  }
});

test('el nivel inicial se explica igual en todas partes', () => {
  assert.match(startingLevelText(1), /se crean a nivel 1\.$/);
  assert.match(startingLevelText(3), /se crean a nivel 1 y suben hasta el 3/);
  assert.equal(startingLevelText(NaN), startingLevelText(1));
});
