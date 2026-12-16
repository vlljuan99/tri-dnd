import test from 'node:test';
import assert from 'node:assert/strict';
import { combatCaption, portraitEffects, shielded, statusChanges, tokenStatuses } from '../domain/combatFeedback.js';

test('los PG temporales se separan de los puntos que atraviesan la protección', () => {
  const visual = { type: 'damage', value: 8, absorbed: 3, defenses: ['resistance'], save: 'half' };
  const partial = combatCaption(visual);
  assert.equal(partial.text, '−5');
  assert.match(partial.detail, /mitad.*Resistencia.*−3 PG temporales/);
  assert.equal(shielded(visual), false);
  const full = { ...visual, absorbed: 8 };
  assert.equal(shielded(full), true);
  assert.equal(combatCaption(full).text, 'Absorbido');
  const enemy = { ...visual, absorbed: true, healthLabel: 'herido' };
  assert.equal(combatCaption(enemy).text, '8 de daño');
  assert.match(combatCaption(enemy).detail, /PG temporales · herido/);
  assert.doesNotMatch(combatCaption(enemy).detail, /[0-9]/);
});

test('salvar, ser inmune y fallar son resultados diferentes aunque ninguno cause daño', () => {
  assert.equal(combatCaption({ type: 'miss' }).text, 'Fallo');
  assert.equal(combatCaption({ type: 'defense', defenses: ['immunity'] }).text, 'Inmunidad');
  assert.equal(combatCaption({ type: 'defense', save: 'avoid' }).text, '¡Salvación!');
  assert.equal(combatCaption({ type: 'heal', value: 7 }).text, '+7 PG');
});

test('los estados se anuncian al cambiar y la insignia se conserva hasta que terminan', () => {
  const pj = { id: 2, characterId: 7, conditions: [] };
  const affected = { ...pj, conditions: ['envenenado'], concentration: 'Luz', stance: 'esquivar' };
  const before = { combatants: [pj] };
  const after = { combatants: [affected] };
  assert.deepEqual(statusChanges({ combatants: [] }, after), []);
  assert.deepEqual(statusChanges(after, after), []);
  assert.deepEqual(statusChanges(after, { combatants: [{ ...pj, characterId: 8 }] }), []);
  assert.deepEqual(statusChanges(before, after).map((s) => s.text), ['Envenenado', 'Concentración', 'Esquivando']);
  assert.deepEqual(tokenStatuses(affected).map((s) => s.icon), ['envenenado', 'concentracion', 'esquivar']);
  assert.deepEqual(statusChanges(after, before).map((s) => s.text), ['Ya no está envenenado', 'Fin de concentración']);
});

test('el retrato distingue al PJ del marcador con el mismo número y conserva seis resultados recientes', () => {
  const events = [
    { type: 'miss', mapTokenId: 3, id: 'm' },
    ...Array.from({ length: 10 }, (_, id) => ({ id, type: 'heal', characterId: 3, value: 5, round: 2 })),
  ];
  assert.equal(portraitEffects(events, { mapTokenId: 3 })[0].text, 'Ataque evitado');
  assert.deepEqual(portraitEffects(events, { characterId: 3 }).map((event) => event.id), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(portraitEffects(events, {}), []);
});
