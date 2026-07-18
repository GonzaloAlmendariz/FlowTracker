# Baseline de taste macOS-like — constantes y derivación de marca

Referencia para la fase CREATE: cómo poblar un `identity.json` nuevo de modo que
CUALQUIER app React del ecosistema alcance el nivel de una identidad madura
(implementación de referencia: repo Prosecnur, `branding/direccion-creativa.md`
v1.2 + `branding/identity.json` v1.2.0 frozen). Los valores de marca de
Prosecnur aparecen aquí **solo como ejemplo resuelto y siempre marcados como
EJEMPLO**; nunca son parte del baseline.

## Regla de oro

Toda dirección nueva separa con rigor dos capas:

1. **CONSTANTES DE TASTE** — idénticas en toda app del ecosistema. Son el
   "sistema operativo" visual: retícula, geometría, escala tipográfica,
   estructura de sombras y materiales, física de motion, economía del chrome,
   anatomía de navegación. No se negocian por app; cambiarlas exige reabrir el
   baseline, no el identity de una app.
2. **VARIABLES DE MARCA** — por app: hue primario y su profundidad, acento
   señal, espectro modular, geometría concreta del isotipo, wordmark, nombres
   de la paleta, voz del dominio. Cada variable tiene una **receta de
   derivación** desde el hue elegido: la marca cambia, el método no.

Un identity.json bien construido hace visible esta separación: las constantes
entran como reglas y estructuras (`foundations.geometry`, `systems.motion`,
`architecture.*`), las variables como valores (`foundations.color.tokens`,
`systems.brand`, `extensions.<ns>.module_spectrum`).

---

## Capa 1 — Constantes de taste

### 1.1 Retícula y espaciado

| Constante | Valor | Porqué |
| --- | --- | --- |
| Base | 4px | Toda medida es múltiplo de 4; la alineación se verifica ópticamente, no solo aritméticamente |
| Escala | 4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48 | Nueve pasos bastan; valores fuera de escala son deuda, no expresión |

### 1.2 Geometría (slots semánticos, no valores ad hoc)

| Slot | Valor | Porqué |
| --- | --- | --- |
| Radio control | 10 | Escalera de radios macOS-like; el radio comunica el tipo de contenedor |
| Radio tarjeta | 14 | Un paso por nivel de agrupación |
| Radio panel | 16 | Paneles de trabajo, no tarjetas de contenido |
| Radio lens/overlay grande | 20 | Superficies flotantes amplias |
| Radio chip/pill | 999 | Cápsula plena para pills, badges, switches |
| Altura control default | 28 | Escalera del macOS 26 UI Kit; `sm` y `md` son slots distintos aunque hoy coincidan en 28 (denso vs default) |
| Altura toolbar/CTA | 36 | Reservada; un solo tamaño "grande" evita la inflación de botones |
| Checkbox | 16 | Cuadrado del kit; no crece con el control que lo contiene |
| Switch | 44×24, knob 18, recorrido left 2→22 | Geometría maestra única; réplicas por feature usan los mismos números |
| Rail lateral | 240px, filas 32/40 (24 en densos) | Un solo ancho canónico de rail; la densidad se resuelve con altura de fila |
| Mínimos operativos | workbench/panel/media 360 · lista 260 · cuerpo de diálogo 240 | Bajo estos anchos la tarea deja de ser operable; el layout apila antes de encoger |

### 1.3 Tipografía — «voz nativa»

Stack principal: `-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui,
sans-serif`. Stack de datos/código: `ui-monospace, SFMono-Regular, Menlo,
Consolas, monospace` — siempre con `font-variant-numeric: tabular-nums` en
métricas. Sin webfonts: la app se ve nativa porque usa la fuente del OS.

Escala de 8 pasos (tamaño/interlínea/peso):

