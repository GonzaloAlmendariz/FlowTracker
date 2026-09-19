# ABIERTO · Editar un gasto le cambia la cuenta de pago

Medido el 2026-09-19. **No es del hogar: afecta a cualquier gasto de débito, en
cualquier perfil.** Es el defecto más grave encontrado en la sesión y queda sin
reparar porque no tengo la causa cerrada.

## Reproducción

1. Perfil personal con varias cuentas (la demo completa sirve).
2. Un gasto pagado con una cuenta que **no sea la primera de la lista** — en la
   demo, «Regalo de cumpleaños», S/ 85, pagado en **Efectivo** (`acc-cash`).
3. Gastos → editar esa fila.
4. El selector «Pagado con» muestra **«Cuenta sueldo · BCP»**, no Efectivo.
5. Cambiar sólo la descripción y Guardar.
6. El movimiento queda con `accountId: "acc-bank"`.

Comprobado sobre el dato guardado en `localStorage`, no sobre el DOM.

## Consecuencia

Editar la nota de un gasto en efectivo lo convierte en un gasto de la cuenta
sueldo. **Dos saldos quedan falseados y nada lo avisa.** En el perfil compartido
saca además el gasto de la caja y rompe su invariante de valer cero.

## Lo descartado, con su medición

| Hipótesis | Resultado |
| --- | --- |
| El dato no llega a la pantalla | **Descartada.** Prueba nueva en `display.test.ts`: un gasto de débito conserva su `accountId`. |
| La cuenta no está entre las opciones | **Descartada.** El selector ofrece `acc:acc-cash`. |
| Es la vista combinada de monedas | **Descartada.** Falla igual con la vista apagada. |
| El `<select>` nativo oculto engaña a la medición | **Descartada.** El control visible muestra «Cuenta sueldo» y el dato guardado lo confirma. |

## Acotado con el render instrumentado (2026-09-19, segunda ronda)

**La condición es más estrecha de lo que dije primero.** No es «cualquier gasto de
débito»: es **un gasto que trae `paymentMedium`**, el medio heredado. Un gasto en
efectivo creado hoy desde el diálogo —que no lleva `paymentMedium`— se edita bien
y conserva su cuenta. El mismo gasto con `paymentMedium: "cash"` la pierde.

Eso incluye **todos los movimientos anteriores a `PaymentInstrument`**, que son
los que ya están en cualquier libro con historia.

Instrumentando el efecto y el render por separado:

| Punto de medida | `accountId` |
| --- | --- |
| Dentro del `useEffect` que siembra | `"acc-cash"` — correcto |
| En el render siguiente | **`""`** — vacío |
| `selectedAccountId` derivado | `"acc-bank"` — la primera de la lista |

Así que el efecto siembra bien y **algo vacía el estado entre el efecto y el
render**. Sólo hay un `useEffect` en todo el componente, así que no es otro
efecto: queda el `onChange` del `Select` de «Pagado con» (línea ~410), cuyo
`setAccountId(value.slice(4))` produce exactamente `""` si llega con un valor
vacío. Esa es la hipótesis a falsar primero.

## Dónde seguir

Comprobar si el `Select` de «Pagado con» emite `onChange` al montarse —o al
sembrarse el medio— con un valor vacío. Si lo hace, `setAccountId("".slice(4))`
deja el estado en `""` y todo lo demás se explica. La reparación no sería añadir
una defensa en el diálogo sino que ese control no emita un cambio que nadie hizo.

## Por qué no se reparó a ciegas

Una reparación defensiva —conservar la cuenta original cuando el usuario no toca
el selector— taparía el síntoma dejando viva la causa, y el mismo fallo volvería
por cualquier otro campo que el diálogo siembre igual. Vale más la reproducción
exacta que un parche que impida verlo.
