# FlowTracker — documento núcleo de la aplicación

| Campo | Valor |
| --- | --- |
| Versión | 1.4.0 |
| Fecha | 2026-07-19 |
| Estado | **Documento vivo — actualizar ante cada cambio estructural** |
| Alcance | Propósito de producto, misión, visión, arquitectura de información y prioridades funcionales |

Este documento es la referencia canónica para decidir qué debe hacer FlowTracker, cómo debe organizarse y qué no debe prometer todavía. No sustituye los ADR técnicos, las reglas contables del modelo de datos ni `identity.json`: los alinea bajo una misma intención de producto. Debe revisarse cuando cambie el usuario objetivo, una tarea central, una pestaña de primer nivel, la semántica de un movimiento o el modelo de privacidad y sincronización.

## Interpretación de producto

FlowTracker es un centro de trabajo financiero personal, local-first y orientado a escritorio. Está dirigido principalmente a un adulto independiente o responsable de un hogar que necesita registrar movimientos manualmente, entender flujo, saldos, deuda y metas, y tomar decisiones cotidianas con cálculos confiables sin adoptar la complejidad de un sistema contable ni ceder por defecto sus datos financieros a terceros.

El **flujo de dinero** sigue siendo su modelo mental de entrada; ya no describe por sí solo todo el producto. Las cuentas, tarjetas, obligaciones, transferencias, metas y el patrimonio convierten a FlowTracker en una herramienta de **comprensión y control de la situación financiera personal**.

### Estado estructural vigente

Desde 2026-07-19, el runtime implementa la arquitectura canónica de ocho rutas: **Inicio**,
Ingresos, Gastos, Cuentas, **Crédito**, Metas, Análisis y Ajustes. Inicio separa las tareas
**Tarjetas** y **Calendario** mediante segundo nivel enlazable. Ingresos y Gastos comparten la base
**Movimientos + Categorías**; Gastos añade **Presupuesto** como tercer subtab, con cascada general →
categoría → subcategoría y periodo mensual visible. Análisis y Ajustes conservan sus propias
tablists. `#overview` y `#tarjetas` son aliases de compatibilidad para
`#inicio/tarjetas` y `#credito`. La especificación ejecutable vive en `src/navigation.ts` y su
contrato de producto en [`navigation-ui-spec.md`](navigation-ui-spec.md). Esta orden explícita del
propietario supersede las recomendaciones nominales históricas que aparecen más abajo.

Las capacidades de conciliación, recurrencias, actividad de metas, cierre mensual y sincronización permanecen deliberadamente fuera del runtime hasta completar sus contratos de datos, seguridad y recuperación. No son deuda de etiquetado: son trabajo funcional futuro.

## 1. Objetivo

### Objetivo declarado actual

`identity.json` 2.3.1 ya declara que FlowTracker permite comprender y gestionar la realidad financiera —flujo, saldos, deuda y metas— con registros simples, cálculos correctos y control local, sin convertir la tarea en contabilidad. La continuidad multidispositivo se mantiene como dirección condicionada, no como capacidad concluida.

La formulación declarada y el objetivo real están alineados desde esta versión. El «antes» siguiente conserva la razón de la evolución y no representa el estado vigente.

### Objetivo real observado

Hacer legible la realidad financiera de una persona mediante un registro unificado del dinero, saldos derivados, seguimiento de obligaciones y metas, y análisis explicables bajo control local del usuario.

### Objetivo canónico actualizado

> **Permitir que una persona comprenda y gestione su realidad financiera —flujo, saldos, deuda y metas— con registros simples, cálculos correctos y datos bajo su control, sin convertir la tarea en contabilidad.**

### Antes → después

| | Formulación | Razón del cambio |
| --- | --- | --- |
| Antes | Ver, registrar y comprender la forma del flujo de caja personal. | Es clara, pero reduce el producto a flujo y deja fuera funciones ya estructurales. |
| Después | Comprender y gestionar flujo, saldos, deuda y metas con simplicidad, corrección y control local. | Abarca el producto real, conserva su diferenciador no contable e incorpora confianza y privacidad como condiciones del resultado. |

## 2. Misión

### Situación anterior

No existe una misión canónica única. Los trabajos del usuario están distribuidos entre el propósito de identidad, la promesa de experiencia y el brief de producto.