| Paso | Valor | Porqué |
| --- | --- | --- |
| Display | 28 / 1.2 / 680 | Momento de marca (splash, vacíos), nunca chrome de trabajo |
| Título | 22 / 1.25 / 640 | Diálogos y portadas de documento |
| Sección | 17 / 1.3 / 600 | Encabezado interno máximo de una superficie de trabajo |
| Cuerpo | 15 / 1.55 / 400 | Lectura por defecto |
| Cuerpo medio | 15 / 1.55 / 500 | Énfasis sin bold: mismo tamaño, un paso de peso |
| Nota | 13 / 1.45 / 400 | Texto secundario |
| Pie | 12 / 1.35 / 500 | Metadatos, leyendas |
| Micro | 11 / 1.2 / 600, MAYÚSCULAS, +0.06em | Micro-etiquetas con tracking; único uso legítimo de sostenidas |

**Peso de trabajo de controles: 500** en macOS, **600 en Windows** vía
`:root[data-platform="windows"]` (Segoe UI renderiza Medium más liviano que SF
Pro). La jerarquía se construye con tamaño y color, no con bold.

### 1.4 Sombra FRÍA — seis niveles

La estructura (offsets, blurs, alphas) es constante; **el hue de la sombra es
variable de marca** (sesgada al primario o a un slate frío, jamás negro puro).

| Nivel | Estructura | Uso |
| --- | --- | --- |
| low | `0 1px 2px <primario α.04>` | Reposo |
| soft | `0 6px 18px <primario α.06>` | Tarjetas |
| med | `0 14px 30px <primario α.08>` | Hover-lift |
| high | `0 24px 60px <primario α.14>` | Diálogos |
| raised | `0 1px 1px <slate α.04>, 0 10px 28px <slate α.07>` | Workbench |
| popover | `0 22px 60px <slate α.18>, 0 4px 16px <slate α.08>` | Flotantes |

Regla de flotación: **lo que empuja en flujo no flota**; solo lo que se
superpone usa niveles altos. Un sidebar que expande empujando conserva `soft`.

### 1.5 Materiales — vibrancy simulada Windows-safe

Jamás vibrancy real del OS. La receta portable: gradiente blanco encima +
superficie translúcida `color-mix` + `backdrop-filter` progresivo, degradando
con dignidad si no hay backdrop-filter (el gradiente blanco sostiene la
legibilidad solo).

| Material | Mezcla | Blur | Uso |
| --- | --- | --- | --- |
| base | `color-mix(surface 82%, transparent)` | 10–18 según jerarquía | Command bars, pillbars, rails |
| strong | `color-mix(surface 92%, transparent)` | 14 | Segmented, controles sobre contenido |
| chrome | `color-mix(#fff 74%, transparent)` | 18 | Barras de app |

Escalera de blur: **10 / 14 / 18** + `saturate(1.08)`. Borde de material:
`color-mix(<primary-border> 78%, <border>)` — en command bars se tiñe con el
acento del módulo. Sombra de material:
`inset 0 1px 0 rgba(255,255,255,0.72), 0 10px 30px <primario α.08>`.

**El material va SOLO en navegación y capas de comando.** Formularios densos y
superficies de datos usan superficie sólida: el blur es identidad de chrome, no
textura general.

### 1.6 Física de motion

CSS puro tokenizado; sin librerías JS de animación.

| Token | Valor | Uso |
| --- | --- | --- |
| press | 120ms | Presión de controles (scale 0.97–0.98) |
| fast | 160ms | Hover, focus ring, chips |
| base | 220ms | Aparición de contenido, fades con rise de 6–8px |
| panel | 280ms | Drawers, popovers, rutas |
| slow | 420ms | Celebraciones, gráficos, logo |

Easings canónicos (cinco, con la **salida como dominante**):

| Nombre | Curva | Uso |
| --- | --- | --- |
| salida (dominante) | `cubic-bezier(.23,1,.32,1)` | Casi todo: llega rápido, asienta suave |
| estándar | `cubic-bezier(.2,0,0,1)` | Transiciones simétricas |
| drawer | `cubic-bezier(.32,.72,0,1)` | Paneles que deslizan |
| productivo | `cubic-bezier(.16,1,.3,1)` | Firmas expresivas cortas |
| in-out | `cubic-bezier(.77,0,.175,1)` | Loops y vaivenes |

