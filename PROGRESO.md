# Progreso del rediseño — Los Juegos de la Ceniza

**Petición original (Original prompt):** «Adelante haz la fase 1, para los assets te daré acceso a mi ordenador para que descargues o crees. Haz tambien un .md donde se esté viendo el progreso de lo que nos queda y lo que llevamos»

**Fase 2 (11/12/2026):** «realiza la fase 2». Se entrega por bloques, cada uno con su PR y sus pruebas; el primero, pasar la partida a 3D.

**Limpieza (11/12/2026):** «elimina la jugabilidad anterior … y haz una limpieza de lo que no necesitamos en el proyecto». Se decidió todo pregunta a pregunta; el resultado, en «Limpieza del juego antiguo (0.13.0)».

**Bloque 3 de la fase 2 (12/12/2026):** «Esta es nuestra version mas actualizada del proyecto … Leelo y haz del progreso el bloque 3». Resultado en «Bloque 3 — Sala, Cosecha y Entrevista».

**Última actualización:** 12/12/2026 · versión **0.14.0** · rama `fase2-sala-cosecha-entrevista`

**Despliegue:** no se despliega en el Proxmox hasta terminar la fase 4 (decisión del 11/12/2026).

El diseño completo está en el documento «Los Juegos de la Ceniza — Rediseño para que sea divertido» (proyecto de Claude, `claude/REDISENO.md`). Este archivo solo sigue lo hecho y lo que falta. La arquitectura está en [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). El juego de supervivencia antiguo se quitó en la 0.13.

## De un vistazo

| Fase | Qué es | Estado | Avance |
| --- | --- | --- | --- |
| 1. Prueba de diversión | El bucle de 30 segundos, con teclado y en el móvil | Hecha, probada con amigos (gusta) y con los números ajustados | 100 % |
| 2. El modo normal | Partida en 3D, personalización en 3D, sala de 1 a 24, Cosecha, entrevista, Festín, noches, palco, presentador, temporada y voz | En curso: bloques 1, 2 y 3 de 6 hechos | 45 % |
| 3. La Arena Reloj y lo social | Seis sectores con química, alianzas, traición, deuda de vida, bayas y seis distritos | Sin empezar | 0 % |
| 4. El modo Fiesta y las arenas | Repesca, comodín, mutos, contratos y Vasallajes; las otras cuatro arenas y el generador | Sin empezar | 0 % |
| 5. A la larga | Bots que escuchan y contestan por voz, mando, más armas, distritos y sectores, cosmética y modos | Sin empezar | 0 % |

## Assets 3D (en curso)

Estilo aprobado el 10/12/2026: tributos «cabezones» en 3D (Three.js), sombreado de dibujos con contorno, cámara diagonal. Base CC0 (KayKit Adventurers) retocada en Blender. Todo está en [`assets3d/`](assets3d/README.md) y los modelos del juego en `apps/web/public/modelos/`.

- [x] Muestra de estilo: cabeza propia cerrada con rasgos que se mueven y escalan, paleta por personaje, contorno, 76 animaciones
- [x] Peinados melena, corto, moño y capucha; barba larga, cejas pobladas, nariz ancha; cuatro trajes; yelmo
- [x] Resto de piezas de personalización (fase 2, bloque 2); faltan las marcas y el pelo paramétrico en 3D
- [ ] Animaciones propias (llevar y ser llevado, nadar, aspavientos, burlas, poses, victoria): por ahora, las del kit
- [x] Armas, objetos y escenario (`objetos.glb`)
- [x] Integración en la partida y rendimiento en móvil (fase 2, bloque 1)
- [x] Personaje desde una foto y vista 3D en el editor (fase 2, bloque 2)

**Global:** fase 2 de 5 (bloques 1, 2 y 3 de 6 hechos). La regla del diseño se mantiene: solo se pasa a la fase 2 si en la prueba con amigos hay risas en los primeros cinco minutos y se pide otra.

## Cómo probar la fase 1