### Misión canónica

> **FlowTracker ayuda cada día a adultos independientes y responsables de hogar a registrar ingresos, gastos y transferencias; revisar saldos, deuda, presupuesto y metas; y reconocer cambios relevantes mediante un libro de movimientos unificado, indicadores derivados y orientación factual, con privacidad local por defecto.**

Esta misión delimita los medios del producto:

- El registro es simple, pero la semántica financiera debe ser correcta: consumo es gasto; pagos de tarjeta y aportes entre cuentas son transferencias.
- Saldos, disponible y patrimonio se derivan de datos trazables; no son cifras decorativas ni estimaciones opacas.
- La orientación explica hechos y consecuencias. No da asesoría de inversión, tributaria o crediticia personalizada.
- El producto funciona localmente primero. Exportación, respaldo o sincronización nunca deben debilitar esa expectativa de privacidad.

### Antes → después

| | Formulación | Razón del cambio |
| --- | --- | --- |
| Antes | Conjunto disperso de tareas: capturar, entender, personalizar y sincronizar. | No permitía evaluar con claridad si una función contribuía a la experiencia cotidiana. |
| Después | Registrar, revisar y comprender mediante un libro unificado, cálculos derivados y orientación factual local-first. | Define usuario, tareas, medios y límites operativos en una sola declaración verificable. |

## 3. Visión

### Situación anterior

La promesa «seguir la forma del dinero entre los equipos que el usuario posee» funciona como dirección de experiencia, pero no define el estado futuro completo. Prioriza sincronización sobre trazabilidad, cierre de ciclos y confianza, que son prerrequisitos.

### Visión a 1–3 años

> **FlowTracker será el centro financiero privado y confiable desde el que una persona pueda explicar cada cifra, cerrar cada periodo y continuar su trabajo entre sus propios dispositivos, desde el registro diario hasta la planificación de deuda y metas, sin depender de conexión bancaria ni de conocimiento contable.**

Ese estado futuro implica:

- **En un año:** navegación estable y comprobada; periodos coherentes; conciliación y corrección seguras; historial completo de transferencias, tarjetas y metas; reportes trazables.
- **En dos a tres años:** continuidad privada entre dispositivos, recuperación confiable y resolución explícita de conflictos; previsión basada en recurrencias confirmables; perfiles compartidos bajo un modelo de propiedad inequívoco.
- **Fuera de la visión:** convertirse en banco, sistema contable profesional, terminal de inversión, asesor financiero automatizado o plataforma colaborativa multiusuario sin un modelo de permisos y propiedad diseñado expresamente.

### Antes → después

| | Formulación | Razón del cambio |
| --- | --- | --- |
| Antes | Continuidad del flujo entre los equipos del usuario. | Es un diferenciador técnico, no una visión completa del valor futuro. |
| Después | Centro financiero privado, explicable, capaz de cerrar periodos y continuar entre dispositivos. | Coloca corrección, trazabilidad y cierre antes de la sincronización, y evita prometer conectividad antes de que sea segura. |

### Invariantes para decisiones futuras

Toda ampliación del producto debe respetar estas reglas:

1. **Corrección antes que automatización.** Una función rápida que vuelva ambiguos los saldos no cumple el objetivo.
2. **Explicabilidad antes que densidad.** El usuario debe poder rastrear una cifra hasta sus movimientos y reglas.
3. **Privacidad local por defecto.** Sacar datos del dispositivo requiere una acción y un destino comprensibles.
4. **Complejidad progresiva.** Resumen primero; detalle y edición cuando el usuario los solicita.
5. **Dominios estables.** Ingresos, gastos, cuentas, tarjetas y metas no se fusionan solo para reducir el número de pestañas.
6. **Sin destinos vacíos.** Una pestaña se publica cuando permite completar una tarea, no para anunciar una capacidad futura.
7. **Una pestaña de primer nivel exige independencia.** Debe representar una tarea frecuente, distinta y sostenible; si no, pertenece a un dominio existente.

## 4. Diagnóstico a la fecha (2026-07-19)

### Qué resuelve bien hoy

