import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import HeroIntro from './HeroIntro.jsx';
import './hero-intro.css';

/** Botón de la ficha que abre la presentación. Espera a la clase, de la que salen las competencias. */
export default function HeroIntroEntry({ char, classDetail, loading, flush }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="hero-intro-open" disabled={loading} onClick={() => setOpen(true)}>Presentar a tu héroe</button>
      {open && <HeroIntro char={char} classDetail={classDetail} flush={flush} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Aviso al llegar del asistente. Se puede ignorar: no vuelve a salir al entrar de nuevo. */
export function JustFinishedIntro({ char, editable, ...props }) {
  const { state } = useLocation();
  const [shown, setShown] = useState(Boolean(state?.justFinished));
  if (!shown || !editable || char.kind !== 'pj' || char.status !== 'complete') return null;
  return (
    <section className="hero-intro-offer" aria-label="Personaje terminado">
      <p><b>{char.name} ya está listo.</b> Mira tres acciones para empezar y, si quieres, preséntalo a tu grupo.</p>
      <HeroIntroEntry char={char} {...props} />
      <button type="button" className="hero-intro-open" onClick={() => setShown(false)}>Ahora no</button>
    </section>
  );
}
