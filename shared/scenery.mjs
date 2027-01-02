// Solo clasifica el aspecto. El nombre original nunca viaja con un resto.
const models = [
  [/carro|carreta|carromato/, 'carro'],
  [/sarcofago|sepulcro|ataud/, 'sarcofago'],
  [/cofre|arcon|tesoro|baul/, 'cofre'],
  [/barril|tonel/, 'barril'],
  [/caja|cajon/, 'caja'],
  [/yunque|fragua/, 'yunque'],
  [/alacena|armario|estante/, 'armario'],
  [/mesa|banco|escritorio/, 'mesa'],
  [/silla|trono/, 'silla'],
  [/tienda|carpa/, 'tienda'],
  [/arbol|pino|abeto|roble/, 'arbol'],
  [/pilar|columna/, 'columna'],
  [/ruina|muro/, 'ruina'],
  [/escombro|derrumbe/, 'escombros'],
  [/restos|escudo|batalla|cadaver/, 'batalla'],
];

export function objectModel(name, hasLoot) {
  const text = (name ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return models.find(([pattern]) => pattern.test(text))?.[1] ?? (hasLoot ? 'cofre' : 'caja');
}
