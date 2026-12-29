import { useState } from 'react';
import { motion } from 'framer-motion';
import { useRoom } from '../../../store/socket.js';
import { play } from '../../../lib/sfx/index.js';
import { useBoardReducedMotion } from '../hooks/useBoardReducedMotion.js';

export function Chest({ open, reduced, className = 'mx-auto h-20 w-28' }) {
  return (
    <svg viewBox="0 0 120 90" aria-hidden="true" className={className}>
      <ellipse cx="60" cy="82" rx="50" ry="6" fill="#060507" opacity=".8" />
      {open && <g fill="#ffdb7c" style={{ filter: 'drop-shadow(0 0 5px #ff9a24)' }}>
        {[26, 44, 64, 84, 98].map((x, i) => <motion.path key={x}
          d="M0 -7L2 -2L6 0L2 2L0 7L-2 2L-6 0L-2 -2Z"
          initial={reduced ? false : { x, y: 54, opacity: 0 }}
          animate={{ x, y: 12 + i % 3 * 11, opacity: 1 }} transition={{ delay: reduced ? 0 : i * 0.065 }} />)}
      </g>}
      <motion.g initial={false} animate={{ y: open ? -13 : 0, scaleY: open ? 0.48 : 1 }}
        transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 280, damping: 16 }}>
        <path d="M14 48V32Q14 19 29 19H91Q106 19 106 32V48Z" fill="#803e23" stroke="#f4c578" strokeWidth="3" />
        <path d="M17 33H103M17 39H103" stroke="#442318" strokeWidth="2" />
        <path d="M33 20L30 47M87 20L90 47" stroke="#dd9c47" strokeWidth="9" />
      </motion.g>
      {open && <path d="M15 49L22 32H98L105 49Z" fill="#ffe397" style={{ filter: 'drop-shadow(0 0 9px #ff9e1d)' }} />}
      <path d="M15 48H105V78L100 82H20L15 78Z" fill="#5b2c1c" stroke="#e6ac59" strokeWidth="3"/>
      <path d="M17 58H103M17 69H103" stroke="#301714" strokeWidth="3"/>
      <path d="M30 49V81M90 49V81" stroke="#d69441" strokeWidth="9"/>
      <path d="M49 46H71V60L60 67L49 60Z" fill="#ffce6c" stroke="#753412" strokeWidth="2"/>
      <path d="M60 50L64 54L62 56L63 60H57L58 56L56 54Z" fill="#241812"/>
    </svg>
  );
}

function Parcel({ drop, recipients }) {
  const grant = useRoom((s) => s.giveReward);
  const [id, setId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [given, setGiven] = useState('');
  async function give() {
    if (!id || busy) return;
    setBusy(true);
    const result = await grant(drop.id, Number(id));
    setBusy(false);
    if (result?.ok) setGiven(recipients.find((c) => c.id === Number(id)).name);
    else setError(result?.error || 'No se pudo entregar el botín');
  }
  return <section className="border-t border-gold/20 py-2 text-sm">
    <strong className="text-gold">{drop.name}</strong>
    <p>{drop.items.map((item) => item.name + ' ×' + item.qty).join(' · ')}</p>
    {given ? <p role="status" className="text-emerald-300">Entregado a {given}</p> :
      <div className="mt-2 flex gap-2">
        <select aria-label={'Destino de ' + drop.name} value={id} disabled={busy} onChange={(e) => setId(e.target.value)}
          className="min-w-0 flex-1 rounded-sm border border-gold/30 bg-night-950 p-2">
          <option value="">Dejar en el mapa</option>
          {recipients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button disabled={!id || busy} onClick={give} className="rounded-sm bg-gold px-3 text-night-950 disabled:opacity-40">Entregar</button>
      </div>}
    {!given && error && <p role="alert" className="text-orange-200">{error}</p>}
  </section>;
}

export default function RewardChest({ drops, recipients }) {
  const [open, setOpen] = useState(false);
  const reduced = useBoardReducedMotion();
  return <div className="my-3 rounded-sm border border-gold/30 bg-gradient-to-t from-amber-900/20 p-2">
    <button className="w-full font-display text-sm text-gold" aria-expanded={open} onClick={() => {
      if (!open) play('heal');
      setOpen(!open);
    }}>
      <Chest open={open} reduced={reduced} />
      {open ? 'Ocultar botín' : 'Abrir cofre · Repartir botín'}
    </button>
    <div hidden={!open}>{drops.map((drop) => <Parcel key={drop.id} drop={drop} recipients={recipients} />)}</div>
  </div>;
}
