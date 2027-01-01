import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../store/auth.js';
import { GameTitle, NightScene, SceneFade, Sigil } from '../features/main-menu/GameArt.jsx';
import SectionNav from './SectionNav.jsx';
import { play } from '../lib/sfx/index.js';
import './journal.css';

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
        <SectionNav />
        <div className="journal-user">
          <span>{user?.displayName || user?.username}</span>
          <button onClick={onLogout} title="Cerrar sesión">Salir <Sigil name="exit" size={17} /></button>
        </div>
      </header>
      <div className="journal-page">{children}</div>
    </SceneFade>
  );
}
