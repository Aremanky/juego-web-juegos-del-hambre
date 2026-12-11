# PROJECT_STATUS — Los Juegos de la Ceniza

**Versión:** 0.12.0 · **Última actualización:** 11/12/2026 (sesión 10: fase 2 del rediseño, bloques 1 y 2, la partida y la personalización en 3D) · **Avance global del juego de siempre: ~97 %** · **Rediseño:** fase 2 de 5, ver [PROGRESO.md](PROGRESO.md)

El proyecto es ejecutable: se puede registrar, guardar fotos y personajes, crear salas, invitar por código o
enlace, preparar la partida con amigos y bots y **jugarla en tiempo real**.

Desde la 0.10 (rediseño, fase 1):
- **Prueba de acción:** en Configurar, «Juego: Prueba de acción (nuevo)». Arena cenital en tiempo real con control
  directo: moverse, rodar, puños, sartén, arco, lanza y bombas; agarrar, lanzar y empujar al lago o al abismo;
  cofres, plataformas con mina y muro que cierra. Episodios cortos con revancha automática, en PC y en el móvil.
- **Motor nuevo** `packages/accion` (30 pasos por segundo, determinista) y pantalla nueva; el juego de siempre
  sigue disponible. El seguimiento del rediseño (hecho y pendiente) está en [PROGRESO.md](PROGRESO.md).

Desde la 0.6:
- **La arena es la completa:** ríos, caminos, pantanos, ruinas, poblados, cuevas y manantiales con nombre. Hay
  regiones que se descubren al llegar y un ciclo de día y noche que cambia lo que se ve.
- **El mapa es el ilustrado:** relieve sombreado, curvas de nivel y modo holograma.
- **En el mapa ya no va la foto:** cada participante es un personaje animado.
- **Los bots piensan:** van al Obelisco o se apartan según su carácter, exploran, acechan a quien creen poder
  vencer y huyen de quien les supera. Ven lo mismo que vería un humano.

Desde la 0.6.1 (pase visual):
- **El mapa ya no parece un mosaico con pegatinas:** suelo continuo, orillas, ríos y caminos curvos, objetos
  repartidos sin rejilla con la misma luz y sombras, nítido a cualquier zoom, y luces de noche.
- **Personajes nuevos** y pestaña **Apariencia** en el editor (piel, peinado, ropa, complementos, complexión).
- Los objetos del mapa están preparados para sprites pintados con SpriteCook (hojas ya generadas, falta
  descargarlas a `public/map/`).

Desde la 0.6.2 (cierre de la fase 6):
- **Los bots hablan:** frases cortas según su carácter y lo que pasa (al empezar, al acechar o huir de
  alguien, al anochecer, al caer otro, al ganar), en un bocadillo sobre su cabeza y en el registro. Solo las
  oye quien los ve y, con el chat de partida desactivado, se callan.
- **El estilo de juego cuenta:** el cazador acecha más, el superviviente se esconde y espera, el saqueador
  corre al Obelisco y explora.
- **Juego limpio:** contra un humano, un bot ya no usa su build secreta para calcular si le gana.
- **Sin tirón al empezar:** la IA baja de 1,8 a 0,8 ms de media por tick, y el arranque de cada partida, de
  hasta 73 ms a 16 ms como mucho.
- **Los bots no van a las GPU de los clientes:** medido, el servidor va sobrado. El GDD (§13) dice cuándo
  convendría retomarlo.

Desde la 0.6.3 (cierre de la fase 7):
- **Personajes en ocho rumbos:** vistas de 3/4 de frente y de espaldas además de frente, lado y espalda. Trepan
  en las montañas y, si alguien cae delante de ti, la caída se ve y queda tumbado y en gris.
- **Tarjeta del participante:** toca a alguien en el mapa o en la lista de participantes. Dice quién es, cómo
  está y dónde está para ti (casillas y tiempo, o desde cuándo no lo ves), con «Ir hacia aquí». En el móvil
  sale como hoja abajo.
- **Ruta y tiempo antes de moverte:** con ratón, al pasar por encima; con el dedo, el primer toque la enseña y
  el segundo (o «Ir») va. Es el mismo cálculo que hace el servidor.
- **«Visto por última vez»:** quien sale de tu vista deja una marca con su nombre y desde cuándo, que se apaga
  en dos minutos.
- **Mapa mucho más ligero sin GPU:** con 24 personajes (8 de ellos caídos), de noche y con niebla, el mapa no
  llegaba a 3 fotogramas por segundo: el gris de los caídos se hacía con un filtro que sin GPU cuesta muchísimo.
  Sin ese filtro, el resto de medidas llevan el móvil de 11 a 45–50 fotogramas por segundo y el escritorio de
  16 a unos 34, con la CPU 4 veces más lenta. PixiJS no hace falta (GDD §18).
- **Teclado y contraste:** la lista de participantes se recorre con el teclado y abre la tarjeta; el texto de la
  tarjeta pasa de 4,5:1 sobre cualquier terreno.

Desde la 0.6.4 (revisión y rendimiento):
- **El mapa va a 60 fps** sin GPU en un equipo normal (escritorio y móvil). El cuello de botella era la
  cabecera difuminada y una capa de grano encima de toda la pantalla, no el dibujo del mapa. Los «30 fps» de
  antes eran de la prueba E2E con los dos jugadores dibujando a la vez en el mismo Chrome.
- **Integración continua** en GitHub: tipos, pruebas, build y E2E en cada subida y en cada PR.
- La prueba E2E vuelve a pasar (se había quedado con los avisos de antes de la fase 7).
- Los nombres de los lugares ya no viajan en los datos antes de descubrirlos.
- Montañas en macizos según la altura, y en el móvil el aviso y los rótulos ya no se pisan.

Desde la 0.7 (fase 8):
- **Se sobrevive:** salud, energía, agua y comida, con estados (sangrando, envenenado, enfermo, sediento,
  hambriento, exhausto…). La sed y el hambre no matan de golpe: avisan y luego quitan salud poco a poco.
- **Se busca y se fabrica:** botín por terreno, por lugar y en el alijo del Obelisco; inventario de 8 huecos
  (+4 con mochila) y peso; 14 recetas; beber en orillas, ríos y manantiales.
- **Se pelea:** atacar (si está lejos, vas a por él), rondas cada 2,5 s con tus elecciones o tu estrategia,
  apoyos de los aliados, huida, tregua, emboscadas; quien cae deja sus cosas en el suelo.
- **Se pacta y se traiciona:** alianzas de hasta 3 con visión compartida y chat privado; reputación pública;
  las traiciones se anuncian a todos y dan Sed de venganza.
