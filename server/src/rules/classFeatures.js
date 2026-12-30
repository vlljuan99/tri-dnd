// Rasgos de clase del SRD 5.1 que cambian lo que se puede hacer en un turno.
// Los demás rasgos siguen siendo texto libre que narra la mesa.
import { abilityModifier } from './abilities.js';

export { attacksPerAction, unarmedStrike, wearsArmor } from '../../../shared/turnRules.mjs';

// Rasgos que la ficha o la mesa aplican solas. Los demás los lleva la mesa a mano.
const AUTOMATIC = [
  /ability-score-improvement/, /extra-attack/, /^spellcasting-/, /^pact-magic$/, /^mystic-arcanum/, /^rage$/, /^persistent-rage$/,
  /^second-wind$/, /^action-surge/, /^indomitable-\d/, /^martial-arts$/, /^ki$/, /^bardic-inspiration/, /^font-of-inspiration$/,
  /^channel-divinity-\d/, /^lay-on-hands$/, /^font-of-magic$/, /^flexible-casting/, /^arcane-recovery$/, /^sorcerous-restoration$/,
];
export const featureIsAutomatic = (index) => AUTOMATIC.some((pattern) => pattern.test(index));

/** Bonificador de daño de la Furia. */
export const rageDamage = (level) => (level >= 16 ? 4 : level >= 9 ? 3 : 2);

/** Caras del dado de Inspiración bárdica. */
export const inspirationDie = (level) => (level >= 15 ? 12 : level >= 10 ? 10 : level >= 5 ? 8 : 6);

const RAGE = (level) => (level >= 20 ? Infinity : level >= 17 ? 6 : level >= 12 ? 5 : level >= 6 ? 4 : level >= 3 ? 3 : 2);

const expel = (level) => ({
  key: 'expulsar', label: 'Expulsar muertos vivientes', cost: 'accion',
  hint: `Los muertos vivientes a 30 pies que te vean u oigan salvan con Sabiduría o huyen durante 1 minuto.${level >= 5 ? ' Los más débiles quedan destruidos.' : ''} Lo resuelve el DM.`,
});

const KI = [
  { key: 'rafaga', label: 'Ráfaga de golpes', points: 1, cost: 'adicional', hint: 'Después de atacar: dos golpes desarmados más.' },
  { key: 'defensa', label: 'Defensa paciente', points: 1, cost: 'adicional', hint: 'Esquivas sin gastar la acción.' },
  { key: 'paso-correr', label: 'Paso del viento: correr', points: 1, cost: 'adicional', hint: 'Corres sin gastar la acción. Saltas el doble.' },
  { key: 'paso-destrabarse', label: 'Paso del viento: destrabarte', points: 1, cost: 'adicional', hint: 'Te destrabas sin gastar la acción. Saltas el doble.' },
];

/** Puntos de hechicería que cuesta crear un espacio de cada nivel (hasta 5). */
export const SLOT_COST = { 1: 2, 2: 3, 3: 5, 4: 6, 5: 7 };

/** Suma de niveles que devuelve la Recuperación arcana. */
export const arcaneRecoveryBudget = (level) => Math.ceil(level / 2);

/** En qué bestias puede convertirse un druida. */
const beastLimit = (level) =>
  (level >= 8 ? 'VD 1 como mucho' : level >= 4 ? 'VD 1/2 como mucho y que no vuele' : 'VD 1/4 como mucho y que no vuele ni nade');

