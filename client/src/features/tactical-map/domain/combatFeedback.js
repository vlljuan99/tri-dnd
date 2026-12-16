import { conditionLabel } from './conditions.js';

const defenses = {
  immunity: 'Inmunidad',
  vulnerability: 'Vulnerabilidad',
  resistance: 'Resistencia',
  cancelled: 'Defensas anuladas',
};

// Solo lo que ha afectado al retrato actual, en orden de llegada. No
// buscamos nombres de atacantes ausentes ni reconstruimos PG a partir del daño.
export function portraitEffects(events, combatant) {
  if (!combatant) return [];
  return events.filter((event) => {
    if (combatant.characterId) return event.characterId === combatant.characterId;
    if (combatant.mapTokenId) return event.mapTokenId === combatant.mapTokenId;
    return combatant.id != null && event.combatantId === combatant.id;
  }).slice(0, 6).map((event) => {
    let caption = combatCaption(event);
    if (event.type === 'hit') caption = { text: event.critical ? 'Impacto crítico' : 'Impacto recibido', tone: 'harm' };
    if (event.type === 'miss') caption = { text: 'Ataque evitado', tone: 'neutral' };
    if (event.type === 'damage' && caption.text.startsWith('−')) caption.text += ' de daño';
    return { id: event.id, round: event.round, ...caption };
  });
}

export function shielded(visual) {
  return visual.type === 'defense' || (visual.type === 'damage' &&
    typeof visual.absorbed === 'number' && visual.absorbed > 0 && visual.absorbed === visual.value);
}

// Los PG temporales del grupo ya son públicos. En los marcadores el servidor
// solo confirma si hubo absorción, sin revelar el reparto del daño.
export function combatCaption(visual) {
  if (visual.type === 'heal') return { text: '+' + visual.value + ' PG', tone: 'heal' };
  if (visual.type === 'hit') return visual.critical ? { text: '¡Crítico!', tone: 'gold' } : null;
  if (visual.type === 'miss') return visual.deflected
    ? { text: 'Desviado', detail: 'Sin daño', tone: 'ward' }
    : { text: 'Fallo', tone: 'neutral' };
  if (visual.type === 'status') return { text: visual.text, tone: visual.tone };
  if (!['damage', 'defense'].includes(visual.type)) {
    return visual.text ? { text: visual.text, tone: 'gold' } : null;
  }
  const reasons = (visual.defenses ?? []).map((key) => defenses[key]).filter(Boolean);
  if (visual.save === 'half') reasons.unshift('Salvación · mitad de daño');
  if (visual.type === 'defense') {
    const text = visual.save === 'avoid' ? '¡Salvación!' : reasons.shift() ?? '¡Protegido!';
    return { text, detail: [...reasons, 'Sin daño'].join(' · '), tone: 'ward' };
  }
  const amount = typeof visual.absorbed === 'number' ? visual.absorbed : 0;
  if (visual.absorbed) reasons.push(amount ? '−' + amount + ' PG temporales' : 'PG temporales');
  if (visual.healthLabel) reasons.push(visual.healthLabel);
  const blocked = shielded(visual);
  return {
    text: blocked ? 'Absorbido' : visual.absorbed === true ? visual.value + ' de daño' : '−' + (visual.value - amount),
    detail: reasons.join(' · '),
    tone: blocked ? 'ward' : visual.critical ? 'gold' : 'harm',
  };
}

export function tokenStatuses(entry) {
  // La marca de caída ya identifica al inconsciente que agotó sus PG.
  if (!entry) return [];
  const statuses = (entry.conditions ?? []).filter((name) =>
    name !== 'inconsciente' || !(entry.downed || entry.healthLabel === 'caído' || entry.hpCurrent === 0)
  ).map((name) => ({
    icon: name, text: conditionLabel(name), tone: name === 'envenenado' ? 'poison' : 'harm',
  }));
  if (entry.concentration) statuses.push({ icon: 'concentracion', text: 'Concentración', tone: 'arcane' });
  if (entry.stance === 'esquivar') statuses.push({ icon: 'esquivar', text: 'Esquivando', tone: 'ward' });
  if (entry.stance === 'destrabarse') statuses.push({ icon: 'destrabarse', text: 'Destrabado', tone: 'ward' });
  if (entry.dashed) statuses.push({ icon: 'correr', text: 'Corriendo', tone: 'gold' });
  if (entry.helpFrom) statuses.push({ icon: 'ayudar', text: 'Con ayuda', tone: 'gold' });
  return statuses;
}

// Se compara solo la misma criatura entre dos instantáneas de la partida.
// Volver a entrar, añadir una ficha o refrescar su temporizador no genera avisos.
export function statusChanges(previous, current) {
  const before = new Map(previous.combatants.map((entry) => [entry.id, entry]));
  const events = [];
  for (const entry of current.combatants) {
    const last = before.get(entry.id);
    if (!last ||
        entry.characterId !== last.characterId || entry.mapTokenId !== last.mapTokenId) continue;
    const target = entry.characterId ? { characterId: entry.characterId }
      : entry.mapTokenId ? { mapTokenId: entry.mapTokenId } : { combatantId: entry.id };
    const prior = tokenStatuses(last);
    const next = tokenStatuses(entry);
    for (const status of next) {
      if (!prior.some((s) => s.icon === status.icon)) events.push({ type: 'status', ...target, ...status });
    }
    for (const status of prior) {
      if (next.some((s) => s.icon === status.icon)) continue;
      if (status.icon === 'concentracion') {
        events.push({ type: 'status', ...target, text: 'Fin de concentración', tone: 'arcane' });
      } else if (last.conditions?.includes(status.icon)) {
        events.push({ type: 'status', ...target, text: 'Ya no está ' + status.text.toLowerCase(), tone: 'heal' });
      }
    }
  }
  return events;
}
