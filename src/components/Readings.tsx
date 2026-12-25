/* Lecturas (revamp F7). Los gráficos de Análisis vuelven, cada uno a la
 * pantalla donde vive su pregunta: los del gasto en Movimientos › Gastos, los
 * del ingreso en Movimientos › Ingresos, los de deuda en Deudas › Evolución,
 * los de saldo en Cuentas, los de fechas en el Calendario y los del plan en
 * Plan. Ninguno se retiró (Gonzalo, 2026-09-22).
 *
 * Cada gráfico es su propio panel y lleva ARRIBA la frase que lo resume
 * (brief del 22-sep: «pocos gráficos, cada uno con una conclusión»). Cada
 * uno calcula sólo lo suyo, así que una pantalla no paga los treinta
 * selectores de la vieja Análisis. */
import { juntaReading, juntasOf } from "../data/juntas";
import { DebtsAside } from "./DebtsAside";
import { tickLabel } from "./chartTicks";
import { Cifra } from "./Cifra";
import { BalanceRangeChart } from "./BalanceRange";
import { FinancialCalendar, spendingByDay } from "./OverviewCalendar";
import { type ComponentProps, type CSSProperties, Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ProfileDocument } from "../data/model";
import { formatMoney } from "../data/money";
import { categoryReading, composicionDelGasto, type PendingFixed } from "../data/readings";
import { FIGURES, moneyLens } from "../data/figures";
import { analysisSummary } from "../data/analytics";
import { dayMonthLabel, monthLabelLong, monthLabelShort, sharePercentLabel, fechasEnteras } from "../data/format";
import { addDays, addMonths, daysBetween, financialMonthKeyOf, financialMonthRange, isWithinRange, monthKeyOf, todayISO } from "../data/dates";
import {
  balanceAdjustments, budgetPulseByGroup, cashTrajectory, categoryConcentration, expenseCoverageTrend, expensesByHour,
  configuredFixed, fixedCommitments, goalFundingPace, hasMissingRecords, isCompleteCycle, incomeSourceConcentration, incomeTimingProfile, knownCashEventKindLabel, knownCashForecast, type KnownCashEvent,
  monthlyCardFlow, monthlyCashLowPoints, monthlyCommitmentBurden, monthlyExpenseActivity, monthlyExpenseStructure, monthlyGoalFunding,
  monthlyIncomeFixedVariable, monthlyIncomeStructure, observedCompletedCycles, readableCycles, repeatedExpenses, weeklyCategorySpend, monthlyMarginTrend, monthlySpendingDeviation, netWorthCompositionTrend, spendingByMedium, spendingDayConcentration,
  weeklyCashFlowProfile
} from "../data/selectors";
import { depositsAsIncome, HOUSE_SPEND_CATEGORY_ID, householdAsSpending, spreadAsQuotas } from "../data/houseSpending";
import { displayCategoriesForReading, displayTransactions, displayTrendWindow, mediumKeyLabel, type DisplayCategory, type DisplayTx, type TrendHorizon } from "../state/display";
import { cardViews } from "../state/views";
import { KIT_MEDIUM_CHART_COLORS } from "../visual-kit/foundations";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { ChartLoading } from "./FeedbackPrimitives";
import { HourHeatMap } from "./KpiTile";
import { TrendRangeControl } from "./TrendRangeControl";
import { AnalysisExactTable, AnalysisFixedCommitments } from "./AnalysisPrimitives";
import { DetailSheet } from "./TaskPrimitives";
import { accountColors } from "./CashNow";
import { categoryColor, stackByColor, subcategoryColor } from "../visual-kit/categoryVisual";
import { CategoryExpenses, GroupLimitForm } from "./SpendLimits";
import { CategoryInsightBlocks } from "./CategoryInsight";
import { IconOpen } from "../visual-kit/icons";
import { AltoSobrante } from "./motor/alto";
import { Glifo } from "./Glifo";
import { MarcaCategoria } from "./MarcaCategoria";
import { LimitBar, LimitLegend } from "./LimitBar";
import { groupLimits } from "../data/limits";
import { Medidor } from "./Medidor";
import { Vacio } from "./Vacio";
import { UPCOMING_DAYS } from "../data/personalCycle";

const chart = <K extends string>(name: K) => lazy(() => import("../visual-kit/charts").then((m) => ({ default: (m as unknown as Record<K, React.ComponentType<any>>)[name] })));
const AreaChart = chart("AreaChart");
const BarChart = chart("BarChart");
const TopPurchasesChart = chart("TopPurchasesChart");
const BarDuo = chart("BarDuo");
const CategoryConcentrationChart = chart("CategoryConcentrationChart");
const CommitmentBurdenChart = chart("CommitmentBurdenChart");
const CoverageHistoryChart = chart("CoverageHistoryChart");
const DebtUtilizationChart = chart("DebtUtilizationChart");
const DonutKit = chart("DonutKit");
const GoalFundingHistoryChart = chart("GoalFundingHistoryChart");
const KnownCashForecastChart = chart("KnownCashForecastChart");
const IncomeTimingChart = chart("IncomeTimingChart");
const LineDuo = chart("LineDuo");
const MarginHistoryChart = chart("MarginHistoryChart");
const MarginRateChart = chart("MarginRateChart");
const NetWorthHistoryChart = chart("NetWorthHistoryChart");
const SpendingDeviationChart = chart("SpendingDeviationChart");
const StackedBarDuo = chart("StackedBarDuo");
const UpcomingOutflowChart = chart("UpcomingOutflowChart");

// ---- contexto ----------------------------------------------------------------------

export interface ReadingContext {
  /** El libro como está guardado, para lo que escribe (el límite de una categoría). */
  book: ProfileDocument;
  /** El documento que leen los gráficos: convertido a la base cuando el ajuste lo pide. */
  doc: ProfileDocument;
  monthKey: string;
  /** La moneda que se lee: una a la vez, salvo «Todo en {base}» (ADR-0003). */
  cur: string;
  base: string;
  unit: string;
  today: string;
  shared: boolean;
  combined: boolean;
  /** Con «Todo en {base}» las cifras mezclan monedas a una tasa manual: es una
   *  estimación y se dice, con la tasa y su fecha (CLAUDE.md). */
  estimate?: string;
  categories: DisplayCategory[];
  /** Lo que falta depositar en la casa: sale de otro libro y es gasto de este ciclo. */
  houseDues: readonly PendingFixed[];
  /** Tu parte del acuerdo de la casa en este ciclo. */
  houseShareMinor: number;
}

/** Cada fuente de ingreso lleva su color: con uno solo, la barra apilada era un bloque. */
const SOURCE_COLORS = ["income", "transport", "food", "leisure"].map((k) => `var(--color-data-${k})`);

/** Un color por día: la barra que reparte el gasto no puede ser de uno solo. */
const DAY_COLORS = ["food", "transport", "leisure", "income", "housing", "services", "education"].map((k) => `var(--color-data-${k})`);

/** Filas con su barra contra un tope: el nombre se lee entero, sin girarlo bajo un eje. */
function MeterRows({ label, rows }: { label: string; rows: { id: string; name: string; emoji?: string; value: string; of: string; percent: number; color: string; note?: string; over?: boolean; limit?: ComponentProps<typeof LimitBar>; aheadNote?: string }[] }) {
  return (
    <ul className="meter-rows" aria-label={label}>
      {rows.map((row) => (
        <li key={row.id} style={{ "--tono": row.color } as CSSProperties}>
          <span className="meter-row-name">{row.emoji ? <span aria-hidden="true"><Glifo emoji={row.emoji} /></span> : <MarcaCategoria color={row.color} />}{row.name}</span>
          <span className="meter-row-value"><b>{row.value}</b> <span>{row.of}</span></span>
          {row.limit ? <LimitBar {...row.limit} /> : <Medidor className="meter-row-bar" spent={row.percent} total={100} color={row.color} />}
          {row.note && <small className={row.over ? "is-over" : undefined}>{row.note}</small>}
          {row.aheadNote && <small className="meter-row-ahead">{row.aheadNote}</small>}
        </li>
      ))}
    </ul>
  );
}

const NO_EVENTS: readonly KnownCashEvent[] = [];

export function useReadingContext(rawDoc: ProfileDocument, monthKey: string, baseCurrency: string, categories: DisplayCategory[], shared = false, houseEvents: readonly KnownCashEvent[] = NO_EVENTS, houseShareMinor = 0): ReadingContext {
  return useMemo(() => {
    /* En un perfil personal, lo que pusiste para la casa se lee como gasto
       tuyo, lo pagues como lo pagues; en la casa, los aportes son su ingreso
       (ver data/houseSpending). */
    const doc = shared ? depositsAsIncome(rawDoc) : householdAsSpending(rawDoc);
    /* El lente es el mismo que usan las cifras de cabecera (data/figures):
       una lectura y el bloque de arriba nunca suman monedas distinto. */
    const lens = moneyLens(doc, baseCurrency);
    const { combined, estimate } = lens;
    const cur = lens.currency;
    return {
      book: rawDoc,
      doc: lens.doc,
      monthKey, cur, base: baseCurrency,
      unit: cur === "USD" ? "$" : cur === "PEN" ? "S/" : cur,
      today: todayISO(), shared, combined, estimate,
      houseDues: shared || cur !== "PEN" ? [] : houseEvents.filter((event) => event.kind === "houseContribution")
        .map((event) => ({ date: event.date, label: event.label, categoryId: HOUSE_SPEND_CATEGORY_ID, amountMinor: event.amountMinor })),
      houseShareMinor: shared || cur !== "PEN" ? 0 : houseShareMinor,
      // Las vigentes mandan (nombre y color de pantalla); las demás completan lo que ya se registró con ellas.
      categories: [...categories, ...displayCategoriesForReading(doc).filter((category) => !categories.some((known) => known.id === category.id))]
    };
  }, [rawDoc, monthKey, baseCurrency, categories, shared, houseEvents, houseShareMinor]);
}

/** El mismo contexto con las compras repartidas de la casa leídas por su cuota. */
const useQuotaContext = (ctx: ReadingContext): ReadingContext => useMemo(() => ({ ...ctx, doc: spreadAsQuotas(ctx.doc) }), [ctx]);

// ---- piezas ------------------------------------------------------------------------

/** Lo que queda de aire, sumado arriba y abajo, y cuánto puede crecer o achicarse un gráfico. */
const AIRE_DEL_GRAFICO = 16;
const TOPE_DE_SOBRA = 160;
const ENCOGE_HASTA = 24;

/* En escritorio cada tarjeta mide lo mismo que su vecina de fila (Gonzalo,
   12-dic: «el alto tiene que ser fijo… si hace falta, scroll interno o ver
   más con un pop-up donde sólo se muestra ese gráfico»). Lo que no cabe en el
   alto fijo se desplaza dentro de la tarjeta y aparece «Ver todo», que abre
   el mismo gráfico solo, en una hoja. En el teléfono la tarjeta mide lo que
   su contenido y el botón no aparece. */
function ChartPanel({ title, periodo, conclusion, note, action, children, className = "" }: {
  title: string;
  /** Qué ciclos lee la tarjeta: «Ciclo de diciembre» o «De julio a diciembre». */
  periodo?: string;
  conclusion: string;
  note?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const body = useRef<HTMLDivElement>(null);
  const [desborda, setDesborda] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [sobra, setSobra] = useState(0);
  useLayoutEffect(() => {
    const el = body.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const medir = () => {
      const exceso = el.scrollHeight - el.clientHeight;
      setDesborda(exceso > 4);
      /* El gráfico va centrado con márgenes automáticos: lo que miden es lo que sobra. */
      const grafico = Array.from(el.children).find((hijo) => hijo.matches("figure.chart") && hijo.querySelector(".plot"));
      const margen = grafico ? parseFloat(getComputedStyle(grafico).marginTop) || 0 : 0;
      const altoFijo = getComputedStyle(el).display === "flex";
      setSobra((antes) => {
        if (!altoFijo) return 0;
        let ahora = antes;
        if (exceso > 0) ahora = antes - exceso;
        else if (antes > 0 || 2 * margen > AIRE_DEL_GRAFICO) ahora = antes + 2 * margen - AIRE_DEL_GRAFICO;
        /* Por unos píxeles se achica el gráfico; si falta más, la tarjeta se desplaza por dentro. */
        if (ahora < -ENCOGE_HASTA) ahora = 0;
        return Math.abs(ahora - antes) < 4 && exceso <= 0 ? antes : Math.floor(Math.min(TOPE_DE_SOBRA, ahora));
      });
    };
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    for (const hijo of Array.from(el.children)) ro.observe(hijo);
    const mo = new MutationObserver(() => { for (const hijo of Array.from(el.children)) ro.observe(hijo); medir(); });
    mo.observe(el, { childList: true, subtree: true });
    medir();
    return () => { ro.disconnect(); mo.disconnect(); };
  }, []);
  return (
    <DomainPanel className={`reading-panel ${desborda ? "is-desborda" : ""} ${className}`.replace(/\s+/g, " ").trim()}>
      <PanelHeading title={title}>
        {action}
        {desborda && <button type="button" className="button-secondary reading-ver-todo" onClick={() => setAbierto(true)}>Ver todo</button>}
      </PanelHeading>
      <div className="panel-body" ref={body}>
        {periodo && <p className="reading-periodo">{periodo}</p>}
        <p className="chart-conclusion">{fechasEnteras(conclusion)}</p>
        <AltoSobrante.Provider value={sobra}><Suspense fallback={<ChartLoading label="Cargando gráfico" />}>{children}</Suspense></AltoSobrante.Provider>
        {note && <p className="chart-note">{note}</p>}
      </div>
      {abierto && (
        <DetailSheet open title={title} onClose={() => setAbierto(false)}>
          <div className="reading-sheet-body">
            {periodo && <p className="reading-periodo">{periodo}</p>}
            <p className="chart-conclusion">{fechasEnteras(conclusion)}</p>
            <Suspense fallback={<ChartLoading label="Cargando gráfico" />}>{children}</Suspense>
            {note && <p className="chart-note">{note}</p>}
          </div>
        </DetailSheet>
      )}
    </DomainPanel>
  );
}

/* Filas parejas en la grilla de dos columnas: una lectura sin datos pasa al
   final como una línea a todo el ancho, y si una tarjeta queda sola en su
   fila cruza las dos columnas en vez de dejar media fila vacía al lado. */
/* Monitores anchos (28-escritorio.css): seis tramos por fila. Una lectura
   ancha pide cuatro y una normal dos; si la siguiente no cabe, la fila se
   cierra repartiendo lo que sobra, así nunca queda un hueco. */
function repartirTramos(lecturas: readonly HTMLElement[]) {
  let fila: HTMLElement[] = [];
  let ocupado = 0;
  const cerrar = () => {
    const extra = fila.length ? (6 - ocupado) / fila.length : 0;
    for (const h of fila) h.style.setProperty("--lectura-tramo", String((h.classList.contains("reading-wide") ? 4 : 2) + extra));
    fila = []; ocupado = 0;
  };
  for (const h of lecturas) {
    const pide = h.classList.contains("reading-wide") ? 4 : 2;
    if (ocupado + pide > 6) cerrar();
    fila.push(h); ocupado += pide;
  }
  cerrar();
}

function useFilasParejas() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const grid = ref.current;
    if (!grid || typeof MutationObserver === "undefined") return;
    const ordenar = () => {
      const hijos = Array.from(grid.children) as HTMLElement[];
      const vacia = (h: HTMLElement) => Boolean(h.querySelector(".chart-empty"));
      for (const h of hijos) h.classList.toggle("is-vacia", vacia(h));
      const llenas = hijos.filter((h) => !vacia(h));
      let col = 0;
      let previa: HTMLElement | null = null;
      for (const h of llenas) {
        h.classList.remove("is-sola");
        if (h.classList.contains("reading-wide")) {
          if (col === 1 && previa) previa.classList.add("is-sola");
          col = 0; previa = null; continue;
        }
        col = col === 0 ? 1 : 0;
        previa = col === 1 ? h : null;
      }
      if (col === 1 && previa) previa.classList.add("is-sola");
      repartirTramos(llenas);
    };
    const mo = new MutationObserver(ordenar);
    mo.observe(grid, { childList: true, subtree: true });
    ordenar();
    return () => mo.disconnect();
  }, []);
  return ref;
}

