# Scope lock — colaboración multiusuario y captura móvil

- Fecha: 2026-07-19
- Estado: activo para una iteración de arquitectura neutral; la integración de plataforma queda bloqueada por una decisión humana.

## Resultado buscado

Reemplazar el supuesto diferido de «perfil compartido administrado por una sola persona» por un
contrato explícito para dos personas, varios dispositivos, perfiles personales compartibles y un
workspace común con cuentas, ahorros y gastos mancomunados. Preparar una base de código neutral
para eventos, autorización, reloj lógico y captura móvil sin publicar todavía sincronización ni
elegir silenciosamente un proveedor.

## Archivos autorizados en esta iteración

- `docs/historia/scope-locks/scope-lock-multiuser-sync-2026-07-19.md`
- `docs/adr/0005-multi-user-workspaces-and-sync.md`
- `docs/historia/collaboration-sync-program.md`
- `docs/product-brief-v2.md` — solo los párrafos de shared profile, alcance móvil y evidencia.
- `docs/program-contract-v2.md` — solo plataforma objetivo y sync-scope gate.
- `src/collaboration/**` — módulo nuevo, no conectado al runtime actual.

## Exclusiones explícitas

- `identity.json`, `.identity-build/**`, tokens y artefactos generados.
- El ledger v3 activo, su esquema persistido y su migración.
- `src/App.tsx`, componentes, estilos, navegación y superficies publicadas.
- Adaptadores concretos para Tailscale, Cloudflare, Supabase, Syncthing, WebRTC o un hub local.
- Cambios preexistentes fuera de los archivos autorizados; todos se consideran propiedad del usuario.

## Riesgos principales

1. Filtrar cuentas o saldos personales a un workspace compartido.
2. Perder movimientos concurrentes por conservar LWW como única semántica multiusuario.
3. Aceptar eventos de un dispositivo revocado o de un miembro sin permisos.
4. Elegir transporte antes de decidir disponibilidad, coste, confianza y alcance fuera de casa.
5. Alterar accidentalmente el esquema v3 mientras aún no existe migración v4.

## Línea base

- `npm test`: 12 archivos, 109 pruebas aprobadas.
- `npm run build`: aprobado con Vite 8.1.4.
- Node local: v25.9.0.
- El árbol de trabajo contiene cambios extensos preexistentes; no se limpian ni se reorganizan.

## Validación mínima

- Pruebas focales de `src/collaboration/**`.
- Suite completa `npm test`.
- `npm run build`.
- Revisión de diff limitada a los archivos autorizados.

## Regla de parada

Detener la implementación cuando la base neutral esté probada y la siguiente acción requiera
escoger una plataforma, cambiar el esquema persistido, publicar UI o modificar la promesa de
identidad. Cualquiera de esos pasos exige una nueva decisión humana y un nuevo scope lock.
