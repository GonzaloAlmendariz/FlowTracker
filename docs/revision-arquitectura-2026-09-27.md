# Revisión de arquitectura — 2026-09-27

Revisión de sólo lectura de toda la app (app 2.18.0, identidad 4.2.0) en cinco frentes:
datos, estado y persistencia, sincronización y cripto, servidor y cuentas, UI.
Línea base: `npm test` → 1110/1110 verdes en 102 archivos; `tsc -b` limpio. Ninguno de los
hallazgos de abajo lo detecta hoy la suite.

Confianza de cada hallazgo:
- **[E]**: reproducido ejecutando código (vitest o node contra `MemoryRelayStore`, TZ=America/Lima).
- **[L]**: confirmado leyendo el camino exacto.
- **[P]**: plausible, sin reproducir.

---

## 1. Lo primero que arreglaría (top 12)

| # | Qué | Dónde | Conf. |
|---|-----|-------|-------|
| 1 | El enlace de reposición usa el `origin` que manda el cliente: tomar una cuenta ajena cuesta un clic de la víctima | `worker/relay/account-routes.js:264` | E |
| 2 | Invitación con el `profileId` de otra persona: su libro personal se escribe en la fila del atacante. La invitación se acepta sola | `account-routes.js:249,398`, `src/Root.tsx:48-72` | E |
| 3 | «1,500» se guarda como S/ 15.00 y «1,234» como S/ 1.23 (el separador de miles se lee como decimal) | `src/data/money.ts:38-58` | E |
| 4 | ✅ (D3) Retirar o archivar una cuenta, tarjeta o categoría que una recurrencia o una meta usan deja el documento inválido, y la sync queda bloqueada | `store.ts:1470,1606,2247`, `validate.ts:226-238`, `Recurrences.tsx:25` | E |
| 5 | ✅ (D2) Editar un movimiento borra `householdSpread`, `paidWith`, `reviewedAt`, `recurringRuleId`, `grossAmountMinor` y `withholdingMinor` | `src/state/store.ts:1170-1183` | E |
| 6 | El sync E2E (personal y de la casa) muere en silencio cuando el libro pasa de ~840 movimientos. Cada evento es el documento entero y el relay pone tope de 256 KiB/1 MiB. La pantalla sigue diciendo «Cambios al día» | `sync/personal/controller.ts:454-490`, `sync/household/session.ts:374-409`, `worker/relay/util.js` | E |
| 7 | Cerrar sesión no funciona: el espejo de Dexie repone el token (y la invitación ya usada) en el siguiente arranque | `src/data/dexie.ts:53-66`, `src/account/session.ts` | E |
| 8 | Un evento en cuarentena (reloj adelantado > 5 min, o reloj atrasado respecto de `authorizedAt`/`addedAt`) envenena para siempre la cadena de ese aparato | `controller.ts:133-158`, `session.ts:82-90`, `eventLog.ts:129` | E |
| 9 | Deshacer restaura una foto vieja sin lápidas ni marcas nuevas, así que la sync lo revierte. Además, la sync de cuenta vacía la pila de deshacer cada ~4 s | `store.ts:402-424,1960-1989`, `account/controller.ts:231,251` | E |
| 10 | Límites anti fuerza bruta no atómicos: con paralelismo se prueban los 10⁶ códigos de verificación o contraseñas sin freno. No hay rate limiting en ningún lado | `account-routes.js:74,91-96,118`, `d1-store.js:241` | E |
| 11 | En la casa, el invitado recibe el `adminToken` del relay, con el que puede borrar o rotar el espacio. No existe revocación | `sync/household/session.ts:255-261` | L |
| 12 | El servidor de cuentas escribe a ciegas, sin comparar `revision`: dos aparatos o dos miembros se pisan y el perdedor no vuelve a subir | `d1-store.js:279-288`, `account/controller.ts:277` | L |

---

## 2. Servidor y cuentas (`worker/`, `src/account/`)

### Crítico
- **C1. Reposición con origen elegido por el atacante [E]** (`account-routes.js:264`). ✅ arreglado en S1 (ver `git log --grep S1:`).
  - Escenario: el atacante hace `POST /accounts/reset {email: víctima, origin: "https://evil.example"}`. Llega un correo legítimo con `https://evil.example/#cuenta/nueva-clave/<token>`, la página maligna lee el fragmento y llama `/reset/confirm` de servidor a servidor.
  - Pasa lo mismo con `origenDeEnlaces` (línea 297), que acepta cualquier `https://` en las invitaciones.
  - **Arreglo:** construir los enlaces con un `env.PUBLIC_APP_ORIGIN` fijo, o exigir que el origen esté en `SYNC_ALLOWED_ORIGINS`.
- **C2. IDOR por colisión de `profileId` [E]** (`account-routes.js:249,322,398`). ✅ lado servidor arreglado en S2 (`git log --grep S2:`); la confirmación en el cliente, arreglada en S2b.
  - Cómo pasa: `subir` escribe en `shareOwnerOf(cuenta, profileId) ?? propia`, y `addShare` no comprueba si el invitado ya tiene un documento con ese id. Un compañero de casa ve los `profileId` personales en `GET /data` (`houses[].members[].id`), y además son de la forma `p-<ms>`.
  - Qué hace el atacante: sube un documento cebo con ese id y envía la invitación. `Root.tsx` la acepta sin preguntar, y desde entonces cada subida del libro personal de la víctima cae en la fila del atacante.
  - Esto rompe la Enmienda 1 de ADR-0010.
  - **Arreglo:** rechazar la invitación si el invitado ya tiene ese id; que `subir` priorice la fila propia; que el servidor genere los ids compartidos; y pedir confirmación antes de aceptar.

### Alto
- **A1. Contadores de intentos no atómicos [E].** ✅ arreglado en S5 (`git log --grep S5:`); falta el rate limiting por IP (configuración de Cloudflare, no código).
  - Evidencia: 20 logins en paralelo dejaron `failures: 1`, y 201 códigos en paralelo se evaluaron todos.
  - Volver a darse de alta con `forzar:true` pone los intentos a 0 y se salta la espera.
  - **Arreglo:** `UPDATE … SET attempts = attempts + 1 WHERE … AND attempts < 5 RETURNING` antes de comparar; más rate limiting por IP y por correo.
