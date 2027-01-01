// Comparación de dos personajes en el asistente. Parte de una copia del
// borrador y completa lo que falte con un ejemplo: solo lee, nunca guarda.
import { ABILITIES, SKILLS, SPELLCASTING_ABILITY, abilityModifier, formatModifier, saveBonus, spellAttackBonus, spellSaveDC } from './dnd.js';
import { parseStartingEquipment, recommendedBuild, validateAbilityAssignment } from './wizard.js';
import { buildWizardEquipment, deriveWizardPreview } from './wizardPreview.js';
import { recommendedSpells, spellChoiceLimits } from './spellChoices.js';
import { origins, reconcileOrigins } from './origins.js';
import { srdCampaignPath } from './srdCampaign.js';

/** Cuántos niveles por delante se enseñan en «Más adelante». */
export const FUTURE_LEVELS = 4;

/** Primera opción de cada grupo que no pida requisitos, con su primer objeto. */
export function exampleEquipmentChoice(classDetail, categoryMembers = {}) {
  const { fixed, groups } = parseStartingEquipment(classDetail);
  const groupChoice = {};
  const categoryPicks = {};
  groups.forEach((group, index) => {
    const raw = classDetail.starting_equipment_options?.[index]?.from?.options ?? [];
    const option = group.options.find((_, i) => !raw[i]?.prerequisites?.length) ?? group.options[0];
    if (!option) return;
    groupChoice[group.key] = option.key;
    for (const slot of option.categorySlots) {
      categoryPicks[slot.pathKey] = (categoryMembers[slot.categoryIndex] ?? []).slice(0, slot.choose).map((member) => member.index);
    }
  });
  return { fixed, groups, groupChoice, categoryPicks };
}

/** Datos del compendio que necesita un lado: progresión, conjuros y equipo. */
export async function loadComparisonClass({ classIndex, classDetail, level, campaignId, read }) {
  const custom = classIndex.startsWith('custom:');
  const levels = custom ? [] : await read(`/srd/classes/${encodeURIComponent(classIndex)}/niveles`)
    .then((result) => result.levels).catch(() => []);
  const levelRow = levels.find((row) => row.level === level) ?? null;
  const limits = spellChoiceLimits({ classIndex, level, abilities: {}, levelRow });
  let spellEntries = [];
  if (limits) {
    const path = srdCampaignPath('spells', campaignId);
    ({ results: spellEntries } = await read(`${path}${path.includes('?') ? '&' : '?'}class=${encodeURIComponent(classIndex)}&maxLevel=${limits.maxLevel}`));
  }

  const { groups, groupChoice } = exampleEquipmentChoice(classDetail);
  const chosen = groups.map((group) => group.options.find((option) => option.key === groupChoice[group.key])).filter(Boolean);
  const categories = [...new Set(chosen.flatMap((option) => option.categorySlots.map((slot) => slot.categoryIndex)))];
  const members = await Promise.all(categories.map((index) => read(srdCampaignPath('equipment-categories', campaignId, index))));
  const categoryMembers = Object.fromEntries(categories.map((index, i) => [index, members[i].data?.equipment ?? []]));
  const example = exampleEquipmentChoice(classDetail, categoryMembers);
  const itemIndexes = [...new Set([
    ...example.fixed.map((item) => item.index),
    ...chosen.flatMap((option) => option.fixedGrants.map((item) => item.index)),
    ...Object.values(example.categoryPicks).flat(),
  ])];
  const items = await Promise.all(itemIndexes.map((index) => read(srdCampaignPath('equipment', campaignId, index))));
  const { inventory } = buildWizardEquipment({ ...example, categoryMembers, itemsByIndex: Object.fromEntries(items.map((item) => [item.index, item])) });
  return { levels, levelRow, spellEntries, inventory };
}

