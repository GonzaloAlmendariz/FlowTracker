import { lazy, Suspense } from "react";
import { useEsperaAlConfirmar } from "../lib/salida";
import { useMaterial } from "../lib/material";

// Con el material «motor», la confirmación es un aviso de vidrio (ConfirmVidrio).
const ConfirmVidrio = lazy(() => import("./ConfirmVidrio"));

interface InlineDeleteConfirmationProps {
  ariaLabel: string;
  title: string;
  detail: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
  autoFocusSafe?: boolean;
}

export function InlineDeleteConfirmation(props: InlineDeleteConfirmationProps) {
  const material = useMaterial();
  if (material === "motor") {
    const { autoFocusSafe: _, ...rest } = props;
    return <Suspense fallback={<InlineDeleteConfirmationPlain {...props} />}><ConfirmVidrio {...rest} /></Suspense>;
  }
  return <InlineDeleteConfirmationPlain {...props} />;
}

function InlineDeleteConfirmationPlain({
  ariaLabel,
  title,
  detail,
  confirmLabel,
  onCancel,
  onConfirm,
  autoFocusSafe = true
}: InlineDeleteConfirmationProps) {
  const espera = useEsperaAlConfirmar();
  return (
    <div className="inline-delete-confirm" role="group" aria-label={ariaLabel}>
      <p><strong>{title}</strong><span>{detail}</span></p>
      <button className="button-secondary" type="button" autoFocus={autoFocusSafe} onClick={onCancel}>Conservar</button>
      <button className="button-danger confirm" type="button" onClick={() => { if (espera.lista()) onConfirm(); }}>{confirmLabel}</button>
    </div>
  );
}
