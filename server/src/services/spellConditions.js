// Condiciones que deja un conjuro al fallar su salvación (SRD 5.1). Solo están
// las que la mesa puede sostener entera: las que terminan al recibir daño o por
// fases siguen en manos del DM.
//   repeat  repite la salvación al final de cada turno del afectado
//   rounds  duración máxima en turnos del afectado; sin ella no caduca sola
//   only / except  tipo de criatura al que afecta o no afecta
const spellConditions = {
  'hold-person': { condition: 'paralizado', rounds: 10, repeat: true, only: 'humanoid' },
  'hold-monster': { condition: 'paralizado', rounds: 10, repeat: true, except: 'undead' },
  'blindness-deafness': { condition: 'cegado', rounds: 10, repeat: true },
  sunburst: { condition: 'cegado', rounds: 10, repeat: true },
  entangle: { condition: 'apresado', rounds: 10 },
  'black-tentacles': { condition: 'apresado', rounds: 10 },
  fear: { condition: 'asustado', rounds: 10 },
  grease: { condition: 'derribado' },
};

/** Condición y opciones de su temporizador, o null si el conjuro no deja ninguna. */
export function spellCondition(data, { dc, casterId = null, creatureType = null } = {}) {
  const spec = spellConditions[data?.index];
  if (!spec) return null;
  const type = String(creatureType ?? '').toLowerCase();
  if (type && ((spec.only && !type.startsWith(spec.only)) || (spec.except && type.startsWith(spec.except)))) {
    return { condition: spec.condition, immune: true };
  }
  if (!spec.rounds) return { condition: spec.condition, options: {} };
  return {
    condition: spec.condition,
    options: {
      duration: spec.rounds,
      timing: 'end',
      spell: {
        name: data.name,
        // Quién lo sostiene: sin su concentración, la condición termina.
        casterId: data.concentration ? casterId : null,
        ...(spec.repeat && { save: { ability: data.dc?.dc_type?.index, dc } }),
      },
    },
  };
}