- **Los bots lo usan todo:** buscan, beben, comen, fabrican, se equipan, pelean, se alían y traicionan.
- **En pantalla:** medidores y acciones del sitio, inventario con recetas, panel de combate, propuestas de
  alianza, acciones en la tarjeta y, en el mapa, objetos del suelo, cajas del alijo, golpes y barras de salud.

Desde la 0.8 (fase 9):
- **La partida avanza por etapas:** estallido, desarrollo, intensificación y final, anunciadas y a la vista;
  al final escasean los recursos.
- **Zona segura:** cinco cierres con aviso de 30 s y el siguiente círculo marcado en el mapa; fuera se pierde
  salud. Un derrumbe final evita las partidas eternas.
- **El Director de los Arquitectos:** 15 eventos (suministros, desafíos, niebla, eclipse, calor, helada,
  tormenta con rayos, incendio que deja ceniza, lluvia, clemencia, el Ojo, recompensa por el líder,
  anti-acampada, Silencio…), más convergencia cuando hay calma y respiro tras una caída. Avisos de 10 s y tope
  del 35 % de la salud por minuto.
- **Opciones de sala que ya cuentan:** zona, intensidad de eventos, equipo inicial y tamaño de alianza.
- **Los bots lo entienden:** vuelven a la zona, esquivan rayos y fuego y van a por las cajas.
- Las partidas de 16 bots en Estándar ya terminan solas (20–34 min en las simulaciones).

Desde la 0.8.1 (fases 8 y 9 completas):
- **Fuego y frío:** se enciende con madera y yesca; da calor, luz y deja cocinar, pero su humo se ve a 25 casillas.
  De noche en la montaña o con helada se pasa frío. Estados nuevos: quemado, aturdido, fractura, frío, pánico y
  atrapado.
- **Trampas, refugio y objetos especiales:** trampas de lazo y de pinchos (solo las ves tú y tu alianza, o quien
  las descubre al buscar), refugio, antorcha, bengala, bomba de humo (también para escapar de un combate) y
  explosivo.
- **Tratos:** pactos de no agresión (romperlos se sabe), trueques atómicos, contar lo que sabes, robar (a un
  aliado es traición) e historial de relaciones en la tarjeta de cada uno.
- **Combates de más de dos:** duelos simultáneos; los que sobran flanquean y toman el relevo.
- **Favor del público y mecenas:** el favor con todas sus fuentes, envíos en dron a los 20 s y el mercado negro a
  mitad de favor. Objetivos secretos y misiones con premio. Victoria de distrito.
- **Los 32 eventos del Director:** bestias, inundación, marea, derrumbe, temblor con cueva, minas, sector
  sellado, mercado negro, rumor, dilema, tregua forzada, misión, lluvia de ceniza, intercambio forzoso, espejismo,
  noche eterna y lotería del favor, además de los 15 de la 0.8.
- **En pantalla:** panel de favor, chat de partida y de espectadores (no había chat en la pantalla de la
  partida), medidores encima del mapa en el móvil, el mapa siempre a la vista en escritorio y todo lo nuevo dibujado
  en el mapa: fuegos con humo y luz, trampas, refugios, bestias, minas, dron, explosiones, agua desbordada, rocas y
  ceniza con bordes orgánicos, y el sector sellado.

Desde la 0.9.0 (fase 10):
- **Pantalla final de verdad:** ganador con su foto de victoria, logros nuevos, momentos destacados (primera
  sangre, la mayor traición, la alianza más larga, la huida más ajustada, más daño y más bajas), clasificación con
  todas las estadísticas (tiempo, bajas, daño hecho y recibido, combates, objetos encontrados y fabricados,
  alianzas y traiciones, favor, distancia, regiones y objetivo secreto) y cronología que se filtra por tipo y por
  participante.
- **Historial** (`/historial`): totales, récords, partidas con su página de resultados (`/partidas/:id`), los
  12 logros y las **relaciones entre partidas** (con quién te has aliado, quién te ha traicionado o eliminado).
- **Logros con piezas:** cada uno desbloquea una pieza de apariencia (corona, velo, laurel, yelmo, antifaz, gafas
  de taller, brazalete, brújula, collar de colmillos, insignia, medalla y pintura de sangre).
- **Administración** (`/admin`): resumen del servidor, usuarios (rol, desactivar y reactivar), salas (cerrarlas)
  y últimas partidas.
- **Editor de apariencia ampliado:** cara (forma, ojos y su color, cejas, nariz, boca, orejas, arrugas), barba,
  bigote, marcas con posición libre, tocados, gafas, guantes, joyas y poses de presentación y de victoria. Se ven
  en el camafeo y en el mapa. Los bots nuevos llevan complementos según su semilla.
- **Crear desde una foto** (sin GPU): toma de una foto de tu biblioteca la piel, el color y el largo del pelo y la
  barba.
- **Bots:** ya no se quedan tirando y recogiendo lo mismo una y otra vez (lo destapó contar lo encontrado).

Desde la 0.9.1 (cierre de las fases 6 y 10):
- **La GPU del navegador:** los modelos se bajan a la VM al instalar (`npm run models`, unos 3,4 GB) y se sirven en
  `/models/`. Con ellos, **«Crear desde una foto» lee la cara con un modelo** (puntos de la cara dibujados sobre la
  foto, forma, ojos, cejas, nariz, boca, orejas, pelo, barba, gafas, gorro y joyas), el **retrato pintado** se
  guarda como una foto más y se **generan piezas nuevas** (marca de la cara o emblema del pecho) con SD-Turbo desde
  una descripción, controladas y guardadas en el servidor.
- **Los bots hablan con frases nuevas** si alguien de la sala presta su GPU: un modelo de lenguaje pequeño escribe
  frases según su carácter y la situación, sin saber nada de la partida, y el servidor las comprueba. La red de
  decisión Experto no se lleva al anfitrión: se ha decidido así (GDD §13).
- **Gesto de burla** en la partida (6 gestos): lo ven quienes te ven y no cambia nada; los bots provocadores se
  burlan a veces de quien huye o cae.
- **Editor:** pelo con largo y volumen continuos, raya, flequillo y mechas; piel, complexión, hombros, piernas y
  estatura con deslizadores continuos; 11 cortes de ropa.
- **Resultados:** la cronología en el mapa de la partida (dónde pasó cada cosa).
- **Administración:** «Ver más» en la lista de usuarios, de 50 en 50.

Desde la 0.9.2 (mejoras de juego):
- **Móvil:** las acciones van encima del mapa, en una barra abajo (combate, propuestas, lo que estás haciendo y las
  acciones del sitio): ya no hay que bajar.
