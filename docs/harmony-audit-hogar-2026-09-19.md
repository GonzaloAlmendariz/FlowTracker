# Auditoría de armonía visual — perfil compartido (Modo B) · 2026-09-19

Contrato bajo prueba: `docs/harmony-contract-v3.md` (v3 + §V3.12/13/14).
Motivo: su queja del 2026-09-19 — «aún noto muchísimos cuadros desalineados, falta de
elementos visuales e interactividad y dinamismo, o ausencia necesaria en los pop ups,
especialmente de los elementos nuevos como Hogar».

Alcance congelado: rutas `#hogar/resumen`, `#hogar/reparto`, `#hogar/aportes`,
`#credito/resumen`, `#metas`, `#analisis/indicadores`, perfil `casa-nueva` sembrado,
viewport 1063×987, build servido en `127.0.0.1:4174`. Sólo lectura: nada se reparó
durante la auditoría.

## VEREDICTO: **FAIL**

No por gusto, sino contra §V3.8 Alineación (3)+ del propio contrato: «los bordes de
columna son el riel primario». La ruta insignia del hogar presenta **tres rieles
derechos distintos** (1031, 928, 721 px) donde el contrato admite uno por región.

---

## Línea base recuperada

| Medida | Valor |
| --- | --- |
| Escala | `[0,4,8,12,16,20,24,32,40,48,64]`, módulo 72 px |
| Adherencia de proporción (P2) | **99,6 %** |
| Tokenización (P9) | **99,6 %** — 1945 referencias `var()` |
| Literales mágicos | 8 ocurrencias / 7 distintos, sobre 147 archivos |
| Celdas de rejilla vacías | 1 (medida en 11 rutas) |

El sistema de tokens está sano. **El fallo no es de escala, es de composición.**

---

## Hallazgo 1 — CRÍTICO · la pareja 7+5 no cabe en la rejilla de 8

**Clase:** deriva de alineación (principio 3). **Raíz, no síntoma.**

`#hogar/resumen` declara una composición de dos regiones, `span-7` + `span-5`. A
1063 px la rejilla colapsa a **8 columnas**, y la regla responsive vigente sólo
convierte a ancho completo los spans **individualmente** mayores que 8. Una pareja que
**suma** 12 no está contemplada: cada una conserva su span, no caben en la misma fila,
y aterrizan en rieles que nadie más usa.

Medido con contenido real inyectado en ambas celdas:

| Región | left | right | top |
| --- | --- | --- | --- |
| `span-12` | 228 | **1031** | 106 |
| `span-7` | 228 | **928** | 354 |
| `span-5` | 228 | **721** | 559 |

Tres rieles derechos, tres filas, ninguna composición de dos columnas. Esto ocurre
**aunque ambos paneles tengan contenido**: no es un caso de estado vacío.

**Reparación (→ `build-branded-react-app`):** la regla de 12→8 debe contemplar parejas
cuya suma exceda las columnas disponibles. La composición de dos columnas del contrato
en 8 columnas es 5+3 o 4+4, no 7+5.

## Hallazgo 2 — MAYOR · una sección que no se renderiza sigue ocupando su celda

**Clase:** deriva de capacidad/cardinalidad. **Raíz.**

`HouseholdDues` devuelve `null` sin vencimientos —correcto y conforme a §V3.12, que
para el fixture `0` exige «no se renderiza, sin estado vacío ni marcador»— pero su
envoltorio `<div className="span-7">` **sí se renderiza**. Resultado: una celda vacía
de 7 columnas con altura 0 que reserva una fila.

El contrato expresa la intención para la banda pero **no tiene una regla general** que
diga que un hijo de rejilla no debe renderizarse cuando su contenido está ausente. Ese
vacío del contrato es en sí un hallazgo.

**Reparación (→ `build-branded-react-app`):** el envoltorio se renderiza sólo si su
contenido existe. **Re-dirección (→ Modo A):** añadir la regla al contrato para que
Mode B pueda exigirla en todas las rutas, no sólo en la banda.

## Hallazgo 3 — MENOR · dos valores mágicos, y los introduje yo

`src/styles.css:4609-4610`, del bloque de blancos táctiles de hoy (`f069efc`):
`min-height: 34px` y `padding-block: 6px`. Fuera de la escala; los pasos más cercanos
son 32 (`--space-7`) y 4 (`--space-1`). Los detectó el censo determinista.

**Reparación (→ `build-branded-react-app`):** usar los tokens.

## Hallazgo 4 — MENOR · rutas del hogar sin composición

`#hogar/reparto`, `#hogar/aportes`, `#credito/resumen` y `#metas` renderizan **1–2
paneles de ancho completo** cada una. Se declara una rejilla de 12 columnas y ninguna
de esas rutas usa más de un span: sin región dominante, sin secundaria, sin jerarquía
1-2-3 (§V3.8 Jerarquía (8)+).

Esto es, medido, su «falta de elementos visuales»: no es que falten adornos, es que
**no hay composición** — son listas apiladas a ancho completo.

**Reparación:** exige decidir el esqueleto por ruta (§V3.7) para el perfil compartido,
y eso es Modo A, no una corrección puntual.

## No es hallazgo, comprobado

- **Pop-ups:** el diálogo de movimiento mide 720×900 en un viewport de 987 y no se
  recorta. Los 105 valores fuera de escala que aparecen al medir son `1px` (filetes) y
  `7px` del `<option>` nativo — hoja de estilos del navegador, no CSS de autor.
- **Controles nativos:** los cuatro `<select>` del diálogo están a 1 px y posicionados
  fuera de vista; el control visible es propio. No incumple su estándar.
- **Rieles izquierdos:** 228 px en las seis rutas, sin excepción.

---

## Re-dirección a Modo A

1. Regla general de cardinalidad 0 para cualquier hijo de rejilla, no sólo la banda.
2. Esqueletos de composición (§V3.7) propios del perfil compartido — que es también lo
   que él pidió por otro lado: «los paneles de Hogar son sustancialmente diferentes
   pero relacionados a los de los perfiles personales».
3. Regla responsive para parejas de spans cuya suma exceda las columnas disponibles.

Ninguna reparación se aplicó en esta auditoría.