- **Modelo financiero comprensible:** el libro unificado y la distinción entre gasto y transferencia permiten derivar saldos sin duplicar consumo.
- **Cobertura del núcleo personal:** ingresos, gastos, cuentas, tarjetas, metas y análisis responden a trabajos distintos y reconocibles. La arquitectura de primer nivel es, en lo esencial, válida.
- **Progresión de información:** `Inicio` responde «¿cómo estoy?» mediante tarjetas y calendario; `Análisis` permite investigar «¿por qué?». La repetición selectiva entre ambos es útil, no redundante.
- **Contexto por dominio:** un consumo con tarjeta aparece como gasto al clasificar consumo y como cargo en tarjeta al gestionar obligación. Las dos vistas sirven tareas distintas sobre el mismo hecho.
- **Confianza técnica de base:** importes enteros, valores derivados, respaldo y persistencia local sostienen una promesa de precisión y privacidad superior a la de una simple libreta visual.
- **Uso de escritorio estable:** la navegación cabe en los viewports objetivo y la interfaz conserva convenciones reconocibles de aplicación de escritorio.

### Deuda detectada en el baseline y estado actual

| Hallazgo del baseline | Consecuencia | Severidad | Estado 2026-07-19 |
| --- | --- | --- | --- |
| Gastos y edición de categorías eran modos hermanos sin URL propia. | Difícil de reencontrar, enlazar y explicar. | Alta | **Resuelto:** `Movimientos`, `Categorías` y `Presupuesto` tienen hashes y una tablist compartida con Ingresos. |
| El presupuesto conservaba un mes implícito. | Mezclaba configuración y consumo sin un periodo verificable. | Alta | **Resuelto:** el selector y la introducción nombran el mes; el consumo y las reconciliaciones usan ese mismo periodo. |
| Los nombres anteriores no coincidían con la terminología final del propietario. | Elevaba el coste de primera elección. | Media | **Resuelto técnicamente:** `Inicio`, `Crédito`, `Metas`, `Indicadores`, `Patrones de gasto`; aliases conservados. |
| `Presupuesto` no distinguía configuración y seguimiento. | Dos lugares parecían competir. | Alta | **Resuelto:** la cascada se configura en Gastos; Análisis reutiliza la nomenclatura `Presupuesto` para leer su ejecución. |
| Ajustes mezclaba apariencia, perfiles, datos e instrumentación. | Reducía seguridad percibida y encontrabilidad. | Alta | **Resuelto:** tres subtabs; demo en `#lab/data`; identidad interna fuera de la navegación normal. |
| CSV vivía dentro de Patrones. | Resultado transversal huérfano. | Media | **Resuelto:** `Reportes` muestra alcance, totales, vista previa y exportación. |
| «Ver todos» llevaba solo a Gastos. | Prometía cronología global inexistente. | Media | **Resuelto:** `Ver gastos`. |
| Conciliación, transferencias transversales, recurrencias y actividad de metas no tienen ciclo completo. | Aún no siempre se puede cerrar o explicar un ciclo. | Alta | **Planificado, no publicado:** contratos en `navigation-ui-spec.md`. |
| La continuidad multidispositivo no tiene flujo final de conflictos y recuperación. | Podría prometer más que el producto. | Alta | **Acotado:** narrativa corregida; tab de Sincronización no publicado. |
| Decisiones estructurales estaban dispersas. | Riesgo de retomar una fase superada. | Media | **Resuelto para esta evolución:** núcleo, plan, spec y manifiesto enlazados. |

### Evidencia de ejecución actual

- Identidad 2.3.1 validada y compilada de forma determinista en dos roots limpios.
- Contrato de navegación probado con 18 casos de defaults, aliases, inválidos y serialización.
- Build de producción y 92 pruebas unitarias verdes.
- QA de comportamiento, accesibilidad, auditoría funcional profunda y Kit Visual en verde; house 13/13 y matriz visual 136/136 en 1440×932 y 1366×641, sin overflow, clipping ni errores de runtime.
- La prueba humana de first-click sigue pendiente y se rige por [`navigation-usability-protocol.md`](historia/navigation-usability-protocol.md); no se infiere a partir de Playwright.

### Coherencia entre relato y producto efectivo

La aplicación es coherente con la idea de **hacer legible el dinero sin software contable**, pero ya no es solo un rastreador de flujo. Su funcionamiento efectivo corresponde a un **centro de situación financiera personal**. El relato actual queda corto respecto de cuentas, tarjetas, deuda, metas y patrimonio, mientras que queda adelantado respecto de una continuidad multidispositivo plenamente resuelta.

