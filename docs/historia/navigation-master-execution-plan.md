# FlowTracker — plan maestro de ejecución de arquitectura de información

| Campo | Valor |
| --- | --- |
| Versión | 1.3.0 |
| Fecha | 2026-07-19 |
| Estado | Ejecutado; gates automáticos cerrados |
| Fuente estratégica | [`application-core.md`](../application-core.md) |
| Autoridad | Usuario / product owner |

## Resumen ejecutivo

1. Se conserva la arquitectura financiera de primer nivel y se corrigen nombres, rutas y agrupaciones que hoy esconden tareas existentes.
2. La ejecución crea navegación anidada real para Inicio, Gastos, Ajustes y Análisis, con hashes canónicos, alias y comportamiento de historial verificable.
3. `Inicio` agrupa `Tarjetas` y `Calendario`; `Crédito`, `Metas`, `Indicadores`, `Plan vs. real`, `Patrones de gasto` y `Reportes` son los rótulos vigentes ordenados por el propietario.
4. Las capacidades que necesitan nuevas reglas de datos —conciliación, recurrencias, cierre y sincronización— se especifican y quedan fuera del runtime hasta completar sus prerrequisitos.
5. Cada fase avanza solo con validación automática; la única evidencia no automatizable, pruebas con usuarios representativos, queda registrada sin bloquear ni fingir cumplimiento.

## Recursos agénticos disponibles

### Inventario verificado

| Recurso | Capacidad real | Uso en este programa |
| --- | --- | --- |
| Lead Codex | Lectura y edición completa del repositorio, terminal, integración, decisiones reversibles y control de dependencias. | Dueño de contratos compartidos, `identity.json`, `App.tsx`, estilos globales, documentos y cierre. |
| Subagentes delegables | Cuatro slots totales, incluido el lead; lectura o escritura con ownership explícito y filesystem compartido. | Reconocimiento de código, auditoría estratégica, baseline de validación, writers disjuntos y auditor independiente. |
| `orchestrate-app-identity` | Contrato de programa, lanes, gates create → compile → build → audit. | Orquestación principal y control de evidencia. |
| `create-app-identity` | Evolución gobernada de propósito, arquitectura y reglas canónicas en `identity.json`. | Corregir el desfase entre identidad y producto sin cambiar dirección visual. |
| `compile-app-identity` | Compilación determinista de tokens, activos, referencia y procedencia. | Regenerar derivados después del cambio canónico y comprobar paridad. |
| `build-branded-react-app` | Implementación React bajo identidad aprobada, estados, accesibilidad y runtime QA. | Ejecutar rutas, subtabs, contenido y compatibilidad. |
| `frontend-design` | Diseño e implementación de interfaces de producción dentro del sistema existente. | Resolver jerarquía y densidad sin introducir una estética nueva. |
| `emil-design-eng` | Interacción, foco, respuesta, motion y detalle de componentes. | Mantener tabs rápidos, accesibles, sin animación ornamental y con press/focus coherentes. |
| `visual-ui-inspector` | Inspección en navegador real, capturas, DOM y viewports. | QA de 1440×932 y 1366×641 con datos reales. |
| `audit-app-identity` | Auditoría independiente read-only y veredicto formal. | Gate final después de implementación y compilación. |
| React 19 + Vite + TypeScript | Runtime y build actuales. | Implementación sin migrar stack. |
| Vitest | Pruebas unitarias; baseline de 62 pruebas verdes. | Nuevo contrato de parser, alias y rutas. |
| Playwright | Dependencia de desarrollo instalada y usada por QA local. | Historial, teclado, accesibilidad, estados y capturas. |
| QA del repositorio | `qa:visual`, `qa:house`, `qa:a11y`, `qa:behavior`, `qa:kit`. | Gates de implementación y regresión. |
| Visual Kit + tokens compilados | Componentes, iconos semánticos, catálogo y estilos gobernados. | Reutilizar, no recrear navegación ni superficies. |
| `apply_patch` + Git read-only | Edición focal y revisión de cambios sin destruir trabajo existente. | Preservar el worktree ampliamente modificado. |

### Brechas y sustitutos

