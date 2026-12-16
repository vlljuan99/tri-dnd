# Mejoras de TriDnD

Propuestas del 16 de diciembre de 2026. Este documento sirve para elegir las siguientes fases. La [hoja de ruta](../ROADMAP.md) recoge los compromisos y las entregas. Las ideas de aquí se pueden aprobar por separado.

**Objetivo de la siguiente etapa.** Que un jugador nuevo pueda elegir cómo quiere jugar, probar su personaje y entender qué acaba de ganar al subir de nivel. La primera partida y la ficha de móvil deben enseñar las mismas acciones que ha practicado.

## Menús interiores · prioridad visual

**La portada se conserva.** La referencia para el resto del juego es su campamento nocturno, con el escudo alado, las brasas y los tonos de oro y granate.

- Primera entrega local en Campañas, Personajes, Biblioteca, Compendio y Sonido. Navegación lateral por secciones con teclado y versión táctil compacta. El escudo devuelve a la portada.
- Campañas destaca la mesa prioritaria con el mismo criterio que «Continuar». Un jugador que no dirige campañas puede entrar directamente. El Salón de héroes muestra retratos, nivel y estado. El Compendio deja los resultados a la vista y permite desplegar sus filtros.
- **Salón de héroes en local.** Selección por retrato o flechas, figura 3D giratoria en peana, vista de retrato, equipo en uso, estadísticas, acceso a ficha y campaña, subida concedida por el DM y reanudación de borradores. PNJ y enemigos tienen su propia pestaña. Sin WebGL se conserva la vista de retrato.
- **Miniaturas de PJ en local.** En el Salón, «Personalizar» permite cambiar estatura, complexión, piel, pelo, barba, pose, tela, metal y peana. El tablero utiliza la misma figura pintada con menos polígonos. Cámara permite alternar miniaturas y retratos. «Animar» permite ver el paso y un gesto de combate en el Salón. El tablero emplea figuras articuladas para los PJ y los enemigos. El tipo de enemigo se interpreta por su nombre visible, con una figura encapuchada para nombres desconocidos.
- Después, revisar el taller del DM, la ficha y los diálogos de inventario por separado. Mantener el acceso rápido al contenido, la legibilidad y el movimiento reducido en todas las pantallas.

## Por dónde empezar

| Orden sugerido | Entrega jugable | Cómo sabremos que funciona |
|---|---|---|
| 1 | Creador guiado y comparación | En el móvil puedo comparar dos personajes, cambiar de opinión y recuperar mi borrador. |
| 2 | Turno de prueba | Antes de confirmar puedo ensayar una acción de mi personaje sin alterar la campaña. |
| 3 | Subida de nivel y registro | Puedo cerrar la subida a mitad, retomarla y comprobar cada cambio en mi ficha. |
| 4 | Magia y recursos de clase | Puedo gastar un recurso, ver cuánto queda y recuperarlo cuando corresponda. |
| 5 | Identidad de clase y miniatura | Reconozco a mi personaje en el tablero y veo su equipo real al cambiarlo. |

Para validar el recorrido usaríamos un guerrero y un mago, primero a nivel 1 y después en una campaña que empiece a nivel superior. Probar también en móvil, con reducción de movimiento y una reconexión a mitad de una decisión.

## A. Crear un personaje que apetezca jugar

El [creador actual](../client/src/pages/CharacterWizardPage.jsx) ya tiene pasos ilustrados, borradores con autoguardado, reparto recomendado, selección de equipo y vista previa. Las siguientes mejoras se apoyan en ese recorrido.

### A1. Elegir por estilo de juego

- Al entrar, ofrecer **«Ayúdame a elegir»** y **«Ya sé qué quiero»**. El segundo acceso conserva el recorrido directo.
- Preguntar qué le apetece hacer al jugador en una escena. Por ejemplo, proteger a alguien, infiltrarse, resolver un misterio o controlar a varios enemigos. Devolver dos o tres propuestas con un motivo, un turno típico y las decisiones que tendrá que gestionar.
- Comparar dos opciones en paralelo. Mostrar defensa, movilidad, alcance, recursos y utilidad fuera del combate. Separar lo que se puede hacer al empezar de lo que se obtiene más adelante.
- Permitir probar un cambio de clase, especie o equipo antes de aplicarlo. Enumerar qué elecciones quedan incompatibles y conservar nombre, retrato, historia y el resto de datos compatibles. Cancelar restaura el borrador anterior.

### A2. Dar sentido a cada decisión

