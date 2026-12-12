# Revisión e implementación de mejoras — 2026-07-19

## Contrato de la iteración

- **Resultado buscado:** reforzar la confianza financiera y la coherencia semántica del producto sin ampliar su alcance ni alterar la identidad aprobada.
- **Alcance editable:** `src/**` no generado, pruebas y este registro de evidencia.
- **Fuera de alcance:** `identity.json`, `src/generated/**`, `public/generated/**`, `.identity-build/**`, nuevas funciones de producto, dependencias nuevas, móvil y compact touch.
- **Fuentes de verdad:** `CLAUDE.md`, `docs/program-contract-v2.md`, `docs/product-brief-v2.md`, `docs/historia/harmony-contract-v2.md`, `docs/adr/0003-data-architecture-v3-unified-ledger.md` e `identity.json` 2.3.1.
- **Ventanas gobernadas:** 1440×932 y 1366×641.
- **Criterio de parada:** identidad válida; pruebas y build verdes; QA de comportamiento, accesibilidad y UI sin regresiones; auditoría final independiente de solo lectura.

## Línea base

La revisión partió de un árbol de trabajo con una renovación extensa ya en curso. Esos cambios pertenecen al usuario y se preservan. Antes de esta iteración:

- el manifiesto validó como `evolution` 2.3.1;
- 12 archivos de prueba y 92 pruebas pasaron;
- no se autorizó compilar, congelar ni editar la identidad;
- la aplicación ya separaba agregados por moneda, conservaba `refundOf` al editar y bloqueaba sobrepagos de tarjeta y reservas inválidas.

## Mejoras seleccionadas

| ID | Hallazgo | Decisión | Aceptación |
| --- | --- | --- | --- |
| IMP-01 | Cada reembolso se limitaba individualmente al gasto original, pero varios reembolsos podían excederlo en conjunto; tampoco se verificaba la moneda. | Implementar en el límite de datos. | La suma de reembolsos vivos no supera el original, editar no se cuenta dos veces, no se puede reembolsar otro reembolso y moneda/categoría coinciden; el original no puede retirarse ni editarse de forma que rompa esas relaciones. |
| IMP-02 | Una meta marcada como compartida podía persistir sin propietario ni participantes. | Normalizar en el store sin inventar colaboración multiusuario. | El perfil activo queda como propietario y participante; los participantes se deduplican. Una meta no compartida no conserva metadatos de copropiedad. |
| IMP-03 | `KpiTrend.good` mezclaba favorabilidad con colores de series de ingreso/gasto, contradiciendo la separación entre datos y estados de la identidad. | Sustituir el booleano por un estado semántico. | KPI usa `success`, `danger` o `neutral` y los tokens `color-status-*`; flecha y texto mantienen una señal no cromática. |
| IMP-04 | Inicio calculaba la categoría con más gasto sumando los reembolsos como consumos positivos. | Corregir la derivación local con el mismo signo económico del libro. | Un reembolso resta en su categoría y las categorías con neto no positivo no compiten por el primer lugar. |
| IMP-05 | El total “Ahorrado (cuentas meta)” de Inicio podía sumar USD y mostrar el resultado como `S/`. | Limitar esa lectura explícitamente a PEN. | El total y su microcopy declaran soles; no se suman unidades USD. |
| IMP-06 | Una meta PEN podía seleccionar una cuenta USD y la reserva no revalidaba la relación. | Filtrar la UI y defender el límite de datos. | La cuenta vive, no está archivada y tiene la misma moneda de la meta al crearla y al reservar. |
| IMP-07 | Al colapsar el riel se ocultaban los únicos textos de navegación y del comando Añadir; los iconos son decorativos. | Mantener nombres accesibles explícitos y mostrar `title` solo en modo colapsado. | Todos los enlaces y el comando global conservan nombre accesible con el texto visual oculto. |
| IMP-08 | El avatar mostraba `GA` aunque cambiara el perfil activo y anunciaba iniciales en vez del nombre. | Derivar nombre e iniciales una vez desde el registro activo. | Riel y barra de alto reflujo comparten iniciales dinámicas y `aria-label` con el nombre completo. |
| IMP-09 | El tema oscuro redefinía elevaciones con negro puro, prohibido por la identidad. | Retintar las mismas geometrías con el token estructural `color-line-strong`. | Ninguna sombra o material del tema oscuro usa negro como tinta. |
| IMP-10 | Metas sumaba PEN y USD bajo rótulos en soles, incluida la necesidad mensual. | Crear resúmenes separados por moneda y consumirlos en KPI y panorama. | Ningún total monetario de metas combina monedas; cada cifra conserva su código/formato. |
| IMP-11 | Restore, reemplazo y merge podían reintroducir reembolsos o propiedad compartida inválidos; una edición parcial podía omitir la cuenta efectiva. | Preparar y validar el documento en cada vía de reentrada y validar la meta ya fusionada. | Restore/import/sync rechazan relaciones inválidas, normalizan propiedad y conservan el documento previo al fallar. |

