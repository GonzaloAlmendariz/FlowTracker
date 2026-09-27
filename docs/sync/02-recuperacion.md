# Sincronización · Recuperación

**Este es el documento que bloquea el punto 1.** Los otros dos describen; éste
dice que hay un agujero y qué hace falta para taparlo.

## El escenario, medido en el código

1. Activas la sincronización en el escritorio. Se genera una clave de espacio de
   256 bits (`generateWorkspaceKeyBytes`).
2. Esa clave se importa con `importWorkspaceKey`, que la crea **no exportable**
   (`crypto.subtle.importKey(..., false, ...)`, `collaboration/crypto.ts:110`).
   Desde ese momento el navegador la puede usar para cifrar y descifrar, y
   **nadie —ni la app— puede volver a leerla en claro**.
3. Vive en IndexedDB (`flowtracker-personal-sync`, tabla `configs`) como un
   manejador, no como bytes.
4. Al emparejar el teléfono se le manda un `PersonalPairingBundle` que **sí**
   lleva `rawWorkspaceKey`. Es la única copia en claro que existe.
5. En cuanto el teléfono manda su primer evento firmado, el escritorio **borra
   ese bundle** (`controller.ts:154-155`). Deliberado: un enlace de emparejamiento
   vivo para siempre es una llave tirada en la calle.

## Qué se pierde y cuándo

| Situación | Qué queda |
| --- | --- |
| Pierdes el escritorio, tienes el teléfono emparejado | El teléfono conserva la clave y su copia. Hay de dónde volver. |
| Pierdes el teléfono, tienes el escritorio | Igual, al revés. |
| **Pierdes el equipo y no habías emparejado nada** | **Nada.** Los datos locales se van con el equipo y lo que esté en el relay queda cifrado para siempre. |
| **Pierdes los dos** | **Nada.** Mismo caso. |

La segunda mitad de la tabla es el agujero. Y no es un caso raro: es el caso por
defecto, porque el emparejamiento del teléfono es opcional y la app funciona
perfectamente sin él.

**Perder el equipo hoy es perder la identidad del espacio**, no sólo una copia.
El relay conserva los sobres y nadie vuelve a abrirlos jamás.

## Lo que ya está escrito y no se usa

`createRecoveryEnvelope` (`collaboration/crypto.ts:287`) hace exactamente lo que
hace falta: cifra la clave del espacio con un **código de recuperación**
imprimible de 256 bits, con PBKDF2-SHA256 y AES-GCM, y mete los metadatos como
datos asociados para que el sobre no se pueda recombinar. `openRecoveryEnvelope`
lo abre y rechaza cualquier sobre con menos iteraciones de las exigidas.

Está probado en `collaboration/__tests__/crypto.test.ts` y **no lo llama nadie en
la app**. La pieza existe; falta el momento de usarla.

Su propio comentario ya lo dice: *«la interfaz debe mostrarlo una vez y animar a
copiarlo fuera de línea»*.

## Lo que falta, en orden

1. **Generar el código al activar.** `generateRecoveryCode()` en el mismo paso en
   que nace la clave del espacio, antes de que exista un solo evento.
2. **Enseñarlo una vez, y sólo una.** Con la advertencia dicha sin rodeos: si se
   pierde el equipo y no está este código, no hay vuelta. Sin «recordármelo
   después», porque después ya hay datos que dependen de él.
3. **Guardar el sobre donde el equipo no sea el único sitio.** El sobre está
   cifrado con el código, así que puede vivir en el relay sin que el relay pueda
   abrirlo: es la única pieza cuya copia remota no traiciona la promesa.
4. **Un camino de vuelta.** Una pantalla que acepte el código y el sobre y
   reconstruya la clave en un equipo nuevo.
5. **Exigirlo antes de activar.** Mientras el paso 1 no exista, activar la
   sincronización es aceptar una pérdida total silenciosa.

## Estado (2026-09-27, Y6)

Los pasos 3 y 4 ya existen para el sync **personal**:

- **3.** Al activar, la laptop deja en el relay una *bóveda* (`sync/recovery.ts`):
  el sobre de siempre más la identidad del escritorio (capabilities, clave
  firmante, directorio) cifrada con la clave del espacio. El relay la guarda bajo
  un hash del código (`recoveryLookupId`) y no puede abrirla
  (`POST /workspaces/:id/recovery`, `GET /recovery/:lookupId`, migración 0005).
- **4.** Ajustes › Teléfono › «¿Perdiste la laptop? Recupera con tu código»
  (`personalSync.restoreWithCode`): baja la bóveda, la abre, crea un perfil y
  baja todo el historial; el equipo nuevo ES el escritorio y su cadena sigue
  tras el último evento del perdido. Probado de punta a punta en navegador:
  `npm run qa:recuperar` (7/7).

Límites que siguen: un espacio activado **antes** de esto no tiene bóveda en el
relay (sólo el sobre local; el código sigue sirviendo si el equipo existe); y la
casa (`sync/household`) aún no deposita la suya.

## Recomendación

**No activar la sincronización hasta que exista al menos el paso 1 y el 2.** Los
pasos 3 y 4 pueden llegar después —sin ellos el código sirve igual si lo guardas
tú—, pero un espacio creado sin código de recuperación **no se puede arreglar
retroactivamente**: la clave ya es no exportable y no hay de dónde sacarla.

Esa es la frase importante de todo el documento. Cada día que la sincronización
esté activa sin esto, es un día de datos que sólo existen mientras el equipo
exista.
