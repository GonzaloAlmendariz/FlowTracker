# ADR-0011 — Arquitectura por tarea: cinco destinos, Análisis repartido, todo toque abre un detalle

- Estado: aceptado (2026-09-22)
- Dueño: Gonzalo eligió la arquitectura, descartó la cifra de «te quedan» y decidió cómo abre
  Más; el agente la registró.
- Se relaciona con: identidad 4.0.0 (`decision-task-based-architecture-2026-09-22`), contrato
  de armonía 4.0.0 (§V3.17), [ADR-0003](0003-data-architecture-v3-unified-ledger.md) (el
  libro único que Movimientos por fin muestra como uno), [ADR-0004](0004-guidance-layer-and-disclaimer.md)
  (las lecturas siguen siendo factuales), [ADR-0009](0009-household-member-advances.md) (la
  casa conserva sus propios destinos).
- Plan de ejecución: `~/.claude/plans/plantea-un-plan-de-peaceful-unicorn.md` (fases F0–F9).

## Contexto

La app estaba ordenada por tipo de dato: Inicio, Ingresos, Gastos, Cuentas, Crédito, Metas,
Análisis y Ajustes, más Hogar con un perfil compartido. Nueve destinos y treinta y tres
subpestañas. Con el libro de prueba de la demo, auditado el 2026-09-22:

- en el teléfono los destinos iban deslizándose en la barra superior y se leían cortados;
- Ingresos y Gastos repetían la misma forma —movimientos, categorías, recurrentes— para dos
  tipos de un solo registro, que el modelo ya unifica desde ADR-0003;
- ninguna cifra de cabecera ni ningún gráfico respondía a un toque;
- las lecturas vivían en Análisis —unos treinta y cinco gráficos en nueve pestañas, con dos de
  torta, un mapa de calor y percentiles— lejos de donde nacía la pregunta, y ninguno decía
  su conclusión.

Su brief de ese día pedía listas para lo comparable, ninguna cifra sola, próximos pagos a la
vista, pocos gráficos con texto, tocar para obtener más, y una barra inferior de dos a cinco
destinos. Preguntado qué quiere saber al abrir la app: cuánto se gasta y se gana por
categorías, qué le toca pagar pronto y cuánto debe.

## Decisión

1. **Cinco destinos**, los mismos en el riel y en la barra inferior del teléfono: Inicio,
   Movimientos, Plan, Deudas y Más. El perfil compartido: Casa, Movimientos, Plan, Aportes y
   Más.
2. **Más** guarda sólo lo ocasional —Cuentas y medios, Casa, Ajustes, Exportar— y en el
   teléfono abre con animación hacia arriba una barra con esas pestañas (textual: «El "Más"
   abre una barra de forma animada hacia arriba que muestras las otras tabs»). Reemplaza la
   barra deslizable del 19-sep, que él mismo había elegido cuando el desborde escondía cinco
   destinos diarios; se le mostró esa decisión antes de reemplazarla.
3. **Análisis deja de ser un destino.** Sus lecturas van a Inicio —selector de ciclo y lente
   Gasto | Ingreso— y al detalle de cada sección. Se retiran los de torta, el mapa de calor,
   los percentiles y «caída máxima intrames»; lo escalonado pasa a línea.
4. **Inicio responde en su orden**: por categoría (con presupuesto, ritmo y el ciclo pasado A
   LA MISMA FECHA), próximos pagos, cuánto debes, últimos movimientos. No lleva cifra de «te
   quedan»: él la descartó porque no responde a su realidad.
5. **Todo toque abre un detalle** con hash propio, que da más y permite corregir.
6. **Los hashes viejos no se rompen**: cada uno resuelve a su tarea nueva durante al menos una
   versión mayor.

## Consecuencias

- Los datos que Inicio necesita existen desde F1 (`src/data/readings.ts`), sujetos por I14 e
  I15 en `invariants.test.ts`.
- Unos diez gates fijan hoy las ocho rutas y la barra deslizable; cada fase los reescribe
  contra el contrato 4.0.0 y comprueba que se ponen rojos sin el arreglo.
- Se pierde la vista de «todos los gráficos juntos». Es deliberado: una lectura que nadie
  abre desde su pregunta no se lee.
- Si algo de Más pasa a usarse a diario, la decisión se reabre (condición de la identidad).

## Enmienda (2026-09-22, más tarde) — panel lateral y botón flotante

Horas después Gonzalo mostró cómo lo resuelve X: lo principal abajo, lo
secundario en un panel que sale del avatar, y crear como botón flotante. Lo
eligió, y reemplaza el punto 2:

- La barra inferior lleva **cuatro** destinos —Inicio, Movimientos, Plan y
  Deudas—, **sólo con ícono** («estos últimos como íconos»). El activo se
  distingue por forma, no sólo por color.
- El avatar abre un **panel lateral**: perfil y cambio de espacio arriba;
  Cuentas y medios, Casa y Exportar debajo; Ajustes al pie.
- **Añadir movimiento** pasa a un botón flotante abajo a la derecha.

Registrado en la identidad 4.1.0 (`decision-drawer-and-floating-add-2026-09-22`) y en el
contrato de armonía §V3.18.
