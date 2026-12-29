// Una sola explicación del nivel inicial para el Taller y la mesa: el servidor
// crea toda ficha a nivel 1 y la campaña le concede subir hasta el inicial.
export function startingLevelText(level) {
  return Number.isInteger(level) && level > 1
    ? `Los personajes nuevos se crean a nivel 1 y suben hasta el ${level} eligiendo cada nivel, o de golpe con lo recomendado.`
    : 'Los personajes nuevos se crean a nivel 1.';
}
