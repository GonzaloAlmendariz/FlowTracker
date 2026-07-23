# FlowTracker v2 — Rediseño funcional validado por contador (reconstrucción limpia)

## Context

Estás rediseñando FlowTracker (app de finanzas personales local-first, React 19 + Vite + TS,
`es-PE`/PEN) pasando de 5 pestañas genéricas (Resumen / Movimientos / Plan / Reportes / Ajustes)
a **6 dominios financieros**: Ingresos, Gastos, Crédito, Ahorros, Cuentas y Análisis, todos
hablándose entre sí, con perfiles personal + compartido.

**Postura autorizada por ti:** reconstrucción limpia. No estamos atados a migración aditiva ni a
compatibilidad hacia atrás; si hay que destruir y rearmar, se hace. Esto permite diseñar el modelo
**contablemente correcto desde primeros principios** en vez de parchar el existente.

Este documento **valida** la visión desde una mirada de contador, la **corrige** donde rompería la
integridad de los números, y la **enriquece** con lo que una app de finanzas seria necesita.

**Estado del código (por qué la reconstrucción es viable sin miedo):** hoy hay dos capas de datos.
La UI corre sobre una capa legacy (`src/types.ts` + `src/data.ts`, con fixtures y PEN hardcodeado);
`src/App.tsx` (795 líneas, todas las pantallas en un archivo) importa de ahí. El backend v2
(`src/data/`, `src/state/`, `src/sync/`) está construido y testeado pero **nadie en la UI lo
importa**. Como la presentación es casi greenfield y el backend está desconectado, **consolidamos
en una sola capa limpia** y borramos el camino legacy.

---

## Decisión de arquitectura: una sola capa, un ledger unificado

1. **Eliminar la capa legacy.** Borrar `src/types.ts` + `src/data.ts` (fixtures) y el uso inline de
   `localStorage` en `src/App.tsx`. La app corre sobre **una** capa de datos.
2. **Rediseñar el modelo de dominio libremente** (no "extender" el v2 actual). Redefinir
   `src/data/model.ts` desde cero con las entidades correctas.
3. **Conservar solo lo que es requisito real del producto (no legacy):** el substrato de
   sincronización — cada registro con `id` + `updatedAt` + `deletedAt?` (merge LWW en
   `src/sync/merge.ts`), colores/íconos por **clave semántica**, y `ProfileDocument` como unidad de
   sync. Eso sirve al feature de sync local-first, así que se mantiene por diseño, no por herencia.

**El corazón contable — un ledger unificado.** En vez de `income`/`expense` sueltos + parches, un
solo tipo `Movement` con `kind` discriminado:

```
Movement.kind = "income" | "expense" | "transfer"
```

- **income:** `+amount` hacia `accountId`, con `sourceId` (fuente) y `categoryId?`.
- **expense:** `amount` con `paymentMethod`: `debit`→sale de `accountId`; `credit`→sube deuda de
  `cardId`. Lleva `categoryId` y `behavior` (fixed/flexible).
- **transfer:** dos patas `from`/`to` (cada una apunta a cuenta/tarjeta/meta). Es el movimiento que
  **no es ingreso ni gasto**.

Doble-entrada correcta **por debajo**, legible **por arriba**: la UI muestra un movimiento simple;
los selectores puros derivan qué saldo afecta cada pata. Un solo array `movements`, un solo diálogo
de captura, un solo camino de merge. Los selectores parten por `kind`, así que una transferencia
**nunca** se cuenta como gasto (se escribe correcto desde el inicio, sin el bug del `else` que
tenía la versión aditiva).

---

## Veredicto del contador (validación)

**La estructura de 6 secciones es correcta** — es la anatomía estándar de finanzas personales
serias. Dos cosas que el diseño original no contemplaba y son imprescindibles:

### 1. Transferencias (el tercer tipo de movimiento) — corrección #1

