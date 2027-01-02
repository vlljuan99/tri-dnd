import { useEffect, useMemo, useRef, useState } from 'react';
import { SFX_GROUPS, eventsOfGroup } from '../lib/sfx/catalog.js';
import { fetchSounds, resetSound, uploadSound } from '../lib/sfx/api.js';
import { adjustChannel, mixerLevels, getSettings, preview, setOverrides, setSettings } from '../lib/sfx/index.js';
import { useReveal } from '../store/reveal.js';
import { ETIQUETAS_RITMO, RITMOS } from '../features/dice-tray/lib/reveal.js';
import { agitarActivado, guardarAgitar, pedirPermisoMovimiento } from '../features/dice-tray/lib/shake.js';
import { useAuth } from '../store/auth.js';
import { activarNotificaciones, notificacionesActivadas } from '../lib/attention.js';

// Qué supone cada ritmo, para elegir sin tener que probarlo en mitad de una
// partida (Fase 4b).
const DESCRIPCION_RITMO = {
  cinematico: 'Los dados caen despacio y el veredicto se queda en pantalla.',
  normal: 'El equilibrio: se ve caer cada dado sin frenar la partida.',
  rapido: 'Para quien quiere ir al grano: vuelo corto y resultado casi inmediato.',
};

// Configuración de sonido. Tiene dos mitades muy distintas:
//
// - **Volumen y silencio**: preferencia de cada persona, guardada en su
//   navegador. La ve y la cambia cualquiera.
// - **Los sonidos en sí**: son de la instalación entera, así que solo los toca
//   el administrador. Más adelante cada DM podrá pisar estos por mesa, y estos
//   seguirán siendo los que reciba por defecto.

function Fila({ evento, estado, puedeEditar, onSubir, onRestaurar, ocupado }) {
  const inputRef = useRef(null);
  const personalizado = Boolean(estado?.custom);

  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-ink/10 py-3 last:border-b-0">
      <div className="min-w-0 flex-1">
        <p className="font-display text-sm tracking-wide text-ink">{evento.label}</p>
        <p className="text-xs text-ink/60">{evento.hint}</p>
        <p className="mt-0.5 text-xs">
          {personalizado ? (
            <span className="text-ember">
              Personalizado{estado.originalName ? ` · ${estado.originalName}` : ''}
            </span>
          ) : (
            <span className="text-ink/45">Sintetizado</span>
          )}
        </p>
      </div>

      <button
        type="button"
        aria-label={`Escuchar: ${evento.label}`}
        onClick={() => preview(evento.key)}
        className="rounded-sm border border-ink/25 px-3 py-1.5 text-sm text-ink/80 hover:border-ember hover:text-ember"
      >
        Escuchar
      </button>

      {puedeEditar && (
        <>
          <input
            ref={inputRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) onSubir(evento.key, file);
            }}
          />
          <button
            type="button"
            disabled={ocupado}
            onClick={() => inputRef.current?.click()}
            className="rounded-sm border border-ink/25 px-3 py-1.5 text-sm text-ink/80 hover:border-ember hover:text-ember disabled:opacity-40"
          >
            {personalizado ? 'Cambiar' : 'Subir'}
          </button>
          {personalizado && (
            <button
              type="button"
              disabled={ocupado}
              onClick={() => onRestaurar(evento.key)}
              className="rounded-sm border border-transparent px-2 py-1.5 text-sm text-ink/50 hover:text-ember disabled:opacity-40"
            >
              Restaurar
            </button>
          )}
        </>
      )}
    </div>
  );
}

