# ADR-0017 — Juntas

- Estado: propuesto (2026-12-25). Lo acepta Gonzalo al unir el PR.
- Extiende: ADR-0008 (préstamos)

## Contexto

En una junta (pandero), un grupo aporta la misma cuota en cada fecha y en cada una alguien recibe el
pozo. Con lo que había, las cuotas quedaban como gasto y el pozo como ingreso, y los promedios, los
límites y Análisis mostraban dinero que nadie ganó ni gastó. Un ahorro no puede pasar a deuda, un
préstamo no guarda lo aportado antes y los fijos no tienen frecuencia quincenal.

## Decisión

- Una junta es un solo registro del libro personal. Su saldo se calcula: cuotas pagadas menos lo
  recibido. A favor suma en el patrimonio y por pagar suma en la deuda.
- Cuotas y pozo son transferencias con una cuenta (`LedgerRef` «junta»). Ni gasto ni ingreso. Solo es
  gasto otro descuento del grupo, o lo aportado y no recuperado al cerrar la junta.
- Una cuota descontada del pozo se anota en la entrega con su monto (`juntaDeducts`). No pasó por
  ninguna cuenta y no crea un movimiento. El monto se guarda porque puede ser solo el resto de una cuota
  pagada en parte: si se elimina ese pago, vuelve a estar pendiente.
- «Disponible» resta la cuota pendiente hasta pagarla o descontarla. El pozo no suma hasta registrarlo.
- «Monto por recibir» descuenta solo la cuota del turno. La pendiente ya se resta en «Disponible», y
  descontarla en los dos sitios la contaba dos veces.
- Una cuota pasada de fecha está pendiente, no vencida: no tiene interés ni va a «Por resolver».
- Lo anterior al registro (`openingPaid`, `openingPot`) no toca el saldo de las cuentas, que ya lo incluye.
- La casa no tiene juntas. Dos turnos en la misma junta se registran como dos.

## Consecuencias

- Lista nueva `juntas` en el libro, con `SCHEMA_VERSION` en 3. No cambia ningún dato guardado ni hay
  migración de D1.
- Un aparato con una versión anterior rechaza el libro personal desde la primera cuota o pozo: avisa que
  no se pudo actualizar, conserva lo suyo y deja de recibir y enviar ese libro. Al actualizarse se pone
  al día sin perder nada. Una junta que todavía no tiene cuotas ni pozo no lo detiene, pero ese aparato
  la quita de la cuenta al enviar: el actualizado la repone, salvo que cierre sesión antes. Hay que
  actualizar todos antes de registrar la primera junta.
- Dos aparatos sin conexión: la misma cuota o el mismo pozo anotado en los dos queda una vez, y dos partes
  distintas quedan las dos. Si uno cierra o retira la junta mientras el otro registra un movimiento, la
  junta queda abierta con su saldo (`src/sync/reparar.ts`).
- Con cuotas o pozo registrados, la cuota y las fechas ya no cambian. Se corrige eliminando el registro.