1. Crea una sala. En **Configurar** puedes cambiar el número de participantes, el tamaño de la arena, el muro de fuego (rápido, normal, lento o sin muro), los bots y qué pasa si alguien se desconecta.
2. Añade bots si sois pocos (de 1 a 24 en total) y pulsad «Estoy listo».
3. **PC:** WASD para moverte, ratón para apuntar, clic para atacar (mantén para cargar el arco o lanzar la lanza), clic derecho para tapar con la sartén, espacio para rodar, E para coger, abrir o agarrar, Q para comer, R para la bomba, 1/2 o la rueda para cambiar de arma.
4. **Móvil:** joystick donde pongas el pulgar izquierdo; a la derecha, Atacar (un toque apunta solo al más cercano; arrastrar desde el botón apunta a mano), Rodar, Coger, Tapar, Bomba, Comer y Cambiar.
5. Al acabar cada episodio sale la tabla con tus logros nuevos, el enlace al resumen y la encuesta (plegada), y la revancha empieza sola a los 15 s. El anfitrión puede pulsar «Revancha ya» o «Volver a la sala». Cada episodio queda en el **Historial**.

## Cómo probar el bloque 3

1. En la sala, **Salir al patio**: la arena de siempre, sin muro ni final, con quien más haya salido. Si caes, vuelves a los 2 s. **Volver a la sala** te devuelve al tablero.
2. Desde el patio, **Galería de tiro (30 s)**: arco, lanza y bombas contra cuatro muñecos que pasean. Sale la nota de los jueces (1–12); se queda la mejor y aparece en la sala y en la Cosecha.
3. Al empezar con plazas libres, el anfitrión ve **«¿Rellenamos con bots?»** (sin respuesta en 15 s, se rellenan). En **Configurar → Huecos al empezar** se puede dejar en «rellenar siempre» o «jugar con los que haya». Ya se puede jugar con un solo tributo.
4. **La Cosecha** nombra los distritos uno a uno; mientras dura, toca a otro tributo de tu género y pulsa **«¡Me presento voluntario!»** para quedarte con su distrito.
5. **La Entrevista:** contesta en una línea, vota la respuesta más graciosa (sin nombres) y mira el favor de cada uno. Después, a las plataformas.

## Limpieza del juego antiguo (0.13.0)

Hecho en la rama `limpieza-juego-antiguo`, en tres bloques (un commit cada uno):

1. **Historial, logros y encuesta del juego nuevo.** Cada episodio se guarda (puesto, bajas, cómo cayó, quién le tiró, cuánto aguantó). 12 logros nuevos, uno por pieza: Primera sangre, Campeón, Racha, Leyenda, Sombra, A puño limpio, Al abismo, Dinamitero, Ojo de halcón, Cazador, Saqueador y Veterano. Encuesta de cinco preguntas (la de «decisiones» pasa a «duración» hasta que el juego tenga decisiones). Página de resumen por episodio, historial con rivales y administración con episodios y datos de diversión (duración media, bajas por episodio, cómo se cae).
2. **Fuera el juego antiguo.** Motor antiguo, partida y resultados antiguos, frases de bots con Qwen («Prestar GPU»), piezas generadas con SD-Turbo, pestañas Atributos, Habilidades, Estrategia y Prueba del editor, reglas viejas y ventajas de los distritos. Opciones de sala del juego nuevo (arena, muro, desconexión…); bots al azar con «Otro al azar», «Editar» y «Quitar». La vista 2D sale del menú: queda para las pruebas y como reserva con aviso si el navegador no puede con el 3D. Migración 0006: borra las tablas antiguas y los logros antiguos.
3. **Limpieza de archivos y documentos.** Herramientas y bancos del juego antiguo, el visor de `assets3d` (las muestras se quedan), `GDD.md`, `BALANCE.md`, `PARTIDAS.md`, `LOAD.md`, `docs/superpowers` y `PROJECT_STATUS.md`. `docs/ARCHITECTURE.md` reescrito; textos de la portada, el menú y el editor al día.

Se mantienen las configuraciones de Caddy y Nginx de `deploy/` (las dos). Las salas que terminaron con el juego antiguo se quedan cerradas; sus partidas e historial antiguos se borran.

## Fase 1 — Prueba de diversión

### Hecho

