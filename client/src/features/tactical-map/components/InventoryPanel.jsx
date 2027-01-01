import { useCallback, useEffect, useRef, useState } from 'react';
import HudSlot, { useSlotKeys } from './HudSlot.jsx';
import { usableItems } from '../domain/hud.js';
import { api } from '../../../api.js';
import { useRoom } from '../../../store/socket.js';
import { availableSlotsFor } from '../../../lib/equipment.js';
import EquipDialog from '../../../components/sheet/EquipDialog.jsx';
import LoadoutFavorites from '../../../components/sheet/LoadoutFavorites.jsx';
import { equipmentSlots, itemFinish, itemIcon } from '../../../lib/sheetView.js';
import { HudIcon } from '../icons/HudIcon.jsx';
import './inventory-panel.css';

function GearIcon({ item }) {
  const finish = itemFinish(item);
  return <i className={`hud-gear-icon${finish ? ` is-${finish}` : ''}`}><HudIcon name={itemIcon(item)} /></i>;
}

/**
 * Panel de inventario del tablero (Fase 8.6), separado del panel de ataque:
 * consultar objetos, armas y equipo de un personaje, y usar los no-armas
 * (pociones, pergaminos...) en tu propio turno. Usar un objeto gasta la
 * acción, igual que atacar — el servidor lo valida y lo aplica.
 *
 * Fase E: también se equipa desde aquí. Lo que se saquea de un cofre llega con
 * sus datos de arma o armadura, así que empuñarlo no debería obligar a salir
 * del tablero e ir a la ficha. Usa los mismos diálogos que la ficha: comparan,
 * dicen qué cuesta en el turno, y el servidor valida, cobra y recalcula la CA.
 */
