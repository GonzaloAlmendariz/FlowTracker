# ADR-0012 — El buzón de Atajos: gastos que llegan del iPhone y esperan revisión

- Estado: **propuesto** (rama `claude/atajos-ios-buzon`). Lo acepta Gonzalo al unir el PR.
- Fecha: 2026-12-20.
- Decisión humana que lo origina: Gonzalo, 2026-12-20, sobre registrar gastos
  solos con Atajos de iOS (Apple Pay por Wallet; Yape y Plin al cerrar la
  app): «Investiga y aplícalo en el canal de apps». Después sumó un registro
  sencillo con sus rubros más comunes y un widget. A la propuesta del buzón
  respondió «hazlo».
- Se apoya en [ADR-0010](0010-cuentas-con-correo-y-datos-en-servidor.md): el
  buzón vive en la cuenta y con su mismo modelo de confianza.
- Guía para armar los atajos: [`docs/atajos-ios.md`](../atajos-ios.md).

## Contexto

En el iPhone, FlowTracker es una web instalada en la pantalla de inicio, no
una app nativa. Eso cierra tres caminos que una app nativa tendría:

- **Acción propia en Atajos (App Intents):** sólo la ofrecen las apps nativas.
- **Abrir la app con los datos en un enlace:** «Abrir URL» desde Atajos abre
  Safari, que no comparte el almacenamiento con la web instalada. El esquema
  `webapp://` no está documentado y, en arranque en frío, ignora la ruta.
- **Widget propio (WidgetKit):** también sólo para apps nativas.

Lo que un atajo sí puede hacer, sin abrir nada y aun con el iPhone bloqueado
(«Ejecutar inmediatamente»), es **Obtener contenido de URL**. Y FlowTracker ya
tiene un servidor (el Worker con D1) y cuentas con correo.

## Decisión

1. **Un buzón por cuenta en el Worker.** `POST /api/sync/v1/capture` recibe un
   gasto propuesto con una **clave del buzón** (`fta_…`, 256 bits). El
   servidor guarda el hash de la clave, nunca la clave. Crear otra clave
   invalida la anterior; apagarla corta la entrada.
2. **La clave sólo escribe en el buzón** y lee la lista de un toque. No es una
   sesión: no abre `/accounts/*`. Va pegada dentro de atajos que se respaldan
   y se comparten sin pensarlo, así que vale lo mínimo.
3. **Nada se anota solo.** Lo que llega es una propuesta. La app la muestra en
   Inicio › Por revisar › «Por anotar», con el pago y la categoría
   deducidos (nombre de la tarjeta de Wallet, medio de Cuentas y medios,
   reglas de categoría), y la persona toca Anotar o Descartar. Razón: el
   disparador de Wallet tiene reportes de llegar tarde y de dispararse con
   pagos rechazados; un gasto falso en el libro mueve saldos y proyecciones.
   *Enmienda del 2026-12-22, dónde se confirma:* Gonzalo pidió que en Inicio lo
   primero siga siendo el dinero disponible. Ahí queda sólo una franja («4
   movimientos por anotar», que desaparece sin pendientes) y se confirma en su
   propia vista, Movimientos › Por anotar: Listos, Por completar, Posibles
   repetidos y Registrados.
4. **Al anotar: validar, escribir en el libro y, cuando ya no se pueda
   deshacer, borrar del buzón.** El detalle está en el punto 11.
5. **La lista de un toque la sube la app.** Las categorías más usadas en 120
   días, como etiquetas «emoji nombre». El atajo «Gasto rápido» la lee con la
   misma clave y la ofrece con «Elegir de la lista». El servidor no recibe
   ningún identificador del libro.
6. **El monto se valida dos veces.** El Worker rechaza lo que no es un monto
   positivo, para que el atajo muestre el motivo en el momento; la conversión
   exacta a céntimos la hace la app con `parseMoneyToMinor`, en la moneda de
   la cuenta o tarjeta elegida, y no mezcla monedas.

