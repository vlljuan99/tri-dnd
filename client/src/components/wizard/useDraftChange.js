import { useEffect, useRef, useState } from 'react';
import { changeSnapshot, planIdentityChange } from '../../lib/wizardChanges.js';

/**
 * Cambios que pueden invalidar elecciones del borrador. El candidato vive solo
 * aquí hasta aplicarlo: no pasa por `patch`, así que nunca llega al autoguardado.
 */
export function useDraftChange({ char, patch, save, classes, races, classDetails, raceDetails, step, loadMagic }) {
  const [candidate, setCandidate] = useState(null);
  const [undo, setUndo] = useState(null);
  const requestId = useRef(0);

  useEffect(() => setUndo(null), [step]);

  const nameOf = (list, index) => list.find((entry) => entry.index === index)?.name ?? index;

  async function request({ change, fields, label, lost = [], review = false }) {
    const id = ++requestId.current;
    setUndo(null);
    let plan = { fields, lost, kept: [], redo: [] };
    let title = label;
    if (change) {
      title = [change.race_index && change.race_index !== char.race_index && nameOf(races, change.race_index),
        change.class_index && change.class_index !== char.class_index && nameOf(classes, change.class_index)].filter(Boolean).join(' · ');
      const classIndex = change.class_index ?? char.class_index;
      let magic = null;
      if (char.spells?.known?.length && classIndex && !classIndex.startsWith('custom:')) {
        setCandidate({ label: title, loading: true });
        magic = await loadMagic(classIndex, char.level, char.campaign_id).catch(() => null);
        if (requestId.current !== id) return;
      }
      plan = planIdentityChange({ char, change, classDetails, raceDetails, magic });
    }
    if (plan.lost.length || review) return setCandidate({ label: title, ...plan });
    setCandidate(null);
    patch(plan.fields);
  }

  function cancel() {
    requestId.current += 1;
    setCandidate(null);
  }

  function apply() {
    setUndo({ label: candidate.label, fields: changeSnapshot(char) });
    setCandidate(null);
    patch(candidate.fields);
    save();
  }

  function undoLast() {
    setUndo(null);
    patch(undo.fields);
    save();
  }

  return { candidate, request, apply, cancel, undo, undoLast, forgetUndo: () => setUndo(null) };
}
