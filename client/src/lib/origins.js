// De dónde sale cada habilidad, idioma y herramienta (#59). Espejo de
// server/src/services/originProficiencies.js para pintar y anticipar.
//
// La ficha guarda una sola lista de habilidades: las de la clase son las que
// no vienen ni de la especie ni del trasfondo. Si dos fuentes coinciden cede la
// del trasfondo, que se cambia por otra cualquiera (SRD 5.1, «Backgrounds»).
import { SKILLS } from './dnd.js';
import { classAutoProficiencies, parseProficiencyChoices, raceAutomaticSkills } from './wizard.js';

export const CUSTOM_BACKGROUND = 'propio';
const TOOL_TYPES = ["Artisan's Tools", 'Gaming Sets', 'Musical Instruments', 'Other', 'Vehicles'];
export const isTool = (entry) => TOOL_TYPES.includes(entry?.meta?.type);

const skillOf = (index) => (index.startsWith('skill-') ? index.slice('skill-'.length) : null);
const unique = (values) => [...new Set(values)];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const skillName = (key) => SKILLS.find(({ index }) => index === key)?.name ?? key;

/** Grupos a elegir de la especie, con la clave con que se guardan. */
export const raceGroups = (raceDetail) => (raceDetail?.proficiency_choices_resolved ?? [])
  .map((group) => ({ ...group, key: group.trait?.index ?? 'especie' }));

/** Lo que aporta cada fuente a una ficha. */
export function origins(char) {
  const wizard = char.wizard_data ?? {};
  const raceFixed = wizard.appliedRaceSkillProficiencies ?? [];
  const racePicks = Object.values(wizard.raceProficiencyChoice ?? {}).flat();
  const raceSkills = racePicks.map(skillOf).filter(Boolean);
  const background = wizard.background?.index ? wizard.background : null;
  const backgroundSkills = (background?.skills ?? []).filter(Boolean);
  const granted = new Set([...raceFixed, ...raceSkills, ...backgroundSkills]);
  return {
    raceFixed,
    raceSkills,
    raceTools: racePicks.filter((index) => !skillOf(index)),
    background,
    backgroundSkills,
    extras: (background?.extras ?? []).filter(Boolean),
    classSkills: unique(char.skill_proficiencies ?? []).filter((key) => !granted.has(key)),
    classTools: Object.values(wizard.otherProficiencyChoices ?? {}).flat(),
  };
}

// Cada hueco del trasfondo: lo suyo si nadie más lo da; si no, el cambio elegido.
function backgroundSlots({ fixed = [], skills = [] }, taken) {
  const own = fixed.map((key) => (taken.has(key) ? null : key));
  const used = new Set([...taken, ...own.filter(Boolean)]);
  return Array.from({ length: fixed.length || 2 }, (_, position) => {
    if (own[position]) return own[position];
    const chosen = skills[position];
    if (!chosen || used.has(chosen)) return null;
    used.add(chosen);
    return chosen;
  });
}

/**
 * Parche con las habilidades recolocadas tras un cambio. `classSkills` y
 * `wizard` son lo nuevo; lo que choque se quita y queda pendiente de elegir.
 */
export function composeOrigins(char, { classSkills, wizard = {} } = {}) {
  const before = origins(char);
  const next = { ...char.wizard_data, ...wizard };
  const raceFixed = next.appliedRaceSkillProficiencies ?? [];
  const used = new Set(raceFixed);
  if (next.raceProficiencyChoice) {
    next.raceProficiencyChoice = Object.fromEntries(Object.entries(next.raceProficiencyChoice).map(([key, picks]) => [key, unique(picks).filter((index) => {
      const skill = skillOf(index);
      if (skill && used.has(skill)) return false;
      if (skill) used.add(skill);
      return true;
    })]));
  }
  const raceSkills = Object.values(next.raceProficiencyChoice ?? {}).flat().map(skillOf).filter(Boolean);
  const own = unique(classSkills ?? before.classSkills).filter((key) => !used.has(key));
  own.forEach((key) => used.add(key));
  let backgroundSkills = [];
  if (next.background?.index) {
    const skills = backgroundSlots(next.background, used);
    next.background = { ...next.background, skills };
    backgroundSkills = skills.filter(Boolean);
  }
  return { skill_proficiencies: [...own, ...raceSkills, ...backgroundSkills, ...raceFixed], wizard_data: next };
}

/** Idiomas y herramientas ya ocupados, sin contar los del trasfondo. */
export function takenExtras(char, { raceDetail, classDetail }) {
  const { raceTools, classTools } = origins(char);
  return new Set([
    ...(raceDetail?.languages ?? []).map((entry) => entry?.index), char.wizard_data?.raceLanguageChoice,
    ...(raceDetail?.fixed_proficiencies_resolved ?? []).map(({ index }) => index),
    ...classAutoProficiencies(classDetail).map(({ index }) => index), ...raceTools, ...classTools,
  ].filter(Boolean));
}

/**
 * Ajusta el borrador a la especie y la clase cargadas: aplica lo automático y
 * retira lo que ya nadie concede. Null si no hay nada que cambiar.
 */