| Brecha | Impacto | Alternativa aplicada |
| --- | --- | --- |
| No hay participantes humanos disponibles dentro del entorno. | No puede demostrarse el umbral de 80 % en first-click. | Crear un protocolo versionable y dejar esa métrica como evidencia humana pendiente; automatizar rutas, nombres, foco e historial sin confundirlo con usabilidad observada. |
| No hay backend de sincronización operado ni flujo de dispositivos completo. | `Sincronización` no puede publicarse honestamente. | Especificar el gate M5 y mantener la ruta fuera del runtime. |
| El worktree contiene una revamp extensa sin consolidar. | Alto riesgo de sobreescritura o atribución errónea. | Un solo dueño por archivo, writers con globs disjuntos, sin reset, checkout, formateo global ni commits automáticos. |
| No existe un skill específico de product management para esta IA. | Ninguno funcional. | El lead usa el documento núcleo como contrato, la matriz adversarial y gates automatizados. |
| Figma no es necesario ni autoridad del runtime. | Un mock separado podría divergir del código. | La app y el Visual Kit son el prototipo ejecutable; las specs se versionan junto al código. |

## Contrato de orquestación

```text
PROGRAMA
Resultado: alinear propósito, navegación y runtime de FlowTracker con el documento núcleo.
Raíz: /Users/gonzaloalmendariz/Documents/FlowTracker
Manifiesto canónico: identity.json
Plataformas: escritorio web 1440×932 y 1366×641
Fases: create → compile → build → audit
Excluido: nueva estética, cambio del modelo financiero, backend operado, pestañas futuras vacías, mobile.
Riesgos: worktree compartido, rutas duplicadas, copy acoplado a smokes, pérdida de alias, saturación vertical.

FUENTES DE VERDAD
Producto: docs/application-core.md
Identidad: identity.json
Datos: ADR-0003 y ADR-0004
Sync: ADR-0002
Evidencia runtime: scripts/qa:* + capturas de esta ejecución
Autoridad: usuario / product owner

OWNERSHIP
Lead: identity.json, App.tsx, styles.css, documentos, integración.
Writer Gastos: Flows.tsx y Planner.tsx.
Writer navegación: componente de subtabs, CommandPalette y contratos consumidores asignados.
Auditor final: read-only, sin archivos de reparación.

ORDEN
Contrato y baseline → create → validate → compile doble → navegación base → slices → QA → auditoría.
Stopping rule: todos los criterios inmediatos probados y veredicto final no bloqueante.
```

La última instrucción del propietario aprueba explícitamente ejecutar la evolución estructural sin checkpoints intermedios. No autoriza cambiar paleta, marca, taste constants ni modelo financiero.

## 1. Priorización maestra

Escala de impacto y esfuerzo: 1 bajo, 5 alto. Dependencias: `R` rutas anidadas; `V` QA; `A` contrato de datos/ADR; `U` evidencia con usuarios; `S` seguridad y recuperación; `G` identidad canónica.

