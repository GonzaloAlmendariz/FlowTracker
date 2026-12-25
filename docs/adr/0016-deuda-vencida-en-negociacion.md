# ADR-0016 — Deuda vencida en negociación

- Estado: propuesto (2026-12-25). Lo acepta Gonzalo al unir el PR.
- Extiende: ADR-0013 (acuerdos por deuda vencida)

## Contexto

«Disponible» restaba hoy todo lo vencido de una tarjeta. Con meses sin pagar, el banco exige un monto
que la persona no va a pagar de una vez: la app mostraba un faltante enorme y la cifra dejaba de servir
para el día a día. Pero un atraso corto, que se piensa pagar ya, sí tiene que restarse: sacarlo haría
creer que sobra dinero.

## Decisión

1. **Lo decide la persona, no los meses de atraso.** La tarjeta con deuda vencida tiene el interruptor
   «En negociación». Apagado, todo atraso se resta, como siempre. Con un plazo automático, «Disponible»
   subiría solo de un día para otro.
2. **Encendido, lo vencido va aparte** y a la vista en Inicio, Deudas, Plan › Próximos y Análisis ›
   Fechas. No se resta de «Disponible», «Capacidad de pago» ni las proyecciones, no suma en «A pagar» y
   no se avisa ni se lista como pendiente. Sigue siendo deuda: el total y el patrimonio no cambian.
3. **Lo que aún no vence se sigue restando** en su fecha y se sigue avisando. Si vence sin pago, pasa
   aparte con lo demás.
4. **Termina sola.** `negotiatingSince` guarda el día en que se encendió. Al pagarse lo que ya estaba
   vencido ese día, un atraso nuevo se vuelve a restar. «Registrar acuerdo» pasa la deuda al acuerdo
   y se resta solo cada cuota; la marca se quita, salvo que la otra moneda siga vencida.
5. **Un pago a esa deuda sí sale de la cuenta**, también si se anota para después.

El campo es opcional: `SCHEMA_VERSION` sigue en 3 y no hay migración.

## Límites

- Vale para tarjetas. Las cuotas vencidas de un préstamo se siguen restando.
- La marca es de la tarjeta entera, con sus dos monedas.
- Un aparato con la versión anterior conserva la marca, pero sigue restando la deuda.
