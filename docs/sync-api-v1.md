# FlowTracker Sync Relay API v1

Base path: `/api/sync/v1`. Todas las respuestas incluyen `Cache-Control: no-store` y
`X-FlowTracker-Sync-Protocol: 1`.

## Autorización

| Operación | Credencial |
| --- | --- |
| Provisionar workspace | `X-FlowTracker-Provisioning: <deployment-secret>` |
| Pull / ack | `Authorization: Bearer <read-token>` |
| Push | `Authorization: Bearer <write-token>` |
| Rotar / borrar | `Authorization: Bearer <admin-token>` |

Los tokens son 32 bytes aleatorios base64url. La provisión envía hashes, nunca los tokens.

## Provisionar

`POST /workspaces`

```json
{
  "workspaceId": "opaque-base64url-id",
  "readTokenHash": "sha256-base64url",
  "writeTokenHash": "sha256-base64url",
  "adminTokenHash": "sha256-base64url",
  "currentKeyVersion": 1
}
```

Respuestas: `201`, `409` si existe, `401` si el secreto no coincide.

## Push

`POST /workspaces/:workspaceId/events`

```json
{
  "events": [{
    "eventId": "opaque-id",
    "deviceId": "opaque-id",
    "stamp": { "wallTime": 1784480000000, "counter": 0, "deviceId": "opaque-id" },
    "deviceSequence": 1,
    "previousDeviceEventId": null,
    "keyVersion": 1,
    "ciphertext": "base64url",
    "contentHash": "sha256-base64url",
    "signature": "base64url"
  }]
}
```

Respuesta `200`:

```json
{
  "accepted": ["event-id"],
  "duplicates": [],
  "rejected": []
}
```

Un fork o gap devuelve el evento en `rejected` con un código estable y status `409`. Reintentar un
evento idéntico no crea otra fila.

## Pull

`GET /workspaces/:workspaceId/events?after=0&limit=100`

```json
{
  "events": [{ "relaySequence": 1, "eventId": "...", "ciphertext": "..." }],
  "nextCursor": 1,
  "hasMore": false
}
```

El cursor es opaco para el dominio y solo ordena recepción en ese relay.

## Ack

`POST /workspaces/:workspaceId/acks`

```json
{ "deviceId": "opaque-id", "cursor": 42 }
```

El cursor nunca retrocede. Respuesta `204`.

## Rotar capabilities

`POST /workspaces/:workspaceId/capabilities/rotate`

```json
{
  "expectedEpoch": 1,
  "currentKeyVersion": 2,
  "readTokenHash": "...",
  "writeTokenHash": "...",
  "adminTokenHash": "..."
}
```

Respuesta `200`: `{ "capabilityEpoch": 2, "currentKeyVersion": 2 }`. Un epoch obsoleto o una
versión de clave que retrocede devuelve `409`.

## Borrar remoto

`DELETE /workspaces/:workspaceId`

Requiere admin y elimina events, acks, heads y capabilities. Respuesta `204`. El cliente de
escritorio solo borra después su configuración local de sync; si el request falla, la conserva
para poder reintentar. El documento financiero local no se elimina.

## Códigos de rechazo de eventos

- `invalid-event`
- `event-id-collision`
- `device-sequence-fork`
- `sequence-gap`
- `broken-device-chain`
- `stale-key`
- `payload-too-large`

## Despliegue directo reproducible (requiere autorización y cuenta Cloudflare)

1. Ejecutar `npm run build`.
2. Copiar `worker/wrangler.example.jsonc` a `wrangler.jsonc` (archivo local no versionado) y
   sustituir `REPLACE_WITH_D1_DATABASE_ID` después de crear la base.
3. Crear D1: `npx --yes wrangler@4.113.0 d1 create flowtracker-sync`.
4. Aplicar las migraciones versionadas: `npm run cloudflare:migrate:remote`.
5. Crear el secreto de provisión:
   `npx --yes wrangler@4.113.0 secret put SYNC_PROVISIONING_SECRET`.
6. Previsualizar con `npm run cloudflare:dev` y desplegar con
   `npx --yes wrangler@4.113.0 deploy`.

La PWA, `/api/sync/v1/**` y D1 se publican como un solo Worker/origen HTTPS. El mismo origen se
permite automáticamente. La plantilla autoriza además únicamente `flowtracker://app`, el origen
medido del renderer Electron; cualquier otro origen explícito se rechaza. La guía operativa
completa vive en
[`personal-sync-operations.md`](personal-sync-operations.md).

El secreto de provisión debe ser aleatorio (mínimo 256 bits). Para esta instalación de dos
personas conviene habilitarlo solo durante el alta inicial y retirarlo después con
`npx --yes wrangler@4.113.0 secret delete SYNC_PROVISIONING_SECRET`; puede recrearse temporalmente si se
provisiona otro workspace.

No se escribe ninguna capability en `wrangler.jsonc`. Los clientes generan `read`, `write` y
`admin`, y la provisión entrega únicamente sus hashes. El secreto de provisión no se incorpora al
bundle web ni se usa como capability de un workspace.

### Verificación operativa mínima

- `/api/sync/v1/health` responde `200`, `Cache-Control: no-store` y protocolo `1`.
- El esquema puede reaplicarse sin destruir datos (`CREATE ... IF NOT EXISTS`).
- Un token incorrecto produce `401`; un origen externo no permitido produce `403`.
- Push repetido resulta en `duplicates`, no en otra fila.
- El build estático sigue resolviendo rutas SPA fuera de `/api/sync/v1/**`.
- Antes de uso real se ejecuta un round-trip con dos dispositivos y se restaura el respaldo
  financiero exportado en un perfil limpio. El relay por sí solo no reemplaza ese respaldo.
- `npm run qa:electron-sync` comprueba además revocación admin, fallo seguro offline, conservación
  del libro local, rechazo del teléfono anterior y activación posterior con claves nuevas.
- `npm run qa:cloudflare-remote -- https://origen` repite el recorrido contra el Worker/D1
  desplegado, exporta un backup remoto, lo restaura en D1 local y limpia el workspace ficticio.
