# Arquitectura técnica

> Fases 2–7 · Estado: implementada y probada para usuarios, fotos, personajes, salas, lobby, el motor de partida
> en tiempo real, la capa de reglas de la fase 5, la IA de los bots (fase 6, con frases y estilos de juego
> desde la 0.6.2) y la arena completa (fase 7:
> generador con ríos, caminos y puntos de interés, exploración, día y noche, mapa ilustrado, personajes
> animados en ocho rumbos, tarjeta del participante, ruta prevista y «visto por última vez», cerrada en la
> 0.6.3). Inventario, combate en partida, alianzas y eventos se añaden en las fases 8–10.

## Visión general

```
 Navegador (móvil u ordenador)                       VM Ubuntu 24.04 (Proxmox)
┌──────────────────────────────┐   HTTPS / WSS   ┌──────────────────────────────────────────────┐
│ React 19 + Vite (SPA)        │ ◄─────────────► │ cloudflared (túnel)  ó  Caddy (HTTPS)        │
│  · React Query (REST)        │                 │            │ http://127.0.0.1:3000           │
│  · Zustand (estado de sala)  │                 │ ┌──────────▼─────────────────────────────┐   │
│  · socket.io-client          │                 │ │ Node 22 · Fastify 5 · Socket.IO 4      │   │
│  · Canvas 2D (mapa ilustrado)│                 │ │  REST: auth, fotos, plantillas, salas  │   │
│  · (fase 10) ONNX/WebGPU     │                 │ │  Tiempo real: lobby, chat y partida    │   │
└──────────────────────────────┘                 │ │  RoomManager → RoomRuntime → Match     │   │
                                                 │ └───────┬───────────────────────┬────────┘   │
                                                 │   PostgreSQL 16           /var/lib/ceniza    │
                                                 │   (Drizzle ORM)           (fotos en disco)   │
                                                 └──────────────────────────────────────────────┘
```

**Principio rector: el servidor es la autoridad.** El cliente solo envía *intenciones*; el servidor valida
(esquemas zod compartidos), decide, persiste y difunde. Ningún dato de salud, recursos, posición o resultado
se acepta desde el navegador.

## Monorepo (npm workspaces)

| Paquete | Contenido |
|---|---|
| `packages/shared` | Reglas del juego y contratos: atributos y fórmulas (`derived.ts`), habilidades, rasgos, defectos, distritos, arquetipos, personalidades/dificultades de bots, fábrica de bots, generador de retratos SVG, PRNG serializable, esquemas zod de API/sockets y tipos del estado del lobby. Desde la fase 5 también: terrenos (`terrain.ts`), armas y protecciones (`items.ts`), efectos según la situación (`situational.ts`) y el desglose de cada estadística (`breakdown.ts`). Lo usan servidor y cliente: la vista previa del editor calcula exactamente lo mismo que el servidor. |
| `packages/engine` | Simulación de la partida sin E/S: generador de mapa por semilla, A* con coste de terreno, rutas con hora de llegada, tick a 10 Hz, intenciones, pausa por votación, desconexiones, vista por jugador (`computeView`), instantáneas con el PRNG. Desde la fase 5: combate por rondas y detección (`combat.ts`) y simulador de equilibrio (`balance.ts`, `npm run balance`). Lo usan el servidor (autoridad) y el cliente (decodificar el mapa e interpolar rutas). |
| `apps/server` | Fastify + Socket.IO + Drizzle. Módulos independientes en `src/modules/*`. |
| `apps/web` | SPA React. `src/features/*` por pantalla, `src/components` comunes, `src/styles` sistema visual. |
| `deploy/` | systemd, Caddy, Nginx, cloudflared y scripts de instalación, actualización, copias y restauración. |
| `e2e/` | Pruebas de extremo a extremo con Playwright (Chrome real, varios usuarios a la vez). |

## Módulos del servidor

| Módulo | Ruta | Responsabilidad | Estado |
|---|---|---|---|
| Usuarios / auth | `modules/auth` | Registro, login, sesiones persistentes, perfil, roles | ✅ |
| Fotografías | `modules/photos` | Subida, validación, normalización, recortes, servido protegido | ✅ |
| Personajes | `modules/characters` | Plantillas, validación de build, propiedad de fotos | ✅ |
| Salas y lobby | `modules/rooms` | Repositorio SQL, `RoomRuntime` en memoria, `RoomManager` | ✅ |
| Chat | `modules/chat` | Global y de sala (persistido); en partida según la configuración de sala | ✅ |
| Tiempo real | `realtime/io.ts` | Autenticación de sockets, envoltorio de eventos, presencia | ✅ |
| Partidas | `packages/engine` + `modules/matches` | Mundo, bucle a 10 Hz, fotogramas por jugador a 5 Hz, instantáneas, eventos | ✅ |
| IA de bots | `packages/engine/src/ai.ts` | Utility AI de bots y piloto automático, con las mismas intenciones que un humano | ✅ |
| Resultados, historial y logros | `packages/engine/src/{stats,summary}.ts` + `modules/history` + `matches/repository.ts` | Estadísticas en el motor, resumen al terminar (`matches.summary`), estadísticas por participante, logros, historial con relaciones entre partidas | ✅ (0.9) |
| Administración | `modules/admin` | Resumen del servidor, usuarios (rol, desactivar), salas (cerrar), partidas; nadie se quita el rol a sí mismo y siempre queda un administrador | ✅ (0.9) |
| Encuesta y métricas de diversión | `modules/feedback` + `packages/engine/src/stats.ts` | 0.9.3: `POST/GET /api/matches/:id/feedback` (solo quien jugó, con la partida terminada), `GET /api/admin/feedback` (agregado de respuestas y de las métricas de los resúmenes, con `aggregateFeedback` de `shared`) | ✅ (0.9.3) |
| Modelos de la GPU | `scripts/models.ts` + `modules/models` | Descarga en la instalación a `MODELS_DIR` (sha256 e integridad de npm) y servido en `/models/` solo con sesión | ✅ (0.9.1) |
| Piezas generadas | `modules/pieces` | PNG de su ranura con transparencia (marca 48 px, emblema 64 px), comprobado con sharp; los ve cualquiera con sesión y solo su dueño los pone o los borra | ✅ (0.9.1) |
| Cómputo en la GPU del anfitrión | `modules/compute/broker.ts` | `ComputeBroker` por sala: frases de los bots con un modelo de lenguaje, comprobadas en el servidor, y piezas encargadas por quien no puede generarlas, guardadas con `PieceService` (GDD §13 y §17) | ✅ (0.9.1; piezas, 0.9.2) |

## Salas: concurrencia y consistencia

- Cada sala activa vive en un `RoomRuntime` en memoria **y** en PostgreSQL (`rooms`, `room_participants`).
- **Cola serie por sala** (`SerialQueue`): todos los comandos de una sala se ejecutan de uno en uno, así que
  dos pulsaciones simultáneas nunca se intercalan (plazas, límites de bots, expulsiones…).
- **Persistir y luego mutar**: cada comando escribe en la BD y después actualiza la memoria y difunde.
- **Idempotencia**: los comandos llevan `cid`; un `cid` repetido devuelve la misma promesa (sin duplicados).
  Además, «añadir bot» tiene un enfriamiento de 200 ms por usuario contra el doble clic.
- **Defensa en profundidad**: índices únicos parciales en BD para plazas (`room_id, distrito, género`) y para
  humanos activos por sala.
