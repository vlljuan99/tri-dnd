import { useEffect, useLayoutEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { matchesRequiredText } from '../lib/confirmations.js';

// Confirmación visual compartida para acciones que cambian la mesa o borran
// contenido. El texto obligatorio permite proteger operaciones irreversibles
// sin depender de window.confirm ni de la apariencia del navegador. Con `field`
// ({ label, initial, maxLength }) pide un texto y lo entrega a onConfirm.
// Vive en <body>: dentro de un panel con desenfoque, `fixed` no cubriría la
// pantalla. El foco no sale mientras está abierto y vuelve a su sitio al cerrar.
export default function ConfirmationDialog({
  open,
  title,
  description,
  detail,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  requiredText,
  field,
  busy = false,
  tone = 'danger',
  eyebrow = field ? null : tone === 'warning' ? 'Cambio visible en la mesa' : 'Acción irreversible',
  onConfirm,
  onCancel,
}) {
  const [typed, setTyped] = useState('');
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef(null);
  const inputRef = useRef(null);
  const cancelRef = useRef(null);
  const onCancelRef = useRef(onCancel);
  const busyRef = useRef(busy);
  onCancelRef.current = onCancel;
  busyRef.current = busy;

  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open]);

  // Antes de pintar: el texto inicial tiene que estar en el campo al seleccionarlo
  useLayoutEffect(() => {
    if (!open) return undefined;
    setTyped(field?.initial ?? '');
    const focusId = window.requestAnimationFrame(() => {
      (requiredText || field ? inputRef.current : cancelRef.current)?.focus();
      if (field) inputRef.current?.select();
    });
    // En captura: lo que haya detrás no debe reaccionar a estas teclas
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!busyRef.current) onCancelRef.current();
      } else if (event.key === 'Tab') {
        event.stopImmediatePropagation();
        const stops = [...dialogRef.current.querySelectorAll('input:enabled, button:enabled')];
        const index = stops.indexOf(document.activeElement);
        const edge = event.shiftKey ? 0 : stops.length - 1;
        if (index !== -1 && index !== edge) return;
        event.preventDefault();
        (event.shiftKey ? stops.at(-1) : stops[0])?.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.cancelAnimationFrame(focusId);
      window.removeEventListener('keydown', onKeyDown, true);
    };
    // Solo al abrir: `field` llega como objeto nuevo en cada pintado
  }, [open, requiredText]);

  if (!open) return null;
  const canConfirm = !busy && (field ? Boolean(typed.trim()) : matchesRequiredText(typed, requiredText));
  const warning = Boolean(field) || tone === 'warning';

  return createPortal(
    // React sube los eventos del portal a quien lo pinta: se quedan aquí
    <div
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-night-950/80 p-4 backdrop-blur-sm"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        className="w-full max-w-md overflow-hidden rounded-lg border border-ochre/45 bg-parchment-100 text-ink shadow-2xl shadow-black/50"
      >
        <div className="border-b border-ochre/25 bg-ochre/10 px-5 py-4">
          {eyebrow && (
            <p className="font-mono text-[0.62rem] uppercase tracking-[0.22em] text-ochre">{eyebrow}</p>
          )}
          <h2 id={titleId} className="mt-1 font-display text-2xl text-ink">{title}</h2>
        </div>

        <form
          className="space-y-4 p-5"
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (canConfirm) onConfirm(field ? typed.trim() : undefined);
          }}
        >
          {description && <p id={descriptionId} className="text-sm leading-relaxed text-ink/70">{description}</p>}
          {detail && (
            <div className={`rounded-sm border px-3 py-2 text-sm ${
              warning
                ? 'border-ochre/35 bg-ochre/10 text-ink/75'
                : 'border-ember/30 bg-ember/10 text-ember'
            }`}>
              {detail}
            </div>
          )}

          {field && (
            <label className="block text-sm text-ink/70">
              {field.label}
              <input
                ref={inputRef}
                value={typed}
                maxLength={field.maxLength ?? 120}
                onChange={(event) => setTyped(event.target.value)}
                autoComplete="off"
                className="mt-1.5 w-full rounded-sm border border-ink/25 bg-parchment-50 px-3 py-2 text-ink focus:border-ember"
              />
            </label>
          )}

          {requiredText !== undefined && (
            <label className="block text-sm text-ink/70">
              Escribe <strong className="font-semibold text-ink">{requiredText}</strong> para confirmar
              <input
                ref={inputRef}
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                autoComplete="off"
                spellCheck={false}
                className="mt-1.5 w-full rounded-sm border border-ink/25 bg-parchment-50 px-3 py-2 text-ink focus:border-ember"
              />
            </label>
          )}

          <div className="flex flex-col-reverse gap-2 border-t border-ochre/20 pt-4 sm:flex-row sm:justify-end">
            <button
              ref={cancelRef}
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="rounded-sm border border-ink/25 px-4 py-2 font-display text-sm text-ink/70 hover:bg-ink/5 disabled:opacity-40"
            >
              {cancelLabel}
            </button>
            <button
              type="submit"
              disabled={!canConfirm}
              className={`rounded-sm px-4 py-2 font-display text-sm text-parchment-100 disabled:cursor-not-allowed disabled:opacity-35 ${
                warning ? 'bg-ochre hover:bg-ochre/90' : 'bg-ember hover:bg-ember/90'
              }`}
            >
              {busy ? 'Procesando…' : confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
