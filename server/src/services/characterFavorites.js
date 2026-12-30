// Favoritos de una ficha: combinaciones de equipo (#80) y acciones de la ficha
// de bolsillo (#78). Se guardan referencias; el nombre solo sirve para decir
// qué falta cuando el objeto ya no está.
import { db } from '../db.js';
import { equipItem, equipmentChange, computeArmorClass, validateInventory } from '../rules/equipment.js';
import { trySpendEquip } from './turnEconomy.js';

const MAX_LOADOUTS = 8;
const MAX_ACTIONS = 12;
const ACTION_TYPES = new Set(['arma', 'habilidad', 'conjuro']);

export function favoritesFor(characterId) {
  const row = db.prepare('SELECT equipment, actions FROM character_favorites WHERE character_id = ?').get(characterId);
  return { equipment: JSON.parse(row?.equipment ?? '[]'), actions: JSON.parse(row?.actions ?? '[]') };
}

function store(characterId, column, value) {
  db.prepare(`INSERT INTO character_favorites (character_id, ${column}) VALUES (?, ?)
    ON CONFLICT(character_id) DO UPDATE SET ${column} = excluded.${column}`).run(characterId, JSON.stringify(value));
}

/** Guarda lo que la ficha lleva puesto ahora. Con el mismo nombre, lo sustituye. */
export function saveLoadout(row, name) {
  const clean = typeof name === 'string' ? name.trim().slice(0, 40) : '';
  if (!clean) return { error: 'Ponle un nombre a la combinación' };
  const items = JSON.parse(row.inventory).filter((item) => item.slot);
  if (!items.length) return { error: 'No llevas nada equipado que guardar' };
  const { equipment } = favoritesFor(row.id);
  const same = equipment.find((entry) => entry.name.toLowerCase() === clean.toLowerCase());
  if (!same && equipment.length >= MAX_LOADOUTS) return { error: `Puedes guardar hasta ${MAX_LOADOUTS} combinaciones` };
  const entry = {
    id: same?.id ?? globalThis.crypto.randomUUID(),
    name: clean,
    items: items.map(({ id, name: label, slot }) => ({ id, name: label, slot })),
  };
  store(row.id, 'equipment', same ? equipment.map((e) => (e === same ? entry : e)) : [...equipment, entry]);
  return { ok: true };
}

export function removeLoadout(characterId, favoriteId) {
  const { equipment } = favoritesFor(characterId);
  store(characterId, 'equipment', equipment.filter((entry) => entry.id !== favoriteId));
}

export function saveActions(characterId, actions) {
  const valid = Array.isArray(actions) && actions.length <= MAX_ACTIONS && actions.every((entry) =>
    ACTION_TYPES.has(entry?.type) &&
    typeof entry.id === 'string' && entry.id && entry.id.length <= 120 &&
    typeof entry.name === 'string' && entry.name.length <= 120);
  if (!valid) return { error: `Elige hasta ${MAX_ACTIONS} favoritos de tu ficha` };
  const unique = new Map(actions.map(({ type, id, name }) => [`${type}:${id}`, { type, id, name }]));
  store(characterId, 'actions', [...unique.values()]);
  return { ok: true };
}

function targetInventory(row, inventory, { itemId, slot = null, favoriteId }) {
  if (favoriteId === undefined) {
    if (!inventory.some((item) => item.id === itemId)) return { error: 'Ese objeto ya no está en tu inventario.' };
    const next = equipItem(inventory, itemId, slot);
    return next ? { next } : { error: 'Ese objeto no se puede llevar ahí.' };
  }
  const favorite = favoritesFor(row.id).equipment.find((entry) => entry.id === favoriteId);
  if (!favorite) return { error: 'Esa combinación ya no existe.' };
  const lost = favorite.items.filter(({ id }) => !inventory.some((item) => item.id === id));
  if (lost.length) return { error: `Ya no tienes: ${lost.map((item) => item.name).join(', ')}. Tu equipo no cambia.` };
  const slots = new Map(favorite.items.map((item) => [item.id, item.slot]));
  return { next: inventory.map((item) => ({ ...item, slot: slots.get(item.id) ?? null })) };
}

/**
 * Equipa un objeto o una combinación entera. Todo o nada: valida las manos,
 * cobra el turno y guarda en la misma transacción. Con `preview` solo cuenta
 * qué se sacaría, qué se guardaría y cuánto cuesta.
 */
export const changeEquipment = db.transaction((characterId, request) => {
  const row = db.prepare('SELECT * FROM characters WHERE id = ?').get(characterId);
  const inventory = JSON.parse(row.inventory);
  const target = targetInventory(row, inventory, request);
  if (target.error) return target;
  const change = equipmentChange(inventory, target.next);
  const { equipped, stowed } = change;
  if (!validateInventory(target.next)) return { error: 'Tus manos no dan para esa combinación.', equipped, stowed };
  const preview = Boolean(request.preview);
  const spent = trySpendEquip(row.kind === 'pj' ? row.campaign_id : null, row.id, change, { dryRun: preview });
  if (!spent.ok) return { error: spent.error, equipped, stowed };
  if (!preview && (equipped.length || stowed.length)) {
    const ac = row.kind === 'boss' ? row.ac : computeArmorClass({
      abilities: JSON.parse(row.abilities), inventory: target.next, ac_override: row.ac_override,
    });
    db.prepare("UPDATE characters SET inventory = ?, ac = ?, updated_at = datetime('now') WHERE id = ?")
      .run(JSON.stringify(target.next), ac, row.id);
  }
  return { ok: true, cost: spent.cost, equipped, stowed };
});
