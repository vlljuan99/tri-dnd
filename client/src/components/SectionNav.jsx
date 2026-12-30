import { NavLink } from 'react-router-dom';
import { Sigil } from '../features/main-menu/GameArt.jsx';
import { destinations } from '../features/main-menu/menu.js';
import { play } from '../lib/sfx/index.js';

const sections = [
  ...destinations.slice(0, 2),
  { to: '/biblioteca', label: 'Biblioteca', icon: 'chest' },
  ...destinations.slice(2),
];

// Las flechas recorren los enlaces del menú y dan la vuelta en los extremos
export function moveFocus(event) {
  const links = Array.from(event.currentTarget.querySelectorAll('a'));
  const step = { ArrowUp: -1, ArrowLeft: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
  const index = links.indexOf(event.target);
  if (!step || index < 0 || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  links[(index + step + links.length) % links.length].focus();
  play('ui.click');
}

// Secciones del juego, compartidas por los menús interiores y el Taller.
// `onNavigate(event, destino)` permite guardar antes de salir.
export default function SectionNav({ onNavigate, ...props }) {
  return (
    <nav aria-label="Secciones del juego" onKeyDown={moveFocus} {...props}>
      {sections.map(({ to, icon, label }) => (
        <NavLink key={to} to={to} aria-label={label} title={label} onClick={onNavigate && ((event) => onNavigate(event, to))}>
          <Sigil name={icon} size={24} />
          <span>{icon === 'sound' ? <>Sonido<span className="hidden lg:inline"> y ritmo</span></> : label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
