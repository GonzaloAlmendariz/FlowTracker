# Patrones maestros — recetas de implementación React/CSS

Referencia para la fase BUILD: los 8 patrones maestros del taste macOS-like
como recetas completas y app-agnósticas, para implementar bajo un
`identity.json` aprobado. Cada receta trae CSS parametrizado, DOM esquemático,
estados, accesibilidad, responsive y **las trampas descubiertas en producción
real** (implementación de referencia: repo Prosecnur; se cita cada ejemplar con
su ruta relativa). Los valores de geometría y motion son constantes de taste
(ver `create-app-identity/references/macos-taste-baseline.md`); los hues vienen
del identity.json de la app.

## Contrato de tokens de esta referencia

Las recetas usan nombres genéricos; cada app los mapea a su namespace real
(Prosecnur usa `--pulso-*`):

| Genérico | Significado | Ejemplo Prosecnur |
| --- | --- | --- |
| `--brand-primary` / `-soft` / `-border` / `-focus` / `-ring` | Primario del scope + alphas .08/.18/.15/.12 | `--pulso-primary*` |
| `--module-accent` / `-soft` / `-border` | Acento del módulo activo | `--pulso-module-*` |
| `--surface` / `--surface-2` / `--surface-3` | Escalera de superficies frías | `--pulso-surface*` |
| `--border` / `--border-strong` | Bordes del sistema | `--pulso-border*` |
| `--text` / `--text-soft` / `--text-faint` | Tintas | `--pulso-text*` |
| `--material-bg` / `-border` / `-shadow` | Material base 82% + borde teñido + sombra | `--pulso-material-*` |
| `--radius-control/-card/-panel/-chip` | 10/14/16/999 | `--pulso-radius*` |
| `--rail-w` | 240px | `--pulso-rail-width` |
| `--dur-press/-fast/-base/-panel/-slow` | 120/160/220/280/420ms | `--motion-dur-*` |
| `--ease-out/-standard/-drawer/-productive/-in-out` | Los 5 easings canónicos | `--motion-ease-*` |
| `--sem-success/-warn/-danger` (+ `-bg/-border/-fg`) | Triadas semánticas | `--pulso-success*` … |

**Cómo entra el acento de módulo** (regla madre de todos los patrones): el
scope raíz del módulo reasigna el primario una sola vez —

```css
.mod-page, .mod-chrome {
  --module-accent: var(--app-module-x);
  --module-soft:   var(--app-module-x-soft);
  --module-border: var(--app-module-x-border);
  --brand-primary:        var(--module-accent);
  --brand-primary-soft:   var(--module-soft);
  --brand-primary-border: var(--module-border);
}
```

— y todo componente aguas abajo se tiñe solo. Ejemplar:
`frontend/src/features/monitoreo/shell/monitoreoShell.css` (líneas 1–9).

## Trampas transversales (leer ANTES de escribir CSS)

- **T1 — Reasignar `--brand-primary` en el scope tiñe TODO el árbol.** Es el
  mecanismo deseado, pero arrastra texto, links, focos y fondos soft: auditar
  el contraste de texto chico sobre superficies soft del acento nuevo.
  Antídoto probado: rebajar el texto con
  `color: color-mix(in srgb, var(--module-accent) 76%, var(--text-soft))` (o
  ~76% hacia un slate) en vez de usar el acento puro.
- **T2 — Especificidad de scope pisa componentes.** Un selector de scope como
  `#modulo .foot span` gana a la clase del componente (`.cta`) y lo recolorea
  sin querer. Antídoto: en reglas de scope amplias usar `:not(.cta)` /
  `:not([class*="btn"])`, o estilar por clase directa; nunca depender de que
  "el componente ya tiene su clase".
- **T3 — Capas standalone espejan tokens localmente.** Artefactos que se
  sirven fuera del bundle (dashboard exportable, HTML embebido) no ven el
  theme global: replican los tokens que usan en su propio CSS **con un
  comentario de sincronización** apuntando a la fuente
  (`/* espejo de theme.css — sincronizar al cambiar */`).
