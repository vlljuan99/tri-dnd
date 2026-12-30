// De dónde sale cada habilidad, idioma y herramienta de un personaje nuevo
// (#59). El servidor lo comprueba al terminar la ficha: nada repetido, nada de
// más y nada que no conceda su especie, su clase o su trasfondo.
//
// Lo elegido vive en `wizard_data`:
//   raceProficiencyChoice  { [rasgo]: [competencia] }
//   raceLanguageChoice     idioma adicional de la especie
//   otherProficiencyChoices { [clase-grupo]: [competencia] }
//   background             { index, skills: [habilidad|null], extras: [idioma o herramienta] }
//
// SRD 5.1, «Backgrounds»: si dos fuentes dan la misma competencia, se elige
// otra del mismo tipo. Aquí la que cede es siempre la del trasfondo.
import { db } from '../db.js';
import { SKILLS } from '../rules/checks.js';
import { customIdFromIndex, isCustomIndex } from './customLibrary.js';
import { raceFixedProficiencies, raceProficiencyChoices } from './raceProficiencies.js';

export const CUSTOM_BACKGROUND = 'propio';
const TOOL_TYPES = new Set(["Artisan's Tools", 'Gaming Sets', 'Musical Instruments', 'Other', 'Vehicles']);
const CUSTOM_TABLES = { classes: 'custom_classes', races: 'custom_races' };

const json = (value, fallback) => (typeof value === 'string' ? JSON.parse(value || 'null') : value) ?? fallback;
const object = (value) => (value && typeof value === 'object' ? value : {});
const list = (value) => (Array.isArray(value) ? value : value == null ? [] : [value]);
const skillOf = (index) => (String(index).startsWith('skill-') ? String(index).slice('skill-'.length) : null);
const skillName = (key) => SKILLS[key]?.name ?? key;

function entryData(category, index) {
  if (typeof index !== 'string' || !index) return null;
  const row = isCustomIndex(index)
    ? CUSTOM_TABLES[category] && db.prepare(`SELECT data FROM ${CUSTOM_TABLES[category]} WHERE id = ?`).get(customIdFromIndex(index))
    : db.prepare('SELECT data FROM srd_entries WHERE category = ? AND idx = ?').get(category, index);
  return row ? JSON.parse(row.data) : null;
}

// El monje elige una herramienta O un instrumento: las ramas se juntan.
const references = (options) => list(options).flatMap((option) => (option.item?.index ? [option.item.index] : references(option.choice?.from?.options)));

/** Elecciones de una clase: { skills: { choose, options } | null, others: { clave: { choose, options } } }. */
function classChoices(classIndex, data) {
  if (data.skill_choices) {
    const { choose = 0, from = [] } = data.skill_choices;
    return { skills: { choose, options: from.length ? from : Object.keys(SKILLS) }, others: {} };
  }
  let skills = null;
  const others = {};
  list(data.proficiency_choices).forEach((group, position) => {
    const options = references(group.from?.options);
    if (!options.length) return;
    if (!skills && options.every(skillOf)) skills = { choose: group.choose, options: options.map(skillOf) };
    else others[`${classIndex}-${position}`] = { choose: group.choose, options };
  });
  return { skills, others };
}

const repeated = (values) => values.find((value, position) => values.indexOf(value) !== position);

/** Qué trasfondo no vale y por qué, o null. `taken` son las habilidades de especie y clase. */
function backgroundError(background, skills, extras, taken) {
  if (!background.index) return skills.length || extras.length ? 'Hay competencias de un trasfondo que no has elegido' : null;
  const custom = background.index === CUSTOM_BACKGROUND;
  const data = custom ? {} : entryData('backgrounds', background.index);
  if (!data) return 'Ese trasfondo no está en el compendio';
  const fixed = list(data.starting_proficiencies).map(({ index }) => skillOf(index)).filter(Boolean);
  const room = custom ? 2 : fixed.length;
  if (list(background.skills).length > room) return `Tu trasfondo solo concede ${room} habilidades`;
  const unknown = skills.find((key) => !SKILLS[key]);
  if (unknown) return `«${unknown}» no es una habilidad`;
  if (!custom) {
    const swapped = list(background.skills).findIndex((key, position) => key && key !== fixed[position] && !taken.has(fixed[position]));
    if (swapped >= 0) return `Solo puedes sustituir ${skillName(fixed[swapped])} si ya la tienes por otra vía`;
  }
  const choose = custom ? 2 : data.language_options?.choose ?? 0;
  if (extras.length > choose) return `Tu trasfondo solo concede ${choose} idiomas${custom ? ' o herramientas' : ''}`;
  const wrong = extras.find((index) => !entryData('languages', index) && !(custom && TOOL_TYPES.has(entryData('proficiencies', index)?.type)));
  return wrong ? `Tu trasfondo no concede «${wrong}»` : null;
}

