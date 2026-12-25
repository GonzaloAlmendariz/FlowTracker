---
paths:
  - "src/data/**"
  - "src/state/**"
---

# Datos y cálculos

- `SCHEMA_VERSION` se queda en 3. Un campo nuevo entra opcional en el esquema y lo completa
  `backfillDocument`. Subir el número detiene la sincronización sin avisar.
- Los montos son enteros en céntimos (`Minor`). Se escriben con `formatMoney`.
- Todo cambio de un libro pasa por `commit`, o por `commitAct` si toca dos libros: ahí se ponen
  las marcas que la sincronización necesita. No guardes un documento por otro camino.
- Una lista nueva que se sincroniza es un arreglo con `id` y `updatedAt` por fila. Dentro de
  `preferences`, dos personas que editan a la vez pierden una edición.

## Una sola función por pregunta

| Pregunta | Función |
| --- | --- |
| ¿Ya se pagó o llegó este fijo? | `confirmedRecurrenceDates`; las fechas omitidas están en `skippedDates` |
| ¿Qué sale de la cuenta hasta tal día? | `outlookEvents`, que suma la casa, los dólares y los fijos con tarjeta |
| ¿Qué límite hay este ciclo? | `groupLimitOn(doc, groupId, monthKey)`: el límite es del grupo, el mismo monto de Plan. Lo guardado en una categoría solo suma ahí |
| ¿Con qué se pagó? | `instrumentOf` |
| ¿En qué moneda se lee? | `moneyLens` |
| ¿Cuál es el acuerdo de la casa? | `householdAgreementsOf`; `householdSplitRule` es solo para leer libros viejos |

## Lo que suma y lo que no

- Un préstamo calcula su saldo, no lo guarda, y se resta del patrimonio.
- «Por cobrar» (`reimbursable`) se informa y no suma al patrimonio.
- Inversiones y bienes (`assets`) suman al patrimonio y nunca a lo disponible.
- Una transferencia no es gasto ni ingreso. `displayTransactions` la incluye solo si se pide.
- Con sueldo declarado, una compra con tarjeta sale del sueldo que la paga
  (`src/data/paymentCapacity.ts`). Sin sueldo rige `cardPaymentsAfter`.
- Un ajuste de saldo (`checkpoints` con `adjust`) no es gasto ni ingreso. Análisis lo muestra aparte
  con `balanceAdjustments`. En la casa no toca aportes ni devoluciones: solo «Empezar de cero» lo hace.

## Lo que no se toca

- `seededBefore20261222` está congelado. Las categorías de fábrica (`categorySeeds.ts`) solo
  llegan a perfiles nuevos.
- Las fotos de vouchers viven en el aparato (`attachments.ts`), fuera del libro.

`src/data/__tests__/invariants.test.ts` comprueba las sumas en 200 escenarios generados. Un
cálculo nuevo de dinero agrega ahí su invariante.
