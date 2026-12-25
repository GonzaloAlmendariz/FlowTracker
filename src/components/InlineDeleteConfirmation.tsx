import { lazy, Suspense, useState } from "react";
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
  /** Si no se pudo, devuelve el motivo y se dice aquí mismo. */
  onConfirm: () => string | void;
  autoFocusSafe?: boolean;
}

export function InlineDeleteConfirmation(props: InlineDeleteConfirmationProps) {
  const material = useMaterial();
  const [motivo, setMotivo] = useState<string>();
  const { autoFocusSafe: _, ...rest } = props;
  const onConfirm = () => setMotivo(props.onConfirm() || undefined);
  const plain = <InlineDeleteConfirmationPlain {...props} onConfirm={onConfirm} />;
  return (
    <>
      {material === "motor" ? <Suspense fallback={plain}><ConfirmVidrio {...rest} onConfirm={onConfirm} /></Suspense> : plain}
      {motivo && <p className="form-error" role="alert">{motivo}</p>}
    </>
  );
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
      <button className="button-danger confirm" type="button" aria-disabled={espera.esperando || undefined} onClick={() => { if (espera.lista()) onConfirm(); }}>{confirmLabel}</button>
    </div>
  );
}