- **Pagar la tarjeta de crédito NO es un gasto.** El gasto ocurrió cuando pasaste la tarjeta. El
  pago mensual es una **transferencia** cuenta→deuda. Registrar consumo Y pago como gasto
  **duplica** el gasto — el error #1 de las apps de finanzas.
- Aportar a una meta de ahorro tampoco es gasto: es transferencia. Un adelanto a la tarjeta tampoco.
- Sin transferencias, los totales mienten. Es la corrección más importante del rediseño.

### 2. Vista CAJA vs. DEVENGADO — regalo que trae lo anterior

Separar el consumo (cuándo gastaste) del pago (cuándo sale la plata del banco) da dos números,
ambos correctos:
- **Devengado (¿cuánto gasté este mes?)** — incluye consumos con tarjeta aunque pagues el próximo.
- **Caja (¿cuánto sale de mi banco?)** — solo débito + pagos de tarjeta + aportes.

Es justo lo que hace útil a una app con tarjetas de crédito.

---

## Tus 4 decisiones (registradas) y sus implicancias

| Decisión | Elegiste | Implicancia |
| --- | --- | --- |
| **Perfil compartido** | Vista de un solo dueño | El perfil "compartido" es otro perfil que TÚ manejas; metas mancomunadas se muestran vía `linkedProfileIds` y los aportes cruzados los escribe el único usuario. **Sin servidor**, encaja en el sync LWW. Multiusuario real (dos personas) queda **diseñado pero diferido**. |
| **Íconos / emojis** | Emojis Apple completos | Campo `emoji` (glyph literal) por categoría/macrogrupo/fuente. **Anula la regla "sin emojis"** de la identidad → formalizar en el brief (territorio/freeze están abiertos, buen momento). El emoji es estable ante rebrand: no rompe "no guardar hex". Cada emoji con `aria-label`. |
| **Multi-moneda** | Combinada con tasa manual | Cada cuenta = una moneda; saldos por moneda separados. Vista combinada opcional con **tasa que tú escribes**, etiquetada "estimada", nunca automática. **Amplía alcance** (el contrato excluye "conversión FX") → registrar. |
| **Salud financiera** | Sí quieres consejo | Capa de **guía de presupuesto y flujo de caja** basada en TUS números (cuánto ahorrar, utilización, ritmo de gasto, orden de pago de deuda). Con **aviso visible "no es asesoría licenciada"** y **sin recomendaciones de inversión** (la app no maneja inversiones). Amplía "sin consejo" → registrar. |

---

## Modelo de dominio (`src/data/model.ts`, reescrito limpio)

Todo registro sincronizable lleva `id` + `updatedAt` + `deletedAt?`. Colores/íconos por clave
semántica (+ `emoji?` literal). Sin dependencias nuevas. **Regla que resuelve el multi-moneda:** un
`Movement` no tiene moneda propia; hereda la de la cuenta/tarjeta que toca → imposible mezclar
monedas por accidente.

**Entidades (arrays en `ProfileDocument`):**

- **`Account`** (activo): `name`, `bankName?`, `kind` (`bank|wallet|cash`), `currency`,
  `openingBalance`, `openingAsOf`, `colorRole`, `iconKey`, `emoji?`. BCP soles y BCP dólares = dos
  Account. Saldo corriente (**libro mayor**) = derivado. Yape/Plin = `kind:"wallet"`.
- **`CreditCard`** (pasivo): `name`, `issuerName?`, monedas de consumo, una sola moneda/monto de
  línea compartida, `closingDay` (día de facturación), `dueDay` (día de pago), deuda inicial por
  moneda y `openingAsOf`. Deuda y pagos se mantienen por moneda; utilización y disponible de la
  línea se derivan en su moneda contractual con el tipo de cambio manual fechado.
- **`SavingsGoal`**: `name`, `currency`, `targetAmount`, `targetDate?`, `funding`
  (`earmark|backed`), `backingAccountId?`, `liquidityPoolAccountId?`, `shared?`, `ownerProfileId?`,
  `participantProfileIds?`, `colorRole`, `iconKey`, `emoji?`.
