# Arquitectura técnica

> Versión 0.14 · El juego es la arena de acción en tiempo real (el rediseño). El juego de supervivencia antiguo se quitó
> en la 0.13: lo que queda es la web (cuentas, fotos, personajes, salas, chat, historial y administración) y el juego
> de acción con su 3D. Desde la 0.14, la sala de espera tiene patio y galería de tiro, y cada episodio empieza con la
> Cosecha y la Entrevista. El progreso y lo que falta están en `PROGRESO.md`.

## Visión general

```
 Navegador (móvil u ordenador)                        VM Ubuntu 24.04 (Proxmox)
┌───────────────────────────────┐   HTTPS / WSS   ┌──────────────────────────────────────────────┐
│ React 19 + Vite (SPA)         │ ◄─────────────► │ cloudflared (túnel)  ó  Caddy / Nginx        │
│  · React Query (REST)         │                 │            │ http://127.0.0.1:3000           │
│  · Zustand (estado de sala)   │                 │ ┌──────────▼─────────────────────────────┐   │
│  · socket.io-client           │                 │ │ Node 22 · Fastify 5 · Socket.IO 4      │   │
│  · Three.js (partida en 3D)   │                 │ │  REST: auth, fotos, personajes, salas, │   │
│  · Canvas 2D (reserva)        │                 │ │        historial, encuesta, admin      │   │
│  · ONNX / WebGPU (foto → cara)│                 │ │  Tiempo real: sala, chat y episodios   │   │
└───────────────────────────────┘                 │ │  RoomManager → RoomRuntime → Accion    │   │
                                                  │ └───────┬───────────────────────┬────────┘   │
                                                  │   PostgreSQL 16           /var/lib/ceniza    │
                                                  │   (Drizzle ORM)           (fotos y modelos)  │
                                                  └──────────────────────────────────────────────┘
```

**El servidor es la autoridad.** El cliente solo manda lo que pulsa (entradas a 30 Hz) y comandos de sala; el
servidor simula, decide, guarda el resultado y lo difunde. El cliente predice su propio movimiento con el mismo motor
para que se sienta inmediato, pero lo que vale es la instantánea del servidor.

## Monorepo (npm workspaces)

| Paquete | Contenido |
|---|---|
| `packages/accion` | Motor del juego de acción, puro y determinista, sin dependencias: arena con semilla (`arena.ts`), paso a 30 Hz (`sim.ts`), bots (`bots.ts`), red compacta (`red.ts`), el resumen de un episodio para el historial y los logros (`resumen.ts`) y la sala de espera (`practica.ts`: patio y galería de tiro con la nota de los jueces). Lo usan el servidor (autoridad) y el cliente (predicción y decodificación). Banco de ajuste: `packages/accion/scripts/ajustar.ts`. |
| `packages/shared` | Contratos y reglas que no son de la simulación: esquemas zod (personaje, sala, lobby, episodios, encuesta, administración), apariencia y retratos SVG, distritos, nombres, fábrica de bots, logros, la ceremonia (`game/ceremonia.ts`: tiempos, favor, preguntas de la Entrevista y respuestas de los bots) y catálogo de modelos de la GPU. Se usa como TypeScript fuente en servidor y cliente. |
| `apps/server` | Fastify + Socket.IO + Drizzle. Módulos independientes en `src/modules/*`. |
| `apps/web` | SPA React. `src/features/*` por pantalla, `src/components` comunes, `src/styles` sistema visual, `src/gpu` modelos en el navegador, `qa/` bancos visuales del 3D. |
| `assets3d/` | Scripts de Blender que construyen los modelos 3D (kit KayKit CC0 retocado), muestras de estilo y licencias. |
| `deploy/` | systemd, Caddy, Nginx, cloudflared y scripts de instalación, actualización, copias y restauración. |
| `e2e/` | Pruebas de extremo a extremo con Playwright (Chrome real, varios usuarios a la vez). |
| `scripts/models.ts` | Descarga de los modelos de la GPU (de la foto al personaje y el retrato pintado). |

## Módulos del servidor