7. **Lo pone en marcha alguien sin experiencia, desde el iPhone.** Gonzalo,
   2026-12-20: «la app la usa alguien que no tiene idea de cómo manejar
   algunas herramientas». La clave va dentro de un **enlace personal**
   (`/capture/fta_…`), así que no hay encabezados que poner. Quien configura
   arma una vez los atajos **para compartir** (`npm run atajos:armar`, en la
   Mac): no llevan el enlace de nadie y lo **preguntan al agregarse**. Publica
   sus enlaces de iCloud en `src/account/atajosEnlaces.ts`. En Ajustes, la otra
   persona toca Activar y Agregar, que copia su enlace, y pega cuando Atajos lo
   pide. Lo técnico queda plegado en «Más opciones».
   *Enmienda del 2026-12-22:* en iOS 27 la automatización va dentro del atajo,
   así que «Pago con Apple Pay» trae la de Wallet y sólo hay que encenderla.
   Firmarlo pide macOS 27; en un iPhone llegó
   dentro del atajo y conectó; falta verlo con un pago real. La de Yape o Plin
   (al cerrar la app) sigue siendo a mano. Mientras falta un enlace de iCloud,
   Ajustes dice «Aún no disponible» y no manda a pedirlo a nadie.
   *Enmienda del 2026-12-22, lo que no es gasto:* al salir de Yape pudo entrar
   dinero o pasar entre cuentas propias. Eso llega por `/capture/fta_…/ingreso`
   y `/capture/fta_…/traslado`, y no como un campo del cuerpo, para que un
   servidor sin esas rutas conteste un error y nunca lo guarde como gasto. El
   buzón lo marca con `tipo`; al anotarlo es un ingreso o una transferencia, y
   no suma al total de gastos del mes.
   *Enmienda del 2026-12-22, la cuenta del medio:* el atajo sólo dice «Yape»; de
   qué cuenta sale lo pone la persona una vez (Cuentas y medios, o Anotar desde
   el iPhone) y gana a lo último que eligió. Sin cuenta puesta se pregunta, no
   se adivina.
   Los errores del atajo vuelven con `mensaje` en palabras simples, porque es
   lo que muestra su aviso.
8. **Constancias de Yape y Plin.** El atajo «Comprobante» manda el texto de
   la imagen (`texto`). El Worker saca monto, a quién, fecha, operación y
   medio, y descarta el texto: trae nombres y celulares que el gasto no
   necesita. La operación evita que la misma constancia entre dos veces.
   El lector prefiere la línea que dice monto o total, salta saldo y
   comisión, y tolera los errores comunes del reconocimiento de texto. Sus
   casos viven en `worker/relay/__tests__/constancias.test.js`, con datos
   inventados: cada constancia que se lea mal se agrega ahí antes de arreglar.
9. **La categoría propuesta tiene una base.** Sin categoría del atajo ni
   regla, la app usa la categoría más repetida en ese comercio el último año
   y, si no hay, una base de comercios comunes del Perú
   (`src/data/comercios.ts`). La base no nombra categorías: dice el tipo de
   comercio y busca la categoría de la persona por cómo suele llamarse. La
   fila avisa cuando la propuesta sale sólo de la base. Es una sugerencia: la
   persona la cambia, y con «Usar siempre» se vuelve una regla suya.
10. **Nombres y fijos.** Lo que llega todo en mayúsculas (Wallet) se muestra
    y se guarda con el nombre de la marca o sin sucursal ni ciudad; lo escrito
    por una persona no se toca. La regla de «Usar siempre» guarda la marca. Un
    gasto que se parece a un fijo pendiente de Plan (nombre o categoría, y
    monto a ±20 %) se ata con `recurringRuleId` y confirma esa fecha, salvo
    que la persona lo desmarque.
11. **Anotar sin perder ni duplicar.** El gasto se escribe PRIMERO en el
    libro, con el id `atajo-<id del buzón>`, y sigue en el buzón, oculto,
    mientras se pueda deshacer; se borra de ahí en la visita siguiente o
    pasados diez minutos. Así «Deshacer» devuelve la fila a «Por
    anotar», y al anotarla otra vez lleva el id `atajo-<id>~2`, porque el
    primero quedó en el libro como borrado. Un gasto borrado a mano desde
    Movimientos no vuelve. Sin red, el borrado se reintenta solo. Si dos
    aparatos anotan lo mismo, escriben el mismo id y la sincronización (LWW
    por id) deja uno. El servidor rechaza en la misma sentencia que inserta
    una segunda constancia con el mismo número de operación, aunque lleguen a
    la vez. Crear o apagar el enlace hace que la app vuelva a subir la lista
    de categorías del atajo.
