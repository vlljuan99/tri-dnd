import { Fragment, useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
import { FUTURE_LEVELS, comparisonAreas, comparisonCharacter, comparisonProgress, loadComparisonClass } from '../../lib/wizardComparison.js';
import WizardDialog from './WizardDialog.jsx';
import { inputClass } from './styles.js';

const SIDES = ['a', 'b'];

function initialSides(char, classes, races, sides) {
  const has = (index) => classes.some((entry) => entry.index === index);
  const first = [char.class_index, 'fighter'].find(has) ?? classes[0].index;
  const second = ['wizard', 'fighter'].find((index) => index !== first && has(index))
    ?? classes.find((entry) => entry.index !== first)?.index ?? first;
  // La campaña puede haber cambiado desde la última comparación.
  const race = (index) => (races.some((entry) => entry.index === index) ? index : null);
  const side = (value, classIndex) => ({ classIndex: has(value?.classIndex) ? value.classIndex : classIndex, raceIndex: race(value?.raceIndex) ?? race(char.race_index) ?? '' });
  return { a: side(sides?.a, first), b: side(sides?.b, second) };
}

function Feature({ feature }) {
  return <li>{feature.name}{!feature.translated && <small>EN</small>}</li>;
}

/**
 * Compara dos combinaciones de clase y especie sobre una copia del borrador.
 * No recibe `patch`: desde aquí no se puede guardar nada.
 */
export default function CharacterComparison({ char, classes, races, classDetails, raceDetails, sides: saved, onSides, onClose, onTry }) {
  const sides = initialSides(char, classes, races, saved);
  const [active, setActive] = useState('a');
  const [results, setResults] = useState({});
  const cache = useRef(new Map());

  function load(classIndex) {
    if (!cache.current.has(classIndex)) {
      const promise = loadComparisonClass({ classIndex, classDetail: classDetails[classIndex], level: char.level ?? 1, campaignId: char.campaign_id, read: api });
      promise.catch(() => cache.current.delete(classIndex));
      cache.current.set(classIndex, promise);
    }
    return cache.current.get(classIndex);
  }

  async function build({ classIndex, raceIndex }) {
    const data = await load(classIndex);
    const context = { classDetails, raceDetails };
    const built = comparisonCharacter({ char, classIndex, raceIndex, ...context, data });
    const { resources } = classIndex.startsWith('custom:') ? { resources: [] }
      : await api(`/srd/classes/${encodeURIComponent(classIndex)}/recursos?nivel=${built.character.level}&car=${built.character.abilities.cha}`);
    return { ...built, ...comparisonAreas({ ...built, ...context, data, resources }),
      progress: comparisonProgress({ levels: data.levels, level: built.character.level, classDetail: classDetails[classIndex] }) };
  }

  const keys = SIDES.map((id) => `${sides[id].classIndex}|${sides[id].raceIndex}`);
  useEffect(() => {
    let cancelled = false;
    SIDES.forEach((id, i) => {
      build(sides[id])
        .then((result) => { if (!cancelled) setResults((all) => ({ ...all, [id]: { key: keys[i], ...result } })); })
        .catch((error) => { if (!cancelled) setResults((all) => ({ ...all, [id]: { key: keys[i], error: error.message } })); });
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, keys);

  const names = Object.fromEntries(SIDES.map((id) => [id, {
    className: classes.find((entry) => entry.index === sides[id].classIndex)?.name ?? sides[id].classIndex,
    raceName: races.find((entry) => entry.index === sides[id].raceIndex)?.name ?? 'Sin especie',
  }]));
  const ready = Object.fromEntries(SIDES.map((id, i) => [id, results[id]?.key === keys[i] ? results[id] : null]));
  const change = (id, fields) => onSides({ ...sides, [id]: { ...sides[id], ...fields } });
  const level = char.level ?? 1;

  // Cada fila tiene las dos celdas; en el móvil solo se ve la del lado activo.
  const row = (title, render, key = title) => <Fragment key={key}>
    {title && <h4>{title}</h4>}
    {SIDES.map((id) => <div key={id} className="compare-cell" data-side={id}>{render(id)}</div>)}
  </Fragment>;

  return (
    <WizardDialog title="Comparar dos personajes" wide onClose={onClose}>
      <div className="wizard-dialog-body">
        <p className="compare-note">Mirar no cambia tu borrador. Lo que aún no has elegido se completa con un ejemplo.</p>
        <div className="compare-switch" role="group" aria-label="Personaje a la vista">
          {SIDES.map((id) => (
            <button key={id} type="button" aria-pressed={active === id} onClick={() => setActive(id)}>
              <b>{names[id].className}</b>
              <span>{names[id].raceName}</span>
              <span>{ready[id]?.stats ? `${ready[id].stats.hp} PG · CA ${ready[id].stats.ac} · ${ready[id].stats.speed} pies` : '…'}</span>
            </button>
          ))}
        </div>

        <div className="compare-grid" data-active={active}>
          {row('', (id) => <div className="compare-pick" role="group" aria-label={`Personaje ${id === 'a' ? 1 : 2}`}>
            <label>Clase<select className={inputClass} value={sides[id].classIndex} onChange={(event) => change(id, { classIndex: event.target.value })}>
              {classes.map((entry) => <option key={entry.index} value={entry.index}>{entry.name}</option>)}
            </select></label>
            <label>Especie<select className={inputClass} value={sides[id].raceIndex} onChange={(event) => change(id, { raceIndex: event.target.value })}>
              {!sides[id].raceIndex && <option value="">Sin especie</option>}
              {races.map((entry) => <option key={entry.index} value={entry.index}>{entry.name}</option>)}
            </select></label>
            {ready[id]?.error ? <p role="alert">{ready[id].error}</p> : !ready[id] ? <p>Preparando…</p> : <p>
              <b>{ready[id].isDraft ? 'Tu borrador' : ready[id].sameClass ? 'Tu clase con otra especie' : 'Ejemplo recomendado'}</b>
              {ready[id].sameClass && ready[id].filled.length > 0 && ` · de ejemplo: ${ready[id].filled.join(', ')}`}
            </p>}
          </div>)}

          <h3>Al empezar · nivel {level}</h3>
          {['Defensa', 'Movilidad', 'Alcance', 'Recursos', 'Fuera de combate'].map((label) => row(label, (id) => {
            const rows = ready[id]?.areas?.find((area) => area.label === label)?.rows ?? [];
            return rows.length ? <dl>{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl> : <p>{ready[id]?.areas ? 'Ninguno' : '—'}</p>;
          }))}
          {row('Rasgos', (id) => ready[id]?.progress?.now.length
            ? <ul>{ready[id].progress.now.map((feature) => <Feature key={feature.index} feature={feature} />)}</ul> : <p>—</p>)}

          <h3>Más adelante · niveles {level + 1} a {Math.min(20, level + FUTURE_LEVELS)}</h3>
          {row('Todavía no lo tienes', (id) => ready[id]?.progress?.later.length
            ? <dl>{ready[id].progress.later.map((entry) => <div key={entry.level}><dt>Nivel {entry.level}</dt>
              <dd><ul>{entry.items.map((feature) => <Feature key={feature.index} feature={feature} />)}</ul></dd></div>)}</dl>
            : <p>{ready[id] ? 'Sin progresión registrada.' : '—'}</p>)}

          {row('', (id) => ready[id]?.isDraft ? <p>Es la clase y la especie de tu borrador.</p>
            : <button type="button" disabled={!ready[id] || Boolean(ready[id].error)} className="wizard-action"
              onClick={() => onTry({ class_index: sides[id].classIndex, ...(sides[id].raceIndex && { race_index: sides[id].raceIndex }) })}>
              Llevar {names[id].className} a mi borrador
            </button>, 'llevar')}
        </div>
      </div>
    </WizardDialog>
  );
}
