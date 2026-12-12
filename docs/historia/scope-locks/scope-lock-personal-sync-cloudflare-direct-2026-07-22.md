# Scope lock — publicación directa de captura personal en Cloudflare

- Fecha: 2026-07-22.
- Decisión humana: implementar por fases, verificar cada fase y documentarla; no usar Sites.
- Proveedor de esta fase: Cloudflare Workers + Static Assets + D1 directamente.
- Estado: cerrado — despliegue remoto y recuperación aprobados el 2026-07-23.

## Resultado de esta iteración

Dejar reproducible y verificable la publicación de la PWA y del relay cifrado bajo un mismo
origen HTTPS: configuración Wrangler, migración D1 versionada, scripts operativos sin secretos,
pruebas locales contra D1 y runbook para crear, desplegar, comprobar y recuperar el servicio.

El despliegue remoto usa
`https://flowtracker-private.flowtracker-gonzalo.workers.dev` y se comprobó con un workspace y
movimientos exclusivamente ficticios.

## Archivos autorizados

- `.gitignore`
- `package.json`, `package-lock.json`
- `worker/index.js`, `worker/schema.sql`, `worker/wrangler.example.jsonc`
- `worker/migrations/**`, `worker/relay/**`
- `scripts/cloudflare-*.mjs`, `scripts/personal-sync-e2e.mjs`, `scripts/prepare-site-output.mjs`
- `docs/sync-api-v1.md`
- `docs/personal-sync-operations.md`
- este scope lock

## Exclusiones

- `identity.json`, `.identity-build/**`, tokens, fuentes y assets de marca.
- `src/**`, `index.html`, `public/**`, `electron/**` y `forge.config.cjs`.
- Workspaces compartidos, esquema financiero v3 y cualquier migración de datos financieros.
- Información financiera real durante provisión o pruebas.
- Todos los cambios preexistentes fuera de los archivos autorizados.
- Borrar o reemplazar el despliegue histórico de Sites; simplemente deja de ser el destino.

## Riesgos principales

1. Aplicar una migración a la base equivocada o perder idempotencia.
2. Incluir el secreto de provisión, capabilities o contenido financiero en código, configuración,
   comandos, logs o artefactos.
3. Publicar assets sin enrutar `/api/sync/v1/**` primero por el Worker.
4. Confundir una prueba con memoria/SQLite con evidencia contra D1 real.
5. Dejar el secreto de provisión activo después del emparejamiento inicial.
6. Sobrescribir cambios del usuario en el árbol ya modificado.

## Línea base

- Identidad: FlowTracker 2.3.1, estado `approved`, manifest válido.
- `npm test`: 24 archivos y 213 pruebas aprobadas.
- `npm run build:site`: aprobado.
- E2E local previo: teléfono y laptop convergen con CRUD offline y ciphertext opaco.
- Wrangler 4.113.0: disponible mediante `npx`, pero sin sesión Cloudflare autenticada.
- Git: rama `feat/v3-data-foundation`, sin remoto `origin`; el árbol contiene cambios extensos
  preexistentes que se preservan.

## Validación mínima

- Pruebas focales del protocolo y del store D1.
- Migración idempotente aplicada dos veces sobre D1 local.
- `npm test`.
- `npm run build:site`.
- recorrido E2E teléfono → relay → laptop.
- `npx wrangler deploy --dry-run` o equivalente vigente.
- `git diff --check`.
- Tras autenticar: health remoto, CORS, auth inválida, idempotencia, round-trip cifrado y fallback SPA.

## Regla de parada

Cerrar esta iteración cuando el paquete directo de Cloudflare sea reproducible, sus pruebas locales
pasen y el despliegue remoto esté comprobado con datos ficticios. Si la siguiente corrección requiere
modificar React, Electron, el contrato de emparejamiento o la política de seguridad, detener y abrir
un scope lock específico para esa fase.

## Evidencia de cierre

- OAuth de Wrangler quedó en el Keychain de macOS con los scopes mínimos
  `account:read`, `user:read`, `workers_scripts:write` y `d1:write`.
- D1 `flowtracker-sync` fue creado y recibió `0001_initial_sync_relay.sql`; una segunda consulta
  confirmó que no quedan migraciones pendientes.
- El Worker `flowtracker-private` sirve assets y `/api/sync/v1/**` bajo un único origen HTTPS.
- `qa:cloudflare-remote` aprobó health, fallback SPA, rechazo de origen externo, origen exacto de
  Electron, captura móvil con el escritorio cerrado y sincronización automática al reabrir.
- El examen de D1 no encontró el texto ficticio; el export remoto y su restauración en un D1 local
  limpio recuperaron un workspace y tres eventos cifrados.
- La revocación admin eliminó el workspace remoto. El control final reportó cero workspaces, cero
  eventos y cero acks.
- `secret list` quedó vacío después del gate: el secreto temporal de aprovisionamiento fue retirado.
- El paquete macOS compilado para el origen remoto pasó `codesign --deep --strict`, runtime smoke y
  una segunda verificación de firma.