// `rest` es el descanso que los devuelve: uno largo devuelve también los cortos.
// `cost`, lo que gasta del turno. `pool`, si se elige cuánto gastar. `hint`
// dice qué hace la mesa sola y qué queda en manos del DM.
const BY_CLASS = {
  fighter: {
    'segundo-aliento': { label: 'Segundo aliento', rest: 'corto', cost: 'adicional', uses: () => 1, hint: () => 'Recupera 1d10 + tu nivel en PG.' },
    oleada: { label: 'Oleada de acción', rest: 'corto', cost: null, uses: (level) => (level >= 17 ? 2 : level >= 2 ? 1 : 0), hint: () => 'Gana otra acción en este turno.' },
    indomable: { label: 'Indomable', rest: 'largo', cost: null, uses: (level) => (level >= 17 ? 3 : level >= 13 ? 2 : level >= 9 ? 1 : 0), hint: () => 'Repite una salvación fallida.' },
  },
  barbarian: {
    furia: {
      label: 'Furia', rest: 'largo', cost: 'adicional', uses: RAGE,
      hint: (level) => `Durante 1 minuto, sin armadura pesada: ventaja en pruebas y salvaciones de Fuerza, +${rageDamage(level)} al daño cuerpo a cuerpo con Fuerza y mitad de daño contundente, cortante y perforante.${level >= 15 ? '' : ' Se apaga antes si acabas un turno sin haber atacado ni sufrido daño.'}`,
    },
  },
  monk: {
    ki: {
      label: 'Puntos de ki', rest: 'corto', cost: null, pool: true, uses: (level) => (level >= 2 ? level : 0),
      hint: () => 'Alimentan tus técnicas de monje.', options: () => KI,
    },
  },
  bard: {
    inspiracion: {
      label: 'Inspiración bárdica', cost: 'adicional', target: 'aliado',
      rest: (level) => (level >= 5 ? 'corto' : 'largo'),
      uses: (level, abilities) => Math.max(1, abilityModifier(abilities.cha ?? 10)),
      hint: (level) => `Das 1d${inspirationDie(level)} a un aliado a 60 pies que te oiga. Lo suma a un ataque, prueba o salvación.`,
    },
  },
  cleric: {
    canalizar: {
      label: 'Canalizar divinidad', rest: 'corto', cost: 'accion',
      uses: (level) => (level >= 18 ? 3 : level >= 6 ? 2 : level >= 2 ? 1 : 0),
      hint: () => 'Eliges el efecto. Lo resuelve el DM.',
      options: (level) => [expel(level), { key: 'dominio', label: 'Efecto de tu dominio', cost: 'accion', hint: 'El de tu dominio divino. Lo resuelve el DM.' }],
    },
  },
  druid: {
    'forma-salvaje': {
      label: 'Forma salvaje', rest: 'corto', cost: 'accion', uses: (level) => (level >= 20 ? Infinity : level >= 2 ? 2 : 0),
      hint: (level) => `Te conviertes en una bestia que hayas visto (${beastLimit(level)}), hasta ${Math.floor(level / 2)} h. Sus datos los lleva la mesa: la ficha no cambia.`,
    },
  },
  sorcerer: {
    hechiceria: {
      label: 'Puntos de hechicería', rest: 'largo', cost: null, pool: true, uses: (level) => (level >= 2 ? level : 0),
      hint: (level) => `Se cambian por espacios de conjuro y al revés, como acción adicional. También pagan la Metamagia.${level >= 20 ? ' Un descanso corto devuelve 4.' : ''}`,
    },
  },
  wizard: {
    'recuperacion-arcana': {
      label: 'Recuperación arcana', rest: 'largo', cost: null, uses: () => 1,
      hint: (level) => `Al terminar un descanso corto recuperas espacios gastados que sumen ${arcaneRecoveryBudget(level)} ${arcaneRecoveryBudget(level) === 1 ? 'nivel' : 'niveles'} como mucho, ninguno de nivel 6 o más.`,
    },
  },
  paladin: {
    imposicion: {
      label: 'Imposición de manos', rest: 'largo', cost: 'accion', pool: true, target: 'toque', uses: (level) => level * 5,
      hint: () => 'Tocas a una criatura y le devuelves los PG que elijas de tu reserva.',
    },
    canalizar: {
      label: 'Canalizar divinidad', rest: 'corto', cost: 'accion', uses: (level) => (level >= 3 ? 1 : 0),
      hint: () => 'El efecto de tu juramento. Lo resuelve el DM.',
    },
  },
};

const restOf = (definition, level) => (typeof definition.rest === 'function' ? definition.rest(level) : definition.rest);

/**
 * Recursos de clase con sus usos, leídos de los gastados que guarda la ficha.
 * Con `unlimited` no hay cuenta que llevar: `max` y `left` son null.
 */
export function classResources(classIndex, level, spent = {}, abilities = {}) {
  return Object.entries(BY_CLASS[classIndex] ?? {})
    .map(([key, definition]) => {
      const max = definition.uses(level, abilities);
      const unlimited = max === Infinity;
      return {
        key,
        label: definition.label,
        rest: restOf(definition, level),
        max: unlimited ? null : max,
        left: unlimited ? null : Math.max(0, max - (Number(spent[key]) || 0)),
        unlimited,
        pool: Boolean(definition.pool),
        cost: definition.cost,
        target: definition.target ?? null,
        hint: definition.hint(level),
        options: definition.options?.(level) ?? [],
      };
    })
    .filter(({ max, unlimited }) => unlimited || max > 0);
}

/** ¿Quedan `amount` usos o puntos? */
export const hasUses = (entry, amount = 1) => Boolean(entry) && (entry.unlimited || entry.left >= amount);

/** Gastados que quedan tras un descanso. */
export function resourcesAfterRest(classIndex, spent, rest, level = 1) {
  if (rest === 'largo') return {};
  // Restauración de hechicero (nivel 20): cuatro puntos por descanso corto.
  if (classIndex === 'sorcerer' && level >= 20) {
    const left = (Number(spent.hechiceria) || 0) - 4;
    return left > 0 ? { hechiceria: left } : {};
  }
  return Object.fromEntries(Object.entries(spent).filter(([key]) => {
    const definition = BY_CLASS[classIndex]?.[key];
    return definition && restOf(definition, level) === 'largo';
  }));
}
