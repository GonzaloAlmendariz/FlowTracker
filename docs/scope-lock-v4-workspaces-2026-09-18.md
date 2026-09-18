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

## Propiedad de seguridad — REVISADA el 2026-09-18

El dueño del producto, el mismo día y después de abrir la puerta: **«no me importan los
datos de ahora, voy a empezar limpio y de cero»**.

Eso disuelve el riesgo que este documento existía para contener. Toda la propiedad de
seguridad anterior —migración aditiva, claves v4 junto a v3, vuelta atrás cambiando de
lector, corrida en seco y comparación— protegía datos que él acaba de declarar
prescindibles. Mantenerla sería tender una red para una caída que ya no puede ocurrir, y
el costo no es sólo trabajo: sostener dos lecturas del disco complica cada etapa siguiente.

**Lo que queda en su lugar, mucho más simple:**

- v4 es el esquema, sin convivir con v3. **No hay migración de datos**: un arranque sin
  estado v4 crea estado v4 nuevo.
- Los datos v3 que existan **se dejan en disco, intactos y sin leer**. No se borran —eso
  es suyo y de nadie más— pero tampoco se convierten.
- El respaldo completo (`exportEverything` / `restoreEverything`, commit `19e7bb8`) **deja
  de ser prerrequisito** y pasa a valer por lo que siempre valió: que alguien pueda
  guardar lo suyo. Su superficie sigue pendiente.

Lo que esto NO cambia: sigue sin entregarse la llave privada de firma para que algo
funcione, porque eso es el camino corto disfrazado y él eligió el largo a sabiendas.

## Orden de trabajo

- ~~**V0 — respaldo completo**~~ hecho (`19e7bb8`); ya no bloquea, y sólo falta su botón.
- ~~**V1 — el directorio v4 como estado propio**~~ hecho (`5282b47`): personas, dispositivos, workspaces y
  membresías, sin derivarlo de v3 y sin leerlo. Arranque limpio.
- ~~**V2 — identidad por persona**~~ hecha (`72a21a4`, `0a87416`, `7467be2`). Medido el 2026-09-18, y más preciso de lo que decía
  este documento al abrirse: existen DOS generadores de llaves.
  `generateDeviceKeyMaterial` (`collaboration/crypto.ts`) ya devuelve la privada como
  **no exportable** y sólo entrega el JWK público — ahí no hay fuga. La que viaja sale de
  `generateSerializableSigningKeys()`, un generador aparte que usa el emparejamiento
  personal, y el escritorio **acuña la identidad del otro dispositivo y le envía su llave
  privada**. Los dos dispositivos son distintos, pero comparten `personId`: correcto para
  dos equipos de una persona, equivocado para dos personas.
  Lo que V2 tiene que construir, entonces, no es «dejar de entregar la privada» sino
  **invertir quién acuña**: la persona que se une genera sus llaves EN SU EQUIPO con
  `generateDeviceKeyMaterial`, y lo que viaja de vuelta es su clave PÚBLICA más su
  identidad. El dueño la añade como membresía. Ninguna privada cruza nunca.
- ~~**V3 — adaptadores**~~ hecho (`7d18aff`): `RepositoryReplicaPersistence` y
  `DirectoryKeyResolver` sobre el `Repository`. Tres cosas que quedaron fijadas y que las
  etapas siguientes heredan: la cuarentena se guarda en vez de descartarse, la proyección
  corre ANTES de avanzar el cursor y se inyecta como dependencia, y la revocación la sigue
  juzgando el log por la hora del evento —no el resolutor de llaves—, porque negar la llave
  de un revocado convertiría todo lo que firmó antes en «firma rota».
- ~~**V4 — proyección y conflictos**~~ hecha (`1e20f55`, `214ebaa`, `d2ff66a`, `92efdf0`,
  `bb0603b`, `6a713b6`): proyección por entidad, vínculo casa↔libro, emisor firmado,
  clave de contenido sellada, lectura del guardado como eventos y el decorador que
  publica. Dos pérdidas silenciosas encontradas y cerradas por el camino: una enmienda
  que pierde el orden total sin ser concurrente, y un `bind` que sembraba encima de un
  libro existente.
- ~~**V5 — membresías y revocación**~~ hecha (`0910ca4`): revocar y rotar son un acto;
  una rotación fallida no escribe la revocación; la versión vieja de la clave se
  conserva para que el libro siga abriéndose.
- ~~**V6 — el arranque limpio**~~ hecho (`13cb733`): la app crea estado v4 desde cero, sin
  conmutación ni lectura doble. Con una línea que este documento no trazaba: lo que crea
  es una IDENTIDAD, no una casa. Una casa son dos personas que acuerdan compartirla.

**Orden de trabajo completo (V0–V6) el 2026-09-18.** El dominio v4 está entero y probado.
Lo que falta para usarlo es la interfaz, y eso sigue fuera de alcance hasta la puerta
humana de ADR-0005 (plataforma, recuperación, threat model).

Cada etapa cierra con los seis gates en verde y con las invariantes del hogar intactas,
en particular `Σ posiciones = cuenta común + caja`.

## Reglas de parada

- Si una etapa exige LEER o convertir datos v3, **para y pregunta**: el arranque es
  limpio por decisión suya, y volver a depender de v3 reintroduce lo que esta revisión
  acaba de quitar.
- Si una invariante del hogar se rompe, para: significa que la proyección perdió semántica.
- Si aparece la tentación de entregar la llave privada de firma para que algo funcione,
  para: eso es volver al camino corto sin decirlo.

## Fuera de alcance

- Borrar los datos v3. Se quedan en disco, intactos y sin leer; borrarlos es suyo.
- Convertir datos v3 a v4. Empieza limpio, por decisión suya del 2026-09-18.
- Publicar el destino `Sincronización` en la interfaz, que ADR-0005 mantiene cerrado hasta
  aprobar plataforma, recuperación y threat model.
- Deduplicación entre dos personas que anoten el mismo gasto.