- **`SavingsAllocation`** (solo metas `earmark`): `goalId`, `amount` (+reserva/−libera), `date`. **No
  mueve plata.**
- **`Movement`** (ledger unificado): `kind`, `amount`, `date`, `time?` (para el heatmap de horas),
  `note?`, + según `kind`: income→`accountId`,`sourceId`,`categoryId?`; expense→`paymentMethod`,
  `accountId?`/`cardId?`,`categoryId`,`behavior`,`recurringRuleId?`; transfer→`from`,`to`
  (`LedgerRef{kind:"account"|"card"|"savings", id, profileId?}`), `amountTo?` (cross-currency
  manual, ambos lados los escribes tú), `goalId?`.
- **`IncomeSource`**: `name`, `colorRole?`, `iconKey?`, `emoji?` (Sueldo, Freelance, Alquiler…).
- **`Category`**: `name`, `groupId?`, `colorRole`, `iconKey`, `emoji?`, `budget?`, `sortOrder?`.
- **`CategoryGroup`** (macrogrupo): `name`, `colorRole`, `emoji?`, `budget?`, `sortOrder?`.
- **`RecurringRule`** (la "expectativa", separada del hecho): `label`, `type`, `amount`, `cadence`,
  `dueDay?` (con día = fijo con fecha; **sin** día = fijo sin fecha), `categoryId?`/`sourceId?`,
  `paymentMethod?`, `accountId?`/`cardId?`, `startDate`, `endDate?`.
- **`Profile`** += `kind: "personal"|"shared"`, `linkedProfileIds?`.
- **`Preferences`** += `manualFxRate?` (tasa manual etiquetada), `combinedCurrencyView?`.

`ProfileDocument = { profileId, movements[], accounts[], creditCards[], savingsGoals[],
savingsAllocations[], incomeSources[], categories[], categoryGroups[], recurringRules[],
preferences, meta }`. Versionar el schema (para sync/import), pero la migración deja de ser un
requisito duro (ver abajo).

**Representación del dinero (decisión fundacional):** todos los montos se guardan como **enteros en
céntimos** (`amountMinor`) + exponente por moneda, nunca `float` — evita la corrupción de saldos y
que los invariantes de igualdad (earmark ≤ saldo, pago ≤ deuda) fallen por epsilon. Redondeo solo al
mostrar. **Campos incorporados de la ronda de mejoras** (detalle en "Sugerencias adicionales"): en
income `incomeKind` (`sueldo|grati|cts|utilidades|bono|otro`) + `grossAmount?`/`withholding?`; en
expense a tarjeta `installments?:{count,startMonth,interest?}`, `splits?:[{categoryId,amount}]`,
`refundOf?`, `reimbursable?`; en `Account` `accountType`/`liquidity`
(`sueldo|cts|detracciones|ahorro|wallet|efectivo`); en `SavingsGoal`
`targetMode:"fixed"|"monthsOfExpenses"`; para la mancomunada `paidBy` + `split?` por movimiento; en
`Preferences` `exchangeRates` editables (tasa manual, fechada).

---

## Las 6 secciones (validadas + enriquecidas)

**1. Ingresos.** Recurrente = `RecurringRule{income, monthly}`; extra = `Movement{income}` puntual.
`IncomeSource` clasifica por fuente → mini estado de resultados de ingresos. Agrego: marcar ingreso
variable/estacional aparte del fijo para que el pronóstico no lo asuma constante.

**2. Gastos.** Tu taxonomía calza exacto: fijo **con** fecha (suscripciones, pago de tarjeta) =
`behavior:"fixed"` + rule con `dueDay`; fijo **sin** fecha (comida, arena de gato, gasolina) =
`behavior:"fixed"` + rule **sin** `dueDay`; variable (gustos, ropa, salidas, taxis) =
`behavior:"flexible"`. Débito vs. crédito = `paymentMethod` + `accountId`/`cardId`; el gasto a
crédito enlaza a una `CreditCard` y alimenta Crédito. Corrijo: el pago de la tarjeta **no** se
registra aquí como gasto — es transferencia.