- **T4 — El chunk de arranque no carga el theme.** BootGate/splash corren
  antes del CSS principal: las firmas de motion del arranque replican
  localmente los tokens de duración/easing que usan (mismo comentario de
  sincronización). No asumir `var(--dur-*)` disponible en el primer paint.
- **T5 — `border-radius: 50%` recorta squircles.** El contenedor del isotipo
  no es un círculo: un wrapper circular recorta las esquinas del squircle
  (radio 24% del lado). El contenedor hereda el radio del SVG o usa
  `border-radius: 24%`.

---

## Patrón 1 — Command bar de módulo (3 zonas)

Ejemplar: `mon-commandbar` en
`frontend/src/features/monitoreo/shell/monitoreoShell.css`.

**Anatomía**: grid de 3 zonas — contexto | rail de secciones | acciones —
sobre material translúcido, borde teñido con el acento del módulo, radio 18,
altura mínima 46, controles interiores de 32.

```html
<header class="mod-commandbar has-section-rail">
  <div class="mod-command-side">   <!-- zona 1: tokens de contexto -->
    <span class="mod-command-token is-mode">…</span>
  </div>
  <div class="mod-section-rail-wrap"> <!-- zona 2: pillbar (Patrón 2) -->
    <nav class="phase-pillbar">…</nav>
  </div>
  <div class="mod-command-side is-actions"> <!-- zona 3: acciones -->
    <button class="mod-command-cta">…</button>
  </div>
</header>
```

```css
.mod-commandbar {
  --bar-radius: 18px;
  --bar-control-h: 32px;
  width: min(100%, calc(100vw - 24px));
  min-height: 46px;
  display: grid;
  grid-template-columns:
    minmax(188px, max-content) minmax(560px, 1fr) minmax(278px, max-content);
  align-items: center;
  gap: 6px;
  padding: 4px;
  border: 1px solid
    color-mix(in srgb, var(--module-border) 34%, var(--material-border));
  border-radius: var(--bar-radius);
  background:
    linear-gradient(180deg, rgba(255,255,255,.96), rgba(248,250,253,.84)),
    var(--material-bg);
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,.92),
    inset 0 -1px 0 rgba(15,23,42,.025),
    0 10px 28px rgba(15,23,42,.055);
  backdrop-filter: blur(18px) saturate(1.08);
  -webkit-backdrop-filter: blur(18px) saturate(1.08);
}
```

- **Zona 1 (contexto)**: tokens de 2 líneas — etiqueta micro (9.5px/850,
  mayúsculas, +0.05em) sobre valor 12px/820 con ellipsis. Es la versión
  command-bar del KPI discreto.
- **Zona 3 (acciones)**: el CTA primario del módulo usa el gradiente del
  acento (`linear-gradient(180deg, color-mix(accent 96%, #fff), color-mix(accent 86%, #000 14%))`,
  texto blanco); las acciones secundarias son fantasma sobre el material. Un
  botón con progreso pinta `::before` con `width: var(--sync-progress, 0%)` y
  un sheen `::after` animado SOLO bajo `.is-syncing` (apagado en
  reduced-motion).

**Estados**: hover de acciones = borde al 56% del acento + lift
`translateY(-1px)` (fast/salida); disabled `opacity:.56` sin transform; los
badges de estado (ok/parcial/fallido) usan triadas semánticas, no el acento.

**Accesibilidad**: es un `<header>` con `<nav>` interior; los tokens de
contexto son texto real (no `aria-label` sobre vacío); focus visible en todo
control (anillo `--brand-primary-focus`).

**Responsive**: ≤1180px reduce a min-height 40, controles 29 y comprime los
`minmax` de las zonas; nunca elimina la zona de contexto — la trunca con
ellipsis. En alturas ≤760px reduce paddings verticales.