La corrección necesaria no es abandonar el concepto de flujo, sino reubicarlo: es la entrada conceptual y visual de FlowTracker, no el límite de su alcance.

### Riesgos y limitaciones actuales

- **Pérdida de confianza por contexto:** una discrepancia de periodo o un saldo sin explicación pesa más que varias mejoras visuales.
- **Carga de registro manual:** sin recurrencias, conciliación y corrección eficientes, el valor de largo plazo depende de una disciplina excesiva del usuario.
- **Expansión semántica:** `Crédito` debe conservar una promesa acotada a deuda de tarjetas, utilización, ciclos y pagos mientras no existan préstamos u otros productos; cualquier ampliación futura requiere modelo y navegación explícitos.
- **Crecimiento de la barra lateral:** convertir cada vacío en pestaña de primer nivel rompería la jerarquía y perjudicaría viewports bajos. Los nuevos destinos deben ser subtabs o modos del dominio correspondiente.
- **Enlaces y hábitos:** renombrar o mover sin alias de rutas rompería marcadores, memoria muscular y documentación existente.
- **Recuperación y sincronización:** hasta que existan cifrado, conflictos y recuperación probados, el respaldo local sigue siendo una función crítica, no una preferencia avanzada.
- **Multimoneda:** las tasas manuales permiten una lectura estimada, no valoración financiera en tiempo real.
- **Propiedad compartida:** un perfil compartido de propietario único no equivale a colaboración multiusuario con permisos.

## 5. Objetivos a trazar

### Corto plazo — quick wins y correcciones estructurales

| ID | Prioridad | Qué se busca | Por qué importa | Criterio de éxito |
| --- | --- | --- | --- | --- |
| C1 | P0 | Alinear propósito, alcance y estado de capacidades en la documentación canónica y la interfaz. | Evita diseñar contra una definición antigua o vender sincronización como concluida. | `identity.json`, brief, textos de producto y este núcleo expresan el mismo alcance; ninguna superficie presenta continuidad multidispositivo como disponible antes de cumplir M5. |
| C2 | P0 | Hacer explícita y enlazable la arquitectura interna de `Ingresos`, `Gastos` y `Ajustes`. | Son puntos con tareas distintas que deben poder reencontrarse sin ambigüedad. | Cada subtab tiene ruta estable; recargar y usar atrás/adelante conserva contexto; hashes antiguos redirigen; al menos 80 % de 5–8 usuarios representativos encuentra categorías, presupuesto y respaldo en el primer intento. |
| C3 | P0 | Mantener un único contexto mensual en el presupuesto de gastos. | Un periodo incoherente compromete la credibilidad de todos los cálculos. | Encabezado, selector, consumo y reconciliaciones usan el mismo mes en pruebas de periodo actual y pasado; las asignaciones se expresan siempre como presupuesto mensual. |
| C4 | P1 | Corregir nombres que exceden o esconden el contenido real. | Reduce errores de primera elección sin cambiar el modelo mental aprendido. | `Resumen` pasa a `Inicio`, el tablero local se nombra `Tarjetas`, el dominio de obligación se nombra `Crédito`, `Ahorros` pasa a `Metas`, y los subtabs analíticos usan términos específicos; una prueba de primera elección alcanza 80 % o más en las tareas objetivo. |
| C5 | P1 | Separar preferencias, perfiles y operaciones de datos; retirar artefactos internos del producto normal. | Recuperar o borrar datos requiere una jerarquía más segura que cambiar apariencia. | `Apariencia`, `Perfiles` y `Datos y respaldo` son destinos distinguibles; demo e identidad interna no aparecen en la navegación normal; acciones destructivas tienen confirmación, alcance y resultado explícitos. |
| C6 | P1 | Dar un hogar correcto a exportación y corregir enlaces que prometen más de lo que muestran. | El lenguaje de navegación debe coincidir con el destino real. | CSV se descubre en `Reportes`; «Ver todos» se renombra a «Ver gastos» hasta existir una cronología global; no quedan llamadas a la acción con alcance falso en la auditoría de contenido. |

### Medio y largo plazo

