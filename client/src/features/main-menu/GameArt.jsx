import { useId } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import './menu.css';

const icons = {
  map: 'M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3z M9 2v17m6-14v17 M5 10l2 2m0-2-2 2m12-2 3-3m0 3-3-3',
  hero: 'M5 11V8a7 7 0 0 1 14 0v3l2 8-6 3v-8l3-3-5 1-1 6-1-6-5-1 3 3v8l-6-3z M12 1v7 M5 8l7 2 7-2',
  book: 'M12 6Q9 3 2 4v15q7-1 10 2 3-3 10-2V4q-7-1-10 2v15 M5 8l4 1m-4 3 4 1m10-5-4 1m4 3-4 1',
  sound: 'M9 17V5l12-3v14 M9 9l12-3 M9 17a3.5 2.8-20 1 1-7 2 3.5 2.8-20 1 1 7-2 M21 16a3.5 2.8-20 1 1-7 2 3.5 2.8-20 1 1 7-2',
  die: 'M12 1 22 7v11l-10 5-10-5V7z M12 1v5l-7 11 14 0L12 6 2 7l3 10-3 1m20 0-3-1 3-10-10-1m0 17-7-6m7 6 7-6',
  camp: 'M2 19 14 2m8 17L10 2M1 19h22M8 19l4-7 4 7',
  fire: 'M12 22C4 22 2 15 6 8q0 4 3 4Q13 7 11 2q6 3 5 9l2-4c5 9 1 15-6 15Zm0 0q-6-2 0-8 6 6 0 8Z',
  chest: 'M2 11V8q0-4 4-4h12q4 0 4 4v12H2zM2 11h8m4 0h8M6 4v16M18 4v16m-8-10h4v5h-4z',
  exit: 'M12 3H4v18h8m-2-9h12m-5-5 5 5-5 5',
  tools: 'M3 21 13 11M11 5l3-3 8 8-3 3zM13 7 9 11l4 4 4-4',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
};

export function Sigil({ name, size = 22 }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round">
      <path d={icons[name]} />
    </svg>
  );
}

// Dos alas de dragón enmarcan el dado. El sello se repite al entrar en la mesa.
export function Crest() {
  const gold = useId();
  return (
    <svg className="game-crest" aria-hidden="true" viewBox="0 0 280 88">
      <defs>
        <linearGradient id={gold} x2="0" y2="1">
          <stop stopColor="#fff2bc" /><stop offset=".5" stopColor="#e9b466" />
          <stop offset="1" stopColor="#98501f" />
        </linearGradient>
      </defs>
      {[false, true].map((flip) => (
        <g key={String(flip)} transform={flip ? 'translate(280 0) scale(-1 1)' : undefined} fill={`url(#${gold})`}>
          <path d="M104 35Q93 16 70 15L77 10Q50 22 3 5Q17 18 42 23L32 27Q61 31 77 21Q91 22 104 35Z" />
          <path d="M103 39Q84 22 76 25Q65 33 39 31L53 37L43 41Q59 42 71 39L65 50L83 47L87 58L104 65L97 52L100 56Z"
            fillOpacity=".28" stroke={`url(#${gold})`} strokeWidth="1.5" />
          <path d="M77 26Q71 36 50 40Q67 39 78 32L67 47L81 35L86 54L85 31L99 45Q93 33 77 26Z" />
          <path fill="none" stroke={`url(#${gold})`} d="M108 32Q97 55 120 73Q101 71 96 77M114 23L107 11L121 17" />
        </g>
      ))}
      <g stroke={`url(#${gold})`} strokeWidth="2" strokeLinejoin="round">
        <path fill="#28150e" d="M140 10L169 27V60L140 77L111 60V27Z" />
        <path fill="#b88038" fillOpacity=".27" d="M111 27L140 24L169 27L161 57L140 77L119 57Z" />
        <path fill="#5b2017" d="M140 24L161 57H119Z" />
        <path d="M140 10V24M111 60L119 57M169 60L161 57" />
      </g>
      <path fill="#ffdfa1" d="M140 34L142 44L148 47L142 48L140 54L138 48L132 47L138 44Z M140 0l3 4-3 4-3-4z M140 80l3 4-3 4-3-4z" />
    </svg>
  );
}

export function GameTitle() {
  return (
    <div className="game-title">
      <Crest />
      <h1>TriDnD</h1>
      <p>La mesa del Triángulo</p>
    </div>
  );
}

export function NightScene() {
  return (
    <div className="night-scene" aria-hidden="true">
      {Array.from({ length: 28 }, (_, i) => (
        <i key={i} style={{
          left: `${(i * 37) % 100}%`,
          bottom: `${(i * 13) % 48}%`,
          animationDelay: `-${i * 1.7}s`,
          animationDuration: `${6 + i % 6}s`,
        }} />
      ))}
    </div>
  );
}

export function SceneFade({ children, className }) {
  const reduced = useReducedMotion();
  return (
    <motion.div className={className} initial={reduced ? false : { opacity: 0 }}
      animate={{ opacity: 1 }} transition={{ duration: 0.26, ease: 'easeOut' }}>
      {children}
    </motion.div>
  );
}

export function GameLoading({ name, children = 'Abriendo la mesa' }) {
  return (
    <div role="status" className="game-loading">
      <Crest />
      {name && <strong>{name}</strong>}
      <span>{children}…</span>
    </div>
  );
}