**3. Crédito (tarjetas).** Hub por tarjeta; todo derivado por selectores puros:
`statementCloseOf(fecha, closingDay)` (un consumo cae en el primer cierre ≥ su fecha; los
posteriores al corte van al **próximo** estado — sutileza real); `accumulatedDebt` (**deuda
acumulada**); `currentStatementBalance` (**pago de este mes**); `nextStatementAccruing` (**pago del
próximo**); `utilization` = deuda/línea (**salud del gasto**); `availableCredit`; `nextDueDate`.
**Adelantos:** sin entidad nueva — es un `Movement{transfer}` de pago con fecha antes del
vencimiento; baja deuda y utilización al instante. Cuidado de UI: seguimiento legible (una tarjeta =
una card con 4-5 números), no réplica del portal del banco.

**4. Ahorros.** `SavingsGoal` con dos modos: **`earmark`** (default; la plata se queda en tu cuenta
diaria y la meta solo reserva parte vía `SavingsAllocation`, sin mover caja) y **`backed`** (meta
respaldada por una cuenta real; aportes = transferencias). **Integridad (agrego):** las reservas
earmark sobre una cuenta no pueden exceder su saldo real → expone `availableReal` y
`overcommittedSavings`. Mancomunada (vista de un dueño): `shared:true` + `linkedProfileIds`; los
aportes los escribe el único usuario, sin servidor. Guía: "para S/X el {fecha} necesitas S/Y al mes".

**5. Cuentas (bancos).** `Account` por cuenta (mismo banco soles y dólares = dos Account).
**Guardado:** `openingBalance` + `openingAsOf`. **Derivado (libro mayor):** apertura + ingresos −
gastos débito + transferencias entrantes − salientes, a cualquier fecha. `balancesByCurrency` nunca
suma monedas; vista combinada opcional con tasa manual etiquetada "estimada". Agrego: **ajuste de
conciliación** manual para cuadrar contra el banco sin que un error viejo derive para siempre.

**6. Análisis.** Reusar `DonutChart`/`TrendChart` (`src/components/Charts.tsx`) y los selectores de
composición/tendencia. Agrego, habilitado por el nuevo modelo: gasto vs. ingreso (devengado **y**
caja); ritmo de gasto (acumulado vs. días → proyección de cierre); **heatmap de horas** (requiere el
campo `time?`); progreso de metas; evolución de deuda por tarjeta/mes; utilización histórica;
**patrimonio neto en el tiempo**. Cada gráfico con tabla `sr-only` y significado que no dependa solo
del color (invariante del brief).

---

## Lo que agrego como contador (extras)

Selectores puros nuevos en `src/data/selectors.ts` (todo derivado):
- **Patrimonio neto** = Σ saldos de cuentas + Σ ahorros backed − Σ deuda de tarjetas, **por moneda**.
  KPI de una línea, no un balance general.
- **Disponible real** = saldo − compromisos fijos próximos − ahorros reservados. El número más útil.
- **Pronóstico de flujo de caja** (`cashFlowForecast`): rules con fecha + vencimientos de tarjeta +
  fijos sin fecha (agregado mensual) − ingreso esperado → "esto se te viene".
- **Cronograma de deuda** (`debtSchedule`): por tarjeta, vencimiento, pagos, utilización, disponible.
- **Presupuesto vs. real** por categoría y por macrogrupo.
- **Devengado vs. caja** (`expensesAccrual` / `cashOut`).
- **Integridad:** `overcommittedSavings`, invariante de fondeo, pago de tarjeta ≤ deuda.
- **Capa de guía (consejo, tu decisión):** módulo aislado `src/lib/guidance.ts`, separado de los
  hechos, con guía factual de presupuesto/flujo/deuda basada en tus números, **aviso "no es asesoría
  licenciada"** y sin recomendaciones de inversión.