| ID | Cambio | Tipo | I | E | Dependencia | Objetivo | Clasificación | Justificación |
| --- | --- | --- | ---: | ---: | --- | --- | --- | --- |
| IA-00 | Contrato genérico de rutas, subtabs y alias | `[NUEVA]` | 5 | 3 | V | C2, C4, C6 | **Hacer ya** | Prerrequisito técnico y de accesibilidad para todo segundo nivel. |
| IA-00A | `Inicio > Tarjetas / Calendario` | `[RENOMBRAR/NUEVA]` | 5 | 2 | IA-00, V | C2, C3 | **Hacer ya** | Separa el tablero de tarjetas de la lectura temporal sin duplicar instrumentos. |
| IA-01 | `Gastos > Movimientos` | `[NUEVA]` | 5 | 2 | R, V | C2, C3 | **Hacer ya** | Formaliza y enlaza la vista principal existente. |
| IA-02 | `Gastos > Categorías y planes` | `[NUEVA]` | 5 | 2 | R, V | C2, C3 | **Hacer ya** | Sustituye un estado local oculto. |
| IA-03 | Planner global sin mes implícito | `[MOVER]` | 5 | 3 | IA-02, V | C2, C3 | **Hacer ya** | Elimina una contradicción temporal que afecta confianza. |
| IA-04 | `Ajustes > Apariencia` | `[NUEVA]` | 3 | 2 | R, V | C2, C5 | **Hacer ya** | Separa preferencias reversibles. |
| IA-05 | `Ajustes > Perfiles` | `[NUEVA]` | 4 | 2 | R, V | C2, C5 | **Hacer ya** | Da hogar a propiedad y selección de datos. |
| IA-06 | `Ajustes > Datos y respaldo` | `[NUEVA]` | 5 | 2 | R, V | C2, C5 | **Hacer ya** | Agrupa recuperación y acciones sensibles. |
| IA-07 | Demo e identidad interna fuera de Ajustes | `[MOVER/ELIMINAR]` | 5 | 2 | IA-06, V | C1, C5 | **Hacer ya** | El producto normal no debe exponer instrumentación interna. |
| IA-08 | `Análisis > Reportes` mínimo útil | `[NUEVA]` | 3 | 3 | R, V | C6, M4 parcial | **Hacer ya** | Da hogar a exportación con contexto y vista previa. |
| IA-09 | CSV de Patrones a Reportes | `[MOVER]` | 4 | 2 | IA-08 | C6 | **Hacer ya** | Resuelve el contenido huérfano; no pretende cerrar M4. |
| IA-10 | `Ver todos → Ver gastos` | `[RENOMBRAR]` | 3 | 1 | V | C6 | **Hacer ya** | Alinea promesa y destino. |
| IA-11 | `Tarjetas → Crédito` | `[RENOMBRAR]` | 4 | 1 | R, V | C4, M3 | **Hacer ya** | Terminología canónica ordenada por el propietario; `#tarjetas` se conserva como alias. |
| IA-12 | `Ahorros → Metas` | `[RENOMBRAR]` | 4 | 1 | R, V | C4, M3 | **Hacer ya** | El contenido administra objetivos, no inversiones o todo ahorro. |
| IA-13 | `Lectura → Indicadores` | `[RENOMBRAR]` | 3 | 1 | R, V | C4 | **Hacer ya** | Nombra el contenido, no una acción genérica. |
| IA-14 | `Presupuesto → Plan vs. real` | `[RENOMBRAR]` | 4 | 1 | R, V | C3, C4 | **Hacer ya** | Separa configuración de seguimiento. |
| IA-15 | `Patrones → Patrones de gasto` | `[RENOMBRAR]` | 3 | 1 | R, V | C4 | **Hacer ya** | Delimita el análisis efectivo. |
| IA-16 | Separadores de familias en el riel | `[NUEVA]` | 2 | 2 | U, V | C2 | **Evaluar después** | Consumen altura en 1366×641 sin ser necesarios para resolver ambigüedades. |
| IA-17 | `Cuentas > Saldos` | `[NUEVA]` | 1 | 2 | U | M1 débil | **Evaluar después** | Hoy duplicaría el contenido completo del padre. |
| IA-18 | `Cuentas > Transferencias` | `[NUEVA]` | 4 | 3 | A, V | M1 | **Planificar** | Requiere vista transversal y filtros definidos. |
| IA-19 | `Cuentas > Conciliación` | `[NUEVA]` | 5 | 5 | A, IA-18, V | M1 | **Planificar** | Falta semántica auditable de ajustes. |
| IA-20 | `Gastos > Recurrentes` | `[NUEVA]` | 5 | 4 | A, V | M2, M6 | **Planificar** | Falta materialización idempotente y estados confirmar/omitir. |
| IA-21 | Acceso a recurrencias desde Ingresos | `[ACCESO]` | 2 | 2 | IA-20, U | M2 | **Evaluar después** | Evitar dos hogares hasta observar búsqueda real. |
| IA-22 | `Metas > Actividad` | `[NUEVA]` | 4 | 3 | A, V | M3 | **Planificar** | Debe preservar eventos ante edición, cierre y liberación. |
| IA-23 | `Ajustes > Sincronización` | `[NUEVA]` | 5 | 5 | S, V | C1, M5 | **Planificar** | Publicar solo con configuración, estado, conflicto y recuperación. |
| IA-24 | Cierre mensual dentro de Reportes | `[NUEVA]` | 5 | 5 | A, IA-08, V | M4 | **Planificar** | Necesita snapshot y reapertura; no es solo presentación. |
| IA-25 | `Movimientos` global de primer nivel | `[NUEVA]` | 3 | 4 | U, A | C6, M1 | **Evaluar después** | Solo si card sorting demuestra primera elección transversal. |
| IA-26 | Reordenar las pestañas actuales | `[REORDENAR]` | 1 | 2 | — | — | **Descartar** | No traza a un objetivo y rompe memoria muscular. |
| IA-27 | Fusionar Ingresos y Gastos | `[FUSIONAR]` | 1 | 5 | — | — | **Descartar** | Mezcla tareas distintas y contradice un invariante. |
| IA-28 | Fusionar Cuentas y Tarjetas | `[FUSIONAR]` | 1 | 5 | — | — | **Descartar** | Mezcla liquidez con obligación y ciclo de pago. |
| IA-29 | Mover categorías y planes a Ajustes | `[MOVER]` | 1 | 2 | — | — | **Descartar** | Convierte trabajo financiero en configuración de sistema. |
| IA-30 | Previsión como pestaña superior | `[NUEVA]` | 2 | 4 | U, A | M6 | **Descartar como navegación** | Análisis puede cumplir M6 con menor coste. |
| IA-31 | Sincronización vacía o «próximamente» | `[NUEVA]` | 1 | 1 | — | — | **Descartar** | Viola «sin destinos vacíos». |

