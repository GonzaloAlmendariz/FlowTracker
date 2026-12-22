# ADR-0010 — Cuentas con correo y contraseña, y datos en el servidor

- Estado: **propuesto**. Pendiente de la puerta humana que lo acepta y del plan de ejecución.
- Fecha: 2026-09-20.
- Decisión humana que lo origina: Gonzalo, 2026-09-20. Primero el problema:
  «¿qué pasa si se borran los datos de mi navegador? Podría perder toda mi
  información». Después la forma: «tener una cuenta de correo y una contraseña
  es más práctico a nivel de Safari… que la información se suba a la nube o a
  algún servidor serviría para que esa información no dependa del dispositivo,
  sino dependa de mi cuenta… puedo entrar a mi Mac, a mi Windows, a cualquier
  dispositivo y tener la misma información». Y, preguntado explícitamente por
  el olvido de contraseña con la consecuencia dicha, eligió **poder
  recuperarla por correo**.
- **Supersede** el modelo de confianza de ADR-0005 y ADR-0006 en lo que sigue.

## Lo que cambia, dicho sin rodeos

Hasta hoy el producto prometía que **el servidor no puede leer las finanzas de
nadie**: la clave del espacio nace no exportable en el navegador, los eventos
viajan cifrados de punta a punta, y el relay guarda sobres que no sabe abrir.
`CLAUDE.md` lo dice como regla de la casa: «no plaintext financial data leaves
the device by default; sync payloads are E2E-encrypted».

Recuperar una contraseña por correo es incompatible con eso, y no por una
limitación de implementación: si el servidor puede volver a cifrar los datos
con la clave nueva de alguien que olvidó la vieja, es porque puede abrirlos.
No hay una versión ingeniosa que evite el intercambio.

**La decisión es aceptar ese precio a cambio de que los datos dejen de
depender del aparato.** Queda escrito para que sea una elección y no una
deriva.

## Por qué la alternativa no servía

El código de recuperación de un solo uso mantiene al servidor ciego, y el
producto ya lo genera y lo enseña una vez (ADR-0006, `docs/sync/02-recuperacion.md`).
Falla por dos motivos distintos, y el segundo es el grave:

1. **Es mala interfaz.** Un código que aparece una vez y hay que guardar fuera
   compite con un gestor de contraseñas que el usuario ya tiene y en el que ya
   confía. Safari guarda contraseñas; no guarda códigos de recuperación.
2. **Hoy no protege del caso que motivó la pregunta.** El sobre que ese código
   descifra vive en el mismo navegador que se quiere proteger
   (`sync/personal/types.ts`, `HouseholdSyncConfig.recoveryEnvelope`). Si
   Safari borra el almacenamiento, el código queda sin nada que abrir. Los
   pasos 3 y 4 de `02-recuperacion.md` —subir el sobre y un camino de vuelta—
   nunca se construyeron.

## Consecuencias, para que nadie las descubra después

- **El servidor pasa a ser un depositario de datos financieros legibles.** Eso
  cambia qué significa perderlo o que lo comprometan, y obliga a decisiones que
  antes no existían: en qué jurisdicción vive, quién puede leer sus registros,
  qué se registra de cada petición, y qué se borra cuando alguien se va.
- **Hace falta enviar correo**, que hoy no es una capacidad del sistema. El
  Worker de Cloudflare puede recibir correo, no enviarlo a cualquier
  destinatario: entra un servicio externo, con su coste y su dependencia.
- **La maquinaria de claves selladas del hogar deja de ser necesaria.** Con
  cuentas, invitar a alguien es mandarle un correo, y el intercambio de dos
  códigos que se construyó hoy (`sync/household/`) sobra. Es la parte agradable
  de esta decisión: el «link de invitación» que Gonzalo pedía se vuelve
  trivial.
- **ADR-0005 L46 pierde su sostén.** «El libro personal del otro no viaja» era
  cierto por construcción, no por permiso. Con datos legibles en el servidor,
  vuelve a ser una regla que alguien puede cambiar, y hay que escribirla y
  hacerla cumplir.
- **Lo ya sincronizado con el modelo viejo no se migra solo.** Un espacio
  creado con clave no exportable no se puede reabrir para volver a cifrarlo:
  o se exporta y se vuelve a subir desde un aparato que todavía tenga la
  clave, o se pierde.

## Lo que hay que construir

1. Cuentas en el relay: alta, entrada, sesiones, y límite de intentos.
   Contraseña guardada como verificador derivado, nunca en claro.
2. Reposición por correo: token de un solo uso, caducidad corta, y el servicio
   de envío.
3. Documentos por cuenta en el servidor, con su resolución de conflictos.
4. En el cliente: pantallas de entrada y alta, sesión, y la sincronización
   contra la cuenta.
5. Compartir por correo, que sustituye al intercambio de códigos.
6. Actualizar `CLAUDE.md`, ADR-0005 y ADR-0006 para que ninguno siga
   prometiendo lo que dejó de ser cierto.

## Lo que NO cambia