- **A2. Abuso anónimo de D1 y del correo [E].** ✅ arreglado en S6 (`git log --grep S6:`), salvo la purga de cuentas sin verificar (pasa a S9).
  - `entrar` no valida el correo: un «correo» de 1 MB crea una fila de 1 MB, y ~10k peticiones llenan D1.
  - `/reset`, `/register` e `/invitations` envían correos sin límite.
  - `/invitations` además pone texto del atacante (`label`, `inviterName`) en un correo del dominio de FlowTracker: sirve para phishing.
- **A3. No hay borrado ni revocación [L].** ✅ arreglado en S10a–S10d (`git log --grep S10`). No se puede quitar a un miembro, salir de una casa, anular una invitación, cerrar las otras sesiones ni borrar la cuenta.

### Medio
- **M1. Sin control de concurrencia en `putDocument` [E/L].** El comentario «se guarda si es más nuevo» es falso: se probó que `updatedAt:1` pisa a `updatedAt:9999`. **Arreglo:** CAS con `baseRevision`, 409 y reintento.
- **M2. Todo en un solo POST de ≤ 1 MiB [L].** Unos 3–4k movimientos entre todos los perfiles y la cuenta deja de subir (413). **Arreglo:** un POST por documento, y sólo de los que cambiaron.
- ✅ (Y4, M1+M2) `putDocument` hace CAS por `baseRevision` (D1: `UPDATE … WHERE revision = ?` / `INSERT … DO NOTHING`; sin revisión, upsert con `WHERE excluded.document_updated_at >= …`); la ruta devuelve `conflicts`. El cliente sube un POST por documento cambiado, encima de la revisión leída, y un conflicto dispara otra vuelta (bajar → fundir → subir). Probado en memoria y sobre SQLite real (`worker/relay/__tests__/account-cas.test.js`) y en el cliente (`src/account/__tests__/push-per-document.test.ts`).
- **M3. Registro sin validar [E].** ✅ arreglado en S7 (`git log --grep S7:`). Un miembro sube `registry:{profiles:"x"}` y el `GET /data` del dueño devuelve 500 para siempre.
- **M4. Logout deja los datos locales y la siguiente cuenta los hereda [L].** ✅ arreglado en E3 (`git log --grep E3:`): cerrar sesión borra lo local (decisión de Gonzalo). `mergeRegistries` con `cuentaVacia`/`mismoAparato` conserva los perfiles locales y `pushRemote` los sube: el libro de A termina en la cuenta de B.
- **M5. Se puede saber quién tiene cuenta [E].** ✅ arreglado en S8 (`git log --grep S8:`).
  - El alta responde 201 si el correo es nuevo y 200 si ya existe.
  - `/reset` devuelve 502 sólo cuando la cuenta existe.
  - El login tarda ~38 ms con cuenta y ~0,8 ms sin ella.

### Bajo ✅ arreglados en S9 (`git log --grep S9:`), salvo la detección de sesión caducada por regex en el cliente (pasa a E8).
- `consumeReset`/`consumeInvitation` en D1 hacen SELECT y luego UPDATE sin `used_at IS NULL`: un enlace sirve dos veces si se usa en paralelo. En memoria es atómico, así que las pruebas no lo ven.
- Un cuerpo `null` o `/accounts/%E0` responden 500.
- `mail.js:47` le devuelve al cliente el cuerpo de la respuesta de Resend.
- Los tokens de reposición no se invalidan al pedir uno nuevo.
- Cualquier enlace `#cuenta/nueva-clave/x` cierra la sesión de quien lo abre.
- La sesión caducada se detecta con una regex sobre el mensaje.
- Nada se purga: sesiones, intentos, eventos del relay.

**Bien:** todo el SQL va con `bind`; los tokens se guardan con hash SHA-256; `secureEqual` es de tiempo constante; CORS usa lista blanca; el puente de Electron está acotado; la carrera de la cadena E2E está bien manejada en D1.

---

## 3. Sincronización y cripto (`src/sync/`, `src/collaboration/`)

### Crítico
- **C1. Snapshots enteros contra los topes del relay [E].**
  - Tamaños: un movimiento ocupa ~301 B. Con ~840 movimientos un evento pasa de 256 KiB (`payload-too-large` dentro de un 409), y cada evento siguiente cae en `sequence-gap`. Con 300 movimientos y ~8 guardados offline en el teléfono, el lote pasa de 1 MiB (413 cada 30 s).
  - `engine.run()` no mira `pushRejected`, así que la UI dice «Cambios al día».
  - **Arreglo:** compactar el outbox (basta el último snapshot), tope de bytes por lote, comprimir o enviar deltas (`collaboration/diff.ts`), y mostrar los rechazos.
  - ✅ (Y1) El evento se comprime con gzip antes de cifrarse (3000 movimientos caben bajo 256 KiB; los eventos viejos sin comprimir se siguen leyendo), el outbox sale en tandas de ≤ 900 KiB (`tandasDelOutbox`), y un rechazo del relay se convierte en error visible en vez de «Cambios al día» (`sync/pushOutcome.ts`). Compactar el outbox queda fuera a propósito: un evento aceptado por el relay cuya respuesta se perdió, si se descarta, deja la cadena del dispositivo con un hueco.

