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

const GlassLayer = lazy(() => import("./glassTuning").then(() => import("../vendor/liquid-glass/glass-layer")));

/* La óptica atenuada que Gonzalo aprobó en Prosecnur: la mitad de la v8
   (bisel 0.3, curvatura 0.35, aro/fresnel/interior 0.4, espejo 0.1, sombra
   0.4). Por defecto la librería se veía exagerada sobre una interfaz sobria. */
export const GLASS_OPTICS = {
  bevel: 0.15,
  bendDepth: 0.175,
  rim: 0.35,
  fresnel: 0.15,
  /* En botones chicos la sombra interior y el reflejo de arriba (que atenúa
     menos el azul) ensuciaban el vidrio con un velo gris lila (Gonzalo,
     2026-12-11: «los botones no terminan de verse bien»). Fuera: el vidrio
     queda limpio, con el aro de luz y una sombra corta. */
  inner: 0.04,
  reflection: 0,
  caustic: 0,
  mirror: 0,
  shadow: 0.22,
  shadowOffset: 0.6
} as const;

/* El vidrio grafito (la acción principal, el «+»): el aro de luz blanco sobre
   un disco oscuro se leía como un borde gris gastado (Gonzalo, 2026-12-11).
   Aquí el aro y el fresnel bajan a casi nada; en tema oscuro la acción es
   clara y el aro no se ve de todos modos. */
export const GLASS_OPTICS_ACCION = { ...GLASS_OPTICS, rim: 0.08, fresnel: 0.05, bevel: 0.04, bendDepth: 0.05 } as const;

export const glassHost = (material: Material) => (material === "motor" ? { "data-glass-host": "" } : {});

export function GlassSlot({ swell = true, accion = false }: { swell?: boolean; accion?: boolean }) {
  const material = useMaterial();
  if (material !== "motor") return null;
  return (
    <Suspense fallback={null}>
      <GlassLayer material="tinted" optics={accion ? GLASS_OPTICS_ACCION : GLASS_OPTICS} swell={swell} />
    </Suspense>
  );
}