- Local-first sigue siendo el modo de trabajo: se registra sin conexión y la
  nube es una copia, no la fuente.
- Importes enteros, saldos derivados, sin integración bancaria.
- El respaldo en archivo se queda: es la única copia que no depende ni del
  aparato ni del servidor.

---

## Enmienda 1 — Un perfil compartido entre dos cuentas (propuesta, 2026-09-21)

**Qué faltaba.** La cuenta resolvía «los mismos datos en cualquier aparato»,
pero no «Renzo también». Él lo dijo así: «le envío un link de invitación a
Renzo y él desde su navegador lo abre y además de su perfil personal tiene el
compartido también». Sin esto, una persona entera queda fuera del producto.

**Por qué no sirve el sync de ADR-0005/0006 aquí.** Ese camino existe y
funciona, pero es para los aparatos de UNA persona: dos códigos pasados en
mano, cifrado extremo a extremo. Pedirle eso a alguien que sólo tiene que
entrar a un espacio compartido es pedirle un ritual; y en el momento en que el
documento vive legible en el servidor —lo que esta ADR ya decidió— el enlace
es el camino honesto.

**La decisión.** Compartir es **permiso sobre un documento, no una copia**. El
libro sigue viviendo en la fila de su dueño (`account_documents`, con su
`revision`); `account_profile_shares` dice qué otras cuentas pueden leerlo y
escribirlo, y el invitado escribe en la fila del dueño. Duplicarlo habría
creado dos verdades que después hay que reconciliar, cuando eso ya está
resuelto: dos escritores sobre un documento es exactamente lo que
`mergeDocuments` hace desde ADR-0003.

La invitación es un código de un solo uso, guardado hasheado, que vence en 72
horas y sólo la puede emitir quien ya tiene ese documento sincronizado —sin esa
condición cualquiera repartiría accesos a ids ajenos—. El nombre del espacio
queda congelado en la invitación para poder decir a QUÉ te invitan antes de
aceptar.

**El precio, dicho.** El libro compartido es legible por el servidor, igual que
los personales, y ahora además lo es por otra cuenta. Eso es lo que significa
compartir y es lo que él pidió; lo que NO cambia es que su libro personal sigue
siendo suyo: la invitación nombra un perfil, nunca la cuenta entera.

**Pendiente de la misma puerta humana que el resto de esta ADR.**

## Enmienda 2 — Correo verificado, invitación por correo y quién vive en la casa (2026-09-22)

Gonzalo, antes del deploy: «cuando creé mi cuenta nunca tuve un código de
validación […] no sé si a Renzo se le envió un correo […] la página para
invitarlo no es intuitiva y creo que no funciona».

- **El alta no da sesión.** Crea la cuenta sin verificar y manda un código de
  seis cifras (15 min, cinco intentos, uno nuevo cada 45 s como mínimo). La
  primera sesión nace en `POST /accounts/verify`. Una cuenta sin verificar que
  intenta entrar recibe otro código y la pantalla pasa a pedirlo. Las cuentas
  anteriores a la migración 0004 se dan por verificadas.
- **La invitación sale por correo** y queda atada a ese correo: sólo la cuenta
  con esa dirección la acepta, y un intento con otra no la gasta. Si el correo
  no sale, la invitación sigue sirviendo y la pantalla ofrece el enlace para
  enviarlo por otro medio. `POST /invitations/preview` deja leerla sin cuenta,
  que es lo que permite a la puerta decir «Gonzalo te invitó a La casa».
- **El servidor dice quién vive en cada casa** (`houses` en `GET /data`). El
  libro compartido nombra a la gente con identificadores de perfil que sólo
  existían en cada aparato; aceptar dejaba una casa sin integrantes. Ahora la
  invitación puede apuntar al lugar que la casa ya daba a esa persona
  (`memberProfileId`), y el aparato del invitado traduce en la frontera del
  sync (`Profile.personMap`), como ya hacía el sync entre teléfonos.
- **Despliegue:** aplicar `worker/migrations/0004_verificacion_y_miembros.sql`
  en D1 ANTES de publicar el Worker. `ACCOUNT_DEV_CODES=1` existe sólo para el
  relay de pruebas locales (devuelve el código en la respuesta) y nunca se
  configura en producción.

## Enmienda 3 — Aparatos conectados, contraseña y respaldos (propuesta, 2026-12-21)

Sale de una revisión de seguridad y respaldo que pidió Gonzalo. La acepta él al
unir el PR.

- **Aparatos conectados.** Cada sesión guarda el tipo de aparato y el navegador
  («iPhone, Safari») y cuándo se usó por última vez, con una escritura por hora
  como mucho. No se guarda la dirección IP ni el lugar. `GET /accounts/sessions`
  los lista y `DELETE /accounts/sessions/:id` cierra uno; el `id` es el hash
  guardado, que no sirve para entrar.
- **La contraseña nueva** se compara con una lista corta de las más repetidas,
  con series y con el propio correo. Sólo al elegirla: quien ya tenía una fácil
  sigue entrando.