- [x] **Motor de acción nuevo** (`packages/accion`): puro y determinista, 30 pasos por segundo, geometría con círculos y cápsulas, azar con semilla. Entonces convivía con el motor antiguo, que se quitó en la 0.13.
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
- [x] **Arena que crece con los jugadores** (radio 25 + 2,3 por tributo desde el ajuste) y **muro que se cierra**, rebota y quema.
- [x] **Bots** con temperamento: unos se lanzan al Obelisco y otros se reparten por los cofres, huyen heridos, se cambian al arma mejor, tiran bombas y agarran para lanzar al agua.
- [x] **Servidor:** partida en memoria a 30 pasos por segundo, instantáneas 15 veces por segundo, entradas sin confirmación con su propio límite, revancha automática, quien se va de la sala cae y no entra en la revancha. Si el servidor se reinicia, la sala vuelve a la preparación.
- [x] **Cliente:** lienzo 2D en caja gris; tu movimiento se predice con la misma función que el servidor y los demás se ven interpolados (unos 117 ms).
- [x] **Jugo:** parón de 45–70 ms en tus golpes, temblor por trauma, destellos, estirones, partículas, textos (¡PARADA!, ¡PLAF!, ¡A VOLAR!…), cámara lenta y zoom en la última baja, y sonidos sintetizados con ZzFX (sin archivos de audio).
- [x] **Pantalla:** vivos, reloj, muro, marcador de bajas con verbos, inventario, cuenta atrás, rótulos, modo espectador (sigue a quien te tumbó) y tabla de resultados.
- [x] **Opciones:** sonido, temblor de cámara (normal, suave o nada) y destellos; se guardan en el navegador.
- [x] **Sala:** opción «Juego» en Configurar; el resumen de la sala lo indica. Desde la 0.13 ya no existe: solo queda este juego.
- [x] **Pruebas:** motor, cliente, servidor por el socket y de punta a punta en Chrome (PC y móvil). Ver abajo.

### Falta para cerrar la fase 1

- [x] **Prueba con amigos:** hecha; gusta. Lo único que faltaba eran los modelos de verdad (salían las bolas): resuelto en la fase 2, bloque 1.
- [x] **Assets:** en 3D (fase 2, bloque 1). Los sonidos siguen sintetizados con ZzFX.
- [x] **Ajustar los números** (11/12/2026, 0.12.1): unos 14 000 episodios de bots en diez tandas, hasta cumplir los objetivos del diseño. Peleas de 4,5–5 s, un encuentro cada 23–26 s, 4–7 golpes hasta caer y episodios de 2,8 min (4 tributos) a 5,7 min (24). Arena mayor, lago y abismo más grandes, más empuje cuanto menos vida, recargas más largas, arco con 6 flechas y muro algo más lento. Informe y tablas en [`docs/ajuste-fase1.md`](docs/ajuste-fase1.md); el banco es `packages/accion/scripts/ajustar.ts`.
- El despliegue ya no es objetivo de esta fase: se hará al acabar la fase 4.

### Diferencias con el diseño (a propósito, para el prototipo)

- Plataformas de 10 s y bajarse no pide mantener la tecla 1 s; la mina es la del modo Fiesta (te lanza y te deja a medio corazón).
- Sin correr, trepar, hierba alta, barro, malherido y remate, distritos ni habilidades: llegan en las fases 2 y 3.
- El muro cierra en círculo; el cierre por sectores es de la Arena Reloj (fase 3).
- Los bots tienen temperamento, pero aún no las personalidades del diseño (el Cobarde, el Kamikaze…).
- Se dibujaba con Canvas 2D; desde la fase 2 es 3D con Three.js (desde la 0.13, el 2D queda solo para las pruebas y como reserva).
- Los impactos no rebobinan los 100 ms de retraso: el servidor decide con lo que tiene en ese paso.

## Fase 2 — El modo normal

Se entrega por bloques, cada uno con su PR y sus pruebas. El diseño decía PixiJS; con el 3D aprobado se usa Three.js.

### Bloque 1 — La partida en 3D (hecho, rama `fase2-partida-3d`, versión 0.11.0)