- **Rutas:** rodean las trampas y minas ajenas que conoces (también las de los bots).
- **Bestias:** buscan camino hasta su presa; un lago ya no las deja atascadas en la orilla.
- **Bots que negocian:** más pactos (también entre iguales), proponen trueques, se acercan a negociar con aliados y
  regatean.
- **Piezas:** también gafas y tocados; y si tu equipo no puede generarlas, se las encargas a quien preste su GPU en
  la sala.
- **Corregido:** el evento Dilema a veces no atrapaba a nadie y tiraba la partida.

Desde la 0.9.3 (auditoría de diversión):
- **Tres modos de visibilidad:** Arena abierta, Información parcial (por defecto: aliados y cercanos, más rumores de
  dónde anda cada uno y ruidos de combates y búsquedas) y Niebla de guerra. Explorar un sitio cuenta lo que se ve
  desde allí.
- **Lo más urgente:** los medidores dicen qué problema corre más prisa y qué hacer. El inventario aconseja (equipar
  lo mejor, qué tirar, primero las recetas que ya puedes hacer).
- **Bots con memoria:** recuerdan quién les salvó, les robó o les traicionó, y lo tienen en cuenta.
- **Solo puede quedar uno:** si los últimos son una alianza, se disuelve al minuto.
- **Los caídos siguen jugando:** pronósticos (quién gana, quién cae el siguiente) con aciertos en los resultados, y
  una cámara que sigue a alguien o busca la acción.
- **Medir la diversión:** encuesta de cinco preguntas al terminar, métricas por jugador (primer encuentro, tiempo
  parado, búsquedas, tiempo mirando) y pestaña «Diversión» en la administración; `npm run simular` juega partidas
  enteras de bots y escribe `docs/PARTIDAS.md`. El GDD vuelve a cuadrar con el código (ritmos, sed, hambre, ronda).

