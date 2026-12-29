// Borrador de un marcador: lo que edita el panel y lo que se envía al guardar.
export const draftOfToken = (token) => ({
  // Con nombre oculto, `name` es lo que ve la mesa y `trueName` el real
  name: token.trueName ?? token.name,
  visibleName: token.trueName ? token.name : '',
  bossTitle: token.bossTitle ?? '',
  overrides: token.overrides ?? {},
  loot: token.loot ?? [],
  successConsequence: token.successConsequence ?? '',
  failureConsequence: token.failureConsequence ?? '',
  consequenceScope: token.consequenceScope ?? 'player',
});

// Sin campos vacíos ni números a medio escribir
function cleanOverrides(overrides) {
  const clean = {};
  for (const key of ['hp', 'ac', 'speed', 'attackBonus', 'damageBonus', 'legendaryPointsMax']) {
    if (Number.isInteger(overrides[key])) clean[key] = overrides[key];
  }
  for (const key of ['traits', 'legendaryActions', 'lairActions']) {
    if (Array.isArray(overrides[key]) && overrides[key].length) clean[key] = overrides[key];
  }
  return clean;
}

export const bodyOfToken = (draft) => ({
  name: draft.name.trim(),
  visibleName: draft.visibleName.trim() || null,
  bossTitle: draft.bossTitle.trim() || null,
  overrides: cleanOverrides(draft.overrides),
  loot: draft.loot,
  successConsequence: draft.successConsequence,
  failureConsequence: draft.failureConsequence,
  consequenceScope: draft.consequenceScope,
});

// Solo se envía lo que cambia: reenviar la variante o el nombre visible
// tocaría a la criatura que ya está en la iniciativa.
export function changedFields(before, after) {
  return Object.fromEntries(
    Object.entries(after).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key]))
  );
}