export function reconcileOrigins(char, { raceDetail = null, classDetail = null, names = {} } = {}) {
  if (!raceDetail && !classDetail) return null;
  const wizard = {};
  const data = char.wizard_data ?? {};
  let { classSkills } = origins(char);
  if (raceDetail) {
    wizard.appliedRaceSkillProficiencies = raceAutomaticSkills(raceDetail);
    if (data.raceProficiencyChoice) {
      wizard.raceProficiencyChoice = Object.fromEntries(raceGroups(raceDetail)
        .map(({ key, choose, options }) => [key, (data.raceProficiencyChoice[key] ?? []).filter((index) => options.some((option) => option.index === index)).slice(0, choose)])
        .filter(([, picks]) => picks.length));
    }
  }
  if (classDetail) {
    const { skillChoice, otherChoices } = parseProficiencyChoices(classDetail);
    if (skillChoice) classSkills = classSkills.filter((key) => skillChoice.options.some((option) => option.key === key)).slice(0, skillChoice.choose);
    if (data.otherProficiencyChoices) {
      const race = new Set(Object.values(wizard.raceProficiencyChoice ?? data.raceProficiencyChoice ?? {}).flat());
      wizard.otherProficiencyChoices = Object.fromEntries(otherChoices
        .map(({ groupKey, choose, options }) => [groupKey, unique(data.otherProficiencyChoices[groupKey] ?? []).filter((key) => !race.has(key) && options.some((option) => option.key === key)).slice(0, choose)])
        .filter(([, picks]) => picks.length));
    }
  }
  const fields = composeOrigins(char, { classSkills, wizard });
  const { background } = fields.wizard_data;
  if (background?.index && raceDetail && classDetail) {
    const taken = takenExtras({ ...char, ...fields }, { raceDetail, classDetail });
    background.extras = (background.extras ?? []).map((index, position, all) => (index && !taken.has(index) && all.indexOf(index) === position ? index : null));
  }
  // Los nombres en español salen del compendio: sin él se dejan como están.
  if (Object.keys(names).length) {
    const now = origins({ ...char, ...fields });
    fields.other_proficiencies = unique([...now.classTools, ...now.raceTools, ...now.extras.filter((index) => names[index])].map((index) => names[index]?.name ?? index));
  }
  return Object.keys(fields).every((key) => same(fields[key], char[key])) ? null : fields;
}

/** Lo que falta por elegir de la especie y del trasfondo. */
export function validateOrigins(char, raceDetail) {
  const errors = {};
  const picks = char.wizard_data?.raceProficiencyChoice ?? {};
  const missing = raceGroups(raceDetail).reduce((sum, { key, choose }) => sum + choose - (picks[key]?.length ?? 0), 0);
  if (missing > 0) errors.race = `Tu especie te deja elegir ${missing} ${missing === 1 ? 'competencia más' : 'competencias más'}.`;
  const { background, backgroundSkills, extras } = origins(char);
  if (background) {
    const skills = (background.skills?.length ?? 2) - backgroundSkills.length;
    const others = (background.extras?.length ?? 0) - extras.length;
    if (skills > 0) errors.background = `Elige ${skills === 1 ? 'la habilidad que falta' : `las ${skills} habilidades que faltan`} de tu trasfondo.`;
    else if (others > 0) errors.background = `Elige ${others === 1 ? 'el idioma o la herramienta que falta' : `los ${others} idiomas o herramientas que faltan`} de tu trasfondo.`;
  }
  return errors;
}

/** Desglose final por fuente: [{ id, title, skills, languages, tools }], con nombres. */
export function originBreakdown(char, { raceDetail, classDetail, names = {}, languages = {} }) {
  const now = origins(char);
  const nameOf = (index, fallback) => names[index]?.name ?? languages[index]?.name ?? fallback ?? index;
  const { skillChoice } = parseProficiencyChoices(classDetail);
  // Sin la lista de la clase no se puede distinguir lo añadido a mano.
  const byClass = (key) => !skillChoice || skillChoice.options.some((option) => option.key === key);
  const added = [...now.classSkills.filter((key) => !byClass(key)), ...now.classSkills.filter(byClass).slice(skillChoice?.choose ?? Infinity)];
  const toolNames = (entries) => entries.filter(({ index }) => isTool(names[index])).map(({ index, name }) => nameOf(index, name));
  return [
    {
      id: 'especie', title: 'Especie',
      skills: [...now.raceFixed, ...now.raceSkills],
      languages: [...(raceDetail?.languages ?? []).map((entry) => nameOf(entry.index, entry.name)), ...(char.wizard_data?.raceLanguageChoice ? [nameOf(char.wizard_data.raceLanguageChoice)] : [])],
      tools: [...toolNames(raceDetail?.fixed_proficiencies_resolved ?? []), ...now.raceTools.map((index) => nameOf(index))],
    },
    {
      id: 'clase', title: 'Clase',
      skills: now.classSkills.filter((key) => !added.includes(key)),
      languages: [],
      tools: [...toolNames(classAutoProficiencies(classDetail)), ...now.classTools.map((index) => nameOf(index))],
    },
    {
      id: 'trasfondo', title: 'Trasfondo',
      skills: now.backgroundSkills,
      languages: now.extras.filter((index) => !names[index]).map((index) => nameOf(index)),
      tools: now.extras.filter((index) => names[index]).map((index) => nameOf(index)),
    },
    { id: 'ficha', title: 'Añadidas en la ficha', skills: added, languages: [], tools: [] },
  ].map((source) => ({ ...source, skills: source.skills.map(skillName) }))
    .filter(({ skills, languages: spoken, tools }) => skills.length + spoken.length + tools.length);
}
