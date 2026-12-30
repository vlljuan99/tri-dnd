import { useMemo } from 'react';
import { LoadError, SaveNotice } from './SaveNotice.jsx';
import { usePresentation, usePresentationDraft } from './usePresentation.js';
import './sharing.css';

const SECTIONS = [['languages', 'Idiomas'], ['tools', 'Herramientas y otras'], ['strengths', 'Fortalezas']];
const pick = (draft) => ({ shared: Object.fromEntries(SECTIONS.map(([key]) => [key, [...draft[key]].sort()])) });
const snapshot = (draft) => JSON.stringify(pick(draft));

function Choices({ characterId, data }) {
  const source = useMemo(() => Object.fromEntries(SECTIONS.map(([key]) => [key, data.shared[key]])), [data]);
  const { draft, change, status, flush } = usePresentationDraft(characterId, source, snapshot, pick);
  const sections = SECTIONS.filter(([key]) => data.options[key].length);

  function toggle(key, id) {
    change({ [key]: draft[key].includes(id) ? draft[key].filter((item) => item !== id) : [...draft[key], id] });
    flush();
  }

  if (!sections.length) return <p className="sharing-hint">Tu ficha aún no tiene idiomas, herramientas ni habilidades que compartir.</p>;
  return (
    <>
      {sections.map(([key, label]) => (
        <fieldset key={key} className="sharing-choices">
          <legend>{label}</legend>
          {data.options[key].map(({ id, name }) => (
            <label key={id} className="sharing-check">
              <input type="checkbox" checked={draft[key].includes(id)} onChange={() => toggle(key, id)} />
              <span>{name}</span>
            </label>
          ))}
        </fieldset>
      ))}
      <SaveNotice status={status} />
    </>
  );
}

/** Qué enseña este personaje en la hoja de grupo. Nada viene marcado. */
export default function GroupSheetSettings({ characterId, version, flush }) {
  const { data, error, retry } = usePresentation(characterId, { version, flush });
  return (
    <div className="sharing">
      <p className="sharing-hint">
        Marca lo que verán tus compañeros de campaña. El DM ya ve todas tus competencias en la ficha. Si dejas la campaña, se desmarca todo.
      </p>
      {error && <LoadError message={error} retry={retry} />}
      {data ? <Choices characterId={characterId} data={data} /> : !error && <p className="sharing-status">Cargando…</p>}
    </div>
  );
}