- **Estado filtrado por destinatario**: cada socket recibe su propia vista. La build de los humanos es secreta
  para los demás (solo ven nombre, foto, distrito…); los bots se ven completos porque cualquiera puede editarlos.
  La misma idea se usará para la niebla de guerra y para la percepción de los bots (`computeView`, GDD §7.4).
- **Versionado**: cada difusión incrementa `version`; el cliente descarta estados antiguos.
- **Reconexión**: Socket.IO reconecta solo; el cliente vuelve a emitir `room:join` y recibe el estado completo.
  El mismo usuario puede estar en varios dispositivos (varios sockets, un participante).
- **Reinicios**: al arrancar no hace falta precargar nada: la sala se reconstruye desde la BD cuando alguien entra.
- **Anfitrión**: si se desconecta más de 90 s y hay otro humano conectado, el rol pasa solo; al salir, también.

## Protocolo de tiempo real

Todos los eventos cliente → servidor usan confirmación: `Ack<T> = { ok: true, data } | { ok: false, error: { code, message } }`.

| Cliente → servidor | Uso |
|---|---|
| `room:join {code}` | Entrar o reconectar; devuelve `LobbyState` |
| `room:leave` | Abandonar |
| `lobby:setCharacter {character, cid}` / `lobby:applyTemplate {templateId, cid}` | Personaje propio |
| `lobby:setSlot {district}` / `lobby:setReady {ready}` | Plaza y preparación |
| `lobby:addBot {cid}` / `lobby:updateBot` / `lobby:rerollBot` / `lobby:removeBot` | Bots |
| `lobby:kick` / `lobby:transferHost` / `lobby:updateConfig` | Anfitrión |
| `chat:send {channel, body}` / `chat:history {channel}` | Chat |
| `lobby:forceStart` | El anfitrión empieza sin esperar a que todos estén preparados |
| `match:move {x, y}` / `match:stop` | Ir a una casilla / parar al acabar el paso en curso |
| `match:pause` / `match:vote {yes}` / `match:resume {ready}` | Pausa por votación y reanudación |
| `match:forfeit` / `match:sync` | Abandonar la partida / pedir la instantánea completa |
| `match:predict {kind, target}` | 0.9.3: pronóstico de quien mira (caído o espectador): `ganador` o `siguiente`; devuelve su estado (pendientes y aciertos). Los vivos no pueden |
| `match:act {type, …}` | Fase 8: buscar, beber, usar, equipar, tirar, recoger, fabricar, postura, atacar, combate (elección de la ronda), aliarse, responder, abandonar, dar, cancelar. 0.9.1: `burla {target?}` |
| `compute:caps {lenguaje, pieza?}` / `compute:result {id, lines?, png?, error?}` | 0.9.1: prestar la GPU a la sala y devolver lo de un trabajo (0.9.2: también piezas, en PNG base64) |
| `compute:piece {slot, desc, photoId?}` | 0.9.2: encargar una pieza a quien presta su GPU en la sala; devuelve cuántas van delante |

| Servidor → cliente | Uso |
|---|---|
| `lobby:state` | Estado completo filtrado (versión creciente) |
| `room:kicked`, `room:closed` | Fin de la membresía |
| `chat:message`, `notify` | Mensajes y avisos |
| `match:snapshot` | Mapa (terreno, relieve y puntos de interés), reloj, ciclo de día y noche, personajes visibles y estado de pausa (al entrar, reconectar o cambiar de sala) |
| `match:frame` | Fotograma incremental a 5 Hz: solo los personajes que han cambiado para ese destinatario |
| `compute:job` / `compute:status` | 0.9.1: trabajo para quien presta su GPU (frases: carácter, situación e indicaciones, nada de la partida; 0.9.2, piezas: indicación ya armada, semilla y retrato si lo hay) y cómo va |
| `compute:pieceDone` | 0.9.2: a quien encargó una pieza, la pieza guardada o por qué no ha salido |
| `match:event` | Avisos de la partida (fases, caídas, pausas, conexiones, anochecer, amanecer, final). «Has llegado a…» solo se envía a quien descubre la región. Las frases de los bots (`kind: 'dice'`, con `actorId` y `say`) solo llegan a quien ve al bot y, si nombran a alguien, también le ve (`hearsLine`). Fase 8: los avisos personales (`nota`: botín, estados, lo que no se pudo hacer) solo a su dueño; emboscadas, rondas y desenlaces de combate (`ataque`, `combate`, `fincombate`) a sus protagonistas y a quien ve el sitio (`seesPoint`); alianzas, ofertas y respuestas a sus miembros; las traiciones, a todos |

Límite por socket: cubo de 25 fichas (10/s) y chat 5 (1,2/s). Carga máxima por mensaje: 256 KB.

## Persistencia

| Tabla | Contenido |
|---|---|
| `users` | Cuenta, hash Argon2id, rol, foto predeterminada |
| `sessions` | `sha256(token)`, caducidad deslizante (30 días), agente, IP |
| `photos` | Metadatos, recorte relativo, versión de recorte |
| `character_templates` | Personajes guardados (JSON validado) |
| `rooms` | Código, nombre, anfitrión, estado, configuración |
| `room_participants` | Humanos y bots, personaje, plaza, listo, estado (activo/salió/expulsado) |
| `chat_messages` | Global y por sala |
| `matches` | Una por partida: semilla, configuración, estado, instantánea completa del mundo (PRNG incluido), ganador y, al terminar, su resumen (`summary`, desde la 0.9) |
| `match_participants` | Personaje congelado al empezar, plaza, puesto final, causa y momento de la caída, y sus estadísticas (`stats`, desde la 0.9) |
| `user_achievements` | Logros de cada usuario (uno de cada, con la partida en que se consiguió) |
| `match_feedback` | 0.9.3: encuesta al terminar (momento favorito, cuándo aburre, si entendió su caída, decisiones 1–5, si repetiría), una por partida y usuario; la administración ve el agregado sin nombres |
| `match_events` | Registro de cada evento con su tick y su hora de juego (base del historial y la cronología) |
| `generated_pieces` | Piezas generadas en la GPU del jugador (0.9.1) o encargadas a la sala (0.9.2): ranura (marca, emblema, gafas, tocado), nombre y tamaño; el PNG va en disco |

Fotos en disco: `UPLOAD_DIR/photos/<usuario>/<foto>/original.webp`, `thumb.webp`, `avatar.vN.webp` (512 px)
y `marker.vN.webp` (160 px). Piezas generadas: `UPLOAD_DIR/pieces/<usuario>/<pieza>.png`. El original normalizado (≤2048 px, orientación EXIF aplicada, sin metadatos) se
conserva siempre: recortar de nuevo genera una versión nueva sin pérdida.

Migraciones: Drizzle Kit genera SQL en `apps/server/drizzle/`; el servidor las aplica al arrancar.

## Seguridad

- Contraseñas con **Argon2id** (19 MiB, t=2). Login con tiempo igualado para usuarios inexistentes.
- Sesión en cookie `HttpOnly`, `SameSite=Lax`, `Secure` automático tras HTTPS; el token nunca se guarda en claro.
- **CSRF**: SameSite + comprobación de `Origin` en métodos que cambian estado. **CSWSH**: mismo control en el
  handshake de Socket.IO.
