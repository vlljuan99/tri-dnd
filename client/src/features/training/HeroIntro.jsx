import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api.js';
import SharedPresentation from '../../components/sharing/SharedPresentation.jsx';
import { CLASS_NAMES } from '../../lib/dnd.js';
import { hasChosenName } from '../../lib/wizard.js';
import { portraits } from '../hero-hall/appearance.js';
import { HudIcon } from '../tactical-map/icons/HudIcon.jsx';
import { heroActions } from './heroActions.js';
import './hero-intro.css';

/** Compartir con la campaña. Enseña antes lo que va a salir, tal y como lo compone el servidor. */
function ShareWithGroup({ characterId, flush }) {
  const [state, setState] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const status = useRef(null);
  const url = `/characters/${characterId}/presentacion/mesa`;

  async function load() {
    setError('');
    try {
      await flush?.();
      setState(await api(url));
    } catch (cause) {
      setError(cause.message || 'No se pudo cargar lo que compartes.');
    }
  }
  useEffect(() => { load(); }, [characterId]);

  async function share() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      setState(await api(url, { method: 'POST' }));
      requestAnimationFrame(() => status.current?.focus());
    } catch (cause) {
      setError(cause.message || 'No se pudo compartir.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="hero-intro-share" aria-label="Compartir con tu grupo">
      <h3>Compartir con tu grupo</h3>
      {!state && !error && <p>Cargando…</p>}
      {state?.blocked && <p>{state.blocked}</p>}
      {state && !state.blocked && <>
        <p>{state.shared ? 'Tu grupo ve tu retrato, nombre, clase, nivel y esto:' : 'Verán tu retrato, nombre, clase, nivel y esto:'}</p>
        <SharedPresentation presentation={state.presentation} />
        <p className="hero-intro-note">Lo eliges en tu ficha, en Habilidades e Historia. Tus tres acciones no se envían.</p>
        {state.shared
          ? <p ref={status} tabIndex={-1} role="status"><b>✓ Ya está en el registro de la mesa.</b> Si dejas de compartir algo, desaparecerá de ahí al volver a abrirla.</p>
          : <button type="button" className="is-primary" disabled={busy} onClick={share}>{busy ? 'Compartiendo…' : 'Compartir en la mesa'}</button>}
      </>}
      {error && <p role="alert" className="hero-intro-error">{error} {!state && <button type="button" onClick={load}>Reintentar</button>}</p>}
    </section>
  );
}

/** Presentación del héroe: retrato y tres acciones con las que empezar. Compartirla es aparte y opcional. */
export default function HeroIntro({ char, classDetail, levelRow, flush, onClose }) {
  const dialog = useRef(null);
  const title = useRef(null);
  const [failed, setFailed] = useState(0);
  const actions = useMemo(() => heroActions(char, { classDetail, levelRow, slots: char.spell_slots }), [char, classDetail, levelRow]);
  const portrait = portraits(char)[failed];

  // `close()` devuelve el foco al botón que la abrió.
  useLayoutEffect(() => {
    const node = dialog.current;
    node.showModal();
    title.current.focus({ preventScroll: true });
    return () => node.close();
  }, []);

  return (
    <dialog ref={dialog} className="hero-intro" aria-labelledby="hero-intro-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <div className="hero-intro-art">{portrait && <img key={portrait} src={portrait} alt="" onError={() => setFailed(failed + 1)} />}</div>
      <div className="hero-intro-body">
        <h2 id="hero-intro-title" ref={title} tabIndex={-1}>{hasChosenName(char) ? char.name : 'Tu héroe'}</h2>
        <p>{[CLASS_NAMES[char.class_index] ?? classDetail?.name, `nivel ${char.level}`].filter(Boolean).join(' · ')}</p>
        <h3>Tres acciones para empezar</h3>
        <ul>
          {actions.map((action) => (
            <li key={action.id}><HudIcon name={action.icon} /><div><b>{action.name}</b><p>{action.detail}</p></div></li>
          ))}
        </ul>
        {char.status === 'complete'
          ? <ShareWithGroup characterId={char.id} flush={flush} />
          : <p className="hero-intro-note">Es un borrador: solo lo ves tú. Podrás compartirlo con tu grupo cuando finalices el personaje.</p>}
        <button type="button" onClick={onClose}>Cerrar</button>
      </div>
    </dialog>
  );
}
