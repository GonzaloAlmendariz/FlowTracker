import type { CSSProperties, ComponentPropsWithoutRef, ComponentType, ReactNode } from "react";
import { lazy, Suspense } from "react";
import { useMaterial } from "../lib/material";

const ToggleVidrio = lazy(() => import("./ToggleVidrio"));
import { IconBack, IconContinue, IconInflow, IconOutflow } from "../visual-kit/icons";
import { AnimatedNumber } from "./Motion";
import { MonthSelector } from "./MonthSelector";
import { NO_FIGURE } from "../data/money";
import { Vacio, type DibujoVacio } from "./Vacio";

export interface PageIntroProps {
  eyebrow: string;
  title: string;
  subtitle: string;
  monthScoped: boolean;
  monthKey: string;
  onMonth: (key: string) => void;
  cycleStartDay?: number;
  /** Una pantalla dentro de otra (una sección de Ajustes en el teléfono). */
  back?: { label: string; onBack: () => void };
}

/** Canonical route heading shared by every product surface and its Kit specimen. */
export function PageIntro({ title, subtitle, monthScoped, monthKey, onMonth, cycleStartDay, back }: PageIntroProps) {
  return (
    <header className={`page-intro page-frame-header${back ? " con-volver" : ""}`}>
      {back && <button type="button" className="volver" onClick={back.onBack} aria-label={`Volver a ${back.label}`}><IconBack aria-hidden="true" /></button>}
      {/* No eyebrow: it repeated the active rail item verbatim on every route. The
          rail already states where you are; the header states what you are looking at. */}
      <div><h1>{title}</h1></div>
      {monthScoped ? <MonthSelector monthKey={monthKey} onChange={onMonth} cycleStartDay={cycleStartDay} /> : subtitle && <p>{subtitle}</p>}
    </header>
  );
}

/** Route-level loading state; copy and busy semantics stay identical across consumers. */
export function LoadingView({ label = "Cargando el flujo del mes" }: { label?: string }) {
  return (
    <div className="loading-layout" role="status" aria-busy="true" aria-label={label}>
      <div className="skeleton skeleton-hero" />
      <div className="skeleton-grid"><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div>
      <span className="sr-only">{label}</span>
    </div>
  );
}

export interface MoneyMetricProps {
  label: string;
  value: number;
  direction?: "up" | "down";
  detail: string;
  formatValue: (value: number) => string;
  /* §V3.16 prohíbe la cifra sobre la NADA, y tiene su excepción escrita:
     cuando el hecho EXISTE y su valor es cero, el cero es cierto y se
     imprime. Esta casilla aplicaba la regla sin la excepción, así que con
     gastos registrados y ninguno fijo enseñaba «FIJO · — · 0% del gasto»:
     el valor decía que el hecho no existe y su propio detalle le ponía un
     porcentaje. Gastos › Movimientos ya dice «S/ 0.00 fijo» en ese mismo
     caso, así que además eran dos voces. */
  zeroIsReal?: boolean;
  /* En el teléfono la cifra se achica hasta caber (`--cifra-largo`). Cada
     casilla medía la SUYA, así que en una misma franja «S/ 616.90» salía
     más grande que «S/ 7,700.00»: cuatro cifras hermanas en tres tamaños.
     La franja pasa el largo de su cifra más larga y todas usan ése. */
  fitChars?: number;
}

/** Compact financial metric used for the month-at-a-glance strip.
 *
 *  A zero here is a claim about a month that has not happened: with nothing
 *  recorded the figure reads "—" and the detail says what is missing (§V3.16). */
export function MoneyMetric({ label, value, direction, detail, formatValue, zeroIsReal = false, fitChars }: MoneyMetricProps) {
  return (
    <article className={`metric ${direction ?? ""}`}>
      <div><span>{label}</span>{direction === "up" ? <IconInflow aria-hidden="true" /> : direction === "down" ? <IconOutflow aria-hidden="true" /> : <span className="metric-rule" />}</div>
      <strong style={{ ["--cifra-largo" as string]: fitChars ?? (value === 0 && !zeroIsReal ? NO_FIGURE.length : (formatValue ? formatValue(value) : String(value)).length) } as CSSProperties}>{value === 0 && !zeroIsReal ? NO_FIGURE : <AnimatedNumber value={value} format={formatValue} />}</strong>
      <small>{detail}</small>
    </article>
  );
}

/** Canonical heading for financial panels and settings sections. */
export function SectionHeading({ eyebrow, title, action, onAction }: { eyebrow?: string; title: string; action?: string; onAction?: () => void }) {
  return (
    <header className="section-heading">
      <div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h2>{title}</h2></div>
      {action && <button onClick={onAction}>{action} <IconContinue size={15} aria-hidden="true" /></button>}
    </header>
  );
}

