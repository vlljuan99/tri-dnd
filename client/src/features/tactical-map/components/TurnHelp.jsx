import { useState } from 'react';
import { useAuth } from '../../../store/auth.js';
import './turn-help.css';

// Se recuerda por cuenta en este dispositivo
const helpKey = (userId) => `tri-dnd:ayuda-turno:${userId}`;

export function useTurnHelp() {
  const userId = useAuth((state) => state.user?.id);
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(helpKey(userId)) !== 'no';
    } catch {
      return true;
    }
  });
  function toggle() {
    setOpen(!open);
    try {
      localStorage.setItem(helpKey(userId), open ? 'no' : 'si');
    } catch {
      // Sin almacenamiento dura lo que la sesión
    }
  }
  return { open, toggle };
}

export function TurnHelpToggle({ open, onToggle }) {
  return (
    <button type="button" className="turn-help-toggle" aria-expanded={open} aria-controls="ayuda-turno" onClick={onToggle}>
      {open ? 'Ocultar ayuda' : 'Ver ayuda'}
    </button>
  );
}

/** Qué cuesta, por qué no se puede y cómo seguir (`domain/turnHelp.js`). */
export default function TurnHelp({ help }) {
  return (
    <section id="ayuda-turno" className="turn-help" aria-label="Ayuda del turno" role="status">
      <strong>{help.title}</strong>
      {help.cause && <p><b>Motivo</b> {help.cause}</p>}
      {help.cost && <p><b>Coste</b> {help.cost}</p>}
      <p><b>Cómo seguir</b> {help.recover}</p>
    </section>
  );
}
