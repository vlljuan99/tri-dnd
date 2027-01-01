// Qué estilos de combate puede elegir una clase y a qué nivel. Las opciones
// salen del compendio: el rasgo padre trae la lista en `subfeature_options`.
import { db } from '../db.js';
import { STYLE_KINDS, chosenStyles, styleIsAutomatic, styleKind } from '../rules/fightingStyles.js';

const SLOTS = `SELECT idx, data FROM srd_entries WHERE category = 'features'
  AND idx LIKE '%fighting-style' AND json_extract(data, '$.class.index') = ? ORDER BY json_extract(data, '$.level')`;

/** [{ feature, level, subclass, options: [{ index, name, effect, automatic }] }], por nivel. */
export function fightingStyleSlots(classIndex) {
  return db.prepare(SLOTS).all(classIndex ?? '').map(({ idx, data }) => {
    const feature = JSON.parse(data);
    return {
      feature: idx,
      level: feature.level,
      subclass: feature.subclass?.index ?? null,
      options: (feature.feature_specific?.subfeature_options?.from?.options ?? [])
        .map((option) => option.item?.index)
        .filter(styleKind)
        .map((index) => ({ index, ...STYLE_KINDS[styleKind(index)], automatic: styleIsAutomatic(index) })),
    };
  }).filter(({ options }) => options.length);
}

/** Huecos de estilo que tiene una ficha a su nivel y con su subclase. */
export function openStyleSlots({ class_index: classIndex, level, subclass }) {
  const own = (typeof subclass === 'string' ? JSON.parse(subclass || 'null') : subclass)?.index ?? null;
  return fightingStyleSlots(classIndex).filter((slot) => slot.level <= level && (!slot.subclass || slot.subclass === own));
}

/** Por qué no valen los estilos de esa ficha, o null si son correctos. */
export function fightingStyleError(character) {
  const styles = chosenStyles(character);
  if (!styles.length) return null;
  const slots = openStyleSlots(character);
  if (!slots.length) {
    const later = fightingStyleSlots(character.class_index).find(({ subclass }) => !subclass);
    return later ? `Tu clase elige estilo de combate a nivel ${later.level}` : 'Tu clase no elige estilo de combate';
  }
  if (new Set(styles).size !== styles.length) return 'No puedes elegir dos veces el mismo estilo de combate';
  if (styles.length > slots.length) return slots.length === 1 ? 'Solo puedes elegir un estilo de combate' : `Solo puedes elegir ${slots.length} estilos de combate`;
  const legal = new Set(slots.flatMap(({ options }) => options.map(({ index }) => index)));
  return styles.every((index) => legal.has(index)) ? null : 'Ese estilo de combate no está entre los de tu clase';
}
