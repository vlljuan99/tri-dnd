// Habilidades, idiomas y trasfondo sin duplicados (#59): el servidor rechaza
// lo repetido, lo que sobra y lo que nadie concede al terminar la ficha.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import Database from 'better-sqlite3';
import { apiFetch, registerUser, startTestServer } from './helpers/liveServer.js';
import { seedCreatorSrd } from './helpers/creatorSrd.js';

const cleric = { class_index: 'cleric', race_index: 'half-elf' };
const acolyte = (skills = ['insight', 'religion'], extras = ['dwarvish', 'giant']) => ({ index: 'acolyte', skills, extras });
const versatility = (...skills) => ({ 'skill-versatility': skills.map((key) => `skill-${key}`) });
const valid = {
  ...cleric,
  skill_proficiencies: ['history', 'medicine', 'stealth', 'perception', 'insight', 'religion'],
  wizard_data: { raceProficiencyChoice: versatility('stealth', 'perception'), raceLanguageChoice: 'orc', background: acolyte() },
};
const wizard = (extra) => ({ ...valid, wizard_data: { ...valid.wizard_data, ...extra } });

test('terminar la ficha exige que cada competencia tenga un origen y no se repita', { timeout: 60000 }, async () => {
  const server = await startTestServer();
  const db = new Database(path.join(server.dataDir, 'tri-dnd.db'));
  try {
    seedCreatorSrd(db, new URL('./helpers/creatorSrd.json', import.meta.url));
    const cookie = await registerUser(server.baseUrl, { username: 'jugadora' });
    const call = (method, url, body) => apiFetch(server.baseUrl, cookie, method, `/api${url}`, body);
    const finish = async (fields) => {
      const { id } = (await call('POST', '/characters', { name: 'Elda' })).body.character;
      const saved = await call('PUT', `/characters/${id}`, fields);
      assert.equal(saved.status, 200, 'el borrador siempre se guarda');
      const done = await call('PUT', `/characters/${id}`, { status: 'complete' });
      return { id, status: done.status, error: done.body.error, character: done.body.character };
    };

    const elf = (await call('GET', '/srd/races/elf')).body.data;
    assert.deepEqual(elf.fixed_proficiencies_resolved.map(({ skill }) => skill), ['perception'], 'los Sentidos agudos vienen del rasgo');

    const skills = (...extra) => ({ ...valid, skill_proficiencies: [...valid.skill_proficiencies, ...extra] });
    const rejected = {
      'habilidad repetida': [skills('history'), /Historia está repetida/],
      'habilidad de más en la clase': [skills('persuasion'), /clase solo te deja elegir 2/],
      'habilidad sin origen': [skills('acrobatics'), /Acrobacias no la concede/],
      'habilidad inventada': [skills('volar'), /no la concede/],
      'especie: una de más': [{ ...skills('arcana'), wizard_data: { ...valid.wizard_data, raceProficiencyChoice: versatility('stealth', 'perception', 'arcana') } }, /especie solo te deja elegir 2/],
      'especie: la misma dos veces': [wizard({ raceProficiencyChoice: versatility('stealth', 'stealth') }), /dos vías/],
      'especie: rasgo ajeno': [{ ...valid, race_index: 'human' }, /especie no concede/],
      'especie y trasfondo iguales': [wizard({ raceProficiencyChoice: versatility('stealth', 'insight') }), /Perspicacia te llega por dos vías/],
      'trasfondo sin elegir': [wizard({ background: { index: null, skills: ['insight', 'religion'], extras: [] } }), /trasfondo que no has elegido/],
      'trasfondo inventado': [wizard({ background: { ...acolyte(), index: 'dragon' } }), /no está en el compendio/],
      'sustitución sin duplicado': [{ ...wizard({ background: acolyte(['arcana', 'religion']) }), skill_proficiencies: ['history', 'medicine', 'stealth', 'perception', 'arcana', 'religion'] }, /Solo puedes sustituir Perspicacia/],
      'trasfondo propio: tres habilidades': [wizard({ background: { index: 'propio', skills: ['insight', 'religion', 'arcana'], extras: [] } }), /solo concede 2 habilidades/],
      'tres idiomas': [wizard({ background: acolyte(undefined, ['dwarvish', 'giant', 'goblin']) }), /solo concede 2 idiomas/],
      'herramienta en vez de idioma': [wizard({ background: acolyte(undefined, ['smiths-tools']) }), /no concede «smiths-tools»/],
      'idioma que ya da la especie': [wizard({ background: acolyte(undefined, ['elvish']) }), /mismo idioma/],
      'idioma elegido dos veces': [wizard({ background: acolyte(undefined, ['orc']) }), /mismo idioma/],
      'idioma adicional ajeno': [{ ...wizard({ raceProficiencyChoice: {} }), race_index: 'elf', skill_proficiencies: ['history', 'medicine', 'insight', 'religion', 'perception'] }, /ese idioma adicional/],
      'herramientas de otra clase': [wizard({ otherProficiencyChoices: { 'bard-1': ['lute'] } }), /clase no concede/],
      'nombres repetidos': [{ ...valid, other_proficiencies: ['Laúd', 'Laúd'] }, /«Laúd» está repetida/],
    };
    for (const [name, [fields, reason]] of Object.entries(rejected)) {
      const { status, error } = await finish(fields);
      assert.equal(status, 400, name);
      assert.match(error, reason, name);
    }

    const accepted = {
      completa: valid,
      'Perspicacia ya la da la clase: el trasfondo la cambia por cualquiera': {
        ...wizard({ background: acolyte(['arcana', 'religion']) }),
        skill_proficiencies: ['insight', 'medicine', 'stealth', 'perception', 'arcana', 'religion'],
      },
      'trasfondo propio con herramienta': wizard({ background: { index: 'propio', skills: ['insight', 'religion'], extras: ['thieves-tools', 'giant'] } }),
      'enano con su herramienta': { class_index: 'fighter', race_index: 'dwarf', skill_proficiencies: ['athletics'], wizard_data: { raceProficiencyChoice: { 'tool-proficiency': ['smiths-tools'] } } },
      'bardo con sus instrumentos': { class_index: 'bard', race_index: 'elf', skill_proficiencies: ['arcana', 'perception'], wizard_data: { otherProficiencyChoices: { 'bard-1': ['lute', 'flute', 'drum'] } } },
      'borrador antiguo sin nada de esto': { class_index: 'cleric', race_index: 'half-elf', skill_proficiencies: ['history', 'medicine'], wizard_data: { raceAbilityChoice: ['str', 'con'] } },
    };
    for (const [name, fields] of Object.entries(accepted)) {
      const { id, status, error } = await finish(fields);
      assert.equal(status, 200, `${name}: ${error}`);
      const { character } = (await call('GET', `/characters/${id}`)).body;
      assert.deepEqual(character.skill_proficiencies, fields.skill_proficiencies, name);
      assert.deepEqual(character.wizard_data, fields.wizard_data, name);
    }

    // Una ficha terminada antes de esta regla se sigue abriendo y guardando.
    const { id } = await finish({ class_index: 'cleric', race_index: 'elf' });
    db.prepare("UPDATE characters SET skill_proficiencies = ? WHERE id = ?").run(JSON.stringify(['acrobatics', 'arcana', 'stealth']), id);
    const old = await call('PUT', `/characters/${id}`, { status: 'complete', skill_proficiencies: ['acrobatics', 'arcana', 'stealth', 'history'], notes: 'Sigue' });
    assert.equal(old.status, 200);
    assert.equal(old.body.character.notes, 'Sigue');
  } finally {
    db.close();
    await server.stop();
  }
});
