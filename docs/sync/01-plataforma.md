# Sincronización · Plataforma

Escrito el 2026-09-19 sobre el código que existe, no sobre un plan. Es el primero
de los tres documentos que ADR-0005 exige antes de que un dato salga del equipo.

## Qué corre dónde

| Pieza | Dónde | Qué es |
| --- | --- | --- |
| La app | El equipo de Gonzalo (Electron) y su teléfono (navegador) | Todo el dominio. Cifra y firma antes de mandar. |
| El relay | Cloudflare Worker (`worker/`), `flowtracker-private` | Recibe, ordena y devuelve sobres. No los abre. |
| El almacén | Cloudflare D1, `flowtracker-sync` | Una tabla de eventos cifrados y una de espacios. |

El Worker sirve además el `dist/` de la app como assets, con `run_worker_first`
sólo para `/api/sync/*`: todo lo demás es la app estática.

## Qué ve el relay, exactamente

De `worker/migrations/0001_initial_sync_relay.sql`, tabla `sync_events`:

    ciphertext        el sobre — el relay no tiene con qué abrirlo
    signature         firma del dispositivo
    content_hash
    workspace_id, device_id
    wall_time, clock_counter, device_sequence, previous_device_event_id
    key_version, relay_sequence, received_at

**No hay una sola columna de contenido en claro.** Ni montos, ni categorías, ni
nombres de cuentas. Eso es lo que la promesa de privacidad significa aquí.

**Lo que sí ve, y hay que decirlo:** cuántos eventos hay, de qué dispositivo,
en qué orden y a qué hora. Con eso se puede inferir cuándo usas la app y con qué
frecuencia registras cosas — nunca qué registraste. Está desarrollado en el
threat model.

Los tokens (`read_token_hash`, `write_token_hash`, `admin_token_hash`) se guardan
**hasheados**, así que la base tampoco contiene la credencial que la abre.

## Qué pasa si el relay desaparece

**La app sigue funcionando entera.** El dominio no depende del relay: los datos
viven en el equipo (`localStorage`, clave `flowtracker.v3.profile.*`) y la
sincronización es una capa encima. Si Cloudflare cae, si la cuenta se cierra o si
la base se borra:

- Cada dispositivo conserva su copia completa y se puede seguir registrando.
- Se pierde la propagación entre dispositivos hasta que vuelva.
- Los eventos en la cola de salida (`outbox`) esperan; nada se descarta.

Lo que **no** sobrevive a la pérdida del relay son los eventos que un dispositivo
todavía no había recibido de otro. Si el teléfono registró algo, el relay se cae
antes de que el escritorio lo lea, y el teléfono se pierde, ese gasto no está en
ningún sitio.

## Estado real hoy

- `wrangler.jsonc` tiene un `database_id` concreto, así que **la base existe**.
- Hay `cloudflare:deploy:dry` en `package.json`, y **no hay un script de despliegue
  de verdad**: sólo simulacro.
- La UI de activación existe en Ajustes (`PersonalSyncSettings`) y pide una URL de
  relay y un secreto de aprovisionamiento.
- El alcance de hoy es **escritorio ↔ teléfono del mismo dueño**, no Gonzalo ↔
  Renzo. El libro compartido entre dos personas sigue siendo trabajo aparte.

## Lo que este documento no autoriza

Describir la plataforma no es aprobarla. Falta la decisión sobre recuperación
(documento 02), que hoy es la razón por la que **esto no debería activarse
todavía**.