---

## Sugerencias adicionales y mejoras (ronda de enriquecimiento)

Curadas de una ronda multi-experto (contador tributario PE, UX, análisis, integridad de datos) y
filtradas contra los límites del brief. **"Correctitud"** = sin esto los números mienten (no es
opcional); **"Mejora"** = sube el valor. Tags ENCAJA-AHORA / FUTURO.

### A. Decisiones fundacionales de integridad — en Fase A, antes de acumular data (CORRECTITUD)

Baratas ahora, carísimas después:
- **Dinero en enteros (céntimos), nunca float** — ya integrado arriba en el modelo.
- **Validación dura en el borde del store:** monto entero > 0 y finito (el signo lo da `kind`; hoy
  el store acepta `NaN`/negativos); fecha válida y **sin** `new Date('YYYY-MM-DD')` (parsea UTC →
  muestra un día antes en UTC-5); construir a mediodía local.
- **Saldos siempre derivados, nunca campo mutable** (se desincronizan al primer merge). Sobregiro
  permitido pero **marcado**, no prohibido.
- **Integridad referencial:** cada movimiento valida cuenta/tarjeta/categoría viva; **cuenta con
  movimientos = solo archivar**; **tarjeta con deuda ≠ 0 = borrado bloqueado** (ya existe el patrón
  en `removeCategory`).
- **Nunca sumar monedas distintas:** los selectores devuelven por moneda; el total combinado solo
  existe con la tasa manual **explícita, congelada y fechada** (cambiarla no reescribe el pasado).
- **No perder data en silencio:** migración con **cuarentena** (lo que no calza se reporta, no se
  descarta — hoy `migrate` lo filtra callado); **papelera visible + restaurar** (los tombstones ya
  existen); **undo** de la última acción.
- **Persistencia robusta:** avisar si falla la quota de localStorage (hoy falla en silencio y se
  pierde lo posterior); sincronizar entre pestañas del mismo dispositivo (`BroadcastChannel`).

### B. Robustez de sync (al activar sync real de 2+ dispositivos) (CORRECTITUD, casi todo FUTURO)

- **Guard de `schemaVersion`** en merge/import (hoy ignora la del remoto → pierde campos nuevos).
  ENCAJA-AHORA. · **Tie-break determinista** en empate de `updatedAt` (hoy el merge no es conmutativo).
  ENCAJA-AHORA. · **Validar estructura del doc remoto** antes de mergear.
- **Reloj lógico (HLC/Lamport)** además del wall-clock (hoy un reloj adelantado gana siempre) +
  rechazar timestamps futuros. · **Prune por watermark "visto por todos"**, no por TTL fijo (si no,
  un dispositivo offline > 90 días resucita borrados). · **UX de conflicto:** no descartar en
  silencio; conservar la edición perdedora + aviso.
- **Header en claro del envelope** (`appId`, `schemaVersion`) para rutear import antes de descifrar.
  Passphrase: verificación round-trip + pista **solo local** + aviso "sin recuperación". **Export
  legible CSV/JSON** (escape hatch local-first; BOM UTF-8 para Excel es-PE).

### C. Realidad financiera peruana (lo que una app gringa ignora) (MEJORA, alto valor)

- **Ingreso regular vs. extraordinario** (ENCAJA-AHORA): grati (jul/dic), CTS (may/nov), utilidades
  llegan 1–2×/año; marcarlos `extraordinary` para **des-estacionalizar el promedio** (si no, jul/dic
  parecen superávit irreal) y mostrarlos en banda aparte.
- **Cuotas de tarjeta sin/con interés** (ENCAJA-AHORA, alto valor — masivo en Perú): un consumo en N
  cuotas no es gasto de un día, son S/X/mes comprometidos; el plan de cuotas alimenta el pronóstico y
  el estado de cuenta. "¿Cuánto de mis próximos sueldos ya está en cuotas?"