## 2. Secuenciación por fases

| Fase | Objetivo | Entra | Habilita | No se toca todavía | Gate automático |
| --- | --- | --- | --- | --- | --- |
| F0 — Contrato y baseline | Congelar alcance, ownership y evidencia inicial. | Este plan, inventario, matriz, baseline de tests y worktree. | Ejecución segura. | Código y manifiesto. | Fuentes localizadas; baseline registrado. |
| F1 — CREATE | Alinear propósito y navegación canónica. | C1, IA-00–15 como reglas; decisión del propietario. | Compilación e implementación sin drift consciente. | Paleta, marca, geometría, modelo financiero. | Schema válido; versión/hash coherentes. |
| F2 — COMPILE | Regenerar derivados reproducibles. | Manifest aprobado de F1. | Build contra tokens/documentación actuales. | UI. | Dos corridas limpias con inventario y digests iguales. |
| F3 — Rutas | Crear contrato tipado, alias y tablist reutilizable. | IA-00, IDs finales y aliases. | Todas las slices inmediatas. | Contenido futuro M1–M6. | Unit tests de parseo/serialización; teclado y ARIA. |
| F4 — Slices inmediatas | Resolver Gastos, Ajustes, nombres y Reportes. | IA-01–15. | IA inmediata coherente y enlazable. | Separadores, saldos-tab, recurrencias, conciliación, sync. | Build + tests focales + búsquedas de copy viejo. |
| F5 — Especificación futura | Dejar contratos ejecutables sin destinos vacíos. | IA-18–24 y protocolo para IA-16/21/25. | Roadmap retomable sin inferir semántica. | Implementación runtime futura. | Cada ficha tiene datos, estados, dependencias y gate. |
| F6 — QA y auditoría | Probar runtime y cadena de identidad. | Build integrado F1–F5. | Cierre del programa. | Cambios de alcance. | QA completa y veredicto independiente. |

## 3. Especificación y asignación agéntica

### Fichas de ejecución inmediata

#### IA-00 — `[NUEVA]` Contrato de navegación anidada

| Campo | Especificación |
| --- | --- |
| Actual → objetivo | Configuración duplicada y parser especial para Análisis → una fuente tipada de rutas, tabs, títulos, aliases y hashes canónicos. |
| Contenido | Ocho rutas; subtabs de Gastos, Análisis y Ajustes; aliases `credito`, `ahorros`, `lectura`, `presupuesto`, `patrones`. |
| Interacciones | Click, recarga, atrás/adelante, deep link, foco roving con flechas/Home/End y dos representaciones sincronizadas. |
| Aceptación | Parser puro probado; hash antiguo normaliza sin perder destino; tablist usa `aria-selected`, `aria-controls` y `tabIndex` roving. |
| Ejecutor | Lead + `build-branded-react-app`; writer de navegación sobre archivos disjuntos. Input: núcleo, IDs y aliases. Output: contrato TypeScript, componente y tests. |
| Manual | Ninguno. |

#### IA-01 / IA-02 / IA-03 — `[NUEVA][MOVER]` Gastos

