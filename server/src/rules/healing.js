// Aumentan los PG máximos o dan PG temporales: el SRD los publica con la misma
// tabla que las curaciones, pero no recuperan PG perdidos.
const NOT_HEALING = new Set(['aid', 'false-life']);

/** ¿Es un conjuro de curación que cabe en un turno? Los de minutos van en la ficha. */
export function isBoardHealing(data, index = data?.index) {
  return Boolean(data?.heal_at_slot_level) && !NOT_HEALING.has(index) && /action/i.test(data.casting_time ?? '');
}