12. **Frenos del servidor.** Más de 30 envíos en diez minutos por clave
    reciben 429, contados en la clave misma (no en lo pendiente, que la app
    vacía). Una fecha explícita en el futuro o de hace más de un año, y un
    monto con signo menos (una devolución de Wallet), se rechazan con un
    mensaje claro en vez de anotarse mal.
13. **El enlace y la contraseña van aparte.** Cambiar la contraseña o cerrar
    las otras sesiones no apaga el enlace: los atajos dejarían de funcionar
    sin que se sepa por qué. La app lo dice en Inicio y en Ajustes › Cuenta, y
    deja crear uno nuevo, apagarlo o dejarlo como está. La pregunta queda en
    el aparato donde se hizo el cambio.

13. **El total del mes, apagado al empezar** (ronda del 21 de diciembre).
    Encendido en Ajustes › Cuenta › Más opciones, el aviso del atajo dice
    cuánto va gastado en el periodo y el atajo «¿Cuánto llevo?»
    (`GET /capture/<clave>/total`) lo dice a pedido. La app sube el gasto del
    periodo por moneda (`resumenDelMes`, la misma cifra que el ritmo de gasto:
    `totals(...).expenseAccrualMinor`). El Worker no le suma lo que espera en
    el buzón (Gonzalo, 2026-12-22: hasta que él confirma, «es mejor no
    confirmar que haya habido un gasto como tal»). Es lo único que la clave deja LEER además de la lista de
    categorías: quien tenga el enlace ve el total. Por eso: empieza apagado
    (columna `summary` en NULL, migración 0009), la pantalla lo dice junto al
    interruptor, la app sólo sube el resumen si el servidor dice que está
    encendido, el servidor ignora lo que llegue con el total apagado, y crear
    un enlace nuevo lo apaga. Gonzalo no ha decidido si lo quiere; queda
    apagado hasta que él lo encienda.
14. **Cuotas al anotar con tarjeta.** La fila de un gasto con tarjeta de
    crédito pregunta en cuántas cuotas (las opciones del registro a mano). El
    plan sale de `installmentPlanOf`, el mismo cálculo del registro a mano,
    sin intereses; se agregan editando el gasto. El hilo de tarjetas y cuotas
    está cambiando ese cálculo: este punto lo usa tal cual y lo sigue.
15. **Camino corto para empezar.** Ajustes muestra tres pasos: copiar el
    enlace, agregar «Gasto rápido» y ponerlo en la pantalla de inicio. El
    comprobante y las automatizaciones van plegados en «Más formas de
    anotar»; el comando para armar los atajos sólo se ve en la app de
    escritorio de macOS (o al desarrollar).

## Consecuencias

- Hace falta **cuenta** (ADR-0010). Sin cuenta, la app no tiene a qué
  servidor preguntar; el registro rápido sigue igual que antes.
- Lo que llega queda **legible en el servidor** hasta que se anota o descarta,
  como los documentos de la cuenta. La limpieza diaria borra lo que tiene más
  de 60 días; borrar la cuenta borra el buzón. Tope de 300 pendientes.
- Migración nueva `0006_buzon_atajos.sql`. El flujo de publicación de `main`
  aplica las migraciones pendientes antes de desplegar el Worker.
- La app de escritorio sólo envía GET y POST al relay: cada borrado tiene su
  ruta `POST …/delete` además del `DELETE`.
- **Widget:** sin app nativa, el camino real es el widget de Atajos que lanza
  «Gasto rápido». Un widget propio exigiría envolver la app en una nativa
  (Swift o Capacitor), firmarla y distribuirla con una cuenta de Apple
  Developer. No se hace sin una decisión aparte.

## Fuera de esta decisión

- Leer los correos del banco por cada consumo o Plin.
