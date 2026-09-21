# ADR-0006 — Relay E2E de bajo volumen con Cloudflare Worker + D1

- Estado: **aceptado (2026-07-19); ampliado por ADR-0010 el 2026-09-20**.
- **El título dice «E2E» y desde ADR-0010 ya no describe todo el relay.** El mismo Worker
  y la misma D1 sirven ahora dos caminos con modelos de confianza distintos: los envelopes
  cifrados de aquí, y los documentos legibles de una cuenta con correo. No se mezclan: viven
  en tablas separadas (`account_*`) y se resuelven antes que las rutas de workspace.
- Alcance: dos personas, varios dispositivos y hasta 30 sesiones de sincronización diarias.
- Depende de: ADR-0005.
- Sustituye en plataforma: FileSync como destino principal y la recomendación provisional de
  Durable Objects. FileSync permanece como recovery/import y WebRTC como pairing opcional.

## Decisión

Usar el Worker que ya sirve la aplicación para exponer `/api/sync/v1/**` y enlazar una base D1.
El relay implementa store-and-forward de envelopes cifrados mediante HTTP corto:

- `push` por lotes;
- `pull` incremental por cursor del relay;
- `ack` por dispositivo;
- rotación de capabilities;
- eliminación explícita del workspace remoto.

No usar WebSockets, Durable Objects, Realtime, polling constante ni un backend de autenticación.
La escala aprobada no justifica su coste conceptual u operativo.

## Trust model

El cliente genera y conserva:

- claves privadas de firma y acuerdo por dispositivo;
- clave de contenido por workspace;
- tokens aleatorios `read`, `write` y `admin`.

D1 guarda solo hashes SHA-256 de capabilities y envelopes opacos. Cloudflare puede observar IP,
horarios, tamaño, workspace/device IDs opacos, secuencias, epochs y cursores. No recibe payload,
código de recuperación ni claves privadas/de contenido.

El relay es considerado curioso o defectuoso:

- no se confía en él para autoría ni contenido;
- cada evento está firmado y encadenado por dispositivo;
- replay se neutraliza por `eventId` y secuencia;
- rollback/gaps se detectan mediante heads, cursores y checkpoints locales;
- clientes descartan firmas, roles, epochs o cadenas inválidas.

## Capabilities

- 256 bits aleatorios, codificados base64url.
- El servidor persiste únicamente su hash.
- `read` permite pull/ack; `write` permite push; `admin` permite rotar o borrar.
- La invitación se cifra para la clave ECDH del dispositivo receptor y entrega mínimo privilegio:
  viewer recibe `read`, editor recibe `read/write` y cada co-owner del workspace común recibe las tres.
- Crear un workspace requiere `SYNC_PROVISIONING_SECRET`, separado de las capabilities.
- Rotar capabilities invalida inmediatamente los tokens anteriores; la clave de contenido se rota
  de forma coordinada cuando existe revocación de miembro/dispositivo.
- El relay rechaza pushes nuevos con una versión anterior, mientras cada réplica conserva las
  claves históricas necesarias para descifrar eventos aceptados antes de la rotación; una versión
  futura se cuarentena hasta actualizar el directorio y el keyring.
- El recovery envelope usa un código imprimible aleatorio de 256 bits; no acepta contraseñas
  elegidas por el usuario como sustituto silencioso.

## Privacidad de metadatos

El tipo de evento financiero vive dentro del ciphertext. El header público se limita a:

- IDs opacos de workspace, evento y dispositivo;
- HLC, secuencia y evento anterior;
- `keyVersion`, ciphertext, hash y firma.

Notas, tipos, personas, importes, cuentas, categorías y splits no se almacenan en columnas públicas.

## Persistencia e idempotencia

- `events.relay_sequence` es el cursor monotónico de D1.
- Unicidad por `(workspace_id,event_id)` y `(workspace_id,device_id,device_sequence)`.
- Repetir el mismo evento es éxito idempotente.
- Reutilizar una secuencia con otro evento es fork y produce rechazo.
- Cada dispositivo conserva un head; un salto o `previousEventId` incorrecto se rechaza.
- Los acks sirven para recuperación y futura compactación, no autorizan poda automática.
- Cada proceso agrupa ejecuciones concurrentes por workspace; la persistencia local confirma el
  cursor con compare-and-swap para que dos pestañas no puedan sobrescribir progreso.
- La cadena se valida por secuencia firmada del dispositivo, no por su reloj de pared; el HLC se
  reserva para ordenar proyecciones después de validar.

## Límites

- Máximo 100 eventos por push.
- Máximo 256 KiB de ciphertext por evento y 1 MiB por request.
- Pull máximo de 500 eventos.
- JSON únicamente, `Cache-Control: no-store`, errores sin contenido financiero.
- CORS por allowlist configurada; ninguna respuesta incluye secretos.

## Coste esperado

Con 30 sesiones/día y aun suponiendo diez requests por sesión, el uso sería ~300 requests/día,
0,3 % del límite Free de Workers. La escritura real también queda varios órdenes por debajo de
100 000 filas/día de D1. No se justifica pagar ni reservar capacidad en esta etapa.

## Consecuencias

- Se necesita un binding `SYNC_DB` y el secreto `SYNC_PROVISIONING_SECRET` al desplegar.
- La disponibilidad depende de Cloudflare, pero el libro local no: los clientes continúan offline.
- Exportar todos los envelopes permite migrar a otro relay sin reinterpretar datos financieros.
- D1 no decide conflictos; únicamente preserva orden de recepción y cadenas por dispositivo.
- En la primera versión personal, reemplazar un teléfono usa un reset total autorizado por admin:
  se elimina el workspace remoto y luego se crea otro con nuevas capabilities y clave. Si el
  borrado remoto no se confirma, el escritorio conserva las claves locales y no finge una
  revocación.
- El relay es transporte, no backup suficiente: perder todos los dispositivos con la clave vuelve
  irrecuperables los envelopes aunque D1 siga disponible.
