interface InlineDeleteConfirmationProps {
  ariaLabel: string;
  title: string;
  detail: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
  autoFocusSafe?: boolean;
}

export function InlineDeleteConfirmation({
  ariaLabel,
  title,
  detail,
  confirmLabel,
  onCancel,
  onConfirm,
  autoFocusSafe = true
}: InlineDeleteConfirmationProps) {
  return (
    <div className="inline-delete-confirm" role="group" aria-label={ariaLabel}>
      <p><strong>{title}</strong><span>{detail}</span></p>
      <button className="button-secondary" type="button" autoFocus={autoFocusSafe} onClick={onCancel}>Conservar</button>
      <button className="button-danger confirm" type="button" onClick={onConfirm}>{confirmLabel}</button>
    </div>
  );
}
