// Título de cada pantalla de menú: destino del foco cuando desaparece el
// control que lo tenía (al borrar una fila, por ejemplo).
export const SECTION_TITLE = { id: 'titulo-seccion', tabIndex: -1 };

/** Tras pintar, si el foco se ha quedado en ninguna parte lo lleva a `target` o al título. */
export function recoverFocus(target = null) {
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (document.activeElement && document.activeElement !== document.body) return;
    if (target?.isConnected && !target.disabled) target.focus();
    else document.getElementById(SECTION_TITLE.id)?.focus();
  }));
}
