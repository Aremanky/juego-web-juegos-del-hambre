# LOS JUEGOS DE LA CENIZA — Documento de Diseño (GDD)

> Versión 1.4 (0.9.3: auditoría de diversión; cifras de ritmo puestas al día con el código) ·
> Fuente de verdad del diseño. Las cifras exactas viven en
> `packages/shared/src/game/` (atributos, habilidades, rasgos, distritos…) y este documento
> explica el *porqué*. Si una cifra cambia en el código tras pruebas de equilibrio, se anota aquí.

---

## 0. En una frase

Una competición de supervivencia en tiempo real para 2–24 participantes (humanos y bots) en una
arena procedural que cambia sin parar: sobrevive, explora, fabrica, pacta, traiciona y sé el
último en pie mientras la Audiencia lo ve todo.

### Pilares

1. **Historias entre amigos.** Cada sistema debe producir anécdotas: traiciones anunciadas a toda la
   arena, huidas a 3 PV, un bot que te ofrece pacto y te apuñala dos noches después.
2. **Decisiones con consecuencias, no reflejos.** Nada se decide por pulsar rápido. Las decisiones se
   toman en ventanas de segundos, aptas para móvil y para gente que no juega a videojuegos.
3. **Justo y autoritativo.** El servidor decide todo. Los bots ven exactamente lo mismo que vería un
   humano en su lugar.
4. **Cada partida es distinta.** Mapa procedural por semilla, eventos dirigidos, objetivos secretos,
   bots con personalidad y memoria.
5. **Accesible, pero profundo.** Plantillas rápidas y piloto automático para quien no quiere complicarse;
   atributos, sinergias y metajuego social para quien sí.

---

## 1. Identidad original

Inspirada en la estética de las distopías de arena televisada, sin usar nombres, logotipos ni
material de ninguna franquicia.

| Concepto | Nombre propio del juego |
|---|---|
| El juego | **Los Juegos de la Ceniza** (nombre configurable en `APP_NAME`) |
| La capital que organiza | **La Ciudadela** |
| Organizadores / diseñadores de la arena | **Los Arquitectos** |
| Participantes | **Elegidos** (en la interfaz: "participantes") |
| Regiones de origen | **Distritos** I–XII (industrias propias, ver §5.6) |
| Estructura central con botín | **El Obelisco** |
| Público y patrocinio | **La Audiencia** y sus **Mecenas** |
| Parte de bajas al anochecer | **Boletín del Ocaso** (rostros de los caídos en el cielo del mapa) |
| Frontera de la arena | **La Cúpula** |

**Emblema:** obelisco estilizado con una llama en la punta, dentro de un anillo de laurel roto. Original,
sin aves ni elementos reconocibles de otras obras.

**Dirección visual — "La mesa de los Arquitectos":** la partida se ve como si estuvieras en la sala de
control de la Ciudadela.
- Mapa ilustrado-táctico: relieve sombreado procedural, texturas de bioma pintadas por ruido, curvas de
  nivel, árboles y rocas vectoriales, ríos con caudal variable, iconografía propia de puntos de interés,
  rótulos con tipografía imperial.
- Capa holográfica: retícula de sectores (A–L / 1–12), líneas de escaneo, bordes luminosos de zona.
  Botón para alternar **modo cartográfico** (color) y **modo holograma** (monocromo turquesa).
- Paleta: hollín `#17130f` y pizarra `#101719` (fondos cálido y frío), hueso `#efe7da` (texto), ceniza `#b3aa9c`
  (texto secundario), ascua `#f26a2e` (acción, peligro), oro imperial `#c9a24b` (marcos, títulos, victoria),
  turquesa holográfico `#5fe3d0` (estados en vivo, mapa, foco) y sangre `#c2263a` (daño, bajas, errores).
- Colores de distrito: el material de cada industria (óxido, verdín, latón, mar, sodio, raíl, pino, rubia,
  trigo, glaciar, tinta y carbón), todos legibles a 4,5:1 sobre los paneles. Colores de jugador: 16 pigmentos
  apagados de la misma familia. Nada de arcoíris saturado.
- Tipografía (autoalojada, sin CDN): **Cinzel** (capitales de inscripción romana) solo para el nombre del juego,
  títulos de página, nombres de personaje y numerales de distrito; **Archivo** variable con eje de anchura para
  todo lo demás, encabezados de sección incluidos (algo estrecha en encabezados, cifras y HUD).
- Sistema visual «Ceniza y cristal»: hollín cálido de fondo (sin degradados de relleno, solo grano) y paneles de
  cristal frío encima. Las esquinas de visor son de la Ciudadela que vigila y solo enmarcan el **tablero de
  distritos**, el elemento memorable del lobby, que se llena con las caras de los participantes.
- Retratos generados (bots y quien no tiene foto): **camafeos de perfil**, relieve en hueso sobre una concha del
  color del jugador, como el registro de participantes de la Ciudadela. La identidad va en la silueta (nueve
  peinados, nariz, mentón, cuello), que es lo que se lee a 30–40 px. Así un bot nunca se confunde con la foto de
  un amigo.
- Iconografía: sin iconos de serie en botones con texto ni en atributos, habilidades o rasgos; el texto basta.
  La navegación del móvil usa glifos propios (obelisco, camafeo, foto con recorte, puerta) y los iconos de
  biblioteca quedan para controles sin texto (cerrar, enviar, sumar, restar, borrar).
- Atributos: las casillas van en oro y cambian de color al entrar en los tramos caros (7–8 brasa clara, 9–10
  ascua), para que el coste creciente se vea sin leer.
- Vista previa del mapa: curvas de nivel turquesas del modo holograma, generadas por ruido con semilla.

---

## 2. Estructura de una partida

| Fase | Qué pasa | Duración (Estándar) |
|---|---|---|
| **Preparación** (lobby) | Personaje, fotos, atributos, habilidades, plazas de distrito, bots, chat. Todos pueden cambiar su configuración hasta el inicio. | Libre |
| **Presentación** | Desfile de tarjetas de participantes (foto, distrito, epíteto) y sobrevuelo de la arena generada. | ~30 s |
| **Cuenta atrás** | Todos en un anillo alrededor del Obelisco. Movimiento bloqueado. Se reparten los **objetivos secretos**. | 15 s |
| **Estallido** | El Obelisco ofrece el mejor botín: riesgo/recompensa inmediato. | 0–3 min |
| **Desarrollo** | Exploración, recursos, fabricación, alianzas, primeros eventos. Ciclo día/noche. | ~60% |
| **Intensificación** | La zona segura se cierra por etapas, escasean recursos, eventos más duros. | ~30% |
| **Final** | ≤3 supervivientes o última etapa de zona: el Director empuja al encuentro. | Variable |
| **Victoria** | Secuencia cinematográfica del ganador. | ~15 s |
| **Resultados** | Clasificación, estadísticas, cronología, momentos decisivos. | — |

*Hecho en la 0.8:* las etapas de estallido (3 min), desarrollo, intensificación (con el primer aviso de la
zona, o al 55 % de la duración objetivo sin zona) y final (quedan 3 o menos, o llega el último cierre) se
anuncian y se ven en el panel de la arena. En la intensificación se encuentra un 20 % menos al buscar, y en
el final un 40 % menos. Con 16 bots en el mapa grande y zona normal, las partidas de Estándar acaban entre
20 y 34 min.

*Hecho en la 0.8.1:* los objetivos secretos se reparten en la cuenta atrás y la victoria de distrito de la sala ya
cuenta: si quedan dos del mismo distrito, ganan juntos y comparten el primer puesto (el desempate va por salud,
eliminaciones y favor). Con todo el catálogo de eventos, seis partidas de 16 bots en Estándar acabaron entre 15 y
41 min (cinco de ellas entre 29 y 41).

Desempate si los dos últimos caen en el mismo tick: más PV antes del tick → más eliminaciones → más favor.
Opción de sala **"Victoria de distrito"** (desactivada por defecto): si los dos últimos vivos son del mismo
distrito, ganan juntos.

---

## 3. Modelo de tiempo (decisión justificada)

**Elección: mundo en tiempo real continuo + acciones temporizadas + combates por rondas simultáneas.**

- **Mapa en tiempo real:** el jugador da *intenciones* ("ve aquí", "busca", "fabrica una lanza",
  "escóndete"). El servidor calcula la ruta (A* con coste de terreno) y el personaje avanza solo.
  No hay que pulsar sin parar: una orden puede durar minutos.
- **Acciones temporizadas:** buscar (6–10 s), fabricar (8–25 s), colocar trampa (6 s), curarse (6 s)…
  con barra de progreso, cancelables y con riesgo (te pueden sorprender en mitad).
- **Combate por rondas simultáneas:** cuando hay un ataque se abre un *encuentro*. Cada ronda dura una
  ventana (2,5 s en todos los ritmos) en la que cada implicado elige acción a la vez. Si todos eligen antes, la
  ronda se resuelve al momento. Quien no elige usa su **estrategia preconfigurada** (§5.8).

**Por qué:**
- Turnos puros obligan a esperar al más lento y matan la sensación de arena viva.
- Acción en tiempo real pura castiga la latencia y el móvil, y excluye a quien no juega.
- Las ventanas de decisión de segundos toleran 100–300 ms de latencia, el servidor solo valida
  intenciones (autoridad total, anti-trampas) y bots, desconectados y humanos usan la misma API.

**Parámetros técnicos:** simulación a 10 Hz (tick 100 ms); red con deltas agregados a 5 Hz. El movimiento
se envía como **segmentos de ruta** (origen, destino, hora de inicio, velocidad), así el cliente interpola
con suavidad y sin saltos, con correcciones periódicas.

**Ritmos de partida** (configuración de sala):

| Ritmo | Día + noche | Duración objetivo | Ventana de ronda | Sed 100→0 | Hambre 100→0 |
|---|---|---|---|---|---|
| Rápida | 4 + 2 min | 15–25 min | 2,5 s | 15 min quieto, 12 andando | 27 min quieto, 23,5 andando |
| Estándar | 8 + 4 min | 30–50 min | 2,5 s | 15 / 12 min | 27 / 23,5 min |
| Larga | 16 + 8 min | 1–2 h | 2,5 s | 15 / 12 min | 27 / 23,5 min |
| **Ilimitada** | 20 + 10 min | Sin límite | 2,5 s | 15 / 12 min | 27 / 23,5 min |

*Al día en la 0.9.3:* la tabla decía 5–10 s de ventana y una sed y un hambre que dependían del ritmo; el código usa
2,5 s en todos (la ronda se resuelve antes si todos eligen) y la misma sed y hambre en todos los ritmos (el ritmo
cambia el día, la noche y la zona, que cierra hacia el 90 % de la duración objetivo: 18, 36 y 81 min). Las
cifras exactas: `ROUND_MS` en `packages/engine/src/encounter.ts` y `SURVIVAL` en `packages/shared/src/game/survival.ts`.
Medido con el simulador (16 bots, ritmo estándar, `docs/PARTIDAS.md`): las partidas duran de media 24–30 min según
el modo de visibilidad (de 16 a 43), por debajo de la horquilla porque los bots pelean desde el primer minuto; con
humanos, que dudan más, tienden a durar más. La encuesta y las métricas de cada partida (§14) dirán si hace falta alargarlas.

En **Ilimitada** la zona va desactivada por defecto. La partida termina cuando queda uno, y el Director
de eventos va subiendo la presión poco a poco para que no se eternice.

**Pausa por votación:** cualquiera propone pausa; si vota a favor la mayoría (o unanimidad, según
configuración) el tiempo de juego se congela. Se reanuda cuando **todos los humanos conectados** pulsan
"Listo". Tras un reinicio del servidor la partida vuelve en pausa con el mismo mecanismo.

**Desconectados** (configurable): *Protegido* (se esconde y descansa; detección muy difícil),
*Piloto automático* (lo controla la IA de bots con su estrategia; por defecto) o *Eliminar tras N min*.

---

## 4. Supervivencia

| Medidor | Rango | Efecto |
|---|---|---|
| **Salud (PV)** | 0–máx | A 0, eliminado. Regenera despacio descansando y con medicina. |
| **Energía** | 0–máx | La gastan correr, acciones y combate. A 0 → *Exhausto* (−30% daño, sin esquiva). |
| **Hidratación** | 0–100 | <25 *Sediento* (−20% regeneración de energía); a 0 pierde PV. |
| **Nutrición** | 0–100 | <25 *Hambriento* (−20% regeneración); a 0 pierde PV (más lento que la sed). |