export default function SoundSettingsPage() {
  const ritmo = useReveal((s) => s.ritmo);
  const setRitmo = useReveal((s) => s.setRitmo);
  // Fase 4c: tus tiradas (salvaciones, iniciativa, lo que pide el DM)
  const autoRolls = useAuth((s) => Boolean(s.user?.autoRolls));
  const setAutoRolls = useAuth((s) => s.setAutoRolls);
  const [agitar, setAgitar] = useState(() => agitarActivado());
  const [avisoTurno, setAvisoTurno] = useState(() => notificacionesActivadas());
  const [tiradasError, setTiradasError] = useState('');

  async function cambiarAutoRolls(value) {
    setTiradasError('');
    try {
      await setAutoRolls(value);
    } catch (e) {
      setTiradasError(e.message || 'No se pudo guardar la preferencia.');
    }
  }

  async function cambiarAgitar(value) {
    setTiradasError('');
    if (value && !(await pedirPermisoMovimiento())) {
      setTiradasError('Este navegador no deja leer el movimiento del móvil.');
      return;
    }
    guardarAgitar(value);
    setAgitar(value);
  }
  const [sonidos, setSonidos] = useState(null);
  const [puedeEditar, setPuedeEditar] = useState(false);
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [ajustes, setAjustes] = useState(() => getSettings());

  const porClave = useMemo(
    () => Object.fromEntries((sonidos ?? []).map((sonido) => [sonido.key, sonido])),
    [sonidos]
  );

  function aplicar(data) {
    setSonidos(data.sonidos ?? []);
    setPuedeEditar(Boolean(data.puedeEditar));
    // El reproductor tiene que enterarse en el acto: si acabas de subir un
    // sonido, el botón de escuchar debe usar ya el nuevo.
    setOverrides(
      Object.fromEntries((data.sonidos ?? []).filter((s) => s.url).map((s) => [s.key, s.url]))
    );
  }

  useEffect(() => {
    fetchSounds()
      .then(aplicar)
      .catch((cause) => setError(cause.message));
  }, []);

  async function onSubir(key, file) {
    setOcupado(true);
    setError('');
    try {
      aplicar(await uploadSound(key, file));
      preview(key);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setOcupado(false);
    }
  }

  async function onRestaurar(key) {
    setOcupado(true);
    setError('');
    try {
      aplicar(await resetSound(key));
      preview(key);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setOcupado(false);
    }
  }

  // Un grupo de radio es una sola parada de Tab; dentro se elige con las flechas
  function elegirRitmo(event) {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const index = (RITMOS.indexOf(ritmo) + step + RITMOS.length) % RITMOS.length;
    setRitmo(RITMOS[index]);
    event.currentTarget.children[index].focus();
  }

  function cambiarAjustes(next) {
    setAjustes(setSettings(next));
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <h2 className="font-display text-2xl tracking-wide text-ink">Sonido y ritmo</h2>
      <p className="mt-1 text-sm text-ink/70">
        Ajusta el ambiente de la mesa, el ritmo de los dados y los sonidos de tus acciones.
      </p>

      <section className="mt-5 rounded-sm border border-ink/15 bg-parchment-100/60 p-4">
        <h3 className="font-display text-sm uppercase tracking-widest text-ink/70">Tu volumen</h3>
        <p className="mt-0.5 text-xs text-ink/55">
          Es tuyo y de este navegador: no afecta a lo que oye el resto de la mesa.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <label className="flex flex-1 items-center gap-3 text-sm text-ink/80">
            <span className="w-16">Volumen</span>
            <input
              type="range"
              min="0"
              max="100"
              value={Math.round(ajustes.volume * 100)}
              onChange={(event) => cambiarAjustes({ volume: Number(event.target.value) / 100 })}
              className="h-1 flex-1 accent-ember"
            />
            <span className="w-10 text-right font-mono text-xs text-ink/60">
              {Math.round(ajustes.volume * 100)}%
            </span>
          </label>
          <label className="flex items-center gap-2 text-sm text-ink/80">
            <input
              type="checkbox"
              checked={ajustes.muted}
              onChange={(event) => cambiarAjustes({ muted: event.target.checked })}
              className="accent-ember"
            />
            Silenciar
          </label>
          {Object.entries({ music: 'Música', ambience: 'Ambiente', effects: 'Efectos y dados' }).map(([id, name]) => (
            <label key={id} className="flex items-center gap-3 text-sm text-ink">
              <span className="w-32">{name}</span>
              <input aria-label={name} type="range" min="0" max="100" defaultValue={Math.round(mixerLevels()[id] * 100)}
                className="min-w-0 flex-1 accent-ember" onChange={(e) => adjustChannel(id, Number(e.target.value) / 100)} />
            </label>
          ))}
        </div>
      </section>

      <section className="mt-4 rounded-sm border border-ink/15 bg-parchment-100/60 p-4">
        <h3 className="font-display text-sm uppercase tracking-widest text-ink/70">Ritmo de los dados</h3>
        <p className="mt-0.5 text-xs text-ink/55">
          Cuánto tardan en caer los dados y en revelarse el resultado en tu pantalla. Es tuyo: cada
          cual en la mesa elige el suyo. Si pides menos animación al sistema, el resultado sale
          directo.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Ritmo de los dados" onKeyDown={elegirRitmo}>
          {RITMOS.map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={ritmo === value}
              tabIndex={ritmo === value ? 0 : -1}
              onClick={() => setRitmo(value)}
              className={`rounded-sm border px-3 py-2 text-left transition-colors ${
                ritmo === value ? 'border-ember bg-ember/10 text-ink' : 'border-ink/15 text-ink/70 hover:border-ink/35'
              }`}
            >
              <span className="block font-display text-sm tracking-wide">{ETIQUETAS_RITMO[value]}</span>
              <span className="mt-0.5 block text-xs text-ink/55">{DESCRIPCION_RITMO[value]}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="mt-4 rounded-sm border border-ink/15 bg-parchment-100/60 p-4">
        <h3 className="font-display text-sm uppercase tracking-widest text-ink/70">Tus tiradas</h3>
        <p className="mt-0.5 text-xs text-ink/55">
          En tus salvaciones, tu iniciativa y lo que pide el DM, la mesa espera a que pulses «Tirar»
          (unos segundos; después se tira sola).
        </p>
        <label className="mt-3 flex items-start gap-2 text-sm text-ink/80">
          <input
            type="checkbox"
            checked={autoRolls}
            onChange={(event) => cambiarAutoRolls(event.target.checked)}
            className="mt-0.5 accent-ember"
          />
          <span>
            Tirar mis salvaciones automáticamente
            <span className="block text-xs text-ink/55">Para ir rápido: no se espera a que pulses nada.</span>
          </span>
        </label>
        <label className="mt-2 flex items-start gap-2 text-sm text-ink/80">
          <input
            type="checkbox"
            checked={agitar}
            onChange={(event) => cambiarAgitar(event.target.checked)}
            className="mt-0.5 accent-ember"
          />
          <span>
            Agitar el móvil para tirar
            <span className="block text-xs text-ink/55">Con una tirada pendiente en pantalla, agitarlo equivale a pulsar «Tirar».</span>
          </span>
        </label>
        <label className="mt-2 flex items-start gap-2 text-sm text-ink/80">
          <input
            type="checkbox"
            checked={avisoTurno}
            onChange={async (event) => {
              const quiereActivar = event.target.checked;
              setTiradasError('');
              const ok = await activarNotificaciones(quiereActivar);
              setAvisoTurno(ok);
              if (quiereActivar && !ok) setTiradasError('El navegador no ha dado permiso para avisarte.');
            }}
            className="mt-0.5 accent-ember"
          />
          <span>
            Avisarme de mi turno con una notificación
            <span className="block text-xs text-ink/55">
              Si la mesa está en otra pestaña (la voz suele ir en Discord). Aunque no la actives, el título de la
              pestaña parpadea cuando te toca.
            </span>
          </span>
        </label>
        {tiradasError && <p role="alert" className="mt-2 text-xs text-ember">{tiradasError}</p>}
      </section>

      {error && (
        <p role="alert" className="mt-4 rounded-sm border border-ember/40 bg-ember/10 px-3 py-2 text-sm text-ember">
          {error}
        </p>
      )}

      {sonidos === null ? (
        <p className="mt-6 text-sm text-ink/60">Cargando sonidos…</p>
      ) : (
        <>
          {!puedeEditar && (
            <p className="mt-5 rounded-sm border border-ink/15 bg-parchment-100/60 px-3 py-2 text-sm text-ink/65">
              Puedes escuchar los sonidos y ajustar tu volumen. Cambiarlos para toda la instalación
              es cosa del administrador.
            </p>
          )}
          {SFX_GROUPS.map((grupo) => (
            <section key={grupo.id} className="mt-6">
              <h3 className="font-display text-sm uppercase tracking-widest text-ink/70">
                {grupo.label}
              </h3>
              <div className="mt-1 rounded-sm border border-ink/15 bg-parchment-100/40 px-4">
                {eventsOfGroup(grupo.id).map((evento) => (
                  <Fila
                    key={evento.key}
                    evento={evento}
                    estado={porClave[evento.key]}
                    puedeEditar={puedeEditar}
                    ocupado={ocupado}
                    onSubir={onSubir}
                    onRestaurar={onRestaurar}
                  />
                ))}
              </div>
            </section>
          ))}
          {puedeEditar && (
            <p className="mt-6 text-xs text-ink/50">
              Formatos admitidos: mp3, ogg, wav, webm y m4a, hasta 2 MB. Son efectos cortos, no
              música: lo que subas aquí lo oirá toda la instalación.
            </p>
          )}
        </>
      )}
    </div>
  );
}
