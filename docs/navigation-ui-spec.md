# FlowTracker — especificación de navegación y evolución funcional

| Campo | Valor |
| --- | --- |
| Versión | 1.2.0 |
| Fecha | 2026-07-19 |
| Estado | Documento vivo — actualizar ante cada cambio estructural |
| Fuente estratégica | [`application-core.md`](application-core.md) |
| Contrato ejecutable | `src/navigation.ts` |

> **En transición (2026-09-22).** Lo que sigue describe la navegación de ocho rutas que
> todavía corre. La que la reemplaza —cinco destinos por tarea, Más ascendente, Análisis
> repartido— está decidida en [ADR-0011](adr/0011-arquitectura-por-tarea.md), la identidad
> 4.0.0 y el contrato de armonía §V3.17. Este documento se reescribe en la fase F3, cuando
> `src/navigation.ts` cambie.

## Propósito

Definir el comportamiento observable de la navegación vigente y los contratos mínimos que deben cumplir los destinos evolutivos antes de publicarse. Esta especificación no autoriza pestañas vacías ni sustituye los ADR de datos, privacidad o sincronización.

## Arquitectura canónica implementada

```text
Inicio
├── Tarjetas
└── Calendario
Ingresos
Gastos
├── Movimientos
└── Categorías y planes
Cuentas
Crédito
Metas
Análisis
├── Indicadores
├── Tendencias
├── Plan vs. real
├── Patrones de gasto
└── Reportes
Ajustes
├── Apariencia
├── Perfiles
└── Datos y respaldo
```

| Destino | Hash canónico | Alcance temporal | Tarea completa |
| --- | --- | --- | --- |
| Inicio / Tarjetas | `#inicio/tarjetas` | Mes | Comprender el estado del mes mediante tarjetas, cuentas, métricas y actividad reciente. |
| Inicio / Calendario | `#inicio/calendario` | Mes | Inspeccionar ingresos, gasto fuerte y vencimientos en una cuadrícula financiera exacta. |
| Ingresos | `#ingresos` | Mes | Consultar y mantener ingresos y fuentes. |
| Gastos / Movimientos | `#gastos/movimientos` | Mes | Buscar, crear, editar y retirar gastos. |
| Gastos / Categorías y planes | `#gastos/categorias-planes` | Global | Mantener macrogrupos, categorías y parámetros de plan. |
| Cuentas | `#cuentas` | Estado actual | Administrar saldos, liquidez y transferencias puntuales. |
| Crédito | `#credito` | Ciclo de tarjeta | Administrar deuda, utilización y pagos de tarjetas de crédito. |
| Metas | `#metas` | Estado de meta | Administrar objetivos y aportes. |
| Análisis / Indicadores | `#analisis/indicadores` | Mes | Explicar patrimonio, ritmo, comparación y devengado/caja. |
| Análisis / Tendencias | `#analisis/tendencias` | Mes/semestre/año | Inspeccionar evolución y composición con cifras equivalentes. |
| Análisis / Plan vs. real | `#analisis/plan` | Mes | Comparar gasto ejecutado y plan configurado. |
| Análisis / Patrones de gasto | `#analisis/patrones-gasto` | Mes | Examinar horas y medios de pago. |
| Análisis / Reportes | `#analisis/reportes` | Mes | Previsualizar el conjunto visible y exportarlo a CSV. |
| Ajustes / Apariencia | `#settings/apariencia` | Global | Cambiar tema, movimiento y densidad. |
| Ajustes / Perfiles | `#settings/perfiles` | Global | Crear, renombrar, seleccionar y entender el alcance de perfiles. |
| Ajustes / Datos y respaldo | `#settings/datos-respaldo` | Global | Exportar, restaurar o restablecer datos con confirmación. |

## Reglas de interacción

1. Un click en el padre abre el último subtab visitado de esa sección durante la sesión; sin memoria previa, abre el primer subtab canónico.
2. El hash representa siempre la tarea visible. Recarga, atrás y adelante deben restaurar ruta y subtab.
3. Los aliases se normalizan con `history.replaceState`, sin añadir un salto artificial al historial.
4. El riel y la tablist compacta comparten selección. Solo una representación entra en el árbol de accesibilidad cuando la otra queda fuera del flujo visible.
5. Flechas, `Home` y `End` mueven foco y selección en una tablist; cada tab expone `aria-selected` y `aria-controls` hacia un `tabpanel` nombrado.
6. El selector de mes solo aparece donde cambia el resultado. No aparece en configuración global ni Ajustes.
7. Cambiar de subtab no reinicia la animación de la página completa, no altera datos y no desplaza el foco fuera de la navegación iniciadora.
8. `⌘K` usa los nombres canónicos, pero conserva los nombres anteriores como términos de búsqueda durante al menos una versión mayor.

## Compatibilidad

| Alias recibido | Destino canónico |
| --- | --- |
| `#overview`, `#inicio` | `#inicio/tarjetas` |
| `#tarjetas` | `#credito` |
| `#ahorros` | `#metas` |
| `#analisis/lectura` | `#analisis/indicadores` |
| `#analisis/presupuesto` | `#analisis/plan` |
| `#analisis/patrones` | `#analisis/patrones-gasto` |
| `#gastos/categorias`, `#gastos/categorias-y-planes` | `#gastos/categorias-planes` |
| `#settings/datos`, `#settings/respaldo` | `#settings/datos-respaldo` |

Los aliases se retirarán únicamente tras una versión mayor, búsqueda de consumidores internos y nota de migración.

## Laboratorio