- **CSP** estricta (`script-src 'self' 'wasm-unsafe-eval'` para la IA en el navegador de la fase 10).
- Subidas: límite de tamaño, de píxeles (anti bombas de descompresión), validación real con sharp, re-codificación
  a WebP (elimina cargas maliciosas y metadatos), escritura atómica, IDs UUID no enumerables, servido solo a
  usuarios autenticados.
- Validación zod en **todas** las entradas (REST y sockets), limpieza de caracteres de control.
- Rate limiting HTTP global y por ruta (login, registro, subidas) y por socket.
- Roles: el primer usuario es administrador; `ADMIN_USERNAMES` y `npm run admin:promote -- usuario`.
- Registro opcionalmente cerrado con `REGISTRATION_CODE` (recomendado si el juego está en Internet).

## Pruebas

| Nivel | Dónde | Cómo |
|---|---|---|
| Unitarias | `packages/shared/src/**/*.test.ts` | `npm test -w @ceniza/shared` |
| Motor (determinismo, rutas, pausa, niebla, instantáneas, combate, equilibrio, estadísticas en partida, generador, día y noche, exploración, IA, frases de los bots, estilos de juego, presupuesto de simulaciones; 0.8.1: fuego y cocina, frío, refugio, trampas visibles solo para su alianza, humo y huida, bengala, explosivo, antorcha, pactos, trueques, información, robo como traición, duelos de dos contra dos y de tres contra uno, primera sangre y mecenas, objetivos, victoria de distrito, los 17 eventos nuevos, derrumbe que corta rutas, bestias, tregua forzada, noche eterna, dilema y determinismo con todo; fase 9: zona anidada y determinista, centro oculto hasta el aviso, tope del 35 % por minuto, etapas, suministros, avisos de 10 s, el Ojo y la niebla, incendio y lluvia, rayos y Distrito V, Silencio, kit y tamaño de alianza, bots que vuelven a la zona y partida de 16 bots que termina; fase 8: medidores, botín, inventario, recetas, beber, suelo, combate en la partida, huida y tregua, persecución, alianzas y traición, escondidos, partida de bots completa y partidas guardadas antes de la 0.7) | `packages/engine/src/*.test.ts` | `npm test -w @ceniza/engine` |
| Cliente (colocación de los bocadillos, reparto de líneas, figura, fotogramas y tarjeta) | `apps/web/src/**/*.test.ts` | `npm test -w @ceniza/web` |
| Informe de equilibrio | `docs/BALANCE.md` | `npm run balance` (400 enfrentamientos por pareja y escenario) |
| Partidas completas de bots (0.9.3) | `docs/PARTIDAS.md` | `npm run simular` (16 bots por partida en los tres modos de visibilidad; `--partidas`, `--bots`, `--mapa`, `--modos`, `--write`) |
| Carga (24 humanos, mapa grande, niebla) | `apps/server/test/load.test.ts` → `docs/LOAD.md` | `npm run load` (30 s; con `npm test` dura 10 s) |
| Integración (BD real + varios sockets) | `apps/server/test` | `npm test -w @ceniza/server` (usa `ceniza_test`) |
| Extremo a extremo (Chrome, 2 usuarios, escritorio + móvil, fps de cada uno) | `e2e/` | `npm run build -w @ceniza/web && npm run test:e2e` |
| Rendimiento del mapa (banco sin servidor, CPU normal y ×4) | `e2e/perf.bench.ts` | `npm run bench:build -w @ceniza/web && npx playwright test -c playwright.perf.config.ts` |

Integración continua (`.github/workflows/pruebas.yml`): en cada subida a `main` y en cada pull request,
tipos, unitarias, integración con PostgreSQL 16, build y la prueba de extremo a extremo; guarda las capturas
como artefacto. El banco de rendimiento no va en la integración continua (depende de la máquina).

## Decisiones técnicas

| Decisión | Motivo |
|---|---|
| Fastify + Socket.IO en un solo proceso | Un servidor por VM, sin coordinación; reconexión y ack integrados |
| Sin Redis | Estado en memoria + PostgreSQL basta para una instancia. Para escalar: adaptador Redis de Socket.IO |
| Drizzle en lugar de Prisma | TS puro, sin binarios de motor, SQL explícito y migraciones legibles |
| Node sirve el frontend compilado | Despliegue mínimo: un único puerto para túnel o proxy; Caddy es opcional |
| Paquete `shared` como TS fuente | Una sola fuente de verdad de reglas y contratos para cliente y servidor |
| Versiones con enlace simbólico | `update.sh` compila en paralelo y vuelve a la versión anterior si la nueva no arranca |
| Fuentes e iconos empaquetados | Ningún CDN externo en tiempo de ejecución |

## Cómo añadir una mecánica

1. Defínela (datos y fórmulas) en `packages/shared/src/game/` con pruebas unitarias.
2. Si cambia contratos, añade el esquema zod y el tipo del evento en `schemas/`.
3. Implementa la lógica en el motor (sin E/S) y exponla con un comando validado; nunca confíes en el cliente.
4. Persiste lo que deba sobrevivir a un reinicio; añade la migración con `npm run db:generate`.
5. Prueba con varios clientes (`apps/server/test`) y, si tiene interfaz, añade el paso al E2E.

## Motor de partida (fase 4)

- **Mundo** (`packages/engine/src/world.ts`): mapa por semilla, personajes con su velocidad y visión derivadas del
  personaje, reloj de juego que solo avanza fuera de pausa, fase (`presentacion` → `cuenta_atras` → `en_curso` →
  `terminada`) y PRNG con estado. Todo es datos planos: `serializeWorld` / `restoreWorld` lo guardan y lo recuperan
  exactamente igual (comprobado con una prueba de hash).
- **Tick a 10 Hz** en el servidor (`MatchRuntime`). Las intenciones se validan contra el mundo en cuanto llegan; como
  Node es de un solo hilo, nunca se intercalan con un tick, y cada evento queda registrado con su tick.
- **Movimiento**: el servidor calcula la ruta (A* con coste de terreno) y la convierte en casillas con hora de
  llegada. El cliente interpola esa ruta con un reloj sincronizado, así que se ve fluido a 60 fps aunque los
  fotogramas lleguen a 5 Hz. Una orden nueva a mitad de paso termina ese paso primero: nunca hay teletransportes.
- **Peligros en la ruta (0.9.2)**: `hazardsFor(w, a)` da las casillas de las trampas y minas ajenas que conoce su
  alianza (la misma regla que `propsFor`), y `findPath` les suma `AVOID_COST` (25). El cliente las saca de los objetos
  que le llegan (`hazardCells`), así que la vista previa sigue siendo la misma ruta que hace el servidor.
- **Vista por jugador**: `computeView` filtra lo que ve cada uno. Con niebla, un vivo solo ve a quien está dentro
  de su radio de visión; de los demás solo se envía el paso en curso y el siguiente, nunca su destino. Los bots
  perciben con la misma regla (`perceive`).
- **Fotogramas**: por cada socket se guarda lo último enviado y solo se mandan los personajes que han cambiado,
  más el reloj cada 2 s para corregir la deriva.
- **Pausa por votación**: votan los humanos vivos y conectados (mayoría o unanimidad). La votación caduca a los 30 s.
  En pausa se reanuda cuando todos los conectados pulsan «Listo», con 3 s de cuenta atrás.