**Trampas**: T1 y T2 aplican de lleno aquí (es el scope donde se reasigna el
primario y donde más selectores de scope conviven con componentes).

---

## Patrón 2 — Pillbar de secciones centrado

Ejemplar: `pulso-phase-pillbar` en `frontend/src/app/theme.css`
(~líneas 2511–2736).

Es **el selector de secciones primario de TODO módulo** (nivel 2 de la
navegación). Centrado con `margin-inline: auto`, material, radio cápsula.

```css
.phase-pillbar {
  --pill-h: 34px;          /* 32 en módulos densos */
  --pill-pad-x: 13px;
  --pill-gap: 2px;
  display: inline-flex;
  align-items: center;
  width: fit-content;
  margin-inline: auto;
  max-width: 100%;
  overflow-x: auto;        /* scrollbar oculta */
  padding: 3px;
  border: 1px solid var(--material-border);
  border-radius: 9999px;
  background:
    linear-gradient(180deg, rgba(255,255,255,.82), rgba(246,248,252,.76)),
    var(--material-bg);
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,.88),
    inset 0 -1px 0 rgba(15,23,42,.035),
    0 8px 18px rgba(15,23,42,.055);
  backdrop-filter: blur(16px) saturate(1.12);
}

.phase-pill {
  position: relative;
  display: inline-flex;
  align-items: center;
  height: 100%;
  padding: 0 clamp(8px, .72vw, var(--pill-pad-x));
  border-radius: 9999px;
  background: transparent;
  color: var(--text);
  font-size: 12.5px;
  font-weight: 720;
  overflow: hidden;
  transition:
    background var(--dur-fast) ease,
    color var(--dur-fast) var(--ease-out),
    box-shadow var(--dur-fast) var(--ease-out),
    transform var(--dur-press) var(--ease-out);
}

/* Hover: fill que crece desde el centro */
.phase-pill-circle {
  position: absolute; inset: 0;
  border-radius: 9999px;
  background: var(--brand-primary-soft);
  opacity: 0;
  transform: scaleX(.94);
  transform-origin: center;
  transition:
    opacity var(--dur-fast) ease,
    transform var(--dur-base) var(--ease-out);
  pointer-events: none;
}
.phase-pill:hover:not(.is-active):not(.is-disabled) .phase-pill-circle {
  opacity: 1; transform: scaleX(1);
}

/* Activo: gradiente del primario + texto blanco */
.phase-pill.is-active {
  background: linear-gradient(180deg,
    color-mix(in srgb, var(--brand-primary) 90%, #fff 10%),
    var(--brand-primary));
  color: #fff;
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,.22),
    inset 0 -8px 14px rgba(0,0,0,.08),
    0 5px 12px color-mix(in srgb, var(--brand-primary) 19%, transparent);
}
.phase-pill:active:not(.is-disabled) { transform: scale(.985); }
```

- **Nota de material**: el ejemplar congelado usa `blur(16) saturate(1.12)`;
  la escalera canónica de materiales es 10/14/18 con saturate 1.08 — para
  superficies nuevas usa la escalera; el 16/1.12 queda como valor congelado de
  este ejemplar (registrado en la dirección v1.2).
- **Número de fase**: círculo 19×19, 10.5px/820, `tabular-nums`; en activo
  pasa a blanco translúcido (`rgba(255,255,255,.18)` + borde `.28`).
- **Estados adicionales**: `is-done` (número con tinte primary-soft),
  `is-blocked` (tinte warn navegable con prerequisito en tooltip),
  `is-disabled` (opacity .65, sin pointer).
- **Entrada**: cada pill entra con `x −6→0` (base/salida).
- **Accesibilidad**: `<nav><ul>` con `aria-current="page"` en la activa;
  reduced-motion anula el scaleX del hover-circle.
- **Responsive**: dentro de un command bar los pills bajan a `--pill-h: 32` y
  paddings clamp; ≤1180px las etiquetas se truncan con clamp de max-width y
  la lista pasa a tracks `minmax(0,1fr)`.
