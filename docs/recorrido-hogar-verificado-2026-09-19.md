# Los tres actos del hogar, recorridos de punta a punta

Verificado en el navegador el 2026-09-19 sobre el escenario real: casa con sus
propias categorías (Alquiler, Comida, Antonia, Limpieza), perfil personal con las
suyas (Vivienda, Alimentación, Recibos) —**sin un solo id en común**— y Renzo con
tope de 500.

Esa divergencia es la condición que importa: con las categorías semilla que trae
un perfil nuevo, todo pasa sin probar nada (ver `docs/` y las pruebas del store).

## Acto 1 · Gasto de la casa

| Medio | Libro de la casa | Libro personal | Se lee en Gastos |
| --- | --- | --- | --- |
| **Débito** S/ 180 | gasto en «Comida», `paidBy` + reposición de la caja | transferencia Cuenta sueldo → caja, con `forHousehold` | Mercado de la semana · **Comida** · Para la casa · Cuenta sueldo |
| **Tarjeta** S/ 88 | gasto en «Antonia», `paidBy` + reposición | gasto `credit` en la Visa, `advanceFor` + `forHousehold` | Comida de Antonia · **Antonia** · Para la casa · Flexible · Crédito · Visa Signature |

La asimetría del ADR-0009 se sostiene: con débito la plata sale hoy, con tarjeta
sube la deuda y no sale nada.

Dos defectos encontrados y reparados aquí:

1. **Con débito era imposible registrar** (`5587526`): la pantalla mandaba al libro
   compartido un id de categoría del libro personal.
2. **Con tarjeta se perdía el tipo** (`9785e5c`): la fila leía `type === "household"`,
   que sólo lleva la pierna de débito.

## Acto 2 · Aporte

S/ 500 desde Cuenta sueldo. En el libro personal, transferencia a la cuenta común;
en el libro de la casa, transferencia **desde el handle del miembro** (`{id: "yo",
profileId: "yo"}`), no desde la cuenta. ADR-0005 L46 respetado: la casa no ve de
dónde salió.

## Acto 3 · Devolución

S/ 437 de la cuenta común a Cuenta sueldo. El formulario ofrece primero las
tarjetas, que es lo correcto cuando el adelanto las cargó.

## La aritmética, paso a paso

| Momento | Casa | Gonzalo puso | le toca | posición | Renzo puso | le toca | posición | Cuenta común |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Base | 2.439 | 1.876 | 1.939 | −63 | 563 | 500 | +63 | 1.800 |
| +gastos (180+88) | 2.707 | 2.144 | 2.207 | −63 | 563 | 500 | +63 | 1.800 |
| +aporte 500 | 2.707 | 2.644 | 2.207 | **+437** | 563 | 500 | +63 | 2.300 |
| −devolución 437 | 2.707 | 2.644 | 2.207 | **al día** | 563 | 500 | +63 | 1.863 |

El tope se respeta en todos los pasos (Renzo nunca pasa de 500), la suma de
posiciones cierra contra la caja y la cuenta común, y la voz es la correcta: la
casa debe a sus miembros, nunca un miembro al otro.