- **Desconexiones** (configuración de sala): piloto automático, a cubierto, o eliminación tras los minutos de
  gracia (contados en tiempo de juego, así una pausa no castiga). Al volver, el jugador recupera el control.
- **Instantáneas**: cada 10 s, en cada cambio de fase y al apagar el servidor. Tras un reinicio, o si la sala se
  descarga de memoria por estar vacía, la partida vuelve en pausa con el mismo mundo.
- **Bots y piloto automático**: desde la fase 6 los mueve la IA de `ai.ts` (sección «IA de los bots»), con la
  misma API de intenciones que un humano.
- **Final**: abandonar o quedar fuera por desconexión fija el puesto; con uno solo en pie, gana. Se guardan los
  puestos, el ganador y la instantánea final, y los participantes pueden volver a ver el resultado.
- **Presentación**: mientras dura, la cámara del cliente sobrevuela la arena (vista general, espiral y descenso a tu
  sitio) a partir del reloj de juego: como la partida empieza en t = 0, el avance es `t / fin de la fase`.
- **Rendimiento** (`MatchPerf`): cada partida mide la duración de sus últimos 1200 ticks y lo que envía. Con 24
  humanos, mapa grande y niebla, el tick p95 es de unos 2 ms de los 100 disponibles (`docs/LOAD.md`). Tras una
  intención solo reciben fotograma inmediato los sockets a los que les cambia algo; antes se forzaba a todos.

## Reglas de la fase 5: estadísticas en juego

Tres capas, de la más estable a la más cambiante. Las tres son funciones puras que comparten servidor,
cliente y simulador:

1. **Estadísticas base** (`computeDerived`): atributos + distrito + habilidades + rasgo + defecto.
   `explainDerived` reproduce el mismo cálculo paso a paso para que el editor muestre de dónde sale cada
   cifra. Una prueba comprueba con builds al azar que el desglose da exactamente el valor del motor.
2. **Efectos según la situación** (`situationalStats`): terreno, noche, salud baja, escondido, trepando,
   a la carrera, primer ataque, tipo de arma, actividad… Cada efecto es un dato con su origen (`SITUATIONAL_MODIFIERS`,
   `MOVEMENT_PERKS`) y una prueba exige que apunte a un distrito, habilidad o rasgo que exista.
3. **Resolución** (`packages/engine/src/combat.ts`): combate por rondas (distancia, iniciativa, acierto,
   crítico, esquiva, defensa, aturdimiento, huida, tregua), detección de ocultos y política de combate de los
   bots. Todo con el PRNG de la partida, así que es determinista y reproducible.

Ya aplicado en la partida: el coste de cada terreno por personaje (ventajas de distrito en A* y en las rutas)
y el radio de visión según el terreno que pisa (bosque denso ×0,7, cumbre ×1,3), que respeta la niebla de
guerra. Las partidas guardadas por la 0.4 se recuperan con las reglas de entonces.

El combate, la detección y las actividades se conectarán al mundo con los sistemas de las fases 7–8 (mapa,
recursos, inventario); hoy los usan el simulador y la prueba de fuerza del editor, que corre `runMatchups`
en un Web Worker.

## Cómputo en la GPU del anfitrión y del editor (0.9.1)

**Hecho en la 0.9.1.** Modelos e instalación: `scripts/models.ts` (`npm run models`, lo llaman `install.sh` y
`update.sh`) baja a `MODELS_DIR` transformers.js 4.2.0, ONNX Runtime Web 1.26.0-dev.20260416 (la versión que lleva dentro
transformers.js, con sus `.wasm`) y los modelos de Hugging Face, comprueba cada archivo (sha256 de Hugging Face o fijado
en el catálogo `packages/shared/src/gpu/models.ts`, integridad sha512 de npm) y escribe `manifest.json`. El servidor
los sirve en `/models/` solo con sesión. La biblioteca **no va en el paquete de la web**: los workers la importan en
tiempo de ejecución desde `/models/lib/` (así no hace falta `onnxruntime-node` ni `sharp` en la web, y todo queda en la
VM). Los modelos se guardan en la caché del navegador (`ceniza-modelos` y la de transformers.js).

| Grupo | Modelo | Uso | Tamaño |
|---|---|---|---|
| base | transformers.js + ONNX Runtime Web | Ejecutar en WebGPU o WASM | ~92 MB |
| cara | `Xenova/face-parsing` (SegFormer, fp16 y q8) | Partes de la cara → puntos y rasgos | ~262 MB |
| estilo | `akhaliq/AnimeGANv2-ONNX` (face_paint_512_v2) | Retrato pintado | ~9 MB |
| difusion | `schmuell/sd-turbo-ort-web` + tokenizador CLIP | Piezas nuevas en un paso | ~2,6 GB |
| lenguaje | `onnx-community/Qwen2.5-0.5B-Instruct` (q4f16) | Frases de los bots en la GPU del anfitrión | ~495 MB |

En la web (`apps/web/src/gpu/`): `caps.ts` mide WebGPU, f16, búfer máximo y memoria y lee el manifiesto; `modeFor`
decide WebGPU, WASM o nada para cada trabajo. `gpu.worker.ts` hace las partes de la cara, el retrato pintado y las piezas
(SD-Turbo: planificador Euler «trailing» en `sdTurbo.ts`, x0 = x − σ·ε, img2img desde t = 499). `faceAnalysis.ts` saca
de la segmentación los puntos de la cara y los rasgos (puro, con pruebas); `pieceQC.ts` recorta a la plantilla de la
ranura, reduce la paleta y comprueba la pieza. `llm.worker.ts` y `host.ts`: el anfitrión que presta su GPU escribe
frases. El pegamento de los workers se ha probado en Chromium con una biblioteca falsa de la misma API (nombres, tipos y
formas de los tensores); los modelos de verdad no se han podido ejecutar en el entorno de desarrollo (sin red).

**0.9.2: dos tipos de trabajo.** El broker lleva, por cada dispositivo que presta, qué presta (`lenguaje`, `pieza`)
y su trabajo en curso. Las piezas van antes que las frases y pueden ir a la vez en dispositivos distintos; las frases,
una tanda cada vez en la sala. La indicación de una pieza la arma el servidor (`piecePrompt`) y, si quien la encarga
elige una foto suya, se manda su retrato de 512 px en `data:`. El PNG que vuelve pasa por `PieceService.create` (el
mismo control que una subida) y se avisa por `compute:pieceDone` a todas sus pestañas de la sala.

**Lo que se decidió no hacer en el anfitrión:** las decisiones de los bots (la red Experto). Un anfitrión tramposo
podría devolver jugadas legales pero a su favor (que nadie le ataque) y la partida dejaría de ser reproducible. Si se
entrena una red algún día, irá en el servidor. Tampoco hay generación del mapa en el anfitrión: el generador de CPU
basta (GDD §7).

### Diseño original (fases 6–10)

**La IA de los bots no lo usa** (decidido en la 0.6.2, GDD §13). Medido con 23 bots en el mapa grande: 0,8 ms
de media por tick de 100, p95 3,5 ms. Repartirla entre las GPU de los clientes añadiría ida y vuelta por la
red, fallos y validación sin mejorar el juego. Se retoma si con 24 participantes el p95 del tick pasa de
25 ms o la media de 10 ms, o si llega un modelo que no quepa en la CPU del servidor.

