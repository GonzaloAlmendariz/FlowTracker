import type { ReactNode } from "react";

export function focusFirstInvalid(form: HTMLFormElement | null): void {
  window.requestAnimationFrame(() => form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
}

export function FieldError({ id, children }: { id: string; children?: ReactNode }) {
  return children ? <small id={id} className="field-message error">{children}</small> : null;
}
