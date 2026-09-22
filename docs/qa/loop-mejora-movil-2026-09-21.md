# Loop de mejora móvil — estado al 2026-09-21

**REANUDADO** el 2026-09-21 por pedido suyo. Cadencia **60 s**, elegida por él.
Sólo él lo detiene.

Este archivo vive en el repositorio y no en el scratchpad porque el scratchpad
**no sobrevive a un reinicio de la app** — se perdió uno entero hoy.

## Alcance que él eligió

Medir, arreglar, pinar con check + mutante y comitear. **No publicar**: el
deploy es suyo.

**Ajuste del 2026-09-21 por la noche, textual:** «siento que cuando hace
revisión del gate completo te demoras demasiado […] puedes centrarte en
verlo desde el navegador, y centrarte en que cada loop las funciones estén
más pulidas, los features más profesionales y mejor pensados y la UI más
elegante y estética».

Traducido a conducta, y es vinculante:

- **No correr toda la batería de gates cada tick.** `npm test` (4 s) SIEMPRE,
  y sólo el gate o los gates que el cambio puede tocar. La batería completa
  se deja para antes de un deploy.
- El tick ya no es sólo cazar defectos reportados: es **dejar algo mejor
  pensado que como estaba** — una función más pulida, una lectura más
  honesta, una pantalla más elegante. Un tick sin defecto que cazar no es un
  tick perdido: es un tick de pulido.
- Puede usarse **su cuenta real** para probar con datos de verdad: él lo
  autorizó el 2026-09-21 («puedes usar mi cuenta que ya tengo info
  registrada de hoy»). Cómo traer el documento, en HERRAMIENTAS. Borrar la
  copia local al terminar.

## PUBLICADO el 2026-09-22 — versión `35c026ec`

Con su «sí, hazlo y publica todo». Verificado en producción, no sólo desplegado:
el CSS servido trae `--color-data-income: #5F7241`, `touch-action: manipulation`
y veinte `100dvh`. Hash servido `index-D9hAr8aD.js` comparado contra `dist/`.

**LOS CATORCE GATES VERDES, contraste incluido por primera vez.**

## `qa:contrast` — CERRADO el 2026-09-22 (era: decisión suya)

Con el gate barriendo ya **los dos temas y los dos perfiles** —96 rutas, 5.678
nodos de texto— los fallos son **11**, no 7: los 7 del perfil personal más
**4 del libro de la casa**, en Cuentas › Movimientos. Todos la misma cosa: cifras de ingreso en verde
`--color-data-income: #657A45` a **4.24** contra el mínimo **4.5** de AA, a
12–13 px, en `demo:cuentas › Movimientos` y `demo:analisis › Panorama`.

**No hay un tono hermano al que cambiar**: `income`, `income-fill` e
`income-strong` son EL MISMO color, así que no se arregla eligiendo mejor el
token. Cambiar su VALOR es de `create-app-identity` y tiene gate humano: no se
toca desde aquí.

**El mismo verde pasa o falla según el fondo** (calculado, no estimado):
- sobre `surface-paper` #FBF9F2 → **4.51**, pasa;
- sobre `surface-mist` #F5F3EA → **4.27**;
- sobre `surface-canvas` #EFEDE1 → **4.04**.

**APROBADA POR ÉL y aplicada** por la vía de la identidad —`identity.json` con su
decisión y su evidencia, luego `identity:compile`—: `#5F7241` — el mismo tono y la misma
saturación, con la luminosidad al **94 %** de la actual. Da **4.50** sobre el
peor fondo de los tres. Es un oscurecimiento del 6 %: a ojo no se distingue, y
las once cifras pasan.

Lo otro que lo arreglaría sin tocar el token es poner esas cifras sobre
`surface-paper`, pero viven en listas que van sobre el lienzo: sería mover la
composición para salvar un color.

## La vara

Un hallazgo sólo existe si tiene una cifra medida contra su contenedor, y una
reparación sólo está cerrada si un mutante la mata. Nada entra como «se ve mal»;
nada sale como «arreglado» sin que quitarlo ponga algo en rojo.

## Sus instrucciones, textuales

- «Las 7 correciones debe servirte de gui para seguir con un loop indefinido de
  mejora» — son el TIPO de defecto a cazar, no una lista a repetir.
- «creo que deberías hacer un mejor trabajo validando ese tipo de cuestiones».
- «es un caso tipico de no es X sino y de ai slop detectado» — registro formal,
  y jamás esa construcción.

## Tablero

| | Estado |
|---|---|
| E1 Crédito, letras cruzadas | ☑ `e609c31` — el texto de una columna entraba −9 px en la siguiente; ahora +16 |
| E2 Carrusel vertical | ☑ `e609c31` — alto 403 → 284, gesto horizontal |
| E3 Anillo azul al deslizar | ☑ `3d77b40` — `:focus:not(:focus-visible)` |
| E4 Categorías al registrar | ☑ `65b0f1c` — alta en línea, queda seleccionada |
| E5 Perfil compartido, popover | ☑ `a47a32a` — en teléfono va en línea |
| E6 Cortado a la derecha | ☑ `643f589` — la tira medía 449 en 390 |
| E7a Invitación, servidor | ☑ `f4e60c2` — permiso sobre el documento del dueño, no una copia |
| E7b Invitación, navegador | ☑ `32c05c8` — funciona de punta a punta; el «fallo» era la prueba, no el producto |
| E11 Cortado por la derecha en iOS | ☑ CERRADA — era el emulador; su iPhone no lo muestra |
| E12 Botón principal sin relleno | ☑ `020057f` — fuera de `.app-shell` no pintaba nada |
| E13 Botón deshabilitado ilegible | ☑ `9a626d6` — contraste 1.0 en tema claro |
| E14 `viewport-fit=cover` | ☑ `9a626d6` — sin él las zonas seguras valían 0 |
| E8 Panorama desalineado | ☐ no reproducido |
| E9 «Pago del próximo» sin fecha | ☑ `c0dfca0` — cada casilla dice su fecha; «Más adelante» |
| E10 Barrido de pulido, ruta por ruta | **◐ EN CURSO** — el recorrido entero, los dos perfiles |

## SIGUIENTE: E10 — barrido de pulido, una ruta por tick

Ya no quedan defectos reportados sin cerrar. El encargo pasa a pulido, en
este orden, UNA ruta por tick y con datos REALES suyos:

~~`#gastos/movimientos`~~ ☑ `22683e1` · ~~`#gastos/categorias`~~ ☑ `dc6131e` ·
~~`#analisis/tendencias` con meses cerrados~~ ☑ `1aa6590` ·
~~`#gastos/movimientos` con reembolsos y repartos~~ ☑ `f20867c` ·
~~`#analisis/compras` con seis meses sembrados~~ ☑ `f1d535b` ·
~~los conteos impresos con decimales~~ ☑ `be3377d` ·
**El hogar, con sus instrucciones de hoy ← EN CURSO** · `#settings/*` después · PUBLICADO el 2026-09-22 08:12 (versión f33079e0)

En cada una, y en ese orden de importancia:

1. **¿Dice la verdad?** Una cifra sin su fecha, un rótulo que nombra algo que
   no es (como «Cuotas futuras» cuando no hay cuotas), un vacío que no
   explica qué falta.
2. **¿Está pensada para el gesto real?** Registrar se hace en el teléfono;
   analizar, en la laptop.
3. **¿Respira?** Medir contra el CONTENEDOR: huecos entre vecinos de la misma
   fila, desbordes no contenidos, bordes desiguales entre hermanos.

Hallazgo sólo con su cifra. Reparación sólo cerrada con su mutante muerto.

### La sonda del barrido: `scripts/pulido.mjs`

```bash
cd /Users/gonzaloalmendariz/Documents/FlowTracker && \
  node scripts/pulido.mjs http://127.0.0.1:4202 gastos/categorias --doc /tmp/suyo.json
```

Devuelve, por ruta: `juntos` (huecos <8 px entre vecinos de la MISMA fila,
medidos sobre el texto y no sobre la caja), `fuera` (desbordes que ningún
desplazador contiene), `desalineados` (hermanos con más de dos bordes
izquierdos distintos), `mudos` (casillas de cifra sin texto), y el desglose
que cazó la primera ruta: `primerContenidoEnY` contra `altoVisor`, más
`franjas` —qué bloques se comen la primera pantalla, de mayor a menor—.
Deja la captura en `/tmp/pulido-<ruta>-<ancho>.png`.

El servidor del barrido: `npx vite preview --port 4202` sobre `dist/`. Tras
CADA cambio de CSS hay que volver a `npm run build` o se mide el bundle viejo.

### `#gastos/movimientos` — CERRADA, `22683e1`, NO LA REHAGAS

El primer gasto del mes empezaba en y=1065 de una pantalla de 874. Dos
causas, las dos reparadas y las dos con su mutante muerto: la cabecera de
cifras a UNA columna (412 px, porque `--kit-kpi-track` mide 192 y a 402 de
ancho sólo entra una) y el grupo vacío «GASTOS FIJOS» con 210 px de marca y
párrafo para decir lo que su rótulo ya decía. Quedó en 765. El check nuevo
`phone-first-record-above-fold` en `scripts/phone-qa.mjs` lo sujeta: sin el
arreglo de la rejilla mide 939, sin el del vacío 936, contra un visor de 844.

**La lección, y aplica a todo el barrido:** el desglose por franjas es lo que
convirtió «hay que bajar mucho» en «210 px los gasta un bloque vacío». Sin
él, la reparación se habría ido a recortar paddings de tres sitios.

### `#gastos/categorias` — CERRADA, `dc6131e`, NO LA REHAGAS

