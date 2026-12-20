# Registrar gastos desde Atajos del iPhone

Tres atajos dejan tus gastos en FlowTracker sin abrir la app. Llegan a
**Inicio › Por revisar › Llegó del iPhone**, ya con su tarjeta o cuenta y,
si se pudo saber, su categoría. Ahí tocas **Anotar** o **Descartar**. Nada
se anota solo.

Necesitas usar FlowTracker con tu cuenta de correo (Ajustes › Cuenta). La
decisión y su porqué están en `docs/adr/0012-buzon-de-atajos.md`.

Los nombres de las acciones pueden variar un poco según la versión de iOS.
En iOS 26 el disparador de pagos se llama **Wallet**; antes se llamaba
**Transacción**.

## 0. La clave del buzón

1. En FlowTracker: **Ajustes › Cuenta › Atajos del iPhone › Crear clave para Atajos**.
2. Copia la **dirección** y la **clave**. La clave se muestra una sola vez.
3. Si pierdes la clave, o compartiste un atajo que la lleva, toca
   **Crear otra clave**: la anterior deja de servir al instante.

En lo que sigue, `DIRECCIÓN` es la dirección copiada (termina en
`/api/sync/v1/capture`) y `CLAVE` es la clave (empieza con `fta_`).

## 1. Apple Pay, sin tocar nada

En la app Atajos: **Automatización › Nueva automatización › Wallet**.

1. Elige las tarjetas que quieres seguir y deja **Ejecutar inmediatamente**.
2. Agrega la acción **Obtener contenido de URL**:
   - URL: `DIRECCIÓN`
   - Método: **POST**
   - Encabezados: `Authorization` con el valor `Bearer CLAVE` (con el espacio).
   - Cuerpo de la solicitud: **JSON**, con estos campos de tipo **Texto**
     (los nombres de las variables de Wallet pueden variar un poco: son el
     monto, el comercio y la tarjeta del pago):
     - `monto`: la variable **Entrada del atajo › Importe**
     - `comercio`: **Entrada del atajo › Comercio**
     - `tarjeta`: **Entrada del atajo › Tarjeta o pase**
3. (Opcional) **Obtener valor de diccionario** `mensaje` y luego
   **Mostrar notificación** con ese valor, para ver que llegó.

La primera vez iOS pregunta si el atajo puede conectarse a tu servidor:
elige **Permitir siempre**.

Si el nombre de la tarjeta en Wallet se parece al de tu tarjeta o cuenta en
FlowTracker («BCP Visa» y «Visa BCP Signature»), la fila ya viene con ella.
Si además tienes una regla de categoría para ese comercio (Plan › Categorías
› Reglas), viene con la categoría puesta.

## 2. «Gasto rápido»: tus rubros a un toque

Este atajo es el que usan el widget y las automatizaciones de Yape y Plin.
Crea un atajo nuevo llamado **Gasto rápido**:

1. **Obtener contenido de URL**: `DIRECCIÓN/categories`, método **GET**, con
   el mismo encabezado `Authorization: Bearer CLAVE`.
2. **Obtener valor de diccionario** `categorias` de lo anterior.
3. **Elegir de la lista** con ese valor. Pregunta: «¿En qué?».
4. **Solicitar entrada** de tipo **Número**. Pregunta: «¿Cuánto?».
5. **Obtener contenido de URL**: `DIRECCIÓN`, método **POST**, mismo
   encabezado, cuerpo **JSON** con:
   - `monto`: la entrada solicitada
   - `categoria`: el elemento elegido
   - `medio`: **Entrada del atajo** (así sabe si vino de Yape o de Plin)
6. (Opcional) **Mostrar notificación** con el valor `mensaje`.

En los detalles del atajo, activa **Recibir entrada de: Texto** y elige que,
si no hay entrada, **continúe**.

La lista la arma FlowTracker con tus categorías más usadas de los últimos
cuatro meses y la actualiza sola cuando abres la app.