**Estados alterados:** Sangrado (−PV/s, vendas), Envenenado (antídoto), Quemado, Aturdido (pierde una
acción), Fractura (−20% velocidad hasta botiquín), Enfermo (agua o comida en mal estado), Frío (noche en
altura/helada sin fuego, refugio ni abrigo), Pánico, Oculto, Vigilando, Exhausto, Descansado.
**Aguante** reduce su probabilidad y duración.

**Día/noche:** de noche la visión baja a ×0,6, el sigilo sube +5 y aparecen eventos nocturnos.
**Fuego:** cocina, hierve agua, da calor y luz. Pero el humo te delata a 25 casillas y anula tu
ocultación de noche. Riesgo frente a recompensa.

*Hecho en la 0.7:* los cuatro medidores con las fórmulas derivadas (`packages/engine/src/survival.ts`,
cifras en `packages/shared/src/game/survival.ts`). Quieto, la sed avisa hacia los 11 min y el hambre hacia
los 20; caminando, antes. A 0, la sed quita 0,6 PV/s y el hambre 0,25 (nada mata de golpe). Estados con
tiempo: Sangrado (de los filos, 0,4 PV/s), Envenenado (bayas oscuras o arma untada, 0,35 PV/s) y Enfermo
(agua turbia o pescado crudo: la mitad de regeneración de energía y más sed); Aguante reduce la
probabilidad y la duración. Sediento, Hambriento, Exhausto, Herido, Oculto, Vigilando, Descansando y Sed de
venganza se deducen del estado. Descansar regenera el doble; vigilar no regenera.

*Hecho en la 0.8.1:* el fuego es un objeto del mapa: se enciende con madera y yesca (y un encendedor o un
pedernal), dura 3 min, da calor y luz a 2,5 casillas y su humo se ve a 25; asar y hervir piden un fuego al lado, y
la lluvia lo apaga salvo bajo un refugio. Estados nuevos: Quemado (0,5 PV/s; lo calman el agua, un ungüento o un
botiquín), Aturdido fuera del combate (no se puede actuar unos segundos), Fractura (−20 % de velocidad hasta un
botiquín), Frío (de noche en montaña o con helada, sin fuego, refugio, antorcha ni chaqueta: gasta energía y, sin
ella, salud), Pánico (no deja empezar ataques; Sangre fría es inmune) y Atrapado (lazo y dilema).

*Hecho en la 0.9.3:* **lo más urgente**. Con varias penalizaciones a la vez costaba saber qué hacer primero; ahora
los medidores (y la barra del móvil) dicen en una frase el problema que más prisa corre y la acción que lo arregla,
por este orden: huir si pierdes un combate con poca salud, cortar el sangrado, el veneno, beber (de la mochila, aquí
o buscando agua), el quemado, el frío, comer, curarse, descansar y la fractura.

---

## 5. Construcción de personaje

### 5.1 Atributos (7)

Todos empiezan en 1 (máx. 10). El **coste es creciente**: niveles 2–6 cuestan 1 punto, 7–8 cuestan 2,
9–10 cuestan 3. Llevar un atributo de 1 a 10 cuesta 15 puntos. Presupuesto por defecto **28** (sala: 24 /
28 / 32), +2 si se elige un defecto. Con 28 puntos se puede ir todo a 5 o especializarse fuerte
sacrificando mucho.

| Atributo | Afecta a | Precio oculto |
|---|---|---|
| **Potencia** | Daño cuerpo a cuerpo, carga máxima, algo de salud, intimidación, armas pesadas | Más hambre (metabolismo) |
| **Reflejos** | Velocidad, esquiva, iniciativa, huida, algo de energía | Personajes frágiles si no hay Aguante |
| **Aguante** | Salud, energía y su regeneración, menos hambre/sed, resistencia a estados, frío y calor | Poco impacto ofensivo |
| **Instinto** | Radio de visión, detectar ocultos/trampas, puntería a distancia, críticos, buscar más rápido y mejor | No protege en cuerpo a cuerpo |
| **Sigilo** | Ocultarse, ruido al moverse, daño de emboscada, robar | Si te encuentran, eres débil |
| **Ingenio** | Velocidad/calidad de fabricación, trampas, curación, investigar puntos de interés, recetas avanzadas | Depende de encontrar materiales |
| **Carisma** | Favor de la Audiencia, precio de mecenas, aceptación de alianzas, negociación, intimidación | Depende de jugar socialmente |

**Fórmulas derivadas** (implementadas en `derived.ts`, mostradas en vivo en el editor):

```
Salud máx         = 70 + 6·Agu + 2·Pot
Energía máx       = 60 + 5·Agu + 1,5·Ref
Regen. energía    = 1,0 + 0,10·Agu        (/s descansando)
Velocidad         = 0,90 + 0,07·Ref       (casillas/s en terreno coste 1)
Carga máx (kg)    = 8 + 1,5·Pot
Daño c/c          = ×(1 + 0,07·(Pot−5))
Esquiva           = 4% + 2,2%·Ref         (activa al esquivar ×2,5)
Iniciativa        = Ref + velocidad de arma
Precisión dist.   = 55% + 4%·Ins          (máx. 95%)
Daño a distancia  = ×(1 + 0,05·(Ins−5))
Crítico           = 4% + 1,2%·Ins
Radio de visión   = 6 + 0,6·Ins casillas  (×terreno ×noche ×clima)
Poder de detección= 10 + 3·Ins
Poder de sigilo   = 10 + 3·Sig (+cobertura de terreno, noche, −movimiento)
Ruido al moverse  = 5 − 0,3·Sig casillas  (correr ×2)
Daño de emboscada = ×(1,5 + 0,1·Sig)
Tiempo fabricar   = ×(1,3 − 0,05·Ing)
Calidad fabricada = ±6%·(Ing−5)
Eficacia curación = ×(1 + 0,06·(Ing−5))
Tiempo de búsqueda= 8 s ×(1,2 − 0,04·Ins); rendimiento ×(1 + 0,06·(Ins−5))
Hambre            = ×(1 + 0,04·(Pot−5)) ×(1 − 0,035·(Agu−5))
Sed               = ×(1 − 0,035·(Agu−5))
Resistencia estados = 5%·Agu
Favor             = ×(1 + 0,08·(Car−5))
Atractivo social  = +0,07·(Car−5) en la evaluación de alianzas de los bots
```

**Detección de ocultos:** cada segundo, cada observador con el objetivo en su radio tira
`p = clamp(0,5 + (Detección − Sigilo)/20, 2%, 95%) × proximidad` (1 a distancia 0 → 0,25 en el borde).
Cobertura: abierto −8, pradera −4, roca +3, ruinas +5, bosque +6, pantano +6, bosque denso +10;
noche +5; moverse −6; Vigilar +5 a la detección.

### 5.2 Arquetipos rápidos (28 puntos)

Para quien no quiere complicarse; el editor los muestra comparados con tu reparto actual.

| Arquetipo | Pot | Ref | Agu | Ins | Sig | Ing | Car |
|---|---|---|---|---|---|---|---|
| Equilibrado | 5 | 5 | 5 | 5 | 5 | 5 | 5 |
| Cazador | 7 | 6 | 5 | 6 | 4 | 3 | 3 |
| Sombra | 3 | 7 | 4 | 5 | 8 | 3 | 2 |
| Superviviente | 4 | 5 | 8 | 6 | 3 | 5 | 2 |
| Ingeniero | 3 | 4 | 5 | 6 | 4 | 8 | 3 |
| Diplomático | 3 | 5 | 5 | 5 | 3 | 4 | 8 |
| Explorador | 3 | 7 | 6 | 7 | 4 | 3 | 3 |
| Titán | 9 | 4 | 7 | 3 | 2 | 2 | 3 |

Ninguno domina: el Titán gana el cuerpo a cuerpo, pero tiene hambre, es lento y lo ven venir. La Sombra
mata por sorpresa y cae si la pillan. El Diplomático vive de alianzas y mecenas. El Ingeniero empieza
débil y termina con arco, trampas y botiquines. Se comprobará con simulaciones (§16).

### 5.3 Habilidades (eliges 2)

Algunas exigen un mínimo de atributo, lo que crea sinergias con tu reparto.

| Habilidad | Req. | Tipo | Efecto |
|---|---|---|---|
| Carrera | Ref 4 | Activa | +60% velocidad 8 s · 25 energía · recarga 60 s |
| Camuflaje | Sig 4 | Activa | Oculto al instante incluso en abierto, +10 sigilo 25 s · recarga 90 s |
| Rastrear | Ins 4 | Activa | Revela rastros (última posición y rumbo) en 30 casillas 20 s · recarga 75 s |
| Golpe brutal | Pot 5 | Combate | Siguiente golpe c/c +50% daño, 35% aturdir · 1/combate |
| Contraataque | Ref 5 | Combate | Esa ronda, cada esquiva devuelve un golpe al 70% · 1/combate |
| Primeros auxilios | Ing 4 | Activa | Cura 18 PV y corta sangrado sin objetos · 6 s · recarga 120 s |
| Trampero | Ing 5 | Pasiva | Trampas en la mitad de tiempo, −1 material, +1 activa, +20% daño |
| Intimidar | Car 4 o Pot 6 | Combate/Activa | Rival falla tirada → −30% daño 2 rondas; disuade bots 30 s |
| Labia | Car 5 | Pasiva | +25% aceptación de propuestas, pactos +50% duración, desbloquea *Sembrar discordia* |
| Forrajeo | Ins 3 | Pasiva | +40% comida/agua al buscar, detecta comida venenosa, enferma la mitad |
| Escalada | Ref 4 o Pot 4 | Activa | Trepar (bosque): inmune a c/c, +40% visión, +8 sigilo; inmóvil |
| Ojo certero | Ins 5 | Pasiva | +15% precisión, +10% crítico a distancia; ves la salud aproximada |
| Último aliento | Agu 6 | Pasiva | 1/partida: sobrevives a un golpe letal con 1 PV, +30 energía, 3 s invulnerable |
| Señuelo | Ing 3 o Sig 3 | Activa | Ruido y huella falsa a ≤8 casillas 20 s · recarga 90 s |
| Showman | Car 6 | Pasiva | +35% favor, mecenas −20%; pero se revela tu posición 5 s al empezar cada combate |
| Resistencia al dolor | Agu 4 | Pasiva | Estados −40% duración, sin penalización por salud baja, +10% salud máx |

### 5.4 Rasgo de personalidad (opcional, 1)

Cada rasgo tiene ventaja **y** contrapartida.

| Rasgo | Ventaja | Contrapartida |
|---|---|---|
| Leal | Bonos de alianza +50%, reputación inicial 60 | Traicionar: *Remordimiento* (−15% a todo 3 min) y −45 reputación |
| Oportunista | Traiciones +50% favor y +25% daño en el golpe de traición | Reputación inicial 35; los bots desconfían |
| Sangre fría | Inmune a Pánico/Intimidar; +10% precisión con <50% PV | −15% favor (aburres al público) |
| Temerario | +15% daño en el primer ataque de cada combate, +5% velocidad persiguiendo | +15% daño recibido |
| Precavido | +20% detección de trampas y emboscadas | −5% velocidad |
| Solitario | +10% búsqueda, sigilo y daño sin aliados | Alianzas de 2 como máximo y pierde el bono con aliado |
| Metabolismo rápido | +40% regeneración de salud y energía | +25% hambre y sed |
| Insomne | Descansar de noche no reduce tu percepción; +15% visión nocturna | −10% energía máx |
| Paranoico | +15% detección de ocultos; alerta si te apuntan | Descansar recupera −25%; −10% aceptación de alianzas |
| Dramático | +30% favor en combates y eventos | Tus combates se anuncian a toda la arena con tu ubicación |

### 5.5 Defecto (opcional, 1, da +2 puntos)

Miope (−20% visión) · Asmático (−25% regeneración de energía) · Torpe (+20% tiempo de fabricación y trampas)
· Cojera (−8% velocidad) · Frágil (−12% salud) · Antipático (−25% aceptación de alianzas, −15% favor)
· Ruidoso (+40% ruido).

### 5.6 Distritos (12 × 2 plazas: una masculina y una femenina)

Una plaza por género y distrito; el servidor garantiza la unicidad. El distrito da una ventaja pequeña y
de nicho, de unos 5–10%.