Offsets de ruta: enter y+8px · forward x+12px · back x−12px.

**Presupuesto: nada supera 420ms** salvo firmas gobernadas, registradas como
excepción en `governance.exceptions` con dueño y fecha de expiración (ejemplo
resuelto: la firma de diagramas «orbit-in + edge-draw» a 620/680ms, acotada a
diagramas y árboles). Firmas constantes del ecosistema: triada de PageFrame
(cuerpo 190ms / header 150ms / toolbar 160ms, easing de salida) como transición
base de toda ruta; firma de arranque del isotipo con **stagger de 60ms por
elemento** (slow + productivo). `prefers-reduced-motion` es obligatorio en toda
animación, sin excepción gobernable.

### 1.7 KPI discreto

| Constante | Valor | Porqué |
| --- | --- | --- |
| Valor | 21px / 900, tabular-nums | Cifra seria, nunca display gigante: el dato manda sin gritar |
| Etiqueta | 9.5px / 900, MAYÚSCULAS, +0.05em | Micro-etiqueta subordinada al número |
| Hairline de acento | 2px al pie de la tile | La identidad del módulo vive en el contenedor y el hairline, jamás en el número |
| Versión command-bar | 12px / 820 | El mismo patrón comprimido para tokens de contexto |
| Excepción hero | ≤28px SOLO en el homepage | Única excepción de escala de métrica, gobernada; los workbench son estrictos a 21 |

El color semántico (warn/danger) aparece en una tile **solo cuando hay brecha
real**, nunca como decoración del contenedor.

### 1.8 Economía del chrome (reglas duras)

- **Sin franjas de título**: los módulos no llevan H1 visible (patrón
  `headerMode="sr-only"`); la identidad vive en el chrome — command bar, rail,
  contexto. Sin títulos interiores redundantes en paneles.
- **Datos en el primer viewport**: exploradores, filtros y resúmenes son
  herramientas subordinadas; con datos poblados, el primer viewport muestra
  filas/tarjetas/gráficos reales.
- **Acento inyectado por variable**: el acento de módulo entra reasignando la
  variable primaria (o `--module-accent`) en el scope del módulo; nunca hex por
  regla.
- **El acento es chrome, el semántico es significado**: éxito/alerta/peligro/
  info jamás se sustituyen por el color del módulo.
- Proporción cromática 60/30/10: superficies frías dominan, el primario
  estructura, el acento aparece de forma puntual e intencional.

### 1.9 Anatomía de mini-app — cinco capas

Todo módulo se organiza en cinco capas que **nunca se aplanan** en una sola
barra o un solo sidebar:

1. **Comando** — command bar material de 3 zonas (contexto · rail · acciones);
   aquí vive la identidad del módulo.
2. **Secciones** — rail centrado tipo pillbar; es el selector de secciones
   primario de TODO módulo.
3. **Objetos** — sidebar/outline icon-compressed para inventarios largos, que
   expande **empujando** el canvas por grid, nunca como overlay.
4. **Tabs locales** — pestañas compactas o segmented dentro de la sección
   activa.
5. **Inspector** — propiedades contextuales del objeto seleccionado; edita, no
   navega.

Jerarquía de navegación de tres niveles con vocabulario fijo:
Familia/Módulo (homepage, paleta propia) → Sección (top bar) → Pestaña
dinámica. UI nueva se cuelga de uno de esos niveles y nunca duplica la
navegación de un nivel en otro. Un solo dueño de scroll por pantalla («No
Scroll Jail»).

### 1.10 Alphas de interacción (estructura constante, hue variable)

| Token | Alpha sobre el primario | Uso |
| --- | --- | --- |
| soft | 0.08 | Fondos de hover/selección suave |
| border | 0.18 | Bordes interactivos |
| focus | 0.15 | Anillo de foco (4px en controles) |
| ring | 0.12 | Selección persistente, levemente más ancho que el hover |
| info-bg | 0.04 | Fondo del semántico info (info = primario translúcido) |
| module soft | 0.12–0.13 | Variante suave de cada acento modular |
| module border | 0.30–0.32 | Variante borde de cada acento modular |

