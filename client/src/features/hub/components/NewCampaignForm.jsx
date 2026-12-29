import { useState } from 'react';

const ADVENTURE_NAME = 'El faro de Salmuera';

const STARTS = [
  {
    id: 'guia',
    label: 'En blanco, con guía',
    text: 'El Taller separa lo imprescindible para la primera sesión de lo que puede esperar.',
  },
  {
    id: 'aventura',
    label: `Aventura: ${ADVENTURE_NAME}`,
    text: 'Una sesión para 3-5 personajes de nivel 1, con mundo, tablero, enemigos y eventos. Todo se puede cambiar o borrar.',
  },
  { id: 'blanco', label: 'En blanco', text: 'El Taller vacío, con todos los pasos a la vez.' },
];

// «Nueva campaña»: con qué se empieza y cómo se llama. El nombre se pide aquí
// para que ninguna nazca llamándose «Nueva campaña».
export default function NewCampaignForm({ creating, onCreate }) {
  const [start, setStart] = useState('guia');
  const [name, setName] = useState('');

  function choose(next) {
    setStart(next);
    // La aventura trae su nombre; si no se ha tocado, se va con ella
    if (next === 'aventura' && !name.trim()) setName(ADVENTURE_NAME);
    if (next !== 'aventura' && name === ADVENTURE_NAME) setName('');
  }

  return (
    <form
      className="p-5"
      onSubmit={(event) => {
        event.preventDefault();
        onCreate({ name, start });
      }}
    >
      <h3 className="font-display text-2xl font-semibold text-ink">Nueva campaña</h3>
      <fieldset className="mt-3">
        <legend className="text-sm text-ink/70">¿Con qué quieres empezar?</legend>
        <div className="mt-2 grid gap-2 md:grid-cols-3">
          {STARTS.map((option) => (
            <label
              key={option.id}
              className={`flex cursor-pointer gap-3 rounded-sm border p-3 focus-within:ring-2 focus-within:ring-ochre ${
                start === option.id ? 'border-ochre bg-ochre/10' : 'border-ink/20 hover:border-ochre/60'
              }`}
            >
              <input
                type="radio"
                name="campaign-start"
                value={option.id}
                checked={start === option.id}
                onChange={() => choose(option.id)}
                className="mt-1 accent-ochre"
              />
              <span>
                <span className="block font-display text-ink">{option.label}</span>
                <span className="mt-1 block text-sm leading-snug text-ink/70">{option.text}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <label htmlFor="campaign-name" className="mt-4 block text-sm text-ink/70">Nombre de la campaña</label>
      <div className="mt-1 flex flex-wrap gap-2">
        <input
          id="campaign-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="La corona hundida"
          maxLength={80}
          required
          className="min-w-0 grow basis-56 rounded-sm border border-ink/30 bg-parchment-100 px-3 py-2 text-ink placeholder:text-ink/40 focus:border-ochre focus:outline-none"
        />
        <button
          type="submit"
          disabled={creating || !name.trim()}
          className="rounded-sm bg-ember px-5 py-2 font-display text-lg tracking-wide text-parchment-100 hover:bg-ember/90 disabled:opacity-40"
        >
          {creating ? 'Creando…' : 'Crear campaña'}
        </button>
      </div>
    </form>
  );
}
