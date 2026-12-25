/* Primitivas de la navegación por tarea (identidad 4.0.0, contrato §V3.17).
 *
 * Cuatro reglas del brief de Gonzalo (2026-09-22) viven aquí y no en cada
 * pantalla, para que ninguna pantalla pueda saltárselas:
 *  - ninguna cifra sola: el Bloque EXIGE su línea de referencia, o el motivo
 *    por el que no la hay;
 *  - lo comparable va en lista: la fila de categoría, la de pago;
 *  - tocar da más: Bloque, filas y banda son UN botón cada uno;
 *  - el color nunca va solo: flecha para la dirección, palabra para el
 *    juicio, color como tercer canal.
 * La aritmética es de `src/data/readings.ts`; aquí sólo se compone. */

import { useFocoPerdido } from "./focoPerdido";
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { formatMoney, NO_FIGURE } from "../data/money";
import { dayMonthLabel } from "../data/format";
import { montosDelPago, type CategoryPace, type CategoryReadingRow, type DebtByCurrency, type UpcomingPayment } from "../data/readings";
import { IconClose, IconDeltaDown, IconDeltaFlat, IconDeltaUp, IconOpen, IconWarning } from "../visual-kit/icons";
import { AnimatePresence, EASE_OUT, motion, MOTION_DURATION, useMotionReduced } from "./Motion";
import { animate as animateValue, useDragControls, useMotionValue } from "motion/react";
import { Cifra } from "./Cifra";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { PieDeLaHoja } from "./HojaPie";
import { useAtras } from "../lib/atras";
import { useAnotarHoja } from "../lib/hojaAbierta";
import { crearBorrador } from "../lib/borrador";
import { useToquesDeLaHoja } from "../lib/salida";
import { store } from "../state/useStore";
import { Medidor } from "./Medidor";
import { EstadoTag, type Estado } from "./EstadoTag";
import { primeraLetra, recortar } from "../lib/letras";

// ---- Referencia ---------------------------------------------------------------

export type ReferenceTone = "good" | "bad" | "neutral";

/** Con qué se compara una cifra. `missing` es la raya de §V3.16 con su motivo. */
export type FigureReference =
  | { direction: "up" | "down" | "flat"; tone: ReferenceTone; text: string }
  | { missing: string };

const DeltaIcon = ({ direction }: { direction: "up" | "down" | "flat" }) =>
  direction === "up" ? <IconDeltaUp size={16} aria-hidden="true" />
    : direction === "down" ? <IconDeltaDown size={16} aria-hidden="true" />
    : <IconDeltaFlat size={16} aria-hidden="true" />;

export function ReferenceLine({ reference }: { reference: FigureReference }) {
  if ("missing" in reference) {
    return <span className="ref-line is-missing"><span aria-hidden="true">{NO_FIGURE}</span> {reference.missing}</span>;
  }
  return (
    <span className={`ref-line tone-${reference.tone}`}>
      <DeltaIcon direction={reference.direction} />
      <span>{reference.text}</span>
    </span>
  );
}

// ---- Bloque ---------------------------------------------------------------------

/* Un Bloque es UN botón: toda su superficie abre el detalle. La cifra se topa
 * por su largo como las de cabecera (`--cifra-largo`, cb3a031), así que una
 * cifra larga en un bloque de media pantalla no se sale ni se parte. */
export function Block({ label, value, reference, onOpen, openLabel = "Ver detalle", children, className = "" }: {
  label: string;
  value: string;
  reference: FigureReference;
  onOpen: () => void;
  openLabel?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <button type="button" className={`task-block ${className}`.trim()} onClick={onOpen}>
      <span className="task-block-label">{label}</span>
      <strong className="task-block-value" style={{ ["--cifra-largo" as string]: value.length } as CSSProperties}><Cifra texto={value} /></strong>
      <ReferenceLine reference={reference} />
      {children}
      <span className="task-block-open" aria-hidden="true">{openLabel} <IconOpen size={14} /></span>
    </button>
  );
}

// ---- Fila de categoría ------------------------------------------------------------

const PACE: Record<Exclude<CategoryPace, "sin-presupuesto">, Estado> = { bien: "al-dia", "se-pasara": "por-exceder", pasado: "excedido" };

const pct = (part: number, whole: number) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);

