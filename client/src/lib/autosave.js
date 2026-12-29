// Núcleo del autoguardado, sin React para poder probarlo. Guarda en serie tras
// una pausa: nunca hay dos peticiones compitiendo, y si se escribe durante una
// se vuelve a guardar con lo último.
//
// `snapshot` resume lo que de verdad se envía (sin espacios sobrantes, por
// ejemplo): dos borradores con el mismo resumen son el mismo guardado.
export function createAutosaver({ initial, snapshot, validate = () => '', save, onStatus = () => {}, delay = 700 }) {
  let current = initial;
  let saved = snapshot(initial);
  let timer = null;
  let running = null;

  const pending = () => Boolean(running) || snapshot(current) !== saved;

  async function drain() {
    while (snapshot(current) !== saved) {
      const invalid = validate(current);
      if (invalid) {
        onStatus('dirty', invalid);
        return false;
      }
      const sent = snapshot(current);
      onStatus('saving', '');
      try {
        await save(current);
      } catch (error) {
        onStatus('error', error?.message || 'No se pudo guardar.');
        return false;
      }
      saved = sent;
    }
    onStatus('saved', '');
    return true;
  }

  function flush() {
    clearTimeout(timer);
    timer = null;
    if (running) return running;
    if (!pending()) {
      onStatus('saved', '');
      return Promise.resolve(true);
    }
    running = drain().finally(() => {
      running = null;
    });
    return running;
  }

  return {
    pending,
    flush,
    edit(value) {
      current = value;
      onStatus('dirty', '');
      clearTimeout(timer);
      timer = setTimeout(flush, delay);
    },
    // Llega del servidor una versión nueva. Solo se adopta si no hay nada
    // propio por guardar; devuelve si hay que repintar el borrador.
    adopt(value) {
      if (pending() || snapshot(value) === saved) return false;
      current = value;
      saved = snapshot(value);
      return true;
    },
  };
}
