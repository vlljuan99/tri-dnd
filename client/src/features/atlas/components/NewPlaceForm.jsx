import { useState } from 'react';
import { ContentChoice, inputClass, labelClass, mainButton } from './fields.jsx';

export default function NewPlaceForm({ mapName, hasPoint, busy, onCreate }) {
  const [name, setName] = useState('');
  const [contenido, setContenido] = useState('tablero');

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) onCreate({ name: name.trim(), contenido });
      }}
    >
      <div>
        <label className={labelClass} htmlFor="place-new-name">¿Cómo se llama?</label>
        <input
          id="place-new-name"
          autoFocus
          maxLength={80}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Cripta Anegada, Salmuera…"
          className={inputClass}
        />
      </div>
      <ContentChoice value={contenido} onChange={setContenido} disabled={busy} />
      <p className="text-xs text-bone/50">
        {hasPoint
          ? 'Irá donde has marcado. Pulsa otro punto del mapa para cambiarlo.'
          : `Pulsa el mapa para elegir dónde va. Si no, le buscamos un hueco en «${mapName}».`}
      </p>
      <button type="submit" disabled={busy || !name.trim()} className={mainButton}>
        {busy ? 'Creando…' : 'Crear lugar'}
      </button>
    </form>
  );
}