/** Un grupo de lecturas con su título: parte de la pantalla, no una caja aparte. */
/* El bloque «Patrimonio neto · PEN» de Cuentas decía «subió S/ 14,617.52» y
   el gráfico de abajo «subió S/ 15,357.52»: el segundo sumaba los USD 200 de
   la cuenta en dólares a 3.70 sin decirlo. Con «Todo en {base}» cada grupo
   de lecturas lo avisa bajo su título. */
function Group({ ctx, title, titled = true, children }: { ctx?: ReadingContext; title: string; titled?: boolean; children: ReactNode }) {
  const grid = useFilasParejas();
  return (
    <section className="readings-group" aria-label={title}>
      <h2 className={titled ? "readings-heading" : "sr-only"}>{title}</h2>
      {ctx?.estimate && <p className="readings-estimate">{ctx.estimate}</p>}
      <div className="readings-grid" ref={grid}>{children}</div>
    </section>
  );
}

const money = (ctx: ReadingContext) => (minor: number) => formatMoney(minor, ctx.cur);
const pct = (value: number) => sharePercentLabel(value);
const cycleTransactions = (ctx: ReadingContext): DisplayTx[] => {
  const range = financialMonthRange(ctx.monthKey, ctx.doc.preferences.startDayOfMonth ?? 1);
  return displayTransactions(ctx.doc).filter((t) => t.currency === ctx.cur && isWithinRange(t.date, range));
};
/** «setiembre» este año, «setiembre 2025» si es otro. */
export const monthName = (monthKey: string) => monthKey.slice(0, 4) === todayISO().slice(0, 4) ? monthLabelLong(monthKey).replace(/\s+\d{4}$/, "") : monthLabelLong(monthKey);
/** «el ciclo de setiembre»: el «mes» de la app es el ciclo que declaras. */
export const cycleName = (monthKey: string) => `el ciclo mensual de ${monthName(monthKey)}`;
/** «Ciclo de setiembre · 25 ago. – 24 set.» */
const cycleDetail = (doc: ProfileDocument, monthKey: string) => {
  const range = financialMonthRange(monthKey, doc.preferences.startDayOfMonth ?? 1);
  return `Ciclo mensual de ${monthName(monthKey)}, del ${dayMonthLabel(range.startDate)} al ${dayMonthLabel(range.endDate)}`;
};
const lastWhere = <T,>(rows: readonly T[], keep: (row: T) => boolean): T | undefined => [...rows].reverse().find(keep);

/* Cada tarjeta dice qué ciclos lee (Gonzalo, 2026-12-13: con diciembre sin
   gastos, «Concentración del gasto» mostraba seis ciclos y parecía otro mes).
   Las que leen el ciclo elegido dicen «Ciclo de diciembre»; las que suman
   varios dicen «De julio a diciembre», contando desde el primer registro. */
export const periodoDe = (desde: string | undefined, hasta: string | undefined) => {
  if (!desde || !hasta) return undefined;
  if (desde === hasta) return `Ciclo de ${monthName(desde)}`;
  /* Si el tramo cruza el año, los dos meses llevan el suyo: «De agosto a enero 2027» se leía como si agosto fuera de 2027. */
  const nombre = desde.slice(0, 4) === hasta.slice(0, 4) ? monthName : monthLabelLong;
  return `De ${nombre(desde)} a ${nombre(hasta)}`;
};
const periodoDeFilas = (rows: readonly { month: string }[]) => periodoDe(rows[0]?.month, rows.at(-1)?.month);
const mesesEntre = (desde: string, hasta: string) =>
  (Number(hasta.slice(0, 4)) - Number(desde.slice(0, 4))) * 12 + Number(hasta.slice(5, 7)) - Number(desde.slice(5, 7));
/** Hasta `n` ciclos que terminan en el elegido, sin contar los anteriores al primer registro. */
export const ventanaDeCiclos = (doc: ProfileDocument, monthKey: string, n: number) => {
  const first = firstRecordMonth(doc);
  const desdeCompleto = monthKeyOf(addMonths(`${monthKey}-01`, -(n - 1)));
  const desde = first && first > desdeCompleto ? (first > monthKey ? monthKey : first) : desdeCompleto;
  const ciclos = mesesEntre(desde, monthKey) + 1;
  return { desde, hasta: monthKey, ciclos, periodo: periodoDe(desde, monthKey)! };
};
/** Los ciclos ya cerrados de esa ventana: los que leen los promedios por semana o por día. */
const ciclosCerrados = (doc: ProfileDocument, monthKey: string, n: number, today: string) => {
  const { desde, ciclos } = ventanaDeCiclos(doc, monthKey, n);
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  return Array.from({ length: ciclos }, (_, i) => monthKeyOf(addMonths(`${desde}-01`, i)))
    .filter((month) => financialMonthRange(month, startDay).endDate < today && isCompleteCycle(doc, month));
};
const periodoCerrados = (months: string[]) => {
  const p = periodoDe(months[0], months.at(-1));
  return p ? (months.length === 1 ? `${p} (cerrado)` : `Ciclos cerrados: ${p.charAt(0).toLowerCase()}${p.slice(1)}`) : undefined;
};
/** Sin ciclos completos, las series leen el elegido con lo que lleva. */
const parcial = (ctx: ReadingContext, n = 12) => readableCycles(ctx.doc, ctx.monthKey, n, ctx.today).partial;
/** «En diciembre, hasta hoy» o, si ya cerró, «En octubre, con registros incompletos». */
const enParcial = (ctx: ReadingContext) => `En ${cycleName(ctx.monthKey)}, ${momento(ctx) === "actual" ? "hasta hoy" : "con registros incompletos"}`;
export const delCiclo = (ctx: ReadingContext) => `${periodoDe(ctx.monthKey, ctx.monthKey)}${hasMissingRecords(ctx.doc, ctx.monthKey) ? ", con registros incompletos" : ""}`;
/** El ciclo elegido, frente a hoy: uno cerrado no se cuenta en presente. */
const momento = (ctx: ReadingContext): "pasado" | "actual" | "futuro" => {
  const range = financialMonthRange(ctx.monthKey, ctx.doc.preferences.startDayOfMonth ?? 1);
  return range.endDate < ctx.today ? "pasado" : range.startDate > ctx.today ? "futuro" : "actual";
};
const capitalizar = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

// ---- Movimientos › Todos: el flujo ----------------------------------------------------

function CashRouteReading({ ctx, balanceDoc }: { ctx: ReadingContext;
  /** El saldo sale de los movimientos enteros: una cuota no mueve la cuenta. */
  balanceDoc: ProfileDocument }) {
  const [horizon, setHorizon] = useState<TrendHorizon>("month");
  const [table, setTable] = useState(false);
  const m = money(ctx);
  const window = displayTrendWindow(ctx.doc, ctx.monthKey, horizon, undefined, ctx.cur);
  const points = window.points;
  const cash = cashTrajectory(balanceDoc, ctx.monthKey, ctx.cur);
  const income = points.reduce((s, p) => s + p.income, 0);
  const expense = points.reduce((s, p) => s + p.expense, 0);
  const margin = income - expense;
  const periodo = horizon === "month" ? delCiclo(ctx) : periodoDe(monthKeyOf(addMonths(`${ctx.monthKey}-01`, horizon === "semester" ? -5 : -11)), ctx.monthKey);
  const span = horizon === "semester" ? "el semestre" : "el año";
  const conclusion = `En ${span} ingresaron ${m(Math.round(income * 100))} y se gastaron ${m(Math.round(expense * 100))}: un margen de ${margin < 0 ? "−" : ""}${m(Math.round(Math.abs(margin) * 100))}.`;
  const cumulative = points.reduce<number[]>((series, p) => { series.push((series.at(-1) ?? 0) + p.income - p.expense); return series; }, []);
  const grain = window.grain === "day" ? "día" : "ciclo";
  /* Un ciclo abierto todavía no tiene margen: se dice el cierre previsto, con la
     misma cuenta de Resumen, y de qué está hecho. En la casa lo previsto depende de los aportes. */
  const current = horizon === "month" && momento(ctx) === "actual";
  const closing = useMemo(() => {
    if (ctx.shared || !current) return undefined;
    const row = analysisSummary(ctx.doc, ctx.monthKey, ctx.cur, ctx.today, ctx.houseDues).balances.at(-1);
    return row?.projected && row.incomeMinor > 0 ? row : undefined;
  }, [ctx, current]);
  const cut = `Al ${dayMonthLabel(ctx.today)}`;
  const [incomeMinor, expenseMinor] = [Math.round(income * 100), Math.round(expense * 100)];
  const closingRows = closing ? [
    { label: "Ingreso registrado", when: cut, minor: incomeMinor },
    { label: closing.usualIncome ? "Ingreso habitual" : "Ingreso previsto", when: "Por confirmar", minor: closing.incomeMinor - incomeMinor, ahead: true },
    { label: "Gasto registrado", when: cut, minor: -expenseMinor },
    { label: "Gasto previsto", when: `Al ${dayMonthLabel(financialMonthRange(ctx.monthKey, ctx.doc.preferences.startDayOfMonth ?? 1).endDate)}`, minor: expenseMinor - closing.expenseMinor, ahead: true }
  ].filter((row) => row.minor !== 0) : [];
  const controls = {
    action: <TrendRangeControl value={horizon} onChange={setHorizon} />,
    note: <button type="button" className="button-secondary chart-note-action" onClick={() => setTable(true)}>Ver {grain} a {grain}</button>
  };
  /* El ciclo en curso se lee en el margen: junto al saldo, el gasto era una línea
     plana (Gonzalo, 2026-12-23). */
  return (
    <>
      {horizon !== "month" && <ChartPanel className="reading-wide" title="Ingresos y gastos" periodo={periodo} conclusion={conclusion} {...controls}>
        <LineDuo unit={ctx.unit} a={points.map((p) => p.income)} b={points.map((p) => p.expense)} labels={points.map((p) => p.month)} aLabel="Ingresos" bLabel="Gastos" />
      </ChartPanel>}
      <ChartPanel {...(horizon === "month" ? { className: "reading-wide", ...controls } : {})} title={horizon === "month" ? "Margen acumulado del ciclo mensual" : "Margen acumulado"} periodo={periodo}
        conclusion={horizon === "month" && momento(ctx) === "futuro" ? "Este ciclo aún no empieza."
          : closing ? `${closing.savedMinor >= 0 ? "Ahorro proyectado al cierre" : "Faltante proyectado al cierre"}: ${m(Math.abs(closing.savedMinor))}.`
          : current && income === 0 && expense > 0 ? `Gasto registrado al ${dayMonthLabel(ctx.today).replace(/\.$/, "")}: ${m(expenseMinor)}.`
          : current && (income || expense) ? `Al ${dayMonthLabel(ctx.today)}, el margen del ciclo es de ${margin >= 0 ? "" : "−"}${m(Math.abs(incomeMinor - expenseMinor))}.`
          : income || expense ? `El margen ${horizon === "month" ? "del ciclo" : `de ${span}`} ${horizon === "month" && momento(ctx) === "pasado" ? "fue" : "es"} de ${margin >= 0 ? "" : "−"}${m(Math.round(Math.abs(margin) * 100))}.` : "Sin movimientos en el periodo."}>
        {closingRows.length > 0 && <dl className="flow-closing">{closingRows.map((row) => <div key={row.label} className={row.ahead ? "is-ahead" : undefined}><dt>{row.label}<small>{row.when}</small></dt><dd>{row.minor > 0 ? "+" : "−"}{m(Math.abs(row.minor))}</dd></div>)}</dl>}
        {/* El primer día del ciclo tiene un solo punto: no hay evolución que dibujar. */}
        {(horizon !== "month" || cumulative.length > 1) && <AreaChart unit={ctx.unit} values={cumulative} labels={points.map((p) => p.month)} label={horizon === "month" ? "Saldo acumulado por día" : "Margen acumulado"}
          color={margin < 0 ? "var(--color-data-outflow)" : "var(--color-data-inicio)"} curve={horizon === "month" ? "step" : "smooth"} />}
      </ChartPanel>
      <DetailSheet open={table} title={horizon === "month" ? "Día a día" : "Ciclo a ciclo"} onClose={() => setTable(false)}>
        <AnalysisExactTable ariaLabel={`Ingresos, gastos y ${horizon === "month" ? "saldo" : "margen"} por ${grain}`} periodLabel={window.grain === "day" ? "Día" : "Mes"} resultLabel={horizon === "month" ? "Saldo" : "Margen"}
          rows={points.map((p, index) => {
            const result = horizon === "month" ? (cash.points[index]?.liquidBalanceMinor ?? 0) / 100 : p.income - p.expense;
            const f = (v: number) => formatMoney(Math.round(v * 100), ctx.cur);
            return { id: p.detail ?? p.month, period: p.detail ?? p.month, income: p.income ? f(p.income) : "—", outflow: p.expense ? f(p.expense) : "—", result: p.income || p.expense || result ? f(result) : "—", negative: result < 0, empty: !p.income && !p.expense && !result };
          })} />
      </DetailSheet>
    </>
  );
}