| Módulo | Ruta | Responsabilidad |
|---|---|---|
| Usuarios y sesiones | `modules/auth` | Registro, login, sesiones persistentes, perfil, roles |
| Fotografías | `modules/photos` | Subida, validación, normalización, recortes, servido protegido |
| Personajes | `modules/characters` | Plantillas; las piezas de logros solo las lleva quien tiene el logro |
| Salas | `modules/rooms` | Repositorio SQL, `RoomRuntime` en memoria (cola serie por sala), `RoomManager` |
| Juego de acción | `modules/accion/runtime.ts` | `AccionRuntime`: bucle a 30 Hz, entradas, bots, desconexiones, fin, revancha y guardado del episodio; antes de cada episodio llama al `preludio` de la sala (la ceremonia) |
| Ceremonia | `modules/ceremonia/runtime.ts` | `CeremoniaRuntime`: la Cosecha (distritos uno a uno y «¡Me presento voluntario!») y la Entrevista (responder, votar y resultado); devuelve distritos y favor |
| Sala de espera | `modules/patio/runtime.ts` | `PatioRuntime`: el patio compartido y la galería de tiro de cada uno, a 30 Hz solo mientras hay alguien; la nota de los jueces |
| Episodios | `modules/episodes` | Guarda cada episodio y reparte los logros; resumen de un episodio |
| Historial | `modules/history` | Totales, récords, episodios, rivales y logros de un usuario |
| Encuesta | `modules/feedback` | Encuesta al terminar un episodio y su agregado para la administración |
| Chat | `modules/chat` | Global y de sala (persistido), mensajes de sistema |
| Administración | `modules/admin` | Resumen, usuarios (rol, desactivar), salas (cerrar), episodios |
| Modelos de la GPU | `modules/models` | Sirve `MODELS_DIR` en `/models/` solo con sesión |
| Tiempo real | `realtime/io.ts` | Autenticación de sockets, envoltorio de eventos con confirmación, límites, presencia |

## Salas: concurrencia y consistencia

- Cada sala activa vive en un `RoomRuntime` en memoria **y** en PostgreSQL (`rooms`, `room_participants`).
- **Cola serie por sala** (`SerialQueue`): los comandos de una sala se ejecutan de uno en uno (plazas, límites de bots,
  expulsiones…). **Persistir y luego mutar**: cada comando escribe en la BD y después actualiza la memoria y difunde.
- **Idempotencia**: los comandos llevan `cid`; un `cid` repetido devuelve la misma promesa. «Añadir bot» tiene además un
  enfriamiento de 200 ms por usuario.
- **Defensa en profundidad**: índices únicos parciales para plazas (`room_id, distrito, género`) y humanos activos.
- **Estado filtrado por destinatario**: cada socket recibe su vista; de los demás humanos solo se ve lo público
  (sin la foto de victoria). Los bots se ven completos porque cualquiera puede editarlos (si la sala lo permite).
- **Reinicios**: la sala se reconstruye desde la BD cuando alguien entra. Los episodios viven en memoria: una sala que
  estaba jugando vuelve a la preparación.
- **Anfitrión**: si se desconecta más de 90 s y hay otro humano conectado, el rol pasa solo; al salir, también.

## Opciones de sala

`RoomConfig` (`packages/shared/src/schemas/room.ts`): participantes (1–24), qué hacer con los huecos al empezar
(`fill`: preguntar al anfitrión, rellenar siempre con bots o jugar con los que haya), tamaño de la arena (pequeña, normal,
grande: escala el radio que sale del número de jugadores), muro de fuego (rápido, normal, lento o sin muro: estira o
encoge la espera y el cierre), quién añade bots y cuántos, prioridad humana, desconexión (un bot lleva el tributo o
cae pasados `disconnectGraceMin` minutos), inicio automático y semilla. `mergeRoomConfig` traduce las salas guardadas
antes de la 0.13 (`mapSize`, `zone`, `disconnectPolicy` antiguos) y rellena lo que falte.

## Juego de acción

```
packages/accion
  arena.ts      arena con semilla: Obelisco, plataformas, lago con corriente y cascada, abismo con puente, rocas,
                árboles y cofres; tamaño según los jugadores (y la opción de la sala)
  sim.ts        crearPartida() y paso(est, entradas) a 30 Hz; moverCuerpo() lo comparten servidor y cliente
  bots.ts       entradaBot(): temperamento, huida, armas, bombas y agarres
  red.ts        instantáneas como listas de números y validación de entradas
  resumen.ts    Marcador (mira los eventos de cada paso) y resultadoEpisodio(): puesto, bajas por causa, cofres,
                armas cogidas, primera sangre y tiempo en la arena
apps/server/src/modules/accion/runtime.ts
                AccionRuntime: bucle con acumulador, cola de entradas por jugador, bots y humanos sin conexión con
                entradaBot (o caen tras la gracia), instantánea cada 2 pasos, fin, guardado y revancha a los 15 s
apps/web/src/features/accion
  cliente.ts    socket, muestreo de entradas, predicción, interpolación, jugo y sonido
  tres/         el 3D (Three.js, carga diferida): kit, tributo, escenario, render3d, capa, vitrina
  dibujo.ts     vista 2D de reserva (sin WebGL o con la gráfica sin acelerar) y de las pruebas
  AccionPage    lienzo, HUD, controles táctiles, resultados, logros nuevos y encuesta
```

