// Explica qué supone subir o bajar una característica, con las cifras que ya
// deriva la vista previa y el origen de cada una.
import {
  ABILITIES, SKILLS, abilityModifier, formatModifier, proficiencyBonus, weaponAbility,
} from './dnd.js';
import { isProficientWithWeapon } from './proficiency.js';
import { previewCharacter } from './wizardPreview.js';
import { armorClassOrigin } from './wizardLoadout.js';

/** El borrador con otro valor base en una característica. */
export function withBaseAbility(char, key, value) {
  const data = char.wizard_data ?? {};
  const field = data.baseAbilities ? 'baseAbilities' : 'poolAssignment';
  return previewCharacter(char, { wizard_data: { [field]: { ...data[field], [key]: value } } });
}

/** Frase breve del cambio; null si el valor es el mismo. */
export function modifierChange(from, to) {
  if (from === to) return null;
  const before = abilityModifier(from);
  const after = abilityModifier(to);
  return before === after
    ? `${from} → ${to}: el modificador sigue en ${formatModifier(after)} y tus tiradas no cambian.`
    : `${from} → ${to}: el modificador pasa de ${formatModifier(before)} a ${formatModifier(after)}.`;
}

/** Siguiente valor que mejora el modificador. */
export function nextModifier(score) {
  const next = 12 + 2 * abilityModifier(score);
  return next > 30 ? null : `Pasa a ${formatModifier(abilityModifier(next))} con ${next}.`;
}

/** Cifras que dependen de `key`: antes, después y de dónde sale cada una. */
export function abilityImpact(key, before, after, classDetail) {
  const { short } = ABILITIES.find((ability) => ability.key === key);
  const { character } = after;
  const mod = abilityModifier(after.abilities[key]);
  const base = `${short} ${formatModifier(mod)}`;
  const proficiency = proficiencyBonus(character.level);
  const withProficiency = (proficient) => (proficient ? `${base} · competencia ${formatModifier(proficiency)}` : base);
  const figures = [];
  const add = (label, from, to, origin) => figures.push({ label, from, to, origin, changed: from !== to });

  if (key === 'con' && classDetail?.hit_die) {
    add('Puntos de golpe', String(before.hp), String(after.hp), `Dado de golpe d${classDetail.hit_die} · ${base}${character.level > 1 ? ' por nivel' : ''}`);
  }
  if (key === 'dex') {
    add('Clase de armadura', String(before.ac), String(after.ac), armorClassOrigin(character));
    add('Iniciativa', formatModifier(abilityModifier(before.abilities.dex)), formatModifier(mod), base);
  }
  add('Salvación', formatModifier(before.saves[key]), formatModifier(after.saves[key]), withProficiency(character.save_proficiencies.includes(key)));
  for (const skill of SKILLS.filter((entry) => entry.ability === key)) {
    add(skill.name, formatModifier(before.skills[skill.index]), formatModifier(after.skills[skill.index]),
      withProficiency(character.skill_proficiencies.includes(skill.index)));
  }

  const weapons = (character.inventory ?? []).filter((item) => item.weapon);
  const seen = new Set();
  after.attacks.forEach((attack, i) => {
    const item = weapons[i];
    if (weaponAbility(character, item.weapon) !== key || seen.has(attack.name)) return;
    seen.add(attack.name);
    const figure = (entry) => `${formatModifier(entry.bonus)} · ${entry.damage}`;
    add(`Ataque: ${attack.name}`, figure(before.attacks.find((entry) => entry.key === attack.key) ?? attack), figure(attack),
      withProficiency(isProficientWithWeapon(character.weapon_proficiencies, item.srdIndex, item.weapon.weaponCategory)));
  });

  const magic = classDetail?.spellcasting;
  if (magic?.spellcasting_ability?.index === key && (magic.level ?? 1) <= character.level) {
    const previous = abilityModifier(before.abilities[key]) + proficiency;
    add('Ataque de conjuro', formatModifier(previous), formatModifier(mod + proficiency), withProficiency(true));
    add('CD de tus conjuros', String(8 + previous), String(8 + mod + proficiency), `Base 8 · ${withProficiency(true)}`);
  }
  return figures;
}
