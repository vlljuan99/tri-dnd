import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useBoardReducedMotion } from '../hooks/useBoardReducedMotion.js';
import { playEnding } from '../hooks/useTableAudio.js';
import RewardChest from './RewardChest.jsx';
import { useRoom } from '../../../store/socket.js';

// Resumen de combate (Fase 4, añadido): al acabar, quién hizo cuánto daño,
// críticos y pifias, quién dio el golpe final y quién cayó. Los números de los
// enemigos solo llegan al DM (los filtra el servidor).

function Fila({ entry }) {
  return (
    <tr className="border-t border-bone/10">
      <td className="py-1 pr-2">{entry.name}</td>
      <td className="py-1 text-right font-mono">{entry.damage}</td>
      <td className="py-1 text-right font-mono text-emerald-300">{entry.recovered || '—'}</td>
      <td className="py-1 text-right font-mono text-gold">{entry.crits || '—'}</td>
      <td className="py-1 text-right font-mono text-blood">{entry.fumbles || '—'}</td>
    </tr>
  );
}

function Tabla({ title, rows }) {
  if (!rows?.length) return null;
  return (
    <div className="mt-3">
      <p className="font-display text-[0.65rem] uppercase tracking-widest text-bone/50">{title}</p>
      <table className="mt-1 w-full text-sm">
        <thead>
          <tr className="text-[0.6rem] uppercase tracking-wider text-bone/40">
            <th className="text-left font-normal">Quién</th>
            <th className="text-right font-normal">Daño</th>
            <th className="text-right font-normal">PG recuperados</th>
            <th className="text-right font-normal">Críticos</th>
            <th className="text-right font-normal">Pifias</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((entry) => (
            <Fila key={entry.name} entry={entry} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function CombatSummary() {
  const summary = useRoom((s) => s.combatSummary);
  const clear = useRoom((s) => s.clearCombatSummary);
  const finisher = useRoom((s) => s.finisherRequest);
  const reducir = useBoardReducedMotion();
  const [shown, show] = useState(null);
  useEffect(() => {
    if (!summary || finisher) return;
    const timer = setTimeout(() => {
      show(summary);
      if (['victoria', 'derrota'].includes(summary.result)) playEnding(summary.result);
    }, reducir ? 0 : Math.max(0, 1550 - (Date.now() - summary.key)));
    return () => clearTimeout(timer);
  }, [summary, finisher, reducir]);
  if (!summary || finisher || shown !== summary) return null;
  const lost = summary.result === 'derrota';
  const heading = lost ? 'Derrota' : summary.result === 'victoria' ? 'Victoria' : 'Fin del combate';
  const mvp = summary.party?.[0]?.damage > 0 ? summary.party[0] : null;

  return (
    <div className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center bg-night-950/80 p-4 backdrop-blur-sm">
      <motion.div
        key={summary.key}
        role="dialog"
        aria-label="Resumen del combate"
        onClick={(event) => event.stopPropagation()}
        initial={reducir ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-h-[85vh] w-[min(92vw,31rem)] overflow-y-auto rounded-md border border-gold/40 bg-night-900 p-4 text-bone shadow-2xl"
      >
        <p className="font-display text-[0.65rem] uppercase tracking-[0.3em] text-gold/70">
          Fin del combate{summary.rounds ? ` · ${summary.rounds} ${summary.rounds === 1 ? 'ronda' : 'rondas'}` : ''}
        </p>
        <motion.h2 initial={reducir ? false : { opacity: 0, scale: 1.18 }} animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.48 }} className={'my-3 border-y py-4 text-center font-display text-3xl uppercase tracking-widest ' +
            (lost ? 'border-red-300/30 bg-red-950/50 text-red-200' : 'border-gold/40 bg-gradient-to-r from-transparent via-amber-900/40 to-transparent text-gold')}>
          {heading}
        </motion.h2>
        {summary.drops?.length > 0 && <RewardChest drops={summary.drops} recipients={summary.recipients} />}
        {mvp && (
          <p className="mt-2 text-sm text-bone/80">
            Mayor daño tirado · <strong className="text-gold">{mvp.name}</strong> ({mvp.damage})
          </p>
        )}
        {summary.party?.map((entry) => {
          const blows = summary.finalBlows.filter((item) => item.by === entry.name).length;
          const feat = blows ? blows + (blows === 1 ? ' golpe final' : ' golpes finales')
            : entry.crits ? 'Impacto crítico' : entry.recovered ? 'Recuperó ' + entry.recovered + ' PG' : null;
          return feat && <p key={entry.name} className="mt-1 text-sm text-bone/80">{entry.name} · {feat}</p>;
        })}
        <Tabla title="El grupo" rows={summary.party} />
        <Tabla title="Enemigos (solo lo ves tú)" rows={summary.enemies} />
        {summary.finalBlows?.length > 0 && (
          <div className="mt-3">
            <p className="font-display text-[0.65rem] uppercase tracking-widest text-bone/50">Golpes finales</p>
            <ul className="mt-1 space-y-0.5 text-sm">
              {summary.finalBlows.map((blow, index) => (
                <li key={`${blow.by}-${blow.target}-${index}`}>
                  <span className="text-gold">{blow.by}</span> → {blow.target}
                </li>
              ))}
            </ul>
          </div>
        )}
        {summary.fallen?.length > 0 && (
          <p className="mt-3 text-sm text-blood/90">Cayeron: {summary.fallen.join(', ')}</p>
        )}
        <button
          type="button"
          autoFocus
          onClick={clear}
          className="mt-4 w-full rounded-sm bg-gold py-1.5 font-display tracking-wider text-night-950 hover:bg-gold/90"
        >
          Volver a explorar
        </button>
      </motion.div>
    </div>
  );
}
