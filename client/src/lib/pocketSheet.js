// Ficha de bolsillo: resuelve los favoritos contra la ficha de ahora mismo. Un
// favorito es una referencia, así que puede apuntar a algo que ya no está.
import { SKILLS } from './dnd.js';

export const POCKET_SECTIONS = [
  { id: 'favoritos', label: 'Favoritos', icon: 'melee' },
  { id: 'salvaciones', label: 'Salvaciones', icon: 'esquivar' },
  { id: 'recursos', label: 'Recursos', icon: 'ki' },
];

export const isHeld = (item) => item.slot === 'mano-principal' || item.slot === 'mano-secundaria';

/** Todo lo que se puede marcar como favorito, por grupos. */
export function pocketOptions(char) {
  return [
    { type: 'arma', label: 'Armas', entries: char.inventory.filter((item) => item.weapon).map(({ id, name }) => ({ id, name })) },
    { type: 'conjuro', label: 'Conjuros', entries: (char.spells.known ?? []).map(({ index, name }) => ({ id: index, name })) },
    { type: 'habilidad', label: 'Habilidades', entries: SKILLS.map(({ index, name }) => ({ id: index, name })) },
  ].filter((group) => group.entries.length);
}

const FIND = {
  arma: (char, id) => char.inventory.find((item) => item.id === id && item.weapon),
  conjuro: (char, id) => (char.spells.known ?? []).find((spell) => spell.index === id),
  habilidad: (char, id) => SKILLS.find((skill) => skill.index === id),
};

/** Favoritos con su dato real en `source` (null si se ha perdido). Sin elegir ninguno, las armas empuñadas. */
export function pocketActions(char, chosen = []) {
  const refs = chosen.length
    ? chosen
    : char.inventory.filter((item) => item.weapon && isHeld(item)).map(({ id, name }) => ({ type: 'arma', id, name }));
  return refs.map((ref) => ({ ...ref, source: FIND[ref.type]?.(char, ref.id) ?? null }));
}

/** PG tras un golpe o una cura. El daño se lleva antes los temporales; curar no los devuelve. */
export function changeHitPoints({ hp_current: current, hp_temp: temp, hp_max: max }, amount) {
  if (amount >= 0) return { hp_current: Math.max(current, Math.min(max, current + amount)) };
  const absorbed = Math.min(temp, -amount);
  const next = { hp_current: Math.max(0, current + amount + absorbed) };
  return absorbed ? { ...next, hp_temp: temp - absorbed } : next;
}
