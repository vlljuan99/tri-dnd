import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { ABILITIES } from '../../lib/dnd.js';
import LevelChanges from './LevelChanges.jsx';
import { AbilityChoice, HitPointChoice, SpellChoice, StyleChoice, SubclassChoice } from './LevelChoices.jsx';
import Modal from './Modal.jsx';
import './level-up.css';

const STATUS = { pendiente: 'Esperando a tu DM', aprobada: 'Aprobada', rechazada: 'Rechazada', retirada: 'Retirada' };
const abilityName = (key) => ABILITIES.find((entry) => entry.key === key)?.name ?? key;

// Al enviar una corrección, su aviso queda a la vista aunque se estuviera más abajo.
const bringIntoView = (element) => element?.scrollIntoView({ block: 'center' });

/** En una frase, lo que se decidió en una subida. */
export function decisionText({ hpGained, hpMethod, hpRoll, abilityIncreases = {}, subclass, fightingStyle, spells = [], forgotten }) {
  return [
    `${hpGained} PG (${hpMethod === 'tirada' ? `tirada: ${hpRoll}` : 'valor fijo'})`,
    ...Object.entries(abilityIncreases).map(([key, value]) => `${abilityName(key)} +${value}`),
    subclass?.name,
    fightingStyle && `estilo ${fightingStyle.name}`,
    spells.length ? `aprende ${spells.map(({ name }) => name).join(', ')}` : null,
    forgotten ? `olvida ${forgotten.name}` : null,
  ].filter(Boolean).join(' · ');
}

function Correction({ characterId, character, entry, onDone, onCancel }) {
  const [base, setBase] = useState(null);
  const [choices, setChoices] = useState(null);
  const [impact, setImpact] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const url = `/characters/${characterId}`;

  useEffect(() => {
    api(`${url}/subidas/${entry.id}`).then((response) => { setBase(response); setChoices(response.choices); }).catch((cause) => setError(cause.message));
  }, [url, entry.id]);

  useEffect(() => {
    if (!base || choices === base.choices) return undefined;
    let cancelled = false;
    api(`${url}/correcciones`, { method: 'POST', body: { preview: true, levelupId: entry.id, choices } })
      .then((response) => { if (!cancelled) { setImpact(response.impact); setError(''); } })
      .catch((cause) => { if (!cancelled) { setImpact(null); setError(cause.message); } });
    return () => { cancelled = true; };
  }, [url, entry.id, base, choices]);

  if (!base) return <p role="status" className="level-hint">{error || 'Cargando esa subida…'}</p>;
  const { options } = base;
  const own = choices.spells.filter((index) => options.spells?.entries.some((spell) => spell.index === index));
  const cantrips = own.filter((index) => !options.spells.entries.find((spell) => spell.index === index).meta.level).length;
  // El servidor da el hueco de aquella subida; aquí solo se cuenta lo elegido.
  const state = {
    ...base,
    choices,
    hp: { ...base.hp, method: choices.hpMethod },
    spellsLeft: options.spells ? {
      cantrips: Math.max(0, options.spells.cantrips - cantrips),
      spells: Math.max(0, options.spells.spells + (choices.forget && !base.choices.forget ? 1 : 0) - (own.length - cantrips)),
    } : base.spellsLeft,
  };
  const change = (patch) => setChoices((current) => ({ ...current, ...patch }));
  const send = async (event) => {
    event.preventDefault();
    try {
      onDone((await api(`${url}/correcciones`, { method: 'POST', body: { levelupId: entry.id, choices, reason } })).corrections);
    } catch (cause) {
      setError(cause.message);
    }
  };
  return (
    <form className="level-correction" onSubmit={send}>
      <HitPointChoice state={state} onChange={change} locked />
      {options.abilityPoints > 0 && <AbilityChoice state={state} abilities={base.abilities} onChange={change} />}
      {options.subclasses.length > 0 && <SubclassChoice state={state} onChange={change} />}
      {options.fightingStyles.length > 0 && <StyleChoice state={state} onChange={change} />}
      {options.spells && (options.spells.cantrips > 0 || options.spells.spells > 0) && <SpellChoice state={state} onChange={change} />}
      {impact && <><h4>Cómo quedaría hoy tu ficha</h4><LevelChanges changes={impact} /></>}
      <label className="level-field">Motivo para tu DM
        <input value={reason} maxLength={200} onChange={(event) => setReason(event.target.value)} required />
      </label>
      {error && <p role="alert" className="level-error">{error}</p>}
      <div className="level-footer">
        <button type="button" onClick={onCancel}>Cancelar</button>
        <button type="submit" className="is-primary" disabled={!impact || !reason.trim()}>Proponer al DM</button>
      </div>
    </form>
  );
}

