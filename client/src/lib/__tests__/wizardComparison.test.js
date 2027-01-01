import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { comparisonAreas, comparisonCharacter, comparisonProgress, loadComparisonClass } from '../wizardComparison.js';
import { PLAY_STYLES, playStyleOptions } from '../playStyles.js';
import { emptyWizardData } from '../wizard.js';

const { classes, races, categoryMembers } = JSON.parse(readFileSync(new URL('./fixtures/wizard-srd-2014.json', import.meta.url), 'utf8'));
const context = { classDetails: classes, raceDetails: races };
const row = (level, fields = {}) => ({ level, abilityScoreBonuses: level >= 4 ? 1 : 0, spellSlots: [], features: [], ...fields });
const META = {
  'chain-mail': { armorCategory: 'Heavy', armorClass: { base: 16, dex_bonus: false }, stealthDisadvantage: true },
  shield: { armorCategory: 'Shield', armorClass: { base: 2 } },
  battleaxe: { damage: { dice: '1d8', type: 'slashing' }, weaponCategory: 'Martial', weaponRange: 'Melee', properties: ['versatile'] },
  'crossbow-light': { damage: { dice: '1d8', type: 'piercing' }, weaponCategory: 'Simple', weaponRange: 'Ranged', range: { normal: 80, long: 320 }, properties: ['two-handed'] },
};
const calls = [];
async function read(path) {
  calls.push(path);
  const url = new URL(path, 'http://x');
  const index = decodeURIComponent(url.pathname.split('/').at(-1));
  if (url.pathname.endsWith('/niveles')) {
    const wizard = url.pathname.includes('wizard');
    return { levels: [1, 2, 3, 4, 5, 6].map((level) => row(level, {
      ...(wizard && { cantripsKnown: 3, spellSlots: level < 3 ? [level + 1, 0] : [4, 2] }),
      features: level === 1 ? [{ index: 'r', name: `Rasgo de ${wizard ? 'mago' : 'guerrero'}` }, { index: 's1', name: 'Estilo: Arco' }, { index: 's2', name: 'Estilo: Defensa' }]
        : level === 2 ? [{ index: 'n2', name: 'Rasgo futuro' }] : level === 6 ? [{ index: 'n6', name: 'Demasiado lejos' }] : [],
    })) };
  }
  if (url.pathname === '/srd/spells') return { results: [
    { index: 'fire-bolt', name: 'Saeta de fuego', meta: { level: 0, hasDamage: true, range: '120 feet' } },
    { index: 'light', name: 'Luz', meta: { level: 0, range: 'Touch' } },
  ] };
  if (url.pathname.includes('equipment-categories')) return { data: { equipment: categoryMembers[index].map((entry) => (typeof entry === 'string' ? { index: entry, name: entry } : entry)) } };
  return { index, name: index, meta: META[index] ?? {} };
}
const char = { level: 1, class_index: 'fighter', race_index: 'human', campaign_id: null, abilities: {}, skill_proficiencies: [], other_proficiencies: [],
  inventory: [], spells: {}, wizard_data: emptyWizardData() };
async function side(classIndex, raceIndex = 'human', source = char) {
  const data = await loadComparisonClass({ classIndex, classDetail: classes[classIndex], level: 1, campaignId: null, read });
  const built = comparisonCharacter({ char: source, classIndex, raceIndex, ...context, data });
  return { ...built, ...comparisonAreas({ ...built, ...context, data }), data };
}
const value = (result, area, label) => result.areas.find((entry) => entry.id === area).rows.find(([name]) => name === label)?.[1];

