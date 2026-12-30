import { useEffect, useState } from 'react';
import StatTooltip from '../../../components/StatTooltip.jsx';
import { play } from '../../../lib/sfx/index.js';
import { HOTBAR_KEYS, weaponKey } from '../domain/shortcuts.js';
import { rangeLabel, targetRangeState } from '../domain/weaponSlots.js';
import { onHotbar, rageText, resourceReason, usesLabel, usesText } from '../domain/classResources.js';
import { flurryOnly } from '../domain/attackFlow.js';
import { boardSpells, usableItems, vitality } from '../domain/hud.js';
import { turnHelp } from '../domain/turnHelp.js';
import { HudIcon, ConditionIcon } from '../icons/HudIcon.jsx';
import HudSlot, { useSlotKeys } from './HudSlot.jsx';
import TurnResources from './TurnResources.jsx';
import TurnHelp, { TurnHelpToggle, useTurnHelp } from './TurnHelp.jsx';
import EffectHistory from './EffectHistory.jsx';
import './tactical-hud.css';

const SHORT_NAMES = {
  'segundo-aliento': 'Aliento', oleada: 'Oleada', furia: 'Furia', ki: 'Ki', inspiracion: 'Inspirar', canalizar: 'Canalizar', imposicion: 'Manos',
  hechiceria: 'Hechicería', 'recuperacion-arcana': 'Recuperar', 'forma-salvaje': 'Bestia',
};

function DeathSaveDots({ saves }) {
  return (
    <span
      className="flex items-center gap-1"
      title={`Salvaciones de muerte: ${saves?.successes ?? 0} éxitos, ${saves?.failures ?? 0} fallos`}
    >
      {[0, 1, 2].map((i) => (
        <span
          key={`s${i}`}
          className={`h-2 w-2 rounded-full ${i < (saves?.successes ?? 0) ? 'bg-moss' : 'bg-night-950 ring-1 ring-moss/40'}`}
        />
      ))}
      <span className="mx-0.5 text-bone/30">·</span>
      {[0, 1, 2].map((i) => (
        <span
          key={`f${i}`}
          className={`h-2 w-2 rounded-full ${i < (saves?.failures ?? 0) ? 'bg-blood' : 'bg-night-950 ring-1 ring-blood/40'}`}
        />
      ))}
    </span>
  );
}


