import { useSyncExternalStore } from 'react';

// El usuario puede activar la reducción de movimiento durante una sesión
// larga. El control de cámara y la escena deben reaccionar a la vez.
const preference = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
const read = () => preference?.matches ?? false;

function subscribe(update) {
  preference?.addEventListener('change', update);
  return () => preference?.removeEventListener('change', update);
}

export function useBoardReducedMotion() {
  return useSyncExternalStore(subscribe, read, read);
}