| Campo | Especificación |
| --- | --- |
| Actual → objetivo | `showCategories` local y Planner fijado a hoy → `#gastos/movimientos` y `#gastos/categorias-planes`; editor global sin consumo temporal implícito. |
| Contenido | Movimientos conserva KPIs, búsqueda, fijos/flexibles y CRUD. Categorías conserva grupos, categorías y planes mensuales configurables. |
| Interacciones | Búsqueda global abre Movimientos y enfoca el campo; editar categorías se realiza desde el subtab; cada destino sobrevive recarga. |
| Aceptación | No queda `showCategories`; Planner no importa `todayISO`/`monthKeyOf` ni muestra uso de un mes oculto; `PageIntro` oculta selector mensual solo en Categorías y planes. |
| Ejecutor | Writer Gastos con `build-branded-react-app` + `frontend-design`. Input: contrato IA-00. Output: `Flows.tsx`, `Planner.tsx`, resultados focales. |
| Manual | Ninguno. |

#### IA-04 / IA-05 / IA-06 / IA-07 — `[NUEVA][MOVER][ELIMINAR]` Ajustes

| Campo | Especificación |
| --- | --- |
| Actual → objetivo | Una página mixta → `Apariencia`, `Perfiles`, `Datos y respaldo`; demo e identidad interna fuera del producto normal. |
| Contenido | Apariencia: tema, movimiento, densidad. Perfiles: selección, creación, renombre y metadatos PEN/día 01. Datos: exportar, restaurar y restablecer con confirmación. |
| Interacciones | Tabs enlazables; foco vuelve al disparador tras restaurar/cancelar; acciones destructivas conservan confirmación y undo cuando aplique. |
| Aceptación | `#settings/<tab>` recarga correctamente; no hay tarjeta de identidad ni acción demo fuera de `#lab`; reset solo en Datos y respaldo. |
| Ejecutor | Lead sobre `App.tsx` con `build-branded-react-app` y `emil-design-eng`. Output: superficie segmentada y QA de foco. |
| Manual | Ninguno. |

#### IA-08 / IA-09 — `[NUEVA][MOVER]` Reportes

| Campo | Especificación |
| --- | --- |
| Actual → objetivo | CSV huérfano en Patrones → Reportes con lectura previa del alcance. |
| Contenido | Periodo, número de filas, ingreso, gasto, saldo, columnas incluidas, advertencia de que el CSV es la lectura mensual visible y acción exportar. |
| Interacciones | Exportar descarga UTF-8; no altera datos; estado vacío explica qué registrar. |
| Aceptación | Patrones ya no contiene exportación; Reportes no es un destino vacío; CSV y vista previa comparten las mismas transacciones mensuales. |
| Ejecutor | Lead sobre `App.tsx`; validación por comportamiento. |
| Manual | M4 completo sigue fuera hasta snapshot/cierre; no se declara cumplido. |

#### IA-10–IA-15 — `[RENOMBRAR]` Copy y destinos

| Campo | Especificación |
| --- | --- |
| Actual → objetivo | Nombres amplios o genéricos → `Ver gastos`, `Tarjetas`, `Metas`, `Indicadores`, `Plan vs. real`, `Patrones de gasto`. |
| Contenido | Riel, títulos, paleta ⌘K, catálogo/galería del Kit, ARIA, empty states y exportación. |
| Interacciones | Hashes canónicos nuevos; aliases antiguos redirigen al equivalente. |
| Aceptación | `rg` solo encuentra términos antiguos en aliases técnicos o historia; rutas viejas y nuevas muestran la misma tarea. |
| Ejecutor | Writer navegación + lead de integración. Output: copy consistente y compatibilidad. |
| Manual | First-click con 5–8 usuarios queda como validación posterior. |

### Fichas planificadas, no publicables todavía

| ID | Cambio | Estado actual → objetivo | Contrato previo obligatorio | Ejecutor futuro | Output previo, sin runtime |
| --- | --- | --- | --- | --- | --- |
| IA-18 | Transferencias | Formulario disperso → historial transversal origen/destino. | Filtros, eventos y enlace bidireccional definidos sobre ADR-0003. | Data lead + build skill. | Spec de consulta, estados y aceptación. |
| IA-19 | Conciliación | Sin concepto de ajuste → comparación y corrección auditable. | ADR de `ReconciliationEvent`/ajuste, motivo, fecha y reversión; IA-18. | Arquitectura de datos → build → audit. | ADR requerido y spec de UI. |
| IA-20 | Recurrentes | Reglas y forecast sin ocurrencias → confirmar/editar/omitir sin doble conteo. | Identidad idempotente de ocurrencia y estados planned/posted/skipped. | Data writer + build writer. | Contrato de estado y escenarios. |
| IA-22 | Actividad de metas | Aportes visibles solo en estado agregado → historia trazable. | Evento derivado estable ante edición, cierre y liberación. | Data + domain UI. | Spec de timeline y vínculos al ledger. |
| IA-23 | Sincronización | Infraestructura técnica sin flujo → dispositivos, estado, conflicto y recuperación. | E2E, claves, errores, conflicto, recovery drill y ADR-0002. | Sync lead + build + audit. | Matriz de estados y gate M5. |
| IA-24 | Cierre mensual | Exportación mutable → snapshot reproducible y reapertura. | Modelo de snapshot/versionado y reglas de corrección posterior. | Data lead + Reports UI. | ADR y spec de cierre. |

