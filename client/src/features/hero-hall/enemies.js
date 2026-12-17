// Usar solo la identidad pública del marcador. Un índice privado, la ficha del DM
// o el botín no deben anticipar la verdadera naturaleza de una criatura.
function publicName(name) {
  return String(name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
}

const primordial = /\b(dragon primordial|primordial dragon)\b/;
export function isPrimordialToken(token) {
  return token.visible && token.kind === 'enemigo' && primordial.test(publicName(token.name));
}

export function enemyVisual(name) {
  const key = publicName(name);
  const foe = (creature, race, style, primary, paint, armor = null, secondary = null) =>
    ({ creature, race, style, primary, secondary, armor, paint: { cloth: 'wine', base: 'slate', ...paint } });
  if (/\b(lobo|loba|wolf|huargo|worg|pantera|mastin)\b/.test(key)) return foe('wolf','human','ranger');
  if (/\b(arana|spider)\b/.test(key)) return foe('spider','human','rogue');
  if (primordial.test(key)) return foe('primordial','dragonborn','fighter');
  if (/\b(dragon|draco|wyvern|guiverno)\b/.test(key)) return foe('dragon','dragonborn','fighter');
  if (/esqueleto|skeleton|duodecimo silente|\bwight\b/.test(key)) return foe('skeleton','human','fighter','sword',{},null,'shield');
  if (/ghoul|gul\b|zombi|muerto viviente/.test(key)) return foe('ghoul','half-orc','monk',null,{ skin:'ash', hair:'bald', cloth:'coal', pose:'advance', physique:'slim' });
  if (/mefito|mephit/.test(key)) return foe('imp','gnome','monk',null,{ skin:'copper', hair:'crest', hairColor:'auburn', cloth:'coal' });
  if (/\bazer\b/.test(key)) return foe('azer','dwarf','fighter','hammer',{ skin:'copper', hairColor:'auburn', cloth:'ochre', head:'open' },'Heavy','shield');
  if (/vhorra|salamandra/.test(key)) return foe('salamander','dragonborn','fighter','spear',{ skin:'copper', cloth:'coal', trim:'copper' });
  if (/yerna|capitan|caballero|knight|senor oscuro/.test(key)) return foe('captain','human','fighter','sword',{ hairColor:'coal', trim:'gold' },'Heavy','shield');
  if (/cultista|hechicer|\bmag[oa]s?\b|nigromante|brujo|acolit/.test(key)) return foe('cultist','human','warlock','staff',{ cloth:'indigo', skin:'ash', head:'hood' });
  const archer = /arquer|archer|ballester/.test(key);
  if (/goblin|trasgo/.test(key)) return foe('goblin','gnome','rogue',archer ? 'bow' : 'dagger',{ skin:'jade', hair:'crest', head:'open', cloth:'ochre' },'Light');
  if (/\b(orc|orco|ogro|ogre|trol|troll)\b/.test(key)) return foe('orc','half-orc','barbarian','axe',{ skin:'jade', physique:'stout', hair:'crest' },'Medium');
  return foe(archer ? 'archer' : 'bandit','human','rogue',archer ? 'bow' : 'sword',
    { head:'hood', hairColor:'coal', skin:'umber', trim:'copper', pose:'guard' },'Light');
}
