# Paso del Cuervo · primer bloque de [#203](https://github.com/vlljuan99/tri-dnd/issues/203)

El Paso de fábrica se reconoce por el escenario guardado en el mapa. El nombre, la ilustración y el estado de las criaturas pueden cambiar. La senda sigue la franja transitable, las rocas se apoyan en las cotas existentes y la vegetación se concentra en los márgenes. Con la cámara inclinada baja la ladera más cercana para mantener a la vista las peanas.

| Encuadre | Antes | Con relieve |
| --- | --- | --- |
| Ilustración y miniaturas 3D | [Vista general](capturas/paso-antes.jpg) | [Vista general](capturas/paso-relieve.jpg) |
| Tierra sin ilustración y marcadores 2D | [Vista general](capturas/paso-tierra-antes.jpg) | [Vista general](capturas/paso-tierra-relieve.jpg) |
| Repisas a 52° | [Detalle](capturas/paso-repisas-antes.jpg) | [Detalle](capturas/paso-repisas-relieve.jpg) |
| Repisas desde arriba | [Cenital](capturas/paso-cenital-antes.jpg) | [Cenital](capturas/paso-cenital-relieve.jpg) |

## Qué cambia respecto al [primer prototipo](capturas/paso-prototipo.jpg)

- En los pies de las repisas y los peñascos aparecen líquenes, grava y matas. El suelo recoge esa sombra a ambos lados de la junta si las casillas están a la misma altura. Se excluyen obstáculos ya pintados en el fondo.
- Las laderas mezclan grupos de coníferas y árboles de hoja caduca, arbustos y manojos de hierba seca. La distribución depende de la posición y la pendiente, de modo que se mantiene al mover una ficha y al volver a entrar.
- La pared de roca se desvanece dentro de la misma bruma que hay detrás del desfiladero. La mezcla afecta al borde exterior y deja libres las casillas. La preferencia de movimiento reducido detiene la deriva incluso si cambia durante la partida.
- Se mantienen las dos mallas del prototipo y se reutilizan las texturas del tablero.

## Comprobaciones

- El servidor solo indica el paisaje para el Paso con visión por sala. La vista individual o compartida por casillas conserva el corte habitual. También se usa el borde habitual en salas sin revelar, plantas de varias salas, terrenos construidos o si el paso se interrumpe.
- La [prueba de geometría](../client/src/features/tactical-map/__tests__/ravine.test.js) compara el recorte, las coordenadas de textura y las alturas de cada triángulo. Lanza un rayo sobre el centro de cada casilla para comprobar que la decoración no invade los apoyos. El [recorrido del servidor](../server/src/services/__tests__/skirmishes.integration.test.js) crea escaramuzas, cambia el modo de visión y mueve al aventurero.
- La [prueba de Chromium](../e2e/paso.spec.js) usa una copia del escenario y datos de prueba. Mide cinco segundos con cámara fija y movimiento reducido. Después acerca la cámara, la inclina, selecciona al arquero de la repisa, sale al Hub y comprueba la liberación de las dos geometrías del desfiladero. La variante de referencia omite el indicador de paisaje para comparar con el tablero original. En la variante con relieve se comprueba que la bruma responde a los cambios de movimiento reducido.

Para repetir la comparación en PowerShell desde la raíz, con Chromium de Playwright instalado y dos puertos libres consecutivos:

```powershell
$env:E2E_PORT = '5393'
$env:TRIDND_BENCH = 'base'
npm run test:e2e -- e2e/paso.spec.js --output="$env:TEMP\paso-antes"
$env:TRIDND_BENCH = '1'
npm run test:e2e -- e2e/paso.spec.js --output="$env:TEMP\paso-despues"
Remove-Item Env:TRIDND_BENCH, Env:E2E_PORT
```

Para medir el renderizado por CPU, repetir los comandos con `$env:TRIDND_SOFTWARE = '1'` y después ejecutar `Remove-Item Env:TRIDND_SOFTWARE`. En este modo se verifica que Chromium use SwiftShader y se mide la vista general. La selección de casillas, los cambios de cámara y la salida al Hub se prueban en la ejecución con GPU.

## Medición local

Windows, Chromium a 1440 × 900 y GeForce RTX 5060 Laptop. La pantalla limita la medición a unos 60 FPS. Las llamadas corresponden a `drawElements` por fotograma y no incluyen otras operaciones de la GPU.

| Escena | FPS antes → después | Llamadas antes → después |
| --- | --- | --- |
| Ilustrada · 3D | 60 → 60 | 147 → 148 |
| Tierra · 2D | 60 → 60 | 136 → 137 |

En el mismo equipo con **SwiftShader**, la escena ilustrada pasó de 7,6 a 3,3 FPS y la de tierra de 6,8 a 2,4 FPS. Son muestras independientes de cinco segundos, sensibles a la carga del equipo. Comparan el tablero original y el conjunto del diorama. No aíslan el coste de esta última revisión ni representan el rendimiento de una GPU integrada o un móvil.

Quedan pendientes la revisión artística, reducir el coste del relieve en renderizado por CPU y medir en móvil físico ([#212](https://github.com/vlljuan99/tri-dnd/issues/212)). El carro volcado y el resto de objetos se tratan en [#210](https://github.com/vlljuan99/tri-dnd/issues/210).
