import { useRef, useState } from 'react';
import { SKILLS } from '../../../lib/dnd.js';
import SaveStatus from '../../../components/SaveStatus.jsx';
import SrdPicker from '../../../components/SrdPicker.jsx';
import { useAutosave } from '../../../hooks/useAutosave.js';
import { bodyOfToken, changedFields, draftOfToken } from '../lib/tokenDraft.js';
import NumberField from './NumberField.jsx';

const inputClass =
  'w-full rounded-sm border border-gold/20 bg-night-950 px-2 py-1.5 text-sm text-bone focus:border-gold focus:outline-none';
const labelClass = 'block text-[0.65rem] uppercase tracking-widest text-bone/50';

const KIND_LABELS = { enemigo: 'Enemigo', aliado: 'Aliado / PNJ', objeto: 'Objeto', trampa: 'Trampa' };

const genId = () =>
  (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `loot-${Date.now()}-${Math.random()}`);

// Campo numérico de override: vacío = usar el valor del SRD/jefe
function OverrideNumber({ label, value, onChange, placeholder }) {
  return (
    <label className="flex flex-col gap-1">
      <span className={labelClass}>{label}</span>
      <input
        type="number"
        value={value ?? ''}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
        className={`${inputClass} text-center font-mono`}
      />
    </label>
  );
}

function BossActionEditor({ title, actions, legendary = false, onChange }) {
  return (
    <div className="mt-3">
      <div className="flex items-center justify-between">
        <span className={labelClass}>{title}</span>
        <button
          type="button"
          onClick={() => onChange([...(actions ?? []), { name: 'Nueva acción', desc: '', ...(legendary ? { cost: 1 } : {}) }])}
          className="text-xs text-gold/80 hover:text-gold"
        >
          + Acción
        </button>
      </div>
      {(actions ?? []).map((action, index) => (
        <div key={index} className="mt-1.5 rounded-sm border border-bone/10 p-1.5">
          <div className="flex gap-1">
            <input
              value={action.name ?? ''}
              onChange={(event) => onChange(actions.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item))}
              placeholder="Nombre"
              className="min-w-0 flex-1 rounded-sm border border-bone/15 bg-night-950 px-2 py-1 text-xs text-bone"
            />
            {legendary && (
              <input
                type="number"
                min={1}
                max={3}
                value={action.cost ?? 1}
                onChange={(event) => onChange(actions.map((item, itemIndex) => itemIndex === index ? { ...item, cost: Math.max(1, Math.min(3, Number(event.target.value) || 1)) } : item))}
                title="Coste"
                className="w-10 rounded-sm border border-bone/15 bg-night-950 px-1 text-center text-xs text-bone"
              />
            )}
            <button
              type="button"
              onClick={() => {
                const next = actions.filter((_, itemIndex) => itemIndex !== index);
                onChange(next);
              }}
              className="px-1 text-bone/40 hover:text-blood"
            >
              ×
            </button>
          </div>
          <textarea
            rows={2}
            value={action.desc ?? ''}
            onChange={(event) => onChange(actions.map((item, itemIndex) => itemIndex === index ? { ...item, desc: event.target.value } : item))}
            placeholder="Efecto narrado"
            className="mt-1 w-full resize-y rounded-sm border border-bone/15 bg-night-950 px-2 py-1 text-xs text-bone"
          />
        </div>
      ))}
    </div>
  );
}