/* La barra se mide contra el presupuesto; sin presupuesto, contra la
 * categoría mayor de la lista (`scaleMinor`), y la fila lo dice. Lo previsto
 * pendiente —un fijo del ciclo todavía sin registrar— es un tramo RAYADO a
 * continuación del relleno: lo que todavía no pasó no puede pintarse igual que
 * lo que ya pasó. Era de sólo borde y se leía como una barra vacía; ahora el
 * texto lleva la misma muestra rayada, así la barra se explica sola. */
export function CategoryRow({ row, name, glyph, color, currency, scaleMinor, comparable, previousLabel, onOpen, hideComparison = false, kind = "expense" }: {
  /** Un gasto fijo pendiente «falta pagar»; un ingreso fijo pendiente «por llegar». */
  kind?: "expense" | "income";
  /** Sin la línea «vs. ciclo pasado»: donde la referencia es el plan, no el ciclo anterior. */
  hideComparison?: boolean;
  row: CategoryReadingRow;
  name: string;
  glyph: ReactNode;
  /** El color de la categoría: el de su dibujo y el de su barra. */
  color?: string;
  currency: string;
  /** Contra qué se mide la barra cuando no hay presupuesto. */
  scaleMinor: number;
  comparable: boolean;
  /** «al día 10 de ago.» */
  previousLabel: string;
  onOpen: () => void;
}) {
  const scale = row.budgetMinor ?? scaleMinor;
  const filled = pct(Math.max(0, row.amountMinor), scale);
  const pace = row.pace === "sin-presupuesto" ? null : PACE[row.pace];
  const amount = formatMoney(row.amountMinor, currency);
  const previous = comparable ? `${formatMoney(row.previousToDateMinor, currency)} ${previousLabel}` : "sin ciclo anterior";
  return (
    <li className="task-row-item">
      <button type="button" className="task-row category-row" onClick={onOpen}>
        <span className="task-row-glyph" style={color ? { "--tono": color } as CSSProperties : undefined} aria-hidden="true">{glyph}</span>
        <span className="task-row-name">{name}</span>
        <strong className="task-row-amount">{amount}</strong>
        <Medidor className="category-bar" spent={row.amountMinor} pending={row.pendingMinor} total={scale} color={color} label={row.budgetMinor
          ? `${Math.round(pct(row.amountMinor, row.budgetMinor))}% del presupuesto${row.pendingMinor > 0 ? `, más ${formatMoney(row.pendingMinor, currency)} de fijos ${kind === "income" ? "por llegar" : "por pagar"}` : ""}`
          : `${Math.round(filled)}% de la mayor`} />
        <span className="task-row-meta">
          {row.budgetMinor && <span>de {formatMoney(row.budgetMinor, currency)}</span>}
          {pace && <EstadoTag estado={pace} />}
          {row.pendingMinor > 0 && <span className="category-pending-note"><span className="category-pending-swatch" aria-hidden="true" />{formatMoney(row.pendingMinor, currency)} {kind === "income" ? "fijo por llegar" : "fijo por pagar"}</span>}
          {!hideComparison && <span>{previous}</span>}
        </span>
      </button>
    </li>
  );
}

// ---- Distintivo del banco -------------------------------------------------------

/* Las iniciales del banco sobre el color de la tarjeta (Gonzalo, 2026-09-22),
 * para reconocer de un vistazo qué tarjeta hay que pagar. No son logos: las
 * marcas de los bancos no vienen con la app y no se incluyen sin permiso. */
const KNOWN_ISSUERS: Array<[RegExp, string]> = [
  [/scotia/i, "S"], [/interbank/i, "IB"], [/\bbcp\b|cr[eé]dito del per[uú]/i, "BCP"], [/bbva/i, "BBVA"],
  [/banbif/i, "BIF"], [/falabella/i, "F"], [/ripley/i, "R"], [/pichincha/i, "BP"], [/diners/i, "DC"],
  [/american express|amex/i, "AX"], [/\boh!?\b/i, "OH"]
];
export const issuerMonogram = (issuer: string | undefined, fallback: string): string => {
  const source = (issuer || fallback || "").trim();
  const known = KNOWN_ISSUERS.find(([pattern]) => pattern.test(source));
  if (known) return known[1];
  const words = source.split(/\s+/).filter(Boolean);
  return (words.length >= 2 ? primeraLetra(words[0]) + primeraLetra(words[1]) : recortar(source, 2)).toLocaleUpperCase("es-PE") || "•";
};

export interface IssuerBadgeProps { text: string; color: string; on: string }

