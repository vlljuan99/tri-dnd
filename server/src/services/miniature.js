// La miniatura pública solo describe la forma y pintura visibles.
// Nunca serializar los objetos, sus nombres ni identificadores de contenido privado.
const OPTIONS = {
  physique: ['slim', 'regular', 'stout'],
  height: ['short', 'normal', 'tall'],
  skin: ['ivory', 'sand', 'umber', 'ebony', 'jade', 'ash', 'copper', 'wine'],
  hair: ['cropped', 'braid', 'mane', 'crest', 'bald'],
  hairColor: ['coal', 'chestnut', 'auburn', 'wheat', 'silver', 'snow'],
  beard: ['none', 'short', 'long'],
  head: ['open', 'hood', 'auto'],
  cloth: ['class', 'wine', 'pine', 'sea', 'indigo', 'ochre', 'ivory', 'coal'],
  trim: ['gold', 'silver', 'copper'],
  base: ['slate', 'moss', 'sand', 'snow'],
  pose: ['guard', 'advance', 'rest'],
};

export function validMiniature(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.entries(value).every(([key, choice]) => Object.hasOwn(OPTIONS, key) && OPTIONS[key].includes(choice));
}

const races = ['human','elf','half-elf','dwarf','gnome','halfling','half-orc','tiefling','dragonborn'];
const classes = ['fighter','wizard','warlock','bard','barbarian','druid','rogue','ranger','sorcerer','cleric','paladin','monk'];

function held(item) {
  if (!item?.weapon) return null;
  const id = typeof item.srdIndex === 'string' ? item.srdIndex : '';
  if (id.includes('crossbow')) return 'crossbow';
  if (id.endsWith('bow')) return 'bow';
  if (/axe|halberd/.test(id)) return 'axe';
  if (/hammer|maul|mace|club|flail|morningstar/.test(id)) return 'hammer';
  if (/spear|javelin|pike|lance|glaive|trident/.test(id)) return 'spear';
  if (id.includes('staff')) return 'staff';
  if (/dagger|knife/.test(id)) return 'dagger';
  return item.weapon.weaponRange === 'Ranged' ? 'bow' : 'sword';
}

export function tableMiniature(row) {
  const inventory = JSON.parse(row.inventory || '[]');
  const paint = JSON.parse(row.miniature || '{}');
  const slot = (key) => Array.isArray(inventory) && inventory.find((item) => item?.slot === key);
  const armor = slot('armadura')?.armor;
  return {
    paint: validMiniature(paint) ? paint : {},
    race: races.includes(row.race_index) ? row.race_index : 'human',
    style: classes.includes(row.class_index) ? row.class_index : null,
    primary: held(slot('mano-principal')),
    secondary: slot('escudo')?.armor ? 'shield' : held(slot('mano-secundaria')),
    armor: !armor ? null : ['Light','Medium','Heavy'].includes(armor.category) ? armor.category : 'Medium',
  };
}
