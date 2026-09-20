# Publicar FlowTracker en Cloudflare

Validado el 2026-09-19 hasta donde llega sin credenciales: el despliegue en seco
pasa limpio y los tres bindings se resuelven. Lo que falta es autenticarse, y eso
es de Gonzalo.

## Por qué Cloudflare y no Render

Se evaluaron los dos. Render sirve el sitio estático gratis y funcionaría, pero:

- **El relay no corre ahí.** Está escrito como Worker contra D1 (`env.SYNC_DB`,
  `withSession`). Portarlo es reescribirlo contra Postgres.
- **El plan gratuito de Render no sirve para un relay:** el servicio se duerme a
  los 15 minutos y **Postgres gratis expira a los 30 días**, con 14 de gracia
  antes de que la base se borre.
- **Cloudflare ya está montado:** el Worker está nombrado, la base D1 creada
  (`database_id` real) y el origen por defecto del código apunta ahí.
- **Mismo origen, sin CORS.** El Worker sirve la app *y* el relay, y
  `corsHeaders` permite el origen propio sin lista blanca (`worker/relay/util.js`).
  Servirla desde Render habría exigido añadir ese origen a `SYNC_ALLOWED_ORIGINS`.

## Los cuatro pasos

    # 1 · Entrar a la cuenta (abre el navegador; es tu sesión, no la mía)
    npx --yes wrangler@4.113.0 login

    # 2 · Crear las tablas en la base D1 remota
    npm run cloudflare:migrate:remote

    # 3 · El secreto de aprovisionamiento, sin el cual no se puede activar sync
    npx --yes wrangler@4.113.0 secret put SYNC_PROVISIONING_SECRET --config wrangler.jsonc

    # 4 · Desplegar la app y el relay juntos
    npm run cloudflare:deploy

El paso 3 no es opcional: `provision` compara contra `env.SYNC_PROVISIONING_SECRET`
y sin él rechaza siempre. Es el mismo valor que la app pide como «código de
activación avanzada» al conectar el teléfono. Elige uno largo y guárdalo donde
guardas el código de recuperación.

El paso 2 se corre una sola vez, y sólo si la base está vacía.

## Después de desplegar

Queda en `https://flowtracker-private.flowtracker-gonzalo.workers.dev`, que es
exactamente el origen que el código ya trae por defecto
(`vite.config.ts: DEFAULT_SYNC_ORIGIN`). No hay nada que reconfigurar.

**Tus datos no viajan.** Viven en el `localStorage` del origen donde los
registraste. Al abrir la URL pública verás FlowTracker **vacía**: es un origen
nuevo. Para llevarlos: Ajustes → Teléfono y respaldo → **Exportar respaldo** en
el equipo de siempre, y **Restaurar respaldo** en el navegador nuevo.

## Lo que publicar NO resuelve

Que tu teléfono y el de Renzo compartan el libro de la casa. Eso no es hosting:
el sync actual **rechaza los perfiles compartidos** por diseño
(`controller.ts:252` y `:447`) y sólo conoce los roles `desktop` y
`phone-capture` de una misma persona. Los cimientos existen —directorio de
personas y dispositivos, membresías con roles, `sealWorkspaceKeyForDevice` para
entregar la clave a otro— pero falta el controlador que los use y la interfaz
para invitar. Es trabajo de producto y va aparte.

## Antes de activar la sincronización

Léete `02-recuperacion.md`. Desde hoy la app genera un código de recuperación al
activar y lo enseña una vez; apúntalo fuera de la laptop antes de seguir. Sin él,
perder el equipo es perder todo lo sincronizado.