La VM no tiene GPU. Lo que la necesite (IA de bots con modelos, pasos de generación del mapa, generar piezas
de personaje desde una foto) se ejecuta en el navegador del **anfitrión de la sala** con WebGPU, o en el del
propio jugador cuando el trabajo es suyo (el editor). Diseño:

```
Servidor (autoridad)                         Navegador del anfitrión
  ComputeBroker por sala  ── compute:job ──►   worker WebGPU (transformers.js / ONNX Runtime Web)
  plazo, tamaño y vista mínima                 modelos servidos por la VM desde /models (caché)
  valida o descarta        ◄─ compute:result ─ resultado (intenciones, texturas, piezas)
  reparte / guarda
```

- **Capacidad:** al crear la sala o al pasar el rol, el cliente mide WebGPU, memoria y una prueba corta, y la
  anuncia (`compute:caps`). El broker solo encarga trabajos que el dispositivo puede hacer.
- **Autoridad:** los resultados visuales se guardan tal cual. Lo que afecta al juego vuelve como intención y
  pasa la misma validación que la de un humano, así que un anfitrión tramposo no consigue ventaja.
- **Tolerancia a fallos:** cada trabajo tiene plazo. Si vence o el anfitrión se va, el broker lo reasigna a
  otro humano con GPU o usa el modo de CPU del servidor (utility AI, generador procedural, asignación de
  piezas sin generar). Ningún trabajo de GPU es imprescindible para jugar.
- **Privacidad:** el anfitrión recibe solo la vista filtrada del bot (`computeView`) o la foto que su dueño ha
  aceptado compartir para generar su personaje; nunca builds secretas ni datos de otras salas.
- **Persistencia:** las piezas de personaje generadas se guardan como las fotos (`UPLOAD_DIR`, tabla propia,
  servidas solo a usuarios autenticados) y la apariencia del personaje las referencia por id.

## IA de los bots (fase 6)

`packages/engine/src/ai.ts`. Cada bot (y cada humano desconectado en piloto automático) piensa cuando le toca
según su dificultad (de 0,8 a 2,5 s, escalonado) dentro del tick del servidor:

1. **Percepción** (`perceive`): lo mismo que `computeView` daría a un humano en su asiento, con la visión por
   terreno y por noche y la niebla de la sala. **Memoria** (`mind.seen`): última posición de cada uno, que se
   olvida según la dificultad.
2. **Estimación de combate** (`estimateOdds`): simulaciones con el motor de combate de la fase 5 (de 4 a 30
   según la dificultad, con terreno en Difícil y Experto) y el error de su dificultad. Usa un PRNG propio por
   pareja y una caché de 30–45 s escalonada, así no toca el azar del mundo ni produce picos.
   - Juego limpio (`knownBuild`): contra un humano se supone la build media (Equilibrado) con su distrito,
     porque la suya es secreta; contra un bot se usa la suya, que es pública en el lobby.
   - Presupuesto: como mucho 120 simulaciones por tick entre todos los bots (`SIM_BUDGET_PER_TICK`). Si se
     agota, vale la estimación anterior (o 0,5) durante 2 s y se afina en los ticks siguientes.
   - `fighterStats` guarda las estadísticas de cada luchador por situación (si ya atacó y qué umbrales de
     salud cruza), con el mismo resultado: el hash del informe de equilibrio no cambia. El servidor pone a
     punto el combate al arrancar (`warmUpCombat`, unos 150 ms).
3. **Opciones** (utility AI): ir al Obelisco en el primer minuto, explorar la región sin descubrir más
   cercana, acechar, huir hacia cobertura, esconderse y esperar. Cada una es un producto de consideraciones de
   0 a 1 con compensación; se suma la inercia de lo que ya hace y el ruido de su dificultad y personalidad.
   El estilo de juego multiplica cada puntuación (`PLAYSTYLES[k].actionBias`, entre ×0,75 y ×1,35).
4. **Acción**: `moveIntent`, la misma intención que valida el motor para un humano, en tramos de 40 casillas
   como mucho. Solo se da una orden nueva si cambia el plan o el destino.
5. **Frases** (`speech.ts`, catálogo en `packages/shared/src/game/phrases.ts`): un disparador propone una
   frase (`want`: al estallar la partida, al anochecer y amanecer, al descubrir una región, al caer otro, y
   desde `think` al empezar a acechar o huir de alguien). El bot la dice al pensar (`trySpeak`) si sigue
   vigente y han pasado su enfriamiento (20–50 s según sociabilidad) y la separación de la partida (6 s); el
   ganador la dice al momento (`victoryLine`). El motor devuelve un evento `dice`; las tiradas salen de un hash
   de semilla, bot y tick, así que hablar no cambia la partida. Solo hablan los bots y nadie con
   `rules.speech === false` (chat de partida desactivado).
   - Servidor: `MatchRuntime` envía cada frase solo a quien la oye (`hearsLine`: ve al bot y, si la frase
     nombra a alguien, también a ese alguien; despedir a un caído no delata nada) y la guarda en
     `match_events`.
   - Cliente: la tienda guarda la última frase de cada bot; `MapCanvas` dibuja los bocadillos encima de la
     noche y la niebla con `SpeechLayer` (`art/speech.ts`), que mide, reparte las líneas como un rotulista y
     desliza el bocadillo cuando tiene que apartarse. Dónde va cada uno lo decide `layoutSpeech`
     (`art/speechLayout.ts`), sin lienzo: encima de la cabeza; si dos hablan juntos, cada uno hacia su lado;
     si no hay hueco, al costado o subido con el pico limpio. Nunca pisa otro bocadillo si hay sitio, no tapa
     caras y el pico no atraviesa nada. Con hasta cuatro a la vez prueba todos los órdenes de colocación.

Coste medido (23 bots, mapa grande, 5 min de partida, 0.6.2): 0,8 ms de media por tick, p95 3,5 ms y p99
6,9 ms; el arranque de cada partida no pasa de 16 ms una vez caliente (en la 0.6.1: 1,8 ms, 8,5 ms, 17,9 ms y
hasta 73 ms al empezar). El estado de la IA y el de las frases van en la instantánea, así que tras un reinicio
los bots siguen con su memoria.

## Arena (fase 7)

- **Generador** (`map.ts`): relieve y humedad por ruido de valor; lagos, pantanos, roca, montaña y cumbres; ríos
  por la mayor pendiente desde manantiales de montaña; puntos de interés con distancia mínima y nombre
  (ruinas, poblados, cuevas y manantiales); caminos con A* y costes propios desde la explanada. Determinista por
  semilla y de milisegundos en CPU. Los ids de terreno 0–8 no cambian, así que las partidas guardadas siguen
  igual; los nuevos son 9–13 (camino, río, pantano, ruinas, poblado).
- **Regiones y exploración**: cada casilla es de la región de su punto de interés más cercano (`regionGrid`,
  calculada una vez). Entrar en una región la marca en `explored` (bit por región) y emite `descubre`, que el
  servidor solo envía a ese jugador para no delatar su posición con niebla.
- **Día y noche** (`shared/game/daynight.ts`): duraciones por ritmo de sala; el servidor ajusta la visión (tabla
  `visionNight` por personaje y terreno) y avisa al anochecer y al amanecer; el cliente calcula la oscuridad con
  la misma función y el reloj del juego.
