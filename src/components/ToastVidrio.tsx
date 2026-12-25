// Los avisos con el material «motor» (paso 3 del informe «Liquid glass a
// fondo»): `GlassToaster` de bilalgursen/liquid-glass, tal cual. El aviso
// sube desde abajo en vidrio esmerilado, la página se inclina hacia donde va
// a aparecer y suelta una onda; varios se apilan, y uno se descarta
// deslizándolo. El «Deshacer» va como su acción.
//
// La app sigue diciendo QUÉ avisar igual que antes (un estado `toast` que
// aparece y se va); este componente lo traduce a la cola de la librería.

import { useEffect, useRef } from "react";
import { createToaster, GlassToaster } from "../vendor/liquid-glass/glass-toast";
import "../vendor/liquid-glass/kit.css";
import "./glassTuning";

export interface ToastVidrioProps {
  message?: string;
  tone?: "success" | "error" | "info";
  action?: { label: string; onAction: () => void };
  onDismiss: () => void;
}

const toaster = createToaster();

export default function ToastVidrio({ message, tone = "success", action, onDismiss }: ToastVidrioProps) {
  const shown = useRef<string | null>(null);
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  useEffect(() => {
    if (!message) {
      if (shown.current) toaster.dismiss(shown.current);
      shown.current = null;
      return;
    }
    /* La app ya cierra el aviso a su hora (5.2 s); la librería no lo apura. */
    const id = toaster[tone](message, {
      duration: Infinity,
      action: action ? { label: action.label, onAction: () => action.onAction() } : undefined,
      onDismiss: (details) => { if (details.reason !== "imperative") dismissRef.current(); }
    });
    shown.current = id;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message, tone]);
  useEffect(() => () => { toaster.dismiss(); }, []);
  return <GlassToaster toaster={toaster} side="bottom" align="center" title="Avisos" labels={{ less: "Ver menos", clear: "Quitar" }} aria-label="Avisos" />;
}