| # | Distrito | Ventaja |
|---|---|---|
| I | Forjas | Armas metálicas +10% daño; puede reparar armas |
| II | Laboratorios | Curaciones +25%; identifica venenos y comida peligrosa |
| III | Talleres | Trampas +25% daño; herramientas −20% tiempo de fabricación |
| IV | Puertos | Nada sin penalización; +50% comida al pescar |
| V | Centrales | Inmune a descargas eléctricas; +10% energía máx |
| VI | Raíles | +8% velocidad en caminos y praderas; viajar gasta −15% energía |
| VII | Aserraderos | +12% velocidad en bosque; hachas +15% daño; más madera |
| VIII | Telares | +15% sigilo al esconderse; resiste el frío |
| IX | Graneros | −15% hambre; detecta comida venenosa |
| X | Cumbres | Sin penalización en montaña y roca; +10% visión en altura |
| XI | Archivos | +15% favor; ve la composición de alianzas ajenas |
| XII | Minas | +30% visión nocturna; +8% salud máx |

### 5.7 Objetivos secretos

Al empezar, cada participante recibe uno en privado. Cumplirlo da +40 favor y un pequeño premio.
Ejemplos: sobrevive 10 min sin combatir · forma una alianza con alguien de otro distrito y mantenla 8 min ·
traiciona a un aliado · elimina a alguien con más eliminaciones que tú · explora 4 regiones · fabrica un
arma · recoge un envío de mecenas · cura a un aliado · que una trampa tuya hiera a alguien · sobrevive
dentro de un evento · termina entre los 5 últimos.

*Hecho en la 0.8.1:* los once objetivos de la lista, con su propio azar (no cambia el del mundo). Se ven en el
panel de favor con su progreso cuando lo tienen; cumplirlo da +40 de favor (con el Carisma) y un premio pequeño.
«Cura a un aliado» se cumple dándole medicina.

### 5.8 Estrategia (piloto automático y rondas sin respuesta)

- **Combate:** Agresiva · Equilibrada · Defensiva · Huidiza.
- **Umbral de huida:** 20% / 35% / 50% PV.
- **Alianzas automáticas:** Aceptar · Evaluar (IA) · Rechazar.

### 5.9 Apariencia: personaje animado, personalización y fotos

**En el mapa nunca aparece la foto.** Cada participante es un **personaje animado** con su apariencia. La
foto se queda en la interfaz: lobby, presentación de los Elegidos, clasificación, tarjeta del participante,
combate, resultados y perfil. También sirve para crear el personaje a su imagen (abajo).

**Personaje en el mapa (fase 7).**
- Vista cenital en 3/4. Cinco direcciones dibujadas (S, SE, E, NE, N) y las otras tres en espejo.
- Esqueleto 2D con huesos: el mismo juego de animaciones sirve para cualquier combinación de piezas, así
  que personalizar no obliga a redibujar animaciones.
- Animaciones mínimas: reposo, andar, correr, nadar, trepar, agacharse y esconderse, buscar o recoger,
  fabricar, comer y beber, atacar cuerpo a cuerpo y a distancia, defender, esquivar, recibir golpe, caer
  aturdido, morir y celebrar. Se suman gestos sociales: saludar, señalar y proponer pacto.
- Legible a 32–64 px de alto, con el color del jugador en la silueta y el nombre bajo los pies.
- Los estados se ven en el personaje: herido, envenenado, agotado o escondido.
- *Hecho en la 0.6:* esqueleto de piezas dibujado en el cliente, vistas de frente, espalda y lado (espejo
  para el otro lado) y animaciones de reposo, andar, correr, nadar, agacharse en la maleza, caído y
  celebración. El peinado sale del camafeo, la ropa del color del jugador y el ribete del distrito.
  *Desde la 0.7:* golpea en bucle mientras pelea, se agacha al buscar, beber, fabricar, curarse o descansar,
  se ve medio transparente para sí y sus aliados cuando está oculto y lleva sobre la cabeza lo que hace.
- *Hecho en la 0.6.1:* figura nueva de proporciones de juego con sombreado y contorno, y una pestaña
  **Apariencia** en el editor: piel (8 tonos), 9 peinados, 10 colores de pelo, 6 prendas (túnica, chaqueta,
  capa, peto, vestido, mono), color de ropa y de ribete, pantalón, complemento (bufanda, mochila, carcaj o
  cinta), complexión y estatura, con vista previa animada. Lo que no se toca sale del retrato; «Como su
  retrato» lo devuelve a eso. El camafeo toma el peinado, los colores y el complemento.
- *Hecho en la 0.6.3:* ocho rumbos según hacia dónde va: frente, espalda, lado y las dos vistas de 3/4 (de
  frente y de espaldas, con la cara, el pelo y los complementos girados), y las otras tres en espejo. Trepar
  en montaña y cumbre (zancada corta y brazos que se alternan hacia arriba). Al caer delante de ti, la caída
  se ve en 700 ms: las rodillas ceden y queda tumbado y en gris (sin animación con «reducir movimiento»). La
  pestaña Apariencia da la vuelta por los ocho rumbos. Las animaciones van a pasos (12 por zancada y 16 por
  respiración) para que cada fotograma se dibuje una vez y después se copie.

**Sistema de personalización (amplio).** La apariencia se guarda como un JSON compacto y versionado
(piezas + parámetros). El servidor la valida y la usan igual personajes y bots: a un bot se le genera una
apariencia coherente a partir de su semilla.
- Cuerpo: complexión, altura y proporciones con deslizadores continuos.
- Piel: tono continuo, sin una paleta cerrada.
- Cara: forma, ojos (forma y color), cejas, nariz, boca, orejas y arrugas.
- Pelo: decenas de peinados paramétricos (largo, volumen, raya, flequillo), color y mechas; también barba
  y bigote.
- Marcas: cicatrices, pecas, lunares, tatuajes y pintura de guerra con posición libre.
- Ropa: uniforme base del distrito con corte, capas y colores editables, más accesorios (capucha, sombrero,
  bufanda, capa, guantes, gafas, joyas).
- Gestos y poses: pose de presentación, pose de victoria y gesto de burla.
- Piezas desbloqueables por logros (§14). Ninguna da ventaja de juego: la apariencia es solo estética.

**Crear el personaje desde una foto (fase 10).** En el editor, «Crear desde una foto» analiza la foto en
la GPU del navegador (§17):
1. Puntos de la cara y segmentación del pelo y la piel.
2. Rasgos: tono de piel, color y forma del pelo, forma de la cara, color de ojos, barba, gafas, marcas
   visibles.
3. Asignación a las piezas del catálogo que mejor encajan, con deslizadores ajustados a las proporciones.
4. **Si ninguna pieza encaja, se crea una nueva.** Los peinados y las barbas son paramétricos, así que se
   ajusta uno a la silueta de la foto. Las gafas, las marcas y los accesorios singulares se generan con un
   modelo de imagen local. Lo hace en el estilo del juego y sobre la plantilla de la ranura (máscara,
   tamaño, pivote y huesos), para que funcione con todas las animaciones.
5. Control automático de la pieza: transparencia real, tamaño, paleta y que no se rompa en ninguna
   animación. Después se guarda en el servidor como «pieza generada» del usuario, igual que una foto:
   persiste, se reutiliza en otros personajes y se puede borrar.

Siempre se puede retocar el resultado a mano. Sin GPU suficiente, la creación hace solo el paso 3, que no
necesita GPU, o encarga la generación al anfitrión de una sala (§17).

*Hecho en la 0.9:* el editor tiene cinco partes. **Cuerpo y ropa** (lo de la 0.6.1). **Cara**: forma (ovalada,
redonda, cuadrada, alargada, de corazón), ojos (almendrados, redondos, rasgados, caídos) y su color (6), cejas,
nariz, boca, orejas y arrugas. **Vello y marcas**: barba (sombra, perilla, corta, larga), bigote (fino, poblado,
herradura) y hasta 4 marcas con posición libre (cicatriz, pecas, lunar, tatuaje y pintura de guerra en 5 colores, y
la pintura de sangre del logro). **Complementos**: tocado (gorro, sombrero, pañuelo y, por logros, corona, velo,
laurel y yelmo), gafas (redondas, cuadradas, parche y, por logros, antifaz y gafas de taller), guantes (cuero,
vendas) y joyas (collar, pendientes y, por logros, brazalete, brújula, colmillos, insignia y medalla). **Poses**: de
presentación (firme, brazos cruzados, mano en la cadera), que se ve al empezar la partida, y de victoria (puños
arriba, un brazo, reverencia), al ganar. La vista previa anda, se presenta o celebra, con el camafeo al lado. El
camafeo talla la cara entera y todo lo que va en la cabeza y el cuello; la figura del mapa lleva lo que se lee a su
tamaño (ojos, barba y bigote, gafas, tocado, joyas, guantes y la pintura). Los bots nuevos llevan complementos según
su semilla, nunca piezas de logros. «Crear desde una foto» hace el paso 3 sin GPU: lee en un canvas la piel, el
color y el largo del pelo y la barba de un retrato de la biblioteca y avisa de lo que hay que revisar.

*Hecho en la 0.9.1:*
- **Pelo** (parte propia del editor): el peinado con largo y volumen continuos, raya (sin, a un lado, al centro),
  flequillo (sin, recto, de lado, largo) y mechas (mechones, puntas, mechón delante) en 6 colores.
- **Deslizadores continuos**: tono de piel (entre los de la paleta, sin saltos) y su calidez, complexión, hombros,
  piernas y estatura. Los personajes de antes se ven igual: sus valores enteros siguen valiendo.
- **Ropa**: 11 cortes (túnica, chaqueta, capa, peto de cuero, vestido, mono de faena, abrigo largo, chaleco, poncho,
  chaqueta cruzada y harapos).
- **Gesto de burla** (6: ven aquí, carcajada, aplauso lento, bostezo, encogerse de hombros, señalar y reír): se elige
  en Poses, con vista previa. En la partida, un botón lo hace (en la ficha de alguien a quien ves, dirigido a él).
  Dura 1,8 s, se puede repetir a los 8 s, te para si ibas andando y no se puede hacer escondido, porque te delataría.
  Lo ven quienes te ven, en tu figura y en su registro («… se burla de ti»), y no cambia nada del juego. Los bots
  agresivos y manipuladores se burlan a veces de quien huye de ellos o cae, con su propia tirada, sin tocar el azar
  de la partida.
- **Pasos 1 y 2 en la GPU**: el modelo de partes de la cara (§17) da los puntos de la cara (ojos, cejas, punta de la
  nariz, comisuras, barbilla, contorno, orejas y pelo), que se dibujan sobre la foto, y los rasgos: forma de la cara,
  ojos, cejas, nariz, boca, orejas, pelo (largo, volumen y flequillo), barba, gafas, gorro y joyas. Sin los modelos o
  sin GPU ni memoria para WASM, el análisis de la 0.9.
- **Pasos 4 y 5**: piezas generadas para dos ranuras, marca de la cara (48 px) y emblema del pecho (64 px), con
  SD-Turbo desde una descripción y, si se quiere, una foto. Se controlan (fondo quitado, recorte a la máscara de la
  ranura, paleta corta, que tengan forma y no se salgan) y se guardan en el servidor, hasta 24 por usuario. Van como
  calcomanías (2 como mucho) pegadas a la cabeza o al pecho, así que siguen todas las animaciones. Las ve quien vea
  al personaje; solo su dueño las pone o las borra. Los bots no las llevan.

*Hecho en la 0.9.2:* también se generan **gafas** (sobre los ojos; de lado, estrechas; de espaldas no se ven) y
**tocados** (encima del pelo y del gorro, en todas las vistas), de 64 px y con su máscara. Se lleva uno de cada y hasta
4 piezas. Si el propio equipo no puede generarlas, se **encargan a la sala**: las genera quien presta su GPU para
piezas (§17), con la descripción y, si se elige, el retrato del que la pide; la pieza vuelve por el mismo control que
una subida y queda en sus piezas, con un aviso.

**Identidad.** Color identificativo, epíteto («la Implacable») y biografía corta para la presentación.
Foto de victoria opcional y foto de caído (por defecto, el retrato en blanco y negro). Plantillas guardadas
en el servidor, reutilizables entre partidas y dispositivos.

---

## 6. Acciones