function MarginReadings({ ctx }: { ctx: ReadingContext }) {
  const m = money(ctx);
  const history = sinceFirstRecord(ctx.doc, monthlyMarginTrend(ctx.doc, ctx.monthKey, 12, ctx.cur, ctx.today));
  const known = history.filter((p) => p.marginMinor != null);
  const best = known.reduce<(typeof known)[number] | undefined>((top, p) => (!top || p.marginMinor! > top.marginMinor! ? p : top), undefined);
  const positive = known.filter((p) => p.marginMinor! > 0).length;
  const partial = parcial(ctx);
  const lastRate = lastWhere(history, (p) => p.marginPercent != null);
  return (
    <>
      <ChartPanel title="Margen por ciclo mensual" periodo={partial ? delCiclo(ctx) : periodoDeFilas(history)} conclusion={partial && best ? `${enParcial(ctx)}, el margen es de ${best.marginMinor! < 0 ? "−" : ""}${m(Math.abs(best.marginMinor!))}.` : known.length === 1 && best
        /* Con un solo ciclo, «positivo en 1 de 1 ciclos» y «el mayor» no dicen nada:
           se dice el margen de ese ciclo. */
        ? `En ${cycleName(best.month)}, el único ciclo completo, el margen fue ${best.marginMinor! >= 0 ? "de" : "negativo:"} ${m(best.marginMinor!)}.`
        : known.length && best ? `El margen fue positivo en ${positive} de ${known.length} ciclos. El mayor fue de ${m(best.marginMinor!)}, en ${cycleName(best.month)}.` : "Aún no hay ingresos ni gastos en este ciclo."}
        note="Ingreso menos gasto registrado.">
        <MarginHistoryChart unit={ctx.unit} values={history.map((p) => p.marginMinor == null ? null : p.marginMinor / 100)} labels={history.map((p) => monthLabelShort(p.month))}
          incomeLabels={history.map((p) => p.incomeMinor == null ? "—" : m(p.incomeMinor))} expenseLabels={history.map((p) => p.expenseMinor == null ? "—" : m(p.expenseMinor))} />
      </ChartPanel>
      <ChartPanel title="Margen sobre el ingreso" periodo={partial ? delCiclo(ctx) : periodoDeFilas(history)} conclusion={lastRate ? lastRate.marginPercent! < 0
        ? `En ${cycleName(lastRate.month)} gastaste ${m(Math.abs(lastRate.marginMinor!))} más de lo que ingresó.`
        : partial ? `${enParcial(ctx)}, el margen es el ${pct(lastRate.marginPercent!)} del ingreso.` : `En ${cycleName(lastRate.month)}, el margen fue el ${pct(lastRate.marginPercent!)} del ingreso.` : "Aún no hay ingresos en este ciclo."}
        note={partial ? undefined : "Solo ciclos completos con ingreso."}>
        <MarginRateChart values={history.map((p) => p.marginPercent)} labels={history.map((p) => monthLabelShort(p.month))} />
      </ChartPanel>
    </>
  );
}

function WeeklyFlowReading({ ctx }: { ctx: ReadingContext }) {
  const m = money(ctx);
  const weeks = weeklyCashFlowProfile(ctx.doc, ctx.monthKey, 6, ctx.cur, ctx.today);
  // Los mismos ciclos que promedia el gráfico: cerrados y con movimientos en esta moneda.
  const cerrados = observedCompletedCycles(ctx.doc, ctx.monthKey, 6, ctx.cur, ctx.today).map((c) => c.month);
  const partial = parcial(ctx, 6);
  const peak = weeks.reduce<(typeof weeks)[number] | undefined>((top, w) => (!top || w.averageExpenseMinor > top.averageExpenseMinor ? w : top), undefined);
  return (
    <ChartPanel title="Ingresos y gastos por semana del ciclo" periodo={partial ? delCiclo(ctx) : periodoCerrados(cerrados)} conclusion={peak && peak.averageExpenseMinor > 0 ? `La semana ${peak.weekIndex + 1} del ciclo es la de más gasto: ${m(peak.averageExpenseMinor)}${partial ? "" : " en promedio"}.` : "Aún no hay gastos en este ciclo."}
      note={`${partial ? "" : "Promedio de ciclos completos. "}La semana 5 reúne los días después del 28.`}>
      <BarDuo unit={ctx.unit} a={weeks.map((w) => w.averageIncomeMinor / 100)} b={weeks.map((w) => w.averageExpenseMinor / 100)} labels={weeks.map((w) => `S${w.weekIndex + 1}`)}
        aLabel={partial ? "Ingresos" : "Ingreso promedio"} bLabel={partial ? "Gastos" : "Gasto promedio"} aColor="var(--color-data-income)" bColor="var(--color-data-outflow)" aClass="lg-weekly-income" bClass="lg-weekly-expense" />
    </ChartPanel>
  );
}

// ---- Movimientos › Gastos -----------------------------------------------------------

/* Cada categoría abre sus gastos, como en Inicio (2026-12-23): la lectura decía
   cuánto y para saber en qué había que ir a Movimientos y filtrar. */
/** Una categoría por dentro: sus gastos, qué explica el ciclo y el límite de su grupo. */
export function CategorySheet({ ctx, openId, onClose, onEdit, onNotify }: { ctx: ReadingContext; openId: string | null; onClose: () => void; onEdit?: (transaction: DisplayTx) => void; onNotify?: (message: string) => void }) {
  const [step, setStep] = useState<"expenses" | "limit">("expenses");
  useEffect(() => { setStep("expenses"); }, [openId]);
  const name = ctx.categories.find((category) => category.id === openId)?.name ?? "Sin categoría";
  const groupId = ctx.book.categories.find((category) => category.id === openId)?.groupId;
  const group = ctx.book.categoryGroups.find((candidate) => candidate.id === groupId);
  const current = momento(ctx) === "actual";
  const day = current ? ctx.today : financialMonthRange(ctx.monthKey, ctx.doc.preferences.startDayOfMonth ?? 1).endDate;
  /* Del libro guardado, no del convertido: estos movimientos se abren para
     editar, y un gasto de US$ 10 leído como S/ 37 se guardaría como US$ 37. */
  const transactions = useMemo(() => (openId ? displayTransactions(ctx.book) : []), [openId, ctx.book]);
  return (
    <DetailSheet open={openId != null} title={!openId ? "Gastos" : step === "limit" ? `Límite de ${group?.name ?? name}` : name} onClose={onClose}
      action={step === "limit" ? <button type="button" className="button-secondary limit-back" onClick={() => setStep("expenses")}>Ver gastos</button> : undefined}>
      {openId && (step === "limit" && group
        ? <GroupLimitForm doc={ctx.book} readDoc={ctx.doc} groupId={group.id} currency={ctx.cur} today={ctx.today} onDone={(message) => { setStep("expenses"); onNotify?.(message); }} />
        : <CategoryExpenses doc={ctx.book} readDoc={ctx.doc} categoryId={openId} currency={ctx.cur} today={day} transactions={transactions}
            insight={<CategoryInsightBlocks doc={ctx.doc} categoryId={openId} monthKey={ctx.monthKey} currency={ctx.cur} today={ctx.today} />}
            onEdit={onEdit ? (transaction) => { onClose(); onEdit(transaction); } : undefined} onLimit={current ? () => setStep("limit") : undefined} />)}
    </DetailSheet>
  );
}

function CompositionReading({ ctx, onEdit, onNotify }: { ctx: ReadingContext; onEdit?: (transaction: DisplayTx) => void; onNotify?: (message: string) => void }) {
  const m = money(ctx);
  const [openId, setOpenId] = useState<string | null>(null);
  /* X2: la misma respuesta que la lectura por categoría —sin lo adelantado para
     la casa y con lo dividido repartido—, en céntimos y no sumando filas. */
  const rows = composicionDelGasto(ctx.doc, ctx.monthKey, ctx.cur, ctx.today)
    .filter((row) => row.amountMinor > 0).sort((a, b) => b.amountMinor - a.amountMinor);
  const category = new Map(ctx.doc.categories.map((c) => [c.id, c]));
  const named = new Map(ctx.categories.map((c) => [c.id, c]));
  const nameOf = (id: string) => named.get(id)?.name ?? "Sin categoría";
  const colorOf = (id: string) => { const own = category.get(id); return own ? subcategoryColor(own, ctx.doc.categoryGroups) : "var(--color-data-other)"; };
  const total = rows.reduce((sum, row) => sum + row.amountMinor, 0);
  const ajustes = balanceAdjustments(ctx.doc, ctx.monthKey, ctx.cur);
  const share = (minor: number) => (total > 0 ? (minor / total) * 100 : 0);
  const top = rows[0];
  // Una categoría que sólo tuvo devoluciones no cabe en la barra, pero sí cambia el total del ciclo.
  const returned = categoryReading(ctx.doc, ctx.monthKey, "expense", ctx.cur, ctx.today).rows.filter((row) => row.amountMinor < 0)
    .map((row) => `${nameOf(row.id)} (${m(-row.amountMinor)})`);
  const known = new Set(ctx.book.categories.filter((c) => c.deletedAt == null).map((c) => c.id));
  return (
    <>
      <ChartPanel title="Gasto por subcategoría" note={returned.length ? `Excluye subcategorías con más devoluciones que gastos: ${returned.join(", ")}.` : undefined} periodo={delCiclo(ctx)}
        conclusion={top ? `${nameOf(top.id)} representa el ${pct(share(top.amountMinor))} del gasto del ciclo.` : "Sin gastos en este ciclo."}>
        {rows.length === 0 ? <div className="chart-empty">Sin gastos en este ciclo.</div> : <div className="category-share">
          <p className="category-share-total"><span>Total</span> <strong><Cifra texto={m(total)} /></strong></p>
          <span className="personal-stack" role="img" aria-label={rows.map((row) => `${nameOf(row.id)} ${pct(share(row.amountMinor))}`).join(", ")}>
            {stackByColor(rows, (row) => colorOf(row.id), (row) => row.amountMinor).map((row) => <i key={row.id} style={{ width: `${share(row.amountMinor)}%`, background: colorOf(row.id) }} />)}
          </span>
          <ul className="category-share-rows">
            {rows.map((row) => {
              const inside = <>
                <span className="concentration-rank is-glyph" style={{ "--tono": colorOf(row.id) } as CSSProperties} aria-hidden="true"><Glifo emoji={category.get(row.id)?.emoji} fallback={<MarcaCategoria color={colorOf(row.id)} />} /></span>
                <span>{nameOf(row.id)}</span>
                <b>{m(row.amountMinor)}</b>
                <small>{pct(share(row.amountMinor))}</small>
              </>;
              return <li key={row.id}>{known.has(row.id)
                ? <button type="button" className="category-share-row" aria-haspopup="dialog" onClick={() => setOpenId(row.id)}>{inside}<IconOpen size={14} aria-hidden="true" /></button>
                : <div className="category-share-row">{inside}</div>}</li>;
            })}
          </ul>
        </div>}
        {ajustes.count > 0 && <p className="ajustes-del-ciclo"><span>Ajustes de saldo<small>{ajustes.count === 1 ? "1 ajuste" : `${ajustes.count} ajustes`}, fuera del total</small></span><strong>{ajustes.netMinor < 0 ? "−" : ajustes.netMinor > 0 ? "+" : ""}{m(Math.abs(ajustes.netMinor))}</strong></p>}
      </ChartPanel>
      <CategorySheet ctx={ctx} openId={openId} onClose={() => setOpenId(null)} onEdit={onEdit} onNotify={onNotify} />
    </>
  );
}

function ConcentrationReading({ ctx }: { ctx: ReadingContext }) {
  const m = money(ctx);
  const v = ventanaDeCiclos(ctx.doc, ctx.monthKey, 6);
  const rows = categoryConcentration(ctx.doc, ctx.monthKey, v.ciclos, ctx.cur);
  const names = new Map(ctx.categories.map((c) => [c.id, c.name]));
  const colors = new Map(ctx.categories.map((c) => [c.id, c.color]));
  const named = rows.filter((r) => r.categoryId !== "__other__").length;
  const k = Math.min(3, named);
  /* Con el ciclo elegido sin gastos, lo dice primero: lo de abajo es de los anteriores. */
  const elegidoVacio = v.ciclos > 1 && k > 0 && categoryConcentration(ctx.doc, ctx.monthKey, 1, ctx.cur).length === 0;
  const enCurso = financialMonthRange(ctx.monthKey, ctx.doc.preferences.startDayOfMonth ?? 1).endDate >= ctx.today;
  const aviso = elegidoVacio ? `${capitalizar(monthName(ctx.monthKey))} ${enCurso ? "aún no tiene" : "no tiene"} gastos. ` : "";
  const delTramo = v.ciclos === 1 ? "del ciclo"
    : elegidoVacio ? (v.ciclos === 2 ? "del ciclo anterior" : `de los ${v.ciclos - 1} ciclos anteriores`)
    : `de estos ${v.ciclos} ciclos`;
  return (
    <ChartPanel title="Concentración del gasto" periodo={v.periodo} conclusion={!k ? (v.ciclos === 1 ? "Sin gastos en este ciclo." : `Sin gastos en ${v.ciclos} ciclos.`) : aviso + (k === rows.length ? `Todo tu gasto ${delTramo} está en ${k === 1 ? "una subcategoría" : `${k} subcategorías`}.` : `${k === 1 ? "Tu primera subcategoría suma" : `Tus ${k} primeras subcategorías suman`} el ${pct(rows[k - 1].cumulativePercent)} del gasto ${delTramo}.`)}
      note={named < rows.length ? 'De mayor a menor. "Otros" agrupa el resto.' : "De mayor a menor."}>
      <CategoryConcentrationChart shares={rows.map((r) => r.sharePercent)} cumulative={rows.map((r) => r.cumulativePercent)}
        restAt={rows.findIndex((r) => r.categoryId === "__other__")}
        labels={rows.map((r) => r.categoryId === "__other__" ? "Otros" : names.get(r.categoryId) ?? "Subcategoría")} amountLabels={rows.map((r) => m(r.amountMinor))}
        colors={rows.map((r) => colors.get(r.categoryId))} glyphs={rows.map((r) => ctx.categories.find((c) => c.id === r.categoryId)?.emoji)} />
    </ChartPanel>
  );
}

