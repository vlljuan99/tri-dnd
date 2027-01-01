import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import SpellSlots from '../../components/SpellSlots.jsx';
import { formatModifier } from '../../lib/dnd.js';
import { slotLevels } from '../../lib/spellSlots.js';
import { Sigil } from '../main-menu/GameArt.jsx';
import { cellKey } from '../tactical-map/domain/cells.js';
import { rangeLabel } from '../tactical-map/domain/weaponSlots.js';
import { useBoardSpell } from '../tactical-map/hooks/useBoardSpell.js';
import TrainingBoard from './TrainingBoard.jsx';
import { INSCRIPTION } from './scene.js';
import {
  HERO_ID, aimSpell, attack, attackOptions, cast, createSession, damage, dropConcentration, investigate, move, nextTurn, previewAttack,
  previewCast, previewInvestigation, previewMove, reachableCells, spareWeapons, takeHit, tokenAt, tokenOf, trainingHero, trainingSpells,
} from './session.js';
import './training.css';

const keys = (cells) => new Set((cells ?? []).map(({ col, row }) => cellKey(col, row)));
const MOVE = { type: 'move', cell: null };

/**
 * Turno de entrenamiento a pantalla completa. Vive solo en memoria: no llama a
 * ninguna ruta de escritura y se descarta al cerrar.
 */
