import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { levelSteps, missingIn, recommendedChoices } from '../lib/levelUp.js';
import LevelChanges from './level-up/LevelChanges.jsx';
import { AbilityChoice, HitPointChoice, SpellChoice, StyleChoice, SubclassChoice } from './level-up/LevelChoices.jsx';
import Modal from './level-up/Modal.jsx';
import './level-up/level-up.css';

const COMPACT = 'tridnd:nivel-compacto';
const remembered = () => { try { return localStorage.getItem(COMPACT) === '1'; } catch { return false; } };

/**
 * Subida de nivel guiada (épica #21). Cada decisión se guarda en el servidor
 * al momento y no toca la ficha hasta confirmar: se puede cerrar a mitad y
 * seguir desde otro dispositivo. Al confirmar enseña qué ha cambiado.
 */
export default function LevelUpDialog({ characterId, character: initial, onDone, onClose }) {
  const [character, setCharacter] = useState(initial);
  const [state, setState] = useState(null);
  const [stepId, setStepId] = useState('pg');
  const [compact, setCompact] = useState(remembered);
  const [gained, setGained] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const updated = useRef(null);
  const headingRef = useRef(null);
  const url = `/characters/${characterId}`;

  const run = useCallback(async (task) => {
    setBusy(true);
    setError('');
    try {
      return await task();
    } catch (cause) {
      setError(cause.message || 'No se pudo guardar.');
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  const load = useCallback(() => run(async () => {
    const response = await api(`${url}/subida`);
    setState(response.state);
    setStepId('pg');
  }), [run, url]);
  useEffect(() => { load(); }, [load]);

  // Al cambiar de paso el foco va a su título, no se queda en un botón que ya no está.
  const moved = useRef(false);
  useEffect(() => { if (moved.current) headingRef.current?.focus(); moved.current = false; }, [stepId, gained]);
  const go = (id) => { moved.current = true; setStepId(id); };

  const change = (patch) => {
    if (busy) return;
    run(async () => setState((await api(`${url}/subida`, { method: 'PUT', body: { toLevel: state.toLevel, ...patch } })).state));
  };
  const roll = () => run(async () => setState((await api(`${url}/subida/dado`, { method: 'POST', body: { toLevel: state.toLevel } })).state));

  async function finish(toLevel) {
    const response = await api(`${url}/subir-nivel`, { method: 'POST', body: { toLevel } });
    updated.current = response.character;
    setCharacter(response.character);
    return response;
  }
  const confirm = () => run(async () => {
    const response = await finish(state.toLevel);
    moved.current = true;
    setGained(response.gained);
  });
  const recommend = () => change(recommendedChoices(state, character));

  // Quien entra en una mesa avanzada puede hacer de golpe los niveles que le faltan.
  const recommendAll = () => run(async () => {
    let current = state;
    let sheet = character;
    const start = sheet.level;
    const granted = state.grantedLevel;
    let last;
    while (current) {
      await api(`${url}/subida`, { method: 'PUT', body: recommendedChoices(current, sheet) });
      last = await finish(current.toLevel);
      sheet = last.character;
      current = sheet.level < granted ? (await api(`${url}/subida`)).state : null;
    }
    moved.current = true;
    setGained({ ...last.gained, fromLevel: start, changes: [], features: [], bulk: true });
  });

  function close() {
    if (busy) return;
    if (updated.current) onDone?.(updated.current);
    else onClose();
  }

  function toggleCompact() {
    setCompact((value) => {
      try { localStorage.setItem(COMPACT, value ? '0' : '1'); } catch { /* Solo esta vez. */ }
      return !value;
    });
  }

  if (gained) {
    const more = character.level < (state?.grantedLevel ?? 0);
    return (
      <Modal label={`Nivel ${gained.toLevel} completado`} onClose={close}>
        <header className="level-celebration">
          <span aria-hidden="true">{gained.toLevel}</span>
          <h2 ref={headingRef} tabIndex={-1}>{character.name} llega al nivel {gained.toLevel}</h2>
          <p>{gained.bulk ? `Has completado ${gained.toLevel - gained.fromLevel} niveles con lo recomendado. Puedes repasarlos en tu historial.` : `Ganas ${gained.hpGained} PG.`}</p>
        </header>
        <div className="level-body">
          {!gained.bulk && <LevelChanges changes={gained.changes} />}
          <FeatureList features={gained.features} />
          {error && <p role="alert" className="level-error">{error}</p>}
        </div>
        <footer className="level-footer">
          {more && <button type="button" disabled={busy} onClick={() => { setGained(null); setState(null); load(); }}>Seguir con el nivel {character.level + 1}</button>}
          <button type="button" className="is-primary" disabled={busy} onClick={close}>Listo</button>
        </footer>
      </Modal>
    );
  }

  if (!state) {
    return (
      <Modal label="Subir de nivel" onClose={close}>
        <div className="level-body">{error ? <p role="alert" className="level-error">{error}</p> : <p role="status">Preparando tu nivel…</p>}</div>
        <footer className="level-footer"><button type="button" onClick={close}>Cerrar</button></footer>
      </Modal>
    );
  }

  const steps = levelSteps(state);
  const position = Math.max(0, steps.findIndex(({ id }) => id === stepId));
  const step = steps[position];
  const views = {
    pg: <HitPointChoice state={state} onChange={change} onRoll={roll} />,
    caracteristicas: <AbilityChoice state={state} abilities={character.abilities} onChange={change} />,
    subclase: <SubclassChoice state={state} onChange={change} />,
    estilo: <StyleChoice state={state} onChange={change} />,
    conjuros: state.options.spells && <SpellChoice state={state} onChange={change} />,
    resumen: (
      <section className="level-choice">
        <h3>Qué cambia</h3>
        <LevelChanges changes={state.changes} />
        <FeatureList features={state.features} />
      </section>
    ),
  };
  const pending = state.grantedLevel - state.fromLevel;
  const last = compact || position === steps.length - 1;

  return (
    <Modal label={`Subir al nivel ${state.toLevel}`} onClose={close}>
      <header className="level-header">
        <div>
          <h2 ref={headingRef} tabIndex={-1}>Subir al nivel {state.toLevel}</h2>
          {state.reason && <p>{state.reason}</p>}
        </div>
        <button type="button" onClick={toggleCompact} aria-pressed={compact}>Todo a la vez</button>
        <button type="button" onClick={close} aria-label="Cerrar y seguir luego">✕</button>
      </header>
      {!compact && steps.length > 2 && (
        <ol className="level-steps" aria-label="Pasos">
          {steps.map(({ id, label }) => (
            <li key={id}>
              <button type="button" aria-current={id === step.id ? 'step' : undefined} data-missing={missingIn(state, id).length > 0 || undefined} onClick={() => go(id)}>{label}</button>
            </li>
          ))}
        </ol>
      )}
      <div className="level-body" aria-busy={busy}>
        {state.discarded.length > 0 && (
          <div role="status" className="level-notice">
            <strong>Algo de lo que habías elegido ya no vale:</strong>
            <ul>{state.discarded.map((text) => <li key={text}>{text}</li>)}</ul>
          </div>
        )}
        {compact ? steps.map(({ id }) => <div key={id}>{views[id]}</div>) : views[step.id]}
        <div className="level-suggest">
          <button type="button" disabled={busy} onClick={recommend}>Elegir lo recomendado</button>
          {pending > 1 && <button type="button" disabled={busy} onClick={recommendAll}>Completar los {pending} niveles con lo recomendado</button>}
        </div>
      </div>
      <footer className="level-footer">
        <p role={error ? 'alert' : 'status'} className={error ? 'level-error' : 'level-hint'}>
          {error || (last && state.missing.length ? `${state.missing.map(({ text }) => text).join('. ')}.` : 'Tu ficha no cambia hasta que confirmes. Puedes cerrar y seguir luego.')}
        </p>
        {!compact && position > 0 && <button type="button" onClick={() => go(steps[position - 1].id)}>Atrás</button>}
        {last
          ? <button type="button" className="is-primary" disabled={busy || state.missing.length > 0} onClick={confirm}>{busy ? 'Guardando…' : `Confirmar nivel ${state.toLevel}`}</button>
          : <button type="button" className="is-primary" onClick={() => go(steps[position + 1].id)}>Siguiente</button>}
      </footer>
    </Modal>
  );
}

function FeatureList({ features }) {
  if (!features?.length) return null;
  return (
    <section className="level-features">
      <h4>Rasgos nuevos</h4>
      <ul>
        {features.map((feature) => (
          <li key={feature.index}>
            {feature.desc ? <details><summary>{feature.name}</summary><p>{feature.desc}</p></details> : feature.name}
            {!feature.translated && <small> EN</small>}
          </li>
        ))}
      </ul>
    </section>
  );
}