### 1.11 Iconografía

Trazo 1.5, tamaños 16/18/20, esquinas redondeadas, sin rellenos salvo estados
activos. Dos capas: alias semánticos de un solo pack (lucide vía shim, un
archivo `icons.ts` con nombre-por-concepto) + glifos SVG a mano SOLO para
representaciones de dominio que el pack no puede dar. Los iconos heredan el
color del texto o el acento del módulo; nunca introducen colores nuevos.

### 1.12 Voz (estructura constante; el vocabulario es de marca)

- Acciones con verbo + objeto («Marcar 6 como revisadas»), nunca «Aceptar».
- Errores que explican qué pasó y cómo seguir; el código técnico visible pero
  al final, en mono.
- Números tabulares en columnas; mayúscula solo inicial en controles.
- Formatos regionales (es-PE en el ejemplo: miles con coma, decimales con
  punto, 24h) **opcionales según el locale de la app** — la constante es que la
  app declara un formato y lo aplica en pantalla, PDF y entregables por igual.

---

## Capa 2 — Variables de marca y recetas de derivación

Cada app declara su marca respondiendo estas variables. El caso resuelto de
Prosecnur (EJEMPLO) ilustra cada receta.

### 2.1 Hue primario y profundidad de gradiente

- **Variable**: un primario oscuro y serio, con contraste AA amplio sobre
  blanco (apunta a ≥7:1 para poder usarlo como texto).
- **Profundidad**: un paso más luminoso del mismo hue, usado SOLO en el
  gradiente del icono de app/instalador.
- EJEMPLO Prosecnur: Navy Pulso `#002457`, profundidad Navy 800 `#013371`.

### 2.2 Acento señal (interactivo brillante)

- **Receta**: mismo hue (±10°) que el primario, saturación alta y luminancia
  media — es el primario "encendido" para interactivos brillantes y la serie
  activa de charts. Contraste AA sobre blanco para texto ≥14px.
- EJEMPLO: Azul Señal `#2457D6`.

### 2.3 Superficies frías

- **Receta**: la escalera de superficies se deriva mezclando blanco con el hue
  primario al **2–4%** — el frío del sistema es literalmente el primario
  diluido. Cinco pasos: papel (blanco puro), hielo, niebla, lienzo, fondo
  profundo; dos bordes (normal y fuerte) en la misma familia.
- EJEMPLO: `#FFFFFF / #FAFBFF / #F2F5FA / #F3F5F9 / #E9EDF5`, bordes
  `#E2E7F0 / #CBD5E4`.

### 2.4 Tintas de texto

- **Receta**: tres pasos de un gris azulado con el hue del primario a baja
  saturación — principal (casi negro), secundario, terciario.
- EJEMPLO: Tinta `#17212F`, Pizarra `#5F6B7A`, Bruma `#8792A2`.

### 2.5 Sombras de marca

- **Receta**: aplicar las alphas de la escalera (1.4) al rgb del primario para
  low/soft/med/high; raised/popover usan un slate frío neutro (el mismo para
  todas las apps sirve). Jamás `rgba(0,0,0,…)`.
- EJEMPLO: `rgba(0,36,87,0.04/0.06/0.08/0.14)` + slate `rgba(15,23,42,…)`.

### 2.6 Espectro modular / seccional

- **Variable**: N acentos, uno por familia/módulo de la app (N sale de la
  arquitectura de la app, no de la paleta).
- **Receta**: hues bien separados entre sí y del primario; todos en la misma
  banda de saturación/luminosidad (media-oscura, legible como texto sobre soft
  claro); cada uno con variantes soft (α 0.12–0.13) y border (α 0.30–0.32).
  Ningún acento modular puede confundirse con un semántico en su contexto: si
  un módulo usa un rojo, el peligro de ESE módulo necesita auditoría explícita.