- Al mover una característica, destacar las cifras que realmente cambian. Si un punto todavía no cambia el modificador, explicarlo. Al tocar una cifra, enseñar de dónde sale.
- Comparar paquetes de equipo con las manos ocupadas, la defensa y las acciones disponibles. Mostrar qué llevaría equipado el personaje y qué iría a la mochila.
- Guiar trasfondo, habilidades, idiomas y competencias. Detectar duplicados y ofrecer sustituciones únicamente cuando la regla aplicable lo permita.
- Para lanzadores, distinguir trucos, conjuros conocidos, libro y preparación según la clase. Ofrecer selecciones editables por intención, con alcance, concentración, componentes y un ejemplo de uso.
- Añadir preguntas opcionales de interpretación. ¿A quién debes un favor? ¿Qué te ha traído hasta aquí? ¿Qué teme descubrir el grupo? El jugador elige qué comparte con la mesa y qué queda privado.
- Si la campaña empieza a nivel superior, recorrer las decisiones pendientes por nivel y resumir los beneficios automáticos. Evitar pedirle al jugador que reconstruya su progresión a mano.

### A3. Probar antes de entrar

**Escena de ejemplo.** Un compañero está junto a dos enemigos en un puente. El guerrero puede acercarse, atacar o proteger el paso. El mago puede comprobar el área de un conjuro y recolocarla para evitar a su compañero. La escena ofrece acciones que el borrador permite en ese momento.

1. Entrar desde el resumen con **«Probar un turno»**. Usar una copia temporal y un mapa de entrenamiento independiente de la partida.
2. Ensayar movimiento y una acción. Mostrar la tirada, la causa del acierto o fallo y el coste. Un fallo de ataque no habilita tirar daño.
3. Repetir, cambiar equipo o volver al mismo paso del creador. Ofrecer también una prueba fuera de combate, como investigar una inscripción.
4. Al confirmar, presentar al personaje con su retrato y tres acciones iniciales. Compartir la presentación con el grupo solo si el jugador lo elige.

**Prueba de aceptación.** Tras diez ensayos, la campaña conserva su inventario, posiciones, iniciativa, recursos, chat y niebla. El jugador puede omitir el tutorial.

## B. Ganar un nivel y estrenarlo

El DM concede el nivel por hito. El [diálogo actual](../client/src/components/LevelUpDialog.jsx) ya anticipa beneficios, permite elegir PG fijos o tirados, admite mejoras de característica cuando proceden y muestra espacios de conjuro. El jugador completa la subida.

### B1. Un momento de celebración

- Al recibir el hito, mostrar el motivo escrito por el DM y ofrecer **«Subir ahora»** o **«Después de la sesión»**. Mantener el aviso en la ficha sin interrumpir una tirada.
- Separar **«Lo que ganas»**, **«Lo que eliges»** y **«Cómo se juega»**. Omitir los pasos vacíos. Incluir una vista compacta para veteranos.
- Comparar antes y después con cifras reales de la ficha. Destacar PG máximos, competencia, salvaciones, ataques, habilidades, dificultad de conjuros y recursos solo cuando cambien.
- Al confirmar, reproducir una celebración breve y opcional. Destacar la nueva acción en la barra y ofrecer probarla en la escena de entrenamiento.

### B2. Decisiones fiables

- El dado de vida se genera actualmente en el navegador. Propuesta para las tiradas digitales: el servidor registra el resultado asociado al personaje y al nivel concedido. Explicar antes de tirar cuándo queda fijada la elección. Reabrir o reconectar recupera ese mismo dado.
- Guardar las elecciones pendientes sin aplicar beneficios parciales. Validar en el servidor las opciones de clase, subclase, mejoras y conjuros disponibles en ese nivel. Mostrar la fuente de cada opción.
- Aplicar la subida una sola vez. Si el móvil y el ordenador confirman a la vez, ambos reciben la ficha final sin sumar PG dos veces. Si el DM concede varios niveles, resolverlos en orden.
- Conservar un historial por nivel con el hito, la elección de PG, los cambios y las decisiones. Para corregir errores, proponer al DM un cambio con su impacto visible y registrar la corrección.

### B3. Mirar hacia delante

- Añadir un recorrido de clase hasta nivel 20 con el nivel actual, próximos rasgos y elecciones futuras. Distinguir lo disponible en TriDnD de lo pendiente de implementar.
- Permitir marcar opciones favoritas o ensayar una progresión futura sin modificar la ficha activa ni conceder niveles.
- En la vista del DM, mostrar quién ha completado el hito y quién necesita ayuda. La preparación de la próxima sesión puede continuar mientras alguien termina.

## C. Que la ficha acompañe a la partida