- **Eventos:** `accion:input` (sin confirmación, con su propio cubo de 90 y 45/s), `accion:sync` y `accion:control`
  (`revancha` o `sala`, solo el anfitrión) del cliente; `accion:inicio`, `accion:estado`, `accion:fin` y
  `accion:guardado` (id del episodio y logros nuevos de cada uno) del servidor.
- **Predicción:** el cliente aplica cada entrada con `moverCuerpo` y, con cada instantánea, parte de ella y repite las
  entradas pendientes. Una diferencia pequeña se suaviza; una grande se acepta de golpe.
- **Jugo:** solo en el cliente y sin tocar la simulación (parón, cámara lenta, temblor por trauma, destellos).
- **Gráficos:** «Automático» usa el 3D si hay gráfica que lo acelere; si no (o si el 3D no carga), avisa y juega en 2D.
  «3D alto» y «3D ligero» fuerzan el 3D. La vista 2D no sale en el menú.

## Sala de espera y ceremonia (0.14)

```
Sala (lobby) ── «Salir al patio» ──► PatioRuntime: patio compartido (sin final; quien cae vuelve a los 2 s)
                                      └─ «Galería de tiro» ─► 30 s contra 4 muñecos ─► nota 1–12 (se queda la mejor)
   │ Empezar (cuenta atrás o «Empezar ya»)
   ├─ ¿huecos? fill=preguntar → `start.fillQuestion` al anfitrión (15 s; sin respuesta, se rellena) → `lobby:fill`
   ▼
in_game: AccionRuntime.siguiente() → preludio → CeremoniaRuntime
   Cosecha: un distrito cada 0,9 s + 8 s de voluntarios (mismo género; se cambian el distrito y se guarda)
   Entrevista: responder 30 s → votar 20 s (si hay ≥2 humanos conectados) → resultado 7 s (sale en el chat)
   └─► empezar(): episodio con los distritos nuevos y el favor de cada uno
```

- El patio y la galería usan el motor de siempre en otro modo (`Estado.modo`: `patio` o `galeria`) y los mismos
  mensajes (`accion:inicio` con `modo`, `accion:estado` con `g` = puntos y pasos que quedan, `accion:input`). La sala
  manda las entradas al patio mientras está en `lobby` y a la partida en `in_game`.
- La galería puntúa 1 por medio corazón quitado a un muñeco, 3 por derribo y 4 más si es con el escenario. Los
  tramos de la nota (`NOTA_TRAMOS`) salen de 240 galerías de bots: el normal saca un 6 y el experto un 7.
- **Favor** del episodio: la nota (de 1 a 4), presentarse voluntario (2), cada voto (1) y la más votada (2 más); con un
  solo humano no se vota y responder da 1. Viaja en `AccionParticipante.favor` para el palco (bloque 5).
- Las notas y las preguntas usadas viven en memoria de la sala. Los bots sacan una nota al azar (3–9) la primera vez.
- Las pruebas acortan los tiempos con `CEREMONIA_ESCALA` (multiplica los de la ceremonia), `PATIO_GALERIA_MS` y
  `fillQuestionMs`.

## Episodios, logros e historial

Al terminar un episodio, `AccionRuntime` llama a `RoomRuntime.episodioTerminado`, que guarda el episodio con
`EpisodeRepository.save` y cuenta el resultado en el chat. `save` inserta el episodio y sus participantes en una
transacción y después reparte los logros: los del episodio (`episodeAchievements`) y los de carrera
(`careerAchievements`, con el episodio ya contado). Cada usuario gana cada logro una vez; solo vuelven los que se
estrenan, y el cliente los enseña en la pantalla final.

Los 12 logros (`packages/shared/src/game/achievements.ts`) desbloquean una pieza de apariencia cada uno: Primera
sangre, Campeón, Racha, Leyenda, Sombra, A puño limpio, Al abismo, Dinamitero, Ojo de halcón, Cazador, Saqueador y
Veterano. Ganar solo cuenta si había alguien más en la arena.

