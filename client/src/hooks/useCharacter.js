import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useRoom } from '../store/socket.js';

/**
 * Carga una ficha de personaje y gestiona su autoguardado con debounce.
 * Compartido por la ficha completa y la vista rápida (modo presencial), para
 * que ambas vean y persistan exactamente el mismo estado.
 */
export function useCharacter(id) {
  const [char, setChar] = useState(null);
  const [editable, setEditable] = useState(false);
  const [canAdjustSlots, setCanAdjustSlots] = useState(false);
  // Estado de nivel (Fase D): hasta dónde ha concedido la campaña, qué
  // ganaría al subir y el histórico. Solo llega en la ficha propia.
  const [leveling, setLeveling] = useState(null);
  // Estado de descanso (Fase F): dados de golpe disponibles y su dado.
  const [rest, setRest] = useState(null);
  const [saveState, setSaveState] = useState('saved'); // saved | pending | saving | error
  const [error, setError] = useState('');

  const pendingRef = useRef({});
  const timerRef = useRef(null);
  const savingRef = useRef(Promise.resolve());
  const loadRef = useRef(0);

  const reload = useCallback(
    () => {
      // Con dos lecturas a la vez manda la última: la anterior puede traer algo ya revocado.
      const turn = ++loadRef.current;
      return api(`/characters/${id}`)
        .then(({ character, editable, canAdjustSlots: adjust, leveling, rest: restState }) => {
          if (turn !== loadRef.current) return character;
          setChar(character);
          setEditable(editable);
          setCanAdjustSlots(Boolean(adjust));
          setLeveling(leveling ?? null);
          setRest(restState ?? null);
          return character;
        })
        .catch((e) => setError(e.message));
    },
    [id]
  );

  useEffect(() => {
    reload();
  }, [reload]);

  // La ficha de un compañero solo trae lo que comparte: si cambia de idea, sale
  // de la campaña o vuelve la conexión, se pide otra vez.
  const membersVersion = useRoom((s) => s.membersVersion);
  const removedCampaignId = useRoom((s) => s.removedCampaignId);
  const readOnly = Boolean(char) && !editable;
  useEffect(() => {
    if (readOnly && (membersVersion || removedCampaignId)) reload();
  }, [readOnly, membersVersion, removedCampaignId, reload]);

  // Un conjuro, un recurso, un descanso o el DM han cambiado lo gastado desde fuera. Se
  // toma solo ese dato para no pisar lo que se esté editando.
  const resourceVersion = useRoom((s) => s.resourceVersions[id] ?? 0);
  const setResources = useCallback((fresh) => setChar((c) => c && {
    ...c,
    ...Object.fromEntries(['spell_slots', 'last_cast', 'class_resources', 'inspiration_die', 'raging', 'rage_bonus', 'unarmed'].filter((key) => key in fresh).map((key) => [key, fresh[key]])),
  }), []);
  useEffect(() => {
    if (!resourceVersion) return;
    api(`/characters/${id}`).then(({ character }) => setResources(character)).catch(() => {});
  }, [id, resourceVersion, setResources]);

  // Lanzar un conjuro recién preparado espera a que el servidor lo sepa.
  function flush() {
    savingRef.current = savingRef.current.then(save);
    return savingRef.current;
  }

  async function save() {
    const body = pendingRef.current;
    pendingRef.current = {};
    if (Object.keys(body).length === 0) return;
    setSaveState('saving');
    try {
      await api(`/characters/${id}`, { method: 'PUT', body });
      setSaveState('saved');
    } catch {
      setSaveState('error');
      Object.assign(pendingRef.current, body); // reintentar con el siguiente cambio
    }
  }

  function patch(fields) {
    setChar((c) => ({ ...c, ...fields }));
    Object.assign(pendingRef.current, fields);
    setSaveState('pending');
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(flush, 800);
  }

  return { char, editable, saveState, error, patch, leveling, rest, reload, flush, canAdjustSlots, setResources };
}
