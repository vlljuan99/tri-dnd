import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../store/auth.js';
import { SceneFade, Sigil } from '../features/main-menu/GameArt.jsx';
import { destinations } from '../features/main-menu/menu.js';
import { play } from '../lib/sfx/index.js';

/** Marco claro (pergamino) con navegación para las pantallas entre sesiones. */
export default function ParchmentShell({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function onLogout() {
    await logout();
    navigate('/acceso');
  }

  const navClass = ({ isActive }) =>
    `flex items-center justify-center gap-2 border-b-2 py-3 font-display text-xs tracking-wide transition-colors sm:text-sm ${
      isActive ? 'border-gold text-[#f4d18e]' : 'border-transparent text-bone/80 hover:text-bone'
    }`;

  return (
    <SceneFade className="game-journal min-h-full text-ink">
      <header className="flex flex-wrap items-center justify-between gap-x-4 border-b-2 border-gold bg-[#10181e] px-3 text-bone shadow-lg sm:px-6"
        onClick={(event) => { if (event.target.closest('a, button')) play('ui.click'); }}>
        <Link to="/" aria-label="Menú principal" title="Menú principal"
          className="flex items-center gap-2 py-3 font-display text-xl font-bold tracking-wide text-[#efc788] hover:text-bone">
          <Sigil name="die" size={27} /> TriDnD
        </Link>
        <nav className="order-last flex w-full flex-wrap justify-around gap-x-2 lg:order-none lg:w-auto lg:gap-6">
          {destinations.map(({ to, icon, label }) => (
            <NavLink key={to} to={to} className={navClass}>
              <span className="hidden sm:inline"><Sigil name={icon} size={18} /></span>
              {icon === 'sound' ? <span>Sonido<span className="hidden sm:inline"> y ritmo</span></span> : label}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <span className="max-w-24 truncate text-sm text-bone/80 sm:max-w-40">{user?.displayName}</span>
          <button
            onClick={onLogout}
            className="cursor-pointer border-l border-gold/40 pl-3 font-display text-sm text-[#efc788] hover:text-bone"
          >
            Salir
          </button>
        </div>
      </header>
      <div className="journal-page">{children}</div>
    </SceneFade>
  );
}
