import { useLayoutEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
import { HudIcon } from '../../features/tactical-map/icons/HudIcon.jsx';
import { DAMAGE_TYPE_NAMES } from '../../lib/dnd.js';
import { availableSlotsFor, SLOT_LABELS } from '../../lib/equipment.js';
import { backpack, equipmentSlots, itemFinish, itemIcon } from '../../lib/sheetView.js';
import { useRoom } from '../../store/socket.js';
import EquipDialog from './EquipDialog.jsx';
import LoadoutFavorites from './LoadoutFavorites.jsx';

const SLOT_ICON = { 'mano-principal': 'melee', 'mano-secundaria': 'desarmado', armadura: 'armadura', escudo: 'esquivar' };
const FINISHES = [
  ['magical', 'Mágica'],
  ['silvered', 'Plateada'],
  ['adamantine', 'Adamantina'],
];

function describe(item) {
  if (item.weapon) {
    return [item.weapon.damageDice, DAMAGE_TYPE_NAMES[item.weapon.damageType]].filter(Boolean).join(' ');
  }
  if (item.armor?.category === 'Shield') return `+${item.armor.base} CA`;
  if (item.armor) {
    const limit = Number.isFinite(item.armor.maxBonus) ? ` (máx +${item.armor.maxBonus})` : '';
    return `CA ${item.armor.base}${item.armor.dexBonus ? ` + DES${limit}` : ''}`;
  }
  return '';
}

function ItemIcon({ item }) {
  const finish = itemFinish(item);
  return <span className={`sheet-icon${finish ? ` is-${finish}` : ''}`}><HudIcon name={itemIcon(item)} /></span>;
}

function WeaponFinish({ item, readOnly, onUpdate }) {
  if (!item.weapon) return null;
  const chosen = FINISHES.filter(([property]) => item.weapon[property]).map(([, label]) => label);
  if (readOnly) return chosen.length > 0 && <small className="sheet-finish">{chosen.join(' · ')}</small>;
  return (
    <details className="sheet-finish">
      <summary>{chosen.join(' · ') || 'Acabado'}</summary>
      {FINISHES.map(([property, label]) => (
        <label key={property}>
          <input type="checkbox" className="sheet-gem" checked={Boolean(item.weapon[property])}
            onChange={(event) => onUpdate(item.id, { weapon: { ...item.weapon, [property]: event.target.checked } })} />
          {label}
        </label>
      ))}
    </details>
  );
}

function Quantity({ item, readOnly, onUpdate }) {
  return (
    <label className="sheet-qty">
      <span aria-hidden="true">×</span>
      <input type="number" min={1} max={999} value={item.qty} disabled={readOnly} aria-label={`Cantidad de ${item.name}`}
        onChange={(event) => onUpdate(item.id, { qty: Math.max(1, parseInt(event.target.value, 10) || 1) })} />
    </label>
  );
}

export default function EquipmentPanel({ char, readOnly, beforeEquip, onEquipped, onUpdate, onRemove, privateBackpack = false }) {
  const { inventory } = char;
  const root = useRef(null);
  const moved = useRef(null);
  const stored = backpack(inventory);
  const [request, setRequest] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // En combate cambiar de equipo cuesta: se enseña antes de gastarlo.
  const inCombat = useRoom((s) => s.campaignId === char.campaign_id && s.combat.active
    && s.combat.combatants.some((entry) => entry.characterId === char.id));

  // El objeto cambia de sitio en el DOM al equiparlo: el foco lo acompaña y la
  // página solo se mueve si hace falta para verlo.
  useLayoutEffect(() => {
    if (!moved.current) return undefined;
    const id = moved.current;
    moved.current = null;
    const frame = requestAnimationFrame(() => {
      const target = root.current?.querySelector(`[data-item="${CSS.escape(id)}"]`);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [inventory]);

  function done(character, itemId) {
    moved.current = itemId;
    setRequest(null);
    setError('');
    onEquipped(character);
  }

  async function equip(item, slot) {
    setError('');
    if (inCombat) return setRequest({ item, slot });
    if (busy) return undefined;
    setBusy(true);
    try {
      await beforeEquip?.();
      const { character } = await api(`/characters/${char.id}/equipo`, { method: 'POST', body: { itemId: item.id, slot } });
      done(character, item.id);
    } catch (e) {
      setError(e.message || 'No se pudo equipar.');
    } finally {
      setBusy(false);
    }
    return undefined;
  }

  return (
    <div ref={root} className="sheet-gear">
      {error && <p role="alert" className="interior-error sheet-gear-error">{error}</p>}
      <ul className="sheet-slots" aria-label="Equipo en uso">
        {equipmentSlots(inventory).map(({ slot, label, item, takenBy }) => (
          <li key={slot} className={item ? 'is-filled' : ''} data-item={item?.id} tabIndex={item ? -1 : undefined}>
            {item ? <ItemIcon item={item} /> : <span className="sheet-icon is-empty"><HudIcon name={SLOT_ICON[slot]} /></span>}
            <div>
              <small>{label}</small>
              <strong>{item?.name ?? (takenBy ? 'Mano ocupada' : 'Vacía')}</strong>
              {item && <span className="sheet-item-meta">{describe(item)}</span>}
              {!item && takenBy && <span className="sheet-item-meta">{takenBy.name}</span>}
              {item && <WeaponFinish item={item} readOnly={readOnly} onUpdate={onUpdate} />}
            </div>
            {item?.weapon && <Quantity item={item} readOnly={readOnly} onUpdate={onUpdate} />}
            {item && !readOnly && (
              <button type="button" className="sheet-action" onClick={() => equip(item, null)} aria-label={`Guardar ${item.name} en la mochila`}>
                Guardar
              </button>
            )}
          </li>
        ))}
      </ul>

      <h3 className="sheet-subtitle">Mochila</h3>
      {privateBackpack && <p className="sheet-empty">Solo la ven su jugador y el DM.</p>}
      {!privateBackpack && stored.length === 0 && <p className="sheet-empty">{inventory.length ? 'Lo llevas todo puesto.' : 'Inventario vacío.'}</p>}
      <ul className="sheet-backpack" aria-label="Mochila">
        {stored.map((item) => {
          const slots = availableSlotsFor(item);
          return (
            <li key={item.id} data-item={item.id} tabIndex={-1}>
              <ItemIcon item={item} />
              <div>
                <strong>{item.name}</strong>
                {describe(item) && <span className="sheet-item-meta">{describe(item)}</span>}
                <WeaponFinish item={item} readOnly={readOnly} onUpdate={onUpdate} />
              </div>
              <Quantity item={item} readOnly={readOnly} onUpdate={onUpdate} />
              {!readOnly && (
                <div className="sheet-item-actions">
                  {slots.length > 0 && (
                    <button type="button" className="sheet-action" onClick={() => setRequest({ item })} aria-label={`Comparar ${item.name}`}>Comparar</button>
                  )}
                  {slots.map((slot) => (
                    <button key={slot} type="button" className="sheet-action" onClick={() => equip(item, slot)}
                      aria-label={`Equipar ${item.name}: ${SLOT_LABELS[slot]}`}>
                      {slots.length > 1 ? SLOT_LABELS[slot] : 'Equipar'}
                    </button>
                  ))}
                  <button type="button" className="sheet-discard" onClick={() => onRemove(item.id)} aria-label={`Eliminar ${item.name}`}>✕</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {!readOnly && (
        <LoadoutFavorites characterId={char.id} inventory={inventory} beforeSave={beforeEquip} onApply={(favorite) => setRequest({ favorite })} />
      )}
      {request && (
        <EquipDialog char={char} request={request} beforeEquip={beforeEquip} onDone={done} onClose={() => setRequest(null)} />
      )}
    </div>
  );
}
