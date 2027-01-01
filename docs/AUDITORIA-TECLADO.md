# Auditoría de teclado y movimiento reducido en los menús

Recorrido real de Campañas, Salón, Biblioteca, Compendio y Sonido en Chromium (30-dic-2026, issue #83). Se repite con:

```bash
npx playwright test e2e/auditoria-teclado.spec.js
AUDIT_OUT=<carpeta> npx playwright test e2e/auditoria-teclado.spec.js   # guarda además cada parada de foco y una captura por pantalla
```

La cuenta, las campañas, los personajes, los objetos y las entradas del compendio son inventados: la evidencia no contiene datos de nadie.

## Qué se comprueba

- **Orden:** Tab desde el principio de la página, comparado con el orden esperado de abajo.
- **Cada parada:** el centro del control está en pantalla, nada lo tapa y tiene contorno de foco.
- **Página:** sin desbordamiento horizontal. Con movimiento reducido, ninguna animación sin fin.
- **Recuperación:** el foco no se pierde al abrir, cerrar o borrar.

## Orden de foco

Las cinco pantallas empiezan igual: Menú principal → Campañas → Personajes → Biblioteca → Compendio → Sonido → Salir. Después:

| Pantalla | Orden esperado | Paradas |
|---|---|---|
| Campañas | Crear o unirse → mesa destacada → Campañas, Escaramuzas, Escenarios, Donde juego → Todas, Listas, En borrador → acciones de cada campaña | 21 |
| Salón | Aventureros, PNJ y enemigos → cada personaje → Crear personaje → controles de la miniatura → Abrir ficha, Personalizar, Retirar | 21 (20 sin «Animar», que no sale con movimiento reducido) |
| Biblioteca | Objetos, Hechizos, Clases, Razas, Plantillas → Buscar → + Crear → Editar y Borrar de cada fila | 18 |
| Compendio | Buscar → Categorías y filtros → cada resultado | 11 |
| Sonido | Volumen, Silenciar, Música, Ambiente, Efectos → ritmo elegido (una parada) → tres casillas → Escuchar de cada sonido | 31 |

El e2e compara nombre a nombre hasta el inicio de las acciones por fila; el resto de paradas pasa las demás comprobaciones.

Resultado, en la prueba `orden de foco · <tamaño> · <movimiento>`:

| Pantalla | 1280 × 800, con movimiento | 1280 × 800, reducido | 390 × 844, con movimiento | 390 × 844, reducido |
|---|---|---|---|---|
| Campañas | Pasa | Pasa | Pasa | Pasa |
| Salón | Pasa | Pasa | Pasa | Pasa |
| Biblioteca | Pasa | Pasa | Pasa | Pasa |
| Compendio | Pasa | Pasa | Pasa | Pasa |
| Sonido | Pasa | Pasa | Pasa | Pasa |

## Flujos

Mismo resultado en los cuatro casos (1280 y 390 px, con y sin movimiento reducido). «Antes» se midió a 1280 px con movimiento reducido. Prueba: `el foco no se pierde al abrir, cerrar y borrar · <tamaño> · <movimiento>`.

| Paso | Foco esperado | Antes | Ahora |
|---|---|---|---|
| Compendio: abrir una entrada con Intro | «Cerrar detalle» | Se perdía; Tab recorría la página tapada | Pasa |
| Compendio: Escape | Se cierra y vuelve al resultado | No cerraba; al cerrar con el botón se perdía | Pasa |
| Sonido: flechas en el ritmo de los dados | Elige y enfoca el siguiente | No hacían nada | Pasa |
| Biblioteca: + Crear o Editar | Campo «Nombre» | Seguía en el botón | Pasa |
| Biblioteca: Cancelar el formulario | Vuelve al botón que lo abrió | Se perdía | Pasa |
| Biblioteca: Borrar y Escape | Vuelve a «Borrar» | Pasa | Pasa |
| Biblioteca: Borrar y confirmar | Título de la pantalla | Se perdía | Pasa |
| Campañas: borrar escribiendo el nombre | Título de la pantalla | Se perdía | Pasa |
| Salón: elegir personaje | Se queda en él | Pasa | Pasa |
| Salón: Retirar y Escape | Vuelve a «Retirar personaje» | Pasa | Pasa |
| Salón: Retirar y confirmar | Título de la pantalla | Se perdía | Pasa |

También se corrigió, tras leer el código: el punto «en vivo» de las campañas latía con movimiento reducido, las pestañas de la Biblioteca solo marcaban la activa con el color, los errores de Campañas, Biblioteca, Compendio y Sonido no se anunciaban y los botones «Escuchar» no decían qué sonido.

## Corregido después

- **Campo de las confirmaciones** ([#229](https://github.com/vlljuan99/tri-dnd/issues/229)): ya muestra el contorno de foco, como el resto de controles.
- **Acciones de cada fila** ([#230](https://github.com/vlljuan99/tri-dnd/issues/230)): en Campañas, Escenarios y Biblioteca, «Editar», «Borrar», «Renombrar» y «Abandonar» incluyen el nombre del elemento para el lector de pantalla. El texto visible no cambia.
- **Renombrar**: el nombre actual vuelve a quedar seleccionado al abrir el diálogo, así que escribir lo sustituye. Antes se añadía al final.

## Fuera de esta auditoría

Lector de pantalla, Firefox, Safari, un teléfono físico y contraste. Tampoco se recorrieron con Tab los filtros desplegados del Compendio, el resto de campos de los formularios de la Biblioteca ni los sonidos con permisos de administración.