## 3. Al cerrar Yape o Plin

**Automatización › Nueva automatización › App**:

1. Elige **Yape** y marca **Se cierra**. Deja **Ejecutar inmediatamente**.
2. Agrega **Ejecutar atajo › Gasto rápido** con la entrada de texto `Yape`.
3. Repite con **Plin** (o la app de tu banco), con la entrada `Plin`.

Al salir de Yape te pregunta en qué y cuánto. Si no pagaste nada, toca
**Cancelar** y no se manda nada.

FlowTracker busca un medio llamado igual en **Cuentas y medios › Medios** y
anota el gasto en la cuenta de la que sale.

## 4. El widget

En la pantalla de inicio: mantén presionado › **Editar › Agregar widget ›
Atajos**, y elige **Gasto rápido**. Un toque y te pregunta en qué y cuánto.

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
| `fecha` | no | `AAAA-MM-DD`. Sin ella, vale el día y la hora de llegada |

Respuestas: `201` con `mensaje` si llegó; `400` con el motivo si el monto u
otro campo no se entiende; `401` si la clave ya no sirve; `429` si el buzón
tiene 300 gastos sin revisar.

Para probar sin iPhone:

```bash
curl -X POST "DIRECCIÓN" \
  -H "Authorization: Bearer CLAVE" \
  -H "Content-Type: application/json" \
  -d '{"monto":"S/ 12.50","comercio":"Tambo","tarjeta":"BCP Visa"}'
```

## Lo que la app aprende de ti

- **Con qué pagaste:** si cambias la tarjeta o la cuenta de un gasto que dijo
  «BCP Visa», la próxima vez que llegue «BCP Visa» viene con lo que elegiste.
  Se recuerda en cada aparato.
- **En qué categoría:** al anotar un gasto con comercio, la fila ofrece
  «Siempre esta categoría para el comercio». Marcado, crea una regla en Plan ›
  Categorías y los siguientes de ese comercio llegan ya clasificados.
- **Repetidos:** si el mismo gasto llega dos veces en menos de dos minutos, el
  buzón lo guarda una sola vez. Si el libro ya tiene un gasto igual (mismo
  monto, día cercano, mismo pago o comercio), la fila lo avisa y «Anotar
  todos» lo deja para que lo decidas tú. Dos compras idénticas en el mismo
  comercio en menos de dos minutos se juntan en una: anota la otra a mano.

## Si algo no funciona

| Lo que ves | Qué hacer |
| --- | --- |
| El atajo dice «Esa clave del buzón ya no sirve» | Se creó otra clave o se apagó el buzón. Crea una en Ajustes › Cuenta y pégala en tus atajos. |
| «No entendí el monto» | El monto llegó vacío o con letras. Revisa que el campo `monto` use la variable del importe o la entrada del número. |
| «El buzón está lleno» | Hay 300 gastos sin revisar. Abre FlowTracker y anótalos o descártalos. |
| El atajo de Apple Pay no corre | Revisa que la automatización esté en **Ejecutar inmediatamente** y que la tarjeta esté marcada. Wallet a veces no avisa; ese gasto se anota a mano. |
| No aparece nada en Inicio | Entra a tu cuenta en FlowTracker y abre Inicio con conexión. El bloque sólo se ve en tu perfil personal, no en el de la casa. |
| La fila no trae la tarjeta | El nombre de Wallet no se parece al de FlowTracker. Elígela una vez y la próxima vendrá sola. |
| «Ya se anotó o se descartó desde otro aparato» | Lo anotaste en otro teléfono o en la laptop. No hay que hacer nada. |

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

- **Leer la constancia de Yape o Plin:** compartir la captura a un atajo que
  use **Extraer texto de la imagen** y mande monto y destinatario. El buzón
  ya lo acepta; falta armar y probar el atajo con capturas reales.
- **Correos del banco:** leer el aviso de cada Plin o consumo. Pide conectar
  el correo y decidir qué banco, así que queda para después.