- **Mapa ilustrado** (`features/match/art/`, rehecho en la 0.6.1 porque ampliar una imagen de 8 px por
  casilla se veía a cuadros y el decorado parecía pegado):
  - `terrain.ts`: suelo continuo calculado una vez por píxel (6 px por casilla, 4 en mapas grandes) con
    bordes de bioma orgánicos (deformación de dominio con ruido de gradiente y mezcla de las cuatro casillas
    vecinas), relieve sombreado y profundidad del agua. Encima, en vectorial: orillas con espuma
    (marching squares sobre el mismo campo), ríos que se ensanchan aguas abajo y caminos de tierra (recorridos
    del generador suavizados con Chaikin), la explanada empedrada y los objetos.
  - `props.ts`: reparto determinista de objetos con posiciones sueltas por casilla (árboles, coníferas,
    arbustos, rocas, montañas, juncos) y una construcción por punto de interés (casas y pozo en los poblados,
    ruinas, cuevas, manantiales y braseros en la explanada). Misma luz para todo: del noroeste, sombra al
    sureste, en una capa aparte para que dos sombras no se sumen. Si hay hoja de sprites
    (`public/map/atlas.json`, ver `scripts/slice-sheets.py`) se dibujan con ella; si no, en vectorial.
  - `view.ts`: bloques de 16×16 casillas en una caché con límite de memoria. Con el zoom en reposo (un número
    entero de píxeles reales por casilla, ver `camera.ts`) se hacen a ese tamaño y se copian sin escalar;
    mientras se cambia el zoom, a 16, 32 o 48 px por casilla. Los que faltan se pintan con otro nivel o la
    vista general y se generan del centro hacia fuera dentro de un presupuesto por fotograma.
  - `obelisk.ts`: el Obelisco se dibuja en cada fotograma (zócalo, fuste y brasa con pavesas) y ordenado con
    los personajes; de noche se encienden su brasa, los braseros y las ventanas de las casas.
  - Rótulos de mapa con halo (sin cajas). En el holograma: curvas de nivel suaves, orillas, ríos, caminos y
    el Obelisco en turquesa.
- **Personajes animados** (`features/match/figure.ts` y `shared/game/appearance.ts`): figura de proporciones
  de juego por piezas (cabeza, pelo, torso con la prenda, brazos, piernas y botas), sombreado a dos tonos y
  contorno fino; 9 peinados, 6 prendas, 4 complementos, complexión y estatura. La apariencia elegida en el
  editor (`look` del personaje, validado con `LookSchema`) viaja en la vista de cada participante; lo que no
  se elige se deriva del retrato. El camafeo toma el peinado, los colores y el complemento elegidos.
  - Rumbo (`facing.ts`): ocho octantes a partir de la ruta; cinco vistas dibujadas (frente, 3/4 de frente,
    lado, 3/4 de espaldas, espalda) y tres en espejo. Trepar en montaña y cumbre; caída de 700 ms con la
    hora del servidor en que cayó (`stores/sight.ts`); los caídos en gris cambiando cada color, sin `filter`.
  - `sprites.ts`: cada fotograma de la animación (24 pasos por ciclo al moverse, 16 por respiración, el
    caído) se dibuja una vez en una imagen por participante, rumbo, tamaño y densidad y después se copia en
    píxeles enteros. Caché de unos 6 millones de píxeles que reutiliza los lienzos que olvida.
- **Tarjeta, ruta prevista y marcas** (fase 7, 0.6.3):
  - `planRoute` (motor) es el cálculo de `moveIntent` sin tocar el mundo: el servidor lo usa al recibir una
    orden y el cliente para la ruta prevista (`features/match/plan.ts`), con la velocidad y los costes del
    terreno que la vista manda solo a su dueño (`ActorView.move`).
  - `card.ts` y `ParticipantCard.tsx`: lo que dice la tarjeta y el diálogo no modal (foco al abrir, Esc,
    vuelve el foco al cerrar). `pick.ts`: qué personaje hay bajo el dedo o el ratón (cajas de cada fotograma).
  - `stores/sight.ts`: «visto por última vez» y la hora de cada caída, calculados en el cliente al cambiar la
    vista (con la hora del servidor de cada instantánea o fotograma). `art/overlays.ts` dibuja la ruta prevista,
    su tiempo y las marcas como rótulos con halo.
- Rendimiento del mapa (medido en la 0.6.3, Chrome sin GPU, 24 personajes con 8 caídos, noche y niebla):
  60 fps con la CPU normal; con la CPU 4 veces más lenta, 45–50 en un móvil 390×844 y unos 34 en escritorio
  1280×720. Lo que lo hace posible: gris sin filtro, terreno sin escalar, niebla en recorte (`art/fog.ts`),
  figuras guardadas como imagen y densidad que baja sola de 2 a 1,5 y a 1 si los fotogramas van lentos
  (`resolution.ts`). El lienzo 2D se queda (decisión en el GDD §18).
- **0.6.4, 60 fps** (Chrome sin GPU; la máquina de pruebas tiene 2 núcleos). Una traza mostró que el cuello de
  botella no era el JavaScript del mapa (1–2 ms por fotograma) sino la composición de la página entera en cada
  fotograma: la cabecera con `backdrop-filter: blur` y una capa fija de grano semitransparente encima de todo
  obligaban a recomponer y difuminar la pantalla 60 veces por segundo. Cambios:
  - grano pintado en el propio fondo de `body` y cabecera opaca, sin desenfoque;
  - lienzo del mapa opaco (`getContext('2d', { alpha: false })`) y relleno de fondo solo fuera del mapa;
  - densidad adaptativa que baja por debajo de ~50 fps (antes ~35) y llega a 0,75 en pantallas de densidad 1;
  - camafeos de la lista en caché (se rehacían con cada fotograma del servidor).

  Resultado en el banco (24 participantes, 8 caídos, noche, niebla y bocadillos): escritorio 1280×720 a 60 fps
  con la CPU normal y 57 con la CPU 4 veces más lenta; móvil 390×844 a 60 en los dos casos. En la partida real,
  con un solo jugador por máquina, 58–60 fps antes de que el servidor y los bots compitan por los 2 núcleos de
  la máquina de pruebas (54 ya asentado, con la densidad en 0,75). La prueba E2E antigua medía 33 fps porque los
  dos jugadores dibujaban a la vez en el mismo Chrome; ahora congela la página del otro mientras mide.
- **Banco de rendimiento** (`apps/web/bench/mapa.html`, `src/bench/mapa.tsx`): MapCanvas con una partida
  generada y sin servidor; parámetros `n`, `caidos`, `noche`, `niebla` y `bocadillos`. Se ejecuta con
  `npm run bench:build -w @ceniza/web && npx playwright test -c playwright.perf.config.ts` y deja los números en
  `e2e/.artifacts/perf.json`. `art/probe.ts` mide el JavaScript de cada parte del fotograma y permite apagar
  partes; solo existe si la página crea `window.__cenizaPerf`.


## Recursos, combates y alianzas (fase 8, 0.7.0)

- **Motor.** Tres módulos nuevos sobre `world.ts`, sin E/S y con el azar del mundo: `survival.ts`
  (medidores una vez por segundo de juego, estados con hora de fin, acciones largas en `busy` que vencen en el
  tick, inventario, suelo, botín y armas en la mano), `encounter.ts` (combates por rondas con el motor de la
  fase 5: bandos con apoyos y relevo, elección de los humanos o política por defecto, munición, veneno,
  botiquines, huida, tregua y persecución) y `social.ts` (alianzas, ofertas, reputación y traiciones). Cada
  tick: persecuciones → rondas → medidores (cada 10 ticks) → acciones que vencen → ofertas → personajes (IA).
