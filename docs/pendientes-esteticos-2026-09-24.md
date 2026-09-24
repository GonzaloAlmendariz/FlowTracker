# Pendientes estéticos — 2026-09-24

Del recorrido en el navegador (escritorio 1440, teléfono 390, teléfono en oscuro) con la
demo, después de mezclar PR #4 y #5. Gonzalo los dejó para después. El 2026-09-24, con la
prioridad en el teléfono, se resolvieron 2, 5, 6 y 7 (marcados abajo); quedan 1, 3, 4 y 8.

1. **Inicio › Resumen en escritorio desbalanceado.** El carrusel ocupa la columna izquierda y
   deja ~500 px vacíos debajo; la derecha concentra todo. Las flechas ↑/↓ verticales del
   carrusel se sienten raras en escritorio.
2. ✅ **«Neto» y «Deuda» dicen cosas distintas en dos pantallas.** Inicio: «Neto» = lo que tienes
   − lo que debes (S/ 3,523 en la demo); Cuentas: «Patrimonio neto» incluye más (S/ 4,423).
   Inicio «Debes» incluye préstamos (S/ 20,741); Deudas «Deuda total · PEN» son sólo tarjetas
   (S/ 1,696). Renombrar o alinear.
   *Hecho:* Inicio dice «En tus cuentas · Tarjetas y préstamos · Cuentas menos deudas»;
   «Patrimonio neto» queda para la cifra completa (Cuentas y su gráfico, cuya nota ahora
   nombra inversiones y bienes); Deudas dice «Deuda en tarjetas · PEN»; «Deuda total» es
   siempre tarjetas + préstamos. «Neto» del gráfico de flujo pasa a «Diferencia».
3. **Modo oscuro sin terminar en el carrusel**: la tarjeta sigue clara y encandila.
4. **Movimientos en el teléfono cargado**: tres filas de chips (alcance, filtros,
   seleccionar, cuentas) antes del primer gasto. Una sola fila; el filtro por cuenta dentro de
   «Filtros». En escritorio, editar/borrar podrían aparecer al pasar el cursor.
5. ✅ **Inicio › Calendario**: las tarjetas «Ingresos/Gastos» usan otra tipografía (más gruesa) y
   otra altura que «Fijo/Variable».
   *Hecho:* la franja usa el largo de su cifra más larga para las cuatro (`fitChars`) y la
   fila del rótulo tiene alto fijo.
6. ✅ **«Hasta tu próximo sueldo»**: la frase de conclusión en negrita grande compite con la cifra;
   el gráfico no tiene escala ni línea del cero; en el teléfono el «+» flotante tapa el
   enlace «Calendario».
   *Hecho:* la frase es texto de apoyo (peso normal); el gráfico es el mismo del Calendario,
   con escala, línea del cero y título; el enlace al Calendario baja al pie, a la izquierda.
7. ✅ **Plan › Presupuesto**: la barra fantasma «por llegar» confunde, y «S/ 0.00 al 24 ago.» se
   repite en cada fila.
   *Hecho:* el tramo pendiente es rayado y el texto «S/ X fijo por pagar» lleva la misma
   muestra; Plan ya no compara con el ciclo pasado (su referencia es el presupuesto).
8. **Detalles**: «Cuentas y me…» cortado en el menú lateral; en Cuentas, «Mover dinero» es una
   barra sola que parece una tarjeta vacía.
