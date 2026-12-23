import { useEffect, useState } from 'react';
import { useRoom } from '../../../store/socket.js';
import { climbControl, maxAltitude } from '../domain/flight.js';

const button = 'min-h-8 rounded-sm border border-cyan-300/40 bg-night-950/95 px-2.5 py-1.5 text-xs text-cyan-100 disabled:opacity-40';

/** Subir, bajar y aterrizar con la ficha elegida. El coste se ve antes de gastarlo. */
export default function FlightControls({ token, combatant, gate, combatActive, isDm, onError }) {
  const setAltitude = useRoom((s) => s.setAltitude);
  const grantFlight = useRoom((s) => s.grantFlight);
  const altitude = token.altitude ?? 0;
  const [target, setTarget] = useState(altitude);
  const [busy, setBusy] = useState(false);
  useEffect(() => setTarget(altitude), [altitude, token.id]);
  const climb = climbControl({ combatant, altitude, target, gate, combatActive, freeMovement: isDm && Boolean(token.characterId) });
  const flies = combatant.flySpeed > 0;

  async function run(action) {
    setBusy(true);
    const result = await action();
    setBusy(false);
    if (result?.error) onError(result.error);
  }

  return (
    <div role="group" aria-label="Altura de vuelo" className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5">
      {flies && <>
        <button type="button" className={button} disabled={busy || target <= 0} aria-label="Bajar 5 pies"
          onClick={() => setTarget(target - 1)}>↓</button>
        <span role="status" className="rounded-sm bg-night-950/95 px-2 py-1.5 text-xs text-cyan-100">
          {target ? `${target * 5} pies de altura` : 'Suelo'}
        </span>
        <button type="button" className={button} disabled={busy || target >= maxAltitude} aria-label="Subir 5 pies"
          onClick={() => setTarget(target + 1)}>↑</button>
        {target !== altitude && (
          <button type="button" className={button} disabled={busy || !climb.allowed} title={climb.message}
            onClick={() => run(() => setAltitude(token, target))}>
            {climb.message ?? `${target ? target > altitude ? 'Subir' : 'Bajar' : 'Aterrizar'}${climb.remaining == null ? '' : ` · ${climb.cost * 5} pies`}`}
          </button>
        )}
      </>}
      {isDm && !combatant.anatomy && (
        <select aria-label="Vuelo concedido" disabled={busy} value="" className={button}
          onChange={(event) => run(() => grantFlight(combatant.id, Number(event.target.value)))}>
          <option value="" disabled>{flies ? `Vuela ${combatant.flySpeed} pies` : 'Dar vuelo'}</option>
          <option value="0">Quitar</option>
          {[30, 60, 90, 120].map((feet) => <option key={feet} value={feet}>{feet} pies</option>)}
        </select>
      )}
    </div>
  );
}
