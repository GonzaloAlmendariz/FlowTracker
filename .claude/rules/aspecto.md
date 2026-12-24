---
paths:
  - "src/styles/**"
  - "src/styles.css"
  - "src/components/**/*.tsx"
  - "src/routes/**/*.tsx"
---

# Aspecto

El criterio está en `docs/guia-diseno.md`. Aquí, lo que ese documento no dice y ya causó
errores:

- `src/styles.css` es una lista de hojas en orden y ese orden decide quién gana. Un tema que ya
  tiene hoja sigue en la suya. Una hoja nueva va al final, nunca antes de lo que corrige.
- El vidrio es el aspecto publicado (`POR_DEFECTO` en `src/lib/material.ts`) y sus reglas van
  bajo `:root[data-material]`. «actual» y «motor» solo se eligen en el laboratorio
  (`#lab/vidrio`).
- `src/generated/` sale de `identity.json` con `npm run identity:compile`. No se edita a mano.
- Las duraciones y curvas de animación son tokens de `src/generated/tokens.css`.
- Los datos guardan claves (`colorRole`, `iconKey`), nunca un color escrito.
- El color dice la categoría y el dibujo, la subcategoría. La categoría sale de `categoryColor` y
  va con `MarcaCategoria`, sin dibujo; la subcategoría toma el color de su categoría con
  `subcategoryColor` y lleva su `Glifo`. Toda lista o gráfico por categoría lleva su marca.
- En PC se desplaza `.page-frame-body`; en el teléfono, la página entera.
- Un gráfico que se recorre con el dedo usa `src/components/useScrub.ts` y lleva encima el renglón
  que dice qué punto se está leyendo.

## Qué revisión mira cada cosa

`npm run build && npm run qa:pantallas` corre las cinco primeras juntas, en unos cuatro minutos, y
es lo que corre en cada PR. Con `RUTAS=plan/metas,categorias` mira solo lo que cambió, en segundos.
Para una sola, con la app servida en `http://127.0.0.1:4173`:

| Regla | Comando |
| --- | --- |
| Mismo alto en cada fila, de 820 a 2560 px | `npm run qa:filas -- http://127.0.0.1:4173` |
| Un solo margen por tarjeta y sin espacios vacíos | `npm run qa:margenes -- http://127.0.0.1:4173` |
| Centrado de iconos, pastillas y botones | `npm run qa:centrado -- http://127.0.0.1:4173` |
| Sin franjas de color a un lado | `npm run qa:sin-franjas -- http://127.0.0.1:4173` |
| Contraste en claro y en oscuro | `npm run qa:contrast -- http://127.0.0.1:4173` |
| Nada cambió donde no debía | `npm run qa:censo -- --base` antes y `npm run qa:censo` después |

Los otros `qa:*` de pantalla (`house`, `kit`, `a11y`, `phone`, `behavior`, `empty`, `hogar`,
`safari`) se quedaron atrás de la app: fallan en `main` y no prueban nada hasta que se pongan al
día.
