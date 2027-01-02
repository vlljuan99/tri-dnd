# Escenarios y objetos de la [épica #203](https://github.com/vlljuan99/tri-dnd/issues/203)

## Comparativa local

La referencia es `4f73391`, con el [relieve previo del Paso](PASO-DEL-CUERVO.md). Las dos versiones usan la misma cámara inicial en Chromium a 1280 × 720, con miniaturas 3D y la ilustración original. El ensayo muestra la primera planta de cada escenario con las salas reveladas y sin trampas ocultas. La lluvia y las partículas pueden aparecer en posiciones distintas.

| Escenario | Referencia | Esta entrega |
| --- | --- | --- |
| Paso del Cuervo | [Antes](capturas/203-paso-del-cuervo-antes.jpg) | [Ahora](capturas/203-paso-del-cuervo.jpg) |
| Cripta de los Doce Silentes | [Antes](capturas/203-cripta-anegada-antes.jpg) | [Ahora](capturas/203-cripta-anegada.jpg) |
| Fundición de Escoria Roja | [Antes](capturas/203-puente-igneo-antes.jpg) | [Ahora](capturas/203-puente-igneo.jpg) |
| Caldera del Primordial | [Antes](capturas/203-primordial-antes.jpg) | [Ahora](capturas/203-primordial.jpg) |

## Para preparar una partida

- En el editor, **Vista 3D** abre la planta que se está editando con los permisos del DM. Permite girar, restablecer la cámara y alternar la rejilla sin activar el tablero. [Cripta sin ilustración](capturas/203-editor.jpg).
- Al colocar un objeto, el campo de nombre sugiere modelos. El nombre sigue siendo libre. Una imagen personalizada tiene prioridad. Si el nombre no encaja en el catálogo, se usa un cofre con botín o una caja para los demás objetos. [Catálogo y restos](capturas/203-objetos.jpg).
- Tras un saqueo correcto el servidor retira el marcador y guarda solo la clase de modelo y su casilla dentro de la sala. El resto sigue a la sala al moverla y se elimina con ella. No intercepta clics, no modifica el movimiento y no conserva inventario, nombre ni propietario. Se filtra por la misma visión que el marcador. Un nuevo objeto en esa casilla tapa el resto y el próximo saqueo lo sustituye. Los saqueos anteriores a la migración 99 carecen de información para reconstruirlos.
- El borde dorado señala botín y el rojo señala una trampa visible. Las puertas conservan los colores del control del DM y del jugador. La visión se pinta con anillos, el peligro con triángulos y el terreno difícil con trazos ocres. [Cámara a 52°](capturas/203-repisa.jpg).
- Las luces de lava y magia comparten el límite de 16 focos con las antorchas. Los efectos de movimiento siguen la preferencia del sistema. El perfil visual del editor se deduce del entorno y los materiales. El suelo de madera y los nombres de castillos, palacios o fortalezas favorecen la decoración heráldica.

## Comprobaciones

Las capturas de `e2e/entornos.spec.js` usan mapas simulados a partir de las plantillas y una cuenta temporal. La prueba de integración `sockets.discoveries.integration.test.js` usa el servidor y SQLite para verificar el saqueo, la reconexión y las vistas del DM, dos jugadores con visión y otro sin ella.

```powershell
$env:TRIDND_BENCH = '1'
$env:E2E_PORT = '5393'
npm run test:e2e -- e2e/entornos.spec.js e2e/paso.spec.js
```

En el Paso a 1440 × 900 con movimiento reducido y una GeForce RTX 5060 Laptop se observaron unos 60 FPS tanto en la vista ilustrada como en la de tierra. Se contaron 140 y 137 llamadas a `drawElements` por fotograma, respectivamente. La prueba verifica el cambio de rejilla, el clic en una repisa, el cambio de movimiento reducido y el desmontaje de las laderas.

Quedan abiertas la aprobación visual de los cuatro escenarios y la [revisión de rendimiento #212](https://github.com/vlljuan99/tri-dnd/issues/212), con móvil físico, equipos sin GPU dedicada y selección de calidad. La medición local no caracteriza esos equipos.