## Hallazgos documentados y diferidos

| Hallazgo | Motivo para no implementarlo en esta iteración | Próximo dueño |
| --- | --- | --- |
| `reimbursable` existe en el modelo sin ciclo de cuenta por cobrar. | Requiere definir hechos contables, cobro y efecto en presupuesto; sería una función nueva. | Arquitectura/producto antes de React. |
| La experiencia “Meta mancomunada” aún no permite gestionar vínculos o participantes. | El contrato mantiene un único dueño y difiere multiusuario real; falta una decisión de lenguaje y flujo. | Identidad/producto; luego builder. |
| `styles.css` contiene recetas antiguas seguidas por una capa de evolución que las sobreescribe. | Eliminar reglas en un árbol no confirmado puede alterar estados secundarios; solo se hará con equivalencia visual demostrada. | Iteración específica de deuda CSS con matriz visual. |
| `Charts.tsx` y el alias `Planner` parecen legados, pero siguen mencionados por documentación/exports. | Borrarlos sería destructivo mientras la migración del kit no esté formalmente cerrada. | Limpieza posterior con mapa de consumidores actualizado. |
| Colores/tamaños crudos estructurales residuales del tema oscuro. | Esta iteración corrige las sombras con una tinta olive/slate derivada, pero la paleta estructural canónica debe entrar por create/compile. | Evolución de identidad y recompilación determinista. |

## Evidencia de cierre

| Puerta | Resultado |
| --- | --- |
| Validador de identidad | `VALID` — `evolution`, versión 2.3.1. |
| Pruebas unitarias | 12 archivos, **104/104** pruebas aprobadas (línea base: 92). |
| Build de producción | `tsc -b && vite build` aprobado. |
| Comportamiento | `qa:behavior` aprobado. |
| Auditoría funcional profunda | `qa:deep` aprobado, 13/13 comprobaciones, datos aislados por contexto. |
| Accesibilidad | `qa:a11y` aprobado en ejecución final aislada, incluida la nueva prueba del riel colapsado y el reflujo de texto al 320%. |
| Kit Visual | `qa:kit` aprobado; catálogo de 75 recetas y límites públicos coherentes. |
| House QA | **13/13** iteraciones aprobadas en 1440×932 y 1366×641; reporte final: `/tmp/flowtracker-improvement-house-2/house-qa-report.json`. |
| Visual QA | **136/136** iteraciones aprobadas en las dos ventanas gobernadas; reporte final: `/tmp/flowtracker-improvement-visual-2/visual-qa-report.json`. |
| Higiene del diff | `git diff --check` sin errores. |

La ejecución concurrente inicial de accesibilidad tuvo un único fallo temporal al inspeccionar el donut mientras corrían cinco navegadores en paralelo. La repetición aislada pasó completa; no se modificó el componente para ocultar esa señal. La inspección manual de capturas incluyó Inicio con riel colapsado (1366×641), Ajustes y Metas (1440×932) y el tema oscuro de Inicio; no se observaron recortes, solapamientos ni pérdida de jerarquía.

La primera auditoría independiente emitió `FAIL` al demostrar la suma multimoneda de metas y vías de reentrada sin las nuevas guardas. Esos hallazgos originaron IMP-10/IMP-11, seis pruebas adicionales y una repetición completa de build/QA; el veredicto definitivo se registra después de la reauditoría.

## Veredicto independiente

**PASS.** La reauditoría confirmó que los cuatro hallazgos previos quedaron resueltos: carriles monetarios de metas, validación de restore/import/sync, validación de la meta efectiva y sombras dark olive/slate. También comprobó que el feedback de borrado/restauración solo anuncia éxito cuando la operación se confirma. No registró riesgos residuales materiales dentro del alcance de esta iteración.

## Iteración complementaria — jerarquía visual de Presupuesto

### Hallazgo y decisión

| ID | Hallazgo | Implementación | Aceptación |
| --- | --- | --- | --- |
| IMP-12 | `Gastos · Presupuesto` ya conciliaba general → categoría → subcategoría, pero los tres niveles compartían casi la misma tarjeta, escala y densidad. El estado sin presupuesto además estiraba la tarjeta general hasta ocupar el lienzo. | Ordenar la pantalla en tres niveles: resumen mensual, categorías numeradas y subcategorías anidadas. Añadir una barra proporcional con importes exactos. | El presupuesto general aparece primero; la barra conserva importes exactos y alternativa textual; categorías y subcategorías se distinguen por tipo, superficie, espacio e indentación; edición y cálculos existentes se preservan; cero overflow en 1440×932 y 1366×641. |

### Cambios implementados