Código: [github.com/Aremanky/juego-web-juegos-del-hambre](https://github.com/Aremanky/juego-web-juegos-del-hambre).

## Avance por fase

| Fase | Contenido | Peso | Avance | Barra |
|---|---|---|---|---|
| 1 | Entorno, experiencia y mecánicas (GDD) | 4 % | **100 %** | ██████████ |
| 2 | Arquitectura, estructura e infraestructura | 6 % | **95 %** | █████████▌ |
| 3 | Usuarios, salas, lobby, personajes, fotos persistentes | 11 % | **100 %** | ██████████ |
| 4 | Motor multijugador y sincronización de partida | 11 % | **100 %** | ██████████ |
| 5 | Estadísticas, habilidades y reparto de puntos | 6 % | **100 %** | ██████████ |
| 6 | Bots autónomos (IA en el servidor y en la GPU del anfitrión) | 11 % | **98 %** | █████████▊ |
| 7 | Mapa ilustrado, personajes animados, movimiento y exploración | 14 % | **100 %** | ██████████ |
| 8 | Recursos, combates, alianzas y traiciones | 11 % | **100 %** | ██████████ |
| 9 | Eventos dinámicos y progresión | 6 % | **100 %** | ██████████ |
| 10 | Interfaz completa, personalización amplia y personaje desde foto | 13 % | **98 %** | █████████▊ |
| 11 | Pruebas completas, optimización y errores | 4 % | 65 % | ██████▌░░░ |
| 12 | Despliegue definitivo en Proxmox | 3 % | 60 % | ██████░░░░ |

Los pesos se recalcularon en esta sesión al ampliar el alcance de las fases 7 y 10 (personajes animados,
personalización amplia, personaje desde foto y GPU del anfitrión).

Notas de reparto:
- **F6 (98 %)**: hecho todo lo de la fase:
  - utility AI con personalidad, dificultad y estilo de juego;
  - percepción igual a la de un humano, memoria que se olvida y estimaciones sin builds secretas;
  - estimación de combates con el motor real, sin tirón al empezar;
  - las decisiones de la arena actual;
  - frases por personalidad y situación, con bocadillos;
  - piloto automático para desconectados;
  - desde la 0.7, comer, beber, buscar, fabricar, equiparse, curarse, atacar, aliarse y traicionar, con
    las frases de todas las situaciones.

  Repartir los bots entre las GPU de los clientes se ha descartado con medidas. En la 0.9.1, el modelo de lenguaje
  en la GPU del anfitrión (frases nuevas, comprobadas en el servidor). La red de decisión Experto en el anfitrión se
  ha descartado por juego limpio y reproducibilidad (GDD §13). Falta comprobar el modelo de verdad en un navegador
  con WebGPU (aquí, con uno falso de la misma API).
- **F8 (100 %)**: supervivencia con todos los estados, botín, inventario, las 20 recetas, fuego, trampas,
  refugio y objetos especiales, combates de más de dos con duelos simultáneos, alianzas, pactos, trueques,
  información, robo, reputación, traiciones, historial de relaciones de la partida y chat de alianza y de
  espectadores, en el motor, el servidor y la interfaz, y la IA los usa. El historial entre partidas es de la
  fase 10 (resultados e historial).
- **F9 (100 %)**: etapas, zona segura con derrumbe final, Director con presupuesto por intensidad, calma y
  respiro, los 32 eventos del GDD con sus reglas contra la injusticia, objetivos secretos, favor, mecenas y
  mercado negro, victoria de distrito, opciones de sala y bots que lo tienen todo en cuenta.
- **F10 (98 %)**: resultados con momentos, cronología y su mapa, historial con relaciones entre partidas, logros
  con piezas, administración con «Ver más», editor ampliado (cara, vello, marcas, complementos, poses, gesto de
  burla, pelo paramétrico con mechas, deslizadores continuos y 11 cortes de ropa), personaje desde una foto con y
  sin GPU (puntos de la cara, rasgos, retrato pintado y piezas generadas: marcas, emblemas, gafas y tocados), piezas
  encargadas a quien presta su GPU en la sala y, en el móvil, las acciones encima del mapa. Falta comprobar los
  modelos de verdad en un navegador con WebGPU.
- **F7 (100 %)**: generador completo, regiones y exploración, día y noche con efecto en la visión, mapa
  ilustrado (rehecho en la 0.6.1), holograma, personajes animados en ocho rumbos con trepar y caer, tarjeta
  del participante, ruta y tiempo antes de moverse, «visto por última vez» y el dibujo abaratado con medidas
  (sin PixiJS). Las animaciones y estados de las acciones (atacar, buscar, fabricar, herido, oculto) y la
  salud y las alianzas en la tarjeta llegaron con la fase 8 (0.7); los cambios del mapa por eventos y sus
  capas son de la 9.

## Funcionalidades completadas (probadas)

**Auditoría de diversión (0.9.3)**
- Visibilidad `visible` · `parcial` · `niebla` (parcial por defecto); rumores cada 2 min por sector, ruidos de 20 s,
  información al descubrir una región y bestias solo de cerca en la parcial (`hearsay.ts`).
- «Lo más urgente» (`urgentAdvice`) en los medidores y en la barra del móvil; inventario con «Ponerte lo mejor»,
  «Tirarlo», recetas listas primero y «Sirve para».
- Memoria social de los bots (`bondOf`): pesa en alianzas, pactos, trueques, presa y traición; apertura del
  Obelisco según lo que valen para pelear.
- Pronósticos de quien mira (`predictions.ts`, `match:predict`), «Pronósticos de la grada» en los resultados y
  cámara de quien mira (seguir a alguien o «la acción»).
- «Solo puede quedar uno» (`finale.ts`): aviso, disolución al minuto, sin alianzas ni pactos nuevos.
- Métricas por humano en el resumen, encuesta (`match_feedback`, migración 0004, `/api/matches/:id/feedback`) y
  pestaña «Diversión» (`/api/admin/feedback`, últimas 100 partidas, cuántos repiten).
- Simulador de partidas completas (`npm run simular` → `docs/PARTIDAS.md`), con eventos y finales contados.
- GDD 1.4: ritmos, sed, hambre y ventana de ronda como en el código; los tres modos; lo medido.

**Mejoras de juego y GPU (0.9.2)**
- Rutas con peligros: `hazardsFor` (servidor) y `hazardCells` (cliente) con la misma regla que lo que se ve; el A*
  les suma 25 de coste; también al perseguir, al huir y en los bots.
- Bestias con A* propio (sin agua, río ni cumbres; 1 500 casillas como mucho) recalculado cada segundo.
- Bots: pactos entre iguales, trueques sin ver mochilas, acercarse a negociar con amigos, regateo y trueques entre
  amigos aunque pierdan un poco. Medido en 4 partidas de 16 bots: pactos de 4 a 23, propuestas de trueque de 0 a 28.
- Barra de acciones del móvil (`MobileDock`) con `PlaceActions` y `CombatChoices` compartidos con el panel.
- Piezas: ranuras `gafas` y `tocado` (máscaras, figura y camafeo), `piecePrompt` y `wearDecal` compartidos.
- Broker con dos tipos de trabajo (frases y piezas) y encargo de piezas por `compute:piece`, guardadas con
  `PieceService.create` y avisadas con `compute:pieceDone`.
- Corregido el Dilema (sorteo dentro de `find`), con una prueba que fallaba antes.

**Fases 6 y 10 (0.9.1)**
- Modelos de la GPU: catálogo con versión fija, tamaño, sha256 y licencia de cada archivo
  (`packages/shared/src/gpu/models.ts`); `npm run models` los baja con comprobación y reanuda lo que falte; el
  servidor los sirve en `/models/` solo con sesión y con caché larga.
- En el navegador: capacidad del equipo (WebGPU, f16, búfer, memoria) y modo por trabajo; worker con el modelo de
  partes de la cara, AnimeGANv2 y SD-Turbo (planificador y paso único comprobados con números de referencia),
  puntos y rasgos de la cara desde la segmentación y control de las piezas (recorte, paleta, cobertura, bordes).
- Piezas generadas: tabla `generated_pieces` (migración 0003), PNG comprobado con sharp (tamaño de la ranura y
  transparencia), hasta 24 por usuario, solo su dueño las pone o las borra; los bots no las llevan.
- Frases de los bots en la GPU del anfitrión: `ComputeBroker` por sala (cola, plazos, reintentos y abandono tras 3
  fallos), comprobación de cada frase en el servidor y repertorio en el motor sin tocar el azar de la partida.
- Gesto de burla como acción del motor (`burla`), con espera, sin delatar al escondido, avisos solo para quien lo ve
  y burla de los bots tras un combate con su propia tirada.
- Editor: Look con valores continuos compatible con el anterior (la figura y el camafeo por defecto, idénticos
  píxel a píxel), pelo paramétrico, mechas y 11 cortes en el mapa y en el camafeo.
- Cronología con sitio de cada entrada y tamaño del mapa en el resumen; mapa de resultados con marcas.
- Administración: lista de usuarios paginada (`more`) con «Ver más».
- La CI de la 0.9.0 en `main` falló en 3 pruebas de administración (y por eso no llegó a la build ni a la E2E):
  las partidas y victorias de cada usuario salían a 0 (Drizzle escribe sin tabla las columnas de una consulta de una
  sola tabla, y en la subconsulta `id` era el de `matches`; comprobado y corregido en PostgreSQL 16), y la prueba
  llamaba con GET a rutas POST. Corregido en la 0.9.1.

**Fase 10 (0.9.0)**
- Estadísticas en el motor (daño, combates, encontrado, fabricado, alianzas, distancia, huidas y fidelidad) y
  resumen de la partida (`summarizeMatch`) con momentos y cronología, calculado del registro que ya se guardaba.
- Al terminar, el servidor guarda el resumen (`matches.summary`) y las estadísticas de cada participante
  (`match_participants.stats`), concede los logros (`user_achievements`) y lo sirve en
  `GET /api/matches/:id/summary`; si un reinicio lo impidió, lo calcula al pedirlo.
- `GET /api/history` y `/api/achievements`; relaciones entre partidas con los resúmenes de las últimas 200.
- Administración: `/api/admin/*` con un administrador que no puede quitarse el rol ni desactivarse, y siempre
  queda alguno; cerrar una sala con partida la termina sin ganador.
- Look v2 compatible con el de la 0.6.1; las piezas de logros se rechazan en plantillas de quien no las tiene y se
  quitan de los bots.

**Fases 8 y 9 completas (0.8.1)**
- Fuego de campamento (calor, luz, cocinar y hervir; humo a 25 casillas; la lluvia lo apaga salvo bajo un
  refugio) y frío de noche en altura o con helada. Estados con hora de fin: quemado, aturdido, fractura, frío,
  pánico y atrapado.
- Trampas de lazo y de pinchos (máximo 2, o 3 con Trampero), refugio, antorcha, bengala, bomba de humo y
  explosivo; buscar descubre trampas y minas. 60 objetos y 20 recetas.
- Pactos de 5, 10 o 15 min, trueques atómicos, contar lo que sabes, robar y liberar; historial de relaciones de
  la partida (público, propio y de la alianza).
- Combates de dos bandos con varios duelos a la vez, flanqueo y relevo.
- Favor con todas sus fuentes, mecenas por dron, mercado negro, objetivos secretos, misiones y victoria de distrito.
- Los 32 eventos del GDD, con inundaciones y derrumbes que cambian las rutas (las mismas en el servidor y en la
  vista previa del cliente).
- Chat de partida y de espectadores, panel de favor, medidores sobre el mapa en el móvil y todo lo nuevo en el mapa.

**Recursos, combates y alianzas (0.7, fase 8)**
- Medidores de salud, energía, agua y comida con estados y daño gradual; descansar, vigilar y esconderse.
- Buscar por terreno (agota la zona 5 min), investigar lugares con existencias y el alijo del Obelisco.
- Inventario con huecos, mochila y peso; usar, equipar, tirar, recoger y dar; 14 recetas atómicas.
- Combate en la partida por rondas: elecciones o estrategia, sorpresa, apoyos y relevo, huida, tregua,
  munición, veneno y botiquines; al caer, el botín queda en el suelo.
- Alianzas secretas con visión compartida, defensa automática y chat privado; reputación y traiciones
  anunciadas con Sed de venganza.
- Bots que lo usan todo con la misma intención que un humano (`match:act`).

**Cuentas, fotos y personajes**
- Registro e inicio de sesión, sesión recordada 30 días, cierre de sesiones, cambio de nombre y contraseña,
  código de registro opcional; el primer usuario es administrador.
- Biblioteca de fotos en el servidor: subida con normalización, recorte circular no destructivo, versiones de
  512 y 160 px, miniatura, etiquetas, predeterminada, borrado y límites.
- Personajes: 7 atributos con coste creciente, 16 habilidades, 10 rasgos, 7 defectos, 12 distritos,
  8 arquetipos, identidad, estrategia de piloto automático y plantillas reutilizables.

**Estadísticas en juego (fase 5)**
- Desglose de cada estadística en el editor y efectos según la situación de cada build.
- Ventajas de distrito por terreno en el movimiento y visión según el terreno, de día y de noche.
- Motor de combate por rondas, catálogo de armas y protecciones, detección de ocultos.
- Simulador de equilibrio (`npm run balance`): arquetipos entre ×0,84 y ×1,16 de la media.
- Prueba de fuerza en el editor, en un worker. Números en formato español.

**Salas, lobby y partida (fases 3 y 4)**
- Salas con configuración completa, código o enlace, tablero de 12 × 2 plazas, bots que añade cualquiera,
  anfitrión, reconexión, varios dispositivos, chat y recuperación tras reiniciar.
- Inicio automático o forzado, sobrevuelo de la arena, presentación y cuenta atrás.
- Mover con un toque, niebla de guerra opcional, pausa por votación y políticas de desconexión.
- Abandono, clasificación, ganador, instantáneas cada 10 s y recuperación en pausa.
- Probada con 24 humanos: tick p95 de 4,22 ms y 10,65 KB/s por jugador (`docs/LOAD.md`, 0.8.1).

**Bots con IA (fase 6)**
- Deciden entre ir al Obelisco al empezar, explorar la región sin descubrir más cercana, acechar a quien
  creen poder vencer, huir hacia cobertura de quien les supera, esconderse y esperar.
- Personalidad (agresivo, cauteloso, explorador…) y dificultad: ruido en la decisión, cada cuánto piensan,
  cuánto recuerdan y lo bien que estiman un combate (de 4 a 30 simulaciones, con terreno en Difícil y
  Experto).
- Juego limpio: perciben lo mismo que un humano en su asiento (visión por terreno y noche, niebla) y solo
  recuerdan lo que han visto.
- Usan las mismas órdenes que un humano, validadas igual.
- El piloto automático de un humano desconectado usa la misma IA con su estrategia. Con «a cubierto», solo
  busca dónde esconderse.
- El estilo de juego modula sus decisiones: el cazador acecha más, el superviviente se esconde y espera, el
  saqueador corre al Obelisco y explora.
- Contra un humano estiman con una build supuesta (la media con su distrito), nunca con la suya secreta.
- Hablan según su carácter y lo que pasa, en bocadillos sobre su cabeza y en el registro. Solo los oye quien
  los ve (y, si nombran a alguien, quien también le ve); con el chat de partida desactivado, se callan. Los
  bocadillos no se pisan ni tapan caras.
- Coste medido con 23 bots en el mapa grande: 0,8 ms de media por tick, p95 3,5 ms, p99 6,9 ms; arranque de
  cada partida, 16 ms como mucho.

**Arena completa (fase 7, cerrada en la 0.6.3)**
- Personajes en ocho rumbos (cinco vistas dibujadas y tres en espejo), trepar en montaña y cumbre, y caída
  de 700 ms con los caídos en gris (sin animación con «reducir movimiento»).
- Tarjeta del participante desde el mapa o la lista (retrato, distrito, humano o bot, estado si dice algo,
  dónde está para ti e «Ir hacia aquí»), como diálogo no modal: foco al abrir, Esc y vuelta del foco.
- Ruta y tiempo previstos antes de moverse (ratón al pasar; dedo con dos toques o el botón «Ir»), con el
  mismo `planRoute` que el servidor y aviso si está demasiado lejos.
- «Visto por última vez» en el cliente: marca con nombre y «hace …» que se apaga en dos minutos.
- Dibujo más ligero sin GPU: gris sin filtro, terreno sin escalar (zoom en reposo en píxeles enteros por
  casilla), niebla en recorte, figuras guardadas como imagen por fotograma y densidad que baja sola si los
  fotogramas van lentos.
- Generador por semilla con relieve, lagos, pantanos, 2–3 ríos que bajan de manantiales de montaña,
  6–10 puntos de interés con nombre y caminos desde la explanada, con vados en los ríos.
- Regiones con el nombre de su punto de interés. Al entrar en una se descubre: aparece su nombre en tu mapa y
  «Has llegado a…» solo te lo dice a ti. El panel lleva la cuenta de lo descubierto.
- Día y noche por ritmo de sala (8 + 4 min en Estándar): de noche se ve menos (×0,6 con las ventajas de cada
  personaje), el mapa se oscurece y un reloj indica cuánto falta para el cambio.
- Mapa ilustrado (rehecho en la 0.6.1), pintado por bloques a la resolución del zoom:
  - suelo continuo con bordes de bioma naturales y relieve sombreado;
  - orillas con espuma, ríos que se ensanchan y caminos curvos, explanada empedrada;
  - árboles, coníferas, rocas, montañas y juncos sin rejilla; casas con pozo, ruinas, cuevas, manantiales y
    braseros; todo con la misma luz y sombras al sureste;
  - Obelisco con brasa y pavesas; de noche, ventanas, braseros y brasa encendidos;
  - rótulos con halo de los lugares conocidos.
  
  El botón «Holograma» cambia a curvas turquesas con la retícula de sectores A–L por 1–12.
- Personajes animados en lugar de la foto:
  - figura de proporciones de juego con sombreado y contorno, vistas de frente, espalda y lado;
  - reposo, andar, correr, nadar, agacharse en la maleza, caído y celebración;
  - anillo del color del jugador, punteado si va con piloto automático;
  - apariencia elegida en la pestaña Apariencia del editor (o derivada del retrato).
- 60 fps en el banco del mapa sin GPU (0.6.4): ver «Rendimiento del mapa» en las pruebas.

**Interfaz e infraestructura**
- Identidad visual «Ceniza y cristal» en todas las pantallas; revisiones anti-IA sin señales.
- Monorepo (shared, engine, server, web), systemd, copias, actualizaciones con vuelta atrás, Caddy, Nginx y
  cloudflared.

## Pruebas ejecutadas (resultado real, última ejecución)

| Suite | Resultado | Cubre |
|---|---|---|
| Unitarias (`packages/shared`) | **66/66 ✔** (0.9.3) | 0.9.3: modos de visibilidad y sectores, lo más urgente, mejor equipo y lo que sobra, encuesta (validación y agregado). 0.9.2: ranuras de piezas, indicación para el modelo y una de gafas y de tocado. 0.9.1: catálogo de modelos (versiones, tamaños y grupos), comprobación de las frases del modelo, piel y pelo continuos. 0.9.0: los 12 logros y sus umbrales (también con victoria de distrito), piezas bloqueadas y bots sin ellas, Look v2 con sus límites, relaciones entre partidas. Antes: reglas de personaje, efectos según la situación, desglose idéntico al motor; apariencia elegida y camafeo; catálogo de frases y su reparto |
| Motor (`packages/engine`) | **144/144 ✔** (0.9.3) | 0.9.3: tres modos de visibilidad (radios de día y de noche, rumores, ruidos), memoria social de los bots, pronósticos (quién puede, resolución y resumen), métricas por humano y «Solo puede quedar uno». 0.9.2: A* que rodea casillas (y pasa si es el único camino), peligros iguales en servidor y cliente, una orden que no pisa una trampa conocida, bestia que rodea un lago, regateo entre bots, bots que pactan y terminan la partida, y el Dilema que ya no se cae. 0.9.1: gesto de burla (espera, escondido, a quién llega, bots tras un combate sin cambiar la partida), repertorio de frases del modelo sin cambiar la partida y sitios de la cronología. 0.9.0: daño de cada golpe y combates de un duelo, encontrar, fabricar y la distancia andada, la traición con lo que duraba la alianza y la fidelidad, una partida entera de bots resumida (puestos, tiempos, cronología ordenada, primera sangre y bajas que cuadran con el registro) y una partida de la 0.8 que se resume sin estadísticas ni momentos inventados. 0.8.1: fuego, cocina y lluvia, frío, refugio, trampas que solo ve su alianza y se descubren al buscar, humo para escapar, bengala, explosivo con su baja, antorcha, pactos rotos y cumplidos, trueque atómico, información, robo a un aliado como traición, dos contra dos y tres contra uno con relevo, primera sangre y mecenas, objetivos, victoria de distrito, los 17 eventos nuevos (16 lanzados en la prueba), derrumbe que corta rutas, bestias, tregua forzada, noche eterna, dilema y una partida de bots con todo, determinista. Fase 9: zona anidada, determinista y según la sala, centro oculto hasta el aviso, tope del 35 % por minuto con zona y rayos a la vez, etapas, suministros, avisos de 10 s, el Ojo y la niebla, incendio y lluvia, rayos y Distrito V, Silencio, kit y tamaño de alianza, bots que vuelven a la zona y 16 bots que terminan la partida antes de 50 min. Fase 8: medidores y muerte por sed, vendas y descanso, recetas alcanzables con lo que da la arena, huecos y peso, buscar y agotar, alijo, fabricar atómico e interrumpible, beber, suelo, combate con caída y botín, huida y tregua, persecución, alianza con visión compartida y traición, respuesta de los bots, escondidos, partida de bots completa y determinista, partidas guardadas antes de la 0.7. Antes: generador, día y noche, exploración (en la 0.6.4, también que el nombre de un lugar solo viaja a quien lo ha descubierto), IA y su presupuesto por partida, frases, ruta prevista igual a la del servidor, combate y equilibrio |
| Cliente (`apps/web`) | **106/106 ✔** (0.9.3) | 0.9.3: cámara de quien mira (a quién sigue y la acción). 0.9.2: la ruta prevista rodea las trampas ajenas y no las de tu alianza; máscaras de gafas y tocado. 0.9.1: puntos y rasgos de la cara desde una segmentación sintética, planificador de SD-Turbo y medio flotante, control de piezas, modo por equipo, marcas del mapa de resultados, figura por defecto idéntica y poses de burla. 0.9.0: formato de tiempos y filtro de la cronología; personaje desde una foto (piel, pelo largo o corto, rapado y barba en retratos sintéticos). Antes: rumbos, vistas de 3/4 y espejo, caídas, selección bajo el dedo, «visto por última vez», tarjeta, ruta prevista, niebla, bocadillos y densidad adaptativa (en la 0.6.4, que baje por debajo de ~50 fps y llegue a 0,75 en pantallas de densidad 1) |
| Integración (`apps/server`, PostgreSQL real) | **52/52 ✔** (0.8.1) + 8 de la 0.9.0, 5 de la 0.9.1, 1 de la 0.9.2 y 1 de la 0.9.3 sin ejecutar aquí; el broker, **5/5 ✔** (sin base de datos) | 0.9.3: encuesta (quién responde, validación, cambiar la respuesta y agregado de la administración) y pronósticos por el socket (el vivo no puede, el caído sí); la migración 0004 se ha aplicado a mano en PostgreSQL 16. 0.9.2: encargar una pieza por el socket, que quien presta la genere y se guarde para quien la pidió; el broker, piezas antes que frases, reintento y aviso. 0.9.1 (`test/gpu.test.ts` y `match.test.ts`, las ejecuta la CI): modelos solo con sesión, piezas (tamaño, transparencia, límite, dueño y bots sin ellas), burla por el socket; el broker: reparto, plazos y frases comprobadas. 0.9.0 (`test/history.test.ts`, las ejecuta la CI): resumen y logros al terminar, quién puede ver los resultados, historial con la relación con el rival, pieza de logro rechazada, administración (permisos, rol, desactivar y reactivar, cerrar una sala). 0.8.1: pacto por el socket, trampa que solo ve su dueño, mecenas y chat de espectadores que no llega a los vivos. Fase 9: zona y etapa en la instantánea, eventos repartidos a todos, Silencio que bloquea el chat de sala. Fase 8 por el socket: buscar en el alijo (aviso solo para su dueño), equipar, atacar, combate visible para el otro, moverse bloqueado en combate, tregua, alianza y chat de alianza. Antes: salas, partida, niebla, pausa, reconexión, arena con bots, frases repartidas solo a quien ve al bot y movimiento solo para su dueño |
| Carga (`npm run load`, 30 s) | **✔** (0.8.1) | 24 humanos, mapa grande con niebla: tick p95 4,22 ms, respuesta p95 7 ms, 10,65 KB/s por jugador (la vista propia trae medidores, inventario, catálogo de mecenas, objetivo e historial) |
| Extremo a extremo (Chrome real) | **1/1 ✔** (0.8.1) | Del registro a la partida en escritorio y móvil, con el mapa, la apariencia, el reloj de día, el holograma, la noche, la etapa de la partida, los medidores, descansar, las 20 recetas, el panel de favor con el objetivo secreto, el chat, los medidores sobre el mapa en el móvil y el chat de espectadores al abandonar (con los bots en pacífico para que nadie caiga antes de tiempo), y los fps de cada jugador con la página del otro congelada (en la última ejecución, 48,1 en escritorio y 47,2 en móvil; 39–60 según la ejecución: la máquina de pruebas tiene 2 núcleos y también ejecuta el servidor y los bots; con un solo jugador en la máquina, 54–60) |
| Compilación y tipos | ✔ (0.8.1) | `tsc` en los 4 paquetes con `noUnusedLocals` y `noUnusedParameters`, build de servidor y web |
| Rendimiento del mapa (banco: Chrome sin GPU, 24 personajes con 8 caídos, noche, niebla y bocadillos) | **✔** (0.6.4; en la 0.8, la escena con zona, tormenta, fuego y marcas va a 60 fps con 12 personajes; en la 0.8.1, con todos los objetos nuevos, agua, rocas y ceniza, 59 de día y de noche y 60 en móvil) | CPU normal: 60 fps en escritorio 1280×720 y en móvil 390×844. CPU 4 veces más lenta, ya asentado: 57 en escritorio (densidad 0,75) y 60 en móvil (densidad 1) |
| Rendimiento de la IA (23 bots, mapa grande, 5 min) | **✔** (0.6.2) | 0,8 ms de media por tick, p95 3,5 ms, p99 6,9 ms; arranque de cada partida ≤ 16 ms una vez caliente; hash del informe de equilibrio sin cambios |
| Diseño (unslop-ui y detector de Impeccable) | **0 señales** | Todas las pantallas en la 0.6.0; en la 0.6.1, el detector sobre la pestaña Apariencia; en la 0.6.2, los bocadillos con el suelo de oficio de Impeccable y capturas a 1280×720 y 390×844 de día, de noche y en holograma; en la 0.6.3, ocho rumbos, caída, ruta prevista, marcas, tarjeta y barra «Ir» en dos rondas de capturas, revisión de diseño y de accesibilidad (contraste medido sobre cinco terrenos, tabulador, 320 px y muesca) |
| Integración continua | ✔ (0.8.1) | `.github/workflows/pruebas.yml`: tipos, pruebas, build y E2E en cada subida a `main` y en cada PR |
| Producción | ✔ (0.8.1) | Build del servidor y de la web servidos juntos por Fastify en la prueba E2E |

## Skills y plugins instalados para el desarrollo

| Skill o plugin | Para qué se usa |
|---|---|
| Impeccable, unslop-ui, Taste Skill | Diseño de la interfaz y detección de señales de IA |
| pixijs-skills (oficial de PixiJS) | No hace falta por ahora: medido en la 0.6.3, el lienzo 2D abaratado cumple (GDD §18) |
| gamedev-agent-skills (8 skills) | Utility AI de los bots (fase 6), generación procedural, supervivencia, HUD y arte coherente |
| transformers-js (oficial de Hugging Face) | Modelos en la GPU del navegador: personaje desde foto y modelos de bots en el anfitrión |
| anthropic-art-skills | Arte generativo con código |
| openai-develop-web-game | Ciclo de pruebas con Playwright para el bucle de partida |
| Context Compactor, Concise Intuitive Answers | Gastar menos contexto en sesiones largas sin perder precisión |
| Superpowers, UI Design Review y Design (plugins) | Plan por tareas con pruebas primero y revisión del diseño y la accesibilidad (bocadillos de la 0.6.2; tarjeta y barra «Ir» de la 0.6.3) |
| SpriteCook (plugin) | Hojas de sprites pintados para los objetos del mapa (plan gratuito: 40 créditos, quedan 24) |

## Funcionalidades pendientes

- **Fases 6 y 10 (comprobar con modelos de verdad):** ejecutar `npm run models` en la VM y probar en un navegador
  con WebGPU el análisis de la cara, el retrato pintado, una pieza generada (también encargada a otro de la sala) y
  las frases de los bots. El código se ha
  probado con una biblioteca falsa de la misma API; los números de los modelos (umbrales, pasos, temperatura) pueden
  necesitar un ajuste.
- **Pase visual:** descargar las dos hojas de SpriteCook a `apps/web/public/map/` y recortarlas con
  `scripts/slice-sheets.py` (el entorno de Claude no puede descargar de `api.spritecook.ai`).
- **Fase 12:** validar en tu VM real (systemd, ufw, túnel de Cloudflare con tu dominio).

## Errores y limitaciones conocidas

- 0.9.1: los modelos de la GPU no se han podido bajar ni ejecutar en el entorno de Claude (sin red ni GPU). Se han
  probado sus partes puras (planificador de SD-Turbo, puntos y rasgos de la cara, control de piezas, modo por
  equipo, broker y comprobación de frases) y el pegamento de los workers en Chromium con una biblioteca falsa de la
  misma API. Las pruebas de integración nuevas (`gpu.test.ts` y la burla en `match.test.ts`) las ejecuta la CI.
- 0.9.1: la biblioteca de modelos no está en `package.json`: se baja con los modelos (`/models/lib`) y la cargan los
  workers, así que el `package-lock.json` no cambia (solo la versión).
- Los modelos ocupan unos 3,4 GB en la VM (0,9 GB sin SD-Turbo, con `CENIZA_MODELOS_SIN_DIFUSION=1`) y la primera
  vez que un jugador los usa los baja a su navegador: unos 260 MB para la cara, 9 MB para el retrato, 2,6 GB para
  las piezas y 500 MB para las frases.
- SD-Turbo y el modelo de partes de la cara son de uso no comercial (GDD §17).
- Generar piezas pide WebGPU con f16, 8 GB de memoria y un ordenador (no móvil); las frases, WebGPU con f16 y 4 GB.
- Las partidas de antes de la 0.9.1 no tienen mapa en la cronología (no guardaban dónde pasó cada cosa).
- Los trueques que se cierran siguen siendo pocos: los bots ya los proponen y regatean, pero casi nadie lleva de
  sobra lo que otro necesita (en 4 partidas de 16 bots, 28 propuestas y 2 trueques).
- Las bestias buscan camino hasta 1 500 casillas; si la presa nada o está tras algo enorme, van derechas como antes.
- Encargar una pieza necesita a alguien en la sala que preste su GPU para piezas (la primera vez baja unos 2,6 GB).
- Una trampa que una aliada ha descubierto se ve y se rodea, pero si la pisas salta: solo no salta para quien la
  descubrió (como antes).
- Fase 10: las pruebas de integración nuevas del servidor y las pantallas nuevas con sus dependencias reales no se
  han podido ejecutar en el entorno de Claude (sin red para instalar paquetes). Se han comprobado el motor, lo
  compartido y la lógica de la web con pruebas, los tipos con módulos vacíos y las pantallas con capturas en
  Chromium con datos de una partida real del motor. La CI ejecuta el resto al subirlo.
- Las partidas jugadas antes de la 0.9 cuentan en partidas, victorias y top 3, pero no tienen estadísticas,
  resumen ni logros: los logros no se conceden hacia atrás.
- Crear desde una foto sin GPU acierta con retratos de frente y luz pareja; con sombras fuertes, gorros o fondos
  del color del pelo puede equivocarse con el pelo o la barba. Siempre se puede retocar.
- Las relaciones entre partidas miran las 200 últimas; los bots van todos en una línea.
- Las partidas de bots solos duran menos que la horquilla de Estándar (30–50 min): de media 24–30 min según el modo
  de visibilidad, de 16 a 43 (48 partidas de 16 bots, `docs/PARTIDAS.md`). El primer combate llega en el primer
  minuto. Con humanos tienden a durar más; las métricas y la encuesta lo dirán.
- 0.9.3, equilibrio medido y sin tocar: Titán y Cazador ganan unas 2× lo que les toca y el Explorador 1,7×;
  Diplomático y Superviviente no ganan ninguna de 48 y Equilibrado se queda en 0,5× (el GDD §16 pide entre 0,5× y
  1,5×). Quien va primero en favor a los 10 min gana el 17 % frente a un 7 % sin ventaja.
- 0.9.3: la encuesta, su API y la pestaña «Diversión» no se han ejecutado contra el servidor real aquí (sin red para
  instalar paquetes): el agregado tiene pruebas, la migración se ha aplicado en PostgreSQL 16 y las pantallas se han
  visto en Chromium con datos de ejemplo. La prueba de integración la ejecuta la CI.
- 0.9.3: las métricas de diversión son solo de humanos y empiezan en esta versión; las partidas anteriores no las
  tienen y la pestaña «Diversión» solo cuenta las que sí.
- Un humano que no hace nada puede caer: los bots buscan presas. La prueba E2E pone sus bots en pacífico.
- Los objetos del mapa se dibujan en vectorial hasta que estén las hojas de SpriteCook en `public/map/`.
- Sin GPU y en un equipo lento, el mapa baja su densidad para mantener los fps: en pantallas de densidad 1
  puede llegar a 0,75 y se ve algo más suave. No vuelve a subir en esa partida.
- Las animaciones de las figuras van a pasos (unos 21 fotogramas por segundo andando) para poder guardarlas
  como imagen.
- Moverse por el mapa solo se puede con ratón o dedo; la ruta prevista y su aviso no se anuncian a los lectores
  de pantalla. Esc cierra la tarjeta aunque el foco esté en el chat.
- En escenas muy llenas en un móvil (cuatro bocadillos a la vez en poco espacio), un bocadillo puede tapar el
  nombre y las piernas de otro bot, nunca la cara. La frase sigue en el registro.
- La prueba de fuerza tiene un margen de ±5 puntos en cada casilla y de ±2 en las medias.
- Con «Chat durante la partida: Solo alianza», quien no está en una alianza no puede escribir; los mensajes de
  alianza y de espectadores no se guardan en el historial.
- Las fotos HEIC dependen de que el navegador las abra (Safari sí; Chrome en Windows no, y avisa).
- El primer administrador se nombra con `npm run admin:promote`; después, desde `/admin`.
- systemd, ufw y Caddy no se han podido ejecutar aquí (el entorno no tiene systemd). Ver `docs/DEPLOYMENT.md` §9.

## Próximos pasos (sesión 9)

1. Aplicar los parches de la 0.9.1, la 0.9.2 y la 0.9.3 (en ese orden), subirlos y dejar que la CI ejecute las pruebas
   de integración nuevas (`gpu.test.ts`, `match.test.ts`, `history.test.ts`) y la E2E (la de la 0.9.0 no llegó a
   ejecutarse), y corregir lo que salga.
2. Jugar unas partidas con amigos en Información parcial y mirar la pestaña «Diversión»: duración, tiempo parado,
   cuándo se aburren y si entienden por qué caen. Con eso, decidir el equilibrio de arquetipos y del favor.
3. En la VM: `npm run models` y probar con un navegador con WebGPU la cara, el retrato, una pieza y las frases de los
   bots; ajustar umbrales y pasos si hace falta.
4. Fase 11: pruebas completas y optimización (la pantalla final con 24 participantes en móviles lentos, la barra de
   acciones del móvil en un teléfono de verdad).
5. Fase 12: validar el despliegue en la VM real (systemd, ufw, túnel o Caddy).

## Cómo continuar en la próxima sesión

El código está en GitHub: `main` lo tiene todo hasta la 0.9.0; la 0.9.1, la 0.9.2 y la 0.9.3 van en tres parches (o en
las ramas `fase-10-cierre`, `mejoras-0.9.2` y `diversion-0.9.3`, si se suben). La integración continua ejecuta las pruebas en cada subida y en cada PR. Al empezar la
próxima sesión basta con decir que siga desde el repositorio: lo siguiente es comprobar los modelos de la GPU de
verdad y la fase 11.
