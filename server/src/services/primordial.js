// Homebrew exclusivo del encuentro. Los PG del torso son los del combatiente.
export const primordialStats = { hp: 95, ac: 15, speed: 30 };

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
  const lost = legs.filter(id => wounds[id] === 0).length;
  const parts = zones.map(([id, name, defense, max, tenths, effect]) => {
    const hp = max == null ? row.hp_current : wounds[id] ?? max;
    const hpMax = max ?? row.hp_max;
    const ac = id === 'head' && lost >= 2 ? defense - 3 : defense;
    return { id, name, ac, hp, hpMax, multiplier: tenths / 10, effect,
      state: hp <= 0 ? 'inutilizada' : hp < hpMax ? 'herida' : 'intacta' };
  });
  const actions = [];
  function add(name, required, geometry, dice, type) {
    if (required.some(id => wounds[id] === 0)) return;
    actions.push({ name, desc: geometry, attack_bonus: 7,
      damage: [{ damage_dice: dice, damage_type: { index: type } }] });
  }
  add('Mordisco', ['head'], 'reach 5 ft', '2d8+4', 'piercing');
  add('Aliento ígneo', ['head'], 'range 40 ft', '2d6+2', 'fire');
  add('Barrido', ['tail'], 'reach 10 ft', '2d6+4', 'bludgeoning');
  add('Aleteo', ['leftWing', 'rightWing'], 'reach 15 ft', '2d6+3', 'thunder');
  add('Embestida', [], 'reach 5 ft', '1d6+3', 'bludgeoning');
  return { wounds, parts, actions, speed: primordialStats.speed - lost * 5, exposed: lost >= 2 };
}

export function anatomyView(body, isDm) {
  return {
    exposed: body.exposed, speed: body.speed,
    parts: body.parts.map(({ hp, hpMax, ac, ...part }) => isDm ? { ...part, hp, hpMax, ac } : part),
    attacks: body.actions.map(action => action.name),
  };
}

export function strikePart(body, part, amount) {
  const wounds = { ...body.wounds };
  if (part.id !== 'torso') wounds[part.id] = Math.max(0, part.hp - amount);
  // El exceso también se transmite. Multiplicar en décimas evita errores de coma flotante.
  const damage = Math.floor(amount * Math.round(part.multiplier * 10) / 10);
  return { wounds, damage, disabled: part.hp > 0 && wounds[part.id] === 0 };
}