export default function TrainingDialog({ char, classDetail, levelRow, spellEntries, maxSpellLevel, onClose, onPresent }) {
  const dialog = useRef(null);
  const title = useRef(null);
  const resultRef = useRef(null);
  const aimRef = useRef(null);
  const [equipped, setEquipped] = useState(null);
  const [session, setSession] = useState(() => createSession(trainingHero(char, { classDetail, levelRow })));
  const [mode, setMode] = useState(MOVE);
  const { choose, loadError, loadingSpell } = useBoardSpell(char.campaign_id, (selection) => plan({ type: 'spell', selection: aimSpell(session, selection) }));

  const { hero, result, pending, concentration } = session;
  const me = tokenOf(session, HERO_ID);
  const options = useMemo(() => attackOptions(hero), [hero]);
  const spells = useMemo(() => trainingSpells(hero, spellEntries, maxSpellLevel), [hero, spellEntries, maxSpellLevel]);
  const spares = spareWeapons(char, hero);

  // `close()` devuelve el foco al botón que abrió el ensayo.
  useLayoutEffect(() => {
    const node = dialog.current;
    node.showModal();
    title.current.focus({ preventScroll: true });
    return () => node.close();
  }, []);

  // El botón pulsado desaparece al resolver: el foco pasa al resultado.
  useLayoutEffect(() => {
    if (!result) return;
    (resultRef.current?.querySelector('button') ?? resultRef.current)?.focus({ preventScroll: true });
    resultRef.current?.scrollIntoView({ block: 'nearest' });
  }, [result]);

  function restart(weaponId = equipped) {
    setEquipped(weaponId);
    setSession(createSession(trainingHero(char, { classDetail, levelRow, equipped: weaponId })));
    setMode(MOVE);
    title.current.focus({ preventScroll: true });
  }

  function resolve(next) {
    if (next === session) return;
    setSession(next);
    setMode((current) => (current.type === 'attack' ? { ...current, targetId: null } : MOVE));
  }

  // En el móvil las acciones quedan por debajo: se enseña lo que se prepara.
  function plan(next) {
    setMode(next);
    requestAnimationFrame(() => aimRef.current?.scrollIntoView({ block: 'nearest' }));
  }

  const onInscription = (cell) => cell.col === INSCRIPTION.col && cell.row === INSCRIPTION.row;

  function pick(cell) {
    if (mode.type !== 'spell' && onInscription(cell)) {
      plan({ type: 'search' });
    } else if (mode.type === 'spell') {
      plan({ ...mode, selection: { ...mode.selection, aim: { x: cell.col, y: cell.row } } });
    } else if (mode.type === 'attack') {
      const token = tokenAt(session, cell);
      if (token?.kind === 'enemigo') plan({ ...mode, targetId: token.id });
    } else {
      plan({ type: 'move', cell });
    }
  }

  const route = mode.type === 'move' && mode.cell ? previewMove(session, mode.cell) : null;
  const strike = mode.type === 'attack' && mode.targetId ? previewAttack(session, mode.option, mode.targetId) : null;
  const spell = mode.type === 'spell' ? previewCast(session, mode.selection) : null;
  const search = mode.type === 'search' ? previewInvestigation(session) : null;
  const target = strike?.target;
  const aim = mode.selection?.aim;
  const chosen = search ? INSCRIPTION : mode.type === 'move' ? mode.cell : mode.type === 'attack' ? target : aim && { col: aim.x, row: aim.y };
  const reach = mode.type === 'move' || search
    ? reachableCells(session)
    : mode.type === 'attack' ? session.tokens.filter((token) => previewAttack(session, mode.option, token.id).range?.canAttack) : [];
  const levels = mode.type === 'spell' ? slotLevels(session.slots, mode.selection.spell.level) : [];
  const placed = Boolean(route || strike || aim);
  const cancel = () => setMode(MOVE);

  return (
    <dialog ref={dialog} className="training" aria-labelledby="training-title"
      onCancel={(event) => { event.preventDefault(); if (placed || mode.type !== 'move') cancel(); else onClose(); }}>
      <header className="training-top">
        <div>
          <h2 id="training-title" ref={title} tabIndex={-1}>El puente de entrenamiento</h2>
          <p>Ensaya con una copia de {hero.name}. Aquí nada se guarda y los enemigos no responden.</p>
        </div>
        <button type="button" className="wizard-action" onClick={() => restart()}>Reiniciar</button>
        <button type="button" className="wizard-action" onClick={onClose}><Sigil name="exit" size={18} />Volver al resumen</button>
      </header>

      <div className="training-body">
        <TrainingBoard session={session} onPick={pick} chosen={chosen ? cellKey(chosen.col, chosen.row) : null}
          label="Puente de entrenamiento. Muévete con las flechas y elige con Intro."
          marks={{ reach: keys(reach), path: keys(route?.path), area: keys(spell?.cells), zone: keys(concentration?.cells) }} />

        <div className="training-panel">
          <ul className="training-stats" aria-label="Estado del turno">
            <li><span>Turno</span><b>{session.turn}</b></li>
            <li><span>PG</span><b>{me.hp}/{me.hpMax}</b></li>
            <li><span>Movimiento</span><b>{session.movement * 5} pies</b></li>
            <li data-spent={session.actionUsed || undefined}><span>Acción</span>
              <b>{!session.actionUsed ? 'Libre' : session.attacksLeft ? `Ataques: ${session.attacksLeft}` : 'Usada'}</b></li>
            <li data-spent={session.bonusUsed || undefined}><span>Adicional</span><b>{session.bonusUsed ? 'Usada' : 'Libre'}</b></li>
          </ul>
          {session.slots?.length > 0 && <SpellSlots slots={session.slots} />}

          {concentration && (
            <div className="training-focus">
              <p><b>Concentración: {concentration.name}.</b> Solo puedes mantener un conjuro así. Si recibes daño, tiras Constitución para no perderlo.</p>
              <button type="button" className="wizard-action" onClick={() => resolve(takeHit(session))}>Recibir una flecha</button>
              <button type="button" className="wizard-action" onClick={() => resolve(dropConcentration(session))}>Soltar</button>
            </div>
          )}

          {result && (
            <section ref={resultRef} tabIndex={-1} className="training-result" data-tone={result.tone} aria-label="Resultado">
              <div role="status">
                <h3>{result.title}</h3>
                <dl>
                  <dt>Causa</dt><dd>{result.cause}</dd>
                  <dt>Coste</dt><dd>{result.cost}</dd>
                  <dt>Resultado</dt><dd>{result.effect}</dd>
                </dl>
              </div>
              {pending && <button type="button" className="wizard-action is-primary" onClick={() => resolve(damage(session))}>Tirar daño</button>}
            </section>
          )}

          <section ref={aimRef} className="training-aim" aria-label="Lo que vas a hacer">
            <div aria-live="polite">
              {mode.type === 'move' && (route
                ? <p>{route.ok ? `Mover hasta ahí cuesta ${route.cost * 5} pies de ${session.movement * 5}.` : route.error}</p>
                : <p>{result ? 'Elige otra casilla o una acción.' : 'Elige una casilla con punto para moverte, o una acción.'}</p>)}
              {search && <>
                <h3>Investigar la inscripción</h3>
                <p>Prueba de Inteligencia (Investigación): 1d20 {formatModifier(search.bonus)} contra CD {INSCRIPTION.dc} ({search.breakdown}). Gasta tu acción.</p>
                {search.error && <p className="training-stop">{search.error}</p>}
              </>}
              {mode.type === 'attack' && <>
                <h3>{mode.option.name}</h3>
                {!strike && <p>{rangeLabel(mode.option.geometry)}. Elige a un enemigo en el puente.</p>}
                {strike && <>
                  <p><b>{target.name}</b> · CA {target.ac} · a {strike.distance * 5} pies</p>
                  <p>Para acertar: {strike.summary.hitFormula} ({strike.summary.hitBreakdown}). Si aciertas: {strike.summary.damageFormula} {strike.summary.damageType}.</p>
                  {strike.effects.advantage !== 'none' && <p>{strike.effects.advantage === 'dis' ? 'Desventaja' : 'Ventaja'}: {[...strike.effects.advantageReasons, ...strike.effects.disadvantageReasons].join(', ')}.</p>}
                  {strike.error && <p className="training-stop">{strike.error}</p>}
                </>}
              </>}
              {mode.type === 'spell' && <>
                <h3>{mode.selection.spell.name}</h3>
                <p><b>Coste simulado:</b> {spell.cost.text}</p>
                {mode.selection.data.concentration && <p>{concentration
                  ? `Pide concentración: dejarás de concentrarte en ${concentration.name}.`
                  : 'Pide concentración: solo puedes mantener un conjuro así a la vez.'}</p>}
                {!aim && <p>{mode.selection.area ? 'Elige dónde colocar el área.' : mode.selection.spell.heals ? 'Elige a quién curar.' : 'Elige a un enemigo.'}</p>}
                {aim && mode.selection.area && <p>
                  {spell.affected.length ? `Dentro: ${spell.affected.map((token) => token.name).join(', ')}.` : 'No hay nadie dentro.'} Puedes moverla antes de lanzar.
                </p>}
                {aim && !mode.selection.area && spell.affected[0] && <p>Objetivo: {spell.affected[0].name}.</p>}
                {spell.allies.length > 0 && <p className="training-stop">⚠ También alcanza a los tuyos: {spell.allies.map((token) => token.name).join(', ')}.</p>}
                {spell.error && <p className="training-stop">{spell.error}</p>}
              </>}
            </div>
            {levels.length > 1 && (
              <label>Espacio <select value={mode.selection.slotLevel}
                onChange={(event) => setMode({ ...mode, selection: { ...mode.selection, slotLevel: Number(event.target.value) } })}>
                {levels.map((level) => <option key={level} value={level}>Nivel {level}</option>)}
              </select></label>
            )}
            {(placed || mode.type !== 'move') && (
              <div className="training-confirm">
                {route && <button type="button" className="wizard-action is-primary" disabled={!route.ok} onClick={() => resolve(move(session, mode.cell))}>Mover aquí</button>}
                {search && <button type="button" className="wizard-action is-primary" disabled={!search.ok} onClick={() => resolve(investigate(session))}>Investigar</button>}
                {strike && <button type="button" className="wizard-action is-primary" disabled={!strike.ok} onClick={() => resolve(attack(session, mode.option, mode.targetId))}>Atacar</button>}
                {aim && <button type="button" className="wizard-action is-primary" disabled={!spell.ok} onClick={() => resolve(cast(session, mode.selection))}>Lanzar</button>}
                <button type="button" className="wizard-action" onClick={cancel}>Cancelar</button>
              </div>
            )}
          </section>

          <section className="training-actions" aria-label="Acciones">
            <h3>Tus acciones</h3>
            <button type="button" aria-pressed={mode.type === 'move'} onClick={cancel}>Moverte</button>
            <button type="button" aria-pressed={mode.type === 'search'} onClick={() => plan({ type: 'search' })}>Investigar la inscripción</button>
            {options.map((option) => (
              <button key={option.id} type="button" aria-pressed={mode.option?.id === option.id}
                onClick={() => plan({ type: 'attack', option, targetId: null })}>{option.name}</button>
            ))}
            {spells.map((entry) => (
              <button key={entry.index} type="button" aria-pressed={mode.selection?.spell.index === entry.index} disabled={Boolean(loadingSpell)}
                onClick={() => choose(entry, { spell_slots: session.slots })}>
                {entry.name}<small>{Number(entry.level) ? `Nivel ${entry.level}` : 'Truco'}{entry.practice ? ' · de práctica' : ''}</small>
              </button>
            ))}
            {spells.some((entry) => entry.practice) && <p>Los conjuros de práctica son de tu clase, pero no los tienes preparados.</p>}
            {loadError && <p role="alert" className="training-stop">{loadError}</p>}
          </section>

          {spares.length > 0 && (
            <section className="training-actions" aria-label="Probar otro equipo">
              <h3>Repetir con otra arma</h3>
              {spares.map((item) => <button key={item.id} type="button" onClick={() => restart(item.id)}>{item.name}</button>)}
              <p>Empuñarla reinicia el ensayo. Tu equipo real no cambia.</p>
            </section>
          )}

          <button type="button" className="wizard-action" disabled={me.hp <= 0} onClick={() => { setSession(nextTurn(session)); setMode(MOVE); }}>Empezar otro turno</button>
          <button type="button" className="wizard-action" onClick={onPresent}>Terminar y conocer a tu héroe</button>
        </div>
      </div>
    </dialog>
  );
}
