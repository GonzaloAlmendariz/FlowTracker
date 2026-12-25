// La confirmación de borrar con el material «motor» (plan 2027, fase 2, paso 3
// del informe «Liquid glass a fondo», aprobado por Gonzalo el 2026-12-12): en
// vez de la franja dentro de la fila, un aviso de vidrio sube en el centro y la
// página se oscurece detrás. Es el `GlassDialog alert` de bilalgursen/liquid-glass:
// tocar fuera no lo cierra, Escape conserva y el foco empieza en «Conservar»,
// la respuesta que no destruye nada.
//
// Misma API que InlineDeleteConfirmation; con «actual» o «vidrio» sigue la franja.

import { useRef } from "react";
import { createPortal } from "react-dom";
import { GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogDescription, GlassDialogFooter, GlassDialogTitle } from "../vendor/liquid-glass/glass-dialog";
import { useAtras } from "../lib/atras";
import "../vendor/liquid-glass/kit.css";
import { useEsperaAlConfirmar } from "../lib/salida";
import "./glassTuning";

export interface ConfirmVidrioProps {
  ariaLabel: string;
  title: string;
  detail: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function ConfirmVidrio({ ariaLabel, title, detail, confirmLabel, onCancel, onConfirm }: ConfirmVidrioProps) {
  // Cerrar el aviso avisa `onOpenChange(false)` también tras confirmar: sólo
  // cuenta como «Conservar» si no se confirmó.
  const confirmed = useRef(false);
  // Un segundo toque inmediato no confirma, y tampoco cierra el aviso.
  const espera = useEsperaAlConfirmar();
  const apurado = useRef(false);
  useAtras(true, onCancel);
  // Va al <body>: el motor toma el tono del vidrio del primer fondo visible
  // detrás del aviso, y el panel translúcido de la fila lo daría por blanco.
  return createPortal(
    <GlassDialog alert open onOpenChange={(open) => { if (open || confirmed.current) return; if (apurado.current) { apurado.current = false; return; } onCancel(); }}>
      <GlassDialogContent aria-label={ariaLabel} className="confirm-vidrio">
        <GlassDialogTitle>{title}</GlassDialogTitle>
        <GlassDialogDescription>{detail}</GlassDialogDescription>
        <GlassDialogFooter>
          <GlassDialogClose>Conservar</GlassDialogClose>
          <GlassDialogClose variant="destructive" className="confirm-vidrio-danger" aria-disabled={espera.esperando || undefined} onClick={(event) => { if (!espera.lista()) { event.preventDefault(); apurado.current = true; setTimeout(() => { apurado.current = false; }); return; } confirmed.current = true; onConfirm(); }}>{confirmLabel}</GlassDialogClose>
        </GlassDialogFooter>
      </GlassDialogContent>
    </GlassDialog>,
    document.body
  );
}
