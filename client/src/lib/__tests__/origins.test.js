import test from 'node:test';
import assert from 'node:assert/strict';
import { composeOrigins, originBreakdown, origins, reconcileOrigins, validateOrigins } from '../origins.js';
import { randomBuild, recommendedBuild } from '../wizard.js';

const skill = (key) => ({ index: `skill-${key}`, name: `Skill: ${key}`, skill: key });
const option = (index) => ({ option_type: 'reference', item: { index, name: index } });
const halfElf = {
  languages: [{ index: 'common', name: 'Common' }, { index: 'elvish', name: 'Elvish' }],
  fixed_proficiencies_resolved: [],
  proficiency_choices_resolved: [{ trait: { index: 'skill-versatility' }, choose: 2, options: ['stealth', 'perception', 'insight', 'history', 'arcana', 'religion'].map(skill) }],
};
const elf = { languages: [], fixed_proficiencies_resolved: [skill('perception')], proficiency_choices_resolved: [] };
const cleric = { proficiencies: [], proficiency_choices: [{ choose: 2, from: { options: ['history', 'insight', 'medicine', 'religion'].map((key) => option(`skill-${key}`)) } }] };
const acolyte = { index: 'acolyte', fixed: ['insight', 'religion'], skills: ['insight', 'religion'], extras: [null, null] };
const hero = (fields = {}) => ({ race_index: 'half-elf', class_index: 'cleric', level: 1, abilities: {}, skill_proficiencies: [], other_proficiencies: [], ...fields, wizard_data: { ...fields.wizard_data } });
const apply = (char, fields) => ({ ...char, ...fields });

test('elegir en la clase lo que da el trasfondo abre una sustitución, y soltarlo la deshace', () => {
  let char = apply(hero(), composeOrigins(hero(), { wizard: { background: acolyte } }));
  assert.deepEqual(char.skill_proficiencies, ['insight', 'religion']);
  char = apply(char, composeOrigins(char, { classSkills: ['insight'] }));
  assert.deepEqual(char.wizard_data.background.skills, [null, 'religion']);
  assert.match(validateOrigins(char, null).background, /la habilidad que falta/);
  char = apply(char, composeOrigins(char, { wizard: { background: { ...char.wizard_data.background, skills: ['arcana', 'religion'] } } }));
  assert.deepEqual(char.skill_proficiencies, ['insight', 'arcana', 'religion']);
  assert.deepEqual(origins(char).classSkills, ['insight']);
  char = apply(char, composeOrigins(char, { classSkills: [] }));
  assert.deepEqual(char.skill_proficiencies, ['insight', 'religion'], 'recupera la suya');
});

test('ninguna combinación deja habilidades repetidas', () => {
  const char = hero({ skill_proficiencies: ['history', 'stealth', 'insight', 'religion'], wizard_data: { raceProficiencyChoice: { 'skill-versatility': ['skill-stealth', 'skill-stealth'] }, background: acolyte } });
  const fields = composeOrigins(char, { classSkills: ['history', 'stealth', 'insight'] });
  assert.equal(new Set(fields.skill_proficiencies).size, fields.skill_proficiencies.length);
  assert.deepEqual(fields.wizard_data.raceProficiencyChoice, { 'skill-versatility': ['skill-stealth'] });
});

test('ajustar el borrador retira lo que nadie concede y no cambia nada la segunda vez', () => {
  const char = hero({
    skill_proficiencies: ['history', 'acrobatics', 'perception', 'insight', 'religion'],
    wizard_data: { raceProficiencyChoice: { 'skill-versatility': ['skill-perception'] }, background: { ...acolyte, extras: ['elvish', 'giant'] } },
  });
  const fields = reconcileOrigins(char, { raceDetail: halfElf, classDetail: cleric });
  assert.deepEqual(fields.skill_proficiencies, ['history', 'perception', 'insight', 'religion']);
  assert.deepEqual(fields.wizard_data.background.extras, [null, 'giant'], 'el élfico ya lo da la especie');
  assert.equal(reconcileOrigins(apply(char, fields), { raceDetail: halfElf, classDetail: cleric }), null);
  const asElf = reconcileOrigins(apply(char, fields), { raceDetail: elf, classDetail: cleric });
  assert.deepEqual(asElf.wizard_data.raceProficiencyChoice, {});
  assert.deepEqual(asElf.wizard_data.appliedRaceSkillProficiencies, ['perception']);
  assert.equal(reconcileOrigins(char, {}), null, 'sin compendio no toca nada');
});

test('un borrador antiguo sin estos campos conserva sus habilidades', () => {
  const old = hero({ skill_proficiencies: ['history', 'medicine'], wizard_data: { appliedRaceSkillProficiencies: [] } });
  assert.equal(reconcileOrigins(old, { raceDetail: halfElf, classDetail: cleric }), null);
  assert.match(validateOrigins(old, halfElf).race, /2 competencias más/);
});

test('el desglose separa especie, clase, trasfondo y lo añadido a mano', () => {
  const char = hero({
    skill_proficiencies: ['history', 'stealth', 'acrobatics', 'insight', 'religion'],
    wizard_data: { raceLanguageChoice: 'orc', raceProficiencyChoice: { 'skill-versatility': ['skill-stealth'] }, background: { ...acolyte, extras: ['giant', 'thieves-tools'] } },
  });
  const sources = originBreakdown(char, { raceDetail: halfElf, classDetail: cleric, names: { 'thieves-tools': { name: 'Herramientas de ladrón', meta: { type: 'Other' } } }, languages: { orc: { name: 'Orco' }, giant: { name: 'Gigante' } } });
  assert.deepEqual(sources, [
    { id: 'especie', title: 'Especie', skills: ['Sigilo'], languages: ['Common', 'Elvish', 'Orco'], tools: [] },
    { id: 'clase', title: 'Clase', skills: ['Historia'], languages: [], tools: [] },
    { id: 'trasfondo', title: 'Trasfondo', skills: ['Perspicacia', 'Religión'], languages: ['Gigante'], tools: ['Herramientas de ladrón'] },
    { id: 'ficha', title: 'Añadidas en la ficha', skills: ['Acrobacias'], languages: [], tools: [] },
  ]);
  assert.doesNotThrow(() => originBreakdown({ skill_proficiencies: ['history'] }, {}));
});

test('las opciones recomendadas y al azar completan la especie sin duplicados', () => {
  const char = hero({ wizard_data: { background: acolyte } });
  const classDetail = { ...cleric, hit_die: 8, saving_throws: [] };
  const random = () => randomBuild({ char, classDetails: { cleric: classDetail }, raceDetails: { 'half-elf': halfElf } });
  const recommended = recommendedBuild({ char, classDetail, raceDetail: halfElf });
  assert.equal(recommended.wizard_data.background.index, 'acolyte', 'recomendar respeta el trasfondo');
  assert.equal(random().wizard_data.background, null);
  for (const build of [recommended, ...Array.from({ length: 20 }, () => random())]) {
    assert.equal(build.wizard_data.raceProficiencyChoice['skill-versatility'].length, 2);
    assert.equal(new Set(build.skill_proficiencies).size, build.skill_proficiencies.length);
    assert.equal(reconcileOrigins(build, { raceDetail: halfElf, classDetail })?.skill_proficiencies ?? build.skill_proficiencies, build.skill_proficiencies);
  }
});