### Evaluación posterior y descartes

| IDs | Tratamiento | Ejecutor | Condición |
| --- | --- | --- | --- |
| IA-16, IA-21, IA-25 | Protocolo de card sorting/first-click; sin código runtime. | Product/UX lead con participantes humanos. | Solo promover si la evidencia mejora la primera elección sin saturar el riel. |
| IA-17 | Mantener Cuentas sin subtab hasta que otra tarea hermana haga necesario el segundo nivel. | Lead. | No crear una pestaña que repita el padre. |
| IA-26–IA-31 | Sin ejecutor: descartados automáticamente. | Ninguno. | Requieren cambio del núcleo o nueva evidencia antes de reabrirse. |

## 4. Flujo de orquestación

```text
Inventario + recon read-only
  → documento núcleo + plan maestro
    → create-app-identity
      produce identity.json 2.3.x validado
        → compile-app-identity × 2 roots limpios
          produce tokens, SVG, referencia y provenance reproducibles
            → contrato TypeScript de navegación + tests
              → writer Gastos ┐
              → writer navegación ├─ globs disjuntos, máximo dos por oleada
              → lead App/Ajustes/Reportes/styles ┘
                → typecheck + unit + smokes focales
                  → Kit/copy/QA scripts actualizados
                    → runtime Playwright 1440×932 + 1366×641
                      → audit-app-identity read-only
                        → conciliación de hallazgos por fase dueña
                          → cierre y registro de evidencia
```

No hay checkpoints humanos intermedios porque el propietario ordenó explícitamente aplicar defaults razonables. Una falla vuelve únicamente a la fase que controla su contrato; no se repara significado canónico desde React ni se maquilla una falla de runtime en documentación.

## 5. Trazabilidad estratégica

| Cambio | Objetivo del núcleo | Evidencia de contribución |
| --- | --- | --- |
| IA-00 | C2, C4, C6 | Rutas anidadas, alias e historial hacen encontrables y compatibles los cambios. |
| IA-01–03 | C2, C3 | Separa registro temporal de configuración global y elimina el mes implícito. |
| IA-04–07 | C1, C2, C5 | Separa preferencias, propiedad y recuperación; retira artefactos internos. |
| IA-08–10 | C6, M4 parcial | Alinea llamadas a la acción y aloja exportación con alcance visible. |
| IA-11–15 | C4, M3 | Los nombres corresponden al contenido efectivo. |
| IA-18–19 | M1 | Historial y conciliación vuelven explicable cada saldo. |
| IA-20 | M2, M6 | Reduce captura manual y habilita previsión factual. |
| IA-22 | M3 | Explica aportes, retiros y liberaciones de metas. |
| IA-23 | C1, M5 | Hace honesta y operable la continuidad privada. |
| IA-24 | M4 | Convierte reporte en cierre reproducible. |
| IA-16/21/25 | C2, M1/M2 | Solo se promueven si evidencia humana prueba un hogar más natural. |

Todo cambio sin fila en esta tabla se descarta o exige actualizar primero `application-core.md`.

## 6. Métricas, validación y definición de hecho

### Gates por fase

| Fase | Señal | Comprobación |
| --- | --- | --- |
| F0 | Baseline conocido y ownership cerrado. | Estado Git, inventario de archivos, tests y matriz guardados. |
| F1 | Canonicalidad coherente. | Validator schema; versión/hash/paridad; decisión con evidencia. |
| F2 | Derivados reproducibles. | Doble compilación en roots temporales; inventario y SHA-256 idénticos. |
| F3 | Navegación determinista. | Tests de defaults, aliases, inválidos, serialización; teclado tablist. |
| F4 | Tareas inmediatas completas. | Build; unit; behavior; a11y; búsquedas de copy; recorridos reales. |
| F5 | Futuro retomable sin engaño. | Cada candidato tiene modelo requerido, estados, aceptación y prohibición de publicación prematura. |
| F6 | Release gate defendible. | QA visual/house en dos viewports; auditor independiente con PASS o excepción aceptada y acotada. |

