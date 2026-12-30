import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { api } from '../api.js';
import { useDialog } from '../hooks/useDialog.jsx';
import { applyRacialBonuses, restoreWizardDraft, randomBuild, parseStartingEquipment } from '../lib/wizard.js';
import { deriveWizardPreview, wizardPreviewDeltas, previewCharacter, buildWizardEquipment } from '../lib/wizardPreview.js';
import { reconcileOrigins } from '../lib/origins.js';
import { useCompendiumNames } from '../components/wizard/CreatorSelection.jsx';
import { resolveCharacterReturn } from '../lib/characterReturn.js';
import { srdCampaignPath } from '../lib/srdCampaign.js';
import { uploadCharacterAvatar } from '../lib/characterAvatar.js';
import { appearance } from '../features/hero-hall/appearance.js';
import { supportsFigure } from '../features/hero-hall/HeroHall.jsx';
import WizardProgress from '../components/wizard/WizardProgress.jsx';
import WizardPreview from '../components/wizard/WizardPreview.jsx';
import StepIdentidad, { validateIdentidad } from '../components/wizard/StepIdentidad.jsx';
import StepClase, { validateClase } from '../components/wizard/StepClase.jsx';
import StepRaza, { validateRaza } from '../components/wizard/StepRaza.jsx';
import StepCaracteristicas, { validateCaracteristicas } from '../components/wizard/StepCaracteristicas.jsx';
import StepCompetencias, { validateCompetencias } from '../components/wizard/StepCompetencias.jsx';
import StepEquipo, { validateEquipo } from '../components/wizard/StepEquipo.jsx';
import StepConjuros, { validateConjuros } from '../components/wizard/StepConjuros.jsx';
import { recommendedSpells, spellChoiceLimits } from '../lib/spellChoices.js';
import StepResumen from '../components/wizard/StepResumen.jsx';
import StepCampana from '../components/wizard/StepCampana.jsx';
import ChangePreview from '../components/wizard/ChangePreview.jsx';
import CharacterComparison from '../components/wizard/CharacterComparison.jsx';
import { useDraftChange } from '../components/wizard/useDraftChange.js';
import { Crest, NightScene, Sigil } from '../features/main-menu/GameArt.jsx';
import '../components/sheet/sheet.css';
import '../components/wizard/wizard.css';

const STEPS = [
  { id: 'campana', label: 'Campaña', title: 'Elige tu mundo', Component: StepCampana, validate: () => ({}) },
  { id: 'raza', label: 'Especie', title: 'Tus orígenes', Component: StepRaza, validate: (char, ctx) => validateRaza(char, ctx.raceDetail) },
  { id: 'clase', label: 'Clase', title: 'Encuentra tu vocación', Component: StepClase, validate: (char, ctx) => validateClase(char, ctx.classDetail) },
  {
    id: 'caracteristicas',
    label: 'Características',
    Component: StepCaracteristicas,
    validate: (char) => validateCaracteristicas(char),
  },
  {
    id: 'competencias',
    label: 'Competencias',
    Component: StepCompetencias,
    validate: (char, ctx) => validateCompetencias(char, ctx.classDetail, ctx.raceDetail),
  },
  {
    id: 'equipo',
    label: 'Equipo',
    Component: StepEquipo,
    validate: (char, ctx) => validateEquipo(char, ctx.classDetail),
  },
  { id: 'conjuros', label: 'Conjuros', title: 'Tu magia', Component: StepConjuros, validate: (char, ctx) => validateConjuros(char, ctx.spellLimits) },
  { id: 'identidad', label: 'Identidad', title: 'Dale vida a tu héroe', Component: StepIdentidad, validate: validateIdentidad },
  { id: 'resumen', label: 'Resumen', title: 'Tu aventura empieza aquí', Component: StepResumen, validate: () => ({}) },
];

const NO_SPELLS = { key: null, levelRow: null, entries: [] };

