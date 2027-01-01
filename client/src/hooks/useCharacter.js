import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useRoom } from '../store/socket.js';

// Lo que la mesa u otra pestaña cambia mientras la ficha está abierta.
const SHARED = ['hp_current', 'hp_max', 'hp_temp', 'ac', 'inventory'];
const CHANNEL = 'tridnd:ficha';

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
  const editsRef = useRef(0); // cambia con cada edición: una lectura anterior no la pisa
  const busyRef = useRef(false);
  const channelRef = useRef(null);

  const reload = useCallback(
    () => {
      // Con dos lecturas a la vez manda la última: la anterior puede traer algo ya revocado.
      const turn = ++loadRef.current;
      return api(`/characters/${id}`)
        .then(({ character, editable, canAdjustSlots: adjust, leveling, rest: restState }) => {
          if (turn !== loadRef.current) return character;
          setError('');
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
  const adopt = useCallback((character) => setChar((c) => c && {
    ...c, ...Object.fromEntries(SHARED.map((key) => [key, character[key]])),
  }), []);
  // Los PG y el equipo solo se toman si aquí no hay nada propio por guardar.
  const sync = useCallback(async () => {
    const edits = editsRef.current;
    const idle = () => edits === editsRef.current && !busyRef.current && Object.keys(pendingRef.current).length === 0;
    try {
      const { character } = await api(`/characters/${id}`);
      setResources(character);
      if (idle()) adopt(character);
    } catch { /* Sin conexión: lo recogerá el siguiente aviso. */ }
  }, [id, adopt, setResources]);
  const mapVersion = useRoom((s) => s.mapVersion);
  useEffect(() => {
    if (!resourceVersion && !mapVersion) return undefined;
    const timer = setTimeout(sync, 150);
    return () => clearTimeout(timer);
  }, [resourceVersion, mapVersion, sync]);
  // Sin campaña no hay sala: se avisan entre pestañas, y al volver a la ficha se relee.
  useEffect(() => {
    const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL);
    channelRef.current = channel;
    if (channel) channel.onmessage = ({ data }) => { if (data === String(id)) sync(); };
    const onVisible = () => { if (document.visibilityState === 'visible') sync(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      channel?.close();
      channelRef.current = null;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [id, sync]);
  const announce = () => channelRef.current?.postMessage(String(id));

  // El servidor ya ha cambiado el equipo: se toma su respuesta y se avisa.
  function applyEquipment(character) {
    editsRef.current += 1;
    adopt(character);
    announce();
  }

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
    busyRef.current = true;
    try {
      await api(`/characters/${id}`, { method: 'PUT', body });
      setSaveState(Object.keys(pendingRef.current).length ? 'pending' : 'saved');
      announce();
    } catch (cause) {
      setSaveState('error');
      // El turno no permite ese equipo: reintentarlo bloquearía el resto.
      if (cause.status === 409 && body.inventory) {
        delete body.inventory;
        api(`/characters/${id}`).then(({ character }) => setChar((c) => ({ ...c, inventory: character.inventory, ac: character.ac }))).catch(() => {});
      }
      pendingRef.current = { ...body, ...pendingRef.current }; // reintentar con el siguiente cambio
    } finally {
      busyRef.current = false;
    }
  }

  function patch(fields) {
    editsRef.current += 1;
    setChar((c) => ({ ...c, ...fields }));
    Object.assign(pendingRef.current, fields);
    setSaveState('pending');
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(flush, 800);
  }

  return { char, editable, saveState, error, patch, leveling, rest, reload, flush, canAdjustSlots, setResources, applyEquipment };
}
