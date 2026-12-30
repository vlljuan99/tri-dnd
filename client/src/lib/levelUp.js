import { rankSpells } from './spellChoices.js';

// La subida de nivel vista desde la pantalla: qué pasos tocan y qué
// propondríamos. Lo legal lo decide siempre el servidor.

/** Pasos con algo que decidir. Los vacíos no se enseñan. */
export function levelSteps({ options, choices }) {
  const spells = options.spells;
  return [
    { id: 'pg', label: 'Puntos de golpe' },
    options.abilityPoints > 0 && { id: 'caracteristicas', label: 'Características' },
    (options.subclasses.length > 0 || choices.subclass) && { id: 'subclase', label: 'Subclase' },
    options.fightingStyles?.length > 0 && { id: 'estilo', label: 'Estilo' },
    spells && (spells.cantrips > 0 || spells.spells > 0 || spells.canForget) && { id: 'conjuros', label: 'Conjuros' },
    { id: 'resumen', label: 'Resumen' },
  ].filter(Boolean);
}

const FIELD_STEP = { hpMethod: 'pg', abilityIncreases: 'caracteristicas', subclass: 'subclase', fightingStyle: 'estilo', spells: 'conjuros', forget: 'conjuros' };
export const missingIn = (state, step) => state.missing.filter(({ field }) => FIELD_STEP[field] === step);

const PRIMARY = {
  barbarian: ['str', 'con'], bard: ['cha', 'dex'], cleric: ['wis', 'con'], druid: ['wis', 'con'], fighter: ['str', 'con'],
  monk: ['dex', 'wis'], paladin: ['str', 'cha'], ranger: ['dex', 'wis'], rogue: ['dex', 'con'], sorcerer: ['cha', 'con'],
  warlock: ['cha', 'con'], wizard: ['int', 'con'],
};

/** Reparto razonable: la característica principal y, si ya está al máximo, la siguiente. */
export function recommendedIncreases({ classIndex, abilities, points }) {
  const score = (key) => abilities?.[key] ?? 10;
  const main = PRIMARY[classIndex] ?? ['con', 'dex'];
  const order = classIndex === 'fighter' && score('dex') > score('str') ? ['dex', 'con'] : main;
  const increases = {};
  for (let left = points; left > 0; left -= 1) {
    const key = [...order, 'con', 'dex', 'wis', 'str', 'int', 'cha'].find((each) => score(each) + (increases[each] ?? 0) < 20);
    if (!key) break;
    increases[key] = (increases[key] ?? 0) + 1;
  }
  return increases;
}

/** Una propuesta completa para el nivel. Respeta el dado si ya se tiró. */
export function recommendedChoices(state, character) {
  const { options, choices } = state;
  const patch = { toLevel: state.toLevel, abilityIncreases: {}, forget: null, spells: [] };
  if (state.hp.roll == null) patch.hpMethod = 'fijo';
  if (options.abilityPoints) {
    patch.abilityIncreases = recommendedIncreases({ classIndex: character.class_index, abilities: character.abilities, points: options.abilityPoints });
  }
  if (options.subclasses.length) patch.subclass = choices.subclass ?? { index: options.subclasses[0].index };
  if (options.fightingStyles?.length) {
    // Defensa vale para cualquier equipo con armadura y la app la suma sola.
    patch.fightingStyle = choices.fightingStyle
      ?? (options.fightingStyles.find(({ automatic }) => automatic) ?? options.fightingStyles[0]).index;
  }
  if (options.spells) {
    const ranked = rankSpells(character.class_index, options.spells.entries);
    const take = (cantrip, count) => ranked.filter(({ meta }) => !meta.level === cantrip).slice(0, count).map(({ index }) => index);
    // La CON o la INT recién subidas pueden dar uno más; no pasa nada por dejarlo para la ficha.
    patch.spells = [...take(true, options.spells.cantrips), ...take(false, options.spells.spells)];
  }
  return patch;
}

export const CHANGE_GROUPS = {
  vida: 'Vida', base: 'General', combate: 'Combate', conjuros: 'Conjuros', recursos: 'Recursos', salvaciones: 'Salvaciones', habilidades: 'Habilidades',
};

export function groupChanges(changes = []) {
  return Object.entries(CHANGE_GROUPS)
    .map(([id, label]) => ({ id, label, changes: changes.filter(({ group }) => group === id) }))
    .filter((group) => group.changes.length);
}