function History({ characterId, character, history }) {
  const [corrections, setCorrections] = useState([]);
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const url = `/characters/${characterId}/correcciones`;
  useEffect(() => { api(url).then((response) => setCorrections(response.corrections)).catch(() => {}); }, [url]);
  const open = corrections.find(({ status }) => status === 'pendiente');
  const withdraw = () => api(`${url}/${open.id}`, { method: 'DELETE' })
    .then((response) => setCorrections(response.corrections)).catch((cause) => setError(cause.message));

  if (!history.length) return <p className="level-hint">Todavía no has subido ningún nivel con {character.name}.</p>;
  return (
    <>
      {open && (
        <div ref={bringIntoView} className="level-notice" role="status">
          <strong>Corrección del nivel {open.toLevel}: esperando a tu DM.</strong> {open.reason}
          {open.problem && <p>{open.problem}</p>}
          <button type="button" onClick={withdraw}>Retirarla</button>
        </div>
      )}
      {error && <p role="alert" className="level-error">{error}</p>}
      <ol className="level-history">
        {history.map((entry) => (
          <li key={entry.id}>
            <div>
              <h3>Nivel {entry.toLevel}</h3>
              <time dateTime={`${entry.at.replace(' ', 'T')}Z`}>{new Date(`${entry.at.replace(' ', 'T')}Z`).toLocaleDateString('es')}</time>
              {entry.reason && <p className="level-reason">{entry.reason}</p>}
              <p>{decisionText(entry)}</p>
              {entry.original && <p className="level-hint">Corregido. Al principio: {decisionText(entry.original)}</p>}
              {corrections.filter(({ levelupId, status }) => levelupId === entry.id && status === 'rechazada').map((item) => (
                <p key={item.id} className="level-hint">{STATUS[item.status]}: {item.reason}</p>
              ))}
              {entry.changes.length > 0 && <details><summary>Qué cambió</summary><LevelChanges changes={entry.changes} /></details>}
            </div>
            {!open && character.campaign_id && editing !== entry.id && <button type="button" onClick={() => setEditing(entry.id)}>Corregir</button>}
            {editing === entry.id && (
              <Correction characterId={characterId} character={character} entry={entry} onCancel={() => setEditing(null)}
                onDone={(next) => { setCorrections(next); setEditing(null); }} />
            )}
          </li>
        ))}
      </ol>
    </>
  );
}

