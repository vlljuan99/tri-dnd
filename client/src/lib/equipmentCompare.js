// Comparación de un objeto con lo que ahora ocupa su sitio. Solo pinta: el
// servidor decide si cabe y qué cuesta.
import { DAMAGE_TYPE_NAMES, formatModifier, weaponAttackBonus, weaponDamageModifier } from './dnd.js';
import { availableSlotsFor, computeArmorClass, equipItem } from './equipment.js';
import { isProficientWithArmor, isProficientWithWeapon } from './proficiency.js';

const PROPERTY_NAMES = {
  ammunition: 'munición', finesse: 'sutil', heavy: 'pesada', light: 'ligera', loading: 'recarga', monk: 'monje',
  reach: 'alcance', special: 'especial', thrown: 'arrojadiza', 'two-handed': 'a dos manos', versatile: 'versátil',
};

const average = (dice) => {
  const [, count, die] = /^(\d+)d(\d+)/.exec(dice ?? '') ?? [];
  return count ? (Number(count) * (Number(die) + 1)) / 2 : Number(dice) || 0;
};

const trend = (from, to) => (to > from ? 'mejor' : to < from ? 'peor' : null);

function weaponFacts(char, item) {
  if (!item?.weapon) return null;
  const { weapon } = item;
  const modifier = weaponDamageModifier(char, weapon);
  const reach = weapon.range?.normal
    ? [weapon.range.normal, weapon.range.long].filter(Boolean).join('/')
    : null;
  return {
    attack: weaponAttackBonus(char, item),
    average: average(weapon.damageDice) + modifier,
    damage: `${weapon.damageDice}${modifier ? formatModifier(modifier) : ''} ${DAMAGE_TYPE_NAMES[weapon.damageType] ?? ''}`.trim(),
    range: reach ? `${reach} pies` : null,
    properties: (weapon.properties ?? []).map((key) => PROPERTY_NAMES[key] ?? key).join(', '),
    proficient: char.kind === 'boss' || isProficientWithWeapon(char.weapon_proficiencies, item.srdIndex, weapon.weaponCategory),
  };
}

const yesNo = (value) => (value ? 'Sí' : 'No');

/** Sitio que se propone al abrir: el primero libre o, si no hay, el primero. */
export function suggestedSlot(inventory, item) {
  const slots = availableSlotsFor(item);
  return slots.find((slot) => !inventory.some((other) => other.slot === slot)) ?? slots[0] ?? null;
}

/**
 * Filas «ahora / después» de poner `item` en `slot`. `current` es lo que ocupa
 * hoy ese sitio. La CA se compara entera, porque un arma a dos manos también
 * la cambia al soltar el escudo.
 */
export function compareEquip(char, item, slot) {
  const inventory = char.inventory ?? [];
  const current = inventory.find((other) => other.slot === slot && other.id !== item.id) ?? null;
  const rows = [];
  const add = (label, from, to, better = null) => rows.push({ label, from: from ?? '—', to: to ?? '—', better });
  if (item.weapon) {
    const before = weaponFacts(char, current);
    const after = weaponFacts(char, item);
    add('Ataque', before && formatModifier(before.attack), formatModifier(after.attack), before && trend(before.attack, after.attack));
    add('Daño', before?.damage, after.damage, before && trend(before.average, after.average));
    if (before?.range || after.range) add('Distancia', before?.range, after.range);
    if (before?.properties || after.properties) add('Propiedades', before?.properties || null, after.properties || null);
    add('Competencia', before && yesNo(before.proficient), yesNo(after.proficient), before && trend(Number(before.proficient), Number(after.proficient)));
  } else if (item.armor) {
    const proficient = (armor) => char.kind === 'boss' || isProficientWithArmor(char.armor_proficiencies, armor);
    add('Competencia', current && yesNo(proficient(current.armor)), yesNo(proficient(item.armor)));
    if (item.armor.stealthDisadvantage || current?.armor?.stealthDisadvantage) {
      add('Desventaja en Sigilo', yesNo(current?.armor?.stealthDisadvantage), yesNo(item.armor.stealthDisadvantage));
    }
  }
  const acBefore = computeArmorClass(char);
  const acAfter = computeArmorClass({ ...char, inventory: equipItem(inventory, item.id, slot) });
  if (item.armor || acBefore !== acAfter) rows.unshift({ label: 'Tu CA', from: String(acBefore), to: String(acAfter), better: trend(acBefore, acAfter) });
  return { current, rows };
}

/** Nombres de los objetos de una combinación que ya no están en el inventario. */
export function lostItems(favorite, inventory = []) {
  return favorite.items.filter(({ id }) => !inventory.some((item) => item.id === id)).map(({ name }) => name);
}

/** ¿Lleva puesto exactamente lo de esa combinación? */
export function isWearing(favorite, inventory = []) {
  const worn = inventory.filter((item) => item.slot);
  return worn.length === favorite.items.length
    && favorite.items.every(({ id, slot }) => worn.some((item) => item.id === id && item.slot === slot));
}