export function IssuerBadge({ text, color, on }: IssuerBadgeProps) {
  return <span className={`issuer-badge ${text.length >= 3 ? "is-long" : ""}`.trim()} style={{ ["--badge-bg" as string]: color, ["--badge-on" as string]: on } as CSSProperties} aria-hidden="true">{text}</span>;
}

// ---- Fila de pago -----------------------------------------------------------------

const KIND_LABEL: Record<UpcomingPayment["kind"], string> = {
  tarjeta: "Estado de cuenta",
  prestamo: "Pago de préstamo",
  recurrente: "Gasto fijo",
  casa: "Gasto fijo",
  junta: "Junta"
};

export const whenLabel = (daysAway: number, overdue: boolean): string =>
  overdue || daysAway < 0 ? `venció hace ${Math.abs(daysAway)} ${Math.abs(daysAway) === 1 ? "día" : "días"}`
    : daysAway === 0 ? "hoy"
    : daysAway === 1 ? "mañana"
    : `en ${daysAway} días`;

export function PaymentRow({ payment, onOpen, badge }: { payment: UpcomingPayment; onOpen: () => void; badge?: IssuerBadgeProps }) {
  /* Una cuota de junta pasada de fecha está pendiente: el grupo no cobra mora. */
  const waiting = payment.kind === "junta" && payment.daysAway < 0;
  const late = !waiting && (payment.overdue || payment.daysAway < 0);
  return (
    <li className="task-row-item">
      <button type="button" className={`task-row payment-row ${late ? "is-late" : ""} ${badge ? "has-badge" : ""}`.trim()} onClick={onOpen}>
        <span className="payment-date">
          <strong>{dayMonthLabel(payment.date)}</strong>
          {/* En el riel de 56 px cabe una palabra; lo vencido dice «vencido» ahí
              y el «hace N días» baja junto al tipo, donde hay ancho. */}
          <small className={late ? "tone-bad" : undefined}>{late && <IconWarning size={12} aria-hidden="true" />}{waiting ? "pendiente" : late ? "vencido" : whenLabel(payment.daysAway, payment.overdue)}</small>
        </span>
        {badge && <IssuerBadge {...badge} />}
        <span className="task-row-name">{payment.label}<small>{payment.estimated ? "Cuota estimada" : KIND_LABEL[payment.kind]}{late ? ` · ${whenLabel(payment.daysAway, payment.overdue)}` : ""}</small></span>
        <strong className="task-row-amount">{montosDelPago(payment)}</strong>
      </button>
    </li>
  );
}

// ---- Fila de avance ---------------------------------------------------------------

/* Algo que se va pagando —una compra en cuotas, un préstamo— se lee con la
 * misma anatomía que una categoría: nombre, monto en el riel derecho, barra y
 * pie. Así Deudas se recorre con el mismo ojo que Plan, y la fila entera abre
 * su pantalla. */
export function ProgressRow({ glyph, name, detail, amount, percent, barLabel, meta, onOpen, selected }: {
  /** En una lista con su detalle al lado: la fila elegida. */
  selected?: boolean;
  glyph: ReactNode;
  name: string;
  detail?: string;
  amount: string;
  /** 0..100 de lo ya pagado. */
  percent: number;
  barLabel: string;
  meta: ReactNode[];
  onOpen: () => void;
}) {
  return (
    <li className="task-row-item">
      <button type="button" className={`task-row category-row progress-row ${selected ? "is-selected" : ""}`.trim()} aria-current={selected ? "true" : undefined} onClick={onOpen}>
        <span className="task-row-glyph" aria-hidden="true">{glyph}</span>
        <span className="task-row-name">{name}{detail && <small>{detail}</small>}</span>
        <strong className="task-row-amount">{amount}</strong>
        <Medidor className="category-bar" spent={Math.min(100, percent)} total={100} label={barLabel} />
        <span className="task-row-meta">{meta.map((item, index) => <span key={index}>{item}</span>)}</span>
      </button>
    </li>
  );
}

// ---- Banda de deuda ---------------------------------------------------------------

/* Una deuda en soles y otra en dólares son UNA pregunta —¿cuánto debo?—: un
 * bloque con las dos cifras lado a lado, no dos bloques iguales apilados
 * (Gonzalo, 2026-12-12: «ambas pueden ir en una sola tarjeta»). */