| ID | Horizonte | Qué se busca | Por qué importa | Criterio de éxito |
| --- | --- | --- | --- | --- |
| M1 | Medio | Cerrar el ciclo de confianza con transferencias trazables, conciliación y correcciones auditables. | Un saldo útil debe poder explicarse y corregirse sin tocar almacenamiento interno. | El usuario compara saldo registrado con saldo real, identifica diferencias, registra un ajuste con motivo y rastrea toda transferencia desde origen a destino. |
| M2 | Medio | Reducir la carga manual mediante recurrencias confirmables. | La continuidad de uso depende de que registrar lo previsible cueste poco sin introducir duplicados. | Una recurrencia puede confirmarse, editarse, omitirse o detenerse; lo previsto se distingue de lo contabilizado y nunca altera saldos antes de confirmación. |
| M3 | Medio | Completar la trazabilidad de tarjetas y metas. | Pagos, aportes y liberaciones cambian saldos y necesitan historia propia. | Cada deuda o meta muestra actividad cronológica vinculada al libro; editar, cerrar o liberar conserva el rastro y no desincroniza cifras derivadas. |
| M4 | Medio | Incorporar cierre de periodo y reportes reproducibles. | El usuario necesita convertir movimientos en una explicación estable y compartible. | Un cierre mensual conserva filtros y totales; la exportación coincide exactamente con libro e interfaz; cada total puede abrir sus movimientos de origen. |
| M5 | Largo | Ofrecer continuidad privada y recuperable entre dispositivos. | Es el diferenciador de largo plazo, pero solo aporta valor si no debilita confianza ni propiedad. | Un recorrido de ida y vuelta entre dos dispositivos preserva importes e IDs, cifra datos en tránsito y reposo, resuelve conflictos de forma visible y permite recuperar la última versión válida sin pérdida silenciosa. |
| M6 | Largo | Añadir previsión factual basada en movimientos y recurrencias, no en recomendaciones opacas. | Permite actuar antes de un déficit manteniendo el límite no asesor. | El usuario distingue saldo actual, compromisos confirmados y escenario proyectado; cada proyección expone supuestos y puede excluirse o corregirse. |

## 6. Nuevas pestañas y subtabs candidatas

### Arquitectura objetivo incremental

Los rótulos `Actividad`, `Posición y objetivos`, `Comprensión` y `Sistema` son separadores compactos de la barra lateral, no nuevas pestañas. Los subtabs solo aparecen dentro del dominio activo.

```text
Inicio
├── Tarjetas                                [VIGENTE]
└── Calendario                              [VIGENTE]

Actividad
├── Ingresos
│   ├── Movimientos                         [VIGENTE]
│   └── Categorías                          [VIGENTE]
└── Gastos
    ├── Movimientos                         [VIGENTE]
    ├── Categorías                          [VIGENTE]
    ├── Presupuesto                         [VIGENTE]
    └── Recurrentes                         [EVOLUTIVA]

Posición y objetivos
├── Cuentas
│   ├── Saldos                              [CUANDO LA PROFUNDIDAD LO EXIJA]
│   ├── Transferencias                      [EVOLUTIVA]
│   └── Conciliación                        [EVOLUTIVA PRIORITARIA]
├── Crédito                                 [VIGENTE; alias: Tarjetas]
└── Metas                                   [VIGENTE; alias: Ahorros]
    └── Actividad                           [EVOLUTIVA]

Comprensión
└── Análisis
    ├── Indicadores                         [VIGENTE; alias: Lectura]
    ├── Tendencias
    ├── Presupuesto                         [VIGENTE; id interno: plan]
    ├── Patrones de gasto                   [VIGENTE; alias: Patrones]
    └── Reportes                            [VIGENTE, ALCANCE MÍNIMO]

Sistema
└── Ajustes
    ├── Apariencia                          [NECESARIA AHORA]
    ├── Perfiles                            [NECESARIA AHORA]
    ├── Datos y respaldo                    [NECESARIA AHORA]
    └── Sincronización                      [EVOLUTIVA; NO MOSTRAR VACÍA]
```

### Capacidades vigentes de esta evolución