- [x] **Tributos en 3D** con su apariencia (pelo, traje, barba, cejas, nariz, colores, altura y complexión) y nombre encima. Cada tributo es una sola malla con su paleta y su contorno, así que 24 tributos caben en el móvil.
- [x] **Animaciones por estado:** quieto, andar, correr, de lado y hacia atrás; rodar; combo de puños (dos puñetazos y patada); sartenazo, tapar con la sartén; tensar y soltar el arco; estocada y lanzamiento de la lanza; lanzar la bomba; abrir cofres, coger y comer; llevar a alguien en alto y ser llevado; aturdido con bamboleo; volar girando; clavado; nadar con el agua al cuello; recibir un golpe; caer; celebrar.
- [x] **Armas en la mano** (sartén, arco, lanza) y objetos del suelo, flechas, lanzas y bombas en vuelo.
- [x] **Escenario:** meseta de hierba con briznas y flores, caminos, lago con corriente y espuma que cae por la cascada, abismo con su puente de tablones, borde de roca, rocas, árboles y arbustos, plataformas, cofres que se abren, Obelisco, lápidas y el muro que se cierra. Las copas y el Obelisco se aclaran si te tapan.
- [x] **Alrededor, el valle:** bosque, río que nace de la cascada y bruma, en vez del negro de antes.
- [x] **Cámara diagonal** con temblor, zoom y cámara lenta de la última baja; se apunta con el punto del suelo bajo el ratón.
- [x] **Opción «Gráficos»:** automático (3D si hay gráfica; si WebGL va por el procesador, 2D), 3D alto, 3D ligero y 2D (la caja gris de la fase 1). El 3D se descarga aparte y, si falla, se sigue en 2D. Desde la 0.13 el 2D ya no sale en el menú: queda para las pruebas y como reserva, con aviso.
- [x] **Rendimiento:** con 24 tributos, unas 60 llamadas de dibujo; en 3D ligero, unos 300 000 triángulos y resolución limitada.
- [x] **Pruebas:** modelos y piezas (`tres.test.ts`: cada clip, objeto y hueso que se pide existe, y cualquier combinación del editor da un tributo completo) y de punta a punta en Chrome (PC y móvil en 3D). Banco visual en `apps/web/qa/escena3d.html`.

### Bloque 2 — Personalización completa en 3D (hecho, rama `fase2-personalizacion-3d`, versión 0.12.0)

- [x] **Cada opción del editor tiene su pieza 3D** (`assets3d/blender/piezas_extra.py`, modeladas en el script):
  - peinados: rizos, cresta, coleta y trenza, además de rapado;
  - tocados: gorro de lana con pompón, sombrero de ala ancha, pañuelo con nudo, corona, velo y laurel (más el yelmo de antes);
  - gafas: redondas, cuadradas, parche, antifaz y de taller;
  - barbas: de tres días, perilla y corta (y la larga de antes);
  - bigotes: fino, poblado y herradura;
  - joyas: collar, pendientes, brazalete, brújula, colmillos, insignia y medalla;
  - complementos: bufanda, mochila, carcaj y cinta.
  Los guantes, los colores y la complexión ya salían de la paleta y la escala. La forma de cara del editor (redonda, cuadrada, alargada, corazón) da forma a la cabeza.
- [x] **Vista 3D en el editor de apariencia:** el tributo tal cual sale en la partida, andando, en presentación, en victoria o en burla. Mientras carga, o sin WebGL, se ve la figura 2D.
- [x] **Personaje desde una foto, sin prefabricados:** además de elegir las piezas más parecidas, la foto mide 11 rasgos continuos (separación, tamaño y altura de los ojos, altura de las cejas, ancho y largo de la nariz, ancho y altura de la boca, ancho y largo de la cara, mentón) que mueven y deforman la cara del tributo.
- [x] **Rasgos finos a mano:** 11 deslizadores en la pestaña Cara para retocar lo de la foto o crear una cara desde cero.
- [ ] Marcas en 3D (cicatriz, pecas, lunar, tatuaje, pintura, sangre) y pelo paramétrico (largo, volumen, raya, flequillo, mechas): siguen solo en el 2D.
- [ ] Animaciones propias (llevar, nadar, burlas y poses de cada tipo): se usan las del kit.

