# Prueba del creador con una persona principiante

Guion y hoja de registro de [#76](https://github.com/vlljuan99/tri-dnd/issues/76). Comprueba lo único que dejó abierto el [informe de la Fase 5b](INFORME-FASE-5B.md): que alguien sin experiencia cree un guerrero en menos de cinco minutos y sin pedir ayuda.

**Estado: sin realizar.** Las pruebas de Playwright no cuentan como resultado de esta sesión.

## Antes de empezar

- **Persona:** no ha usado TriDnD ni ha creado un personaje de D&D 5e. Quien haya visto el creador no sirve.
- **Consentimiento:** explícale que se prueba la aplicación, no a ella; que vas a cronometrar y tomar notas; y que puede parar cuando quiera. Sin grabar pantalla, voz ni cámara, salvo que lo acepte expresamente.
- **Datos:** cuenta y nombres inventados. En la hoja va un código (P1, P2…), nunca su nombre, correo ni capturas con datos suyos.
- **Entorno:** `npm run sync-srd` hecho, `npm run dev` arrancado y una campaña de prueba lista. Usa el dispositivo habitual de la persona: móvil o escritorio.
- **Punto de partida:** sesión ya iniciada y el creador abierto en su primer paso. Registrarse no cuenta en el tiempo.

## Qué se le dice

Lee esto tal cual y no añadas nada:

> Crea un guerrero que te apetezca jugar y termínalo. Ve diciendo en voz alta lo que piensas. No puedo ayudarte mientras lo haces, pero me interesa todo lo que te extrañe.

## Durante la sesión

- El reloj empieza cuando se ve el primer paso y termina cuando se abre la ficha acabada.
- No señales, no expliques y no confirmes. Si pregunta, responde «haz lo que harías si yo no estuviera».
- Un **bloqueo** es estar 20 segundos sin avanzar, volver atrás sin querer, malentender un texto o pedir ayuda.
- Si lleva 10 minutos o quiere dejarlo, se para. También es un resultado válido.
- Leer los textos de cada paso está permitido. Apunta si abre algún bloque de ayuda: el objetivo pide no necesitarlo.

## Al terminar

1. ¿Qué sabe hacer tu personaje?
2. ¿Qué elección te costó más y por qué?
3. ¿Hubo alguna palabra que no entendieras?
4. ¿Cambiarías algo de lo que has elegido?

## Hoja de registro

Copia este bloque en un comentario de #76, uno por persona.

```markdown
### Sesión con una persona · código P_

- Fecha y revisión de la aplicación (commit):
- Dispositivo y navegador:
- Experiencia: ¿ha jugado a rol?, ¿y a videojuegos de rol?
- Consentimiento para tomar notas: sí / no

| Paso | Minuto al salir | Bloqueos: qué hacía y qué esperaba |
|---|---|---|
| Campaña | | |
| Especie | | |
| Clase y estilo de combate | | |
| Características | | |
| Competencias | | |
| Equipo | | |
| Conjuros (no sale con guerrero) | | |
| Identidad | | |
| Resumen y finalizar | | |

- Tiempo total:
- ¿Terminó un guerrero?: sí / no
- ¿Abrió la ayuda o pidió ayuda?: sí / no; cuántas veces
- Objetivo (menos de 5 minutos, terminado y sin ayuda): cumplido / no cumplido
- Respuestas a las cuatro preguntas:
- Problemas que merecen una issue:
```

## Resultados

| Origen | Qué demuestra | Resultado |
|---|---|---|
| Sesiones con personas | Que alguien principiante lo entiende y a qué ritmo | **Ninguna realizada** |
| Playwright (`e2e/character-wizard.spec.js`, `e2e/estilo-combate.spec.js`, `e2e/wizard-cifras.spec.js`) | Que los pasos funcionan, guardan y caben en móvil | Automático; su duración no mide a una persona |

Con una sola persona se detectan problemas, pero no se puede afirmar que el creador sea fácil para todo el mundo. Indica siempre cuántas sesiones hay detrás de una conclusión.
