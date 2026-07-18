# Plantilla del manual interactivo de identidad (brand book)

Implementación de referencia PROBADA (Prosecnur v1.2, julio 2026): un manual
de 10 capítulos con demos vivos — logo con firma animada, paleta con contraste
WCAG calculado en vivo, componentes con todos sus estados, curvas de easing
graficadas, mockups de pantallas con replay — publicable como Artifact y
versionable en el repo destino. El método completo vive en
`../../references/brand-book-pipeline.md`; esto es el artefacto ejecutable.

## Piezas

- `master.html` — esqueleto del manual: tokens `--bk-*` en `:root`, héroe con
  isotipo animado por stagger, nav sticky de capítulos, capítulos de dirección
  (marca/color/tipografía/espaciado+materiales/adopción) y slots
  `<!-- SLOT:COMPONENTES|MOTION|DATOS|VOZ|PANTALLAS -->` + `<!-- SLOT:LOGOS -->`.
- `build.py` — ensamblador determinista: master + fragments → `brand-book.html`
  (contenido para Artifact, sin doctype) + `preview-book.html` (envuelto con
  charset para QA local) e inyección de la suite de logos desde `logo/`.
- `fragments/*.html` — los 5 capítulos producidos por escritores paralelos,
  como EJEMPLOS del nivel de calidad y del contrato de fragmento (un
  `<section>` con un `<style>` y a lo sumo un `<script>` IIFE; prefijo de
  clase por capítulo: `c-`, `m-`, `d-`, `v-`, `p-`; solo tokens `--bk-*`;
  cero recursos externos por la CSP de Artifacts; `prefers-reduced-motion`).
- `fragments/base.css` — los tokens `--bk-*` de ejemplo (espejo de la marca).

## Qué se cambia por app (variables de marca)

1. Los valores de `--bk-*` en `master.html` y `fragments/base.css` (hue
   primario, señal, espectro modular, semánticos) — derivados según
   `../../references/macos-taste-baseline.md`. Las CONSTANTES de taste
   (radios, alturas, motion, materiales, escala tipográfica) NO se tocan.
2. La geometría del isotipo en el héroe/capítulo Marca (el método de
   construcción en retícula 64 se conserva; el dibujo es de cada marca) y la
   carpeta `logo/` que `build.py` inyecta.
3. El contenido de los capítulos: los fragments de ejemplo son de Prosecnur
   (investigación por encuestas) — para una app nueva se producen fragments
   frescos con el MISMO contrato, usando estos como calibre de exhaustividad
   (estados completos, specs por bloque, datos verosímiles que cuadran).
4. Copy del héroe, nombres de la paleta, vocabulario del capítulo Voz.

## Qué NO se cambia (contrato)

Estructura de 10 capítulos, contratos de fragmento y prefijos, el ensamblador,
la variante estática para QA (animation:none), el doble destino
(Artifact etiquetado por versión + copia canónica en el repo destino) y el
capítulo Adopción como contrato de integración con estado real.