/** Progresión y lista de conjuros de una clase a un nivel; null si no lanza. */
async function loadSpellChoices(classIndex, level, campaignId) {
  const { level: levelRow } = await api(`/srd/classes/${encodeURIComponent(classIndex)}/niveles?nivel=${level}`);
  const limits = spellChoiceLimits({ classIndex, level, abilities: {}, levelRow });
  if (!limits) return { levelRow, entries: [] };
  const path = srdCampaignPath('spells', campaignId);
  const { results } = await api(`${path}${path.includes('?') ? '&' : '?'}class=${encodeURIComponent(classIndex)}&maxLevel=${limits.maxLevel}`);
  return { levelRow, entries: results };
}

export default function CharacterWizardPage() {
  const { ask, dialog } = useDialog();
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const returnTarget = resolveCharacterReturn(searchParams);
  const exitTo = returnTarget?.to ?? '/personajes';
  const reducedMotion = useReducedMotion();

  const [char, setChar] = useState(null);
  const [saveState, setSaveState] = useState('saved'); // saved | pending | saving | error
  const [classes, setClasses] = useState([]);
  const [races, setRaces] = useState([]);
  const [classDetails, setClassDetails] = useState({});
  const [raceDetails, setRaceDetails] = useState({});
  const [campaigns, setCampaigns] = useState([]);
  const [step, setStep] = useState(0);
  const [maxStepReached, setMaxStepReached] = useState(0);
  const [stepErrors, setStepErrors] = useState({});
  const [previewOpen, setPreviewOpen] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const [randomBusy, setRandomBusy] = useState(false);
  const [randomError, setRandomError] = useState('');
  const [randomNotice, setRandomNotice] = useState('');
  const [choicesLoading, setChoicesLoading] = useState(true);
  const [spellChoices, setSpellChoices] = useState(NO_SPELLS);
  const [comparison, setComparison] = useState({ open: false, sides: null });

  const pendingRef = useRef({});
  // Lo último del borrador, aunque React aún no lo haya pintado. Los ajustes
  // automáticos parten de aquí: con una copia vieja desharían el último clic.
  const latestRef = useRef(null);
  latestRef.current = char;
  const timerRef = useRef(null);
  const stepHeadingRef = useRef(null);
  const stepRef = useRef(null);
  const savingRef = useRef(null);
  const previewButtonRef = useRef(null);
  const closePreviewRef = useRef(null);
  const previewDrawerRef = useRef(null);

  // Carga inicial: el personaje (con su progreso guardado) y sus campañas.
  // El compendio se carga después con el contexto de la campaña seleccionada.
  useEffect(() => {
    api(`/characters/${id}`)
      .then(({ character, editable }) => {
        if (!editable) {
          setError('Este personaje no es tuyo.');
          return;
        }
        if (character.status === 'complete') {
          navigate(`/personajes/${id}${returnTarget?.search ?? ''}`, { replace: true });
          return;
        }
        const restored = restoreWizardDraft(character);
        setChar({ ...restored, name: restored.wizard_data.identityName ?? restored.name });
        setStep(restored.wizard_step);
        setMaxStepReached(restored.wizard_step);
        // La versión del recorrido se guarda con el siguiente cambio, sin migrar SQLite.
        pendingRef.current = { wizard_data: restored.wizard_data, wizard_step: restored.wizard_step };
      })
      .catch((e) => setError(e.message));
    api('/campaigns').then(({ campaigns }) => setCampaigns(campaigns)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Las clases y razas del DM solo se comparten dentro de una campaña de la
  // que el jugador sea miembro. Al cambiar la campaña se recarga
  // el selector; sin campaña, el usuario conserva su propia Biblioteca.
  useEffect(() => {
    if (!char) return undefined;
    let cancelled = false;
    const campaignId = char.campaign_id;
    setChoicesLoading(true);

    async function loadChoices(category, setEntries, setDetails) {
      const { results } = await api(srdCampaignPath(category, campaignId));
      const details = await Promise.all(
        results.map((entry) => api(srdCampaignPath(category, campaignId, entry.index)))
      );
      if (cancelled) return;
      setEntries(results);
      setDetails(Object.fromEntries(details.map((detail) => [detail.index, detail.data])));
    }

    setClasses([]);
    setRaces([]);
    setClassDetails({});
    setRaceDetails({});
    Promise.all([
      loadChoices('classes', setClasses, setClassDetails),
      loadChoices('races', setRaces, setRaceDetails),
    ]).then(() => { if (!cancelled) setChoicesLoading(false); }).catch((e) => {
      if (!cancelled) setError(e.message);
    });

    return () => {
      cancelled = true;
    };
  }, [char?.campaign_id]);

  const flush = useCallback(async () => {
    // Serializa los PUT: una respuesta antigua nunca pisa el siguiente guardado.
    while (savingRef.current) await savingRef.current;
    const body = { ...pendingRef.current };
    // El nombre puede permanecer vacío mientras se edita. La API histórica
    // exige uno en cada PUT que incluya el campo: se envía al ser válido.
    if ('name' in body && (!body.name.trim() || body.name.length > 60)) delete body.name;
    pendingRef.current = {};
    if (Object.keys(body).length === 0) return true;
    setSaveState('saving');
    const request = (async () => { try {
      const { character } = await api(`/characters/${id}`, { method: 'PUT', body });
      // El servidor manda en los campos derivados (nivel inicial de la
      // campaña, competencias, CA): se recogen tal cual vuelven en vez de
      // dejar el borrador local diciendo otra cosa.
      setChar((current) =>
        current ? { ...current, level: character.level, ac: character.ac } : current
      );
      setSaveState(Object.keys(pendingRef.current).length ? 'pending' : 'saved');
      return true;
    } catch {
      setSaveState('error');
      pendingRef.current = { ...body, ...pendingRef.current };
      return false;
    } })();
    savingRef.current = request;
    const result = await request;
    if (savingRef.current === request) savingRef.current = null;
    return result;
  }, [id]);

  const patch = useCallback(
    (fields) => {
      if (latestRef.current) latestRef.current = { ...latestRef.current, ...fields };
      setChar((c) => (c ? { ...c, ...fields } : c));
      setStepErrors({});
      if ('campaign_id' in fields) setChoicesLoading(true);
      // El endpoint del retrato ya lo ha guardado. Evita reenviar una URL
      // antigua si se cambia la imagen mientras se autoguarda el borrador.
      const pending = { ...fields };
      delete pending.avatar_path;
      if (!Object.keys(pending).length) return;
      Object.assign(pendingRef.current, pending);
      setSaveState('pending');
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(flush, 800);
    },
    [flush]
  );

  async function flushNow() {
    clearTimeout(timerRef.current);
    return flush();
  }

  const draftChange = useDraftChange({ char, patch, save: flushNow, classes, races, classDetails, raceDetails, step, loadMagic: loadSpellChoices });

  // Guarda cualquier cambio pendiente si el usuario cierra o abandona la pestaña
  useEffect(() => {
    function onBeforeUnload() {
      if (Object.keys(pendingRef.current).length > 0) {
        const body = { ...pendingRef.current };
        if ('name' in body && (!body.name.trim() || body.name.length > 60)) delete body.name;
        fetch(`/api/characters/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body), credentials: 'same-origin', keepalive: true }).catch(() => {});
      }
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      clearTimeout(timerRef.current);
      flush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Foco accesible al cambiar de paso
  useEffect(() => {
    setPreview(null);
    setRandomNotice('');
    stepHeadingRef.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [step]);

  useEffect(() => {
    if (!previewOpen) return undefined;
    closePreviewRef.current?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') { setPreviewOpen(false); previewButtonRef.current?.focus(); }
      if (event.key === 'Tab') {
        const focusable = [...(previewDrawerRef.current?.querySelectorAll('button, summary, [tabindex="0"]') ?? [])]
          .filter(element => element.getClientRects().length);
        const first = focusable[0];
        const last = focusable.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewOpen]);

  // Con la navegación fija, la elección pendiente puede quedar fuera de la vista.
  useEffect(() => {
    if (Object.keys(stepErrors).length) {
      stepRef.current?.querySelector('[role="alert"], [aria-invalid="true"]')
        ?.scrollIntoView({ block: 'center' });
    }
  }, [stepErrors]);

  // Competencias de salvación: siempre las fija la clase (no hay elección en 5e)
  useEffect(() => {
    if (!char?.class_index) return;
    const detail = classDetails[char.class_index];
    if (!detail) return;
    const saves = (detail.saving_throws ?? []).map((s) => s.index);
    if (JSON.stringify(saves) !== JSON.stringify(char.save_proficiencies)) {
      patch({ save_proficiencies: saves });
    }
  }, [char?.class_index, char?.save_proficiencies, classDetails, patch]);

  // Competencia real de armas/armaduras (Fase B): siempre la fija la clase,
  // resuelta por el servidor al cargar su detalle (weapon_proficiencies_resolved).
  useEffect(() => {
    if (!char?.class_index) return;
    const detail = classDetails[char.class_index];
    if (!detail) return;
    const weaponProf = detail.weapon_proficiencies_resolved ?? [];
    const armorProf = detail.armor_proficiencies_resolved ?? [];
    if (
      JSON.stringify(weaponProf) !== JSON.stringify(char.weapon_proficiencies) ||
      JSON.stringify(armorProf) !== JSON.stringify(char.armor_proficiencies)
    ) {
      patch({ weapon_proficiencies: weaponProf, armor_proficiencies: armorProf });
    }
  }, [char?.class_index, char?.weapon_proficiencies, char?.armor_proficiencies, classDetails, patch]);

  // Velocidad: siempre la fija la raza elegida
  useEffect(() => {
    if (!char?.race_index) return;
    const detail = raceDetails[char.race_index];
    const speed = detail?.speed ?? 30;
    if (detail && char.speed !== speed) patch({ speed });
  }, [char?.race_index, char?.speed, raceDetails, patch]);

  // Características finales = base elegida en el paso 4 + bonificadores raciales
  useEffect(() => {
    const base = char?.wizard_data?.baseAbilities;
    if (!char || !base) return;
    const raceDetail = char.race_index ? raceDetails[char.race_index] : null;
    // Sin el detalle todavía no se sabe: no se guardan sin sus bonificadores.
    if (char.race_index && !raceDetail) return;
    const computed = raceDetail
      ? applyRacialBonuses(base, raceDetail, char.wizard_data.raceAbilityChoice ?? [])
      : base;
    if (JSON.stringify(computed) !== JSON.stringify(char.abilities)) {
      patch({ abilities: computed });
    }
  }, [char?.wizard_data?.baseAbilities, char?.wizard_data?.raceAbilityChoice, char?.race_index, raceDetails, patch]);

  // Habilidades, idiomas y herramientas: lo automático de la especie y nada repetido
  const proficiencyNames = useCompendiumNames('proficiencies', char?.campaign_id);
  useEffect(() => {
    const current = latestRef.current;
    if (!current) return;
    const fields = reconcileOrigins(current, {
      raceDetail: raceDetails[current.race_index], classDetail: classDetails[current.class_index], names: proficiencyNames,
    });
    if (fields) patch(fields);
  }, [char, raceDetails, classDetails, proficiencyNames, patch]);

  const classDetail = char?.class_index ? classDetails[char.class_index] ?? null : null;
  const raceDetail = char?.race_index ? raceDetails[char.race_index] ?? null : null;
  const raceName = char?.race_index ? races.find((r) => r.index === char.race_index)?.name : null;
  const classDisplayName = char?.class_index ? classes.find((c) => c.index === char.class_index)?.name : null;

  // Conjuros de la clase al nivel de la ficha. Las clases propias no tienen
  // progresión de conjuros: se añaden desde la ficha, como hasta ahora.
  const castsSpells = Boolean(classDetail?.spellcasting) && !char.class_index.startsWith('custom:');
  const spellKey = castsSpells ? `${char.class_index}:${char.level}:${char.campaign_id ?? ''}` : null;
  const spellsLoading = spellKey !== null && spellChoices.key !== spellKey;
  const spellLimits = useMemo(
    () => (spellKey && !spellsLoading
      ? spellChoiceLimits({ classIndex: char.class_index, level: char.level, abilities: char.abilities, levelRow: spellChoices.levelRow })
      : null),
    [spellKey, spellsLoading, spellChoices, char?.class_index, char?.level, char?.abilities]
  );
  const context = useMemo(() => ({ classDetail, raceDetail, spellLimits }), [classDetail, raceDetail, spellLimits]);

  useEffect(() => {
    if (!spellKey) return undefined;
    let cancelled = false;
    loadSpellChoices(char.class_index, char.level, char.campaign_id)
      .then((choices) => { if (!cancelled) setSpellChoices({ key: spellKey, ...choices }); })
      // Sin progresión sincronizada no se bloquea la creación
      .catch(() => { if (!cancelled) setSpellChoices({ ...NO_SPELLS, key: spellKey }); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spellKey]);

  // Cambiar de clase vacía los conjuros de la anterior
  useEffect(() => {
    if (!char?.class_index || char.wizard_data.spellsFor === char.class_index) return;
    patch({
      ...(char.wizard_data.spellsFor && { spells: { ...char.spells, known: [], prepared: [] } }),
      wizard_data: { ...char.wizard_data, spellsFor: char.class_index },
    });
  }, [char?.class_index, char?.wizard_data, char?.spells, patch]);

  const stepStatuses = useMemo(() => {
    if (!char) return STEPS.map(() => 'locked');
    return STEPS.map((s, i) => {
      if (i > maxStepReached) return 'locked';
      if (i === step) return 'current';
      const errs = s.validate(char, context);
      return Object.keys(errs).length > 0 ? 'error' : 'done';
    });
  }, [char, maxStepReached, step, context]);

  // Quien no lanza conjuros no pasa por ese paso
  const skips = (index) => STEPS[index]?.id === 'conjuros' && !spellLimits;

  function goNext() {
    if (choicesLoading || randomBusy || spellsLoading) return;
    const errs = STEPS[step].validate(char, context);
    setStepErrors(errs);
    if (Object.keys(errs).length > 0) return;
    const next = Math.min(step + (skips(step + 1) ? 2 : 1), STEPS.length - 1);
    setStep(next);
    setMaxStepReached((m) => Math.max(m, next));
    setStepErrors({});
    patch({ wizard_step: next });
    flushNow();
  }

  function goBack() {
    const prev = Math.max(step - (skips(step - 1) ? 2 : 1), 0);
    setStep(prev);
    setStepErrors({});
    patch({ wizard_step: prev });
    flushNow();
  }

  function jumpTo(i) {
    if (i > maxStepReached || randomBusy || choicesLoading) return;
    setStep(i);
    setStepErrors({});
    patch({ wizard_step: i });
    flushNow();
  }

  async function saveAndExit() {
    if (await flushNow()) navigate(exitTo);
  }

  async function discardDraft() {
    const accepted = await ask({
      title: 'Descartar este borrador',
      description: 'Se perderá todo el progreso.',
      confirmLabel: 'Descartar borrador',
    });
    if (!accepted) return;
    clearTimeout(timerRef.current);
    if (savingRef.current) await savingRef.current;
    pendingRef.current = {};
    await api(`/characters/${id}`, { method: 'DELETE' });
    navigate(exitTo);
  }

  async function finish() {
    setFinishError('');
    setFinishing(true);
    try {
      if (choicesLoading || randomBusy || spellsLoading) throw new Error('Espera a que terminen de cargarse las opciones.');
      const invalidStep = STEPS.findIndex((s) => Object.keys(s.validate(char, context)).length > 0);
      if (invalidStep >= 0) { setStep(invalidStep); setStepErrors(STEPS[invalidStep].validate(char, context)); return; }
      if (!await flushNow()) throw new Error('No se pudieron guardar los cambios. Reintenta antes de finalizar.');
      // La CA y los PG iniciales los deriva el servidor; aquí solo se cierra la ficha.
      await api(`/characters/${id}`, {
        method: 'PUT',
        body: { status: 'complete' },
      });
      // Si el jugador no subió retrato manual, generamos la captura épica de su miniatura 3D.
      if (!char.avatar_path && supportsFigure()) {
        try {
          const { captureStandalonePortrait } = await import('../features/hero-hall/catalog.js');
          const look = appearance({
            race_index: char.race_index,
            class_index: char.class_index,
            inventory: char.inventory,
            miniature: char.miniature,
          });
          const blob = await captureStandalonePortrait(look.visual);
          if (blob) await uploadCharacterAvatar(id, blob);
        } catch {
          // Si falla WebGL o la subida, se conserva la ilustración de respaldo sin bloquear el cierre.
        }
      }
      localStorage.removeItem('tridnd_sheet_tutorial_seen');
      navigate(returnTarget?.to ?? `/personajes/${id}?tutorial=1`, { state: { justFinished: true } });
    } catch (e) {
      setFinishError(e.message);
    } finally {
      setFinishing(false);
    }
  }

  async function randomize() {
    setRandomBusy(true);
    setRandomError('');
    try {
      const indexes = [...new Set(Object.values(classDetails).flatMap(detail => parseStartingEquipment(detail).groups
        .flatMap(group => group.options.flatMap(option => option.categorySlots.map(slot => slot.categoryIndex)))))];
      const entries = await Promise.all(indexes.map(index => api(srdCampaignPath('equipment-categories', char.campaign_id, index))));
      const categoryMembers = Object.fromEntries(entries.map((entry, i) => [indexes[i], entry.data?.equipment ?? []]));
      const fields = randomBuild({ char, classDetails, raceDetails, categoryMembers });
      const { fixed, groups } = parseStartingEquipment(classDetails[fields.class_index]);
      const itemIndexes = new Set(fixed.map(item => item.index));
      groups.forEach(group => {
        const choice = group.options.find(option => option.key === fields.wizard_data.equipmentGroupChoice[group.key]);
        choice?.fixedGrants.forEach(item => itemIndexes.add(item.index));
        choice?.categorySlots.forEach(slot => (fields.wizard_data.equipmentCategoryPicks[slot.pathKey] ?? []).forEach(index => itemIndexes.add(index)));
      });
      const items = await Promise.all([...itemIndexes].map(index => api(srdCampaignPath('equipment', char.campaign_id, index))));
      const built = buildWizardEquipment({ fixed, groups, groupChoice: fields.wizard_data.equipmentGroupChoice,
        categoryPicks: fields.wizard_data.equipmentCategoryPicks, categoryMembers, itemsByIndex: Object.fromEntries(items.map(item => [item.index, item])) });
      fields.inventory = built.inventory;
      fields.wizard_data.appliedEquipmentSignature = built.signature;
      fields.wizard_data.spellsFor = fields.class_index;
      fields.spells = { ...char.spells, known: [], prepared: [] };
      if (classDetails[fields.class_index]?.spellcasting && !fields.class_index.startsWith('custom:')) {
        const { levelRow, entries: spellEntries } = await loadSpellChoices(fields.class_index, char.level, char.campaign_id);
        const limits = spellChoiceLimits({ classIndex: fields.class_index, level: char.level, abilities: fields.abilities, levelRow });
        if (limits) Object.assign(fields.spells, recommendedSpells({ classIndex: fields.class_index, entries: spellEntries, limits }));
      }
      patch(fields);
      draftChange.forgetUndo();
      setPreview(null);
      setMaxStepReached((value) => Math.max(value, STEPS.length - 2));
      setRandomNotice('Personaje generado. Revisa tus elecciones y completa su identidad.');
    } catch (e) { setRandomError(e.message); }
    finally { setRandomBusy(false); }
  }

  if (error) {
    return (
      <div className="min-h-full bg-night-950 p-6 text-bone">
        <p className="text-blood">{error}</p>
        <Link to={exitTo} className="text-gold underline">{returnTarget?.label ?? 'Volver a personajes'}</Link>
      </div>
    );
  }
  if (!char) {
    return <div className="min-h-full bg-night-950 p-6 text-bone/60">Cargando asistente…</div>;
  }

  const saveLabels = { saved: 'Guardado', pending: 'Cambios pendientes…', saving: 'Guardando…', error: 'Error al guardar · reintentar' };
  const { Component, title, label } = STEPS[step];
  const steps = STEPS.map((s, i) => ({ id: s.id, label: s.label, status: stepStatuses[i] }));
  const anticipatedCharacter = preview?.fields ? previewCharacter(char, preview.fields) : char;
  const previewClassName = anticipatedCharacter.class_index
    ? classes.find((entry) => entry.index === anticipatedCharacter.class_index)?.name ?? anticipatedCharacter.class_index
    : null;
  const previewRaceName = anticipatedCharacter.race_index
    ? races.find((entry) => entry.index === anticipatedCharacter.race_index)?.name ?? anticipatedCharacter.race_index
    : null;
  const previewProps = { char, classDisplayName: previewClassName, raceName: previewRaceName,
    classDetail, raceDetail, classDetails, raceDetails, preview, buildStage: maxStepReached > 5 ? maxStepReached - 1 : maxStepReached };
  const stats = deriveWizardPreview(char, { classDetail, raceDetail, classDetails, raceDetails });
  const changes = preview?.fields ? wizardPreviewDeltas(stats, deriveWizardPreview(previewCharacter(char, preview.fields), { classDetail, raceDetail, classDetails, raceDetails })) : [];

  return (
    <div className="character-creator min-h-full text-bone">
      {dialog}
      <div className="sheet-backdrop" aria-hidden="true"><NightScene /></div>
      <div className="wizard-frame">
        <div className="game-frame" aria-hidden="true" />
        <header className="wizard-top">
          <h1><Crest />Forja tu leyenda</h1>
          <button onClick={flushNow} className="wizard-save" data-state={saveState} aria-live="polite">{saveLabels[saveState]}</button>
          <button onClick={saveAndExit} disabled={randomBusy || finishing} className="wizard-action"><Sigil name="exit" size={18} />Guardar y salir</button>
        </header>
        <div className="wizard-layout">
          <aside className="wizard-path">
            <WizardProgress steps={steps} current={step} onJump={jumpTo} busy={choicesLoading || randomBusy || finishing} />
            <button onClick={discardDraft} disabled={randomBusy || finishing} className="hero-remove">Descartar borrador</button>
          </aside>
          <main className="min-w-0">
            <div className="wizard-chapter">
              <div>
                <p className="wizard-caption">Capítulo {String(step + 1).padStart(2, '0')} · {label}</p>
                <h2 ref={stepHeadingRef} tabIndex={-1}>{title ?? label}</h2>
              </div>
              <button onClick={randomize} disabled={randomBusy || finishing || choicesLoading || !classes.length || !races.length}
                className="wizard-action wizard-random" aria-label={randomBusy ? 'El destino decide…' : 'Personaje aleatorio'}>
                <Sigil name="die" size={20} />
                <span className="hidden sm:inline">{randomBusy ? 'El destino decide…' : 'Personaje aleatorio'}</span>
                <span className="sm:hidden">{randomBusy ? 'Creando…' : 'Al azar'}</span>
              </button>
            </div>
            {randomError && <p role="alert" className="mb-4 text-sm text-red-300">{randomError}</p>}
            {randomNotice && <p role="status" className="mb-4 text-base text-gold">{randomNotice}</p>}
            {draftChange.undo && <p role="status" className="wizard-undo">Has cambiado a {draftChange.undo.label}.
              <button type="button" onClick={draftChange.undoLast} className="wizard-action">Deshacer</button></p>}
            {['raza', 'clase'].includes(STEPS[step].id) && <button type="button" onClick={() => setComparison((value) => ({ ...value, open: true }))}
              disabled={choicesLoading || randomBusy || !classes.length || !races.length} className="wizard-action wizard-compare-open">Comparar dos personajes</button>}
            <motion.div key={STEPS[step].id} initial={reducedMotion ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reducedMotion ? 0 : 0.22 }} ref={stepRef} className="wizard-step" data-step={STEPS[step].id}>
              <fieldset disabled={randomBusy || finishing} className="min-w-0 border-0 p-0">
                <Component char={char} patch={patch} errors={stepErrors} classes={classes} classDetails={classDetails}
                  classDetail={classDetail} classDisplayName={classDisplayName} races={races} raceDetails={raceDetails}
                  raceDetail={raceDetail} raceName={raceName} campaigns={campaigns} onFinish={finish}
                  spellLimits={spellLimits} spellLevelRow={spellLimits ? spellChoices.levelRow : null} spellEntries={spellChoices.entries} spellsLoading={spellsLoading} choicesLoading={choicesLoading}
                  finishing={finishing} finishError={finishError} onPreview={setPreview}
                  onChange={draftChange.request} onCompare={(sides) => setComparison({ open: true, sides })} />
              </fieldset>
            </motion.div>
            <div className="wizard-actions">
              <button onClick={goBack} disabled={step === 0 || randomBusy || finishing} className="wizard-action"><Sigil name="left" size={16} />Anterior</button>
              {step < STEPS.length - 1 && <button onClick={goNext} disabled={choicesLoading || randomBusy || spellsLoading} className="wizard-action is-primary">{choicesLoading ? 'Cargando opciones…' : 'Continuar'}<Sigil name="right" size={16} /></button>}
            </div>
          </main>
          <aside className="wizard-preview" aria-label="Vista previa del personaje">
            <WizardPreview {...previewProps} />
          </aside>
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-gold/30 bg-night-950/95 px-4 pt-2 pb-[max(12px,env(safe-area-inset-bottom))] shadow-xl lg:hidden">
        {preview && <p role="status" className="line-clamp-2 text-sm text-gold">{preview.label}: {changes.slice(0, 4).join(' · ') || 'Sin cambios en las estadísticas'}</p>}
        <button ref={previewButtonRef} onClick={() => setPreviewOpen(!previewOpen)} aria-expanded={previewOpen} aria-controls="wizard-preview-drawer"
          className="flex w-full items-center justify-between gap-2 py-2 text-left text-sm text-gold">
          <span className="min-w-0 truncate">◈ {stats.hp} PG · CA {stats.ac} · {stats.speed} pies</span><span className="shrink-0">Vista previa ↑</span>
        </button>
        <div className="grid grid-cols-[auto_1fr] gap-3">
          <button onClick={goBack} disabled={step === 0 || randomBusy || finishing} className="wizard-action">← Atrás</button>
          {step < STEPS.length - 1 ? <button onClick={goNext} disabled={choicesLoading || randomBusy || spellsLoading} className="wizard-action is-primary">{choicesLoading ? 'Cargando…' : 'Continuar →'}</button>
            : <button onClick={finish} disabled={finishing || randomBusy} className="wizard-action is-primary">{finishing ? 'Finalizando…' : 'Finalizar personaje'}</button>}
        </div>
      </div>
      {comparison.open && <CharacterComparison char={char} classes={classes} races={races} classDetails={classDetails} raceDetails={raceDetails}
        sides={comparison.sides} onSides={(sides) => setComparison((value) => ({ ...value, sides }))}
        onClose={() => setComparison((value) => ({ ...value, open: false }))}
        onTry={(change) => { setComparison((value) => ({ ...value, open: false })); draftChange.request({ change, review: true }); }} />}
      {draftChange.candidate && <ChangePreview char={char} candidate={draftChange.candidate} context={{ classDetails, raceDetails }}
        onApply={draftChange.apply} onCancel={draftChange.cancel} />}
      {previewOpen && <div className="fixed inset-0 z-40 flex items-end bg-black/70 lg:hidden" onClick={() => { setPreviewOpen(false); previewButtonRef.current?.focus(); }}>
        <section ref={previewDrawerRef} id="wizard-preview-drawer" role="dialog" aria-modal="true" aria-label="Vista previa del personaje" onClick={(e) => e.stopPropagation()}
          className="max-h-[85dvh] w-full overflow-y-auto overscroll-contain border-t border-gold/60 bg-night-900 p-4">
          <div className="mb-4 flex items-center justify-between"><p className="font-display text-gold">Tu personaje</p>
            <button ref={closePreviewRef} onClick={() => { setPreviewOpen(false); previewButtonRef.current?.focus(); }} aria-label="Cerrar vista previa" className="rounded border border-bone/20 px-3 py-2">✕</button></div>
          <WizardPreview {...previewProps} />
        </section>
      </div>}
    </div>
  );
}
