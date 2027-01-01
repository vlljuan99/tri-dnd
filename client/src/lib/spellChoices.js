// Elección de conjuros al crear el personaje. `spellChoiceLimits` es el espejo
// de server/src/rules/spellChoices.js: aquí sirve para pintar y anticipar; el
// servidor revalida al terminar la ficha.

import { spellFactsText } from './spellFilters.js';

const PREPARES = { cleric: 'wis', druid: 'wis', paladin: 'cha', wizard: 'int' };

const modifier = (score) => Math.floor(((score ?? 10) - 10) / 2);

/** Límites de elección, o null si esa clase no lanza conjuros a ese nivel. */
export function spellChoiceLimits({ classIndex, level, abilities, levelRow }) {
  if (!levelRow) return null;
  const maxLevel = (levelRow.spellSlots ?? []).findLastIndex((count) => count > 0) + 1;
  const cantrips = levelRow.cantripsKnown ?? 0;
  if (!maxLevel && !cantrips) return null;
  const ability = PREPARES[classIndex];
  if (!ability) return { mode: 'conocidos', cantrips, spells: levelRow.spellsKnown ?? 0, prepared: null, maxLevel };
  const prepared = maxLevel
    ? Math.max(1, modifier(abilities?.[ability]) + (classIndex === 'paladin' ? Math.floor(level / 2) : level))
    : 0;
  return classIndex === 'wizard'
    ? { mode: 'libro', cantrips, spells: 6 + 2 * (level - 1), prepared, maxLevel }
    : { mode: 'preparados', cantrips, spells: prepared, prepared, maxLevel };
}

/** Lo que la ficha guarda de una entrada del compendio. */
export function knownSpell(entry) {
  const meta = entry.meta ?? {};
  return {
    index: entry.index,
    name: entry.name,
    level: meta.level ?? 0,
    school: meta.school,
    attackType: meta.attackType ?? null,
    hasDamage: Boolean(meta.hasDamage),
    heals: Boolean(meta.heals),
    dc: meta.dc ?? null,
    range: meta.range ?? null,
    area: meta.area ?? null,
    castingTime: meta.castingTime ?? null,
  };
}

/** Trucos y conjuros elegidos, separados. */
export function splitSpells(known = []) {
  return {
    cantrips: known.filter((spell) => !Number(spell.level)),
    spells: known.filter((spell) => Number(spell.level) > 0),
  };
}

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

/** Errores del paso «Conjuros». Sin límites (no lanza) no hay nada que elegir. */
export function validateSpellChoice(spells, limits) {
  if (!limits) return {};
  const errors = {};
  const { cantrips, spells: leveled } = splitSpells(spells?.known);
  if (cantrips.length !== limits.cantrips) {
    errors.cantrips = `Elige ${plural(limits.cantrips, 'truco', 'trucos')}: llevas ${cantrips.length}.`;
  }
  if (leveled.length !== limits.spells) {
    errors.spells = `Elige ${plural(limits.spells, 'conjuro', 'conjuros')}: llevas ${leveled.length}.`;
  } else if (leveled.some((spell) => spell.level > limits.maxLevel)) {
    errors.spells = `A tu nivel solo puedes elegir conjuros de hasta nivel ${limits.maxLevel}.`;
  }
  if (limits.mode === 'libro') {
    const prepared = leveled.filter((spell) => (spells.prepared ?? []).includes(spell.index)).length;
    if (prepared > limits.prepared) errors.prepared = `Puedes preparar ${limits.prepared}: llevas ${prepared}.`;
  }
  return errors;
}

/** Marca o desmarca un conjuro respetando los límites. */
export function toggleSpell(spells, entry, limits) {
  const known = spells?.known ?? [];
  const prepared = spells?.prepared ?? [];
  if (known.some((spell) => spell.index === entry.index)) {
    return {
      ...spells,
      known: known.filter((spell) => spell.index !== entry.index),
      prepared: prepared.filter((index) => index !== entry.index),
    };
  }
  const spell = knownSpell(entry);
  const { cantrips, spells: leveled } = splitSpells(known);
  const full = spell.level ? leveled.length >= limits.spells : cantrips.length >= limits.cantrips;
  if (full || spell.level > limits.maxLevel) return spells;
  // Se prepara al elegirlo; en el libro del mago, hasta donde le llegue
  const prepares = spell.level > 0 && (limits.mode !== 'libro' || prepared.length < limits.prepared);
  return { ...spells, known: [...known, spell], prepared: prepares ? [...prepared, entry.index] : prepared };
}