- **Una sola intención.** `actIntent(w, actorId, act)` valida y aplica las 15 acciones; `match:act` la llama
  con la carga ya validada por zod (`ActPayload`, unión por `type`). La IA usa la misma función: un bot no
  puede hacer nada que un humano no pueda.
- **Visión.** `seenBy(w, a)` decide a quién ve alguien: con niebla, su radio; los escondidos (postura,
  quietos y con cobertura 5 o Camuflaje) solo de cerca, según detección contra sigilo, cobertura y noche; y
  todo lo que ven sus aliados, que se ven siempre. La usan `computeView`, la percepción de los bots, las
  propuestas de alianza y el reparto de los combates (`seesPoint`). Gafas nocturnas y prismáticos cambian el
  radio.
- **Vistas.** De los demás se envía lo que se ve: fracción de salud a pasos de 0,05, arma, actividad,
  estados visibles, reputación, si es aliado de quien mira y con quién pelea. Solo el propio personaje
  recibe `self`: medidores, estados con su fin, inventario, peso, equipo, acción en curso, combate
  (`CombatDTO`), ofertas, qué rinde buscar aquí y si se puede beber. Los objetos del suelo a la vista
  (`dropsFor`) viajan en la instantánea y en el fotograma solo cuando cambian; el alijo del Obelisco, en la
  cabecera.
- **Chat de alianza.** Con `matchChat: 'alianza'`, el chat de sala durante la partida solo llega a los
  sockets de tu alianza (`allianceSockets`) y no se guarda en el historial.
- **Partidas guardadas antes de la 0.7.** `restoreWorld` completa los medidores (llenos), el inventario
  (vacío) y el estado nuevo del mundo, y la partida sigue.
- **Coste.** Con 16 bots en el mapa grande y niebla, un tick cuesta unos 0,05 ms. La prueba de carga de
  24 humanos da un tick p95 de 3,31 ms y 7,5 KB/s por jugador (antes 2,49 ms y 5,61 KB/s): la vista propia
  pesa más porque trae medidores e inventario.
- **Pendiente para la fase 9.** Sin zona segura ni Director, una partida solo de bots con niebla puede
  alargarse más de 60 min cuando quedan 2 o 3 que no se cruzan; en las simulaciones de 16 bots en 96 × 96,
  las que acaban lo hacen entre 21 y 52 min.

## Etapas, zona segura y Director (fase 9, 0.8.0)

- **Motor.** `director.ts`: la zona se planifica al crear el mundo con un generador propio (`seed:zona`), así
  no altera el azar del mundo ni lo que ya era determinista; el Director sí tira del azar del mundo. Una vez
  por segundo de juego, tras los medidores: etapa → anti-acampada → zona (avisos y daño) → eventos en curso
  (aviso → activo → fin) → siguiente evento. Los eventos son módulos con peso, requisitos, aviso, duración y
  `setup`/`start`/`tick`/`end`; los que atraen a la gente llevan `convergence`.
- **Tope de daño.** `hurt()` aplica el daño de la zona y de los eventos con una ventana deslizante de 60 s por
  persona (35 % de la salud máxima como mucho); mientras se intenta hacer daño no se regenera. Antes de cada
  ronda de combate, el luchador parte de la salud real del personaje por si la zona le ha quitado algo.
- **Efectos.** Otros sistemas consultan al Director: visión (niebla ×0,4, eclipse ×0,5, niebla de guerra aunque
  la sala sea visible), sed (calor ×2,5), sigilo (lluvia +3), visión total (el Ojo), Silencio (bots y chat),
  ceniza (sin cobertura ni botín) y escasez por etapa.
- **Vistas.** En la cabecera de cada fotograma van la etapa, la zona (`ZoneDTO`: sin el centro del siguiente
  círculo hasta su aviso), los eventos en curso y las marcas públicas (cajas, desafíos, rayos y posiciones
  reveladas). El fuego y la ceniza, que pueden ser cientos de casillas, solo viajan cuando cambian. El cliente
  interpola el círculo con `zoneCircleAt`, igual que el motor.
- **Opciones de sala.** `rules.pace`, `zone`, `events`, `startingKit` y `allianceMax` vienen de la
  configuración de la sala.
- **Coste.** Con 16 bots en el mapa grande y niebla, unos 0,08 ms por tick. Carga de 24 humanos: tick p95
  2,95 ms y 8,8 KB/s por jugador (la cabecera lleva la zona y los eventos). El mapa del banco con zona,
  tormenta, fuego y marcas va a 60 fps.

## Fases 8 y 9 completas (0.8.1)

- **Lo que hay en la arena.** `arena.ts` guarda en `w.props` lo que se monta, se lanza o aparece: fuegos,
  trampas, refugios, humo, bengalas, explosivos, drones de mecenas, bestias, minas, cuevas de un temblor, cajas del
  espejismo y misiones. Cada tick: trampas y minas que se pisan, explosivos que estallan, drones que vuelan hacia
  su dueño y bestias que cazan (olfato, miedo al fuego, se defienden solos quienes las tienen al lado). Cada
  segundo: lo que caduca, la lluvia que apaga y la llama de las antorchas. `propsFor` decide qué ve cada uno: una
  trampa, su dueño, su alianza y quien la descubre al buscar; el humo de un fuego, a 25 casillas; el dron, a 12;
  las bestias, como a las personas; las cajas falsas, solo con Instinto 7. Viaja por destinatario y solo cuando
  cambia.
- **Capas del terreno.** Inundaciones (cuentan como agua) y derrumbes (no se pasa) en `w.flood` y `w.rubble`.
  `arenaMap(w)` da el mapa con esas capas (en caché por versión) y es el que usan `moveIntent`, las persecuciones
  y las huidas; `findPath` respeta `map.blocked`. El cliente recibe las mismas listas y su vista previa aplica
  `withOverlays`, así lo que se ve antes de ir es lo que hace el servidor. Un derrumbe corta las rutas en curso
  que lo atraviesan.
- **Estados nuevos.** Quemado, Aturdido, Fractura, Frío, Pánico y Atrapado son estados con hora de fin (`fx`).
  Aturdido bloquea las acciones y el movimiento; Atrapado, el movimiento; Pánico, empezar ataques; Fractura frena
  un 20 %. El frío lo calcula `survivalStep` (noche en altura o helada sin calor) con `warmed()`.
- **Social.** `social.ts` añade pactos (`w.pacts`; atacar con pacto llama a `breakPact`), trueques atómicos
  (validan sitio en las dos mochilas antes de tocar nada), contar lo que sabes, robar (una acción larga que acaba
  en `finishSteal`: si sale mal, `forceEncounter`) y liberar. `logRelation` apunta el historial de la partida
  (`w.relations`) y `relationsFor` lo filtra para cada uno (lo público, lo suyo y lo de su alianza).
- **Combates de más de dos.** `encounter.ts`: un encuentro tiene `sides` (todos los que pelean) y `duels` (cada
  duelo es un `Combat` de la fase 5). `pairUp` empareja a los libres de cada bando; los que sobran flanquean un
  duelo de su bando como apoyo (`Support`). Cada ronda resuelve todos los duelos; `settle` saca a quien cae, huye o
  pacta una tregua y vuelve a emparejar. Los encuentros guardados antes de la 0.8.1 pasan a un solo duelo.
