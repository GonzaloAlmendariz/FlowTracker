import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  IconAdd,
  IconBalance,
  IconClose,
  IconConfirmed,
  IconContinue,
  IconDelete,
  IconDisclosure,
  IconEdit,
  IconExport,
  IconFilter,
  IconInflow,
  IconOffline,
  IconOutflow,
  IconOverview,
  IconPeriod,
  IconPlan,
  IconReports,
  IconRestore,
  IconSearch,
  IconSettings,
  IconTransactions,
  IconTune,
  IconWallet
} from "./lib/icons";
import { CatchMark, FlowSculpture } from "./components/Brand";
import { DonutChart, TrendChart } from "./components/Charts";
import { TransactionDialog } from "./components/TransactionDialog";
import { store, useStore } from "./state/useStore";
import {
  accountOptions,
  buildMovementInput,
  cardOptions,
  currency,
  dateLabel,
  displayCategories,
  displayTransactions,
  displayTrend,
  mediumKeyLabel,
  type DisplayCategory,
  type DisplayTx,
  type LedgerOption,
  type MovementForm,
  type TrendPoint
} from "./state/display";
import { AccountsView, CreditView, SavingsView } from "./components/Domains";
import { Planner } from "./components/Planner";
import { IncomeView, ExpensesView } from "./components/Flows";
import { TransactionList } from "./components/TransactionList";
import { Select } from "./components/Select";
import { accrualVsCash, netWorthView, type AccrualCashView, type CurrencyAmount } from "./state/views";
import { budgetPulseByGroup, expensesByHour, fixedCommitments, monthComparison, netWorthTrend, spendingByMedium, spendingPace } from "./data/selectors";
import { KpiTile, HourHeatMap } from "./components/KpiTile";
import { formatMoney, parseMoneyToMinor } from "./data/money";
import { monthKeyOf, todayISO } from "./data/dates";
import { guidance, GUIDANCE_DISCLAIMER, type GuidanceItem } from "./lib/guidance";
import type { Profile, ProfileDocument } from "./data/model";

type RouteId = "overview" | "ingresos" | "gastos" | "cuentas" | "credito" | "ahorros" | "analisis" | "settings";
type MovementType = "income" | "expense";

const navItems: Array<{ id: RouteId; label: string; icon: typeof IconOverview }> = [
  { id: "overview", label: "Resumen", icon: IconOverview },
  { id: "ingresos", label: "Ingresos", icon: IconInflow },
  { id: "gastos", label: "Gastos", icon: IconOutflow },
  { id: "cuentas", label: "Cuentas", icon: IconBalance },
  { id: "credito", label: "Crédito", icon: IconWallet },
  { id: "ahorros", label: "Ahorros", icon: IconPlan },
  { id: "analisis", label: "Análisis", icon: IconReports },
  { id: "settings", label: "Ajustes", icon: IconSettings }
];

// Sections whose content is split into tabs (shown indented under the section in
// the sidebar). Only sections that would otherwise overflow one viewport get them.
const sectionTabs: Partial<Record<RouteId, { id: string; label: string; icon: typeof IconOverview }[]>> = {
  analisis: [
    { id: "lectura", label: "Lectura", icon: IconOverview },
    { id: "tendencias", label: "Tendencias", icon: IconInflow },
    { id: "presupuesto", label: "Presupuesto", icon: IconPlan },
    { id: "patrones", label: "Patrones", icon: IconPeriod }
  ]
};

const routeTitles: Record<RouteId, { eyebrow: string; title: string; subtitle: string }> = {
  overview: { eyebrow: "RESUMEN", title: "La forma del mes", subtitle: "Tu dinero está encontrando espacio." },
  ingresos: { eyebrow: "INGRESOS", title: "Lo que entra", subtitle: "Sueldo, extras y fuentes, mes a mes." },
  gastos: { eyebrow: "GASTOS", title: "Lo que sale", subtitle: "Fijo y variable · débito o crédito." },
  cuentas: { eyebrow: "CUENTAS", title: "Dónde vive tu dinero", subtitle: "Saldos, disponible real y patrimonio neto." },
  credito: { eyebrow: "CRÉDITO", title: "Tus tarjetas", subtitle: "Deuda, utilización y pagos, sin duplicar el gasto." },
  ahorros: { eyebrow: "AHORROS", title: "Tus metas", subtitle: "Reserva o aparta dinero hacia algo concreto." },
  analisis: { eyebrow: "LECTURA", title: "Análisis", subtitle: "Mira la dirección, no sólo el total." },
  settings: { eyebrow: "PREFERENCIAS", title: "Ajustes", subtitle: "Tu manera de mirar el flujo." }
};

interface Totals { income: number; expense: number; fixed: number; flexible: number; balance: number }
interface ToastState { message: string; action?: { label: string; run: () => void } }

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

async function readBackupFile(file: File): Promise<ProfileDocument> {
  if (file.size > 4_000_000) throw new Error("El respaldo supera el límite local de 4 MB.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error("El archivo no contiene JSON válido.");
  }
  if (!isRecord(parsed) || parsed.schema !== "flowtracker.local-backup" || parsed.schemaVersion !== 3 || !isRecord(parsed.data)) {
    throw new Error("El archivo no corresponde a un respaldo compatible de FlowTracker.");
  }
  const data = parsed.data as unknown as ProfileDocument;
  if (!Array.isArray(data.movements) || !Array.isArray(data.accounts) || !Array.isArray(data.categories)) {
    throw new Error("El respaldo tiene una estructura no permitida.");
  }
  return data;
}