test('guerrero y mago se comparan en las cinco áreas sin tocar el borrador', async () => {
  const original = structuredClone(char);
  const fighter = await side('fighter');
  const wizard = await side('wizard');
  assert.deepEqual(fighter.areas.map((area) => area.id), ['defensa', 'movilidad', 'alcance', 'recursos', 'utilidad']);
  assert.equal(fighter.stats.hp, 12);
  assert.equal(value(fighter, 'defensa', 'Clase de armadura'), '18 · chain-mail y shield');
  assert.equal(value(fighter, 'movilidad', 'Armadura'), 'Desventaja en Sigilo');
  assert.match(value(fighter, 'alcance', 'A distancia'), /^80 pies/);
  assert.equal(value(fighter, 'recursos', 'Espacios de conjuro'), undefined);
  assert.equal(value(wizard, 'recursos', 'Espacios de conjuro'), '2 de nivel 1');
  assert.equal(value(wizard, 'alcance', 'Magia'), '120 pies · Saeta de fuego');
  assert.equal(value(wizard, 'utilidad', 'Magia útil'), 'Luz');
  assert.ok(wizard.stats.hp < fighter.stats.hp);
  assert.deepEqual(char, original);
});

test('el lado del borrador usa lo ya elegido y dice qué es de ejemplo', async () => {
  const baseAbilities = { str: 8, dex: 15, con: 14, int: 10, wis: 12, cha: 13 };
  const mine = { ...char, skill_proficiencies: ['history'], wizard_data: { ...char.wizard_data, abilityMethod: 'array', baseAbilities } };
  const fighter = await side('fighter', 'human', mine);
  assert.equal(fighter.isDraft, true);
  assert.equal(fighter.stats.abilities.dex, 16);
  assert.deepEqual(fighter.character.skill_proficiencies, ['history']);
  assert.deepEqual(fighter.filled, ['equipo']);
  const wizard = await side('wizard', 'human', mine);
  assert.equal(wizard.isDraft, false);
  assert.equal(wizard.stats.abilities.int, 16);
});

test('el lado del borrador cuenta el estilo Defensa y no arrastra lo de otra especie', async () => {
  const mail = { id: 'malla', name: 'Cota de malla', qty: 1, slot: 'armadura', weapon: null, armor: { category: 'Heavy', base: 16, dexBonus: false } };
  const mine = { ...char, race_index: 'half-elf', inventory: [mail], skill_proficiencies: ['history', 'stealth'],
    wizard_data: { ...char.wizard_data, equipmentGroupChoice: { x: 'y' }, fightingStyles: ['fighter-fighting-style-defense'], raceProficiencyChoice: { 'skill-versatility': ['skill-stealth'] } } };
  const fighter = await side('fighter', 'human', mine);
  assert.equal(fighter.stats.ac, 17);
  assert.deepEqual(fighter.character.skill_proficiencies, ['history']);
});

test('lo inicial y lo futuro van separados', async () => {
  const { data } = await side('wizard');
  const { now, later } = comparisonProgress({ levels: data.levels, level: 1 });
  assert.deepEqual(now.map((entry) => entry.name), ['Rasgo de mago']);
  assert.deepEqual(later.map((entry) => entry.level), [2, 3, 4]);
  assert.deepEqual(later[0].items.map((entry) => entry.name), ['Rasgo futuro', 'Más espacios de conjuro']);
  assert.equal(later[1].items[0].name, 'Conjuros de nivel 2');
  assert.equal(later[2].items[0].name, 'Mejora de característica');
  assert.deepEqual(comparisonProgress({ levels: [], classDetail: { custom_features: [{ name: 'Don' }] } }).now.map((entry) => entry.name), ['Don']);
});

test('cada intención propone dos o tres clases del asistente, con motivo y turno típico', () => {
  const entries = Object.keys(classes).map((index) => ({ index, name: index }));
  assert.equal(PLAY_STYLES.length, 4);
  for (const { id } of PLAY_STYLES) {
    const options = playStyleOptions(id, entries);
    assert.ok(options.length >= 2 && options.length <= 3, id);
    assert.equal(new Set(options.map((option) => option.index)).size, options.length);
    for (const option of options) assert.ok(option.reason && option.turn && option.manage && option.entry, `${id}: ${option.index}`);
  }
  assert.deepEqual(playStyleOptions('proteger', [{ index: 'custom:1' }]), []);
});
