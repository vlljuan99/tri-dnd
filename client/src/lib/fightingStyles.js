// Estilos de combate: espejo de server/src/rules/fightingStyles.js. Las
// opciones llegan ya resueltas en `fighting_styles_resolved` de la clase.

const DEFENSE = {
  fighter: { index: 'fighter-fighting-style-defense', level: 1 },
  paladin: { index: 'fighting-style-defense', level: 2 },
  ranger: { index: 'ranger-fighting-style-defense', level: 2 },
};

const chosen = (character) => (Array.isArray(character?.wizard_data?.fightingStyles) ? character.wizard_data.fightingStyles : []);

/** +1 a la CA del estilo Defensa. Un escudo solo no cuenta como llevar armadura. */
export function defenseStyleBonus(character) {
  const style = DEFENSE[character?.class_index];
  if (!style || (character.level ?? 1) < style.level || !chosen(character).includes(style.index)) return 0;
  return (character.inventory ?? []).some((item) => item.slot === 'armadura' && item.armor) ? 1 : 0;
}

/** Huecos de estilo de esa ficha, con lo elegido en cada uno (o null). */
export function fightingStyleSlots(character, classDetail) {
  const slots = (classDetail?.fighting_styles_resolved ?? [])
    .filter(({ level, subclass }) => level <= (character.level ?? 1) && (!subclass || subclass === character.subclass?.index));
  // Uno de otra clase ya no cuenta: deja su hueco libre.
  const valid = chosen(character).filter((index) => slots.some(({ options }) => options.some((option) => option.index === index)));
  return slots.map((slot, position) => ({
    ...slot,
    chosen: slot.options.find(({ index }) => index === valid[position]) ?? null,
    options: slot.options.filter(({ index }) => index === valid[position] || !valid.includes(index)),
  }));
}

/** Lista de estilos al elegir `index` en el hueco `position`. */
export function withStyle(slots, position, index) {
  return slots.map((slot, i) => (i === position ? index : slot.chosen?.index)).filter(Boolean);
}
