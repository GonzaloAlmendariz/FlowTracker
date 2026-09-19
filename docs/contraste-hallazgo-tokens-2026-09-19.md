# Contraste de texto: lo reparado, y lo que le toca a `create-app-identity`

Medido el 2026-09-19 con `npm run qa:contrast` (`scripts/contrast-qa.mjs`) sobre la
demo completa, 28 rutas, **2.000 nodos de texto medidos**. Norma: WCAG 2.1 AA —
4.5 : 1, o 3 : 1 para texto grande.

## Por qué hizo falta un medidor nuevo

Un fallo real —«adelantó S/ 63.00» a **2.41 : 1**— convivió con los cinco gates en
verde. Ninguno calcula el contraste del texto pintado, así que una cifra ilegible
pasaba sin que nada chistara.

Los dos errores que hacen inútil a un medidor casero, y que costaron dos recuentos
falsos (155 y 67) antes de verificar un caso a mano:

1. **`getComputedStyle().color` no siempre es `rgb(...)`.** Un color que pasó por
   `color-mix()` vuelve como `color(srgb 0.80 0.63 0.58)`, con canales de 0 a 1.
   Leerlos como 0-255 hunde la luminancia y multiplica por diez los fallos.
2. **Un fondo semitransparente no es el color de fondo.** El chip de categoría
   tiene el suyo al 16 %: tomarlo como opaco da 1.01 donde su texto real se lee a
   6.56. Hay que componer cada capa translúcida sobre la de abajo.

El medidor también salta lo que lleva `aria-hidden`: un punto decorativo no es
texto para nadie, y WCAG 1.4.3 exime el texto puramente decorativo. Y **cuenta los
nodos que se salta** —458 sobre degradados o sin capa opaca— para que el silencio
no se lea como aprobación.

## Reparado desde `build-branded-react-app`

Dos casos, y los dos eran la misma idea equivocada: **un tono de datos usado como
color de texto**. Están calibrados para rellenos, no para tipografía de 11 px.

| Sitio | Antes | Ahora | Por qué se pudo reparar sin tocar tokens |
| --- | --- | --- | --- |
| `.household-net.is-owed` | 2.41 | 13.69 | La fila ya distingue por PALABRA («adelantó» / «por aportar»): el color nunca fue el único canal. |
| `.budget-level-index` | 1.67 (tema claro) | pasa | El acento sigue en el BORDE del recuadro; sólo la cifra cambia de tinta. |

## Abierto, y es de `create-app-identity` con su puerta humana

**Ningún token se tocó aquí.** Dos hallazgos, medidos:

### 1 · `--color-data-income-strong` no es más fuerte que su base

En las demás familias, `-strong` es la versión oscurecida para legibilidad:

| Familia | base | `-strong` |
| --- | --- | --- |
| housing | `#D5C96A` | `#7C753D` |
| food | `#CA9D55` | `#8F6F3C` |
| inicio | `#839BA4` | `#65777E` |
| **income** | `#657A45` | **`#657A45`** — el mismo |

Con ese hueco, las siete cifras de ingreso de Cuentas › Movimientos y Análisis ›
Panorama quedan en **4.24 : 1** sobre 4.5 en tema claro. No se cambió el uso a
`-strong` porque hoy no movería la aguja y no se puede demostrar la mejora: el
arreglo es el VALOR del token.

### 2 · La paleta de acento no alcanza el 4.5 sobre el panel oscuro

Calculado desde los tokens contra `rgb(30, 33, 39)`:

| Token | ratio |
| --- | --- |
| `--color-accent-olive` | 2.41 |
| `--color-status-success` | 2.63 |
| `--color-status-warning` | 3.03 |
| `--color-data-outflow` | 3.14 |
| `--color-data-income` | 3.40 |
| `--color-accent-primary` | 5.52 ✓ |
| `--color-ink-muted` | 6.56 ✓ |

No es un fallo por sí solo —un acento puede vivir en rellenos y bordes— pero
significa que **ninguno de esos cinco puede portar texto pequeño** sobre panel
oscuro, y hoy la hoja de estilos los usa como `color:` en 80 declaraciones. Las
que hoy pasan lo hacen por el fondo concreto que les toca, no por diseño.

## Estado del gate

`npm run qa:contrast` devuelve **failed** con los siete de ingreso listados. Se
deja diciendo la verdad en vez de silenciarlo: un gate que aprueba lo que no está
resuelto vale menos que ninguno. No se añadió a ningún pipeline bloqueante.