### Alto
- **A1. La cuarentena se descarta y el cursor avanza [E].** `commitRemote` ignora `commit.quarantined`, y todo lo que venga después de ese aparato cae en `sequence-gap`. Hay tres detonantes realistas:
  - reloj adelantado más de 5 min (`clock.ts:188`), y `tickStamp` conserva el `wallTime` alto aunque luego se corrija;
  - reloj del teléfono atrasado respecto de `authorizedAt`;
  - reloj del invitado atrasado respecto de `addedAt`.
  - ✅ (Y2) Lo recuperable (reloj adelantado, `sequence-gap`, clave o firmante que aún no llegan) ya no se descarta: se guarda en `retry` de la réplica (tope 500) y se reintenta en cada vuelta junto con lo nuevo, así el resto de la cadena entra cuando llega la hora. Un reloj atrasado hasta 24 h respecto de `authorizedAt`/`addedAt` se tolera (`CLOCK_BEHIND_TOLERANCE_MS`; un aparato revocado sigue revocado). El «al día» nombra lo que espera (`mensajeAlDia`).
- **A2. Fork de la cadena por aparato [E].**
  - Causa: `queueCurrentDocument` lee `nextDeviceSequence` fuera de la transacción, y no hay `navigator.locks`.
  - Detonantes: dos pestañas; o reabrir el enlace de emparejamiento después de que Safari borre IndexedDB (vuelve a la secuencia 1 con el mismo `deviceId`).
  - Resultado: `device-sequence-fork`, y ese aparato queda fuera para siempre sin aviso.
  - ✅ (Y3) `sync/chain.ts`: el encolado corre bajo un cerrojo por espacio (`navigator.locks`, cola en proceso si no hay) y la escritura compara la posición de la cadena dentro de la transacción; si se movió, se vuelve a cifrar. La posición es el máximo entre lo local y lo que el checkpoint ya vio de este aparato (`posicionEnCadena`), así re-emparejar tras perder IndexedDB sigue desde la última secuencia en vez de volver a la 1.
- **A3. Deshacer contra LWW.** Ver §4, A3.
- **A4. `adminToken` sellado al invitado [L]** (`session.ts:255`). ✅ arreglado en S4 (`git log --grep S4:`) para invitaciones nuevas; un invitado ya instalado conserva el token viejo hasta que exista rotación. El sync personal sí lo sustituye (`controller.ts:280`). `revocation.ts` y `workspaceKeys.ts` no están cableados.
- **A5. Lo de la casa que llega con otro perfil activo se descarta, pero el cursor avanza [L]** (`session.ts:447`). ✅ (Y5) `sync/household/applyHouse.ts`: si la casa no es el perfil abierto, se funde contra su documento guardado y se escribe con `adoptRemoteDocument` (valida igual, no toca el perfil abierto); si la casa no existe en el aparato, se lanza antes del commit y el cursor no avanza. Nota: `qa:hogar-sync` da 7/8 también ANTES de la fase Y (commit dd81a84^): el chequeo `renzo-knows-gonzalo-paid` busca «Gonzalo» y el resumen de la casa hoy muestra iniciales («G · S/ 122.50»); es deriva del script, no de la sync.
- **A6. El código de recuperación no recupera nada [L].**
  - El sobre y los tokens del relay sólo viven en el IndexedDB local, y nadie llama `openRecoveryEnvelope`.
  - La pantalla promete otra cosa (`PersonalSyncSettings.tsx:130`).
  - ✅ (Y6, commits Y6a–Y6d) Bóveda en el relay (`recovery_vaults`, lookupId = hash del código), `sync/recovery.ts`, depósito al activar, `restoreWithCode` + formulario «¿Perdiste la laptop? Recupera con tu código», y modo `restoring` que aplica los eventos del escritorio perdido (`sync/personal/restore.ts`). E2E en navegador `npm run qa:recuperar` 7/7 (incluye que el equipo restaurado sube la secuencia 2 tras la 1 del perdido). Límites: espacios activados antes no tienen bóveda remota; la casa aún no deposita la suya.
  - ◻ (F4) Las activaciones de ANTES de Y6 no tienen bóveda en el relay y no se les puede agregar después: la bóveda lleva la llave de firma del escritorio, que se creó no exportable. En vez de prometer, `recoveryVaultDeposited` en la config (nueva activación: si el depósito salió; restaurada: sí; vieja: ausente) → `recuperacionEnServidor` → Ajustes dice «con él no se recupera desde otro equipo» y remite al respaldo completo del teléfono, y el error de «Recupera con tu código» nombra esa causa. `qa:recuperar` 9/9 (8/9 sin el arreglo).

### Medio
- **M1. Un movimiento remoto inválido bloquea la sync [L].** `mergeRemoteMovements` valida el documento entero; si falla, el cursor no avanza y se reintenta para siempre. Ejemplo: reembolsos concurrentes que juntos superan el gasto. ✅ (Y7) Cada cambio del teléfono se prueba sobre lo ya aceptado, en orden de `updatedAt`; el que no pasa deja la versión local (o no entra) y se avisa «N cambios del teléfono no se pudieron aplicar…». El lote ya no se rechaza entero. Queda igual `mergeRemote` (documento completo del escritorio o de la casa): si `prepareDocument` lo rechaza, sigue sin avanzar; es la autoridad y es raro, pero es la misma clase de fallo.
- **M2. LWW con reloj de pared [E].** Un `updatedAt` futuro deja el registro inmortal. El HLC de `clock.ts` (`mergeStamp`) no se usa. **Arreglo:** acotar a `now + skew` en la frontera. ✅ (Y8) `mergeDocuments(local, remote, now)` acota `updatedAt`/`deletedAt` de todos los registros a `now + MAX_CLOCK_SKEW_MS` (5 min) en los DOS lados (sigue conmutativa) y guarda la marca acotada: una marca corrupta, o de un reloj que ya se corrigió, sana en una vuelta. Límite: un aparato cuyo reloj SIGUE adelantado vuelve a firmar marcas adelantadas en cada edición; eso sólo lo cierra un reloj lógico (HLC) por registro.
- **M3. Cambiar la versión del esquema = divergencia silenciosa [L].** El `continue` es mudo y el evento queda en el checkpoint. ✅ (Y9) `sync/schemaGate.ts` `revisarEsquema`: un documento de un esquema MÁS NUEVO lanza antes del commit («Otro aparato usa una versión más nueva de FlowTracker…»), así el cursor no avanza y el cambio entra al actualizar; uno mal formado del esquema vigente se sigue saltando (no traba). En la cuenta, si el servidor trae un documento más nuevo no se funde ni se sube nada (antes lo pisaba con la versión vieja).
- **M4. Edición local tragada en la ventana asíncrona de `applyRemote` [L].** ✅ (Y10) `sync/personal/remoteWindow.ts`: `vigilarVentana` anota la marca que deja CADA escritura remota (leída sincrónicamente antes y después); si en un hueco apareció otra, la ventana no está limpia y `marcaDeEncolado` no avanza «ya encolado». Además la réplica se lee antes que el documento, no después.
- **M5. Una tercera persona o un segundo teléfono no funcionan [L].** No hay eventos de membresía.
- **M6. Crecimiento sin límite [L].** El relay guarda un snapshot por edición para siempre; `pruneTombstones` nunca se llama; `acceptedEventIds` crece sin tope. ✅ parcial (Y11) `acceptedEventIds` se guarda acotado a `MAX_ACCEPTED_IDS` (1000) y los duplicados se reconocen por la cadena de cada aparato (`deviceSequence` ≤ head; en el head, mismo id — si no, bifurcación → cuarentena). **Decidido no cablear `pruneTombstones`:** con TTL de 90 días resucita registros en un aparato que no sincronizó en ese plazo; una tumba pesa ~300 B (10 000 borrados ≈ 3 MB), así que se prefiere la corrección. Pendiente fuera del cliente: el relay conserva cada snapshot para siempre (haría falta compactar por aparato tras el ack de todos).

