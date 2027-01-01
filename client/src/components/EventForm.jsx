import { useEffect, useRef, useState } from 'react';
import { TARGET_LABELS, resolveTarget, targetOptions } from '../lib/eventTargets.js';

export const inputClass =
  'w-full rounded-sm border border-gold/20 bg-night-950 px-2 py-1.5 text-sm text-bone focus:border-gold focus:outline-none';
export const labelClass = 'block text-[0.65rem] uppercase tracking-widest text-bone/50 mb-1';

const TARGET_NOUNS = {
  sala: ['Sala', 'salas en los tableros'],
  marcador: ['Marcador', 'marcadores en los tableros'],
  ubicacion: ['Ubicación', 'ubicaciones en el mundo'],
  ruta: ['Ruta', 'rutas en el mundo'],
};

const revealLabel = (atRoom, allowWorldLocations) =>
  atRoom
    ? 'Al revelarse esta sala'
    : allowWorldLocations
      ? 'Al revelarse una sala / llegar / recorrer una ruta'
      : 'Al revelarse una sala';

/** «Dónde»: tipo de sitio y, si hace falta, cuál. `where` sale de resolveTarget. */
export function EventTargetFields({ where, targets, onChange }) {
  const options = targetOptions(where.type, targets);
  const [noun, missing] = TARGET_NOUNS[where.type] ?? [];
  return (
    <>
      <label className="block">
        <span className={labelClass}>Dónde</span>
        <select className={inputClass} value={where.type} onChange={(e) => onChange({ type: e.target.value, id: '' })}>
          {where.types.map((type) => (
            <option key={type} value={type}>{TARGET_LABELS[type]}</option>
          ))}
        </select>
      </label>
      {options?.length === 0 && <p className="pb-2 text-xs text-ochre">Todavía no hay {missing}.</p>}
      {options?.length > 0 && (
        <label className="block">
          <span className={labelClass}>{noun}</span>
          <select className={inputClass} value={where.id ?? ''} onChange={(e) => onChange({ type: where.type, id: e.target.value })}>
            <option value="">— elegir —</option>
            {options.map((option) => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}

/**
 * Formulario de un evento. Al crear pregunta también dónde y lo entrega junto:
 * onSave(evento, { targetType, targetId }). Con `roomId` el sitio ya está
 * decidido; al editar (`initial`) solo cambia el evento, no dónde está colgado.
 */
export default function EventForm({
  initial = null,
  busy,
  allowWorldLocations = true,
  targets = null,
  roomId = null,
  registerGuard = null,
  onSave,
  onCancel,
}) {
  const [form, setForm] = useState(() =>
    initial
      ? { ...initial, triggerEvery: initial.triggerEvery ?? 3 }
      : { name: '', effect: '', description: '', triggerKind: roomId ? 'revelar' : 'manual', triggerEvery: 3, hidden: false }
  );
  const [target, setTarget] = useState({ type: 'campana', id: '' });
  // Este formulario no se guarda solo: con algo escrito, salir lo avisa
  const started = useRef(form);
  const latest = useRef(form);
  latest.current = form;
  const warningRef = useRef(null);
  const [pending, setPending] = useState(false);
  useEffect(
    () =>
      registerGuard?.(() => {
        const dirty = JSON.stringify(latest.current) !== JSON.stringify(started.current);
        setPending(dirty);
        if (dirty) requestAnimationFrame(() => warningRef.current?.scrollIntoView({ block: 'center' }));
        return !dirty;
      }),
    [registerGuard]
  );
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const asksWhere = !initial && !roomId;
  const where = asksWhere
    ? resolveTarget(target, form.triggerKind, targets, { allowWorldLocations })
    : { type: 'sala', id: roomId, ready: true };

  return (
    <form
      className="space-y-2.5 rounded-sm border border-gold/25 bg-night-950/40 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy || !form.name.trim() || !where.ready) return;
        onSave(form, initial ? null : { targetType: where.type, targetId: where.id });
      }}
    >
      <label className="block">
        <span className={labelClass}>Nombre</span>
        <input autoFocus className={inputClass} maxLength={80} value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Oscuridad total" />
      </label>
      <label className="block">
        <span className={labelClass}>Efecto / consecuencia</span>
        <input className={inputClass} maxLength={500} value={form.effect} onChange={(e) => set('effect', e.target.value)} placeholder="-1 a percepción para todos" />
      </label>
      <div className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className={labelClass}>Cuándo</span>
          <select className={inputClass} value={form.triggerKind} onChange={(e) => set('triggerKind', e.target.value)}>
            <option value="manual">Manual (a la vista del DM)</option>
            <option value="rondas">Cada N rondas</option>
            <option value="revelar">{revealLabel(Boolean(roomId), allowWorldLocations)}</option>
          </select>
        </label>
        {form.triggerKind === 'rondas' && (
          <label className="block">
            <span className={labelClass}>Cada</span>
            <span className="flex items-center gap-1 text-xs text-bone/60">
              <input
                type="number"
                min={1}
                max={100}
                value={form.triggerEvery}
                onChange={(e) => set('triggerEvery', Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
                className="w-16 rounded-sm border border-gold/20 bg-night-950 px-2 py-1.5 text-center font-mono text-sm text-bone"
              />
              rondas
            </span>
          </label>
        )}
        {asksWhere && <EventTargetFields where={where} targets={targets} onChange={setTarget} />}
      </div>
      <label className="flex items-center gap-1.5 text-xs text-bone/70">
        <input type="checkbox" checked={form.hidden} onChange={(e) => set('hidden', e.target.checked)} />
        Aviso oculto (solo lo ves tú)
      </label>
      <label className="block">
        <span className={labelClass}>Descripción (opcional)</span>
        <textarea className={`${inputClass} resize-y`} rows={2} maxLength={2000} value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="Notas largas para ti" />
      </label>
      {pending && (
        <p ref={warningRef} role="alert" className="text-sm text-ochre">
          Este evento está sin guardar. Guárdalo o cancélalo antes de salir.
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy || !form.name.trim() || !where.ready}
          className="rounded-sm bg-gold px-4 py-1.5 font-display text-sm tracking-wide text-night-950 hover:bg-gold/90 disabled:opacity-40"
        >
          {initial ? 'Guardar' : 'Crear y activar'}
        </button>
        <button type="button" onClick={onCancel} className="rounded-sm border border-bone/25 px-4 py-1.5 text-sm text-bone/70 hover:bg-bone/5">
          Cancelar
        </button>
      </div>
    </form>
  );
}
