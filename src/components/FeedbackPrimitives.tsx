import { lazy, Suspense } from "react";
import { useSalida } from "../lib/salida";
import { useMaterial } from "../lib/material";

const ToastVidrio = lazy(() => import("./ToastVidrio"));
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
export function ToastNotice(props: ToastNoticeProps) {
  /* Con «motor», el aviso de vidrio de la librería (ToastVidrio). El aviso
     de muestra del laboratorio (className) se queda como está. */
  const material = useMaterial();
  if (material === "motor" && !props.className) return <Suspense fallback={null}><ToastVidrio message={props.message} tone={props.tone} action={props.action} onDismiss={props.onDismiss} /></Suspense>;
  return <ToastNoticeLeaving {...props} />;
}

/* El aviso subía con `toast-in` y se iba de golpe: al vaciarse el mensaje
   desaparecía en el mismo cuadro. Ahora se queda un momento con el último
   mensaje, baja y se apaga, y recién entonces se desmonta (`useSalida`). */
function ToastNoticeLeaving(props: ToastNoticeProps) {
  const { shown, leaving } = useSalida(props.message ? props : null, 180);
  if (!shown) return null;
  return <ToastNoticePlain {...shown} leaving={leaving} />;
}

function ToastNoticePlain({ message, onDismiss, action, tone = "success", className = "", leaving = false }: ToastNoticeProps & { leaving?: boolean }) {
  /* «info» es un aviso, no un logro: el ✓ verde de «listo» decía que algo
     había salido bien cuando lo que dice es «Luz vence mañana». */
  const Icon = tone === "error" ? IconClose : tone === "info" ? IconRecurring : IconConfirmed;
  return (
    <div className={`toast ${tone} ${className}${leaving ? " is-leaving" : ""}`.trim()} role={leaving ? undefined : tone === "error" ? "alert" : "status"} aria-hidden={leaving || undefined} inert={leaving || undefined}>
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
