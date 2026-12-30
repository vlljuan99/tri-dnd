// Lectura del equipo del creador: qué va en las manos, qué se guarda y qué
// cambia entre dos opciones. Solo pinta; el servidor valida el inventario y la CA.
import { DAMAGE_TYPE_NAMES, abilityModifier, formatModifier, weaponAttackBonus, weaponDamageModifier } from './dnd.js';
import { isTwoHanded, isVersatile } from './equipment.js';

export const itemQuantity = (name, qty) => (qty > 1 ? `${name} ×${qty}` : name);

/** De dónde sale la CA, con el tope de Destreza de la armadura puesta. */
export function armorClassOrigin(character) {
  if (Number.isInteger(character.ac_override)) return 'Valor fijado a mano';
  const inventory = character.inventory ?? [];
  const armor = inventory.find((item) => item.slot === 'armadura' && item.armor);
  const shield = inventory.find((item) => item.slot === 'escudo' && item.armor);
  const dex = abilityModifier(character.abilities.dex);
  const parts = [armor ? `${armor.name} ${armor.armor.base}` : 'Base 10'];
  if (armor && !armor.armor.dexBonus) parts[0] += ', sin DES';
  else {
    const max = armor?.armor.maxBonus;
    const capped = Number.isFinite(max) && dex > max;
    parts.push(`DES ${formatModifier(capped ? max : dex)}${capped ? ' (máximo de la armadura)' : ''}`);
  }
  if (shield) parts.push(`${shield.name} ${formatModifier(shield.armor.base)}`);
  return parts.join(' · ');
}

function attackText(character, item, { dice = item.weapon.damageDice, bonusAction = false } = {}) {
  // Con dos armas, el ataque adicional solo suma el modificador si es negativo.
  const modifier = weaponDamageModifier(character, item.weapon);
  const damage = bonusAction && modifier > 0 ? dice : `${dice}${formatModifier(modifier)}`;
  const type = DAMAGE_TYPE_NAMES[item.weapon.damageType] ?? '';
  return `${item.name} ${formatModifier(weaponAttackBonus(character, item))} · ${damage} ${type}`.trim();
}

const lightMelee = ({ weapon }) => weapon.weaponRange !== 'Ranged' && Boolean(weapon.properties?.includes('light'));

/** Resumen de un personaje ya derivado por deriveWizardPreview. */
export function describeLoadout({ character, ac }) {
  const inventory = character.inventory ?? [];
  const at = (slot) => inventory.find((item) => item.slot === slot) ?? null;
  const main = at('mano-principal');
  const offWeapon = at('mano-secundaria');
  const off = at('escudo') ?? offWeapon;
  const bothHands = Boolean(main && isTwoHanded(main.weapon));

  let hands = 'Las dos libres';
  if (bothHands) hands = `${main.name} (a dos manos)`;
  else if (main && off) hands = `${main.name} y ${off.name}`;
  else if (main || off) hands = `${(main ?? off).name} y una mano libre`;

  const actions = [];
  if (main) actions.push({ label: 'Acción', text: attackText(character, main) });
  if (main && !off && main.weapon.versatileDice) {
    actions.push({ label: 'Acción, a dos manos', text: attackText(character, main, { dice: main.weapon.versatileDice }) });
  }
  if (offWeapon) {
    actions.push(main && lightMelee(main) && lightMelee(offWeapon)
      ? { label: 'Acción adicional', text: attackText(character, offWeapon, { bonusAction: true }) }
      : { label: 'Acción, otra mano', text: attackText(character, offWeapon) });
  }
  if (!actions.length) actions.push({ label: 'Acción', text: 'Sin arma empuñada' });

  return {
    ac,
    acOrigin: armorClassOrigin(character),
    hands,
    mainHand: main?.name ?? 'Libre',
    offHand: bothHands ? `Ocupada por ${main.name}` : off?.name ?? 'Libre',
    armor: at('armadura')?.name ?? 'Sin armadura',
    actions,
    backpack: inventory.filter((item) => !item.slot).map((item) => ({ id: item.id, name: item.name, qty: item.qty ?? 1 })),
  };
}

function countByName(items) {
  const counts = new Map();
  for (const { name, qty } of items) counts.set(name, (counts.get(name) ?? 0) + qty);
  return counts;
}

/** Diferencias legibles entre dos equipos; vacío si se juega igual. */
export function compareLoadouts(before, after) {
  const changes = [];
  if (before.ac !== after.ac) changes.push({ id: 'defensa', label: 'Defensa', text: `CA ${before.ac} → ${after.ac}` });
  if (before.hands !== after.hands) changes.push({ id: 'manos', label: 'Manos', text: after.hands });
  for (const action of after.actions) {
    if (!before.actions.some((entry) => entry.label === action.label && entry.text === action.text)) {
      changes.push({ id: action.label, ...action });
    }
  }
  if (before.actions.some((entry) => entry.label === 'Acción adicional') && !after.actions.some((entry) => entry.label === 'Acción adicional')) {
    changes.push({ id: 'sin-adicional', label: 'Acción adicional', text: 'Pierdes el segundo ataque' });
  }
  const stored = countByName(before.backpack);
  const added = [...countByName(after.backpack)]
    .map(([name, qty]) => [name, qty - (stored.get(name) ?? 0)])
    .filter(([, qty]) => qty > 0);
  if (added.length) changes.push({ id: 'mochila', label: 'A la mochila', text: added.map(([name, qty]) => itemQuantity(name, qty)).join(', ') });
  return changes;
}

/** Rasgos de una entrada del compendio que deciden manos y defensa. */
export function equipmentTraits(entry) {
  const { damage, properties = [], armorClass, armorCategory } = entry?.meta ?? {};
  if (damage) {
    const weapon = { properties };
    const grip = isTwoHanded(weapon) ? 'a dos manos' : isVersatile(weapon) ? 'una o dos manos' : 'una mano';
    return `Daño ${damage.dice} · ${grip}`;
  }
  if (armorCategory === 'Shield') return `CA ${formatModifier(armorClass?.base ?? 2)} · una mano`;
  return armorClass ? `CA ${armorClass.base}` : null;
}
