// Living Visual Kit — FlowTracker's governing UI/UX catalogue. Every product
// recipe is registered here and links to a live or structurally exact specimen.
// Reached from ⌘K or `#lab`, without becoming a competing product route.

import { destinosDelPerfil } from "../navigation";
import type { ProfileChoice } from "../state/profileChoices";
import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import {
  IconAdd, IconInflow, IconOutflow, IconSearch, IconBalance, IconDebt,
  IconConfirmed, IconClose, IconContinue, IconOverview, IconPlan, IconReports, IconSettings, IconTransactions
} from "../visual-kit/icons";
import {
  KpiTile, Sparkline, ProgressRing, HourHeatMap,
  AreaChart, BalanceTrajectoryChart, BarChart, BarDuo, CategoryConcentrationChart, CommitmentBurdenChart, CoverageHistoryChart, DebtUtilizationChart, GoalFundingHistoryChart, IncomeTimingChart, KnownCashForecastChart, LineDuo, MarginHistoryChart, MarginRateChart, NetWorthHistoryChart, SpendingDeviationChart, SpendingPressureHeatmap, StackedBarDuo, UpcomingOutflowChart, DonutKit,
  Select, DateField, TimeField, IconField, TransactionList, FtMark,
  Stagger, staggerItem, AnimatedNumber, motion as fx,
  MonthSelector, TrendRangeControl, FlowSearch, FieldError,
  AnalysisTabs, ANALYSIS_TABS, InlineDeleteConfirmation, ProgressTrack,
  CardCarousel, FinancialCalendarInstrument, CommandPalette, TransactionDialog, DesktopRail, DesktopAccessibilityToolbar, MobileTabBar, HouseholdAgreements,
  OverviewBudgetInstrument, OverviewRecentActivity,
  PageIntro, LoadingView, MoneyMetric, SectionHeading, DomainPanel, PanelHeading, SettingRow, Toggle,
  FlowTaxonomyWorkspace, ExpenseBudgetPlanner,
  AccountsView, CreditView, SavingsView, IncomeView, ExpensesView,
  ProfileSelectionHub, ProfilesInstrument, DataResilienceWorkspace,
  StatusBanner, ToastNotice, ChartLoading, AnalysisFinancialHealthInstrument, AnalysisIncomeMarginInstrument, AnalysisDebtSavingsInstrument, AnalysisCashLowInstrument, AnalysisExpenseActivityInstrument, AnalysisCommitmentBurdenPanel, AnalysisInsightBand, AnalysisExactTable, AnalysisKpiWorkspace, AnalysisIndicatorsInstrument, AnalysisTrendsInstrument, AnalysisBudgetInstrument, AnalysisFixedCommitments, AnalysisPatternsInstrument, AnalysisTemporalPressureInstrument, AnalysisReportInstrument,
  KIT_COLOR_ROLES, KIT_TYPE_STEPS, KIT_SPACE_STEPS, KIT_RADIUS_STEPS, KIT_SHADOW_STEPS, KIT_ICON_ROLES, KIT_IDENTITY_VERSION,
  type AnalysisTabId, type ProfileHubItem
} from "../visual-kit";
import { VISUAL_KIT_CATALOG, VISUAL_KIT_FAMILIES, visualKitLiveLabel, visualKitLiveTarget } from "../visual-kit/catalog";
import { accountOptions, cardOptions, displayCategories, displayCategoryGroups, displayTransactions, type TrendHorizon } from "../state/display";
import type { ProfileDocument } from "../data/model";
import { monthKeyOf, todayISO } from "../data/dates";
import { sharePercentLabel } from "../data/format";
import { GUIDANCE_DISCLAIMER } from "../lib/guidance";
import type { CategoryReadingRow, UpcomingPayment } from "../data/readings";
import { Block, CategoryRow, DebtBand, DetailSheet, PaymentRow } from "./TaskPrimitives";

// The eight governed domain hues (identity.json data-* / PDF paleta). `on` is the
// AA-verified text color that reads on the raw hue (see --section-on in styles.css).
const HUES = KIT_COLOR_ROLES;
const TYPE_STEPS = KIT_TYPE_STEPS;
const SPACE_STEPS = KIT_SPACE_STEPS;
const RADIUS_STEPS = KIT_RADIUS_STEPS;
const SHADOW_STEPS = KIT_SHADOW_STEPS;
const KIT_MONEY = new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN", minimumFractionDigits: 2 });


/* Fixtures de la navegación por tarea (§V3.17): cifras inventadas del libro de prueba de
   la demo del 2026-09-22 donde las hay, para que el Kit muestre la escala
   que de verdad va a tener la pantalla. */
const kitRow = (id: string, name: string, glyph: string, amount: number, over: Partial<CategoryReadingRow> = {}) =>
  ({ id, name, glyph, amountMinor: amount, previousToDateMinor: Math.round(amount * 0.8), budgetMinor: null, projectedMinor: amount, pendingMinor: 0, pace: "sin-presupuesto" as const, ...over });
const KIT_CATEGORY_ROWS = [
  kitRow("food", "Comer fuera", "🍽️", 38_000, { budgetMinor: 38_000, pace: "pasado", previousToDateMinor: 16_000 }),
  kitRow("housing", "Alquiler", "🏠", 0, { pendingMinor: 155_000, budgetMinor: 155_000, pace: "bien", previousToDateMinor: 155_000 }),
  kitRow("transport", "Transporte", "🚌", 6_700, { budgetMinor: 42_000, pace: "bien" }),
  kitRow("health", "Salud", "❤️", 21_000, { budgetMinor: 34_000, pace: "se-pasara", pendingMinor: 9_000 }),
  kitRow("subscriptions", "Suscripciones", "📺", 4_500, { pendingMinor: 4_500 }),
  kitRow("leisure", "Salidas con amigos después del trabajo", "🎉", 12_000, { budgetMinor: 46_000, pace: "bien" }),
  kitRow("education", "Educación", "📚", 30_000, { budgetMinor: 30_000, pace: "bien" }),
  kitRow("other", "Otros", "•", 1_250)
];
const KIT_PAYMENTS: UpcomingPayment[] = [
  { id: "p1", kind: "recurrente", sourceId: "r1", label: "Agua", date: "2026-09-20", amountMinor: 7_000, currency: "PEN", daysAway: -2, overdue: true },
  { id: "p2", kind: "tarjeta", sourceId: "c1", label: "Visa Clásica", date: "2026-09-22", amountMinor: 3_728, currency: "PEN", daysAway: 0, overdue: false },
  { id: "p3", kind: "tarjeta", sourceId: "c2", label: "Mastercard Platinum", date: "2026-10-01", amountMinor: 64_025, currency: "PEN", daysAway: 9, overdue: false },
  { id: "p4", kind: "tarjeta", sourceId: "c3", label: "Visa Oro", date: "2026-10-01", amountMinor: 9_630, currency: "USD", daysAway: 9, overdue: false }
];

function Family({ id, title, note, children }: { id: string; title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="lab-family" id={`kit-${id}`}>
      <header className="lab-family-head"><h2>{title}</h2>{note && <p>{note}</p>}</header>
      <div className="lab-well">{children}</div>
    </section>
  );
}
function Cell({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={`lab-cell ${wide ? "lab-cell-wide" : ""}`}>
      <div className="lab-swatch">{children}</div>
      <span className="lab-caption">{label}</span>
    </div>
  );
}

