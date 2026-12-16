import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../store/auth.js';
import { GameTitle, NightScene, SceneFade, Sigil } from '../features/main-menu/GameArt.jsx';
import { destinations } from '../features/main-menu/menu.js';
import { play } from '../lib/sfx/index.js';
import './journal.css';

const sections = [
  ...destinations.slice(0, 2),
  { to: '/biblioteca', label: 'Biblioteca', icon: 'chest' },
  ...destinations.slice(2),
];

function moveFocus(event) {
  const links = Array.from(event.currentTarget.querySelectorAll('a'));
  const step = { ArrowUp: -1, ArrowLeft: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
  if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  links[(links.indexOf(event.target) + step + links.length) % links.length].focus();
  play('ui.click');
}

export default function ParchmentShell({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function onLogout() {
    await logout();
    navigate('/acceso');
  }

  return (
    <SceneFade className="game-journal">
      <NightScene />
      <div className="game-frame" aria-hidden="true" />
      <header className="journal-rail" onClick={(event) => {
        if (event.target.closest('a,button')) play('ui.click');
      }}>
        <Link to="/" aria-label="Menú principal" title="Menú principal" className="journal-crest">
          <GameTitle />
        </Link>
        <nav aria-label="Secciones del juego" onKeyDown={moveFocus}>
          {sections.map(({ to, icon, label }) => (
            <NavLink key={to} to={to} aria-label={label}>
              <Sigil name={icon} size={24} />
              <span>{icon === 'sound' ? <>Sonido<span className="hidden lg:inline"> y ritmo</span></> : label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="journal-user">
          <span>{user?.displayName || user?.username}</span>
          <button onClick={onLogout} title="Cerrar sesión">Salir <Sigil name="exit" size={17} /></button>
        </div>
      </header>
      <div className="journal-page">{children}</div>
    </SceneFade>
  );
}
