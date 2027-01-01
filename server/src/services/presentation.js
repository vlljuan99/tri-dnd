// Presentación de un personaje (issues #61 y #82): qué enseña cada jugador a los
// compañeros de su campaña. Todo nace privado. El DM ve además las competencias en
// la ficha, porque dirige con ellas, pero no las respuestas.
//
// Vive en su propia tabla y no en `characters`: ninguna consulta de fichas, copia
// de ensayo o difusión puede arrastrarlo. Hacia otros usuarios solo sale por
// `publicPresentation`.
import { db } from '../db.js';
import { SKILLS } from '../rules/checks.js';

export const QUESTIONS = [
  { key: 'deudas', label: '¿Qué debes y a quién?' },
  { key: 'motivacion', label: '¿Qué te mueve a seguir adelante?' },
  { key: 'temores', label: '¿Qué temes?' },
];
export const MAX_ANSWER = 600;
const SECTIONS = ['answers', 'languages', 'tools', 'strengths'];

// La ficha guarda idiomas y herramientas mezclados como texto. Los idiomas del
// SRD se reconocen por su nombre en español o en inglés.
const LANGUAGES = {
  abyssal: 'Abisal', celestial: 'Celestial', common: 'Común', 'deep-speech': 'Habla Profunda', draconic: 'Dracónico',
  dwarvish: 'Enano', elvish: 'Élfico', giant: 'Gigante', gnomish: 'Gnómico', goblin: 'Goblin', halfling: 'Mediano',
  infernal: 'Infernal', orc: 'Orco', primordial: 'Primordial', sylvan: 'Silvano', undercommon: 'Infracomún',
};
const plain = (text) => String(text).normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
const LANGUAGE_BY_NAME = new Map(Object.entries(LANGUAGES)
  .flatMap(([index, name]) => [[plain(name), index], [index.replace('-', ' '), index]]));

const parse = (value, fallback) => {
  if (value && typeof value === 'object') return value;
  try {
    return JSON.parse(value || '') ?? fallback;
  } catch {
    return fallback;
  }
};

function raceLanguages(raceIndex) {
  const row = raceIndex && db.prepare("SELECT data FROM srd_entries WHERE category = 'races' AND idx = ?").get(raceIndex);
  return (parse(row?.data, {}).languages ?? []).filter((language) => language?.index);
}

/** Idiomas elegidos en el creador por especie o trasfondo (#59). Las herramientas ya van en `other_proficiencies`. */
function chosenLanguages(character) {
  const { raceLanguageChoice, background } = parse(character.wizard_data, {});
  const extras = Array.isArray(background?.extras) ? background.extras : [];
  return [raceLanguageChoice, ...extras].filter((index) => Object.hasOwn(LANGUAGES, index ?? ''));
}

/** Lo que la ficha podría enseñar ahora mismo: { languages, tools, strengths } de { id, name }. */
export function shareableTraits(character) {
  const languages = new Map(raceLanguages(character.race_index)
    .map(({ index, name }) => [index, LANGUAGES[index] ?? name ?? index]));
  for (const index of chosenLanguages(character)) languages.set(index, LANGUAGES[index]);
  const tools = new Map();
  for (const text of parse(character.other_proficiencies, [])) {
    const name = String(text).trim();
    const bare = plain(name).replace(/^(idioma|lengua)\s*:?\s+/, '');
    const index = LANGUAGE_BY_NAME.get(bare);
    if (index) languages.set(index, LANGUAGES[index]);
    else if (bare !== plain(name) || /^jerga de ladrones$|^druidico$/.test(bare)) languages.set(bare, name);
    else if (name) tools.set(plain(name), name);
  }
  const strengths = parse(character.skill_proficiencies, []).map((index) => [index, SKILLS[index]?.name ?? index]);
  const list = (entries) => [...new Map(entries)].map(([id, name]) => ({ id, name }));
  return { languages: list(languages), tools: list(tools), strengths: list(strengths) };
}

