# Scope lock — titulares de cuentas en perfiles compartidos

- Fecha: 2026-07-20
- Estado: activo para una iteración local y compatible con el esquema v3.

## Resultado buscado

Permitir crear un perfil compartido a partir de perfiles personales locales y, dentro de ese
espacio, crear cuentas mancomunadas asignadas a uno o varios de sus integrantes. La asignación
debe ser visible, validada y persistente sin enlazar cuentas bancarias privadas de otro perfil.

## Archivos autorizados

- `docs/historia/scope-locks/scope-lock-shared-account-holders-2026-07-20.md`
- `src/data/model.ts`
- `src/data/schema.ts`
- `src/data/validate.ts`
- `src/data/__tests__/schema.test.ts`
- `src/state/store.ts`
- `src/state/views.ts`
- `src/state/__tests__/store.test.ts`
- `src/components/SettingsPrimitives.tsx`
- `src/components/Domains.tsx`
- `src/components/Gallery.tsx`
- `src/App.tsx`
- `src/styles.css`
- `scripts/accessibility-smoke.mjs`
- `scripts/behavior-smoke.mjs`

## Exclusiones explícitas

- `identity.json`, tokens, artefactos compilados y dirección visual canónica.
- `src/collaboration/**`, transporte, cifrado, Cloudflare, D1 y sincronización entre dispositivos.
- Incrementar `SCHEMA_VERSION` o implementar la migración completa Person/Workspace v4.
- Referenciar desde un espacio compartido una cuenta privada perteneciente a otro perfil.
- Cambios preexistentes fuera de los archivos autorizados; se consideran propiedad del usuario.

## Decisiones de frontera

- `Account.holderProfileIds` es un puente local y opcional del esquema v3.
- En un perfil personal se elimina ese metadato.
- En un perfil compartido debe contener al menos un integrante y todos los identificadores deben
  pertenecer a `Profile.linkedProfileIds`.
- Un perfil compartido requiere al menos dos perfiles personales locales.
- La cuenta mancomunada vive en el documento del perfil compartido; nunca contiene una referencia
  a una cuenta bancaria de los documentos personales.

## Riesgos principales

1. Aceptar titulares que no sean integrantes del perfil compartido.
2. Filtrar datos o identificadores de cuentas privadas entre documentos.
3. Perder titulares durante una edición parcial, por ejemplo al cambiar el color de la cuenta.
4. Dejar documentos restaurados o fusionados con asignaciones inválidas.
5. Presentar este puente local como si ya fuera colaboración multiusuario sincronizada.

## Línea base y validación

- La identidad FlowTracker 2.3.1 valida contra el manifiesto actual.
- El árbol contiene cambios extensos preexistentes y no se limpia ni reorganiza.
- Ejecutar prueba focal del store antes y después del cambio.
- Ejecutar `npm test`, `npm run build`, `npm run qa:a11y`, `npm run qa:behavior` y `npm run qa:kit`.
- Revisar visualmente el alta de perfil compartido y el alta de cuenta con titulares.

## Regla de parada

Detener esta iteración si la solución exige exponer una cuenta privada, cambiar el esquema
persistido a v4 o implementar identidad de persona, invitaciones, permisos o sincronización real.