### Bajo
- `activeDeviceAt` confía en el `wallTime` que declara el firmante (hoy es código muerto). ◻ (F1) Revisado: ya no es código muerto (`eventLog.ts` ~123 lo usa para la autorización y la tolerancia de Y2), pero la mitad que confía en el reloj del firmante —`revokedAt`— NO es alcanzable: ningún camino de producción escribe `revokedAt` de un aparato (X3 borró `revocation.ts`, que nadie llamaba). No hay revocación que burlar. Cuando exista, el corte debe compararse con el `receivedAt` del relay (`RelayEvent`, `transport.ts`), no con el `wallTime` firmado.
- `rawWorkspaceKey` se guarda en claro en el config del anfitrión. ✅ (Y12a) sellada con una llave no exportable (`keyAtRest.ts`); las configs viejas se migran al leerse.
- Los códigos `casa1.`/`casa2.` no llevan huella verificable.
- Cada «Poner al día» re-empuja un snapshot sin cambios. ✅ (Y12b) en la casa era un ping-pong entre los dos teléfonos: aplicar lo idéntico ya no escribe, y lo que llega no se reenvía como propio.
- Emparejar reemplaza el perfil activo del teléfono sin avisar. ✅ (Y12c) si el activo tiene movimientos, el libro llega a un perfil nuevo; y el teléfono ya no sincroniza desde otro perfil (fundía y subía el equivocado).
- `paidWith.ref` privado cruza al libro compartido. ✅ (Y12c) `toPeople` lo quita al salir. El helper de pruebas `expense()` descartaba `paidWith`, así que la prueba «ninguna referencia local cruza» nunca lo miró; corregido.

**Bien:** AES-GCM con IV aleatorio de 96 bits por mensaje; el AAD liga protocolo, workspace, evento, aparato, secuencia y versión de clave; la firma ECDSA se verifica antes de descifrar; HKDF con `info` ligado; PBKDF2 con 600k iteraciones; `merge.ts` cubre todos los `SYNC_ARRAYS` y funde las preferencias campo a campo.

---

## 4. Estado y persistencia (`src/state/store.ts`, `src/data/dexie.ts`, `sw.js`, Electron)

### Alto
- **A1. El espejo de Dexie resucita la sesión y la invitación [E].** ✅ arreglado en S3 (`git log --grep S3:`).
  - Causa: `OWNED = /^(flow-catcher|flowtracker)\./` incluye `flowtracker.v3.account*`, y `clearSession` no deja lápida en Dexie.
  - Efecto: tras cerrar sesión y recargar, la sesión vuelve y el token sigue guardado en IndexedDB aunque se haya elegido «no recordar». La invitación usada se vuelve a canjear en cada arranque.
- **A2. La sync de cuenta vacía la pila de deshacer [E].** ✅ (E1/E10) Con registro remoto nunca se toma el atajo «idéntico», y `adoptRemoteDocument` hace `undoStack = []` (perfil no activo) o empuja una entrada vacía (perfil activo).
- **A3. Deshacer es restaurar una foto [E].** ✅ (E2): deshacer y restaurar escriben el cambio inverso con marcas nuevas. Un alta deshecha vuelve desde el remoto (no hay lápida); una edición o un borrado deshechos pierden por LWW. Lo mismo pasa con `replaceActive` y `restoreEverything`. **Arreglo:** operaciones inversas con `updatedAt = now()`.
- **A4. ⌘Z sobre un acto de la casa deshace sólo un libro [E].** ✅ (D9) `addHouseholdAdvance`, `addContribution`, `addHouseholdSettlement` y `declareOpeningInstallmentsForHousehold` no pasan `undoCompanion`. Rompe la identidad de ADR-0009.
- **A5. Entrar con otra cuenta sube el libro local a esa cuenta [L].** ✅ arreglado en E3 (`git log --grep E3:`): cerrar sesión borra lo local (decisión de Gonzalo). Es el mismo fallo que §2 M4.

### Medio-alto
- **A6. Varias pestañas pierden escrituras [E].** ✅ (E4)
  - Las piernas de la casa escritas por `saveProfile` no se transmiten, así que otra pestaña con la casa abierta las borra al guardar.
  - `saveRegistry` pisa el registro y deja huérfano un perfil recién creado.
  - `onRemoteChange` compara por marca de tiempo y no recarga el registro.
- **A7. Un JSON ilegible deja huérfanos los demás perfiles [E].** ✅ (E5) `bootstrap` siembra un perfil nuevo y reescribe el registro (3 perfiles → 1). Además `hydrateFromDexie` copia el valor corrupto sobre la copia buena. Y una excepción en `new FlowStore` ocurre fuera del `ErrorBoundary`: página en blanco, sin el botón de respaldo.

