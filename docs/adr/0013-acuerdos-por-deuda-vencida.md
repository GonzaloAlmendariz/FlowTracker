# ADR-0013 — Acuerdos por deuda vencida

- Estado: propuesto (2026-12-22)
- Extiende: ADR-0008 (préstamos)

## Contexto

Una tarjeta con meses sin pagar suele terminar en una refinanciación en cuotas o en un pago único
con descuento. Anotar la refinanciación como préstamo contaba la deuda dos veces, y el descuento no
tenía dónde ir. Además, una deuda que ya estaba vencida al registrarla salía «por pagar el mes que viene».

## Decisión

1. **El acuerdo es un `Loan` con `agreement`.** Sus fechas y montos son los del papel (`dues`), no una
   cuota repetida. La app no calcula cuotas, no propone descuentos y no estima la calificación en la SBS.
2. **La deuda pasa en un solo guardado.** Una transferencia préstamo → tarjeta por tarjeta incluida
   (`isDebtMove`) la deja en cero. No toca ninguna cuenta y no cuenta como pago de tarjeta. Sólo se
   deshace anulando el acuerdo, y sólo si no tiene pagos.
3. **El descuento de un pago único se reconoce al completar el pago**, no al firmar: hasta entonces se
   debe el saldo entero. No es ingreso ni dinero disponible. En cuotas, el saldo es el total del
   cronograma desde la firma, así que los intereses pactados bajan el patrimonio ese día.
4. **Etapas.** Un incumplimiento o un acuerdo nuevo agrega una etapa con el saldo que diga el banco.
   Los saldos pasados no cambian y lo pagado antes no se descuenta otra vez.
5. **Una moneda por acuerdo.** Una tarjeta con soles y dólares lleva dos.
6. **`openingOverdue`** (tarjeta, punto de partida de tarjeta y préstamo) dice qué parte de la deuda
   declarada ya estaba vencida y desde cuándo. Es parte de la deuda, no se suma.

Todos los campos son opcionales: `SCHEMA_VERSION` sigue en 3 y no hay migración.

## Límites

- Un aparato con una versión anterior rechaza un libro que tenga un acuerdo, porque no conoce la
  transferencia préstamo → tarjeta. Los dos aparatos tienen que estar actualizados.
- La fecha del acuerdo no puede ser anterior al último «Ajustar deuda a hoy» de la tarjeta ni a un pago o
  devolución posterior: la deuda se contaría dos veces.
- Entra toda la deuda de la tarjeta en esa moneda, no una parte.
- Un movimiento anterior al acuerdo no se elimina ni se baja mientras el acuerdo exista: su deuda ya pasó
  y la tarjeta quedaría con un saldo a favor falso. La nota y la categoría sí se corrigen.
- Los documentos adjuntos quedan sólo en el aparato, como los vouchers.
- Se registra la constancia de no adeudo, pero no hay aviso si el acreedor se demora.
