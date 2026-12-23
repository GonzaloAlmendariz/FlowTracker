# FlowTracker

App de finanzas personales **local-first**: registra ingresos y gastos, separa lo fijo de
lo variable, y muestra saldos, tarjetas, préstamos, ahorro y análisis. Los datos viven en
el navegador de cada dispositivo; un Worker de Cloudflare sirve la app y la sincroniza de
dos formas: con una cuenta, que guarda los libros en el servidor para poder recuperar la
contraseña (ADR-0010), o entre dispositivos emparejados con cifrado de extremo a extremo
(ADR-0006).

React 19 · Vite · TypeScript · Cloudflare Workers + D1 · Electron (escritorio) · `es-PE` / PEN.

## Empezar

```bash
npm install
npm run dev        # la app en http://localhost:5173
npm test           # pruebas unitarias (vitest)
npm run build      # typecheck + build de producción
```

En la Mac, `scripts/mac/FlowTracker-dev.command` abre la versión de escritorio de
desarrollo, y `bash scripts/mac/instalar-lanzador-mac.sh` la deja como app de un clic.

## Publicar

Fusionar a `main` publica solo (`.github/workflows/deploy.yml`). El flujo usa tres
secretos del repositorio: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` y
`WRANGLER_JSONC`. `wrangler.jsonc` **nunca** se sube a Git; la plantilla es
`worker/wrangler.example.jsonc`. Antes de publicar, sube la versión en `package.json` y
en la caché de `public/sw.js`; los pasos están en `.claude/skills/publicar/SKILL.md`. Detalle
en `docs/sync/04-publicar.md`.

## Estructura

```
src/            la app
  data/           libro único, selectores puros, migraciones, importador
  state/          store y modelos de vista
  components/     pantallas y piezas de UI
  sync/           sincronización personal y del hogar
  account/        cuenta con correo (ADR-0010)
  styles/         CSS del sistema de diseño (sin dependencias)
  generated/      tokens compilados desde identity.json (no editar a mano)
worker/         Worker de Cloudflare: sirve la app y el relay de sync (D1)
electron/       envoltorio de escritorio
public/         íconos, manifest y service worker
scripts/        gates de QA (npm run qa:*), compilación de identidad, utilidades
  mac/            lanzadores de la versión de desarrollo en la Mac
brand/          logos, tipografía Montserrat, guía visual y referencias
identity.json   identidad canónica (la fuente de tokens, colores y voz)
docs/           lo vigente: ADRs, sync, operación, brief y contratos actuales
  adr/            decisiones de arquitectura
  sync/           plataforma, recuperación, modelo de amenazas, publicar
  historia/       auditorías, loops, scope-locks y planes ya cerrados
.claude/        skills y validador de identidad para Claude Code y Codex
.identity-build/  pruebas de reproducibilidad de la identidad
```

## Para agentes

`CLAUDE.md` tiene lo que no se ve en el código, `.claude/rules/` las reglas de cada área y
`.claude/skills/` los procedimientos (`verify` y `publicar`). `AGENTS.md` es la entrada para
Codex.
