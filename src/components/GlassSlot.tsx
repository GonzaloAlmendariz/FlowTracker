// Vidrio del motor (bilalgursen/liquid-glass, MIT, en src/vendor/liquid-glass)
// para un control flotante. Sólo existe con el material «motor» del
// laboratorio: con «actual» o «vidrio» no se dibuja nada y el motor ni se
// descarga, porque el import es diferido.
//
// Uso: el control pone `{...glassHost(material)}` y `<GlassSlot />` como su
// PRIMER hijo. El motor pinta el vidrio en el color de fondo CSS del control
// (modo `tinted`) y, si no hay WebGL2, el control se queda con su CSS.

import { lazy, Suspense } from "react";
import { useMaterial, type Material } from "../lib/material";

const GlassLayer = lazy(() => import("../vendor/liquid-glass/glass-layer"));

/* La óptica atenuada que Gonzalo aprobó en Prosecnur: la mitad de la v8
   (bisel 0.3, curvatura 0.35, aro/fresnel/interior 0.4, espejo 0.1, sombra
   0.4). Por defecto la librería se veía exagerada sobre una interfaz sobria. */
export const GLASS_OPTICS = {
  bevel: 0.15,
  bendDepth: 0.175,
  rim: 0.2,
  fresnel: 0.2,
  inner: 0.2,
  mirror: 0.05,
  shadow: 0.2
} as const;

export const glassHost = (material: Material) => (material === "motor" ? { "data-glass-host": "" } : {});

export function GlassSlot({ swell = true }: { swell?: boolean }) {
  const material = useMaterial();
  if (material !== "motor") return null;
  return (
    <Suspense fallback={null}>
      <GlassLayer material="tinted" optics={GLASS_OPTICS} swell={swell} />
    </Suspense>
  );
}
