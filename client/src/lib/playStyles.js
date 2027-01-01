// Ayuda opcional para elegir clase por lo que apetece hacer en una escena.
// Orientación editorial propia sobre clases del SRD 5.1 a nivel 1.
export const PLAY_STYLES = [
  {
    id: 'proteger', name: 'Proteger a alguien', scene: 'Un compañero cae junto a dos enemigos en mitad del puente.',
    options: [
      { index: 'fighter', reason: 'Armadura pesada, escudo y aguante para ponerte delante.',
        turn: 'Te acercas, atacas con tu arma y, si vas mal, usas Segundo aliento como acción adicional para recuperar 1d10 + 1 PG.',
        manage: 'Dónde colocarte y cuándo gastar Segundo aliento.' },
      { index: 'paladin', reason: 'Aguantas en primera línea y curas con las manos.',
        turn: 'Avanzas y eliges: golpear al enemigo o tocar a tu compañero y devolverle hasta 5 PG con Imposición de manos.',
        manage: 'Repartir una reserva pequeña de curación. Los conjuros llegan a nivel 2.' },
      { index: 'cleric', reason: 'Proteges y curas a distancia sin dejar de pelear.',
        turn: 'Lanzas Escudo de la fe a tu compañero como acción adicional (+2 a su CA) y atacas con el truco Llama sagrada.',
        manage: 'Qué conjuros preparas y en cuál te concentras.' },
    ],
  },
  {
    id: 'infiltrar', name: 'Colarte sin que te vean', scene: 'La llave está en el despacho y hay guardias en el pasillo.',
    options: [
      { index: 'rogue', reason: 'Sigilo, cerraduras y golpes precisos.',
        turn: 'Atacas desde tu escondite: con ventaja, o con un aliado junto al objetivo, sumas 1d6 de Ataque furtivo.',
        manage: 'Buscar la posición buena antes de atacar.' },
      { index: 'bard', reason: 'Entras hablando: engaño, encanto e ilusiones.',
        turn: 'Distraes al guardia con Ilusión menor y animas a quien se cuela con Inspiración bárdica, como acción adicional.',
        manage: 'Pocos usos de inspiración y pocos espacios de conjuro.' },
      { index: 'ranger', reason: 'Exploras por delante y golpeas desde lejos.',
        turn: 'Te mueves entre coberturas y disparas el arco largo a 150 pies.',
        manage: 'Mantener la distancia. Los conjuros llegan a nivel 2.' },
    ],
  },
  {
    id: 'investigar', name: 'Resolver un misterio', scene: 'Un símbolo quemado en la pared y nadie recuerda la noche anterior.',
    options: [
      { index: 'wizard', reason: 'Inteligencia alta y rituales para estudiar lo extraño.',
        turn: 'Con calma, lanzas Detectar magia como ritual desde tu libro. Si hay pelea, Saeta de fuego a 120 pies.',
        manage: 'Un libro de conjuros amplio y muy poca vida.' },
      { index: 'rogue', reason: 'Pericia: doblas tu competencia en dos habilidades.',
        turn: 'Registras la sala con Investigación. Si algo salta, atacas a distancia y te apartas.',
        manage: 'Elegir bien qué habilidades quieres dominar.' },
      { index: 'bard', reason: 'Eliges tres habilidades cualesquiera y sabes hacer hablar a la gente.',
        turn: 'Sonsacas al testigo con Persuasión. Si se tuerce, Burla cruel debilita su siguiente ataque.',
        manage: 'Escoger pocos conjuros: los que conoces son fijos hasta subir de nivel.' },
    ],
  },
  {
    id: 'controlar', name: 'Controlar a varios enemigos', scene: 'Cinco bandidos rodean al grupo y no hay salida clara.',
    options: [
      { index: 'wizard', reason: 'La lista de conjuros más amplia para cambiar una pelea.',
        turn: 'Colocas Dormir sobre los bandidos con menos vida y te cubres detrás de tus compañeros.',
        manage: 'Dos espacios al día al empezar y conjuros que también afectan a tus aliados.' },
      { index: 'druid', reason: 'La naturaleza frena, atrapa y divide al enemigo.',
        turn: 'Lanzas Enmarañar en una zona de 20 pies: quien falle la salvación de Fuerza queda apresado.',
        manage: 'La concentración: un solo conjuro de este tipo a la vez.' },
      { index: 'bard', reason: 'Debilitas a unos mientras refuerzas a otros.',
        turn: 'Burla cruel da desventaja al siguiente ataque de un enemigo y tu inspiración ayuda a un aliado.',
        manage: 'A quién ayudas cada turno con recursos escasos.' },
    ],
  },
];

/** Propuestas de una intención que existen en el asistente, con su entrada. */
export function playStyleOptions(styleId, classes = []) {
  const style = PLAY_STYLES.find((entry) => entry.id === styleId);
  return (style?.options ?? [])
    .map((option) => ({ ...option, entry: classes.find((cls) => cls.index === option.index) }))
    .filter((option) => option.entry);
}