function FixedVariableReading({ ctx }: { ctx: ReadingContext }) {
  const rows = sinceFirstRecord(ctx.doc, monthlyExpenseStructure(ctx.doc, ctx.monthKey, 6, ctx.cur));
  const last = lastWhere(rows, (r) => r.fixedMinor + r.flexibleMinor > 0);
  const total = last ? last.fixedMinor + last.flexibleMinor : 0;
  /* A un ciclo abierto aún le entran pagos: se lee «hasta hoy», junto al último cerrado. */
  const open = last != null && last.month === ctx.monthKey && momento(ctx) === "actual" && last.fixedMinor >= 0 && last.flexibleMinor >= 0;
  const closed = open ? lastWhere(rows, (r) => r.month < ctx.monthKey && r.fixedMinor + r.flexibleMinor > 0 && r.fixedMinor >= 0 && r.flexibleMinor >= 0 && isCompleteCycle(ctx.doc, r.month)) : undefined;
  /* Con más devoluciones que compras en un lado no hay partes de un total: el otro pasaba del 100 %. */
  const refunded = last && (last.fixedMinor < 0 || last.flexibleMinor < 0) ? (last.fixedMinor < 0 ? { name: "variables", other: "fijos", minor: last.flexibleMinor } : { name: "fijos", other: "variables", minor: last.fixedMinor }) : undefined;
  const fixedShare = (r: { fixedMinor: number; flexibleMinor: number }) => pct((r.fixedMinor / (r.fixedMinor + r.flexibleMinor)) * 100);
  return (
    <ChartPanel title="Gastos fijos y variables" periodo={periodoDeFilas(rows)} conclusion={!last ? `Sin gastos en ${cyclesLabel(rows.length)}.` : refunded ? `En ${cycleName(last.month)}, los gastos ${refunded.name} suman ${formatMoney(refunded.minor, ctx.cur)}. En los ${refunded.other} hubo más devoluciones que compras.` : open ? `En ${cycleName(last.month)}, hasta hoy, el ${fixedShare(last)} del gasto es fijo.${closed ? ` En ${cycleName(closed.month)}, al cierre, fue el ${fixedShare(closed)}.` : ""}` : last.fixedMinor === 0 ? `En ${cycleName(last.month)} todo tu gasto fue variable.` : last.flexibleMinor === 0 ? `En ${cycleName(last.month)} todo tu gasto fue fijo.` : `En ${cycleName(last.month)}, el ${pct((last.fixedMinor / total) * 100)} fue gasto fijo y el ${pct((last.flexibleMinor / total) * 100)}, variable.`}
      >
      <StackedBarDuo unit={ctx.unit} a={rows.map((r) => r.fixedMinor / 100)} b={rows.map((r) => r.flexibleMinor / 100)} labels={rows.map((r) => monthLabelShort(r.month))} />
    </ChartPanel>
  );
}

function DeviationReading({ ctx }: { ctx: ReadingContext }) {
  const m = money(ctx);
  const rows = sinceFirstRecord(ctx.doc, monthlySpendingDeviation(ctx.doc, ctx.monthKey, 12, ctx.cur, ctx.today));
  if (rows.filter((r) => r.expenseMinor != null).length < 2) return <WeekDeviationReading ctx={ctx} />;
  const far = rows.filter((r) => r.deviationMinor != null).reduce<(typeof rows)[number] | undefined>((top, r) => (!top || Math.abs(r.deviationMinor!) > Math.abs(top.deviationMinor!) ? r : top), undefined);
  return (
    <ChartPanel title="Desviación del gasto por ciclo mensual" periodo={periodoDeFilas(rows)} conclusion={far && far.deviationMinor ? `${capitalizar(monthName(far.month))} es el ciclo más alejado de tu promedio: ${m(Math.abs(far.deviationMinor))} por ${far.deviationMinor > 0 ? "encima" : "debajo"}.` : "Todos los ciclos completos coinciden con el promedio."}
      note="Sobre cero, gasto mayor que el promedio. Bajo cero, gasto menor.">
      <SpendingDeviationChart unit={ctx.unit} values={rows.map((r) => r.deviationMinor == null ? null : r.deviationMinor / 100)} labels={rows.map((r) => monthLabelShort(r.month))} />
    </ChartPanel>
  );
}

/** Con menos de dos ciclos completos no hay ciclos que comparar: se comparan
 *  las semanas ya terminadas del elegido. */
function WeekDeviationReading({ ctx }: { ctx: ReadingContext }) {
  const m = money(ctx);
  const range = financialMonthRange(ctx.monthKey, ctx.doc.preferences.startDayOfMonth ?? 1);
  const byDay = spendingByDay(ctx.doc, range, ctx.cur);
  const weeks = [0, 1, 2, 3].filter((week) => addDays(range.startDate, week * 7 + 6) < ctx.today)
    .map((week) => Math.round(Array.from({ length: 7 }, (_, day) => byDay.get(addDays(range.startDate, week * 7 + day)) ?? 0).reduce((sum, amount) => sum + amount, 0) * 100));
  const average = weeks.length ? Math.round(weeks.reduce((sum, amount) => sum + amount, 0) / weeks.length) : 0;
  const gaps = weeks.map((amount) => amount - average);
  const far = gaps.reduce((top, gap, index) => (Math.abs(gap) > Math.abs(gaps[top]!) ? index : top), 0);
  return (
    <ChartPanel title="Desviación del gasto por semana" periodo={delCiclo(ctx)} conclusion={weeks.length < 2 ? "Disponible desde la tercera semana del ciclo."
      : weeks.every((amount) => amount === 0) ? "Sin gastos en las semanas cerradas de este ciclo."
      : gaps[far] ? `La semana ${far + 1} es la más alejada del promedio de ${m(average)}: ${m(Math.abs(gaps[far]!))} por ${gaps[far]! > 0 ? "encima" : "debajo"}.` : `Cada semana suma lo mismo, ${m(average)}.`}
      note="Sobre cero, gasto mayor que el promedio. Bajo cero, gasto menor.">
      <SpendingDeviationChart unit={ctx.unit} values={weeks.length < 2 ? [] : gaps.map((gap) => gap / 100)} labels={gaps.map((_, index) => `S${index + 1}`)} />
    </ChartPanel>
  );
}

/* El mapa de calor por semana del ciclo pedía sumar cinco casillas para llegar a
   un día: el calendario muestra los días tal como fueron (2026-12-23). */
function CalendarReading({ ctx }: { ctx: ReadingContext }) {
  const m = money(ctx);
  const days = [...spendingByDay(ctx.doc, financialMonthRange(ctx.monthKey, ctx.doc.preferences.startDayOfMonth ?? 1), ctx.cur)].filter(([, amount]) => amount > 0);
  const top = days.reduce<(typeof days)[number] | undefined>((best, day) => (!best || day[1] > best[1] ? day : best), undefined);
  return (
    <ChartPanel className="reading-wide" title="Calendario de gastos" periodo={delCiclo(ctx)}
      conclusion={top ? `${days.length} ${days.length === 1 ? "día" : "días"} con gastos. El mayor, ${m(Math.round(top[1] * 100))} el ${dayMonthLabel(top[0]).replace(/\.$/, "")}.` : "Sin gastos en este ciclo."}>
      <FinancialCalendar expanded doc={ctx.doc} monthKey={ctx.monthKey} money={ctx.cur} />
    </ChartPanel>
  );
}

function SpendingDaysReading({ ctx }: { ctx: ReadingContext }) {
  const m = money(ctx);
  const v = ventanaDeCiclos(ctx.doc, ctx.monthKey, 6);
  const rows = spendingDayConcentration(ctx.doc, ctx.monthKey, v.ciclos, ctx.cur, 7, ctx.today);
  const days = rows.filter((r) => r.date !== "__other__");
  const top = days[0];
  // Dos días con el mismo monto no tienen un ganador.
  const tied = top ? days.filter((day) => day.amountMinor === top.amountMinor) : [];
  return (
    <ChartPanel title="Días de mayor gasto" periodo={v.periodo} conclusion={days.length >= 2 && tied.length > 1 ? `${tied.length} días comparten el mayor gasto en ${cyclesLabel(v.ciclos)}, con ${m(top.amountMinor)} cada uno.` : days.length >= 2 && top ? `El ${dayMonthLabel(top.date)} fue tu día de más gasto en ${cyclesLabel(v.ciclos)}: ${m(top.amountMinor)}, el ${pct(top.sharePercent)} del total.` : "Disponible con dos días de gasto."}>
      <CategoryConcentrationChart shares={rows.map((r) => r.sharePercent)} cumulative={rows.map((r) => r.cumulativePercent)}
        restAt={rows.findIndex((r) => r.date === "__other__")}
        labels={rows.map((r) => r.date === "__other__" ? "Otros días" : dayMonthLabel(r.date))} amountLabels={rows.map((r) => m(r.amountMinor))}
        colors={rows.map((r, i) => r.date === "__other__" ? "var(--color-data-other)" : DAY_COLORS[i % DAY_COLORS.length])}
        caption="Concentración del gasto por fecha" itemLabel="Fecha" description="Participación y participación acumulada del gasto por fecha." />
    </ChartPanel>
  );
}

function HourReading({ ctx }: { ctx: ReadingContext }) {
  const buckets = expensesByHour(ctx.doc, ctx.monthKey, ctx.cur);
  const bands = Array.from({ length: 8 }, (_, i) => buckets.slice(i * 3, i * 3 + 3).reduce((s, x) => s + x, 0));
  const peak = bands.indexOf(Math.max(...bands));
  const any = bands.some((b) => b > 0);
  return (
    /* «Se concentra» compara franjas: con una sola franja con gasto —un solo
       gasto con hora, por ejemplo— no hay concentración que afirmar. */
    <ChartPanel title="Gasto por franja horaria" periodo={delCiclo(ctx)} conclusion={!any ? "Los gastos de este ciclo no tienen hora registrada."
      : bands.filter((b) => b > 0).length === 1 ? `Todo el gasto con hora se registró entre las ${String(peak * 3).padStart(2, "0")}:00 y las ${String(peak * 3 + 3).padStart(2, "0")}:00.`
      : `El gasto se concentra entre las ${String(peak * 3).padStart(2, "0")}:00 y las ${String(peak * 3 + 3).padStart(2, "0")}:00.`}>
      <BarChart unit={ctx.unit} values={bands.map((b) => b / 100)} labels={bands.map((_, i) => `${String(i * 3).padStart(2, "0")}h`)} highlight={any ? peak : undefined} label="Gasto por franja horaria" color="var(--color-data-outflow)"
        emptyMessage="Los gastos de este ciclo no tienen hora registrada." />
      {any && <HourHeatMap buckets={buckets} currency={ctx.cur} />}
    </ChartPanel>
  );
}

function MediumReading({ ctx }: { ctx: ReadingContext }) {
  const m = money(ctx);
  const rows = spendingByMedium(ctx.doc, ctx.monthKey, ctx.cur);
  const positive = rows.filter((r) => r.amountMinor > 0);
  const total = positive.reduce((s, r) => s + r.amountMinor, 0);
  const refunds = Math.abs(rows.filter((r) => r.amountMinor < 0).reduce((s, r) => s + r.amountMinor, 0));
  const lead = positive[0];
  return (
    <ChartPanel title="Gasto por medio de pago" periodo={delCiclo(ctx)} conclusion={lead && total > 0 ? `${mediumKeyLabel(lead.key, lead.label)} representa el ${pct((lead.amountMinor / total) * 100)} del gasto del ciclo.` : "Sin gastos en este ciclo."}
      note={refunds > 0 ? `Excluye devoluciones por ${m(refunds)}.` : undefined}>
      <DonutKit label="Gasto por medio de pago" segments={positive.map((r, i) => ({ label: mediumKeyLabel(r.key, r.label), value: r.amountMinor / 100, color: KIT_MEDIUM_CHART_COLORS[i % KIT_MEDIUM_CHART_COLORS.length] }))} />
    </ChartPanel>
  );
}

/* Lo chico y repetido (estudio, 2026-10-03): 9 taxis fueron el 48 % de su
   gasto propio y los pasajes de S/ 1, la mayoría de las filas, pero ninguna
   lectura lo juntaba. Arriba, lo que más se repitió en el ciclo; abajo, por
   semana, las categorías del grupo de lo más repetido (en su caso, Moverme:
   Taxi frente a Transporte público). Mide: no sugiere cambiar nada. */
function RepeatedReading({ ctx }: { ctx: ReadingContext }) {
  const m = money(ctx);
  const startDay = ctx.doc.preferences.startDayOfMonth ?? 1;
  const range = financialMonthRange(ctx.monthKey, startDay);
  const until = ctx.today < range.endDate ? ctx.today : range.endDate;
  const repeated = repeatedExpenses(ctx.doc, range.startDate, until, ctx.cur).filter((entry) => entry.count >= 2).slice(0, 5);
  const categoryById = new Map(ctx.categories.map((category) => [category.id, category]));
  const items = repeated.map((entry) => {
    const category = categoryById.get(entry.categoryId);
    return { id: entry.label, label: entry.label, category: `${entry.count} veces`, emoji: category?.emoji, date: until, dateLabel: `${m(entry.medianMinor)} cada vez, ${category?.name ?? "Sin categoría"}`, amount: entry.totalMinor / 100 };
  });
  const top = repeated[0];
  const groupId = top ? ctx.doc.categories.find((category) => category.id === top.categoryId)?.groupId : undefined;
  const inGroup = groupId ? ctx.doc.categories.filter((category) => category.groupId === groupId && category.deletedAt == null) : [];
  const weeks = inGroup.length >= 2 ? weeklyCategorySpend(ctx.doc, range, inGroup.map((category) => category.id), ctx.cur).filter((week) => week.startDate <= until) : [];
  const pair = inGroup
    .map((category) => ({ category, total: weeks.reduce((sum, week) => sum + (week.byCategory[category.id]?.totalMinor ?? 0), 0), count: weeks.reduce((sum, week) => sum + (week.byCategory[category.id]?.count ?? 0), 0) }))
    .sort((a, b) => b.count - a.count || b.total - a.total)
    .slice(0, 2);
  const groupName = groupId ? ctx.doc.categoryGroups.find((group) => group.id === groupId)?.name : undefined;
  return (
    <>
      <ChartPanel title="Gastos más frecuentes" periodo={delCiclo(ctx)} conclusion={top
        ? `En el ciclo de ${monthName(ctx.monthKey)}, "${top.label}" se repitió ${top.count} veces: ${m(top.totalMinor)} en total.`
        : "Sin gastos repetidos en este ciclo."}
        note="Gastos variables con el mismo nombre, dos veces o más en el ciclo.">
        <TopPurchasesChart unit={ctx.unit} items={items}
          texts={{ frame: "Los gastos que más se repiten en el ciclo, con cuántas veces y su total.", caption: "Gastos más frecuentes", cols: ["Gasto", "Veces", "Monto típico y subcategoría", "Total"], empty: "Sin gastos repetidos en este ciclo." }} />
      </ChartPanel>
      {pair.length === 2 && pair[0].count > 0 && (
        <ChartPanel title={`${groupName ?? "Categoría más frecuente"} por semana`} periodo={delCiclo(ctx)}
          conclusion={`En el ciclo: ${pair.map((p) => `${p.category.name} ${p.count} ${p.count === 1 ? "vez" : "veces"} (${m(p.total)})`).join(" y ")}.`}
          note="Cada semana cuenta 7 días desde el inicio del ciclo.">
          <BarDuo unit={ctx.unit} a={weeks.map((week) => (week.byCategory[pair[0].category.id]?.totalMinor ?? 0) / 100)} b={weeks.map((week) => (week.byCategory[pair[1].category.id]?.totalMinor ?? 0) / 100)}
            labels={weeks.map((week) => `S${week.weekIndex + 1}`)} aLabel={pair[0].category.name} bLabel={pair[1].category.name}
            aColor="var(--color-data-outflow)" bColor="var(--color-data-leisure)" aClass="lg-weekly-expense" bClass="lg-fixed" />
        </ChartPanel>
      )}
    </>
  );
}