- **Comprobar la contraseña desde dentro** (cambiarla o borrar la cuenta) lleva
  el mismo freno que la entrada, con su propia cuenta de intentos.
- **La app de escritorio** deja pasar las acciones de la cuenta que llevan un
  identificador en la ruta. La lista vive en `electron/policy.cjs` y una prueba
  la compara con las llamadas de `src/account/session.ts`.
- **El archivo de la pantalla de error** lleva sólo los perfiles, y se restaura
  con "Restaurar todos los perfiles".
- **Las fotos de los vouchers** siguen sólo en el aparato. Se bajan y se
  restauran en Ajustes › Respaldo, y cerrar sesión pregunta antes de borrarlas.
- **Despliegue:** aplicar `worker/migrations/0007_aparatos_conectados.sql` ANTES
  de publicar el Worker, que es lo que ya hace `deploy.yml`.

## Enmienda 4 — Perfiles grandes y copias de días anteriores (propuesta, 2026-12-21)

De la misma revisión que la Enmienda 3. La acepta Gonzalo al unir el PR.

- **Perfiles grandes.** Una fila de D1 admite hasta 2 MB. Lo que cabe sigue
  entero en `account_documents.payload`; lo que no, va en trozos de 600 mil
  caracteres en `account_document_parts`, atados por `carga`. Nada de lo ya
  guardado se reescribe: se lee como siempre. El tope por perfil pasa de 900 mil
  a 3 millones de caracteres, unos 10 mil movimientos; lo pone la memoria del
  Worker, no la base.
- **Uno que no cabe no detiene a los demás.** La app sube el resto, avisa en
  Inicio cuál quedó sin guardar y no deja que cerrar sesión lo borre.
- **Copias.** Antes del primer cambio de cada día (hora de Lima) el servidor
  guarda cómo terminó el anterior. Quedan los últimos 7 días, una por semana
  hasta 35 días, y siempre la más reciente. La limpieza corre con la que ya
  existía cada noche.
- **Quién las ve.** El dueño del perfil y quienes están en la casa, cada quien
  desde el día en que entró. Volver a un día anterior es una edición más de la
  app: se sincroniza y se puede deshacer. El servidor no restaura nada solo.
- **Lo que implica.** Algo borrado sigue hasta 35 días en las copias, y en la
  última si el perfil no vuelve a cambiar. Borrar la cuenta se lleva también las
  copias y los trozos.
- **Despliegue:** aplicar `worker/migrations/0008_documentos_grandes_y_copias.sql`
  ANTES de publicar el Worker. Si hubiera que volver al Worker anterior, un
  perfil que no quepa en una fila no se podría abrir ahí hasta volver a éste; en
  la base no se pierde.

## Enmienda · 2026-12-21: la casa en dos aparatos a la vez

Con dos teléfonos de prueba contra el relay real
(`src/sync/__tests__/dos-aparatos/`) se reprodujeron más de diez formas de
perder, duplicar o descuadrar datos de la casa con uso normal. Lo que cambia:

- **Se funde campo por campo.** Un registro lleva `fieldUpdatedAt` (`"*"` más
  una marca por grupo de campos editado; `src/sync/camposMarcados.ts`). Él
  corrige el monto y ella la categoría: valen las dos. Un registro sin marcas,
  o cuyas marcas no llegan a su `updatedAt`, lo escribió una versión anterior y
  vale entero, como siempre. No sube `SCHEMA_VERSION`: los esquemas son
  `looseObject` y la versión anterior ignora el campo.
- **Lo que junto no cuadra se repara al fundir** (`src/sync/reparar.ts`): una
  sola caja, un acuerdo por persona, una partida por fijo y ciclo, actos con sus
  dos piernas, ningún fijo sin su categoría y ninguna devolución mayor que el
  gasto. Es determinista: los dos aparatos llegan solos al mismo libro.
- **El libro personal sigue a la casa** (`src/sync/household/alinear.ts`): lo
  que la otra persona borra o corrige de lo que tú pusiste cambia también en tu
  libro, y se avisa. El servidor no toca libros personales: lo hace tu aparato.
- **Se sube por contenido, no por hora.** Comparar sólo la hora del último
  cambio dejaba sin subir lo anotado sin señal si la otra persona escribió
  después. Un documento que no se puede aplicar ya no frena a los demás.
- **Reintentos propios** (10 s a 10 min) tras un corte, y `GET
  /accounts/revisions` cada 45 s con la app a la vista: responde unas decenas de
  bytes y sólo se baja si algo cambió.
- **Salir y volver.** El servidor manda sobre quién está en la casa. Una casa de
  la que ya no formas parte queda con `detachedAt`: se mira, no se escribe y no
  se sube. Se puede quitar del aparato, seguir con ella por cuenta propia (nace
  otra casa con otro id) o volver con una invitación. Si la cuenta ya guardaba
  una copia suelta de esa misma casa, aceptar la retira en vez de rechazarse
  para siempre; un libro personal con ese id sigue sin poder entregarse.

Despliegue: sin migración de base. El Worker y la app se publican juntos; una
app vieja con el Worker nuevo sigue funcionando.