export default function InventoryPanel({ token, isOwner, isDm, control, onClose, onInventoryChange }) {
  const useItem = useRoom((s) => s.useItem);
  const [char, setChar] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null); // id del objeto en uso

  useEffect(() => {
    let cancelled = false;
    setChar(null);
    setError('');
    api(`/characters/${token.characterId}`)
      .then(({ character }) => {
        if (!cancelled) setChar(character);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message || 'No se pudo cargar el inventario.');
      });
    return () => {
      cancelled = true;
    };
  }, [token.characterId]);

  const canUse = isOwner || isDm;
  const keys = useSlotKeys();
  const items = canUse ? usableItems(char?.inventory) : [];
  const equipment = (char?.inventory ?? []).filter((item) => !items.includes(item) && !item.slot);
  const [picked, setPicked] = useState(null);
  const selected = items.find((item) => item.id === picked);

  async function use(item) {
    if (!canUse || busy) return;
    setBusy(item.id);
    setError('');
    const resp = await useItem(token.characterId, item.id);
    setBusy(null);
    if (resp?.error) {
      setError(resp.error);
      return;
    }
    setPicked(null);
    setChar((c) => ({
      ...c,
      inventory:
        resp.remainingQty > 0
          ? c.inventory.map((i) => (i.id === item.id ? { ...i, qty: resp.remainingQty } : i))
          : c.inventory.filter((i) => i.id !== item.id),
    }));
    onInventoryChange?.();
  }

  const [request, setRequest] = useState(null); // lo que se está a punto de equipar
  function equipped(character, itemId) {
    setRequest(null);
    setChar(character);
    moved.current = itemId;
    onInventoryChange?.();
  }

  // El foco entra en el panel al abrirlo y vuelve a su botón al cerrarlo.
  const panel = useRef(null);
  const moved = useRef(null);
  // La fila del objeto equipado cambia de lista: el foco va con ella.
  useEffect(() => {
    if (!moved.current) return;
    const row = panel.current?.querySelector(`[data-item="${CSS.escape(moved.current)}"]`);
    moved.current = null;
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'nearest' });
  }, [char]);
  const [opener] = useState(() => document.activeElement);
  const attach = useCallback((node) => { panel.current = node; keys.current = node; }, [keys]);
  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
    return () => {
      requestAnimationFrame(() => {
        if (document.activeElement === document.body && opener?.isConnected) opener.focus({ preventScroll: true });
      });
    };
  }, [opener]);

  return (
    <div ref={attach} role="dialog" aria-label={`Inventario de ${token.name}`} tabIndex={-1} className="hud-inventory hud-context hud-panel absolute left-1/2 z-20 w-[22rem] max-w-[calc(100%-1.5rem)] -translate-x-1/2 rounded-sm border border-gold/30 bg-night-900/95 p-3 text-bone shadow-2xl backdrop-blur">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="min-w-0 truncate font-display text-sm tracking-wide text-gold">
          Inventario de {token.name}
        </p>
        <button onClick={onClose} aria-label="Cerrar inventario" className="hud-inventory-close">
          ✕
        </button>
      </div>

      {!char && !error && <p className="text-sm text-bone/50">Cargando…</p>}
      {error && <p role="alert" className="sticky top-0 z-10 mb-2 bg-night-900 text-xs text-red-200">{error}</p>}

      {char && char.inventory.length === 0 && (
        <p className="text-sm text-bone/50">Inventario vacío.</p>
      )}

      {items.length > 0 && (
        <div className="mb-3">
          <div className="hud-pocket">
            {items.map((item, index) => (
              <HudSlot key={item.id} icon="vial" label={item.name} shortcut={index < 9 ? String(index + 1) : null}
                tone="gear" hint="Selecciona para confirmar su uso" active={picked === item.id}
                reason={busy ? 'Actualizando inventario…' : control.act.message}
                onNotice={setError} run={() => { setError(''); setPicked(item.id); }}>
                <small>×{item.qty}</small>
              </HudSlot>
            ))}
          </div>
          {selected && (
            <button type="button" className="mt-2 w-full border border-gold/60 bg-gold/15 p-2 text-sm text-bone disabled:opacity-50"
              disabled={Boolean(busy) || !control.act.allowed} onClick={() => use(selected)}>
              Usar {selected.name} · Consumir una unidad
            </button>
          )}
        </div>
      )}
      {char && (
        <>
          <h3>En uso</h3>
          <ul className="hud-gear" aria-label="Equipo en uso">
            {equipmentSlots(char.inventory).map(({ slot, label, item, takenBy }) => (
              <li key={slot} data-item={item?.id} tabIndex={item ? -1 : undefined}>
                {item && <GearIcon item={item} />}
                <span><small>{label}</small>{item?.name ?? (takenBy ? `Ocupada: ${takenBy.name}` : 'Vacía')}</span>
                {item && isOwner && (
                  <button type="button" onClick={() => setRequest({ item, slot: null })} aria-label={`Guardar ${item.name} en la mochila`}>Guardar</button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {equipment.length > 0 && (
        <>
          <h3>Mochila</h3>
          <ul className="hud-gear" aria-label="Mochila">
            {equipment.map((item) => (
              <li key={item.id} data-item={item.id} tabIndex={-1}>
                <GearIcon item={item} />
                <span>{item.name}{item.qty > 1 && <small>×{item.qty}</small>}</span>
                {isOwner && availableSlotsFor(item).length > 0 && (
                  <button type="button" onClick={() => setRequest({ item })} aria-label={`Comparar y equipar ${item.name}`}>Equipar…</button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {char && isOwner && (
        <LoadoutFavorites characterId={char.id} inventory={char.inventory} onApply={(favorite) => setRequest({ favorite })} />
      )}
      {request && (
        <EquipDialog char={char} request={request} onDone={equipped} onClose={() => setRequest(null)} />
      )}

      <p className="mt-2 text-xs text-bone/70">
        Usar un objeto gasta la acción del turno. Resuelve su efecto con los dados que correspondan.
      </p>
    </div>
  );
}
