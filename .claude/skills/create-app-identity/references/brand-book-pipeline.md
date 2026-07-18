# Pipeline del brand book — manual interactivo de identidad

Cómo producir el manual interactivo de una identidad aprobada: **un solo HTML
autocontenido** con demos vivos, publicado como Artifact y versionado en el
repo destino. Este pipeline instancia el método de fragmentos del playbook de
producción (`orchestrate-app-identity/references/production-playbook.md`,
§A.3–A.6); aquí se fija lo propio del libro: contenido canónico, arquitectura
de ensamblaje y contratos de fragmento. Lo específico de un producto aparece
marcado como *ejemplo* (el caso ejemplar: `branding/manual-identidad.html` de
Prosecnur).

## Principio rector: el manual ES la primera aplicación de la identidad

El libro se diseña **con sus propios tokens**: su chrome, su tipografía, su
motion y su voz obedecen la identidad que documenta. Si un capítulo no puede
construirse con la lista blanca de tokens de la marca, el sistema está
incompleto — y ese es un hallazgo contra el `identity.json`, no una licencia
para inventar valores en el libro. El manual es, a la vez, la referencia y la
primera prueba de estrés del sistema.

## Estructura canónica: 10 capítulos

| # | id | Capítulo | Contenido mínimo |
| --- | --- | --- | --- |
| 1 | `marca` | Marca | Isotipo con **geometría congelada** (retícula, medidas exactas, radios), suite de variantes con usos, clearspace, reglas duras (tintas, no deformar/recolorear), jerarquía de emisión |
| 2 | `color` | Color | Paleta con roles y HEX exactos, proporción de uso (p. ej. 60/30/10), semánticos, espectro modular si aplica, **contraste WCAG calculado en vivo** |
| 3 | `tipografia` | Tipografía | Stacks completos, escala px/interlínea/peso, pesos por plataforma, `tabular-nums` en métricas, especímenes reales |
| 4 | `espaciado` | Espaciado y materiales | Base de grilla, radios, alturas de control, niveles de elevación/sombra, materiales (translucidez, blur) y su degradación |
| 5 | `componentes` | Componentes | Recetas de los patrones maestros con **demos de estados** (rest/hover/focus/active/disabled/encendido) |
| 6 | `motion` | Motion | Tokens de duración y easing, **curvas graficadas**, demos reproducibles, reglas de rutas, vía `prefers-reduced-motion` |
| 7 | `datos` | Datos y entregables | Paleta secuencial, reglas de charts, coherencia cross-formato (pantalla/PDF/PPT cuentan la misma historia) |
| 8 | `voz` | Voz y tono | Identidad verbal: patrones de acción (verbo + objeto), contrato de errores, números y locale, vocabulario canónico |
| 9 | `pantallas` | Pantallas | Mockups de las superficies clave **con replay** de la entrada (motion real de la app) |
| 10 | `adopcion` | Adopción | Contrato de integración con estado real (ver sección final) |

Fusiones permitidas cuando el producto lo pide (espaciado+materiales,
datos+entregables); el orden y la cobertura son innegociables.

## Arquitectura de producción: master + fragments + build

```text
book/
  master.html          # chrome del libro + tokens + un slot por capítulo
  fragments/
    01-marca.html      # un fragmento por capítulo (writers paralelos)
    02-color.html
    ...
  build.py             # splicing determinista
  dist/
    manual.html        # artefacto final autocontenido
    manual-static.html # variante QA con animation:none
```

- **`master.html`**: el lead lo posee. Contiene el chrome del libro (nav,
  hero, índice, footer), define **todos** los tokens `--bk-*` y deja un
  marcador por capítulo: `<!-- SLOT:MARCA -->`, `<!-- SLOT:COLOR -->`, …
- **`fragments/`**: un archivo por capítulo, cada uno con un único writer
  (ownership disjunto). Los writers reciben el contrato de fragmento y la
  lista blanca de tokens; jamás editan el master ni otro fragmento.
- **`build.py`**: reemplaza cada slot por su fragmento y **verifica
  invariantes**: cero slots residuales, ids de sección únicos, un `<style>` y
  a lo sumo un `<script>` por capítulo, ningún token fuera de lista blanca.
  Nunca se ensambla concatenando a mano.
- **Variante estática para QA**: el mismo build con
  `animation: none !important` inyectado — es la que se barre con scroll
  automatizado (las animaciones infinitas cuelgan el tab; ver trampas en
  production-playbook §D).

