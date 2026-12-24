import StatTooltip from '../../../components/StatTooltip.jsx';

function Chip({ stat, label, spent }) {
  return (
    <StatTooltip stat={stat} className="tactical-resource">
      <span aria-hidden="true" className={`tactical-resource-dot ${spent ? 'is-spent' : ''}`} />
      <span className={spent ? 'line-through opacity-60' : ''}>{label}</span>
      <span className="sr-only">{spent ? 'gastada' : 'disponible'}</span>
    </StatTooltip>
  );
}

export default function TurnResources({ combatant, control }) {
  const { remaining, budget, move } = control;
  const blocked = ['condiciones', 'inconsciente'].includes(move.reason);
  const segments = Math.min(12, budget);
  return (
    <div className="tactical-resources">
      {budget != null && (
        <StatTooltip stat="mov" term="Movimiento" className="hud-movement"
          desc={move.message || `Te quedan ${remaining * 5} de ${budget * 5} pies.${combatant.dashed ? ' Incluye Correr.' : ''}`}>
          <span>{blocked ? 'Inmóvil' : `${remaining * 5} pies`}</span>
          <span className="hud-steps" aria-hidden="true">
            {Array.from({ length: segments }, (_, index) => (
              <i key={index} data-spent={blocked || index * budget >= remaining * segments}
                data-dash={combatant.dashed && index >= segments / 2} />
            ))}
          </span>
        </StatTooltip>
      )}
      {combatant.attacksLeft > 0
        ? <Chip stat="accion" label={combatant.attacksLeft === 1 ? 'Queda 1 ataque' : `Quedan ${combatant.attacksLeft} ataques`} />
        : <Chip stat="accion" label="Acción" spent={combatant.actionUsed} />}
      <Chip stat="adicional" label="Adicional" spent={combatant.bonusUsed} />
      <Chip stat="reaccion" label="Reacción" spent={combatant.reactionAvailable === false} />
    </div>
  );
}