function PurchaseReadings({ ctx }: { ctx: ReadingContext }) {
  const m = money(ctx);
  const rows = sinceFirstRecord(ctx.doc, monthlyExpenseActivity(ctx.doc, ctx.monthKey, 12, ctx.cur, ctx.today));
  const last = lastWhere(rows, (r) => r.observed && r.purchaseCount > 0);
  /* Las compras del ciclo elegido, con nombre y categoría: lo que «Compras de
     mayor monto» dibuja. El umbral de 9 de cada 10 se calcula igual que en
     `monthlyExpenseActivity` (sin devoluciones). */
  const categoryById = new Map(ctx.categories.map((category) => [category.id, category]));
  const purchasesInCycle = cycleTransactions(ctx).filter((t) => t.type === "expense" && !t.refund);
  const sortedMinor = purchasesInCycle.map((t) => Math.round(t.amount * 100)).sort((a, b) => a - b);
  const p90Minor = sortedMinor.length ? sortedMinor[Math.max(0, Math.ceil(sortedMinor.length * 0.9) - 1)] : 0;
  const topPurchases = [...purchasesInCycle].sort((a, b) => b.amount - a.amount).slice(0, 5).map((t) => {
    const category = categoryById.get(t.categoryId);
    return { id: t.id, label: t.description || category?.name || "Compra", category: t.splits?.length ? "Repartida" : category?.name ?? "Sin categoría", emoji: t.splits?.length ? undefined : category?.emoji, date: t.date, dateLabel: dayMonthLabel(t.date), amount: t.amount };
  });
  const labels = rows.map((r) => monthLabelShort(r.month));
  const obs = <T,>(r: (typeof rows)[number], v: T) => (r.observed ? v : null);
  const refunds = rows.reduce((s, r) => s + (r.observed ? r.refundMinor : 0), 0);
  return (
    <>
      <ChartPanel title="Compras y días con gasto" periodo={periodoDeFilas(rows)} conclusion={last ? `En ${cycleName(last.month)} hiciste ${last.purchaseCount} ${last.purchaseCount === 1 ? "compra" : "compras"} en ${last.activeDays} ${last.activeDays === 1 ? "día" : "días"}.` : "Aún no hay compras registradas."}>
        <BarDuo a={rows.map((r) => obs(r, r.purchaseCount))} b={rows.map((r) => obs(r, r.activeDays))} labels={labels} aLabel="Compras" bLabel="Días con gasto" unit=""
          aColor="var(--color-data-outflow)" bColor="var(--color-data-leisure)" aClass="lg-weekly-expense" bClass="lg-fixed" />
      </ChartPanel>
      <ChartPanel title="Compra mediana y promedio" periodo={periodoDeFilas(rows)} conclusion={last ? (last.purchaseCount === 1 ? `En ${cycleName(last.month)} hubo una sola compra, de ${m(last.medianPurchaseMinor)}.` : `En ${cycleName(last.month)} la compra típica fue de ${m(last.medianPurchaseMinor)} y el promedio, de ${m(last.averagePurchaseMinor)}.`) : "Aún no hay compras registradas."}
        note="La mitad de las compras está por debajo de la mediana. El promedio sube con las compras grandes.">
        <BarDuo unit={ctx.unit} a={rows.map((r) => obs(r, r.averagePurchaseMinor / 100))} b={rows.map((r) => obs(r, r.medianPurchaseMinor / 100))} labels={labels} aLabel="Promedio" bLabel="Mediana"
          aColor="var(--color-data-outflow)" bColor="var(--color-data-inicio)" aClass="lg-weekly-expense" bClass="lg-plan" />
      </ChartPanel>
      {/* Sólo con devoluciones registradas (Gonzalo, 2026-09-26: «no devuelvo
          muchas cosas»): sin ellas el gráfico repetía las compras junto a una
          serie vacía. No se retira: aparece el ciclo en que haya una. */}
      {refunds > 0 && (
        <ChartPanel title="Compras y devoluciones" periodo={periodoDeFilas(rows)} conclusion={`Se registraron devoluciones por ${m(refunds)} en ${cyclesLabel(rows.length)}.`}>
          <BarDuo unit={ctx.unit} a={rows.map((r) => obs(r, r.grossPurchaseMinor / 100))} b={rows.map((r) => obs(r, r.refundMinor / 100))} labels={labels} aLabel="Compras" bLabel="Devuelto"
            aColor="var(--color-data-outflow)" bColor="var(--color-data-income)" aClass="lg-weekly-expense" bClass="lg-weekly-income" />
        </ChartPanel>
      )}
      <ChartPanel title="Compras de mayor monto" periodo={delCiclo(ctx)} conclusion={topPurchases.length === 0 ? "Aún no hay compras registradas en este ciclo."
          : topPurchases.length === 1 ? `En ${cycleName(ctx.monthKey)} hubo una sola compra: ${topPurchases[0].label}, ${m(Math.round(topPurchases[0].amount * 100))}.`
          : `La compra más alta del ciclo de ${monthName(ctx.monthKey)} fue ${topPurchases[0].label} (${topPurchases[0].category}), ${m(Math.round(topPurchases[0].amount * 100))}.${purchasesInCycle.length >= 3 && p90Minor < Math.round(topPurchases[0].amount * 100) ? ` 9 de cada 10 compras costaron ${m(p90Minor)} o menos.` : ""}`}
        note="Las cinco compras más altas del ciclo, de mayor a menor.">
        <TopPurchasesChart unit={ctx.unit} items={topPurchases} threshold={purchasesInCycle.length >= 3 ? p90Minor / 100 : undefined} />
      </ChartPanel>
    </>
  );
}

// ---- Movimientos › Ingresos ---------------------------------------------------------

function IncomeReadings({ ctx }: { ctx: ReadingContext }) {
  const m = money(ctx);
  const sources = incomeSourceConcentration(ctx.doc, ctx.monthKey, 12, ctx.cur);
  const sourceName = new Map(ctx.doc.incomeSources.map((s) => [s.id, s.name]));
  const topSource = sources.find((s) => s.sourceId !== "__other__");
  const structure = sinceFirstRecord(ctx.doc, monthlyIncomeStructure(ctx.doc, ctx.monthKey, 12, ctx.cur));
  const habitual = structure.reduce((s, p) => s + p.habitualMinor, 0);
  const extra = structure.reduce((s, p) => s + p.extraordinaryMinor, 0);
  const timing = incomeTimingProfile(ctx.doc, ctx.monthKey, 6, ctx.cur, ctx.today);
  const cerrados = ciclosCerrados(ctx.doc, ctx.monthKey, 6, ctx.today);
  const half = timing.find((p) => p.cumulativePercent >= 50);
  /* Lo fijo (lo que llegó confirmando un ingreso fijo) y lo variable, por
     ciclo. Las clases de inglés fueron el 22 % del ciclo y no se leían en
     ninguna parte (estudio, 2026-10-03). Sólo lo que ya entró. */
  const fixedVariable = sinceFirstRecord(ctx.doc, monthlyIncomeFixedVariable(ctx.doc, ctx.monthKey, 12, ctx.cur));
  const thisCycle = fixedVariable.at(-1);
  const cycleIncome = (thisCycle?.fixedMinor ?? 0) + (thisCycle?.variableMinor ?? 0);
  const variableDetail = (thisCycle?.variableBySource ?? []).slice(0, 3).map((part) => `${sourceName.get(part.sourceId) ?? "Otra fuente"} ${m(part.amountMinor)}`).join(", ");
  return (
    <>
      <ChartPanel title="Ingresos fijos y variables" periodo={periodoDeFilas(fixedVariable)} conclusion={cycleIncome > 0
        ? `En ${momento(ctx) === "actual" ? "este ciclo" : cycleName(ctx.monthKey)}, ${m(thisCycle!.fixedMinor)} fijo y ${m(thisCycle!.variableMinor)} variable (${pct((thisCycle!.variableMinor / cycleIncome) * 100)})${variableDetail ? `: ${variableDetail}` : ""}.`
        : "Aún no hay ingresos en este ciclo."}
        note="Fijo: ingresos registrados como fijos. Variable: el resto.">
        <StackedBarDuo unit={ctx.unit} a={fixedVariable.map((p) => p.fixedMinor / 100)} b={fixedVariable.map((p) => p.variableMinor / 100)} labels={fixedVariable.map((p) => monthLabelShort(p.month))}
          aLabel="Fijo" bLabel="Variable" aColor="var(--color-data-income)" bColor="var(--color-data-leisure)" aClass="lg-habitual" bClass="lg-extraordinary" />
      </ChartPanel>
      <ChartPanel title="Ingresos por fuente" periodo={periodoDeFilas(structure)} conclusion={topSource ? `${sourceName.get(topSource.sourceId) ?? "Tu fuente principal"} aporta el ${pct(topSource.sharePercent)} de tus ingresos de ${cyclesLabel(structure.length)}.` : "Aún no hay ingresos registrados."}>
        <CategoryConcentrationChart shares={sources.map((s) => s.sharePercent)} cumulative={sources.map((s) => s.cumulativePercent)}
          restAt={sources.findIndex((s) => s.sourceId === "__other__")}
          labels={sources.map((s) => s.sourceId === "__other__" ? "Otros" : sourceName.get(s.sourceId) ?? "Fuente")} amountLabels={sources.map((s) => m(s.amountMinor))}
          colors={sources.map((s, i) => s.sourceId === "__other__" ? "var(--color-data-other)" : SOURCE_COLORS[i % SOURCE_COLORS.length])}
          glyphs={sources.map((s) => ctx.doc.incomeSources.find((source) => source.id === s.sourceId)?.emoji)}
          caption="Concentración por fuente de ingreso" itemLabel="Fuente" description="Participación y participación acumulada del ingreso por fuente." shareLabel="Parte del ingreso" />
      </ChartPanel>
      <ChartPanel title="Ingresos habituales y extraordinarios" periodo={periodoDeFilas(structure)} conclusion={habitual + extra > 0 ? `En ${cyclesLabel(structure.length)}, el ${pct((habitual / (habitual + extra)) * 100)} de tus ingresos fue habitual.` : "Aún no hay ingresos registrados."}
        note="Extraordinario: ingresos marcados así al registrarlos.">
        <StackedBarDuo unit={ctx.unit} a={structure.map((p) => p.habitualMinor / 100)} b={structure.map((p) => p.extraordinaryMinor / 100)} labels={structure.map((p) => monthLabelShort(p.month))}
          aLabel="Habitual" bLabel="Extraordinario" aColor="var(--color-data-income)" bColor="var(--color-data-leisure)" aClass="lg-habitual" bClass="lg-extraordinary" />
      </ChartPanel>
      <ChartPanel title="Ingresos acumulados en el ciclo" periodo={parcial(ctx, 6) ? delCiclo(ctx) : periodoCerrados(cerrados)} conclusion={half ? parcial(ctx, 6) && momento(ctx) === "actual" ? `La mitad de lo recibido hasta hoy ya estaba en tus cuentas el día ${half.cycleDay} del ciclo.` : `Al día ${half.cycleDay} del ciclo ya se recibió la mitad de los ingresos.` : "Aún no hay ingresos en este ciclo."}
        note="El día 1 es el inicio de tu ciclo.">
        <IncomeTimingChart values={timing.map((p) => p.cumulativePercent)} labels={timing.map((p) => `Día ${p.cycleDay}`)} amountLabels={timing.map((p) => m(p.incomeMinor))} />
      </ChartPanel>
    </>
  );
}

/** Lo que Movimientos lee debajo de su lista, según la pestaña. */
const EXPENSE_VIEWS = [["categorias", "Categorías"], ["fechas", "Fechas"], ["compras", "Compras"]] as const;

/* Gastos tenía once gráficos seguidos: ocho pantallas de teléfono. Un selector
   muestra un grupo a la vez, y ninguno se retira (2026-12-23). */
function ExpenseReadings({ ctx, onEdit, onNotify }: { ctx: ReadingContext; onEdit?: (transaction: DisplayTx) => void; onNotify?: (message: string) => void }) {
  const [view, setView] = useState<(typeof EXPENSE_VIEWS)[number][0]>("categorias");
  const quotas = useQuotaContext(ctx);
  return (
    <div className="readings">
      <div className="house-seg readings-switch" role="group" aria-label="Lecturas del gasto">
        {EXPENSE_VIEWS.map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>)}
      </div>
      {view === "categorias" && <Group ctx={ctx} titled={false} title="Composición del gasto">
        <CompositionReading ctx={ctx} onEdit={onEdit} onNotify={onNotify} />
        <ConcentrationReading ctx={quotas} />
        <FixedVariableReading ctx={quotas} />
        <DeviationReading ctx={quotas} />
      </Group>}
      {view === "fechas" && <Group ctx={ctx} titled={false} title="Calendario del gasto">
        <CalendarReading ctx={ctx} />
        <SpendingDaysReading ctx={ctx} />
        <HourReading ctx={ctx} />
      </Group>}
      {view === "compras" && <Group ctx={ctx} titled={false} title="Hábitos de compra">
        <RepeatedReading ctx={ctx} />
        <MediumReading ctx={quotas} />
        <PurchaseReadings ctx={ctx} />
      </Group>}
    </div>
  );
}

/** Sin un solo registro los gráficos salían con ejes de 0 a 1 y tablas de ceros. */
const sinRegistros = (doc: ProfileDocument) => !doc.movements.some((movement) => movement.deletedAt == null);

const SinAnalisis = ({ detail }: { detail: string }) => (
  <div className="readings"><section className="house-card is-wide"><Vacio dibujo="barras" title="Sin análisis" detail={detail} /></section></div>
);

export function MovementReadings({ ctx, scope, onEdit, onNotify }: { ctx: ReadingContext; scope: "todos" | "gastos" | "ingresos"; onEdit?: (transaction: DisplayTx) => void; onNotify?: (message: string) => void }) {
  const quotas = useQuotaContext(ctx);
  if (sinRegistros(ctx.doc)) return <SinAnalisis detail={`Los gráficos se muestran al registrar ${scope === "ingresos" ? "un ingreso" : scope === "gastos" ? "un gasto" : "un ingreso o un gasto"}.`} />;
  if (scope === "ingresos") return <div className="readings"><Group ctx={ctx} title="Ingresos"><IncomeReadings ctx={ctx} /></Group></div>;
  if (scope === "gastos") return <ExpenseReadings ctx={ctx} onEdit={onEdit} onNotify={onNotify} />;
  return (
    <div className="readings">
      <Group ctx={ctx} title="Ingresos, gastos y saldo">
        <CashRouteReading ctx={quotas} balanceDoc={ctx.doc} />
        <MarginReadings ctx={quotas} />
        <WeeklyFlowReading ctx={quotas} />
      </Group>
    </div>
  );
}

// ---- Deudas › Evolución ---------------------------------------------------------------