| REST | Uso |
|---|---|
| `GET /api/episodes/:id` | Resumen de un episodio (quien estuvo en la sala, o un administrador) |
| `GET/POST /api/episodes/:id/feedback` | Encuesta (solo quien jugó el episodio; se puede cambiar) |
| `GET /api/history?offset=` | Totales, récords, episodios (de 20 en 20), rivales y logros |
| `GET /api/achievements` | Logros del usuario (para el editor) |
| `GET /api/admin/episodes`, `GET /api/admin/feedback` | Administración |

## Protocolo de tiempo real

Los eventos cliente → servidor llevan confirmación: `Ack<T> = { ok: true, data } | { ok: false, error: { code, message } }`
(salvo `accion:input`).

| Cliente → servidor | Uso |
|---|---|
| `room:join {code}` / `room:leave` | Entrar o reconectar (devuelve `LobbyState`) / abandonar |
| `lobby:setCharacter` / `lobby:applyTemplate` / `lobby:setSlot` / `lobby:setReady` | Personaje propio, plaza y preparación |
| `lobby:addBot` / `lobby:updateBot` / `lobby:rerollBot` / `lobby:removeBot` | Bots: añadir (al azar), editar, «Otro al azar» y quitar |
| `lobby:kick` / `lobby:transferHost` / `lobby:updateConfig` / `lobby:forceStart` / `lobby:fill {fill}` | Anfitrión (la última responde a «¿rellenar con bots?») |
| `patio:enter` / `patio:leave` / `patio:galeria` | Sala de espera: patio y galería de tiro |
| `ceremonia:sync` / `ceremonia:volunteer {tributeId}` / `ceremonia:answer {text}` / `ceremonia:vote {answerId}` | Cosecha y Entrevista |
| `chat:send {channel, body}` / `chat:history {channel}` | Chat global y de sala |
| `accion:input` / `accion:sync` / `accion:control` | Juego de acción |

| Servidor → cliente | Uso |
|---|---|
| `lobby:state` | Estado completo filtrado (versión creciente) |
| `room:kicked`, `room:closed` | Fin de la membresía |
| `chat:message`, `notify` | Mensajes y avisos |
| `accion:inicio`, `accion:estado`, `accion:fin`, `accion:guardado` | Juego de acción (también el patio y la galería) |
| `ceremonia:estado` | Estado de la ceremonia filtrado por destinatario (`null` al terminar) |
| `patio:galeria` | Resultado de tu galería de tiro (puntos, nota y mejor nota) |

Límite por socket: cubo de 25 fichas (10/s), chat 5 (1,2/s) y entradas del juego 90 (45/s). Carga máxima por mensaje:
256 KB.

## Persistencia

| Tabla | Contenido |
|---|---|
| `users` | Cuenta, hash Argon2id, rol, foto predeterminada |
| `sessions` | `sha256(token)`, caducidad deslizante (30 días), agente, IP |
| `photos` | Metadatos, recorte relativo, versión de recorte |
| `character_templates` | Personajes guardados (JSON validado) |
| `rooms` | Código, nombre, anfitrión, estado, configuración |
| `room_participants` | Humanos y bots, personaje, plaza, listo, estado (activo, salió, expulsado) |
| `chat_messages` | Global y por sala |
| `episodes` | Un episodio terminado: sala, número, semilla, duración, participantes, ganador |
| `episode_players` | Cada participante: ficha del momento (nombre, color, retrato, apariencia), puesto, bajas, cómo cayó, quién le tiró, tiempo en la arena y lo que piden los logros |
| `episode_feedback` | Encuesta al terminar (momento favorito, cuándo aburre, si entendió su caída, duración, si repetiría), una por episodio y usuario |
| `user_achievements` | Logros de cada usuario (uno de cada, con el episodio en que se consiguió) |

Fotos en disco: `UPLOAD_DIR/photos/<usuario>/<foto>/original.webp`, `thumb.webp`, `avatar.vN.webp` (512 px) y
`marker.vN.webp` (160 px). El original normalizado (≤2048 px, orientación EXIF aplicada, sin metadatos) se conserva:
recortar de nuevo genera una versión nueva sin pérdida.

Migraciones: Drizzle Kit genera SQL en `apps/server/drizzle/` (`npm run db:generate`); el servidor las aplica al
arrancar. La 0005 crea las tablas de episodios; la 0006 borra las del juego antiguo y sus logros.

## Modelos en el navegador

