import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { carryCategoryPicks, changeSnapshot, planIdentityChange } from '../wizardChanges.js';
import { emptyWizardData, parseStartingEquipment } from '../wizard.js';

const { classes, races } = JSON.parse(readFileSync(new URL('./fixtures/wizard-srd-2014.json', import.meta.url), 'utf8'));
const context = { classDetails: classes, raceDetails: races };
const base = { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 };
const draft = (fields = {}) => ({
  name: 'Alda', avatar_path: '/uploads/avatars/alda.png', background: 'Hija del molinero', level: 1,
  class_index: 'fighter', race_index: 'human', abilities: base, speed: 30,
  skill_proficiencies: ['athletics', 'perception'], other_proficiencies: [], inventory: [{ id: 'a', name: 'Cota de malla', qty: 1 }],
  spells: {}, ...fields,
  wizard_data: { ...emptyWizardData(), baseAbilities: base, equipmentGroupChoice: { 'equip-0': 'equip-0-0' }, ...fields.wizard_data },
});
const lost = (plan, label) => plan.lost.find((entry) => entry.label === label)?.items;

test('cambiar de clase conserva las habilidades compatibles y enumera lo que se pierde', () => {
  const char = draft();
  const original = structuredClone(char);
  const plan = planIdentityChange({ char, change: { class_index: 'ranger' }, ...context });
  assert.deepEqual(plan.fields.skill_proficiencies, ['athletics', 'perception']);
  assert.deepEqual(lost(plan, 'Equipo inicial'), ['Cota de malla']);
  assert.equal(lost(plan, 'Habilidades'), undefined);
  for (const kept of ['Nombre', 'Retrato', 'Historia y notas', 'Reparto de características', 'Atletismo']) assert.ok(plan.kept.includes(kept), kept);
  assert.deepEqual(plan.redo.slice(0, 2), ['1 habilidad', 'el equipo inicial']);
  const wizard = planIdentityChange({ char, change: { class_index: 'wizard' }, ...context });
  assert.deepEqual(lost(wizard, 'Habilidades'), ['Atletismo', 'Percepción']);
  assert.deepEqual(wizard.fields.wizard_data.baseAbilities, base);
  for (const key of ['name', 'avatar_path', 'background', 'notes']) assert.equal(key in wizard.fields, false, key);
  assert.deepEqual(char, original, 'planificar no toca el borrador');
});

test('la primera elección y los borradores antiguos sin asistente no piden confirmación', () => {
  const char = { ...draft(), class_index: null, race_index: null, skill_proficiencies: [], inventory: [], wizard_data: {} };
  for (const change of [{ class_index: 'wizard' }, { race_index: 'elf' }]) assert.deepEqual(planIdentityChange({ char, change, ...context }).lost, []);
  assert.deepEqual(planIdentityChange({ char: draft(), change: { class_index: 'fighter' }, ...context }).fields, {});
});

test('los instrumentos comunes pasan a la clase nueva con su nombre', () => {
  const group = 'bard-1';
  const char = draft({ class_index: 'bard', skill_proficiencies: [], other_proficiencies: ['Laúd', 'Flauta', 'Tambor'],
    wizard_data: { equipmentGroupChoice: {}, otherProficiencyChoices: { [group]: ['lute', 'flute', 'drum'] } } });
  const plan = planIdentityChange({ char, change: { class_index: 'monk' }, ...context });
  assert.deepEqual(plan.fields.other_proficiencies, ['Laúd']);
  assert.deepEqual(Object.values(plan.fields.wizard_data.otherProficiencyChoices), [['lute']]);
  assert.deepEqual(lost(plan, 'Herramientas e instrumentos'), ['Flauta', 'Tambor']);
});

