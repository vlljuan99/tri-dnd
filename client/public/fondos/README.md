# Fondos de los mapas del mundo

Cinco ilustraciones originales de TriDnD (2026): costa, archipiélago, tierras interiores, ciudad amurallada y cavernas.

Las dibuja por completo [`client/scripts/generar-fondos.mjs`](../../scripts/generar-fondos.mjs) con ruido y geometría. No parten de ninguna imagen ajena, ni de un modelo de IA, ni de un mapa publicado, y no llevan nombres ni textos. Se distribuyen con la misma licencia que el resto del repositorio.

Son archivos estáticos: usarlos no necesita claves ni conexión con otros servicios. Cada semilla da siempre el mismo dibujo, así que para retocarlos se cambia el generador y se vuelve a ejecutar:

```bash
node client/scripts/generar-fondos.mjs
```

La lista que ofrece el Atlas está en `shared/worldBackdrops.mjs`. Una campaña guarda solo la dirección del fondo: no se debe borrar ni renombrar uno ya publicado.