/** Personaje de un lado. `filled` dice qué partes son de ejemplo. */
export function comparisonCharacter({ char, classIndex, raceIndex, classDetails, raceDetails, data }) {
  const classDetail = { ...classDetails[classIndex], index: classIndex };
  const raceDetail = raceDetails[raceIndex] ?? null;
  const example = recommendedBuild({ char, classDetail, raceDetail });
  const wizard = char.wizard_data ?? {};
  const sameClass = classIndex === char.class_index;
  const sameRace = (raceIndex || null) === (char.race_index || null);
  const filled = [];
  const own = (condition, label) => {
    if (!(sameClass && condition)) filled.push(label);
    return sameClass && condition;
  };

  const ownAbilities = own(Object.keys(validateAbilityAssignment(wizard)).length === 0, 'características');
  const ownSkills = own(origins(char).classSkills.length > 0, 'habilidades');
  // Con otra especie no se arrastra lo que concedía la suya.
  const skills = { ...char, ...(ownSkills && reconcileOrigins(char, { raceDetail, classDetail })) };
  const ownItems = own(Object.keys(wizard.equipmentGroupChoice ?? {}).length > 0 && char.inventory?.length > 0, 'equipo');
  const base = {
    ...structuredClone(char),
    class_index: classIndex,
    race_index: raceIndex || null,
    level: char.level ?? 1,
    skill_proficiencies: ownSkills ? skills.skill_proficiencies : example.skill_proficiencies,
    other_proficiencies: sameClass && char.other_proficiencies?.length ? char.other_proficiencies : example.other_proficiencies,
    inventory: ownItems ? char.inventory : data.inventory,
    wizard_data: {
      baseAbilities: ownAbilities ? wizard.baseAbilities : example.wizard_data.baseAbilities,
      raceAbilityChoice: sameRace && wizard.raceAbilityChoice?.length ? wizard.raceAbilityChoice : example.wizard_data.raceAbilityChoice,
      fightingStyles: sameClass ? wizard.fightingStyles ?? [] : [],
      appliedRaceSkillProficiencies: ownSkills ? skills.wizard_data.appliedRaceSkillProficiencies ?? [] : example.wizard_data.appliedRaceSkillProficiencies,
    },
  };
  const { abilities } = deriveWizardPreview(base, { classDetails, raceDetails });
  const limits = spellChoiceLimits({ classIndex, level: base.level, abilities, levelRow: data.levelRow });
  let spells = { known: [], prepared: [] };
  if (limits) {
    const ownSpells = own(char.spells?.known?.length > 0, 'conjuros');
    spells = ownSpells ? char.spells : recommendedSpells({ classIndex, entries: data.spellEntries, limits });
  }
  return { character: { ...base, abilities, spells }, limits, sameClass, isDraft: sameClass && sameRace, filled };
}

const spellRange = (range) => (/^touch$/i.test(range ?? '') ? 5 : Number(/^(\d+) feet/i.exec(range ?? '')?.[1]) || 0);
const best = (items, value) => items.reduce((top, item) => (!top || value(item) > value(top) ? item : top), null);
const REST = { corto: 'descanso corto', largo: 'descanso largo' };