- **Trampa**: al incrustar el pillbar dentro del command bar (Patrón 1), las
  reglas del scope deben pisar las del pillbar global con la MISMA
  especificidad compuesta (`.mod-section-rail .phase-pill…`), no con
  `!important` en cascada nueva (el ejemplar de Monitoreo tuvo que recurrir a
  `!important` puntuales; evitarlo en apps nuevas dándole al variant su propia
  clase).

---

## Patrón 3 — Sidebar de pestañas icon-compressed (burbuja flotante)

**Decisión vigente (dec-sidebar-icon-tooltip, 2026-07-16 — supersede al push
por grid):** el rail de 3er nivel está SIEMPRE comprimido (solo íconos,
~56px). Nunca se expande ni empuja el canvas. El reveal es una burbuja
flotante en hover/focus que aparece SIEMPRE — incluida la pestaña activa — y
la identificación persistente la da el título compacto de la pestaña activa
al inicio del workbench.

### Estructura

```html
<aside class="app-rail" aria-label="Pestañas de la sección">
  <nav role="tablist">
    <button role="tab" aria-selected="true"
            aria-label="Ponderación. Representar a la población"
            data-rail-tooltip="Ponderación\nRepresentar a la población">
      <Icon size={16} /><span class="app-rail-dot is-ready" />
    </button>
    …
  </nav>
</aside>
<section class="workbench">
  <header class="workbench-title"><!-- ícono en tile + título 15/600 + subtítulo 12 soft --></header>
  …
</section>
```

### CSS de la burbuja (receta de referencia)

```css
.app-rail [data-rail-tooltip] { position: relative; contain: layout style; }
.app-rail [data-rail-tooltip]::before {
  content: "";
  position: absolute;
  left: calc(100% + 8px);          /* separada del rail, elegante */
  top: 50%;
  z-index: 420;                     /* sobre el canvas, bajo overlays 1400 */
  display: none;
  width: max-content; min-width: 122px; max-width: 220px;
  padding: 7px 9px;
  border: 1px solid color-mix(in srgb, var(--brand-accent-border) 52%, var(--surface-border));
  border-radius: 10px;
  background:
    linear-gradient(180deg, rgba(255,255,255,.98), rgba(247,250,253,.96)),
    var(--surface);
  color: var(--ink);
  font-size: 11px; font-weight: 760; line-height: 1.22;
  text-align: left; white-space: pre-line;   /* título\nsubtítulo */
  transform: translateY(-50%);
  box-shadow: 0 10px 24px rgba(15,23,42,.10);
  pointer-events: none;
}
.app-rail [data-rail-tooltip]:hover::before,
.app-rail [data-rail-tooltip]:focus-visible::before {
  content: attr(data-rail-tooltip);
  display: block;
}
```

### Reglas duras

- **La activa también muestra su burbuja.** Jamás una regla
  `.is-active[data-rail-tooltip]::before { display:none }` — ese fue un bug
  real de producción (la pestaña activa quedaba muda al hover).
- **Sin `title` nativo**: dispararía el tooltip feo del navegador encima del
  estilizado. La accesibilidad viaja en `aria-label` (título + detalle) y la
  burbuja sale también con `:focus-visible`.
- **Título al inicio del workbench**: la pestaña activa se identifica
  persistentemente con un header compacto (ícono en tile con acento soft +
  título 15/600 + subtítulo 12 soft) como primera pieza del canvas — minimal,
  nunca una franja hero.
- **Activa en el rail**: tile con gradiente del primario del scope (como los
  pills); dot de estado si la sección maneja readiness.
- **Apilado angosto (<921px)**: el rail vive expandido EN FLUJO fijo (filas
  con label visible), sin reaccionar al hover — eso no es hover-expansión.