### Medio
- La sync de cuenta no escucha `online`, `visibilitychange` ni `pagehide`. ✅ (E8, también la sesión vencida por código) Un cambio que llega durante una corrida en vuelo no se sube hasta la próxima edición (`account/controller.ts:198-207`).
- El «Deshacer» del toast deshace lo que esté arriba de la pila, no la acción que nombra ✅ (E6/E7) (`App.tsx:606-621`).
- `restoreEverything` deja `canUndo: true` con la pila vacía [E]. ✅ (E6/E7)
- Service worker (`public/sw.js`): ✅ (E9)
  - `skipWaiting` + `clients.claim` + borrar la caché vieja rompe los chunks lazy de la página abierta, y no hay handler de `vite:preloadError`;
  - cualquier navegación exitosa se cachea como `index.html`;
  - network-first no tiene timeout.
- `adoptRemoteDocument` escribe perfiles no activos sin `prepareDocument`. ✅ (E1/E10)

### Bajo
- `adoptRegistry` cambia el documento activo sin vaciar el deshacer. ✅ (E1/E10)
- El comentario de Dexie promete «más de 5 MB», pero sólo espeja lo que localStorage ya aceptó. ✅ (F1) El comentario dice ahora lo que hace: sobrevive a un borrado de localStorage y repone al arrancar, pero NO levanta el tope — una escritura que choca con la cuota falla antes de llegar a Dexie, y el store lo avisa.
- `reloadIfNewBuild` sólo protege los `role="dialog"`. ✅ (E11)
- La guarda de rutas de la casa usa push en vez de replace, y atrapa el botón Atrás. ✅ (E11)
- `reminders.ts`: ✅ (E11)
  - abre la base de datos en cada llamada;
  - `serviceWorker.ready` queda colgado si no hay SW;
  - la página y el SW compiten por `shown`, lo que puede duplicar notificaciones.
- Electron: ✅ (E11)
  - `setPermissionRequestHandler(() => false)` apaga los avisos en escritorio;
  - `FLOWTRACKER_DEV_SERVER_URL` se respeta sin `app.isPackaged`;
  - la CSP permite `127.0.0.1:*` en producción.

**Bien:** Electron tiene `contextIsolation`, `sandbox`, un IPC estrecho que valida el emisor y `openExternal` sólo con https.

---

## 5. Datos y cálculo (`src/data/`, `src/state/views.ts`)

### Crítico
- **C1. `parseMoneyToMinor` [E].** ✅ arreglado en D1 (`git log --grep D1:`), también el filtro de Movimientos. Es la entrada de todos los montos (`TransactionDialog.tsx:503` y los demás formularios).

  | Se escribe | Se guarda |
  |---|---|
  | `"12,000"` | 1200 (S/ 12.00) |
  | `"1,234"` | 123 (S/ 1.23) |
  | `"1e3"` | 1300 |
  | `"5-3"` | 5300 |

  **Arreglo:** un separador seguido de exactamente 3 dígitos (o separadores repetidos) son miles; rechazar, en vez de truncar, cuando hay más decimales que el exponente o hay basura.

  El filtro de monto de Movimientos (`Movements.tsx:37`) tiene su propio parser, con otra semántica.

### Alto
- **A1. `dueDay` recortado se arrastra [E]** ✅ (D4/D5) (`recurrenceSchedule.ts:21-33`). Una regla del día 31 que empieza en abril queda en 30-may, 30-jun…; una del día 30 creada en febrero queda en 28 para siempre. Contamina `upcomingDues`, `confirmedRecurrenceDates`, `skippedDates` y el pronóstico. **Arreglo:** `dayInMonthOf(addMonths(primerDíaDelAncla, i), dueDay)`.
- **A2. «Disponible» incluye ingresos futuros [E]** ✅ (D6/D17) (`selectors.ts:202` `availableReal` ignora `today`). Ejemplo: saldo 128.98 con un sueldo fechado el 30 → disponible 3,228.98 (2503 %). `validateMovement` deja aportar a una meta con plata que todavía no llegó.
- **A3. `knownCashForecast` proyecta reglas mensuales sin `dueDay` [E]** ✅ (D7/D10) (`selectors.ts:3807`). Una bolsa de S/ 300 genera 900 entre «atrasado hoy» y el próximo mes, mientras `upcomingDues` las ignora. Afecta «Hasta tu próximo sueldo».
- **A4. `convertDocumentTo` no convierte todos los campos de dinero [E].** ✅ (D8)
  - Con `openingInstallments` en USD, la deuda queda en 0 y el patrimonio sube S/ 1,110.
  - Con `splits`, un gasto de USD 100 → S/ 370, pero las categorías suman 100.
  - Tampoco convierte `recurringRules.amountMinor`, `grossAmountMinor` ni `withholdingMinor`.
  - **Arreglo:** un registro central de campos monetarios, con un test que recorra el esquema.

### Medio
- `lastStatementClose` resta un mes a una fecha ya recortada. ✅ (D4/D5) Con cierre el 31: `("2026-04-10",31)` → 03-30 [E].
- El estado de cuenta vencido e impago se proyecta al mes siguiente ✅ (D11/D12) en vez de «atrasado hoy» [E].
- La confirmación por monto exacto rompe las reglas `amountVaries` ✅ (D11/D12): un recibo de S/ 118 contra una regla de 120 nunca se confirma, y se cuenta dos veces [L].
- `pendingOfRule` (`readings.ts:112`) ignora `skippedDates` ✅ (D7/D10): una fecha omitida sigue sumando [E].
- `averageMonthlyExpense` incluye `advanceFor` ✅ (D13/D14) y divide también entre el mes en curso y los meses sin gasto (2,775 en vez de 3,000) [E].
- `loanBalance` cobra un mes de interés el primer día ✅ (D13/D14), y resta otra vez los pagos anteriores a `openingAsOf` [E/L].
- Rendimiento con 5,000 movimientos [E]: ✅ (U7a 91b7cb7, U7b f2696d1) la validación deja de ser cuadrática (ids en un Set, agregados perezosos), `monthlyCashLowPoints` recalcula sólo los días con cambios y `formatMoney` reutiliza el formateador (`formatoDe`).
  - `validateDocumentIntegrity` tarda 517 ms por ser O(n²), y corre en cada `mergeRemote` y cada deshacer;
  - `monthlyCashLowPoints` tarda 210 ms;
  - `formatMoney` crea un `Intl.NumberFormat` en cada llamada (23 µs frente a 0.5 µs).