### Bloque 3 — Sala, Cosecha y Entrevista (hecho, rama `fase2-sala-cosecha-entrevista`, versión 0.14.0)

- [x] **Sala de 1 a 24.** Cabe un solo participante (juega hasta que el muro le gane). Opción nueva «Huecos al empezar»: preguntar (por defecto), rellenar siempre o jugar con los que haya. Al preguntar, el anfitrión ve «¿Rellenamos con bots?» con los huecos que quedan; sin respuesta en 15 s, se rellenan. Los bots de relleno no cuentan para el máximo de bots y se quedan en la sala para las revanchas.
- [x] **Patio de la sala de espera** (`packages/accion/src/practica.ts`, `apps/server/src/modules/patio`): la arena de siempre (fija, de 8 tributos al 75 %), sin muro ni final; quien cae vuelve a los 2 s sin nada y los cofres se rellenan a los 10 s. Solo humanos; quien pierde la conexión sale a los 20 s. Se ve con el mismo 3D y los mismos controles que la partida.
- [x] **Galería de tiro y nota de los jueces:** 3 s de cuenta atrás y 30 s con arco, lanza, tres bombas y flechas de repuesto contra cuatro muñecos de paja que pasean y vuelven a salir al caer. Puntos: 1 por medio corazón, 3 por derribo y 4 más si es con el escenario. La nota (1–12) sale de tramos ajustados con 240 galerías de bots (el normal saca un 6, el experto un 7, el 12 pide 50 puntos). Se queda la mejor, sale en la sala, en el chat y en la Cosecha. Mientras haces la galería, tu tributo del patio espera quieto e intocable. Los bots sacan nota al azar (3–9).
- [x] **La Cosecha** antes de cada episodio (también en las revanchas): el presentador nombra los distritos uno a uno (0,9 s cada uno) y luego hay 8 s para voluntarios. «¡Me presento voluntario!» sobre otro tributo de tu mismo género: os cambiáis el distrito (se guarda en la sala), una vez por Cosecha y sin cadenas. A veces se presenta un bot (6 %) por un humano.
- [x] **La Entrevista (obligatoria):** una de 30 preguntas absurdas, sin repetir en la sala hasta agotarlas. 30 s para contestar en una línea (80 letras); los bots contestan con frases escritas, las justas para que haya donde elegir (hasta 3). 20 s para votar la más graciosa sin ver de quién es (no la tuya); si todos han contestado o votado, se pasa sin esperar. Con un solo humano no se vota. Resultado con autores, votos y la más graciosa, que sale en el chat.
- [x] **Favor:** nota (de 1 a 4), voluntario (2), cada voto (1) y la más votada (2 más); con un solo humano, contestar da 1. Se enseña al final de la Entrevista y viaja con cada tributo al episodio para el palco del bloque 5.

**Diferencias con el diseño (a propósito):**

- La Cosecha respeta la plaza elegida en el tablero (el diseño dice «se elige en la sala o la reparte la Cosecha»): nombra a los tributos donde están y reparte a los que no eligieron. El voluntario solo puede cambiarse por alguien de su género, como en los libros, porque las plazas son de chico y de chica.
- La ceremonia se repite antes de cada revancha, así que la pausa entre episodios pasa del minuto (objetivo del diseño: menos de 60 s). Se acorta sola si todos contestan y votan; si en la prueba con amigos se hace larga, se puede dejar la Entrevista solo para el primer episodio.
- Los bots no votan (el voto es de los humanos). La nota, el favor y las preguntas usadas viven en memoria de la sala: si el servidor se reinicia, se pierden.
- Las notas y el favor todavía no cambian nada en la arena: el favor se gastará en el palco (bloque 5).

### Bloque 4 — El episodio completo

- [ ] Plataformas de 20 s, baño de sangre, la caza, dos noches y el Festín
- [ ] Cielo de los caídos con epitafios

### Bloque 5 — Palco y presentador

