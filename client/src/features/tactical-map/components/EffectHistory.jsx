import { useId } from 'react';
import { useRoom } from '../../../store/socket.js';
import { play } from '../../../lib/sfx/index.js';
import { portraitEffects, tokenStatuses } from '../domain/combatFeedback.js';
import { HudIcon } from '../icons/HudIcon.jsx';

export default function EffectHistory({ children, combatant, hurtKey }) {
  const panelId = useId();
  const events = useRoom((state) => state.recentEffects);
  const recent = portraitEffects(events, combatant);
  const active = tokenStatuses(combatant);
  const latest = recent[0];

  return (
    <>
      <button key={hurtKey} data-hurt={hurtKey > 0} type="button" className="tactical-portrait-frame" popoverTarget={panelId}
        aria-label="Estados y últimos efectos" title="Estados y últimos efectos"
        onClick={() => play('ui.click')}>
        {children}
        <span className="hud-effect-mark" data-tone={latest?.tone}>
          <HudIcon name="turno" />
        </span>
      </button>
      <span className="sr-only" role="status" aria-atomic="true">
        {latest && <span key={latest.id}>{latest.text} {latest.detail}</span>}
      </span>
      <section id={panelId} popover="auto" className="hud-effects tactical-surface"
        onToggle={(event) => event.currentTarget.toggleAttribute('data-open', event.newState === 'open')}
        aria-label="Estados y últimos efectos">
        <header className="flex items-center justify-between gap-2">
          <h3 className="truncate font-display text-gold">{combatant.name}</h3>
          <button type="button" popoverTarget={panelId} popoverTargetAction="hide"
            className="h-9 w-9 shrink-0 text-lg" aria-label="Cerrar efectos">×</button>
        </header>
        {active.length > 0 && (
          <ul className="mb-3 flex flex-wrap gap-1">
            {active.map(({ icon, text, tone }) => {
              const timer = combatant.timedConditions?.find((item) => item.condition === icon);
              return (
                <li key={icon} className="flex items-center gap-1 rounded-sm bg-black/35 px-2 py-1" data-tone={tone}>
                  <HudIcon name={icon} />
                  {icon === 'concentracion' ? combatant.concentration : text}
                  {timer && <span> · {timer.remaining} {timer.remaining === 1 ? 'ronda' : 'rondas'}</span>}
                </li>
              );
            })}
          </ul>
        )}
        <h4 className="mb-1 font-display text-xs tracking-wider text-bone/70">Últimos efectos</h4>
        {!recent.length && <p className="py-2 text-bone/70">Aún no has recibido efectos en esta mesa.</p>}
        <ol>
          {recent.map(({ id, text, tone, detail, round }) => (
            <li key={id} className="flex items-baseline justify-between gap-2 border-t border-gold/15 py-1.5">
              <span>
                <strong data-tone={tone}>{text}</strong>
                {detail && <span className="block text-xs text-bone/80">{detail}</span>}
              </span>
              <small className="shrink-0 text-bone/65">{round != null ? 'Ronda ' + round : 'Exploración'}</small>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
