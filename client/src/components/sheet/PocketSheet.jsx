import { useState } from 'react';
import { useFavorites } from '../../hooks/useFavorites.js';
import { conditionLabel, conditionSymbol } from '../../features/tactical-map/domain/conditions.js';
import { HudIcon } from '../../features/tactical-map/icons/HudIcon.jsx';
import { ABILITIES, formatModifier, saveBonus, skillBonus } from '../../lib/dnd.js';
import { changeHitPoints, isHeld, pocketActions, POCKET_SECTIONS } from '../../lib/pocketSheet.js';
import { vitality } from '../../lib/sheetView.js';
import { useRoom } from '../../store/socket.js';
import ClassResources from '../ClassResources.jsx';
import RollCard from '../RollCard.jsx';
import SpellCast from '../SpellCast.jsx';
import SpellSlots from '../SpellSlots.jsx';
import WeaponRow from '../WeaponRow.jsx';
import PocketFavoritesDialog from './PocketFavoritesDialog.jsx';
import './pocket.css';

function Favorite({ entry, char, rulesChar, editable, spellBlock, onRoll, onCheck, onOpenGear, flush, setResources }) {
  const { type, name, source } = entry;
  if (!source) return <p className="pocket-lost"><strong>{name}</strong> Ya no está en tu ficha.</p>;
  if (type === 'arma') {
    return isHeld(source) ? <WeaponRow item={source} char={char} onRoll={onRoll} disabled={false} /> : (
      <div className="pocket-row">
        <span><strong>{source.name}</strong><small>En la mochila</small></span>
        {editable && <button type="button" onClick={onOpenGear} aria-label={`Ir al equipo para sacar ${source.name}`}>Ir al equipo</button>}
      </div>
    );
  }
  if (type === 'habilidad') {
    const bonus = skillBonus(rulesChar, source);
    return (
      <button type="button" className="pocket-check" onClick={() => onCheck(source.name, bonus, { ability: source.ability })}>
        <span>{source.name}</span><b>{formatModifier(bonus)}</b>
      </button>
    );
  }
  return (
    <div className="pocket-row pocket-spell">
      <span><strong>{source.name}</strong><small>{Number(source.level) ? `Nivel ${source.level}` : 'Truco'}</small></span>
      {(editable || !Number(source.level)) && (
        <SpellCast char={rulesChar} spell={source} onRoll={onRoll} beforeCast={flush} onCast={setResources} blocked={spellBlock(source)} />
      )}
    </div>
  );
}

function HitPoints({ char, editable, patch }) {
  const { percent, tempPercent, state } = vitality(char);
  const change = (amount) => patch(changeHitPoints(char, amount));
  const step = (amount) => (
    <button key={amount} type="button" onClick={() => change(amount)} data-step={Math.abs(amount)}
      disabled={!editable || (amount < 0 ? char.hp_current <= 0 && char.hp_temp <= 0 : char.hp_current >= char.hp_max)}
      aria-label={amount < 0 ? `Quitar ${-amount} PG` : `Curar ${amount} PG`}>{amount < 0 ? `−${-amount}` : `+${amount}`}</button>
  );
  return (
    <div className={`pocket-hp is-${state}`}>
      {step(-5)}{step(-1)}
      <div className="pocket-hp-value" role="status" aria-label={`${char.hp_current} de ${char.hp_max} PG${char.hp_temp ? ` y ${char.hp_temp} temporales` : ''}`}>
        <p><b>{char.hp_current}</b>/{char.hp_max} PG{char.hp_temp > 0 && <small> +{char.hp_temp} temp.</small>}</p>
        <div className="sheet-bar" aria-hidden="true">
          <i className="sheet-bar-fill" style={{ width: `${percent}%` }} />
          {tempPercent > 0 && <i className="sheet-bar-temp" style={{ width: `${tempPercent}%` }} />}
        </div>
      </div>
      {step(1)}{step(5)}
    </div>
  );
}

/**
 * Ficha de bolsillo (#78): lo de cada turno al alcance del pulgar. Trabaja con
 * el mismo personaje que la ficha completa, sin copia propia. Los dados
 * físicos quedan fuera: aquí se tira con la app.
 */
