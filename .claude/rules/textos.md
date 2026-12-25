---
paths:
  - "src/components/**/*.tsx"
  - "src/routes/**/*.tsx"
  - "src/account/**/*.tsx"
  - "src/App.tsx"
  - "src/data/figures.ts"
  - "src/lib/guidance.ts"
  - "src/state/display.ts"
  - "src/state/views.ts"
  - "worker/relay/mail.js"
---

# Textos que ve la persona

La app la usa gente que no sabe de apps ni de contabilidad. Escribe como el estado de cuenta
de un banco: nombres cortos y exactos.

| En vez de | Escribe |
| --- | --- |
| plata | dinero |
| tienes S/ 200 | dispones de S/ 200 |
| queda, quedan | Saldo |
| falta, faltan (de un monto) | Pendiente, o Saldo negativo |
| te pasas, pasado | exceso, superado |
| cabe, alcanza | dentro de tu Capacidad de pago, o la supera |
| en efectivo (si está en el banco) | en tus cuentas; «efectivo» son solo billetes |
| La primera se paga | Primera cuota |
| Cuánto te devolvieron | Monto devuelto |
| En qué se fue | Gastos por subcategoría |
| grupo («Día a día») | categoría |
| categoría («Comer fuera») | subcategoría |
| Lo tuyo | Gasto personal |
| Listo: gasto guardado | Gasto guardado |
| meta, metas | ahorro (la sección es «Ahorro»); «Monto objetivo», «Fecha objetivo» |
| abono a la casa | Aporte a la casa; «Depósito» es solo el del día acordado |
| libro (en pantalla) | perfil |
| anotar un gasto | registrar; «Anotar» y «Por anotar» son solo los del iPhone |
| recurrente, flexible | fijo, variable |
| ¿Qué sabes del costo? (rótulo) | Dato del costo |
| laptop | computadora |
| Saldo más bajo (en «Tu ciclo») | Saldo después de tus pagos |

Cada acción tiene una sola palabra, y la pregunta usa la misma que el botón:

| Acción | Cuándo | Ejemplos |
| --- | --- | --- |
| Eliminar | el registro deja de contar | gasto, ingreso, transferencia, reembolso, aporte, comentario, ahorro |
| Retirar | deja de usarse y su historial se conserva | tarjeta, préstamo, categoría, partida, gasto fijo, regla |
| Quitar | sale de una selección, sin tocar registros | filtro, foto, límite, reparto |
| Descartar | nunca llegó a registrarse | pago del iPhone, borrador |

«Borrar» es solo de la cuenta de la persona y las copias de este aparato. Una cuenta de dinero se
«archiva», porque se puede reabrir, y ya archivada se «elimina» si no tiene movimientos. Un acuerdo sin pagos se «anula».
Un préstamo sin pagos se «elimina»; uno pagado se «retira». «Retirar» con un monto es sacar
dinero, y por eso el ahorro se «elimina».

- Una cifra lleva el nombre de `FIGURES` (`src/data/figures.ts`). Dos cifras distintas no
  comparten nombre: «De los ingresos al ahorro» (Análisis) no es «Capacidad de ahorro» (Inicio).
- En el código los nombres son otros: `categoryGroups` es la categoría que ve la persona y `categories`,
  la subcategoría. Un movimiento que no tiene ninguna dice «Sin categoría».
- Sin «;», «—», «·», «…» ni mayúsculas sostenidas en rótulos, opciones y frases: van dos oraciones o una coma.
  El «·» queda solo en renglones de datos. En pantalla se cita con comillas rectas.
- Un nombre nuevo se propone con dos o tres opciones antes de construir.
- Una ayuda va solo si el control tiene una consecuencia que no se ve.
- `src/__tests__/palabras-simples.test.ts` cuida las palabras de esta lista que se pueden
  buscar. Si Gonzalo corrige una nueva, súmala a la tabla y a la prueba en el mismo cambio.
