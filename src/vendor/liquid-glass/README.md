# liquid-glass (vendorizado)

Motor de vidrio de [bilalgursen/liquid-glass](https://github.com/bilalgursen/liquid-glass),
licencia MIT (ver `LICENSE`), copiado tal cual del commit `4fe6b2c` (2026-12-11):
`engine.ts`, `dom-snapshot.ts` y `glass-layer.tsx`. Sólo dependen de React.

Sólo lo usa el material «motor» del laboratorio de vidrio (`#lab/vidrio`,
`src/components/GlassSlot.tsx`), con import diferido: con «actual» o «vidrio»
no se descarga. No editar estos archivos: los ajustes van como `optics` desde
`GlassSlot`.