- `#lab` aloja el Kit Visual y no se presenta en el riel ni en Ajustes; el propietario puede abrirlo mediante **Abrir Kit Visual** en `⌘K` o por URL explícita.
- `#lab/data` aloja la carga destructiva de datos demo. Debe mostrar confirmación con acción segura primero.
- Ninguna herramienta de identidad, fixture o QA aparece dentro de `Ajustes`.

## Contratos evolutivos

### IA-18 — Cuentas / Transferencias

- **Problema:** la creación existe, pero no hay historial transversal origen–destino.
- **Datos previos:** identificador de transferencia estable; dos legs enlazadas; moneda, fecha, cuenta origen/destino, reversión y estado.
- **Vista:** tabla cronológica con búsqueda, filtros de cuenta/moneda/periodo, importe y vínculo a ambas cuentas.
- **Estados:** vacío, con resultados, sin coincidencias, transferencia revertida y origen archivado.
- **Aceptación:** cada fila explica el efecto en ambos saldos; editar o revertir conserva rastro; no duplica gasto.
- **Gate de publicación:** ADR de eventos y pruebas de ida/vuelta del ledger.

### IA-19 — Cuentas / Conciliación

- **Problema:** el usuario no puede explicar una diferencia entre saldo registrado y real.
- **Datos previos:** `ReconciliationEvent` o equivalente con saldo observado, diferencia, motivo, fecha, autor local y reversión.
- **Vista:** saldo calculado, saldo observado, diferencia, movimientos desde la última conciliación y acción de ajustar.
- **Estados:** conciliado, diferencia pendiente, ajuste preparado, ajuste aplicado y ajuste revertido.
- **Aceptación:** ninguna corrección reescribe silenciosamente movimientos; toda diferencia abre su cálculo.
- **Dependencia:** IA-18 y ADR aprobado.

### IA-20 — Gastos / Recurrentes

- **Problema:** repetir captura manual eleva abandono y dificulta prever compromisos.
- **Datos previos:** regla, ocurrencia idempotente, próxima fecha y estados `planned`, `posted`, `skipped`, `stopped`.
- **Vista:** próximas ocurrencias y reglas activas; confirmar, editar solo esta, omitir y detener.
- **Estados:** sin reglas, próximas, vencidas por confirmar, omitidas y error de materialización.
- **Aceptación:** lo previsto no cambia saldos; confirmar una ocurrencia dos veces nunca crea duplicado.
- **Acceso desde Ingresos:** solo un enlace contextual si first-click demuestra necesidad; no duplicar el hogar.

### IA-22 — Metas / Actividad

- **Problema:** el progreso agregado no explica aportes, retiros o liberaciones.
- **Datos previos:** eventos vinculados a movimiento/cuenta, tipo, importe, fecha y saldo de meta posterior.
- **Vista:** timeline filtrable con vínculo al movimiento origen y resultado en la meta.
- **Estados:** aporte, retiro, liberación, corrección y evento de cuenta archivada.
- **Aceptación:** editar o cerrar una meta no elimina historia; el total reconstruido coincide con el saldo visible.

### IA-23 — Ajustes / Sincronización

- **Problema:** continuidad entre dispositivos sin control visible debilita privacidad y recuperación.
- **Datos previos:** E2E probado, identidad de dispositivo, cursor/versiones, conflicto, revocación y recovery drill.
- **Vista:** estado, dispositivos, última sincronización, conflictos y recuperación de última versión válida.
- **Estados:** local, conectando, al día, offline, conflicto, clave ausente, dispositivo revocado y recuperación.
- **Aceptación:** dos dispositivos preservan IDs e importes; los conflictos nunca se resuelven de forma silenciosa; revocar bloquea acceso futuro.
- **Gate de publicación:** M5 completo; hasta entonces no existe tab ni placeholder.

### IA-24 — Reportes / Cierre mensual

- **Problema:** un CSV mutable no constituye un cierre reproducible.
- **Datos previos:** snapshot versionado con periodo, filtros, totales, movimientos incluidos, hash y correcciones posteriores.
- **Vista:** preparar cierre, revisar diferencias, cerrar, descargar y reabrir con motivo.
- **Estados:** borrador, listo, cerrado, corregido y reabierto.
- **Aceptación:** totales y exportación coinciden con el snapshot; cada cifra abre sus movimientos fuente; reabrir deja auditoría.
- **Ubicación:** evolución interna de `Reportes`, no subtab adicional al inicio.

## Candidatos condicionados

| Candidato | Condición para promover | Decisión por defecto |
| --- | --- | --- |
| Separadores del riel | First-click mejora sin pérdida de altura en 1366×641. | No implementar. |
| Acceso de recurrencias desde Ingresos | Usuarios buscan primero allí una regla de ingreso. | Enlace contextual, no segundo hogar. |
| Movimientos global | Card sorting muestra que la cronología transversal es primera elección frecuente. | Mantener historiales por dominio. |
| Cuentas / Saldos | Existe al menos otra tarea hermana publicada. | No crear un subtab que repita el padre. |

## Definición de hecho de un destino nuevo

- Soporta un objetivo de `application-core.md`.
- Completa una tarea con datos reales; no contiene «próximamente».
- Tiene contrato de datos y estados de vacío, carga, error, éxito y recuperación.
- Tiene hash, título, tab, panel, teclado, foco, alias si reemplaza otro destino y términos de `⌘K`.
- Pasa unit, build, behavior, a11y, Kit, house y visual en 1440×932 y 1366×641.
- Si cambia primera elección, aporta evidencia humana según el protocolo de usabilidad.
