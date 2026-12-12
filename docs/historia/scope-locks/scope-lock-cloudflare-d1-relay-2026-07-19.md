# Scope lock — relay Cloudflare Worker + D1

- Fecha: 2026-07-19.
- Decisión humana: aprobar Cloudflare como almacén de ciphertext para dos personas y un máximo
  esperado de 30 sesiones de sincronización diarias.
- Estado: activo para protocolo, relay, criptografía cliente y pruebas; despliegue externo y
  migración del ledger permanecen en gates posteriores.

## Resultado buscado

Entregar una arquitectura ejecutable de sincronización E2E de bajo volumen: HTTP `push/pull/ack`,
eventos opacos append-only, capabilities de alta entropía, D1 como buzón asíncrono, criptografía y
firmas en el cliente, transporte testeable y despliegue reproducible sin WebSockets ni servicios
adicionales.

## Archivos autorizados

- `docs/adr/0006-cloudflare-d1-sync-relay.md`
- `docs/sync-api-v1.md`
- `docs/historia/collaboration-sync-program.md`
- `docs/historia/scope-locks/scope-lock-cloudflare-d1-relay-2026-07-19.md`
- `src/collaboration/**`
- `worker/index.js`, `worker/relay/**`, `worker/schema.sql`, `worker/wrangler.example.jsonc`
- `scripts/prepare-site-output.mjs` — solo para copiar módulos del Worker.

## Exclusiones

- `identity.json`, `.identity-build/**`, generated assets y tokens.
- El esquema v3 persistido, `src/state/**`, `src/data/**` y su migración v4.
- UI, navegación, service worker móvil y publicación del destino Sincronización.
- Creación de cuenta, base D1, secretos, DNS o despliegue real en Cloudflare.
- Cualquier cambio preexistente fuera de los archivos autorizados.

## Riesgos principales

1. Que el relay pueda descifrar contenido o reciba claves de workspace.
2. Replay, fork de secuencia, payload excesivo o abuso del endpoint de provisión.
3. Perder idempotencia ante reintentos o carreras.
4. Filtrar contenido mediante logs, errores, CORS o metadatos innecesarios.
5. Romper el Worker actual que sirve assets y rutas SPA.
6. Diseñar para escala inexistente y elevar coste/operación sin beneficio.

## Línea base

- 120 pruebas aprobadas.
- Build de producción aprobado.
- El Worker actual contiene únicamente el servidor de assets con fallback SPA.
- No existe todavía binding D1 ni configuración Wrangler versionada.

## Validación mínima

- Pruebas focales de protocolo, capabilities, crypto y transporte.
- Pruebas del relay con store en memoria y casos adversariales.
- `npm test`, `npm run build`, `npm run build:site`.
- `git diff --check` y revisión de que el fallback SPA permanece.

## Regla de parada

Detener al tener relay y cliente testeados con configuración reproducible. La siguiente iteración
requiere credenciales Cloudflare para crear D1/desplegar o autorización para migrar el store v3 y
publicar la captura móvil; ambos cambios exigen un nuevo scope lock.