| Acción | Duración | Coste | Requisitos | Riesgo / consecuencia |
|---|---|---|---|---|
| Desplazarse | Según ruta | Energía si corres | — | Ruido (te pueden oír); terreno |
| Explorar | Continua | Baja | — | Descubre regiones y PDI (+favor la primera vez) |
| Buscar recursos | 6–10 s | 6 energía | — | Agota la casilla; puede revelar trampas |
| Investigar PDI | 10–20 s | 8 energía | Estar en un PDI | Botín raro o **información** (próximo evento, rastro) |
| Esconderse | 2 s | — | Cobertura o Camuflaje | Moverse rápido o atacar lo rompe |
| Vigilar | Continua | — | — | +detección y alerta de intrusos; no regeneras |
| Descansar | Continua | — | — | Regenera mucho; −8 detección (vulnerable) |
| Curarse | 4–8 s | Objeto | Medicina o Primeros auxilios | Interrumpible |
| Fabricar | 8–25 s | Materiales | Receta, a veces Ingenio | Interrumpible |
| Preparar trampa | 6 s | Materiales | Receta | Máx. 2 activas (Trampero 3) |
| Encender fuego | 5 s | Madera + yesca | — | Humo visible a 25 casillas |
| Perseguir | Continua | Energía | Ver al objetivo | Iniciar combate al alcanzarlo |
| Escapar | Instantánea | Energía | — | Ruta automática lejos de amenazas |
| Atacar / Emboscar | — | — | Alcance; emboscada si no te ven | Abre encuentro; sorpresa si no te detectaron |
| Negociar | Instantánea | — | Ver al otro (o aliado) | Alianza, pacto, comercio, información |
| Compartir | Instantánea | — | ≤3 casillas | Sube reputación |
| Robar | 3 s | 10 energía | Adyacente | Sigilo vs Instinto; si fallas, combate. A un aliado = traición |
| Pedir mecenas | 20 s de entrega | Favor | — | El dron es visible para los cercanos |

*Hecho en la 0.7:* buscar (8 s, 6 de energía; agota un radio de 2 casillas durante 5 min), investigar un
punto de interés (14 s, existencias limitadas), rebuscar en el alijo del Obelisco (3 s), beber junto a una
orilla, un río o un manantial (3 s), usar, equipar, tirar y recoger, fabricar, curarse (4 s), descansar,
vigilar, esconderse (2 s, con cobertura 5 o Camuflaje), atacar (si está lejos, persigue y ataca al
alcanzarle), negociar alianzas, abandonarlas, dar objetos a un aliado y traicionar. Todo pasa por una sola
intención validada, `match:act`, igual para humanos y bots; moverse o ser atacado interrumpe lo que se
hacía sin gastar nada.

*Hecho en la 0.8.1:* encender fuego (5 s), poner una trampa (6 s; con Trampero, la mitad y una activa más; la
más antigua se desmonta), montar el refugio (8 s), lanzar una bengala (14 casillas) o un explosivo (6), la bomba
de humo (también para escapar de un combate), la antorcha, robar (3 s y 10 de energía; Sigilo contra Instinto;
si sale mal, el otro ataca; a un aliado es traición), liberar a quien está atrapado (4 s), pedir a los mecenas,
comprar en el mercado negro, proponer pactos y trueques y contar lo que sabes. Todo por `match:act`.

---

## 7. Mapa

### 7.1 Generación procedural por semilla