- **Regla**: el módulo tiñe su chrome, nunca el contenido.
- EJEMPLO (8 módulos): Editor `#6D5DFC` · Procesamiento `#0F766E` · Dashboard
  `#2563EB` · Hojas de ruta `#C2410C` · Muestra `#7C3AED` · Bitácora `#A16207`
  · Recopiladores `#0891B2` · Monitoreo `#BE123C`.

### 2.7 Semánticos (posiblemente compartidos entre apps)

- **Receta**: triadas bg/border/fg por estado (success/warn/danger) + info =
  primario translúcido (bg α.04, border = primary-border, fg = primario). Las
  triadas base pueden compartirse entre apps del ecosistema y ajustar matices
  por marca; el contraste AA de fg sobre bg es requisito de freeze.
- El **peligro de datos** (charts) y el **peligro de UI** pueden ser tokens
  distintos a propósito (EJEMPLO: chart `#DC2626` ≠ UI `#BE123C`); si la app
  los separa, documentarlo como decisión, no unificarlos "de paso".
- EJEMPLO: Éxito `#16A34A` (bg `#DCFCE7`, fg `#166534`) · Alerta `#D97706`
  (bg `#FFF4E0`, fg `#8A5000`) · Peligro `#BE123C` (bg `#FEF2F2`, fg `#991B1B`).

### 2.8 Datos y secuencial

- **Receta**: paleta de visualización de roles fijos (primario, serie
  brillante, éxito, alerta, peligro, neutro, superficie, borde, grid, texto,
  texto suave) anclada en el primario de marca; **secuencial = intensidad del
  primario** en 4 pasos interpolables, nunca arcoíris — una dimensión de dato
  pide una dimensión de color. Una sola fuente cromática para CSS, PDF y motor
  de charts: si un número aparece en pantalla y en un entregable, cuenta la
  misma historia con la misma paleta.
- EJEMPLO secuencial: `#DBE8FF → #7AA2F8 → #2457D6 → #002457`.

### 2.9 Isotipo

- **Constante (método)**: construcción en retícula de 64; contenedor squircle
  con radio 24% del lado (rx 15.4 sobre viewBox 64 — `border-radius: 50%` NO es
  un squircle); marca de **dos tintas máximo** (primario + blanco); el color
  vivo pertenece al sistema, nunca al logo; suite de variantes (isotipo,
  gradiente solo para app icon/instalador, oscuro, appicon en retícula del OS,
  lockups, monos); clearspace = ¼ de la altura; toda reproducción parte de los
  SVG canónicos, nunca de redibujos.
- **Variable (dibujo)**: la figura interior — qué traza el símbolo — es la
  marca. EJEMPLO: cuatro pastillas blancas (width 7, rx 3.5, x=12/23/34/45,
  baseline y=48) cuyas alturas 18/26/20/32 trazan un latido.

### 2.10 Wordmark

- **Constante**: stack de sistema (sin webfont), sobre fondos oscuros blanco.
- **Variable**: peso y tracking. EJEMPLO: peso 800, tracking −0.02em, en el
  primario de marca.

### 2.11 Nombres y voz

- **Variables**: los nombres propios de la paleta (dan identidad citable:
  «Navy Pulso», «Bruma»), el vocabulario canónico del dominio (glosario sin
  sinónimos improvisados) y la jerarquía de emisión (producto vs institución).

---

## Mapeo al identity.json

Contra el schema que ya usa `branding/identity.json` de Prosecnur:

