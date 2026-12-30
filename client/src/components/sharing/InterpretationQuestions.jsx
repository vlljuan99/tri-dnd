import { useId, useMemo } from 'react';
import { LoadError, SaveNotice } from './SaveNotice.jsx';
import { usePresentation, usePresentationDraft } from './usePresentation.js';
import './sharing.css';

const MAX_ANSWER = 600;
const cleaned = ({ answers, shared }) => ({
  answers: Object.fromEntries(Object.entries(answers).map(([key, text]) => [key, text.trim()])),
  shared: { answers: [...shared].sort() },
});
const snapshot = (draft) => JSON.stringify(cleaned(draft));

function Questions({ characterId, data }) {
  const id = useId();
  const source = useMemo(() => ({
    answers: Object.fromEntries(data.questions.map(({ key }) => [key, data.answers[key] ?? ''])),
    shared: data.shared.answers,
  }), [data]);
  const { draft, change, status, flush } = usePresentationDraft(characterId, source, snapshot, cleaned);

  function write(key, text) {
    change({
      answers: { ...draft.answers, [key]: text },
      // Vaciar una respuesta la devuelve a privada.
      shared: text.trim() ? draft.shared : draft.shared.filter((item) => item !== key),
    });
  }
  function toggle(key) {
    change({ shared: draft.shared.includes(key) ? draft.shared.filter((item) => item !== key) : [...draft.shared, key] });
    flush();
  }

  return (
    <>
      {data.questions.map(({ key, label }) => {
        const shared = draft.shared.includes(key);
        return (
          <div key={key} className="sharing-question">
            <label htmlFor={`${id}-${key}`}>{label}</label>
            <textarea id={`${id}-${key}`} rows={2} maxLength={MAX_ANSWER} value={draft.answers[key]}
              placeholder="Opcional" onChange={(event) => write(key, event.target.value)} />
            <label className="sharing-check">
              <input type="checkbox" checked={shared} disabled={!draft.answers[key].trim()} onChange={() => toggle(key)}
                aria-label={`Compartir con tu grupo: ${label}`} />
              <span>Compartir con tu grupo <small>({shared ? 'la ven todos' : 'solo la ves tú'})</small></span>
            </label>
          </div>
        );
      })}
      <SaveNotice status={status} />
    </>
  );
}

/** Preguntas opcionales de interpretación, privadas hasta marcar cada una. */
export default function InterpretationQuestions({ characterId, version, flush }) {
  const { data, error, retry } = usePresentation(characterId, { version, flush });
  return (
    <div className="sharing">
      <p className="sharing-hint">
        Puedes dejarlas en blanco. Nadie lee las respuestas que no compartas, tampoco el DM.
      </p>
      {error && <LoadError message={error} retry={retry} />}
      {data ? <Questions characterId={characterId} data={data} /> : !error && <p className="sharing-status">Cargando…</p>}
    </div>
  );
}