export function DebtReadings({ ctx }: { ctx: ReadingContext }) {
  const m = money(ctx);
  /* Sólo desde la primera tarjeta o préstamo: antes no había deuda de cero,
     no había nada registrado, y la serie leía «subió» el día en que empezó. */
  const anchors = [...ctx.doc.creditCards, ...(ctx.doc.loans ?? []), ...juntasOf(ctx.doc).flatMap((junta) => { const on = juntaReading(ctx.doc, junta.id, ctx.today)?.receivedOn; return on ? [{ deletedAt: undefined, openingAsOf: on }] : []; })].filter((item) => item.deletedAt == null).map((item) => financialMonthKeyOf(item.openingAsOf, ctx.doc.preferences.startDayOfMonth ?? 1)).sort();
  const flow = monthlyCardFlow(ctx.doc, ctx.monthKey, 12, ctx.cur, ctx.today).filter((p) => !anchors.length || p.month >= anchors[0]);
  const first = flow[0]?.totalDebtMinor ?? 0;
  const last = flow.at(-1)?.totalDebtMinor ?? 0;
  // Una deuda que nació y se pagó entre los dos extremos también existió.
  const peak = flow.reduce<(typeof flow)[number] | undefined>((top, p) => (!top || p.totalDebtMinor > top.totalDebtMinor ? p : top), undefined);
  const charges = flow.reduce((s, p) => s + p.chargesMinor, 0);
  const payments = flow.reduce((s, p) => s + p.paymentsMinor, 0);
  const cards = cardViews(ctx.doc, ctx.today);
  const cierre = momento(ctx) === "pasado" ? `al cierre de ${monthName(ctx.monthKey)} era` : "hoy es";
  const busiest = cards.filter((c) => c.utilizationPercent != null).sort((a, b) => (b.utilizationPercent ?? 0) - (a.utilizationPercent ?? 0))[0];
  if (!anchors.length) return (
    <section className="house-card">
      <Vacio dibujo="tarjeta" title="Sin deudas" detail="El saldo y los pagos de cada tarjeta y préstamo se muestran aquí." />
    </section>
  );
  return (
    <div className="domain-view readings" id="credit-panel" role="tabpanel" aria-label="Evolución de la deuda">
      <Group ctx={ctx} title="Evolución de la deuda">
        <ChartPanel className="reading-wide" title="Deuda total por ciclo mensual" periodo={periodoDeFilas(flow)} conclusion={!anchors.length || !peak || peak.totalDebtMinor === 0 ? "No hay deuda registrada."
          : first === 0 && last === 0 ? `${momento(ctx) === "pasado" ? `Al cierre de ${monthName(ctx.monthKey)} no había deuda` : "Hoy no tienes deuda"}. El máximo fue ${m(peak.totalDebtMinor)}, en ${cycleName(peak.month)}.`
          : flow.length < 2 ? `Tu deuda es de ${m(last)}. Primer ciclo registrado: ${flow[0] ? cycleName(flow[0].month) : "este ciclo"}.` : last === first ? `Tu deuda es la misma que en ${cycleName(flow[0].month)}: ${m(last)}.` : `Tu deuda ${last > first ? "subió" : "bajó"} ${m(Math.abs(last - first))} desde ${cycleName(flow[0].month)}, ${cierre} ${m(last)}.`}
          note="Tarjetas, préstamos y juntas al cierre de cada ciclo. El ciclo actual se mide a hoy.">
          <AreaChart unit={ctx.unit} values={flow.map((p) => p.totalDebtMinor / 100)} labels={flow.map((p) => monthLabelShort(p.month))} label="Deuda total" color="var(--color-data-outflow)" curve="step" />
        </ChartPanel>
        <ChartPanel title="Consumos frente a pagos" periodo={periodoDeFilas(flow)} conclusion={charges || payments ? `Desde ${flow[0] ? cycleName(flow[0].month) : "este ciclo"}, los consumos con tarjeta suman ${m(charges)} y los pagos de deuda, ${m(payments)}.` : "No hay consumos ni pagos registrados en estos meses."}
          note="No incluye la deuda inicial de las tarjetas.">
          <BarDuo unit={ctx.unit} a={flow.map((p) => p.chargesMinor / 100)} b={flow.map((p) => p.paymentsMinor / 100)} labels={flow.map((p) => monthLabelShort(p.month))}
            aLabel="Consumos" bLabel="Pagos" aColor="var(--color-data-outflow)" bColor="var(--color-data-income)" aClass="lg-weekly-expense" bClass="lg-weekly-income" />
        </ChartPanel>
        {cards.length > 0 && (
          <ChartPanel title="Uso de la línea de crédito" conclusion={busiest ? `${busiest.name} usa el ${busiest.utilizationPercent}% de su línea.` : cards.every((c) => c.limitMinor <= 0) ? "Sin línea de crédito registrada." : "Sin tipo de cambio para comparar las líneas."}>
            <DebtUtilizationChart values={cards.map((c) => c.utilizationPercent)} labels={cards.map((c) => c.name)}
              debtLabels={cards.map((c) => c.lineDebtMinor == null ? "Sin tipo de cambio" : formatMoney(c.lineDebtMinor, c.lineCurrency))} limitLabels={cards.map((c) => c.limitMinor > 0 ? c.limitLabel : "Sin registrar")} />
          </ChartPanel>
        )}
      </Group>
    </div>
  );
}

// ---- Cuentas -------------------------------------------------------------------------

/* «12 ciclos» estaba escrito a mano en los titulares, y desde que las series
   empiezan en el primer registro contaba ciclos que el gráfico ya no muestra
   («devoluciones… en 12 ciclos» bajo seis barras). */
const cyclesLabel = (n: number) => `${n} ${n === 1 ? "ciclo" : "ciclos"}`;

/* El ciclo del primer registro del libro: el movimiento más antiguo o el
   saldo de apertura más antiguo de una cuenta. Las series de 12 ciclos de
   Movimientos, Plan y Metas empiezan ahí: antes el eje repartía doce meses
   —«oct. nov. dic. ene.feb.mar.abr.»— sobre datos que empezaban en mayo, y
   las etiquetas se montaban unas sobre otras. */
const firstRecordMonth = (doc: ProfileDocument): string | undefined => {
  const dates = [
    ...doc.movements.filter((m) => m.deletedAt == null).map((m) => m.date),
    ...doc.accounts.filter((a) => a.deletedAt == null).map((a) => a.openingAsOf)
  ].filter(Boolean).sort();
  return dates[0] ? financialMonthKeyOf(dates[0], doc.preferences.startDayOfMonth ?? 1) : undefined;
};
const sinceFirstRecord = <T extends { month: string }>(doc: ProfileDocument, points: T[]): T[] => {
  const first = firstRecordMonth(doc);
  const kept = first ? points.filter((p) => p.month >= first) : points;
  return kept.length ? kept : points;
};

/* Una ventana de 12 ciclos empieza donde empiezan los datos, no antes: con
   registros desde abril, los seis gráficos de Cuentas dibujaban oct.→mar.
   vacíos y la mitad de cada uno era aire. Si nada tiene datos, se queda
   entera y el gráfico dice que no hay nada. */
const fromFirst = <T,>(points: T[], has: (p: T) => boolean): T[] => {
  const start = points.findIndex(has);
  return start > 0 ? points.slice(start) : points;
};

export function AccountReadings({ ctx }: { ctx: ReadingContext }) {
  const m = money(ctx);
  // U7: tres recorridos de 12 meses del libro entero; sólo cambian con sus entradas.
  const worthTrend = useMemo(() => netWorthCompositionTrend(ctx.doc, ctx.monthKey, 12, ctx.cur, ctx.today), [ctx.doc, ctx.monthKey, ctx.cur, ctx.today]);
  const coverageTrend = useMemo(() => expenseCoverageTrend(ctx.doc, ctx.monthKey, 12, ctx.cur, ctx.today), [ctx.doc, ctx.monthKey, ctx.cur, ctx.today]);
  const lowPoints = useMemo(() => monthlyCashLowPoints(ctx.doc, ctx.monthKey, 12, ctx.cur, ctx.today), [ctx.doc, ctx.monthKey, ctx.cur, ctx.today]);
  const worth = fromFirst(worthTrend, (p) => p.observed);
  const seen = worth.filter((p) => p.observed);
  const coverage = fromFirst(coverageTrend, (p) => p.coverageMonths != null);
  const nowCoverage = coverage.at(-1)?.coverageMonths;
  const lowSeen = lowPoints.filter((p) => p.observed);
  const lowest = lowSeen.reduce<(typeof lowSeen)[number] | undefined>((top, p) => (!top || p.minimumMinor < top.minimumMinor ? p : top), undefined);
  const deepest = lowSeen.reduce<(typeof lowSeen)[number] | undefined>((top, p) => (!top || p.maxDrawdownMinor > top.maxDrawdownMinor ? p : top), undefined);
  if (sinRegistros(ctx.doc) && seen.every((p) => p.holdingsMinor === 0 && p.debtMinor === 0)) return <SinAnalisis detail="Los gráficos se muestran al registrar un saldo, una deuda o un movimiento." />;
  const worthDelta = seen.length > 1 ? seen.at(-1)!.netWorthMinor - seen[0].netWorthMinor : 0;
  return (
    <div className="readings">
      <Group ctx={ctx} title={ctx.shared ? "Evolución de la cuenta común" : "Evolución del saldo"}>
        {!ctx.shared && (
          <ChartPanel className="reading-wide" title="Patrimonio neto" periodo={periodoDeFilas(worth)} conclusion={seen.length > 1 && worthDelta === 0 ? `Tu patrimonio es el mismo que en ${cycleName(seen[0].month)}: ${m(seen[0].netWorthMinor)}.` : seen.length > 1 ? `Tu patrimonio ${worthDelta > 0 ? "subió" : "bajó"} ${m(Math.abs(worthDelta))} en ${seen.length - 1} ${seen.length - 1 === 1 ? "ciclo" : "ciclos"}.` : "Disponible con dos ciclos registrados."}>
            <NetWorthHistoryChart unit={ctx.unit} holdings={worth.map((p) => p.observed ? p.holdingsMinor / 100 : null)} debt={worth.map((p) => p.observed ? p.debtMinor / 100 : null)}
              netWorth={worth.map((p) => p.observed ? p.netWorthMinor / 100 : null)} labels={worth.map((p) => monthLabelShort(p.month))} shared={ctx.shared} />
          </ChartPanel>
        )}
        <ChartPanel title="Meses de gasto cubiertos" periodo={coverage.some((p) => p.coverageMonths != null) ? periodoDeFilas(coverage) : undefined} conclusion={nowCoverage == null ? "Disponible con una semana de gastos." : `Tu saldo equivale a ${nowCoverage.toLocaleString("es-PE", { maximumFractionDigits: 1 })} ${Math.round(nowCoverage * 10) === 10 ? "mes" : "meses"} de gasto al ritmo reciente.`}
          note={parcial(ctx, 4) ? "Saldo en cuentas dividido entre el gasto del ciclo, llevado al ciclo completo al mismo ritmo." : "Saldo en cuentas dividido entre el gasto mensual reciente."}>
          <CoverageHistoryChart values={coverage.map((p) => p.coverageMonths)} labels={coverage.map((p) => monthLabelShort(p.month))} />
        </ChartPanel>
        <ChartPanel className="reading-wide" title="Rango del saldo por ciclo" periodo={periodoDeFilas(lowSeen)} conclusion={lowest ? `Saldo más bajo: ${m(lowest.minimumMinor)}, en ${cycleName(lowest.month)}.${deepest && deepest.maxDrawdownMinor > 0 ? ` Mayor caída dentro de un ciclo: ${m(deepest.maxDrawdownMinor)}, en ${cycleName(deepest.month)}.` : ""}` : "Aún no hay ciclos con cuentas."}>
          <BalanceRangeChart points={lowSeen} currency={ctx.cur} currentMonth={momento(ctx) === "pasado" ? undefined : ctx.monthKey} />
        </ChartPanel>
      </Group>
    </div>
  );
}

// ---- Inicio › Calendario --------------------------------------------------------------

