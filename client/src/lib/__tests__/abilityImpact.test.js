import test from 'node:test';
import assert from 'node:assert/strict';
import { abilityImpact, modifierChange, nextModifier, withBaseAbility } from '../abilityImpact.js';
import { deriveWizardPreview, wizardPreviewDeltas } from '../wizardPreview.js';

const base = { str: 12, dex: 14, con: 13, int: 8, wis: 10, cha: 15 };
const classDetail = {
  hit_die: 10, saving_throws: [{ index: 'str' }, { index: 'con' }], weapon_proficiencies_resolved: ['martial-weapons'],
};
const sword = { id: 'a', srdIndex: 'longsword', name: 'Espada larga', slot: 'mano-principal',
  weapon: { damageDice: '1d8', weaponCategory: 'Martial', weaponRange: 'Melee', properties: [] } };
const char = { kind: 'pj', level: 1, class_index: 'fighter', skill_proficiencies: ['athletics'], inventory: [sword], wizard_data: { baseAbilities: base } };
const derive = (value, key = 'str', detail = classDetail) => deriveWizardPreview(withBaseAbility(char, key, value), { classDetail: detail });

test('12 → 13 explica que el modificador no se mueve y no marca ninguna cifra', () => {
  assert.equal(modifierChange(12, 13), '12 → 13: el modificador sigue en +1 y tus tiradas no cambian.');
  assert.equal(nextModifier(13), 'Pasa a +2 con 14.');
  assert.ok(abilityImpact('str', derive(12), derive(13), classDetail).every((figure) => !figure.changed));
  assert.deepEqual(wizardPreviewDeltas(derive(12), derive(13)), ['+1 FUE', 'Mod. FUE sigue en +1']);
});

test('13 → 14 desglosa cada cifra afectada con su origen', () => {
  assert.equal(modifierChange(13, 14), '13 → 14: el modificador pasa de +1 a +2.');
  assert.deepEqual(abilityImpact('str', derive(13), derive(14), classDetail), [
    { label: 'Salvación', from: '+3', to: '+4', origin: 'FUE +2 · competencia +2', changed: true },
    { label: 'Atletismo', from: '+3', to: '+4', origin: 'FUE +2 · competencia +2', changed: true },
    { label: 'Ataque: Espada larga', from: '+3 · 1d8+1', to: '+4 · 1d8+2', origin: 'FUE +2 · competencia +2', changed: true },
  ]);
  assert.ok(wizardPreviewDeltas(derive(13), derive(14)).includes('Mod. FUE +1 → +2'));
});

test('PG, CA y conjuros solo aparecen en la característica que los usa', () => {
  const labels = (key, detail = classDetail) => abilityImpact(key, derive(13, key), derive(14, key), detail).map(({ label }) => label);
  assert.ok(labels('con').includes('Puntos de golpe'));
  assert.ok(labels('dex').includes('Clase de armadura'));
  assert.ok(labels('dex').includes('Iniciativa'));
  const caster = { ...classDetail, spellcasting: { level: 1, spellcasting_ability: { index: 'cha' } } };
  const magic = abilityImpact('cha', derive(13, 'cha', caster), derive(14, 'cha', caster), caster);
  assert.deepEqual(magic.find(({ label }) => label === 'CD de tus conjuros'),
    { label: 'CD de tus conjuros', from: '11', to: '12', origin: 'Base 8 · CAR +2 · competencia +2', changed: true });
  // El paladín no lanza conjuros hasta el nivel 2
  assert.ok(!labels('cha', { ...caster, spellcasting: { ...caster.spellcasting, level: 2 } }).includes('CD de tus conjuros'));
});

test('withBaseAbility respeta un reparto a medias', () => {
  const partial = { wizard_data: { baseAbilities: null, poolAssignment: { str: 13 } } };
  assert.deepEqual(withBaseAbility(partial, 'str', 12).wizard_data, { baseAbilities: null, poolAssignment: { str: 12 } });
  assert.equal(nextModifier(30), null);
  assert.equal(modifierChange(14, 14), null);
});
