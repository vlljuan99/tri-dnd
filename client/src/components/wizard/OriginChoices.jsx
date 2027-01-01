// Competencias que elige el jugador por su especie y por su trasfondo (#59).
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { SKILLS } from '../../lib/dnd.js';
import { CUSTOM_BACKGROUND, composeOrigins, isTool, origins, raceGroups, skillName, takenExtras } from '../../lib/origins.js';
import { srdCampaignPath } from '../../lib/srdCampaign.js';
import { useCompendiumNames } from './CreatorSelection.jsx';
import { inputClass } from './styles.js';

const titleClass = 'text-xs uppercase tracking-wider text-bone/50';
const optionClass = (checked, disabled) => `flex items-center gap-2 rounded-md border px-2.5 py-2 text-sm transition-colors motion-reduce:transition-none ${
  checked ? 'border-gold/60 bg-gold/10 text-gold' : 'border-bone/10 text-bone/85'} ${disabled ? 'opacity-40' : 'cursor-pointer hover:border-gold/50'}`;

/** De qué fuente viene ya una habilidad, para explicar por qué no se ofrece. */
export function skillSource(char, key) {
  const now = origins(char);
  if (now.raceFixed.includes(key) || now.raceSkills.includes(key)) return 'especie';
  if (now.backgroundSkills.includes(key)) return 'trasfondo';
  return now.classSkills.includes(key) ? 'clase' : null;
}

export function RaceProficiencies({ char, patch, raceDetail, names, error }) {
  const groups = raceGroups(raceDetail);
  if (!groups.length) return null;
  const picks = char.wizard_data.raceProficiencyChoice ?? {};
  const { classTools } = origins(char);

  function toggle(group, index) {
    const current = picks[group.key] ?? [];
    const next = current.includes(index) ? current.filter((each) => each !== index) : [...current, index];
    if (next.length > group.choose) return;
    patch(composeOrigins(char, { wizard: { raceProficiencyChoice: { ...picks, [group.key]: next } } }));
  }

  return groups.map((group) => {
    const chosen = picks[group.key] ?? [];
    const left = group.choose - chosen.length;
    return (
      <div key={group.key}>
        <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <p className={titleClass}>A elegir por tu especie</p>
          <p className={`text-xs ${left > 0 ? 'text-gold' : 'text-emerald-300'}`} aria-live="polite">{left > 0 ? `Elige ${group.choose}: te quedan ${left}.` : `Selección completa (${group.choose}).`}</p>
        </div>
        <div className="grid gap-1.5 sm:grid-cols-2" role="group" aria-label="Competencias de tu especie">
          {group.options.map((option) => {
            const checked = chosen.includes(option.index);
            const source = checked ? null : option.skill ? skillSource(char, option.skill) : classTools.includes(option.index) ? 'clase' : null;
            const disabled = !checked && (left <= 0 || Boolean(source));
            return (
              <label key={option.index} className={optionClass(checked, disabled)}>
                <input type="checkbox" checked={checked} disabled={disabled} onChange={() => toggle(group, option.index)} className="accent-gold" />
                <span className="min-w-0 flex-1">{option.skill ? skillName(option.skill) : names[option.index]?.name ?? option.name}
                  {source && <span className="text-bone/60"> · ya la da tu {source}</span>}</span>
              </label>
            );
          })}
        </div>
        {error && left > 0 && <p role="alert" className="mt-2 text-xs text-red-300">{error}</p>}
      </div>
    );
  });
}

function SkillSelect({ char, position, value, label, hint, onChange }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm text-bone/80">{label}
      <select value={value ?? ''} aria-invalid={!value || undefined} onChange={(event) => onChange(position, event.target.value || null)} className={`${inputClass} text-sm`}>
        <option value="">— Elige una habilidad —</option>
        {SKILLS.filter(({ index }) => index === value || !skillSource(char, index)).map(({ index, name }) => <option key={index} value={index}>{name}</option>)}
      </select>
      {hint && <span className="text-xs text-bone/60">{hint}</span>}
    </label>
  );
}

