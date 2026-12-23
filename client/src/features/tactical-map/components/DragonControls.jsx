import { useEffect, useState } from 'react';
import { useRoom } from '../../../store/socket.js';

const sizes = { joven: 'Joven', adulto: 'Adulto', titanico: 'Titánico' };
const personalities = { equilibrado: 'Equilibrado', cazador: 'Cazador', territorial: 'Territorial' };
const button = 'min-h-8 rounded-sm border border-gold/40 bg-night-950/95 px-2.5 py-1.5 text-xs text-gold disabled:opacity-40';
const select = 'mt-0.5 w-full rounded-sm border border-gold/30 bg-night-950 px-1.5 py-1 text-xs text-bone disabled:opacity-40';

/** Maniobras y ajustes del Primordial. Solo se monta para el DM. */
export default function DragonControls({ combatant, canAct, onPreview, onError }) {
  const dragonManeuver = useRoom((s) => s.dragonManeuver);
  const dragonConfig = useRoom((s) => s.dragonConfig);
  const { anatomy } = combatant;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(null); // { size, fits } sin aplicar
  const hurt = combatant.hpCurrent < combatant.hpMax || anatomy.parts.some((part) => part.hp < part.hpMax);

  function discard() {
    setDraft(null);
    onPreview(null);
  }
  // Al soltar al dragón o cerrar el panel no queda pintada una huella de prueba.
  useEffect(() => () => onPreview(null), []);

  async function run(action) {
    setBusy(true);
    const result = await action();
    setBusy(false);
    if (result?.error) onError(result.error);
    return result;
  }
  async function previewSize(size) {
    if (size === anatomy.size) return discard();
    const result = await run(() => dragonConfig(combatant.id, { size, preview: true }));
    if (!result?.ok) return;
    setDraft({ size, fits: result.fits });
    onPreview({ cells: result.cells, fits: result.fits });
  }

  return (
    <div className="pointer-events-auto flex max-w-full flex-wrap justify-end gap-1.5">
      <p className="w-full rounded-sm bg-night-950/90 px-2 py-1 text-right text-xs text-orange-200">
        Fase {anatomy.phase.id} · {anatomy.phase.name}{anatomy.stunned ? ' · Caído' : ''}
      </p>
      {anatomy.maneuvers?.map((option) => (
        <button key={option.id} type="button" className={button} title={option.desc} disabled={busy || !canAct || Boolean(option.blocked)}
          onClick={() => run(() => dragonManeuver(combatant.id, option.id))}>
          {option.name}
          {option.blocked && <span className="block text-[0.65rem] text-orange-200">{option.blocked}</span>}
        </button>
      ))}
      <button type="button" className={button} aria-expanded={open}
        onClick={() => { discard(); setOpen(!open); }}>Ajustes</button>
      {open && (
        <fieldset disabled={busy} className="w-full rounded-sm border border-gold/40 bg-night-900 p-2 text-xs text-bone">
          <legend className="sr-only">Ajustes del Primordial</legend>
          <label className="block">Tamaño
            <select className={select} value={draft?.size ?? anatomy.size} onChange={(event) => previewSize(event.target.value)}>
              {Object.entries(sizes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          {draft && (
            <div className="mt-1">
              <p role="status" className={draft.fits ? 'text-emerald-200' : 'text-red-200'}>
                {draft.fits ? 'Cabe donde está.' : 'No cabe donde está.'}
              </p>
              <div className="mt-1 flex gap-1.5">
                <button type="button" className={button} disabled={!draft.fits} onClick={async () => {
                  const result = await run(() => dragonConfig(combatant.id, { size: draft.size }));
                  if (result?.ok) discard();
                }}>Aplicar</button>
                <button type="button" className={button} onClick={discard}>Cancelar</button>
              </div>
            </div>
          )}
          <label className="mt-1.5 block">Vida para
            <select className={select} value={anatomy.group} disabled={hurt} title={hurt ? 'Solo se cambia con el dragón ileso' : undefined}
              onChange={(event) => run(() => dragonConfig(combatant.id, { group: Number(event.target.value) }))}>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n === 1 ? 'Una persona' : `${n} personas`}</option>)}
            </select>
          </label>
          <label className="mt-1.5 block">Personalidad de la IA
            <select className={select} value={anatomy.personality}
              onChange={(event) => run(() => dragonConfig(combatant.id, { personality: event.target.value }))}>
              {Object.entries(personalities).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
        </fieldset>
      )}
    </div>
  );
}