// Panel del marcador seleccionado (enemigo, aliado, objeto o trampa). Se guarda
// solo; `key` por marcador, para que al cambiar de uno a otro se guarde lo pendiente.
export default function TokenPanel({ token, roomName, busy, registerGuard, onSave, onPatch, onDelete, onSaveTemplate }) {
  const sentRef = useRef(null);
  sentRef.current ??= bodyOfToken(draftOfToken(token));
  const { draft, change, status } = useAutosave({
    source: draftOfToken(token),
    snapshot: (value) => JSON.stringify(bodyOfToken(value)),
    validate: (value) => (value.name.trim() ? '' : 'el marcador necesita un nombre'),
    save: async (value) => {
      const body = bodyOfToken(value);
      const fields = changedFields(sentRef.current, body);
      if (Object.keys(fields).length) await onSave(token.id, fields);
      sentRef.current = body;
    },
    registerGuard,
  });
  const { overrides, loot } = draft;
  const [lootPicker, setLootPicker] = useState(false);
  const [lootText, setLootText] = useState('');

  const isEnemy = token.kind === 'enemigo';
  const setOv = (key, value) => change({ overrides: { ...overrides, [key]: value } });
  const setTraits = (traits) => setOv('traits', traits);
  const addTrait = () => setTraits([...(overrides.traits ?? []), { name: 'Rasgo', desc: '' }]);
  const patchTrait = (i, fields) =>
    setTraits((overrides.traits ?? []).map((trait, idx) => (idx === i ? { ...trait, ...fields } : trait)));
  const removeTrait = (i) => setTraits((overrides.traits ?? []).filter((_, idx) => idx !== i));

  const addLootEntry = (entry) => change({ loot: [...loot, entry] });
  const patchLoot = (id, fields) => change({ loot: loot.map((l) => (l.id === id ? { ...l, ...fields } : l)) });
  const removeLoot = (id) => change({ loot: loot.filter((l) => l.id !== id) });

  return (
    <div className="space-y-4 p-3">
      <div>
        <p className="font-display text-sm text-gold">{KIND_LABELS[token.kind]}</p>
        <p className="mt-1 text-xs text-bone/65">
          {roomName} · casilla ({token.x}, {token.y})
          {token.monsterIndex && <> · SRD: {token.monsterIndex}</>}
        </p>
      </div>

      <div>
        <label className={labelClass} htmlFor="token-name">Nombre</label>
        <input id="token-name" maxLength={60} className={`${inputClass} mt-1`} value={draft.name} onChange={(e) => change({ name: e.target.value })} />
        <div className="mt-1"><SaveStatus status={status} /></div>
      </div>

      <div>
        <p className={labelClass}>Tipo</p>
        <div className="mt-1 grid grid-cols-2 gap-1">
          {Object.entries(KIND_LABELS).map(([kind, label]) => (
            <button
              key={kind}
              type="button"
              disabled={busy}
              onClick={() => onPatch(token.id, { kind })}
              className={`rounded-sm border px-2 py-1 text-xs disabled:opacity-40 ${
                token.kind === kind
                  ? 'border-gold bg-gold/15 text-gold'
                  : 'border-bone/20 text-bone/70 hover:border-bone/40'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {token.kind === 'trampa' && (
        <div className="rounded-sm border border-violet-400/15 bg-night-950/40 p-2">
          <label className={labelClass} htmlFor="trap-perception-dc">CD para descubrirla</label>
          <p className="mt-1 text-[0.65rem] text-bone/45">
            Una búsqueda de Percepción solo la revela si está dentro de la visión del personaje y la
            tirada alcanza esta dificultad. La CD nunca se envía al jugador.
          </p>
          <NumberField
            id="trap-perception-dc"
            min={1}
            max={30}
            value={token.perceptionDc ?? 10}
            onCommit={(perceptionDc) => onPatch(token.id, { perceptionDc })}
            className="mt-2 w-20 rounded-sm border border-bone/20 bg-night-950 px-2 py-1 text-center font-mono text-xs text-bone"
          />
        </div>
      )}

      {/* Botín (Fase 20): solo enemigos */}
      {isEnemy && (
        <div className="rounded-sm border border-gold/15 bg-night-950/40 p-2">
          <div className="flex items-center justify-between">
            <p className={labelClass}>Botín al derrotarlo</p>
            <button type="button" onClick={() => setLootPicker(true)} className="text-xs text-gold/80 hover:text-gold">
              + Del compendio
            </button>
          </div>
          <p className="mt-1 text-[0.65rem] text-bone/45">
            Al caer, se tira cada objeto por su probabilidad y queda un botín saqueable para los jugadores.
          </p>

          {loot.length > 0 && (
            <ul className="mt-2 space-y-1.5">
              {loot.map((l) => (
                <li key={l.id} className="rounded-sm border border-bone/10 p-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className="flex-1 truncate text-xs text-bone">{l.name}</span>
                    <button
                      type="button"
                      onClick={() => removeLoot(l.id)}
                      aria-label="Quitar del botín"
                      className="px-1 text-bone/40 hover:text-blood"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-[0.65rem] text-bone/60">
                    <label className="flex items-center gap-1">
                      Cantidad
                      <input
                        type="number"
                        min={1}
                        value={l.qty}
                        onChange={(e) => patchLoot(l.id, { qty: Math.max(1, Number(e.target.value) || 1) })}
                        className="w-12 rounded-sm border border-bone/15 bg-night-950 px-1 py-0.5 text-center font-mono text-bone"
                      />
                    </label>
                    <label className="flex items-center gap-1">
                      Prob. %
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={l.chance}
                        onChange={(e) =>
                          patchLoot(l.id, { chance: Math.max(1, Math.min(100, Number(e.target.value) || 1)) })
                        }
                        className="w-14 rounded-sm border border-bone/15 bg-night-950 px-1 py-0.5 text-center font-mono text-bone"
                      />
                    </label>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <form
            className="mt-2 flex gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (!lootText.trim()) return;
              addLootEntry({ id: genId(), name: lootText.trim(), source: 'text', index: null, qty: 1, chance: 100 });
              setLootText('');
            }}
          >
            <input
              value={lootText}
              onChange={(e) => setLootText(e.target.value)}
              placeholder="Añadir a mano (Oro, gema…)"
              className="flex-1 rounded-sm border border-bone/15 bg-night-950 px-2 py-1 text-xs text-bone"
            />
            <button type="submit" className="rounded-sm border border-gold/30 px-2 text-xs text-gold hover:bg-gold/10">
              +
            </button>
          </form>
        </div>
      )}

      {(token.kind === 'objeto' || token.kind === 'trampa') && (
        <div>
          <p className={labelClass}>
            {token.kind === 'objeto' && loot.length > 0 ? 'Recogida e interacción' : 'Interacción (opcional)'}
          </p>
          <p className="mt-1 text-xs text-bone/50">
            {token.kind === 'objeto' && loot.length > 0
              ? 'Al recoger el botín se revela la consecuencia configurada. También puedes pedir una tirada si el objeto se examina antes.'
              : 'Si pides una habilidad, interactuar cuesta la acción del turno y el jugador tira contra una dificultad oculta.'}
          </p>
          <div className="mt-1.5 flex gap-1.5">
            <select
              disabled={busy}
              value={token.skill ?? ''}
              onChange={(e) =>
                onPatch(token.id, { skill: e.target.value || null, dc: e.target.value ? token.dc ?? 10 : null })
              }
              className="flex-1 rounded-sm border border-bone/20 bg-night-950 px-2 py-1 text-xs text-bone"
            >
              <option value="">Sin tirada</option>
              {SKILLS.map((s) => (
                <option key={s.index} value={s.index}>
                  {s.name}
                </option>
              ))}
            </select>
            {token.skill && (
              <NumberField
                min={1}
                max={30}
                value={token.dc ?? 10}
                onCommit={(dc) => onPatch(token.id, { dc })}
                className="w-16 rounded-sm border border-bone/20 bg-night-950 px-2 py-1 text-center font-mono text-xs text-bone"
                aria-label="Dificultad"
              />
            )}
          </div>
          <div className="mt-3 space-y-2">
            <label className="block">
              <span className={labelClass}>
                {token.kind === 'objeto' && loot.length > 0
                  ? 'Consecuencia al recogerlo / superarlo'
                  : 'Consecuencia si lo supera'}
              </span>
              <textarea
                rows={3}
                maxLength={2000}
                value={draft.successConsequence}
                onChange={(e) => change({ successConsequence: e.target.value })}
                placeholder="Ej.: Esquiva el derrumbe y encuentra un paso seguro."
                className={`${inputClass} mt-1 resize-y text-xs`}
              />
            </label>
            <label className="block">
              <span className={labelClass}>Consecuencia si falla</span>
              <textarea
                rows={3}
                maxLength={2000}
                disabled={!token.skill}
                value={draft.failureConsequence}
                onChange={(e) => change({ failureConsequence: e.target.value })}
                placeholder={
                  token.skill
                    ? 'Ej.: El techo cae; recibe 2d6 de daño y queda atrapado.'
                    : 'Añade una tirada para poder definir una rama de fallo.'
                }
                className={`${inputClass} mt-1 resize-y text-xs disabled:opacity-50`}
              />
            </label>
            <label className="block">
              <span className={labelClass}>Quién conoce la consecuencia</span>
              <select
                value={draft.consequenceScope}
                onChange={(event) => change({ consequenceScope: event.target.value })}
                className={`${inputClass} mt-1 text-xs`}
              >
                <option value="player">Solo el jugador implicado y el DM</option>
                <option value="party">Todo el grupo</option>
              </select>
            </label>
            <p className="text-[0.65rem] text-bone/40">
              La app lo muestra al público elegido y lo registra en el chat; el DM sigue aplicando daño o estados narrados.
            </p>
          </div>
        </div>
      )}

      <button
        type="button"
        disabled={busy}
        onClick={() => onPatch(token.id, { hidden: !token.hidden })}
        className={`w-full rounded-sm border px-3 py-1.5 font-display text-sm disabled:opacity-40 ${
          token.hidden
            ? 'border-bone/30 text-bone/70 hover:bg-bone/5'
            : 'border-sage/60 text-sage hover:bg-sage/10'
        }`}
      >
        {token.hidden ? 'Oculto (solo DM) — hacer visible' : 'Visible ✓ — ocultar a los jugadores'}
      </button>

      {(isEnemy || token.kind === 'aliado') && (
        <details>
          <summary className="cursor-pointer text-sm text-gold/80 hover:text-gold">
            {isEnemy ? 'Jefe, variante y visión' : 'Visión'}
          </summary>
          <div className="mt-3 space-y-4">
            {/* El DM como narrador (Fase 4d): nombre oculto y presentación de jefe */}
            {isEnemy && (
              <div className="rounded-sm border border-gold/15 bg-night-950/40 p-2">
                <label className={labelClass} htmlFor="token-visible-name">Nombre que ve la mesa (opcional)</label>
                <p className="mt-1 text-[0.65rem] text-bone/45">
                  Mientras no lo reveles, los jugadores solo ven este nombre (y la criatura no entra en su
                  bestiario). Vacío = el nombre real. Se revela desde la iniciativa de la mesa.
                </p>
                <input
                  id="token-visible-name"
                  className={`${inputClass} mt-1`}
                  value={draft.visibleName}
                  maxLength={60}
                  placeholder="Criatura escamosa"
                  onChange={(e) => change({ visibleName: e.target.value })}
                />

                <label className="mt-3 flex items-center gap-2 text-xs text-bone/80">
                  <input
                    type="checkbox"
                    checked={Boolean(token.bossIntro)}
                    disabled={busy}
                    onChange={(e) => onPatch(token.id, { bossIntro: e.target.checked })}
                    className="accent-gold"
                  />
                  Presentación de jefe
                  {token.bossIntroShown && <span className="text-bone/40">(ya presentado)</span>}
                </label>
                <p className="mt-1 text-[0.65rem] text-bone/45">
                  La primera vez que la mesa lo vea, un cartel a pantalla completa con su nombre y su imagen.
                </p>
                {token.bossIntro && (
                  <input
                    className={`${inputClass} mt-1`}
                    value={draft.bossTitle}
                    maxLength={80}
                    aria-label="Título del jefe"
                    placeholder="Título (opcional): El terror del paso"
                    onChange={(e) => change({ bossTitle: e.target.value })}
                  />
                )}
              </div>
            )}

            {/* Variante por instancia (miniboss, Fase 17): solo enemigos */}
            {isEnemy && (
              <div className="rounded-sm border border-gold/15 bg-night-950/40 p-2">
                <p className={labelClass}>Variante de esta instancia (miniboss)</p>
                <p className="mt-1 text-[0.65rem] text-bone/45">
                  Sobrescribe los stats de este enemigo concreto sin crear otra ficha. Vacío = usar los del
                  compendio/jefe. Se aplica al aparecer en el tablero.
                </p>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <OverrideNumber label="PG" value={overrides.hp} onChange={(v) => setOv('hp', v)} placeholder="SRD" />
                  <OverrideNumber label="CA" value={overrides.ac} onChange={(v) => setOv('ac', v)} placeholder="SRD" />
                  <OverrideNumber label="Vel (pies)" value={overrides.speed} onChange={(v) => setOv('speed', v)} placeholder="SRD" />
                  <OverrideNumber label="Ataque +" value={overrides.attackBonus} onChange={(v) => setOv('attackBonus', v)} placeholder="0" />
                  <OverrideNumber label="Daño +" value={overrides.damageBonus} onChange={(v) => setOv('damageBonus', v)} placeholder="0" />
                </div>

                <div className="mt-3">
                  <div className="flex items-center justify-between">
                    <span className={labelClass}>Rasgos añadidos</span>
                    <button type="button" onClick={addTrait} className="text-xs text-gold/80 hover:text-gold">
                      + Rasgo
                    </button>
                  </div>
                  {(overrides.traits ?? []).map((t, i) => (
                    <div key={i} className="mt-1.5 rounded-sm border border-bone/10 p-1.5">
                      <div className="flex gap-1">
                        <input
                          value={t.name}
                          onChange={(e) => patchTrait(i, { name: e.target.value })}
                          placeholder="Nombre del rasgo"
                          className="flex-1 rounded-sm border border-bone/15 bg-night-950 px-2 py-1 text-xs text-bone"
                        />
                        <button
                          type="button"
                          onClick={() => removeTrait(i)}
                          aria-label="Quitar rasgo"
                          className="px-1 text-bone/40 hover:text-blood"
                        >
                          ✕
                        </button>
                      </div>
                      <textarea
                        value={t.desc}
                        onChange={(e) => patchTrait(i, { desc: e.target.value })}
                        rows={2}
                        placeholder="Qué hace (texto libre)"
                        className="mt-1 w-full resize-y rounded-sm border border-bone/15 bg-night-950 px-2 py-1 text-xs text-bone"
                      />
                    </div>
                  ))}
                </div>

                <div className="mt-3 grid max-w-[8rem] grid-cols-1 gap-2">
                  <OverrideNumber
                    label="Puntos legendarios"
                    value={overrides.legendaryPointsMax}
                    onChange={(value) => setOv('legendaryPointsMax', value == null ? null : Math.max(1, Math.min(5, value)))}
                    placeholder="3"
                  />
                </div>
                <BossActionEditor
                  title="Acciones legendarias"
                  legendary
                  actions={overrides.legendaryActions ?? []}
                  onChange={(legendaryActions) => setOv('legendaryActions', legendaryActions)}
                />
                <BossActionEditor
                  title="Acciones de guarida"
                  actions={overrides.lairActions ?? []}
                  onChange={(lairActions) => setOv('lairActions', lairActions)}
                />
              </div>
            )}

            {(token.kind === 'enemigo' || token.kind === 'aliado') && (
              <div className="rounded-sm border border-sky-400/15 bg-night-950/40 p-2">
                <label className={labelClass} htmlFor="token-vision-radius">Alcance de visión / detección</label>
                <p className="mt-1 text-[0.65rem] text-bone/45">
                  El DM puede mostrar este alcance sobre el tablero. Las paredes, puertas cerradas y obstáculos
                  cortan la línea de visión.
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <NumberField
                    id="token-vision-radius"
                    min={1}
                    max={30}
                    value={token.visionRadius ?? 6}
                    onCommit={(visionRadius) => onPatch(token.id, { visionRadius })}
                    className="w-20 rounded-sm border border-bone/20 bg-night-950 px-2 py-1 text-center font-mono text-xs text-bone"
                  />
                  <span className="text-xs text-bone/55">casillas</span>
                </div>
              </div>
            )}
          </div>
        </details>
      )}

      <div className="space-y-2 border-t border-gold/15 pt-3">
        {onSaveTemplate && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onSaveTemplate(token.id)}
            className="w-full rounded-sm border border-gold/30 px-3 py-1.5 font-display text-sm text-gold hover:bg-gold/10 disabled:opacity-40"
            title="Guarda este marcador configurado (variante y botín incluidos) en tu biblioteca"
          >
            Guardar en biblioteca
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => onDelete(token.id)}
          className="w-full rounded-sm border border-blood/40 px-3 py-1.5 font-display text-sm text-blood hover:bg-blood/10 disabled:opacity-40"
        >
          Quitar marcador
        </button>
      </div>

      {lootPicker && (
        <SrdPicker
          title="Añadir objeto al botín"
          category="equipment"
          onPick={(entry) => {
            addLootEntry({
              id: genId(),
              name: entry.name,
              source: entry.custom ? 'custom' : 'srd',
              index: entry.index,
              qty: 1,
              chance: 100,
            });
            setLootPicker(false);
          }}
          onClose={() => setLootPicker(false)}
        />
      )}
    </div>
  );
}
