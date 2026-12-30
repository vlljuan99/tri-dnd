import { useLayoutEffect, useRef } from 'react';

/**
 * Ventana modal nativa: el navegador atrapa el foco y lo devuelve al cerrar.
 * Con `dismissable` también se cierra al tocar fuera.
 */
export default function Modal({ label, onClose, children, wide = false, className = 'level-modal', dismissable = false }) {
  const ref = useRef(null);
  // Al desmontar se cierra antes de salir del DOM: así el foco vuelve a su sitio.
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={label} className={`${className} ${wide ? 'is-wide' : ''}`}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (dismissable && event.target === event.currentTarget) onClose(); }}
      // Los atajos del tablero no deben oír lo que se teclea aquí.
      onKeyDown={(event) => event.stopPropagation()}>
      {children}
    </dialog>
  );
}