/** Canonical bordered surface for financial ledgers and analytical instruments. */
export function DomainPanel({ className = "", ...props }: ComponentPropsWithoutRef<"section">) {
  return <section className={`domain-panel ${className}`.trim()} {...props} />;
}

/** Header rail owned by DomainPanel; its trailing slot accepts actions or temporal controls. */
/* Un código de moneda al final del rótulo («DEUDA · 12 MESES · PEN») va en su
   propio span: el material de vidrio escribe los rótulos en tipo de oración, y
   el código tiene que seguir en mayúsculas. */
export function eyebrowWithCode(text: string): ReactNode {
  const match = /^(.*· )([A-Z]{3})$/.exec(text);
  return match ? <>{match[1]}<span className="eyebrow-code">{match[2]}</span></> : text;
}

export function PanelHeading({ eyebrow, title, children, className = "" }: { eyebrow?: string; title: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <header className={`panel-head ${className}`.trim()}>
      <div>{eyebrow && <span className="eyebrow">{eyebrowWithCode(eyebrow)}</span>}<h2>{title}</h2></div>
      {children}
    </header>
  );
}

/** The empty state of a bounded region.
 *
 *  Censadas el 2026-09-19: 17 superficies vacías en la app, y NINGUNA ofrecía una
 *  salida. Todas decían «Crea la primera», «Agrega una tarjeta», «Registra un
 *  gasto» — le dicen a alguien qué hacer y le esconden con qué, aunque el botón
 *  exista en la cabecera del mismo panel. Quien abre la app por primera vez tiene
 *  que ponerse a buscar, que es exactamente lo contrario de la vara.
 *
 *  `action` es opcional a propósito: un vacío que NO se puede llenar —«una casa no
 *  tiene tarjetas propias», «sin cuotas pendientes»— explica y no ofrece nada,
 *  porque un botón ahí sería una promesa falsa. */
export function PanelEmpty({ title, detail, actionLabel, onAction, actionId, dibujo }: {
  title: ReactNode;
  detail?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  /** Con la lista vacía el botón de la cabecera no se pinta: este lleva su id. */
  actionId?: string;
  dibujo?: DibujoVacio;
}) {
  return <Vacio className="panel-empty" dibujo={dibujo} title={title} detail={detail} actionLabel={actionLabel} onAction={onAction} actionId={actionId} />;
}

type SemanticIcon = ComponentType<{ className?: string; size?: number; "aria-hidden"?: boolean }>;

/** Settings row whose icon, copy and trailing control preserve one governed alignment. */
export function SettingRow({ icon: Icon, title, detail, children }: { icon: SemanticIcon; title: string; detail: string; children: ReactNode }) {
  return <div className="setting-row"><span className="setting-icon"><Icon aria-hidden={true} /></span><div className="setting-copy"><strong>{title}</strong><span>{detail}</span></div>{children}</div>;
}

/** Accessible binary control used by preferences and the Living Kit. */
/** La vibración corta del iPhone al cambiar un interruptor. Safari sólo la da
 *  cuando el dedo toca de verdad un interruptor suyo (un clic programado ya no
 *  sirve), así que uno invisible cubre el control y recibe el toque. Su clic sube
 *  al botón, que es quien cambia el valor. En un navegador sin ese soporte no se
 *  dibuja nada. */
export function ToqueIPhone() {
  if (typeof HTMLInputElement === "undefined" || !("switch" in HTMLInputElement.prototype)) return null;
  return <input className="toque-iphone" type="checkbox" {...{ switch: "" }} tabIndex={-1} aria-hidden="true" />;
}

export function Toggle({ checked, onChange, label, disabled = false }: { checked: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean }) {
  const material = useMaterial();
  const plain = <button className={`toggle ${checked ? "on" : ""}`} type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}><span /><ToqueIPhone /></button>;
  /* Con «motor», el interruptor de vidrio de la librería (ToggleVidrio). */
  if (material !== "motor") return plain;
  return <Suspense fallback={plain}><ToggleVidrio checked={checked} onChange={onChange} label={label} disabled={disabled} /></Suspense>;
}

/** Una opción de sí o no con su nombre a la vista: la fila entera se aprieta y
 *  el interruptor dice cómo quedó. La app no usa casillas (Gonzalo, 2026-12-22). */
export function SwitchRow({ checked, onChange, label, detail, value, className = "" }: {
  checked: boolean; onChange: (value: boolean) => void; label: ReactNode; detail?: ReactNode; value?: ReactNode; className?: string;
}) {
  return (
    <button type="button" role="switch" aria-checked={checked} className={`switch-row ${className}`.trim()} onClick={() => onChange(!checked)}>
      <span className="switch-row-text">{label}{detail && <small>{detail}</small>}</span>
      {value != null && <b>{value}</b>}
      <span className={`toggle ${checked ? "on" : ""}`.trim()} aria-hidden="true"><span /></span>
      <ToqueIPhone />
    </button>
  );
}
