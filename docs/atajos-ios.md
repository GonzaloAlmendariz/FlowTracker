# Registrar gastos desde Atajos del iPhone

Unos atajos del iPhone dejan tus gastos en FlowTracker sin abrir la app. Llegan a
**Movimientos › Por anotar** (Inicio avisa cuántos hay), ya con su tarjeta o cuenta y,
si se pudo saber, su categoría. Ahí tocas **Anotar** o **Descartar**. Nada
se anota solo.

Necesitas usar FlowTracker con tu cuenta de correo (Ajustes › Cuenta). La
decisión y su porqué están en `docs/adr/0012-buzon-de-atajos.md`.

Los nombres de las acciones pueden variar un poco según la versión de iOS.
En iOS 26 el disparador de pagos se llama **Wallet**; antes se llamaba
**Transacción**.

## Para quien usa la app (todo desde el iPhone)

En FlowTracker: **Ajustes › Anotar desde el iPhone**.

1. Toca **Activar**.
2. En **Apple Pay**, toca **Agregar**. Se copia tu enlace y se abre Atajos.
   Toca **Configurar atajo** (*Set Up Shortcut*), pega el enlace y toca
   **Agregar atajo** (*Add Shortcut*).
3. Enciende su automatización, que llega apagada: abre el atajo con **···**,
   toca la flecha junto a **When Any Card is tapped** y enciende
   **Automation**. **Confirm Before Run** queda apagado. Desde ahí, cada pago
   acercando el iPhone llega a **Por anotar**.
4. **Gasto rápido** es para lo que no pasa por Apple Pay. Se agrega igual, y se
   pone en la pantalla de inicio: mantén presionado un espacio vacío ›
   **Editar** › **Agregar widget** › **Atajos**.

Para comprobar el enlace sin pagar, ejecuta "Pago con Apple Pay" con ▶: el
aviso "Falta el monto" quiere decir que está conectado.

Apple Pay avisa sólo de los pagos que se hacen acercando el iPhone. Los de la
tarjeta física y las compras en línea se anotan con Gasto rápido.

La pantalla dice "Sin gastos aún" y pasa a "Funcionando" cuando llega el
primer gasto. "Aún no disponible" quiere decir que falta publicar el enlace de
iCloud de ese atajo (abajo).

### Después, si quieres más

En la misma pantalla, plegado:

- **Más formas de anotar:** el atajo **Comprobante** (abre la captura de
  Yape o Plin, toca **Compartir** y elige **Comprobante**) y las
  automatizaciones que anotan al pagar.
- **Más opciones › Total del mes:** apagado al empezar. Encendido,
  el aviso del iPhone dice también cuánto llevas confirmado en el mes, y el atajo
  **¿Cuánto llevo?** lo dice cuando lo tocas. **Cualquiera que tenga tu
  enlace también puede ver ese total**: por eso empieza apagado. Crear un
  enlace nuevo lo vuelve a apagar.

El comando para armar los atajos sólo aparece en la app de FlowTracker de la
Mac: en el iPhone de quien sólo usa la app no se ve.

## Para quien configura FlowTracker (una vez)

1. En la Mac, con macOS 27 o más nuevo (uno anterior quita la automatización
   de Apple Pay al firmar): `npm run atajos:armar`. Arma los cinco atajos **para
   compartir**, sin el enlace de nadie, y los deja en iCloud Drive › "Atajos de
   FlowTracker". Desde ahí ya se pueden agregar en un iPhone con la misma
   cuenta de iCloud: **Archivos › iCloud Drive**.
2. Para que los agregue cualquiera, agrega cada uno en la Mac **sin pegar tu
   enlace** (escribe `x`) y copia su enlace de iCloud: clic derecho ›
   **Compartir** › **Copiar enlace de iCloud**. No compartas el que ya tiene tu
   enlace: puede llevarlo dentro. Después borra esa copia.
3. Pon los enlaces en `src/account/atajosEnlaces.ts` y publica. Ajustes
   muestra entonces los botones **Agregar**. El de ¿Cuánto llevo? sólo se ve con
   el total del mes encendido.

Con `npm run atajos:armar -- "<enlace>"` sale una versión personal, con el
enlace ya puesto y sin pregunta. Esa no se comparte: lleva la llave del
buzón.

### Las automatizaciones (opcionales)

Hasta iOS 26 no se pueden agregar con un toque: se arman una vez en Atajos ›
**Automatización › Nueva automatización**, siempre con **Ejecutar
inmediatamente**.

