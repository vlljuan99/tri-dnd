import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import SectionNav from '../../../components/SectionNav.jsx';
import { Crest } from '../../main-menu/GameArt.jsx';
import { play } from '../../../lib/sfx/index.js';

// Emblema y secciones del Salón dentro del Taller. En pantallas estrechas las
// secciones se pliegan y, al abrirse, empujan el contenido en vez de taparlo.
export default function TallerMenu({ onNavigate }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef(null);
  function leave(event, destination) {
    play('ui.click');
    onNavigate(event, destination);
  }
  return (
    <div className="taller-menu" onKeyDown={(event) => {
      if (event.key !== 'Escape' || !open) return;
      setOpen(false);
      toggle.current.focus();
    }}>
      <Link to="/" aria-label="Menú principal" title="Menú principal" className="taller-crest" onClick={(event) => leave(event, '/')}>
        <Crest />
      </Link>
      <button ref={toggle} type="button" className="taller-toggle" aria-expanded={open} aria-controls="secciones-taller"
        onClick={() => { play('ui.click'); setOpen(!open); }}>
        Menú
      </button>
      <SectionNav id="secciones-taller" data-open={open} className="taller-sections" onNavigate={leave} />
    </div>
  );
}