- [ ] Palco de Arquitectos: monedas, poderes, regalos y apuestas, con sus límites
- [ ] Presentador con subtítulos (y voz del navegador opcional) y público enlatado

### Bloque 6 — Ceremonia, temporada y voz

- [ ] Ceremonia: premios, repetición del golpe final y de la vergüenza del episodio
- [ ] Temporada con puntos y corona del campeón
- [ ] Voz por cercanía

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

## Pruebas de la fase 2, bloque 1 (resultado real, 11/12/2026)

| Suite | Resultado | Cubre |
| --- | --- | --- |
| Cliente (`apps/web`) | **122/122 ✔** (6 nuevas) | Cada animación, objeto y hueso que pide el 3D existe en los modelos; con cualquier traje hay cuerpo entero; con cualquier peinado y tocado, como mucho un pelo; la cara siempre completa |
| Motor de acción y servidor | **17/17 ✔** y **77/77 ✔** | Sin cambios de reglas; la apariencia de cada tributo viaja al empezar el episodio |
| De punta a punta (Chrome) | **3/3 ✔** (1 nueva) | La partida en 3D en el PC (alto) y en el móvil (ligero) con capturas: plataformas, correr, rodar, puñetazo y peleas entre bots; la prueba de la fase 1 sigue en 2D (sin gráfica, «automático» elige 2D) |

## Pruebas de la fase 2, bloque 2 (resultado real, 11/12/2026)

| Suite | Resultado | Cubre |
| --- | --- | --- |
| Cliente (`apps/web`) | **125/125 ✔** (3 nuevas de piezas y rasgos, 1 de la foto) | Cada tocado, gafas, barba, bigote, joya y complemento del editor tiene su pieza y «ninguno» no pone nada; cada peinado tiene la suya; los rasgos mueven los ojos y ensanchan la cabeza sin tocar el cuerpo; la foto da rasgos dentro de −1..1 que siguen a la cara (ojos más separados, cara más ancha o más larga) |
| Compartido, motores y servidor | **67/67**, **17/17**, **144/144** y **77/77 ✔** | El esquema admite los rasgos y las apariencias antiguas siguen valiendo |
| De punta a punta (Chrome) | **3/3 ✔** | La sala y el editor de apariencia con la vista 3D; la partida en 3D en PC y móvil |

## Pruebas de la limpieza (resultado real, 12/12/2026)

Con el juego antiguo fuera hay muchas menos pruebas: las suyas se borraron con él. Tipos (`npm run typecheck`) y compilación (`npm run build`) sin errores.

| Suite | Resultado | Cubre |
| --- | --- | --- |
| Compartido (`packages/shared`) | **30/30 ✔** | Los 12 logros (cada uno con su pieza; los bots no ganan), la encuesta y su resumen, personajes y salas de antes de la 0.13 que siguen valiendo, bots al azar, apariencia y modelos de la GPU |
| Motor de acción (`packages/accion`) | **22/22 ✔** | El resumen del episodio cuadra con el motor (bajas, puestos, primera sangre, tiempos, cofres y armas); tamaño de arena y ritmo del muro, con «sin muro»; las reglas de siempre (movimiento, combate, escenario y bots) |
| Cliente (`apps/web`) | **37/37 ✔** | Predicción, jugo y controles de la partida; modelos y piezas del 3D; personaje desde la foto; formato del historial; qué hace la GPU de cada equipo (cara y retrato) |
| Servidor (`apps/server`) | **50/50 ✔** | Cada episodio se guarda con sus logros y el resumen solo lo ve quien estuvo en la sala; encuesta (solo quien jugó); historial con rivales; administración con episodios; piezas de logro; las dos reglas de desconexión y las opciones de arena y muro; sala, chat, cuentas y fotos como antes |
| De punta a punta (Chrome) | **4/4 ✔** (1 nueva) | La sala con los botones nuevos de los bots y el editor (Identidad y Apariencia); el aviso del 2D; al acabar un episodio: logros, resumen, encuesta e historial; la partida en 3D en PC y móvil |

## Pruebas de la fase 2, bloque 3 (resultado real, 12/12/2026)

Tipos (`npm run typecheck`) y compilación (`npm run build -w @ceniza/web`) sin errores.

