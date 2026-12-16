export const paints = {
  ivory: '#eee1c6', sand: '#bd895a', umber: '#925336', ebony: '#54312a',
  jade: '#648457', ash: '#9384ac', copper: '#be6838', wine: '#922e36',
  coal: '#252532', chestnut: '#573427', auburn: '#a44a27', wheat: '#d5a252',
  silver: '#c4cbd0', snow: '#e6edf2', pine: '#275f48', sea: '#177583',
  indigo: '#453d83', ochre: '#cb8127', gold: '#e3b15b', slate: '#48444a', moss: '#606532',
};
const classColor = {
  wizard: '#395999', sorcerer: '#9d3547', warlock: '#76479e', bard: '#993968',
  paladin: '#375e88', fighter: '#983524', rogue: '#473956', monk: '#af5825',
  ranger: '#316754', druid: '#527342', barbarian: '#884630', cleric: '#378187',
};

export function defaults({ race, style }) {
  const skin = { 'half-orc': 'jade', dragonborn: 'copper', tiefling: 'wine', elf: 'ivory' };
  return {
    height: 'normal', physique: 'regular', skin: skin[race] ?? 'sand',
    hair: race === 'elf' ? 'mane' : 'cropped', hairColor: race === 'elf' ? 'wheat' : 'chestnut',
    beard: race === 'dwarf' ? 'long' : 'none', head: 'auto',
    cloth: 'class', trim: 'gold', base: style === 'ranger' ? 'moss' : 'slate', pose: 'guard',
  };
}

export function paintModel(visual) {
  const options = { ...defaults(visual), ...visual.paint };
  const { race, style } = visual;
  const [height, width, head] = ({
    dwarf: [.79,1.14,1.05], halfling: [.71,.8,.86], gnome: [.67,.74,1.04],
    elf: [1.035,.9,.98], 'half-elf': [1,.96,1], 'half-orc': [1.04,1.1,1.07], dragonborn: [1.04,1.1,1.08],
  })[race] ?? [1,1,1];
  return {
    ...visual, ...options,
    h: height * ({ short:.94, normal:1, tall:1.05 }[options.height] ?? 1),
    w: width * ({ slim:.89, regular:1, stout:1.1 }[options.physique] ?? 1),
    headSize: head,
    robe: ['wizard','sorcerer','warlock','druid','cleric'].includes(style),
    dye: paints[options.cloth] ?? classColor[style] ?? '#476479',
  };
}
