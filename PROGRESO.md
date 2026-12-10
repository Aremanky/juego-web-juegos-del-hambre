# Progreso del rediseño — Los Juegos de la Ceniza

**Petición original (Original prompt):** «Adelante haz la fase 1, para los assets te daré acceso a mi ordenador para que descargues o crees. Haz tambien un .md donde se esté viendo el progreso de lo que nos queda y lo que llevamos»

**Última actualización:** 10/12/2026 · versión **0.10.0** · rama `assets-3d-base`

El diseño completo está en el documento «Los Juegos de la Ceniza — Rediseño para que sea divertido» (proyecto de Claude, `claude/REDISENO.md`). Este archivo solo sigue lo hecho y lo que falta. El estado del juego de siempre sigue en [PROJECT_STATUS.md](PROJECT_STATUS.md).

## De un vistazo

| Fase | Qué es | Estado | Avance |
| --- | --- | --- | --- |
| 1. Prueba de diversión | El bucle de 30 segundos en caja gris, con teclado y en el móvil | Hecha; falta probarla con amigos y poner los assets | 90 % |
| 2. El modo normal | Sala de 1 a 24, Cosecha, entrevista, Festín, noches, palco, presentador, temporada y voz | Sin empezar | 0 % |
| 3. La Arena Reloj y lo social | Seis sectores con química, alianzas, traición, deuda de vida, bayas y seis distritos | Sin empezar | 0 % |
| 4. El modo Fiesta y las arenas | Repesca, comodín, mutos, contratos y Vasallajes; las otras cuatro arenas y el generador | Sin empezar | 0 % |
| 5. A la larga | Bots que escuchan y contestan por voz, mando, más armas, distritos y sectores, cosmética y modos | Sin empezar | 0 % |

## Assets 3D (en curso)

Estilo aprobado el 10/12/2026: tributos «cabezones» en 3D (Three.js), sombreado de dibujos con contorno, cámara diagonal. Base CC0 (KayKit Adventurers) retocada en Blender. Todo está en [`assets3d/`](assets3d/README.md) y los modelos del juego en `apps/web/public/modelos/`.

- [x] Muestra de estilo: cabeza propia cerrada con rasgos que se mueven y escalan, paleta por personaje, contorno, 76 animaciones
- [x] Peinados melena, corto, moño y capucha; barba larga, cejas pobladas, nariz ancha; cuatro trajes; yelmo
- [ ] Resto de piezas de personalización (peinados, trajes, gorros, gafas, joyas, guantes, barbas, bigotes, bocas, marcas, formas de cara, complexión)
- [ ] Animaciones propias (rodar, llevar y ser llevado, aturdido, nadar, aspavientos, burlas, poses, victoria)
- [ ] Armas, objetos y escenario
- [ ] Personaje desde una foto
- [ ] Integración en el juego y el editor; rendimiento en móvil

**Global:** fase 1 de 5. La regla del diseño se mantiene: solo se pasa a la fase 2 si en la prueba con amigos hay risas en los primeros cinco minutos y se pide otra.

## Cómo probar la fase 1

1. Crea una sala y, en **Configurar**, elige **Juego: Prueba de acción (nuevo)**. Del resto de opciones solo cuenta el número de participantes.
2. Añade bots si sois pocos (de 1 a 24 en total) y pulsad «Estoy listo».
3. **PC:** WASD para moverte, ratón para apuntar, clic para atacar (mantén para cargar el arco o lanzar la lanza), clic derecho para tapar con la sartén, espacio para rodar, E para coger, abrir o agarrar, Q para comer, R para la bomba, 1/2 o la rueda para cambiar de arma.
4. **Móvil:** joystick donde pongas el pulgar izquierdo; a la derecha, Atacar (un toque apunta solo al más cercano; arrastrar desde el botón apunta a mano), Rodar, Coger, Tapar, Bomba, Comer y Cambiar.
5. Al acabar cada episodio sale la tabla y la revancha empieza sola a los 15 s. El anfitrión puede pulsar «Revancha ya» o «Volver a la sala». El juego de siempre sigue en la opción «El de ahora».

## Fase 1 — Prueba de diversión

### Hecho