const readRoute = (): RouteId => {
  const hash = window.location.hash.replace("#", "") as RouteId;
  return navItems.some((item) => item.id === hash) ? hash : "overview";
};

export default function App() {
  useLargeTextMode();
  const snapshot = useStore();
  const doc = snapshot.document;
  const [route, setRoute] = useState<RouteId>(readRoute);
  const [subTab, setSubTab] = useState<string>(() => sectionTabs[readRoute()]?.[0].id ?? "");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogType, setDialogType] = useState<MovementType>("expense");
  const [editing, setEditing] = useState<DisplayTx | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [monthOpen, setMonthOpen] = useState(false);

  const transactions = useMemo(() => displayTransactions(doc), [doc]);
  const categories = useMemo(() => displayCategories(doc), [doc]);
  const trendPoints = useMemo(() => displayTrend(doc), [doc]);
  const accountOpts = useMemo<LedgerOption[]>(() => accountOptions(doc), [doc]);
  const cardOpts = useMemo<LedgerOption[]>(() => cardOptions(doc), [doc]);
  const monthKey = monthKeyOf(todayISO());
  const netWorth = useMemo(() => netWorthView(doc), [doc]);
  const accrual = useMemo(() => accrualVsCash(doc, monthKey), [doc, monthKey]);
  const guidanceItems = useMemo(() => guidance(doc, monthKey), [doc, monthKey]);

  const queryState = new URLSearchParams(window.location.search).get("state");
  const visibleTransactions = queryState === "empty" ? [] : transactions;
  const isLoading = queryState === "loading";

  const motion = doc.preferences.motion;
  const compact = doc.preferences.compact;
  const setMotion = useCallback((value: boolean) => store.setPreference("motion", value), []);
  const setCompact = useCallback((value: boolean) => store.setPreference("compact", value), []);

  useEffect(() => { document.documentElement.dataset.motion = motion ? "on" : "off"; }, [motion]);
  useEffect(() => { document.documentElement.dataset.density = compact ? "compact" : "comfortable"; }, [compact]);

  useEffect(() => {
    const onHash = () => setRoute(readRoute());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => { setSubTab(sectionTabs[route]?.[0].id ?? ""); }, [route]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (snapshot.migratedFromV1) setToast({ message: "Importamos tus datos anteriores al nuevo modelo." });
  }, [snapshot.migratedFromV1]);

  const openMovement = useCallback((type: MovementType = "expense") => {
    setEditing(null);
    setDialogType(type);
    setDialogOpen(true);
  }, []);

  const editMovement = useCallback((transaction: DisplayTx) => {
    setEditing(transaction);
    setDialogType(transaction.type);
    setDialogOpen(true);
  }, []);

  const closeMovement = useCallback(() => {
    setDialogOpen(false);
    setEditing(null);
  }, []);

  const submitMovement = useCallback((form: MovementForm) => {
    const input = buildMovementInput(form, doc);
    if ("error" in input) { setToast({ message: input.error }); return; }
    const ok = editing ? store.editMovement(editing.id, input) : store.addMovement(input);
    if (ok) {
      setDialogOpen(false);
      setEditing(null);
      setToast({ message: editing ? "Movimiento actualizado. El balance y los reportes ya reflejan el cambio." : `${form.type === "income" ? "Entrada" : "Salida"} agregada. Tu vista está actualizada.` });
    } else {
      setToast({ message: store.getSnapshot().notice?.message ?? "No se pudo guardar el movimiento." });
    }
  }, [doc, editing]);

  const deleteMovement = useCallback((id: string) => {
    store.removeMovement(id);
    setToast({ message: "Movimiento eliminado. El balance y los reportes fueron recalculados.", action: { label: "Deshacer", run: () => store.undo() } });
  }, []);

  const exportBackup = useCallback(() => {
    const backup = { schema: "flowtracker.local-backup", schemaVersion: 3, exportedAt: new Date().toISOString(), data: doc };
    const url = URL.createObjectURL(new Blob([`${JSON.stringify(backup, null, 2)}\n`], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "flowtracker-respaldo.json";
    link.click();
    URL.revokeObjectURL(url);
  }, [doc]);

  const restoreBackup = useCallback((data: ProfileDocument) => {
    store.replaceActive(data);
    setToast({ message: `Respaldo restaurado: ${data.movements.filter((m) => m.deletedAt == null).length} movimientos.` });
  }, []);

  const totals = useMemo<Totals>(() => {
    const income = visibleTransactions.filter((item) => item.type === "income").reduce((sum, item) => sum + item.amount, 0);
    const expense = visibleTransactions.filter((item) => item.type === "expense").reduce((sum, item) => sum + item.amount, 0);
    const fixed = visibleTransactions.filter((item) => item.type === "expense" && item.behavior === "fixed").reduce((sum, item) => sum + item.amount, 0);
    return { income, expense, fixed, flexible: expense - fixed, balance: income - expense };
  }, [visibleTransactions]);

  const navigate = (id: RouteId) => {
    window.location.hash = id;
    setRoute(id);
  };

  const openSearch = () => {
    navigate("gastos");
    window.setTimeout(() => document.getElementById("transaction-search")?.focus(), 0);
  };

  const recoverFromFixtureError = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete("state");
    window.location.assign(url.toString());
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a href="#overview" className="brand-lockup" aria-label="FlowTracker, ir al resumen" onClick={() => navigate("overview")}>
          <CatchMark className="brand-mark" />
          <span><strong>FLOW</strong><strong>TRACKER</strong></span>
        </a>
        <nav aria-label="Navegación principal">
          {navItems.map((item) => {
            const Icon = item.icon;
            const current = item.id === route;
            const tabs = sectionTabs[item.id];
            const expanded = current && !!tabs;
            return (
              <div className={`nav-item ${expanded ? "expanded" : ""}`} key={item.id}>
                <a href={`#${item.id}`} className={`${current ? "current" : ""} ${expanded ? "parent" : ""}`} aria-current={current ? "page" : undefined} onClick={() => navigate(item.id)}>
                  <Icon aria-hidden="true" /><span>{item.label}</span>
                </a>
                {expanded && (
                  <div className="nav-subtabs" role="tablist" aria-label={`Vistas de ${item.label}`}>
                    {tabs.map((t) => {
                      const TabIcon = t.icon;
                      return (
                        <button key={t.id} type="button" role="tab" aria-selected={subTab === t.id} className={`nav-subtab ${subTab === t.id ? "current" : ""}`} onClick={() => setSubTab(t.id)}>
                          <TabIcon aria-hidden="true" /><span>{t.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          <button className="add-command sidebar-add" onClick={() => openMovement("expense")}><IconAdd size={16} /><span>Añadir movimiento</span></button>
          <div className="sidebar-profile">
            <span className="avatar" aria-label="Perfil local GA">GA</span>
            <div className="sidebar-profile-name"><span>PERFIL ACTIVO</span><strong>{snapshot.registry.profiles.find((p) => p.id === snapshot.registry.activeProfileId)?.name ?? "Personal"}</strong></div>
            <button className="icon-button" aria-label="Buscar movimientos" onClick={openSearch}><IconSearch size={17} /></button>
          </div>
        </div>
      </aside>

      <header className="topbar page-frame-toolbar">
        <button className="compact-brand" onClick={() => navigate("overview")} aria-label="Ir al resumen"><CatchMark /><span>FLOWTRACKER</span></button>
        <div className="command-context" aria-label="Contexto del periodo">
          <span>PERFIL ACTIVO</span>
          <strong>{snapshot.registry.profiles.find((p) => p.id === snapshot.registry.activeProfileId)?.name ?? "Personal"}</strong>
        </div>
        <div className="top-actions command-actions">
          <button className="icon-button" aria-label="Buscar movimientos" onClick={openSearch}><IconSearch size={18} /></button>
          <button className="command-add add-command" onClick={() => openMovement("expense")}><IconAdd size={16} /><span>Añadir movimiento</span></button>
          <span className="avatar" aria-label="Perfil local GA">GA</span>
        </div>
        {monthOpen && (
          <div className="month-menu" role="menu">
            <button role="menuitem" className="selected" onClick={() => setMonthOpen(false)}><IconConfirmed size={14} /> Mes en curso</button>
          </div>
        )}
      </header>

      <main className="main-content" id="main-content">
        {snapshot.notice && (
          <div className={`status-banner ${snapshot.notice.kind === "quota" || snapshot.notice.kind === "blocked" ? "error" : "info"}`} role={snapshot.notice.kind === "blocked" ? "alert" : "status"}>
            {snapshot.notice.kind === "blocked" ? <IconClose size={17} /> : <IconConfirmed size={17} />} {snapshot.notice.message}
            <button onClick={() => store.clearNotice()}>Cerrar</button>
          </div>
        )}
        {queryState === "offline" && <div className="status-banner info" role="status"><IconOffline size={17} /> Sin conexión. Estás viendo los datos guardados en este navegador.</div>}
        {queryState === "error" && <div className="status-banner error" role="alert"><IconClose size={17} /> No pudimos actualizar una fuente. Tus datos guardados siguen disponibles. <button onClick={recoverFromFixtureError}>Reintentar</button></div>}
        <PageIntro route={route} />
        {isLoading ? <LoadingView /> : (
          <div className="page-frame-body" key={route}>
            {route === "overview" && <Overview doc={doc} monthKey={monthKey} transactions={visibleTransactions} categories={categories} totals={totals} onAdd={openMovement} onNavigate={navigate} />}
            {route === "ingresos" && <IncomeView doc={doc} monthKey={monthKey} transactions={visibleTransactions} categories={categories} onAdd={openMovement} onEdit={editMovement} onDelete={deleteMovement} />}
            {route === "gastos" && <ExpensesView doc={doc} monthKey={monthKey} transactions={visibleTransactions} categories={categories} onAdd={openMovement} onEdit={editMovement} onDelete={deleteMovement} />}
            {route === "cuentas" && <AccountsView doc={doc} />}
            {route === "credito" && <CreditView doc={doc} />}
            {route === "ahorros" && <SavingsView doc={doc} />}
            {route === "analisis" && <AnalysisView tab={subTab} doc={doc} monthKey={monthKey} transactions={visibleTransactions} categories={categories} totals={totals} trendPoints={trendPoints} netWorth={netWorth} accrual={accrual} guidanceItems={guidanceItems} />}
            {route === "settings" && <SettingsView motion={motion} compact={compact} setMotion={setMotion} setCompact={setCompact} onExport={exportBackup} onRestore={restoreBackup} onLoadDemo={() => { store.loadDemoData(); setToast({ message: "Cargamos un escenario completo de datos ficticios para revisión." }); }} onReset={() => { store.resetActiveToSeed(); setToast({ message: "Datos y preferencias restablecidos al conjunto inicial." }); }} profiles={snapshot.registry.profiles} activeProfileId={snapshot.registry.activeProfileId} />}
          </div>
        )}
      </main>

      <nav className="bottom-nav" aria-label="Navegación compacta">
        {navItems.map((item) => {
          const Icon = item.icon;
          const current = item.id === route;
          return <a key={item.id} href={`#${item.id}`} className={current ? "current" : ""} aria-current={current ? "page" : undefined} onClick={() => navigate(item.id)}><Icon /><span>{item.label}</span></a>;
        })}
        <button className="mobile-add" onClick={() => openMovement("expense")} aria-label="Añadir movimiento"><IconAdd /></button>
      </nav>

      <TransactionDialog open={dialogOpen} categories={categories} accounts={accountOpts} cards={cardOpts} initialType={dialogType} initialMovement={editing} onClose={closeMovement} onSubmit={submitMovement} />
      {toast && (
        <div className="toast" role="status">
          <span className="toast-mark"><IconConfirmed size={15} /></span>
          <span>{toast.message}</span>
          {toast.action && <button className="toast-action" onClick={() => { toast.action?.run(); setToast(null); }}>{toast.action.label}</button>}
          <button onClick={() => setToast(null)} aria-label="Cerrar confirmación"><IconClose size={15} /></button>
        </div>
      )}
    </div>
  );
}

function PageIntro({ route }: { route: RouteId }) {
  const content = routeTitles[route];
  return (
    <header className="page-intro page-frame-header">
      <div><span className="eyebrow">{content.eyebrow}</span><h1>{content.title}</h1></div>
      <p>{content.subtitle}</p>
    </header>
  );
}

function LoadingView() {
  return (
    <div className="loading-layout" aria-busy="true" aria-label="Cargando el flujo del mes">
      <div className="skeleton skeleton-hero" />
      <div className="skeleton-grid"><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div>
      <span className="sr-only">Cargando el flujo del mes</span>
    </div>
  );
}

function Overview({ doc, monthKey, transactions, categories, totals, onAdd, onNavigate }: { doc: ProfileDocument; monthKey: string; transactions: DisplayTx[]; categories: DisplayCategory[]; totals: Totals; onAdd: (type: MovementType) => void; onNavigate: (route: RouteId) => void }) {
  const nw = netWorthView(doc);
  const nwTrend = netWorthTrend(doc, 6);
  const pace = spendingPace(doc, monthKey);
  const savingsRate = totals.income > 0 ? Math.round((Math.max(0, totals.income - totals.expense) / totals.income) * 100) : 0;
  const nwUp = (nwTrend[nwTrend.length - 1]?.minor ?? 0) >= (nwTrend[0]?.minor ?? 0);
  return (
    <div className="overview-grid">
      <div className="overview-main">
        <section className="balance-field signature-surface">
          <FlowSculpture className="balance-flow" />
          <div className="balance-copy">
            <span className="eyebrow light">BALANCE DISPONIBLE</span>
            <strong>{currency.format(totals.balance)}</strong>
            {totals.income > 0 || totals.expense > 0
              ? <p><IconInflow size={16} /> Entradas menos salidas del periodo</p>
              : <p className="balance-empty-note"><IconBalance size={16} /> El mes está listo para tu primer movimiento.</p>}
          </div>
          <div className="balance-actions">
            <button onClick={() => onAdd("income")}><IconInflow /> Registrar entrada</button>
            <button onClick={() => onAdd("expense")}><IconOutflow /> Registrar salida</button>
          </div>
          <span className="balance-seq">FT</span>
        </section>

        <section className="metrics-strip" aria-label="Resumen del mes">
          <Metric label="Entró" value={totals.income} direction="up" detail={totals.income ? "ingresos del periodo" : "sin fuentes todavía"} />
          <Metric label="Salió" value={totals.expense} direction="down" detail={totals.expense ? `${Math.round((totals.expense / Math.max(totals.income, 1)) * 100)}% de lo que entró` : "sin salidas todavía"} />
          <Metric label="Fijo" value={totals.fixed} detail={totals.expense ? `${Math.round((totals.fixed / Math.max(totals.expense, 1)) * 100)}% del gasto` : "sin compromisos"} />
          <Metric label="Flexible" value={totals.flexible} detail={totals.flexible ? "aún en movimiento" : "sin gasto flexible"} />
        </section>

        <section className="paper-section recent-section">
          <SectionHeading eyebrow="ÚLTIMOS MOVIMIENTOS" title="El pulso reciente" action="Ver todos" onAction={() => onNavigate("gastos")} />
          <TransactionList transactions={transactions.slice(0, 5)} categories={categories} emptyAction={() => onAdd("expense")} />
        </section>
      </div>

      <aside className="analysis-stack">
        <section className="kpi-row overview-kpis" aria-label="Indicadores">
          <KpiTile
            label="Patrimonio neto"
            value={nw[0]?.label ?? currency.format(0)}
            trend={nwTrend.length >= 2 ? { direction: nwUp ? "up" : "down", text: nwUp ? "en alza" : "a la baja", good: nwUp } : undefined}
            spark={nwTrend.map((t) => t.minor)}
            sparkSummary="Patrimonio neto de los últimos 6 meses"
          />
          <KpiTile label="Tasa de ahorro" value={`${savingsRate}%`} detail={pace.pacePercent > 110 ? "vas sobre tu ritmo de gasto" : "dentro de tu ritmo habitual"} />
        </section>
        <section className="paper-section spend-section">
          <SectionHeading eyebrow="COMPOSICIÓN" title="En qué se fue" />
          <DonutChart transactions={transactions} categories={categories} />
        </section>
        <BudgetPulse transactions={transactions} categories={categories} />
      </aside>
    </div>
  );
}

function Metric({ label, value, direction, detail }: { label: string; value: number; direction?: "up" | "down"; detail: string }) {
  return (
    <article className={`metric ${direction ?? ""}`}>
      <div><span>{label}</span>{direction === "up" ? <IconInflow /> : direction === "down" ? <IconOutflow /> : <span className="metric-rule" />}</div>
      <strong>{currency.format(value)}</strong>
      <small>{detail}</small>
    </article>
  );
}

function SectionHeading({ eyebrow, title, action, onAction }: { eyebrow: string; title: string; action?: string; onAction?: () => void }) {
  return (
    <header className="section-heading">
      <div><span className="eyebrow">{eyebrow}</span><h2>{title}</h2></div>
      {action && <button onClick={onAction}>{action} <IconContinue size={15} /></button>}
    </header>
  );
}

function BudgetPulse({ transactions, categories }: { transactions: DisplayTx[]; categories: DisplayCategory[] }) {
  const budgetCategories = categories.filter((item) => item.budget).slice(0, 3);
  return (
    <section className="paper-section budget-pulse">
      <SectionHeading eyebrow="PLAN" title="Pulso del presupuesto" />
      <div className="budget-items">
        {budgetCategories.map((category) => {
          const used = transactions.filter((item) => item.type === "expense" && item.categoryId === category.id).reduce((sum, item) => sum + item.amount, 0);
          const percent = Math.round((used / (category.budget ?? 1)) * 100);
          return (
            <div className="budget-item" key={category.id}>
              <div><strong>{category.name}</strong><span>{currency.format(used)} / {currency.format(category.budget ?? 0)}</span></div>
              <div className="budget-track" aria-label={`${category.name}: ${percent} por ciento utilizado`}><span style={{ width: `${Math.min(percent, 100)}%`, background: category.color }} /></div>
              <small>{percent >= 100 ? "Sobre el plan" : `${currency.format((category.budget ?? 0) - used)} restantes`}</small>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function AnalysisView({ tab, doc, monthKey, transactions, categories, totals, trendPoints, netWorth, accrual, guidanceItems }: { tab: string; doc: ProfileDocument; monthKey: string; transactions: DisplayTx[]; categories: DisplayCategory[]; totals: Totals; trendPoints: TrendPoint[]; netWorth: CurrencyAmount[]; accrual: AccrualCashView[]; guidanceItems: GuidanceItem[] }) {
  const nwTrend = netWorthTrend(doc, 6);
  const pace = spendingPace(doc, monthKey);
  const cmp = monthComparison(doc, monthKey);
  const hourBuckets = expensesByHour(doc, monthKey);
  const groupBudgets = budgetPulseByGroup(doc, monthKey);
  const groupName = new Map(doc.categoryGroups.map((g) => [g.id, g.name]));
  const fixed = fixedCommitments(doc, monthKey);
  const fixedMonthlyTotal = fixed.reduce((s, f) => s + f.monthlyMinor, 0);
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const byMedium = spendingByMedium(doc, monthKey);
  const byMediumTotal = byMedium.reduce((s, m) => s + m.amountMinor, 0);
  const nwFirst = nwTrend[0]?.minor ?? 0;
  const nwLast = nwTrend[nwTrend.length - 1]?.minor ?? 0;
  const nwUp = nwLast >= nwFirst;
  const paceOver = pace.pacePercent > 110;
  const exportCsv = () => {
    const header = ["fecha", "descripcion", "tipo", "categoria", "comportamiento", "monto"];
    const rows = transactions.map((transaction) => [
      transaction.date,
      transaction.description,
      transaction.type,
      categories.find((category) => category.id === transaction.categoryId)?.name ?? "Otros",
      transaction.behavior ?? "",
      transaction.amount.toFixed(2)
    ]);
    const csv = [header, ...rows].map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "flowtracker-reporte.csv";
    link.click();
    URL.revokeObjectURL(url);
  };
  const active = tab || "lectura";
  return (
    <div className="domain-view">
      {active === "lectura" && (
        <>
          <div className="domain-kpis">
            <KpiTile
              label="Patrimonio neto"
              value={netWorth[0]?.label ?? currency.format(0)}
              trend={nwTrend.length >= 2 ? { direction: nwUp ? "up" : "down", text: nwUp ? "en alza" : "a la baja", good: nwUp } : undefined}
              spark={nwTrend.map((t) => t.minor)}
              sparkSummary="Patrimonio neto de los últimos 6 meses"
            />
            <KpiTile
              label="Ritmo de gasto"
              value={`${pace.pacePercent}%`}
              trend={pace.averageMinor > 0 ? { direction: paceOver ? "up" : "down", text: paceOver ? "sobre tu ritmo" : "bajo tu ritmo", good: !paceOver } : undefined}
              detail={`Proyección de cierre ${formatMoney(pace.projectedMinor, "PEN")} · promedio ${formatMoney(pace.averageMinor, "PEN")}`}
            />
            <KpiTile
              label="Gasto vs. mes pasado"
              value={cmp.deltaPercent === 0 ? "—" : `${cmp.deltaPercent > 0 ? "+" : ""}${cmp.deltaPercent}%`}
              trend={cmp.lastMonthMinor > 0 ? { direction: cmp.deltaPercent > 0 ? "up" : "down", text: cmp.deltaPercent > 0 ? "más que el mes pasado" : "menos que el mes pasado", good: cmp.deltaPercent <= 0 } : undefined}
              detail={`Mes pasado ${formatMoney(cmp.lastMonthMinor, "PEN")} · promedio ${formatMoney(cmp.averageMinor, "PEN")}`}
            />
            {accrual.map((a) => (
              <KpiTile key={`ac-${a.currency}`} label={`Devengado vs. caja ${a.currency}`} value={a.accrualLabel} detail={`Caja: ${a.cashLabel} · ingreso: ${a.incomeLabel}`} />
            ))}
          </div>
          <section className="domain-panel">
            <header className="panel-head"><div><span className="eyebrow">GUÍA</span><h2>Lectura de tus números</h2></div></header>
            <div className="panel-body">
              <p className="guidance-disclaimer" role="note">{GUIDANCE_DISCLAIMER}</p>
              <div className="guidance-items">
                {guidanceItems.map((item) => (
                  <article className="guidance-item" key={item.id}>
                    <span className="guidance-label">{item.label}</span>
                    <strong className="guidance-value">{item.value}</strong>
                    <small className="guidance-detail">{item.detail}</small>
                  </article>
                ))}
              </div>
            </div>
          </section>
        </>
      )}

      {active === "tendencias" && (
        <div className="domain-cols with-rail">
          <section className="domain-panel">
            <header className="panel-head"><div><span className="eyebrow">6 MESES</span><h2>Entrada y salida</h2></div></header>
            <div className="panel-body"><TrendChart points={trendPoints} /><p className="chart-summary"><IconInflow /> En el periodo entraron <strong>{currency.format(totals.income)}</strong> y salieron <strong>{currency.format(totals.expense)}</strong>. El margen actual es {currency.format(totals.balance)}.</p></div>
          </section>
          <div className="domain-rail">
            <section className="domain-panel">
              <header className="panel-head"><div><span className="eyebrow">COMPOSICIÓN</span><h2>En qué se fue</h2></div></header>
              <div className="panel-body"><DonutChart transactions={transactions} categories={categories} /></div>
            </section>
          </div>
        </div>
      )}

      {active === "presupuesto" && (
        <div className="domain-cols with-rail">
          <section className="domain-panel">
            <header className="panel-head"><div><span className="eyebrow">PRESUPUESTO</span><h2>Por macrogrupo</h2></div></header>
            <div className="panel-body">
              {groupBudgets.length ? (
                <div className="group-budget-list">
                  {groupBudgets.map((b) => (
                    <div className="budget-item" key={b.id}>
                      <div><strong>{groupName.get(b.id) ?? "Grupo"}</strong><span>{formatMoney(b.usedMinor, "PEN")} / {formatMoney(b.budgetMinor, "PEN")}</span></div>
                      <div className="budget-track" aria-label={`${groupName.get(b.id) ?? "Grupo"}: ${b.percent} por ciento`}><span style={{ width: `${Math.min(b.percent, 100)}%`, background: b.over ? "var(--color-data-outflow)" : "var(--color-accent-olive)" }} /></div>
                      <small>{b.over ? "Sobre el plan" : `${b.percent}% utilizado`}</small>
                    </div>
                  ))}
                </div>
              ) : <div className="panel-empty"><strong>Sin presupuestos por grupo</strong><span>Ponle un plan a un macrogrupo en Gastos → Editar categorías.</span></div>}
            </div>
          </section>
          <div className="domain-rail">
            <section className="domain-panel">
              <header className="panel-head"><div><span className="eyebrow">COMPROMISOS FIJOS</span><h2>Vista anual</h2></div></header>
              <div className="panel-body">
                {fixed.length ? (
                  <div className="fixed-audit">
                    {fixed.map((f) => (
                      <div className="fixed-row" key={f.categoryId}>
                        <strong>{catName.get(f.categoryId) ?? "Categoría"}</strong>
                        <span>{formatMoney(f.monthlyMinor, "PEN")}/mes</span>
                        <span className="fixed-annual">{formatMoney(f.monthlyMinor * 12, "PEN")}/año</span>
                      </div>
                    ))}
                    <div className="fixed-total"><strong>Total anual comprometido</strong><strong>{formatMoney(fixedMonthlyTotal * 12, "PEN")}</strong></div>
                  </div>
                ) : <div className="panel-empty"><strong>Sin compromisos fijos</strong><span>Marca un gasto como fijo para verlo proyectado al año.</span></div>}
              </div>
            </section>
          </div>
        </div>
      )}

      {active === "patrones" && (
        <div className="domain-cols with-rail">
          <section className="domain-panel">
            <header className="panel-head"><div><span className="eyebrow">RITMO DIARIO</span><h2>Patrón de gasto por hora</h2></div></header>
            <div className="panel-body"><HourHeatMap buckets={hourBuckets} /></div>
          </section>
          <div className="domain-rail">
            <section className="domain-panel">
              <header className="panel-head"><div><span className="eyebrow">MEDIOS</span><h2>Gasto por medio de pago</h2></div></header>
              <div className="panel-body">
                {byMedium.length ? (
                  <div className="source-breakdown">
                    {byMedium.map((m) => (
                      <div className="source-row" key={m.key}>
                        <span className="source-emoji" aria-hidden="true">{m.key === "credit" ? "💳" : m.key === "debit" || m.key === "transfer" ? "🏦" : m.key === "debit-card" ? "💳" : "📲"}</span>
                        <strong>{mediumKeyLabel(m.key)}</strong>
                        <span className="source-bar"><span style={{ width: `${byMediumTotal ? Math.round((m.amountMinor / byMediumTotal) * 100) : 0}%` }} /></span>
                        <strong>{formatMoney(m.amountMinor, "PEN")}</strong>
                      </div>
                    ))}
                  </div>
                ) : <div className="panel-empty"><strong>Sin gasto por medio</strong><span>Registra un gasto para ver la repartición por medio de pago.</span></div>}
              </div>
            </section>
            <button className="export-report" onClick={exportCsv}><IconExport /><span><strong>Exportar lectura mensual</strong><small>CSV · datos actuales</small></span><IconContinue /></button>
          </div>
        </div>
      )}
    </div>
  );
}

function ProfilesPanel({ profiles, activeProfileId }: { profiles: Profile[]; activeProfileId: string }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"personal" | "shared">("personal");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const create = (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    store.createProfile(name.trim(), kind);
    setName(""); setKind("personal"); setAdding(false);
  };
  const rename = (event: React.FormEvent) => {
    event.preventDefault();
    if (!editingId || !editName.trim()) return;
    store.upsertProfile({ id: editingId, name: editName.trim() });
    setEditingId(null);
  };
  return (
    <section className="paper-section route-surface profiles-section">
      <SectionHeading eyebrow="PERFILES" title="Personal y compartido" action={adding ? "Cerrar" : "Nuevo perfil"} onAction={() => setAdding(!adding)} />
      {adding && (
        <form className="inline-category-form" onSubmit={create}>
          <label className="field"><span>Nombre</span><input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Hogar" /></label>
          <label className="field"><span>Tipo</span><Select value={kind} onChange={(v) => setKind(v as typeof kind)} ariaLabel="Tipo de perfil" options={[{ value: "personal", label: "Personal" }, { value: "shared", label: "Compartido" }]} /></label>
          <button className="button-primary" type="submit">Crear perfil</button>
        </form>
      )}
      <div className="profile-list">
        {profiles.map((profile) => (
          <div className="profile-row" key={profile.id}>
            <div><strong>{profile.name}</strong><span>{profile.kind === "shared" ? "Compartido" : "Personal"}</span></div>
            {profile.id === activeProfileId ? <span className="profile-active">Activo</span> : <button className="button-secondary" onClick={() => store.switchProfile(profile.id)}>Usar</button>}
            <button className="row-action" onClick={() => { setEditingId(editingId === profile.id ? null : profile.id); setEditName(profile.name); }} aria-label={`Renombrar ${profile.name}`} aria-expanded={editingId === profile.id}><IconTune /></button>
            {editingId === profile.id && (
              <form className="profile-rename" onSubmit={rename}>
                <input value={editName} onChange={(e) => setEditName(e.target.value)} aria-label={`Nuevo nombre de ${profile.name}`} autoFocus />
                <button className="button-primary" type="submit">Guardar</button>
              </form>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function SettingsView({ motion, compact, setMotion, setCompact, onExport, onRestore, onLoadDemo, onReset, profiles, activeProfileId }: { motion: boolean; compact: boolean; setMotion: (value: boolean) => void; setCompact: (value: boolean) => void; onExport: () => void; onRestore: (data: ProfileDocument) => void; onLoadDemo: () => void; onReset: () => void; profiles: Profile[]; activeProfileId: string }) {
  const importInput = useRef<HTMLInputElement>(null);
  const importTrigger = useRef<HTMLButtonElement>(null);
  const [pendingBackup, setPendingBackup] = useState<ProfileDocument | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const inspectBackup = async (file?: File) => {
    if (!file) return;
    try {
      const data = await readBackupFile(file);
      setPendingBackup(data);
      setImportError(null);
    } catch (error) {
      setPendingBackup(null);
      setImportError(error instanceof Error ? error.message : "No pudimos leer el respaldo.");
    } finally {
      if (importInput.current) importInput.current.value = "";
    }
  };
  const cancelRestore = () => {
    setPendingBackup(null);
    window.requestAnimationFrame(() => importTrigger.current?.focus());
  };
  const confirmRestore = () => {
    if (!pendingBackup) return;
    onRestore(pendingBackup);
    setPendingBackup(null);
    setImportError(null);
    window.requestAnimationFrame(() => importTrigger.current?.focus());
  };
  return (
    <div className="settings-grid">
      <div className="settings-main">
        <section className="paper-section route-surface settings-section">
          <SectionHeading eyebrow="EXPERIENCIA" title="Vista y movimiento" />
          <SettingRow icon={IconBalance} title="Moneda" detail="Sol peruano (PEN)"><span className="setting-value">PEN</span></SettingRow>
          <SettingRow icon={IconWallet} title="Inicio del mes" detail="El balance se organiza desde este día"><span className="setting-value">Día 01</span></SettingRow>
          <SettingRow icon={IconSettings} title="Movimiento funcional" detail="Reduce trazos y transiciones si lo necesitas"><Toggle checked={motion} onChange={setMotion} label="Activar movimiento" /></SettingRow>
          <SettingRow icon={IconFilter} title="Densidad compacta" detail="Muestra más movimientos por pantalla"><Toggle checked={compact} onChange={setCompact} label="Activar vista compacta" /></SettingRow>
        </section>
        <ProfilesPanel profiles={profiles} activeProfileId={activeProfileId} />
        <section className="paper-section route-surface backup-section">
          <SectionHeading eyebrow="RESGUARDO LOCAL" title="Lleva tu flujo contigo" />
          <p className="backup-copy">Exporta una copia completa o restaura un respaldo compatible. Nada se envía fuera de este navegador.</p>
          <div className="backup-actions">
            <button className="button-secondary" onClick={onExport}><IconExport /> Exportar respaldo</button>
            <input ref={importInput} className="sr-only" type="file" accept="application/json,.json" onChange={(event) => inspectBackup(event.target.files?.[0])} aria-label="Seleccionar respaldo JSON" />
            <button id="backup-import-trigger" ref={importTrigger} className="button-primary" onClick={() => importInput.current?.click()}><IconRestore /> Restaurar respaldo</button>
          </div>
          {importError && <div className="backup-error" role="alert"><strong>No pudimos preparar el respaldo.</strong><span>{importError}</span><button onClick={() => { setImportError(null); importTrigger.current?.focus(); }}>Cerrar aviso</button></div>}
          {pendingBackup && (
            <div className="backup-confirm" role="group" aria-label="Confirmar restauración del respaldo">
              <p><strong>Respaldo listo para restaurar</strong><span>{pendingBackup.movements.filter((m) => m.deletedAt == null).length} movimientos · reemplazará los datos actuales.</span></p>
              <button className="button-secondary" autoFocus onClick={cancelRestore}>Conservar datos actuales</button>
              <button className="button-primary expense" onClick={confirmRestore}>Restaurar datos</button>
            </div>
          )}
        </section>
      </div>
      <aside className="settings-aside">
        <section className="identity-card"><CatchMark /><span className="eyebrow light">FLOWTRACKER / v2 EN CURSO</span><h2>FlowTracker</h2><p>Rediseño local-first gobernado por App Identity OS. La identidad v2 y su freeze quedan a revisión humana.</p></section>
        <button className="button-primary demo-row" onClick={onLoadDemo}><IconInflow /><span><strong>Cargar demo completa</strong><small>Reemplaza este perfil con datos ficticios</small></span></button>
        <button className="danger-row" onClick={onReset}><IconDelete /><span><strong>Restablecer datos locales</strong><small>Vuelve al conjunto inicial</small></span></button>
      </aside>
    </div>
  );
}

function SettingRow({ icon: Icon, title, detail, children }: { icon: typeof IconSettings; title: string; detail: string; children: React.ReactNode }) {
  return <div className="setting-row"><span className="setting-icon"><Icon /></span><div><strong>{title}</strong><span>{detail}</span></div>{children}</div>;
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return <button className={`toggle ${checked ? "on" : ""}`} role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}><span /></button>;
}

function useLargeTextMode() {
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => {
      const rootSize = Number.parseFloat(getComputedStyle(root).fontSize);
      if (rootSize >= 32) root.dataset.textZoom = "high";
      else delete root.dataset.textZoom;
    };
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["style"] });
    window.addEventListener("resize", sync);
    sync();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", sync);
      delete root.dataset.textZoom;
    };
  }, []);
}
