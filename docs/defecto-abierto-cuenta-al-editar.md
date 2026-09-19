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

## Dónde seguir

`TransactionDialog` siembra el estado en un `useEffect` con
`setAccountId(initialMovement?.accountId ?? accounts[0]?.id ?? "")`, y sólo hay
tres sitios que escriben `accountId` — ninguno lo pisa después. `selectedAccountId`
cae en `accounts[0]` cuando el id no está en la lista, pero la lista sí lo tiene.
Algo entre el `DisplayTx` que llega y el estado sembrado no cuadra, y ahí es donde
hay que mirar con un render instrumentado, no con mediciones desde la consola.

## Por qué no se reparó a ciegas

Una reparación defensiva —conservar la cuenta original cuando el usuario no toca
el selector— taparía el síntoma dejando viva la causa, y el mismo fallo volvería
por cualquier otro campo que el diálogo siembre igual. Vale más la reproducción
exacta que un parche que impida verlo.
