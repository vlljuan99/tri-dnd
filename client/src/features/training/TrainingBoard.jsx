import { useRef, useState } from 'react';
import { creatorArt, creatorArtFallback } from '../../lib/creatorArt.js';
import { cellKey } from '../tactical-map/domain/cells.js';
import { HudIcon } from '../tactical-map/icons/HudIcon.jsx';
import { BRIDGE, GROUND_LABEL, groundAt, START } from './scene.js';
import { tokenAt } from './session.js';

const columns = Array.from({ length: BRIDGE.width }, (_, col) => col);
const rows = Array.from({ length: BRIDGE.height }, (_, row) => row);
const KIND = { pj: 'tú', aliado: 'aliado', enemigo: 'enemigo' };
const STEP = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

function Token({ token, hero, inside }) {
  const art = hero.avatar_path || creatorArt('classes', hero.class_index);
  return (
    <span className="training-token" data-kind={token.kind} data-down={token.hp <= 0 || undefined}>
      {token.kind === 'pj'
        ? <img key={art} src={art} alt="" onError={(event) => {
          const fallback = creatorArtFallback('classes', hero.class_index);
          if (!event.currentTarget.src.endsWith(fallback)) event.currentTarget.src = fallback;
        }} />
        : <HudIcon name={token.hp <= 0 ? 'muerto' : token.kind === 'aliado' ? 'aliado' : 'rival'} />}
      <i className="training-life"><b style={{ width: `${(100 * token.hp) / token.hpMax}%` }} /></i>
      {inside && token.hp > 0 && <em aria-hidden="true">!</em>}
    </span>
  );
}

/**
 * Rejilla del puente. Se recorre con las flechas (una sola parada de Tab) y
 * Intro o Espacio eligen la casilla. `marks` son conjuntos de claves «col,fila».
 */
export default function TrainingBoard({ session, marks, chosen, onPick, label }) {
  const grid = useRef(null);
  const [active, setActive] = useState(START);

  function onKeyDown(event) {
    const step = STEP[event.key];
    if (!step) return;
    event.preventDefault();
    const col = Math.max(0, Math.min(BRIDGE.width - 1, active.col + step[0]));
    const row = Math.max(0, Math.min(BRIDGE.height - 1, active.row + step[1]));
    setActive({ col, row });
    grid.current.querySelector(`[data-cell="${cellKey(col, row)}"]`)?.focus();
  }

  return (
    <div ref={grid} role="grid" aria-label={label} className="training-board" onKeyDown={onKeyDown}
      style={{ '--cols': BRIDGE.width, '--rows': BRIDGE.height }}>
      {rows.map((row) => (
        <div key={row} role="row">
          {columns.map((col) => {
            const key = cellKey(col, row);
            const ground = groundAt(col, row);
            const token = tokenAt(session, { col, row });
            const area = marks.area?.has(key);
            const zone = marks.zone?.has(key);
            const reach = marks.reach?.has(key);
            const name = [
              `Columna ${col + 1}, fila ${row + 1}`,
              token && `${token.name}, ${KIND[token.kind]}, ${token.hp} de ${token.hpMax} PG`,
              GROUND_LABEL[ground],
              reach && 'a tu alcance',
              area && 'dentro del área',
              zone && `zona de ${session.concentration.name}`,
            ].filter(Boolean).join(', ');
            return (
              <button key={key} type="button" role="gridcell" data-cell={key} data-ground={ground} aria-label={name}
                aria-selected={chosen === key} tabIndex={active.col === col && active.row === row ? 0 : -1}
                data-reach={reach || undefined} data-path={marks.path?.has(key) || undefined}
                data-area={area || undefined} data-zone={zone || undefined}
                onClick={() => { setActive({ col, row }); onPick({ col, row }); }}>
                {token && <Token token={token} hero={session.hero} inside={area} />}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
