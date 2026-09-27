# Ideas para próximas features

Lo que quedó de la revisión de arquitectura del 2026-09-27
(`docs/revision-arquitectura-2026-09-27.md`) y **no se construyó a propósito**.
Gonzalo pidió centrarse sólo en lo importante: «las feutres adicionales como 3
integrantes peude esperar en un docmentos de iseas para proximos feturees».

Nada de esto rompe datos hoy. Donde la pantalla prometía algo que no existía, ya se
corrigió el texto (F4, F4b). Lo que sigue es lo que haría falta para que esa promesa
exista de verdad, más lo que cambiaría la escala o la seguridad del sync.

Cada idea dice qué es, por qué espera y por dónde empezar.

---

## 1. Tres integrantes o un segundo teléfono en la casa (M5)

**Qué es.** Hoy la casa cruza entre exactamente dos teléfonos: dos códigos de mano
en mano (`casa1.` y `casa2.`) y una traducción persona ↔ perfil local en la frontera
(`src/sync/household/`). No hay eventos de membresía: una tercera persona, o un
segundo teléfono de la misma persona, no tiene cómo entrar.

**Por qué espera.** Es una feature, no un arreglo. La casa real es de dos personas.
CLAUDE.md ya la lista como diferida: «household sync for more than two people (the
person↔profile matching asks per member, but nothing has exercised three)».

**Por dónde empezar.** Eventos firmados `membership.add` / `membership.revoke` en el
libro de la casa, que `policy.ts` (`activeMembershipAt`, `roleCanPerform`) ya sabe
evaluar. El invitar se generaliza de «el segundo» a «el siguiente». Prueba base:
`npm run qa:hogar-sync` con tres navegadores.

## 2. Recuperar la casa con su código

**Qué es.** Al activar la casa se muestra un código de recuperación
(`HouseholdSyncSettings.tsx`), pero la casa no deja su bóveda en el relay
(`docs/sync/02-recuperacion.md`: «casa (`sync/household`) aún no deposita la suya») y
no hay flujo para restaurarla. Desde F4b la pantalla lo dice.

**Por qué espera.** El libro de la casa vive entero en los dos teléfonos: para
perderlo tienen que perderse los dos a la vez. Cualquiera de los dos puede exportar
un respaldo completo desde Ajustes › Respaldo.

**Por dónde empezar.** El mismo patrón que Y6 en lo personal:
- `sealRecoveryVault` y `recoveryLookupId` (`src/sync/recovery.ts`);
- la ruta `POST /workspaces/:id/recovery` del relay;
- un modo `restoring` que aplique también los eventos propios.

La trampa conocida es que la bóveda tiene que llevar la llave de firma del aparato.
Por eso hay que sellarla **al activar**, cuando la llave todavía es serializable, y
no después.

## 3. Recuperación con código para las sync personales de antes de Y6

**Qué es.** Una sync personal activada antes de Y6 no tiene bóveda en el relay. No se
le puede agregar después, porque la llave de firma del escritorio se creó no
exportable. Desde F4, Ajustes lo dice (`recoveryVaultDeposited`,
`recuperacionEnServidor`).

**Por qué espera.** El libro también vive en el teléfono.

**Por dónde empezar.** «Rehacer la conexión» sin duplicar el libro en el teléfono:
- se genera un espacio nuevo, esta vez con bóveda;
- el teléfono se vuelve a emparejar **en el mismo perfil**;
- hoy `perfilParaEmparejar` crea un perfil nuevo si el activo tiene movimientos y el
  espacio es otro, así que habría que reconocer que es el mismo libro con otro
  espacio (por ejemplo, por `logicalProfileId`).

## 4. Que el relay no crezca para siempre (M6, resto)

**Qué es.** Cada edición sube el libro entero como un evento. El relay lo guarda para
siempre: con gzip, 3 000 movimientos caben bajo 256 KiB (Y1), pero se acumula uno por
edición. `purgeExpired` sólo limpia cuentas, sesiones e invitaciones vencidas.

**Por qué espera.** Con una o dos personas el volumen es chico frente al tope de D1, y
compactar mal rompe algo peor. Un aparato nuevo baja desde el cursor 0 y valida la
cadena de cada aparato (`previousDeviceEventId`): borrar eventos viejos le deja la
cadena rota (`broken-device-chain` / `sequence-gap`).

**Por dónde empezar.** Compactar por aparato sólo lo que todos los aparatos ya
confirmaron:
- el relay ya conoce la cabeza de cada uno (`sync_device_heads`);
- un aparato que entra no parte de 0, sino de un punto de control firmado
  («el último snapshot de X es tal evento»);
- el checkpoint `deviceHeads` del cliente (`eventLog.ts`) ya tiene la forma.

Hay que medirlo antes: tamaño real de la base de Gonzalo en D1 cada mes.

## 5. Rotar el adminToken de un invitado ya instalado (A4)

**Qué es.** S4 dejó de sellar el `adminToken` al invitado de la casa, pero sólo para
las invitaciones nuevas. Un invitado instalado antes lo conserva.

**Por qué espera.** El invitado es la pareja: alguien de confianza que ya lee y
escribe el libro. El token de más le permite administrar el espacio en el relay, no
leer nada que no lea ya.

**Por dónde empezar.** `rotateRelayCapabilities` (`src/collaboration/capabilities.ts`)
ya existe: el anfitrión rota y reparte los tokens nuevos sin admin. Falta un
`key.rotate` que el invitado aplique, que es la misma pieza que necesita la idea 1.

## 6. Huella verificable en los códigos `casa1.` / `casa2.`

**Qué es.** Los dos códigos que se pasan de mano en mano no llevan una huella que
las dos personas puedan comparar («¿a ti también te sale 4F-7K?»).

**Por qué espera.** El código viaja en persona o por un canal que ya eligieron. La
huella protege contra un intermediario que no existe en ese recorrido.

**Por dónde empezar.** Mostrar en los dos teléfonos las primeras cifras de
SHA-256(llaves públicas de los dos + id del espacio) y pedir que coincidan antes de
«Entrar a la casa».

## 7. Partir `src/state/store.ts` en archivos

**Qué es.** 2 410 líneas. X1 unificó los cinco escritores de dos libros en
`commitAct`. Lo que queda es orden: persistencia y deshacer, actos de la casa,
entidades (cuentas, tarjetas, metas…) y adopción de sync.

**Por qué espera.** No corrige nada: el comportamiento es el mismo y está fijado por
las pruebas (npm test 1212+, qa:hogar 28/28, qa:behavior 91/91).

**Por dónde empezar.** Primero las funciones puras del final del archivo (`tombstone`,
`mediumOf`, `goalReturnPlan`, `prepareDocument`, `accountInUse`, `dependientesVivos`,
`categoryInUse`) a `src/state/storeRules.ts`. Después, los actos de la casa como
funciones que reciben el store.
