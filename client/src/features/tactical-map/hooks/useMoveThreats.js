import { useEffect, useState } from 'react';
import { api } from '../../../api.js';
import { boardToAbsolute, worldToGrid } from '../domain/grid.js';

const idle = { threats: [] };

// El aviso corresponde a una ruta y a un instante del combate. Si cambia
// la reacción del rival, una respuesta anterior ya no sirve para esa ruta.
export function useMoveThreats({ map, token, preview, combat, isDm, tooFar }) {
  const [result, setResult] = useState(null);
  const check = Boolean(combat.active && preview?.path.length && !tooFar &&
    (isDm ? token?.kind === 'enemigo' : token?.characterId));
  useEffect(() => {
    if (!check) return;
    const controller = new AbortController();
    const origin = worldToGrid(token.position, map.gridSize);
    const path = [origin, ...preview.path].map((cell) => boardToAbsolute(cell, map));
    const query = { preview, combat, token, map };
    const timer = setTimeout(() => controller.abort(), 3500);
    let current = true;
    api(`/campaigns/${map.campaignId}/mapa-activo/amenazas${map.seatQuery ?? ''}`, {
      method: 'POST', signal: controller.signal,
      body: { characterId: token.characterId, mapTokenId: token.serverId, floorId: map.floorId, path },
    }).then(({ threats }) => {
      if (!current) return;
      const visible = threats.flatMap(({ step, characterId, mapTokenId }) => {
        const attacker = map.tokens.find((t) => t.visible && (characterId ? t.characterId === characterId : t.serverId === mapTokenId));
        const cell = preview.path[step - 1];
        return attacker && cell ? [{ attacker, step, cell }] : [];
      });
      setResult({ ...query, threats: visible });
    }).catch(() => {
      if (current) setResult({ ...query, threats: [], unavailable: true });
    }).finally(() => clearTimeout(timer));
    return () => {
      current = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [check, combat, map, preview, token]);
  if (!check) return idle;
  if (result?.preview !== preview || result.combat !== combat || result.token !== token || result.map !== map) {
    return { pending: true, threats: [] };
  }
  return result;
}
