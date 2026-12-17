import { Component, lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { ABILITIES, abilityModifier, CLASS_NAMES, formatModifier } from '../../lib/dnd.js';
import { play } from '../../lib/sfx/index.js';
import { Sigil } from '../main-menu/GameArt.jsx';
import { tablePath } from '../main-menu/menu.js';
import LevelUpDialog from '../../components/LevelUpDialog.jsx';
import { useBoardReducedMotion } from '../tactical-map/hooks/useBoardReducedMotion.js';
import Workshop from './Workshop.jsx';
import { appearance, portraits } from './appearance.js';
import './hall.css';

const HeroFigure = lazy(() => import('./HeroFigure.jsx'));
let webGLAvailable;
export function supportsFigure() {
  if (webGLAvailable === undefined) {
    const gl = document.createElement('canvas').getContext('webgl2');
    webGLAvailable = Boolean(gl);
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return webGLAvailable;
}

function Portrait({ hero }) {
  const sources = portraits(hero);
  const [index, setIndex] = useState(0);
  return sources[index]
    ? <img src={sources[index]} alt={hero.name} onError={() => setIndex(index + 1)} />
    : <Sigil name="hero" size={48} />;
}

// Un navegador sin WebGL sigue teniendo acceso a la ficha y al equipo.
export class FigureBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function Showcase({ hero, look, editing }) {
  const [portrait, setPortrait] = useState(false);
  const [preview,setPreview] = useState(0);
  const reduced = useBoardReducedMotion();
  const [angle, setAngle] = useState(-.25);
  const drag = useRef(null);
  useEffect(() => { if (editing) setPortrait(false); }, [editing]);
  const picture = <div className="hero-picture"><Portrait key={hero.id} hero={hero} /></div>;
  const turn = (step) => setAngle((value) => value + step);
  return (
    <div className="hero-showcase">
      <div className="hero-dial" aria-hidden="true" />
      {!supportsFigure() ? picture : <>
      {portrait ? picture : (
        <FigureBoundary fallback={picture}>
          <div className="hero-model"
            onPointerDown={(event) => {
              if (!event.isPrimary) return;
              drag.current = event.clientX;
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (!event.isPrimary || drag.current == null) return;
              turn((event.clientX - drag.current) * .014);
              drag.current = event.clientX;
            }}
            onLostPointerCapture={() => { drag.current = null; }}
          >
            <Suspense fallback={picture}><HeroFigure preview={reduced ? 0 : preview} angle={angle} look={look} /></Suspense>
          </div>
        </FigureBoundary>
      )}
      <div className="hero-rotation">
        {!portrait && <button aria-label="Girar a la izquierda" onClick={() => turn(-Math.PI/4)}><Sigil name="left" /></button>}
        {!portrait && !reduced && <button className="hero-demo" onClick={() => setPreview(performance.now())}>Animar</button>}
        {!editing && <button onClick={() => { setPortrait(!portrait); play('ui.click'); }}>
          <Sigil name={portrait ? 'die' : 'hero'} size={18} />
          {portrait ? 'Miniatura' : 'Retrato'}
        </button>}
        {!portrait && <button aria-label="Girar a la derecha" onClick={() => turn(Math.PI/4)}><Sigil name="right" /></button>}
      </div>
      </>}
    </div>
  );
}

function HeroStats({ hero, gear }) {
  return (
    <>
      <div className="hero-vitals">
        <div>
          <span>Puntos de golpe</span>
          <b>{hero.hp_current} / {hero.hp_max}</b>
          <meter min={0} max={Math.max(1, hero.hp_max)} value={hero.hp_current} aria-label="Puntos de golpe" />
        </div>
        <div><span title="Clase de armadura">CA</span><b>{hero.ac}</b></div>
        <div><span>Velocidad</span><b>{hero.speed} pies</b></div>
      </div>
      <dl className="hero-scores">
        {ABILITIES.map(({ key, short, name }) => {
          const value = hero.abilities?.[key];
          return (
            <div key={key} title={name}>
              <dt><abbr title={name}>{short}</abbr></dt>
              <dd>{value ?? '—'}<small>{Number.isInteger(value) && formatModifier(abilityModifier(value))}</small></dd>
            </div>
          );
        })}
      </dl>
      <h4>Equipo en uso</h4>
      {gear.length ? <dl className="hero-gear">
        {gear.map((item) => <div key={item.slot}><dt>{item.label}</dt><dd>{item.name}</dd></div>)}
      </dl> : <p className="hero-muted">Sin objetos equipados</p>}
    </>
  );
}

function SelectedHero({ hero, title, campaign, onRemove, onUpdate, onEdit, look }) {
  const draft = hero.status === 'draft';
  const [leveling, setLeveling] = useState(null);
  const [upgrade, setUpgrade] = useState(false);
  useEffect(() => {
    if (draft) return;
    const controller = new AbortController();
    api('/characters/' + hero.id, { signal: controller.signal })
      .then((response) => { if (!controller.signal.aborted) setLeveling(response.leveling); })
      .catch(() => setLeveling(null));
    return () => controller.abort();
  }, [hero.id, hero.level, draft]);

  return (
    <>
      <section className="hero-sheet" aria-label="Personaje seleccionado">
        <div aria-live="polite">
          <div className="hero-rank">{draft ? 'Borrador' : 'Nivel ' + hero.level} <i /> {title}</div>
          <h3>{hero.name}</h3>
        </div>
        {campaign && !draft && <Link className="hero-table" to={tablePath(campaign)}>
          <Sigil name={campaign.isLive ? 'fire' : 'map'} size={18} />
          <span>{campaign.name}</span>
          <b>{campaign.isLive ? 'Jugar' : 'Ir a la mesa'}</b><Sigil name="right" size={15} />
        </Link>}
        {draft ? <p className="hero-muted">Retoma la creación de tu héroe desde el último paso guardado.</p>
          : <HeroStats hero={hero} gear={look.gear} />}
        <div className="hero-actions">
          <Link className="bg-ember" onClick={() => play('ui.click')} to={'/personajes/' + hero.id + (draft ? '/asistente' : '')}>
            <Sigil name="book" size={19} />{draft ? 'Continuar creación' : 'Abrir ficha'}
          </Link>
          <button className="hero-upgrade" onClick={onEdit}>Personalizar</button>
          {leveling?.canLevelUp && leveling.preview && <button className="hero-upgrade" onClick={() => setUpgrade(true)}>
            Subir al nivel {leveling.preview.toLevel}
          </button>}
        </div>
        <button className="hero-remove" onClick={() => onRemove(hero)}>{draft ? 'Descartar borrador' : 'Retirar personaje'}</button>
      </section>
      {upgrade && leveling?.preview && <LevelUpDialog characterId={hero.id} character={hero} preview={leveling.preview}
        onClose={() => setUpgrade(false)}
        onDone={(updated) => { setUpgrade(false); setLeveling(null); onUpdate(updated); }} />}
    </>
  );
}

export default function HeroHall({ heroes, names, onCreate, creating, onRemove, onUpdate }) {
  const [paint, setPaint] = useState(null);
  const [selected, setSelected] = useState(null);
  const [campaigns, setCampaigns] = useState([]);
  const hero = heroes.find((row) => row.id === selected) ?? heroes[0];
  const look = useMemo(() => hero && appearance(hero), [hero]);
  const editing = paint !== null;
  const preview = editing ? { ...look, visual: { ...look.visual, paint } } : look;
  const roster = useRef(null);
  useEffect(() => {
    const controller = new AbortController();
    api('/campaigns', { signal: controller.signal }).then((data) => setCampaigns(data.campaigns)).catch(() => {});
    return () => controller.abort();
  }, []);

  function title(row) {
    const { classes, races } = names[row.campaign_id] ?? names.null ?? {};
    return [classes?.[row.class_index] ?? CLASS_NAMES[row.class_index], races?.[row.race_index]].filter(Boolean).join(' · ') || 'Aventurero';
  }

  function select(row) {
    setSelected(row.id);
    play('ui.click');
  }

  function move(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || !['ArrowRight','ArrowLeft'].includes(event.key)) return;
    event.preventDefault();
    const index = (heroes.indexOf(hero) + (event.key === 'ArrowRight' ? 1 : -1) + heroes.length) % heroes.length;
    select(heroes[index]);
    roster.current.children[index].focus();
  }

  if (!hero) return (
    <div className="hero-empty">
      <Sigil name="hero" size={52} />
      <h3>Tu primer aventurero</h3>
      <p>Elige una clase, dale un nombre y prepara su equipo.</p>
      <button className="bg-ember" disabled={creating} onClick={onCreate}>Crear personaje</button>
    </div>
  );

  return (
    <>
      {!editing && <div className="hero-lineup">
        <div ref={roster} className="hero-roster" role="group" aria-label="Tus personajes" onKeyDown={move}>
          {heroes.map((row) => (
            <button key={row.id} aria-label={row.name} aria-pressed={hero.id === row.id} onClick={() => select(row)} title={row.name}>
              <Portrait hero={row} />
              <span>{row.name}<small>{row.status === 'draft' ? 'Borrador' : title(row)}</small></span>
            </button>
          ))}
        </div>
        <button className="hero-create" onClick={onCreate} disabled={creating} aria-label="Crear personaje" title="Crear personaje">
          <b aria-hidden="true">+</b><span>Crear personaje</span>
        </button>
      </div>}
      <div className={editing ? 'hero-stage painting' : 'hero-stage'}>
        <Showcase hero={hero} look={preview} editing={editing} />
        {editing ? <Workshop hero={hero} visual={preview.visual} setPaint={setPaint} webGL={supportsFigure()}
          onClose={() => setPaint(null)} onSave={(updated) => { onUpdate(updated); setPaint(null); play('ui.click'); }} /> :
        <SelectedHero key={hero.id} hero={hero} look={look} title={title(hero)}
          campaign={campaigns.find((item) => item.id === hero.campaign_id)}
          onEdit={() => setPaint(look.visual.paint)} onRemove={onRemove} onUpdate={onUpdate} />}
      </div>
    </>
  );
}
