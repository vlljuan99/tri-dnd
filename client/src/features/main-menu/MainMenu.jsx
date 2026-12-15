import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { play } from '../../lib/sfx/index.js';
import { useAuth } from '../../store/auth.js';
import { isDraft } from '../hub/sections.js';
import { GameTitle, NightScene, SceneFade, Sigil } from './GameArt.jsx';
import { destinations, lastTable, orderTables, tablePath, tableStatus } from './menu.js';

function click() {
  play('ui.click');
}

function TablePicker({ tables, index, select }) {
  const table = tables[index];
  const multiple = tables.length > 1;
  return (
    <section className="game-tables" aria-label="Tus mesas">
      <div className="game-tables-heading">
        <span>Mesa seleccionada</span>
        {multiple && (
          <div className="game-switch">
            <button type="button" aria-label="Mesa anterior" onClick={() => select(-1)}><Sigil name="left" /></button>
            {index + 1} / {tables.length}
            <button type="button" aria-label="Mesa siguiente" onClick={() => select(1)}><Sigil name="right" /></button>
          </div>
        )}
      </div>
      <div aria-live="polite" aria-atomic="true">
        <Link key={table.id} className="game-table" to={tablePath(table)} onClick={click}>
          <div className="game-seal"><Sigil name={table.campaignType === 'campana' ? 'map' : 'die'} size={31} /></div>
          <div className="min-w-0">
            <p className={table.inCombat ? 'fighting' : table.isLive ? 'live' : ''}>{tableStatus(table)}</p>
            <h2 title={table.name}>{table.name}</h2>
            <span>
              {table.campaignType === 'campana' ? 'Campaña' : 'Escaramuza'}
              {!table.soloMode && (table.role === 'dm' ? ' · Director de juego' : ' · Jugador')}
            </span>
          </div>
          <Sigil name="right" />
        </Link>
      </div>
    </section>
  );
}

export default function MainMenu() {
  const { user, loading, logout } = useAuth();
  const [tables, setTables] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const nav = useRef(null);
  const count = tables?.length ?? 0;
  const index = Math.max(0, tables?.findIndex((row) => row.id === selectedId) ?? -1);
  const table = tables?.[index];

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    let fetching = false;
    // Si el DM abre la sesión mientras esperamos, actualizar el menú sin
    // entrar en ninguna sala ni cambiar una selección manual.
    async function refresh() {
      if (fetching || document.hidden) return;
      fetching = true;
      try {
        const { campaigns } = await api('/campaigns');
        if (cancelled) return;
        setTables(orderTables(campaigns, lastTable(user.id)));
        setError('');
      } catch (cause) {
        if (!cancelled) setError(cause.message);
      } finally {
        fetching = false;
      }
    }
    refresh();
    const timer = setInterval(refresh, 30000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [user, attempt]);

  const select = useCallback((step) => {
    click();
    setSelectedId(tables[(index + step + count) % count].id);
  }, [tables, index, count]);

  useEffect(() => {
    function onKey(event) {
      if (event.altKey || event.metaKey || event.ctrlKey || event.defaultPrevented) return;
      const { key, target } = event;
      if (count > 1 && (key === 'ArrowLeft' || key === 'ArrowRight')) {
        event.preventDefault();
        select(key === 'ArrowRight' ? 1 : -1);
        return;
      }
      const links = Array.from(nav.current.querySelectorAll('a,button'));
      if (!links.length) return;
      if (key === 'Enter' && target === document.body && !event.repeat && !loading && (!user || tables)) {
        event.preventDefault();
        links[0].click();
      }
      if (key !== 'ArrowUp' && key !== 'ArrowDown') return;
      event.preventDefault();
      const current = links.indexOf(target);
      const next = current < 0 ? (key === 'ArrowUp' ? links.length - 1 : 0)
        : (current + (key === 'ArrowUp' ? -1 : 1) + links.length) % links.length;
      links[next].focus();
      click();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [count, loading, user, tables, select]);

  const pending = loading || (user && !tables && !error);
  const primary = !user ? 'Entrar' : !table ? 'Crear o unirse' : isDraft(table) ? 'Seguir preparando' : 'Continuar';
  return (
    <SceneFade className={`game-menu ${user ? 'signed-in' : 'guest'}`}>
      <NightScene />
      <div className="game-frame" aria-hidden="true" />
      {user && (
        <div className="game-account">
          <Sigil name="hero" size={19} />
          <span>{user.displayName || user.username}</span>
          <button onClick={async () => {
            click();
            try { await logout(); } catch (cause) { setError(cause.message); }
          }}>Salir <Sigil name="exit" size={18} /></button>
        </div>
      )}
      <main className="game-options">
        <GameTitle />
        <nav ref={nav} aria-label="Menú principal">
          {pending ? (
            <p className="game-primary" role="status">Cargando…</p>
          ) : (
            <Link className="game-primary" to={!user ? '/acceso' : table ? tablePath(table) : '/campanas/crear'}
              onClick={click}>
              <span>{primary}</span>
            </Link>
          )}
          {user ? destinations.map(({ to, icon, label }) => (
            <Link className="game-option" key={to} to={to} onClick={click}>
              <Sigil name={icon} /><span>{label}</span>
            </Link>
          )) : !loading && (
            <Link className="game-option" to="/acceso" state={{ register: true }}>Crear cuenta</Link>
          )}
          {error && (
            <p role="alert" className="game-error">
              {error}{' '}
              <button onClick={() => { setError(''); setAttempt((n) => n + 1); }}>Reintentar</button>
            </p>
          )}
        </nav>
      </main>
      {user && table && <TablePicker tables={tables} index={index} select={select} />}
      {user && (
        <div className="game-keys" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd> Elegir</span>
          {count > 1 && <span><kbd>←</kbd><kbd>→</kbd> Mesa</span>}
          <span><kbd>Intro</kbd> Aceptar</span>
        </div>
      )}
    </SceneFade>
  );
}