function stored(characterId) {
  const row = db.prepare('SELECT answers, shared FROM character_presentations WHERE character_id = ?').get(characterId);
  const shared = parse(row?.shared, {});
  return {
    answers: parse(row?.answers, {}),
    shared: Object.fromEntries(SECTIONS.map((section) => [section, shared[section] ?? []])),
  };
}

/** Vista del dueño: respuestas, selección y lo que puede compartir. Nunca se sirve a otro usuario. */
export function ownPresentation(character) {
  const { answers, shared } = stored(character.id);
  return { questions: QUESTIONS, answers, shared, options: shareableTraits(character) };
}

/**
 * Presentación pública de un personaje: SOLO lo que su dueño ha elegido
 * compartir. Es la única forma de enseñar estos datos a otra persona.
 *
 * `character` es la fila de `characters`. Devuelve null para borradores y fichas
 * del DM. No comprueba quién mira: antes hay que pasar por `canSeePresentation`.
 */
export function publicPresentation(character) {
  if (character?.kind !== 'pj' || character.status !== 'complete') return null;
  const { answers, shared } = stored(character.id);
  const traits = shareableTraits(character);
  const chosen = (section) => traits[section].filter(({ id }) => shared[section].includes(id)).map(({ name }) => name);
  return {
    characterId: character.id,
    name: character.name,
    avatarUrl: character.avatar_path ?? null,
    classIndex: character.class_index,
    raceIndex: character.race_index,
    level: character.level,
    answers: QUESTIONS.filter(({ key }) => shared.answers.includes(key) && answers[key])
      .map(({ key, label }) => ({ key, question: label, answer: answers[key] })),
    languages: chosen('languages'),
    tools: chosen('tools'),
    strengths: chosen('strengths'),
  };
}

/** Solo su dueño y quien comparte campaña con el personaje. */
export function canSeePresentation(character, userId) {
  return character.user_id === userId || Boolean(character.campaign_id && db
    .prepare('SELECT 1 FROM campaign_members WHERE campaign_id = ? AND user_id = ?').get(character.campaign_id, userId));
}

/**
 * Quién puede abrir la ficha: su dueño y, si es un PJ, los miembros actuales de
 * su campaña. Los enemigos y PNJ del DM llevan datos ocultos y solo los abre él.
 */
export function canReadSheet(character, userId) {
  return character.user_id === userId || (character.kind === 'pj' && canSeePresentation(character, userId));
}

/** ¿Ha cambiado lo que ven los demás entre dos lecturas de la misma ficha? */
export const presentationChanged = (before, after) => JSON.stringify(before) !== JSON.stringify(after);

/** Guarda los apartados que lleguen y conserva el resto. Devuelve { error } si algo no vale. */
export function savePresentation(character, { answers = {}, shared = {} } = {}) {
  const isObject = (value) => value && typeof value === 'object' && !Array.isArray(value);
  if (!isObject(answers) || !isObject(shared)) return { error: 'Presentación no válida' };
  const next = stored(character.id);
  for (const [key, answer] of Object.entries(answers)) {
    if (!QUESTIONS.some((question) => question.key === key)) return { error: 'Esa pregunta no existe' };
    if (typeof answer !== 'string' || answer.length > MAX_ANSWER) {
      return { error: `Cada respuesta admite hasta ${MAX_ANSWER} caracteres` };
    }
    next.answers[key] = answer.trim();
  }
  const traits = shareableTraits(character);
  for (const [section, ids] of Object.entries(shared)) {
    if (!SECTIONS.includes(section) || !Array.isArray(ids)) return { error: 'Selección no válida' };
    // Lo que la ficha ya no tiene no se puede dejar compartido por adelantado.
    const available = section === 'answers' ? QUESTIONS.map(({ key }) => key) : traits[section].map(({ id }) => id);
    next.shared[section] = available.filter((id) => ids.includes(id));
  }
  // Borrar una respuesta deja de compartirla: lo que se escriba después nace privado.
  next.shared.answers = next.shared.answers.filter((key) => next.answers[key]);
  db.prepare(`INSERT INTO character_presentations (character_id, answers, shared) VALUES (?, ?, ?)
    ON CONFLICT(character_id) DO UPDATE SET answers = excluded.answers, shared = excluded.shared`)
    .run(character.id, JSON.stringify(next.answers), JSON.stringify(next.shared));
  return { ok: true };
}

