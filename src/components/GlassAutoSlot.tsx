// Carga diferida: con «actual» el motor ni se descarga. Con «vidrio» se
// descarga solo el lente de la barra del teléfono (la burbuja que viaja).
import { lazy, Suspense } from "react";
import { useMaterial } from "../lib/material";
import { RailGlide } from "./RailGlide";
import { SegmentGlide } from "./SegmentGlide";

const GlassAuto = lazy(() => import("./GlassAuto").then((m) => ({ default: m.GlassAuto })));
const GlassLensAuto = lazy(() => import("./GlassLensAuto").then((m) => ({ default: m.GlassLensAuto })));

export function GlassAutoSlot() {
  const material = useMaterial();
  if (material === "actual") return null;
  return (
    <>
      <RailGlide />
      <SegmentGlide />
      {material === "motor" && <Suspense fallback={null}><GlassAuto /><GlassLensAuto /></Suspense>}
      {material === "vidrio" && <Suspense fallback={null}><GlassLensAuto filas=".bottom-nav.touch-nav" /></Suspense>}
    </>
  );
}