- **El push por grid está deprecado** para 3er nivel. Si heredas una
  implementación con `:has(> aside:hover)` expandiendo tracks, conviértela:
  pinea el rail al ancho colapsado, oculta el copy inline en desktop y añade
  la burbuja. (Las trampas del push — track fijo interpolable, wrapper-celda
  vs `order:N` — siguen documentadas en Trampas transversales por si un rail
  de OBJETOS de master-detail, no de pestañas, justifica push; requiere
  decisión explícita.)

Implementación de referencia: sidebars de Procesamiento
(`frontend/src/app/theme.css`, bloque `data-rail-tooltip` de
`.pulso-main--processing`) y capa de calc-muestra
(`frontend/src/features/calcMuestra/calcMuestra.css`).


## Patrón 4 — Switch maestro

Ejemplar: `.pulso-switch` en `frontend/src/app/theme.css` (~16658–16716) con
tokens de track en el `:root` (~214–220).

Geometría única en toda la app: 44×24, knob 18, recorrido `left 2→22`.

```css
:root {
  /* Track cóncavo: par de grises fríos derivados de la escalera de
     superficies de la app (EJEMPLO Prosecnur: #eef2f7→#dfe6ef). */
  --switch-track: linear-gradient(180deg, #eef2f7, #dfe6ef);
  --switch-track-shadow:
    inset 0 1px 2px rgba(15,23,42,.12),
    inset 0 -1px 0 rgba(255,255,255,.72);
  --switch-border: color-mix(in srgb, var(--border-strong) 84%, #fff 16%);
  --switch-knob-shadow: 0 1px 2px rgba(15,23,42,.22);
}

.app-switch {
  position: relative;
  width: 44px; min-width: 44px;
  height: 24px; min-height: 24px;
  border-radius: var(--radius-chip);
  border: 1px solid var(--switch-border);
  background: var(--switch-track);
  box-shadow: var(--switch-track-shadow);
  cursor: pointer;
  flex-shrink: 0;
  padding: 0;
  transition:
    transform var(--dur-press) var(--ease-out),
    background var(--dur-fast) ease,
    border-color var(--dur-fast) ease,
    box-shadow var(--dur-fast) var(--ease-out);
}
.app-switch[aria-checked="true"] {
  border-color: color-mix(in srgb, var(--brand-primary) 84%, #fff 16%);
  background: linear-gradient(180deg,
    color-mix(in srgb, var(--brand-primary) 88%, #fff 12%),
    var(--brand-primary));
  box-shadow:
    inset 0 1px 1px rgba(255,255,255,.2),
    0 1px 2px color-mix(in srgb, var(--brand-primary) 12%, transparent);
}
.app-switch:hover:not(:disabled) {
  box-shadow: var(--switch-track-shadow), 0 0 0 4px var(--brand-primary-ring);
}
.app-switch:active:not(:disabled) { transform: scale(.97); }
.app-switch:disabled { opacity: .7; }

.app-switch-thumb {
  position: absolute; top: 2px; left: 2px;
  width: 18px; height: 18px;
  border-radius: 50%;
  background: #fff;
  box-shadow: var(--switch-knob-shadow);
  transition: left var(--dur-fast) var(--ease-out);
}
.app-switch[aria-checked="true"] .app-switch-thumb { left: 22px; }
```

**DOM**: `<button role="switch" aria-checked>` con el thumb como hijo; la
etiqueta y el hint viven fuera del botón, asociados por `aria-labelledby`.
Foco = anillo de 4px (`--brand-primary-focus`) además del hover-ring.

**Estados**: rest / on / hover (ring) / press (scale .97) / disabled
(opacity .7) / focus-visible. El encendido NO se tokeniza globalmente:
**deriva del primario del scope**, así el mismo switch se tiñe con el acento
del módulo donde vive.

**Trampa**: **los toggles semánticos afirmativos NO heredan un acento que
signifique peligro.** Si el módulo reasignó el primario a un rojo/carmesí, un
switch cuyo encendido significa "sí, activado, correcto" leería como alarma:
en esos scopes el switch fija su encendido a un token afirmativo estable (el
primario de app o success), por clase explícita, no por herencia.