| Suite | Resultado | Cubre |
| --- | --- | --- |
| Motor de acción (`packages/accion`) | **29/29 ✔** (7 nuevas) | Galería: cuenta atrás, 30 s y fin solo; golpe y derribo de un muñeco dan puntos y el muñeco vuelve; la red lleva puntos y tiempo; la nota va de 1 a 12 sin bajar. Patio: sin muro ni final, quien cae vuelve a los 2 s sin nada, quien se va no vuelve y recupera su sitio al entrar, cofres que se rellenan |
| Compartido (`packages/shared`) | **36/36 ✔** (6 nuevas) | Preguntas con sus respuestas de bots, sin repetir hasta agotarlas; cuántos bots contestan; favor de la nota y notas de los bots; respuesta limpia y con tope; sala de 1 y salas antiguas que preguntan por los huecos |
| Cliente (`apps/web`) | **37/37 ✔** | Sin cambios de reglas |
| Servidor (`apps/server`) | **55/55 ✔** (5 nuevas) | Sala de 1 que juega sola; «¿rellenar?» solo para el anfitrión, «sí» añade los bots y «no» empieza con los que hay; Cosecha (distritos uno a uno, voluntaria del mismo género, una sola vez, plazas guardadas), Entrevista (solo ves la tuya, tope de 80, pasa sola al responder todos, sin votarte, votos, más graciosa, favor) y episodio con los distritos cambiados; patio (sin personaje no, entradas que mueven), galería con cuatro muñecos, nota en la sala y en la Cosecha, y el patio se cierra al empezar. Las pruebas del juego pasan ahora por la ceremonia |
| De punta a punta (Chrome) | **5/5 ✔** (1 nueva) | En el PC en 3D: patio, moverse, galería con los muñecos y nota; la nota en la sala del móvil; «¿Rellenamos con bots?» → «Sí, añadir 2 bots»; la Cosecha con una voluntaria desde el móvil; la Entrevista con respuestas y votos de los dos; y el episodio con cuatro. La sala de punta a punta contesta «No, jugar con 4». Las demás pasan la ceremonia por el socket |

## Registro

- **10/12/2026 — 0.10.0:** fase 1 implementada en la rama `rediseno-fase-1`. Además se arreglan cuatro fallos que ya estaban en `main` y tenían la integración continua en rojo: la cabecera de los modelos (`setHeader` → `header`), un nombre de usuario no válido en la prueba de la GPU, la prueba de alianza con dos en pie (desde la 0.9.3 no se puede: «Solo puede quedar uno») y la prueba de punta a punta de la sala con el editor de apariencia por pestañas.
- **10/12/2026 — assets 3D:** estilo aprobado. Se sube la base del kit 3D (script de Blender, .blend, modelos y visor) en la rama `assets-3d-base`.
- **11/12/2026 — 0.11.0:** fase 2, bloque 1: la partida en 3D. Además se arreglan tres fallos del 3D que no habían llegado a jugarse: el agua del lago no se veía (cara hacia abajo), las armas nunca llegaban a la mano (el cargador cambia «handslot.r» por «handslotr») y las copas que se aclaraban dejaban ver su contorno negro.
- **11/12/2026 — 0.12.0:** fase 2, bloque 2: toda la personalización en 3D, vista 3D en el editor y rasgos continuos desde la foto o a mano.
- **11/12/2026 — 0.12.1:** fase 1 cerrada: números ajustados con unos 14 000 episodios simulados (`docs/ajuste-fase1.md`). El despliegue se aplaza al final de la fase 4.
- **12/12/2026 — 0.13.0:** limpieza: fuera el juego de supervivencia antiguo y lo que solo servía para él (tablas, herramientas y documentos). El historial, los logros y la encuesta pasan al juego nuevo. Rama `limpieza-juego-antiguo`.
- **12/12/2026 — 0.14.0:** fase 2, bloque 3: sala de 1 a 24 con «¿rellenar con bots?», patio y galería de tiro con la nota de los jueces, la Cosecha con voluntarios y la Entrevista con votación. Rama `fase2-sala-cosecha-entrevista`.
