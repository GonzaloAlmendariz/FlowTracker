# liquid-glass (vendorizado)

Motor de vidrio de [bilalgursen/liquid-glass](https://github.com/bilalgursen/liquid-glass),
licencia MIT (ver `LICENSE`), copiado tal cual del commit `4fe6b2c` (2026-12-11):
`engine.ts`, `dom-snapshot.ts` y `glass-layer.tsx`. Sólo dependen de React.

Sólo lo usa el material «motor» del laboratorio de vidrio (`#lab/vidrio`,
`src/components/GlassSlot.tsx`), con import diferido: con «actual» o «vidrio»
no se descarga. No editar estos archivos: los ajustes van como `optics` desde
`GlassSlot`.

**Único cambio local** (2026-12-11): `engine.ts` exporta `RESOLUTION.maxDpr`
en lugar del tope fijo de 2 en la densidad de píxeles. En un iPhone (densidad
3) el vidrio se dibujaba a 2 y se estiraba: el borde del «+» salía borroso.
`src/components/glassTuning.ts` lo sube a 3.
