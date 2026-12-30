// Cambios de especie, clase o equipo sobre un borrador ya avanzado: qué se
// conserva, qué se pierde y qué habrá que volver a elegir. Aquí no se guarda
// nada: el plan solo llega al autoguardado cuando el jugador lo aplica.
import { ABILITIES } from './dnd.js';
import { applyRacialBonuses, hasChosenName, parseProficiencyChoices, parseStartingEquipment } from './wizard.js';
import { origins, raceGroups, reconcileOrigins, skillName } from './origins.js';
import { carryFightingStyles } from './fightingStyles.js';
import { splitSpells, spellChoiceLimits, toggleSpell } from './spellChoices.js';

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const abilityName = (key) => ABILITIES.find((ability) => ability.key === key)?.name ?? key;
const quantity = (item) => (item.qty > 1 ? `${item.name} ×${item.qty}` : item.name);

/** Lo que un cambio puede tocar: basta con reponerlo para deshacer. */
const CHANGE_KEYS = [
  'class_index', 'race_index', 'speed', 'abilities', 'save_proficiencies', 'skill_proficiencies',
  'weapon_proficiencies', 'armor_proficiencies', 'other_proficiencies', 'inventory', 'spells', 'wizard_data',
];
export const changeSnapshot = (char) => structuredClone(
  Object.fromEntries(CHANGE_KEYS.filter((key) => char[key] !== undefined).map((key) => [key, char[key]]))
);

/** Herramientas e instrumentos elegidos, con el nombre que ya muestra la ficha. */
function chosenTools(char, classDetail) {
  const choices = char.wizard_data?.otherProficiencyChoices ?? {};
  const { otherChoices } = classDetail ? parseProficiencyChoices(classDetail) : { otherChoices: [] };
  const keys = otherChoices.length ? otherChoices.flatMap((group) => choices[group.groupKey] ?? []) : Object.values(choices).flat();
  const original = new Map(otherChoices.flatMap((group) => group.options.map((option) => [option.key, option.name])));
  return keys.map((key, i) => ({ key, name: char.other_proficiencies?.[i] ?? original.get(key) ?? key }));
}

/** Habilidades, idiomas y herramientas tras el cambio, según de dónde sale cada una. */
function planProficiencies({ char, data, classDetails, raceDetails, classDetail, raceDetail, newClass, lost, redo, kept }) {
  const before = origins(char);
  // Aún con lo automático de la especie anterior, para no confundirlo con lo elegido en la clase.
  const draft = { ...char, wizard_data: { ...data, appliedRaceSkillProficiencies: before.raceFixed } };
  const fields = { skill_proficiencies: char.skill_proficiencies ?? [], wizard_data: data, ...reconcileOrigins(draft, { raceDetail, classDetail }) };
  const after = origins({ ...char, ...fields });
  const now = new Set(fields.skill_proficiencies);
  const report = (label, items) => { if (items.length) lost.push({ label, items }); };
  const { skillChoice, otherChoices } = classDetail ? parseProficiencyChoices(classDetail) : { skillChoice: null, otherChoices: [] };

  // Lo que la especie nueva ya da no se pierde, pero deja un hueco que elegir.
  const chosen = [...before.classSkills, ...before.raceSkills];
  const repeated = chosen.filter((key) => after.raceFixed.includes(key));
  report('Habilidades', before.classSkills.filter((key) => !now.has(key)).map(skillName));
  report('Habilidades que ya te da la especie', repeated.map(skillName));

  // Los nombres visibles van en el orden de la ficha: clase, especie y trasfondo.
  const names = char.other_proficiencies ?? [];
  const classTools = chosenTools(char, classDetails[char.class_index]);
  const lostTools = classTools.filter(({ key }) => !after.classTools.includes(key));
  const raceOptions = raceGroups(raceDetails[char.race_index]).flatMap(({ options }) => options);
  const lostRaceTools = before.raceTools.filter((index) => !after.raceTools.includes(index))
    .map((index) => names[before.classTools.length + before.raceTools.indexOf(index)] ?? raceOptions.find((option) => option.index === index)?.name ?? index);
  report('Herramientas e instrumentos', lostTools.map(({ name }) => name));
  report('Competencias de tu especie', [...before.raceSkills.filter((key) => !now.has(key)).map(skillName), ...lostRaceTools]);

  const languages = new Map([...(raceDetail?.languages ?? []), ...(raceDetails[char.race_index]?.languages ?? [])].map(({ index, name }) => [index, name]));
  const lostExtras = before.extras.filter((index) => !after.extras.includes(index));
  report('Trasfondo', [...before.backgroundSkills.filter((key) => !now.has(key)).map(skillName), ...lostExtras.map((index) => languages.get(index) ?? index)]);

  const gone = new Set([...lostTools.map(({ name }) => name), ...lostRaceTools]);
  fields.other_proficiencies = names.filter((name) => !gone.has(name));
  kept.push(...after.classSkills.map(skillName), ...after.raceSkills.map(skillName), ...(after.background ? ['Trasfondo'] : []));
  if (newClass) kept.push(...fields.other_proficiencies);

  const missingSkills = (skillChoice?.choose ?? 0) - after.classSkills.length;
  if (missingSkills > 0 && (newClass || after.classSkills.length < before.classSkills.length)) redo.push(plural(missingSkills, 'habilidad', 'habilidades'));
  const missingRace = raceGroups(raceDetail).reduce((total, { choose }) => total + choose, 0) - after.raceSkills.length - after.raceTools.length;
  if (missingRace > 0 && (raceDetail !== raceDetails[char.race_index] || after.raceSkills.length < before.raceSkills.length)) redo.push(plural(missingRace, 'competencia de tu especie', 'competencias de tu especie'));
  const missingTools = otherChoices.reduce((total, group) => total + group.choose, 0) - after.classTools.length;
  if (missingTools > 0 && newClass) redo.push(plural(missingTools, 'herramienta o instrumento', 'herramientas o instrumentos'));
  if (after.backgroundSkills.length < before.backgroundSkills.length || lostExtras.length) redo.push('lo que falta del trasfondo');
  return fields;
}

