import { useEffect, useState } from 'react';
import { api } from '../../../api.js';
import {
  CLASS_NAMES,
  SCHOOL_NAMES,
  formatModifier,
  spellAttackBonus,
  spellSaveDC,
} from '../../../lib/dnd.js';
import { castSpellRoll } from '../../../lib/spellcasting.js';
import { wearingUnproficientArmor } from '../../../lib/proficiency.js';
import { useDice } from '../../../store/dice.js';
import { hayTiradaPropia, useReveal } from '../../../store/reveal.js';
import WeaponRow from '../../../components/WeaponRow.jsx';
import StatTooltip from '../../../components/StatTooltip.jsx';
import { useBoardSpell } from '../hooks/useBoardSpell.js';
import { boardSpells, spellAvailability } from '../domain/hud.js';
import HudSlot from './HudSlot.jsx';

/**
 * Ficha en modal de consulta rápida (Fase 8.6, pulido): pensada para mirar y
 * cerrar sin perder el tablero de vista. Solo lectura salvo las tiradas de
 * ataque/hechizo — para editar inventario, notas de clase, etc., sigue
 * existiendo la ficha completa en /personajes/:id.
 */
export default function CharacterQuickView({
  characterId, campaignId, combatActive, combatant, control, hasToken,
  weapons: equipped, onAimWeapon, onAimSpell, onClose,
}) {
  const { choose, loadingSpell, loadError, setLoadError } = useBoardSpell(campaignId, onAimSpell);
  const missing = hasToken ? null : 'Tu personaje no está en esta planta.';
  // Las tiradas de la ficha rápida ruedan en la bandeja como las del tirador
  // (Fase 4b); antes se compartían sin dados.
  const submitRoll = useDice((s) => s.submitRoll);
  // Mientras rueda una tirada tuya, la ficha se aparta a un lado (en móvil se
  // recoge abajo) sin cerrarse: el tablero y los dados quedan a la vista.
  const apartada = useReveal(hayTiradaPropia);
  const [char, setChar] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    api(`/characters/${characterId}`)
      .then(({ character }) => {
        if (!cancelled) setChar(character);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message || 'No se pudo cargar la ficha.');
      });
    return () => {
      cancelled = true;
    };
  }, [characterId]);

  function onRoll(roll) {
    if (roll) submitRoll(roll);
  }

  async function castSpell(spell, mode) {
    const roll = await castSpellRoll(char, spell, mode);
    onRoll(roll);
  }

  const weapons =
    char?.inventory.filter((i) => i.weapon && (i.slot === 'mano-principal' || i.slot === 'mano-secundaria')) ?? [];
  const armorPenalty = char ? wearingUnproficientArmor(char) : false;
  const preparedSpells = (char?.spells?.known ?? []).filter((s) =>
    Number(s.level) === 0 || char.spells.prepared?.includes(s.index));
  const aimable = new Set(boardSpells(char));

  return (
    <div
      role="dialog" aria-modal="true" aria-label="Ficha rápida"
      className={`fixed inset-0 z-40 flex items-center justify-center p-4 transition-colors duration-300 motion-reduce:transition-none ${
        apartada ? 'pointer-events-none bg-transparent' : 'bg-night-950/70'
      }`}
      onClick={onClose}
    >
      <div
        className={`max-h-[85vh] w-full max-w-md overflow-y-auto rounded-md border border-gold/30 bg-night-900 p-4 text-bone shadow-2xl transition-all duration-300 motion-reduce:transition-none ${
          apartada
            ? 'max-md:translate-y-[78%] max-md:opacity-60 md:-translate-x-[calc(50vw-50%-1rem)] md:scale-90 md:opacity-50'
            : ''
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {error && <p className="text-sm text-blood">{error}</p>}
        {!char && !error && <p className="text-sm text-bone/50">Cargando…</p>}

        {char && (
          <>
            <div className="mb-3 flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                {char.avatar_path ? (
                  <img
                    src={char.avatar_path}
                    alt=""
                    className="h-14 w-14 shrink-0 rounded-full border border-gold/40 object-cover"
                  />
                ) : (
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-gold/30 bg-night-950 font-display text-xl text-gold/70">
                    {char.name?.[0]?.toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="truncate font-display text-lg text-gold">{char.name}</p>
                  <p className="truncate text-xs text-bone/60">
                    {CLASS_NAMES[char.class_index] ?? 'Sin clase'} · nv. {char.level}
                  </p>
                </div>
              </div>
              <button onClick={onClose} aria-label="Cerrar ficha" className="size-10 shrink-0 text-bone/80 hover:text-bone">
                ✕
              </button>
            </div>

            <div className="mb-3 flex flex-wrap gap-2 text-sm">
              <StatTooltip stat="hp" className="rounded-sm border border-blood/40 bg-blood/5 px-2 py-1 font-mono">
                PG {char.hp_current}/{char.hp_max}
              </StatTooltip>
              <StatTooltip stat="ca" className="rounded-sm border border-bone/15 px-2 py-1 font-mono">
                CA {char.ac}
              </StatTooltip>
              <StatTooltip stat="velocidad" className="rounded-sm border border-bone/15 px-2 py-1 font-mono">
                {char.speed} pies ({Math.floor((char.speed ?? 0) / 5)} cas)
              </StatTooltip>
            </div>

            {loadError && <p role="alert" className="sticky top-0 z-10 mb-2 bg-night-900 p-2 text-sm text-red-200">{loadError}</p>}
            <section className="mb-3">
              <h3 className="mb-1.5 font-display text-xs uppercase tracking-widest text-gold/70">Ataques</h3>
              {combatActive ? (
                <div className="hud-pocket">
                  {equipped.map((item) => (
                    <HudSlot key={item.id} icon={item.unarmed ? 'desarmado' : item.geometry.ranged ? 'distancia' : 'melee'}
                      tone="weapon" label={item.name} hint="Apuntar en el tablero" onNotice={setLoadError}
                      reason={missing || control.act.message} run={() => onAimWeapon(item.id)}>
                      <small>{formatModifier(item.attackBonus)} · {item.damageLabel}</small>
                    </HudSlot>
                  ))}
                </div>
              ) : weapons.length === 0 ? (
                <p className="text-sm text-bone/50">Sin armas equipadas.</p>
              ) : (
                <div className="space-y-1.5">
                  {weapons.map((item) => (
                    <WeaponRow key={item.id} item={item} char={char} onRoll={onRoll} disabled={false} />
                  ))}
                </div>
              )}
            </section>

            {preparedSpells.length > 0 && (
              <section>
                <h3 className="mb-1.5 font-display text-xs uppercase tracking-widest text-gold/70">
                  Hechizos preparados
                </h3>
                <p className="mb-1.5 text-xs text-bone/50">
                  <StatTooltip stat="ataque-conjuro">Ataque</StatTooltip> {formatModifier(spellAttackBonus(char))} ·{' '}
                  <StatTooltip stat="cd-conjuro">CD</StatTooltip> {spellSaveDC(char)}
                </p>
                <ul className="space-y-1.5">
                  {preparedSpells.map((spell) => (
                    <li key={spell.index} className="flex items-center justify-between gap-2 rounded-sm border border-bone/10 px-2 py-1.5">
                      <span className="min-w-0 truncate text-sm">
                        {spell.name}
                        <span className="ml-1.5 text-xs text-bone/40">
                          {spell.level === 0 ? 'truco' : `nv. ${spell.level}`}
                          {spell.school && ` · ${SCHOOL_NAMES[spell.school] ?? spell.school}`}
                        </span>
                      </span>
                      <span className="flex shrink-0 gap-1">
                        {combatActive && aimable.has(spell) && (
                          <button
                            type="button" disabled={Boolean(loadingSpell)}
                            onClick={() => {
                              const { reason } = spellAvailability(spell.castingTime, { character: char, combatant, control, combatActive });
                              if (missing || reason) setLoadError(missing || reason);
                              else choose(spell);
                            }}
                            className="rounded-sm border border-violet-300/50 px-3 py-2 text-xs text-violet-200 hover:bg-violet-300/10 disabled:opacity-50"
                          >
                            {loadingSpell === spell.index ? 'Preparando…' : 'Apuntar'}
                          </button>
                        )}
                        {!combatActive && spell.attackType && (
                          <button
                            onClick={() => castSpell(spell, 'attack')}
                            disabled={armorPenalty}
                            className="rounded-sm border border-gold/40 px-2 py-0.5 text-xs text-gold hover:bg-gold/10 disabled:opacity-30"
                          >
                            Ataque
                          </button>
                        )}
                        {!combatActive && spell.hasDamage && (
                          <button
                            onClick={() => castSpell(spell, 'damage')}
                            disabled={armorPenalty}
                            className="rounded-sm border border-bone/30 px-2 py-0.5 text-xs hover:bg-bone/10 disabled:opacity-30"
                          >
                            Daño
                          </button>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