Rejilla de 64², 96² o 128² casillas (1 casilla ≈ 20 m). Altura y humedad con ruido fractal. Lagos en
mínimos locales, ríos por descenso de pendiente desde manantiales de montaña, biomas por altura × humedad.
Llanura central para el Obelisco. Puntos de interés por muestreo Poisson con restricciones, caminos entre
ellos (A* barato en llano), puentes y vados en los cruces con ríos, y nombres generados ("Bosque de los
Susurros", "Cumbres del Eco"). El **servidor genera** la rejilla de juego (terreno, alturas, ríos, PDI) y la
envía compacta: es barato en CPU y así no hay problemas de determinismo entre navegadores. Lo pesado va en
GPU (§17):
- El mapa ilustrado (relieve sombreado, texturas, vegetación, agua animada) lo dibuja cada cliente con
  WebGL/WebGPU.
- Los pasos de generación que necesiten GPU (erosión, síntesis de texturas, decorado por IA) los calcula
  **la GPU del anfitrión de la sala** a partir de la semilla. El servidor guarda el resultado y lo reparte.
  Solo puede ser visual o comprobable: nada de lo que calcula el anfitrión decide el juego sin que el
  servidor lo valide.

*Hecho en la 0.6:* relieve y humedad por ruido, lagos, pantanos, de 2 a 3 ríos desde manantiales de
montaña, de 6 a 10 puntos de interés por muestreo con distancia mínima (ruinas, poblados, cuevas y los
manantiales), con nombre propio, y caminos desde la explanada hasta poblados y ruinas (con vados en los
ríos). Cada casilla pertenece a la región de su punto de interés más cercano; entrar en una región la
descubre y su nombre aparece en tu mapa (*desde la 0.6.4* el nombre ni siquiera viaja en los datos de la
partida hasta que llegas; al terminar se revelan todos). Todo esto se hace en la CPU del servidor en milisegundos, así que
de momento no hace falta la GPU del anfitrión para el mapa.

### 7.2 Biomas

Los biomas que existen en la partida (todos menos instalación y cueva/refugio, que llegarán con los puntos de
interés de la fase 8) usan las cifras de `packages/shared/src/game/terrain.ts`. Las de visión (bosque ×0,85 y
×0,7, altura ×1,15 y ×1,3) son más suaves que las del primer borrador de esta tabla y se mantienen con la arena
completa de la 0.6.

| Bioma | Coste mov. | Visión propia | Cobertura | Recursos | Peligros |
|---|---|---|---|---|---|
| Camino | 0,8 | 1,0 | −8 | — | Expuesto |
| Pradera | 1,0 | 1,0 | −4 | Hierbas, raíces, piedras, caza menor | Expuesto, calor |
| Playa/orilla | 1,1 | 1,0 | −4 | Agua turbia, conchas, pesca | — |
| Bosque | 1,4 | 0,85 | +6 | Madera, palos, ramas, bayas, resina, plumas | Incendios, bestias |
| Bosque denso | 1,8 | 0,7 | +10 | Lo mismo, más rico | Emboscadas |
| Pantano | 2,2 | 0,8 | +6 | Hierbas raras, resina | Enfermedad |
| Zona rocosa | 1,5 | 1,0 | +3 | Piedra, pedernal, cuevas | Derrumbes |
| Montaña | 2,5 | 1,15 | +3 | Pedernal, nieve (agua) | Frío nocturno, caídas corriendo |
| Cumbre | 3,0 | 1,3 | −4 | Nieve | Frío constante |
| Río / vado | 2,0 | 1,0 | −4 | Agua, pesca | Corriente |
| Lago | Nadar 3,0 | 1,0 | −8 | Agua, pesca | Energía, sin acciones |
| Ruinas | 1,3 | 0,9 | +5 | Chatarra, cuerda, tela, herramientas | Trampas antiguas |
| Poblado | 1,1 | 0,9 | +4 | Raciones, tela, cuerda, medicinas básicas | Disputado |
| Instalación | 1,2 | 0,9 | +3 | Medicinas, gafas, explosivos | Defensas automáticas |
| Obelisco | 1,0 | 1,0 | −8 | El mejor botín | Estallido inicial |
| Cueva/refugio | 1,2 | 0,6 | +8 | — | Descanso +50%, protege del clima |

### 7.3 Evolución de la arena

Zona segura circular que se cierra por etapas (aviso de 30 s, cierre de 60–90 s, daño creciente fuera),
con centro aleatorio dentro de la zona actual. Además: incendios que queman y dejan ceniza sin recursos ni
cobertura, inundaciones, derrumbes que bloquean pasos, sectores sellados, PDI temporales (mercado negro,
cuevas nuevas), cajas de suministro y reabastecimiento del Obelisco. El mapa no deja de cambiar.

*Hecho en la 0.8:* cinco cierres planificados al empezar con su propio azar (el centro del siguiente círculo no
se conoce hasta su aviso): el primero avisa al 45 % de la duración objetivo y el último termina hacia el 85 %.
Cada cierre avisa 30 s antes y se cierra en 60–90 s. Fuera se pierde del 10 % al 35 % de la salud máxima por
minuto, según la etapa, y no se regenera. Dos minutos después del último cierre llega un derrumbe que deja la
zona en nada, para que ninguna partida se quede con dos escondidos que no se cruzan. La velocidad (Lenta ×1,25,
Normal, Rápida ×0,75) sale de la sala; con ritmo Ilimitado o «Desactivada» no hay zona. Los incendios dejan
ceniza sin botín ni cobertura.

*Hecho en la 0.8.1:* inundaciones y marea creciente (la tierra junto al agua pasa a ser agua: se nada, no se
esconde nadie y se apagan los fuegos), derrumbes que cortan el paso 5 min, sectores sellados (una casilla de la
retícula A–L × 1–12, nunca la del centro del próximo círculo) y lugares temporales: la cueva que abre un temblor
y el mercado negro. El servidor planifica las rutas con esas capas y la vista previa del cliente, con las mismas.

### 7.4 Visibilidad

- **Arena abierta:** todos ven a todos los que **no están ocultos**. Un oculto desaparece del mapa
  ajeno (queda un "visto por última vez"), salvo para aliados y para quien lo detecte.
- **Información parcial (por defecto desde la 0.9.3):** ves a tus aliados y a quien está cerca (18 casillas de día,
  12 de noche, o tu vista si llega más lejos); del resto sabes por **rumores** y **ruidos**.
- **Niebla de guerra:** cada uno ve solo lo que percibe (visión, ruido, humo) más lo de sus aliados.
- **Regla de oro para bots:** su percepción es **exactamente** la vista filtrada que recibiría un humano en
  su asiento con ese modo (misma función `computeView`), más su memoria. Nunca información privilegiada.

*Hecho en la 0.6.3:* cuando alguien sale de tu vista (niebla, distancia o noche), en el sitio donde lo viste
queda una marca: un anillo discontinuo de su color con su nombre y «hace …». Se apaga en dos minutos y
desaparece al volver a verlo o si cae. Es memoria de tu cliente: el servidor no manda nada que no vieras.

*Hecho en la 0.9.3:* **tres modos** (Arena abierta, Información parcial y Niebla de guerra) y la parcial por defecto
en las salas nuevas. En la parcial, a los 90 s y después cada 2 min corre un rumor público: «Se rumorea que X anda
por el sector F7» (una cuadrícula de 12 × 12 sobre el mapa), con una marca en el centro del sector durante 25 s; le
toca a quien hace más tiempo que no sale. Los combates, las explosiones, las trampas que saltan y rebuscar en el
alijo o en un lugar hacen **ruido**: unas ondas en el mapa durante 20 s que todos ven, aunque no vean a nadie. Los
bots agresivos van a mirar. **Explorar informa:** al descubrir una región (salvo el Obelisco y el primer medio
minuto) se ven las trampas y minas ajenas a 12 casillas o menos, o a quien se divisa a lo lejos (4–25 casillas, con
la dirección), o un lugar sin explorar cerca. Las bestias, en la parcial, solo se ven de cerca.

### 7.5 Interacción

Zoom y arrastre (rueda, pellizco), tocar a un personaje → tarjeta (foto, nombre, humano/bot, estado, salud
si es visible, última posición, alianzas). Tocar casilla → destino con ruta y tiempo estimado
previsualizados. Capas: peligros, recursos conocidos, PDI, eventos. En el mapa se ven los **personajes
animados** (§5.9) con el color del jugador y movimiento interpolado suave; la foto solo aparece en la
tarjeta y en la interfaz.

*Desde la 0.6* el mapa es el ilustrado, con un botón para el modo holograma (curvas turquesas y retícula de
sectores A–L por 1–12) y la noche oscureciendo la arena. *En la 0.6.1* se rehízo el dibujo para que no
parezca un mosaico con pegatinas: suelo continuo con bordes de bioma naturales, orillas con espuma, ríos y
caminos curvos, explanada empedrada, árboles y montañas repartidos sin rejilla, casas con su pozo, ruinas,
cuevas y braseros, todo con la misma luz y sus sombras, nítido a cualquier zoom. De noche se encienden las
ventanas, los braseros y la brasa del Obelisco. Los objetos pueden usar sprites pintados (SpriteCook) cuando
están en `public/map/`.

*En la 0.6.3:*
- **Tarjeta del participante:** se abre al tocar a alguien en el mapa o su fila en «Participantes». Lleva su
  retrato, nombre y epíteto, el distrito, si es humano o bot (con su carácter y dificultad), el estado si
  dice algo (sin conexión, piloto automático, caído, ha ganado), dónde está para ti («A 12 casillas · ≈ 25 s»
  o «Fuera de tu vista desde hace 1 min 20 s») e «Ir hacia aquí». En escritorio sale junto al personaje; en
  el móvil, como hoja abajo. Se cierra con su botón, con Esc o tocando el mapa.
- **Ruta y tiempo antes de moverte:** con ratón, al pasar por encima de una casilla se ven la ruta y el
  tiempo, y el clic va. Con el dedo, el primer toque los enseña y el segundo en la misma casilla (o el botón
  «Ir · ≈ tiempo») va; caduca a los 8 s. Si está demasiado lejos para una orden, se dice ahí mismo. Es el
  mismo cálculo que hace el servidor al recibir la orden.
- *Desde la 0.7:* la tarjeta muestra la salud que se le ve, el arma, la reputación y los estados visibles,
  y desde ella se ataca (o se traiciona), se propone o abandona una alianza y se le dan cosas a un aliado.
  El mapa pinta los objetos del suelo, las cajas del alijo, el destello de los golpes y la barra de salud de
  quien está herido o peleando. Las capas de peligros y eventos llegaron con la fase 9.
- *Desde la 0.8.1:* el mapa pinta fuegos con su humo y su luz de noche, trampas (las tuyas y las descubiertas),
  refugios, nubes de humo, bengalas, explosivos con su radio, drones de mecenas, bestias, minas descubiertas,
  cuevas nuevas, las cajas del espejismo y tu misión; el agua desbordada y la ceniza con bordes orgánicos, las rocas
  de un derrumbe, el sector sellado rayado y la lluvia de ceniza. La tarjeta añade pactos, trueques, robar,
  liberar y contar lo que sabes, y el historial de tratos con esa persona. En escritorio el mapa se queda a la vista
  mientras se desplaza el panel; en el móvil, un resumen de los medidores va encima del mapa.
- *Desde la 0.9.2:* en el móvil, las acciones también van encima del mapa, en una barra abajo: en combate, lo que
  se elige cada ronda; si no, la propuesta que te han hecho, lo que estás haciendo (con «Parar») y las acciones del
  sitio, que se deslizan de lado. Se aparta mientras eliges ruta, apuntas o miras una tarjeta. La ruta (la prevista
  y la que hace el servidor) rodea las trampas y minas ajenas que ves: pisarlas cuesta como 25 casillas más, así que
  si es el único paso, se pasa.

---

## 8. Recursos, inventario y fabricación

**Inventario con dos límites:** 8 huecos (+4 con mochila) y peso (carga máx. por Potencia). Por encima de la
carga: −30% velocidad y más gasto de energía; no se puede pasar del 150%. **Equipo:** Arma · Protección ·
Utilidad.

**Catálogo base:**
- *Comida:* bayas (alguna venenosa), raíces, pescado/carne cruda (riesgo) o asada, raciones, galletas energéticas.
- *Agua:* turbia (35% de enfermar si no se hierve o purifica), potable, pastillas potabilizadoras, cantimplora (3 usos).
- *Materiales:* palo, rama flexible, piedra, pedernal, cuerda, tela, chatarra, plumas, hierbas, resina, madera.
- *Herramientas:* cuchillo, encendedor, red, brújula (apunta a la zona), prismáticos, gafas nocturnas, mochila, lona.
- *Armas* (daño base): puños 7, cuchillo 16 (rápida, sangrado), honda 14 (dist.), cuchillos arrojadizos 15 (dist., 3),
  lanza 22 (alcance), machete 23, maza 24 (aturde), arco 24 (dist., flechas), arpón 25, espada corta 26 (rara),
  hacha 28 (lenta, Pot 5).
- *Protección:* chaqueta acolchada (−10%, abrigo), chaleco de cuero (−18%), escudo improvisado (bloqueo),
  armadura ligera (−25%, −5% velocidad, rara).
- *Medicina:* vendas, ungüento, antídoto, analgésico, estimulante, botiquín.
- *Especiales:* mapa del sector, bengala, bomba de humo, explosivo improvisado, veneno (unta el arma).

**Recetas:** lanza (palo + piedra + cuerda), arco (rama flexible + cuerda; Ing 4), flechas ×5 (palos + plumas +
piedra), honda (cuerda + tela), hacha de piedra, maza, escudo, vendas ×2 (tela), ungüento (hierbas + agua
potable), antorcha, trampa de lazo, trampa de pinchos (Ing 5), refugio, veneno (bayas oscuras ×2),
explosivo (Ing 8, raro). Cocinar y purificar requieren fuego.

*Hecho en la 0.7:* 46 objetos con peso y pila (`packages/shared/src/game/catalog.ts`), 8 huecos (+4 con
mochila) y la carga de Potencia: por encima va un 30 % más lento y no pasa del 150 %. Tablas de botín por
terreno, por tipo de lugar y del alijo del Obelisco (1,6 objetos por participante) en `loot.ts`. Catorce
recetas atómicas (se validan al empezar y al terminar; los materiales se gastan al final): lanza, arco
(Ing 4), flechas ×5, honda, hacha de piedra (Ing 3), maza, escudo, cuerda trenzada, vendas ×2, ungüento,
veneno (Ing 3), asar pescado y hervir agua (con encendedor o pedernal) y potabilizar con pastillas. Una
prueba comprueba que todas se pueden hacer con lo que da la arena y que ninguna necesita su propio
resultado. Arco, honda y cuchillos arrojadizos gastan munición; al caer, todo lo que llevabas queda en el
suelo para quien llegue.

*Hecho en la 0.8.1:* 60 objetos y 20 recetas: antorcha (5 min de llama), trampa de lazo, trampa de pinchos
(Ing 5), refugio, explosivo improvisado (Ing 8) y asar carne (la que dejan las bestias); yesca, resina, lona y
chatarra salen en las tablas de botín, y la bengala y la bomba de humo, en ruinas y en el alijo. Asar y hervir
piden un fuego al lado en vez de un encendedor.

*Hecho en la 0.9.3:* el inventario aconseja. Si llevas un arma o una armadura mejor que la puesta, «Ponerte lo
mejor» la equipa; si algo no sirve para nada de lo que llevas (ni receta ni uso), sugiere tirarlo para aligerar.
Primero salen las recetas que puedes fabricar ya (con el número de veces) y las demás, plegadas, en «Te falta
algo»; cada objeto dice para qué recetas sirve.

---

## 9. Combate

1. **Inicio:** atacar a alguien a tu alcance (c/c ≤1,5 casillas; distancia según arma y visión). Si el objetivo
   no te había detectado → **ataque sorpresa**: golpe gratis con daño de emboscada y sin reacción esa ronda.
2. **Distancia del encuentro:** *Cerca* o *Lejos*. Quien lleva arma a distancia dispara desde Lejos; el de
   cuerpo a cuerpo debe **Acercarse** (y recibe un disparo si el otro dispara).
3. **Acciones por ronda:** Atacar · Defender (−50% daño, +20% en tu próximo golpe si te atacaron) · Esquivar
   (esquiva ×2,5; si aciertas, el atacante pierde energía) · Habilidad · Objeto · Acercarse/Alejarse · Huir ·
   Tregua (si ambos la eligen, termina el combate).
4. **Resolución simultánea por iniciativa** (Reflejos + velocidad de arma + pequeño azar): si el primero
   mata, el segundo no actúa.
5. **Daño** = base del arma × multiplicador (Potencia o Instinto) × varianza (±15%) × crítico (×1,6) ×
   terreno (altura +10%, agua −15%) × sorpresa − protección. **Azar controlado:** varianza corta, sin tiradas
   todo-o-nada.
6. **Heridas:** filo → sangrado; contundente → aturdir o fractura; fuego → quemado; veneno.
7. **Huida:** `35% + 5%·(Ref propio − Ref máx perseguidor)` ± terreno (bosque +10%, denso +15%, abierto −10%),
   −10% con <30% PV, Carrera +25%. Si sale bien, te alejas 3 casillas con ventaja; si falla, recibes los
   golpes con +25% (espalda expuesta).
8. **Energía:** atacar 8 (pesadas 12), defender 4, esquivar 12, huir 15.
9. **Múltiples:** aliados y espectadores a ≤2 casillas pueden **unirse**. Flanqueo: +10% acierto por atacante
   extra sobre el mismo objetivo. La defensa cubre del todo solo al primero.
10. **Interfaz:** panel con fotos, nombres, salud, equipo, acciones con temporizador, desarrollo ronda a
    ronda y resultado. Los espectadores cercanos lo siguen en vivo.
11. **Registro persistente** de cada combate (participantes, rondas, daño, desenlace) en el historial.

*Hecho en la 0.7:* el motor por rondas de la fase 5 dentro de la partida (`packages/engine/src/encounter.ts`).
Una ronda cada 2,5 s; quien está al mando elige y su elección se repite hasta que cambie (las de un solo
uso, como huir, curarse o pedir tregua, se gastan); sin elegir, decide su estrategia, como a los bots.
Sorpresa si el otro no te ve o está distraído y no se da cuenta a tiempo; apoyo y relevo de los aliados a
3 casillas o menos (flanqueo); huida con unos segundos de ventaja; tregua de un minuto si la piden los dos;
la salud, la energía, la munición y los botiquines vuelven al personaje. Las rondas llegan a los
participantes y a quien ve el sitio, y quedan en el registro de la partida.

*Hecho en la 0.8.1:* combates de más de dos a la vez. Un encuentro tiene dos bandos y varios duelos simultáneos:
cada uno se bate con alguien del otro bando y los que sobran flanquean un duelo de su bando (+10 % de acierto
por cada uno y su daño). Si alguien cae o huye, los demás se vuelven a emparejar (el relevo). El panel enseña a
todos los que pelean, su salud y contra quién. Los críticos contundentes pueden fracturar, y los bots que van
perdiendo usan la bomba de humo para escapar.

*Medido en la 0.9.3 (sin cambios de reglas):* en 48 partidas de 16 bots, 1 de 1.470 combates acaba en tablas por
llegar a las 40 rondas, así que el tope no sirve para salvarse. Uno contra varios no es una sentencia: el que está
solo cae en el 43 % de los duelos, huye en el 38 % y gana el 19 %. Lo que sí sale es que los atributos pesan mucho:
Titán y Cazador ganan el doble de lo que les toca, y Diplomático y Superviviente no ganan ninguna (ver §16).

---

## 10. Social: alianzas, pactos y traiciones

- **Alianza** (tamaño máx. configurable, por defecto 3): visión compartida, aliados ocultos visibles entre sí,
  marcadores/pings y chat privado, sin fuego amigo (atacar requiere *Traicionar*), defensa automática
  (≤3 casillas, según estrategia), +15% búsqueda con un aliado cerca, −20% tiempo fabricando juntos,
  flanqueo, comercio a ≤3 casillas.
- **Pactos:** no agresión de 5/10/15 min, intercambio objeto por objeto (atómico en servidor), compartir
  información (PDI descubiertos, recursos conocidos).
- **Romper:** *Abandonar* (pacífico, −5 reputación), *Traicionar* (golpe sorpresa ×1,5 y el traicionado no
  puede defenderse la primera ronda; −30 reputación; anuncio global "¡TRAICIÓN!"; la víctima gana *Sed de
  venganza*, +10% daño contra el traidor) o *Robar* a un aliado.
- **Reputación** pública 0–100 (inicial 50): sube cumpliendo pactos, compartiendo, curando y defendiendo;
  baja traicionando y rompiendo pactos. Los bots la usan y **recuerdan** quién traicionó a quién.
- **Historial de relaciones** por partida (cronología de alianzas, pactos y traiciones) y entre partidas (con
  cada usuario: partidas juntos, alianzas, pactos, traiciones y bajas en los dos sentidos; los bots, juntos).
- **Chat:** global (todo el servidor), de sala (lobby) y de partida (desactivado / solo alianza / todos,
  según configuración). Los eliminados pasan al chat de espectadores.

*Hecho en la 0.7:* propuestas que caducan a los 30 s (un bot o el piloto automático responden tras un
momento, según su sociabilidad, su lealtad, la reputación de quien propone y si ha traicionado antes),
alianzas de hasta 3, secretas para los demás, con visión compartida, aliados siempre visibles entre sí,
defensa automática a 3 casillas o menos, +15 % al buscar con un aliado cerca, dar objetos y chat privado
de alianza (no se guarda). Abandonar cuesta 5 de reputación; traicionar, 30, se anuncia a todos, golpea
×1,5 por sorpresa, el traicionado no puede defenderse en la primera ronda y gana Sed de venganza (+10 % de
daño contra quien le traicionó).

*Hecho en la 0.8.1:* pactos de no agresión de 5, 10 o 15 min (Labia, un 50 % más largos): atacar antes lo rompe
(−15 de reputación y se entera toda la arena) y cumplirlo da +3 a los dos. Trueques atómicos a 3 casillas o menos.
Contar lo que sabes (las regiones descubiertas y las trampas vistas). Robar a un aliado es traición. Historial de
relaciones de la partida en la tarjeta de cada participante: lo público, lo tuyo y lo de tu alianza. Chat de
espectadores para los caídos y quien solo mira, que los vivos no leen; el chat de partida (alianza o todos) ya
está en la pantalla de la partida. *Hecho en la 0.9:* el historial de relaciones entre partidas, en el historial de
cada usuario (§14).

*Hecho en la 0.9.2:* los bots negocian. Proponen pactos también a sus iguales (los sociables y los prudentes, si no
tienen las de ganar ni las de perder) y los aceptan más entre iguales. Proponen trueques sin ver la mochila de nadie:
piden lo más corriente de lo que les falta (agua, comida, vendas), cambiando cada vez, y ofrecen lo que menos les
sirve y más suele servir a otros (un arma solo si es mejor que la que se le ve al otro). Se acercan a negociar con un
aliado o con quien tienen un pacto. Si les piden algo que no llevan pero llevan otra cosa de lo mismo, regatean: dicen
que no y ofrecen eso. Con un aliado o un pacto aceptan perder un poco. En 4 partidas de 16 bots, los pactos pasan de
4 a 23 y las propuestas de trueque, de 0 a 28 (los trueques hechos siguen siendo pocos: casi nadie lleva de sobra lo
que otro necesita).

*Hecho en la 0.9.3:* **memoria social de los bots**. Cada bot recuerda lo que le han hecho en la partida: un
rescate, un regalo, información o un trueque suman confianza; un robo, un pacto roto, abandonarle o atacarle la
restan, y una traición mucho más. Pesa al aceptar y proponer alianzas, pactos y trueques, al elegir presa (a quien
le hizo daño lo busca con más ganas) y al pensar en traicionar (cuesta más traicionar a quien le salvó). Así sus
decisiones tienen historia y una traición tiene consecuencias. **Solo puede quedar uno:** si todos los que quedan
son de la misma alianza, los Arquitectos lo anuncian y la disuelven al minuto (se puede golpear primero, con la
sorpresa de la traición); desde el aviso no hay alianzas ni pactos nuevos, y nunca puede aliarse todo el que queda
en pie. La victoria de distrito, si la sala la tiene, sigue igual.

---

## 11. Audiencia y mecenas

**Favor** (moneda personal), multiplicado por Carisma y rasgos: primera sangre +25, eliminación +20 (+10 si
la víctima tenía más bajas), huida a vida baja +12, traición +30, formar alianza +5, objetivo secreto +40,
nueva región +3, sobrevivir dentro de un evento +8.

**Catálogo de mecenas** (entrega en 20 s; el dron se ve cerca): agua potable 12, ración 15, vendas 18,
antídoto 25, estimulante 25, flechas ×5 20, cuchillo 30, mapa del sector 35, gafas nocturnas 40,
botiquín 45, chaleco de cuero 50, arco 55.

*Hecho en la 0.8.1:* el favor con todas sus fuentes, multiplicado por `favorMult` (Carisma, Distrito XI, Showman,
Sangre fría, Antipático) y por Dramático (+30 % en combates y eventos) y Oportunista (+50 % en traiciones). El
catálogo entero con el precio de cada uno (−3 % por punto de Carisma sobre 5; Showman, −20 %): el dron sale del
borde, se ve a 12 casillas y llega en 20 s adonde estés. El mercado negro vende lo mismo a mitad de favor y al
momento. Los bots piden lo que les falta (medicina, agua, comida o un arma).

---

## 12. Eventos dinámicos — el Director de los Arquitectos

Motor modular: cada evento es un módulo con **peso, requisitos** (fase, hora, clima, población), **área**,
**aviso**, **efecto por tick**, **fin**, **notificaciones** y **registro**. Un *Director* (como el de
Left 4 Dead) gasta un **presupuesto de intensidad** por fase. Si hay demasiada calma (sin combates en X min),
aumenta los eventos de convergencia; tras un clímax, concede respiro.

**Reglas contra la injusticia:** avisos ≥10 s en todo lo dañino, siempre hay ventana de escape, ningún evento
quita más del 35% de la salud máx. a una persona por minuto, nada apunta a un único jugador salvo los
sociales o anti-acampada (que tienen respuesta), y hay compensación para el que va por detrás.

| Categoría | Eventos |
|---|---|
| Ambientales | Tormenta eléctrica (rayos con aviso de 3 s; Distrito V inmune) · Incendio forestal (se propaga por bosque/pradera, deja ceniza) · Niebla espesa (visión ×0,4) · Lluvia torrencial (sin fuego, apaga incendios, enmascara ruido) · Inundación (orillas → agua 3 min) · Ola de calor (sed ×2,5) · Helada nocturna · Manada de bestias (cazan por detección, temen el fuego) · Derrumbe (bloquea pasos) · Temblor (aturde, abre una cueva con botín) |
| Organización | Envío de suministros (cajas anunciadas: carrera) · Reabastecimiento del Obelisco · Reducción de arena · Campo de minas temporal · Sector sellado · Gran desafío ("el primero en llegar a X gana Y") · Cazador de los Arquitectos (anti-acampada) · Mercado negro (PDI temporal a mitad de precio) |
| Sociales | Recompensa por el líder en bajas (su posición se revela cada 30 s) · Rumor (se revela una alianza u objetivo) · Dilema (salvar a un aliado atrapado o llevarse el suministro) · Tregua forzada con bonificación · Misión secreta individual · El Ojo de los Arquitectos (todas las posiciones 10 s) |
| Inesperados | Eclipse (oscuridad 60 s) · Lluvia de ceniza · Silencio (sin chat ni pings 2 min) · Ronda de clemencia (+20% salud a todos) · Intercambio forzoso · Espejismo (3 cajas, una real; Instinto ≥7 detecta las falsas) · Marea creciente · Noche eterna · Lotería del favor (compensación) |

*Hecho en la 0.8:* el Director (`packages/engine/src/director.ts`) elige un evento cada 4 min de media (÷ la
intensidad de la sala: Baja ×0,6, Media, Alta ×1,5, Caos ×2,4; antes en la intensificación y el final), nunca
durante el estallido, sin repetir uno en 6 min y con 2 a la vez como mucho (3 en Caos). Tras unos minutos sin
combates (4 en el desarrollo, 2,5 en la intensificación, 1,5 en el final) triplica el peso de los de
convergencia; tras una caída da 90 s de respiro sin nada dañino. Quince eventos: envío de suministros,
reabastecimiento del Obelisco, gran desafío, niebla espesa (hay niebla de guerra aunque la sala sea visible),
eclipse, ola de calor, helada nocturna (frío fuera de refugio), tormenta eléctrica (rayos con 3 s de aviso;
el Distrito V no los teme), incendio forestal (se extiende por bosque y pradera y deja ceniza), lluvia
torrencial (apaga el fuego y disimula), ronda de clemencia, el Ojo de los Arquitectos, recompensa por el
líder, cazador de los Arquitectos (anti-acampada: quien lleva 4 min quieto aparece en el mapa) y Silencio
(callan el chat de sala y los bots). Todo lo dañino avisa con 10 s o más y, entre la zona y los eventos,
nadie pierde más del 35 % de su salud máxima en ningún minuto. Los eventos y sus marcas son públicos (los ve
toda la Ciudadela) y los bots los tienen en cuenta: vuelven a la zona, esquivan rayos y fuego, van a por las
cajas y los desafíos y apuntan las posiciones reveladas.

*Hecho en la 0.8.1:* los 17 que faltaban, 32 en total: manada de bestias (cazan por el olfato, temen el fuego y
las antorchas, se abaten y dejan carne), inundación, derrumbe, temblor (aturde y abre una cueva con botín), campo
de minas (buscar las descubre), sector sellado, mercado negro, rumor (airea una alianza o un objetivo secreto),
dilema (un aliado atrapado frente a un suministro lejano), tregua forzada con premio, misión secreta, lluvia de
ceniza, intercambio forzoso, espejismo (con Instinto 7 se notan las cajas falsas), marea creciente, noche eterna y
lotería del favor (para los que van por detrás). Quien sobrevive dentro de un evento dañino gana 8 de favor. Los
bots huyen de bestias, minas y sectores sellados, van a por su misión y al mercado, y liberan a su aliado.

*Hecho en la 0.9.2:* las bestias buscan camino hasta su presa (una vez por segundo; no nadan ni suben a las cumbres):
rodean un lago en lugar de quedarse en la orilla. De cerca, o si no hay camino, van derechas como antes. Corregido el
dilema, que a veces no atrapaba a nadie y tiraba la partida.

*Medido en la 0.9.3:* el simulador cuenta los eventos que llegan a empezar: con intensidad media sale uno cada 3,5–4
min (6–8 por partida). Los que tocan relaciones ya existían (el rumor airea una alianza o un objetivo, el dilema
pone a prueba a una alianza, la tregua y el intercambio forzosos); ahora, liberar a un aliado del dilema cuenta como
un rescate en la memoria de los bots (§10). Si la encuesta dice que agobian, se baja la intensidad por defecto.

---

## 13. Bots

**Arquitectura:** *Utility AI* con personalidad, memoria y evaluación de riesgos, más un planificador ligero
tipo GOAP para cadenas de fabricación. Cada bot "piensa" cada 0,8–2,5 s (escalonado) en el servidor y emite
las **mismas intenciones** que un humano por la misma API validada.

- **Percepción:** la vista filtrada de su asiento (§7.4). **Memoria:** entidades vistas (última posición,
  amenaza estimada), recursos conocidos, eventos presenciados (ataques, traiciones y quién), confianza por
  participante (−100..100), mapa de peligros, regiones visitadas.
- **Consideraciones:** sed, hambre, salud, energía, seguridad, equipo, alianzas, objetivo secreto, zona.
- **Acciones evaluadas:** beber, comer, buscar, explorar, recoger, fabricar, descansar, curarse, esconderse,
  huir, ir a zona segura, atacar, emboscar, trampa, proponer/responder alianza, compartir, traicionar,
  robar, pedir mecenas, seguir/defender aliado.
- **Combate:** estima la probabilidad de victoria (simulación rápida; más precisa cuanto más difícil) y
  compara con su umbral de riesgo. Contra un humano no usa su build, que es secreta: supone la media
  (Equilibrado) con su distrito, que sí se ve. Contra un bot usa la suya, que es pública en el lobby.
- **Alianzas:** aceptar = f(confianza, reputación del otro, su Carisma, su amenaza, sociabilidad, paranoia,
  tamaño de la alianza, fase). **Traicionar** = f(pocos vivos, aliado débil con buen botín, desesperación) ×
  traición × (1 − lealtad).
- **Diálogo** (desde la 0.6.2): frases plantilla por voz y situación, en
  `packages/shared/src/game/phrases.ts`.
  - Ocho voces según la personalidad (fiero, prudente, receloso, frío, cordial, taimado, curioso y
    caótico) y trece situaciones. Ya se dicen las de la arena actual: al estallar la partida, al
    anochecer y al amanecer, al descubrir una región, al acechar o huir de alguien, al caer otro y al
    ganar. *Desde la 0.7* también las de proponer, aceptar o rechazar una alianza, traicionar y suplicar
    una tregua (tres frases por voz en cada situación).
  - Frases cortas (64 caracteres como mucho antes de poner el nombre), sin género gramatical de quien
    habla ni de a quien se dirige, y sin nada que el bot no haya percibido: ni lugares ni datos de nadie.
  - Solo hablan los bots: el piloto automático nunca habla por su jugador. Con el chat de partida
    desactivado no habla nadie.
  - No saturan: como mucho una frase cada 6 s en toda la partida y, por bot, una cada 20–50 s según su
    sociabilidad. Medido: unas 4 frases por minuto con 11 bots y unas 7 con 23.
  - Juego limpio: la frase solo la oye quien ve al bot y, si nombra a alguien, quien también ve a ese
    alguien (decir «Corre si quieres, Tal» delante de quien no ve a Tal le diría dónde está). Despedir a
    un caído lo oye cualquiera que vea al bot, porque la arena entera sabe quién ha caído.
  - Se ve en un bocadillo sobre su cabeza durante 5 s y en el registro, sin avisos emergentes. Los
    bocadillos no se pisan ni tapan caras: si dos hablan juntos, cada uno se abre hacia su lado.
  - Hablar no cambia la partida: el azar de las frases sale de tiradas propias, no del azar del mundo.
- **Dónde piensa cada parte:**
  - La utility AI corre en el servidor. Es barata en CPU y deja la partida reproducible.
  - **Decisión de la 0.6.2: los bots no se reparten entre las GPU de los clientes.** Con 23 bots en el
    mapa grande cuestan 0,8 ms de media por tick de los 100 disponibles (p95 3,5 ms). La IA son ramas y
    simulaciones pequeñas, no trabajo de GPU, y moverla a los clientes añadiría ida y vuelta por la red,
    fallos y validación sin que el juego fuera mejor. Se retoma si con 24 participantes el p95 del tick
    pasa de 25 ms o la media de 10 ms, o si llega un modelo que no quepa en la CPU del servidor.
  - **Hecho en la 0.9.1: un modelo de lenguaje pequeño en la GPU del anfitrión** (Qwen2.5-0.5B-Instruct, q4f16,
    WebGPU, alojado en la VM, §17) escribe frases nuevas para los bots según su carácter y la situación (las mismas
    situaciones que las plantillas). Es opcional: en la sala, «Prestar mi GPU para que los bots hablen con frases
    nuevas»; puede prestarla cualquiera de la sala y se prefiere al anfitrión.
    - El servidor encarga tandas de 4 frases, una cada vez y con plazo (10 min la primera, que baja el modelo;
      60 s las demás). Si vence o quien la hacía se va, vuelve a la cola; a los 3 fallos se deja de contar con él.
    - El trabajo **no lleva nada de la partida**: solo el carácter, la situación y unas indicaciones. Cada frase se
      comprueba en el servidor: hasta 64 caracteres, en letras latinas, sin números, emojis ni enlaces, con el
      marcador `{objetivo}` exactamente una vez si la situación nombra a alguien, sin nombres propios y sin insultos
      de una lista. Lo que no pasa se tira.
    - Cada carácter y situación guarda hasta 12 frases del modelo; cuando hay, el bot dice una de ellas el 60 % de
      las veces y si no, las plantillas. Hablar sigue sin cambiar la partida (comprobado con una prueba).
    - Sin nadie que preste su GPU, o si se va, se usan las plantillas. La partida nunca depende de su equipo.
  - **Decisión de la 0.9.1: la red de decisión Experto no va a la GPU del anfitrión.** Sus resultados serían
    jugadas: aunque el servidor las validara como las de un humano, un anfitrión tramposo podría devolver jugadas
    legales pero a su favor (que ningún bot le atacara) sin que se pudiera distinguir de una mala decisión, y la
    partida dejaría de ser reproducible con su semilla. La utility AI del servidor cuesta menos de 1 ms por tick.
    Si algún día se entrena una red para Experto, correrá en el servidor.
- *Hecho en la 0.6:* utility AI en el servidor (consideraciones de 0 a 1 combinadas con compensación,
  inercia y el ruido de su dificultad). Percibe lo mismo que un humano en su asiento (visión por terreno y
  noche, niebla), recuerda lo visto y olvida según su dificultad, y estima cada combate con el motor real.
  Decide entre ir al Obelisco al empezar, explorar regiones, acechar a quien cree poder vencer, huir de quien
  le supera, esconderse y esperar. La misma IA lleva a los humanos desconectados en piloto automático, con
  su estrategia. Con 23 bots en el mapa grande cuesta de media 1 ms por tick (p95 5 ms, de 100 disponibles):
  no necesita GPU.
- *Hecho en la 0.7:* además ataca (persigue y ataca a quien cree vencer), bebe, busca (con hambre, donde hay
  comida), fabrica lo que más le conviene, descansa, recoge lo que vale la pena del suelo, propone
  alianzas, ayuda a un aliado que pelea y traiciona al final si su lealtad es baja. Sin pensarlo como
  acción, empuña lo mejor que lleva, se pone la mejor protección, come, bebe, se cura y tira lo que menos
  le sirve si va lleno. Estima los combates con el motor real usando lo que se ve (arma, protección y
  fracción de salud) y, cuantos menos quedan, menos ventaja necesita para atacar. Percibe con la misma
  regla que la vista de un humano (niebla, escondidos y visión compartida de su alianza). Con 16 bots en el
  mapa grande y niebla, un tick cuesta unos 0,05 ms.
- *Hecho en la 0.6.2:* las frases, el estilo de juego en la IA, estimaciones de combate sin builds
  secretas y sin tirón al empezar. Las estadísticas de cada luchador se guardan por situación, cada tick
  tiene un presupuesto de 120 simulaciones entre todos los bots (lo que no cabe se afina en los siguientes
  con la estimación anterior) y el servidor pone a punto el combate al arrancar. Con 23 bots: 0,8 ms de
  media por tick, p95 3,5 ms y p99 6,9 ms (antes 1,8, 8,5 y 17,9), y el arranque de cada partida no pasa de
  16 ms (antes llegaba a 73).
- *Hecho en la 0.9.2:* pactan más (también entre iguales), proponen trueques, se acercan a negociar con aliados y
  regatean (§10); sus rutas rodean las trampas y minas ajenas que conocen, como las de un humano.

| Personalidad | Agresión | Cautela | Sociab. | Lealtad | Codicia | Curiosidad | Paranoia | Azar |
|---|---|---|---|---|---|---|---|---|
| Agresivo | .90 | .20 | .30 | .50 | .60 | .40 | .30 | .20 |
| Cauteloso | .25 | .90 | .40 | .60 | .40 | .30 | .60 | .10 |
| Estratega | .50 | .60 | .60 | .50 | .50 | .50 | .40 | .05 |
| Pacífico | .10 | .60 | .80 | .80 | .30 | .50 | .20 | .10 |
| Desconfiado | .50 | .70 | .15 | .40 | .50 | .30 | .95 | .15 |
| Manipulador | .45 | .50 | .90 | .20 | .70 | .40 | .40 | .15 |
| Traicionero | .60 | .40 | .70 | .05 | .80 | .30 | .50 | .20 |
| Cooperativo | .35 | .50 | .95 | .90 | .30 | .40 | .20 | .10 |
| Explorador | .35 | .40 | .50 | .60 | .60 | .95 | .30 | .20 |
| Impredecible | .50 | .50 | .50 | .50 | .50 | .50 | .50 | .80 |

**Estilo de juego:** Cazador · Superviviente · Saqueador · Diplomático · Trampero · Equilibrado. Modula los
pesos: multiplica la puntuación de cada opción entre ×0,75 y ×1,35, así que solo decide cuando dos opciones
están parejas. El cazador acecha más y se esconde menos; el superviviente huye, se esconde y espera más, y
va menos al Obelisco; el saqueador va más al Obelisco y explora más; el diplomático acecha menos; el
trampero se esconde y espera más. El piloto automático de un humano juega equilibrado. **Atributos:** se generan equilibrados según personalidad y estilo, con las mismas reglas de puntos.
Cualquiera puede editarlos.

**Dificultad = calidad de decisión, no estadísticas:**

| | Fácil | Normal | Difícil | Experto |
|---|---|---|---|---|
| Ruido en la decisión | σ 0,35 | σ 0,20 | σ 0,10 | σ 0,05 |
| Intervalo de pensamiento | 2,5 s | 1,5 s | 1,0 s | 0,8 s |
| Memoria | 60 s | 180 s | Completa | Completa |
| Evaluación de combate | Muy ruidosa | Ruidosa | Precisa | Precisa + terreno |
| Anticipa zona/eventos | No | Tarde | Sí | Sí, con margen |
| Emboscadas y trampas | No | Básicas | Planificadas | Coordinadas con aliados |
| Gestión de recursos y mecenas | Torpe | Correcta | Buena | Óptima |

Ninguno ve ni sabe más de lo que su personaje percibe.

*Hecho en la 0.9.3:* cuanto menos vale un bot para pelear (Diplomático, Ingeniero, Equilibrado…), menos corre al
Obelisco en el estallido (hasta un tercio de las ganas de antes); con información parcial, los agresivos van a mirar
de dónde viene un ruido. La memoria social está en §10.

---

## 14. Resultados, historial y logros

**Pantalla final:** ganador con foto de victoria, clasificación por orden de caída, tiempo de supervivencia,
eliminaciones, daño hecho y recibido, combates, objetos encontrados y fabricados, alianzas, traiciones,
favor, distancia, regiones, objetivo secreto, **momentos destacados** calculados del registro (primera
sangre, mayor traición, alianza más larga, huida más ajustada, más daño) y **cronología** interactiva.

**Historial por usuario:** partidas, victorias, top 3, eliminaciones, traiciones, supervivencia media,
récords y logros (Primera sangre, Superviviente, Traidor, Fiel hasta el final, Sombra —ganar sin
combatir—, Artesano, Favorito del público, Explorador…).

*Hecho en la 0.9:* el motor lleva las estadísticas de cada participante mientras se juega y, al terminar, un
resumen (`summarizeMatch`) con la clasificación, los momentos y la cronología, calculado con el registro de la
partida. Momentos: primera sangre (la primera baja con autor), la mayor traición (la que rompe la alianza que más
duraba), la alianza más larga, la huida más ajustada (la de menos vida), más daño y más bajas (si son dos o más);
cada uno solo sale si ha pasado. La cronología (inicio, etapas, cierres de la zona, eventos, caídas, alianzas,
traiciones, pactos y el final) se filtra por tipo y por participante y lleva a su fila de la clasificación. El
historial (`/historial`) suma partidas, victorias, top 3, bajas, traiciones, tiempo medio, daño, objetos fabricados
y distancia, con los récords y cada partida con su página. Al terminar ya no hay secretos: se ven las alianzas y los
objetivos de todos, pero nunca las builds.

*Hecho en la 0.9.1:* **el mapa de la cronología**. Cada entrada con sitio (caídas, combates, alianzas, traiciones,
eventos, cierres de la zona…) guarda dónde pasó, y junto a la cronología se ve el mapa de la partida, vuelto a dibujar
con su semilla, con una marca por entrada de las que enseña la lista con sus filtros. Tocar una marca la elige en la
lista y elegir una entrada la resalta en el mapa. Las partidas de antes de la 0.9.1 no guardan los sitios, así que no
tienen mapa.

**Logros (0.9)**, solo para humanos, una vez cada uno; cada uno da una pieza de apariencia:

| Logro | Cuándo | Pieza |
|---|---|---|
| Primera sangre | La primera baja de la partida | Pintura de sangre |
| Superviviente | Ganar una partida | Corona de ceniza |
| Sombra | Ganar sin combatir | Velo de sombra |
| Traidor | Traicionar a un aliado | Antifaz |
| Fiel hasta el final | Entrar en una alianza y no abandonarla ni traicionarla | Brazalete de la alianza |
| Artesano | Fabricar 5 objetos en una partida | Gafas de taller |
| Favorito del público | El mayor favor de la partida, con 60 o más | Laurel |
| Explorador | Descubrir el 75 % de las regiones | Brújula |
| Cazador | 3 bajas en una partida | Collar de colmillos |
| Cumplidor | Cumplir el objetivo secreto | Insignia |
| Veterano | 10 partidas | Medalla |
| Leyenda | 5 victorias | Yelmo |

*Hecho en la 0.9.3:* **los que miran siguen jugando**. Quien cae (o entra solo a mirar) tiene un panel de
**pronósticos**: quién ganará (se puede cambiar mientras queden más de tres) y quién cae el siguiente (se resuelve
en la próxima caída y se puede volver a pronosticar). Los vivos no los ven; los que miran, sí, en su registro. Los
aciertos salen en los resultados («Pronósticos de la grada»). Quien mira también puede **seguir** a alguien con la
cámara o dejar que busque **la acción** sola (un combate mientras dure; si no hay, la pareja más cercana), y al
arrastrar el mapa recupera el control. Al ver los resultados, cada jugador humano tiene una **encuesta de cinco
preguntas** (momento favorito, cuándo se aburrió, si entendió por qué cayó, si tomó decisiones interesantes y si
volvería a jugar). Cada partida guarda además, de cada humano, el **primer encuentro** (alguien a 10 casillas, un
combate o una oferta), el **tiempo parado** (vivo y conectado sin andar, actuar ni pelear), las **búsquedas** y el
**tiempo mirando** tras caer. La administración tiene una pestaña «Diversión» con el agregado de la encuesta y
estas métricas en las últimas 100 partidas, y cuántos jugadores repiten.

---

## 15. Configuración de sala

| Opción | Valores | Por defecto |
|---|---|---|
| Nombre, máx. participantes | 2–24 | 12 |
| Ritmo | Rápida · Estándar · Larga · Ilimitada | Estándar |
| Zona segura | Desactivada · Lenta · Normal · Rápida | Normal |
| Visibilidad | Arena abierta · Información parcial · Niebla de guerra | Información parcial |
| Intensidad de eventos | Baja · Media · Alta · Caos | Media |
| Tamaño de mapa | Pequeño · Mediano · Grande | Mediano |
| Puntos de atributo | 24 · 28 · 32 | 28 |
| Equipo inicial | Ninguno · Básico | Ninguno |
| Bots: quién añade / máx. total / máx. por usuario / dificultad por defecto | Todos · Anfitrión / 0–23 / 1–23 / F-N-D-E | Todos / 11 / 6 / Normal |
| Prioridad humana (si la sala está llena, un humano nuevo sustituye al último bot) | Sí/No | Sí |
| Tamaño máx. de alianza | 2–6 | 3 |
| Chat de partida | Desactivado · Alianza · Todos | Alianza |
| Desconectados | Protegido · Piloto · Eliminar tras N min | Piloto |
| Inicio automático cuando todos estén listos | Sí/No | Sí |
| Pausa por votación | Mayoría · Unanimidad | Mayoría |
| Victoria de distrito | Sí/No | No |
| Semilla del mapa | Texto opcional | Aleatoria |

*Desde la 0.8* el motor usa también la zona segura, la intensidad de eventos, el equipo inicial («Básico»:
vendas, agua potable y una ración) y el tamaño máximo de alianza. Desde la 0.8.1, también la victoria de distrito.

**Autonomía:** cualquiera añade y edita bots, elige plaza, se marca listo y chatea. La partida arranca sola
cuando todos los humanos conectados están listos (no hace falta el anfitrión). El anfitrión configura,
expulsa y puede forzar el inicio. Si se desconecta más de 90 s, el rol pasa a otro humano conectado.

---

## 16. Método de equilibrio

- **Simulador de encuentros (fase 5, hecho).** `npm run balance` enfrenta a los ocho arquetipos por parejas
  en cinco escenarios con el motor de combate real y escribe `docs/BALANCE.md`:
  - a campo abierto;
  - emboscada en el bosque;
  - segundo día con armas fabricadas;
  - tercer día de desgaste;
  - con testigos.
  
  Una prueba automática falla si un arquetipo sale de ×0,5–×1,5 de la media. Hoy el rango va de ×0,84
  (Diplomático) a ×1,16 (Cazador), y cada estilo tiene un escenario donde destaca.
- **Ajustes que salieron de la simulación:**
  - Golpe brutal: +50 % de daño y 35 % de aturdir (antes +60 % y 50 %).
  - Temerario: +15 % de daño recibido (antes +10 %).
  - Daño de emboscada: 1,5 + 0,1·Sig (antes +0,05).
  - Calidad fabricada: ±6 % por punto de Ingenio (antes ±4 %).
  - Daño a distancia: escala con Instinto.
  - Ojo certero: suma su +15 % de precisión.
  - El Cazador pasa un punto de Aguante a Sigilo.
- **Prueba de fuerza en el editor.** El mismo simulador enfrenta cualquier build a los ocho arquetipos,
  en un worker para no trabar la página.
- Partidas *headless* completas en las pruebas, cuando haya bots con IA (fase 6): N simulaciones con bots
  de dificultad fija usando cada arquetipo. Objetivo: ningún arquetipo con una tasa de victoria por encima
  de 1,5× la media, ni por debajo de 0,5×. *Hecho en la 0.9.3:* `npm run simular` juega partidas enteras de 16
  bots (dos de cada arquetipo, en normal, con el carácter y el estilo rotando) en los tres modos de visibilidad y
  escribe `docs/PARTIDAS.md`: duración, primer combate y primera caída, calma más larga, eventos, tratos y
  traiciones, quién gana por arquetipo, la bola de nieve del favor y cómo acaban los combates. **Hoy no se cumple
  el objetivo** (48 partidas): Titán y Cazador ganan unas 2× lo esperado y el Explorador 1,7×; Equilibrado se queda
  en 0,5× y Diplomático y Superviviente no ganan ninguna. Y quien va primero en favor a los 10 min gana el 17 % de
  las partidas, frente a un 7 % si el favor no diera ventaja.
- Métricas: duración media por ritmo, tiempo hasta la primera sangre, % de muertes por evento frente a
  combate (objetivo: eventos <25%), uso de cada habilidad y tasa de traición.
- Los ajustes se reflejan en las tablas de `packages/shared/src/game/` y en este documento.

---

## 17. GPU de los jugadores: el anfitrión de la sala y el editor

La VM no tiene GPU, y no se usan servicios externos. Todo lo que necesita GPU se calcula **en el navegador**:
- WebGPU con transformers.js u ONNX Runtime Web; WASM en modo ligero.
- Modelos **autoalojados en la VM** (`/models`, descargados una vez en la instalación) y cacheados en el
  navegador.

**Quién pone la GPU:**

| Trabajo | Dónde | Si no hay GPU |
|---|---|---|
| Generación del mapa que necesite GPU (erosión, texturas, decorado) | Anfitrión de la sala | Mapa con el generador de CPU del servidor y texturas procedurales |
| Modelo de lenguaje de los bots (frases nuevas); la IA de los bots no necesita GPU y la red Experto no va al anfitrión (§13) | Anfitrión de la sala o quien preste su GPU | Frases plantilla |
| Crear un personaje desde una foto y generar sus piezas (§5.9) | El propio jugador, en el editor | Se encarga a quien presta su GPU en la sala (0.9.2); sin nadie, solo asignación a piezas existentes |
| Retrato estilizado para la interfaz | El propio jugador | Foto sin estilizar |
| Dibujar el mapa ilustrado y los personajes animados | Cada jugador, su propia pantalla | Calidad baja: menos efectos y animación a menos fotogramas |

**Cómo funciona el cómputo del anfitrión:**
1. Al crear la sala, el navegador del anfitrión mide su capacidad (WebGPU, memoria, una prueba corta) y la
   comunica.
2. El servidor le encarga trabajos por Socket.IO con plazo y tamaño máximos. El anfitrión los ejecuta en
   un worker para que su partida siga fluida, y devuelve el resultado.
3. **La GPU del anfitrión calcula; el servidor decide.** Los resultados visuales se aceptan tal cual, porque
   no cambian el juego. Los que afectan al juego, como las intenciones de bots, pasan la misma validación
   que las de un humano. Un anfitrión tramposo no puede dar ventaja a nadie.
4. Si el anfitrión se va, el servidor reparte los trabajos al siguiente humano con GPU o vuelve a los modos
   de CPU. Ningún trabajo de GPU es imprescindible para jugar.
5. Privacidad: el anfitrión solo recibe lo que necesita el trabajo, como la vista del bot o la foto que el
   jugador ha aceptado compartir para generar su personaje. No recibe datos de otras partidas ni las
   builds secretas.

**Retrato estilizado y personaje desde foto (fase 10; en la 0.9 solo el paso sin GPU, §5.9):**
- Segmentación de la persona (tipo MODNet).
- Puntos de la cara (tipo FaceMesh) y segmentación del pelo.
- Estilización pictórica del retrato (red ligera, unos 10 MB, también por WASM en móviles).
- Piezas nuevas generadas en el estilo del juego: img2img con un difusor rápido de un paso (tipo SD-Turbo,
  unos 2 GB, solo con WebGPU potente) sobre la plantilla de la ranura.

Los resultados se suben a la biblioteca del usuario (fotos y piezas generadas), así que persisten y se
reutilizan. Se detecta la capacidad del dispositivo y se elige el modo adecuado, avisando al usuario. Se
documentará la licencia de cada modelo (uso privado no comercial).

*Hecho en la 0.9.1:*
- `npm run models` (lo llaman la instalación y la actualización) baja a la VM la biblioteca (transformers.js 4.2.0
  con su ONNX Runtime Web) y los modelos, unos 3,4 GB, comprobando cada archivo. El servidor los sirve en `/models/`
  solo con sesión y el navegador los guarda en su caché. La biblioteca no va en el paquete de la web: los workers la
  cargan desde la VM.
- Modelos: partes de la cara (`Xenova/face-parsing`, SegFormer entrenado con CelebAMask-HQ) en lugar de MODNet más
  FaceMesh: una sola red da la piel, el pelo, los ojos, las cejas, la boca, las orejas, las gafas y el gorro, y de ahí
  salen los puntos. Retrato pintado con AnimeGANv2 (face_paint, unos 9 MB, WebGPU o WASM). Piezas con SD-Turbo
  (unos 2,6 GB, img2img en un paso, solo con WebGPU, f16, 8 GB de memoria y ordenador). Frases de los bots con
  Qwen2.5-0.5B-Instruct (unos 0,5 GB).
- Para cada trabajo se elige WebGPU, WASM o nada según el equipo, y se dice por qué cuando no se puede.
- Licencias (en `packages/shared/src/gpu/models.ts`): SD-Turbo y el modelo de partes de la cara, uso no comercial;
  AnimeGANv2 y Qwen2.5, libres (MIT y Apache 2.0).
- El cómputo del anfitrión funciona como se describe arriba: el navegador mide su equipo y dice qué presta
  (`compute:caps`), el servidor le encarga trabajos con plazo (`compute:job`), se hacen en un worker y, si se va,
  pasan a otro. No hay generación del mapa en la GPU: basta el generador de CPU (§7).
- *0.9.2:* también **piezas para otros jugadores** (con su propio interruptor, porque SD-Turbo baja unos 2,6 GB). Quien
  no puede generar una pieza la encarga (`compute:piece`); el servidor arma la indicación (`piecePrompt`, así nadie
  cuela otra cosa) y, si se elige, añade el retrato del que la pide; la pieza vuelve en PNG, pasa el mismo control que
  una subida y se guarda en las piezas de quien la pidió (`compute:pieceDone`). Van antes que las frases; plazos de
  20 min la primera vez y 3 después, un reintento, una por jugador y como mucho 4 esperando.

---

## 18. Decisiones descartadas

| Alternativa | Por qué no |
|---|---|
| Turnos puros | Esperas y sensación de arena muerta |
| Acción en tiempo real pura | Injusta con latencia y móvil, excluye a no jugadores |
| Docker | Requisito: VM dedicada; systemd es más simple aquí |
| Redis | Una sola instancia; el estado vive en memoria con instantáneas en PostgreSQL. Se puede añadir el adaptador Redis de Socket.IO si un día hay varias instancias |
| Prisma | Binarios de motor y más peso; Drizzle es TS puro y SQL directo |
| Next.js / SSR | No aporta a un juego SPA; Vite + Fastify es más simple |
| Leaflet / mapas tipo app | Aspecto de app de mapas; PixiJS (WebGL) da sensación de juego, efectos y 60 fps en móvil |
| Phaser | Demasiado framework para un mapa + UI React; PixiJS basta |
| Repartir los bots entre las GPU de los clientes, con rescates (0.6.2) | La IA cuesta 0,8 ms por tick de 100 en el servidor y no es trabajo de GPU; en los clientes añadiría red, fallos y validación sin mejorar el juego. Se retoma con el criterio de §13 |
| PixiJS (medido y decidido en la 0.6.3) | Criterio: si con la CPU 4 veces más lenta, en Chrome sin GPU, el mapa no llega a 30 fotogramas por segundo, se abarata, y PixiJS solo si aun así no llega. Escena: 24 personajes moviéndose con 8 caídos a la vista, noche, niebla, rótulos y bocadillos, 10 s por caso. Al empezar, con la CPU normal: 0,9 fps en el móvil y 2,6 en escritorio (el filtro gris de los caídos). Abaratado (gris sin filtro, terreno copiado sin escalar con el zoom en reposo en píxeles enteros por casilla, niebla en recorte, figuras guardadas como imagen por fotograma y densidad que baja sola de 2 a 1,5 y a 1 si los fotogramas van lentos): móvil 390×844, 60 fps con la CPU normal y 45–50 con ×4; escritorio 1280×720, 60 y unos 34 (de 29 a 39 según la tanda). Se queda el lienzo 2D: sin GPU, PixiJS dibujaría con WebGL por software, y con GPU el lienzo de Chrome ya va acelerado. Si un móvil real no llegara a 30 con la densidad mínima, se vuelve a medir antes de cambiar de motor |