## Contrato de fragmento

Cada fragmento cumple, y se valida automáticamente antes de entregar:

1. **Exactamente un `<section>`** con el id canónico del capítulo, **un
   `<style>`** y **a lo sumo un `<script>`** (IIFE, sin globals salvo los
   acordados en el master).
2. **Prefijo de clase propio por capítulo** (*ejemplo Prosecnur: `c-`
   componentes, `m-` motion, `d-` datos, `v-` voz, `p-` pantallas*); el
   prefijo del chrome del libro (`bb-` en el ejemplar) queda reservado al
   master. Ninguna regla CSS sin prefijo.
3. **Tokens solo de la lista blanca `--bk-*`**, espejo 1:1 de los tokens de
   la marca. Cualquier hex crudo, duración o easing fuera de la lista es un
   **error de validación**, no una decisión de diseño.
4. **Cero recursos externos**: el CSP de Artifacts bloquea todo host externo
   (CDNs, fuentes remotas, imágenes remotas, fetch). Todo inline: CSS y JS
   embebidos, SVG inline, assets como data: URIs.
5. **Toda animación con vía `prefers-reduced-motion`**.
6. **Validación del writer**: parser HTML + greps de hex crudos, duraciones
   fuera de escala y prefijos ajenos, con salida citada en la entrega.

## Demos vivos obligatorios

Un manual estático es un PDF caro. Estos demos son parte del contenido
mínimo, no adorno:

- **Estados de componentes** operables: cada patrón maestro renderizado en
  todos sus estados, con el estado activo accionable (hover/focus reales).
- **Curvas de easing graficadas**: cada `cubic-bezier` del contrato dibujado
  como curva, con demo reproducible del movimiento al lado.
- **Contraste WCAG calculado en vivo**: los pares de color del sistema con su
  ratio computado en el propio libro (no un número pegado a mano).
- **Mockups de pantallas con replay**: las superficies clave reconstruidas
  con los tokens del libro y un botón de replay que reproduce la entrada.
- **Datos verosímiles y aritméticamente coherentes** en todos los mockups:
  magnitudes plausibles del dominio y totales que cuadran.

## Ensamblaje, auditoría y publicación

1. El lead ensambla con `build.py` (nunca a mano) y genera ambas variantes.
2. **Auditoría adversarial independiente** del artefacto ensamblado, con
   veredicto formal: deriva de color contra el manifiesto, colisiones de
   clase entre capítulos, fidelidad geométrica **numérica** del logo, motion
   fuera de contrato, copy contra la voz, accesibilidad.
3. Los hallazgos **se reconcilian antes de publicar** (se corrigen o se
   registran como excepción con dueño).
4. **Doble destino**: (a) Artifact publicado, con **etiqueta de versión** en
   cada publish; (b) **copia canónica versionada en el repo destino**
   (*ejemplo: `branding/manual-identidad.html`*), commiteada junto a la
   dirección creativa. El repo es la fuente; el Artifact es la vitrina.
5. **Se republica cuando cambian NORMAS, no píxeles**: una regla nueva o
   modificada del sistema exige nueva versión del libro; un retoque cosmético
   de la app no.

## El capítulo Adopción como contrato de integración

El capítulo 10 no es prosa aspiracional: es una **tabla de superficies y
artefactos con estado real, actualizable** — qué ya adoptó la identidad (✓) y
qué está pendiente, con rutas concretas del repo y outliers conocidos con su
valor divergente (*ejemplo: «el PDF X usa navy `#06346f` — unificar a
`#002457`»*). Es el puente hacia el pipeline de build waves
(production-playbook §B): cada fila pendiente es candidata a unidad del plan
de aplicación, y el capítulo se actualiza (y el libro se reversiona si cambia
una norma) conforme el programa avanza.

## QA del libro

- Servir por HTTP con un server estático declarado (el `file://` está
  bloqueado en el navegador embebido).
- Barrer la **variante estática**; en la variante viva, esperar ~1.5s tras
  cada scroll antes de capturar.
- Cuando el libro completo es demasiado largo para un barrido fiable, generar
  **páginas aisladas cortas por capítulo** solo para QA.
- El resto de trampas del navegador embebido (capturas en blanco tras scroll
  por JS, computed styles stale, degradación del pane en sesiones largas)
  está catalogado en production-playbook §D con síntoma y workaround.
