# ADR-0015 — Avisos con la app cerrada

- Estado: propuesto (2026-12-25). Lo acepta Gonzalo al unir el PR.
- Extiende: ADR-0010 (cuentas) y ADR-0014 (aviso de devolución)

## Contexto

«Con la app cerrada» solo servía en Chrome o Edge con la app instalada. En el iPhone, una devolución
por aceptar o un pago por vencer se veían recién al abrir FlowTracker. Safari entrega avisos de un
servidor desde iOS 16.4 si la app está en la pantalla de inicio y la persona lo permite.

## Decisión

- El Worker manda los avisos por Web Push, con WebCrypto y sin dependencias nuevas. Van cifrados
  para cada aparato: Apple o Google los entregan y no pueden leerlos.
- «Devolución por aceptar» sale cuando la persona que la registró sube la casa, una sola vez.
- Los pagos por vencer salen juntos, en un aviso al día como máximo, a las 9:00 a. m. de Lima.
- Ningún aviso lleva montos, porque se lee con el teléfono bloqueado.
- Qué pagos se avisan y desde qué día lo calcula la app con las mismas funciones de Plan. Sube
  nombre y fechas de los 35 días siguientes. El servidor no repite ese cálculo.
- La lista la sube cualquier aparato de la cuenta, para que pagar desde la PC retire el aviso del
  iPhone. Sin un aparato con avisos no se guarda.
- La llave del servidor se crea sola y vive en D1. El repositorio es público y no la nombra.
- Un aparato recibe avisos mientras dure su sesión. Cerrarla, también desde otro aparato, los corta.

## Consecuencias

- Migración `0010_avisos.sql`: cuatro tablas nuevas. No toca ningún libro.
- Una segunda tarea programada. `scripts/completar-crons.mjs` la agrega al publicar.
- Después de 35 días sin abrir la app dejan de salir avisos de pagos.
- Un pago registrado sin señal en un aparato se puede avisar igual en otro.
- Si se pierde la llave de D1, cada aparato se inscribe de nuevo al abrir la app.
- Sin cuenta, y en la app de escritorio, los avisos siguen como antes.