Las NUEVE subcategorías decían el mismo texto en su única línea secundaria:
«Subcategoría de gasto». Ahora dicen cuántos movimientos las usan, que es el
hecho que decide si pueden retirarse. `categoryUsageCounts` en
`src/data/selectors.ts` cuenta sobre todo el libro y SIN mes a propósito: la
pantalla no elige periodo. Sujeto por 4 pruebas unitarias
(`category-usage.test.ts`) y por `taxonomy-row-declares-usage` en
`scripts/behavior-smoke.mjs`, que exige que la línea VARÍE entre filas —una
aserción sobre una sola fila la pasaría un texto constante—.

**La lección:** un texto CONSTANTE en todas las filas de una lista es un
defecto medible, no una impresión. La cifra es «cuántos valores distintos
hay en esa línea»: si es 1 con nueve filas, esa línea no está diciendo nada.
Vale la pena buscarlo en cada ruta del barrido.

### `#gastos/presupuesto` — CERRADA, `1adb9fb`, NO LA REHAGAS

Sin presupuesto, la pantalla decía «Sin presupuesto» en Uso y «Todo asignado»
dos líneas más abajo. Cero menos cero da cero y la fila leía ese cero como un
plan terminado. Reparado en `BudgetRow` y en la leyenda de
`BudgetAllocationMap`; los dos estados CON plan siguen iguales (repartido
entero «Todo asignado», a medias «Sin asignar: S/ 1,500.00»).

**La lección, y hay que buscarla en el resto del barrido:** §V3.16 prohíbe la
cifra falsa —«S/ 0.00» sobre la nada— pero la MISMA mentira sin número pasaba
sin que la viera nadie. `no-completeness-claimed-over-nothing` en
`scripts/empty-profile-qa.mjs` la caza por la palabra sobre las 29 pestañas de
un perfil vacío: «Todo asignado», «Todo cubierto», «Todo al día», «Completo»,
«Nada pendiente». Si una ruta nueva inventa otra fórmula de completitud, hay
que añadirla a esa expresión.

### `#ingresos/movimientos` — CERRADA, `4472922`, NO LA REHAGAS

Geometría limpia (primer ingreso en y=694 de 874). El defecto era de verdad,
no de forma: «FUENTES ACTIVAS 2» y debajo «Sueldo, freelance, extras…», una
lista de ejemplos inventados en el renglón donde caben sus nombres. Eran
CUATRO casillas con el mismo tic —fuentes, medios, billeteras, préstamos—.
`namesOfCounted` en `src/data/format.ts` nombra hasta tres y resume el resto.

**La lección, y hay que barrer con ella:** el tic se reconoce por los puntos
suspensivos al final de un rótulo bajo un conteo. `grep -n 'detail="[^"]*…"'
src/components/*.tsx` los encontró los cuatro de una vez. Cualquier renglón
que acompañe a un número y no salga del documento es decorado con forma de
dato.

### `#cuentas/resumen` — CERRADA, `0e7c5dd`, NO LA REHAGAS

La banda de cifras medía 441 de 874 y la primera cuenta caía en y=747. El
arreglo del primer tick no llegaba: `.domain-kpis:has(> :nth-child(4))` vale
(0,2,0) y `.domain-kpis` (0,1,0), así que las bandas de CUATRO seguían
apiladas mientras las de tres ya iban en dos columnas. Alcanzó a cinco rutas.

**La lección, y es la trampa vieja con otra cara:** el arreglo se escribió
con el nombre a secas y la regla que lo vencía usaba `:has()`. No basta
comprobar la ruta donde se encontró el defecto — hay que BARRER todas las
rutas midiendo la propiedad, que es lo que destapó que `#analisis/indicadores`
y `#credito/resumen` (siete casillas apiladas) tenían el mismo problema.

### `#metas` — CERRADA, `37c876e`, NO LA REHAGAS

Geometría limpia y las cifras ciertas; el aviso de sobrerreserva se probó
sembrando 1 700 contra una cuenta de 500 y SÍ salta — no hay defecto ahí, no
lo vuelvas a mirar. Lo que faltaba era un feature a medio pensar:
`targetMode: "monthsOfExpenses"` vivía en el modelo, en `goalProgress`, en
el esquema y hasta en la demo sembrada, y el formulario sólo sabía pedir un
monto. Ahora se puede declarar, la cifra derivada se enseña con su base
antes de guardar, y la fila avisa de que ese objetivo se mueve solo.
De paso: «1 activas» → «1 activa», y la casilla nombra las metas.

**La lección:** un `grep` del modelo contra el formulario encuentra features
enteras sin puerta de entrada. Un modo que el motor calcula y la interfaz no
sabe crear no es una opción avanzada, es una promesa a medias. Vale la pena
repetir la búsqueda por cada enum del modelo antes de cerrar el barrido.

### `#credito/compromisos` — CERRADA, `3dbf0f9`, NO LA REHAGAS

Bajo el título «Costo de tu crédito», cada tarjeta mostraba un número SIN
rótulo y debajo «Agrega la TEA… para ver cuánto cuesta financiarla»: la cifra
arriba y la confesión de que el costo no se puede calcular abajo. Ese número
es el saldo que quedaría revolviendo, y ahora lo dice. La instrucción pasó de
cuatro repeticiones a una en el pie del panel; la fila sin tasa declara
«Tasa · Sin declarar» donde las otras declaran la suya.

**La lección:** una cifra sin rótulo hereda el significado del título que
tenga encima, y ese título casi nunca la describe. Buscar en cada ruta los
números que no tienen `dt`, etiqueta ni nombre al lado.

### `#analisis/indicadores` — CERRADA, `37333f8`, NO LA REHAGAS

La pantalla decía «Tu saldo cubre 92.9 meses · ≈ 2786 días» y, dos paneles más
abajo, «Cobertura actual · Sin base». Su único mes registrado tiene un gasto
de S/ 6.70 y `averageMonthlyExpense` promedia incluyendo el mes en curso, así
que ése era su «promedio mensual». Con S/ 622 en cuentas y S/ 3,542 de deuda,
anunciarle ocho años de cobertura es lo más equivocado que la app puede
decirle. Ahora la casilla ES la cifra del panel, no un cálculo paralelo, y
`closedExpenseMonths` enuncia la regla una sola vez.

**La lección, y es la mejor del barrido:** el mutante destapó que el defecto
era MÁS GRANDE que el caso que lo encontró — con la demo, que tiene meses de
sobra, el cálculo paralelo daba 13.8 meses y el panel 17.3. **Dos superficies
que calculan el mismo hecho por su cuenta siempre acaban discrepando.**
Buscar en el resto del barrido cifras que aparezcan dos veces en una pantalla
y comprobar que salen del mismo selector, no que se parecen.

### `#analisis/panorama` — CERRADA, `ee0b93c`, NO LA REHAGAS

Su sueldo «PULSO PUCP», +S/ 3,100.00, aparecía rotulado «Pago de tarjeta» en
las fechas conocidas, junto con los otros dos eventos: la pantalla tenía
`kindLabel: "Pago de tarjeta"` escrito a mano y la línea siguiente ya hacía
`event.kind === "income"` para pintarlo en verde. `knownCashEventKindLabel`
vive ahora junto al tipo.

**La lección:** cuando una línea de la interfaz escribe a mano algo que el
dato de al lado ya sabe, el rótulo y el dato acaban diciendo cosas
distintas. Buscar constantes de texto en los `map()` que rinden listas.

**Anotado, sin cerrar:** el gráfico «Balance personal · 12 meses» dibuja
`S/ 0.00` en los once meses anteriores a su primer registro y luego cae a
−2,919.92. Ese cero es un «no había datos», no un patrimonio de cero, y
visualmente parece un derrumbe. Es un cambio de serie con riesgo, así que se
deja medido y sin tocar.

### `#ingresos/recurrentes` — CERRADA, `7ec7b34`, NO LA REHAGAS

La casilla decía «Equivalente mensual de TODAS tus reglas» y sumaba una sola
moneda. El filtro es correcto; la frase no lo era. `recurringMonthlySummary`
vive ahora en `selectors` con cinco pruebas. Su libro sólo tiene reglas en
PEN, así que el defecto se destapó SEMBRANDO una regla de USD 500 — vale la
pena hacer eso en el resto del barrido: sus datos son de una sola moneda y
esconden toda una familia de defectos.

**Y la trampa que volvió a morder:** `vitest` no comprueba tipos. Las cinco
pruebas pasaban con un `createdAt` que `RecurringRule` no tiene, y sólo
`npm run build` lo dijo. Correr y LEER el build antes de comitear.

### `#analisis/tendencias` — CERRADA, `16bc695`, NO LA REHAGAS

La tabla del día a día decía «10 sep · Ingresos S/ 500.00 · Saldo S/ 0.00» y
el saldo aparecía de la nada el 20 sin ningún movimiento. Sus tres cuentas
están ancladas al 2026-09-20 y ese ingreso es del 10: `accountBalance`
devuelve 0 antes del ancla —y hace bien— pero nadie lo decía. Ahora la fila
de la cuenta lo declara, que es donde se corrige.

**La lección:** cuando una pantalla muestra dos columnas de la misma fila que
no cuadran entre sí, la culpa no suele estar en el cálculo sino en un
supuesto del modelo que nadie enuncia. Buscar filas donde un importe y su
saldo se contradigan.

**Anotado, sin cerrar:** `validateDocumentIntegrity` tiene canal de
`warnings` desde hoy y NADIE lo consume. Es el sitio natural de este aviso y
de los que vengan, en cuanto exista una superficie de integridad.

**Anotado, sin cerrar:** los dos gráficos de esa ruta dibujan `S/ 0.00` en
los días anteriores al ancla mientras la tabla de la misma pantalla dice
«—». Mismo hecho, dos convenios. Cambiar la serie tiene riesgo; se deja
medido.

### `#analisis/patrones-gasto` — CERRADA, `952d668`, NO LA REHAGAS

«HORA DE MAYOR GASTO 18:00» y «MEDIO PRINCIPAL Débito · 100%» salían de UNA
sola compra, con «MOVIMIENTOS DE GASTO 1» en la misma fila. Ahora se niegan
por debajo de dos movimientos.

