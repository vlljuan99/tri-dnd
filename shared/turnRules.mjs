// Reglas puras del turno (SRD 5.1) que aplica el servidor en la mesa y también
// el turno de entrenamiento del creador, que no pasa por el servidor.

const modifierOf = (score) => Math.floor(((score ?? 10) - 10) / 2);

/** Ataques que da una acción de Atacar (Ataque adicional). */
export function attacksPerAction(classIndex, level) {
  if (classIndex === 'fighter') return level >= 20 ? 4 : level >= 11 ? 3 : level >= 5 ? 2 : 1;
  return ['barbarian', 'monk', 'paladin', 'ranger'].includes(classIndex) && level >= 5 ? 2 : 1;
}

/**
 * Golpe desarmado. Con Artes marciales, un monje sin armadura ni escudo usa
 * Destreza si le conviene y un dado que crece con el nivel.
 */
export function unarmedStrike({ classIndex, level, abilities = {}, armored = false }) {
  const strength = modifierOf(abilities.str);
  if (classIndex !== 'monk' || armored) return { modifier: strength, die: null, flat: Math.max(1, 1 + strength) };
  const die = level >= 17 ? 10 : level >= 11 ? 8 : level >= 5 ? 6 : 4;
  return { modifier: Math.max(strength, modifierOf(abilities.dex)), die: `1d${die}`, flat: null };
}

/** ¿Lleva armadura o escudo? */
export const wearsArmor = (inventory) => (inventory ?? []).some((item) => item.armor && ['armadura', 'escudo'].includes(item.slot));

/** Rayos que dispara un conjuro de ataque, todos contra el mismo objetivo. */
export function spellRays(data, characterLevel, slotLevel) {
  if (data?.index === 'scorching-ray') return 3 + Math.max(0, (Number(slotLevel) || 2) - 2);
  if (data?.index === 'eldritch-blast') return 1 + [5, 11, 17].filter((level) => characterLevel >= level).length;
  return 1;
}

/**
 * Daño de un conjuro, siempre como lista. El SRD lo sirve hoy como lista, con
 * una entrada por tipo; las bases ya sincronizadas y los conjuros propios
 * guardan un único objeto.
 */
export function spellDamageEntries(data) {
  return [data?.damage ?? []].flat().filter(Boolean);
}

// El formato antiguo del SRD solo guarda el primer tipo cuando un conjuro hace dos.
const secondDamageType = { 'ice-storm': 'cold', 'flame-strike': 'radiant', 'meteor-swarm': 'bludgeoning' };

/** Dados y tipo de cada parte del daño: «2d8 + 4d6» son dos. */
export function spellDamageParts(data, characterLevel, slotLevel = null) {
  return spellDamageEntries(data).flatMap((damage) => {
    const type = damage.damage_type?.index ?? null;
    return String(entryNotation(data, damage, characterLevel, slotLevel) ?? '').split(/\s*\+\s*(?=\d+d\d)/i).filter(Boolean)
      .map((dice, index) => ({ dice, type: index ? damage.extra_damage_types?.[index - 1]?.index ?? secondDamageType[data.index] ?? type : type }));
  });
}

export function spellDamageNotation(data, characterLevel, slotLevel = null) {
  return spellDamageEntries(data).map((damage) => entryNotation(data, damage, characterLevel, slotLevel))
    .filter(Boolean).join(' + ') || null;
}

function entryNotation(data, damage, characterLevel, slotLevel) {
  // Los 5d8 de Dormir son los PG que alcanza a dormir, no daño.
  if (data.index === 'sleep') return null;
  const byCharacter = damage.damage_at_character_level;
  if (byCharacter && typeof byCharacter === 'object') {
    const levels = Object.keys(byCharacter).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
    let notation = null;
    for (const level of levels) if (characterLevel >= level) notation = byCharacter[level];
    return notation;
  }
  const bySlot = damage.damage_at_slot_level;
  if (bySlot && typeof bySlot === 'object') {
    const requested = Math.max(Number(data.level) || 0, Number(slotLevel) || Number(data.level) || 0);
    return bySlot[requested] ?? bySlot[String(requested)] ?? bySlot[data.level] ?? Object.values(bySlot)[0] ?? null;
  }
  return null;
}

/**
 * CD de la salvación al recibir daño concentrando: 10, o la mitad del daño
 * recibido si es mayor. El daño se redondea hacia abajo (38 → CD 19, 39 → 19).
 */
export function concentrationDC(damage) {
  const dealt = Number.isFinite(damage) ? Math.floor(damage) : 0;
  return Math.max(10, Math.floor(dealt / 2));
}

/**
 * Resuelve la salvación. Un 1 natural siempre falla y un 20 natural siempre
 * pasa (regla de mesa habitual para salvaciones; el SRD no lo impone, pero es
 * lo que espera cualquiera que se siente a jugar).
 */
export function resolveConcentrationSave({ total, natural, dc }) {
  if (natural === 1) return { held: false, reason: 'pifia' };
  if (natural === 20) return { held: true, reason: 'critico' };
  return { held: total >= dc, reason: 'normal' };
}

/** Espacios de una clase según su fila de progresión y lo gastado en la ficha. */
export function slotsFor(classIndex, progression, spells = {}) {
  const { slotsUsed: spent = {}, slotsExtra: extra = {} } = spells ?? {};
  const usedAt = (level) => Math.max(0, Math.trunc(Number(spent[level])) || 0);
  const warlock = classIndex === 'warlock';
  const slots = [];
  progression.spellSlots.forEach((own, index) => {
    const level = index + 1;
    // Los que un hechicero crea con sus puntos duran hasta el descanso largo.
    const total = own + (Number(extra[level]) || 0);
    if (!(total > 0)) return;
    // Al subir de nivel el pacto cambia de espacio, pero no se rellena.
    const used = warlock ? [1, 2, 3, 4, 5].reduce((sum, each) => sum + usedAt(each), 0) : usedAt(level);
    slots.push({ level, total, used: Math.min(total, used), ...(warlock && { kind: 'pacto' }) });
  });
  if (warlock) {
    for (const level of [6, 7, 8, 9]) {
      const total = Number(progression.classSpecific?.[`mystic_arcanum_level_${level}`]) || 0;
      if (total) slots.push({ level, total, used: Math.min(total, usedAt(level)), kind: 'arcano' });
    }
  }
  return slots;
}

/** Sustituye el MOD de una notación del SRD («1d8 + MOD») por su valor. */
export function castingNotation(notation, modifier) {
  return String(notation).replace(/\+\s*MOD\b/i, modifier >= 0 ? `+ ${modifier}` : `- ${Math.abs(modifier)}`);
}
