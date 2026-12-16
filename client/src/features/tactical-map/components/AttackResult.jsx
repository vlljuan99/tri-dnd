import { awaitingDamage } from '../domain/attackFlow.js';

// El resultado ocupa el mismo espacio que la confirmación de movimiento.
// El desglose completo y las opciones manuales del DM siguen a un toque.
export default function AttackResult({ feedback, target, attackLeft, onDetails, onDamage, onClose }) {
  const pending = awaitingDamage(feedback);
  return (
    <div className="hud-context hud-panel hud-walk absolute left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-sm border border-gold/50 bg-night-900 p-2 text-bone shadow-2xl">
      <button className="min-w-0 flex-1 text-left text-xs" onClick={onDetails} aria-label="Ver desglose del ataque">
        <span className="block truncate text-bone/80">{target.name}</span>
        <span role="status" className={feedback.hit ? 'text-gold' : 'text-blood'}>
          {feedback.roll.total} contra CA {feedback.ac} · {feedback.crit ? '¡Crítico!' : feedback.hit ? 'Impacto' : 'Fallo sin daño'}
        </span>
        <span className="block text-bone/70 underline">Ver desglose</span>
      </button>
      {pending ? (
        <button onClick={onDamage} className="rounded-sm bg-blood/90 px-2 text-sm text-bone hover:bg-blood">
          Tirar daño{feedback.crit ? ' crítico' : ''}
        </button>
      ) : (
        <button onClick={attackLeft ? onDetails : () => onClose({ attackFinished: true })}
          className="rounded-sm border border-gold/50 px-2 text-sm text-gold hover:bg-gold/10">
          {attackLeft ? 'Continuar' : 'Listo'}
        </button>
      )}
      {(pending || attackLeft) && (
        <button onClick={() => onClose()} aria-label="Cerrar combate" className="w-8 text-bone/70 hover:text-bone">✕</button>
      )}
    </div>
  );
}
