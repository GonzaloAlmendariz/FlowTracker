---
paths:
  - "src/sync/**"
  - "src/account/**"
  - "src/data/house*.ts"
  - "src/data/ownership.ts"
  - "src/components/House*.tsx"
  - "worker/**"
---

# La casa, la cuenta y la sincronización

## La casa (ADR-0009)

- El libro de la casa nombra personas con `profileId`. Nunca nombra una cuenta, una tarjeta ni
  un Yape de alguien: eso vive en el libro personal de quien pagó.
- Un gasto de la casa que alguien adelanta y un aporte tocan dos libros. Se registren desde donde
  se registren, `commitAct` escribe los dos juntos. Desde la casa, cada persona registra solo
  su propio aporte.
- En la casa, el adelanto pasa por la caja (`liquidity: "caja"`), que siempre queda en cero. En
  el libro personal, con débito o Yape es una transferencia; con tarjeta es un gasto con
  `advanceFor`.
- La posición entre las dos personas es acumulada y cierra con: suma de posiciones = cuenta
  común + caja.
- Una devolución puede decir qué gasto devuelve (`returnOf`, el `linkId` del gasto). Si es una
  compra suelta, no paga la cuota pendiente y el siguiente depósito deja de descontarla. Se
  registra desde Transferencia, Cuentas o Aportes, y las tres escriben lo mismo.
- Un reembolso de un contacto deja un aviso en `refundNotices` del libro de la casa: gasto, monto y
  fecha, sin cuenta (ADR-0014). Quien devolvió lo acepta y recién ahí se escribe su gasto, en su
  libro. Lo escribe solo el store, con los dos libros en un acto.
- «Pagado con» en la casa ofrece la cuenta común y los medios de quien registra, leídos de su
  libro en ese aparato (`src/state/mediosPropios.ts`). El gasto se guarda como adelanto.
- Lo que alguien paga en compras de la casa por encima de su parte pasa al depósito siguiente
  hasta terminarse (`carryOutMinor`, desde el ciclo que abre el 25-dic-2026). Un depósito mayor
  al previsto no: se queda en la cuenta común.
- El monto de una partida y el porcentaje de cada persona valen desde un ciclo (`onlyThisCycle`,
  `onwardMinor`, `shareUntil`) y se escriben solo con `src/state/houseVigencia.ts`. Un ciclo
  cerrado no cambia. Apagar una partida vale solo en su ciclo y retirarla termina el fijo.
- Lo previsto para un fijo en un ciclo sale de `plannedAmountOf`, no de `rule.amountMinor`.
- «Depósito previsto» sale siempre de `nextDeposits`, y lo de ciclos anteriores, de `houseFund`.
- El saldo de un ciclo cerrado (`houseSaldo`, «Saldo de enero») se conserva si nadie elige otra
  cosa. Descontarlo guarda `saldoCredit` en el acuerdo de cada persona; pasarlo a Ahorro, una
  transferencia con `saldoOf`, que manda si dos aparatos eligieron distinto. Lo escribe solo
  `src/state/houseSaldo.ts`. «Excedente» es lo que una persona pagó de más, no el saldo de la casa.
- El tope de una persona es un techo, no una cuota.
- Quien acepta una invitación participa desde ese momento (`joinedOn`, `joinedAt` en su acuerdo).
  Quiénes participan de un gasto sale de `presentIn` y de una cuota, de `cuotaPeople`. Sin fecha, desde el inicio.
- Lo que a alguien le toca depositar se llama «Depósito previsto» y lleva su fecha. Nunca «Falta».
- Lo nuevo del Ciclo entra en una de sus cuatro tarjetas o en una hoja, no como una tarjeta más.
- En «Aportes y gastos» (`src/data/houseFlow.ts`), el espacio entre las dos líneas es siempre el
  saldo de la cuenta común de ese día.
- Con tres o más personas no se ha probado nada.

## Dos aparatos a la vez

- Los libros se funden campo por campo (`src/sync/camposMarcados.ts`), se repara lo que junto no
  cuadra (`reparar.ts`) y el libro personal sigue a la casa (`household/alinear.ts`).
- Una lista o un mapa donde dos aparatos pueden agregar a la vez va en `LISTAS` (o en `HECHOS`,
  si cada entrada tiene id): sin eso viaja entera y se pierde lo de uno.
- Un cambio en cualquiera de esos pasos se prueba con dos copias de la app:
  `npx vitest run src/sync/__tests__/dos-aparatos`.
- El código de emparejar aparatos rechaza un perfil compartido a propósito.

## Cuenta y servidor

- Hay dos caminos con reglas de privacidad distintas. Las tablas `account_*` guardan documentos
  que el servidor puede leer (ADR-0010); las del relay guardan sobres cifrados (ADR-0006). No los
  mezcles ni «mejores» uno copiando al otro.
- Una migración es un archivo nuevo con el número siguiente en `worker/migrations/`. Se aplica
  sola al publicar y no se deshace. Tiene que servir también con la versión anterior de la app:
  un teléfono sigue con ella hasta que la persona cierra y vuelve a abrir.
- Antes de borrar lo de otra cuenta en un aparato se pregunta, si algo no tiene copia
  (`sinSubirAqui`, `OtraCuentaSinCopia`). La entrada nunca muestra el correo completo ni montos.
- Los avisos con la app cerrada los manda el servidor (ADR-0015): sin montos, porque se leen con el
  teléfono bloqueado, y sin repetirse. Un pago sale en el aviso único de las 9:00 a. m. y lo
  calcula la app (`agendaDeAvisos`), no el servidor.
- Las fotos de vouchers no se suben al servidor. La app solo indica que no tienen copia.
- `wrangler.jsonc` y `.dev.vars` no van a Git.