- **Liquidez de la cuenta** (ENCAJA-AHORA, elegante): `accountType`/`liquidity` (sueldo, **CTS
  intangible**, **detracciones** congeladas, ahorro, wallet Yape/Plin, efectivo). El **disponible
  real filtra las restringidas**; el patrimonio las incluye. Sin esto, el disponible real miente.
- **Independientes:** retención de **4ta (8%)** y renta de **1ra (alquileres, 5%)** — grabar el
  **neto** (verdad de caja) + bruto/retención como metadata; `withholdingYTD` informativo. **CV del
  ingreso** para saber si es estable o volátil.
- **Presets peruanos de arranque:** Yape/Plin/efectivo, recibos (luz/agua/internet), pasaje/menú.
- **FUTURO / informativo:** boleta bruto vs. neto ("descuentos de ley" que el usuario transcribe);
  tag de gasto **deducible (3 UIT)** solo para sumar hacia el tope, nunca declarar; **juntas/panderos**.
  **Descartado:** separar IGV (ruido, cero valor para persona natural). Umbrales (UIT, 4ta) editables,
  nunca hardcodeados.

### D. Captura sin fricción (que la abran a diario) (MEJORA, ENCAJA-AHORA)

**Captura express** de una línea ("45 taxi"); **autocompletar categoría+cuenta por descripción** con
aprendizaje **100% local** (sin red); **default de método de pago** = última cuenta + chips de 1 tap;
**repetir/duplicar** último; **quick-add contextual** por sección; **plantillas/favoritos**; chips de
**fecha** (Hoy/Ayer) y hora colapsada; **undo en toast**; **atajos + command palette** (Cmd/Ctrl-K).

### E. Flujos contables que rompen apps simples (CORRECTITUD/MEJORA, ENCAJA-AHORA)

- **Split** de un movimiento en varias categorías (una entrada en la cuenta, varias líneas).
- **Reembolsos/devoluciones** (`refundOf`): **netean** contra el gasto original, no son ingreso.
- **Gasto reembolsable "me lo deben"** (cuenta por cobrar): no es tu gasto neto hasta que te pagan.
- **Pago de tarjeta con monto editable** + chips (mínimo / total del período / total de la deuda).
- **Saldos de apertura** al crear cuenta/tarjeta — prerrequisito de disponible real y patrimonio.

### F. Recurrentes y fijos del mes (MEJORA, ENCAJA-AHORA)

- **Reglas recurrentes opt-in + bandeja "por confirmar":** los vencidos aparecen para confirmar o
  omitir este mes.
- **"Marcar como pagado" los fijos:** los no pagados quedan pendientes y **el disponible real refleja
  lo que aún debes** — el valor real del eje fijo/flexible.
- Detección automática de recurrentes por clustering (siempre opt-in). FUTURO.

### G. Perfil compartido / mancomunada — Splitwise-lite local (MEJORA)

- **`paidBy` por movimiento** (tú / la otra persona / conjunta).
- **Regla de reparto** por movimiento (50/50 por defecto + override para ítems personales).
- **Liquidación "quién le debe a quién"** + botón que postea la transferencia que salda. Dos
  personas, 100% local, encaja con la vista de un solo dueño.

### H. Análisis / salud financiera — activaste el consejo (MEJORA)

**Guardarraíl obligatorio: marco "factual, no asesoría".** Regla de redacción de toda guía: (1)
número primero, veredicto después; (2) indicativo, no imperativo ("proyectas cerrar en −S/140", nunca
"deberías recortar"); (3) opciones neutrales con su impacto en números, sin ordenar; (4) **cero
inversión** (nada de dónde poner el ahorro, rendimientos, cripto, mercado); (5) **disclaimer visible y
persistente**: "Guía informativa basada en tus propios datos. No es asesoría financiera licenciada."
Lista negra de palabras (`deberías`, `te conviene`, `invierte`).

- **KPIs de una línea:** tasa de ahorro %, ratio gasto fijo/ingreso, **burn rate** + **runway**
  ("tu saldo cubre ~47 días"), variabilidad del ingreso.
