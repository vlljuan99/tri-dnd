import { boardSpells, spellAvailability } from '../domain/hud.js';
import { maxAltitude } from '../domain/flight.js';
import SpellSlots from '../../../components/SpellSlots.jsx';
import { slotLevels } from '../../../lib/spellSlots.js';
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
  const context = { character, combatant, control, combatActive };
  const casting = selection && spellAvailability(selection.data.casting_time, context, selection.spell.level);
  const levels = selection ? slotLevels(character?.spell_slots, selection.spell.level) : [];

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
            {character && (character.spell_slots
              ? <SpellSlots slots={character.spell_slots} />
              : available.some((spell) => Number(spell.level) > 0) && <p className="text-xs text-bone/70">Esta ficha lanza sin límite de espacios.</p>)}
            <div className="hud-pocket">
              {available.map((spell, index) => {
                const order = index + 1;
                const { cost, reason } = spellAvailability(spell.castingTime, context, spell.level);
                return (
                  <HudSlot key={spell.index} icon={spell.heals ? 'curar' : spell.area ? 'area' : 'conjuros'}
                    label={spell.name} shortcut={order <= 9 ? String(order) : null}
                    hint={`${cost} · ${spell.heals ? 'Curar a tu grupo' : 'Apuntar en el tablero'}`} tone="spell"
                    reason={loadingSpell ? 'Preparando el conjuro…' : reason}
                    onNotice={setLoadError} run={() => choose(spell, character)}>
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
                  ? `${selection.spell.heals ? 'Cura' : 'Afecta'} a ${affectedNames.join(', ')}.`
                  : selection.spell.heals ? 'No hay heridos de tu grupo ahí.' : 'La plantilla no contiene criaturas visibles.'
                : validation?.error
              : selection.area
                ? 'Pulsa una casilla para colocar el centro o elegir la dirección.'
                : selection.spell.heals ? 'Elige a quién curar en el tablero. También puedes ser tú.' : 'Elige una criatura en el tablero.'}
          </p>
          {selection.aim && <div className="mt-1 text-xs text-violet-200" role="status">
            <p>{casting.cost} · {Number(selection.spell.level) ? `Gasta un espacio de nivel ${selection.slotLevel}` : 'Truco'}</p>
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
            {levels.length > 1 && (
              <label className="flex shrink-0 items-center gap-2 text-sm text-bone/80">
                Nivel
                <select
                  value={selection.slotLevel}
                  onChange={(event) => onSlotLevel(Number(event.target.value))}
                  className="rounded-sm border border-bone/20 bg-night-950 px-2 py-1 text-bone"
                >
                  {levels.map((level) => (
                    <option key={level} value={level}>{level}</option>
                  ))}
                </select>
              </label>
            )}
            <button
              type="button"
              title={casting.reason || casting.cost}
              disabled={busy || Boolean(casting.reason) || !selection.aim || !validation?.ok || (selection.spell.heals && !affectedNames.length) || (!selection.area && !selection.target)}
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
