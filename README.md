# Los Juegos de la Ceniza

Videojuego web multijugador para jugar con amigos desde el móvil o el ordenador, alojado en tu propio servidor: una
arena de acción en tiempo real (puñetazos, sartenazos, flechas, bombas y empujones al abismo) con episodios cortos y
revancha automática. Inspirado en las distopías de arena televisada, con identidad original.

- Progreso y plan del juego: [`PROGRESO.md`](PROGRESO.md)
- Arquitectura: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- Despliegue en Proxmox: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
- Ajuste de los números del juego: [`docs/ajuste-fase1.md`](docs/ajuste-fase1.md)

## Desarrollo local

Requisitos: Node 22+ y PostgreSQL 16.

```bash
# Base de datos de desarrollo
sudo -u postgres psql -c "CREATE ROLE ceniza LOGIN PASSWORD 'ceniza' CREATEDB;"
sudo -u postgres createdb -O ceniza ceniza
sudo -u postgres createdb -O ceniza ceniza_test     # para las pruebas

npm install
cp .env.example .env     # ajusta: NODE_ENV=development, DATABASE_URL, UPLOAD_DIR=./var/uploads, MODELS_DIR=./var/models, SERVE_STATIC=false
npm run dev              # servidor en :3000 y web en http://localhost:5173
```

Cada vez que bajes cambios (`git pull` o otra rama), vuelve a ejecutar `npm install`: si una versión trae dependencias
nuevas y no se instalan, Vite falla con «Failed to resolve import». Las migraciones de la base de datos se aplican
solas al arrancar el servidor.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor (recarga en caliente) + Vite |
| `npm run build` | Compila servidor (`apps/server/dist`) y web (`apps/web/dist`) |
| `npm start` | Arranca la versión compilada |
| `npm test` | Pruebas unitarias e integración (necesita la BD `ceniza_test`) |
| `npm run test:e2e` | Pruebas de extremo a extremo con Chrome (antes `npm run build -w @ceniza/web`) |
| `npm run typecheck` | Comprobación de tipos de todos los paquetes |
| `npm run models` | Baja a `MODELS_DIR` (o `var/models`) los modelos de la GPU de los jugadores (unos 370 MB; `--grupos base,cara`, `--comprobar`) |
| `npm run db:generate` | Genera una migración tras cambiar `apps/server/src/db/schema.ts` |
| `npm run admin:promote -w @ceniza/server -- usuario` | Da rol de administrador |
| `npx tsx packages/accion/scripts/ajustar.ts` | Banco de ajuste: miles de episodios de bots contra los objetivos del diseño |

## Estructura

```
packages/accion   motor del juego de acción, puro y determinista (servidor y cliente)
packages/shared   contratos y reglas compartidas: personaje, sala, episodios, logros, retratos, modelos
apps/server       Fastify + Socket.IO + Drizzle (PostgreSQL)
apps/web          React + Vite, partida en 3D con Three.js
assets3d/         scripts de Blender de los modelos 3D, muestras y licencias
deploy/           systemd, Caddy, Nginx, cloudflared y scripts de instalación y copias
docs/             arquitectura, despliegue y ajuste del juego
e2e/              pruebas de navegador con varios usuarios
```
