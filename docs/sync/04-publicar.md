# Publicar FlowTracker en Cloudflare

Validado el 2026-09-20 hasta donde llega sin credenciales: el despliegue en seco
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

## Publicar desde la nube, sin la laptop

`.github/workflows/deploy.yml` hace los pasos 2 y 4 en GitHub Actions: instala,
corre `npm test`, construye, valida en seco, aplica las migraciones D1 que
falten, publica y comprueba que producción sirve la versión nueva. Desde
2026-12-12 corre **solo cada vez que algo entra a `main`** (Gonzalo lo pidió:
fusionar a main = publicar a los teléfonos de la casa). También se lanza a mano
en **Actions › Publicar en Cloudflare › Run workflow**, con «En seco» para
probar sin publicar. Si faltan los secretos, el push avisa y no publica.

Necesita tres secretos del repositorio (Settings › Secrets and variables ›
Actions), una sola vez:

- `CLOUDFLARE_API_TOKEN` — en My Profile › API Tokens › Create Token, la
  plantilla «Edit Cloudflare Workers» más **Account · D1 · Edit**, con
  «Account Resources» limitado a ESTA cuenta (no «All accounts»). Cloudflare no
  deja acotar un token a un solo Worker; esto es lo más estrecho que funciona
  con `wrangler deploy`. Se revoca en un clic en la misma pantalla.
- `CLOUDFLARE_ACCOUNT_ID` — el id de la cuenta (panel de Workers, columna
  derecha).
- `WRANGLER_JSONC` — el contenido entero del `wrangler.jsonc` local. El archivo
  sigue fuera de Git; el secreto es la misma copia, y así lo que se publica
  desde aquí es idéntico a lo que se publica desde la laptop.
  Tiene que traer los `"crons"` de `worker/wrangler.example.jsonc`: la limpieza
  diaria del relay (`purgeExpired`) y el aviso de pagos de las 9:00 a. m. Al
  publicar, `scripts/completar-crons.mjs` agrega los que falten, así que el
  secreto no hay que tocarlo. `scripts/check-wrangler-config.mjs` lo revisa
  antes de publicar (en el workflow y en `npm run cloudflare:deploy`) y se
  detiene si falta. Las migraciones D1 pendientes —la 0005 de la bóveda de
  recuperación incluida— las aplica el mismo workflow con «Migraciones» marcado.

Los pasos 1 y 3 no cambian: el secreto `SYNC_PROVISIONING_SECRET` (y
`MAIL_API_KEY`) vive en Cloudflare y un deploy no lo toca.

## Después de desplegar

Queda en `https://flowtracker-private.flowtracker-gonzalo.workers.dev`, que es
exactamente el origen que el código ya trae por defecto
(`vite.config.ts: DEFAULT_SYNC_ORIGIN`). No hay nada que reconfigurar.

**Sin una cuenta, tus datos no viajan.** Viven en el `localStorage` del origen
donde los registraste, y al abrir la URL pública verás FlowTracker **vacía**: es
un origen nuevo. Con una cuenta llegan al iniciar sesión (ADR-0010). Sin ella, se
llevan con un respaldo, en Ajustes › Respaldo.

## Lo que publicar NO resuelve

Nada de lo que hoy falte. Esta sección decía, hasta el 2026-09-20, que el libro
de la casa no podía cruzar entre dos teléfonos. Ya cruza: ver abajo.

## La casa en los dos teléfonos

Es una función aparte del emparejamiento personal, y tiene que serlo. El sobre
de emparejamiento personal entrega la clave del espacio **y una clave privada
de firma**: sirve para conectar tu propio teléfono contigo mismo, y dárselo a
otra persona la vuelve indistinguible de ti, sin revocación posible. Por eso
`controller.ts` sigue rechazando los perfiles compartidos, y ese rechazo se
queda.

La casa usa el mismo motor de sincronización y otro modo de entrar
(`src/sync/household/`):

1. Quien crea el espacio lo hace desde **Ajustes › Teléfono y respaldo**, con
   la casa activa. Da su nombre, dice cuál de sus perfiles es él, y escribe el
   código de activación avanzada. Sale un código de recuperación que se enseña
   una sola vez.
2. Quien entra genera su código desde su propio teléfono. Sus claves nacen ahí
   y la privada no sale: es un `CryptoKey` no exportable. El código que pasa
   sólo lleva mitades públicas.
3. Quien creó el espacio pega ese código y devuelve la respuesta. Lleva la
   clave de la casa **sellada contra ese teléfono** —reenviarla a otro no
   sirve— y los tokens del relay cifrados bajo esa misma clave.
4. Quien entra la pega y ya comparte el libro.

El intercambio va de mano en mano y no por el relay, a propósito: añadirle
endpoints de saludo al Worker era el coste grande y no hace falta para dos
personas que se ven todos los días.

**Lo que NO se comparte** es el libro personal de cada quien, y no por una
regla que alguien pueda cambiar: es que no viaja. Sólo se sincroniza el espacio
de la casa (ADR-0005 L46).

Verificado de punta a punta con dos navegadores y el relay de verdad:
`npm run qa:hogar-sync`.

**Un límite que conviene saber**: la casa se pone al día mientras la estás
mirando. Si registras algo en tu libro personal, sale la próxima vez que abras
la casa. Es el mismo límite que ya tiene el sync personal y la pantalla lo
dice.

## Antes de activar la sincronización

Léete `02-recuperacion.md`. Desde hoy la app genera un código de recuperación al
activar y lo enseña una vez; apúntalo fuera de la laptop antes de seguir. Sin él,
perder el equipo es perder todo lo sincronizado.