export function Gallery({ doc }: { doc: ProfileDocument }) {
  const [sel, setSel] = useState("personal");
  const [date, setDate] = useState(() => todayISO());
  const [time, setTime] = useState("09:30");
  const [emoji, setEmoji] = useState("🍔");
  const [tOn, setTOn] = useState(true);
  const [tOff, setTOff] = useState(false);
  const [cOn, setCOn] = useState(true);
  const [cOff, setCOff] = useState(false);
  const [bal, setBal] = useState(16238);
  // The demo document dates its movements RELATIVE to today, so a month pinned here
  // empties the catalogue as time passes: by September the "recent activity" cell showed
  // 2 rows where July showed 5, and the visual gate read that as a regression. The
  // catalogue has to follow the same clock as the fixture it displays.
  const [demoMonth, setDemoMonth] = useState(() => monthKeyOf(todayISO()));
  const [rng, setRng] = useState<TrendHorizon>("semester");
  const [flowQuery, setFlowQuery] = useState("");
  const [analysisTab, setAnalysisTab] = useState<AnalysisTabId>("tendencias");
  const [confirmOpen, setConfirmOpen] = useState(true);
  const [kitQuery, setKitQuery] = useState("");
  const [paletteDemoOpen, setPaletteDemoOpen] = useState(false);
  const [dialogDemoOpen, setDialogDemoOpen] = useState(false);
  const [taskDetailOpen, setTaskDetailOpen] = useState(false);
  const [toastDemoOpen, setToastDemoOpen] = useState(true);
  const [kitRailCollapsed, setKitRailCollapsed] = useState(false);
  const kitChoices: ProfileChoice[] = [
    { id: "kit-yo", name: "Personal", kind: "personal", people: [{ id: "kit-yo", name: "Personal", tone: 0 }], detail: "Personal" },
    { id: "kit-casa", name: "La casa", kind: "shared", people: [{ id: "kit-yo", name: "Personal", tone: 0 }, { id: "kit-otra", name: "Rocco", tone: 1 }], detail: "Con Rocco" }
  ];
  const [kitProfiles, setKitProfiles] = useState<ProfileHubItem[]>([
    { id: "kit-personal", name: "Personal", kind: "personal", currency: "PEN", updatedAt: Date.UTC(2026, 6, 20) },
    { id: "kit-hogar", name: "Hogar", kind: "personal", currency: "PEN", updatedAt: Date.UTC(2026, 6, 18) },
    { id: "kit-viaje", name: "Viaje", kind: "personal", currency: "PEN", updatedAt: Date.UTC(2026, 5, 4) }
  ]);
  const [kitActiveProfileId, setKitActiveProfileId] = useState("kit-personal");

  useEffect(() => {
    const specimenId = window.location.hash.match(/^#lab\/(kit-[a-z-]+)$/)?.[1];
    if (!specimenId) return;
    const frame = window.requestAnimationFrame(() => document.getElementById(specimenId)?.scrollIntoView({ block: "start" }));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const inspectSpecimen = (event: MouseEvent<HTMLAnchorElement>, specimen: string) => {
    event.preventDefault();
    window.history.replaceState(null, "", `#lab/kit-${specimen}`);
    document.getElementById(`kit-${specimen}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const normalizedKitQuery = kitQuery.trim().toLocaleLowerCase("es-PE");
  const filteredCatalog = VISUAL_KIT_CATALOG.filter((entry) => !normalizedKitQuery
    || `${entry.label} ${entry.family} ${entry.kind} ${entry.source} ${entry.appUse}`.toLocaleLowerCase("es-PE").includes(normalizedKitQuery));
  const kitCategories = displayCategories(doc);
  const kitCategoryGroups = displayCategoryGroups(doc);
  const kitTransactions = displayTransactions(doc).filter((movement) => movement.date.startsWith(demoMonth));
  const kitAccounts = accountOptions(doc);
  const kitCards = cardOptions(doc);
  const [kitTouchRoute, setKitTouchRoute] = useState<string>("overview");
  const kitRailItems = [
    { id: "overview", label: "Inicio", href: "#inicio/resumen", icon: IconOverview },
    { id: "movimientos", label: "Movimientos", href: "#movimientos/todos", icon: IconTransactions },
    { id: "plan", label: "Plan", href: "#plan/presupuesto", icon: IconPlan },
    { id: "tarjetas", label: "Deudas", href: "#deudas/tarjetas", icon: IconDebt },
    { id: "cuentas", label: "Cuentas y medios", href: "#cuentas/resumen", icon: IconBalance },
    { id: "analisis", label: "Análisis", href: `#analisis/${analysisTab}`, icon: IconReports, tabs: ANALYSIS_TABS, panelId: "kit-analysis-panel" },
    { id: "settings", label: "Ajustes", href: "#settings/apariencia", icon: IconSettings }
  ] as const;
  const kitTouchItems = kitRailItems.slice(0, 4).map((item) => ({
    key: item.id, label: item.label, href: item.href, icon: item.icon,
    current: kitTouchRoute === item.id, onSelect: () => setKitTouchRoute(item.id)
  }));

  const horizonSeries = rng === "month"
    ? { labels: ["1", "5", "9", "13", "17", "21", "25", "29"], income: [0, 4850, 0, 320, 0, 0, 480, 0], expense: [210, 1280, 340, 590, 180, 720, 410, 360] }
    : rng === "semester"
      ? { labels: ["Feb", "Mar", "Abr", "May", "Jun", "Jul"], income: [4200, 4600, 4850, 4700, 5100, 4850], expense: [3200, 2800, 3600, 3100, 4200, 2450] }
      : { labels: ["Ago 25", "Sep 25", "Oct 25", "Nov 25", "Dic 25", "Ene 26", "Feb 26", "Mar 26", "Abr 26", "May 26", "Jun 26", "Jul 26"], income: [3900, 4200, 4050, 4300, 5200, 4500, 4200, 4600, 4850, 4700, 5100, 4850], expense: [3500, 3300, 3800, 3450, 4600, 3700, 3200, 2800, 3600, 3100, 4200, 2450] };
  const kitTrendIncome = horizonSeries.income.reduce((sum, value) => sum + value, 0);
  const kitTrendExpense = horizonSeries.expense.reduce((sum, value) => sum + value, 0);
  const kitTrendMargin = kitTrendIncome - kitTrendExpense;
  const kitTrendResults = horizonSeries.income.map((income, index) => income - (horizonSeries.expense[index] ?? 0));
  const kitTrendCumulative = kitTrendResults.reduce<number[]>((values, result) => {
    values.push((values.at(-1) ?? 0) + result);
    return values;
  }, []);
  const kitTrendCumulativeExpense = horizonSeries.expense.reduce<number[]>((values, expense) => {
    values.push((values.at(-1) ?? 0) + expense);
    return values;
  }, []);
  const kitCashBalance = [9200, ...kitTrendCumulative.map((value) => 9200 + value)];
  const kitCashExpense = [0, ...kitTrendCumulativeExpense];
  const kitCashLabels = ["Inicio", ...horizonSeries.labels];
  const kitTrendHorizon = rng === "month" ? "MES" : rng === "semester" ? "SEMESTRE" : "AÑO";
  const kitTrendGrain = rng === "month" ? "Día" : "Mes";
  const kitPeakExpense = Math.max(...horizonSeries.expense, 0);
  const kitPeakIndex = horizonSeries.expense.indexOf(kitPeakExpense);
  const budgetSpecimenDoc: ProfileDocument = {
    ...doc,
    preferences: { ...doc.preferences, monthlyExpenseBudgetMinor: doc.preferences.monthlyExpenseBudgetMinor ?? 650000 },
    categoryGroups: doc.categoryGroups.map((group) => {
      if ((group.budgetMinor ?? 0) > 0) return group;
      const childBudgetMinor = doc.categories
        .filter((category) => category.groupId === group.id && category.deletedAt == null && !category.archived)
        .reduce((sum, category) => sum + (category.budgetMinor ?? 0), 0);
      return { ...group, budgetMinor: childBudgetMinor || 65000 };
    })
  };

  return (
    <main className="lab" data-identity-version={KIT_IDENTITY_VERSION}>
      <header className="lab-topbar">
        <div className="lab-title">
          <h1>FlowTracker · Kit Visual</h1>
          <span>Biblioteca gobernante · v{KIT_IDENTITY_VERSION} · {VISUAL_KIT_CATALOG.length}/{VISUAL_KIT_CATALOG.length} recetas registradas. Cada cambio se revisa aquí y en su superficie real.</span>
        </div>
        <a className="button-primary" href="#inicio/tarjetas">Volver a la app</a>
      </header>

      <div className="lab-scroll">
        <section className="kit-catalog" id="kit-catalog" aria-labelledby="kit-catalog-title">
          <header className="kit-catalog-head">
            <div>
              <span className="eyebrow">BIBLIOTECA ABSOLUTA</span>
              <h2 id="kit-catalog-title">Registro de cobertura visual</h2>
              <p>{VISUAL_KIT_CATALOG.length} recetas gobernadas · cada una enlaza su espécimen y una vista consumidora real para comprobar la propagación.</p>
            </div>
            <label className="kit-catalog-search">
              <span>Buscar en el Kit</span>
              <span className="input-icon"><IconSearch aria-hidden="true" /><input type="search" value={kitQuery} onChange={(event) => setKitQuery(event.target.value)} placeholder="Ej. calendario, gráfico, diálogo…" /></span>
            </label>
          </header>
          <div className="kit-catalog-groups">
            {VISUAL_KIT_FAMILIES.map((family) => {
              const entries = filteredCatalog.filter((entry) => entry.family === family);
              if (!entries.length) return null;
              return (
                <section className="kit-catalog-group" key={family} aria-label={family}>
                  <header><h3>{family}</h3><span>{entries.length}</span></header>
                  <div className="kit-catalog-list">
                    {entries.map((entry) => {
                      const liveTarget = visualKitLiveTarget(entry);
                      const liveLabel = visualKitLiveLabel(liveTarget);
                      return (
                        <article className="kit-catalog-entry" data-kit-id={entry.id} key={entry.id}>
                          <a className="kit-catalog-item kit-catalog-specimen" href={`#lab/kit-${entry.specimen}`} onClick={(event) => inspectSpecimen(event, entry.specimen)}>
                            <span><strong>{entry.label}</strong><small>{entry.appUse}</small></span>
                            <em>{entry.kind}</em>
                          </a>
                          <a className="kit-catalog-live" href={`#${liveTarget}`} aria-label={`Abrir ${entry.label} en ${liveLabel}`} title={`Comprobar en ${liveLabel}`}>
                            <IconContinue aria-hidden="true" />
                          </a>
                        </article>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
          {!filteredCatalog.length && <div className="kit-catalog-empty">No hay recetas que coincidan con “{kitQuery}”.</div>}
        </section>

        {/* ——— FUNDACIONES ——— */}
        <Family id="palette" title="Paleta gobernada" note="Ocho hues base (identity.json data-* · paleta del PDF). Cada sección de la app toma uno; el texto usa el on-color AA verificado.">
          <div className="palette-grid">
            {HUES.map((h) => (
              <div key={h.token} className="palette-chip" style={{ background: `var(--color-${h.token})`, color: h.on === "ink" ? "var(--color-ink-primary)" : "var(--color-surface-paper)" }}>
                <FtMark className="palette-chip-mark" />
                <div className="palette-chip-meta"><strong>{h.role}</strong><span>--color-{h.token}</span></div>
              </div>
            ))}
          </div>
        </Family>

        <Family id="typography" title="Tipografía" note="Escala --text-* sobre el system stack. La jerarquía sólo escala en estos pasos.">
          <div className="type-stack">
            {TYPE_STEPS.map(({ token, specification }) => (
              <div key={token} className="type-row">
                <span className="type-tag">--text-{token} · {specification}</span>
                <span style={{ fontSize: `var(--text-${token})`, fontWeight: token === "display" || token === "title" || token === "section" ? 600 : 400 }}>La forma del mes</span>
              </div>
            ))}
          </div>
        </Family>

        <Family id="geometry" title="Espaciado y radios" note="Ladder base-4 (--space-1..9) y radios semánticos. Ninguna medida vive fuera de estas escalas.">
          <Cell label="Espaciado --space-1..9" wide>
            <div className="scale-row">
              {SPACE_STEPS.map((s) => <div key={s} className="scale-bar"><span style={{ width: `var(--space-${s})`, height: `var(--space-${s})` }} /><small>{s}</small></div>)}
            </div>
          </Cell>
          <Cell label="Radios --radius-*" wide>
            <div className="scale-row">
              {RADIUS_STEPS.map((name) => <div key={name} className="scale-bar"><span className="radius-demo" style={{ borderRadius: `var(--radius-${name})` }} /><small>--radius-{name}</small></div>)}
            </div>
          </Cell>
          <Cell label="Elevación --shadow-*" wide>
            <div className="scale-row">
              {SHADOW_STEPS.map((s) => <div key={s} className="scale-bar"><span className="shadow-demo" style={{ boxShadow: `var(--shadow-${s})` }} /><small>{s}</small></div>)}
            </div>
          </Cell>
        </Family>

        <Family id="brand" title="Marca" note="Monograma FT (SVG vectorial, recoloreable por máscara): una sola tinta gobernada a la vez.">
          {HUES.map((h) => (
            <Cell key={h.token} label={h.role}><FtMark className="kit-mark-lg" style={{ color: `var(--color-${h.token})` }} /></Cell>
          ))}
          <Cell label="Sobre tinta"><FtMark className="kit-mark-lg" style={{ color: "var(--color-ink-primary)" }} /></Cell>
        </Family>

        <Family id="icons" title="Iconografía semántica" note="Un solo nombre funcional por icono. La app importa estas {KIT_ICON_ROLES.length} funciones desde el Kit; tamaño, trazo, color y accesibilidad los decide siempre el consumidor gobernado.">
          <div className="kit-icon-grid">
            {KIT_ICON_ROLES.map(({ key, label, family, icon: Icon }) => (
              <figure className="kit-icon-specimen" key={key}>
                <span><Icon aria-hidden="true" /></span>
                <figcaption><strong>{label}</strong><small>{family} · {key}</small></figcaption>
              </figure>
            ))}
          </div>
        </Family>

        {/* ——— CONTROLES ——— */}
        <Family id="actions" title="Botones y acciones" note="La acción primaria conserva el acento de la casa; las acciones secundarias usan superficies sólidas y silenciosas. Enfoca con teclado para comprobar el foco visible.">
          <Cell label="Primary"><button className="button-primary">Guardar</button></Cell>
          <Cell label="Add command"><button className="add-command"><IconAdd size={16} /> Añadir movimiento</button></Cell>
          <Cell label="Disabled"><button className="button-primary" disabled>Guardar</button></Cell>
          <Cell label="Ocho colores gobernados" wide>
            <div className="lab-btn-row">
              {HUES.map((h) => <button key={h.token} className={`button-primary is-${h.token.replace("data-", "")}`}>{h.role}</button>)}
            </div>
          </Cell>
          <Cell label="Pill · ingreso"><button className="pill-button primary is-income"><IconInflow size={15} /> Añadir ingreso</button></Cell>
          <Cell label="Pill · gasto"><button className="pill-button primary is-outflow"><IconOutflow size={15} /> Añadir gasto</button></Cell>
        </Family>

        <Family id="chips" title="Chips" note="Acciones rápidas de un toque (atajos de fecha, montos, filtros).">
          <Cell label="Chip"><button type="button" className="chip">Hoy</button></Cell>
          <Cell label="Chip"><button type="button" className="chip">Ayer</button></Cell>
          <Cell label="Chip · activo"><button type="button" className="chip is-on">Pago del mes</button></Cell>
        </Family>

        <Family id="fields" title="Campos" note="Texto, búsqueda y validación gobernada. Error y confirmación usan mensaje adyacente además del color; el formulario real adopta el mismo estado.">
          <Cell label="Texto"><label className="field"><span>Nombre</span><input placeholder="Ej. Alquiler" /></label></Cell>
          <Cell label="Con foco (teclea)"><label className="field"><span>Nombre</span><input placeholder="Escribe aquí" /></label></Cell>
          <Cell label="Monto (S/)"><label className="field money-input"><span>Monto</span><span className="input-affix"><b>S/</b><input inputMode="decimal" placeholder="0.00" aria-label="Monto en soles" /></span></label></Cell>
          <Cell label="Deshabilitado"><label className="field"><span>Nombre</span><input placeholder="No editable" disabled /></label></Cell>
          <Cell label="Búsqueda"><label className="field"><span>Buscar</span><span className="input-affix"><input placeholder="Buscar movimiento" aria-label="Buscar" /><IconSearch size={16} /></span></label></Cell>
          <Cell label="Error · mensaje asociado">
            <label className="field is-error">
              <span>Descripción</span>
              <input aria-invalid="true" aria-describedby="kit-field-error" placeholder="Ej. mercado semanal" />
              <FieldError id="kit-field-error"><IconClose aria-hidden="true" /> Escribe una descripción breve.</FieldError>
            </label>
          </Cell>
          <Cell label="Confirmado · mensaje asociado">
            <label className="field is-success">
              <span>Descripción</span>
              <input defaultValue="Alquiler" aria-describedby="kit-field-success" />
              <small id="kit-field-success" className="field-message success"><IconConfirmed aria-hidden="true" /> Listo para guardar.</small>
            </label>
          </Cell>
        </Family>

        <Family id="selection" title="Selección" note="Toggles y checkboxes en sus estados; interactúa para alternarlos.">
          <Cell label="Toggle · on"><Toggle checked={tOn} onChange={setTOn} label="Ejemplo activado" /></Cell>
          <Cell label="Toggle · off"><Toggle checked={tOff} onChange={setTOff} label="Ejemplo desactivado" /></Cell>
          <Cell label="Toggle · disabled"><Toggle checked={false} onChange={() => undefined} label="Ejemplo bloqueado" disabled /></Cell>
          <Cell label="Checkbox · on"><label className="checkbox"><input type="checkbox" checked={cOn} onChange={() => setCOn((v) => !v)} /><span>Incluir en total</span></label></Cell>
          <Cell label="Checkbox · off"><label className="checkbox"><input type="checkbox" checked={cOff} onChange={() => setCOff((v) => !v)} /><span>Recordar filtro</span></label></Cell>
        </Family>

        <Family id="composite-inputs" title="Campos compuestos" note="Componentes React controlados — Select, fecha, hora, emoji y búsqueda de gastos. Todos comparten implementación con la app y mantienen estado vivo.">
          <Cell label="Select"><Select value={sel} onChange={setSel} ariaLabel="Tipo de espacio" options={[{ value: "personal", label: "Personal" }, { value: "business", label: "Negocio" }]} /></Cell>
          <Cell label="Fecha"><DateField value={date} onChange={setDate} ariaLabel="Fecha del movimiento" /></Cell>
          <Cell label="Hora"><TimeField value={time} onChange={setTime} ariaLabel="Hora del movimiento" /></Cell>
          <Cell label="Ícono"><IconField value={emoji} onChange={setEmoji} label="Ícono de categoría" /></Cell>
          <Cell label="Búsqueda de gastos · instrumento real" wide>
            <div className="lab-full">
              <FlowSearch
                id="kit-expense-search"
                value={flowQuery}
                onChange={setFlowQuery}
                resultText={flowQuery ? "3 de 9" : "9 gastos"}
              />
            </div>
          </Cell>
        </Family>

        {/* ——— DATOS ——— */}
        <Family id="charts" title="Gráficos" note="Motor propio con una sola geometría del Kit: trayectoria de caja, área, barras, apilado, comparación, líneas duales y dona. Responsive, límite de 420 ms, movimiento reducido y tabla accesible.">
          <Cell label="Trayectoria (saldo líquido / gasto acumulado)" wide><BalanceTrajectoryChart balance={[9200, 8990, 13560, 13220, 12950, 12360]} expense={[0, 210, 1490, 1830, 2420, 2600]} labels={["Inicio", "1", "5", "9", "13", "17"]} /></Cell>
          <Cell label="Balance personal (tenencias / deuda / patrimonio)" wide><NetWorthHistoryChart holdings={[18200, 19100, 20500, 21800, 23200, 24800]} debt={[4200, 3900, 5100, 4600, 4100, 3600]} netWorth={[14000, 15200, 15400, 17200, 19100, 21200]} labels={["feb", "mar", "abr", "may", "jun", "jul"]} /></Cell>
          <Cell label="Cobertura histórica" wide><CoverageHistoryChart values={[2.1, 2.4, 2.2, 2.8, 3.1, 3.6]} labels={["feb", "mar", "abr", "may", "jun", "jul"]} /></Cell>
          <Cell label="Caja conocida · 30 días" wide><KnownCashForecastChart values={[8200, 8200, 6550, 6450, 5250, 12050]} labels={["Hoy", "22 jul", "25 jul", "28 jul", "3 ago", "18 ago"]} /></Cell>
          <Cell label="Uso de líneas de crédito" wide><DebtUtilizationChart values={[42, 18, 106]} labels={["Visa", "Amex", "Tienda"]} debtLabels={["S/ 4,200", "S/ 900", "S/ 3,180"]} limitLabels={["S/ 10,000", "S/ 5,000", "S/ 3,000"]} /></Cell>
          <Cell label="Área (patrimonio)" wide><AreaChart values={[18200, 19100, 18700, 20400, 21800, 23578]} labels={["Feb", "Mar", "Abr", "May", "Jun", "Jul"]} label="Patrimonio neto" color="var(--color-data-inicio)" /></Cell>
          <Cell label="Área escalonada (saldo del mes)" wide><AreaChart values={[6800, 7415, 7397, 7248, 5898, 5478]} labels={["1", "2", "4", "5", "7", "10"]} label="Saldo acumulado por día" color="var(--color-data-income)" curve="step" description="El saldo parte de S/ 6,800.00 y queda en S/ 5,478.00." /></Cell>
          <Cell label="Barras (gasto/mes)" wide><BarChart values={[3200, 2800, 3600, 3100, 4200, 2450]} labels={["Feb", "Mar", "Abr", "May", "Jun", "Jul"]} highlight={5} label="Gasto por mes" color="var(--color-data-outflow)" /></Cell>
          <Cell label="Barras comparativas (usado/presupuesto)" wide><BarDuo a={[1900, 850, 1320, 620]} b={[1800, 1100, 1500, 900]} labels={["Hogar", "Comida", "Movilidad", "Ocio"]} /></Cell>
          <Cell label="Barras apiladas (fijo/variable)" wide><StackedBarDuo a={[1800, 1800, 1920, 1920, 1950, 1950]} b={[1400, 1000, 1680, 1180, 2250, 500]} labels={["Feb", "Mar", "Abr", "May", "Jun", "Jul"]} /></Cell>
          <Cell label={`Líneas (entra/sale · ${rng})`} wide><LineDuo a={horizonSeries.income} b={horizonSeries.expense} labels={horizonSeries.labels} /></Cell>
          <Cell label="Dona (composición)" wide><DonutKit label="En qué se fue" segments={[
            { label: "Vivienda", value: 1950, color: "var(--color-data-housing)" },
            { label: "Alimentación", value: 900, color: "var(--color-data-food)" },
            { label: "Transporte", value: 420, color: "var(--color-data-transport)" },
            { label: "Tiempo libre", value: 380, color: "var(--color-data-leisure)" },
            { label: "Otros", value: 300, color: "var(--color-data-other)" }
          ]} /></Cell>
        </Family>

        <Family id="task-navigation" title="Navegación por tarea" note="Contrato §V3.17 · identidad 4.0.0. Toda cifra lleva su referencia y todo bloque o fila es un botón que abre su detalle. Cardinalidad 0 · 1 · pocos · muchos.">
          <Cell label="Bloque · referencia buena" wide><Block label="Gasto del ciclo" value="S/ 1,735.10" reference={{ direction: "down", tone: "good", text: "12% menos que al día 28 de agosto" }} onOpen={() => setTaskDetailOpen(true)} /></Cell>
          <Cell label="Bloque · referencia mala" wide><Block label="Ingreso del ciclo" value="S/ 500.00" reference={{ direction: "down", tone: "bad", text: "S/ 2,600 menos que al día 28 de agosto" }} onOpen={() => setTaskDetailOpen(true)} /></Cell>
          <Cell label="Bloque · sin referencia" wide><Block label="Gasto del ciclo" value="S/ 22.70" reference={{ missing: "sin ciclo anterior con qué comparar" }} onOpen={() => setTaskDetailOpen(true)} /></Cell>
          <Cell label="Bloque · cifra larga" wide><Block label="Patrimonio neto · USD" value="USD 12,345,678.90" reference={{ direction: "flat", tone: "neutral", text: "igual que al día 28 de agosto" }} onOpen={() => setTaskDetailOpen(true)} /></Cell>
          <Cell label="Banda de deuda" wide><DebtBand debt={{ currency: "PEN", thisMonthMinor: 90_452, nextMonthMinor: 1_600, laterMinor: 151_934, cardsMinor: 243_986, loansMinor: 0, juntasMinor: 0, totalMinor: 243_986 }} onOpen={() => setTaskDetailOpen(true)} /></Cell>
          {([0, 1, 3, 8] as const).map((count) => (
            <Cell key={count} label={`Por categoría · ${count === 0 ? "0" : count === 1 ? "1" : count === 3 ? "pocos" : "muchos"}`} wide>
              {count === 0
                ? <p className="lab-empty-note">Aún no hay gasto en este ciclo.</p>
                : <ul className="task-row-list lab-full">{KIT_CATEGORY_ROWS.slice(0, count).map((row) => (
                  <CategoryRow key={row.id} row={row} name={row.name} glyph={row.glyph} currency="PEN" scaleMinor={KIT_CATEGORY_ROWS[0].amountMinor} comparable previousLabel="al día 28 de ago." onOpen={() => setTaskDetailOpen(true)} />
                ))}</ul>}
            </Cell>
          ))}
          <Cell label="Próximos pagos" wide>
            <ul className="task-row-list lab-full">{KIT_PAYMENTS.map((payment) => <PaymentRow key={payment.id} payment={payment} onOpen={() => setTaskDetailOpen(true)} />)}</ul>
          </Cell>
          <Cell label="Detalle">
            <button type="button" className="button-secondary" onClick={() => setTaskDetailOpen(true)}>Abrir detalle</button>
            <DetailSheet open={taskDetailOpen} title="Comer fuera" onClose={() => setTaskDetailOpen(false)}>
              <p className="detail-conclusion">Gastaste S/ 16.00, 70% de tu gasto del ciclo.</p>
              <ul className="task-row-list">{KIT_CATEGORY_ROWS.slice(0, 3).map((row) => (
                <CategoryRow key={row.id} row={row} name={row.name} glyph={row.glyph} currency="PEN" scaleMinor={KIT_CATEGORY_ROWS[0].amountMinor} comparable previousLabel="al día 28 de ago." onOpen={() => undefined} />
              ))}</ul>
            </DetailSheet>
          </Cell>
        </Family>

        <Family id="micro-data" title="Micro-primitivos" note="Piezas pequeñas embebibles en tiles y filas — nunca el color como único signo; cada una lleva alternativa textual.">
          <Cell label="KPI tile"><KpiTile label="Disponible real" value="S/ 2,480" detail="Tras gastos fijos" trend={{ direction: "up", text: "+8%", status: "success" }} spark={[3, 5, 4, 7, 6, 9, 8]} sparkSummary="Tendencia al alza en 7 periodos" /></Cell>
          <Cell label="Sparkline"><Sparkline values={[4, 6, 5, 8, 7, 10, 9, 12]} label="Serie de ejemplo" /></Cell>
          <Cell label="Progress ring"><ProgressRing percent={68} label="68% del presupuesto" /></Cell>
          <Cell label="Progreso presupuestal" wide>
            <div className="budget-items progress-specimens lab-full">
              <div className="budget-item">
                <div><strong>Sin consumo</strong><span>S/ 0 / S/ 1,950</span></div>
                <ProgressTrack label="Uso sin consumo" percent={0} color="var(--color-data-housing)" valueText="0% utilizado" />
                <small>0% utilizado · S/ 1,950 disponible</small>
              </div>
              <div className="budget-item">
                <div><strong>Vivienda</strong><span>S/ 1,420 / S/ 1,950</span></div>
                <ProgressTrack label="Uso de Vivienda" percent={73} color="var(--color-data-housing)" valueText="73% utilizado" />
                <small>73% utilizado · S/ 530 disponible</small>
              </div>
              <div className="budget-item">
                <div><strong>Sobre el presupuesto</strong><span>S/ 2,106 / S/ 1,950</span></div>
                <ProgressTrack label="Uso sobre el presupuesto" percent={108} color="var(--color-data-outflow)" valueText="108% utilizado, sobre el presupuesto" />
                <small>108% utilizado · S/ 156 sobre el presupuesto</small>
              </div>
            </div>
          </Cell>
          <Cell label="Hour heat map" wide><HourHeatMap buckets={[0, 0, 1, 0, 2, 4, 3, 6, 8, 5, 4, 7, 9, 6, 3, 5, 8, 12, 10, 7, 4, 2, 1, 0]} currency="PEN" /></Cell>
        </Family>

        <Family id="flow-domains" title="Ingresos y Gastos · recipes compartidos" note="La taxonomía usa la misma sección en ambos dominios. Gastos organiza el presupuesto en tres niveles: general, categoría y subcategoría.">
          <Cell label="FlowTaxonomyWorkspace · consumidor espejo" wide>
            <div className="lab-full">
              <FlowTaxonomyWorkspace domain="Ingresos">
                <div className="source-list">
                  <div className="source-editor-row"><span className="transaction-icon" aria-hidden="true">💼</span><div><strong>Trabajo</strong><span>Categoría de ingreso</span></div></div>
                  <div className="source-editor-row is-child"><span className="transaction-icon" aria-hidden="true">↳</span><div><strong>Sueldo</strong><span>Subcategoría de ingreso</span></div></div>
                </div>
              </FlowTaxonomyWorkspace>
            </div>
          </Cell>
          <Cell label="ExpenseBudgetPlanner · presupuesto por niveles" wide>
            <div className="lab-full"><ExpenseBudgetPlanner doc={budgetSpecimenDoc} monthKey={demoMonth} /></div>
          </Cell>
        </Family>

        <Family id="domain-workspaces" title="Workspaces financieros ejecutables" note="Los specimens son los mismos dueños React que consume el producto; aquí no se sustituyen por markup parecido ni por una clase CSS privada.">
          {/* El acuerdo del hogar, con el mismo dueño React que consume Hogar ›
              Acuerdos. Dos integrantes de mentira bastan: lo que el espécimen
              tiene que enseñar es la forma de la fila y su editor, no un caso. */}
          <Cell label="Hogar · acuerdos" wide>
            <div className="lab-full">
              <HouseholdAgreements doc={doc} members={[{ id: "kit-a", name: "Gonzalo" }, { id: "kit-b", name: "Rocco" }]} currency="PEN" />
            </div>
          </Cell>
          <Cell label="Ingresos · movimientos" wide><div className="lab-full"><IncomeView tab="movimientos" doc={doc} monthKey={demoMonth} transactions={kitTransactions} categories={kitCategories} onAdd={() => undefined} onEdit={() => undefined} onDelete={() => false} /></div></Cell>
          <Cell label="Ingresos · categorías" wide><div className="lab-full"><IncomeView tab="categorias" doc={doc} monthKey={demoMonth} transactions={kitTransactions} categories={kitCategories} onAdd={() => undefined} onEdit={() => undefined} onDelete={() => false} /></div></Cell>
          <Cell label="Gastos · movimientos" wide><div className="lab-full"><ExpensesView tab="movimientos" doc={doc} monthKey={demoMonth} transactions={kitTransactions} categories={kitCategories} onAdd={() => undefined} onEdit={() => undefined} onDelete={() => false} /></div></Cell>
          <Cell label="Gastos · categorías" wide><div className="lab-full"><ExpensesView tab="categorias" doc={doc} monthKey={demoMonth} transactions={kitTransactions} categories={kitCategories} onAdd={() => undefined} onEdit={() => undefined} onDelete={() => false} /></div></Cell>
          <Cell label="Gastos · presupuesto" wide><div className="lab-full"><ExpensesView tab="presupuesto" doc={doc} monthKey={demoMonth} transactions={kitTransactions} categories={kitCategories} onAdd={() => undefined} onEdit={() => undefined} onDelete={() => false} /></div></Cell>
          <Cell label="Cuentas" wide><div className="lab-full"><AccountsView doc={doc} /></div></Cell>
          <Cell label="Crédito" wide><div className="lab-full"><CreditView doc={doc} /></div></Cell>
          <Cell label="Ahorro" wide><div className="lab-full"><SavingsView doc={doc} /></div></Cell>
        </Family>

        {/* ——— CONTROLES TEMPORALES ——— */}
        <Family id="temporal" title="Controles temporales" note="Selector de mes y horizonte Mes / Semestre / Año. El horizonte cambia el grano y la serie real del gráfico del Kit.">
          <Cell label="Selector de mes" wide><MonthSelector monthKey={demoMonth} onChange={setDemoMonth} /></Cell>
          <Cell label="Horizonte de gráfico"><TrendRangeControl value={rng} onChange={setRng} /></Cell>
          <Cell label="Pestañas compactas de Análisis · instrumento real" wide>
            <AnalysisTabs value={analysisTab} onChange={setAnalysisTab} preview />
          </Cell>
          <Cell label="Subpestañas del riel · instrumento real">
            <div className="kit-rail-analysis-specimen"><AnalysisTabs value={analysisTab} onChange={setAnalysisTab} variant="rail" /></div>
          </Cell>
        </Family>

        <Family id="carousel" title="Carrusel de dinero · sistema real" note="La misma composición, datos, teclado y movimiento que abre Inicio · Tarjetas; el Kit no mantiene una imitación paralela.">
          <Cell label="CardCarousel · estado vivo del perfil local" wide>
            <div className="lab-full"><CardCarousel doc={doc} onAdd={() => setDialogDemoOpen(true)} /></div>
          </Cell>
        </Family>

        <Family id="calendar" title="Calendario financiero · instrumento real" note="La misma superficie mensual de Inicio · Calendario, con ingreso, gasto fuerte, vencimientos, foco roving y lectura exacta.">
          <Cell label="FinancialCalendarInstrument · mes seleccionado" wide>
            <div className="lab-full"><FinancialCalendarInstrument doc={doc} monthKey={demoMonth} movementCount={displayTransactions(doc).filter((movement) => movement.date.startsWith(demoMonth)).length} /></div>
          </Cell>
        </Family>

        <Family id="overview" title="Inicio · instrumentos reales" note="Actividad reciente y consumo del presupuesto nacen aquí y se consumen sin markup paralelo en Inicio · Tarjetas.">
          <Cell label="Actividad reciente + consumo del mes" wide>
            <div className="overview-grid kit-overview-instruments lab-full">
              <div className="overview-main">
                <OverviewRecentActivity transactions={kitTransactions} categories={kitCategories} onOpenExpenses={() => undefined} onAddExpense={() => setDialogDemoOpen(true)} />
              </div>
              <aside className="analysis-stack">
                <OverviewBudgetInstrument rows={[
                  { id: "kit-housing", label: "Vivienda", usedLabel: "S/ 1,420.00", budgetLabel: "S/ 1,950.00", percent: 73, color: "var(--color-data-housing)", status: "S/ 530.00 restantes", valueText: "73% utilizado" },
                  { id: "kit-food", label: "Alimentación", usedLabel: "S/ 632.40", budgetLabel: "S/ 900.00", percent: 70, color: "var(--color-data-food)", status: "S/ 267.60 restantes", valueText: "70% utilizado" },
                  { id: "kit-services", label: "Recibos", usedLabel: "S/ 462.00", budgetLabel: "S/ 410.00", percent: 113, color: "var(--color-data-outflow)", status: "Sobre el presupuesto", valueText: "113% utilizado, sobre el presupuesto" }
                ]} />
              </aside>
            </div>
          </Cell>
        </Family>

        <Family id="analysis" title="Lectura analítica exacta" note="Las bandas de hallazgos y tablas visibles son recetas del Kit; acompañan los gráficos para que ninguna conclusión dependa del color o del puntero.">
          <Cell label="Banda de hallazgos" wide>
            <AnalysisInsightBand
              className="lab-full"
              ariaLabel="Ejemplo de hallazgos del mes"
              items={[
                { id: "salary", icon: IconInflow, label: "Sueldo base", value: "S/ 6,800.00", detail: "Planilla mensual · 1 jul" },
                { id: "spent", icon: IconOutflow, label: "Gastado", value: "S/ 2,352.00", detail: "35% de los ingresos" },
                { id: "balance", icon: IconBalance, label: "Saldo del mes", value: "S/ 5,348.00", detail: "S/ 7,700.00 − S/ 2,352.00" }
              ]}
            />
          </Cell>
          <Cell label="Tabla exacta" wide>
            <DomainPanel className="trend-detail-panel lab-full" aria-label="Ejemplo de detalle mensual">
              <PanelHeading eyebrow="DATOS EXACTOS · JULIO" title="Saldo diario"><span className="trend-detail-count">31 días</span></PanelHeading>
              <AnalysisExactTable
                ariaLabel="Ingresos, gastos y saldo acumulado por día"
                periodLabel="Día"
                resultLabel="Saldo"
                rows={[
                  { id: "day-1", period: "1", income: "S/ 6,800.00", outflow: "S/ 0.00", result: "S/ 6,800.00" },
                  { id: "day-2", period: "2", income: "S/ 900.00", outflow: "S/ 0.00", result: "S/ 7,700.00" },
                  { id: "day-3", period: "3", income: "S/ 0.00", outflow: "S/ 1,200.00", result: "S/ 6,500.00" }
                ]}
              />
            </DomainPanel>
          </Cell>
        </Family>

        <Family id="analysis-trends" title="Tendencias · recorrido financiero real" note="Mes, semestre y año comparten una sola composición: ingresos y gastos, hallazgos exactos, acumulado, composición y tabla verificable.">
          <Cell label="Recorrido sueldo → gasto → saldo" wide>
            <AnalysisTrendsInstrument
              className="lab-full"
              mainEyebrow={`${kitTrendHorizon} · POR ${kitTrendGrain.toUpperCase()}`}
              mainTitle={rng === "month" ? "Saldo líquido y gasto acumulado" : "Ingresos y gastos"}
              rangeControl={<TrendRangeControl value={rng} onChange={setRng} />}
              primaryChart={rng === "month" ? <>
                <BalanceTrajectoryChart balance={kitCashBalance} expense={kitCashExpense} labels={kitCashLabels} />
                <p className="chart-note">El saldo refleja cuentas líquidas; las compras con tarjeta entran al gasto desde su fecha.</p>
              </> : <LineDuo a={horizonSeries.income} b={horizonSeries.expense} labels={horizonSeries.labels} />}
              insightAriaLabel={rng === "month" ? "Recorrido financiero del mes" : `Resumen del ${kitTrendHorizon.toLowerCase()}`}
              insightItems={rng === "month" ? [
                { id: "kit-opening", icon: IconBalance, label: "Saldo inicial", value: KIT_MONEY.format(kitCashBalance[0]), detail: "cuentas líquidas al iniciar" },
                { id: "kit-closing", icon: IconBalance, label: "Saldo al cierre", value: KIT_MONEY.format(kitCashBalance.at(-1) ?? 0), detail: "saldo líquido registrado" },
                { id: "kit-spent", icon: IconOutflow, label: "Gasto acumulado", value: KIT_MONEY.format(kitTrendExpense), detail: `${sharePercentLabel((kitTrendExpense / kitTrendIncome) * 100)} de los ingresos` }
              ] : [
                { id: "kit-income", icon: IconInflow, label: "Ingresos", value: KIT_MONEY.format(kitTrendIncome), detail: `${sharePercentLabel((kitTrendIncome / kitTrendExpense) * 100)} de los gastos` },
                { id: "kit-margin", icon: IconBalance, label: "Margen", value: KIT_MONEY.format(kitTrendMargin), detail: `${sharePercentLabel((kitTrendMargin / kitTrendIncome) * 100)} de los ingresos`, negative: kitTrendMargin < 0 },
                { id: "kit-peak", icon: IconOutflow, label: "Pico de gasto", value: KIT_MONEY.format(kitPeakExpense), detail: `${kitTrendGrain.toLowerCase()} ${horizonSeries.labels[kitPeakIndex]}` }
              ]}
              cumulativeEyebrow={`${rng === "month" ? "RECORRIDO" : "MARGEN"} · ${kitTrendHorizon}`}
              cumulativeTitle={rng === "month" ? "Variación neta del mes" : "Cómo se acumula"}
              cumulativeChart={<AreaChart values={kitTrendCumulative} labels={horizonSeries.labels} label={rng === "month" ? "Saldo acumulado por día" : "Margen acumulado"} color="var(--color-data-inicio)" curve={rng === "month" ? "step" : "smooth"} />}
              compositionEyebrow={`COMPOSICIÓN · ${kitTrendHorizon}`}
              compositionTitle="En qué se fue"
              compositionChart={<DonutKit label={`En qué se fue · ${kitTrendHorizon.toLowerCase()}`} segments={[
                { label: "Vivienda", value: 1280, color: "var(--color-data-housing)" },
                { label: "Alimentación", value: 940, color: "var(--color-data-food)" },
                { label: "Movilidad", value: 620, color: "var(--color-data-transport)" },
                { label: "Tiempo libre", value: 410, color: "var(--color-data-leisure)" }
              ]} />}
              detailPanelLabel={rng === "month" ? "Detalle del recorrido mensual" : `Detalle por ${kitTrendGrain.toLowerCase()}`}
              detailEyebrow={`DATOS EXACTOS · ${kitTrendHorizon}`}
              detailTitle={rng === "month" ? "Saldo líquido día a día" : `Detalle por ${kitTrendGrain.toLowerCase()}`}
              detailCount={`${horizonSeries.labels.length} ${rng === "month" ? "días" : "meses"}`}
              detailTableLabel={rng === "month" ? "Ingresos, gastos y saldo líquido por día" : "Ingresos, gastos y margen por mes"}
              periodLabel={kitTrendGrain}
              resultLabel={rng === "month" ? "Saldo" : "Margen"}
              detailRows={horizonSeries.labels.map((label, index) => {
                const result = rng === "month" ? kitCashBalance[index + 1] : kitTrendResults[index];
                return { id: `kit-trend-${label}`, period: label, income: KIT_MONEY.format(horizonSeries.income[index] ?? 0), outflow: KIT_MONEY.format(horizonSeries.expense[index] ?? 0), result: KIT_MONEY.format(result), negative: result < 0 };
              })}
            />
          </Cell>
        </Family>

        <Family id="analysis-plan" title="Presupuesto mensual · instrumentos reales" note="La comparación usado/presupuesto y la proyección fija son los mismos instrumentos que consume Análisis; el Kit gobierna su estructura, estados y lectura exacta.">
          <Cell label="Presupuesto mensual · comparación y compromisos" wide>
            <AnalysisKpiWorkspace
              ariaLabel="Presupuesto mensual y comparación real"
              className="analysis-plan-workspace lab-full"
              kpis={<>
                <KpiTile label="Presupuesto mensual" value="S/ 4,400.00" detail="3 categorías con presupuesto" />
                <KpiTile label="Consumido" value="92%" trend={{ direction: "flat", text: "1 sobre el presupuesto", status: "danger" }} detail="S/ 4,070.00" />
                <KpiTile label="Disponible" value="S/ 330.00" trend={{ direction: "flat", text: "por asignar", status: "success" }} />
              </>}
            >
              <div className="domain-cols with-rail">
                <AnalysisBudgetInstrument
                  rows={[
                    { id: "home", label: "Hogar", usedLabel: "S/ 1,900.00", budgetLabel: "S/ 1,800.00", percent: 106, over: true, status: "S/ 100.00 sobre el presupuesto" },
                    { id: "food", label: "Comida", usedLabel: "S/ 850.00", budgetLabel: "S/ 1,100.00", percent: 77, status: "77% utilizado · S/ 250.00 disponible" },
                    { id: "mobility", label: "Movilidad", usedLabel: "S/ 1,320.00", budgetLabel: "S/ 1,500.00", percent: 88, status: "88% utilizado · S/ 180.00 disponible" }
                  ]}
                  chart={<BarDuo a={[1900, 850, 1320]} b={[1800, 1100, 1500]} labels={["Hogar", "Comida", "Movilidad"]} />}
                />
                <div className="domain-rail">
                  <AnalysisFixedCommitments
                    rows={[
                      { id: "education", label: "Educación", emoji: "🎓", monthlyLabel: "S/ 420.00", annualLabel: "S/ 5,040.00", share: 68, color: "var(--color-data-leisure)" },
                      { id: "health", label: "Salud", emoji: "❤️", monthlyLabel: "S/ 148.00", annualLabel: "S/ 1,776.00", share: 24, color: "var(--color-data-other)" },
                      { id: "leisure", label: "Tiempo libre", emoji: "🎉", monthlyLabel: "S/ 48.90", annualLabel: "S/ 586.80", share: 8, color: "var(--color-data-leisure)" }
                    ]}
                    monthlyTotal="S/ 616.90"
                    annualTotal="S/ 7,402.80"
                  />
                </div>
              </div>
              <AnalysisCommitmentBurdenPanel chart={<CommitmentBurdenChart values={[32, 31, 29, 34, 30, null]} labels={["Ago", "Sep", "Oct", "Nov", "Dic", "Ene"]} fixedLabels={["S/ 2,176.00", "S/ 2,108.00", "S/ 2,059.00", "S/ 2,312.00", "S/ 2,205.00", "—"]} incomeLabels={["S/ 6,800.00", "S/ 6,800.00", "S/ 7,100.00", "S/ 6,800.00", "S/ 7,350.00", "—"]} />} />
            </AnalysisKpiWorkspace>
          </Cell>
        </Family>

        <Family id="analysis-patterns" title="Patrones de gasto · instrumento real" note="Ritmo horario, mapa de 24 horas y composición por medio se revisan como una sola lectura profesional y exacta.">
          <Cell label="Patrones por hora y medio de pago" wide>
            <AnalysisKpiWorkspace
              ariaLabel="Patrones de gasto y hallazgos principales"
              className="analysis-patterns-workspace lab-full"
              kpis={<>
                <KpiTile label="Hora de mayor gasto" value="09:00" detail="S/ 840.00" />
                <KpiTile label="Medio principal" value="Débito" detail="54% · S/ 1,680.00" />
                <KpiTile label="Movimientos de gasto" value="18" detail="en julio de 2026" />
              </>}
            >
              <AnalysisPatternsInstrument
                hourChart={<BarChart values={[120, 240, 510, 840, 620, 390, 280, 140]} labels={["00h", "03h", "06h", "09h", "12h", "15h", "18h", "21h"]} highlight={3} label="Gasto por franja horaria" color="var(--color-data-outflow)" />}
                hourBuckets={[40, 20, 60, 90, 120, 180, 240, 320, 460, 840, 620, 410, 280, 330, 220, 190, 360, 510, 420, 290, 180, 140, 90, 50]}
                mediumChart={<DonutKit label="Gasto neto positivo por medio de pago" segments={[
                  { label: "Débito", value: 1680, color: "var(--color-data-inicio)" },
                  { label: "Crédito", value: 940, color: "var(--color-data-outflow)" },
                  { label: "Efectivo", value: 480, color: "var(--color-data-leisure)" }
                ]} />}
                mediumNote="S/ 84.00 en devoluciones netas ya fueron descontadas de la composición."
                structureChart={<StackedBarDuo a={[1800, 1800, 1920, 1920, 1950, 1950]} b={[1400, 1000, 1680, 1180, 2250, 500]} labels={["Feb", "Mar", "Abr", "May", "Jun", "Jul"]} />}
                spendingDeviationChart={<SpendingDeviationChart values={[-620, 180, -240, 540, 140, null]} labels={["Ago", "Sep", "Oct", "Nov", "Dic", "Ene"]} />}
                concentrationChart={<CategoryConcentrationChart restAt={5} shares={[38, 24, 16, 11, 7, 4]} cumulative={[38, 62, 78, 89, 96, 100]} labels={["Vivienda", "Comida", "Transp.", "Ocio", "Salud", "Otros"]} amountLabels={["S/ 9,500.00", "S/ 6,000.00", "S/ 4,000.00", "S/ 2,750.00", "S/ 1,750.00", "S/ 1,000.00"]} />}
              />
            </AnalysisKpiWorkspace>
          </Cell>
        </Family>

        <Family id="analysis-purchases" title="Compras · instrumento real" note="Frecuencia, días activos, importe típico y devoluciones viven en una subpestaña propia para no sobrecargar Gastos.">
          <Cell label="Actividad e importe de compras" wide>
            <AnalysisKpiWorkspace
              ariaLabel="Frecuencia e importe de compras registradas"
              className="analysis-purchases-workspace lab-full"
              kpis={<>
                <KpiTile label="Compras del mes" value="11" detail="8 días con gasto" />
                <KpiTile label="Compra mediana" value="S/ 59.00" detail="la mitad quedó por debajo y la mitad por encima" />
                <KpiTile label="Devoluciones" value="S/ 35.00" detail="dinero devuelto registrado en el mes" />
              </>}
            >
              <AnalysisExpenseActivityInstrument
                frequencyChart={<BarDuo a={[19, 22, 17, 28, 24, 11]} b={[12, 14, 10, 17, 15, 8]} labels={["Feb", "Mar", "Abr", "May", "Jun", "Jul"]} aLabel="Compras" bLabel="Días con gasto" unit="" aColor="var(--color-data-outflow)" bColor="var(--color-data-other)" aClass="lg-weekly-expense" bClass="lg-fixed" />}
                ticketChart={<BarDuo a={[92, 86, 104, 78, 96, 88]} b={[61, 58, 67, 54, 62, 59]} labels={["Feb", "Mar", "Abr", "May", "Jun", "Jul"]} aLabel="Promedio" bLabel="Mediana" aColor="var(--color-data-outflow)" bColor="var(--color-data-inicio)" aClass="lg-weekly-expense" bClass="lg-plan" />}
                refundsChart={<BarDuo a={[1748, 1892, 1768, 2184, 2304, 968]} b={[60, 0, 120, 45, 84, 35]} labels={["Feb", "Mar", "Abr", "May", "Jun", "Jul"]} aLabel="Compras brutas" bLabel="Devuelto" aColor="var(--color-data-outflow)" bColor="var(--color-data-income)" aClass="lg-weekly-expense" bClass="lg-weekly-income" />}
                upperRangeChart={<BarDuo a={[180, 170, 220, 160, 205, 175]} b={[420, 390, 510, 360, 480, 310]} labels={["Feb", "Mar", "Abr", "May", "Jun", "Jul"]} aLabel="Percentil 90" bLabel="Compra mayor" aColor="var(--color-data-inicio)" bColor="var(--color-data-outflow)" aClass="lg-plan" bClass="lg-weekly-expense" />}
              />
            </AnalysisKpiWorkspace>
          </Cell>
        </Family>

        <Family id="analysis-rhythm" title="Ritmo y fechas · instrumento real" note="La presión temporal se revisa en su propia subpestaña para no saturar la lectura de gasto.">
          <Cell label="Ritmo del ciclo y próximas fechas" wide>
            <AnalysisTemporalPressureInstrument
              pressureMap={<SpendingPressureHeatmap observedMonths={6} cells={Array.from({ length: 35 }, (_, index) => { const value = index % 6 === 0 ? 0 : ((index * 137) % 920) + 40; return { weekIndex: Math.floor(index / 7), weekdayIndex: index % 7, value, amountLabel: KIT_MONEY.format(value), movementCount: value ? index % 4 + 1 : 0 }; })} />}
              weeklyChart={<BarDuo a={[5200, 800, 1200, 900, 300]} b={[1800, 2100, 1450, 1950, 760]} labels={["S1", "S2", "S3", "S4", "S5"]} aLabel="Ingreso promedio" bLabel="Gasto promedio" aColor="var(--color-data-income)" bColor="var(--color-data-outflow)" aClass="lg-weekly-income" bClass="lg-weekly-expense" />}
              upcomingChart={<UpcomingOutflowChart values={Array.from({ length: 31 }, (_, index) => index === 3 ? 1650 : index === 6 ? 2140 : index === 12 ? 420 : index === 20 ? 190 : 0)} labels={Array.from({ length: 31 }, (_, index) => index === 0 ? "Hoy" : `${index + 19} jul`)} />}
              spendingDaysChart={<CategoryConcentrationChart shares={[28, 21, 16, 12, 9, 8, 6]} cumulative={[28, 49, 65, 77, 86, 94, 100]} labels={["3 abr", "1 may", "16 jun", "28 mar", "7 abr", "22 may", "Otros días"]} amountLabels={["S/ 1,650.00", "S/ 1,240.00", "S/ 940.00", "S/ 710.00", "S/ 530.00", "S/ 470.00", "S/ 350.00"]} caption="Concentración del gasto por fecha" itemLabel="Fecha" description="Participación y participación acumulada del gasto por fecha registrada." />}
            />
          </Cell>
        </Family>

        <Family id="analysis-report" title="Reporte analítico · sistema real" note="La vista previa y su estado vacío pertenecen al Kit; Reportes aporta los datos y la exportación.">
          <Cell label="Reporte y exportación" wide>
            <AnalysisKpiWorkspace
              ariaLabel="Reporte mensual y resumen del periodo"
              className="analysis-report-workspace lab-full"
              kpis={<>
                <KpiTile label="Periodo" value="Julio de 2026" detail="3 movimientos en el reporte" />
                <KpiTile label="Ingresos" value="S/ 6,800.00" detail="Ingresos del mes seleccionado" />
                <KpiTile label="Gastos" value="S/ 1,484.50" detail="Gastos netos del mes seleccionado" />
                <KpiTile label="Balance" value="S/ 5,315.50" trend={{ direction: "up", text: "saldo positivo", status: "success" }} />
              </>}
            >
              <AnalysisReportInstrument
                ariaLabel="Vista previa del reporte de julio de 2026"
                scope="Incluye los ingresos y gastos visibles de julio de 2026. Las columnas exportadas son fecha, descripción, tipo, categoría, comportamiento e importe."
                rows={[
                  { id: "report-income", date: "2026-07-01", description: "Planilla mensual", type: "Ingreso", category: "Sueldo", amount: "S/ 6,800.00" },
                  { id: "report-housing", date: "2026-07-03", description: "Alquiler", type: "Gasto", category: "Vivienda", amount: "S/ 1,200.00" },
                  { id: "report-food", date: "2026-07-06", description: "Mercado semanal", type: "Gasto", category: "Alimentación", amount: "S/ 284.50" }
                ]}
                onExport={() => undefined}
              />
            </AnalysisKpiWorkspace>
          </Cell>
        </Family>

        <Family id="analysis-guidance" title="Indicadores financieros · sistema real" note="La banda de KPIs, la explicación y su fórmula desplegable forman el mismo workspace exacto de Indicadores; el Kit no mantiene tarjetas imitadas.">
          <Cell label="Indicadores + lectura y cálculo verificable" wide>
            <AnalysisIndicatorsInstrument
              className="lab-full"
              kpis={<>
                <KpiTile label="Patrimonio neto" value="S/ 23,578.00" trend={{ direction: "up", text: "en alza", status: "success" }} spark={[18200, 19100, 18700, 20400, 21800, 23578]} sparkSummary="Patrimonio neto de seis meses" />
                <KpiTile label="Ritmo de gasto" value="76%" trend={{ direction: "down", text: "bajo tu ritmo", status: "success" }} detail="Proyección S/ 3,120.00" />
                <KpiTile label="Gasto vs. mes pasado" value="−18%" trend={{ direction: "down", text: "menos que el mes pasado", status: "success" }} detail="Promedio S/ 3,280.00" />
                <KpiTile label="Devengado vs. caja PEN" value="S/ 4,448.00" detail="Caja: S/ 4,448.00 · ingreso: S/ 7,700.00" />
                <KpiTile label="Devengado vs. caja USD" value="$ 180.00" detail="Caja: $ 180.00 · ingreso: $ 0.00" />
              </>}
              disclaimer={GUIDANCE_DISCLAIMER}
              defaultOpenId="net-worth"
              snapshot={{
                incomeLabel: "S/ 6,800.00",
                expenseLabel: "S/ 2,352.00",
                availableLabel: "S/ 4,448.00",
                liquidBalanceLabel: "S/ 31,990.00",
                averageExpenseLabel: "S/ 2,352.00",
                expensePercent: 35,
                savingsPercent: 65,
                coverageMonths: 13.6,
                coverageDays: 408
              }}
              items={[
                { id: "net-worth", label: "Patrimonio neto", value: "S/ 23,578.00", detail: "Cuentas y ahorros respaldados, menos deuda de tarjetas y préstamos.", formula: "Cuentas + ahorros respaldados − deuda de tarjetas − saldo de préstamos." },
                { id: "savings-rate", label: "Tasa de ahorro", value: "65%", percent: 65, detail: "Quedan S/ 4,448.00 de S/ 6,800.00 ingresados.", formula: "Máx(ingreso − gasto devengado, 0) ÷ ingreso × 100." },
                { id: "fixed-ratio", label: "Gasto fijo / ingreso", value: "8%", percent: 8, detail: "Parte del ingreso destinada a gastos fijos.", formula: "Gasto fijo del mes ÷ ingreso del mes × 100." },
                { id: "runway", label: "Cobertura de tu saldo", value: "~408 días", detail: "Basado en un gasto promedio de S/ 2,352.00 al mes.", formula: "Saldo líquido ÷ (gasto promedio mensual ÷ 30)." },
                { id: "coverage-months", label: "Meses de cobertura", value: "13.6", detail: "La cobertura del saldo expresada en meses.", formula: "Saldo líquido ÷ gasto promedio mensual." }
              ]}
              analytics={<>
              <AnalysisFinancialHealthInstrument
                netWorthChart={<NetWorthHistoryChart holdings={[18200, 18700, 19100, 19800, 20400, 20900, 21800, 22100, 22900, 23500, 24100, 24800]} debt={[5100, 4900, 5200, 5000, 4600, 4500, 4100, 4000, 3900, 3800, 3700, 3600]} netWorth={[13100, 13800, 13900, 14800, 15800, 16400, 17700, 18100, 19000, 19700, 20400, 21200]} labels={["ago", "sep", "oct", "nov", "dic", "ene", "feb", "mar", "abr", "may", "jun", "jul"]} />}
                holdingsLabel="S/ 24,800.00"
                debtLabel="S/ 3,600.00"
                netWorthLabel="S/ 21,200.00"
                coverageChart={<CoverageHistoryChart values={[2.2, 2.4, 2.5, 2.3, 2.6, 2.7, 2.8, 3.0, 3.1, 3.2, 3.4, 3.6]} labels={["ago", "sep", "oct", "nov", "dic", "ene", "feb", "mar", "abr", "may", "jun", "jul"]} />}
                coverageLabel="3.6 meses"
                coverageBasis="S/ 2,352.00/mes · 3 meses observados"
                debtChart={<DebtUtilizationChart values={[42, 18]} labels={["Visa", "Amex"]} debtLabels={["S/ 4,200.00", "S/ 900.00"]} limitLabels={["S/ 10,000.00", "S/ 5,000.00"]} />}
                debtRows={[
                  { id: "visa", label: "Visa", utilizationLabel: "42%", debtLabel: "S/ 4,200.00", limitLabel: "S/ 10,000.00", dueLabel: "Vence 5 ago · pago actual S/ 2,140.00" },
                  { id: "amex", label: "Amex", utilizationLabel: "18%", debtLabel: "S/ 900.00", limitLabel: "S/ 5,000.00", dueLabel: "Vence 12 ago · pago actual S/ 420.00" }
                ]}
                forecastChart={<KnownCashForecastChart values={[12360, 12360, 10710, 10610, 8660, 15460]} labels={["Hoy", "22 jul", "25 jul", "28 jul", "3 ago", "18 ago"]} />}
                forecastRows={[
                  { id: "visa-payment", dateLabel: "25 jul", label: "Pago Visa", kindLabel: "Pago de tarjeta", amountLabel: "S/ 2,140.00" },
                ]}
                forecastOpeningLabel="S/ 12,360.00"
                forecastClosingLabel="S/ 15,460.00"
              />
              <AnalysisIncomeMarginInstrument
                marginChart={<MarginHistoryChart values={[980, 1240, 620, 1540, 1180, 920, 1860, 1320, 980, 1710, 1440, null]} labels={["ago", "sep", "oct", "nov", "dic", "ene", "feb", "mar", "abr", "may", "jun", "jul"]} incomeLabels={["S/ 6,800.00", "S/ 6,800.00", "S/ 7,100.00", "S/ 6,800.00", "S/ 7,350.00", "S/ 6,800.00", "S/ 8,000.00", "S/ 6,800.00", "S/ 6,800.00", "S/ 8,000.00", "S/ 7,400.00", "—"]} expenseLabels={["S/ 5,820.00", "S/ 5,560.00", "S/ 6,480.00", "S/ 5,260.00", "S/ 6,170.00", "S/ 5,880.00", "S/ 6,140.00", "S/ 5,480.00", "S/ 5,820.00", "S/ 6,290.00", "S/ 5,960.00", "—"]} />}
                rateChart={<MarginRateChart values={[14.4, 18.2, 8.7, 22.6, 16.1, 13.5, 23.3, 19.4, 14.4, 21.4, 19.5, null]} labels={["ago", "sep", "oct", "nov", "dic", "ene", "feb", "mar", "abr", "may", "jun", "jul"]} />}
                sourceChart={<CategoryConcentrationChart restAt={3} shares={[71, 17, 8, 4]} cumulative={[71, 88, 96, 100]} labels={["Planilla", "Proyectos", "Alquiler", "Otros"]} amountLabels={["S/ 61,200.00", "S/ 14,650.00", "S/ 6,900.00", "S/ 3,450.00"]} caption="Concentración por fuente de ingreso" itemLabel="Fuente" description="Participación y participación acumulada del ingreso por fuente registrada." shareLabel="Parte del ingreso" />}
                timingChart={<IncomeTimingChart values={[72, 72, 72, 72, 72, 76, 76, 76, 76, 76, 76, 76, 82, 82, 82, 82, 82, 82, 82, 82, 88, 88, 88, 88, 88, 94, 94, 94, 94, 100, 100]} labels={Array.from({ length: 31 }, (_, index) => `Día ${index + 1}`)} amountLabels={Array.from({ length: 31 }, (_, index) => index === 0 ? "S/ 61,200.00" : index === 5 ? "S/ 3,450.00" : index === 12 ? "S/ 5,100.00" : index === 20 ? "S/ 5,100.00" : index === 25 ? "S/ 5,100.00" : index === 29 ? "S/ 5,250.00" : "S/ 0.00")} />}
              />
              <AnalysisDebtSavingsInstrument
                debtChart={<AreaChart values={[5100, 4900, 5200, 5000, 4600, 4500, 4100, 4000, 3900, 3800, 3700, 3600]} labels={["ago", "sep", "oct", "nov", "dic", "ene", "feb", "mar", "abr", "may", "jun", "jul"]} label="Deuda total" color="var(--color-data-outflow)" curve="step" />}
                cardFlowChart={<BarDuo a={[920, 640, 1100, 480, 720, 340, 890, 510, 460, 680, 420, 540]} b={[1100, 800, 700, 680, 1120, 440, 1300, 620, 560, 780, 520, 640]} labels={["ago", "sep", "oct", "nov", "dic", "ene", "feb", "mar", "abr", "may", "jun", "jul"]} aLabel="Compras nuevas" bLabel="Pagos" aColor="var(--color-data-outflow)" bColor="var(--color-data-income)" aClass="lg-weekly-expense" bClass="lg-weekly-income" />}
                goalHistoryChart={<GoalFundingHistoryChart contributions={[300, 450, 300, 600, 350, 500, 450, 700, 500, 650, 800, 900]} releases={[0, 0, 120, 0, 0, 180, 0, 0, 200, 0, 0, 0]} reserved={[1800, 2250, 2430, 3030, 3380, 3700, 4150, 4850, 5150, 5800, 6600, 7500]} labels={["ago", "sep", "oct", "nov", "dic", "ene", "feb", "mar", "abr", "may", "jun", "jul"]} />}
                goalPaceChart={<BarDuo a={[900, 600, 450]} b={[720, 820, 510]} labels={["Viaje", "Laptop", "Emergencia"]} aLabel="Ritmo reciente" bLabel="Necesario al mes" aColor="var(--color-data-income)" bColor="var(--color-data-inicio)" aClass="lg-weekly-income" bClass="lg-plan" />}
              />
              <AnalysisCashLowInstrument
                minimumChart={<AreaChart values={[4200, 3900, 3500, 4100, 3300, 2900, 3600, 3100, 2700, 3400, 3000, 2800]} labels={["ago", "sep", "oct", "nov", "dic", "ene", "feb", "mar", "abr", "may", "jun", "jul"]} label="Saldo mínimo" color="var(--color-data-inicio)" curve="step" />}
                openingLowChart={<BarDuo a={[6200, 5900, 5600, 6100, 5400, 5000, 5700, 5300, 4900, 5600, 5200, 5100]} b={[4200, 3900, 3500, 4100, 3300, 2900, 3600, 3100, 2700, 3400, 3000, 2800]} labels={["ago", "sep", "oct", "nov", "dic", "ene", "feb", "mar", "abr", "may", "jun", "jul"]} aLabel="Saldo inicial" bLabel="Saldo mínimo" aColor="var(--color-data-income)" bColor="var(--color-data-inicio)" aClass="lg-weekly-income" bClass="lg-plan" />}
                drawdownChart={<BarChart values={[2400, 2800, 3100, 2300, 3500, 3900, 2700, 3300, 4100, 2900, 3600, 3800]} labels={["ago", "sep", "oct", "nov", "dic", "ene", "feb", "mar", "abr", "may", "jun", "jul"]} label="Caída máxima intrames" color="var(--color-data-outflow)" />}
                pressureDaysChart={<BarDuo a={[8, 11, 14, 7, 16, 19, 10, 13, 18, 9, 15, 17]} b={[0, 0, 0, 0, 0, 2, 0, 0, 3, 0, 0, 1]} labels={["ago", "sep", "oct", "nov", "dic", "ene", "feb", "mar", "abr", "may", "jun", "jul"]} aLabel="Bajo saldo inicial" bLabel="En negativo" unit="" aColor="var(--color-data-other)" bColor="var(--color-data-outflow)" aClass="lg-fixed" bClass="lg-weekly-expense" />}
              />
              </>}
            />
          </Cell>
        </Family>

        <Family id="command" title="Paleta de comandos · sistema real" note="⌘K usa esta única implementación para rutas, captura, búsqueda y acceso manual al Kit Visual gobernado.">
          <Cell label="CommandPalette · abrir demostración" wide>
            <button type="button" className="button-primary" onClick={() => setPaletteDemoOpen(true)}><IconSearch aria-hidden="true" /> Abrir paleta ⌘K</button>
          </Cell>
        </Family>

        <Family id="dialog" title="Diálogo de movimiento · sistema real" note="Captura y edición comparten este diálogo, sus campos del Kit, validación, foco, capas y radios de selección.">
          <Cell label="TransactionDialog · abrir demostración" wide>
            <button type="button" className="button-primary is-outflow" onClick={() => setDialogDemoOpen(true)}><IconAdd aria-hidden="true" /> Abrir gasto</button>
          </Cell>
        </Family>

        {/* ——— ANIMACIÓN (Motion · respeta reduced-motion) ——— */}
        <Family id="motion" title="Animación" note="Motion (C5): conteo productivo, reveal-on-scroll, stagger y transición de ruta. Una sola escala 120/160/190/220/280/420 ms respeta tanto el sistema como la preferencia interna.">
          <Cell label="Número (spring)" wide>
            <div className="anim-demo">
              <strong className="anim-balance">S/ <AnimatedNumber value={bal} format={(n) => new Intl.NumberFormat("es-PE").format(Math.round(n))} /></strong>
              <div className="lab-btn-row">
                <button className="pill-button" onClick={() => setBal((b) => b + 1240)}>+ S/ 1,240</button>
                <button className="pill-button" onClick={() => setBal((b) => Math.max(0, b - 890))}>− S/ 890</button>
                <button className="pill-button" onClick={() => setBal(16238)}>Reset</button>
              </div>
            </div>
          </Cell>
          <Cell label="Reveal + stagger" wide>
            <Stagger className="anim-stagger">
              {["Ingreso", "Gasto fijo", "Ahorro", "Deuda"].map((t) => (
                <fx.div key={t} variants={staggerItem} className="anim-chip">{t}</fx.div>
              ))}
            </Stagger>
          </Cell>
        </Family>

        <Family id="navigation" title="Shell y navegación reales" note="La aplicación conserva un único riel desktop, una sola jerarquía activa y sus pestañas profesionales de Análisis. Estos enlaces abren las superficies reales; el Kit no mantiene una mini-app paralela.">
          <Cell label="DesktopRail · jerarquía y selección exactas" wide>
            <div className={`kit-shell-specimen ${kitRailCollapsed ? "rail-collapsed" : ""}`}>
              <DesktopRail
                items={kitRailItems}
                activeId="analisis"
                activeTab={analysisTab}
                collapsed={kitRailCollapsed}
                homeHref="#inicio/tarjetas"
                profiles={kitChoices}
                profile={kitChoices[0]}
                onNavigate={() => undefined}
                onTabChange={(tabId) => setAnalysisTab(tabId as AnalysisTabId)}
                onToggle={() => setKitRailCollapsed((current) => !current)}
                onAdd={() => undefined}
                onSearch={() => undefined}
                onSwitchProfile={() => undefined}
                onManageProfiles={() => undefined}
                preview
              />
            </div>
          </Cell>
          <Cell label="DesktopAccessibilityToolbar · reflujo de texto" wide>
            <div className="lab-full kit-toolbar-specimen">
              <DesktopAccessibilityToolbar profile={kitChoices[0]} onHome={() => undefined} onOpenCommand={() => setPaletteDemoOpen(true)} onAdd={() => setDialogDemoOpen(true)} onOpenMenu={() => undefined} preview />
            </div>
          </Cell>
          <Cell label="MobileTabBar · la navegación del teléfono" wide>
            {/* El espécimen se encierra en un marco de ancho de teléfono porque
                la barra se fija al borde inferior del visor: fuera de un marco
                que la contenga, se pegaría al final de la galería y no se vería
                como se ve en la mano. */}
            <div className="lab-full kit-touch-bar-specimen">
              <MobileTabBar items={kitTouchItems} preview />
            </div>
          </Cell>
          <Cell label="Rutas gobernadas" wide>
            <nav className="kit-catalog-list lab-full" aria-label="Rutas de producto gobernadas por el Kit">
              {([["inicio/resumen", "Inicio"], ["movimientos/todos", "Movimientos"], ["plan/presupuesto", "Plan"], ["deudas/tarjetas", "Deudas"], ["cuentas/resumen", "Cuentas y medios"], ["settings/cuenta", "Ajustes"]] as const).map(([route, label]) => (
                <a className="kit-catalog-item" href={`#${route}`} key={route}><span><strong>{label}</strong><small>abrir superficie real</small></span><em>ruta</em></a>
              ))}
            </nav>
          </Cell>
        </Family>

        <Family id="product-primitives" title="Estructura de producto · componentes reales" note="Cabecera de ruta, secciones, métricas, preferencias y carga salen de este único módulo del Kit. La app consume exactamente estas implementaciones; no hay copias locales.">
          <Cell label="PageIntro · SectionHeading · MoneyMetric · SettingRow · Toggle · LoadingView" wide>
            <div className="lab-full kit-product-primitives">
              <PageIntro eyebrow="RESUMEN" title="La forma del mes" subtitle="Tu dinero está encontrando espacio." monthScoped monthKey={demoMonth} onMonth={setDemoMonth} />
              <div className="kit-product-primitives-grid">
                <section className="paper-section route-surface">
                  <SectionHeading eyebrow="INICIO" title="Sueldo y consumo" action="Ver análisis" onAction={() => { window.location.hash = "analisis/tendencias"; }} />
                  <div className="metrics-strip">
                    <MoneyMetric label="Ingresos" value={6800} direction="up" detail="sueldo del periodo" formatValue={(value) => new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(value)} />
                    <MoneyMetric label="Gastos" value={2352} direction="down" detail="35% de los ingresos" formatValue={(value) => new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(value)} />
                  </div>
                </section>
                <section className="paper-section route-surface settings-section">
                  <SectionHeading eyebrow="EXPERIENCIA" title="Preferencia viva" />
                  <SettingRow icon={IconBalance} title="Movimiento funcional" detail="La preferencia usa el control del Kit"><Toggle checked={tOn} onChange={setTOn} label="Activar movimiento del ejemplo" /></SettingRow>
                </section>
              </div>
              <LoadingView label="Cargando una vista financiera" />
            </div>
          </Cell>
        </Family>

        <Family id="settings-profiles" title="Perfiles locales · instrumento real" note="La entrada sólo permite elegir y sale si el último perfil ya no se puede abrir; crear y renombrar perfiles pertenece al gestor de Ajustes, con el alta contenida en un popover.">
          <Cell label="ProfileSelectionHub · selector centrado" wide>
            <div className="lab-full kit-profile-hub-specimen">
              <ProfileSelectionHub
                profiles={kitChoices}
                onSelect={(profileId) => { setKitActiveProfileId(profileId); return true; }}
                onExit={() => undefined}
                preview
              />
            </div>
          </Cell>
          <Cell label="ProfilesInstrument · gestor local exacto" wide>
            <div className="lab-full kit-profiles-instrument">
              <ProfilesInstrument
                profiles={kitProfiles}
                activeProfileId={kitActiveProfileId}
                onCreate={(name, kind, linkedProfileIds) => { const id = `kit-profile-${kitProfiles.length + 1}`; setKitProfiles((current) => [...current, { id, name, kind, linkedProfileIds, currency: "PEN", updatedAt: Date.UTC(2026, 6, 20) }]); return id; }}
                onSwitch={(profileId) => { setKitActiveProfileId(profileId); return true; }}
                onRename={(profileId, name) => { setKitProfiles((current) => current.map((profile) => profile.id === profileId ? { ...profile, name } : profile)); return true; }}
                onSetAvatar={() => true}
                />
            </div>
          </Cell>
        </Family>

        <Family id="settings-data" title="Teléfono y respaldo · workspace real" note="Exportación, inspección previa, restauración y restablecimiento seguro pertenecen al Kit; la app conserva el parseo y las mutaciones locales.">
          <Cell label="DataResilienceWorkspace · restauración inspeccionada" wide>
            <div className="settings-grid lab-full kit-data-resilience">
              <DataResilienceWorkspace
                movementCount={24}
                onExport={() => undefined}
                  onExportEverything={() => undefined}
                  onRestoreEverything={async () => undefined}
                onInspectBackup={async () => ({ data: doc, movementCount: 23 })}
                onRestore={() => true}
                onReset={() => true}
                initialPreview={{ kind: "restore", inspection: { data: doc, movementCount: 23 } }}
                profileCount={3}
              />
            </div>
          </Cell>
        </Family>

        {/* ——— ESTADOS & FEEDBACK ——— */}
        <Family id="feedback" title="Estados y feedback" note="Vacío, carga, confirmación y avisos — estados que el contrato de estados exige.">
          <Cell label="Toast · componente real">
            <div className="lab-confirm-demo">
              {toastDemoOpen
                ? <ToastNotice className="lab-static-toast" message="Movimiento eliminado." action={{ label: "Deshacer", onAction: () => setToastDemoOpen(false) }} onDismiss={() => setToastDemoOpen(false)} />
                : <button type="button" className="button-secondary" onClick={() => setToastDemoOpen(true)}>Mostrar toast</button>}
            </div>
          </Cell>
          <Cell label="Banner · info" wide><StatusBanner tone="info">Estás viendo los datos guardados en este navegador.</StatusBanner></Cell>
          <Cell label="Banner · error" wide><StatusBanner tone="error" action={{ label: "Reintentar", onAction: () => undefined }}>No pudimos actualizar una fuente. Tus datos siguen disponibles.</StatusBanner></Cell>
          <Cell label="Carga de gráfico · componente real" wide><ChartLoading label="Cargando gráficos…" /></Cell>
          <Cell label="Lista vacía" wide><div className="lab-full"><TransactionList transactions={[]} categories={[]} emptyKind="fixed" emptyLabel="Sin gastos fijos este periodo" emptyDetail="Registra un compromiso estable para distinguirlo de los gastos flexibles." /></div></Cell>
          <Cell label="Cargando · componente real" wide><div className="lab-full"><LoadingView /></div></Cell>
          <Cell label="Confirmación destructiva · instrumento real" wide>
            <div className="lab-full lab-confirm-demo">
              <button className="button-secondary" type="button" onClick={() => setConfirmOpen((open) => !open)}>{confirmOpen ? "Cerrar ejemplo" : "Abrir confirmación"}</button>
              {confirmOpen && <InlineDeleteConfirmation ariaLabel="Confirmación destructiva de ejemplo" title="¿Retirar este elemento?" detail="Se conservará el historial relacionado antes de retirarlo." confirmLabel="Confirmar eliminación" autoFocusSafe={false} onCancel={() => setConfirmOpen(false)} onConfirm={() => setConfirmOpen(false)} />}
            </div>
          </Cell>
        </Family>
      </div>
      <CommandPalette
        destinations={destinosDelPerfil(false)}
        open={paletteDemoOpen}
        onOpenChange={setPaletteDemoOpen}
        onNavigate={(route) => { window.location.hash = route; }}
        onAdd={() => { setPaletteDemoOpen(false); setDialogDemoOpen(true); }}
        onSearch={() => { window.location.hash = "gastos"; }}
        onOpenKit={() => setPaletteDemoOpen(false)}
      />
      <TransactionDialog
        open={dialogDemoOpen}
        categories={kitCategories}
        categoryGroups={kitCategoryGroups}
        instruments={[]}
        accounts={kitAccounts}
        cards={kitCards}
        initialType="expense"
        onClose={() => setDialogDemoOpen(false)}
        onSubmit={() => { setDialogDemoOpen(false); return null; }}
      />
    </main>
  );
}