### Bajo
- `validateMovement` acepta transferencias desde una tarjeta o un préstamo ✅ (D15/D16), y `amountToMinor ≠ amountMinor` en la misma moneda. Entran por importación o sync.
- `installments.startMonth`, `count`, `closingDay` y `dueDay` no tienen validación de rango. ✅ (D15/D16) Un `startMonth` inválido produce `"NaN-NaN-NaN"`.
- `migrate.ts:59` rellena `openingAsOf` con una fecha UTC ✅ (D15/D16): después de las 19:00 en Lima queda mañana.
- `asOf` es inconsistente: ✅ (D6/D17) `netWorthByCurrency`, `balancesByCurrency` y `cardDebt` incluyen el futuro, `loanBalance` no.

**Bien:** `splitMinor` y `householdShares` suman exacto (~1,300 casos); `financialMonthRange` con día 31 funciona; `localNoon` evita el corrimiento UTC-5.

---

## 6. UI (`src/components/`, `src/routes/`, `App.tsx`)

### Alto
- **Editar un movimiento de una cuenta archivada o una tarjeta retirada lo cambia de cuenta [L]** (`TransactionDialog.tsx:153-154` cae a `accounts[0]` o `cards[0]`). ✅ (U1) Dos mitades: el diálogo no tenía la opción (`accountOptions`/`cardOptions` ahora incluyen la del movimiento editado, marcada «(archivada)»/«(retirada)») y el store tampoco dejaba guardarla (`validateMovement` con `preservedIds`: lo que el movimiento ya usaba sigue valiendo; cambiar a otro archivado, no).
- **Movimientos de una categoría archivada se muestran con otra [L]** (`TransactionList.tsx:103` usa `categories.at(-1)!`). ✅ (U2) `categoriaDeLaFila` (display.ts): si la categoría no está entre las vigentes, la fila usa su propio nombre (`DisplayTx.categoryName`, resuelto con todas) y aspecto neutro; nunca la última de la lista.
- **El diálogo de edición se abre detrás de la hoja lateral [L].** Tienen el mismo `z-index` y la hoja está portada después. Escape cierra la capa de abajo. No se verificó en navegador. ✅ (U3) `--kit-layer-sheet: 85` (debajo del diálogo, el selector y la paleta) y la hoja ignora Escape/Tab que vienen de otra capa `[role=dialog]`. Reproducido y verificado en navegador: `npm run qa:capas` (rojo antes: el clic caía en la hoja y Escape no cerraba el diálogo); `qa:behavior` 91/91.
- **Rendimiento [E].** `AccountsView` recalcula `accountActivityViews` (~80 ms con 4k movimientos) y otros selectores en cada tecla del formulario «Nueva cuenta». ✅ (U7) Medido con 4 000 movimientos: `validateDocumentIntegrity` 250–320 → ~11 ms (aggregateDoc perezoso); 10 000 `formatMoney` 180–236 → ~12 ms (NumberFormat en caché); `monthlyCashLowPoints` 54 → 27 ms, salida idéntica byte a byte (recalcula sólo días con movimiento o ancla); `useMemo` por documento en Cuentas, Compromisos y las lecturas de Cuentas. `qa:behavior` 91/91.

### Medio
- **(hallado en Y6)** En el teléfono, el aviso «Movimiento guardado en este teléfono.» (`.toast`) intercepta los toques sobre la fila que tapa durante varios segundos: justo después de guardar no se puede tocar «Editar». Es lo que hoy rompe `scripts/personal-sync-e2e.mjs` (línea ~120), además de su falta de 503 para cuentas, ya arreglada. ✅ (U8.1) `.toast` deja pasar los toques salvo sus botones. `scripts/personal-sync-e2e.mjs` (ahora `npm run qa:sync-personal`) pasa entero: además se le corrigieron dos derivas (nombre de cuenta de la semilla; la transferencia entre cuentas propias no se lista en Movimientos por diseño, así que se comprueba en el libro). `qa:behavior` 91/91.
- `#lab/data` → «Cargar demo» es accesible en producción (se llega desde ⌘K). Reemplaza el perfil activo y, si es la casa, lo sincroniza a la pareja. ✅ (U5) El daño —pisar la casa y mandarla a la pareja— se cierra en el store: `loadDemoData` se niega en un perfil compartido. La ruta y la entrada de ⌘K al Kit se quedan a propósito: ocho QA cargan la demo por `#lab/data` contra el build de producción, y `qa:a11y` exige que el Kit sea descubrible desde ⌘K (`visual-kit-command-discoverable`). `qa:house` 15/15.
- `contributor` en `TransactionDialog` no se reinicia al cambiar de perfil. ✅ (U4) `aportanteValido` (display.ts): al abrir el diálogo vuelve a alguien de ESTA casa, y al enviar se rechaza uno que no lo sea. `qa:hogar` 28/28.
- Hay un solo `ErrorBoundary` para toda la app. ✅ (U6) Un `ErrorBoundary alcance="ruta"` alrededor del cuerpo de cada ruta, reiniciado con `key={route/subTab}`: el fallo se queda en esa pantalla (con «Descargar respaldo» y «Volver a intentar») y el menú sigue vivo. El global de `main.tsx` queda como último recurso. `npm run qa:ruta-caida` (rojo antes: pantalla global sin menú); `qa:behavior` 91/91.

