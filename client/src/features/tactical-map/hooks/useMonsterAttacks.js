import { useEffect, useMemo, useState } from 'react';
import { api } from '../../../api.js';
import { buildRowsFromMonster } from '../components/MonsterAttackPanel.jsx';

const NONE = [];
const MANUAL = {
  id: 'manual', name: 'Ataque manual', unarmed: true, attackBonus: 0, damageLabel: 'eliges bonificador y daño',
  geometry: { ranged: false, reach: 1, normalRange: null, longRange: null },
};

const damageLabel = (row) => row.damageOptions
  .map(({ parsed, typeName }) => `${parsed.dice}${parsed.modifier ? `${parsed.modifier > 0 ? '+' : ''}${parsed.modifier}` : ''} ${typeName}`.trim())
  .join(' + ') || 'sin daño directo';

/** Ataques de un enemigo con la misma forma que las armas de la barra del héroe. */
export function useMonsterAttacks(token) {
  const monsterIndex = token?.monsterIndex ?? null;
  const [entry, setEntry] = useState({ index: null, data: null });
  useEffect(() => {
    if (!monsterIndex) return undefined;
    let cancelled = false;
    api(`/srd/monsters/${monsterIndex}`)
      .then(({ data }) => { if (!cancelled) setEntry({ index: monsterIndex, data }); })
      .catch(() => { if (!cancelled) setEntry({ index: monsterIndex, data: null }); });
    return () => { cancelled = true; };
  }, [monsterIndex]);

  return useMemo(() => {
    if (!token || (monsterIndex && entry.index !== monsterIndex)) return NONE;
    const rows = entry.data && monsterIndex ? buildRowsFromMonster(entry.data, token.overrides ?? {}) : [];
    return rows.length ? rows.map((row) => ({ ...row, damageLabel: damageLabel(row) })) : [MANUAL];
  }, [token?.id, token?.overrides, monsterIndex, entry]);
}