---

## Patrón 5 — KPI band discreta

Ejemplar: banda canónica de Monitoreo de aulas,
`frontend/src/features/monitoreo/profiles/aulas/aulasMonitoreo.css` (1–90).

Única fuente de verdad de los indicadores de la vista: una banda, no tiles
dispersas. La identidad del módulo vive en el contenedor y el hairline; el
número es siempre tinta neutra.

```css
.mod-kpi-band {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(148px, 1fr));
  gap: 8px;
  padding: 8px;
  border: 1px solid color-mix(in srgb, var(--module-accent) 18%, var(--border));
  border-radius: 16px;
  background:
    linear-gradient(135deg,
      color-mix(in srgb, var(--module-accent) 6%, transparent), transparent 60%),
    linear-gradient(180deg, rgba(255,255,255,.96),
      color-mix(in srgb, var(--surface-2) 90%, transparent));
  box-shadow: var(--shadow-low);
}

.mod-kpi {
  position: relative;
  display: grid; gap: 4px;
  padding: 9px 12px 10px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: rgba(255,255,255,.92);
}
/* Hairline de acento al pie — identidad sin recargar */
.mod-kpi::after {
  content: "";
  position: absolute; inset: auto 12px 0;
  height: 2px; border-radius: 999px;
  background: color-mix(in srgb, var(--module-accent) 32%, transparent);
  opacity: .55;
}
.mod-kpi span {          /* etiqueta */
  color: var(--text-soft);
  font-size: 9.5px; font-weight: 900;
  letter-spacing: .05em; text-transform: uppercase;
}
.mod-kpi strong {        /* valor — NUNCA display gigante */
  color: var(--text);
  font-size: 21px; font-weight: 900; line-height: 1;
  font-variant-numeric: tabular-nums;
}
/* Semántico solo con brecha real */
.mod-kpi--warn {
  border-color: var(--sem-warn-border);
  background: color-mix(in srgb, var(--sem-warn-bg) 42%, #fff);
}
.mod-kpi--warn::after {
  background: color-mix(in srgb, var(--sem-warn-fg) 46%, transparent);
  opacity: .7;
}
.mod-kpi--warn strong {
  color: color-mix(in srgb, var(--sem-warn-fg) 82%, var(--text));
}
```

- **Versión command-bar**: el mismo par etiqueta/valor a 9.5px/850 + 12px/820
  dentro de un token del Patrón 1.
- **Excepción hero**: solo el homepage admite valor ≤28px (decisión gobernada
  del identity); los workbench son estrictos a 21/900.
- **Accesibilidad**: cada tile es un `<div>` con etiqueta y valor como texto
  real; si la tile es clickeable, entonces `<button>` con el mismo layout.
- **Responsive**: `auto-fit/minmax(148px,1fr)` reacomoda solo; no hay variante
  móvil especial.
- **Trampa**: el color semántico se aplica a la TILE (`--warn` modifica borde,
  fondo, hairline y número juntos); teñir solo el número parece un glitch, y
  teñir la banda entera convierte una brecha puntual en alarma general.

---

## Patrón 6 — Procedencia y herencia de valores

Ejemplar: `pulso-gv2-field-card` en
`frontend/src/features/graficos/v2/styles/editor-v2.css` (~2805–2883).

Para editores donde un campo puede tener valor heredado (del modo/preset) o
override del usuario: una **barra izquierda de 4px** codifica el origen.