### Bajo
- El voucher se asocia a `movements[0]`. ◻ (U8.2) Revisado y NO reproducible: `addMovement` antepone y la fusión remota conserva primero el orden local, así que el recién creado sigue siendo `movements[0]`. Se fija el invariante con `last-created.test.ts` en vez de cambiar código que no falla.
- `revokeObjectURL` se llama justo después de `click()`, incluido el respaldo de emergencia. ✅ (U8.3) `lib/download.ts` `descargarArchivo` revoca 30 s después; lo usan el respaldo, el de emergencia, «todos los perfiles» y el CSV.
- La paleta lista rutas que el perfil no tiene. ✅ (U8.4) `rutasDelPerfil` (navigation.ts) aplica las mismas reglas que la guardia de rutas de App; la paleta sólo ofrece ésas (antes, elegir una vedada redirigía sin decir nada).
- `RuleForm` fija «S/» y `"PEN"`. ✅ (U8.5) `monedaParaRegla` (la de la cuenta elegida) para leer el monto y mostrar el símbolo; `simboloDeMoneda` reemplaza las ~30 copias de `=== "USD" ? "$" : "S/"`, que con cualquier otra moneda mostraban «S/».
- `HouseSplit` escribe `startDayOfMonth` sin recalcular `monthKey`. ✅ (U8.6) App recalcula el mes visible en un efecto sobre `startDayOfMonth` (`mesTrasCambioDeDia`), venga el cambio de Ajustes, de las dos pantallas de la casa o del otro teléfono. `qa:hogar` 28/28, `qa:behavior` 91/91.
- `guidancePercent` re-parsea texto ya formateado. ✅ (U8.7) Hoy no fallaba (el texto es un entero de plantilla), pero dependía del formato: `GuidanceItem.percent` lleva el número desde `guidance()` y la barra lo usa.
- Las filas de reparto usan `key={index}`. ✅ (U8.8) `filaDeReparto` da a cada fila un id estable (`key={row.key}`); el id no llega a los datos (`buildMovementInput` copia campo a campo).
- Un clic en el fondo cierra el diálogo sin confirmar. ✅ (U8.9) Con algo escrito (`hayAlgoEscrito`), el fondo pregunta «¿Descartar lo escrito?» (Conservar / Descartar); sin nada escrito, cierra como antes. `npm run qa:descartar`; `qa:behavior` 91/91.
- El simulador acepta montos negativos. ✅ (U8.10) `montoSimulado` (money.ts): un monto ≤ 0 o ilegible no simula nada; lo usa «Simular un gasto». (`whatIfOutlook` ya los rechazaba.)
- Código muerto: `PaydayOutlook.tsx` (CLAUDE.md todavía lo describe) y `FlowSculpture`. ✅ (U9) Borrados `PaydayOutlook.tsx`, `FlowSculpture` (y su CSS y la animación `draw-flow`), `sync/fileSync.ts`, `sync/crypto.ts` y `sync/adapter.ts` (≈435 líneas); nada los importaba.

---

## 7. Fallas estructurales (la raíz de casi todo lo de arriba)

1. **`store.ts` (2,254 líneas) es un god-module.**
   - Qué mezcla: persistencia, deshacer, broadcast entre pestañas, la lógica de los dos libros de la casa (cuatro escritores con rollback copiado y pegado), la adopción de sync y el registro.
   - Consecuencia: cada camino decide por su cuenta si valida, si hace backfill, si transmite y si apila deshacer, y casi todos los bugs de §4 son inconsistencias entre esos caminos.
   - **Dirección:** un único `writeBook(profileId, doc, {broadcast, undo, validate})` transaccional que cubra los dos libros.
   - ✅ (X1, parcial a propósito) Los cinco escritores de dos libros —aporte, gasto de la casa, cuotas de apertura de la casa, devolución y borrar un movimiento enlazado— copiaban el mismo bloque «ajeno primero, activo al final, devolver el ajeno si el activo falla, ajeno como acompañante del deshacer». Ahora es un solo `commitAct(activeNext, {next, base}, at)` junto a `commit` (−45 líneas). Una rama muerta desapareció: con el pagador abierto la pierna privada siempre existe. Lo que se sospechaba —que la devolución con la marca vieja dejaba a otra pestaña con el medio acto— NO se reproduce: la devolución ocurre en el mismo turno síncrono, antes de que llegue ningún aviso, y la otra pestaña relee el disco ya devuelto; queda fijado con `two-books-act.test.ts` (mata el mutante que quita la devolución). Siguen aparte, porque su semántica es otra: `undo` (escribe el inverso con marcas nuevas), `restoreEverything` (N libros + registro, con reversión a lo leído antes) y la adopción de sync (sin deshacer, con esquema). El módulo sigue grande (2 410 líneas); partirlo en archivos no cambia ningún comportamiento y queda como trabajo de orden, no de corrección.
2. **Deshacer por fotos es incompatible con la sync LWW por registro.** Tiene que ser por operaciones inversas con marcas nuevas.
3. **Hay tres pilas de sync, con modelos de confianza y de consistencia distintos:**
   - relay personal E2E;
   - relay de la casa E2E;
   - cuenta legible, con escritura ciega.

   `src/collaboration/` (~1.4k líneas de diseño v4: `diff`, `emit`, `projection`, `revocation`, `workspaceKeys`…) sólo lo usan los tests; también están muertos `sync/fileSync.ts`, `sync/crypto.ts`, `sync/adapter.ts` y `pruneTombstones`. En producción el motor transporta snapshots completos, así que se hereda la rigidez del log de eventos (cadena por aparato, cuarentena, cursor) sin su beneficio (deltas, revocación). Esa rigidez es la que vuelve permanentes y silenciosos los fallos de §3.
   - **Hay que elegir:** o snapshot-sync de verdad (último snapshot por aparato, sin cadena estricta, compactado), o cablear el v4 con deltas y una cuarentena persistente.
   - ✅ (X3, con el «Si» de Gonzalo) Borrados de `src/collaboration/` los once módulos que producción no alcanza —calculado con el grafo de imports desde `src/main.tsx`—: boot, diff, emit, identityStore, keyResolver, projection, publish, replicaStore, revocation, workspaceKeys, workspaceProjection, con sus nueve archivos de prueba (−3 621 líneas; npm test 1324 → 1201). Quedan los que usan sync/personal y sync/household: capabilities, clock, cloudflareTransport, crypto, encoding, eventLog, identity, model, policy, syncEngine, transport. La elección snapshot-sync vs. deltas queda abierta; hoy es snapshot-sync endurecido (Y1–Y12).