/** Por qué no se puede terminar la ficha con esas competencias, o null. */
export function originProficiencyError(character) {
  const wizard = json(character.wizard_data, {});
  const skills = list(json(character.skill_proficiencies, []));
  const names = list(json(character.other_proficiencies, []));
  const twice = repeated(skills);
  if (twice) return `${skillName(twice)} está repetida entre tus habilidades`;
  if (repeated(names)) return `«${repeated(names)}» está repetida entre tus competencias`;

  // Especie: lo fijo y lo elegido.
  const race = entryData('races', character.race_index);
  const fixed = race ? raceFixedProficiencies(race) : [];
  const raceSkills = [...new Set([...list(race?.skill_proficiencies), ...fixed.map(({ skill }) => skill).filter(Boolean)])];
  const picks = Object.entries(object(wizard.raceProficiencyChoice)).filter(([, chosen]) => list(chosen).length);
  const groups = race ? Object.fromEntries(raceProficiencyChoices(race).map((group) => [group.trait?.index ?? 'especie', group])) : {};
  for (const [key, chosen] of picks) {
    if (!race) continue;
    const group = groups[key];
    if (!group || list(chosen).some((index) => !group.options.some((option) => option.index === index))) return 'Tu especie no concede alguna de las competencias elegidas';
    if (list(chosen).length > group.choose) return `Tu especie solo te deja elegir ${group.choose}`;
  }
  const racePicks = picks.flatMap(([, chosen]) => list(chosen));

  // Clase: lo que queda en la ficha y no viene de otra parte.
  const background = object(wizard.background);
  const backgroundSkills = list(background.skills).filter(Boolean);
  const granted = [...raceSkills, ...racePicks.map(skillOf).filter(Boolean), ...backgroundSkills];
  const again = repeated(granted);
  if (again) return `${skillName(again)} te llega por dos vías: elige otra`;
  const classSkills = skills.filter((key) => !granted.includes(key));
  const classData = entryData('classes', character.class_index);
  const classGroups = classData ? classChoices(character.class_index, classData) : null;
  if (classGroups?.skills) {
    const stray = classSkills.find((key) => !classGroups.skills.options.includes(key));
    if (stray) return `${skillName(stray)} no la concede ni tu especie, ni tu clase, ni tu trasfondo`;
    if (classSkills.length > classGroups.skills.choose) return `Tu clase solo te deja elegir ${classGroups.skills.choose} habilidades`;
  }
  const classPicks = Object.entries(object(wizard.otherProficiencyChoices)).filter(([, chosen]) => list(chosen).length);
  for (const [key, chosen] of classData ? classPicks : []) {
    const group = classGroups.others[key];
    if (!group || list(chosen).some((index) => !group.options.includes(index))) return 'Tu clase no concede alguna de las competencias elegidas';
    if (list(chosen).length > group.choose) return `Tu clase solo te deja elegir ${group.choose} de esas competencias`;
  }

  // Trasfondo.
  const extras = list(background.extras).filter(Boolean);
  const taken = new Set([...raceSkills, ...racePicks.map(skillOf).filter(Boolean), ...classSkills]);
  const error = backgroundError(background, backgroundSkills, extras, taken);
  if (error) return error;

  // Idiomas y herramientas de las tres vías.
  const language = wizard.raceLanguageChoice ?? null;
  const known = list(race?.languages).map((entry) => entry?.index ?? entry);
  if (race && language && !references(race.language_options?.from?.options).includes(language)) return 'Tu especie no concede ese idioma adicional';
  const automatic = new Set([
    ...known, ...list(classData?.proficiencies).map(({ index }) => index), ...fixed.map(({ index }) => index),
  ]);
  const chosen = [language, ...extras, ...racePicks.filter((index) => !skillOf(index)), ...classPicks.flatMap(([, picked]) => list(picked))].filter(Boolean);
  return repeated(chosen) || chosen.some((index) => automatic.has(index)) ? 'Has elegido dos veces el mismo idioma o la misma herramienta' : null;
}
