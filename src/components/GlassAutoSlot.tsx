// Carga diferida de GlassAuto: con «actual» o «vidrio» el motor ni se descarga.
import { lazy, Suspense } from "react";
import { useMaterial } from "../lib/material";

const GlassAuto = lazy(() => import("./GlassAuto").then((m) => ({ default: m.GlassAuto })));

export function GlassAutoSlot() {
  const material = useMaterial();
  if (material !== "motor") return null;
  return <Suspense fallback={null}><GlassAuto /></Suspense>;
}