- **Favor, mecenas y objetivos.** `favor.ts`: `gainFavor` (con `favorMult` y los rasgos), `creditKill` (primera
  sangre, eliminación, cazar al líder), objetivos secretos con su propio azar (`objetivos:semilla`), mecenas por
  dron, mercado negro y misiones. La vista propia lleva el favor, el objetivo, la misión, el envío en camino, el
  catálogo con sus precios, los pactos y el historial.
- **Director.** 32 eventos. Los nuevos usan las capas (inundación, marea, derrumbe), `w.props` (bestias, minas,
  cueva, espejismo, misiones), `w.truceUntil` (tregua forzada) y `w.nightUntil` (noche eterna). Los dañinos apuntan
  quién estuvo dentro (`exposedTo`) para darle favor al terminar. `EventDTO.rect` describe el sector sellado.
- **Servidor.** Textos de cada evento nuevo, causas de eliminación `trampa` y `explosivo`, ofertas de pacto y
  trueque, `pacto` (el roto, para todos) y `explosion` (para quien ve el sitio). `spectatorSockets` reparte el
  chat de los caídos y de quien solo mira; los vivos no lo reciben. La sala pasa `districtVictory` al motor.
- **Coste.** Seis partidas de 16 bots en el mapa grande con niebla: de 0,09 a 0,26 ms de media por tick. Carga de
  24 humanos: tick p95 4,22 ms y 10,65 KB/s por jugador (la vista propia trae el catálogo, el objetivo y el
  historial). El banco del mapa con todos los objetos nuevos va a 59–60 fps.

## Auditoría de diversión (0.9.3)

- **Visibilidad en tres modos.** `WorldRules.visibility`: `visible` (Arena abierta), `parcial` (por defecto) y
  `niebla`. `hearsay.ts`: `visibilityMode` (un evento de niebla fuerza `niebla`), `partialRadius` (18 de día, 12 de
  noche; `PARTIAL` en `shared/game/visibility.ts`), `noise` (marca `ruido` 20 s en combates, explosiones, trampas y
  búsquedas en el alijo o un lugar; sin el azar del mundo), `rumorStep` (cada 2 min, el vivo no escondido del que hace
  más que no se habla: evento `rumor` con su sector `sectorOf`) y `scoutIntel` (al descubrir una región: trampas
  ajenas, alguien a lo lejos o un lugar sin explorar). `seenBy` usa el mayor de la vista y el radio parcial.
- **Memoria social.** `social.ts`: `bondOf(w, me, other)` suma lo que `other` le hizo a `me` según `w.relations`
  (rescate, regalo, información, trueque, pacto cumplido y alianza suman; robo, pacto roto, abandono y traición
  restan) y si le atacó (`mind.attackedBy`). La usan `acceptsOffer`, `offersStep` y la IA (presa, alianza, traición).
- **Pronósticos.** `predictions.ts`: `predict` (solo quien no está vivo en la partida), `resolveNext` en
  `eliminate()`, `resolveWinner` al terminar, `predictionState` (va en la instantánea de quien mira) y
  `predictionsSummary` (en `summary.predictions`). Evento `pronostico`, que el servidor solo manda a quien no juega.
- **Solo puede quedar uno.** `finale.ts`: `finaleCheck` tras cada caída (si todos los vivos son de una alianza,
  `w.finale` con plazo de 60 s y evento `final` de aviso), `finaleStep` cada segundo (disuelve la alianza, los
  pactos y las propuestas) y `finaleGuard` en proponer o aceptar alianzas y pactos.
- **Métricas por humano.** `stats.ts`: `metricsStep` cada segundo (primer encuentro a 10 casillas, tiempo parado
  conectado, tiempo mirando tras caer) y `noteMet` en combates y ofertas; las búsquedas en `startSearch`. Van en
  `participants[].metrics` del resumen (solo humanos).
- **Simulador.** `matchSim.ts` (`simulateMatch`, `runSimulation`, `formatSimulationMarkdown`) y `scripts/simular.ts`: partidas
  enteras sin red ni base de datos, deterministas por semilla.
- **Cliente.** «Lo más urgente» (`urgentAdvice` de `shared/game/advice.ts`) en los medidores y en la barra del
  móvil; inventario con `bestGear`, `spareItem` y `usesOf`; ondas de ruido y niebla suave en la parcial; panel
  «Pronósticos» y cámara de quien mira (`follow.ts`: a alguien o «la acción»); encuesta en los resultados
  (`Survey.tsx`) y pestaña «Diversión» en la administración.

## Prueba de acción (rediseño, fase 1, 0.10.0)

Un juego distinto dentro de la misma sala: `config.gameEngine` elige entre `'actual'` (lo de siempre) y `'accion'`.
Las cuentas, salas, bots de la sala, chat y despliegue son los mismos; el motor y la pantalla de partida, nuevos.

```
packages/accion          motor puro y determinista (sin dependencias)
  arena.ts               arena con semilla: Obelisco, plataformas, lago con corriente, abismo con puente, rocas,
                         árboles y cofres; tamaño según los jugadores
  sim.ts                 paso(est, entradas) a 30 Hz; moverCuerpo() lo comparten servidor y cliente
  bots.ts                entradaBot(): temperamento, huida, armas, bombas y agarres
  red.ts                 instantáneas como listas de números (31 campos por jugador) y validación de entradas
apps/server/src/modules/accion/runtime.ts
                         AccionRuntime: bucle con acumulador, cola de entradas por jugador (máx. 6; si no hay,
                         repite la última), bots y humanos sin conexión con entradaBot, instantánea cada 2 pasos
                         con `k` (última entrada procesada) por socket, fin, revancha a los 15 s
apps/web/src/features/accion
  cliente.ts             socket, muestreo de entradas a 30 Hz, predicción, interpolación (117 ms), jugo y sonido
  dibujo.ts              Canvas 2D en caja gris (fondo pintado una vez por episodio)
  AccionPage.tsx         lienzo, HUD, controles táctiles y resultados
```

- **Eventos:** `accion:input` (sin confirmación, con su propio cubo de 90 y 45/s), `accion:sync` y `accion:control`
  (`revancha` o `sala`, solo el anfitrión) del cliente; `accion:inicio`, `accion:estado` y `accion:fin` del servidor.
- **Sin base de datos:** la partida vive en memoria. Si el servidor se reinicia, `load()` ve la sala `in_game` sin
  partida activa y la devuelve a la preparación.
- **Predicción:** el cliente aplica cada entrada con `moverCuerpo` y, con cada instantánea, parte de ella y repite las
  entradas con `s > k`. Una diferencia de menos de 2 unidades se suaviza en unos 150 ms; más, se acepta de golpe.
- **Jugo:** solo en el cliente y sin tocar la simulación. El parón y la cámara lenta frenan el reloj de dibujo, que
  luego se pone al día; el temblor decae en tiempo real.
- **Pruebas:** `packages/accion/src/sim.test.ts`, `apps/web/src/features/accion/accion.test.ts`,
  `apps/server/test/accion.test.ts` y `e2e/accion.spec.ts`. `ACCION_PLATAFORMAS_MS` y `ACCION_REVANCHA_MS` acortan
  los tiempos en las pruebas.
