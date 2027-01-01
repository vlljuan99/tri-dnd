# Paso del Cuervo · primer bloque de [#203](https://github.com/vlljuan99/tri-dnd/issues/203)

El Paso de fábrica se reconoce por el escenario guardado en el mapa. El nombre, la ilustración y el estado de las criaturas pueden cambiar. La senda sigue la franja transitable, las rocas se apoyan en las cotas existentes y la vegetación se concentra en los márgenes. Con la cámara inclinada baja la ladera más cercana para mantener a la vista las peanas.

| Encuadre | Antes | Con relieve |
| --- | --- | --- |
| Ilustración y miniaturas 3D | [Vista general](capturas/paso-antes.jpg) | [Vista general](capturas/paso-relieve.jpg) |
| Tierra sin ilustración y marcadores 2D | [Vista general](capturas/paso-tierra-antes.jpg) | [Vista general](capturas/paso-tierra-relieve.jpg) |
| Repisas a 52° | [Detalle](capturas/paso-repisas-antes.jpg) | [Detalle](capturas/paso-repisas-relieve.jpg) |
| Repisas desde arriba | [Cenital](capturas/paso-cenital-antes.jpg) | [Cenital](capturas/paso-cenital-relieve.jpg) |

## Comprobaciones

- El servidor solo indica el paisaje para el Paso con visión por sala. La vista individual o compartida por casillas conserva el corte habitual. También se usa el borde habitual en salas sin revelar, plantas de varias salas, terrenos construidos o si el paso se interrumpe.
- La [prueba de geometría](../client/src/features/tactical-map/__tests__/ravine.test.js) compara el recorte, las coordenadas de textura y las alturas de cada triángulo. Lanza un rayo sobre el centro de cada casilla para comprobar que la decoración no invade los apoyos. El [recorrido del servidor](../server/src/services/__tests__/skirmishes.integration.test.js) crea escaramuzas, cambia el modo de visión y mueve al aventurero.
- La [prueba de Chromium](../e2e/paso.spec.js) usa una copia del escenario y datos de prueba. Mide cinco segundos con cámara fija y movimiento reducido. Después acerca la cámara, la inclina, selecciona al arquero de la repisa, sale al Hub y comprueba la liberación de las dos geometrías del desfiladero. La variante de referencia omite el indicador de paisaje para comparar con el acabado anterior.

Para repetir la comparación en PowerShell desde la raíz, con Chromium de Playwright instalado y dos puertos libres consecutivos:

```powershell
$env:E2E_PORT = '5393'
$env:TRIDND_BENCH = 'base'
npm run test:e2e -- e2e/paso.spec.js --output="$env:TEMP\paso-antes"
$env:TRIDND_BENCH = '1'
npm run test:e2e -- e2e/paso.spec.js --output="$env:TEMP\paso-despues"
Remove-Item Env:TRIDND_BENCH, Env:E2E_PORT
```

## Medición local

Windows, Chromium a 1440 × 900 y GeForce RTX 5060 Laptop. La pantalla limita la medición a unos 60 FPS. Las llamadas corresponden a `drawElements` por fotograma y no incluyen otras operaciones de la GPU.

| Escena | FPS antes → después | Llamadas antes → después |
| --- | --- | --- |
| Ilustrada · 3D | 60 → 60 | 147 → 148 |
| Tierra · 2D | 60 → 60 | 136 → 137 |

Quedan pendientes la revisión artística, la medición en móvil físico y la comparación en equipos sin GPU dedicada. El carro volcado y el resto de objetos se tratan en [#210](https://github.com/vlljuan99/tri-dnd/issues/210).