```css
.field-card {
  position: relative;
  isolation: isolate;
  min-height: 108px;
  padding: 14px 16px;
  border: 1.5px solid
    color-mix(in srgb, var(--brand-primary-border) 72%, var(--border));
  border-radius: var(--radius-card);
  background:
    linear-gradient(180deg, rgba(255,255,255,.98), rgba(255,255,255,.94)),
    var(--surface);
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,.86),
    0 4px 12px color-mix(in srgb, var(--brand-primary) 5%, transparent);
  transition:
    border-color var(--dur-fast) ease,
    box-shadow var(--dur-fast) var(--ease-out),
    background var(--dur-fast) ease;
}
/* Barra de procedencia */
.field-card::before {
  content: "";
  position: absolute; inset: 12px auto 12px 0;
  width: 4px; border-radius: 999px;
  background: color-mix(in srgb, var(--border) 80%, transparent);
}
/* Heredado del modo (violeta) vs override del usuario (verde) */
.field-card[data-arg-state="from-mode"]::before { background: var(--inherit-accent); }
.field-card[data-arg-state="custom"]::before    { background: var(--sem-success-fg); }
.field-card[data-arg-state="from-mode"] {
  border-color: color-mix(in srgb, var(--inherit-accent) 42%, var(--brand-primary-border));
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--inherit-accent) 4%, white),
      rgba(255,255,255,.94)),
    var(--surface);
}
.field-card[data-arg-state="custom"] {
  border-color: color-mix(in srgb, var(--sem-success-fg) 42%, var(--sem-success-border));
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--sem-success-bg) 42%, white),
      rgba(255,255,255,.95)),
    var(--surface);
}
/* El contenedor editable muestra anillo cuando cualquier hijo tiene foco */
.field-card:focus-within {
  border-color: color-mix(in srgb, var(--brand-primary) 62%, var(--brand-primary-border));
  box-shadow:
    0 0 0 2px var(--brand-primary-focus),
    inset 0 1px 0 rgba(255,255,255,.86),
    0 4px 12px color-mix(in srgb, var(--brand-primary) 7%, transparent);
}
```

- **Codificación**: `--inherit-accent` (violeta en el ejemplar) = heredado;
  success = override del usuario; gris = sin valor propio
  (`data-has-own-value="false"` atenúa la superficie). El estado vive en
  `data-*`, no en clases arbitrarias.
- **Acento-por-rol**: cuando la card cambia de significado según un rol
  (`data-role="target|driver|compare"`), se remapea UN token local
  (`--layout-accent`) por atributo y todas las reglas leen ese token —
  la misma técnica de reasignación del Patrón 1 a escala de componente.
- **Swatches de color**: 24×24, borde interior de vidrio
  (`inset 0 0 0 1px rgba(255,255,255,.55)`), hover `scale(1.08)` en
  fast/salida.
- **Accesibilidad**: la barra de procedencia es redundante con un texto/badge
  («Heredado del modo» / «Personalizado») — el color nunca es el único canal.
- **Trampa**: `isolation: isolate` en la card evita que los pseudo-elementos
  de procedencia participen del z-index de overlays vecinos.

---

## Patrón 7 — Iconografía en dos capas

Ejemplar: `frontend/src/lib/icons.ts` + shim
`frontend/src/vendor/lucide-react.ts`.

- **Capa 1 — alias semánticos**: un solo pack (lucide) importado SIEMPRE vía
  un shim propio (un punto de sustitución/tree-shaking), y un archivo de alias
  nombre-por-concepto:

```ts
// src/lib/icons.ts — un punto de cambio para todo el lenguaje de interfaz
export {
  Workflow as IconProcessing,
  Activity as IconMonitor,
  Calculator as IconSample,
  QrCode as IconCollector,
  // …un alias por concepto de dominio/navegación
} from "@/vendor/lucide-react";
```

  Las features importan `IconProcessing`, nunca `Workflow`: cambiar el glifo
  de un concepto es una línea.
- **Capa 2 — glifos SVG a mano**: SOLO para representaciones de dominio que el
  pack no puede dar (tipos de gráfico, gauges, diagramas). Viven como
  componentes propios, dibujados con el mismo trazo 1.5 y esquinas redondeadas.
- **Reglas**: trazo 1.5; tamaños 16/18/20; sin rellenos salvo estados activos;
  los iconos heredan `currentColor` (texto o acento del módulo) y nunca
  introducen colores nuevos. `svg { stroke: currentColor }` en contenedores
  que recolorean (ver Patrón 1, iconos del CTA activo en blanco).
