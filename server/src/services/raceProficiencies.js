// Competencias a elegir que concede una especie (#58): la «Versatilidad» del
// semielfo son dos habilidades y el enano elige una herramienta de artesano.
//
// En el SRD actual la elección no está en la especie sino en su rasgo
// (`proficiency_choices`), que ya se sincroniza en la categoría 'traits'. Las
// versiones antiguas de la API la traían en la propia especie como
// `starting_proficiency_options`: se lee solo si ningún rasgo la declara, para
// no ofrecer dos veces lo mismo.
import { db } from '../db.js';

function parsedEntry(category, idx) {
  const row = db.prepare('SELECT name_en, name_es, data FROM srd_entries WHERE category = ? AND idx = ?').get(category, idx);
  return row ? { name: row.name_es || row.name_en, data: JSON.parse(row.data) } : null;
}

function normalizeChoice(choice, trait = null) {
  const references = (choice?.from?.options ?? []).map((option) => option?.item).filter((item) => item?.index);
  const seen = new Set();
  const options = [];
  for (const { index, name } of references) {
    if (seen.has(index)) continue;
    seen.add(index);
    const proficiency = parsedEntry('proficiencies', index);
    options.push({
      index,
      name: proficiency?.name ?? name ?? index,
      // Índice de habilidad tal como lo guarda la ficha ('stealth'), o null si
      // la opción es otra cosa (herramienta, idioma…).
      skill: index.startsWith('skill-') ? index.slice('skill-'.length) : null,
    });
  }
  if (!Number.isInteger(choice?.choose) || choice.choose < 1 || !options.length) return null;
  return { trait, choose: Math.min(choice.choose, options.length), options };
}

/**
 * Elecciones de competencia de una especie, con su forma común:
 * [{ trait: { index, name } | null, choose, options: [{ index, name, skill }] }].
 * Lista vacía si no concede ninguna.
 */
export function raceProficiencyChoices(race) {
  const fromTraits = [];
  for (const reference of race?.traits ?? []) {
    const trait = reference?.index && parsedEntry('traits', reference.index);
    if (!trait) continue;
    const choice = normalizeChoice(trait.data.proficiency_choices, { index: reference.index, name: trait.name });
    if (choice) fromTraits.push(choice);
  }
  if (fromTraits.length) return fromTraits;
  const legacy = normalizeChoice(race?.starting_proficiency_options);
  return legacy ? [legacy] : [];
}

/** Competencias que una especie da sin elegir (los Sentidos agudos del elfo): [{ index, name, skill }]. */
export function raceFixedProficiencies(race) {
  const references = [
    ...(race?.starting_proficiencies ?? []),
    ...(race?.traits ?? []).flatMap((reference) => (reference?.index && parsedEntry('traits', reference.index)?.data.proficiencies) || []),
  ];
  const byIndex = new Map();
  for (const { index, name } of references) {
    if (!index || byIndex.has(index)) continue;
    byIndex.set(index, {
      index,
      name: parsedEntry('proficiencies', index)?.name ?? name ?? index,
      skill: index.startsWith('skill-') ? index.slice('skill-'.length) : null,
    });
  }
  return [...byIndex.values()];
}
