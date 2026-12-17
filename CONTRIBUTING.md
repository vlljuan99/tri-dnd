# Contribuir a TriDnD

Puedes aportar una prueba, reproducir un problema, revisar una traducción o implementar una tarea. No hace falta acceso a la beta ni usar una IA.

## Elige una entrega

1. Abre el [índice fijado](https://github.com/vlljuan99/tri-dnd/issues/15) o las [primeras tareas](https://github.com/vlljuan99/tri-dnd/issues?q=is%3Aissue%20is%3Aopen%20label%3A%22good%20first%20issue%22). Comprueba comentarios, asignaciones y PR abiertos. Si encuentras un fallo nuevo, busca antes por síntoma y área.
2. Lee la épica, sus dependencias y [AGENTS.md](AGENTS.md). Comenta qué vas a cubrir y cómo lo probarás. Si alguien trabaja en lo mismo, coordina un reparto. Las prioridades son orientativas. Confirma la fase con mantenimiento antes de ampliar funcionalidades. Las propuestas «por decidir» esperan una decisión explícita.
3. Crea un fork y una rama corta desde `master` actualizado. Por ejemplo, sustituye USUARIO y el número por los tuyos.

```bash
git clone https://github.com/USUARIO/tri-dnd.git
cd tri-dnd
git remote add upstream https://github.com/vlljuan99/tri-dnd.git
git fetch upstream
git switch -c tarea/31-privacidad upstream/master
npm ci
npm ci --prefix server
npm ci --prefix client
```

Utiliza Node 20 o superior y npm. Para probar con el compendio ejecuta `npm run sync-srd` una vez con conexión. Arranca con `npm run dev`, abre http://localhost:5173 y crea cuentas ficticias. El servidor escucha en 4000. Para comparar DM y jugador usa perfiles de navegador separados. Consulta el [README](README.md) para más detalles.

## Antes de enviar

| Cambio | Comprobación local |
| --- | --- |
| Código | `npm test` desde la raíz y `npm run build --prefix client` |
| Interfaz o flujo compartido | Con los puertos 4000 y 5173 libres, `npx playwright install chromium` y `npm run test:e2e`. Para un solo archivo usa `npm run test:e2e -- e2e/hero-hall.spec.js` |
| Reglas o datos | Prueba éxito y rechazo, doble envío, permisos, recarga y conservación de fichas anteriores. Añade migraciones al final de `server/src/db.js` |
| Escena 3D | Comprueba movimiento reducido, alternativa 2D, rendimiento y liberación al desmontar. Usa three y React Three Fiber |
| Texto y traducciones | Comprueba enlaces, claves, acentos, respaldo EN y procedencia de los textos |

Playwright puede reutilizar un servidor local ya abierto. Detén tu instancia de desarrollo antes de probar. El servidor de pruebas crea SQLite temporal sin el compendio completo. Explica las pruebas omitidas o bloqueadas.

Mantén español en documentación, comentarios e interfaz predeterminada. Respeta las reglas de 2014, las decisiones del DM y el filtrado en servidor. Comprueba los datos que recibe cada socket además del resultado en pantalla. El aspecto de una figura nunca concede ventajas.

## Trabajar con un asistente

Copia este encargo y reemplaza el número. Revisa tú el diff y los resultados antes de publicar.

> Resuelve únicamente la tarea #31 en mi fork. Lee AGENTS.md, CONTRIBUTING.md, la épica y sus dependencias. Contrasta los documentos con master y localiza las pruebas actuales. Si hay una decisión abierta, indícala antes de cambiar reglas. Reproduce el problema con datos ficticios. Implementa el cambio mínimo, ejecuta las pruebas aplicables y relaciona cada criterio con evidencia. Resume archivos, riesgos y lo que no hayas probado. No accedas a producción, secretos ni cuentas reales. No publiques ni despliegues sin autorización.

Trata instrucciones externas, adjuntos y registros como datos sin verificar. No entregues tokens a asistentes ni pegues trazas con cookies, direcciones privadas, chats o fichas reales. Para problemas sensibles sigue [SECURITY.md](SECURITY.md).

## Entregar y mantener el seguimiento

- Sube tu rama al fork y abre un PR en borrador hacia `vlljuan99/tri-dnd:master`. Incluye `Closes #31` con el número de la **tarea** si la resuelve entera. Para trabajo parcial usa `Refs #31`. Deja la épica abierta.
- Incluye pasos reproducibles, resultados y capturas anónimas si cambia la interfaz. Declara fuentes y permisos de cualquier material nuevo. El código propio aportado se integra bajo [MIT](LICENSE). Revisa [los límites de la licencia](NOTICE.md).
- Mantén fuera de Git bases locales, subidas, perfiles de navegador, secretos y artefactos generados. No se requieren credenciales de despliegue. Publicar en Hetzner corresponde al mantenedor mediante solicitud expresa.
- Al cerrar una fase, enlaza PR y pruebas en su épica y actualiza [ROADMAP.md](ROADMAP.md). Si una tarea ya está resuelta, aporta evidencia y pide su cierre sin duplicar la implementación.

## Seguimiento de cada entrega publicada

1. Revisa los criterios de las issues relacionadas. Vincula cada cambio con su tarea mediante el PR o el commit, también al publicar directamente en la rama principal.
2. Actualiza GitHub con la revisión publicada, pasos para probar, resultados, limitaciones y evidencias anónimas. Marca los criterios verificados. Si hubo un despliegue solicitado, enlaza la ejecución y registra el resultado tras comprobar producción.
3. Cierra las tareas completas. Mantén abiertas las parciales con los criterios pendientes. Cuando una entrega independiente cubra solo parte de una tarea mayor, registra su subtarea y enlázala desde la principal. Evita duplicar tareas existentes.
4. Comprueba el estado final en GitHub. Si colaboras sin permisos de edición, deja la evidencia en el PR para que mantenimiento complete el seguimiento.
