import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useRoom } from '../../../store/socket.js';
import { layer } from '../../../lib/sfx/index.js';
import { useBoardReducedMotion } from '../hooks/useBoardReducedMotion.js';
import { Chest } from './RewardChest.jsx';
import {
  discoveryDurationMs,
  discoveryPointOnBoard,
  formatLootLine,
} from '../domain/discoveries.js';

// Aviso no bloqueante de descubrimiento autorizado (issue #88):
// - Botín autorizado (cofre saqueado o reparto del DM) con detalle de objetos.
// - Primera criatura visible (respetando nombres ocultos y niebla del servidor).
// Solo suena y se pinta cuando el evento llega del servidor; si el jugador no
// tiene visión, nunca recibe evento, nombre, imagen ni sonido.

function playDiscoveryCue(kind) {
  if (kind === 'botin') {
    [523.25, 659.25, 783.99].forEach((base, index) => {
      layer({ kind: 'chime', base, duration: 0.55, partials: [1, 2], decay: 0.42 }, 0.16, 'effects', index * 0.08);
    });
    return;
  }
  layer({ kind: 'tone', from: 155, to: 112, duration: 0.42, wave: 'triangle', attack: 0.01, decay: 0.38 }, 0.18, 'effects');
  layer({ kind: 'chime', base: 330, duration: 0.65, partials: [1, 1.5], decay: 0.45 }, 0.14, 'effects', 0.06);
}

function CreatureFallback() {
  return (
    <span
      aria-hidden="true"
      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-sm border border-gold/25 bg-night-950/90 text-gold/75"
    >
      <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M12 3c-3.4 0-6 2.8-6 6.4 0 2.1.8 4 1.6 5.6L6 20h12l-1.6-5c.8-1.6 1.6-3.5 1.6-5.6C18 5.8 15.4 3 12 3Z" />
        <circle cx="9.6" cy="9.8" r="1" fill="currentColor" />
        <circle cx="14.4" cy="9.8" r="1" fill="currentColor" />
      </svg>
    </span>
  );
}

export default function DiscoveryNotice({ map, combatActive = false, onFocus }) {
  const discoveries = useRoom((s) => s.discoveries);
  const dismiss = useRoom((s) => s.dismissDiscovery);
  const bossIntro = useRoom((s) => s.bossIntro);
  const combatSummary = useRoom((s) => s.combatSummary);
  const reduced = useBoardReducedMotion();
  const playedIdRef = useRef(null);

  const current = discoveries[0] ?? null;
  const visible = Boolean(current && !bossIntro && (!combatSummary || current.kind === 'botin'));
  const boardPoint = visible ? discoveryPointOnBoard(current, map) : null;

  useEffect(() => {
    if (!visible || !current) return undefined;
    if (playedIdRef.current !== current.id) {
      playedIdRef.current = current.id;
      playDiscoveryCue(current.kind);
    }
    const timer = setTimeout(() => dismiss(current.id), discoveryDurationMs(current));
    return () => clearTimeout(timer);
  }, [visible, current?.id, current?.kind, dismiss]);

  // Escape cierra solo el aviso. En captura, porque la mesa ya escuchaba antes
  // y cerraría además el panel que hubiera detrás.
  useEffect(() => {
    if (!visible || !current) return undefined;
    function onKeyDown(event) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      dismiss(current.id);
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [visible, current?.id, dismiss]);

  const isLoot = current?.kind === 'botin';
  const eyebrow = isLoot
    ? current.source === 'recompensa'
      ? 'Botín repartido'
      : 'Botín descubierto'
    : 'Criatura descubierta';

  return (
    <AnimatePresence mode="wait">
      {visible && current && (
        <motion.aside
          key={current.id}
          role="status"
          aria-live="polite"
          aria-label={`${eyebrow}: ${current.name}`}
          data-kind={current.kind}
          data-combat={combatActive || undefined}
          data-over-summary={Boolean(combatSummary) || undefined}
          initial={reduced ? false : { opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? undefined : { opacity: 0, y: -6 }}
          transition={{ duration: reduced ? 0 : 0.22 }}
          className="discovery-notice tactical-surface"
        >
          <div className="flex items-start gap-3">
            {isLoot ? (
              <Chest open reduced={reduced} className="h-12 w-16 shrink-0" />
            ) : current.imageUrl ? (
              <img
                src={current.imageUrl}
                alt=""
                className="h-12 w-12 shrink-0 rounded-sm border border-blood/50 object-cover bg-night-950"
              />
            ) : (
              <CreatureFallback />
            )}

            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className={`font-display text-[0.65rem] uppercase tracking-[0.18em] ${isLoot ? 'text-gold' : 'text-red-300'}`}>
                  {eyebrow}
                </p>
                {discoveries.length > 1 && (
                  <span className="font-mono text-[0.65rem] text-bone/55" aria-label={`${discoveries.length} avisos pendientes`}>
                    1/{discoveries.length}
                  </span>
                )}
              </div>

              <p className="mt-0.5 truncate font-display text-sm text-bone">{current.name}</p>

              {isLoot ? (
                <>
                  {current.recipientName && (
                    <p className="text-xs text-bone/65">Para {current.recipientName}</p>
                  )}
                  <ul className="mt-1.5 space-y-0.5 text-xs text-bone/85">
                    {(current.items ?? []).map((item, index) => (
                      <li key={`${item.name}-${index}`} className="flex flex-wrap items-baseline gap-x-1.5">
                        <span>{formatLootLine(item)}</span>
                        {item.equipable && (
                          <span className="rounded-sm border border-gold/35 px-1 text-[0.62rem] text-gold">
                            Equipable
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                current.subtitle && (
                  <p className="mt-0.5 text-xs capitalize text-bone/65">{current.subtitle}</p>
                )
              )}
            </div>
          </div>

          <div className="mt-2.5 flex items-center justify-end gap-2">
            {boardPoint && onFocus && !combatSummary && (
              <button
                type="button"
                onClick={() => onFocus(boardPoint)}
                aria-label={`Ver ${current.name} en el tablero`}
                className="discovery-notice-btn"
              >
                Ver
              </button>
            )}
            <button
              type="button"
              onClick={() => dismiss(current.id)}
              aria-label="Cerrar aviso de descubrimiento"
              className="discovery-notice-btn"
            >
              Cerrar
            </button>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