export default function PocketSheet({
  char, rulesChar, armorClass, editable, armorPenalty, lastRoll, patch, flush, reload, setResources, onRoll, onCheck, onOpenGear,
}) {
  const [section, setSection] = useState('favoritos');
  const [choosing, setChoosing] = useState(false);
  const { actions, error, saveActions } = useFavorites(char.id, editable);
  // Las condiciones las lleva el DM en la mesa: aquí se leen.
  const combatant = useRoom((s) => (s.campaignId === char.campaign_id
    ? s.combat.combatants.find((entry) => entry.characterId === char.id) : undefined));
  const conditions = combatant?.conditions ?? [];
  const prepared = new Set(char.spells.prepared ?? []);
  const spellBlock = (spell) => (armorPenalty ? 'Llevas armadura sin competencia.'
    : Number(spell.level) > 0 && !prepared.has(spell.index) ? 'Prepáralo en la ficha completa para lanzarlo.' : null);
  const hasResources = char.class_resources?.length > 0 || char.inspiration_die || char.spell_slots?.length > 0;

  return (
    <div className="pocket">
      <header className="pocket-head">
        <h1>{char.name || 'Sin nombre'}</h1>
        <p>Nivel {char.level} · CA {armorClass}</p>
      </header>

      <section className="pocket-body" aria-label={POCKET_SECTIONS.find((entry) => entry.id === section).label}>
        {lastRoll && <div className="sheet-roll"><RollCard roll={lastRoll} /></div>}
        {armorPenalty && <p className="sheet-warning">Armadura sin competencia: desventaja en FUE y DES, y sin conjuros.</p>}
        {section === 'favoritos' && (
          <>
            {!actions.length && (
              <p className="sheet-empty">{char.inventory.some((item) => item.weapon && isHeld(item)) ? 'Las armas que empuñas. Elige tus favoritos para cambiar esta lista.' : 'Elige aquí tus armas, conjuros y habilidades de cada turno.'}</p>
            )}
            <ul className="pocket-list" aria-label="Acciones favoritas">
              {pocketActions(char, actions).map((entry) => (
                <li key={`${entry.type}:${entry.id}`}>
                  <Favorite entry={entry} char={char} rulesChar={rulesChar} editable={editable} spellBlock={spellBlock}
                    onRoll={onRoll} onCheck={onCheck} onOpenGear={onOpenGear} flush={flush} setResources={setResources} />
                </li>
              ))}
            </ul>
            {error && !choosing && <p role="alert" className="interior-error">{error}</p>}
            {editable && <button type="button" className="pocket-choose" onClick={() => setChoosing(true)}>Elegir favoritos</button>}
          </>
        )}
        {section === 'salvaciones' && (
          <div className="pocket-saves">
            {ABILITIES.map(({ key, name }) => {
              const bonus = saveBonus(char, key);
              return (
                <button key={key} type="button" className="pocket-check" onClick={() => onCheck(`Salvación de ${name}`, bonus, { ability: key })}>
                  <span>{name}{char.save_proficiencies.includes(key) && <small>Competente</small>}</span><b>{formatModifier(bonus)}</b>
                </button>
              );
            })}
          </div>
        )}
        {section === 'recursos' && (
          <div className="pocket-resources">
            <SpellSlots slots={char.spell_slots} />
            <ClassResources char={char} editable={editable} beforeUse={flush} onUsed={reload} />
            {!hasResources && <p className="sheet-empty">Tu clase no tiene recursos que gastar a este nivel.</p>}
          </div>
        )}
      </section>

      <div className="pocket-dock">
        <ul className="pocket-conditions" aria-label="Condiciones">
          {conditions.map((key) => <li key={key}><span aria-hidden="true">{conditionSymbol(key)}</span> {conditionLabel(key)}</li>)}
          {combatant?.concentration && <li>Concentración: {combatant.concentration}</li>}
          {!conditions.length && !combatant?.concentration && <li className="is-none">Sin condiciones</li>}
        </ul>
        <HitPoints char={char} editable={editable} patch={patch} />
        <nav aria-label="Ficha de bolsillo">
          {POCKET_SECTIONS.map(({ id, label, icon }) => (
            <button key={id} type="button" aria-pressed={section === id} onClick={() => setSection(id)}>
              <HudIcon name={icon} /><span>{label}</span>
            </button>
          ))}
        </nav>
      </div>

      {choosing && (
        <PocketFavoritesDialog char={char} chosen={actions} error={error} onSave={saveActions} onClose={() => setChoosing(false)} />
      )}
    </div>
  );
}
