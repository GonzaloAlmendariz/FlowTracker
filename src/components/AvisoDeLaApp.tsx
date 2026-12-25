/* El aviso de la app, uno a la vez, sin tapar la hoja abierta (EST-07).
 *
 *   · Sin hoja abierta: abajo, como siempre.
 *   · Nacido de la hoja abierta, o un error: dentro de ella, encima del pie.
 *   · Anterior a la hoja: espera a que se cierre, con su tiempo detenido. Así
 *     «Deshacer» sigue ahí al salir de «Nuevo gasto» (EST-53). */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { avisoALaVista, turnoDeHojas, useHojaDeArriba } from "../lib/hojaAbierta";
import { ToastNotice } from "./FeedbackPrimitives";

export interface Aviso { message: string; tone?: "success" | "error" | "info"; action?: { label: string; run: () => void; /** La marca de lo que deshace (`undoToken`). */ token?: number | null }; ms?: number }

/** Lo que dura un aviso sin acción. */
const DURACION_MS = 5200;

export function AvisoDeLaApp({ aviso, onClose }: { aviso: Aviso | null; onClose: () => void }) {
  const hoja = useHojaDeArriba();
  /* Después de pintar, cuando las hojas de ese mismo cambio ya se anotaron. */
  const [nacido, setNacido] = useState<{ aviso: Aviso; turno: number } | null>(null);
  const falta = useRef(0);
  useEffect(() => {
    falta.current = aviso?.ms ?? DURACION_MS;
    setNacido(aviso && { aviso, turno: turnoDeHojas() });
  }, [aviso]);
  const visible = aviso !== null && nacido?.aviso === aviso && avisoALaVista(nacido.turno, hoja, aviso.tone === "error");

  const cerrar = useRef(onClose);
  cerrar.current = onClose;
  useEffect(() => {
    if (!visible || !aviso || (aviso.action && !aviso.ms)) return;
    const desde = performance.now();
    const reloj = window.setTimeout(() => cerrar.current(), falta.current);
    return () => { window.clearTimeout(reloj); falta.current = Math.max(0, falta.current - (performance.now() - desde)); };
  }, [visible, aviso]);

  const nota = (
    <ToastNotice message={visible ? aviso.message : ""} tone={aviso?.tone} onDismiss={onClose}
      action={aviso?.action ? { label: aviso.action.label, onAction: () => { aviso.action?.run(); } } : undefined} />
  );
  return visible && hoja?.sitio ? createPortal(nota, hoja.sitio) : nota;
}
