# Scope lock — migración v4 a workspaces multiusuario (2026-09-18)

- Puerta abierta por el dueño del producto: «abre v4» (2026-09-18), tras plantearle un
  camino más corto y descartarlo con la información delante.
- Gobierna: [ADR-0005](adr/0005-multi-user-workspaces-and-sync.md) (modelo de workspaces,
  fronteras de privacidad, log de eventos), [ADR-0006](adr/0006-cloudflare-d1-sync-relay.md)
  (relay), [ADR-0009](adr/0009-household-member-advances.md) (el modelo del hogar que esto
  debe conservar intacto).

## Por qué existe este documento antes que una línea de código

Esto es lo primero de todo el trabajo del hogar que **toca datos ya guardados**. Todo lo
anterior fue aditivo: campos opcionales, `SCHEMA_VERSION` quieto en 3, nada que reescribir.
Una migración no tiene esa propiedad, y el estado actual no perdona un error:

> **El respaldo de la app exporta UN perfil, no el estado completo.** `exportBackup` produce
> un `ProfileDocument`; `restoreBackup` recibe uno. No existe hoy forma de guardar y devolver
> el registro entero con todos sus perfiles.

Con eso sobre la mesa, la propiedad de seguridad no es opcional.

## Línea base, medida

- Persistencia: `flowtracker.v3.registry` y `flowtracker.v3.profile.<id>` en localStorage.
  El registro guarda `activeProfileId` y la lista de `Profile`.
- `src/collaboration/` existen y están probados: `model` (Person, Device, Workspace,
  Membership, eventos firmados), `eventLog`, `syncEngine`, `crypto`, `policy`,
  `cloudflareTransport`, `capabilities`, `clock` — 1.478 líneas.
- **La sincronización personal ya usa esa maquinaria** (`src/sync/personal/`): directorio,
  eventos cifrados, llaves de workspace, firmas y checkpoints, entre dispositivos de una
  misma persona. El paquete de emparejamiento entrega la llave de firma privada, por lo que
  el dispositivo emparejado **firma como la misma persona** — ésa es exactamente la
  limitación que v4 viene a resolver.
- Gates verdes al abrir: `npm test` 423/423, `qa:house`, `qa:a11y`, `qa:behavior`,
  `qa:kit`, `qa:visual`.

## Lo que falta, concretamente

1. **Directorio**: el registro de perfiles evoluciona a personas + dispositivos +
   workspaces + membresías (`CollaborationDirectory`).
2. **Identidad por persona**: claves de firma propias de cada quien, no compartidas al
   emparejar. Es la diferencia entre «otro dispositivo mío» y «otra persona».
3. **Adaptadores que nadie escribió**: `SyncReplicaPersistence` (load / removeOutbox /
   commitRemote) y `SyncKeyResolver` (claves de firma por dispositivo, clave de contenido
   por versión) sobre el `Repository` real.
4. **Proyección**: aplicar eventos remotos al `ProfileDocument` sin perder la semántica del
   hogar (ADR-0009).
5. **Revocación**: rotación de clave de contenido, y decirle al usuario lo que el ADR ya
   admite — revocar impide datos futuros, no retira copias ya descargadas.

## Propiedad de seguridad, no negociable

**La migración es ADITIVA y no destructiva.** v4 escribe bajo claves nuevas
(`flowtracker.v4.*`) y **no toca ni borra** ninguna clave `flowtracker.v3.*`. Consecuencias
buscadas:

- La vuelta atrás es cambiar de lector, no restaurar un respaldo.
- Un fallo a mitad de migración deja los datos v3 intactos y legibles.
- Se puede correr la migración en seco y comparar antes de conmutar.

No se borra nada de v3 **hasta que él lo pida explícitamente**, y nunca en el mismo paso que
la migración.

## Orden de trabajo

- **V0 — respaldo completo primero.** Exportar e importar el estado ENTERO (registro + todos
  los perfiles). Es prerrequisito de todo lo demás y vale por sí solo, exista v4 o no.
- **V1 — directorio v4 junto al registro v3**, derivado y sólo de lectura: una persona, un
  dispositivo, un workspace por perfil. Sin cambiar comportamiento.
- **V2 — identidad por persona**: claves de firma propias; el emparejamiento deja de
  entregar la privada.
- **V3 — adaptadores** de persistencia y llaves sobre el `Repository`.
- **V4 — proyección y conflictos** con las invariantes del hogar como red.
- **V5 — membresías y revocación**, con su rotación de clave.
- **V6 — conmutar el lector** a v4, con v3 todavía en disco.

Cada etapa cierra con los seis gates en verde y con las invariantes del hogar intactas,
en particular `Σ posiciones = cuenta común + caja`.

## Reglas de parada

- Si una etapa exige reescribir datos v3, **para y pregunta**: viola la propiedad de
  seguridad y no es una decisión técnica.
- Si una invariante del hogar se rompe, para: significa que la proyección perdió semántica.
- Si aparece la tentación de entregar la llave privada de firma para que algo funcione,
  para: eso es volver al camino corto sin decirlo.

## Fuera de alcance

- Borrar los datos v3.
- Publicar el destino `Sincronización` en la interfaz, que ADR-0005 mantiene cerrado hasta
  aprobar plataforma, recuperación y threat model.
- Deduplicación entre dos personas que anoten el mismo gasto.
