// Tres acciones con las que un héroe puede empezar de verdad: salen de lo que
// empuña, de los conjuros que puede lanzar y de sus competencias.
import { SKILLS, formatModifier, skillBonus, spellAttackBonus, spellSaveDC } from '../../lib/dnd.js';
import { wearingUnproficientArmor } from '../../lib/proficiency.js';
import { describeCharacterAttack, formatAttackMode } from '../tactical-map/domain/attackSummary.js';
import { boardSpells } from '../tactical-map/domain/hud.js';
import { attackOptions, castableNow, trainingHero } from './session.js';

function attackAction(hero, option) {
  const { hitBonus, damageFormula, damageType } = describeCharacterAttack(hero, option.row, option);
  return {
    id: option.id, icon: option.row.unarmed ? 'desarmado' : option.geometry.ranged ? 'distancia' : 'melee', name: option.name,
    detail: `${formatModifier(hitBonus)} para acertar, ${damageFormula} de daño ${damageType}. ${formatAttackMode(option.geometry)}.`,
  };
}

function spellAction(hero, spell) {
  const how = spell.heals ? 'Cura' : spell.attackType ? `${formatModifier(spellAttackBonus(hero))} para acertar` : spell.dc ? `Salvación contra CD ${spellSaveDC(hero)}` : null;
  return {
    id: spell.index, icon: 'conjuros', name: spell.name,
    detail: `${[Number(spell.level) ? `Conjuro de nivel ${spell.level}` : 'Truco', how].filter(Boolean).join(' · ')}.`,
  };
}

const skillAction = (hero, skill) => ({
  id: skill.index, icon: 'buscar', name: `Prueba de ${skill.name}`, detail: `1d20 ${formatModifier(skillBonus(hero, skill))}. Eres competente.`,
});

/** Siempre tres. Una de cada clase si las hay; el golpe desarmado, Esquivar y Ayudar, que puede cualquiera, completan. */
export function heroActions(char, { classDetail = null, levelRow = null, slots = null } = {}) {
  // Terminado el personaje, sus competencias ya las ha calculado el servidor.
  const detail = char.status === 'complete' && classDetail ? { spellcasting: classDetail.spellcasting } : classDetail;
  const hero = trainingHero(char, { classDetail: detail, levelRow });
  const available = hero.spell_slots ?? slots;
  const options = attackOptions(hero).filter((option) => !option.thrown);
  const weapons = options.filter(({ row }) => !row.unarmed && row.weapon.damageDice).map((option) => attackAction(hero, option));
  const spells = !hero.spellcasting_ability || wearingUnproficientArmor(hero) ? [] : boardSpells(hero)
    .filter(castableNow)
    .filter(({ level }) => !Number(level) || !available || available.some((slot) => slot.level >= Number(level) && slot.total > 0))
    .map((spell) => spellAction(hero, spell));
  const skills = SKILLS.filter(({ index }) => hero.skill_proficiencies.includes(index))
    .sort((a, b) => skillBonus(hero, b) - skillBonus(hero, a))
    .map((skill) => skillAction(hero, skill));
  const kinds = [weapons, spells, skills];
  return [
    ...kinds.flatMap((list) => list.slice(0, 1)),
    ...kinds.flatMap((list) => list.slice(1)),
    ...options.filter(({ row }) => row.unarmed).map((option) => attackAction(hero, option)),
    { id: 'esquivar', icon: 'esquivar', name: 'Esquivar', detail: 'Hasta tu próximo turno, te atacan con desventaja si ves al atacante.' },
    { id: 'ayudar', icon: 'ayudar', name: 'Ayudar', detail: 'Un aliado tiene ventaja en su próxima prueba o en su ataque a un enemigo que tengas al lado.' },
  ].slice(0, 3);
}