export function BackgroundChoice({ char, patch, raceDetail, classDetail, names, error }) {
  const catalog = useCompendiumNames('backgrounds', char.campaign_id);
  const languages = useCompendiumNames('languages', char.campaign_id);
  const [details, setDetails] = useState({});
  useEffect(() => {
    let cancelled = false;
    Promise.all(Object.keys(catalog).map((index) => api(srdCampaignPath('backgrounds', char.campaign_id, index))))
      .then((entries) => { if (!cancelled) setDetails(Object.fromEntries(entries.map((entry) => [entry.index, entry.data]))); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [catalog, char.campaign_id]);

  const { background } = origins(char);
  const custom = background?.index === CUSTOM_BACKGROUND;
  const set = (next) => patch(composeOrigins(char, { wizard: { background: next } }));

  function choose(index) {
    if (!index) return set(null);
    if (index === CUSTOM_BACKGROUND) return set({ index, fixed: [], skills: [null, null], extras: [null, null] });
    const data = details[index];
    if (!data) return undefined;
    const fixed = (data.starting_proficiencies ?? []).map((entry) => entry.index).filter((key) => key.startsWith('skill-')).map((key) => key.slice('skill-'.length));
    return set({ index, fixed, skills: fixed, extras: Array(data.language_options?.choose ?? 0).fill(null) });
  }
  const setAt = (field) => (position, value) => set({ ...background, [field]: background[field].map((each, i) => (i === position ? value : each)) });

  const taken = takenExtras(char, { raceDetail, classDetail });
  const free = (entries, value) => entries.filter(({ index }) => index === value || (!taken.has(index) && !background.extras.includes(index)));
  const options = [
    { index: '', name: 'Aún no', help: 'Puedes terminar sin él y contarlo solo en tu historia.' },
    ...Object.values(catalog).filter(({ index }) => details[index]).map((entry) => ({ ...entry, help: `${details[entry.index].starting_proficiencies.map(({ index }) => skillName(index.replace(/^skill-/, ''))).join(', ')} y ${details[entry.index].language_options?.choose ?? 0} idiomas.` })),
    { index: CUSTOM_BACKGROUND, name: 'Propio', translated: true, help: 'Dos habilidades y dos idiomas o herramientas a tu gusto.' },
  ];

  return (
    <div className="space-y-3">
      <fieldset className="min-w-0">
        <legend className={`mb-1.5 ${titleClass}`}>Trasfondo</legend>
        <div className="grid gap-1.5 sm:grid-cols-3">
          {options.map((option) => {
            const checked = (background?.index ?? '') === option.index;
            return (
              <label key={option.index} className={`${optionClass(checked, false)} items-start`}>
                <input type="radio" name="trasfondo" checked={checked} onChange={() => choose(option.index)} className="mt-1 accent-gold" />
                <span className="min-w-0">{option.name}{option.translated === false && <span className="ml-2 rounded border border-bone/25 px-1 text-[9px] text-bone/60">EN</span>}
                  <span className="block text-xs text-bone/60">{option.help}</span></span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {background && (
        <div className="grid gap-3 sm:grid-cols-2" role="group" aria-label="Competencias de tu trasfondo">
          {background.skills.map((value, position) => {
            const own = background.fixed?.[position];
            if (own && value === own) {
              return <p key={own} className="self-start rounded-sm border border-moss bg-moss/10 px-2 py-1.5 text-sm text-bone/80">{skillName(own)} <span className="text-bone/60">· incluida</span></p>;
            }
            return <SkillSelect key={own ?? position} char={char} position={position} value={value} onChange={setAt('skills')}
              label={own ? `En lugar de ${skillName(own)}` : `Habilidad ${position + 1}`}
              hint={own && `${skillName(own)} ya la tienes por otra vía: la regla te deja elegir cualquier otra.`} />;
          })}
          {background.extras.map((value, position) => (
            <label key={`extra-${position}`} className="flex min-w-0 flex-col gap-1 text-sm text-bone/80">{custom ? `Idioma o herramienta ${position + 1}` : `Idioma ${position + 1}`}
              <select value={value ?? ''} aria-invalid={!value || undefined} onChange={(event) => setAt('extras')(position, event.target.value || null)} className={`${inputClass} text-sm`}>
                <option value="">— Elige —</option>
                <optgroup label="Idiomas">
                  {free(Object.values(languages), value).map(({ index, name, translated }) => <option key={index} value={index}>{name}{translated ? '' : ' · EN'}</option>)}
                </optgroup>
                {custom && <optgroup label="Herramientas">
                  {free(Object.values(names).filter(isTool), value).map(({ index, name }) => <option key={index} value={index}>{name}</option>)}
                </optgroup>}
              </select>
            </label>
          ))}
        </div>
      )}
      {background && !custom && <p className="text-xs text-bone/60">Su equipo no se añade solo: apúntalo en la ficha.</p>}
      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
    </div>
  );
}