- **Comparativo** mes vs. mes vs. promedio; **presupuesto proactivo** (proyección de cierre + "vas
  20% sobre tu ritmo" con marca de ritmo esperado en la barra); **gastos hormiga** (goteo anualizado);
  **anomalías/atípicos** ("inusual para ti", nunca "innecesario").
- **Auditoría de suscripciones:** todos los fijos juntos, suma anual, cuáles subieron.
- **Meses de cobertura del fondo de emergencia** y **DTI** (servicio de deuda / ingreso).
- **What-if:** metas ("si aportas S/X más, llegas el {fecha}") y tarjeta (mínimo vs. total;
  **avalancha vs. bola de nieve** con su interés total y meses — ambas rutas con números, **sin**
  marcar una como "mejor").
- **Fondo de emergencia como meta derivada:** `targetMode:"monthsOfExpenses"` → target = N × gasto
  mensual promedio (se recalcula solo).
- **Reportes exportables:** CSV + PDF vía **print del navegador** (sin librería nueva) + **cierre de
  mes** (snapshot inmutable).
- Infra reusable: **KpiTile accesible** (SVG a mano + tabla `sr-only` + estado por texto/ícono, no
  solo color) + **motor de frases factuales** (plantillas parametrizadas).

### I. Gestión, onboarding y escala (MEJORA)

- **Búsqueda/filtros** + guardados; **edición masiva**; **archivar** cuentas/tarjetas/categorías;
  **borrado seguro** (archivar o reasignar); **fusionar categorías** (mover historial).
- **Onboarding progresivo:** primer movimiento en < 30s, saldos de apertura diferidos; **estados
  vacíos que enseñan**.
- **Healthcheck de sync** ("sincronizado hace X" + aviso si supera umbral) + recordatorio de
  respaldo; **umbral a IndexedDB** cuando el perfil crezca (el seam `StorageAdapter` ya lo permite).

### Fuera de alcance (declarado para proteger la frontera)

Aunque activaste el consejo y el multi-moneda, esto queda fuera: recomendaciones de
**inversión/valores/cripto/rendimientos** o predicción de mercado; **optimización tributaria**
personalizada, score crediticio, ranking de productos; **integración/scraping bancario** u open
banking (rompe local-first); **gamificación** infantil (rachas/insignias); **PDF con librería
propia** (usar print del navegador) y **voz en la nube** (solo motor on-device).

---

## Migración (best-effort, ya no es restricción)

Como autorizaste rebuild, la migración deja de condicionar el diseño. Se ofrece un **importador
best-effort** que lee data v1/v2 previa y la mapea al modelo nuevo (movimientos legacy → `Movement`
con una `Account` "General" en débito). Si algo no calza limpio, se prioriza el modelo correcto por
sobre preservar data vieja; arrancar limpio es aceptable.

---

## Impacto en gobernanza / alcance

Este rediseño expande el alcance aprobado; hay que registrarlo:
1. **"No es software contable / no es dashboard bancario":** cuentas + tarjetas + pasivos +
   transferencias + patrimonio acercan la app a finanzas serias. Válido como decisión de producto;
   el encuadre es mantener el *feel* legible (KPIs de una línea). → actualizar `docs/product-brief-v2.md`.
2. **Emojis:** la regla "sin emojis" es de la fase de identidad; con territorio/freeze abiertos, es
   el momento de incorporarla. → registrar antes del freeze.
3. **Multi-moneda con tasa manual** y **consejo financiero:** el contrato/brief los excluyen; tu
   decisión los promueve (FX solo manual/etiquetado; consejo acotado a presupuesto/flujo con
   disclaimer, sin inversión). → notas de alcance.
4. **Nuevo modelo de datos:** **ADR-0003 (data architecture v3)** que **supersede** ADR-0001, con el
   ledger unificado, entidades e integridad; **ADR-0004** para la capa de guía + disclaimer.
5. **Sync:** se mantiene local-first + FileSync (ADR-0002 sin cambios). La vista compartida de un
   dueño **no** reabre el gate de sync; el multiusuario real sigue diferido.

---

## Secuencia de implementación

Todas las secciones referencian las entidades nuevas → la fundación de datos va primero.

- **Fase A — Fundación de datos limpia.** Reescribir `src/data/model.ts` (ledger unificado +
  entidades); selectores puros nuevos en `src/data/selectors.ts` (libro mayor, ciclo de tarjeta,
  patrimonio, disponible real, pronóstico, integridad); merge/prune por array en `src/sync/merge.ts`;
  intents por entidad en `src/state/store.ts`; importador best-effort en `src/data/migrate.ts`.
  **Incluir aquí el bloque A de Sugerencias** (dinero en céntimos, validación dura en el store,
  saldos derivados, integridad referencial, no-sumar-monedas, migración con cuarentena, papelera +
  undo, aviso de quota, sync entre pestañas) — es correctitud, no lujo. **Tests unitarios** (doble
  conteo, ciclo de tarjeta, integridad earmark, redondeo en céntimos).
- **Fase B — Borrar legacy y conectar la UI al store.** Eliminar `src/types.ts` + `src/data.ts` y
  los hooks `localStorage` inline; `src/App.tsx` corre sobre el store (`useSyncExternalStore`).
- **Fase C — Nueva navegación de 6 secciones.** Construir Crédito, Cuentas, Ahorros; ampliar
  Análisis; reusar `Charts.tsx` y `TransactionDialog.tsx` (agregar método de pago, cuenta/tarjeta,
  hora).
- **Fase D — Categorías con emojis + macrogrupos** (selector de emoji, color por grupo, `aria-label`).
- **Fase E — Capa de guía + disclaimer** (`src/lib/guidance.ts`).
- **Fase F — Perfil compartido (vista de un dueño)** y metas mancomunadas vía `linkedProfileIds`.

Convenciones a respetar: CSS global en `src/styles.css` (sin Tailwind/CSS-in-JS), tokens en
`src/generated/tokens.css` (referenciar variables, nunca hex), íconos vía `src/lib/icons.ts`,
gráficos SVG a mano, formatters centralizados, accesibilidad de primera clase.

**Archivos críticos:** `src/data/model.ts`, `src/data/selectors.ts`, `src/data/migrate.ts`,
`src/sync/merge.ts`, `src/state/store.ts`, `src/App.tsx`, `src/components/TransactionDialog.tsx`,
`src/components/Charts.tsx`, `src/lib/guidance.ts` (nuevo), `docs/adr/0003-*.md`,
`docs/adr/0004-*.md`, `docs/product-brief-v2.md`. **A borrar:** `src/types.ts`, `src/data.ts`.

---

## Verificación (end-to-end)

1. **Tests de selectores (primero):** consumo a crédito + pago de tarjeta → el gasto se cuenta **una
   sola vez** (devengado), la caja baja solo al pagar, la deuda sube y baja. Un adelanto baja
   utilización al instante. Reservas earmark ≤ saldo real.
2. **Importador:** cargar data previa → modelo nuevo sin caídas; los reportes de composición/tendencia
   siguen coherentes (las transferencias son invisibles a P&L por construcción).
3. **Runtime (visual-ui-inspector / navegador):** recorrer las 6 secciones; registrar gasto a crédito
   y verlo en Crédito y Análisis; pagar la tarjeta y ver caja bajar sin que suba el gasto; crear meta
   y ver disponible real ajustarse; alternar vista por-moneda vs. combinada-con-tasa-manual.
4. **QA de la casa:** `npm run build`, `npm run qa:a11y | qa:house | qa:behavior` (emojis con
   `aria-label`, gráficos con tabla `sr-only`, contraste, motion reducido).
5. **Disclaimer:** la capa de guía muestra el aviso "no es asesoría licenciada" y no da
   recomendaciones de inversión.
