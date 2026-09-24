import type { ComponentType, ReactNode } from "react";
import { IconClose, IconConfirmed, IconRecurring } from "../visual-kit/icons";

type SemanticIcon = ComponentType<{ className?: string; size?: number; "aria-hidden"?: boolean }>;

export interface StatusBannerProps {
  tone: "info" | "error";
  children: ReactNode;
  icon?: SemanticIcon;
  role?: "status" | "alert";
  action?: { label: string; onAction: () => void };
}

/** Inline route feedback with one semantic tone, icon and optional recovery action. */
export function StatusBanner({ tone, children, icon, role, action }: StatusBannerProps) {
  const Icon = icon ?? (tone === "error" ? IconClose : IconConfirmed);
  return (
    <div className={`status-banner ${tone}`} role={role ?? (tone === "error" ? "alert" : "status")}>
      <Icon size={17} aria-hidden={true} />
      <span>{children}</span>
      {action && <button type="button" onClick={action.onAction}>{action.label}</button>}
    </div>
  );
}

export interface ToastNoticeProps {
  message: string;
  onDismiss: () => void;
  action?: { label: string; onAction: () => void };
  tone?: "success" | "error" | "info";
  className?: string;
}

/** Global, dismissible feedback with one semantic tone and optional recovery. */
export function ToastNotice({ message, onDismiss, action, tone = "success", className = "" }: ToastNoticeProps) {
  /* «info» es un aviso, no un logro: el ✓ verde de «listo» decía que algo
     había salido bien cuando lo que dice es «Luz vence mañana». */
  const Icon = tone === "error" ? IconClose : tone === "info" ? IconRecurring : IconConfirmed;
  return (
    <div className={`toast ${tone} ${className}`.trim()} role={tone === "error" ? "alert" : "status"}>
      <span className="toast-mark"><Icon size={15} aria-hidden={true} /></span>
      <span>{message}</span>
      {action && <button type="button" className="toast-action" onClick={action.onAction}>{action.label}</button>}
      <button type="button" onClick={onDismiss} aria-label="Cerrar notificación"><IconClose size={15} aria-hidden={true} /></button>
    </div>
  );
}

/** Stable chart-area fallback used by every deferred analytical instrument. */
export function ChartLoading({ label }: { label: string }) {
  return <div className="chart-loading" role="status" aria-live="polite">{label}</div>;
}
