// Estilos de combate del SRD 5.1. Módulo puro; su espejo para pintar es
// client/src/lib/fightingStyles.js. Solo Defensa cambia un número que la app
// calcula: los demás estilos los aplica la mesa y la interfaz lo dice.

export const STYLE_KINDS = {
  archery: { name: 'Tiro con arco', effect: '+2 a tus tiradas de ataque con armas a distancia.' },
  defense: { name: 'Defensa', effect: '+1 a la CA mientras lleves armadura.' },
  dueling: { name: 'Duelo', effect: '+2 al daño con un arma cuerpo a cuerpo en una mano si no empuñas ninguna otra.' },
  'great-weapon-fighting': { name: 'Combate con armas a dos manos', effect: 'Con un arma cuerpo a cuerpo a dos manos o versátil empuñada con las dos, repite los 1 y los 2 del daño y quédate con el nuevo resultado.' },
  protection: { name: 'Protección', effect: 'Con un escudo, usa tu reacción para dar desventaja a un ataque contra alguien a 5 pies de ti.' },
  'two-weapon-fighting': { name: 'Combate con dos armas', effect: 'Suma tu modificador de característica al daño del segundo ataque.' },
};

const AUTOMATIC = new Set(['defense']);

/** Tipo de estilo según el índice del SRD, o null si no es uno. */
export function styleKind(index) {
  const kind = /(?:^|-)fighting-style-(.+)$/.exec(String(index ?? ''))?.[1];
  return kind && Object.hasOwn(STYLE_KINDS, kind) ? kind : null;
}

export const styleIsAutomatic = (index) => AUTOMATIC.has(styleKind(index));

/** Estilos guardados en una ficha, venga de SQLite o ya convertida. */
export function chosenStyles(character) {
  let data = character?.wizard_data;
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch { data = null; }
  }
  return Array.isArray(data?.fightingStyles) ? data.fightingStyles : [];
}

// Un estilo de otra clase, o de un nivel que aún no se tiene, no suma nada.
const DEFENSE = {
  fighter: { index: 'fighter-fighting-style-defense', level: 1 },
  paladin: { index: 'fighting-style-defense', level: 2 },
  ranger: { index: 'ranger-fighting-style-defense', level: 2 },
};

/** +1 a la CA del estilo Defensa. Un escudo solo no cuenta como llevar armadura. */
export function defenseStyleBonus(character) {
  const style = DEFENSE[character?.class_index];
  if (!style || (character.level ?? 1) < style.level || !chosenStyles(character).includes(style.index)) return 0;
  return (character.inventory ?? []).some((item) => item.slot === 'armadura' && item.armor) ? 1 : 0;
}
