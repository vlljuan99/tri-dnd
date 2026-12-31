// La API del SRD da el daño de un conjuro como lista, un elemento por tipo
// (vacía si no hace daño). Antes daba un objeto con los dados ya sumados, y así
// lo leen la mesa, la ficha y el cliente. Aquí se pasa todo a ese objeto.
const TABLES = ['damage_at_slot_level', 'damage_at_character_level'];

/** Une los dados de cada tipo por nivel: «2d8» y «4d6» dan «2d8 + 4d6». */
function mergeTable(components, table) {
  const tables = components.map((component) => component[table]).filter(Boolean);
  if (!tables.length) return null;
  const levels = [...new Set(tables.flatMap(Object.keys))];
  return Object.fromEntries(levels.map((level) => [
    level,
    tables.map((dice, index) => {
      // «4d6 OR 5d6» (Golpe flamígero): el dado del espacio superior va a un
      // solo tipo, el último, igual que lo sumaba la API anterior.
      const options = String(dice[level] ?? '').split(/\s+OR\s+/i);
      return index === tables.length - 1 ? options.at(-1) : options[0];
    }).filter(Boolean).join(' + '),
  ]));
}

/** El conjuro con `damage` como objeto, venga como venga. No modifica `data`. */
export function normalizeSpell(data) {
  if (!Array.isArray(data?.damage)) return data;
  const { damage, ...rest } = data;
  const components = damage.filter(Boolean);
  if (!components.length) return rest;
  const merged = {};
  if (components[0].damage_type) merged.damage_type = components[0].damage_type;
  // Los demás tipos, en el orden de sus dados: spellDamageParts los reparte.
  if (components.length > 1) merged.extra_damage_types = components.slice(1).map((component) => component.damage_type ?? null);
  for (const table of TABLES) {
    const dice = mergeTable(components, table);
    if (dice) merged[table] = dice;
  }
  return { ...rest, damage: merged };
}