// Datos numéricos del asistente que la ficha de un compañero necesita para el
// desglose de características y para la CA, que la ficha recalcula con el estilo
// de combate (#63). El resto de `wizard_data` son elecciones privadas.
const PUBLIC_WIZARD_DATA = ['baseAbilities', 'raceAbilityChoice', 'abilityImprovements', 'fightingStyles'];

// Lo que un compañero de campaña lee de una ficha ajena. Es una lista de lo
// permitido: un campo nuevo nace privado hasta que se añada aquí. Quedan fuera
// a propósito las notas, las secciones propias, el trasfondo y el alineamiento.
const COMPANION_FIELDS = [
  'id', 'user_id', 'campaign_id', 'kind', 'status', 'rehearsal', 'name', 'pronouns', 'avatar_path', 'miniature', 'visual',
  'class_index', 'subclass', 'race_index', 'level', 'abilities', 'hp_max', 'hp_current', 'hp_temp', 'death_state',
  'ac', 'ac_override', 'speed', 'darkvision', 'save_proficiencies', 'weapon_proficiencies', 'armor_proficiencies',
  'features', 'inventory', 'spells', 'spell_slots', 'last_cast', 'class_resources', 'inspiration_die',
  'unarmed', 'raging', 'rage_bonus', 'created_at', 'updated_at',
];

/** Quien dirige ahora la campaña del personaje; no vale haberla dirigido antes. */
function isCurrentDm(character, userId) {
  return Boolean(character.campaign_id && db
    .prepare('SELECT 1 FROM campaigns WHERE id = ? AND dm_user_id = ?').get(character.campaign_id, userId));
}

/**
 * Recorta una ficha ya serializada para quien no es su dueño. El DM actual lo
 * recibe todo menos las notas; un compañero, solo `COMPANION_FIELDS` y el equipo
 * en uso. Los ajenos no llegan aquí: antes hay que pasar por `canReadSheet`.
 * `all_proficiencies` dice si lleva todas las competencias (DM) o solo las compartidas.
 */
export function redactSheet(sheet, character, viewerId) {
  const dm = isCurrentDm(character, viewerId);
  const shown = canSeePresentation(character, viewerId) ? publicPresentation(character) : null;
  // El DM necesita saber qué habilidades puso la especie para no sumarlas de más.
  const wizardKeys = dm ? [...PUBLIC_WIZARD_DATA, 'appliedRaceSkillProficiencies'] : PUBLIC_WIZARD_DATA;
  const { notes, ...directed } = sheet;
  const redacted = {
    ...(dm ? directed : Object.fromEntries(COMPANION_FIELDS.filter((key) => key in sheet).map((key) => [key, sheet[key]]))),
    all_proficiencies: dm,
    wizard_data: Object.fromEntries(wizardKeys.filter((key) => key in sheet.wizard_data)
      .map((key) => [key, sheet.wizard_data[key]])),
    presentation: shown,
  };
  if (dm) return redacted;
  return {
    ...redacted,
    // La mochila es privada: basta lo que lleva puesto, que es lo que cuenta en la CA y los ataques.
    inventory: sheet.inventory.filter((item) => item.slot),
    skill_proficiencies: shown ? sheet.skill_proficiencies.filter((index) => shown.strengths.includes(SKILLS[index]?.name ?? index)) : [],
    other_proficiencies: shown ? [...shown.languages, ...shown.tools] : [],
  };
}

/** Hoja de grupo: la presentación pública de cada PJ terminado de la campaña. */
export function groupSheet(campaignId) {
  return db.prepare("SELECT * FROM characters WHERE campaign_id = ? AND kind = 'pj' AND status = 'complete' ORDER BY name, id")
    .all(campaignId).map((character) => ({ ...publicPresentation(character), ownerId: character.user_id }));
}