- `ExpenseBudgetPlanner` conserva el modelo y las unidades mínimas PEN, pero ahora muestra el presupuesto general, las categorías y las subcategorías en ese orden.
- El resumen general muestra presupuesto, gasto, disponible y porcentaje usado. El estado inicial permanece compacto y explica los dos pasos siguientes.
- La barra muestra la proporción asignada a cada categoría y el monto sin asignar. La leyenda conserva los importes exactos y señala cualquier exceso.
- Cada categoría posee índice, acento semántico, resumen y región subordinada. Las subcategorías usan una superficie más plana, menor escala y un ritmo de filas más compacto; el formulario real sigue editando el mismo dato local.
- El espécimen del Kit Visual utiliza el mismo componente y una distribución determinista, sin duplicar markup ni lógica financiera.
- `behavior-smoke` verifica la existencia, el orden y el nombre accesible del mapa antes de continuar probando la edición real de una subcategoría.

### Evidencia de cierre IMP-12

| Puerta | Resultado |
| --- | --- |
| Build de producción | Aprobado. |
| Pruebas unitarias | **104/104** aprobadas. |
| Comportamiento | **29/29** comprobaciones aprobadas; `expense-budget-visual-hierarchy` confirma general → mapa → distribución y edición real. |
| Accesibilidad | Matriz completa aprobada; nombres, foco, contraste, reflujo 320% y reduced motion sin regresiones. |
| Kit Visual | Aprobado; 75 recetas y consumidor compartido coherentes. |
| House QA | **13/13** en 1440×932 y 1366×641. |
| Visual QA | **136/136**; reporte `/tmp/flowtracker-budget-visual/visual-qa-report.json`. |
| Armonía | **PASS** contra contrato 2.2.57: rieles idénticos, orden correcto, cero overflow; escala 22/17/15 px y ritmo 16/8 px. |
| Censo determinista | 100% spacing, 100% tokenización, 100% escala tipográfica, cero valores mágicos. |

No se modificaron `identity.json`, `src/generated/**`, `public/generated/**`, el modelo financiero ni las dependencias. El cambio queda limitado al instrumento compartido, su composición, el fixture visual, una comprobación de comportamiento y esta evidencia.

## Iteración complementaria — estabilidad del modal de movimiento

### Hallazgo y decisión

| ID | Hallazgo | Implementación | Aceptación |
| --- | --- | --- | --- |
| IMP-13 | El modal animaba `transform` mientras el primer campo ya aceptaba texto y utilizaba la superficie completa como contenedor de scroll. Si la persona empezaba a escribir de inmediato, la caja aún cambiaba de posición; los cambios de validación y el acceso a controles inferiores compartían ese mismo scroll. | Separar el modal en encabezado, cuerpo desplazable y acciones persistentes. Mantener una entrada sólo por opacidad, sin transformar texto enfocado. | Al escribir, el input conserva foco y nodo, existe un solo diálogo y su posición/altura no cambian. El cuerpo administra el scroll; encabezado y acciones permanecen visibles; selectores portaleados y Escape conservan su comportamiento. |

### Cambios implementados

- El formulario usa una región `.dialog-body` independiente, con overscroll contenido, canal de scrollbar estable y margen de desplazamiento para que el foco no quede pegado a los bordes.
- El encabezado y el bloque de acciones dejaron de pertenecer al área desplazable. En ventanas de menor altura siempre quedan disponibles `Cancelar` y `Guardar`.
- En el escritorio corto de 1366×641, encabezado, cuerpo y pie adoptan el ritmo compacto del sistema para mostrar más campos completos sin reducir controles.
- La entrada conserva el fade breve del sistema, pero elimina escala y traslación sobre el contenido ya enfocado.
- `behavior-smoke` mide foco, identidad del nodo, número de diálogos, geometría, overflow y visibilidad de las acciones mientras introduce texto real.

### Evidencia de cierre IMP-13

| Puerta | Resultado |
| --- | --- |
| Validador de identidad | `VALID` — `evolution`, versión 2.3.1; no se modificó el manifiesto. |
| Build de producción | Aprobado. |
| Comportamiento | Matriz completa aprobada; `movement-dialog-typing-stability` confirma 0 px de variación, foco y nodo estables, un solo diálogo y acciones visibles. |
| Accesibilidad | Matriz completa aprobada, incluidos foco inicial/retorno, trampa modal, selectores portaleados, Escape y reduced motion. |
| Inspección visual dirigida | Aprobada en 1440×932 y 1366×641; sin overflow horizontal ni errores de consola. En 1366×641, el selector `Medio de pago` queda completo sobre el pie persistente. |

## Iteración complementaria — selector jerárquico de categorías

### Hallazgo y decisión

