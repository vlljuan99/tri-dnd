import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import {
  ABILITIES,
  SKILLS,
  SCHOOL_NAMES,
  DAMAGE_TYPE_NAMES,
  CLASS_NAMES,
  formatModifier,
  saveBonus,
  skillBonus,
  spellAttackBonus,
  spellSaveDC,
  spellcastingAbility,
} from '../lib/dnd.js';
import { rollAttack, rollDie } from '../lib/dice.js';
import { abilityEdge, wearingUnproficientArmor } from '../lib/proficiency.js';
import { uploadCharacterAvatar, generateCharacterAvatar, removeCharacterAvatar } from '../lib/characterAvatar.js';
import { useCharacter } from '../hooks/useCharacter.js';
import { useDice } from '../store/dice.js';
import { useRoom } from '../store/socket.js';
import SpellBookFilters from '../components/SpellBookFilters.jsx';
import SpellCast from '../components/SpellCast.jsx';
import ClassResources from '../components/ClassResources.jsx';
import SpellSlots from '../components/SpellSlots.jsx';
import FightingStylePanel from '../components/FightingStyle.jsx';
import { defenseStyleBonus, fightingStyleSlots } from '../lib/fightingStyles.js';
import SrdPicker from '../components/SrdPicker.jsx';
import { knownSpell } from '../lib/spellChoices.js';
import RollCard from '../components/RollCard.jsx';
import WeaponRow from '../components/WeaponRow.jsx';
import StatTooltip from '../components/StatTooltip.jsx';
import { saveStat, skillStat } from '../lib/statGlossary.js';
import SheetTutorial from '../components/SheetTutorial.jsx';
import { canStartSheetTutorial, TUTORIAL_SEEN_KEY } from '../lib/sheetTutorial.js';
import CharacterAvatarPanel from '../components/CharacterAvatarPanel.jsx';
import CustomSections from '../components/CustomSections.jsx';
import GroupSheet from '../components/sharing/GroupSheet.jsx';
import GroupSheetSettings from '../components/sharing/GroupSheetSettings.jsx';
import InterpretationQuestions from '../components/sharing/InterpretationQuestions.jsx';
import SharedPresentation from '../components/sharing/SharedPresentation.jsx';
import LevelUpDialog from '../components/LevelUpDialog.jsx';
import LevelJourney from '../components/level-up/LevelJourney.jsx';
import { resolveCharacterReturn } from '../lib/characterReturn.js';
import HeroIntroEntry, { JustFinishedIntro } from '../features/training/HeroIntroEntry.jsx';
import { srdCampaignPath } from '../lib/srdCampaign.js';
import {
  applyRacialBonuses,
  mergeAutomaticSkills,
  raceAutomaticSkills,
  racialAbilityBonuses,
} from '../lib/wizard.js';
import OriginBreakdown from '../components/OriginBreakdown.jsx';
import { origins, raceGroups } from '../lib/origins.js';
import { computeArmorClass, inventoryItemFromEntry } from '../lib/equipment.js';
import { itemFinish, itemIcon, resolveSheetTab } from '../lib/sheetView.js';
import HeroPanel from '../components/sheet/HeroPanel.jsx';
import AbilityRow from '../components/sheet/AbilityRow.jsx';
import EquipmentPanel from '../components/sheet/EquipmentPanel.jsx';
import PocketSheet from '../components/sheet/PocketSheet.jsx';
import { SheetPanel, SheetTabs } from '../components/sheet/SheetTabs.jsx';
import { HudIcon } from '../features/tactical-map/icons/HudIcon.jsx';
import { NightScene } from '../features/main-menu/GameArt.jsx';
import '../components/sheet/sheet.css';

const inputClass =
  'rounded-sm border border-bone/20 bg-night-950 px-2 py-1.5 text-bone focus:border-gold focus:outline-none disabled:opacity-60';

// Selector de clase/raza que mezcla el compendio SRD con el contenido propio
// del DM (Fase 26): las entradas propias llegan con `custom: true` e índice
// `custom:<id>`, y se agrupan aparte para distinguirlas de un vistazo. Si el
// personaje tiene guardada una entrada propia que ya no existe (borrada), se
// muestra igualmente para no perder el valor guardado sin que el DM lo sepa.
function SrdCustomSelect({ value, options, disabled, onChange }) {
  const ownCustom = options.filter((o) => o.custom && !o.sharedFromDm);
  const dmCustom = options.filter((o) => o.custom && o.sharedFromDm);
  const srd = options.filter((o) => !o.custom);
  const known = options.some((o) => o.index === value);

  return (
    <select
      value={value ?? ''}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value || null)}
      className={inputClass}
    >
      <option value="">—</option>
      {value && !known && (
        <option value={value}>Personalizada (ya no disponible)</option>
      )}
      {dmCustom.length > 0 && (
        <optgroup label="Del DM de la campaña">
          {dmCustom.map((o) => (
            <option key={o.index} value={o.index}>{o.name}</option>
          ))}
        </optgroup>
      )}
      {ownCustom.length > 0 && (
        <optgroup label="De tu biblioteca">
          {ownCustom.map((o) => (
            <option key={o.index} value={o.index}>{o.name}</option>
          ))}
        </optgroup>
      )}
      <optgroup label="Compendio SRD">
        {srd.map((o) => (
          <option key={o.index} value={o.index}>{o.name}</option>
        ))}
      </optgroup>
    </select>
  );
}

