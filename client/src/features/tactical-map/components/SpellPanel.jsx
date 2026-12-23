import { boardSpells, spellAvailability } from '../domain/hud.js';
import { maxAltitude } from '../domain/flight.js';
import DragonAim from './DragonAim.jsx';
import HudSlot, { useSlotKeys } from './HudSlot.jsx';
import { useBoardSpell } from '../hooks/useBoardSpell.js';

const AREA_LABEL = {
  sphere: 'esfera', cone: 'cono', cube: 'cubo', cylinder: 'cilindro', line: 'línea',
};

export default function SpellPanel({
  character, combatant, control, combatActive,
  campaignId,
  selection,
  validation,
  affectedNames, allies, trace,
  busy,
  error,
  onSelect,
  onSlotLevel, onAltitude,
  anatomy,
  onPart, zoneTargets,
  onCast,
  onClose,
}) {
  const { choose, loadingSpell, loadError, setLoadError } = useBoardSpell(campaignId, onSelect);
  const keys = useSlotKeys(!selection);
  const available = boardSpells(character);
  const slots = Object.entries(character?.spells?.slots ?? {}).filter(([, count]) => count > 0);
  const context = { character, combatant, control, combatActive };
  const casting = selection && spellAvailability(selection.data.casting_time, context);

  return (
    <div ref={keys} className={`hud-panel absolute z-30 ${selection ? "hud-context hud-spell-aim left-3" : "hud-context left-1/2 -translate-x-1/2"} w-[22rem] max-w-[calc(100%-1.5rem)] overflow-y-auto rounded-sm border border-violet-300/45 bg-night-900/95 p-3 text-bone shadow-2xl backdrop-blur`}>
      <div className="flex items-center justify-between gap-2">
        <p className="font-display text-sm tracking-wide text-violet-200">{selection?.spell.name || 'Lanzar conjuro'}</p>
        {selection && (
          <button type="button" onClick={() => onSelect(null)} className="ml-auto p-1 text-xs text-violet-100 hover:underline">
            Cambiar
          </button>
        )}
        <button type="button" onClick={onClose} className="size-8 shrink-0 text-bone/80 hover:text-bone" aria-label="Cerrar conjuros">✕</button>
      </div>

      {(loadError || error) && <p role="alert" className="sticky top-0 z-10 bg-night-900 text-xs text-red-200">{loadError || error}</p>}
      {!selection && (
        <>
          <div className="mt-3 space-y-2">
            {slots.length > 0 && (
              <>
                <p className="text-xs text-bone/70">Espacios de la ficha · Sin descuento automático</p>
                <div className="flex flex-wrap gap-3">
                  {slots.map(([level, count]) => {
                    const total = Math.min(20, Number(count));
                    const used = Number(character.spells.slotsUsed?.[level]) || 0;
                    const label = `Nivel ${level} · ${Math.max(0, total - used)} de ${total} espacios`;
                    return (
                      <span key={level} className="flex items-center gap-1 text-xs text-violet-200" role="img" aria-label={label} title={label}>
                        N{level}
                        {Array.from({ length: total }, (_, i) => <i key={i} className={`size-2 rotate-45 border border-violet-300 ${i >= used ? 'bg-violet-300' : ''}`} />)}
                      </span>
                    );
                  })}
                </div>
              </>
            )}
            <div className="hud-pocket">
              {available.map((spell, index) => {
                const order = index + 1;
                const { cost, reason } = spellAvailability(spell.castingTime, context);
                return (
                  <HudSlot key={spell.index} icon={spell.area ? 'area' : 'conjuros'}
                    label={spell.name} shortcut={order <= 9 ? String(order) : null}
                    hint={`${cost} · Apuntar en el tablero`} tone="spell"
                    reason={loadingSpell ? 'Preparando el conjuro…' : reason}
                    onNotice={setLoadError} run={() => choose(spell)}>
                    <small>{Number(spell.level) === 0 ? 'Truco' : `N${spell.level}`} · {cost}</small>
                  </HudSlot>
                );
              })}
            </div>
            {character && available.length === 0 && (
              <p className="text-sm text-bone/45">No hay conjuros preparados.</p>
            )}
          </div>
        </>
      )}

      {selection && (
        <div>
          <p className="text-sm text-bone/90">
            {selection.area && `${AREA_LABEL[selection.area.type] ?? selection.area.type} · ${selection.area.size * 5} pies · `}
            {selection.aim && (selection.area || selection.target)
              ? validation?.ok
                ? affectedNames.length
                  ? `Afecta a ${affectedNames.join(', ')}.`
                  : 'La plantilla no contiene criaturas visibles.'
                : validation?.error
              : selection.area
                ? 'Pulsa una casilla para colocar el centro o elegir la dirección.'
                : 'Elige una criatura en el tablero.'}
          </p>
          {selection.aim && <div className="mt-1 text-xs text-violet-200" role="status">
            <p>{casting.cost} · {Number(selection.spell.level) ? 'Espacio N' + selection.slotLevel + ' · descuento manual' : 'Truco'}</p>
            {trace?.block ? <p className="text-orange-300">{trace.block.label}</p>
              : trace?.cover.length > 0 && <p>Posible cobertura por {trace.cover.join(', ')} · decide el DM</p>}
            {allies?.length > 0 && <p className="font-semibold text-orange-300">Riesgo de fuego amigo · {allies.join(', ')}</p>}
          </div>}
          {!selection.aim && casting.reason && <p role="alert" className="text-sm text-red-200">{casting.reason}</p>}
          {selection.data.attack_type && !selection.area && (
            <DragonAim anatomy={anatomy} value={selection.target?.part ?? 'torso'} onChange={onPart} targets={zoneTargets} locked={busy} />
          )}
          {onAltitude && selection.area && selection.aim && (
            <label className="mt-2 flex items-center gap-2 text-sm text-bone/80">
              Altura del centro
              <select value={selection.aim.altitude ?? 0} onChange={(event) => onAltitude(Number(event.target.value))}
                className="rounded-sm border border-bone/20 bg-night-950 px-2 py-1 text-bone">
                {Array.from({ length: maxAltitude + 1 }, (_, n) => <option key={n} value={n}>{n ? `${n * 5} pies` : 'Suelo'}</option>)}
              </select>
            </label>
          )}
          {selection.aim && (selection.area || selection.target) && <div className="mt-2 flex items-center gap-2">
            {Number(selection.spell.level) > 0 && (
              <label className="flex shrink-0 items-center gap-2 text-sm text-bone/80">
                Nivel
                <select
                  value={selection.slotLevel}
                  onChange={(event) => onSlotLevel(Number(event.target.value))}
                  className="rounded-sm border border-bone/20 bg-night-950 px-2 py-1 text-bone"
                >
                  {Array.from({ length: 10 - Number(selection.spell.level) }, (_, index) => Number(selection.spell.level) + index).map((level) => (
                    <option key={level} value={level}>{level}</option>
                  ))}
                </select>
              </label>
            )}
            <button
              type="button"
              title={casting.reason || casting.cost}
              disabled={busy || Boolean(casting.reason) || !selection.aim || !validation?.ok || (!selection.area && !selection.target)}
              onClick={onCast}
              className="flex-1 rounded-sm bg-violet-200 px-3 py-2 font-display text-sm text-night-950 hover:bg-violet-100 disabled:opacity-35"
            >
              {busy ? 'Resolviendo…' : casting.reason || 'Lanzar'}
            </button>
          </div>}
        </div>
      )}
    </div>
  );
}
