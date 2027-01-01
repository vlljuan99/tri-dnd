// Reglas de equipo (Fase A de la rebanada vertical): forma válida del
// inventario, slots exclusivos de equipamiento y CA derivada de la armadura
// equipada. Autoridad del servidor — el espejo del cliente vive en
// client/src/lib/equipment.js y debe dar los mismos resultados.
import { abilityModifier } from './abilities.js';
import { defenseStyleBonus } from './fightingStyles.js';

const SLOTS = new Set(['mano-principal', 'mano-secundaria', 'armadura', 'escudo']);
const ARMOR_CATEGORIES = new Set(['Light', 'Medium', 'Heavy', 'Shield']);

function isTwoHanded(weapon) {
  return Boolean(weapon?.properties?.includes('two-handed'));
}

/** Slots válidos para un objeto. Espejo de client/src/lib/equipment.js. */
function availableSlotsFor(item) {
  if (item.armor?.category === 'Shield') return ['escudo'];
  if (item.armor) return ['armadura'];
  if (item.weapon) return isTwoHanded(item.weapon) ? ['mano-principal'] : ['mano-principal', 'mano-secundaria'];
  return [];
}

/**
 * Inventario con el objeto en `slot` (null = mochila). Lo que estorbe en esa
 * mano o en la contraria vuelve a la mochila. Devuelve null si no cabe ahí.
 */
export function equipItem(inventory, itemId, slot) {
  const item = inventory.find((i) => i.id === itemId);
  if (!item || (slot != null && !availableSlotsFor(item).includes(slot))) return null;
  const freed = new Set(slot ? [slot] : []);
  if (slot === 'mano-principal' && isTwoHanded(item.weapon)) freed.add('mano-secundaria').add('escudo');
  if (slot === 'mano-secundaria') freed.add('escudo');
  if (slot === 'escudo') freed.add('mano-secundaria');
  const offHand = slot === 'mano-secundaria' || slot === 'escudo';
  return inventory.map((i) => {
    if (i.id === itemId) return { ...i, slot };
    const blocksOffHand = offHand && i.slot === 'mano-principal' && isTwoHanded(i.weapon);
    return freed.has(i.slot) || blocksOffHand ? { ...i, slot: null } : i;
  });
}

/**
 * Qué cambia de sitio entre dos inventarios, contado como lo cobra el turno.
 * Un arma que desaparece se ha soltado, y soltar es gratis.
 */
export function equipmentChange(before, after) {
  const change = { armor: false, shields: 0, weapons: 0, equipped: [], stowed: [] };
  const previous = new Map(before.map((item) => [item.id, item]));
  const next = new Map(after.map((item) => [item.id, item]));
  for (const id of new Set([...previous.keys(), ...next.keys()])) {
    const from = previous.get(id)?.slot ?? null;
    const to = next.get(id)?.slot ?? null;
    if (from === to) continue;
    const slots = [from, to];
    if (slots.includes('armadura')) change.armor = true;
    else if (slots.includes('escudo')) change.shields += 1;
    else if (next.has(id)) change.weapons += 1;
    const { name } = next.get(id) ?? previous.get(id);
    if (to) change.equipped.push({ name, slot: to });
    else change.stowed.push({ name });
  }
  return change;
}

function validWeapon(weapon) {
  if (weapon == null) return true;
  return (
    typeof weapon === 'object' &&
    typeof weapon.damageDice === 'string' &&
    weapon.damageDice.length <= 20 &&
    (weapon.damageType == null || typeof weapon.damageType === 'string') &&
    (weapon.versatileDice == null || typeof weapon.versatileDice === 'string') &&
    Array.isArray(weapon.properties) &&
    weapon.properties.every((p) => typeof p === 'string')
  );
}

function validArmor(armor) {
  if (armor == null) return true;
  return (
    typeof armor === 'object' &&
    (armor.category == null || ARMOR_CATEGORIES.has(armor.category)) &&
    Number.isFinite(armor.base) &&
    typeof armor.dexBonus === 'boolean' &&
    (armor.maxBonus == null || Number.isFinite(armor.maxBonus))
  );
}

/**
 * Valida la forma de un inventario completo y sus restricciones de slot:
 * un único ocupante por slot, el escudo ocupa la mano secundaria (no convive
 * con un arma en ella), un arma a dos manos excluye la mano contraria
 * (incluido el escudo), y solo armas/armaduras del tipo correcto entran en
 * los slots de combate.
 */
