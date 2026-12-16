// El tracker se actualiza al revelarse los dados. La copia del mapa puede
// tardar más. Una etiqueta pública basta, sin deducir los PG de un rival.
export function lifeState(actor, token) {
  if (actor?.dead) return 'dead';
  if (actor?.dying) return 'dying';
  if (actor?.stable) return 'stable';
  const character = actor ? actor.kind === 'pj' : token?.type === 'player';
  if (!character && actor?.healthLabel) return actor.healthLabel === 'caído' ? 'defeated' : 'up';
  const hp = actor?.hpCurrent ?? token?.hp;
  if (actor?.downed || (Number.isFinite(hp) && hp <= 0)) return character ? 'down' : 'defeated';
  return Number.isFinite(hp) ? 'up' : null;
}

export function lifeChange(before, after, boss) {
  if (!before || !after || before === after) return null;
  if (after === 'up') return { text: 'En pie', tone: 'heal' };
  if (after === 'dead') return { text: 'Ha muerto', tone: 'harm', sound: 'death' };
  if (after === 'stable') return { text: 'Estable', tone: 'heal' };
  if (after === 'dying') return { text: 'Agonizando', tone: 'harm' };
  if (after === 'down') return { text: 'Inconsciente', tone: 'neutral' };
  return boss ? { text: 'Jefe derrotado', sound: 'death', tone: 'gold' }
    : { text: 'Derrotado', sound: 'downed', tone: 'neutral' };
}

const smooth = (t) => t * t * (3 - 2 * t);

// Una peana tumbada de canto se hundiría en el tablero. Se levanta sobre el
// borde, golpea el suelo, rebota y queda plana dentro de la misma casilla.
export function fallPose(age, boss) {
  const t = Math.max(0, Math.min(1, age / (boss ? 850 : 500)));
  const tilt = t < 0.4 ? smooth(t / 0.4) : t < 0.74 ? 1 - ((t - 0.4) / 0.34) ** 2
    : 0.19 * Math.sin(Math.PI * (t - 0.74) / 0.26);
  return { angle: tilt * (boss ? 1.15 : 0.87), progress: smooth(t) };
}
