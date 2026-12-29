import { useRef, useState } from 'react';
import { FLOOR_MATERIALS } from '../../../../../shared/floorMaterials.mjs';
import SaveStatus from '../../../components/SaveStatus.jsx';
import { useAutosave } from '../../../hooks/useAutosave.js';
import GridCalibrationModal from './GridCalibrationModal.jsx';
import NumberField from './NumberField.jsx';
import RoomEvents from './RoomEvents.jsx';

const inputClass =
  'w-full rounded-sm border border-gold/20 bg-night-950 px-2 py-1.5 text-sm text-bone focus:border-gold focus:outline-none';
const labelClass = 'block text-[0.65rem] uppercase tracking-widest text-bone/50';

const bodyOf = (draft) => ({ name: draft.name.trim(), notes: draft.notes });

// Panel de la sala seleccionada. Se guarda solo; `key` por sala, para que al
// cambiar de una a otra el desmontaje guarde lo pendiente.
export default function RoomPanel({
  campaignId,
  room,
  busy,
  registerGuard,
  onSave,
  onPatch,
  onDelete,
  onSaveTemplate,
  onUploadImage,
  onGenerateImage,
  onRemoveImage,
}) {
  const { draft, change, status } = useAutosave({
    source: { name: room.name, notes: room.notes ?? '' },
    snapshot: (value) => JSON.stringify(bodyOf(value)),
    validate: (value) => (value.name.trim() ? '' : 'la sala necesita un nombre'),
    save: (value) => onSave(room.id, bodyOf(value)),
    registerGuard,
  });
  const [prompt, setPrompt] = useState('');
  const [provider, setProvider] = useState('openai');
  // Imagen elegida pendiente de calibrar su cuadrícula antes de subirla
  const [pendingFile, setPendingFile] = useState(null);
  const fileRef = useRef(null);

  const measure = (name, label, limits) => (
    <div>
      <label className={labelClass} htmlFor={`room-${name}`}>{label}</label>
      <NumberField
        id={`room-${name}`}
        className={inputClass}
        value={room[name]}
        onCommit={(value) => onPatch(room.id, { [name]: value })}
        {...limits}
      />
    </div>
  );

  // Imagen calibrada: se sube el recorte alineado y la sala pasa a medir las
  // casillas reales de la imagen, para que ambas cuadrículas coincidan 1:1
  async function handleCalibrated({ blob, cols, rows }) {
    try {
      const upload = new File([blob], 'suelo.webp', { type: 'image/webp' });
      await onUploadImage(room.id, upload);
      await onPatch(room.id, { width: cols, height: rows });
    } catch {
      // el error ya se muestra en el banner del editor
    }
    setPendingFile(null);
  }

  async function handleUploadOriginal() {
    try {
      await onUploadImage(room.id, pendingFile);
    } catch {
      // el error ya se muestra en el banner del editor
    }
    setPendingFile(null);
  }

  return (
    <div className="space-y-4 p-3">
      <div>
        <label className={labelClass} htmlFor="room-name">Nombre</label>
        <input id="room-name" maxLength={80} className={inputClass} value={draft.name} onChange={(e) => change({ name: e.target.value })} />
        <div className="mt-1"><SaveStatus status={status} /></div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {measure('width', 'Ancho (casillas)', { min: 1, max: 100 })}
        {measure('height', 'Alto (casillas)', { min: 1, max: 100 })}
      </div>

      <div>
        <label className={labelClass} htmlFor="room-notes">Notas del DM (los jugadores no las ven)</label>
        <textarea id="room-notes" rows={3} className={inputClass} value={draft.notes} onChange={(e) => change({ notes: e.target.value })} />
      </div>

      <div className="border-t border-gold/15 pt-3">
        <p className={labelClass}>Visibilidad</p>
        <button
          type="button"
          onClick={() => onPatch(room.id, { revealed: !room.revealed })}
          disabled={busy}
          className={`mt-2 w-full rounded-sm border px-3 py-1.5 font-display text-sm disabled:opacity-40 ${
            room.revealed
              ? 'border-sage/60 text-sage hover:bg-sage/10'
              : 'border-bone/30 text-bone/70 hover:bg-bone/5'
          }`}
        >
          {room.revealed ? 'Revelada ✓' : 'Oculta — revelar'}
        </button>
      </div>

      <RoomEvents campaignId={campaignId} room={room} />

      <div className="border-t border-gold/15 pt-3">
        <p className={labelClass}>Suelo de la sala</p>
        <label className="mt-2 block text-xs text-bone/60" htmlFor="room-floor-material">Material</label>
        <select
          id="room-floor-material"
          className={`${inputClass} mt-1`}
          value={room.floorMaterial ?? ''}
          onChange={(e) => onPatch(room.id, { floorMaterial: e.target.value || null })}
          disabled={busy}
        >
          <option value="">Automático, según el aspecto del mapa</option>
          {FLOOR_MATERIALS.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
        </select>
        <p className="mt-1 text-[0.7rem] text-bone/40">
          {room.backgroundUrl
            ? 'La imagen de la sala tapa el material. Quítala para verlo en el tablero.'
            : 'Solo cambia el aspecto: no afecta al movimiento ni a la visión.'}
        </p>
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className="flex-1 rounded-sm border border-gold/30 px-2 py-1.5 text-xs text-gold hover:bg-gold/10 disabled:opacity-40"
          >
            Subir imagen
          </button>
          {room.backgroundUrl && (
            <button
              type="button"
              onClick={() => onRemoveImage(room.id)}
              disabled={busy}
              className="rounded-sm border border-blood/40 px-2 py-1.5 text-xs text-blood hover:bg-blood/10 disabled:opacity-40"
            >
              Quitar
            </button>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) setPendingFile(file);
            e.target.value = '';
          }}
        />
        {pendingFile && (
          <GridCalibrationModal
            file={pendingFile}
            busy={busy}
            onCancel={() => setPendingFile(null)}
            onConfirm={handleCalibrated}
            onUploadOriginal={handleUploadOriginal}
          />
        )}
        <form
          className="mt-2 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (prompt.trim()) onGenerateImage(room.id, { prompt: prompt.trim(), provider });
          }}
        >
          <textarea
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe la sala para generar el suelo con IA…"
            className={inputClass}
          />
          <div className="flex gap-2">
            <select value={provider} onChange={(e) => setProvider(e.target.value)} className={inputClass}>
              <option value="openai">OpenAI</option>
              <option value="google">Google</option>
            </select>
            <button
              type="submit"
              disabled={busy || !prompt.trim()}
              className="shrink-0 rounded-sm border border-gold/30 px-3 py-1.5 text-xs text-gold hover:bg-gold/10 disabled:opacity-40"
            >
              Generar
            </button>
          </div>
        </form>
      </div>

      <details className="border-t border-gold/15 pt-3">
        <summary className="cursor-pointer text-sm text-gold/80 hover:text-gold">Posición exacta</summary>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {measure('x', 'Posición X')}
          {measure('y', 'Posición Y')}
        </div>
      </details>

      <div className="space-y-2 border-t border-gold/15 pt-3">
        {onSaveTemplate && (
          <button
            type="button"
            onClick={() => onSaveTemplate(room.id)}
            disabled={busy}
            className="w-full rounded-sm border border-gold/30 px-3 py-1.5 font-display text-sm text-gold hover:bg-gold/10 disabled:opacity-40"
            title="Guarda la sala (capas, suelo y marcadores) en tu biblioteca, reutilizable en cualquier campaña"
          >
            Guardar sala en biblioteca
          </button>
        )}
        <button
          type="button"
          onClick={() => onDelete(room.id)}
          disabled={busy}
          className="w-full rounded-sm border border-blood/40 px-3 py-1.5 font-display text-sm text-blood hover:bg-blood/10 disabled:opacity-40"
        >
          Borrar sala
        </button>
      </div>
    </div>
  );
}