export function DebtBands({ debts, onOpen, openLabel = "Ver deudas" }: { debts: DebtByCurrency[]; onOpen: () => void; openLabel?: string }) {
  if (debts.length === 1) return <DebtBand debt={debts[0]} onOpen={onOpen} openLabel={openLabel} />;
  // Un cero en una moneda no se dice: «S/ 243.33 · USD 0.00» se lee «S/ 243.33».
  const juntar = (pick: (debt: DebtByCurrency) => number) => {
    const con = debts.filter((debt) => pick(debt) !== 0);
    return con.length ? con.map((debt) => formatMoney(pick(debt), debt.currency)).join(" · ") : formatMoney(0, debts[0].currency);
  };
  const parts: Array<[string, string]> = [
    ["Este mes", juntar((debt) => debt.thisMonthMinor)],
    ["Próximo mes", juntar((debt) => debt.nextMonthMinor)],
    ["Más adelante", juntar((debt) => debt.laterMinor)]
  ];
  const incluye = [["loansMinor", "en préstamos"], ["juntasMinor", "en juntas"]] as const;
  const partes = incluye.flatMap(([key, label]) => {
    const con = debts.filter((debt) => debt[key] > 0).map((debt) => formatMoney(debt[key], debt.currency));
    return con.length ? [`${con.join(" y ")} ${label}`] : [];
  });
  return (
    <button type="button" className="debt-band is-multi" onClick={onOpen}>
      <span className="task-block-label">Deuda total</span>
      <span className="debt-band-totals">
        {debts.map((debt) => { const total = formatMoney(debt.totalMinor, debt.currency); return <strong key={debt.currency} className="task-block-value" style={{ ["--cifra-largo" as string]: total.length } as CSSProperties}><Cifra texto={total} /></strong>; })}
      </span>
      <span className="debt-band-parts">
        {parts.map(([label, value]) => <span key={label}><small>{label}</small><strong>{value}</strong></span>)}
      </span>
      {partes.length > 0 && <span className="ref-line tone-neutral">Incluye {partes.join(", ")}</span>}
      <span className="task-block-open" aria-hidden="true">{openLabel} <IconOpen size={14} /></span>
    </button>
  );
}

export function DebtBand({ debt, onOpen, openLabel = "Ver deudas" }: { debt: DebtByCurrency; onOpen: () => void; openLabel?: string }) {
  const parts: Array<[string, number]> = [
    ["Este mes", debt.thisMonthMinor],
    ["Próximo mes", debt.nextMonthMinor],
    ["Más adelante", debt.laterMinor]
  ];
  const total = formatMoney(debt.totalMinor, debt.currency);
  return (
    <button type="button" className="debt-band" onClick={onOpen}>
      <span className="task-block-label">Deuda total en {debt.currency}</span>
      <strong className="task-block-value" style={{ ["--cifra-largo" as string]: total.length } as CSSProperties}><Cifra texto={total} /></strong>
      <span className="debt-band-parts">
        {parts.map(([label, minor]) => (
          <span key={label}><small>{label}</small><strong>{formatMoney(minor, debt.currency)}</strong></span>
        ))}
      </span>
      {debt.loansMinor + debt.juntasMinor > 0 && <span className="ref-line tone-neutral">Incluye {[...(debt.loansMinor > 0 ? [`${formatMoney(debt.loansMinor, debt.currency)} en préstamos`] : []), ...(debt.juntasMinor > 0 ? [`${formatMoney(debt.juntasMinor, debt.currency)} en juntas`] : [])].join(" y ")}</span>}
      <span className="task-block-open" aria-hidden="true">{openLabel} <IconOpen size={14} /></span>
    </button>
  );
}

// ---- Detalle ------------------------------------------------------------------------

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]';

/* El detalle: hoja a alto completo en el teléfono, panel de 480 px en
 * escritorio (§V3.17.5). Un solo scroller —su cuerpo—, foco atrapado, Esc y
 * «atrás» cierran, y el foco vuelve a quien lo abrió. El hash propio lo pone
 * el enrutador (fase F3); esta pieza sólo sabe abrirse y cerrarse. */