export default function PlayerHud({
  token, combatant, control, combatActive, isMyTurn, round, character, characterId,
  canSeeNotes, canSearchTraps, searching, onSearchTraps, canHelp, weapons = [],
  aimingWeaponId, onAimWeapon, target, onEndTurn, onSpecialAction, onDeathSave, onClassResource, resourceOpen,
  onOpenSheet, onOpenInventory, onOpenSpells, onOpenNotes, notice, onNotice,
  hurtKey, panelOpen, shortcutsEnabled, hasToken, characterError,
}) {
  const keys = useSlotKeys(shortcutsEnabled && Boolean(token));
  const help = useTurnHelp();
  // Último botón apagado que se pulsó: la ayuda lo explica mientras siga apagado
  const [asked, setAsked] = useState(null);
  useEffect(() => setAsked(null), [isMyTurn, round]);
  useEffect(() => { if (aimingWeaponId) setAsked(null); }, [aimingWeaponId]);
  if (!token) return null;
  const hp = combatant?.hpCurrent ?? token.hp;
  const max = combatant?.hpMax ?? token.hpMax;
  const temp = combatant?.hpTemp ?? 0;
  const ratio = Number.isInteger(hp) && max > 0 ? Math.min(1, Math.max(0, hp / max)) : null;
  const state = vitality(combatant, ratio);
  const shield = character?.inventory?.find((item) => item.slot === 'escudo');
  const dead = state === 'muerto';
  const stateLabel = dead && combatant.kind === 'enemigo' ? 'derrotado' : state;
  const gated = combatActive && combatant;
  const act = control.act;
  const down = act.reason === 'inconsciente';
  const missingToken = hasToken ? null : 'Tu personaje no está en esta planta.';
  const blocked = !gated ? 'La mesa está en modo libre. No hay turnos que gastar.' : act.message;
  const spells = boardSpells(character);
  const items = usableItems(character?.inventory);
  const weapon = weapons.find((w) => w.id === aimingWeaponId);
  const range = weapon && target
    ? targetRangeState(target.distance, weapon.geometry, { lineOfSight: target.lineOfSight, height: target.height }) : null;

  function special(key, label, active, hint) {
    return {
      key, label, active, hint, tone: 'action', used: active, cost: 'accion',
      reason: active ? 'Ya está activa este turno.' : blocked ||
        (key === 'ayudar' && !canHelp ? 'No hay aliados a quienes ayudar.' : null),
      run: () => onSpecialAction(key),
    };
  }

  const slots = [
    ...weapons.slice(0, 4).map((w, index) => ({
      key: `arma-${w.id}`, shortcut: weaponKey(index), label: w.name,
      caption: w.unarmed ? 'Puño' : w.name,
      icon: w.unarmed ? 'desarmado' : w.geometry.ranged ? 'distancia' : 'melee',
      active: w.id === aimingWeaponId, tone: 'weapon', cost: 'accion',
      hint: `${rangeLabel(w.geometry)} · ${w.attackBonus >= 0 ? '+' : ''}${w.attackBonus} al ataque · ${w.damageLabel}. Elige un objetivo.`,
      reason: missingToken || control.attack.message || (!w.unarmed && flurryOnly(combatant) ? 'La Ráfaga es solo con golpes desarmados.' : null),
      run: () => onAimWeapon(w.id),
    })),
    special('correr', 'Correr', Boolean(combatant.dashed), 'Gasta la acción para ganar movimiento.'),
    special('esquivar', 'Esquivar', combatant.stance === 'esquivar', 'Gasta la acción para esquivar ataques.'),
    special('destrabarse', 'Destrabar', combatant.stance === 'destrabarse', 'Gasta la acción para moverte sin provocar ataques de oportunidad.'),
    combatant.kind !== 'enemigo' && special('ayudar', 'Ayudar', false, 'Gasta la acción para dar ventaja a un aliado.'),
    // Los usos los lleva la ficha. Indomable no se pulsa: aparece al fallar una salvación.
    ...(character?.class_resources ?? []).filter((entry) => onHotbar(entry, gated)).map((entry, index) => {
      const raging = entry.key === 'furia' && combatant.raging;
      return {
        key: entry.key, shortcut: HOTBAR_KEYS[`clase-${index + 1}`], label: raging ? 'En furia' : entry.label,
        caption: raging ? 'En furia' : SHORT_NAMES[entry.key], tone: 'action', count: usesLabel(entry), cost: entry.cost,
        active: raging || resourceOpen === entry.key, used: !entry.unlimited && !entry.left && !raging,
        hint: `${usesText(entry)}. ${raging ? `${rageText(combatant.rageRounds)} Pulsa para dejarla.` : entry.hint}`,
        reason: resourceReason(entry, { gated, act, combatant, hp, max }),
        run: () => onClassResource(entry),
      };
    }),
    character?.inspiration_die && {
      key: 'inspiracion-recibida', label: 'Usar inspiración', caption: 'Inspirado', tone: 'spell', count: `1d${character.inspiration_die}`,
      hint: `Tira 1d${character.inspiration_die} y súmalo a un ataque, prueba o salvación.`, run: () => onClassResource({ key: 'inspiracion-recibida' }),
    },
    canSearchTraps && {
      key: 'buscar', label: 'Buscar trampas', caption: 'Buscar', tone: 'action', cost: 'accion',
      reason: searching ? 'Buscando…' : act.message, hint: 'Usa Percepción para buscar trampas.', run: onSearchTraps,
    },
    characterId && {
      key: 'conjuros', label: 'Conjuros', tone: 'spell',
      reason: missingToken || characterError || (!character ? 'Cargando la ficha…' : !spells.length ? 'Sin conjuros preparados que se lancen en la mesa.' : null),
      hint: 'Elige un truco o conjuro preparado.', active: panelOpen === 'spells', run: onOpenSpells,
    },
    characterId && {
      key: 'inventario', label: 'Inventario', caption: 'Equipo', tone: 'gear',
      hint: items.length ? `Abrir equipo · ${items.length} tipos de objeto para usar` : 'Abre tu equipo y mochila.',
      reason: missingToken, active: panelOpen === 'inventory', run: onOpenInventory,
    },
    characterId && { key: 'ficha', label: 'Ficha', hint: 'Consulta tu ficha completa.', run: onOpenSheet },
    canSeeNotes && { key: 'notas', label: 'Notas', hint: 'Tus notas privadas.', run: onOpenNotes },
  ].filter(Boolean);
  const helped = gated && combatant.kind === 'pj';

  return (
    <div className="tactical-hud" ref={keys} data-turn={isMyTurn ? 'propio' : 'espera'} data-vital={state}>
      {notice?.message ? (
        <div key={notice.id} role="alert" className="hud-notice">{notice.message}</div>
      ) : weapon && (
        <div className="hud-notice" data-range={range?.state ?? 'apuntando'}>
          {weapon.name} · {range ? `${target.name} a ${target.distance * 5} pies · ${range.label}` : 'Elige un objetivo · Esc para cancelar'}
        </div>
      )}

      {helped && help.open && (
        <TurnHelp help={turnHelp({
          combatant, control, isMyTurn, weapon, target, range,
          slot: slots.find((slot) => slot.key === asked && slot.reason),
        })} />
      )}

      <div className="tactical-hud-identity">
        <EffectHistory combatant={combatant} hurtKey={hurtKey}>
          {token.imageUrl ? <img src={token.imageUrl} alt="" /> :
            <HudIcon name={combatant.kind === 'enemigo' ? 'rival' : 'aliado'} />}
          {combatant.dead && <span className="hud-skull"><HudIcon name="muerto" /></span>}
        </EffectHistory>
        <div className="min-w-0 flex-1">
          <div className="tactical-eyebrow">
            {state !== 'normal' && <strong>{stateLabel} · </strong>}
            {gated ? `Ronda ${round} · ${isMyTurn ? 'Tu turno' : 'En espera'}` : 'Exploración'}
          </div>
          <div className="flex items-center justify-between gap-1">
            <span className="tactical-hud-name truncate font-display" title={token.name}>{token.name}</span>
            {combatant.ac != null && (
              <StatTooltip stat="ca" className="tactical-armor">
                {shield && <span title={shield.name}><HudIcon name="esquivar" /></span>}
                CA {combatant.ac}
              </StatTooltip>
            )}
          </div>
          {ratio != null && (
            <StatTooltip stat="hp" className="tactical-vitals">
              <span className="tactical-hp-track">
                <span className="hud-ghost" style={{ width: `${ratio * 100}%` }} />
                <span className="tactical-hp-fill" style={{ width: `${ratio * 100}%` }} />
                {temp > 0 && <span className="hud-temp" style={{ width: `${Math.min(1, temp / max) * 100}%` }} />}
              </span>
              <span>{hp}/{max} PG {temp > 0 && <b title="PG temporales">+{temp}</b>}</span>
            </StatTooltip>
          )}
          <div className="hud-conditions">
            {combatant.concentration && <span title={`Concentración · ${combatant.concentration}`}><HudIcon name="concentracion" /></span>}
            {combatant.stable && <span title="Estabilizado"><HudIcon name="estable" /></span>}
            {combatant.conditions?.filter((name) => !dead || name !== 'inconsciente').map((name) => (
              <ConditionIcon key={name} name={name} timer={combatant.timedConditions?.find((t) => t.condition === name)} />
            ))}
            {combatant.dying && <DeathSaveDots saves={combatant.deathSaves} />}
          </div>
        </div>
      </div>

      <div className="tactical-hud-actions">
        {gated && !down && <TurnResources combatant={combatant} control={control} />}
        <div className="tactical-action-row">
          {slots.filter((slot) => !down || ['ficha', 'notas'].includes(slot.key)).map(({ key, count, cost, ...slot }) => (
            <HudSlot key={key} icon={key} shortcut={HOTBAR_KEYS[key]} {...slot}
              onNotice={(reason) => { setAsked(key); onNotice(reason); }}
              run={() => { setAsked(null); slot.run(); }}>
              {count && <small>{count}</small>}
            </HudSlot>
          ))}
        </div>
      </div>

      {gated && (
        <div className="tactical-hud-turn">
          {combatant.dying && isMyTurn && !combatant.deathSaveRolled && (
            <button type="button" className="hud-save" onClick={onDeathSave}>Tirar salvación</button>
          )}
          {isMyTurn ? (
            <button type="button" aria-label="Terminar turno" aria-keyshortcuts="Space"
              data-shortcut={HOTBAR_KEYS.terminarTurno} title="Terminar turno · Espacio"
              className="tactical-end-turn" onClick={() => { play('ui.click'); onEndTurn(); }}>
              <HudIcon name="turno" />
              <span>Terminar turno<kbd>Espacio</kbd></span>
            </button>
          ) : <span className="hud-wait">{dead ? stateLabel : 'Esperando turno'}</span>}
          {helped && <TurnHelpToggle open={help.open} onToggle={help.toggle} />}
        </div>
      )}
    </div>
  );
}