// Orientación editorial propia para «Selección recomendada»: lo que da juego en
// la mesa desde el primer día. No añade reglas; lo que no exista se ignora.
const RECOMMENDED = {
  bard: ['vicious-mockery', 'minor-illusion', 'healing-word', 'thunderwave', 'sleep', 'cure-wounds', 'shatter', 'heroism', 'hold-person', 'invisibility'],
  cleric: ['sacred-flame', 'guidance', 'light', 'cure-wounds', 'guiding-bolt', 'healing-word', 'bless', 'spiritual-weapon', 'spirit-guardians', 'shield-of-faith', 'inflict-wounds', 'mass-healing-word', 'hold-person', 'aid', 'revivify'],
  druid: ['produce-flame', 'shillelagh', 'guidance', 'cure-wounds', 'thunderwave', 'faerie-fire', 'healing-word', 'moonbeam', 'entangle', 'call-lightning', 'flaming-sphere', 'goodberry', 'barkskin', 'pass-without-trace'],
  paladin: ['cure-wounds', 'bless', 'shield-of-faith', 'divine-favor', 'branding-smite', 'heroism', 'aid', 'command'],
  ranger: ['hunters-mark', 'cure-wounds', 'goodberry', 'spike-growth', 'pass-without-trace', 'fog-cloud'],
  sorcerer: ['fire-bolt', 'ray-of-frost', 'light', 'mage-hand', 'magic-missile', 'shield', 'scorching-ray', 'fireball', 'burning-hands', 'misty-step', 'mage-armor', 'hold-person', 'counterspell'],
  warlock: ['eldritch-blast', 'chill-touch', 'minor-illusion', 'hellish-rebuke', 'charm-person', 'shatter', 'misty-step', 'vampiric-touch', 'hold-person', 'invisibility', 'fly'],
  wizard: ['fire-bolt', 'light', 'mage-hand', 'ray-of-frost', 'magic-missile', 'shield', 'mage-armor', 'sleep', 'burning-hands', 'thunderwave', 'scorching-ray', 'misty-step', 'fireball', 'shatter', 'counterspell', 'hold-person', 'fly', 'detect-magic'],
};

/**
 * Propuestas por intención: qué quieres hacer con tu magia. Cada lista vale para
 * todas las clases; lo que la tuya no tenga se salta y el resto se completa con
 * lo recomendado.
 */
export const SPELL_INTENTS = [
  { id: 'equilibrio', label: 'Un poco de todo', help: 'La opción más sencilla para empezar.', order: [] },
  { id: 'atacar', label: 'Hacer daño', help: 'Ataques y explosiones.', order: [
    'fire-bolt', 'eldritch-blast', 'sacred-flame', 'produce-flame', 'vicious-mockery', 'ray-of-frost', 'shocking-grasp', 'chill-touch', 'acid-splash', 'poison-spray',
    'magic-missile', 'guiding-bolt', 'burning-hands', 'thunderwave', 'inflict-wounds', 'hellish-rebuke', 'hunters-mark', 'divine-favor',
    'scorching-ray', 'spiritual-weapon', 'shatter', 'moonbeam', 'flaming-sphere', 'branding-smite', 'heat-metal', 'spirit-guardians', 'fireball', 'lightning-bolt', 'call-lightning',
  ] },
  { id: 'proteger', label: 'Curar y proteger', help: 'Mantener en pie al grupo, o a ti.', order: [
    'spare-the-dying', 'guidance', 'resistance', 'mending', 'light',
    'cure-wounds', 'healing-word', 'shield', 'mage-armor', 'bless', 'shield-of-faith', 'sanctuary', 'heroism', 'protection-from-evil-and-good', 'false-life', 'feather-fall', 'alarm', 'goodberry',
    'aid', 'lesser-restoration', 'prayer-of-healing', 'mirror-image', 'mass-healing-word', 'revivify', 'counterspell', 'dispel-magic',
  ] },
  { id: 'controlar', label: 'Controlar', help: 'Dormir, frenar o confundir al enemigo.', order: [
    'minor-illusion', 'mage-hand', 'ray-of-frost', 'thaumaturgy', 'dancing-lights', 'prestidigitation',
    'sleep', 'hideous-laughter', 'charm-person', 'command', 'bane', 'entangle', 'faerie-fire', 'grease', 'color-spray', 'fog-cloud', 'silent-image', 'animal-friendship',
    'hold-person', 'web', 'suggestion', 'silence', 'blindness-deafness', 'spike-growth', 'hypnotic-pattern', 'slow', 'fear', 'bestow-curse',
  ] },
  { id: 'explorar', label: 'Explorar', help: 'Investigar, hablar y salir de apuros.', order: [
    'light', 'mage-hand', 'guidance', 'message', 'prestidigitation', 'thaumaturgy', 'mending', 'druidcraft',
    'detect-magic', 'comprehend-languages', 'disguise-self', 'identify', 'find-familiar', 'unseen-servant', 'feather-fall', 'speak-with-animals', 'longstrider', 'detect-poison-and-disease', 'purify-food-and-drink', 'create-or-destroy-water', 'detect-evil-and-good', 'expeditious-retreat', 'jump',
    'invisibility', 'misty-step', 'pass-without-trace', 'knock', 'locate-object', 'augury', 'zone-of-truth', 'fly', 'clairvoyance', 'tongues', 'water-breathing',
  ] },
];