function Progression({ characterId }) {
  const [data, setData] = useState(null);
  const [only, setOnly] = useState(false);
  const [error, setError] = useState('');
  const url = `/characters/${characterId}/progresion`;
  useEffect(() => { api(url).then(setData).catch((cause) => setError(cause.message)); }, [url]);
  if (!data) return <p role="status" className="level-hint">{error || 'Abriendo tu progresión…'}</p>;
  if (!data.levels.length) return <p className="level-hint">Esta clase no tiene progresión en el compendio.</p>;

  const save = (body) => api(url, { method: 'PUT', body }).then((response) => { setData(response); setError(''); }).catch((cause) => setError(cause.message));
  const all = data.levels.flatMap((entry) => [...entry.features, ...entry.subclassFeatures]);
  const favourites = all.filter(({ favourite }) => favourite).map(({ index }) => index);
  const toggle = (index) => save({ favourites: favourites.includes(index) ? favourites.filter((each) => each !== index) : [...favourites, index] });
  const { simulation } = data;
  const choices = simulation?.choices ?? {};
  const simulate = (toLevel, abilities = choices) => save({ simulation: toLevel ? { toLevel, abilities } : null });
  const improvements = data.levels.filter(({ level, improvement }) => improvement && level > data.level && level <= (simulation?.toLevel ?? 0));
  // Cada mejora se elige con dos desplegables: el mismo atributo dos veces suma 2.
  const picks = (level) => Object.entries(choices[level] ?? {}).flatMap(([key, value]) => Array(value).fill(key));
  const pick = (level, slot, key) => {
    const next = [...picks(level)];
    next[slot] = key;
    const spread = {};
    for (const each of next.filter(Boolean)) spread[each] = (spread[each] ?? 0) + 1;
    simulate(simulation.toLevel, { ...choices, [level]: spread });
  };

  return (
    <>
      <p className="level-hint">Mirar y simular no cambia tu ficha ni gasta un nivel concedido.</p>
      {error && <p role="alert" className="level-error">{error}</p>}
      {data.level < 20 && (
        <section className="level-simulation">
          <label className="level-field">Imagina a tu personaje a nivel
            <select value={simulation?.toLevel ?? ''} onChange={(event) => simulate(Number(event.target.value) || null)}>
              <option value="">Sin simular</option>
              {data.levels.filter(({ level }) => level > data.level).map(({ level }) => <option key={level} value={level}>{level}</option>)}
            </select>
          </label>
          {improvements.map(({ level }) => (
            <fieldset key={level} className="level-pair">
              <legend>Mejora del nivel {level}</legend>
              {[0, 1].map((slot) => (
                <select key={slot} value={picks(level)[slot] ?? ''} aria-label={`Punto ${slot + 1} del nivel ${level}`} onChange={(event) => pick(level, slot, event.target.value)}>
                  <option value="">—</option>
                  {ABILITIES.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
                </select>
              ))}
            </fieldset>
          ))}
          {simulation && (
            <>
              {simulation.notes.map((note) => <p key={note} className="level-hint">{note}</p>)}
              <h4>Nivel {data.level} frente a nivel {simulation.toLevel}</h4>
              <LevelChanges changes={simulation.changes} />
            </>
          )}
        </section>
      )}
      <label className="level-check"><input type="checkbox" checked={only} onChange={(event) => setOnly(event.target.checked)} /> Solo mis favoritos</label>
      <ol className="level-road">
        {data.levels.map((entry, position) => {
          const slots = String(entry.spellSlots) !== String(data.levels[position - 1]?.spellSlots ?? '') && entry.spellSlots.some(Boolean);
          const features = [...entry.features, ...entry.subclassFeatures].filter(({ favourite }) => !only || favourite);
          if (only && !features.length) return null;
          return (
            <li key={entry.level} data-reached={entry.level <= data.level || undefined} aria-current={entry.level === data.level ? 'step' : undefined}>
              <h3>{entry.level}</h3>
              <ul>
                {entry.improvement && !only && <li>Mejora de característica</li>}
                {slots && !only && <li>Más espacios de conjuro</li>}
                {features.filter(({ index }) => !index.includes('ability-score-improvement')).map((feature) => (
                  <li key={feature.index}>
                    <button type="button" aria-pressed={feature.favourite} onClick={() => toggle(feature.index)}
                      aria-label={`${feature.favourite ? 'Quitar de favoritos' : 'Marcar como favorito'}: ${feature.name}`}>{feature.favourite ? '★' : '☆'}</button>
                    {feature.desc ? <details><summary>{feature.name}{!feature.translated && <small> EN</small>}</summary><p>{feature.desc}</p></details>
                      : <span>{feature.name}{!feature.translated && <small> EN</small>}</span>}
                    {!feature.automatic && <em title="La ficha no lo aplica sola">Lo lleva la mesa</em>}
                  </li>
                ))}
                {!only && !entry.improvement && !slots && !features.length && <li className="level-hint">Sin rasgos nuevos</li>}
              </ul>
            </li>
          );
        })}
      </ol>
    </>
  );
}

/** Tu recorrido: lo que viene hasta el nivel 20 y lo que ya decidiste. */
export default function LevelJourney({ characterId, character, history = [] }) {
  const [tab, setTab] = useState(null);
  return (
    <>
      <button type="button" className="level-journey-open" onClick={() => setTab('camino')}>Ver progresión e historial</button>
      {tab && (
        <Modal label={`Progresión de ${character.name}`} onClose={() => setTab(null)} wide>
          <header className="level-header">
            <h2>Progresión de {character.name}</h2>
            <button type="button" onClick={() => setTab(null)} aria-label="Cerrar">✕</button>
          </header>
          <div className="level-tabs">
            {[['camino', 'Hasta el nivel 20'], ['historial', 'Historial']].map(([id, label]) => (
              <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>
            ))}
          </div>
          <div className="level-body">
            {tab === 'camino' ? <Progression characterId={characterId} />
              : <History characterId={characterId} character={character} history={history} />}
          </div>
        </Modal>
      )}
    </>
  );
}