| Nombre | Propósito | Ubicación | Problema que resuelve | Impacto / esfuerzo |
| --- | --- | --- | --- | --- |
| `Movimientos` | Consultar, filtrar, crear y corregir gastos del periodo. | `Gastos > Movimientos` | Da nombre y ruta al modo principal, separándolo de configuración global. | Alto / Bajo |
| `Categorías` | Mantener la taxonomía de categorías y subcategorías. | `Ingresos > Categorías`; `Gastos > Categorías` | Conserva la simetría entre dominios y separa la taxonomía de la asignación presupuestaria. | Alto / Bajo |
| `Presupuesto` | Asignar el techo mensual en cascada general → categoría → subcategoría. | `Gastos > Presupuesto` | Hace explícito el periodo, el consumo y cada reconciliación exacta. | Alto / Medio |
| `Apariencia` | Cambiar opciones visuales y de presentación. | `Ajustes > Apariencia` | Separa preferencias reversibles de operaciones sensibles. | Medio / Bajo |
| `Perfiles` | Crear, seleccionar y mantener los perfiles financieros admitidos. | `Ajustes > Perfiles` | Da un hogar específico al alcance y propiedad de los datos. | Medio / Bajo |
| `Datos y respaldo` | Respaldar, restaurar, importar, exportar, recuperar y borrar con alcance explícito. | `Ajustes > Datos y respaldo` | Agrupa operaciones de confianza y aleja acciones destructivas de apariencia. | Alto / Bajo–Medio |
| `Reportes` | Alojar exportación CSV ahora y, después, cierres reproducibles. | `Análisis > Reportes` | Rescata una función transversal hoy escondida en `Patrones`. | Medio / Bajo para el traslado inicial |

### Candidatas evolutivas

| Nombre | Propósito | Ubicación | Problema que resuelve | Prioridad | Impacto / esfuerzo |
| --- | --- | --- | --- | --- | --- |
| `Conciliación` | Comparar saldos registrados y reales; explicar o ajustar diferencias. | `Cuentas > Conciliación` | Cierra el circuito de confianza de cuentas manuales. | Siguiente ciclo | Alto / Medio |
| `Transferencias` | Consultar y rastrear movimientos entre cuentas, tarjetas y metas. | `Cuentas > Transferencias` | Hoy la acción existe conceptualmente, pero carece de una historia transversal clara. | Siguiente ciclo | Alto / Medio |
| `Recurrentes` | Definir y confirmar ingresos o gastos previsibles sin contabilizarlos dos veces. | `Gastos > Recurrentes`; considerar una vista hermana en `Ingresos` solo si las pruebas lo justifican. | Reduce carga manual y habilita previsión factual. | Medio plazo | Alto / Medio–Alto |
| `Actividad` | Mostrar aportes, retiros, liberaciones y cambios de una meta. | `Metas > Actividad` | Permite explicar el progreso y sus efectos en cuentas. | Medio plazo | Alto / Medio |
| `Sincronización` | Gestionar dispositivos, estado, conflictos, cifrado y recuperación. | `Ajustes > Sincronización` | Hace operable la continuidad entre dispositivos. | Largo plazo; publicar solo al completar M5 | Alto / Alto |
| `Cierre mensual` | Congelar una lectura reproducible del periodo y documentar diferencias. | Evolución de `Análisis > Reportes`, no subtab independiente al inicio. | Convierte el análisis en un ciclo completado y verificable. | Medio plazo | Alto / Medio–Alto |

### Candidata condicionada, no recomendada ahora

`Movimientos` como pestaña global resolvería la cronología conjunta de ingresos, gastos y transferencias, pero competiría con los tres dominios y aumentaría la barra lateral. Solo debe crearse si un card sorting y una prueba de primera elección demuestran que los usuarios buscan primero una cronología transversal. Mientras tanto, el enlace de `Inicio` debe nombrar el destino real (`Ver gastos`) y los historiales deben vivir en su dominio.

### Cambios nominales asociados

| Actual | Propuesto | Motivo |
| --- | --- | --- |
| `Tarjetas` | `Crédito` | Terminología canónica ordenada por el propietario; la vista administra deuda, utilización y pagos y conserva `#tarjetas` como alias. |
| `Ahorros` | `Metas` o `Metas de ahorro` | La vista administra objetivos y reservas, no todas las formas de ahorro. `Metas` evita prometer inversiones o cuentas de ahorro. |
| `Lectura` | `Indicadores` o `Situación` | Nombra el contenido analítico en vez de la acción genérica de leer. |
| `Plan`, `Planes`, `Planificación` | `Presupuesto` | Unifica la nomenclatura pública; los ids y aliases internos permanecen estables. |
| `Patrones` | `Patrones de gasto` o `Hábitos de gasto` | Delimita el dominio y reduce la expectativa de patrones de ingresos o patrimonio. |

