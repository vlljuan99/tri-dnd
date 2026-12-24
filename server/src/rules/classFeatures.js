// Rasgos de clase del SRD 5.1 que cambian lo que se puede hacer en un turno.
// Los demás rasgos siguen siendo texto libre que narra la mesa.

/** Ataques que da una acción de Atacar (Ataque adicional). */
export function attacksPerAction(classIndex, level) {
  if (classIndex === 'fighter') return level >= 20 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1;
  return ['barbarian', 'monk', 'paladin', 'ranger'].includes(classIndex) && level >= 5 ? 2 : 1;
}

// `rest` es el descanso que los devuelve: uno largo devuelve también los cortos.
const FIGHTER = {
  'segundo-aliento': { label: 'Segundo aliento', rest: 'corto', uses: () => 1 },
  oleada: { label: 'Oleada de acción', rest: 'corto', uses: (level) => (level >= 17 ? 2 : level >= 2 ? 1 : 0) },
  indomable: { label: 'Indomable', rest: 'largo', uses: (level) => (level >= 17 ? 3 : level >= 13 ? 2 : level >= 9 ? 1 : 0) },
};
const BY_CLASS = { fighter: FIGHTER };

/** Recursos de clase con sus usos, leídos de los gastados que guarda la ficha. */
export function classResources(classIndex, level, spent = {}) {
  return Object.entries(BY_CLASS[classIndex] ?? {})
    .map(([key, { label, rest, uses }]) => {
      const max = uses(level);
      return { key, label, rest, max, left: Math.max(0, max - (Number(spent[key]) || 0)) };
    })
    .filter(({ max }) => max > 0);
}

/** Gastados que quedan tras un descanso. */
export function resourcesAfterRest(classIndex, spent, rest) {
  if (rest === 'largo') return {};
  return Object.fromEntries(Object.entries(spent).filter(([key]) => BY_CLASS[classIndex]?.[key]?.rest === 'largo'));
}
