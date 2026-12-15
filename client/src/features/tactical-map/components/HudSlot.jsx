import { useEffect, useRef, useState } from 'react';
import { play } from '../../../lib/sfx/index.js';
import { keyLabel, matchShortcut } from '../domain/shortcuts.js';
import { HudIcon } from '../icons/HudIcon.jsx';

// El teclado recorre los mismos botones que el ratón. Solo el panel
// delantero recibe números, sin robar teclas al chat ni a los diálogos.
export function useSlotKeys(enabled = true) {
  const ref = useRef(null);
  useEffect(() => {
    if (!enabled) return;
    function press(event) {
      if (event.defaultPrevented || !ref.current || document.querySelector('[role="alertdialog"],[aria-modal="true"]')) return;
      if (event.key === ' ' && event.target.closest?.('button,a')) return;
      for (const button of ref.current.querySelectorAll('button[data-shortcut]')) {
        if (!matchShortcut(event, { slot: button.dataset.shortcut })) continue;
        event.preventDefault();
        button.click();
        return;
      }
    }
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [enabled]);
  return ref;
}

export default function HudSlot({ icon, label, caption, shortcut, hint, reason, active, used, tone, run, onNotice, children }) {
  const [feedback, setFeedback] = useState(null);
  const title = [label, shortcut && `Tecla ${keyLabel(shortcut)}`, reason || hint].filter(Boolean).join(' · ');
  function activate() {
    play('ui.click', { rate: reason ? 0.62 : 1 });
    setFeedback((previous) => previous === 'a' ? 'b' : 'a');
    if (reason) onNotice(reason);
    else run();
  }
  return (
    <button type="button" className="tactical-action-slot" data-tone={tone} data-used={used || undefined}
      aria-label={label} aria-description={reason || hint} title={title}
      aria-disabled={Boolean(reason)} aria-pressed={active} onClick={activate}
      data-shortcut={shortcut ?? undefined} aria-keyshortcuts={shortcut ?? undefined}>
      <span className="hud-slot-art" key={feedback} data-feedback={feedback}>
        <HudIcon name={icon} />
      </span>
      <span className="tactical-slot-label">{caption || label}</span>
      {shortcut && <kbd className="tactical-key">{keyLabel(shortcut)}</kbd>}
      {children}
    </button>
  );
}