| ID | Antes | Después | Aceptación |
| --- | --- | --- | --- |
| IMP-14 | El modal rotulaba como “Categoría” una cuadrícula plana de subcategorías y ocultaba los `categoryGroups` que ya organizan el presupuesto. | Mostrar `Categoría` como primer nivel y `Subcategoría` como segundo nivel dependiente. Al cambiar de categoría se limpia la subcategoría anterior y se reemplaza el conjunto disponible. | Un movimiento nunca conserva una subcategoría de otro grupo; edición y guardado usan el mismo `categoryId`; ambos niveles tienen semántica de radiogroup, navegación por flechas y una sola opción tabulable. |

### Interacción y movimiento

- Las categorías principales muestran nombre, emoji y cantidad de opciones; sólo aparecen grupos que contienen subcategorías seleccionables.
- Las subcategorías sin un grupo vigente se conservan bajo un grupo local “Otros”; no se pierde ninguna opción existente.
- El cambio con puntero introduce el panel siguiente con `opacity` y `translate3d` durante 160/220 ms usando los easings compilados. La animación no bloquea la selección y admite interrupción.
- Los cambios iniciados con teclado son instantáneos. `prefers-reduced-motion` y la preferencia local de movimiento reducen cualquier transición a 1 ms.
- El Kit Visual consume el mismo adaptador y el mismo componente que la aplicación.

### Evidencia de cierre IMP-14

| Puerta | Resultado |
| --- | --- |
| Validador de identidad | `VALID` — `evolution`, versión 2.3.1. |
| Build de producción | Aprobado. |
| Pruebas unitarias | **104/104** aprobadas. |
| Comportamiento | Matriz completa aprobada; `movement-category-hierarchy` confirma grupo inicial, reemplazo de opciones, limpieza de selección y movimiento ≤220 ms. Crear y editar movimientos siguen persistiendo el `categoryId` elegido. |
| Accesibilidad | Matriz completa aprobada; ambos radiogroups tienen nombre, foco roving, flechas y un único `aria-checked`. El teclado no dispara animación y reduced motion no deja animaciones activas. |
| Kit Visual | Aprobado; el espécimen del diálogo consume el mismo adaptador jerárquico. |
| House QA | **13/13** iteraciones aprobadas en las ventanas gobernadas. |
| Inspección visual dirigida | Aprobada en 1440×932 y 1366×641, con cuatro grupos reales, subcategorías dependientes, acciones persistentes, cero overflow horizontal y sin errores de consola. |

## Iteración complementaria — calendario financiero mensual

### Hallazgo y decisión

| ID | Antes | Después | Aceptación |
| --- | --- | --- | --- |
| IMP-15 | La cuadrícula mensual ocupaba la mayor superficie de Inicio, pero comunicaba la actividad mediante fondos rojizos y tres puntos pequeños. El detalle exacto aparecía en una sola línea al pie y no existía una lectura persistente del día. | Convertir la superficie compartida en un instrumento maestro-detalle: calendario neutral con importes diarios, intensidad lateral y un inspector del día con entradas, gastos, balance, movimientos y pagos de tarjeta. | Se conservan un único instrumento, 42 celdas, siete columnas, tres señales, un resumen `aria-live` y foco roving. Existe exactamente un día seleccionado, un inspector y tres totales diarios; no hay overflow en las ventanas gobernadas. |

### Cambios implementados

- Las celdas con actividad muestran importes abreviados de entradas y gastos. Los valores exactos permanecen en el nombre accesible y en el inspector.
- El gasto deja de teñir la celda completa. Una barra lateral expresa intensidad y se refuerza sólo cuando el gasto supera el ritmo diario del presupuesto.
- La fecha actual y la fecha seleccionada son estados distintos. Al abrir el mes queda seleccionado hoy —o el primer día del periodo financiero cuando se consulta otro intervalo— y el teclado sigue moviendo una sola fecha activa.
- El inspector presenta tres magnitudes comparables, hasta cuatro movimientos, sus categorías y los pagos programados. Un día vacío conserva una explicación directa sin ocultar el contexto mensual.
- Inicio y el Kit Visual continúan consumiendo `FinancialCalendarInstrument`; no se creó una variante ni se modificó el modelo financiero.

### Evidencia de cierre IMP-15

| Puerta | Resultado |
| --- | --- |
| Validador de identidad | `VALID` — `evolution`, versión 2.3.1; manifiesto sin cambios. |
| Build de producción | Aprobado. |
| Pruebas unitarias | **104/104** aprobadas. |
| Accesibilidad | Aprobada; 42 celdas, foco roving, una selección, inspector diario, resumen vivo y navegación por flechas. |
| Kit Visual | Aprobado; calendario y consumidor real comparten el mismo componente. |
| House QA | **13/13** iteraciones aprobadas en 1440×932 y 1366×641. |
| Inspección visual dirigida | Aprobada en ambas ventanas: importes legibles, inspector contenido, cero overflow horizontal y sin errores de consola. |