/** Entradas ordenadas: la intención, lo recomendado y luego lo que cure o dañe. */
export function rankSpells(classIndex, entries, intent = null) {
  const wanted = SPELL_INTENTS.find(({ id }) => id === intent)?.order ?? [];
  const order = [...new Set([...wanted, ...(RECOMMENDED[classIndex] ?? [])])];
  const rank = (entry) => {
    const position = order.indexOf(entry.index);
    return position >= 0 ? position : entry.meta?.hasDamage || entry.meta?.heals ? 100 : 200;
  };
  return entries
    .filter((entry) => !entry.custom)
    .sort((a, b) => rank(a) - rank(b) || (a.meta?.level ?? 0) - (b.meta?.level ?? 0) || a.name.localeCompare(b.name));
}

/** Selección completa y editable a partir de una intención. */
export function recommendedSpells({ classIndex, entries, limits, intent = null }) {
  return rankSpells(classIndex, entries, intent)
    .reduce((spells, entry) => toggleSpell(spells, entry, limits), { known: [], prepared: [] });
}

/** Intenciones cuya propuesta es justo lo elegido; ninguna si la has cambiado. */
export function matchingIntents({ classIndex, entries, limits, spells }) {
  const key = (value) => JSON.stringify([(value.known ?? []).map(({ index }) => index).sort(), limits.mode === 'libro' ? [...(value.prepared ?? [])].sort() : []]);
  if (!spells?.known?.length) return [];
  const now = key(spells);
  return SPELL_INTENTS.map(({ id }) => id).filter((id) => key(recommendedSpells({ classIndex, entries, limits, intent: id })) === now);
}

const NAMES = { str: 'FUE', dex: 'DES', con: 'CON', int: 'INT', wis: 'SAB', cha: 'CAR' };

/** Cómo funciona la magia de una clase a un nivel, en textos cortos para comparar. */
export function magicSummary({ classIndex, level, abilities, levelRow, ability }) {
  const limits = spellChoiceLimits({ classIndex, level, abilities, levelRow });
  if (!limits) return null;
  const slots = (levelRow.spellSlots ?? []).map((count, position) => (count > 0 ? `${count} de nivel ${position + 1}` : null)).filter(Boolean);
  return {
    cantrips: String(limits.cantrips),
    spells: { libro: `${limits.spells} en su libro`, preparados: `${limits.spells} de toda su lista`, conocidos: `${limits.spells} conocidos` }[limits.mode],
    ready: limits.mode === 'libro' ? `Prepara ${limits.prepared} al día` : limits.mode === 'preparados' ? 'Los que lleva preparados' : 'Todos, sin preparar',
    change: limits.mode === 'conocidos' ? 'Uno al subir de nivel' : 'Tras un descanso largo',
    slots: slots.join(', ') || '—',
    ability: NAMES[ability] ?? '—',
  };
}

/** «60 pies · V, S · Concentración» */
export function spellRowFacts(meta = {}) {
  return [spellFactsText({ range: meta.range }), (meta.components ?? []).join(', '), spellFactsText({ concentration: meta.concentration, ritual: meta.ritual })].filter(Boolean).join(' · ');
}