- [x] **Motor de acción nuevo** (`packages/accion`): puro y determinista, 30 pasos por segundo, geometría con círculos y cápsulas, azar con semilla. No toca el motor de siempre.
- [x] **Moverse:** 5 unidades por segundo, acelerar y frenar en unos 0,1 s, nadar al 60 %.
- [x] **Rodar:** 0,35 s, invulnerable los primeros 0,2 s y recarga de 1,5 s; esquiva golpes y flechas.
- [x] **Puños:** combo de tres, el tercero empuja mucho.
- [x] **Sartén:** golpe que aturde; tapando, bloquea por delante; la parada justa (0,15 s) aturde al atacante; colgada a la espalda devuelve flechas.
- [x] **Arco:** tensar da alcance y daño; las flechas se recogen del suelo; tensado al máximo, clava al rival contra una roca o un árbol.
- [x] **Lanza:** toque corto = estocada larga; mantener = lanzarla (atraviesa a dos) y luego se recoge. Al lanzarla, si llevas otra arma, la sacas sola.
- [x] **Bomba de mecha:** rebota, se apaga en el agua, se le puede dar una patada y hace estallar a otras.
- [x] **Agarrar y lanzar:** por la espalda, a un aturdido o a quien va volando; se lleva y se lanza (también al lago o al abismo). Para soltarse se machaca la tecla.
- [x] **Empuje y calcomanía:** cada golpe empuja más cuanta menos vida queda; contra una roca te quedas pegado.
- [x] **Escenario:** lago con corriente que arrastra hasta una cascada, abismo con un puente, rocas, árboles (sus copas tapan) y el Obelisco.
- [x] **Cuatro huecos:** dos armas, bombas y un consumible (pan o botiquín). Con la vida llena no se gasta la comida y se avisa.
- [x] **Cofres:** se abren en 0,5 s y escupen el botín; los cuatro buenos junto al Obelisco dan mejores cosas.
- [x] **Plataformas:** cuenta atrás de 10 s; si te bajas antes, la mina te lanza chamuscado y a medio corazón.
- [x] **Arena pequeña que crece con los jugadores** y **muro que se cierra**, rebota y quema.
- [x] **Bots** con temperamento: unos se lanzan al Obelisco y otros se reparten por los cofres, huyen heridos, se cambian al arma mejor, tiran bombas y agarran para lanzar al agua.
- [x] **Servidor:** partida en memoria a 30 pasos por segundo, instantáneas 15 veces por segundo, entradas sin confirmación con su propio límite, revancha automática, quien se va de la sala cae y no entra en la revancha. Si el servidor se reinicia, la sala vuelve a la preparación.
- [x] **Cliente:** lienzo 2D en caja gris; tu movimiento se predice con la misma función que el servidor y los demás se ven interpolados (unos 117 ms).
- [x] **Jugo:** parón de 45–70 ms en tus golpes, temblor por trauma, destellos, estirones, partículas, textos (¡PARADA!, ¡PLAF!, ¡A VOLAR!…), cámara lenta y zoom en la última baja, y sonidos sintetizados con ZzFX (sin archivos de audio).
- [x] **Pantalla:** vivos, reloj, muro, marcador de bajas con verbos, inventario, cuenta atrás, rótulos, modo espectador (sigue a quien te tumbó) y tabla de resultados.
- [x] **Opciones:** sonido, temblor de cámara (normal, suave o nada) y destellos; se guardan en el navegador.
- [x] **Sala:** opción «Juego» en Configurar; el resumen de la sala lo indica.
- [x] **Pruebas:** motor, cliente, servidor por el socket y de punta a punta en Chrome (PC y móvil). Ver abajo.

### Falta para cerrar la fase 1

- [ ] **Prueba con amigos (4–8):** mirar dónde os reís y dónde alguien saca el móvil, y medir el primer encuentro (< 40 s), las peleas (3–6 s) y si pedís revancha.
- [ ] **Assets:** sprites y sonidos de verdad. Hace falta acceso a tu ordenador (en la app de escritorio de Claude: «Añadir carpeta» desde el menú +). Desde aquí no se llega a Kenney, OpenGameArt, Freesound ni SpriteCook.
- [ ] **Ajustar los números** tras la prueba (daños, empujes, recargas, tamaño de la arena, velocidad del muro).
- [ ] **Desplegar la 0.10.0** en el Proxmox cuando se fusione el PR.

### Diferencias con el diseño (a propósito, para el prototipo)

- Plataformas de 10 s y bajarse no pide mantener la tecla 1 s; la mina es la del modo Fiesta (te lanza y te deja a medio corazón).
- Sin correr, trepar, hierba alta, barro, malherido y remate, distritos ni habilidades: llegan en las fases 2 y 3.
- El muro cierra en círculo; el cierre por sectores es de la Arena Reloj (fase 3).
- Los bots tienen temperamento, pero aún no las personalidades del diseño (el Cobarde, el Kamikaze…).
- Se dibuja con Canvas 2D; PixiJS llega con el espectáculo (fase 2).
- Los impactos no rebobinan los 100 ms de retraso: el servidor decide con lo que tiene en ese paso.

## Fase 2 — El modo normal

