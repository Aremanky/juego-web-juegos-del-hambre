# PROJECT_STATUS — Los Juegos de la Ceniza

**Versión:** 0.8.0 · **Última actualización:** 29/11/2026 (sesión 6: fases 8 y 9) · **Avance global: ~86 %**

El proyecto es ejecutable: se puede registrar, guardar fotos y personajes, crear salas, invitar por código o
enlace, preparar la partida con amigos y bots y **jugarla en tiempo real**.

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

Código: [github.com/Aremanky/juego-web-juegos-del-hambre](https://github.com/Aremanky/juego-web-juegos-del-hambre).

## Avance por fase

| Fase | Contenido | Peso | Avance | Barra |
|---|---|---|---|---|
| 1 | Entorno, experiencia y mecánicas (GDD) | 4 % | **100 %** | ██████████ |
| 2 | Arquitectura, estructura e infraestructura | 6 % | **95 %** | █████████▌ |
| 3 | Usuarios, salas, lobby, personajes, fotos persistentes | 11 % | **100 %** | ██████████ |
| 4 | Motor multijugador y sincronización de partida | 11 % | **100 %** | ██████████ |
| 5 | Estadísticas, habilidades y reparto de puntos | 6 % | **100 %** | ██████████ |
| 6 | Bots autónomos (IA en el servidor y en la GPU del anfitrión) | 11 % | **95 %** | █████████▌ |
| 7 | Mapa ilustrado, personajes animados, movimiento y exploración | 14 % | **100 %** | ██████████ |
| 8 | Recursos, combates, alianzas y traiciones | 11 % | **85 %** | ████████▌░ |
| 9 | Eventos dinámicos y progresión | 6 % | **75 %** | ███████▌░░ |
| 10 | Interfaz completa, personalización amplia y personaje desde foto | 13 % | 50 % | █████░░░░░ |
| 11 | Pruebas completas, optimización y errores | 4 % | 60 % | ██████░░░░ |
| 12 | Despliegue definitivo en Proxmox | 3 % | 60 % | ██████░░░░ |

Los pesos se recalcularon en esta sesión al ampliar el alcance de las fases 7 y 10 (personajes animados,
personalización amplia, personaje desde foto y GPU del anfitrión).

Notas de reparto:
- **F6 (95 %)**: hecho todo lo de la fase:
  - utility AI con personalidad, dificultad y estilo de juego;
  - percepción igual a la de un humano, memoria que se olvida y estimaciones sin builds secretas;
  - estimación de combates con el motor real, sin tirón al empezar;
  - las decisiones de la arena actual;
  - frases por personalidad y situación, con bocadillos;
  - piloto automático para desconectados;
  - desde la 0.7, comer, beber, buscar, fabricar, equiparse, curarse, atacar, aliarse y traicionar, con
    las frases de todas las situaciones.

  Repartir los bots entre las GPU de los clientes se ha descartado con medidas; los modelos en la GPU del
  anfitrión (chat con lenguaje, red para Experto) siguen siendo opcionales y son lo único que falta.
- **F8 (85 %)**: supervivencia, botín, inventario, fabricación, combate en la partida, alianzas, reputación y
  traiciones en el motor, el servidor y la interfaz, y la IA los usa. Falta: fuego en el mapa, trampas,
  refugio, antorcha, bengala, humo y explosivo; robar; pactos de no agresión e intercambio atómico como
  contratos; compartir información; historial de relaciones; chat de espectadores; combates de más de dos
  luchadores a la vez. Frío, Quemado, Fractura y Pánico llegan con los eventos de la fase 9.
- **F9 (75 %)**: etapas, zona segura con derrumbe final, Director con presupuesto por intensidad, calma y
  respiro, 15 eventos con sus reglas contra la injusticia, opciones de sala y bots que los tienen en cuenta.
  Falta: el resto del catálogo (bestias, inundación, derrumbes, temblor, minas, sector sellado, mercado negro,
  rumor, dilema, tregua forzada, misión secreta, espejismo…), los objetivos secretos, el favor y los mecenas
  (§11) y la victoria de distrito.
- **F7 (100 %)**: generador completo, regiones y exploración, día y noche con efecto en la visión, mapa
  ilustrado (rehecho en la 0.6.1), holograma, personajes animados en ocho rumbos con trepar y caer, tarjeta
  del participante, ruta y tiempo antes de moverse, «visto por última vez» y el dibujo abaratado con medidas
  (sin PixiJS). Las animaciones y estados de las acciones (atacar, buscar, fabricar, herido, oculto) y la
  salud y las alianzas en la tarjeta llegaron con la fase 8 (0.7); los cambios del mapa por eventos y sus
  capas son de la 9.

## Funcionalidades completadas (probadas)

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
- Probada con 24 humanos: tick p95 de 3,3 ms y 7,5 KB/s por jugador (`docs/LOAD.md`, 0.7.0).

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
| Unitarias (`packages/shared`) | **36/36 ✔** (0.8.0) | Reglas de personaje, efectos según la situación, desglose idéntico al motor; apariencia elegida y camafeo; catálogo de frases y su reparto |
| Motor (`packages/engine`) | **96/96 ✔** (0.8.0) | Fase 9: zona anidada, determinista y según la sala, centro oculto hasta el aviso, tope del 35 % por minuto con zona y rayos a la vez, etapas, suministros, avisos de 10 s, el Ojo y la niebla, incendio y lluvia, rayos y Distrito V, Silencio, kit y tamaño de alianza, bots que vuelven a la zona y 16 bots que terminan la partida antes de 50 min. Fase 8: medidores y muerte por sed, vendas y descanso, recetas alcanzables con lo que da la arena, huecos y peso, buscar y agotar, alijo, fabricar atómico e interrumpible, beber, suelo, combate con caída y botín, huida y tregua, persecución, alianza con visión compartida y traición, respuesta de los bots, escondidos, partida de bots completa y determinista, partidas guardadas antes de la 0.7. Antes: generador, día y noche, exploración (en la 0.6.4, también que el nombre de un lugar solo viaja a quien lo ha descubierto), IA y su presupuesto por partida, frases, ruta prevista igual a la del servidor, combate y equilibrio |
| Cliente (`apps/web`) | **71/71 ✔** (0.8.0) | Rumbos, vistas de 3/4 y espejo, caídas, selección bajo el dedo, «visto por última vez», tarjeta, ruta prevista, niebla, bocadillos y densidad adaptativa (en la 0.6.4, que baje por debajo de ~50 fps y llegue a 0,75 en pantallas de densidad 1) |
| Integración (`apps/server`, PostgreSQL real) | **51/51 ✔** (0.8.0) | Fase 9: zona y etapa en la instantánea, eventos repartidos a todos, Silencio que bloquea el chat de sala. Fase 8 por el socket: buscar en el alijo (aviso solo para su dueño), equipar, atacar, combate visible para el otro, moverse bloqueado en combate, tregua, alianza y chat de alianza. Antes: salas, partida, niebla, pausa, reconexión, arena con bots, frases repartidas solo a quien ve al bot y movimiento solo para su dueño |
| Carga (`npm run load`, 30 s) | **✔** (0.8.0) | 24 humanos, mapa grande con niebla: tick p95 2,95 ms, respuesta p95 4 ms, 8,8 KB/s por jugador (la vista propia trae medidores e inventario, y la cabecera, la zona y los eventos) |
| Extremo a extremo (Chrome real) | **1/1 ✔** (0.8.0) | Del registro a la partida en escritorio y móvil, con el mapa, la apariencia, el reloj de día, el holograma, la noche, la etapa de la partida, los medidores, descansar, las recetas (con los bots en pacífico para que nadie caiga antes de tiempo) y los fps de cada jugador con la página del otro congelada (en la última ejecución, 59,9 en escritorio y 60,1 en móvil; 39–55 según la ejecución: la máquina de pruebas tiene 2 núcleos y también ejecuta el servidor y los bots; con un solo jugador en la máquina, 54–60) |
| Compilación y tipos | ✔ (0.8.0) | `tsc` en los 4 paquetes con `noUnusedLocals` y `noUnusedParameters`, build de servidor y web |
| Rendimiento del mapa (banco: Chrome sin GPU, 24 personajes con 8 caídos, noche, niebla y bocadillos) | **✔** (0.6.4; en la 0.8, la escena con zona, tormenta, fuego y marcas va a 60 fps con 12 personajes) | CPU normal: 60 fps en escritorio 1280×720 y en móvil 390×844. CPU 4 veces más lenta, ya asentado: 57 en escritorio (densidad 0,75) y 60 en móvil (densidad 1) |
| Rendimiento de la IA (23 bots, mapa grande, 5 min) | **✔** (0.6.2) | 0,8 ms de media por tick, p95 3,5 ms, p99 6,9 ms; arranque de cada partida ≤ 16 ms una vez caliente; hash del informe de equilibrio sin cambios |
| Diseño (unslop-ui y detector de Impeccable) | **0 señales** | Todas las pantallas en la 0.6.0; en la 0.6.1, el detector sobre la pestaña Apariencia; en la 0.6.2, los bocadillos con el suelo de oficio de Impeccable y capturas a 1280×720 y 390×844 de día, de noche y en holograma; en la 0.6.3, ocho rumbos, caída, ruta prevista, marcas, tarjeta y barra «Ir» en dos rondas de capturas, revisión de diseño y de accesibilidad (contraste medido sobre cinco terrenos, tabulador, 320 px y muesca) |
| Integración continua | ✔ (0.8.0) | `.github/workflows/pruebas.yml`: tipos, pruebas, build y E2E en cada subida a `main` y en cada PR |
| Producción | ✔ (0.8.0) | Build del servidor y de la web servidos juntos por Fastify en la prueba E2E |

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

- **Fase 6 (opcional):** modelos en la GPU del anfitrión.
- **Fase 8:** fuego en el mapa, trampas, refugio, antorcha, bengala, humo y explosivo; robar; pactos de no
  agresión e intercambio atómico; compartir información; historial de relaciones; chat de espectadores;
  combates de más de dos luchadores a la vez.
- **Fase 9:** el resto del catálogo de eventos (bestias, inundación, derrumbes, temblor, minas, sector sellado,
  mercado negro, rumor, dilema, tregua forzada, misión secreta, espejismo…), objetivos secretos, favor y mecenas,
  y victoria de distrito.
- **Fase 10:** pantallas de partida, historial, logros, administración, ampliar el editor de apariencia (cara,
  marcas, barba, más prendas) y creación del personaje desde una foto con generación de piezas.
- **Pase visual:** descargar las dos hojas de SpriteCook a `apps/web/public/map/` y recortarlas con
  `scripts/slice-sheets.py` (el entorno de Claude no puede descargar de `api.spritecook.ai`).
- **Fase 12:** validar en tu VM real (systemd, ufw, túnel de Cloudflare con tu dominio).

## Errores y limitaciones conocidas

- Las partidas de bots solos acaban algo antes de la horquilla de Estándar (30–50 min): en 6 simulaciones de 16
  bots, entre 20 y 34 min, casi todas por combate.
- El fuego y la ceniza se pintan por casillas: se notan los bordes cuadrados.
- La victoria de distrito de la sala aún no tiene efecto.
- Un humano que no hace nada puede caer: los bots buscan presas. La prueba E2E pone sus bots en pacífico.
- En el móvil, los medidores y las acciones quedan debajo del mapa: hay que desplazarse para usarlos.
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
- Con «Chat durante la partida: Solo alianza», quien no está en una alianza no puede escribir en la sala; los
  mensajes de alianza no se guardan en el historial.
- Las fotos HEIC dependen de que el navegador las abra (Safari sí; Chrome en Windows no, y avisa).
- No hay panel de administración web todavía; existe `npm run admin:promote`.
- systemd, ufw y Caddy no se han podido ejecutar aquí (el entorno no tiene systemd). Ver `docs/DEPLOYMENT.md` §9.

## Próximos pasos (sesión 7)

1. **Fase 10:** pantallas de resultados con momentos destacados, historial y logros, y el resto de la interfaz.
2. Lo que queda de las fases 8 y 9: fuego encendido por los jugadores, trampas, objetos especiales, favor y
   mecenas, objetivos secretos y más eventos.
3. En el móvil, un resumen de los medidores encima del mapa.

## Cómo continuar en la próxima sesión

El código está en GitHub y `main` lo tiene todo hasta la 0.8.0. La integración continua ejecuta las pruebas en
cada subida y en cada PR. Al empezar la próxima sesión basta con decir que siga desde el repositorio: lo
siguiente es la fase 10.
