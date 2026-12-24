// Nombres en español de los ataques de monstruo del SRD. El compendio llega en
// inglés y el nombre original sigue siendo la clave con la que se valida cada
// ataque: esto solo cambia lo que se lee en la mesa.
const NAMES = {
  bite: 'Mordisco', bites: 'Mordiscos', claw: 'Garra', claws: 'Garras', tail: 'Cola', slam: 'Golpetazo',
  hooves: 'Pezuñas', beak: 'Pico', beaks: 'Picos', talons: 'Espolones', gore: 'Cornada', ram: 'Embestida',
  fist: 'Puño', pseudopod: 'Pseudópodo', sting: 'Aguijón', stinger: 'Aguijón', constrict: 'Constricción',
  tentacle: 'Tentáculo', tentacles: 'Tentáculos', stomp: 'Pisotón', tusk: 'Colmillo', tusks: 'Colmillos',
  horn: 'Cuerno', horns: 'Cuernos', pincer: 'Pinza', web: 'Telaraña', touch: 'Toque', rake: 'Zarpazo',
  beard: 'Barba', chain: 'Cadena', crush: 'Aplastamiento', fork: 'Horca', tendril: 'Zarcillo', shock: 'Descarga',
  smother: 'Asfixia', sword: 'Espada', harpoon: 'Arpón', rock: 'Roca', 'hurl flame': 'Lanzar llama',
  'life drain': 'Drenar vida', 'strength drain': 'Drenar fuerza', 'blood drain': 'Drenar sangre',
  'rotting fist': 'Puño putrefacto', 'rotting touch': 'Toque putrefacto', 'withering touch': 'Toque marchitador',
  'intoxicating touch': 'Toque embriagador', 'paralyzing touch': 'Toque paralizante', 'shield bash': 'Golpe de escudo',
  'spiked shield': 'Escudo con púas', 'spiked bone club': 'Garrote de hueso con púas', 'heavy club': 'Garrote pesado',
  'spit poison': 'Escupir veneno', 'poisoned dart': 'Dardo envenenado', 'tail spike': 'Púa de la cola',
  'tail stinger': 'Aguijón de la cola', 'snake hair': 'Cabellera de serpientes', 'ink cloud': 'Nube de tinta',
  'unarmed strike': 'Golpe desarmado', 'slaying longbow': 'Arco largo mortal',
  shortsword: 'Espada corta', longsword: 'Espada larga', greatsword: 'Espadón', scimitar: 'Cimitarra',
  dagger: 'Daga', rapier: 'Estoque', longbow: 'Arco largo', shortbow: 'Arco corto', 'hand crossbow': 'Ballesta de mano',
  'light crossbow': 'Ballesta ligera', 'heavy crossbow': 'Ballesta pesada', sling: 'Honda', spear: 'Lanza',
  javelin: 'Jabalina', greataxe: 'Gran hacha', battleaxe: 'Hacha de batalla', club: 'Garrote', greatclub: 'Gran garrote',
  mace: 'Maza', maul: 'Mazo', morningstar: 'Lucero del alba', warhammer: 'Martillo de guerra', 'war pick': 'Pico de guerra',
  glaive: 'Guja', pike: 'Pica', whip: 'Látigo', quarterstaff: 'Bastón',
};

/** Nombre para leer en la mesa; sin traducción se deja el original. */
export function attackNameEs(name) {
  const base = String(name ?? '').replace(/\s*\(.*\)\s*$/, '');
  return NAMES[base.toLowerCase()] ?? name;
}