| Propuesta | Comportamiento esperado |
|---|---|
| Ficha de bolsillo | En una partida presencial, llegar con una mano a PG, condiciones, salvaciones, acciones favoritas y recursos. Permitir registrar una tirada física cuando corresponda. |
| Primer turno guiado | Explicar por qué una acción está disponible o bloqueada, qué consume y cómo recuperar el recurso. Ocultar las ayudas a voluntad. |
| Libro de conjuros | Filtrar por alcance, duración, concentración, ritual y preparación. Avisar antes de sustituir concentración y permitir cancelar sin gasto. |
| Gasto y recuperación | Validar espacios y usos en el servidor. Distinguir cancelar, lanzar y fallar. Un fallo de ataque puede consumir el espacio aunque no permita tirar daño. Recuperar cada recurso según su regla de descanso. |
| Equipo rápido | Guardar combinaciones favoritas y enseñar qué habría que guardar o equipar. Respetar manos, competencias y economía de acciones. |
| Hoja de grupo | Compartir fortalezas, idiomas y herramientas que cada jugador decida enseñar. Ayudar a coordinarse sin exigir una composición concreta. |
| Recuerdos del personaje | Vincular hitos, objetos con historia, alianzas y momentos memorables al diario. El DM y los jugadores eligen qué conservar. |
| Volver a jugar | Al abrir una sesión, recordar dónde acabó el grupo, qué quedó pendiente y qué decisiones tiene el personaje. Respetar los permisos de cada entrada. |

## D. Las ocho líneas de mejora de la mesa

Se conserva la numeración de la propuesta original. Algunas líneas amplían efectos ya presentes. Su número no determina el orden de desarrollo.

| Nº | Línea | Primer paso y ampliaciones |
|---|---|---|
| 1 | Enemigos con personalidad e intención | Respiración, alerta y reacciones al daño. Distinguir bestias, arqueros, magos y guerreros. El DM puede anunciar una amenaza visible y configurar fases de jefe. Mantener privadas las decisiones ocultas. |
| 2 | Escenario interactivo | Empezar por una palanca que abre una puerta persistente y una barricada que ofrece cobertura. Después, puertas destructibles, empujones, precipicios, barriles y superficies que reaccionan al fuego, frío o electricidad. |
| 3 | Cinemáticas y narrativa del DM | Introducciones de jefes y lugares, diálogos con retratos, cámara dirigida, fundidos, apariciones y votaciones. Permitir recuperar la cámara y releer el diálogo. Queda aplazado el control cinematográfico del DM. |
| 4 | Miniaturas 3D | Seguir el [diseño de miniaturas](MINIATURA-3D.md). Personalización física, equipo real visible, posturas de clase y animaciones de movimiento, ataque, defensa y magia. Ampliar después a enemigos. |
| 5 | Identidad de clase | Empezar con dos acciones reconocibles y una señal legible de recurso disponible. Extender al resto de clases, con efectos visuales reducidos y equivalentes por icono o texto. |
| 6 | Exploración | Niebla ambiental, audio espacial, huellas, pistas, zonas inundadas, oscuras o malditas y transiciones entre plantas. Percepción y descubrimientos bajo control del DM. |
| 7 | Campamento y vida entre aventuras | Escenas de descanso, conversaciones, diario, misiones, comerciantes, herreros, alquimistas y celebración de hitos. El DM define servicios, precios y recompensas. |
| 8 | Momentos épicos | Cámara lenta opcional en críticos, remate en primer plano, salvaciones de muerte, reacciones de compañeros y música de último aliado en pie. Ampliar el resumen de combate a recuerdos de sesión. |

### Identidad visual de las clases

| Clase | Señal que proponemos probar |
|---|---|
| Bárbaro | Pulso rojizo mientras dure la furia. |
| Bardo | Ondas musicales que identifican al receptor de inspiración. |
| Brujo | Sello del pacto al emplear su magia. |
| Clérigo | Símbolo sagrado al canalizar energía divina. |
| Druida | Silueta de la bestia al adoptar forma salvaje. |
| Explorador | Rastro visual al seguir una presa marcada. |
| Guerrero | Cambio de postura al activar una acción adicional mediante su rasgo. |
| Hechicero | Alteración del efecto al aplicar metamagia. |
| Mago | Glifos vinculados a la escuela del conjuro. |
| Monje | Estela breve durante una ráfaga de golpes. |
| Paladín | Destello radiante cuando se resuelve un castigo divino. |
| Pícaro | Énfasis en el impacto cuando se confirma el ataque furtivo. |

## Criterios compartidos

- Mantener D&D 5e de 2014 y SRD 5.1. Cada mecánica ajena al SRD requiere una opción de campaña apagada por defecto, identificada como regla casera y anunciada al activarse en juego. Esto incluye las combinaciones ambientales inventadas.
- El DM define el mundo y concede niveles. El servidor valida las decisiones y calcula los cambios. Las sugerencias y simulaciones nunca escriben resultados de juego en la ficha real.
- Los datos privados se filtran antes de enviarlos. Ningún sonido, destello, resumen o pista debe delatar criaturas, trampas o decisiones ocultas.
- Reutilizar la escena 3D y los controles actuales. La ausencia de una animación o modelo no impide jugar. Mantener texto legible, alternativas al color, sonido regulable y movimiento reducido.
- Al elegir una fase, concretar un recorrido jugable, una prueba de aceptación y qué queda fuera. Registrar su cierre en la [hoja de ruta](../ROADMAP.md).