export function DetailSheet({ open, title, onClose, action, wide = false, live = false, focusField = false, children }: {
  open: boolean;
  /** Con dos columnas de contenido: en iPad y PC la hoja es más ancha. */
  wide?: boolean;
  /** Lo que se escribe se aplica al momento o es solo una consulta (filtros,
   *  simular un gasto): cerrar no pierde nada y no se pregunta. */
  live?: boolean;
  /** Abre con el primer campo listo para escribir, no en el título. Solo
   *  para una hoja de un dato. */
  focusField?: boolean;
  title: string;
  onClose: () => void;
  action?: ReactNode;
  children: ReactNode;
}) {
  const reduced = useMotionReduced();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const closeRef = useRef<() => unknown>(onClose);
  /* Un toque fuera, el arrastre, Escape o la ✕ no se llevan lo escrito: se
     pregunta en el pie. Pedir cerrar otra vez es seguir escribiendo. Los
     botones de cada formulario cierran sin pasar por aquí. */
  const [borrador] = useState(crearBorrador);
  const toquesDeLaHoja = useToquesDeLaHoja(open);
  /* El pie lo llena el contenido con <HojaPie>; el aviso, la app. */
  const [pie, setPie] = useState<HTMLElement | null>(null);
  const [avisos, setAvisos] = useState<HTMLElement | null>(null);
  useAnotarHoja(titleId, open, avisos);
  const [descartando, setDescartando] = useState(false);
  const enfocado = useRef<HTMLElement | null>(null);
  if (!open && descartando) setDescartando(false);
  const conservar = () => { setDescartando(false); enfocado.current?.focus({ preventScroll: true }); };
  const pedirCierre = (): boolean => {
    if (descartando) { conservar(); return false; }
    if (live || !borrador.pendiente()) { onClose(); return true; }
    enfocado.current = panelRef.current?.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
    setDescartando(true);
    return false;
  };
  useEffect(() => { if (!open) borrador.olvidar(); }, [open, borrador]);
  /* Una hoja que guarda y sigue abierta: lo guardado es el punto de partida.
     Se guardó si el libro cambió mientras el formulario se enviaba; un envío
     rechazado no lo toca y lo escrito sigue pendiente. */
  const antesDeEnviar = useRef<{ document: unknown; registry: unknown } | null>(null);
  const alEnviar = () => { antesDeEnviar.current = store.getSnapshot(); };
  const alGuardar = () => {
    const antes = antesDeEnviar.current;
    const ahora = store.getSnapshot();
    if (antes && (antes.document !== ahora.document || antes.registry !== ahora.registry)) requestAnimationFrame(() => borrador.asentar());
  };
  const tocar = () => borrador.tocar(panelRef.current);
  closeRef.current = pedirCierre;
  useAtras(open, () => closeRef.current());
  /* A quién devolver el foco se decide en el render que ABRE la hoja, no en el
     efecto: para cuando corre el efecto, un campo con autoFocus dentro de la
     hoja ya se quedó con el foco, y al cerrar se le devolvía a él —que ya no
     existe— y el foco caía al <body>. Medido en «Nuevo perfil». */
  const returnTo = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current && typeof document !== "undefined") returnTo.current = document.activeElement as HTMLElement | null;
  wasOpen.current = open;

  useEffect(() => {
    if (!open) return;
    const previous = returnTo.current;
    /* En el acto, dentro del toque que abrió la hoja: así el iPhone muestra el
       teclado. Si venía de otra hoja, ésa acaba de devolver el foco a su botón. */
    if (focusField) panelRef.current?.querySelector("input")?.focus();
    const frame = requestAnimationFrame(() => { if (!focusField || !panelRef.current?.contains(document.activeElement)) headingRef.current?.focus(); });
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      /* U3: Escape y Tab los atiende la capa que tiene el foco. Con un diálogo
         (o otra hoja) abierto encima, esta hoja corría primero —se registró
         antes—, se cerraba ELLA y el diálogo de arriba quedaba abierto. */
      const capa = event.target instanceof Element ? event.target.closest('[role="dialog"]') : null;
      if (capa && capa !== panelRef.current) return;
      if (event.key === "Escape" && !event.defaultPrevented) { event.preventDefault(); closeRef.current(); return; }
      if (event.key !== "Tab") return;
      const focusable = panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === headingRef.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      if (previous && previous.isConnected) previous.focus();
    };
  }, [open]);

  /* Una hoja que cambia de paso quita el botón que se tocó y el foco caía al
     <body>: sin este relevo, un lector de pantalla no anuncia el paso nuevo. */
  useEffect(() => {
    if (open && (document.activeElement == null || document.activeElement === document.body)) headingRef.current?.focus({ preventScroll: true });
  }, [open, title]);
  useFocoPerdido(open, () => panelRef.current, headingRef);

  /* En el teléfono es una hoja inferior, como las de iOS: mide lo que trae,
     hasta el 90 % de la pantalla, y se arrastra hacia abajo para cerrarla. Entra
     entera: a media altura el pie quedaba fuera de la vista. En iPad y PC es una
     ventana centrada con el mismo orden. */
  const dragControls = useDragControls();
  const phone = typeof window !== "undefined" && window.matchMedia?.("(max-width: 760px)").matches;
  const y = useMotionValue(0);
  const spring = { type: "spring" as const, stiffness: 420, damping: 40, mass: 0.9 };
  const volver = () => { void animateValue(y, 0, reduced ? { duration: 0 } : spring); };
  useEffect(() => {
    if (!open || !phone) return;
    const frame = requestAnimationFrame(() => {
      y.set(reduced ? 0 : panelRef.current?.getBoundingClientRect().height ?? 0);
      volver();
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, phone]);
  const startDrag = (event: React.PointerEvent) => {
    if ((event.target as HTMLElement).closest("button, a, input, select, textarea")) return;
    dragControls.start(event);
  };
  const deskWindow = reduced
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : { initial: { opacity: 0, y: 12, scale: 0.98 }, animate: { opacity: 1, y: 0, scale: 1 }, exit: { opacity: 0, y: 8, scale: 0.98, transition: { duration: 0.18, ease: [0.4, 0, 1, 1] as const } } };
  const phoneSheet = {
    style: { y },
    exit: reduced ? { opacity: 0 } : { y: "100%", transition: { duration: 0.24, ease: [0.4, 0, 1, 1] as const } },
    drag: "y" as const, dragControls, dragListener: false, dragMomentum: false,
    dragConstraints: { top: 0, bottom: typeof window !== "undefined" ? window.innerHeight : 1000 }, dragElastic: { top: 0.08, bottom: 0 },
    onDragEnd: (_: unknown, info: { offset: { y: number }; velocity: { y: number } }) => {
      const down = info.offset.y > 90 || info.velocity.y > 650;
      if (!down || !pedirCierre()) volver();
    }
  };
  const duration = reduced ? 0 : MOTION_DURATION.panel;

  // Sin documento (pruebas en el servidor) no hay dónde colgar la hoja.
  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="detail-layer" key="detail" onClickCapture={toquesDeLaHoja} onSubmitCapture={toquesDeLaHoja}>
          <motion.div className="detail-scrim" onClick={pedirCierre} aria-hidden="true"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration, ease: EASE_OUT }} />
          <motion.div ref={panelRef} className={`detail-sheet ${phone ? "is-bottom" : ""} ${wide ? "is-ancha" : ""} ${descartando ? "is-preguntando" : ""}`.replace(/\s+/g, " ").trim()} role="dialog" aria-modal="true" aria-labelledby={titleId}
            onFocusCapture={(event) => borrador.entrar(event.target)} onPointerDownCapture={tocar} onKeyDownCapture={tocar} onClickCapture={tocar}
            onSubmitCapture={alEnviar} onSubmit={alGuardar}
            {...(phone ? phoneSheet : { ...deskWindow, transition: { duration, ease: EASE_OUT } })}>
            {phone && <span className="detail-grabber" aria-hidden="true" onPointerDown={(event) => { event.preventDefault(); dragControls.start(event); }}><i /></span>}
            <header className="detail-head" onPointerDown={phone ? startDrag : undefined}>
              <button type="button" className="detail-back" onClick={pedirCierre} aria-label="Cerrar">
                <IconClose size={18} aria-hidden="true" />
              </button>
              <h2 id={titleId} ref={headingRef} tabIndex={-1}>{title}</h2>
              {action ? <span className="detail-action">{action}</span> : <span aria-hidden="true" />}
            </header>
            <div className="detail-body"><PieDeLaHoja.Provider value={pie}>{children}</PieDeLaHoja.Provider></div>
            <div ref={setAvisos} className="detail-aviso" />
            <footer ref={setPie} className="detail-foot" />
            {descartando && (
              <footer className="detail-discard">
                <InlineDeleteConfirmation ariaLabel="Confirmar descartar lo escrito" title="¿Descartar lo escrito?" detail="No se guardará." confirmLabel="Descartar"
                  onCancel={conservar} onConfirm={() => { setDescartando(false); onClose(); }} />
              </footer>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