| Campo | Capa | Qué entra |
| --- | --- | --- |
| `foundations.color.tokens` | VARIABLE | Hues concretos (estructurales, acentos, semánticos, data) derivados con las recetas 2.1–2.8 |
| `foundations.color.usage_rules` | CONSTANTE | 60/30/10, acento≠semántico, acento por variable, triadas, dos tintas |
| `foundations.typography` | CONSTANTE | Stacks y escala de 8 pasos (1.3); solo el wordmark es variable |
| `foundations.spacing` | CONSTANTE | Base 4 y escala (1.1) |
| `foundations.geometry.rules` | CONSTANTE | Radios, alturas, rail, mínimos (1.2) + el radio 24% del isotipo |
| `foundations.elevation.rules` | CONSTANTE estructura / VARIABLE hue | Seis niveles (1.4) con el rgb del primario |
| `foundations.focus.rules` | CONSTANTE estructura / VARIABLE hue | Alphas 1.10 sobre el primario |
| `foundations.responsive` | CONSTANTE | Gramática desktop-first, breakpoints, No Scroll Jail, matriz de QA |
| `systems.brand` | VARIABLE (método constante) | Geometría congelada del isotipo, suite, wordmark, clearspace (2.9–2.10) |
| `systems.iconography` | CONSTANTE | Dos capas, trazo, tamaños (1.11) |
| `systems.data_visualization` | CONSTANTE reglas / VARIABLE paleta | Anatomía del chart + paleta de roles y secuencial (2.8) |
| `systems.motion` | CONSTANTE | Duraciones, easings, offsets, firmas, tope 420, reduced (1.6) |
| `systems.voice` | CONSTANTE estructura / VARIABLE vocabulario | Verbo+objeto, errores con salida, formatos por locale (1.12, 2.11) |
| `architecture.navigation` | CONSTANTE | Tres niveles + cinco capas (1.9) |
| `architecture.layouts` | CONSTANTE | Economía del chrome, dueños de scroll (1.8) |
| `architecture.surfaces` | CONSTANTE | Materiales 82/92/74, blur 10/14/18 (1.5) |
| `architecture.component_recipes` | CONSTANTE | Los 8 patrones maestros (geometría aquí; el CSS vive en `build-branded-react-app/references/master-patterns.md`) |
| `platforms` | CONSTANTE | Dual-platform: peso 500/600, sin vibrancy real, DPI 125–150%, documents con la misma paleta |
| `governance.exceptions` | por app | Toda firma >420ms u otra desviación, con dueño y expiración |
| `extensions.<ns>.interaction_alphas / materials / motion_tokens` | CONSTANTE | Los valores con alpha y las firmas que el schema de color no modela |
| `extensions.<ns>.module_spectrum` | VARIABLE | Slug → acento/soft/border/título por módulo |
| `verification.viewports / states` | CONSTANTE | Matriz desktop 1710/1440/1366/1280/1024 y los 11 estados |

## Anti-defaults (qué NO hacer)

- **Arcoíris en charts** o acentos sin significado: una dimensión de dato, una
  dimensión de color.
- **Negro puro en sombras**: toda sombra es fría, sesgada al hue del sistema.
- **Vibrancy real del OS** o cualquier efecto no portable a Windows.
- **Headers hero / H1 visibles en módulos**: la identidad vive en el chrome.
- **KPIs display gigantes**: 21/900 es el techo de workbench (hero de homepage
  ≤28 como excepción gobernada).
- **Packs de iconos mezclados** en la capa semántica.
- **Hex de módulo hardcodeado regla por regla** en vez de reasignación de
  variable.
- **Semántico sustituido por acento de módulo** (un warn nunca se tiñe del
  color del módulo).
- **Webfonts** y **librerías JS de animación**.
- **Más de dos tintas en la marca**: el color vivo pertenece al sistema.
- **Dashboard genérico**: plantillas de tarjeta-gráfico-tarjeta sin jerarquía
  de tarea.

## Los cinco principios (rúbrica de revisión de toda dirección nueva)

1. **Orden ante todo** — alineación a retícula de 4, ópticamente verificada.
2. **El color señala, no decora** — el acento identifica módulo o estado; el
   resto es frío y silencioso.
3. **Nativo en serio** — tipografía del sistema, geometría macOS-like,
   implementación Windows-safe (sin vibrancy real, pesos compensados).
4. **Movimiento con propósito** — rápido, con easing de salida; nada supera
   420ms salvo excepción gobernada; siempre con vía reducida.
5. **El dato es el protagonista** — números tabulares, jerarquía tipográfica
   clara, chrome que desaparece.

Fuentes ejemplares (implementación de referencia, repo Prosecnur):
`branding/direccion-creativa.md` · `branding/identity.json` ·
`branding/identity/tokens.css` · `frontend/src/app/theme.css` (`:root`).