`apps/web/src/gpu`: un worker carga transformers.js y ONNX Runtime Web desde `/models/lib/` (nada de servicios
externos). Dos trabajos: **cara** (SegFormer de partes de la cara: de la foto salen la forma, los rasgos, el pelo, la
barba…; sin modelos, un análisis básico de colores) y **estilo** (AnimeGANv2: el retrato pintado del álbum de fotos).
Van con WebGPU si se puede y, si no, por WASM. `scripts/models.ts` los baja a `MODELS_DIR` (unos 370 MB) y borra los
que el juego ya no usa.

## Seguridad

- Contraseñas con **Argon2id** (19 MiB, t=2). Login con tiempo igualado para usuarios inexistentes.
- Sesión en cookie `HttpOnly`, `SameSite=Lax`, `Secure` automático tras HTTPS; el token nunca se guarda en claro.
- **CSRF**: SameSite + comprobación de `Origin` en métodos que cambian estado. **CSWSH**: mismo control en el handshake
  de Socket.IO.
- **CSP** estricta (`script-src 'self' 'wasm-unsafe-eval'` para los modelos en el navegador).
- Subidas: límite de tamaño y de píxeles, validación real con sharp, re-codificación a WebP, escritura atómica, IDs
  UUID no enumerables, servido solo a usuarios autenticados.
- Validación zod en **todas** las entradas (REST y sockets), limpieza de caracteres de control.
- Rate limiting HTTP global y por ruta (login, registro, subidas) y por socket.
- Roles: el primer usuario es administrador; `ADMIN_USERNAMES` y `npm run admin:promote -- usuario`. Registro
  opcionalmente cerrado con `REGISTRATION_CODE`.

## Pruebas

| Nivel | Dónde | Cómo |
|---|---|---|
| Motor (simulación, arena, opciones de la sala, resumen del episodio, patio y galería) | `packages/accion/src/*.test.ts` | `npm test -w @ceniza/accion` |
| Contratos y reglas (personaje, sala, bots, logros, encuesta, ceremonia, modelos) | `packages/shared/src/**/*.test.ts` | `npm test -w @ceniza/shared` |
| Cliente (predicción, formatos, análisis de la cara, GPU) | `apps/web/src/**/*.test.ts` | `npm test -w @ceniza/web` |
| Integración (BD real + varios sockets: sala, relleno de bots, patio y galería, ceremonia, juego, episodios, encuesta, historial, administración) | `apps/server/test` | `npm test -w @ceniza/server` (usa `ceniza_test`) |
| Extremo a extremo (Chrome, varios usuarios, escritorio + móvil, 2D y 3D, final de episodio) | `e2e/` | `npm run build -w @ceniza/web && npm run test:e2e` |
| Ajuste del juego (miles de episodios de bots) | `packages/accion/scripts/ajustar.ts` → `docs/ajuste-fase1.md` | `npx tsx packages/accion/scripts/ajustar.ts` |

Integración continua (`.github/workflows/pruebas.yml`): en cada subida a `main` y en cada pull request, tipos,
unitarias, integración con PostgreSQL 16, build y extremo a extremo; guarda las capturas como artefacto.

## Decisiones técnicas

| Decisión | Motivo |
|---|---|
| Fastify + Socket.IO en un solo proceso | Un servidor por VM, sin coordinación; reconexión y ack integrados |
| Sin Redis | Estado en memoria + PostgreSQL basta para una instancia |
| Drizzle en lugar de Prisma | TS puro, sin binarios de motor, SQL explícito y migraciones legibles |
| Motor puro compartido | La misma simulación en servidor (autoridad) y cliente (predicción); pruebas sin E/S |
| Episodios en memoria, resultado en BD | Un episodio dura minutos: si el servidor se reinicia se pierde ese, no el historial |
| Node sirve el frontend compilado | Despliegue mínimo: un único puerto para túnel o proxy |
| Versiones con enlace simbólico | `update.sh` compila aparte y vuelve a la versión anterior si la nueva no arranca |
| Fuentes, iconos, modelos 3D y de IA empaquetados o servidos por el propio servidor | Ningún CDN externo al jugar |

## Cómo añadir una mecánica

1. Si cambia la simulación, va en `packages/accion` (sin E/S), con prueba y, si mueve el equilibrio, con el banco de
   ajuste.
2. Si cambia contratos, añade el esquema zod o el tipo en `packages/shared/src/schemas/`.
3. El servidor la aplica en `AccionRuntime` o en `RoomRuntime` con un comando validado; nunca confíes en el cliente.
4. Lo que deba sobrevivir a un reinicio se guarda; la migración con `npm run db:generate`.
5. Prueba con varios clientes (`apps/server/test`) y, si tiene interfaz, añade el paso al E2E.
