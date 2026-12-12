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

---

# Otros flujos recorridos el mismo día

## Préstamos · la invariante que nadie mira

ADR-0008 dice que un préstamo se resta del patrimonio neto. Comprobado, y con la
prueba que de verdad importa: **pagar deuda no crea ni destruye patrimonio.**

| | tiene | debe | patrimonio |
| --- | --- | --- | --- |
| antes | 29.287,90 | 20.829,64 | **8.458,26** |
| tras pagar 720 de la cuota | 28.567,90 | 20.109,64 | **8.458,26** |

Los 720 salen de la cuenta y bajan la deuda en la misma cifra. Si esa simetría se
rompiera, cada pago de cuota movería el patrimonio en falso y nadie lo notaría:
son dos cifras que hay que restar a mano para darse cuenta.

## Multi-moneda · la conversión combinada

Cuenta en USD, tasa manual de 3,70 con fecha 2026-09-18, vista «Todo en PEN»:

    Patrimonio · PEN          S/ 4.092,26
    Patrimonio · USD          USD 1.180,00
    Patrimonio · TODO EN PEN  S/ 8.458,26   ← 4.092,26 + 1.180 × 3,70 = 8.458,26 ✓

Exacto, y la cifra combinada viene etiquetada «Estimado con tu tipo de cambio del
2026-09-18», que es lo que el contrato exige: una conversión siempre dice que es
estimación y con qué fecha.

**Nota de método:** al verificar esto calculé los saldos a mano y me salió una
diferencia de 970 contra la app. Era mi cálculo el que estaba mal —me faltaban 70
en una cuenta y confundí «cuentas» con «cuentas y ahorro respaldado»—. Comparar
contra los totales que la propia app desglosa por moneda, y no contra una suma
casera, es lo que permitió cerrar la verificación en vez de reportar un fantasma.

## Cuotas de tarjeta · la identidad de reconciliación

`deuda = pago de este mes + próximo estado + cuotas futuras`, en la Visa:

    675,66 + 331,33 + 730,01 = 1.737,00  ✓ al céntimo

Lo que sí apareció: **dos cifras de cuotas pendientes con la misma frase.**

| Pestaña | Cifra | Decía | Corta en |
| --- | --- | --- | --- |
| Resumen · Cuotas futuras | 730,01 | «Pactadas, aún sin facturar» | el próximo CIERRE |
| Compromisos · Ya comprometido | 973,34 | «Cuotas pactadas que aún no se facturan» | HOY |

Las dos son correctas y responden preguntas distintas, pero con la misma frase la
mayor era literalmente falsa: incluye la cuota de octubre, que sí se factura en el
próximo cierre. La diferencia es exactamente una cuota (243,33). Reparado en
`5c51233`, con una prueba que fija `comprometido = futuras + cuota del próximo`.

## Metas · reservar no es gastar

Reservando 300 en el Fondo de emergencia, las tres cifras que tienen que moverse
distinto:

| | antes | después |
| --- | --- | --- |
| Saldo de Ahorros Meta | 2.500,00 | **2.500,00** — no se mueve |
| Disponible real de esa cuenta | 700,00 | **400,00** — baja los 300 |
| Patrimonio neto · PEN | 4.092,26 | **4.092,26** — no se mueve |

La plata sigue en la cuenta y sigue siendo suya; lo único que cambia es cuánto
puede usar sin tocar lo apartado. Si el saldo bajara, reservar sería gastar; si el
patrimonio bajara, apartar destruiría riqueza. Ninguna de las dos pasa.

---

## Borrar un adelanto · tres piernas, un solo hecho

Un adelanto vive en dos libros y tiene tres piernas unidas por `linkId`. Borrar el
gasto desde la casa borraba sólo una:

| | antes de reparar | después |
| --- | --- | --- |
| Caja de la casa | **5.500** (debía ser 0) | 0 |
| Reposición en la casa | viva, sin su gasto | borrada |
| Pierna de quien pagó | viva, su plata fuera | borrada, saldo restituido |

El aviso decía «el balance y los reportes fueron recalculados». Reparado en
`4e802ff`: se borra el hecho entero o no se borra nada.

**Nota de método, la quinta de la sesión:** midiendo esto vi la caja en −2.384 y
estuve a punto de reportarlo. Era mi propio sembrado —gastos escritos contra la
caja por script, saltándome `addHouseholdAdvance`, sin reposición—. El defecto
real eran los +55 huérfanos. Sembrar por la puerta de atrás produce estados que
la app nunca crearía, y confundirlos con defectos cuesta credibilidad.

## Editar un gasto le cambiaba la cuenta de pago · CERRADO

El más grave de la sesión, y no era del hogar. Un gasto con `paymentMedium` —el
medio heredado, o sea **todos los movimientos anteriores a `PaymentInstrument`**—
abría su edición mostrando la primera cuenta de la lista, y al guardar cualquier
cambio quedaba en ella. Dos saldos falseados sin aviso.

La traza que cerró el diagnóstico, instrumentando el efecto y el `onChange`:

    ["efecto", true, "acc-cash"]   el efecto siembra bien
    ["pagado-con", ""]             el Select avisa de un cambio a cadena vacía
    ["pagado-con", ""]             y lo hace dos veces
                                   → setAccountId("".slice(4)) = ""

Radix avisa de un cambio a `""` al montarse, y ese aviso no lo hizo nadie:
**ninguna opción vale cadena vacía**. La reparación va en `Select`, no en el
diálogo: un cambio a un valor que el control no ofrece no es una elección, y se
calla. Protege a todos sus usos, no sólo a éste.

Verificado: la traza queda limpia, el control muestra «💵 Efectivo», editar sólo
la nota conserva `acc-cash`, y **cambiar la cuenta a propósito sigue funcionando**
(a «Ahorros Meta», guardado correcto).

### Lo que costó llegar

Cuatro hipótesis descartadas con medición —el dato sí llega a la pantalla, la
opción sí está, no es la vista combinada, no es el `<select>` oculto— y una
afirmación mía que hubo que corregir: dije «cualquier gasto de débito» cuando la
condición real era «con `paymentMedium`». Dos rondas de instrumentación, y la
segunda sólo después de que la primera dejara claro que razonar sobre el código
no bastaba.

# Resumen del método

Cinco flujos recorridos en el navegador el 2026-09-19, con datos divergentes y
comprobando la aritmética a cada paso. **Tres defectos encontrados, los tres
invisibles para las 624 pruebas y los cinco gates:**

1. Un gasto de la casa con débito era imposible de registrar (`5587526`).
2. Con tarjeta se perdía el tipo de gasto de la casa (`9785e5c`).
3. Dos cifras de cuotas con la misma frase, una de ellas falsa (`5c51233`).
4. Borrar un adelanto rompía la caja y dejaba sin su plata a quien la puso (`4e802ff`).
5. Editar un adelanto perdía a quién pagó y desataba sus piernas (`322b050`, `d3408f1`).
6. Editar un gasto con medio heredado le cambiaba la cuenta de pago (`Select`).

Los tres son de la misma familia: **cifras correctas que se explican mal, o flujos
que sólo se rompen cuando los datos dejan de parecerse a los de una prueba.**
