import { useEffect, useRef, useState } from 'react';
import { api } from '../../../api.js';
import { slotLevels } from '../../../lib/spellSlots.js';

// La ficha rápida y la barra preparan la misma selección. Si se cierra
// el panel durante la consulta, la respuesta ya no altera la mira.
export function useBoardSpell(campaignId, onSelect) {
  const [loadError, setLoadError] = useState('');
  const [loadingSpell, setLoadingSpell] = useState(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function choose(spell, character) {
    if (loadingSpell) return;
    setLoadingSpell(spell.index);
    setLoadError('');
    try {
      const suffix = campaignId ? `?campaignId=${campaignId}` : '';
      const detail = await api(`/srd/spells/${encodeURIComponent(spell.index)}${suffix}`);
      if (mounted.current) onSelect({ spell, data: detail.data, slotLevel: slotLevels(character?.spell_slots, spell.level)[0] ?? 0 });
    } catch (cause) {
      if (mounted.current) setLoadError(cause.message || 'No se pudo cargar el conjuro.');
    } finally {
      if (mounted.current) setLoadingSpell(null);
    }
  }

  return { choose, loadError, setLoadError, loadingSpell };
}