### Checklist de cierre auto-verificado

- [x] `identity.json` expresa el objetivo amplio y la IA vigente, sin contradecir emoji, orientación factual o local-first.
- [x] Tokens, activos, referencia y registro de generación corresponden a la misma versión/hash.
- [x] Cada ruta y subtab canónico tiene deep link; cada alias de una versión anterior resuelve y normaliza.
- [x] Recarga, atrás y adelante conservan tarea y selección.
- [x] Las dos representaciones de tabs comparten estado, foco roving y panel accesible.
- [x] `Gastos > Categorías y planes` no calcula ni muestra un periodo implícito.
- [x] `Ajustes` no expone identidad interna ni demo; restauración/reset conservan confirmación y foco.
- [x] `Reportes` muestra alcance y vista previa antes de exportar; `Patrones de gasto` no contiene CSV.
- [x] Los nombres anteriores solo sobreviven como alias, términos financieros legítimos o historia explícita.
- [x] No aparece ningún destino evolutivo vacío.
- [x] `npm test`, `npm run build`, `qa:behavior`, `qa:a11y`, `qa:house`, `qa:visual` y `qa:kit` pasan.
- [x] 1440×932 y 1366×641 no muestran overflow horizontal, solapes, controles cortados ni pérdida de jerarquía.
- [x] El auditor independiente emitió un primer `FAIL`; sus cuatro bloqueos se repararon y la reauditoría final emitió `PASS`.

### Métricas humanas no sustituibles

- First-click de categorías/planes, respaldo y nombres nuevos: objetivo ≥80 % con 5–8 usuarios representativos.
- Tiempo hasta identificar saldo y registrar movimiento: objetivo ≤30 segundos.
- Estas métricas requieren observación humana. El programa entrega el protocolo y no las marca como aprobadas sin participantes.

## Resultados de ejecución

Esta sección se actualiza al cerrar cada fase; los comandos y artefactos citados constituyen evidencia, no la intención del plan.

| Fase | Estado | Artefactos | Evidencia |
| --- | --- | --- | --- |
| F0 | **Completada** | Este plan; reportes read-only de recon, adversarial y validación. | Baseline registrado sin sobrescribir el worktree; 62 pruebas iniciales y deuda house identificada. |
| F1 | **Completada** | `identity.json` 2.3.1; decisión `decision-flowtracker-navigation-core`; reglas activas reconciliadas. | Validator PASS; hash canónico `sha256:0640e6562e2fc8aed6abd9b7e311343b40ca4efe6bb4963913282ae1fbc083d8`. |
| F2 | **Completada** | Tokens, tres SVG, referencia y registro de procedencia regenerados. | Dos roots limpios sin diferencias; cinco digests de artefactos idénticos. |
| F3 | **Completada** | `src/navigation.ts`, tests, `SectionTabs`, aliases e integración del shell. | 15/15 pruebas focales; historial, recarga, memoria y teclado PASS. |
| F4 | **Completada** | Gastos segmentado; Ajustes segmentado; nombres canónicos; Reportes con vista previa y CSV; laboratorio aislado. | Build, behavior y a11y PASS; no hay destinos vacíos. |
| F5 | **Completada** | [`navigation-ui-spec.md`](../navigation-ui-spec.md) y [`navigation-usability-protocol.md`](navigation-usability-protocol.md). | IA-18–24 tienen datos, estados, dependencias y gates; IA-16/21/25 tienen protocolo humano. |
| F6 | **Completada** | QA, capturas y tres rondas focales de auditoría independiente. | 77/77 unit; build; behavior; a11y; Kit; house 8/8; visual 116/116; veredicto independiente final `PASS`. |

### Registro de auditoría independiente