test('los conjuros compartidos se conservan y los ajenos se enumeran', () => {
  const spell = (index, level) => ({ index, name: index, level });
  const char = draft({ class_index: 'wizard', skill_proficiencies: [], spells: { known: [spell('light', 0), spell('sleep', 1), spell('shield', 1)], prepared: ['sleep'] },
    wizard_data: { equipmentGroupChoice: {}, spellsFor: 'wizard' } });
  const magic = { levelRow: { cantripsKnown: 2, spellsKnown: 4, spellSlots: [2, 0] },
    entries: [['light', 0], ['sleep', 1], ['charm-person', 1]].map(([index, level]) => ({ index, name: index, meta: { level } })) };
  const plan = planIdentityChange({ char, change: { class_index: 'bard' }, ...context, magic });
  assert.deepEqual(plan.fields.spells.known.map((entry) => entry.index), ['light', 'sleep']);
  assert.deepEqual(lost(plan, 'Conjuros'), ['shield']);
  assert.equal(plan.fields.wizard_data.spellsFor, 'bard');
  const fighter = planIdentityChange({ char, change: { class_index: 'fighter' }, ...context });
  assert.deepEqual(fighter.fields.spells.known, []);
  assert.equal(lost(fighter, 'Conjuros').length, 3);
});

test('cambiar de especie enumera bonos, idioma, habilidades repetidas y cupo de conjuros', () => {
  const char = draft({ race_index: 'half-elf', skill_proficiencies: ['athletics', 'intimidation'],
    wizard_data: { raceAbilityChoice: ['str', 'con'], raceLanguageChoice: 'elvish' } });
  const menacing = { ...races['half-orc'], proficiencies: [{ index: 'skill-intimidation' }] };
  const plan = planIdentityChange({ char, change: { race_index: 'half-orc' }, classDetails: classes, raceDetails: { ...races, 'half-orc': menacing } });
  assert.deepEqual(lost(plan, 'Bonos de especie elegidos'), ['Fuerza', 'Constitución']);
  assert.equal(lost(plan, 'Idioma adicional').length, 1);
  assert.deepEqual(lost(plan, 'Habilidades que ya te da la especie'), ['Intimidación']);
  assert.deepEqual(plan.fields.skill_proficiencies, ['athletics', 'intimidation']);
  assert.ok(plan.redo.includes('1 habilidad'));
  assert.ok(plan.kept.includes('Equipo inicial'));
  assert.equal('class_index' in plan.fields, false);
  assert.equal('inventory' in plan.fields, false);

  const known = ['a', 'b', 'c'].map((index) => ({ index, name: index, level: 1 }));
  const cleric = draft({ class_index: 'cleric', race_index: 'human', skill_proficiencies: [], spells: { known, prepared: [] },
    wizard_data: { baseAbilities: { ...base, wis: 13 } } });
  const magic = { levelRow: { cantripsKnown: 3, spellSlots: [2] }, entries: [] };
  const spells = planIdentityChange({ char: cleric, change: { race_index: 'halfling' }, ...context, magic });
  assert.deepEqual(lost(spells, 'Conjuros preparados'), ['Te sobra 1: podrás preparar 2']);
});

test('el equipo elegido pasa a la opción nueva si comparte categoría', () => {
  const group = parseStartingEquipment(classes.fighter).groups[1];
  const [shield, two] = group.options;
  const start = { [shield.categorySlots[0].pathKey]: ['longsword'], otro: ['x'] };
  const toTwo = carryCategoryPicks(group, shield.key, two.key, start);
  assert.deepEqual(toTwo, { picks: { otro: ['x'], [two.categorySlots[0].pathKey]: ['longsword'] }, dropped: [] });
  const back = carryCategoryPicks(group, two.key, shield.key, { [two.categorySlots[0].pathKey]: ['longsword', 'maul'] });
  assert.deepEqual(back.dropped, ['maul']);
  assert.deepEqual(back.picks, { [shield.categorySlots[0].pathKey]: ['longsword'] });
});

test('deshacer repone todo lo que un cambio puede tocar', () => {
  const char = draft();
  const { fields } = planIdentityChange({ char, change: { class_index: 'wizard', race_index: 'elf' }, ...context });
  assert.deepEqual({ ...char, ...fields, ...changeSnapshot(char) }, char);
});
