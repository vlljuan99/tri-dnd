import { conditionLabel } from '../domain/conditions.js';

const glyphs = {
  envenenado: 'M6 17A9 9 0 1 1 18 17v4H6zM9 18v3m6-3v3M7 9l2 2m0-2-2 2m8-2 2 2m0-2-2 2m-4 4 1-2 1 2',
  derribado: 'M4 20h16M12 3v10m-5-5 5 5 5-5M4 16h16',
  agarrado: 'M4 18V8h4v4-8h4v8-9h4v9-6h4v10l-4 6H9zM4 12h6l4 4-4 1',
  aturdido: 'M12 4c-9 0-12 9-6 14s16 1 15-6S9 4 8 11s10 4 6 0',
  cegado: 'M3 3l18 18M2 12Q12-2 22 12Q12 26 2 12ZM9 9a4 4 0 0 0 6 6',
  ensordecido: 'M3 3l18 18M3 9h5l5-5v16l-5-5H3zM17 7q4 4 2 7',
  asustado: 'M3 20V10a9 9 0 0 1 18 0v10l-4-3-5 4-5-4zM7 9v2m10-2v2m-7 4q2-3 4 0',
  hechizado: 'M12 21 4 13C-3 3 9 1 12 7c3-6 15-4 8 6Z',
  paralizado: 'M14 2 4 14h7l-1 8 10-13h-7z',
  petrificado: 'M3 17 6 6l9-4 7 11-5 8H8zM6 6l7 6 2-10m-2 10 4 9m-4-9L3 17',
  apresado: 'M10 14 5 19m9-9 5-5M8 9l-5 5a5 5 0 0 0 7 7l5-5M9 8l5-5a5 5 0 0 1 7 7l-5 5M8 16l8-8',
  invisible: 'M2 12Q12-2 22 12Q12 26 2 12ZM12 9a3 3 0 1 0 .1 0M3 21 21 3',
  inconsciente: 'M3 11h9L3 21h9M13 3h8l-8 9h8',
  estado: 'M12 2 21 12 12 22 3 12zM12 8v5m0 3v.1',
  estable: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
  concentracion: 'M12 5a7 7 0 1 0 .1 0M12 1v6m0 10v6M1 12h6m10 0h6M12 10l2 2-2 2-2-2z',
  vial: 'M8 3h8m-6 0v6a7 7 0 1 0 4 0V3M6 14q4-2 7 0t5 0M9 6h6',
  area: 'M12 2 15 8 22 9 17 14 19 21 12 17 5 21 7 14 2 9 9 8Z M12 9l3 3-3 3-3-3Z',
  turno: 'M5 3h14m-14 18h14M7 3v3q0 3 5 6-5 3-5 6v3m10-18v3q0 3-5 6 5 3 5 6v3M8 19l4-3 4 3',
  rival: 'M2 3l6 4 4-3 4 3 6-4-3 9-1 6-6 4-6-4-1-6zM5 12l5 2m9-2-5 2m-4 5 2-2 2 2',
  aliado: 'M5 18V9a7 7 0 0 1 14 0v9l-5 3v-8l3-2-5 1-5-1 3 2v8zM12 2v7M5 7l7 2 7-2',
};

export function HudIcon({ name }) {
  const common = {
    className: 'h-[1.15rem] w-[1.15rem]',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.55,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };
  switch (name) {
    case 'correr':
      return <svg {...common}><path d="M13 4.5a1.4 1.4 0 1 0 0-.1Z" /><path d="M9 21l2.5-5-2-2.5.5-4L7 11l-1 3" /><path d="m10 9.5 3.5-1.5 2.5 2 3 .5" /><path d="m13.5 13.5 2 2.5 1.5 4" /></svg>;
    case 'esquivar':
      return <svg {...common}><path d="M12 3.5 5 6v5.5c0 4.2 2.9 7.6 7 9 4.1-1.4 7-4.8 7-9V6l-7-2.5Z" /></svg>;
    case 'destrabarse':
      return <svg {...common}><path d="M4 12h7m0 0-2.5-2.5M11 12l-2.5 2.5" /><path d="M20 12h-4" /><path d="M14 5.5v13" /></svg>;
    case 'ayudar':
      return <svg {...common}><path d="M7 11.5V7.8a1.3 1.3 0 0 1 2.6 0V11" /><path d="M9.6 10.5V6.3a1.3 1.3 0 0 1 2.6 0v4.2" /><path d="M12.2 10.6V7.2a1.3 1.3 0 0 1 2.6 0v4.6" /><path d="M14.8 11.6V9.4a1.3 1.3 0 0 1 2.6 0v4.1c0 3.6-2.4 6.5-5.8 6.5-2.4 0-3.6-1.1-5-3.3L4.8 14a1.3 1.3 0 0 1 2.2-1.4L7 11.5" /></svg>;
    case 'buscar':
      return <svg {...common}><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5" /><path d="M10.5 7.5v6m-3-3h6" /></svg>;
    case 'conjuros':
      return <svg {...common}><path d="m12 3 1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3Z" /><path d="m18 15.5.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z" /></svg>;
    case 'inventario':
      return <svg {...common}><path d="M5 8h14l-1 12H6L5 8Z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></svg>;
    case 'ficha':
      return <svg {...common}><path d="M6 3h9l4 4v14H6V3Z" /><path d="M15 3v4h4" /><path d="M9 12h6m-6 4h4" /></svg>;
    case 'notas':
      return <svg {...common}><path d="M4 20h4L19 9l-4-4L4 16v4Z" /><path d="m13 7 4 4" /></svg>;
    case 'melee':
      return <svg {...common}><path d="M8 13 17 4l5-2-2 5-9 9M5 11l8 8m-4-4-6 6m-1-2 3 3M11 13l6-6" /></svg>;
    case 'distancia':
      return <svg {...common}><path d="M6 3v18" /><path d="M6 4c7 1.5 11 4.5 13 8-2 3.5-6 6.5-13 8" /><path d="M6 12h14" /></svg>;
    case 'desarmado':
      return <svg {...common}><path d="M7 11V7.5a1.5 1.5 0 0 1 3 0V11m0-1V6.5a1.5 1.5 0 0 1 3 0V11m0-1V7.5a1.5 1.5 0 0 1 3 0V13" /><path d="M16 13v-1.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7L4.6 15a1.6 1.6 0 0 1 2.5-2L9 15" /></svg>;
    default:
      return <svg {...common}><path d={glyphs[name] ?? glyphs.estado} /></svg>;
  }
}



export function ConditionIcon({ name, timer }) {
  const hint = conditionLabel(name) + (timer ? ` · ${timer.remaining} rondas` : '');
  return (
    <span className="tactical-condition" title={hint} aria-label={hint} role="img">
      <HudIcon name={name} />
      {timer && <small>{timer.remaining}</small>}
    </span>
  );
}
