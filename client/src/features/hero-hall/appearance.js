import { creatorArt, creatorArtFallback, UNFORGED_PREVIEW_ART } from '../../lib/creatorArt.js';
import { isTwoHanded, SLOT_LABELS } from '../../lib/equipment.js';


export function portraits(hero) {
  const sources = [hero.avatar_path];
  if (hero.class_index) sources.push(creatorArt('classes', hero.class_index));
  else if (hero.race_index) sources.push(creatorArt('races', hero.race_index));
  else sources.push(UNFORGED_PREVIEW_ART);
  sources.push(creatorArtFallback('classes', hero.class_index));
  return [...new Set(sources.filter(Boolean))];
}

// Los nombres del SRD son estables. Una pieza propia conserva siempre su nombre en la ficha.
function shape(item) {
  if (item.slot === 'armadura') return 'armor';
  if (item.slot === 'escudo') return 'shield';
  const id = item.srdIndex || '';
  if (id.includes('crossbow')) return 'crossbow';
  if (id.endsWith('bow')) return 'bow';
  if (/axe|halberd/.test(id)) return 'axe';
  if (/hammer|maul|mace|club|flail|morningstar/.test(id)) return 'hammer';
  if (/spear|javelin|pike|lance|glaive|trident/.test(id)) return 'spear';
  if (id.includes('staff')) return 'staff';
  if (/dagger|knife/.test(id)) return 'dagger';
  if (/sword|rapier|scimitar/.test(id)) return 'sword';
  if (item.weapon?.weaponRange === 'Ranged') return 'bow';
  return item.weapon ? 'sword' : null;
}

export function appearance(hero) {
  const gear = Object.entries(SLOT_LABELS).flatMap(([slot, label]) => {
    const item = hero.inventory?.find((entry) => entry.slot === slot);
    if (!item) return [];
    return [{ slot, label: isTwoHanded(item.weapon) ? 'Dos manos' : label,
      name: item.name, model: shape(item), category: item.armor?.category }];
  });
  const piece = (slot) => gear.find((item) => item.slot === slot);
  return {
    gear,
    visual: {
      race: hero.race_index || 'human', style: hero.class_index,
      armor: piece('armadura')?.category || (piece('armadura') ? 'Medium' : null),
      primary: piece('mano-principal')?.model,
      secondary: piece('escudo')?.model ?? piece('mano-secundaria')?.model,
      ...hero.visual, paint: hero.miniature ?? hero.visual?.paint ?? {},
    },
  };
}
