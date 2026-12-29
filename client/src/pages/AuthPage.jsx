import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { isInvitation } from '../lib/invitation.js';
import { useAuth } from '../store/auth.js';
import { GameTitle, NightScene, SceneFade } from '../features/main-menu/GameArt.jsx';

const inputClass =
  'w-full rounded-sm border border-gold/45 bg-black/35 px-3 py-2 text-bone ' +
  'placeholder:text-bone/50 focus:border-gold focus:outline-none focus:ring-1 focus:ring-gold';

export default function AuthPage() {
  const { state } = useLocation();
  const destination = isInvitation(state?.destination) ? state.destination : '/';
  const reduced = useReducedMotion();
  const [mode, setMode] = useState(state?.register ? 'register' : 'login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { login, register } = useAuth();
  const navigate = useNavigate();

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') {
        await login(username, password);
      } else {
        await register(username, displayName, password);
      }
      navigate(destination);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SceneFade className="game-access justify-center px-5 py-8">
      <NightScene />
      <div className="w-full max-w-sm">
        <Link to="/" className="mx-auto mb-7 block w-3/4" aria-label="Menú principal">
          <GameTitle />
        </Link>
        <div className="border border-gold/70 bg-[#080f16]/95 p-6 shadow-2xl outline outline-gold/35 outline-offset-[-6px]">
          {destination !== '/' && (
            <p className="mb-4 text-sm text-bone/85">
              Te han invitado a una mesa. Entra o crea tu cuenta y te llevamos a ella.
            </p>
          )}
          <div className="mb-5 flex gap-1 border-b border-gold/30">
            {[
              ['login', 'Entrar'],
              ['register', 'Crear cuenta'],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                onClick={() => {
                  setMode(value);
                  setError('');
                }}
                className={`flex-1 rounded-sm py-1.5 font-display text-sm tracking-wide transition-colors ${
                  mode === value
                    ? 'border-b border-gold text-[#f9d59a]'
                    : 'text-bone/70 hover:text-bone'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <form onSubmit={onSubmit} className="space-y-4">
            <div>
              <label htmlFor="username" className="mb-1 block">Usuario</label>
              <input
                id="username"
                className={inputClass}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                required
              />
            </div>

            <AnimatePresence>
              {mode === 'register' && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={reduced ? { duration: 0 } : undefined}
                  className="overflow-hidden"
                >
                  <label htmlFor="displayName" className="mb-1 block">
                    Nombre visible <span className="text-bone/65">(opcional)</span>
                  </label>
                  <input
                    id="displayName"
                    className={inputClass}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Cómo te verá el grupo"
                  />
                </motion.div>
              )}
            </AnimatePresence>

            <div>
              <label htmlFor="password" className="mb-1 block">Contraseña</label>
              <input
                id="password"
                type="password"
                className={inputClass}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                required
                minLength={6}
              />
            </div>

            {error && (
              <p role="alert" className="border border-blood bg-blood/20 px-3 py-2 text-sm text-red-200">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full border border-gold bg-gradient-to-b from-[#983425] to-[#651d16] py-3 font-display tracking-wide text-parchment-100 hover:brightness-125 disabled:opacity-50"
            >
              {busy ? 'Un momento…' : mode === 'login' ? 'Entrar al campamento' : 'Unirse a la aventura'}
            </button>
          </form>
        </div>
      </div>
    </SceneFade>
  );
}