/** Las cinco áreas de la comparación, con cifras de los espejos de la ficha. */
export function comparisonAreas({ character, limits, classDetails, raceDetails, data, resources = [] }) {
  const stats = deriveWizardPreview(character, { classDetails, raceDetails });
  const sheet = stats.character;
  const raceDetail = raceDetails[character.race_index];
  const inventory = character.inventory ?? [];
  const worn = inventory.filter((item) => item.armor && item.slot);
  const weapons = inventory.filter((item) => item.weapon).map((item, i) => ({ item, attack: stats.attacks[i] }));
  const melee = best(weapons.filter(({ item }) => item.weapon.weaponRange !== 'Ranged'), ({ attack }) => attack.bonus + (attack.equipped ? 100 : 0));
  const ranged = best(weapons.filter(({ item }) => item.weapon.weaponRange === 'Ranged' || item.weapon.throwRange),
    ({ item }) => (item.weapon.throwRange ?? item.weapon.range)?.normal ?? 0);
  const known = (character.spells?.known ?? []).map((spell) => ({ ...data.spellEntries.find((entry) => entry.index === spell.index)?.meta, ...spell }));
  const farthest = best(known.filter((spell) => spell.hasDamage && spellRange(spell.range)), (spell) => spellRange(spell.range))
    ?? best(known.filter((spell) => spellRange(spell.range)), (spell) => spellRange(spell.range));
  const attackText = ({ name, bonus, damage }) => `${name}: ${formatModifier(bonus)}, ${damage}`;
  const slots = (data.levelRow?.spellSlots ?? []).map((count, i) => count > 0 && `${count} de nivel ${i + 1}`).filter(Boolean);
  const skills = SKILLS.filter((skill) => sheet.skill_proficiencies.includes(skill.index));
  const utility = known.filter((spell) => !spell.hasDamage && !spell.heals && (!Number(spell.level) || spell.ritual));
  const casting = SPELLCASTING_ABILITY[character.class_index];
  const darkvision = raceDetail?.traits?.some((trait) => trait.index === 'darkvision')
    || raceDetail?.senses?.some((sense) => /oscuridad|darkvision/i.test(sense));

  const areas = [
    { id: 'defensa', label: 'Defensa', rows: [
      ['Puntos de golpe', stats.hp],
      ['Clase de armadura', `${stats.ac}${worn.length ? ` · ${worn.map((item) => item.name).join(' y ')}` : ' · sin armadura'}`],
      ['Salvaciones', ABILITIES.filter(({ key }) => sheet.save_proficiencies.includes(key))
        .map(({ key, short }) => `${short} ${formatModifier(saveBonus(sheet, key))}`).join(' · ')],
    ] },
    { id: 'movilidad', label: 'Movilidad', rows: [
      ['Velocidad', `${stats.speed} pies`],
      ['Iniciativa', formatModifier(abilityModifier(stats.abilities.dex))],
      ['Armadura', worn.some((item) => item.armor.stealthDisadvantage) ? 'Desventaja en Sigilo' : 'No estorba al Sigilo'],
    ] },
    { id: 'alcance', label: 'Alcance', rows: [
      ['Cuerpo a cuerpo', melee ? `${melee.item.weapon.properties?.includes('reach') ? 10 : 5} pies · ${attackText(melee.attack)}` : null],
      ['A distancia', ranged ? `${(ranged.item.weapon.throwRange ?? ranged.item.weapon.range)?.normal ?? '—'} pies · ${attackText(ranged.attack)}` : 'Sin arma a distancia'],
      ['Magia', farthest ? `${spellRange(farthest.range)} pies · ${farthest.name}` : null],
    ] },
    { id: 'recursos', label: 'Recursos', rows: [
      ...resources.map((entry) => [entry.label, `${entry.unlimited ? 'Sin límite' : entry.max} · ${REST[entry.rest] ?? entry.rest}`]),
      ['Espacios de conjuro', slots.join(' · ') || null],
      ['Trucos', limits?.cantrips || null],
      [limits?.mode === 'libro' ? 'Conjuros en el libro' : limits?.mode === 'preparados' ? 'Conjuros preparados' : 'Conjuros conocidos', limits?.spells || null],
      ['CD y ataque de conjuro', limits && casting ? `${spellSaveDC(sheet)} · ${formatModifier(spellAttackBonus(sheet))}` : null],
    ] },
    { id: 'utilidad', label: 'Fuera de combate', rows: [
      ['Habilidades', skills.map((skill) => `${skill.name} ${formatModifier(stats.skills[skill.index])}`).join(' · ') || null],
      ['Herramientas', character.other_proficiencies?.join(' · ') || null],
      ['Sentidos', darkvision ? 'Visión en la oscuridad' : null],
      ['Magia útil', utility.map((spell) => spell.name).join(' · ') || null],
    ] },
  ];
  return {
    stats,
    areas: areas.map((area) => ({ ...area, rows: area.rows.filter(([, value]) => value !== null && value !== undefined && value !== '') })),
  };
}

// El SRD lista cada estilo o invocación como un rasgo más: con el rasgo que
// los agrupa basta.
function mainFeatures(features = []) {
  const prefix = (feature) => feature.name.split(': ')[0];
  return features.filter((feature) => {
    if (!feature.name.includes(': ')) return true;
    return features.filter((other) => other !== feature && prefix(other) === prefix(feature)).length === 0;
  });
}

/** Lo que ya tienes frente a lo que llega en los próximos niveles. */
export function comparisonProgress({ levels = [], level = 1, classDetail }) {
  const now = levels.length
    ? levels.filter((row) => row.level <= level).flatMap((row) => mainFeatures(row.features))
    : (classDetail?.custom_features ?? []).map((feature, i) => ({ index: `propia-${i}`, name: feature.name, translated: true }));
  const later = levels.filter((row) => row.level > level && row.level <= level + FUTURE_LEVELS).map((row) => {
    const previous = levels.find((entry) => entry.level === row.level - 1);
    const improves = (row.abilityScoreBonuses ?? 0) > (previous?.abilityScoreBonuses ?? 0);
    const items = mainFeatures(row.features).filter((feature) => !(improves && /^Ability Score Improvement/.test(feature.name)));
    if (improves) items.push({ index: 'mejora', name: 'Mejora de característica', translated: true });
    const top = (slots) => (slots ?? []).findLastIndex((count) => count > 0) + 1;
    if (top(row.spellSlots) > top(previous?.spellSlots)) {
      items.push({ index: 'magia', name: `Conjuros de nivel ${top(row.spellSlots)}`, translated: true });
    } else if (JSON.stringify(row.spellSlots) !== JSON.stringify(previous?.spellSlots)) {
      items.push({ index: 'espacios', name: 'Más espacios de conjuro', translated: true });
    }
    return { level: row.level, items };
  }).filter((row) => row.items.length);
  return { now, later };
}