**La lección, y sirve de vara para el resto:** un ranking necesita al menos
dos cosas que ordenar, y DOS es el único umbral que no es una opinión.
Cualquier palabra de superlativo o de ranking —mayor, principal, más,
promedio, habitual— es una promesa sobre una distribución. Buscarlas por
texto en las etiquetas y comprobar que cada una tiene base.

### `#analisis/actividad-compras` — CERRADA, `4419b98`, NO LA REHAGAS

«1 días con gasto» y una mediana de UNA compra explicada como «la mitad
quedó por debajo y la mitad por encima». El barrido de concordancia sobre
las 27 rutas quedó como check permanente y destapó un segundo caso que el
libro real no daba: «1 movimiento · 1 días activos» en Inicio › Calendario.

**LAS DOS TRAMPAS QUE COSTARON DOS MUTANTES SUPERVIVIENTES, y son de método:**

1. **Un barrido que no EJERCE el estado no comprueba nada.** El gate corre
   sobre la demo, donde ningún conteo vale uno, así que el mutante pasaba en
   verde. El barrido corre ahora DOS veces: la segunda con el libro recortado
   a un movimiento de cada tipo, y devuelve el documento intacto. Aplicar
   esto a cualquier check nuevo: preguntar «¿con estos datos, la condición
   que vigilo llega a darse?».
2. **`page.goto` a otro HASH no recarga.** Es el mismo documento: el store
   sigue en memoria con el libro viejo y el barrido mide la demo completa
   creyendo que mide el recorte. Después de tocar `localStorage` hace falta
   `page.reload()`. Los dos checks anteriores que mutan el libro sí
   recargaban; éste no, y por eso mintió.

### `#analisis/ingresos-margen` — REVISADA Y LIMPIA, NO LA REHAGAS

Cada panel se niega con su motivo —«Se necesitan meses completos con ingreso
registrado»— y los pies no prometen de más («no presume que una fuente sea
estable, insegura o repetible»). Es la ruta mejor construida del barrido. No
se tocó nada y no hay que volver.

### `#analisis/ritmo-fechas` — CERRADA, `441c55a`, NO LA REHAGAS

«FECHAS DE MAYOR GASTO» mostraba cuántas filas decide pintar el gráfico de
abajo: `spendingDayConcentration` corta en siete, así que con siete o más
días la casilla habría dicho «6» para siempre. Ahora dice la fecha del día
más caro y qué parte del gasto se fue ahí.

**La lección:** una casilla cuyo valor cambia si cambias el `maxRows` de un
gráfico no mide dinero, mide la configuración. Sospechar de todo conteo cuyo
tope lo fija la vista.

### `#analisis/credito-metas` — CERRADA, `ee0c9ee`, NO LA REHAGAS

Dos gráficos del MISMO panel se contradecían: la deuda subía a S/ 3,542.20 en
setiembre y «Consumos frente a pagos» daba S/ 0.00 los doce meses. No era un
error de cálculo —su deuda está declarada como SALDO INICIAL de cada tarjeta,
que no es un consumo registrado— pero `BarDuo` dibujaba doce columnas vacías
bajo un título que promete comparar. Ahora se declara vacío y el mensaje
nombra la causa. Alcanza a los diez usos del primitivo; con la demo los
cuatro gráficos de esa ruta se siguen pintando.

**La lección:** un primitivo de gráfico que sólo comprueba `data.length`
acepta una serie entera de ceros como si fuera información. Revisar los demás
primitivos de `ChartKit` con la misma pregunta: ¿qué dibuja esto cuando todos
los valores son cero?

### Los ceros anteriores al ancla — CERRADO para caja mínima, `491f5dc`

«CAJA MÍNIMA · 12 MESES» daba S/ 0.00 los doce meses: once anteriores a que
existiera ninguna cuenta y el doceavo arrastrado por los 26 días previos al
ancla. Su mínimo real es S/ 622.28. `monthlyCashLowPoints` gana `observed` y
arranca en el ancla; `AreaChart`, `BarChart` y `BarDuo` aceptan `null` como
punto ausente y sus tablas dicen «Sin dato».

**Cómo se encontró, y conviene repetirlo:** un barrido que busca gráficos
cuyas cifras sean TODAS cero, sobre las once rutas con gráfico. Salió éste y
ninguno más.

**CERRADO TAMBIÉN el segundo caso, `dc7efe0`:** «BALANCE PERSONAL · 12 MESES»
dibujaba once meses planos y luego la caída a −2,919.92, que se leía como un
derrumbe y era el día en que empezó a registrar. `netWorthCompositionTrend`
gana `observed` desde el ancla más temprana de cuentas, tarjetas O préstamos
—una tarjeta basta para que haya balance—. Con esto, ninguna serie de
Análisis presenta ya como cero los meses en que la app no sabía nada.

### CONTESTADA Y EN CURSO, 2026-09-22 — el hogar según sus tres mensajes

Tres instrucciones suyas seguidas, textuales:

1. «Claro que se lleva las cuotas, eso es lo que también forma parte del
   presupuesto inicial del ciclo en perfil compartido».
2. «Yo envisiono a hogar con la posibilidad de definir gastos fijos que
   aparecen o no cada mes o ciclo y que iniciando el ciclo definimos para ese
   monto ponerlo en la cuenta mancomunada al inicio del ciclo y eso cubre los
   gastos del resto del mes que ya habíamos envisionado, aunque puede ser que
   algunos terminen costando más o menos pero eso se queda en la cuenta como
   reserva o sirve para pagar algo adicional».
3. **«Necesito que no sólo lo tengan en el backend sino que compruebes que se
   ve bien en el frontend».** Vinculante para todo lo que sigue: una
   comprobación que mira `localStorage` no vale; hay que leer la pantalla y
   MIRAR la captura. Las dos veces que miré la captura salieron defectos que
   el volcado de texto escondía.

**HECHO `480e891`** — el plan de cuotas viaja a la pierna privada. Verificado
en pantalla: Crédito da «PAGO DEL PRÓXIMO S/ 150.00 · 05-nov.» y «MÁS ADELANTE
S/ 1,650.00»; la fila de Gastos dice «12 cuotas», que NINGUNA fila decía antes
para ningún gasto en cuotas; y las casillas del mes dejan de negar la fila que
tienen debajo.

**HECHO `c6d8b8e`** — `householdFunding.targetMinor` pasa de `max(planeado,
real)` al PLAN. Con plan 2.000 y tope 500: Renzo 500, Gonzalo 1.500, y si el
ciclo cierra en 2.300 los dos se quedan igual; los 300 salen de la reserva.
Antes Gonzalo pasaba a 1.800. La nota no afirma lo que no sabe: con la reserva
por debajo del exceso dice hasta dónde llega.

**HECHO `2802773`** — la fila de la casa deja de salir con el disco gris
vacío: el emoji de la categoría de la casa viaja con su etiqueta.

**HECHO `248288b`** — la cuota entra al ciclo. `householdSpread` en la pierna
compartida declara en cuántas partes lo paga la casa, sin nombrar tarjeta
ajena. Medido: el ciclo pasó de «se pasó en S/ 2,014» a «S/ 364».

**HECHO `0a5ad26`** — **Hogar › Plan** es su propia pestaña, con la fecha de
pago de cada partida (y «Sin fecha declarada» con el mismo peso), el abono que
sale del plan al pie, y cada partida en una fila de 44 px.

**HECHO `55eab6e`** — lo no previsto se nombra uno por uno, con su fecha y su
cuota cuando va repartido, y se dice que sale de lo que ya está en la común.

**PUBLICADO** el 2026-09-22 a pedido suyo: versión `f33079e0`, hash servido
`index-9LcGPPxJ.js` comparado contra `dist/`. **Queda pendiente `0003_shared_profiles.sql`
en la D1 remota** —dos tablas nuevas, aditivas, para el flujo de invitación—;
sin ella la invitación a Renzo falla en el servidor. Esperando su visto bueno.

**HECHO `0f17882`** — el «switch elegante» que pidió: el plan usa el
interruptor de la casa (44×24 con área tocable de 44 en táctil) en vez de un
recuadro con «✓» a medida.

**MIGRACIÓN APLICADA** el 2026-09-22 con su autorización explícita:
`0003_shared_profiles.sql` en la D1 remota. `account_invitations` y
`account_profile_shares` verificadas, cero pendientes. Ya se puede invitar a
Renzo.

**LO QUE SU LIBRO REAL DESTAPA** (copia del 21 set. 22:59, autorizada por él):
ciclo del 25, 3 cuentas, **4 tarjetas** con S/ 1,263.19 de deuda de apertura
sobre S/ 9,350 de línea, 6 medios, 9 categorías en 4 macrogrupos con S/ 2,660
de presupuesto, 2 fuentes, 1 regla (sueldo S/ 3,100 el 25) y **sólo 2
movimientos**. Sin metas, sin préstamos, **sin perfil compartido**.

**Y LA LAVADORA YA ESTABA**, pero por otra puerta: es un
`openingInstallments` de la Mastercard Platinum, 3 × S/ 759.67 desde octubre.
**Hueco real, y es EL suyo:** una cuota de apertura es deuda pura —sin
categoría y sin vínculo con ningún libro compartido—, así que **no hay forma
de decir que esas tres cuotas son de la casa**. Lo construido hoy sólo alcanza
a un gasto NUEVO registrado con «es de la casa». Se lo dije; espera su
respuesta para atacarlo.

Otros huecos suyos, medidos: ninguna tarjeta tiene TEA (con S/ 1,263 de deuda
la app no puede decir cuánto cuesta revolver); «Transferencia» y «Tarjeta de
débito» no declaran de qué cuenta salen (Yape y Plin sí); su único gasto se
registró sin medio.

