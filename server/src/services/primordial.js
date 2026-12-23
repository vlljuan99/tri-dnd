import { dragonSizes, footprint, titanScale } from './dragonFootprint.js';
import { breathReady, greatBreath, interruptBreath } from './dragonBreath.js';

// Homebrew exclusivo del encuentro. Los PG del torso son los del combatiente.
export const primordialStats = { hp: 95, ac: 15, speed: 30 };
// Salvaciones e inmunidad, con la forma de una ficha del SRD. Cifras de prueba.
export const primordialMonster = {
  type: 'dragon',
  damage_immunities: ['fire'],
  proficiencies: Object.entries({ str: 8, dex: 2, con: 8, wis: 5 })
    .map(([ability, value]) => ({ value, proficiency: { index: 'saving-throw-' + ability } })),
};

// Cada PJ a partir del primero añade tres cuartos de los PG del duelo, tanto al
// cuerpo como a cada parte. La CA y los ataques no cambian.
export const groupFactor = (players) => 1 + (Math.max(1, Math.min(5, players)) - 1) * .75;

// Las fases avanzan con los PG generales y nunca retroceden. No curan, no
// reparan partes y no cancelan lo que esté preparando.
export const phases = [
  { id: 1, name: 'Despertar', below: 1 },
  { id: 2, name: 'Devastación', below: 2 / 3, note: 'Recupera el gran aliento con 4 o más.' },
  { id: 3, name: 'Furia', below: 1 / 3, note: 'Gana 10 pies de movimiento y 2 de daño, pero su núcleo queda expuesto: CA 13 en el torso.' },
];
export const personalities = ['equilibrado', 'cazador', 'territorial'];

export function reachedPhase(hp, hpMax, current = 1) {
  const now = phases.findLast((phase) => hp <= hpMax * phase.below)?.id ?? 1;
  return Math.max(current, now);
}

const legs = ['frontLeft', 'frontRight', 'hindLeft', 'hindRight'];
const zones = [
  ['torso', 'Torso', 15, null, 10, 'Daño directo al cuerpo'],
  ['head', 'Cabeza', 18, 30, 15, 'Anula mordisco y aliento'],
  ['leftWing', 'Ala izquierda', 13, 14, 4, 'Anula aleteo'],
  ['rightWing', 'Ala derecha', 13, 14, 4, 'Anula aleteo'],
  ...legs.map((id, i) => [id, ['Delantera izq.', 'Delantera der.', 'Trasera izq.', 'Trasera der.'][i],
    14, 12, 6, 'Resta 5 pies de movimiento']),
  ['tail', 'Cola', 14, 18, 5, 'Anula barrido'],
];

export function primordial(row) {
  if (!row?.primordial_parts) return null;
  const wounds = JSON.parse(row.primordial_parts);
  const factor = groupFactor(wounds.group ?? 1);
  const phase = wounds.phase ?? 1;
  const size = dragonSizes[wounds.size] ? wounds.size : 'titanico';
  // Tras estrellarse, todo el cuerpo queda al descubierto.
  const stunned = wounds.fallen > 0;
  const lost = legs.filter(id => wounds[id] === 0).length;
  const parts = zones.map(([id, name, defense, base, tenths, effect]) => {
    const max = base && Math.round(base * factor);
    const hp = max == null ? row.hp_current : wounds[id] ?? max;
    const hpMax = max ?? row.hp_max;
    const open = (id === 'head' && lost >= 2 ? 3 : 0) + (id === 'torso' && phase === 3 ? 2 : 0);
    const ac = defense - open - (stunned ? 2 : 0);
    return { id, name, ac, hp, hpMax, multiplier: tenths / 10, effect,
      state: hp <= 0 ? 'inutilizada' : hp < hpMax ? 'herida' : 'intacta' };
  });
  const actions = [];
  const lostActions = [];
  function add(name, required, geometry, dice, type) {
    const missing = parts.filter(({ id, state }) => required.includes(id) && state === 'inutilizada').map((part) => part.name);
    if (missing.length) {
      lostActions.push({ name, reason: missing.join(' y ') + (missing.length > 1 ? ' inutilizadas' : ' inutilizada') });
      return;
    }
    actions.push({ name, origins: required.length ? required : ['torso'], desc: geometry, attack_bonus: 7,
      damage: [{ damage_dice: phase === 3 ? dice.replace(/\d+$/, (n) => Number(n) + 2) : dice, damage_type: { index: type } }] });
  }
  add('Mordisco', ['head'], 'reach 5 ft', '2d8+4', 'piercing');
  add('Aliento ígneo', ['head'], 'range 40 ft', '2d6+2', 'fire');
  add('Barrido', ['tail'], 'reach 10 ft', '2d6+4', 'bludgeoning');
  add('Aleteo', ['leftWing', 'rightWing'], 'reach 15 ft', '2d6+3', 'thunder');
  add('Embestida', [], 'reach 5 ft', '1d6+3', 'bludgeoning');
  // Sin huella no hay hocico del que salir: las partidas antiguas no lo tienen.
  const flying = !stunned && wounds.leftWing !== 0 && wounds.rightWing !== 0;
  const breath = footprint(wounds.facing) && {
    name: greatBreath.name, ready: breathReady(wounds), cells: wounds.breath?.cells ?? null,
  };
  return {
    breath, facing: wounds.facing, size, phase, wounds, parts, actions, lostActions, stunned,
    group: wounds.group ?? null, personality: wounds.personality ?? 'equilibrado', threat: wounds.threat ?? {},
    speed: primordialStats.speed - lost * 5 + (phase === 3 ? 10 : 0),
    // Con las dos alas útiles vuela al doble de su paso normal.
    flySpeed: flying && footprint(wounds.facing) ? 60 : 0,
    exposed: lost >= 2,
  };
}

export function anatomyView(body, isDm) {
  const pose = footprint(body.facing, body.size);
  return {
    ...(pose && { facing: body.facing, size: body.size, scale: titanScale * dragonSizes[body.size], zones: pose.zones }),
    ...(body.breath && { breath: body.breath }),
    phase: { id: body.phase, ...phases.find(({ id }) => id === body.phase) },
    stunned: body.stunned, exposed: body.exposed, speed: body.speed,
    parts: body.parts.map(({ hp, hpMax, ac, ...part }) => isDm ? { ...part, hp, hpMax, ac } : part),
    attacks: body.actions.map(action => action.name), lostAttacks: body.lostActions,
    ...(isDm && { actions: body.actions, group: body.group, personality: body.personality }),
  };
}

export function strikePart(body, part, amount) {
  const wounds = { ...body.wounds };
  if (part.id !== 'torso') wounds[part.id] = Math.max(0, part.hp - amount);
  // El exceso también se transmite. Multiplicar en décimas evita errores de coma flotante.
  const damage = Math.floor(amount * Math.round(part.multiplier * 10) / 10);
  const interrupted = interruptBreath(wounds);
  return { wounds, damage, interrupted, disabled: part.hp > 0 && wounds[part.id] === 0 };
}