/**
 * Plan para cambiar de clase, de especie o de ambas. `magic` es la progresión y
 * la lista de conjuros de la clase resultante; solo hace falta si ya hay
 * conjuros elegidos.
 */
export function planIdentityChange({ char, change, classDetails = {}, raceDetails = {}, magic = null }) {
  const classIndex = change.class_index ?? char.class_index;
  const raceIndex = change.race_index ?? char.race_index;
  const newClass = classIndex !== char.class_index;
  const newRace = raceIndex !== char.race_index;
  const classDetail = classDetails[classIndex] ?? null;
  const raceDetail = raceDetails[raceIndex] ?? null;
  const data = { ...char.wizard_data };
  const fields = {};
  const lost = [];
  const redo = [];
  const kept = [
    hasChosenName(char) && 'Nombre',
    char.avatar_path && 'Retrato',
    [char.background, char.notes, char.features].some((text) => text?.trim()) && 'Historia y notas',
    data.baseAbilities && 'Reparto de características',
  ].filter(Boolean);
  if (!newClass && !newRace) return { fields, lost, redo, kept };

  if (newRace) {
    fields.race_index = raceIndex;
    fields.speed = raceDetail?.speed ?? 30;
    const bonus = raceDetail?.ability_bonus_options;
    const bonusKeys = (bonus?.from?.options ?? []).map((option) => option.ability_score?.index);
    const chosenBonus = data.raceAbilityChoice ?? [];
    data.raceAbilityChoice = chosenBonus.filter((key) => bonusKeys.includes(key)).slice(0, bonus?.choose ?? 0);
    const lostBonus = chosenBonus.filter((key) => !data.raceAbilityChoice.includes(key));
    if (lostBonus.length) lost.push({ label: 'Bonos de especie elegidos', items: lostBonus.map(abilityName) });
    const missingBonus = (bonus?.choose ?? 0) - data.raceAbilityChoice.length;
    if (missingBonus > 0) redo.push(plural(missingBonus, 'bono de característica', 'bonos de característica'));

    const oldLanguages = raceDetails[char.race_index]?.language_options?.from?.options ?? [];
    const languages = (raceDetail?.language_options?.from?.options ?? []).map((option) => option.item?.index);
    if (data.raceLanguageChoice && !languages.includes(data.raceLanguageChoice)) {
      const old = oldLanguages.find((option) => option.item?.index === data.raceLanguageChoice);
      lost.push({ label: 'Idioma adicional', items: [old?.item?.name ?? data.raceLanguageChoice] });
      data.raceLanguageChoice = null;
    }
    data.raceLanguageChoice ??= null;
    if (languages.length && !data.raceLanguageChoice) redo.push('un idioma');
  }

  if (newClass) {
    fields.class_index = classIndex;

    const tools = chosenTools(char, classDetails[char.class_index]);
    const keptTools = [];
    data.otherProficiencyChoices = {};
    for (const group of classDetail ? parseProficiencyChoices(classDetail).otherChoices : []) {
      const options = group.options.map((option) => option.key);
      const picks = tools.filter((tool) => options.includes(tool.key) && !keptTools.includes(tool)).slice(0, group.choose);
      keptTools.push(...picks);
      if (picks.length) data.otherProficiencyChoices[group.groupKey] = picks.map((tool) => tool.key);
    }
  }

  Object.assign(fields, planProficiencies({ char, data, classDetails, raceDetails, classDetail, raceDetail, newClass, lost, redo, kept }));
  Object.assign(data, fields.wizard_data);

  if (newClass) {
    const styles = carryFightingStyles(char, classDetails[char.class_index], { ...char, class_index: classIndex }, classDetail);
    data.fightingStyles = styles.next;
    kept.push(...styles.kept);
    if (styles.lost.length) lost.push({ label: 'Estilo de combate', items: styles.lost });
    if (styles.missing) redo.push('el estilo de combate');

    // Cada clase concede sus propios conjuntos: ninguno sirve para otra.
    if (Object.keys(data.equipmentGroupChoice ?? {}).length) {
      lost.push({ label: 'Equipo inicial', items: (char.inventory ?? []).map(quantity) });
    }
    fields.inventory = [];
    Object.assign(data, { equipmentGroupChoice: {}, equipmentCategoryPicks: {}, appliedEquipmentSignature: null });
    if (parseStartingEquipment(classDetail).groups.length) redo.push('el equipo inicial');
  } else if (char.inventory?.length) kept.push('Equipo inicial');

  const known = char.spells?.known ?? [];
  const abilities = data.baseAbilities ? applyRacialBonuses(data.baseAbilities, raceDetail, data.raceAbilityChoice) : char.abilities;
  const limits = magic ? spellChoiceLimits({ classIndex, level: char.level ?? 1, abilities, levelRow: magic.levelRow }) : null;
  if (newClass) {
    data.spellsFor = classIndex;
    if (known.length) {
      const spells = limits
        ? known.map((spell) => magic.entries.find((entry) => entry.index === spell.index)).filter(Boolean)
          .reduce((result, entry) => toggleSpell(result, entry, limits), { known: [], prepared: [] })
        : { known: [], prepared: [] };
      fields.spells = { ...char.spells, ...spells };
      kept.push(...spells.known.map((spell) => spell.name));
      const lostSpells = known.filter((spell) => !spells.known.some((entry) => entry.index === spell.index));
      if (lostSpells.length) lost.push({ label: 'Conjuros', items: lostSpells.map((spell) => spell.name) });
    }
    if (classDetail?.spellcasting && (!known.length || limits)) {
      const chosen = splitSpells(fields.spells?.known);
      if (!limits || chosen.cantrips.length < limits.cantrips || chosen.spells.length < limits.spells) redo.push('los conjuros');
    }
  } else if (known.length) {
    // Otra especie mueve la característica de lanzamiento y, con ella, el cupo.
    const leveled = splitSpells(known).spells;
    const used = limits?.mode === 'libro' ? leveled.filter((spell) => char.spells.prepared?.includes(spell.index)).length : leveled.length;
    const extra = limits?.prepared != null ? used - limits.prepared : 0;
    if (extra > 0) {
      lost.push({ label: 'Conjuros preparados', items: [`Te ${extra === 1 ? 'sobra' : 'sobran'} ${extra}: podrás preparar ${limits.prepared}`] });
      redo.push('los conjuros');
    } else kept.push('Conjuros');
  }

  fields.wizard_data = data;
  return { fields, lost, redo, kept };
}

/**
 * Cambia la opción de un grupo de equipo. Lo elegido en una categoría que
 * también ofrece la opción nueva se conserva; el resto se devuelve en `dropped`.
 */
export function carryCategoryPicks(group, fromKey, toKey, picks = {}) {
  const next = { ...picks };
  const from = group.options.find((option) => option.key === fromKey);
  const to = group.options.find((option) => option.key === toKey);
  if (!from || !to || from === to) return { picks: next, dropped: [] };
  const pool = from.categorySlots.flatMap((slot) => (picks[slot.pathKey] ?? []).filter(Boolean)
    .map((index) => ({ index, category: slot.categoryIndex })));
  for (const slot of from.categorySlots) delete next[slot.pathKey];
  for (const slot of to.categorySlots) {
    const carried = [];
    while (carried.length < slot.choose) {
      const position = pool.findIndex((pick) => pick.category === slot.categoryIndex);
      if (position < 0) break;
      carried.push(pool.splice(position, 1)[0].index);
    }
    if (carried.length) next[slot.pathKey] = carried;
  }
  return { picks: next, dropped: pool.map((pick) => pick.index) };
}