- **Trampa**: nunca packs mezclados en la capa 1 — un segundo pack "solo para
  este caso" rompe el peso óptico del trazo en toda la vista.

---

## Patrón 8 — Firmas de motion de feature

Ejemplares: triada de PageFrame (`frontend/src/app/theme.css`, keyframes
`pulso-route-*`), firma orbit/edge-draw del dashboard, `BootBrandMark` en
`BootGate.tsx`.

### 8a. Triada de PageFrame (transición base de TODA ruta)

Cuerpo 190ms / header 150ms / toolbar 160ms, easing de salida, con rise:

```css
@keyframes route-enter { from { opacity: 0; transform: translate3d(0, 8px, 0); }
                         to   { opacity: 1; transform: translate3d(0, 0, 0); } }
.page-frame-body    { animation: route-enter 190ms var(--ease-out) both; }
.page-frame-header  { animation: route-enter 150ms var(--ease-out) both; }
.page-frame-toolbar { animation: route-enter 160ms var(--ease-out) both; }
/* Direccionales: forward x+12px, back x−12px con la misma receta.
   El rise de rutas es y+8 (canónico); los fades de contenido interno
   admiten 6–8px. */
```

### 8b. Orbit-in + edge-draw (firma para diagramas y árboles)

Nodos entran con «orbit-in» 620ms (easing productivo, scale+translate desde su
órbita) y las aristas se dibujan con `stroke-dashoffset` 680ms. **Es una
excepción gobernada** al presupuesto de 420ms: solo para ensamblajes de
diagramas/árboles, registrada en `governance.exceptions` del identity con
dueño y expiración. No reutilizarla para listas, cards ni tablas.

```css
.diagram-node { animation: orbit-in 620ms var(--ease-productive) both; }
.diagram-edge {
  stroke-dasharray: var(--edge-len);
  stroke-dashoffset: var(--edge-len);
  animation: edge-draw 680ms var(--ease-out) forwards;
}
@keyframes edge-draw { to { stroke-dashoffset: 0; } }
```

### 8c. Firma de arranque del isotipo (stagger)

Los elementos internos del isotipo (las barras, en el ejemplo Prosecnur)
entran con **stagger de 60ms por elemento**, duración slow (420ms) y easing
productivo — vía `animation-delay: calc(var(--i) * 60ms)` con `--i` por
elemento.

### Reduced-motion (obligatorio en las tres firmas)

```css
@media (prefers-reduced-motion: reduce) {
  .page-frame-body, .page-frame-header, .page-frame-toolbar,
  .diagram-node, .diagram-edge, .brand-bar { animation: none; }
}
```

**Trampas**:

- **T4 en pleno**: la firma de arranque corre en el chunk de boot, ANTES del
  theme: sus duraciones/easings se replican localmente con comentario de
  sincronización; no referenciar `var(--dur-slow)` ahí.
- **T5**: el contenedor animado del isotipo no usa `border-radius: 50%` — el
  squircle (radio 24%) se recorta.
- Animaciones infinitas (shimmers, latidos) pueden impedir que herramientas de
  captura declaren la página "quieta": gatearlas por estado (`.is-syncing`) y
  apagarlas en reduced-motion.
- Los keyframes direccionales (forward/back) se eligen por la relación entre
  rutas, no por la ruta en sí: la decisión vive en el router state, el CSS
  solo ofrece las tres variantes.

---

## Checklist de cierre por patrón

Antes de declarar implementado un patrón: estados completos (rest, hover,
focus visible, active, disabled, loading, empty, success, warning, error donde
aplique) + vía reduced-motion + verificación en la matriz de viewports del
identity (desktop 1710/1440/1366/1280/1024 en el ecosistema de referencia) +
contraste AA del texto chico sobre las superficies soft del acento del scope
(trampa T1).