- [ ] Sala de 1 a 24 con la pregunta «¿rellenar con bots?» al empezar
- [ ] Sala de espera con patio y galería de tiro (nota de los jueces)
- [ ] La Cosecha y «¡Me presento voluntario!»
- [ ] La Entrevista (obligatoria), con votación de la respuesta más graciosa
- [ ] Plataformas de 20 s, baño de sangre, la caza, dos noches y el Festín
- [ ] Cielo de los caídos con epitafios
- [ ] Palco de Arquitectos: monedas, poderes, regalos y apuestas, con sus límites
- [ ] Presentador con subtítulos (y voz del navegador opcional) y público enlatado
- [ ] Ceremonia: premios, repetición del golpe final y de la vergüenza del episodio
- [ ] Temporada con puntos y corona del campeón
- [ ] Voz por cercanía
- [ ] PixiJS y el tributo cabezón generado desde la foto

## Fase 3 — La Arena Reloj y lo social

- [ ] Arena Reloj con sus seis primeros sectores y la campanada
- [ ] Química de elementos: fuego, agua, electricidad, explosión, viento y veneno
- [ ] Alianzas por gesto, daño entre aliados, separarse limpio
- [ ] Traición con fanfarria, cuernos dorados y Venganza
- [ ] Misericordia y deuda de vida
- [ ] Dilema de las bayas
- [ ] Seis distritos con su habilidad y su pasiva (2, 4, 5, 7, 10 y 12)

## Fase 4 — El modo Fiesta y las arenas

- [ ] Repesca, comodín del público y Noche de los mutos
- [ ] Contratos secretos y Vasallajes (con «Cabezones con foto» de prueba)
- [ ] Bosque, Isla volcánica, Bosque de caramelo y Ciudad en ruinas
- [ ] Generador de arenas con semilla y comprobaciones

## Fase 5 — A la larga

- [ ] Bots que escuchan la voz y contestan según su carácter
- [ ] Mando (API Gamepad)
- [ ] Resto de armas, distritos y sectores
- [ ] Cosmética, logros graciosos, archienemigo e historial del grupo
- [ ] Modos extra (Distritos, Profesionales, Mutos, Rey del Obelisco, Carrera del Desfile)

## Pruebas de la fase 1 (resultado real, 10/12/2026)

| Suite | Resultado | Cubre |
| --- | --- | --- |
| Motor de acción (`packages/accion`) | **17/17 ✔** | Arena determinista, andar y rocas, rodar esquiva, predicción igual que el servidor, combo, sartén (aturde, parada, espalda), arco, lanza (atraviesa y saca la otra arma), bomba, agarrar y tirar al abismo, corriente y cascada, cofres, mina, muro, abandono, 8 bots que terminan solos, red |
| Cliente (`apps/web`) | **116/116 ✔** (10 nuevas) | Predicción con entradas pendientes, corrección suave o de golpe, parones que se solapan, temblor y estirón que vuelven a reposo, opciones sin temblor ni destellos, tope de partículas, pulsaciones que no se pierden, joystick y autoapuntado, frases del marcador |
| Servidor (`apps/server`, PostgreSQL) | **77/77 ✔** (5 nuevas) | Arranque en memoria con humanos y bots, unas 15 instantáneas por segundo, entradas aplicadas y basura ignorada, control solo del anfitrión, quien se va cae, resultado y revancha sin quien se fue, reconexión y «Volver a la sala» |
| Compartido y motor de siempre | **67/67 ✔** (1 nueva) y **144/144 ✔** | El juego elegido no se pierde al cambiar otra opción y las salas antiguas juegan al de siempre; el resto, sin cambios |
| De punta a punta (Chrome) | **2/2 ✔** | La sala elige la prueba desde Configurar; PC con teclado y móvil con joystick y botones táctiles; vuelta a la sala |
| Partida completa con capturas | ✔ | 2 humanos y 5 bots: plataformas, gong, cofre, coger, golpe, rodar, joystick, espectador, resultados y revancha; primera baja a los 34 s y episodio de 3:21 |
| Controles uno a uno | ✔ | 1/2 y rueda, arco (carga y flecha), lanza (estocada y lanzamiento), bomba, tapar con la sartén y rodar. Q con la vida llena no gasta la comida (así está diseñado); el aviso «Vida llena» se añadió después y aún no se ha comprobado en pantalla |

Ritmo en simulación (solo bots): con 4, episodios de 26–157 s; con 8, de 100–240 s; con 16, de 239–305 s. La primera baja llega entre 2 y 46 s después del gong.

## Registro

- **10/12/2026 — 0.10.0:** fase 1 implementada en la rama `rediseno-fase-1`. Además se arreglan cuatro fallos que ya estaban en `main` y tenían la integración continua en rojo: la cabecera de los modelos (`setHeader` → `header`), un nombre de usuario no válido en la prueba de la GPU, la prueba de alianza con dos en pie (desde la 0.9.3 no se puede: «Solo puede quedar uno») y la prueba de punta a punta de la sala con el editor de apariencia por pestañas.
- **10/12/2026 — assets 3D:** estilo aprobado. Se sube la base del kit 3D (script de Blender, .blend, modelos y visor) en la rama `assets-3d-base`.
