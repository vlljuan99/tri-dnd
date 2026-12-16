import { useEffect, useRef } from 'react';
import { layer } from '../../../lib/sfx/index.js';
import { worldToGrid } from '../domain/grid.js';
import { fluidTypeAtBoardCell } from '../domain/fluids.js';

const note = (from, to, duration, wave = 'sine', attack = 0.006) => ({ kind: 'tone', from, to, duration, wave, attack });
const wind = (from, to, duration) => ({ kind: 'noise', duration, filter: { from, to, q: 1.4 } });
const bell = (base, duration) => ({ kind: 'chime', base, duration, partials: [1, 2.03, 3.84] });

export function stepSound(map, point) {
  const { col, row } = worldToGrid(point, map.gridSize);
  const surface = fluidTypeAtBoardCell(map, col, row);
  const room = map.rooms.find((r) => col >= r.col && row >= r.row && col < r.col + r.width && row < r.row + r.height);
  if (surface && surface !== 'niebla') layer(wind(460, 4300, 0.31), 0.22, 'ambience');
  else if (/madera|tablones|muelle|taberna|barco/i.test(room?.name)) layer(note(238, 95, 0.2, 'triangle'), 0.26, 'ambience');
  else if (map.terrainStyle === 'natural') layer(wind(780, 210, 0.25), 0.28, 'ambience');
  else layer(bell(185, 0.105), 0.22, 'ambience');
}

const elements = {
  fire: wind(2300, 130, 0.95), cold: bell(1250, 1.3), lightning: wind(6000, 500, 0.45),
  poison: note(360, 92, 0.7, 'triangle'), acid: wind(700, 5000, 0.66),
};

export function playEnding(result) {
  const win = result === 'victoria';
  const phrase = win ? [196, 294, 392, 494, 587] : [220, 196, 146.83, 110];
  phrase.forEach((hz, i) => layer(bell(hz, 1.75), 0.27, 'music', i * 0.15));
}

export function useTableAudio({ map, combat, visuals, spells, hero, bosses, summary }) {
  const seen = useRef(new Set());
  const boss = map.tokens.some((t) => t.visible && t.kind === 'enemigo' && (t.presentedBoss || bosses.includes(t.serverId))
    && combat.combatants.some((c) => c.mapTokenId === t.serverId && c.healthLabel !== 'caído'));
  const danger = hero?.hpCurrent > 0 && hero.hpCurrent <= hero.hpMax / 4;
  const battle = combat.active && combat.combatants.some((c) => c.kind === 'enemigo' && c.healthLabel !== 'caído');

  useEffect(() => {
    const next = new Set();
    for (const v of [...visuals, ...spells]) {
      next.add(v.id);
      if (seen.current.has(v.id)) continue;
      if (v.aim) {
        if (v.floorId === map.floorId) layer(elements[v.element] ?? bell(523, 1), 0.25);
        continue;
      }
      if (!map.tokens.some((t) => t.visible && (v.characterId ? t.characterId === v.characterId : v.mapTokenId && t.serverId === v.mapTokenId))) continue;
      if (v.deflected) layer(bell(865, 0.57), 0.3);
      else if (v.type === 'defense' || v.absorbed) layer(bell(415, 0.8), 0.24);
      else if (v.projectileKind) layer(note(520, 88, 0.19, 'triangle'), 0.23);
      else if (v.type === 'hit' && !v.spell) {
        if (v.timbre === 'metal') layer(bell(495, 0.42), 0.26);
        if (v.timbre === 'grave') layer(note(155, 38, 0.46), 0.33);
      }
    }
    seen.current = next;
  }, [visuals, spells, map]);

  useEffect(() => {
    if (summary) return;
    let beat = 0;
    const phrase = boss && battle ? [73, 110, 78, 110, 73, 147, 110, 98]
      : battle ? [98, 147, 196, 175, 98, 147, 130, 110] : [147, 220, 294, 330, 262, 196, 165, 220];
    const pulse = () => {
      const hz = phrase[beat % phrase.length];
      if (battle || beat % 2 === 0) layer(note(hz, hz, battle ? 0.68 : 2.9, 'triangle', battle ? 0.035 : 0.36), 0.17, 'music');
      if (beat % 4 === 0) layer(note(hz / 2, hz / 2, 2.5, 'sine', 0.21), 0.19, 'music');
      if (battle && beat % 2 === 0) layer(note(123, 45, 0.29), 0.23, 'music');
      if (beat % 8 === 0) layer({ ...wind(290, 610, 4), attack: 1.2 }, 0.14, 'ambience');
      beat++;
    };
    pulse();
    const timer = setInterval(pulse, battle ? (boss ? 328 : 440) : 850);
    return () => clearInterval(timer);
  }, [boss, battle, summary]);

  useEffect(() => {
    if (!danger || summary) return;
    const timer = setInterval(() => {
      layer(note(91, 52, 0.31), 0.29, 'ambience');
      layer(note(84, 48, 0.25), 0.18, 'ambience', 0.18);
    }, 1120);
    return () => clearInterval(timer);
  }, [danger, summary]);
}