4. **Integridad referencial sólo al validar, nunca al borrar.** Los `removeX`/`archiveX` no consultan reglas, metas ni reglas de categoría, y la UI no tiene cómo anticiparlo. Además hay 9 definiciones distintas de `live`.
5. **Varias varas para la misma pregunta.**
   - «¿Ya ocurrió esta fecha?» se responde en 4 implementaciones: `confirmedRecurrenceDates`, `movementsMeetingRule`, `pendingOfRule` y el ±20 % de la casa. ✅ (X2a) `pendingOfRule` (lectura por categoría) usa ahora `confirmedRecurrenceDates`: la luz variable pagada por S/ 90 salía «pagada» en Inicio y «pendiente S/ 100» en la lectura. `movementsMeetingRule` y el ±20 % del plan (`selectors.ts` ~1435) quedan a propósito: responden OTRA pregunta —qué gastos se atribuye cada partida del presupuesto—, no si la fecha ocurrió.
   - «¿Qué es gasto?» tiene 3 definiciones: con o sin `advanceFor`, y las sumas en float de `DisplayTx`. ✅ (X2b) Una sola: `isOwnSpend` (sin lo adelantado para la casa) y los repartos por su parte. La composición de Movimientos › Gastos sumaba filas de pantalla en float —contaba el adelanto como gasto propio y cargaba el gasto dividido entero a una categoría—; ahora es `composicionDelGasto` sobre `categoryReading`, en céntimos. `spendingByMedium` también excluye los adelantos: las dos donas del ciclo dan el mismo total. La siembra de `qa:behavior` clonaba un gasto con los splits de otro (dato inválido); corregida.
   - `asOf` y la moneda (`"PEN"` fijo) se deciden en cada selector.
6. **`convertDocumentTo` depende de conocer a mano cada campo monetario.** Cada campo nuevo se escapa de la conversión sin que falle nada.
7. **`selectors.ts` (4,034 líneas) sin índices.**
   - Búsquedas lineales por id y recorridos día por día que llaman a saldos completos.
   - Los caches por `WeakMap` sólo sirven mientras el documento sea el mismo objeto.
   - La UI recalcula en cada render (`Domains.tsx` tiene 106 `useState`; `App.tsx` calcula datos de todas las rutas).
8. **Fallos silenciosos por diseño en la sync.** `pushRejected`, las cuarentenas y los esquemas distintos terminan en `continue` y la pantalla dice «Cambios al día». Falta una superficie de estado de sync que diga la verdad.
9. **Las pruebas no cubren concurrencia ni D1.** `MemoryRelayStore` es atómico y D1 no; hay 1110 pruebas unitarias, pero ninguna con dos pestañas, dos aparatos con relojes desfasados o libros grandes.
   - ✅ (X4) `worker/relay/__tests__/d1-concurrency.test.js` corre `D1RelayStore` contra SQLite real (`node:sqlite`, las migraciones de verdad) con un binding que cede el turno antes de cada sentencia, así que dos subidas a la vez se intercalan entre lectura y escritura. Nunca entraron las dos —la UNIQUE y el `WHERE revision = ?` aguantan—, pero salieron dos hallazgos: (a) `pushEvents` leía la cabeza DESPUÉS de la fila de secuencia; con la otra subida en medio, la bifurcación se clasificaba `sequence-gap` (que el cliente reintenta en vano, con el mensaje equivocado) en vez de `device-sequence-fork`; ahora la cabeza se lee primero. (b) `putDocument` releía la revisión en una segunda sentencia y podía devolver la de OTRA subida que entró en medio; el cliente tomaba esa como base y su siguiente escritura pisaba la ajena sin conflicto. Ahora cada sentencia la devuelve con `RETURNING revision`. Cinco pruebas, dos rojas antes del arreglo. Siguen sin cubrir dos pestañas en el navegador y libros grandes (estos últimos, acotados por el tope de 900 KiB del lote de Y1).

---

## 8. Plan sugerido

> Estado al 2026-09-27: todo lo de abajo está cerrado o documentado. Lo que se decidió no construir todavía (tres integrantes, recuperar la casa, compactar el relay, rotar el token del invitado, huella de los códigos, partir `store.ts`) vive en `docs/ideas-proximas-features.md`.

1. **Seguridad (días):**
   - origen fijo en los enlaces de correo;
   - rechazar colisiones de `profileId` y confirmar la invitación;
   - quitar `adminToken` al invitado;
   - contadores atómicos y rate limiting;
   - validar el correo y el registro en el servidor;
   - excluir `flowtracker.v3.account*` del espejo de Dexie.
2. **Integridad de datos (días):**
   - parser de montos;
   - `editMovement` que parta de `{...existing, ...input}`;
   - borrado y archivado con integridad referencial, y el `live` de `RuleForm`;
   - `dueDay` y `lastStatementClose`;
   - `availableReal` con `today`;
   - `convertDocumentTo` completo;
   - `undoCompanion` en los cuatro actos de la casa.
3. **Sync que no muere (semanas):**
   - compactar el outbox y poner tope de bytes;
   - cuarentena persistente y tolerancia de reloj;
   - Web Locks al encolar;
   - CAS por `revision` y un POST por documento;
   - mostrar los rechazos en la UI.
4. **Estructura (continuo):**
   - partir `store.ts` (`writeBook` + deshacer por operaciones);
   - una sola vara de recurrencias y de «gasto»;
   - borrar o cablear `collaboration/`;
   - tests de concurrencia contra D1 local (`wrangler d1 --local`).