**ÉL PIDIÓ HACER LA LISTA** («pero haz aquello que "lo que todavía no puedes
hacer"»), 2026-09-22. Estado:

1. ~~Declarar que unas cuotas de apertura son de la casa~~ ☑ `c529ed3`. Era
   EL suyo. De camino salió un defecto propio: **`upsertCard` perdía las
   cuotas de apertura al CREAR** una tarjeta; sólo sobrevivían por la rama de
   edición, que es por donde pasó su libro real.
2. Crear el perfil de la casa — **es acto suyo**, no mío.
3. TEA por tarjeta — **dato suyo**, el campo existe.
4. Cuenta detrás de «Transferencia» y «Tarjeta de débito» — **dato suyo**.
5. Metas — **acto suyo**.
6. Medio en sus gastos — **dato suyo**.
7. ~~Crear un gasto repartido entre categorías~~ ☑ `6553ddd`. El diálogo
   abre filas con categoría, monto y papelera, con la resta en vivo, DEBAJO de
   la clasificación. De paso cayó una prueba floja que dependía del reloj.
8. Postear una recurrencia — OJO: «nada se postea solo» es decisión suya del
   2026-09-19. Como mucho, una acción «registrarla ahora»; NO automático.
9. ~~Borrar un gasto de la casa desde la lista~~ ☑ `04e235b`. El comentario
   que lo prohibía había quedado VIEJO: `removeMovement` ya deshacía el acto
   entero. Al abrir la puerta salió el defecto simétrico y real: **`undo()`
   restauraba sólo el libro activo**, así que deshacer traía el acto a medias
   (medido: 1 y 0 donde debían ser 1 y 2). `commit` acepta ahora
   `undoCompanion`. **Editar sigue cerrado a propósito** y la fila ofrece
   papelera sin lápiz.

**CERRADAS TAMBIÉN, del barrido con su libro:**
`e11031d` — las tres casillas de una franja de tarjeta dicen su cero igual
(franja USD: deuda 112.74, pago 0.00, más adelante «—»).
`235429a` — el efectivo dejaba de contar como medio sin cuenta por declarar
(«2 de 6» con seis medios, de los que el efectivo no puede tener ninguna).
**LECCIÓN NUEVA:** el primer check de ése dio ROJO con el código bien — la
demo le pone cuenta a su efectivo. Un rojo se lee antes de creerle, igual que
un verde.

`715dd7a` — **`#settings/apariencia`**: con el sistema pidiendo menos
movimiento la app no anima, y la fila seguía diciendo «encendido · anima los
cambios de pantalla». Ahora se enseña apagada y deshabilitada, diciendo por
qué; la preferencia guardada no se toca. **Falso positivo descartado de
camino:** el tipo de cambio manual NO está inerte con la vista en «Solo PEN»
—`views.ts:368` lo usa para la línea compartida de su Visa Oro, en dólares—.

`0b0e73c` — el aviso de RESTABLECER no decía cuánto se pierde, mientras el de
RESTAURAR sí: más información en el acto menos peligroso.

**SU REPORTE VISUAL DEL TELÉFONO, 2026-09-22:** «las tarjetas en la app del
teléfono no se ven centradas y las fechas están muy distantes la una de la
otra». Las dos ciertas y medidas:
- La tarjeta activa medía **300 px en un visor de 370**, con 50 px muertos a
  la derecha (`width: var(--kit-card-track)` de `.money-card` clavándola
  aunque esté posicionada con sus cuatro lados). Uso del visor 81% → 94%.
- En las fechas de Crédito: **12 px dentro de una entrada, 17 entre dos** —
  el ojo no las separaba. Ahora 4 y 25, con la fila igual de alta.
- **LECCIÓN:** el primer check medía el MONTÓN entero y cuántas vecinas se ven
  depende del índice del carrusel: −10 en el gate y 4 en la sonda. Un check
  que da otro número en cada corrida no vigila nada.

**SU SEGUNDO REPORTE, EL DEL ZOOM, 2026-09-22:** «voy a algún botón y hace
zoom out o zoom in y termino con la app recortada o con márgenes», y al
insistir: «no sólo es el pellizco, a veces apretar un botón o irse a una subtab
lo hace por defecto». **Tenía razón en insistir: eran DOS causas.**
- `a655ea0` — el doble toque de iOS seguía vivo en **19 a 37 controles por
  ruta** (`touch-action: auto`). `manipulation` quita sólo ese atajo; el
  pellizco sigue, y el check lo comprueba.
- `942a4c4` — el toque SIMPLE: Safari amplía al enfocar un campo de menos de
  16 px. En el diálogo de movimiento, **la descripción a 15 y cuatro `select` a
  13**. Mi primera medición dio cero porque barría rutas SIN abrir el diálogo.
- `9b3ec21` — `100vh` es la ventana con la barra escondida: el cuerpo, el
  diálogo y la paleta la usaban. **La prueba es unitaria a propósito: en
  Chromium `100vh` y `100dvh` valen lo mismo, así que ningún gate de navegador
  lo caza nunca.**
- Descartadas midiendo: ninguna de las 26 rutas desborda a lo ancho.

**`6859705` — sonda nueva `scripts/proximidad.mjs`**, y la familia salió
limpia en quince rutas. El instrumento costó dos intentos: medir entre HOJAS
de texto inventa huecos donde una etiqueta corta o un emoji quedan altos en su
línea.

**`a655ea0` trajo además un defecto real de sincronización:**
`mergePreferences` desempataba por serialización y `"null" >= "900000"` es
cierto, así que una AUSENCIA le ganaba a un valor y la cifra se perdía. Ahora
un valor gana. Mi arreglo anterior de esa prueba intermitente la empeoraba:
fijaba las dos marcas al MISMO número, que es justo el caso que dispara el
desempate ciego.

**SU TERCER ENCARGO, 2026-09-22:** «ve subtab por subtab y comprueba que se ven
bien en todo el scroll, que los gráficos se ven bien, que la información es
consistente, tanto en el perfil personal como en el compartido». Y luego: «no
lo puedo ver en el navegador, por lo que no puedo ver si lo estás haciendo
bien» → **se le mandaron capturas** de su propio libro. Publicar sigue siendo
decisión suya y lleva ~20 commits sin subir.

**DOS SONDAS NUEVAS, y las dos costaron corregirse a sí mismas:**

`scripts/recorrido.mjs` (`50cabbe`, `…`) — recorre el ALTO COMPLETO de cada
subpestaña: errores, gráficos que ocupan sitio sin pintar, texto roto,
desbordes, vacíos mudos. **28 rutas personales + 16 del compartido, limpias.**
Halló y se repararon dos gráficos vacíos: «Saldo mínimo por mes» (una línea
necesita DOS puntos; sus cuentas abren el 20 de setiembre) y «Patrón de gasto
por hora» en la casa (la hora es opcional y ninguno de sus gastos la lleva).
Tres correcciones al instrumento: las subpestañas que se deslizan no
desbordan; una ruta que NO EXISTE en un perfil compartido dejaba la app donde
estaba y se medía la pantalla anterior; y una ruta limpia porque no pintó nada
tampoco está revisada.

`scripts/consistencia.mjs` — los hechos que se cuentan dos veces. **Casar por
rótulo NO SIRVE**: cada pantalla nombra el mismo hecho distinto, y el barrido
automático daba UNA comparación en diecisiete rutas. Los hechos se nombran a
mano (4, con 27 casillas leídas). Con su libro concuerdan los cuatro.

`50cabbe` — **el gate de comportamiento moría con un `fatal` a los 13 checks
de 89**: un guardado lento dejaba el diálogo abierto y su velo interceptaba el
clic siguiente. Una intermitencia borraba el resto de la señal. QUEDA VIVA una
intermitencia en `expense-dialog-creates-its-own-category` (~1 de 5), que ya
no tumba el gate.

**SIGUIENTE:** extender `consistencia.mjs` al perfil compartido —donde el plan,
el reparto y el resumen cuentan los mismos hechos— y seguir por
`#settings/cuenta` y
`#settings/datos-respaldo`, o el (8) con su forma segura —una acción «registrarla
ahora» en la recurrencia, NUNCA automática, porque «nada se postea solo» es
decisión suya del 2026-09-19—. Preguntarle antes.

**RESTO DE SU MENSAJE 1:** la CUOTA todavía no entra
al presupuesto del ciclo de la casa. El libro compartido registra la lavadora
entera el día de la compra, y el plan del ciclo no tiene una línea por la
cuota. El problema de diseño a resolver: **el libro de la casa no puede leer
el libro privado de nadie** —en el teléfono de Renzo el estado de cuenta de
Gonzalo no existe—, así que la cuota tiene que quedar declarada en el libro
compartido sin nombrar la tarjeta ajena. NO improvisar: medirlo primero.

### CONTEXTO DE LA PREGUNTA (ya contestada, ver arriba) — 2026-09-22

Textual: «la lavadora que pago a cuotas es un gasto de la casa que se pagó con
mi tarjeta, ¿cómo se evalúa eso?».

**Medido en el código, no supuesto.** `addHouseholdAdvance`
(`src/state/store.ts:616`) **no tiene campo `installments`**, y `App.tsx:417`
no le pasa `form.installmentCount`. El diálogo sí ofrece las dos cosas a la
vez —el selector de cuotas con tarjeta y «Sí, es de la casa»—, así que se
puede declarar 12 cuotas y la app **descarta el 12 en silencio**.

Consecuencias exactas:

1. **Su tarjeta.** La pierna privada sale sin plan, y `cardCharges`
   (`selectors.ts:266`) sólo amortiza con `plan.count > 1`: los S/ 1,800
   enteros caen en el estado de cuenta de la compra. Crédito › Compromisos
   le pide S/ 1,800 el mes que viene cuando el banco le cobrará una cuota.
2. **El ciclo de la casa.** La pierna compartida es un gasto de la caja con
   la fecha de compra, así que el ciclo registra S/ 1,800 de golpe y
   `householdFunding` calcula «le toca poner» de ese mes sobre la lavadora
   entera.
3. **Su posición** sube S/ 1,800 el mismo día: la casa «le debe» la lavadora
   completa — el marco que él rechazó, amplificado.

**Ya cerrado sin tomar la decisión, `117d2c0`:** el formulario deja de
aceptar una instrucción que tira. Con «es de la casa» encendido y cuotas ≥ 2
el guardado se rechaza con el aviso en el propio campo de cuotas. Medido con
el mutante: sin la guarda se escribían **2 movimientos en el libro de la casa
y 1 en el suyo**, con el plan perdido. El gate del hogar gana su Visa en la
semilla —sin tarjeta en su libro el selector de cuotas no aparece—, los 16
checks anteriores siguen verdes y el nuevo es
`household-advance-refuses-to-drop-the-installment-plan`.

**La bifurcación, y es suya:** lo que la casa CONSUMIÓ hoy son S/ 1,800
(devengado), y la plata que la casa necesita poner fluye en 12 meses por su
tarjeta (caja). El producto ya distingue devengado de caja en otros sitios.
NO tocar esto hasta que él elija.

### `#analisis/compras` con seis meses sembrados — CERRADA, `f1d535b`, NO LA REHAGAS

**La cifra:** sembré seis meses de su libro (marzo–agosto, cuenta anclada el
1 de marzo) y los CUATRO paneles de doce meses dibujaban **cinco meses** de
«0 compras · 0 días con gasto · promedio S/ 0.00 · mediana S/ 0.00» de
octubre a febrero, cuando la app no existía para él.

**Lo que esto corrige del propio registro:** la entrada de
`#analisis/indicadores` (`dc7efe0`) afirma que «ninguna serie de Análisis
presenta ya como cero los meses en que la app no sabía nada». Era falso:
estas cuatro se quedaron fuera de aquel barrido. Una afirmación de
exhaustividad en el registro no es una medición.

`monthlyExpenseActivity` gana `observed`, anclado en la **primera noticia**
del libro en esa moneda: el ancla más temprana de cuentas, tarjetas y
préstamos, **o el primer gasto registrado si llegó antes** —una cuenta
anclada tarde no borra un gasto anterior—. Los ocho mapeos de `App.tsx`
pasan `null`, que es lo que `BarDuo` ya dibuja como «Sin dato».

Los dos lados están pinados: un hueco POSTERIOR a la primera noticia sí es
un cero cierto y se dibuja. Comprobado en `timeseries.test.ts` (dos casos
nuevos más la igualdad profunda que ya existía) y en la ruta con
`months-before-the-book-are-not-months-without-purchases`. Mutante:
`observed: true` fijo.

**La trampa del check, y la cacé a tiempo:** la primera versión barría «las
tablas de doce filas» de la ruta y salía verde midiendo OTRAS series. Los
cuatro paneles se buscan ahora por su clase
(`.analysis-expense-frequency|-ticket|-refunds|-upper-range`), y se
comprueba que cada tabla tenga 12 filas y 2 columnas de datos: el rótulo
del mes es un `th`, así que recortar la primera celda dejaba media
comprobación.

**HALLAZGO ABIERTO, medido, es el SIGUIENTE:** los conteos se imprimen con
decimales. La tabla para lector de pantalla de «Compras y días con gasto»
dice «4.00 compras» y «1.00», porque `celdaDeSerie` y `ChartTip`
(`ChartKit.tsx:226` y `:59`) aplican `fmtValue` con dos decimales a toda
serie. Un conteo no tiene céntimos. Cuidado al repararlo: `unit=""` también
se usa con `suffix="%"` y `suffix=" meses"`, donde los decimales sí
importan; la condición es `unit === "" && !suffix`.

### `#gastos/movimientos` con reembolsos y repartos — CERRADA, `f20867c`, NO LA REHAGAS

Sembré dos gastos «me lo deben» y dos repartidos entre categorías. Los
reembolsables ya tenían su insignia en la fila. Los **repartos**, no.

**La cifra, y está en la demo que se envía —no hizo falta sembrar nada:**
«Mercado semanal» son S/ 284.60 divididos en S/ 235.60 de Alimentación y
S/ 49.00 de Recibos. `categoryComposition` (`selectors.ts:1931`) **reparte**
el movimiento, así que Análisis imputa esos S/ 49.00 a Recibos, mientras la
fila de Gastos decía «Alimentación · S/ 284.60». Los **S/ 49.00 no aparecían
en ninguna fila** de la lista: el gasto existía en el análisis y no tenía de
dónde venir en Gastos. Dos superficies leyendo el mismo movimiento y
discrepando en S/ 49.00.

La causa está en la frontera: `DisplayTx` (`state/display.ts:219`) **no
llevaba `splits`**, así que la fila no podía saberlo aunque quisiera. Ahora
los lleva, el rótulo deja de atribuirle el total a una categoría —«Repartido
en 2 categorías»— y debajo va el reparto con sus cifras, que suman el monto.

Guarda: un reparto de una sola parte no es un reparto. Sin ella el rótulo
decía «1 categorías», que es la familia de plurales ya barrida antes.

Medido a 402 px: la línea ocupa **180 px de los 328** de la fila, sin
desbordar ni recortarse. Comprobado con
`a-split-row-names-every-category-it-divides-into` (rótulo, las dos
categorías, los S/ 49.00 y que el reparto sume el total). Mutante: quitar la
línea.

**Queda abierto, con su cifra:** `movementFromForm` nunca escribe `splits`
(`display.ts:440` y `:445`), así que **nadie puede crear un reparto desde la
app**: llegan sólo por la demo y por el importador de extractos. La lectura
ya es honesta; la puerta de escritura es una decisión suya, no un defecto
que cerrar de oficio.

### `#analisis/tendencias` con meses cerrados — CERRADA, `1aa6590`, NO LA REHAGAS

Sembré **siete meses cerrados** en su libro (feb–ago 2026, sueldo y tres
gastos por mes) y abrí Tendencias en horizonte **Año**, que es el estado que
nunca se había ejercido: con un solo mes de datos los paneles se negaban con
«Se necesitan al menos meses completos».

**La cifra:** la composición del año imprimía «Transporte · **S/ 6.70 · 0%**»
—el monto al lado desmintiendo al porcentaje— y las cuatro partes impresas
sumaban **99 %**. El valor real es 0,034 %.

Cero y cien no son cifras redondeadas, son **afirmaciones**: nada y todo. El
redondeo no tiene permiso para hacerlas cuando el valor no las cumple.
`sharePercentLabel` (`src/data/format.ts`) devuelve «<1%» y «>99%» en esos dos
bordes, con sus espejos negativos «>-1%» y «<-99%», y redondea en todo el
resto del recorrido.

Aplicado en los trece sitios que imprimen una parte: la dona entera (centro,
leyenda, etiqueta accesible y tabla para lector de pantalla), la leyenda de
`Charts.tsx`, el gasto y el fijo de la tira del mes, y en Análisis el gasto
acumulado, los ingresos, el margen, el medio principal y el día de mayor
gasto. El Kit va con la app.

**Comprobado** en `src/data/__tests__/share-percent-label.test.ts` (6 casos,
incluida la cifra medida) y en la ruta real con
`a-share-with-money-in-it-is-never-printed-as-zero-percent`. **Mutante que lo
mata:** volver a `Math.round` en la leyenda de la dona.

**La trampa del check, y costó un intento:** la dona agrupa de la **quinta**
categoría en adelante en «Otros», así que una migaja sembrada en el libro de
la demo —que tiene muchas categorías— se escondía en ese bucket y el estado
no se ejercía. El libro de Gonzalo tiene cuatro categorías y la cuarta es la
migaja. El check deja el libro con pocos gastos antes de medir. Escrito aquí
porque es la misma familia de siempre: **un check que pasa sin ejercer el
estado**.

### `#inicio/calendario` con eventos — CERRADA, `d930877`, NO LA REHAGAS

«FIJO · — · 0% del gasto» con gastos registrados y ninguno fijo: el valor
negaba el hecho y su propio detalle le ponía un porcentaje, mientras Gastos
ya decía «S/ 0.00 fijo». §V3.16 tiene su excepción escrita —cuando el hecho
EXISTE y vale cero, el cero se imprime— y `MoneyMetric` aplicaba la regla
sin ella.

**La lección:** §V3.16 se ha aplicado varias veces en este loop, y aquí se
había aplicado DE MÁS. La regla tiene dos mitades y sólo se estaba usando
una. Al invocar una regla del producto, leer su excepción.

**BARRIDO HECHO en `0ca7e7c`:** de los catorce sitios que esconden un cero,
había uno más con el mismo defecto —la fila de presupuesto decía «GASTADO —»
mientras afirmaba «Disponible S/ 220.00» y «Uso 0%»—. Los otros doce están
bien: un día sin ingreso, un mes sin gasto; ahí el hecho no existe.

**Y UN TEST FLOJO MENOS, en el mismo commit:** «tocando la misma preferencia,
gana la última» falló UNA vez en una corrida completa y no se reprodujo en
siete más. Ya arrastraba un intento anterior de arreglo por lo mismo. Ahora
las dos marcas se fijan a mano y se comprueba en los dos sentidos. **Un fallo
que no se reproduce es peor que uno que sí**: si no se puede reproducir, se
quita la dependencia entera en vez de adivinar cuál de las dos rutas falló.

**Y dos trampas ya conocidas, otra vez:** el check buscaba «Fijo» cuando
`innerText` devuelve «FIJO», y la demo tiene gasto fijo, así que el estado
del cero no se ejercía sin recortarlo a propósito.

### `#cuentas/movimientos` con transferencias — CERRADA, `b1ad531`

Eligiendo una cuenta, la transferencia mostraba sus DOS piernas: la de la
cuenta elegida y la de la otra. En una vista titulada con el nombre de una
cuenta uno suma lo que ve, y las cifras a la vista daban +S/ 500.00 cuando
Efectivo se movió +S/ 300.00. Ahora la fila filtrada enseña sólo su pierna,
y el encabezado sigue diciendo el recorrido completo. Sin filtro no cambia
nada.

**Barrido cerrado:** una fila rotulada que desaparece cuando falta su dato.
Limpio — los dos casos omiten algo que de verdad no existe (el próximo pago
de un préstamo saldado, el saldo de una cuenta común que no hay) y los dos
están razonados.

### `#credito/resumen` con TEA declarada — CERRADA, `ecfe4e4`, NO LA REHAGAS

Con tasa declarada y sin pago mínimo, la fila de «Costo de tu crédito» perdía
EN SILENCIO su línea más útil —«Pagando solo el mínimo»— sin decir qué
faltaba, mientras la fila de arriba sí sabía decir «Tasa · Sin declarar».

**Las cifras son exactas y se verificaron:** 89.9% TEA da 5.49% mensual, S/
15.03 sobre S/ 273.74, un mínimo del 5% son S/ 13.69 —por debajo del
interés— y por eso «No baja» en rojo.

### `#gastos/presupuesto` con presupuesto puesto — REVISADA Y LIMPIA

Con un plan por encima del límite y un gasto por encima del plan, los tres
niveles cuadran: «Excede el presupuesto por S/ 500.00» sobre una base de
2 000 con 2 500 asignados, un macrogrupo al 127% y una subcategoría al 559%.

### `#credito/compromisos` con cuotas sembradas — CERRADA, `f072dbd`

«Próxima: oct. 26» nombraba el mes en que la cuota se FACTURA; con cierre 4
y pago 1, esa cuota se paga el 1 de noviembre. Es la ambigüedad que cerró
`c0dfca0` en el resto de Crédito y esta fila se había quedado fuera.

**Las cifras del panel están BIEN y se verificaron con cuotas sembradas**
—una de 12 con S/ 400 de interés, otra de 6 ya empezada—: «ya comprometido»
suma lo pendiente de los tres planes, «cuota del próximo mes» son las tres
de octubre, y el «interés pendiente» es el prorrateado de las 11 que faltan,
no el total. No hay que volver.

**Y la primera versión del arreglo repitió el defecto de anoche:** escribía
«1 nov.» mientras el panel vecino decía «01-nov.». Al añadir una fecha,
mirar con qué formateador la escriben sus vecinas.

### `#analisis/*` con perfil compartido — CERRADA, `f32c6c2`, NO LA REHAGAS

Decía «Agrega movimientos para ver la comparación» con tres gastos y dos
aportes registrados: el panel sólo miraba si había INGRESO, y una casa no
tiene ingreso propio —los aportes entran como transferencias—, así que el
mensaje salía siempre y era falso siempre. El resto hereda bien lo de anoche.

**UNA PRUEBA EXISTENTE CAZÓ MI PROPIA REDACCIÓN:** la primera versión
terminaba en «…como aportes de sus integrantes, no como ingreso propio», la
construcción «no es X sino Y» que él señaló como AI slop.
`household-vocabulary` la detectó en el mismo commit. **Esa prueba vigila lo
que escribo yo, no sólo lo que había**; cuando falle, la redacción está mal.

### `#ingresos/recurrentes` sembrado — CERRADA, `ae33e80`, NO LA REHAGAS

Una regla ANUAL decía «Próxima: 1 feb.» para una fecha de 2027: estando en
setiembre de 2026 se lee como el febrero que ya pasó. `dayMonthMaybeYear`
añade el año sólo cuando no es el de hoy.

**El resto hereda bien los arreglos del lado de gastos** —la casilla ya no
promete automatismo, el equivalente mensual declara «3 de 4 reglas; sólo las
de PEN»— y la ausencia del botón de registro en Ingresos es deliberada.

### `#metas` con metas sembradas — CERRADA, `ab72f66`, NO LA REHAGAS

Con una meta cuya fecha ya pasó, la pantalla decía «necesitas S/ 2,500.00/mes
para el 15 jul. 2026» estando a 22 de setiembre: `monthsUntil` recorta a UN
mes cualquier fecha vencida. Peor, «PRÓXIMA FECHA» apuntaba a esa meta —julio
anunciado como lo que viene, en setiembre— y «NECESARIO AL MES» sumaba la
cuota imposible: S/ 7,500 cuando lo exigible eran S/ 5,000.

**La lección:** un `Math.max(1, …)` sobre un plazo convierte lo vencido en
inminente sin que nadie lo note.

**BARRIDO HECHO en `bdd26e0`:** de los seis topes del código, otro estaba
sobre un plazo —`goalFundingPace`— y el gráfico «Ritmo reciente frente al
necesario» seguía pidiendo cuota mensual por una meta vencida. Los otros
cuatro dividen por un número de muestras y están bien.

**Y ojo con lo que dejó ver:** arreglar Metas CREÓ la divergencia, porque
Análisis contestaba lo mismo de otra forma. Al reparar una lectura, buscar
quién más contesta esa pregunta antes de cerrar el tick.

### El perfil COMPARTIDO en Inicio, Cuentas y Gastos — CERRADO, `eb5b854`

Una fila de gastos de la casa decía «Comida · Caja de la casa · **debit**»:
la clave del modelo, en inglés. `mediumLabel` devolvía la clave cuando no la
encontraba en su mapa, así que cualquier documento con un valor fuera del
enum enseña su jerga. Ahora se calla; la lectura por medio dice «Otro medio».

**Lo demás del perfil compartido está bien y no hay que volver:** la barra
ofrece Hogar en vez de Inicio —`#inicio/*` es sólo una URL de repliegue, como
`#analisis/panorama`—, la cuenta de la casa cuadra con su caja en cero.

**Y la semilla del gate escribía datos INVÁLIDOS:** `paymentMedium: "debit"`
no existe en el enum y el esquema lo rechazaría, pero entra por
`localStorage` saltándose la validación.

**BARRIDO HECHO en `3a24553`:** CUATRO de los siete gates con semilla
sembraban documentos imposibles —gastos sin `behavior`, un gasto sin
`paymentMethod`, una cuenta de tipo «checking» que no existe y otra sin
`openingAsOf`—. `gate-seeds-are-valid.test.ts` ejecuta cada `seed` contra un
`localStorage` de mentira y la pasa por `documentSchema`; la única exclusión
es `corrupt-data-qa`, que siembra roto a propósito. **Un gate que lee un
documento imposible mide un estado que nadie va a ver**, y esto explicaba el
«0% fijo» del hogar: sus gastos no tenían comportamiento.

### `#cuentas/medios` — CERRADA, `a9e7ae1`, NO LA REHAGAS

La ruta en sí está bien —cada medio se edita desde su fila, el selector
ofrece «Sin asociar», el campo es opcional de verdad—, pero la relación que
declara NO llegaba a ningún sitio: `instrumentAccount` está exportada y
probada y sólo la tocaba su propio archivo de pruebas. Al registrar, el
diálogo pedía la cuenta aparte y el rótulo decía que el medio era
«independiente de la cuenta». Ahora el medio mueve la cuenta que declara.

**La lección, tercera vez que aparece:** un selector exportado, probado y
sin llamadas es una feature que no existe.

**BARRIDO HECHO en `090b3d3`:** salieron otros SEIS sin una sola llamada
—`cardLimitForCurrency`, `debtSchedule`, `balancesView`, `incomeKindLabel`,
`displayTrend`, `goalOptions`—. Se revisó uno por uno: ninguno era una
feature sin puerta como `instrumentAccount`, sino superficie superada, así
que se borraron. **El barrido cuenta las apariciones dentro del archivo Y
fuera, excluyendo pruebas**; escrito sin contar el propio archivo daba
veinte falsos positivos, porque muchos helpers sólo se usan donde se
definen.

**Y el check no comprobaba nada a la primera:** la cuenta ya era la que el
medio declara, así que no distinguía «la movió» de «ya estaba». Cuando un
check verifica un CAMBIO, hay que dejar el estado inicial distinto a
propósito.

### `#credito/prestamos` — CERRADA, `1f69d69`, NO LA REHAGAS

«FALTA · No se amortiza» es la frase más grave de esa pantalla y se quedaba
callada sobre el porqué, teniendo el número calculado: el bucle compara el
interés del mes contra la cuota y lo descartaba. Ahora dice los dos.

**Lo demás está BIEN y no hay que volver:** con tres préstamos sembrados
—con tasa y pagos, sin tasa, en dólares— los saldos son derivados, el plazo
se simula mes a mes CON interés en vez de dividir saldo entre cuota, «Falta»
ya iba en rojo y el préstamo sin plazo pactado deriva el suyo.

**Anotado, superficie dormida:** `termMonths` se guarda, se valida y se
sincroniza, y no lo lee ningún selector; el formulario tampoco lo pide. Hoy
sólo llega desde un respaldo o la demo.

### `#gastos/recurrentes` — CERRADA, `f8c801c`, NO LA REHAGAS

«REGLAS ACTIVAS · Se repiten sin que las registres» prometía que la app
postea sola. No lo hace —`materializeDueRecurringExpenses` está probada y
nadie la llama— y la misma pantalla lo desmentía dos paneles más abajo con
un botón «Registrar este gasto». Y una regla pagada con TARJETA decía «Sin
cuenta · fuera del pronóstico», tratándola de mal configurada cuando está
completa.

**La lección, y confirma lo de `#analisis/reportes`:** su libro NO tiene
reglas de gasto, así que esta pantalla sólo se había visto vacía en todo el
barrido. Sembrando cuatro —mensual, con tarjeta, semanal y anual—
aparecieron dos defectos de golpe. **Cuando una ruta sale limpia porque
está vacía, no está revisada: hay que sembrarla.**

### `#settings/apariencia` — CERRADA, `a1eda5a`, NO LA REHAGAS

De los tres controles, dos describen lo que pasa al ENCENDERLOS y el del
medio describía lo que pasa al apagarlo: «Movimiento funcional · Reduce
trazos y transiciones», junto a un interruptor que está encendido cuando SÍ
hay movimiento. Ahora dice lo que da encendido y, en la misma frase, qué se
gana apagándolo.

**La lección:** en una lista de interruptores, la descripción de cada uno
tiene que hablar de la MISMA posición. Basta que uno hable de la contraria
para que el lector desconfíe de los tres. Revisado en los dos temas.

### `#hogar/aportes` — CERRADA, `b883f3f`, NO LA REHAGAS

Mostraba «S/ 1,700.00» sin decir de cuándo, única de las cuatro sin mes ni
selector. El código decía que estaba excluida a propósito porque «su propia
pantalla ya la acota» — y no la acotaba, mientras el dato sí seguía al
`monthKey` de las otras pestañas. Para cerrar un ciclo no había forma de ver
el anterior.

**La lección:** un comentario que describe una garantía que el código NO da
es peor que no tenerlo; fue lo que mantuvo esto en pie. Cuando un comentario
justifique una excepción, comprobar que lo que promete a cambio existe.

### `#hogar/resumen` — CERRADA, `c033953`, NO LA REHAGAS

El mismo vencimiento se leía «20 sep» aquí y «20 set.» en Acuerdos. La app
tenía TRES abreviaturas de mes: «sep» (date-fns con locale `es`, la de
España), «set.» (`Intl` con `es-PE`, la de acá) y «set 26» (es-PE con el
punto quitado a mano, en Compromisos). Queda la del país, con su punto.

**PENDIENTE DE SU DECISIÓN, no lo cierres tú:** esa pantalla abre con «Queda
por pagar S/ 200.00, y la cuenta común tiene S/ 200.00: alcanza». La frase
contesta «¿alcanza para devolverle a la gente?», la pregunta que él rechazó
el 2026-09-20 («eso de que la casa me debe o Renzo me debe no me gusta ese
concepto»), y el plan dice explícitamente que no se reuse
`householdSettlementCoverage`. Su reemplazo —el fondo de la casa— es la
Fase 3 completa del plan. Un tick de pulido no la improvisa.

### `#hogar/acuerdos` — CERRADA, `bfb9791`, NO LA REHAGAS

Dos paneles uno encima del otro contestaban distinto a «¿el alquiler ya se
registró?»: el de fechas lo daba por pagado y el plan decía «Todavía sin
registrar». El panel de fechas acepta tres pruebas de pago; el plan miraba
sólo `recurringRuleId`, que únicamente escribe `postRecurrence` — y como
nada se postea solo, registrar a mano dejaba la regla eternamente sin
registrar y el plan declaraba el 100% del gasto sin partida. Ahora las dos
primeras pruebas viven en `movementsMeetingRule`, compartida.

**TERCERA VEZ en este loop que dos varas para un mismo hecho acaban
discrepando** (cobertura, carriles de tarjeta, y esto). Cuando dos
superficies contesten la misma pregunta, la respuesta se escribe UNA vez.

**Y el helper de pruebas volvió a morder igual:** descartaba
`recurringRuleId` como antes descartaba `advanceFor`, así que la primera
prueba medía un gasto suelto y pasaba por la razón equivocada. Al escribir
una prueba sobre un campo poco usado, comprobar primero que el helper lo
conserva.

### `#hogar/reparto` — CERRADA, `4a3a987`, NO LA REHAGAS

Titulaba «Presupuesto del ciclo» una cifra que es `max(planeado, gastado)`:
sin plan y con el plan rebasado, quien la fija es el gasto. Ahora dice «Gasto
del ciclo · se pasó del plan de S/ 1,620.00».

**`qa:hogar` ESTABA EN ROJO y no era mío:**
`household-dues-are-shown-with-their-limit` buscaba «vence», y el mismo
vencimiento se lee «vence el 20 sep» antes de la fecha y «venció» después.
Pasaba hasta el día 20 y se caía solo el 21. **Un check que depende de qué
día se corre no comprueba el producto.** Buscar más regex atadas al
calendario.

**Y la lección grande del tick:** este gate resiembra `localStorage` en CADA
carga con `addInitScript`, así que las mutaciones para forzar un estado se
borran solas y los tres lados miden lo mismo. Cuando la sonda no puede
sembrar el estado, la decisión se saca a una función PURA y se prueba ahí;
el navegador comprueba sólo que lo renderizado concuerde consigo mismo.
Perseguirlo con más seeding habría dado un check verde que no comprueba
nada.

### `#settings/telefono` — CERRADA, `2a448b4`, NO LA REHAGAS

«Un archivo con los tres perfiles» con el tres escrito a mano, de cuando el
modelo suponía tres espacios. Él tiene UNO. Ahora sale del registro.

**DOS VECES ESTUVO MAL ESCRITO EL CHECK, y las dos son de método:**

1. Lo escribí RECORTANDO el registro a un perfil, copiando los checks
   anteriores. Pero la demo ya trae uno: los dos lados medían lo mismo y no
   comprobaba nada. El estado que faltaba se conseguía AÑADIENDO. Antes de
   copiar la forma de un check, mirar qué trae la semilla.
2. Con tres perfiles la app pregunta qué espacio abrir antes de dibujar, así
   que la ruta no existía y el check comparaba contra `undefined`. Hay que
   elegir espacio primero — la misma lección de E7b, que ya costó un tick.

### `#settings/perfiles` — CERRADA, `8090d43`, NO LA REHAGAS

«1 USD = S/ 3.5 · declarado el 2026-09-20»: el número interpolado crudo y la
fecha en formato de almacenamiento, dos fugas del modelo en una línea. La
misma fecha salía en ISO en Cuentas y en Crédito. Ahora las tres usan el
mismo formateador y la tasa lleva de dos a cuatro decimales.

**Se deja en ISO a propósito** la vista previa del reporte en
`#analisis/reportes`: esa tabla muestra lo que llevará el CSV, y
castellanizarla sería mentir sobre el archivo. El check lo excluye
explícitamente.

**La lección:** el barrido del medio centavo NO cazó «S/ 3.7» durante un tick
entero, sólo porque `settings/perfiles` no estaba en su lista de rutas. **Un
barrido vale lo que vale su lista.** Al escribir uno, enumerar las rutas a
conciencia y revisarlas cuando aparezca una superficie nueva.

### `#settings/cuenta` — CERRADA, `cb4a0d1`, NO LA REHAGAS

Mostraba «t is not iterable» —nombre de variable ya minificado— como estado
de su cuenta. La API devolvía HTML donde se esperaba JSON,
`response.json()` fallaba, el código seguía con `{}` como si el servidor
hubiera contestado y el primer `for … of` reventaba. Dos capas: un 200 sin
JSON se declara fallo de contacto, y `mensajeParaLaPersona` filtra lo que
llega a la pantalla en los cuatro sitios que enseñaban `error.message` crudo.

**La lección de método, y es nueva:** con DOS capas que se cubren entre sí,
ningún mutante suelto pone nada en rojo — cada una basta para que la
pantalla quede limpia. La defensa en profundidad es correcta, pero obliga a
pinar CADA capa con su propia prueba unitaria; si no, quitar una es gratis.

### Ecos: filas que repiten sus propias palabras — `0fb5350`

Cada carril de moneda de una tarjeta mostraba «Deuda actual» con la MISMA
cifra que la cabecera del carril. Metida en el desglose, la fila no sumaba
nada; sin ella, las casillas suman la cabecera, que es la identidad del
producto (deuda = este mes + próximo + más adelante). El check comprueba la
SUMA, no la ausencia del rótulo.

**Los otros ecos NO son defectos, no los reabras:** su cuenta de efectivo se
llama «Efectivo» y sus medios conservan los nombres por defecto
(«Transferencia», «Tarjeta de débito»), así que nombre y tipo coinciden por
sus datos.

**La trampa, y es nueva:** el parser del check trataba «S/ 1,649.00» como
formato europeo, devolvía NaN y ese carril se caía del recorrido EN
SILENCIO — el verde se apoyaba en el único que sí parseaba. En es-PE la coma
son miles y el punto los decimales. Todo check que lea importes del DOM
tiene que imprimir cuántos midió.

### `#inicio/calendario` — CERRADA, `937d59c`, NO LA REHAGAS

S/ 6.70 salía «S/ 6.7» en la celda del calendario y en el centro de las donas
de dos rutas de Análisis: dos formateadores compactos con el mismo recorte.
La celda redondea ahora a soles enteros —mide unos 50 px— y el exacto vive en
su nombre accesible y en la lectura del día; la dona usa el formato de cifra,
no el de eje. Se conserva «S/ 6.8 mil», que es magnitud declarada.

**DOS AFINADOS DE MEDICIÓN, los dos de método:**

1. La primera versión del check marcaba «S/ 6.8 mil» como defecto. La señal
   estaba mal escrita: se persigue el medio centavo que se hace pasar por
   exacto, no la magnitud declarada.
2. El mutante de la dona sobrevivió DOS veces. Primero porque las cifras de
   la demo están en miles y nunca muestran decimal; después porque al
   recortar el libro a un gasto de S/ 6.70, ese gasto conservaba su fecha y
   caía en un mes anterior, así que la dona NO SE DIBUJABA. **Un barrido
   sobre una pantalla que no se pintó no comprueba nada.** Al sembrar un
   estado hay que verificar que la superficie bajo prueba exista.

**Barrido cerrado:** cualquier cosa derivada de un `id` interno mostrada a una
persona. Limpio; el número inventado del carrusel era el único caso.

### `#inicio/tarjetas` — CERRADA, `0ea9163`, NO LA REHAGAS

La cara del carrusel mostraba «•••• •••• •••• 7371»: dígitos sacados de
trocear el identificador interno, con el formato que cualquiera lee como su
número de tarjeta. El modelo no guarda ninguno. Y el NOMBRE no se mostraba,
así que sus dos tarjetas Scotiabank se distinguían únicamente por ese número
falso. Además «DÉBITO» estaba escrito a mano para toda cuenta —su Efectivo
salía como tarjeta de débito— y el subtítulo repetía el nombre tres veces.

**La lección, y es la más grave del barrido:** un dato INVENTADO con el
formato de un dato real es peor que un dato ausente, porque nadie lo
cuestiona. Buscar en el resto de la app todo lo que se derive de un `id`
interno para mostrarse a una persona: un id es una clave, no información.

### `#analisis/reportes` — CERRADA, `c5152d8`, NO LA REHAGAS

El CSV escribía `expense` y `flexible` —claves internas— en un archivo que se
abre en Excel, mientras la vista previa de la misma pantalla decía «Gasto» y
«Flexible». Ahora las dos toman el nombre del mismo sitio. El pie que enumera
las siete columnas exportadas se verificó descargando el archivo: las cumple.

**La lección, y es la más transferible del barrido:** SUS DATOS ESCONDEN
DEFECTOS. Su único gasto es `flexible`, que se escribe igual en los dos
idiomas, así que la mitad del defecto era invisible con su libro; `fixed`
sólo aparece en la demo. Cuando un valor de enum coincide por casualidad con
la palabra correcta, hay que probar los OTROS valores del enum.

### `#analisis/plan` — REVISADA Y LIMPIA, NO LA REHAGAS

Las tres cifras dicen «—» con su motivo, los paneles vacíos indican dónde
actuar («Define un presupuesto en Gastos → Presupuesto») y el gráfico de 12
meses se niega con su base.

**CERRADO en `af4cfbe`:** eran exactamente DOS párrafos de instrucciones en
toda la app, los dos en las pantallas de taxonomía. Se retiraron: lo que
explicaban lo demuestra ahora la propia lista —el macrogrupo cuenta
subcategorías, la hoja cuenta movimientos—. La primera fila sube de y=415 a
323 en Gastos y de 335 a 267 en Ingresos.

**Y la lección que dejó `#ingresos/categorias`:** la taxonomía de ingresos
tenía EL MISMO defecto del texto constante y se quedó sin reparar varios
ticks, porque el check miraba una sola de las dos pantallas simétricas.
Cuando dos pantallas son espejo, el check tiene que mirar las dos en la
MISMA aserción; si no, se separan y nadie lo ve.

## E9 — CERRADA, commit `c0dfca0`, NO LA REHAGAS

«Pago del próximo» era un residuo y metía en la misma casilla lo que se paga
el 15 de octubre y lo que se paga el 15 de noviembre. Ahora la apertura
tardía sale del residuo, cada casilla muestra su fecha, y la casilla de lo
posterior se llama «Más adelante» porque no siempre son cuotas.

## E11 — CERRADA: era el emulador, no el producto

El corte por la derecha que se veía en el simulador **no existe en su
iPhone**. Él, 2026-09-21: «en este emulador, cuando se abre la aplicación, se
ve como todo mucho más grande. Pero de hecho en mi iPhone es como que se
ajusta, no se ve tan grande. Es más, no se ve cortado tampoco normalmente».

Concuerda con lo medido: Chromium a 402×874 da `scrollWidth` 402 y ningún
elemento fuera. Sólo el simulador lo muestra, y además muestra todo a mayor
escala. **NO LA REABRAS** sin una captura de su teléfono real.

## E7b — cerrada, y la lección que dejó

El registro del invitado tenía los dos perfiles y los dos documentos, la ruta
era la correcta y no había ningún error… pero `.app-shell` no existía, y lo
leí como «pantalla en blanco». Con DOS espacios la app pregunta cuál abrir
antes de dibujarse: era el selector de siempre. **Una pantalla que no es la
que esperabas no es una pantalla rota**; antes de declarar defecto, leer qué
hay de verdad en el cuerpo del documento.

## E8 — lo que ya se midió y salió limpio

Con su documento REAL en `#analisis/panorama` a 390 px: `desalineadas: []`,
`fuera: []`, `desplazaX: 0`. Si vuelve a salir limpio, el hallazgo es que su
captura no es esa ruta: recorrer `#inicio/tarjetas`, `#inicio/calendario` y
`#analisis/indicadores` antes de declarar nada.

## E9 — la cifra que lo define

Visa Clásica (cierra 21, paga 15): una deuda del 20-set se paga el 15-oct y una
del 22-set el 15-nov, y las dos salen en «pago del próximo».
`nextStatementAccruing` es un RESIDUO, no «lo que cobra el siguiente cierre».

## El simulador de iOS: cómo usarlo (destapa lo que Chromium no)

Está adjunto (iPhone 17, **402×874 puntos**, origen arriba a la izquierda) y la
app ya está **añadida a la pantalla de inicio**: su icono está en (340, 227) y
se abre en modo app, sin barras de Safari. `open_url` abre Safari, no la app.

- Servir la app CON su API: `npx wrangler@4.113.0 dev --config wrangler.jsonc
  --port 4200 --local` en segundo plano. El simulador entra por
  `http://localhost:4200`.
- **Los gates NO corren contra `wrangler dev`**: fallan por la API real, que no
  es lo que miden. Para los gates, `npx vite preview --port 4201 --strictPort`.
- No hay consola ni `inspect` disponible en el simulador: lo que se mide, se
  mide en Chromium o se pinta en la página. Y pintarlo **no siempre llega**:
  el service worker sirve el armazón cacheado y el diagnóstico inyectado en
  `dist/index.html` no apareció nunca.
- **El simulador NO renderiza a la escala de su teléfono.** Todo se ve más
  grande y se corta por la derecha; en su iPhone no pasa. Sirve como PISTA,
  nunca como veredicto: lo que salga de ahí se confirma midiendo. Las dos
  cosas que sí eran defectos —los botones invisibles— se confirmaron con
  cifras en Chromium (contraste 1.0, fondo transparente), no por su aspecto.
- El icono guardado conserva el HTML viejo hasta que el service worker se
  actualiza. Si un cambio no aparece, borrar el icono y volver a añadirlo.

### Su documento real, para probar con datos de verdad

Él lo autorizó. Traerlo, sembrarlo con `addInitScript` bajo su propio
`profileId`, y **borrar la copia local al terminar**:

```bash
npx --yes wrangler@4.113.0 d1 execute flowtracker-sync --remote \
  --config wrangler.jsonc --command "SELECT payload FROM account_documents LIMIT 1" --json
```

## Cifras que no conviene volver a medir

- Cadena de paddings a 390 en Crédito: 16 + 24 + 16 + 16 = **72 por lado**.
- Tira de subpestañas en Análisis a 390: **449 → 390**; su contenido mide 939.
- Suites: **897 unitarias** en 80 archivos, **39 del relay**. `qa:phone` **23
  checks**, `qa:behavior` **79**, `qa:hogar` **16**, `qa:ciclo` **6**, `qa:safari` **8**, `qa:corrupto` **4**, `qa:kit` **31**, `qa:a11y` **118**, `qa:empty` **5**, `qa:respiro` 1.
- `#gastos/movimientos` a 402 con su documento real: primer gasto y=1065 →
  **765**; cabecera 412 → 253; grupo vacío 210 → 69.
- Botón deshabilitado, contraste compuesto: **1.0 en claro** y 15.86 en oscuro
  antes; **5.48 y 7.36** después.
- Botón habilitado fuera de `.app-shell` antes del arreglo: `background-color:
  rgba(0,0,0,0)`, `background-image: none`, `--btn-hue: ""`.

## Pendiente que sólo puede hacer él

```bash
cd /Users/gonzaloalmendariz/Documents/FlowTracker && npm run cloudflare:migrate:remote
```

La migración `0003_shared_profiles.sql` está aplicada en local y **falta en
remoto**. Sin ella la invitación no sirve en producción.

```bash
cd /Users/gonzaloalmendariz/Documents/FlowTracker && npm run cloudflare:deploy
```

Hay **19 commits sin publicar**.

Y sigue pendiente su puerta humana para pasar ADR-0010 —con su Enmienda 1— de
«propuesto» a «aceptado».

## Trampas que ya costaron un tick

- Un `@media` no añade especificidad: si la regla base está más abajo en el
  archivo, gana ella. Cuatro veces en `src/styles.css`.
- Un mutante que no compila no es un mutante: el build falla y se sigue
  sirviendo el bundle viejo, «pasando».
- `vitest` no comprueba tipos.
- Medir la señal equivocada: para la tira cortada medí si la página se
  desplazaba —no lo hacía ni antes ni después— y casi descarto un arreglo real.
- Borrar `localStorage` no borra IndexedDB.
- `innerText` devuelve el texto ya transformado por CSS (mayúsculas).
- `innerWidth` se infla cuando algo desborda; usar `documentElement.clientWidth`.
- Los correos del e2e se reutilizan entre checks: una colisión deja un paso
  entero sin ejecutarse y el fallo aparece tres pasos después.
- La terminal de Gonzalo abre en `~`: todo comando lleva el `cd` completo.
- Las tildes precompuestas rompen una expresión escrita con comodines: «M..S»
  no casa con «MÁS». Comparar por un tramo sin tildes.
- **Probar en un solo tema esconde defectos enteros**: el botón deshabilitado
  tenía contraste 1.0 en claro y 15.86 en oscuro, y las pruebas sembraban
  oscuro. El simulador arranca en claro y lo destapó en el primer vistazo.
- **Arreglar la primera regla que aparece en el grep no basta**: el botón tenía
  DOS reglas y ganaba la segunda. Enumerar las reglas que de verdad le aplican
  al elemento, no buscar por nombre en el archivo.
- Un atajo `background` con un `var()` vacío dentro se invalida ENTERO y deja
  el elemento sin relleno. Separar `background-color` de `background-image`.