En iOS 27 las automatizaciones van dentro del atajo, también en uno compartido
([novedades de iOS 27](https://support.apple.com/en-us/149045)), y llegan
apagadas. "Pago con Apple Pay" trae así la de Wallet. En un iPhone ya se
comprobó que llega dentro y que el enlace conecta; falta verlo con un pago real.

"Registrar movimiento de Yape" trae la de salir de Yape. Ahí se encienden **Automation**
y también **Confirm Before Run**: iOS pregunta al salir, y si no hubo gasto se
deja pasar. iOS sólo sabe que se cerró Yape, no qué pasó ni cuánto, así que lo
primero que pide es qué fue: **Gasto**, **Ingreso**, **Entre mis cuentas** o
**Ninguno**. El ingreso y el dinero entre cuentas piden sólo el monto; la fuente
o la otra cuenta se eligen en Por anotar. Falta probarlo en un iPhone. La de Plin todavía se arma a mano.

- **Yape, en iOS 26 o anterior:** **App › Yape › Se cierra** → **Ejecutar atajo › Gasto rápido**,
  con la entrada `Yape`.
- **Plin** no tiene app propia: vive dentro de la app de tu banco
  (Interbank, BBVA, Scotiabank…). La misma automatización con **App › la app
  de tu banco › Se cierra** y la entrada `Plin`. Si pagas con Plin desde dos
  bancos, una por cada app, con el nombre que ese medio tiene en FlowTracker
  (por ejemplo «Plin Interbank»).
- **Apple Pay, en iOS 26 o anterior:** **Wallet** (antes **Transacción**), con tus tarjetas →
  **Obtener contenido de URL**: URL = el enlace personal, método **POST**,
  cuerpo **JSON** con tres campos de texto: `monto` = Importe, `comercio` =
  Comercio, `tarjeta` = Tarjeta o pase. Para ver el aviso de «Listo» al pagar,
  agrega después **Obtener valor del diccionario** (clave `mensaje`) y
  **Mostrar notificación** con ese valor.

La primera vez que cada atajo se conecta, iOS pregunta si puede hacerlo:
elige **Permitir siempre**.

## Armarlos a mano (sin Mac)

En todos, la acción que manda es **Obtener contenido de URL** con tu enlace
personal, método **POST** y cuerpo **JSON**. No hace falta ningún encabezado.

**Gasto rápido** (en los detalles: **Recibir entrada de:
Texto**, y si no hay entrada, **continuar**):

1. **Obtener contenido de URL**: tu enlace personal seguida de
   `/categories`, método **GET**.
2. **Obtener valor de diccionario** `categorias`.
3. **Elegir de la lista** con ese valor. Pregunta: «¿En qué?».
4. **Solicitar entrada** de tipo **Número**. Pregunta: «¿Cuánto?».
5. **Obtener contenido de URL** (POST, JSON): `monto` = la entrada
   solicitada, `categoria` = el elemento elegido, `medio` = **Entrada del
   atajo**.
6. **Obtener valor de diccionario** `mensaje` y **Mostrar notificación**.

**Comprobante** (en los detalles: **Mostrar en hoja de
Compartir**, que reciba **Imágenes**):

1. **Extraer texto de la imagen** de la **Entrada del atajo**.
2. **Obtener contenido de URL** (POST, JSON): `texto` = el texto extraído.
3. **Obtener valor de diccionario** `mensaje` y **Mostrar notificación**.

**¿Cuánto llevo?** (sólo dice algo útil con el total del mes
encendido):

1. **Obtener contenido de URL**: tu enlace personal seguido de `/total`,
   método **GET**.
2. **Obtener valor de diccionario** `mensaje` y **Mostrar notificación**.

## Qué hace FlowTracker con lo que llega

- **Apple Pay:** si el nombre de la tarjeta en Wallet se parece al de tu
  tarjeta o cuenta («BCP Visa» y «Visa BCP Signature»), la fila ya viene con
  ella. Una regla de categoría para el comercio (Plan › Categorías › Reglas)
  pone la categoría.
- **Gasto rápido:** la lista son tus categorías más usadas de los últimos
  cuatro meses; se actualiza sola cuando abres la app. Con la entrada `Yape`
  o `Plin`, busca ese medio en **Cuentas y medios › Medios** y propone la
  cuenta de la que sale.
- **Comprobante:** del texto de la constancia saca el monto, a quién
  pagaste, la fecha, el número de operación y si fue Yape o Plin. El texto en
  sí no se guarda. El número de operación va en la nota («op. 03512345»),
  y la misma constancia no entra dos veces.

- **Con tarjeta de crédito:** la fila pregunta en cuántas cuotas, con las
  mismas opciones que el registro a mano y **Sin cuotas** de entrada. La
  primera cuota cae en el estado de cuenta que cobra la compra. Si la compra
  tiene intereses, se agregan después editando el gasto.
- **El total del mes**, si lo encendiste: es lo gastado en el periodo (desde
  el día en que empieza tu mes, en Ajustes) que la app tenía la última vez
  que la abriste. Lo que espera en Por anotar no cuenta hasta que lo
  confirmas. Cada moneda va aparte.

FlowTracker no puede tener un widget propio mientras sea una web instalada:
iOS sólo da widgets a apps nativas. El widget de Atajos hace lo mismo para
registrar.

## Lo que el atajo puede mandar

| Campo | Obligatorio | Qué es |
| --- | --- | --- |
| `monto` | sí | «12.50», «S/ 12.50», «1,234.90», «25,90» o un número |
| `moneda` | no | `PEN`, `USD` o `EUR`. Si no va, se deduce del símbolo o de la cuenta |
| `comercio` | no | Dónde se pagó. Va a la nota y activa tus reglas de categoría |
| `tarjeta` | no | El nombre de la tarjeta en Wallet |
| `medio` | no | «Yape», «Plin»: un medio de Cuentas y medios |
| `categoria` | no | El nombre de una categoría, con o sin emoji |
| `nota` | no | Texto libre |
| `texto` | no | El texto de una constancia de Yape o Plin; de ahí salen los campos que falten. No se guarda |
| `operacion` | no | El número de operación de la constancia |
| `fecha` | no | `AAAA-MM-DD`. Sin ella, vale el día y la hora de llegada |

Respuestas: `201` con `mensaje` si llegó (`200` con `repetido` si ya estaba); `400` con el motivo si el monto u
otro campo no se entiende, si la fecha está en el futuro o es de hace más de
un año, o si el monto lleva signo menos (una devolución); `401` si la clave ya
no sirve; `429` si el buzón tiene 300 gastos sin revisar o si llegaron más de
30 envíos en diez minutos.

Para probar sin iPhone:

```bash
curl -X POST "TU_ENLACE_PERSONAL" \
  -H "Content-Type: application/json" \
  -d '{"monto":"S/ 12.50","comercio":"Tambo","tarjeta":"BCP Visa"}'
```

## Lo que la app aprende de ti

- **Con qué pagaste:** si cambias la tarjeta o la cuenta de un gasto que dijo
  «BCP Visa», la próxima vez que llegue «BCP Visa» viene con lo que elegiste.
  Se recuerda en cada aparato.
- **La categoría que viene propuesta:** si el atajo no la manda, la app la
  busca en este orden: una regla tuya para ese comercio; la categoría que más
  usaste en ese mismo comercio el último año (sin importar la sucursal:
  «TAMBO+ 0345» y «Tambo Larco» son Tambo); y, si nunca anotaste ahí, una
  base de más de 200 comercios comunes en el Perú (`src/data/comercios.ts`)
  que dice de qué tipo es y busca tu categoría con ese nombre. Cuando sale
  sólo de esa base, la fila dice «Categoría sugerida por el tipo de
  comercio». Un pago por Yape a «Carlos Wong» no se toma por el supermercado.
- **Nombres limpios:** Wallet manda nombres como «TAMBO+ 0345 LARCO LIMA PE».
  La fila y la nota dicen «Tambo»; un nombre que no es de una marca conocida
  pierde los números de sucursal y el «LIMA PE». Lo que escribe una persona
  (Yape, Gasto rápido) se deja tal cual.
- **Tus fijos:** si el gasto se parece a un fijo de Plan que vence en la
  semana o quedó atrasado (mismo nombre, o la misma categoría en Gasto
  rápido, y un monto a menos de 20 % del previsto), la fila dice «Es mi fijo
  «Netflix» (vence el …)» y, al anotarlo, esa fecha queda pagada en Plan ›
  Fijos. Desmarcado, se anota como un gasto más.
- **En qué categoría:** al anotar un gasto con comercio, la fila ofrece
  «Siempre esta categoría para el comercio». Marcado, crea una regla en Plan ›
  Categorías con la marca («tambo», no la sucursal), y los siguientes de ese
  comercio llegan ya clasificados en cualquier local.
- **Repetidos:** si el mismo gasto llega dos veces en menos de dos minutos, el
  buzón lo guarda una sola vez. Si el libro ya tiene un gasto igual (mismo
  monto, día cercano, mismo pago o comercio), la fila lo avisa y «Anotar
  todos» lo deja para que lo decidas tú. Dos compras idénticas en el mismo
  comercio en menos de dos minutos se juntan en una: anota la otra a mano.

## Si algo no funciona

| Lo que ves | Qué hacer |
| --- | --- |
| El atajo dice «Este atajo ya no está conectado a tu FlowTracker» | Se creó un enlace nuevo o se apagó. En Ajustes, copia tu enlace y vuelve a agregar los atajos. |
| «No pude leer el monto en la captura» | La captura salió borrosa o recortada. Prueba con otra, o usa Gasto rápido. |
| Mi Mac dice que no encuentra `shortcuts` | Hace falta macOS 12 o más nuevo. Sin eso, arma los atajos a mano (arriba). |
| El iPhone no deja importar el archivo | Abre Ajustes › Atajos y revisa que permita atajos compartidos, o ármalos a mano. |
| «No entendí el monto» | El monto llegó vacío o con letras. Revisa que el campo `monto` use la variable del importe o la entrada del número. |
| «Tienes muchos gastos sin revisar» | Hay 300 gastos sin revisar. Abre FlowTracker y anótalos o descártalos. |
| El atajo de Apple Pay no corre | Revisa que la automatización esté en **Ejecutar inmediatamente** y que la tarjeta esté marcada. Wallet a veces no avisa; ese gasto se anota a mano. |
| No aparece nada en Por anotar | Entra a tu cuenta en FlowTracker y ábrelo con conexión. La vista sólo se ve en tu perfil personal, no en el de la casa. |
| La fila no trae la tarjeta | El nombre de Wallet no se parece al de FlowTracker. Elígela una vez y la próxima vendrá sola. |
| «Llegaron demasiados gastos seguidos» | Llegaron más de 30 en diez minutos. Espera un rato. Si no fuiste tú, en Ajustes › Anotar desde el iPhone › Más opciones crea un enlace nuevo. |
| «Eso parece una devolución» | Wallet mandó un reembolso (monto con signo menos). No se anota como gasto. |
| «Esa fecha está en el futuro» | En la automatización, el campo `fecha` usa otra variable. Quítalo: sin fecha vale el momento en que llegó. |
| La constancia llegó sin nombre o sin fecha | El texto de la captura no se leyó bien. Complétalo en la fila. Si pasa siempre con un banco, anótalo en `worker/relay/__tests__/constancias.test.js` (con datos inventados) para arreglar el lector. |
| El atajo falla sin señal | No queda nada a medias: vuelve a tocarlo con señal. Lo que ya llegó al buzón aparece al abrir la app o al volver la conexión. |
| Gasto rápido sólo ofrece «Elegir después en FlowTracker» | La app todavía no subió tus categorías. Abre FlowTracker en tu perfil personal y espera unos segundos en Inicio. Mientras tanto, lo que mandes llega sin categoría y la eliges al anotar. |
| La única opción de la lista dice que el atajo ya no está conectado | Se creó un enlace nuevo o se apagó. En Ajustes, copia tu enlace y vuelve a agregar el atajo. |
| Ajustes dice «No se pudo revisar si está activo» | No hay conexión con FlowTracker en este momento. Toca «Intentar de nuevo» cuando tengas señal. |
| «Ya se anotó o se descartó desde otro aparato» | Lo anotaste en otro teléfono o en la laptop. No hay que hacer nada. |
| ¿Cuánto llevo? dice «El total del mes está apagado» | Enciéndelo en Ajustes › Anotar desde el iPhone › Más opciones › Total del mes. Se apaga solo al crear un enlace nuevo. |
| ¿Cuánto llevo? dice «Abre FlowTracker una vez» | El total se encendió pero la app todavía no subió lo que va de este mes. Abre FlowTracker en tu perfil personal y espera unos segundos en Inicio. |
| El total no cuadra con Inicio | Cuenta lo confirmado que la app tenía la última vez que la abriste; lo que espera en Por anotar no suma. Abre la app para ponerlo al día. |

## Lo que conviene saber

- **Wallet no es perfecto.** Hay reportes de que el disparador a veces llega
  tarde o se dispara con un pago que el banco rechazó. Por eso nada se anota
  sin que lo mires.
- **Sólo Apple Pay.** Un pago con la tarjeta física o una transferencia no
  pasa por Wallet; para eso está «Gasto rápido».
- **La clave sólo escribe en el buzón.** No abre tu cuenta ni deja leer tus
  datos. Aun así, no compartas un atajo que la lleve; si lo hiciste, crea otra.
- **Lo que llega se guarda en el servidor** hasta que lo anotas o lo
  descartas, con la misma confianza que tus perfiles (ADR-0010). Lo que
  nadie mira en 60 días se borra.

## Para publicar

Hay una migración nueva (`worker/migrations/0006_buzon_atajos.sql`). Al unir
a `main`, el flujo «Publicar en Cloudflare» aplica las migraciones pendientes
antes de publicar, así que no hace falta nada a mano. Desde la laptop sería:

```bash
npm run cloudflare:migrate:remote
npm run cloudflare:deploy
```

## Siguiente fase (no incluida)

- **Correos del banco:** leer el aviso de cada Plin o consumo. Pide conectar
  el correo y decidir qué banco, así que queda para después.