export function CalendarReadings({ ctx, extraEvents = [] }: { ctx: ReadingContext; extraEvents?: KnownCashEvent[] }) {
  const m = money(ctx);
  /* Hasta el fin del CICLO, no 30 días (Gonzalo, 2026-09-26: «debería ser
     siempre por ciclo mensual»). Con 30 días entraba el sueldo siguiente y el
     saldo del Calendario no coincidía con el de «Tu ciclo» en Inicio. */
  const startDay = ctx.doc.preferences.startDayOfMonth ?? 1;
  const { startDate: cycleStart, endDate: cycleEnd } = financialMonthRange(financialMonthKeyOf(ctx.today, startDay), startDay);
  const toClose = Math.max(0, daysBetween(ctx.today, cycleEnd));
  /* Pasada la mitad del ciclo se lee a 30 días, como «Tu ciclo» en Inicio: con un
     día por delante la proyección era una línea plana. */
  const upcoming = toClose < (daysBetween(cycleStart, cycleEnd) + 1) / 2;
  const horizon = upcoming ? UPCOMING_DAYS : toClose;
  const forecast = knownCashForecast(ctx.doc, ctx.today, horizon, ctx.cur, extraEvents);
  if (sinRegistros(ctx.doc) && forecast.openingBalanceMinor === 0 && forecast.events.length === 0) return <SinAnalisis detail="La proyección se muestra al registrar un saldo, un sueldo o un gasto fijo." />;
  const until = dayMonthLabel(addDays(ctx.today, horizon));
  const closing = forecast.points.at(-1)?.balanceMinor ?? forecast.openingBalanceMinor;
  const outflows = forecast.events.filter((e) => e.kind !== "income");
  const outMinor = outflows.reduce((s, e) => s + e.amountMinor, 0);
  const labels = forecast.points.map((p, i) => (i === 0 ? "Hoy" : dayMonthLabel(p.date)));
  return (
    <div className="readings">
      <Group ctx={ctx} title={`Proyección al ${until}`}>
        <ChartPanel title={upcoming ? `Saldo proyectado a ${UPCOMING_DAYS} días` : "Saldo proyectado al fin del ciclo"} conclusion={`${FIGURES.enCuentas.label} hoy: ${m(forecast.openingBalanceMinor)}. Con los pagos y cobros programados, el saldo al ${until} es ${m(closing)}.`}
          note="Incluye gastos e ingresos fijos, tarjetas, cuotas de préstamo y el aporte a la casa. Los pagos atrasados se cuentan hoy.">
          <KnownCashForecastChart unit={ctx.unit} values={forecast.points.map((p) => p.balanceMinor / 100)} labels={labels} />
          <DebtsAside doc={ctx.doc} today={ctx.today} from="esta proyección" />
          {forecast.events.length > 0 && (
            <ul className="task-row-list reading-events">
              {forecast.events.map((e) => (
                <li key={e.id} className="task-row-item">
                  <div className="task-row reading-event">
                    <span className="payment-date"><strong>{dayMonthLabel(e.date)}</strong></span>
                    <span className="task-row-name">{e.label}<small>{e.dueOn && e.dueOn !== e.date ? `${knownCashEventKindLabel(e.kind)}, sin confirmar desde el ${dayMonthLabel(e.dueOn)}` : knownCashEventKindLabel(e.kind)}</small></span>
                    <strong className={`task-row-amount ${e.kind === "income" ? "tone-good" : ""}`}>{e.kind === "income" ? "+" : "−"}{m(e.amountMinor)}</strong>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </ChartPanel>
        <ChartPanel title="Pagos programados por día" conclusion={outflows.length ? `Hay ${outflows.length} ${outflows.length === 1 ? "pago programado" : "pagos programados"} por ${m(outMinor)} hasta el ${until.replace(/\.$/, "")}.` : `No hay pagos con fecha hasta el ${until.replace(/\.$/, "")}.`}>
          <UpcomingOutflowChart unit={ctx.unit} values={forecast.points.map((p) => p.outflowMinor / 100)} labels={labels} />
        </ChartPanel>
      </Group>
    </div>
  );
}

// ---- Plan -----------------------------------------------------------------------------

export function BudgetReadings({ ctx: whole }: { ctx: ReadingContext }) {
  const ctx = useQuotaContext(whole);
  const m = (minor: number) => formatMoney(minor, ctx.base);
  const groups = budgetPulseByGroup(ctx.doc, ctx.monthKey, ctx.base);
  const groupName = new Map(ctx.doc.categoryGroups.map((g) => [g.id, g.name]));
  const groupOf = new Map(ctx.doc.categoryGroups.map((g) => [g.id, g]));
  const over = groups.filter((g) => g.over);
  const { startDate, endDate } = financialMonthRange(ctx.monthKey, ctx.doc.preferences.startDayOfMonth ?? 1);
  /* Con el ciclo abierto, el saldo va junto a lo previsto al cierre y a la fecha
     de hoy: la misma barra y la misma cuenta que la ficha de la categoría. */
  const limits = momento(ctx) === "actual" ? groupLimits(ctx.doc, ctx.base, ctx.today) : undefined;
  const projected = (g: (typeof groups)[number]) => Math.max(g.usedMinor, limits?.get(g.id)?.projectedMinor ?? 0);
  // Una sola escala para todas: la fecha de hoy cae en el mismo lugar.
  const scale = Math.max(1, ...groups.filter((g) => g.budgetMinor > 0).map((g) => projected(g) / g.budgetMinor));
  const named = (list: typeof groups) => list.map((g) => groupName.get(g.id) ?? "Una categoría").join(", ");
  /* Lo configurado, con lo que rige en el ciclo elegido. El aporte sale del acuerdo
     de la casa o, si no hay acuerdo, del último ciclo que lo tiene. */
  const deposited = (back: number) => fixedCommitments(ctx.doc, monthKeyOf(addMonths(`${ctx.monthKey}-01`, -back)), ctx.cur).find((f) => f.categoryId === HOUSE_SPEND_CATEGORY_ID)?.monthlyMinor ?? 0;
  const houseShare = ctx.shared ? 0 : ctx.houseShareMinor || ([0, 1, 2, 3].map(deposited).find((minor) => minor > 0) ?? 0);
  const fixed = [...configuredFixed(ctx.doc, ctx.cur, endDate < ctx.today ? endDate : ctx.today), ...(houseShare > 0 ? [{ categoryId: HOUSE_SPEND_CATEGORY_ID, monthlyMinor: houseShare, annualMinor: houseShare * 12 }] : [])]
    .sort((a, b) => b.annualMinor - a.annualMinor);
  const fixedTotal = fixed.reduce((s, f) => s + f.monthlyMinor, 0);
  const catName = new Map(ctx.categories.map((c) => [c.id, c.name]));
  const categoryOf = new Map(ctx.doc.categories.map((c) => [c.id, c]));
  const burden = sinceFirstRecord(ctx.doc, monthlyCommitmentBurden(ctx.doc, ctx.monthKey, 12, ctx.cur, ctx.today));
  const lastBurden = lastWhere(burden, (p) => p.burdenPercent != null);
  return (
    <div className="readings">
      <Group ctx={ctx} title="Seguimiento del presupuesto">
        {groups.length > 0 && (
          <ChartPanel title="Gasto frente a presupuesto" periodo={delCiclo(ctx)} conclusion={over.length ? `${named(over)} ${over.length === 1 ? "superó su presupuesto" : "superaron su presupuesto"}.` : "Todas las categorías están dentro de su presupuesto."}>
            <MeterRows label="Gasto y presupuesto por categoría" rows={groups.map((g) => ({
              id: g.id, name: groupName.get(g.id) ?? "Categoría", color: categoryColor(groupOf.get(g.id) ?? {}),
              value: m(g.usedMinor), of: `de ${m(g.budgetMinor)}`, percent: g.budgetMinor > 0 ? (g.usedMinor / g.budgetMinor) * 100 : 0, over: g.over,
              note: g.over ? `Exceso: ${m(g.usedMinor - g.budgetMinor)}` : `Saldo: ${m(g.budgetMinor - g.usedMinor)}`,
              ...(limits ? { limit: { usedMinor: g.usedMinor, limitMinor: g.budgetMinor, projectedMinor: projected(g), elapsedShare: (daysBetween(startDate, ctx.today) + 1) / (daysBetween(startDate, endDate) + 1), scale },
                ...(projected(g) > g.usedMinor ? { aheadNote: `Proyección: ${m(projected(g))}` } : {}) } : {})
            }))} />
            {limits && <LimitLegend name="Presupuesto" />}
          </ChartPanel>
        )}
        <AnalysisFixedCommitments
          rows={fixed.map((f) => ({
            id: f.categoryId,
            label: f.categoryId === HOUSE_SPEND_CATEGORY_ID ? "Aporte a la casa" : catName.get(f.categoryId) ?? "Subcategoría",
            emoji: f.categoryId === HOUSE_SPEND_CATEGORY_ID ? "🏠" : categoryOf.get(f.categoryId)?.emoji,
            monthlyLabel: formatMoney(f.monthlyMinor, ctx.cur),
            annualLabel: formatMoney(f.annualMinor, ctx.cur),
            share: fixedTotal > 0 ? Math.max(0, Math.round((f.monthlyMinor / fixedTotal) * 100)) : 0,
            color: subcategoryColor(categoryOf.get(f.categoryId) ?? { id: f.categoryId }, ctx.doc.categoryGroups)
          }))}
          monthlyTotal={formatMoney(fixedTotal, ctx.cur)}
          annualTotal={formatMoney(fixed.reduce((s, f) => s + f.annualMinor, 0), ctx.cur)}
        />
        <ChartPanel title="Gastos fijos frente a ingresos" periodo={parcial(ctx) ? delCiclo(ctx) : periodoDeFilas(burden)} conclusion={lastBurden && parcial(ctx) ? `${enParcial(ctx)}, tus gastos fijos son el ${pct(lastBurden.burdenPercent!)} de tus ingresos.` : lastBurden ? `En ${cycleName(lastBurden.month)}, tus gastos fijos fueron el ${pct(lastBurden.burdenPercent!)} de tus ingresos.` : "Aún no hay ingresos en este ciclo."}>
          <CommitmentBurdenChart values={burden.map((p) => p.burdenPercent)} labels={burden.map((p) => monthLabelShort(p.month))}
            fixedLabels={burden.map((p) => p.fixedMinor == null ? "—" : m(p.fixedMinor))} incomeLabels={burden.map((p) => p.incomeMinor == null ? "—" : m(p.incomeMinor))} />
        </ChartPanel>
      </Group>
    </div>
  );
}

export function GoalReadings({ ctx, onCreate }: { ctx: ReadingContext; onCreate?: () => void }) {
  const m = money(ctx);
  /* Desde el mes ANTERIOR al primer aporte o reserva: antes de eso la serie
     era una fila de ceros y la única línea visible era una diagonal al final.
     Ese mes previo queda como punto de partida, que es lo que da sentido a la
     subida. */
  const recorded = sinceFirstRecord(ctx.doc, monthlyGoalFunding(ctx.doc, ctx.monthKey, 12, ctx.cur, ctx.today));
  const firstActive = recorded.findIndex((p) => p.contributedMinor !== 0 || p.releasedMinor !== 0 || p.reservedMinor !== 0);
  const history = firstActive > 0 ? recorded.slice(firstActive - 1) : recorded;
  const reserved = history.at(-1)?.reservedMinor ?? 0;
  const lastFunding = history.at(-1);
  const startReserved = history[0]?.reservedMinor ?? 0;
  const paces = goalFundingPace(ctx.doc, ctx.today, ctx.cur, 3);
  // Un ahorro completo ya no necesita aporte: decía «S/ 600 de S/ 0».
  const onTime = paces.filter((p) => !p.overdue && p.requiredMonthlyMinor > 0);
  const expired = paces.filter((p) => p.overdue).length;
  const completos = expired === 0 && paces.length > 0;
  const behind = onTime.filter((p) => p.recentAverageMinor < p.requiredMonthlyMinor).length;
  const goalColors = accountColors(ctx.doc.savingsGoals.filter((g) => g.deletedAt == null));
  if (!ctx.doc.savingsGoals.some((g) => g.deletedAt == null)) return (
    <section className="house-card">
      <Vacio dibujo="meta" title="Sin ahorros" detail="El dinero apartado y el aporte mensual de cada ahorro se muestran aquí." actionLabel="Nuevo ahorro" onAction={onCreate} />
    </section>
  );
  return (
    <div className="readings">
      <Group ctx={ctx} title="Seguimiento del ahorro">
        <ChartPanel title="Dinero apartado" conclusion={reserved === 0 ? (momento(ctx) === "pasado" ? `Al cierre de ${monthName(ctx.monthKey)} no había dinero apartado.` : "Sin dinero apartado.") : `${momento(ctx) === "pasado" ? `Al cierre de ${monthName(ctx.monthKey)} había` : "Hoy hay"} ${m(reserved)} apartados${history.length > 1
          ? startReserved === 0 ? `, desde ${monthName(history[1].month)}` : reserved !== startReserved ? `, frente a ${m(startReserved)} al cierre de ${monthName(history[0].month)}` : ""
          : " en Ahorro"}${lastFunding?.contributedMinor && history.length > 2 ? `. En ${monthName(lastFunding.month)} apartaste ${m(lastFunding.contributedMinor)}` : ""}.`} note="Incluye los apartados y retiros registrados.">
          <GoalFundingHistoryChart unit={ctx.unit} contributions={history.map((p) => p.contributedMinor / 100)} releases={history.map((p) => p.releasedMinor / 100)}
            reserved={history.map((p) => p.reservedMinor / 100)} labels={history.map((p) => monthLabelShort(p.month))} />
        </ChartPanel>
        <ChartPanel title="Aporte mensual frente al necesario" conclusion={onTime.length ? (behind ? `${behind} de ${onTime.length} ${onTime.length === 1 ? "ahorro recibe" : "ahorros reciben"} menos del aporte necesario.` : "Tus ahorros con fecha reciben el aporte necesario.") : completos ? "Tus ahorros con fecha están completos." : "Agrega una fecha y un monto a un ahorro para ver el aporte necesario."}
          note="Promedio de 3 ciclos frente al monto pendiente dividido entre los ciclos restantes.">
          {onTime.length === 0
            ? <div className="chart-empty">{expired > 0 ? "Las fechas de los ahorros ya pasaron. No hay ciclos restantes para calcular el aporte." : completos ? "Sin aportes pendientes." : "Agrega una fecha y un monto objetivo para comparar el aporte."}</div>
            : <MeterRows label="Aporte promedio y necesario por ahorro" rows={onTime.map((p) => {
                const goal = ctx.doc.savingsGoals.find((g) => g.id === p.goalId);
                const short = p.requiredMonthlyMinor - p.recentAverageMinor;
                return {
                  id: p.goalId, name: goal?.name ?? "Ahorro", emoji: goal?.emoji, color: goalColors.get(p.goalId) ?? "var(--color-data-income)",
                  value: m(p.recentAverageMinor), of: `de ${m(p.requiredMonthlyMinor)}`, percent: p.requiredMonthlyMinor > 0 ? Math.min(100, (p.recentAverageMinor / p.requiredMonthlyMinor) * 100) : 100,
                  over: short > 0, note: short > 0 ? `Pendiente: ${m(short)} al mes` : "Al día"
                };
              })} />}
        </ChartPanel>
      </Group>
    </div>
  );
}

// ---- Inicio › Resumen: ingresos frente a gastos ----------------------------------------

type Grain = "semana" | "mes";
const GRAINS: Array<{ value: Grain; label: string }> = [
  { value: "semana", label: "Semana" },
  { value: "mes", label: "Ciclo mensual" }
];

/* Ingresos hacia arriba y gastos hacia abajo (Gonzalo, 2026-09-22: «los
 * gastos pueden ser barras hacia abajo y los ingresos hacia arriba, algo más
 * creativo»). La línea del cero parte el gráfico; encima, lo que entró;
 * debajo, lo que salió; y un punto por periodo marca el neto, unido por una
 * línea continua (24-sep: discontinua se leía como proyección). Tocar una columna deja sus cifras escritas debajo —la
 * cifra nunca depende sólo de la altura de una barra—. SVG propio: no pide
 * ninguna dependencia. */
interface DivergingNames { up: string; down: string; net: string }
const FLOW_NAMES: DivergingNames = { up: "Ingresos", down: "Gastos", net: "Diferencia" };

/* El ancho real del contenedor, para dibujar a escala 1:1. Con un viewBox
   fijo de 320 el SVG se estiraba con el panel: en escritorio las barras
   medían ~78 px —el tope de 24 no significaba nada— y las cifras se veían
   enormes. 320 mientras no hay medida (primer pintado, pruebas). */
export function useWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.round(entry.contentRect.width);
      if (next > 0) setWidth(next);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/* Con uno o dos periodos, lista y no barras (2026-09-26): una sola columna en
   un lienzo ancho no compara nada. Cada periodo con lo que subió, lo que bajó
   y la diferencia, en los mismos colores. */
function DivergingBars(props: Parameters<typeof DivergingBarsFull>[0]) {
  const { series, currency, names = FLOW_NAMES } = props;
  const active = series.filter((p) => p.income || p.expense);
  if (active.length === 0 || active.length > 2) return <DivergingBarsFull {...props} />;
  const f = (major: number) => formatMoney(Math.round(major * 100), currency);
  const top = Math.max(1, ...active.map((p) => Math.max(p.income, p.expense)));
  return (
    <ol className="compact-series diverging-compact" aria-label={`${names.up} y ${names.down.toLowerCase()} por periodo`}>
      {active.map((p) => {
        const net = p.income - p.expense;
        return (
          <li key={p.label}>
            <span className="compact-series-label">{p.detail}</span>
            <span className="compact-series-row"><span className="compact-series-name"><i style={{ background: "var(--color-data-income)" }} />{names.up}</span><span className="compact-series-bar"><i style={{ width: `${(p.income / top) * 100}%`, background: "var(--color-data-income)" }} /></span><b>{f(p.income)}</b></span>
            <span className="compact-series-row"><span className="compact-series-name"><i style={{ background: "var(--color-data-outflow)" }} />{names.down}</span><span className="compact-series-bar"><i style={{ width: `${(p.expense / top) * 100}%`, background: "var(--color-data-outflow)" }} /></span><b>{f(p.expense)}</b></span>
            <span className={`house-account-net ${net >= 0 ? "is-in" : "is-out"}`}><span>{names.net}</span><b>{net === 0 ? "" : net > 0 ? "+" : "−"}{f(Math.abs(net))}</b></span>
          </li>
        );
      })}
    </ol>
  );
}

function DivergingBarsFull({ series, currency, names = FLOW_NAMES, pickerLabel = "Elegir periodo" }: { series: Array<{ label: string; detail: string; income: number; expense: number }>; currency: string; names?: DivergingNames; pickerLabel?: string }) {
  const lastActive = series.reduce((found, p, i) => (p.income || p.expense ? i : found), series.length - 1);
  const [picked, setPicked] = useState<number | null>(null);
  const selected = picked != null && picked < series.length ? picked : lastActive;
  const [frameRef, measured] = useWidth<HTMLDivElement>(320);
  const W = measured, H = 196, top = 22, bottom = 22;
  const plot = H - top - bottom;
  const maxIn = Math.max(0, ...series.map((p) => p.income));
  const maxOut = Math.max(0, ...series.map((p) => p.expense));
  const total = maxIn + maxOut || 1;
  // Cada lado conserva al menos un cuarto del alto, para que el menor se lea.
  const upShare = maxIn === 0 ? 0.25 : maxOut === 0 ? 0.75 : Math.min(0.75, Math.max(0.25, maxIn / total));
  const zero = top + plot * upShare;
  const upScale = maxIn ? (plot * upShare) / maxIn : 0;
  const downScale = maxOut ? (plot * (1 - upShare)) / maxOut : 0;
  const slot = W / Math.max(1, series.length);
  // Skill dataviz: barra ≤24 px, extremo redondeado de 4 px, y 1 px de aire a
  // cada lado del cero para que ingreso y gasto no se toquen (hueco de 2 px).
  const barW = Math.min(24, slot * 0.56);
  const gap = 1;
  const f = (major: number) => formatMoney(Math.round(major * 100), currency);
  const short = (major: number) => tickLabel(Math.round(major) * 100);
  const netY = (net: number) => (net >= 0 ? zero - net * upScale : zero - net * downScale);
  const cx = (i: number) => slot * i + slot / 2;
  const r = Math.min(4, barW / 2);
  const up = (x: number, h: number) => h <= gap ? "" : `M${x} ${zero - gap} V${zero - h + r} Q${x} ${zero - h} ${x + r} ${zero - h} H${x + barW - r} Q${x + barW} ${zero - h} ${x + barW} ${zero - h + r} V${zero - gap} Z`;
  const down = (x: number, h: number) => h <= gap ? "" : `M${x} ${zero + gap} V${zero + h - r} Q${x} ${zero + h} ${x + r} ${zero + h} H${x + barW - r} Q${x + barW} ${zero + h} ${x + barW} ${zero + h - r} V${zero + gap} Z`;
  const active = series.map((p, i) => ({ p, i })).filter(({ p }) => p.income || p.expense);
  const netPath = active.map(({ p, i }, k) => `${k ? "L" : "M"}${cx(i).toFixed(1)} ${netY(p.income - p.expense).toFixed(1)}`).join(" ");
  const sel = series[selected];
  const net = sel ? sel.income - sel.expense : 0;
  return (
    <div className="diverging" ref={frameRef}>
      <div className="diverging-legend" aria-hidden="true">
        <span className="is-in">{names.up}</span><span className="is-out">{names.down}</span><span className="is-net">{names.net}</span>
      </div>
      <svg className="diverging-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${names.up} hacia arriba y ${names.down.toLowerCase()} hacia abajo por periodo. ${series.map((p) => `${p.detail}: ${names.up.toLowerCase()} ${f(p.income)}, ${names.down.toLowerCase()} ${f(p.expense)}`).join("; ")}.`}>
        {series.map((p, i) => (
          <g key={p.label} className={`diverging-col ${i === selected ? "is-selected" : ""}`} onClick={() => setPicked(i)}>
            <rect className="diverging-hit" x={slot * i + 2} y={top - 16} width={slot - 4} height={plot + 16} rx="8" />
            <path className="diverging-bar is-in" d={up(cx(i) - barW / 2, p.income * upScale)} fill="var(--color-data-income)" />
            <path className="diverging-bar is-out" d={down(cx(i) - barW / 2, p.expense * downScale)} fill="var(--color-data-outflow)" />
            {/* La cifra sólo en la columna elegida: un número sobre cada barra
                no se lee, y la lectura de abajo ya las da todas. */}
            {i === selected && p.income > 0 && <text className="diverging-value" x={cx(i)} y={zero - p.income * upScale - 10} textAnchor="middle">{short(p.income)}</text>}
            {i === selected && p.expense > 0 && <text className="diverging-value" x={cx(i)} y={zero + p.expense * downScale + 18} textAnchor="middle">{short(p.expense)}</text>}
          </g>
        ))}
        <line className="diverging-zero" x1="0" x2={W} y1={zero} y2={zero} />
        {active.length > 1 && <path className="diverging-net" d={netPath} />}
        {active.map(({ p, i }) => <circle key={p.label} className={`diverging-dot ${i === selected ? "is-selected" : ""}`} cx={cx(i)} cy={netY(p.income - p.expense)} r={i === selected ? 5 : 4} />)}
      </svg>
      <div className="diverging-picker" role="radiogroup" aria-label={pickerLabel}>
        {series.map((p, i) => (
          <button key={p.label} type="button" role="radio" aria-checked={i === selected} className={i === selected ? "is-on" : ""} onClick={() => setPicked(i)}>{p.label}</button>
        ))}
      </div>
      {sel && (
        <section className="diverging-readout" aria-live="polite">
          <h4>{sel.detail.charAt(0).toUpperCase() + sel.detail.slice(1)}</h4>
          <dl>
            <div><dt>{names.up}</dt><dd>{f(sel.income)}</dd></div>
            <div><dt>{names.down}</dt><dd>{f(sel.expense)}</dd></div>
            <div><dt>{names.net}</dt><dd className={net >= 0 ? "tone-good" : "tone-bad"}>{net === 0 ? "" : net > 0 ? "+" : "−"}{f(Math.abs(net))}</dd></div>
          </dl>
        </section>
      )}
    </div>
  );
}

/* Lo que faltaba (Gonzalo, 2026-09-22): lo que entra frente a lo que sale,
 * semana a semana y mes a mes, en el resumen de Inicio. */
export function IncomeVsExpenseReading({ ctx, contributionsFor, upLabel = "Ingresos" }: {
  ctx: ReadingContext;
  /** En la casa, los aportes de cada integrante son transferencias y no
   *  ingresos; sin esto el gráfico decía que la casa casi no recibe nada. */
  contributionsFor?: (monthKey: string) => Array<{ date: string; amountMinor: number }>;
  upLabel?: string;
}) {
  const [grain, setGrain] = useState<Grain>("semana");
  const f = (major: number) => formatMoney(Math.round(major * 100), ctx.cur);
  const daily = displayTrendWindow(ctx.doc, ctx.monthKey, "month", undefined, ctx.cur).points;
  /* Semana y mes (Gonzalo, 2026-09-22): el detalle por día era ruido; se
     compara por semana del ciclo o mes a mes. */
  const series = grain === "semana"
      ? (() => {
        /* Cada semana dice de qué día a qué día va (Gonzalo: «más que semana 1
           o semana 2, de qué día a qué día del mes»). */
        const cycle = financialMonthRange(ctx.monthKey, ctx.doc.preferences.startDayOfMonth ?? 1);
        /* Semanas de calendario, de lunes a domingo, recortadas al ciclo
           (Gonzalo: «la semana empieza el 21, ¿por qué sale del 22?»). */
        const mondayOf = (iso: string) => addDays(iso, -((new Date(`${iso}T12:00:00`).getDay() + 6) % 7));
        const weeks = new Map<string, { from: string; to: string; income: number; expense: number }>();
        const extra = contributionsFor?.(ctx.monthKey) ?? [];
        daily.forEach((p, index) => {
          const date = addDays(cycle.startDate, index);
          if (date > cycle.endDate) return;
          const key = mondayOf(date);
          // La semana va hasta su domingo, o hasta el cierre del ciclo si llega antes.
          const sunday = addDays(key, 6);
          const week = weeks.get(key) ?? { from: date, to: sunday > cycle.endDate ? cycle.endDate : sunday, income: 0, expense: 0 };
          week.income += p.income + extra.filter((item) => item.date === date).reduce((sum, item) => sum + item.amountMinor / 100, 0);
          week.expense += p.expense;
          weeks.set(key, week);
        });
        const d = (iso: string) => String(Number(iso.slice(8, 10)));
        return [...weeks.values()].map((w) => ({
          label: w.from === w.to ? d(w.from) : `${d(w.from)}–${d(w.to)}`,
          detail: w.from === w.to ? `El ${dayMonthLabel(w.from)}` : `Del ${dayMonthLabel(w.from)} al ${dayMonthLabel(w.to)}`,
          income: w.income, expense: w.expense
        }));
      })()
      : (() => {
        const points = displayTrendWindow(ctx.doc, ctx.monthKey, "semester", undefined, ctx.cur).points;
        return points.map((p, i) => {
          const key = addMonths(`${ctx.monthKey}-01`, i - (points.length - 1)).slice(0, 7);
          const extra = (contributionsFor?.(key) ?? []).reduce((sum, item) => sum + item.amountMinor / 100, 0);
          return { label: p.month, detail: cycleDetail(ctx.doc, key), income: p.income + extra, expense: p.expense };
        });
      })();
  const income = series.reduce((s, p) => s + p.income, 0);
  const expense = series.reduce((s, p) => s + p.expense, 0);
  const active = series.filter((p) => p.income || p.expense);
  const ahead = active.filter((p) => p.income > p.expense).length;
  const peak = series.reduce<(typeof series)[number] | undefined>((top, p) => (!top || p.expense > top.expense ? p : top), undefined);
  const conclusion = !active.length ? "Sin ingresos ni gastos en este periodo."
    : grain === "semana" ? `${upLabel === "Ingresos" ? "Los ingresos superaron" : `${upLabel} superaron`} a los gastos en ${ahead} de ${active.length} ${active.length === 1 ? "semana" : "semanas"}. La de mayor gasto fue la semana ${peak?.detail.charAt(0).toLowerCase()}${peak?.detail.slice(1)}, con ${f(peak?.expense ?? 0)}.`
    : `${upLabel === "Ingresos" ? "Los ingresos superaron" : `${upLabel} superaron`} a los gastos en ${ahead} de ${active.length} ${active.length === 1 ? "ciclo" : "ciclos"}. En total, ${f(income)} de ${upLabel.toLowerCase()} frente a ${f(expense)} de gastos.`;
  return (
    <ChartPanel className="reading-wide income-vs-expense" title={`${upLabel} frente a gastos`} conclusion={conclusion}
      action={(
        <div className="trend-range" role="radiogroup" aria-label="Agrupar por">
          {GRAINS.map((option) => (
            <button key={option.value} type="button" role="radio" aria-checked={grain === option.value} className={grain === option.value ? "is-on" : ""} onClick={() => setGrain(option.value)}>{option.label}</button>
          ))}
        </div>
      )}>
      <DivergingBars series={series} currency={ctx.cur} names={{ up: upLabel, down: "Gastos", net: "Diferencia" }} />
    </ChartPanel>
  );
}

// ---- Evolución del patrimonio ---------------------------------------------------------

/* «A evolución de patrimonio le falta mucho» (Gonzalo, 2026-09-22). Era una
 * sola línea que además mentía: los meses anteriores a su primer registro
 * valían cero, así que decía «bajó S/ 2,686.25» el día en que empezó a
 * registrar. Ahora sólo cuenta los meses con registros (`observed`), y parte
 * el patrimonio en lo que lo forma: lo que tienes hacia arriba, lo que debes
 * hacia abajo y el neto como punto. */
export function NetWorthReading({ ctx, months = 6 }: { ctx: ReadingContext; months?: number }) {
  const m = money(ctx);
  const points = netWorthCompositionTrend(ctx.doc, ctx.monthKey, months, ctx.cur, ctx.today).filter((p) => p.observed);
  const series = points.map((p) => ({ label: monthLabelShort(p.month), detail: cycleDetail(ctx.doc, p.month), income: p.holdingsMinor / 100, expense: p.debtMinor / 100 }));
  const first = points[0];
  const last = points.at(-1);
  const conclusion = !last ? "Aún no hay cuentas, tarjetas ni préstamos registrados."
    : points.length === 1
      ? `Registras desde ${cycleName(last.month)}: dispones de ${m(last.holdingsMinor)} y debes ${m(last.debtMinor)}, un patrimonio neto de ${last.netWorthMinor < 0 ? "−" : ""}${m(Math.abs(last.netWorthMinor))}.`
      : (() => {
        const delta = last.netWorthMinor - first!.netWorthMinor;
        const debtDelta = last.debtMinor - first!.debtMinor;
        const cashDelta = last.holdingsMinor - first!.holdingsMinor;
        const why = Math.abs(debtDelta) >= Math.abs(cashDelta)
          ? `sobre todo porque tu deuda ${debtDelta > 0 ? "subió" : "bajó"} ${m(Math.abs(debtDelta))}`
          : `sobre todo porque tus cuentas ${cashDelta > 0 ? "subieron" : "bajaron"} ${m(Math.abs(cashDelta))}`;
        return delta === 0 ? `Tu patrimonio neto está igual que en ${cycleName(first!.month)}.`
          : `Desde ${cycleName(first!.month)}, tu patrimonio neto ${delta > 0 ? "subió" : "bajó"} ${m(Math.abs(delta))}, ${why}.`;
      })();
  return (
    <ChartPanel className="reading-wide net-worth-reading" title="Evolución del patrimonio" conclusion={conclusion}
      note="Dispones: el dinero de todas tus cuentas, lo apartado en Ahorro y tus inversiones y bienes. Debes: tarjetas y préstamos. Solo cuentan los ciclos desde tu primer registro.">
      {series.length > 0 && <DivergingBars series={series} currency={ctx.cur} names={{ up: "Dispones", down: "Debes", net: "Patrimonio" }} pickerLabel="Elegir ciclo" />}
    </ChartPanel>
  );
}
