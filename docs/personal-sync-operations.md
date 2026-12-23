# Operación de captura personal y sincronización

- Estado: fases de implementación y validación remota cerradas el 2026-07-23.
- Proveedor elegido: **Cloudflare Workers + Static Assets + D1, directamente**.
- Origen publicado: **<https://flowtracker-private.flowtracker-gonzalo.workers.dev>**.
- Datos de validación: siempre ficticios hasta aprobar el gate de producción.
- Objetivo operativo: teléfono y laptop intercambian envelopes cifrados aunque no estén encendidos
  al mismo tiempo.

## Decisión de hosting

La elección prioriza una sola URL HTTPS, mínima reescritura, almacenamiento asíncrono, PWA,
operación sencilla y compatibilidad con el relay ya construido.

| Alternativa | PWA | Relay/backend | Base durable | Cambio requerido | Decisión |
| --- | --- | --- | --- | --- | --- |
| Cloudflare Workers + D1 | Sí | Worker existente | D1 existente | Bajo | **Elegida** |
| GitHub Pages | Sí, estática | No | No | Añadir y operar otro proveedor; rehacer CORS/CSP | Descartada |
| Vercel | Sí | Functions | Requiere otra base | Portar Worker y D1 | No justificada |
| Firebase Hosting | Sí | Functions/Cloud Run | Firestore u otra | Reescribir relay, store y operación | No justificada |
| Sites | Sí | Compatible | Compatible | No es el proveedor solicitado | Excluida |

Fuentes primarias:

- [GitHub Pages es hosting estático](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages).
- [Cloudflare Workers puede servir Static Assets y ejecutar primero rutas API](https://developers.cloudflare.com/workers/wrangler/configuration/#assets).
- [D1 se conecta al Worker mediante un binding y prepared statements](https://developers.cloudflare.com/d1/worker-api/).
- [Las migraciones D1 se versionan como archivos SQL](https://developers.cloudflare.com/d1/reference/migrations/).

## Topología

```text
Teléfono/PWA                         Cloudflare                         Laptop
┌──────────────────┐       HTTPS     ┌──────────────────────┐   HTTPS  ┌──────────────────┐
│ IndexedDB local  │ ──────────────▶ │ Worker /api/sync/v1 │ ◀─────── │ IndexedDB local  │
│ cola cifrada     │                 │ D1: envelopes opacos │          │ libro completo    │
└──────────────────┘                 └──────────────────────┘          └──────────────────┘
```

D1 no calcula balances ni reportes. Conserva hashes de capabilities, cursores, firmas y ciphertext.
El teléfono y la laptop descifran, validan y proyectan los movimientos localmente. Cada request de
sync abre una sesión D1 con `first-primary`: el primer read parte del estado más reciente del
primario y evita que un teléfono recién emparejado reciba una réplica anterior al snapshot inicial
de la laptop.

## Archivos y secretos

- `worker/wrangler.example.jsonc`: plantilla versionada, sin credenciales.
- `wrangler.jsonc`: configuración local del despliegue; está ignorada por Git.
- `worker/migrations/`: historial versionado del esquema D1.
- `SYNC_PROVISIONING_SECRET`: secreto remoto de alta; nunca se escribe en el repositorio ni en el
  bundle web. La copia local equivalente vive en macOS Keychain bajo el servicio
  `FlowTracker Personal Sync`; el renderer nunca puede leerla.
- Capabilities `read`, `write` y `admin`: se generan en el cliente. D1 guarda únicamente sus hashes.
- Clave de contenido y claves privadas: permanecen en los dispositivos.

## Verificación local reproducible

```bash
npm ci
npm test
npm run qa:cloudflare-local
npm run qa:electron-sync
npm run build:site
```

`qa:cloudflare-local` crea un entorno temporal, aplica dos veces las migraciones sobre D1 local,
levanta el Worker real, comprueba health, fallback SPA, CORS, auth, push idempotente, pull y que
la fila D1 no contiene el texto ficticio en claro. El entorno temporal se elimina al terminar.

`qa:electron-sync` compila el escritorio para un relay local exacto, levanta Wrangler + D1,
abre Electron y un navegador móvil reales, empareja ambos, cierra Electron, registra un gasto
ficticio en el teléfono y comprueba que al reabrir Electron el gasto se sincroniza
automáticamente. También verifica CSP, `Origin: flowtracker://app`, CORS, retirada del enlace de
emparejamiento y ausencia de texto financiero en D1.

La auditoría de dependencias debe quedar en cero tanto para runtime como para desarrollo:

```bash
npm audit
npm audit --omit=dev
```

Electron Forge 7.11.2 sigue siendo la versión estable actual. `package.json` fija sus dependencias
transitivas `tar` y `tmp` a versiones corregidas; cualquier cambio de esos overrides exige repetir
auditoría, empaquetado, firma y smoke.

En macOS, si el repositorio vive dentro de una carpeta administrada por File Provider, el sistema
puede añadir Finder metadata a frameworks anidados y hacer fallar `codesign --strict`. Para un gate
de release se empaqueta en un directorio temporal normal:

```bash
FLOWTRACKER_OUT_DIR=/ruta/temporal \
FLOWTRACKER_SYNC_ORIGIN=https://TU-WORKER.workers.dev \
npm run desktop:package

codesign --verify --deep --strict \
  /ruta/temporal/FlowTracker-darwin-arm64/FlowTracker.app
```

El paquete local de desarrollo usa firma ad-hoc. Distribución a terceros todavía requiere
Developer ID, notarización y un canal de actualización aprobado.

## Alta remota inicial

Requiere una cuenta Cloudflare autenticada. Ningún paso debe usar datos financieros reales.

1. Instalar dependencias y verificar la línea base.

   ```bash
   npm ci
   npm test
   npm run qa:cloudflare-local
   ```

2. Autenticar Wrangler mediante el navegador con los permisos mínimos de esta arquitectura.

   ```bash
   npx --yes wrangler@4.113.0 login \
     --use-keyring \
     --scopes account:read user:read workers_scripts:write d1:write
   npx --yes wrangler@4.113.0 whoami --install-skills=false
   ```

   Si el navegador se queda en `Authorizing…`, repetir con `--callback-host 127.0.0.1`. El redirect
   seguirá mostrando `localhost`, pero el binding explícito evita la resolución IPv4/IPv6 ambigua
   observada en macOS.

3. Copiar la plantilla local y crear D1.

   ```bash
   cp worker/wrangler.example.jsonc wrangler.jsonc
   npx --yes wrangler@4.113.0 d1 create flowtracker-sync
   ```

   Copiar el `database_id` devuelto al campo correspondiente de `wrangler.jsonc`. El identificador
   de D1 no es una clave financiera ni una capability, pero la configuración local no se publica.

4. Aplicar las migraciones remotas.

   ```bash
   npm run cloudflare:migrate:remote
   ```

5. Generar fuera del repositorio un valor aleatorio de 32 bytes, registrarlo en Cloudflare y guardar
   la misma credencial en el llavero del Mac propietario.

   ```bash
   flowtracker_sync_secret="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("base64url"))')"
   FLOWTRACKER_SECRET_JSON_VALUE="$flowtracker_sync_secret" \
     node -e 'process.stdout.write(JSON.stringify({SYNC_PROVISIONING_SECRET:process.env.FLOWTRACKER_SECRET_JSON_VALUE}))' \
     | npx --yes wrangler@4.113.0 secret bulk --config wrangler.jsonc
   security add-generic-password -U \
     -s "FlowTracker Personal Sync" \
     -a "com.flowtracker.desktop" \
     -w "$flowtracker_sync_secret"
   unset flowtracker_sync_secret
   ```

   No imprimir ni pegar el valor en documentación, tickets, chat, archivos `.env` o argumentos.
   La credencial solo permite crear un espacio vacío; las capabilities y claves de contenido siguen
   generándose en los dispositivos.

6. Inspeccionar el paquete y desplegar.

   ```bash
   npm run cloudflare:deploy:dry
   npm run build
   npx --yes wrangler@4.113.0 deploy
   ```

7. Comprobar `GET /api/sync/v1/health`, la PWA y una ruta SPA profunda.

8. Compilar el escritorio con el origen HTTPS exacto del despliegue:

   ```bash
   FLOWTRACKER_SYNC_ORIGIN=https://TU-WORKER.workers.dev npm run desktop:package
   ```

   `FLOWTRACKER_SYNC_ORIGIN` es configuración pública, no un secreto. La compilación la incorpora
   tanto a la política de URL como a `connect-src`; no se acepta otro host. Si la variable no está
   definida, el build usa el Worker privado publicado como origen canónico. QA puede reemplazarlo
   explícitamente por un relay `localhost`; cualquier otro HTTP o una URL con ruta falla cerrada.
   Para un ZIP de distribución se usa la misma variable con `npm run desktop:make`.

9. En la laptop, abrir `Ajustes > Teléfono y respaldo`, pulsar **Preparar mi teléfono**, escanear el
   QR privado con la cámara del teléfono y esperar **Al día**. La interfaz no solicita URLs,
   bases de datos, queries ni secretos.

10. Completar el recorrido ficticio:

   ```text
   laptop cerrada → crear/editar gasto offline → recuperar red → abrir laptop
   → sincronización automática → verificar gasto → eliminar → verificar tombstone
   ```

11. Mantener el secreto exclusivamente en Cloudflare y el llavero del Mac propietario. Rotarlo si
    el Mac se pierde, el llavero se compromete o se reinstala la aplicación. El secreto no concede
    acceso a espacios existentes, pero su exposición permitiría crear espacios vacíos.

Para el gate automatizado, la credencial se entrega solo como variable del proceso y nunca como
argumento, log o archivo. `FLOWTRACKER_REMOTE_USE_KEYCHAIN=1` obliga a Electron a usar la misma
entrada de macOS Keychain que utiliza la app instalada:

```bash
FLOWTRACKER_REMOTE_PROVISIONING_SECRET="<valor temporal>" \
FLOWTRACKER_REMOTE_USE_KEYCHAIN=1 \
FLOWTRACKER_REMOTE_WRANGLER_CONFIG="wrangler.jsonc" \
npm run qa:cloudflare-remote -- https://TU-WORKER.workers.dev
```

Cuando el secreto se carga de forma no interactiva, no usar `printf`/`echo` con `secret put`: el
salto de línea puede convertirse en parte del valor remoto. La vía aprobada para automatización es
JSON por `secret bulk`, que preserva exactamente los bytes:

```bash
FLOWTRACKER_SECRET_JSON_VALUE="$FLOWTRACKER_REMOTE_PROVISIONING_SECRET" \
node -e 'process.stdout.write(JSON.stringify({SYNC_PROVISIONING_SECRET:process.env.FLOWTRACKER_SECRET_JSON_VALUE}))' \
  | npx --yes wrangler@4.113.0 secret bulk --config wrangler.jsonc
```

El gate de producción puede leer la credencial del llavero para comprobar el mismo recorrido que usa
la app instalada. No debe eliminar el secreto al terminar; sí debe revocar el workspace ficticio y
dejar D1 sin filas de prueba.

La prueba usa un perfil limpio y un gasto explícitamente ficticio. Comprueba PWA, ruta profunda,
CORS, Electron, emparejamiento, sync automática al reabrir, ciphertext en D1, export remoto,
restauración del SQL en un D1 local limpio, revocación y cero filas remotas al terminar. Tiene una
limpieza de emergencia por capability admin si el recorrido se interrumpe.

Antes de abrir Electron, el gate envía un contrato deliberadamente vacío y espera el error
`invalid-workspace`. Ese error demuestra simultáneamente que la credencial operativa exacta ya llegó
al edge y que no se creó ningún dato. Esto evita una carrera observada en la que `secret bulk`
terminaba antes de que la nueva versión estuviera activa en todos los edges.

## Verificación remota obligatoria

- Health `200`, protocolo `1` y `Cache-Control: no-store`.
- Ruta SPA profunda `200`.
- Origen no autorizado `403`.
- Capability incorrecta `401`.
- Segundo push del mismo evento aparece como duplicado, no crea otra fila.
- Pull incremental no retrocede ni salta cursores.
- El primer read de cada request parte del primario D1; el teléfono recibe el snapshot inicial sin
  depender de la convergencia eventual de una réplica.
- Las tablas del relay no contienen notas, montos, categorías, claves de contenido ni capabilities
  en claro. Las de las cuentas sí guardan los libros legibles (ADR-0010).
- Teléfono y laptop convergen tras creación, edición, transferencia y eliminación.
- Abrir o recargar la laptop dispara sincronización sin intervención.
- El teléfono puede recargar offline después de una visita completa.

## Backup y recuperación operativa

La sincronización no sustituye el respaldo financiero. D1 conserva ciphertext para transportar
cambios, pero no puede recuperar el libro si se pierden todos los dispositivos con la clave. Antes
de una migración de laptop o una operación sensible, usar también **Ajustes > Teléfono y respaldo >
Exportar respaldo** y comprobar su restauración en un perfil de prueba.

Antes de una migración remota:

```bash
npx --yes wrangler@4.113.0 d1 export flowtracker-sync --remote --output flowtracker-sync-backup.sql
```

El archivo contiene los envelopes cifrados del relay y, desde las cuentas (ADR-0010), también los
libros de cada cuenta en claro (`account_documents` y sus partes y copias). Trátalo como el libro
mismo: fuera del repositorio y con acceso restringido. Restaurar D1 no recupera las claves
de contenido perdidas: la recuperación de dispositivo/clave pertenece a una fase separada y no se
considera terminada hasta probarla desde un perfil limpio.

## Revocar un teléfono o empezar de nuevo

La laptop propietaria muestra **Desconectar teléfono** en
**Ajustes > Teléfono y respaldo**. La acción:

1. requiere confirmación explícita y conexión;
2. borra mediante la capability admin el workspace, events, acks y heads de D1;
3. solo después del `204` remoto —o si el workspace ya no existe— retira las claves de sync
   de la laptop;
4. conserva intactos el perfil y sus movimientos locales;
5. deja disponible una nueva activación, que genera workspace, claves y enlace distintos.

Si Cloudflare o la red fallan, la app conserva las claves locales y muestra el error. No debe
forzarse un borrado local, porque dejaría una copia remota huérfana. El teléfono revocado conserva
su documento local, pero sus capabilities ya no pueden leer ni escribir en el workspace eliminado.

Este reset completo es la ruta aprobada para reemplazar un teléfono en la primera versión. La
rotación selectiva sin recrear el workspace queda fuera de este alcance de dos dispositivos.

## Incidentes

| Síntoma | Acción segura |
| --- | --- |
| D1 o Worker no disponible | Seguir registrando localmente; no borrar la cola; reintentar después. |
| Capability inválida | No reprovisionar sobre el mismo workspace; revisar rotación/recuperación. |
| Cursor retrocede o hay gap | Detener proyección, conservar ciphertext y diagnosticar; no forzar cursor. |
| Teléfono perdido | Desde la laptop, usar **Desconectar teléfono** y preparar un workspace nuevo. |
| Credencial de alta expuesta | Rotarla en Cloudflare y macOS Keychain; no afecta por sí sola espacios existentes. |
| Clave de contenido perdida en todos los dispositivos | Los envelopes remotos son irrecuperables por diseño. |

## Registro del gate remoto — 2026-07-23

- URL pública y health: aprobados.
- Ruta SPA profunda y assets PWA: aprobados.
- CORS: origen externo rechazado; `flowtracker://app` aceptado de forma exacta.
- Teléfono → D1 → Electron con escritorio cerrado y reapertura: aprobado.
- Flujo visible `Prepara → Escanea → Listo`, QR local y estados vacío/activo/error: aprobados en
  Electron a 1280 × 800 y en el teléfono simulado a 390 × 844.
- Texto financiero visible en D1 o export SQL: no.
- Export remoto y restauración local: un workspace y tres eventos recuperados.
- Revocación: aprobada; teléfono sin acceso y datos locales conservados.
- Limpieza: cero workspaces, cero eventos y cero acks de prueba; la credencial operativa permanece en Cloudflare y macOS Keychain.
- Dependencias: `npm audit` y `npm audit --omit=dev`, cero vulnerabilidades.
- Paquete macOS contra el origen público: firma estricta y runtime smoke aprobados.
- Lanzador local `scripts/mac/FlowTracker-dev.command`: usa el origen publicado por defecto y permite
  sobrescribirlo mediante `FLOWTRACKER_SYNC_ORIGIN` para pruebas.
- Copia instalada en `~/Applications/FlowTracker.app`: firma estricta y runtime smoke aprobados.

El resultado detallado y los comandos de reproducción están en
`docs/historia/personal-sync-validation-report-2026-07-23.md`.