function Card({ title, action, children }) {
  return (
    <section className="sheet-card">
      <div className="sheet-card-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function NumberField({ label, value, onChange, min = 0, max = 999, disabled, mono = true, stat }) {
  const labelSpan = <span className="text-xs uppercase tracking-wider text-bone/50">{label}</span>;
  return (
    <label className="flex flex-col gap-1">
      {stat ? <StatTooltip stat={stat}>{labelSpan}</StatTooltip> : labelSpan}
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        disabled={disabled}
        onChange={(e) => onChange(Math.max(min, Math.min(max, parseInt(e.target.value, 10) || 0)))}
        className={`${inputClass} w-full text-center ${mono ? 'font-mono' : ''}`}
      />
    </label>
  );
}

export default function CharacterSheetPage() {
  const { id } = useParams();
  const { char, editable, saveState, error, patch, leveling, rest, reload, flush, canAdjustSlots, setResources, applyEquipment } = useCharacter(id);
  const [slotReason, setSlotReason] = useState('');
  const [slotNotice, setSlotNotice] = useState('');
  const [classes, setClasses] = useState([]);
  const [races, setRaces] = useState([]);
  const [classDetails, setClassDetails] = useState({});
  const [raceDetails, setRaceDetails] = useState({});
  const [compendiumSettled, setCompendiumSettled] = useState(false);
  const [campaigns, setCampaigns] = useState([]);
  const [picker, setPicker] = useState(null); // 'weapon' | 'gear' | 'spell'
  const [customItem, setCustomItem] = useState('');
  const [customProficiency, setCustomProficiency] = useState('');
  const [lastRoll, setLastRoll] = useState(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [levelUpOpen, setLevelUpOpen] = useState(false);
  const [hitDiceBusy, setHitDiceBusy] = useState(false);
  const [hitDiceResult, setHitDiceResult] = useState('');

  const joinRoom = useRoom((s) => s.joinRoom);
  // Fase D: si el DM concede un nivel mientras tienes la ficha abierta, el
  // botón «Subir de nivel» aparece solo, sin recargar.
  const grantedLevelVersion = useRoom((s) => s.grantedLevelVersion);
  const submitRoll = useDice((s) => s.submitRoll);
  const [searchParams, setSearchParams] = useSearchParams();
  const returnTarget = resolveCharacterReturn(searchParams);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  // La sección va en la URL para que recargar o compartir la ficha la conserve.
  const tab = resolveSheetTab(searchParams.get('seccion'));
  const pocket = searchParams.get('vista') === 'bolsillo';

  function togglePocket() {
    setSearchParams((current) => {
      const params = new URLSearchParams(current);
      if (pocket) params.delete('vista');
      else params.set('vista', 'bolsillo');
      return params;
    }, { replace: true });
  }

  function openTab(next) {
    setSearchParams((current) => {
      const params = new URLSearchParams(current);
      params.delete('vista');
      params.set('seccion', next);
      return params;
    }, { replace: true });
  }

  function editDetails() {
    openTab('historia');
    // El panel deja de estar oculto en el siguiente pintado.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const name = document.getElementById('ficha-nombre');
      name?.focus({ preventScroll: true });
      name?.scrollIntoView({ block: 'center' });
    }));
  }

  useEffect(() => {
    api('/campaigns').then(({ campaigns }) => setCampaigns(campaigns)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!char) return undefined;
    let cancelled = false;
    setCompendiumSettled(false);
    const campaignId = char.campaign_id;

    async function loadCategory(category) {
      const { results } = await api(srdCampaignPath(category, campaignId));
      const details = await Promise.all(
        results.map((entry) => api(srdCampaignPath(category, campaignId, entry.index)))
      );
      return {
        entries: results,
        details: Object.fromEntries(details.map((detail) => [detail.index, detail.data])),
      };
    }

    Promise.all([loadCategory('classes'), loadCategory('races')])
      .then(([classResponse, raceResponse]) => {
        if (cancelled) return;
        setClasses(classResponse.entries);
        setRaces(raceResponse.entries);
        setClassDetails(classResponse.details);
        setRaceDetails(raceResponse.details);
        setCompendiumSettled(true);
      })
      .catch(() => {
        if (cancelled) return;
        setClasses([]);
        setRaces([]);
        setClassDetails({});
        setRaceDetails({});
        setCompendiumSettled(true);
      });
    return () => {
      cancelled = true;
    };
  }, [char?.campaign_id]);

  const classDetail = char?.class_index ? classDetails[char.class_index] : null;
  const raceDetail = char?.race_index ? raceDetails[char.race_index] : null;

  // Repara fichas creadas antes de que las destrezas raciales se persistieran
  // y mantiene la lista al cambiar de raza desde la ficha completa.
  useEffect(() => {
    if (!editable || !char || !raceDetail) return;
    const previous = char.wizard_data.appliedRaceSkillProficiencies ?? [];
    const next = raceAutomaticSkills(raceDetail);
    const merged = mergeAutomaticSkills(char.skill_proficiencies, previous, next);
    if (JSON.stringify(merged) === JSON.stringify(char.skill_proficiencies) && JSON.stringify(previous) === JSON.stringify(next)) {
      return;
    }
    patch({
      skill_proficiencies: merged,
      wizard_data: { ...char.wizard_data, appliedRaceSkillProficiencies: next },
    });
  }, [editable, char?.race_index, char?.skill_proficiencies, char?.wizard_data, raceDetail]);

  // Tras finalizar el asistente llegamos con ?tutorial=1. Esperamos a que la
  // ficha y sus catálogos estén montados y a dos frames de pintura antes de
  // abrir la guía; así nunca aparece sobre «Cargando ficha…» ni mientras los
  // controles cambian de sitio. La URL se consume solo cuando ya puede abrir.
  useEffect(() => {
    const requested = searchParams.get('tutorial') === '1';
    if (!canStartSheetTutorial({
      requested,
      // useCharacter conserva momentáneamente la ficha anterior si cambia el
      // parámetro de ruta; no abras la guía hasta tener la ficha solicitada.
      characterReady: String(char?.id) === String(id),
      compendiumSettled,
    })) return undefined;

    let secondFrame = null;
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        if (!localStorage.getItem(TUTORIAL_SEEN_KEY)) setTutorialOpen(true);
        const nextParams = new URLSearchParams(searchParams);
        nextParams.delete('tutorial');
        setSearchParams(nextParams, { replace: true });
      });
    });

    return () => {
      cancelAnimationFrame(firstFrame);
      if (secondFrame !== null) cancelAnimationFrame(secondFrame);
    };
  }, [char?.id, compendiumSettled, id, searchParams, setSearchParams]);

  function closeTutorial() {
    localStorage.setItem(TUTORIAL_SEEN_KEY, '1');
    setTutorialOpen(false);
  }

  // Si el personaje está vinculado a una campaña, únete a su sala para
  // que las tiradas se compartan automáticamente en el registro de la mesa.
  useEffect(() => {
    if (char?.campaign_id) joinRoom(char.campaign_id);
  }, [char?.campaign_id, joinRoom]);

  useEffect(() => {
    if (grantedLevelVersion > 0) reload();
  }, [grantedLevelVersion, reload]);

  async function runAvatarAction(action) {
    setAvatarBusy(true);
    setAvatarError('');
    try {
      const updated = await action();
      patch({ avatar_path: updated.avatar_path });
    } catch (e) {
      setAvatarError(e.message || 'No se pudo actualizar el icono.');
    } finally {
      setAvatarBusy(false);
    }
  }

  const handleAvatarUpload = (file) => runAvatarAction(() => uploadCharacterAvatar(id, file));
  const handleAvatarGenerate = (options) => runAvatarAction(() => generateCharacterAvatar(id, options));
  const handleAvatarRemove = () => runAvatarAction(() => removeCharacterAvatar(id));

  function onRoll(roll) {
    if (!roll) return;
    submitRoll(roll);
    setLastRoll(roll);
  }

  // Llevar armadura o escudo sin competencia da desventaja en TODA prueba y
  // salvación de FUE o DES, no solo en los ataques (regla 2014). Se aplica
  // aquí y se dice en la propia etiqueta de la tirada, para que en la mesa se
  // vea de dónde sale. La furia del bárbaro, al revés: ventaja en FUE.
  function rollCheck(label, bonus, { kind = 'check', ability = null } = {}) {
    onRoll({
      ...rollAttack(bonus, {
        ...(ability ? abilityEdge(char, ability, label) : { label }),
        actorName: char.name,
      }),
      kind,
    });
  }

  if (error) {
    return (
      <div className="character-sheet min-h-full bg-night-950 p-6 text-bone">
        <p className="text-blood">{error}</p>
        <Link to={returnTarget?.to ?? '/personajes'} className="text-gold underline">
          {returnTarget?.label ?? 'Volver a personajes'}
        </Link>
      </div>
    );
  }
  if (!char) {
    return <div className="character-sheet min-h-full bg-night-950 p-6 text-bone/60">Cargando ficha…</div>;
  }

  // El servidor dice si llegan todas las competencias (su dueño y el DM). De un
  // compañero solo se enseña lo que comparte, aunque se deduzca de su raza.
  const seesProficiencies = editable || char.all_proficiencies;
  const automaticRaceSkills = seesProficiencies ? raceAutomaticSkills(raceDetail) : [];
  const effectiveSkills = mergeAutomaticSkills(
    char.skill_proficiencies,
    char.wizard_data.appliedRaceSkillProficiencies ?? [],
    automaticRaceSkills
  );
  const configuredSpellcastingAbility = classDetail?.spellcasting?.spellcasting_ability?.index ?? null;
  const rulesChar = {
    ...char,
    skill_proficiencies: effectiveSkills,
    spellcasting_ability: configuredSpellcastingAbility,
  };
  const canCastSpells = Boolean(classDetail?.spellcasting);
  const abilityBonuses = racialAbilityBonuses(
    raceDetail,
    char.wizard_data.raceAbilityChoice ?? []
  );
  const baseAbilities = char.wizard_data.baseAbilities ?? null;
  // Puntos ganados con las mejoras de característica de la subida de nivel
  // (Fase D). Se muestran como su propia fuente para que el desglose de la
  // ficha siga cuadrando con el número final.
  const abilityImprovements = char.wizard_data.abilityImprovements ?? {};
  const customFeatures = [
    ...(classDetail?.custom_features ?? []).map((feature) => ({ ...feature, source: 'Clase' })),
    ...(raceDetail?.custom_features ?? []).map((feature) => ({ ...feature, source: 'Raza' })),
  ];

  const weapons = char.inventory.filter((i) => i.weapon && (i.slot === 'mano-principal' || i.slot === 'mano-secundaria'));
  const armorPenalty = wearingUnproficientArmor(char);
  const preparedSet = new Set(char.spells.prepared ?? []);
  const ro = !editable;
  // La CA de un PJ la recalcula el servidor al guardar, pero el espejo del
  // cliente la enseña ya al equipar o desequipar, sin esperar a la respuesta
  // ni a una recarga (`char.ac` es todavía el valor anterior).
  const derivedAc = char.kind === 'boss' ? char.ac : computeArmorClass(char);

  function changeClass(classIndex) {
    const detail = classIndex ? classDetails[classIndex] : null;
    patch({
      class_index: classIndex,
      ...(detail ? { save_proficiencies: detail.saving_throws.map((savingThrow) => savingThrow.index) } : {}),
    });
  }

  function changeRace(raceIndex) {
    const detail = raceIndex ? raceDetails[raceIndex] : null;
    const previousAutomatic = char.wizard_data.appliedRaceSkillProficiencies ?? [];
    const nextAutomatic = raceAutomaticSkills(detail);
    // Lo elegido por la especie anterior se va con ella.
    const { raceSkills } = origins(char);
    const oldTools = raceGroups(raceDetail).flatMap(({ options }) => options.filter(({ skill }) => !skill).map(({ name }) => name));
    const raceAbilityChoice = raceIndex === char.race_index
      ? char.wizard_data.raceAbilityChoice ?? []
      : [];
    patch({
      race_index: raceIndex,
      speed: detail?.speed ?? 30,
      skill_proficiencies: mergeAutomaticSkills(
        char.skill_proficiencies.filter((key) => !raceSkills.includes(key)),
        previousAutomatic,
        nextAutomatic
      ),
      other_proficiencies: char.other_proficiencies.filter((name) => !oldTools.includes(name)),
      ...(baseAbilities
        ? { abilities: applyRacialBonuses(baseAbilities, detail, raceAbilityChoice) }
        : {}),
      wizard_data: {
        ...char.wizard_data,
        raceAbilityChoice,
        raceLanguageChoice: null,
        raceProficiencyChoice: {},
        appliedRaceSkillProficiencies: nextAutomatic,
      },
    });
  }

  function changeAbility(abilityKey, requestedScore) {
    const score = Math.max(1, Math.min(30, requestedScore));
    if (!baseAbilities) {
      patch({ abilities: { ...char.abilities, [abilityKey]: score } });
      return;
    }
    // El total se reparte entre base, bono racial y mejoras de nivel: al
    // editar a mano solo se mueve la base, las otras dos fuentes se respetan.
    const bonus = (abilityBonuses[abilityKey] ?? 0) + (abilityImprovements[abilityKey] ?? 0);
    const base = Math.max(1, Math.min(30, score - bonus));
    patch({
      abilities: { ...char.abilities, [abilityKey]: Math.max(1, Math.min(30, base + bonus)) },
      wizard_data: {
        ...char.wizard_data,
        baseAbilities: { ...baseAbilities, [abilityKey]: base },
      },
    });
  }

  // Gastar un dado de golpe: se tira aquí y el servidor comprueba que cabe en
  // el dado, que quedan dados y que no se pasa de los PG máximos.
  async function spendHitDie() {
    if (!rest || rest.available === 0) return;
    setHitDiceBusy(true);
    setHitDiceResult('');
    try {
      const roll = rollDie(rest.hitDie);
      const { healed } = await api(`/characters/${id}/dados-de-golpe`, {
        method: 'POST',
        body: { rolls: [roll] },
      });
      setHitDiceResult(`d${rest.hitDie}: ${roll} → +${healed} PG`);
      await reload();
    } catch (e) {
      setHitDiceResult(e.message || 'No se pudo gastar el dado.');
    } finally {
      setHitDiceBusy(false);
    }
  }

  function addItem(entry) {
    patch({ inventory: [...char.inventory, inventoryItemFromEntry(entry, 1)] });
    setPicker(null);
  }

  function addCustomItem() {
    if (!customItem.trim()) return;
    patch({
      inventory: [
        ...char.inventory,
        { id: crypto.randomUUID(), srdIndex: null, name: customItem.trim(), qty: 1, slot: null, weapon: null, armor: null },
      ],
    });
    setCustomItem('');
  }

  function updateItem(itemId, fields) {
    patch({ inventory: char.inventory.map((i) => (i.id === itemId ? { ...i, ...fields } : i)) });
  }

  function addCustomProficiency() {
    if (!customProficiency.trim()) return;
    patch({ other_proficiencies: [...char.other_proficiencies, customProficiency.trim()] });
    setCustomProficiency('');
  }

  function removeProficiency(name) {
    patch({ other_proficiencies: char.other_proficiencies.filter((p) => p !== name) });
  }

  function addSpell(entry) {
    const known = char.spells.known ?? [];
    if (!known.some((s) => s.index === entry.index)) {
      patch({ spells: { ...char.spells, known: [...known, knownSpell(entry)] } });
    }
    setPicker(null);
  }

  // Solo los conjuros que la clase alcanza con sus espacios. Las clases propias
  // y las que lanzan sin espacios no tienen ese tope.
  const spellFilters = {
    ...(char.class_index && !char.class_index.startsWith('custom:') && { class: char.class_index }),
    ...(char.kind !== 'boss' && char.spell_slots && {
      maxLevel: Math.max(0, ...char.spell_slots.map((slot) => slot.level)),
    }),
  };

  function togglePrepared(index) {
    const prepared = preparedSet.has(index)
      ? (char.spells.prepared ?? []).filter((s) => s !== index)
      : [...(char.spells.prepared ?? []), index];
    patch({ spells: { ...char.spells, prepared } });
  }

  function removeSpell(index) {
    patch({
      spells: {
        ...char.spells,
        known: (char.spells.known ?? []).filter((s) => s.index !== index),
        prepared: (char.spells.prepared ?? []).filter((s) => s !== index),
      },
    });
  }

  async function adjustSlots(level, used) {
    setSlotNotice('');
    try {
      setResources((await api(`/characters/${id}/espacios`, { method: 'PUT', body: { level, used, reason: slotReason } })).resources);
    } catch (e) {
      setSlotNotice(e.message || 'No se pudieron ajustar los espacios.');
    }
  }

  const saveLabels = { saved: 'Guardado ✓', pending: 'Cambios sin guardar…', saving: 'Guardando…', error: 'Error al guardar' };

  const canLevelUp = editable && Boolean(leveling?.canLevelUp && leveling.preview);
  const heroTitle = [
    classes.find((entry) => entry.index === char.class_index)?.name ?? CLASS_NAMES[char.class_index],
    races.find((entry) => entry.index === char.race_index)?.name,
  ].filter(Boolean).join(' · ') || 'Aventurero';

  return (
    <div className="character-sheet min-h-full bg-night-950">
    <div className="sheet-backdrop" aria-hidden="true"><NightScene /></div>
    <div className="sheet-frame text-bone">
      <header className="sheet-top">
        <Link to={returnTarget?.to ?? '/personajes'}>
          ← {returnTarget?.label ?? 'Personajes'}
        </Link>
        <div className="flex items-center gap-3">
          <button type="button" onClick={togglePocket}>{pocket ? 'Ficha completa' : 'Ficha de bolsillo'}</button>
          {!pocket && <button type="button" onClick={() => setTutorialOpen(true)}>Ayuda</button>}
          <span role="status" className={`text-sm ${saveState === 'error' ? 'text-blood' : 'text-bone/65'}`}>
            {editable ? saveLabels[saveState] : 'Solo lectura'}
          </span>
        </div>
      </header>

      {char.status === 'draft' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-ochre/40 bg-ochre/10 p-3 text-sm">
          <span className="text-bone/80">
            Este personaje es un <strong className="text-ochre">borrador</strong>: aún no ha terminado la creación
            guiada.
          </span>
          {editable && (
            <Link to={`/personajes/${id}/asistente${returnTarget?.search ?? ''}`} className="rounded-sm border border-ochre/50 px-3 py-1 text-xs text-ochre hover:bg-ochre/10">
              Continuar asistente
            </Link>
          )}
        </div>
      )}

      <JustFinishedIntro char={char} editable={editable} classDetail={classDetail} loading={!compendiumSettled} flush={flush} />

      {pocket && (
        <PocketSheet
          char={char} rulesChar={rulesChar} armorClass={derivedAc} editable={editable} armorPenalty={armorPenalty}
          lastRoll={lastRoll} patch={patch} flush={flush} reload={reload} setResources={setResources}
          onRoll={onRoll} onCheck={rollCheck} onOpenGear={() => openTab('equipo')}
        />
      )}
      <div className="sheet-layout" hidden={pocket}>
        <HeroPanel
          char={char}
          title={heroTitle}
          armorClass={derivedAc}
          campaign={campaigns.find((entry) => entry.id === char.campaign_id)}
          readOnly={ro}
          patch={patch}
          canLevelUp={canLevelUp}
          onLevelUp={() => setLevelUpOpen(true)}
          onEdit={editDetails}
        />

        <div className="sheet-main">
          <AbilityRow
            char={char}
            readOnly={ro}
            base={baseAbilities}
            racial={abilityBonuses}
            improvements={abilityImprovements}
            onRoll={(name, modifier, ability) => rollCheck(`Prueba de ${name}`, modifier, { ability })}
            onChange={changeAbility}
          />

          <SheetTabs active={tab} onChange={openTab} />

          {armorPenalty && (
            <p className="sheet-warning">
              Llevas armadura o escudo sin competencia: desventaja en pruebas, salvaciones y ataques de
              Fuerza o Destreza, y no puedes lanzar conjuros mientras la lleves.
            </p>
          )}
          {lastRoll && !pocket && (
            <div className="sheet-roll"><RollCard roll={lastRoll} /></div>
          )}

          <SheetPanel id="combate" active={tab}>
            <Card title="Ataques">
              {weapons.length === 0 ? (
                <p className="sheet-empty">
                  No empuñas ningún arma.{' '}
                  <button type="button" className="sheet-link" onClick={() => openTab('equipo')}>Abrir el equipo</button>
                </p>
              ) : (
                <div className="sheet-weapons">
                  {weapons.map((item) => {
                    const finish = itemFinish(item);
                    return (
                      <div key={item.id} className="sheet-weapon">
                        <span className={`sheet-icon${finish ? ` is-${finish}` : ''}`}><HudIcon name={itemIcon(item)} /></span>
                        <WeaponRow item={item} char={char} onRoll={onRoll} disabled={false} />
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
            <Card title="Salvaciones">
              <ul className="sheet-checks">
                {ABILITIES.map((a) => {
                  const bonus = saveBonus(char, a.key);
                  return (
                    <li key={a.key} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={char.save_proficiencies.includes(a.key)}
                        disabled={ro}
                        onChange={(e) =>
                          patch({
                            save_proficiencies: e.target.checked
                              ? [...char.save_proficiencies, a.key]
                              : char.save_proficiencies.filter((k) => k !== a.key),
                          })
                        }
                        className="sheet-gem"
                        aria-label={`Competencia en salvación de ${a.name}`}
                      />
                      <button
                        onClick={() => rollCheck(`Salvación de ${a.name}`, bonus, { ability: a.key })}
                        className="flex flex-1 items-baseline justify-between rounded-sm px-1 py-0.5 text-left hover:bg-gold/10"
                      >
                        <StatTooltip {...saveStat(a.name)} focusable={false} className="text-sm">
                          {a.name}
                        </StatTooltip>
                        <span className="font-mono text-sm text-bone/80">{formatModifier(bonus)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Card>

            {(char.class_resources?.length > 0 || char.inspiration_die) && (
              <Card title="Recursos"><ClassResources char={char} editable={editable} beforeUse={flush} onUsed={reload} /></Card>
            )}

            {/* Dados de golpe (Fase F): la mitad del descanso corto que decide
                cada jugador. El servidor comprueba cuántos quedan y cuánto curan. */}
            {rest && (
              <Card title="Descanso corto">
                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <StatTooltip stat="dados-de-golpe" className="text-xs uppercase tracking-wider text-bone/50">
                      Dados de golpe
                    </StatTooltip>
                    <p className="font-mono text-bone">
                      {rest.available}/{rest.total} <span className="text-bone/50">d{rest.hitDie}</span>
                    </p>
                  </div>
                  {!ro && (
                    <button
                      onClick={spendHitDie}
                      disabled={rest.available === 0 || char.hp_current >= char.hp_max || hitDiceBusy}
                      title={
                        rest.available === 0
                          ? 'No te quedan dados de golpe: recupéralos con un descanso largo'
                          : char.hp_current >= char.hp_max
                            ? 'Ya estás a tope de PG'
                            : 'Gasta un dado de golpe para curarte (descanso corto)'
                      }
                      className="rounded-sm border border-moss px-3 py-1.5 text-sm text-bone/90 hover:bg-moss/20 disabled:opacity-40"
                    >
                      {hitDiceBusy ? 'Curando…' : `Gastar 1d${rest.hitDie}`}
                    </button>
                  )}
                  {hitDiceResult && <span className="text-xs text-moss">{hitDiceResult}</span>}
                </div>
              </Card>
            )}
          </SheetPanel>

          <SheetPanel id="habilidades" active={tab}>
            {!seesProficiencies && <Card title="Hoja de grupo"><SharedPresentation presentation={char.presentation} only="traits" /></Card>}
            {seesProficiencies && <Card title="Habilidades">
              <ul className="sheet-checks">
                {SKILLS.map((sk) => {
                  const bonus = skillBonus(rulesChar, sk);
                  const automatic = automaticRaceSkills.includes(sk.index);
                  return (
                    <li key={sk.index} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={rulesChar.skill_proficiencies.includes(sk.index)}
                        disabled={ro || automatic}
                        onChange={(e) =>
                          patch({
                            skill_proficiencies: e.target.checked
                              ? [...char.skill_proficiencies, sk.index]
                              : char.skill_proficiencies.filter((k) => k !== sk.index),
                          })
                        }
                        className="sheet-gem"
                        aria-label={`Competencia en ${sk.name}`}
                        title={automatic ? 'Competencia concedida por la raza' : undefined}
                      />
                      <button
                        onClick={() => rollCheck(sk.name, bonus, { ability: sk.ability })}
                        className="flex flex-1 items-baseline justify-between rounded-sm px-1 py-0.5 text-left hover:bg-gold/10"
                      >
                        <StatTooltip
                          {...skillStat(sk.name, ABILITIES.find((a) => a.key === sk.ability).name)}
                          focusable={false}
                          className="text-sm"
                        >
                          {sk.name} <span className="text-xs text-bone/40">({ABILITIES.find((a) => a.key === sk.ability).short})</span>
                          {automatic && <span className="ml-1 text-[10px] text-moss">Raza</span>}
                        </StatTooltip>
                        <span className="font-mono text-sm text-bone/80">{formatModifier(bonus)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Card>}
            {seesProficiencies && (char.other_proficiencies.length > 0 || !ro) && (
              <Card title="Otras competencias">
                {char.other_proficiencies.length === 0 && (
                  <p className="text-sm text-bone/50">Aquí van las herramientas elegidas y lo que añadas a mano.</p>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {char.other_proficiencies.map((p) => (
                    <span key={p} className="flex items-center gap-1 rounded-sm border border-bone/15 px-2 py-1 text-xs text-bone/70">
                      {p}
                      {!ro && (
                        <button onClick={() => removeProficiency(p)} aria-label={`Quitar ${p}`} className="text-bone/40 hover:text-blood">
                          ✕
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                {!ro && (
                  <div className="mt-3 flex gap-2">
                    <input
                      value={customProficiency}
                      onChange={(e) => setCustomProficiency(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && addCustomProficiency()}
                      placeholder="Ej. Herramientas de ladrón"
                      className={`${inputClass} flex-1 text-sm`}
                    />
                    <button onClick={addCustomProficiency} className="rounded-sm border border-bone/30 px-3 text-sm hover:bg-bone/10">
                      Añadir
                    </button>
                  </div>
                )}
              </Card>
            )}

            {editable && char.kind !== 'boss' && (
              <Card title="De dónde salen">
                <OriginBreakdown char={char} raceDetail={raceDetail} classDetail={classDetail} />
              </Card>
            )}

            {(automaticRaceSkills.length > 0 ||
              (raceDetail?.damage_resistances ?? []).length > 0 ||
              (raceDetail?.senses ?? []).length > 0 ||
              raceDetail?.speed != null) && (
              <Card title="Efectos de raza">
                <div className="flex flex-wrap gap-1.5">
                  {raceDetail?.speed != null && (
                    <span className="rounded-sm border border-gold/25 bg-gold/5 px-2 py-1 text-xs text-bone/75">
                      Velocidad {raceDetail.speed} pies
                    </span>
                  )}
                  {automaticRaceSkills.map((skillIndex) => (
                    <span key={`skill-${skillIndex}`} className="rounded-sm border border-moss/40 bg-moss/10 px-2 py-1 text-xs text-bone/75">
                      Competencia: {SKILLS.find((skill) => skill.index === skillIndex)?.name ?? skillIndex}
                    </span>
                  ))}
                  {(raceDetail?.damage_resistances ?? []).map((damageType) => (
                    <span key={`resistance-${damageType}`} className="rounded-sm border border-ember/30 bg-ember/5 px-2 py-1 text-xs text-bone/75">
                      Resistencia: {DAMAGE_TYPE_NAMES[damageType] ?? damageType}
                    </span>
                  ))}
                  {(raceDetail?.senses ?? []).map((sense) => (
                    <span key={`sense-${sense}`} className="rounded-sm border border-bone/20 px-2 py-1 text-xs text-bone/70">
                      Sentido: {sense}
                    </span>
                  ))}
                </div>
                <p className="mt-2 text-xs text-bone/45">
                  Estos efectos proceden de la raza seleccionada; las resistencias también se aplican al resolver daño en la mesa.
                </p>
              </Card>
            )}
            {editable && char.kind === 'pj' && (
              <Card title="Hoja de grupo">
                <GroupSheetSettings characterId={id} flush={flush}
                  version={JSON.stringify([char.campaign_id, char.race_index, char.skill_proficiencies, char.other_proficiencies])} />
                {char.campaign_id && <><h3 className="sheet-subtitle">Tus compañeros</h3><GroupSheet campaignId={char.campaign_id} exceptId={id} /></>}
              </Card>
            )}
          </SheetPanel>

          <SheetPanel id="equipo" active={tab}>
            <Card
              title="Equipo en uso"
              action={
                !ro && (
                  <div className="flex gap-1.5">
                    <button onClick={() => setPicker('weapon')} className="rounded-sm border border-gold/40 px-2 py-1 text-xs text-gold hover:bg-gold/10">
                      + Arma
                    </button>
                    <button onClick={() => setPicker('gear')} className="rounded-sm border border-bone/30 px-2 py-1 text-xs hover:bg-bone/10">
                      + Objeto SRD
                    </button>
                  </div>
                )
              }
            >
              <EquipmentPanel
                char={char}
                readOnly={ro}
                privateBackpack={!seesProficiencies}
                beforeEquip={flush}
                onEquipped={applyEquipment}
                onUpdate={updateItem}
                onRemove={(itemId) => patch({ inventory: char.inventory.filter((item) => item.id !== itemId) })}
              />
              {!ro && (
                <div className="mt-3 flex gap-2">
                  <input
                    value={customItem}
                    onChange={(e) => setCustomItem(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addCustomItem()}
                    placeholder="Objeto propio (ej. Mapa del contrabandista)"
                    className={`${inputClass} flex-1 text-sm`}
                  />
                  <button onClick={addCustomItem} className="rounded-sm border border-bone/30 px-3 text-sm hover:bg-bone/10">
                    Añadir
                  </button>
                </div>
              )}
            </Card>
          </SheetPanel>

          <SheetPanel id="conjuros" active={tab}>
            <Card
              title="Hechizos"
              action={
                !ro && (
                  <button onClick={() => setPicker('spell')} className="rounded-sm border border-gold/40 px-2 py-1 text-xs text-gold hover:bg-gold/10">
                    + Hechizo
                  </button>
                )
              }
            >
              {canCastSpells && (
                <p className="mb-2 text-xs text-bone/50">
                  <StatTooltip stat="ataque-conjuro">Ataque de conjuro</StatTooltip> {formatModifier(spellAttackBonus(rulesChar))} ·{' '}
                  <StatTooltip stat="cd-conjuro">CD de salvación</StatTooltip> {spellSaveDC(rulesChar)} ·{' '}
                  {ABILITIES.find((ability) => ability.key === spellcastingAbility(rulesChar))?.name}
                </p>
              )}
              {char.kind !== 'boss' && (char.spell_slots?.length || canCastSpells) && (
                <div className="mb-3">
                  <h3 className="mb-1 text-xs uppercase tracking-wider text-bone/50">Espacios de conjuro</h3>
                  {char.spell_slots?.length ? <SpellSlots slots={char.spell_slots} onAdjust={canAdjustSlots ? adjustSlots : null} />
                    : <p className="text-xs text-bone/60">{char.spell_slots ? 'Tu clase aún no tiene espacios a este nivel.' : 'Esta clase lanza sin límite de espacios.'}</p>}
                  {canAdjustSlots && char.spell_slots?.length > 0 && (
                    <label className="mt-2 flex flex-wrap items-center gap-2 text-xs text-bone/60">
                      Motivo del ajuste
                      <input value={slotReason} maxLength={120} onChange={(event) => setSlotReason(event.target.value)}
                        placeholder="Se verá en el chat" className={`${inputClass} min-w-48 flex-1 text-sm`} />
                    </label>
                  )}
                  {slotNotice && <p role="alert" className="mt-1 text-xs text-red-200">{slotNotice}</p>}
                </div>
              )}
              {(char.spells.known ?? []).length === 0 ? (
                <p className="text-sm text-bone/50">Sin hechizos conocidos.</p>
              ) : (
                <SpellBookFilters characterId={id} spells={char.spells.known} prepared={char.spells.prepared ?? []} editable={editable}>
                {(spells, facts) => <ul className="space-y-1.5">
                  {[...spells]
                    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name))
                    .map((spell) => (
                      <li key={spell.index} className={`sheet-spell${Number(spell.level) === 0 || preparedSet.has(spell.index) ? ' is-ready' : ''}`}>
                        <div className="flex flex-wrap items-center gap-2">
                          {Number(spell.level) > 0 && (
                            <label className="flex min-h-8 items-center gap-1.5 text-xs text-bone/65">
                              <input
                                type="checkbox"
                                checked={preparedSet.has(spell.index)}
                                disabled={ro}
                                onChange={() => togglePrepared(spell.index)}
                                aria-label={`Preparado: ${spell.name}`}
                                className="sheet-gem"
                              />
                              Preparado
                            </label>
                          )}
                          <span className="sheet-icon"><HudIcon name="conjuros" /></span>
                          <span className="min-w-36 flex-1 text-sm">
                            {spell.name}
                            <span className="ml-2 text-xs text-bone/40">
                              {spell.level === 0 ? 'truco' : `nv. ${spell.level}`}
                              {spell.school && ` · ${SCHOOL_NAMES[spell.school] ?? spell.school}`}
                            </span>
                            {facts(spell) && <span className="block text-xs text-bone/60">{facts(spell)}</span>}
                          </span>
                          {(editable || Number(spell.level) === 0) && (
                            <SpellCast char={rulesChar} spell={spell} onRoll={onRoll} beforeCast={flush} onCast={setResources}
                              blocked={armorPenalty ? 'Llevas armadura sin competencia.'
                                : Number(spell.level) > 0 && !preparedSet.has(spell.index) ? 'Márcalo como preparado para lanzarlo.' : null} />
                          )}
                          {spell.dc && !spell.hasDamage && (
                            <span className="font-mono text-xs text-bone/50">
                              CD {spellSaveDC(rulesChar)} {ABILITIES.find((a) => a.key === spell.dc)?.short ?? ''}
                            </span>
                          )}
                          {!ro && (
                            <button onClick={() => removeSpell(spell.index)} aria-label={`Olvidar ${spell.name}`} className="px-1 text-bone/40 hover:text-blood">
                              ✕
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                </ul>}
                </SpellBookFilters>
              )}
            </Card>
          </SheetPanel>

          <SheetPanel id="historia" active={tab}>
            {char.kind !== 'boss' && fightingStyleSlots(char, classDetail).length > 0 && (
              <Card title="Estilo de combate">
                <FightingStylePanel char={char} classDetail={classDetail} readOnly={ro} patch={patch} />
              </Card>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Card title="Rasgos y aptitudes">
                {customFeatures.length > 0 && (
                  <div className="mb-3 space-y-2">
                    {customFeatures.map((feature, index) => (
                      <div key={`${feature.source}-${feature.name}-${index}`} className="rounded-sm border border-gold/15 bg-gold/5 p-2">
                        <p className="text-xs font-semibold text-gold/85">
                          {feature.name || 'Rasgo sin nombre'} <span className="font-normal text-bone/40">· {feature.source}</span>
                        </p>
                        {feature.text && <p className="mt-0.5 whitespace-pre-wrap text-xs text-bone/65">{feature.text}</p>}
                      </div>
                    ))}
                    <p className="text-[11px] text-bone/40">Son rasgos narrativos: la mesa decide cuándo y cómo se aplican.</p>
                  </div>
                )}
                <textarea
                  value={char.features}
                  disabled={ro}
                  onChange={(e) => patch({ features: e.target.value })}
                  rows={6}
                  placeholder={ro ? 'Sin rasgos escritos.' : 'Furia, Don de la suerte… Tu grupo puede leerlos.'}
                  className={`${inputClass} w-full text-sm`}
                />
              </Card>
              {/* El servidor solo manda las notas a su dueño */}
              {editable && <Card title="Notas">
                <textarea
                  value={char.notes}
                  disabled={ro}
                  onChange={(e) => patch({ notes: e.target.value })}
                  rows={6}
                  placeholder="Secretos, aliados, planes… Solo tú puedes leerlas."
                  className={`${inputClass} w-full text-sm`}
                />
              </Card>}
            </div>

            {char.kind === 'pj' && (
              <Card title="Interpretación">
                {ro ? <SharedPresentation presentation={char.presentation} only="answers" />
                  : <InterpretationQuestions characterId={id} version={char.campaign_id} flush={flush} />}
                {editable && char.status === 'complete' && <HeroIntroEntry char={char} classDetail={classDetail} loading={!compendiumSettled} flush={flush} />}
              </Card>
            )}

            {/* Secciones propias del jugador (Fase 21) */}
            <CustomSections
              sections={char.custom_sections}
              ro={ro}
              onChange={(next) => patch({ custom_sections: next })}
            />

            <Card title="Datos del personaje">
              <div className="mb-4">
                <CharacterAvatarPanel
                  avatarUrl={char.avatar_path}
                  editable={editable}
                  busy={avatarBusy}
                  error={avatarError}
                  onUpload={handleAvatarUpload}
                  onGenerate={handleAvatarGenerate}
                  onRemove={handleAvatarRemove}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 min-[430px]:grid-cols-2 sm:grid-cols-4">
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="text-xs uppercase tracking-wider text-bone/50">Nombre</span>
                  <input
                    id="ficha-nombre"
                    value={char.name}
                    disabled={ro}
                    onChange={(e) => patch({ name: e.target.value })}
                    className={`${inputClass} font-display text-lg`}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs uppercase tracking-wider text-bone/50">Clase</span>
                  <SrdCustomSelect
                    value={char.class_index}
                    options={classes}
                    disabled={ro}
                    onChange={changeClass}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs uppercase tracking-wider text-bone/50">Raza</span>
                  <SrdCustomSelect
                    value={char.race_index}
                    options={races}
                    disabled={ro}
                    onChange={changeRace}
                  />
                </label>
                {/* Fase D: el nivel de un PJ lo concede el DM por milestone; solo
                    las fichas del DM (jefe, enemigo, PNJ) lo llevan a mano. */}
                {char.kind === 'boss' ? (
                  <NumberField label="Nivel" value={char.level} min={1} max={20} disabled={ro} onChange={(v) => patch({ level: v })} />
                ) : (
                  <div className="flex flex-col gap-1">
                    <span className="text-xs uppercase tracking-wider text-bone/50">Nivel</span>
                    <span className="rounded-sm border border-bone/10 bg-night-950 px-2 py-1.5 text-center font-mono text-bone">
                      {char.level}
                    </span>
                    {!ro && !leveling?.canLevelUp && (
                      <span className="text-[0.65rem] text-bone/40">
                        {char.campaign_id
                          ? `Tu DM ha concedido hasta el ${leveling?.grantedLevel ?? char.level}.`
                          : 'Sin campaña no hay quien conceda niveles.'}
                      </span>
                    )}
                    {editable && char.status === 'complete' && <LevelJourney characterId={id} character={char} history={leveling?.history} />}
                  </div>
                )}
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="text-xs uppercase tracking-wider text-bone/50">Campaña</span>
                  <select
                    value={char.campaign_id ?? ''}
                    disabled={ro}
                    onChange={(e) => patch({ campaign_id: e.target.value ? Number(e.target.value) : null })}
                    className={inputClass}
                  >
                    <option value="">Sin campaña</option>
                    {campaigns.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </label>
                <NumberField stat="hp" label="PG máximos" value={char.hp_max} disabled={ro} onChange={(v) => patch({ hp_max: v })} />
                {char.kind === 'boss' ? (
                  <NumberField stat="ca" label="CA" value={char.ac} max={40} disabled={ro} onChange={(v) => patch({ ac: v })} />
                ) : (
                  <div className="flex flex-col gap-1">
                    <StatTooltip stat="ca" className="text-xs uppercase tracking-wider text-bone/50">CA</StatTooltip>
                    <span className="rounded-sm border border-bone/10 bg-night-950 px-2 py-1.5 text-center font-mono text-bone">
                      {derivedAc}
                    </span>
                    {char.ac_override == null && defenseStyleBonus(char) > 0 && <span className="text-[0.65rem] text-bone/60">Incluye +1 de Defensa.</span>}
                    {!ro && (
                      <label className="flex items-center gap-1 text-[0.65rem] text-bone/50">
                        <input
                          type="checkbox"
                          checked={char.ac_override != null}
                          onChange={(e) => patch({ ac_override: e.target.checked ? derivedAc : null })}
                          className="accent-gold"
                        />
                        Forzar manualmente
                      </label>
                    )}
                    {!ro && char.ac_override != null && (
                      <input
                        type="number"
                        value={char.ac_override}
                        min={0}
                        max={40}
                        onChange={(e) => patch({ ac_override: Math.max(0, Math.min(40, parseInt(e.target.value, 10) || 0)) })}
                        className="w-full rounded-sm border border-gold/30 bg-night-950 px-2 py-1 text-center font-mono text-xs text-gold"
                      />
                    )}
                  </div>
                )}
                <NumberField stat="velocidad" label="Velocidad" value={char.speed} max={300} disabled={ro} onChange={(v) => patch({ speed: v })} />
                <NumberField
                  stat="darkvision"
                  label="Visión en la oscuridad (casillas)"
                  value={char.darkvision}
                  max={30}
                  disabled={ro}
                  onChange={(v) => patch({ darkvision: v })}
                />
              </div>
            </Card>
          </SheetPanel>
        </div>
      </div>

      {/* Selectores de compendio */}
      {picker === 'weapon' && (
        <SrdPicker
          title="Añadir arma"
          category="equipment"
          filters={{ cat: 'weapon' }}
          onPick={addItem}
          onClose={() => setPicker(null)}
          renderMeta={(e) => e.meta?.damage?.dice ?? ''}
        />
      )}
      {picker === 'gear' && (
        <SrdPicker
          title="Añadir objeto"
          category="equipment"
          onPick={addItem}
          onClose={() => setPicker(null)}
          renderMeta={(e) => e.meta?.damage?.dice ?? ''}
        />
      )}
      {picker === 'spell' && (
        <SrdPicker
          title="Añadir hechizo"
          category="spells"
          filters={spellFilters}
          onPick={addSpell}
          onClose={() => setPicker(null)}
          renderMeta={(e) => (e.meta?.level === 0 ? 'truco' : `nv. ${e.meta?.level}`)}
        />
      )}

      {levelUpOpen && (
        <LevelUpDialog
          characterId={id}
          character={char}
          onClose={() => { setLevelUpOpen(false); reload(); }}
          onDone={() => {
            setLevelUpOpen(false);
            // La subida la aplica el servidor entera (PG, características,
            // espacios): la ficha se vuelve a leer en vez de adivinarla.
            reload();
          }}
        />
      )}

      <SheetTutorial open={tutorialOpen} onClose={closeTutorial} />
    </div>
    </div>
  );
}
