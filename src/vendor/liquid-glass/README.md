# liquid-glass (vendorizado)

Motor de vidrio de [bilalgursen/liquid-glass](https://github.com/bilalgursen/liquid-glass),
licencia MIT (ver `LICENSE`), copiado tal cual del commit `4fe6b2c` (2026-12-11). Desde el 2026-12-12 está
la carpeta ENTERA de `src/components/liquid-glass/` (Gonzalo aprobó los pasos
1, 2 y 3 del informe «Liquid glass a fondo»): `glass-lens.tsx` (el lente que
viaja entre pestañas), `glass-popup.tsx`, los controles y los componentes que
piden UI SDK (`@ui-sdk/core` y `@ui-sdk/react` 0.1.0-beta.13, versión exacta) y
Tailwind 4. Sus clases de Tailwind salen de `kit.css`: sin preflight, en capas
y leyendo sólo esta carpeta, así que el CSS de la app siempre gana.

Sólo lo usa el material «motor» del laboratorio de vidrio (`#lab/vidrio`,
`src/components/GlassSlot.tsx`), con import diferido: con «actual» o «vidrio»
no se descarga. No editar estos archivos: los ajustes van como `optics` desde
`GlassSlot`.

**Primer cambio local** (2026-12-11): `engine.ts` exporta `RESOLUTION.maxDpr`
en lugar del tope fijo de 2 en la densidad de píxeles. En un iPhone (densidad
3) el vidrio se dibujaba a 2 y se estiraba: el borde del «+» salía borroso.
`src/components/glassTuning.ts` lo sube a 3.

**Segundo cambio local** (2026-12-12): `glass-lens.tsx` acepta como opción,
además de `role="tab"` y `role="radio"`, un elemento con `data-glass-option`.
La barra del teléfono es navegación (enlaces con `aria-current`), no pestañas,
y con el rol de pestaña dejaba de ser la región «navegación» para los lectores.