Las rutas y hashes anteriores deben conservarse como alias durante al menos una versión mayor. La aplicación debe recordar el subtab activo y respetar atrás, adelante y recarga, conforme a convenciones de escritorio y navegador.

## Qué no cambiar sin nueva evidencia

- No fusionar `Ingresos` y `Gastos`: tienen captura, frecuencia y preguntas distintas.
- No fusionar `Cuentas` y `Crédito`: una administra liquidez; la otra, obligación, ciclo y pago.
- No eliminar la progresión `Inicio → Análisis`: comparten cifras con profundidad y propósito diferentes.
- No trasladar categorías ni presupuesto a `Ajustes`: son parte del trabajo financiero, no configuración del sistema.
- No cambiar la semántica contable para simplificar la interfaz: el consumo con tarjeta es gasto; su pago es transferencia.
- No llenar la barra lateral con subtabs persistentes de todos los dominios. Mostrar solo el segundo nivel del dominio activo o usar un selector local claro.
- No publicar `Sincronización`, previsión o colaboración como destinos hasta que completen una tarea segura de extremo a extremo.
- No resolver problemas de arquitectura con una renovación visual general. La jerarquía debe funcionar con los tokens, densidad y viewports de escritorio ya consolidados.

## Mantenimiento del documento

- Incrementar **versión mayor** si cambia objetivo, misión, visión, usuario primario o un dominio de primer nivel.
- Incrementar **versión menor** si se añade, mueve, fusiona o elimina una pestaña o subtab.
- Incrementar **parche** si se aclaran criterios sin cambiar decisiones estructurales.
- Registrar en el PR o ADR correspondiente qué objetivo de esta tabla soporta cada cambio estructural.
- Si una propuesta no soporta ningún objetivo trazado, debe justificar una revisión de este núcleo antes de entrar al roadmap.

## Tabla de trazabilidad

| Objetivo trazado | Pestañas o cambios que lo soportan |
| --- | --- |
| C1 — Alinear propósito y capacidad real | Este documento núcleo; actualización de `identity.json`, brief y microcopy; publicación condicionada de `Ajustes > Sincronización`. |
| C2 — Hacer explícita y enlazable la arquitectura | `Inicio > Tarjetas / Calendario`; `Ingresos > Movimientos / Categorías`; `Gastos > Movimientos / Categorías / Presupuesto`; `Ajustes > Apariencia / Perfiles / Datos y respaldo`; rutas, memoria y alias. |
| C3 — Eliminar ambigüedad temporal | Un único mes visible para consumo y reconciliaciones de `Gastos > Presupuesto`. |
| C4 — Corregir nombres | `Resumen → Inicio`; `Tarjetas → Crédito`; `Ahorros → Metas`; `Lectura → Indicadores`; todo rótulo `Plan` → `Presupuesto`; `Patrones → Patrones de gasto`. |
| C5 — Separar operaciones sensibles | `Ajustes > Apariencia`; `Perfiles`; `Datos y respaldo`; traslado de demo e identidad interna fuera de producción. |
| C6 — Corregir destinos y exportación | `Análisis > Reportes`; «Ver todos → Ver gastos» hasta validar una cronología global. |
| M1 — Trazabilidad, conciliación y corrección | `Cuentas > Transferencias`; `Cuentas > Conciliación`; actividad enlazada de tarjetas y metas. |
| M2 — Reducir carga manual | `Gastos > Recurrentes`; posible acceso contextual desde `Ingresos`; confirmación antes de contabilizar. |
| M3 — Completar ciclos de crédito y metas | `Crédito`; `Metas > Actividad`; historial enlazado al libro de movimientos. |
| M4 — Cierre y reportes reproducibles | `Análisis > Reportes`; evolución interna a `Cierre mensual`. |
| M5 — Continuidad privada entre dispositivos | `Ajustes > Sincronización`, solo tras completar cifrado, conflictos y recuperación. |
| M6 — Previsión factual y explicable | `Recurrentes`; escenarios dentro de `Análisis`, sin crear una pestaña de primer nivel hasta validar frecuencia y comprensión. |