export function validateInventory(inventory) {
  if (!Array.isArray(inventory) || JSON.stringify(inventory).length > 50_000) return false;
  const occupied = new Set();
  for (const item of inventory) {
    if (!item || typeof item !== 'object') return false;
    if (typeof item.id !== 'string' || typeof item.name !== 'string' || item.name.length > 120) return false;
    if (!Number.isInteger(item.qty) || item.qty < 1 || item.qty > 999) return false;
    if (item.slot != null && !SLOTS.has(item.slot)) return false;
    if (!validWeapon(item.weapon)) return false;
    if (!validArmor(item.armor)) return false;
    if (item.slot === 'armadura' && (!item.armor || item.armor.category === 'Shield')) return false;
    if (item.slot === 'escudo' && item.armor?.category !== 'Shield') return false;
    if ((item.slot === 'mano-principal' || item.slot === 'mano-secundaria') && !item.weapon) return false;
    if (item.slot === 'mano-secundaria' && isTwoHanded(item.weapon)) return false;
    if (item.slot) {
      if (occupied.has(item.slot)) return false;
      occupied.add(item.slot);
    }
  }
  // El escudo se empuña: ocupa la mano secundaria y no deja sitio a un arma
  // en ella (regla del manual, ver docs/VERTICAL-SLICE.md, Fase A).
  if (occupied.has('escudo') && occupied.has('mano-secundaria')) return false;
  const mainHand = inventory.find((item) => item.slot === 'mano-principal');
  const offHandOccupied = inventory.some((item) => item.slot === 'mano-secundaria' || item.slot === 'escudo');
  if (mainHand && isTwoHanded(mainHand.weapon) && offHandOccupied) return false;
  return true;
}

/**
 * Objeto de inventario a partir de una entrada del compendio (misma forma de
 * `meta` que sirve la ruta del SRD). Nace en la mochila: quién lo empuña se
 * decide después desde la ficha. Espejo de
 * client/src/lib/equipment.js#inventoryItemFromEntry, que hace lo mismo cuando
 * el objeto entra por el asistente o por el buscador de la ficha.
 */
export function inventoryItemFromEntry(entry, qty = 1) {
  const meta = entry?.meta ?? {};
  const isWeapon = Boolean(meta.damage);
  const isArmor = Boolean(meta.armorClass);
  return {
    id: globalThis.crypto?.randomUUID?.() ?? `item-${Date.now()}-${Math.random()}`,
    srdIndex: entry?.index ?? null,
    name: entry?.name ?? 'Objeto',
    qty,
    slot: null,
    weapon: isWeapon
      ? {
          damageDice: meta.damage.dice,
          damageType: meta.damage.type,
          versatileDice: meta.twoHandedDamage?.dice ?? null,
          properties: meta.properties ?? [],
          weaponCategory: meta.weaponCategory ?? null,
          weaponRange: meta.weaponRange,
          range: meta.range ?? null,
          throwRange: meta.throwRange ?? null,
          magical: false,
          silvered: false,
          adamantine: false,
        }
      : null,
    armor: isArmor
      ? {
          category: meta.armorCategory ?? null,
          base: meta.armorClass?.base ?? 10,
          dexBonus: meta.armorClass?.dex_bonus !== false,
          maxBonus: Number.isFinite(meta.armorClass?.max_bonus) ? meta.armorClass.max_bonus : null,
          strMinimum: meta.strMinimum ?? 0,
          stealthDisadvantage: Boolean(meta.stealthDisadvantage),
        }
      : null,
  };
}

/**
 * CA derivada: armadura equipada (+ tope de DES según su categoría) y escudo
 * equipado, y +1 del estilo de combate Defensa. `ac_override` (no NULL) fuerza un valor manual para lo que las
 * reglas todavía no cubren y tiene siempre la última palabra.
 */
export function computeArmorClass(character) {
  if (Number.isInteger(character.ac_override)) {
    return Math.max(0, Math.min(40, character.ac_override));
  }
  const dexMod = abilityModifier(character.abilities?.dex ?? 10);
  const inventory = character.inventory ?? [];
  const armorItem = inventory.find((item) => item.slot === 'armadura' && item.armor);
  const shieldItem = inventory.find((item) => item.slot === 'escudo' && item.armor);

  let base = 10;
  let dexBonus = dexMod;
  if (armorItem) {
    base = Number.isFinite(armorItem.armor.base) ? armorItem.armor.base : 10;
    dexBonus = armorItem.armor.dexBonus
      ? Number.isFinite(armorItem.armor.maxBonus)
        ? Math.min(dexMod, armorItem.armor.maxBonus)
        : dexMod
      : 0;
  }
  const shieldBonus = shieldItem && Number.isFinite(shieldItem.armor.base) ? shieldItem.armor.base : 0;
  return Math.max(0, Math.min(40, base + dexBonus + shieldBonus + defenseStyleBonus(character)));
}