| Ronda | Veredicto | Hallazgo principal | Cierre |
| --- | --- | --- | --- |
| 1 | `FAIL` | Contradicciones entre identidad activa, derivados, frontera de laboratorio y evidencia automática. | Se reconciliaron reglas activas, se recompiló en doble root y se retiró el acceso interno de superficies de producto. |
| 2 | `FAIL` focal | Persistían dos residuos: lenguaje de la marca anterior y un smoke que todavía exigía el comando del Kit. | Se limpió el contrato activo y el smoke pasó a verificar ausencia del comando más acceso directo por `#lab`. |
| 3 | `PASS` | Sin residuos bloqueantes en identidad, runtime ni frontera del Kit. | Gate final cerrado bajo identidad 2.3.1 y hash canónico `0640e656…083d8`. |

## Registro de decisiones autónomas

| ID | Decisión por defecto | Motivo | Reversibilidad |
| --- | --- | --- | --- |
| AD-01 | Mantener orden y dominios de primer nivel. | Es estable y ningún objetivo justifica romper hábitos. | Alta. |
| AD-02 | Usar `Inicio` con `Tarjetas / Calendario`, y `Crédito` como dominio independiente. | Instrucción explícita del propietario; separa punto de partida, tiempo y obligación crediticia. | Alta mediante labels y aliases. |
| AD-03 | Hacer canónicos hashes semánticos nuevos y conservar aliases antiguos una versión mayor. | Evita deuda nominal sin romper enlaces. | Alta. |
| AD-04 | Retirar uso temporal del Planner global en lugar de pasarle silenciosamente el mes. | Configuración y seguimiento pertenecen a tareas distintas. | Alta; el seguimiento permanece en Plan vs. real. |
| AD-05 | Mantener reset en Datos y respaldo y mover demo solo a `#lab`. | Distingue recuperación real de instrumentación. | Alta. |
| AD-06 | Dar a Reportes una vista previa mínima, no solo el botón CSV. | Cumple «sin destinos vacíos». | Alta. |
| AD-07 | No publicar M1–M6 por disponer de scaffolding. | La navegación no puede adelantarse a semántica y seguridad. | Alta. |
| AD-08 | No añadir separadores de riel ahora. | Protege la altura compacta hasta tener evidencia de mejora. | Alta. |
| AD-09 | Tratar la orden actual del propietario como aprobación de la evolución estructural, no visual. | Permite avanzar sin fabricar una decisión de marca. | Acotada: se registra en identidad y puede supersederse. |
| AD-10 | Separar `#lab/data` de `#lab` y retirar identidad/demo de Ajustes. | Mantiene instrumentación fuera de la superficie de producto. | Alta. |
| AD-11 | Mantener una única entrada “Abrir Kit Visual” en `⌘K`, además de la URL explícita. | La instrucción directa del propietario exige revisar manualmente la biblioteca absoluta desde la puerta global; el cargador de datos continúa aislado en `#lab/data`. | Alta; supersede la exclusión interna anterior. |
| AD-12 | Mantener el manifiesto `approved`, no `frozen`. | La automatización puede probarlo, pero no suplantar el freeze humano de release. | Requiere decisión del propietario. |
| AD-13 | No publicar conciliación, recurrencias, cierre ni sync con scaffolding vacío. | La IA no debe adelantarse a semántica, seguridad y recuperación. | Alta. |
| AD-14 | Desactivar la minificación CSS de producción por ahora. | El optimizador eliminaba la propiedad estándar `backdrop-filter` y rompía el contrato material; el coste es tamaño CSS, no semántica. | Media; reabrir al cambiar optimizador. |
| AD-15 | Repetir los gates afectados después de cada reconciliación concurrente de fuente o contrato. | Un PASS anterior no prueba el snapshot final si el worktree compartido cambia. | Alta; es una regla de cierre, no una dependencia nueva. |

## Brechas y bloqueos

- **Brecha no bloqueante:** no hay participantes humanos para first-click; se entrega protocolo listo, sin fingir evidencia.
- **Brecha no bloqueante:** sync de producto no está completo; su pestaña permanece no publicada.
- **Brecha no bloqueante:** el freeze humano de release permanece pendiente; identidad 2.3.1 está aprobada, compilada y verificada.
- **Brecha no bloqueante:** no hubo ejecución directa en Firefox/Windows; el CSS evita APIs privadas y los gates Chromium cubren ambos viewports, pero la matriz multiplataforma sigue siendo trabajo de release.
- **Riesgo gestionado:** worktree sucio; se preserva con ownership y sin operaciones destructivas.
- **Gate reparado:** el fallo inicial de material del riel se resolvió preservando `backdrop-filter`; `qa:house` final pasa 8/8.
- **Bloqueos técnicos totales:** ninguno.
