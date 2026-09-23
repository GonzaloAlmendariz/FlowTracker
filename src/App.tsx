import { useSyncExternalStore, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  IconBalance,
  IconCard,
  IconClose,
  IconContinue,
  IconDebt,
  IconEdit,
  IconFilter,
  IconInflow,
  IconOffline,
  IconOutflow,
  IconOverview,
  IconPeriod,
  IconPlan,
  IconRecurring,
  IconReports,
  IconRestore,
  IconSettings,
  IconTransactions,
  IconWallet, IconHousingCategory, IconExport, IconSearch, IconPhone
} from "./visual-kit/icons";
import { DetailSheet, Home, HomeSummary, PlanBudget, MovementsView, NavDrawer, FloatingAdd, RecurrencesView, type TouchBarItem, type DrawerItem } from "./visual-kit/components";
// Recharts is heavy and only appears in Análisis › Tendencias, so defer the whole
// chart library out of the initial (Inicio) paint behind a lazy boundary.
const AreaChart = lazy(() => import("./visual-kit/charts").then((m) => ({ default: m.AreaChart })));
const BalanceTrajectoryChart = lazy(() => import("./visual-kit/charts").then((m) => ({ default: m.BalanceTrajectoryChart })));
const BarChart = lazy(() => import("./visual-kit/charts").then((m) => ({ default: m.BarChart })));
const BarDuo = lazy(() => import("./visual-kit/charts").then((m) => ({ default: m.BarDuo })));
const CategoryConcentrationChart = lazy(() => import("./visual-kit/charts").then((m) => ({ default: m.CategoryConcentrationChart })));
const CommitmentBurdenChart = lazy(() => import("./visual-kit/charts").then((m) => ({ default: m.CommitmentBurdenChart })));
const CoverageHistoryChart = lazy(() => import("./visual-kit/charts").then((m) => ({ default: m.CoverageHistoryChart })));
const DebtUtilizationChart = lazy(() => import("./visual-kit/charts").then((m) => ({ default: m.DebtUtilizationChart })));
const DonutKit = lazy(() => import("./visual-kit/charts").then((m) => ({ default: m.DonutKit })));
const GoalFundingHistoryChart = lazy(() => import("./visual-kit/charts").then((m) => ({ default: m.GoalFundingHistoryChart })));
const KnownCashForecastChart = lazy(() => import("./visual-kit/charts").then((m) => ({ default: m.KnownCashForecastChart })));
const IncomeTimingChart = lazy(() => import("./visual-kit/charts").then((m) => ({ default: m.IncomeTimingChart })));
const LineDuo = lazy(() => import("./visual-kit/charts").then((m) => ({ default: m.LineDuo })));
const MarginHistoryChart = lazy(() => import("./visual-kit/charts").then((m) => ({ default: m.MarginHistoryChart })));
const MarginRateChart = lazy(() => import("./visual-kit/charts").then((m) => ({ default: m.MarginRateChart })));
const NetWorthHistoryChart = lazy(() => import("./visual-kit/charts").then((m) => ({ default: m.NetWorthHistoryChart })));
const SpendingDeviationChart = lazy(() => import("./visual-kit/charts").then((m) => ({ default: m.SpendingDeviationChart })));
const SpendingPressureHeatmap = lazy(() => import("./visual-kit/charts").then((m) => ({ default: m.SpendingPressureHeatmap })));
const StackedBarDuo = lazy(() => import("./visual-kit/charts").then((m) => ({ default: m.StackedBarDuo })));
const UpcomingOutflowChart = lazy(() => import("./visual-kit/charts").then((m) => ({ default: m.UpcomingOutflowChart })));
const Gallery = lazy(() => import("./visual-kit/gallery").then((m) => ({ default: m.Gallery })));
import {
  FtMark, TransactionDialog, DesktopRail, DesktopAccessibilityToolbar, MobileTabBar,
  motion as fx, AnimatedNumber, EASE_OUT, MOTION_DURATION, MotionConfig, useMotionReduced,
  CardCarousel, CommandPalette, FinancialCalendarInstrument, TrendRangeControl,
  ANALYSIS_TABS, SectionTabs, Select,
  InlineDeleteConfirmation, KpiTile, KIT_MEDIUM_CHART_COLORS,
  AccountsView, CreditView, SavingsView, IncomeView,
  ExpenseBudgetPlanner, ExpenseCategories, FlowTaxonomyWorkspace,
  PageIntro, LoadingView, MoneyMetric, SectionHeading, SettingRow, Toggle,
  StatusBanner, ToastNotice, ChartLoading, ProfileSelectionHub, ProfilesInstrument, DataResilienceWorkspace,
  HouseholdAgreements, HouseholdBand, HouseholdCardChannels, HouseholdPlanSurface, HouseholdComposition, HouseholdContributions, HouseholdDeposits, UpcomingDues, HouseholdSplit, PersonalMarginBand, OverviewBudgetInstrument, OverviewRecentActivity,
  AnalysisTrendsInstrument, AnalysisBudgetInstrument, AnalysisFixedCommitments, AnalysisPatternsInstrument, AnalysisTemporalPressureInstrument,
  AnalysisFinancialHealthInstrument, AnalysisIncomeMarginInstrument, AnalysisIncomeStructurePanel, AnalysisDebtSavingsInstrument, AnalysisCashLowInstrument, AnalysisExpenseActivityInstrument, AnalysisCommitmentBurdenPanel, AnalysisReportInstrument, AnalysisIndicatorsInstrument, AnalysisKpiWorkspace, KIT_IDENTITY_VERSION,
  DateField,
  FieldError
} from "./visual-kit/components";
import type { SectionTabDefinition } from "./visual-kit/components";
import { store, useStore } from "./state/useStore";
import {
  accountOptions, instrumentOptions,
  buildMovementInput,
  cardOptions,
  currency,
  dateLabel,
  displayCategories,
  displayCategoryGroups,
  displayTransactions,
  displayTrendWindow,
  mediumKeyLabel,
  type DisplayCategory,
  type DisplayTx,
  type LedgerOption,
  type MovementForm,
  type TrendHorizon,
  type TrendPoint,
  cycleFigureNaming,
  householdOf,
  installmentPlanOf,
  type OwnHousehold
} from "./state/display";
import { accountViews, accrualVsCash, cardViews, netWorthView, type AccrualCashView, type CurrencyAmount } from "./state/views";
import { activeCurrencies, averageMonthlyExpense, convertDocumentTo, budgetPulseByGroup, cashTrajectory, categoryConcentration, expenseCoverageTrend, expensesByHour, fixedCommitments, goalFundingPace, incomeSourceConcentration, incomeTimingProfile, knownCashEventKindLabel, knownCashForecast, liquidBalancesByCurrency, monthComparison, monthlyCardFlow, monthlyCashLowPoints, monthlyCommitmentBurden, monthlyExpenseActivity, monthlyExpenseStructure, monthlyGoalFunding, monthlyIncomeStructure, monthlyMarginTrend, monthlySpendingDeviation, netWorthCompositionTrend, netWorthTrend, spendingByMedium, spendingDayConcentration, spendingPace, spendingPressureMatrix, totals as ledgerTotals, weeklyCashFlowProfile } from "./data/selectors";
import { NO_FIGURE, factOr, formatMoney, parseMoneyToMinor } from "./data/money";
import { colorVar } from "./visual-kit/categoryVisual";
import { byCategory, houseIncomeNotice, householdAgreementsOf, householdContributions, householdCardChannels, householdContributionDues, householdCyclePlan, householdFund, householdFunding, personalMargin, upcomingDues, householdMonth, householdPositions, householdSettlementCoverage } from "./data/selectors";
import { financialMonthKeyOf, financialMonthRange, isWithinRange, localNoon, todayISO } from "./data/dates";
import { ExportSheet } from "./components/ExportSheet";
import { debtReading } from "./data/readings";
import { downloadMovementsCsv, expenseEffect, nombreDelTipo } from "./lib/exportCsv";
import { dateLong, dayMonthLabel, financialMonthLabel, monthLabelLong, monthLabelShort, sharePercentLabel } from "./data/format";
import { guidance, disclaimerFor, GUIDANCE_DISCLAIMER, type GuidanceItem } from "./lib/guidance";
import type { Installments, ManualFxRate, Profile, ProfileDocument, Registry } from "./data/model";
import { parseBackup } from "./data/schema";
import {
  NAVIGATION,
  BAR_DESTINATIONS,
  DRAWER_DESTINATIONS,
  SHARED_BAR,
  SHARED_DRAWER,
  SHARED_PROFILE_ROUTES,
  SHARED_HOME,
  SHARED_NAVIGATION,
  SHARED_ROUTE_TITLES,
  ROUTE_TITLES,
  isSharedDestination,
  sharedLabelFor,
  sharedTabsFor,
  defaultTabForRoute,
  isMonthScoped,
  parseNavigationHash,
  serializeNavigation,
  tabsForRoute,
  type RouteId
} from "./navigation";
import { account } from "./account/controller";
import { usePersonalSync } from "./sync/personal/usePersonalSync";
import { MobileCapture, PersonalSyncSettings } from "./sync/personal/surfaces";
import { HouseholdSyncSettings } from "./sync/household/surfaces";
import { AccountSettings } from "./account/surfaces";

type MovementType = "income" | "expense";

const routeIcons: Record<RouteId, typeof IconOverview> = {
  overview: IconOverview,
  movimientos: IconTransactions,
  plan: IconPlan,
  tarjetas: IconDebt,
  cuentas: IconBalance,
  hogar: IconHousingCategory,
  analisis: IconReports,
  settings: IconSettings
};

const navItems = NAVIGATION.map((item) => ({ ...item, icon: routeIcons[item.id] }));
const withIcons = (route: RouteId, icons: readonly (typeof IconOverview)[]) => tabsForRoute(route).map((tab, index) => ({ ...tab, icon: icons[index] ?? IconOverview }));
const sectionTabs: Partial<Record<RouteId, readonly SectionTabDefinition[]>> = {
  overview: withIcons("overview", [IconCard, IconOutflow, IconInflow, IconPeriod]),
  movimientos: withIcons("movimientos", [IconTransactions, IconOutflow, IconInflow]),
  plan: withIcons("plan", [IconPlan, IconFilter, IconRecurring, IconWallet]),
  tarjetas: withIcons("tarjetas", [IconCard, IconPeriod, IconDebt]),
  cuentas: withIcons("cuentas", [IconBalance, IconWallet]),
  hogar: withIcons("hogar", [IconOverview, IconPlan, IconBalance, IconInflow, IconRecurring]),
  analisis: ANALYSIS_TABS,
  settings: withIcons("settings", [IconOverview, IconWallet, IconRestore])
};
const sectionPanelIds: Partial<Record<RouteId, string>> = {
  overview: "home-panel",
  movimientos: "movements-panel",
  plan: "plan-panel",
  tarjetas: "credit-panel",
  cuentas: "accounts-panel",
  hogar: "household-panel",
  analisis: "analysis-panel",
  settings: "settings-panel"
};

/* Deudas conserva las vistas de Crédito, que hablan con los ids de antes. */
const CREDIT_TAB: Record<string, string> = { tarjetas: "resumen", cuotas: "compromisos", prestamos: "prestamos" };

interface Totals { income: number; expense: number; fixed: number; flexible: number; balance: number }

interface ToastState { message: string; tone?: "success" | "error" | "info"; action?: { label: string; run: () => void } }

async function readBackupFile(file: File): Promise<ProfileDocument> {
  if (file.size > 4_000_000) throw new Error("El respaldo supera el límite local de 4 MB.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error("El archivo no contiene JSON válido.");
  }
  const result = parseBackup(parsed); // Zod boundary schema (src/data/schema.ts)
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

export default function App() {
  useLargeTextMode();
  const personalSyncState = usePersonalSync();
  const systemMotionReduced = useMotionReduced();
  const snapshot = useStore();
  const doc = snapshot.document;
  const initialLocation = useMemo(() => parseNavigationHash(window.location.hash), []);
  const [route, setRoute] = useState<RouteId>(initialLocation.route);
  const [subTab, setSubTab] = useState<string>(initialLocation.subTab);
  const tabMemory = useRef<Partial<Record<RouteId, string>>>({ [initialLocation.route]: initialLocation.subTab });
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogType, setDialogType] = useState<MovementType>("expense");
  const [editing, setEditing] = useState<DisplayTx | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [profileHubOpen, setProfileHubOpen] = useState(() => snapshot.registry.profiles.filter((profile) => !profile.remote).length > 1);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const cmdOpenRef = useRef(false);
  const commandReturnFocus = useRef<HTMLElement | null>(null);
  const handleCommandOpenChange = useCallback((nextOpen: boolean) => {
    if (nextOpen) commandReturnFocus.current = document.activeElement as HTMLElement | null;
    cmdOpenRef.current = nextOpen;
    setCmdOpen(nextOpen);
    if (!nextOpen) {
      const target = commandReturnFocus.current;
      window.requestAnimationFrame(() => {
        if (target?.isConnected && !document.querySelector(".dialog-backdrop")) target.focus();
      });
    }
  }, []);
  const [expenseSearchRequest, setExpenseSearchRequest] = useState(0);
  const [labHash, setLabHash] = useState(() => window.location.hash); // dev-only #lab kit route

  const transactions = useMemo(() => displayTransactions(doc), [doc]);
  const categories = useMemo(() => displayCategories(doc), [doc]);
  /* Las categorías con las que se clasifica un gasto de la casa viven en SU libro.
   * Va aquí arriba y no junto a `ownHousehold`, que es donde lo puse primero: allí
   * queda por debajo de tres `return` tempranos (captura, lab/data, lab), así que
   * el hook se ejecutaba en unos renders y no en otros y React tumbaba la app
   * entera con el error #300. Un hook no vive detrás de un return.
   *
   * Sólo categorías: ningún saldo ni cuenta ajena cruza, así que no abre nada
   * que ADR-0005 cierre. */
  const sharedProfileForCategories = snapshot.registry.profiles.find((profile) =>
    profile.kind === "shared" && (profile.linkedProfileIds ?? []).includes(snapshot.registry.activeProfileId))?.id;
  const householdCategoryOptions = useMemo(
    () => (sharedProfileForCategories ? displayCategories({ ...doc, categories: store.householdCategories(sharedProfileForCategories) }) : undefined),
    [sharedProfileForCategories, doc]
  );
  /* Los macrogrupos de la casa, por la misma razón un nivel más arriba: ofrecer
     sus categorías bajo los grupos del libro personal funcionaba sólo mientras
     los dos libros compartieran ids semilla. */
  const householdCategoryGroupOptions = useMemo(
    () => (sharedProfileForCategories ? displayCategoryGroups({ ...doc, categoryGroups: store.householdCategoryGroups(sharedProfileForCategories) }) : undefined),
    [sharedProfileForCategories, doc]
  );
  const categoryGroups = useMemo(() => displayCategoryGroups(doc), [doc]);
  const accountOpts = useMemo<LedgerOption[]>(() => accountOptions(doc), [doc]);
  const instrumentOpts = useMemo(() => instrumentOptions(doc), [doc]);
  const cardOpts = useMemo<LedgerOption[]>(() => cardOptions(doc), [doc]);
  const startDayOfMonth = doc.preferences.startDayOfMonth ?? 1;
  const [monthKey, setMonthKey] = useState(() => financialMonthKeyOf(todayISO(), startDayOfMonth));
  const netWorth = useMemo(() => netWorthView(doc), [doc]);
  const accrual = useMemo(() => accrualVsCash(doc, monthKey), [doc, monthKey]);

  const queryState = new URLSearchParams(window.location.search).get("state");
  // Flow views share the selected financial month and never treat future days as actuals.
  const selectedPeriod = useMemo(() => financialMonthRange(monthKey, startDayOfMonth), [monthKey, startDayOfMonth]);
  const monthTransactions = useMemo(() => transactions.filter((transaction) => isWithinRange(transaction.date, selectedPeriod)), [transactions, selectedPeriod]);
  const visibleTransactions = queryState === "empty" ? [] : monthTransactions;
  const isLoading = queryState === "loading";

  const motion = doc.preferences.motion;
  const routeMotionReduced = systemMotionReduced || !motion;
  const compact = doc.preferences.compact;
  const [osDark, setOsDark] = useState(() => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setOsDark(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const theme = doc.preferences.theme ?? (osDark ? "dark" : "light"); // OS default until the user picks
  const savePreference = useCallback(<K extends keyof Omit<ProfileDocument["preferences"], "updatedAt">>(key: K, value: ProfileDocument["preferences"][K]) => {
    const saved = store.setPreference(key, value);
    if (!saved) setToast({ message: store.getSnapshot().notice?.message ?? "No se pudo guardar la preferencia.", tone: "error" });
    return saved;
  }, []);
  const setMotion = useCallback((value: boolean) => savePreference("motion", value), [savePreference]);
  const setCompact = useCallback((value: boolean) => savePreference("compact", value), [savePreference]);
  const setTheme = useCallback((value: "light" | "dark") => savePreference("theme", value), [savePreference]);
  // Manual, dated FX (ADR-0003): the user states the rate, the app never fetches one.
  const setCurrencyView = useCallback((value: string) => {
    if (value === "__combined__") {
      savePreference("combinedCurrencyView", true);
      return;
    }
    savePreference("combinedCurrencyView", false);
    savePreference("preferredCurrency", value);
  }, [savePreference]);
  const setManualFxRate = useCallback((rate: ManualFxRate | undefined) => savePreference("manualFxRate", rate), [savePreference]);
  const setStartDayOfMonth = useCallback((value: number) => {
    if (savePreference("startDayOfMonth", value)) {
      setMonthKey(financialMonthKeyOf(todayISO(), value));
    }
  }, [savePreference]);
  // Rail collapse is device-local UI chrome (not synced) — a deliberate toggle, not hover.
  const [railCollapsed, setRailCollapsed] = useState(() => localStorage.getItem("ft.rail-collapsed") === "1");
  const toggleRail = useCallback(() => setRailCollapsed((v) => {
    const next = !v;
    try {
      localStorage.setItem("ft.rail-collapsed", next ? "1" : "0");
      return next;
    } catch {
      setToast({ message: "No se pudo guardar el estado de la barra lateral.", tone: "error" });
      return v;
    }
  }), []);

  useEffect(() => { document.documentElement.dataset.motion = motion ? "on" : "off"; }, [motion]);
  useEffect(() => { document.documentElement.dataset.density = compact ? "compact" : "comfortable"; }, [compact]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    /* La franja de la barra de estado. Instalada en la pantalla de inicio, el
       sistema pinta esa franja con `theme-color`, que estaba escrito a mano en
       el HTML con el color claro: en tema oscuro quedaba una banda clara
       encima de una app oscura. El tema es una preferencia de la APP, no del
       sistema, así que una meta con `media` no bastaría: hay que seguir a lo
       que la app tiene puesto. */
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#14161A" : "#F3EBD7");
  }, [theme]);

  useEffect(() => {
    const onHash = () => {
      setLabHash(window.location.hash);
      if (window.location.hash.startsWith("#lab") || window.location.hash.startsWith("#captura")) return;
      const location = parseNavigationHash(window.location.hash);
      setRoute(location.route);
      setSubTab(location.subTab);
      tabMemory.current[location.route] = location.subTab;
      if (location.isAlias) window.history.replaceState(null, "", location.canonicalHash);
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // A route that exists only for a shared profile has to disappear when you leave that
  // profile, hash and all. Hiding it from the rail is not enough: the hash survives the
  // switch and would leave you standing in an empty shell of a route that no longer is.
  useEffect(() => {
    const active = snapshot.registry.profiles.find((profile) => profile.id === snapshot.registry.activeProfileId);
    const shared = active?.kind === "shared";
    /* Identidad 3.4.0: la casa no hereda los destinos personales, así que el
       corte va en los dos sentidos. Ausente significa inalcanzable TAMBIÉN por
       hash: dejar uno accesible planta a alguien en una ruta que la casa no
       puede llenar. */
    if (shared && !isSharedDestination(route)) {
      window.location.hash = serializeNavigation(SHARED_HOME, tabMemory.current[SHARED_HOME]);
      return;
    }
    if (!shared && SHARED_PROFILE_ROUTES.includes(route)) {
      window.location.hash = serializeNavigation("overview", tabMemory.current.overview);
    }
  }, [route, snapshot.registry]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
      document.querySelector<HTMLElement>(".page-frame-body")?.scrollTo({ top: 0, left: 0, behavior: "auto" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [route, subTab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        // The movement dialog owns the modal context. Opening a lower command layer
        // behind it would steal focus while leaving the palette visually obstructed.
        if (document.querySelector(".dialog-backdrop")) return;
        handleCommandOpenChange(!cmdOpenRef.current);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleCommandOpenChange]);

  useEffect(() => {
    if (!toast || toast.action) return;
    const timer = window.setTimeout(() => setToast(null), 5200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
  }, []);

  const openMovement = useCallback((type: MovementType = "expense") => {
    setEditing(null);
    setDialogType(type);
    setDialogOpen(true);
  }, []);

  const editMovement = useCallback((transaction: DisplayTx) => {
    // A household leg is one third of a single act that spans two books. Opening it in
    // the ordinary dialog would let somebody change this side alone and leave the
    // house's side saying something else.
    if (transaction.type === "household") return;
    setEditing(transaction);
    setDialogType(transaction.type);
    setDialogOpen(true);
  }, []);

  const closeMovement = useCallback(() => {
    setDialogOpen(false);
    setEditing(null);
  }, []);

  const openProfileHub = useCallback(() => setProfileHubOpen(true), []);
  const closeProfileHub = useCallback(() => {
    setProfileHubOpen(false);
    window.requestAnimationFrame(() => document.getElementById("profile-hub-trigger")?.focus());
  }, []);

  const submitMovement = useCallback((form: MovementForm) => {
    // A house expense paid with your own money is not an ordinary movement: it is one
    // act with three legs (ADR-0005 case 3), so it goes to its own writer.
    const household = householdOf(store.getSnapshot().registry);
    if (!editing && form.type === "expense" && form.forHousehold && household) {
      const currency = snapshot.registry.profiles.find((profile) => profile.id === snapshot.registry.activeProfileId)?.currency ?? "PEN";
      const amountMinor = parseMoneyToMinor(form.amount, currency);
      if (amountMinor == null || amountMinor <= 0) return "Ingresa un monto mayor que cero.";
      const shares: Record<string, number> = {};
      for (const [profileId, raw] of Object.entries(form.splitAmounts ?? {})) {
        const minor = raw?.trim() ? parseMoneyToMinor(raw, currency) : null;
        if (minor != null && minor > 0) shares[profileId] = minor;
      }
      /* La lavadora de la casa se paga en doce igual que cualquier compra.
         El plan se arma con la misma función que un gasto ordinario, contra
         la tarjeta de SU libro: es su banco el que reparte los cargos. */
      let planCuotas: Installments | undefined;
      if (form.paymentMethod === "credit") {
        const tarjeta = store.getSnapshot().document.creditCards.find((card) => card.id === form.cardId);
        const planeado = installmentPlanOf(form, tarjeta, form.cardCurrency ?? tarjeta?.currency ?? currency);
        if (planeado && "error" in planeado) return planeado.error;
        planCuotas = planeado;
      }
      const advanced = store.addHouseholdAdvance({
        sharedProfileId: household.id,
        payerProfileId: store.getSnapshot().registry.activeProfileId,
        amountMinor,
        date: form.date,
        time: form.time,
        note: form.description.trim() || undefined,
        sharedCategoryId: form.categoryId,
        behavior: form.behavior,
        split: form.splitMode === "custom" && Object.keys(shares).length ? { mode: "custom", shares } : undefined,
        shareMedium: form.shareMedium,
        installments: planCuotas,
        instrument: form.paymentMethod === "credit"
          ? { method: "credit", cardId: form.cardId, cardCurrency: form.cardCurrency }
          // The instrument the person picked travels too. Without it the medium
          // resolves to the account behind it: «BCP» where they said «Yape», and the
          // private leg loses which rail the money actually took.
          : { method: "debit", accountId: form.accountId, instrumentId: form.instrumentId }
      });
      if (!advanced) return store.getSnapshot().notice?.message ?? "No se pudo guardar el gasto de la casa.";
      setDialogOpen(false);
      setEditing(null);
      setToast({ message: `Gasto de ${household.name} agregado. Queda anotado por dónde se pagó.` });
      return null;
    }
    const input = buildMovementInput(form, doc);
    if ("error" in input) return input.error;
    const ok = editing ? store.editMovement(editing.id, input) : store.addMovement(input);
    if (ok) {
      setDialogOpen(false);
      setEditing(null);
      setToast({ message: editing
        ? "Movimiento actualizado. El balance y los reportes ya reflejan el cambio."
        : `${form.type === "income" ? "Ingreso" : "Gasto"} agregado. Tu vista está actualizada.` });
      return null;
    }
    return store.getSnapshot().notice?.message ?? "No se pudo guardar el movimiento.";
  }, [doc, editing]);

  const deleteMovement = useCallback((id: string) => {
    const removed = store.removeMovement(id);
    setToast(removed
      ? { message: "Movimiento eliminado. El balance y los reportes fueron recalculados.", action: { label: "Deshacer", run: () => store.undo() } }
      : { message: store.getSnapshot().notice?.message ?? "No se pudo retirar el movimiento.", tone: "error" });
    return removed;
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

  /* Mudarse de navegador necesita los TRES perfiles y cómo se enlazan, no sólo
     el abierto. Los dos actos ya vivían en el store, probados, y no tenían
     botón: sin ellos, abrir la URL publicada obligaba a rehacer los perfiles a
     mano y la casa llegaba sin sus integrantes. */
  const exportEverything = useCallback(() => {
    const backup = store.exportEverything();
    const url = URL.createObjectURL(new Blob([`${JSON.stringify(backup, null, 2)}\n`], { type: "application/json" }));
    const link = window.document.createElement("a");
    link.href = url;
    link.download = "flowtracker-todos-los-perfiles.json";
    link.click();
    URL.revokeObjectURL(url);
  }, []);

  const restoreEverything = useCallback(async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as Parameters<typeof store.restoreEverything>[0];
      const restored = store.restoreEverything(parsed);
      setToast(restored
        ? { message: `Restaurados ${parsed.registry?.profiles?.length ?? 0} perfiles con sus enlaces.`, tone: "success" }
        : { message: store.getSnapshot().notice?.message ?? "Ese archivo no es un respaldo completo.", tone: "error" });
    } catch {
      setToast({ message: "No se pudo leer el archivo.", tone: "error" });
    }
  }, []);

  const restoreBackup = useCallback((data: ProfileDocument) => {
    const restored = store.replaceActive(data);
    setToast({ message: restored ? `Respaldo restaurado: ${data.movements.filter((m) => m.deletedAt == null).length} movimientos.` : store.getSnapshot().notice?.message ?? "El respaldo no cumple las reglas de integridad.", tone: restored ? "success" : "error" });
    return restored;
  }, []);

  const totals = useMemo<Totals>(() => {
    const baseTransactions = visibleTransactions.filter((item) => item.currency === "PEN");
    const income = baseTransactions.filter((item) => item.type === "income").reduce((sum, item) => sum + item.amount, 0);
    const expense = baseTransactions.filter((item) => item.type === "expense").reduce((sum, item) => sum + expenseEffect(item), 0);
    const fixed = baseTransactions.filter((item) => item.type === "expense" && item.behavior === "fixed").reduce((sum, item) => sum + expenseEffect(item), 0);
    return { income, expense, fixed, flexible: expense - fixed, balance: income - expense };
  }, [visibleTransactions]);

  const navigate = (id: RouteId, requestedTab?: string) => {
    const nextHash = serializeNavigation(id, requestedTab ?? tabMemory.current[id] ?? defaultTabForRoute(id));
    const location = parseNavigationHash(nextHash);
    tabMemory.current[id] = location.subTab;
    if (window.location.hash !== nextHash) window.location.hash = nextHash;
    setRoute(id);
    setSubTab(location.subTab);
  };

  const navigateSectionTab = (id: string) => {
    tabMemory.current[route] = id;
    setSubTab(id);
    window.location.hash = serializeNavigation(route, id);
  };

  const openSearch = () => {
    navigate("movimientos", "todos");
    setExpenseSearchRequest((request) => request + 1);
  };

  const recoverFromFixtureError = () => {
    const url = new URL(window.location.href);
    url.searchParams.delete("state");
    window.location.assign(url.toString());
  };

  if (personalSyncState.role === "phone-capture" || labHash.startsWith("#captura")) return (
    <MotionConfig reducedMotion="user" skipAnimations={!motion}>
      <MobileCapture />
    </MotionConfig>
  );

  if (labHash.startsWith("#lab/data")) return (
    <MotionConfig reducedMotion="user" skipAnimations={!motion}>
      <LabDataTools />
    </MotionConfig>
  );

  if (labHash.startsWith("#lab")) return (
    <MotionConfig reducedMotion="user" skipAnimations={!motion}>
      <Suspense fallback={<div className="lab" />}><Gallery doc={doc} /></Suspense>
    </MotionConfig>
  );

  const activeProfile = snapshot.registry.profiles.find((profile) => profile.id === snapshot.registry.activeProfileId);
  const activeProfileName = activeProfile?.name.trim() || "Personal";
  const activeProfileCurrency = snapshot.registry.profiles.find((profile) => profile.id === snapshot.registry.activeProfileId)?.currency ?? "PEN";
  // Who shares this ledger. Empty on a personal profile, which is what keeps the
  // "who paid / how it divides" question out of a dialog where it means nothing.
  const ownHousehold = householdOf(snapshot.registry);

  const householdMembers = (() => {
    const active = snapshot.registry.profiles.find((profile) => profile.id === snapshot.registry.activeProfileId);
    if (active?.kind !== "shared") return [];
    return (active.linkedProfileIds ?? [])
      .map((id) => snapshot.registry.profiles.find((profile) => profile.id === id))
      .filter((profile): profile is Profile => Boolean(profile))
      .map((profile) => ({ id: profile.id, name: profile.name.trim() || "Perfil" }));
  })();
  const activeProfileInitials = activeProfileName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toLocaleUpperCase("es-PE") || "P";
  const isSharedProfile = activeProfile?.kind === "shared";
  const visibleSectionTabs = (id: RouteId) => {
    const tabs = sectionTabs[id];
    if (!tabs) return tabs;
    return isSharedProfile ? sharedTabsFor(id, tabs) : tabs;
  };
  const baseRouteTitle = (isSharedProfile && SHARED_ROUTE_TITLES[route]) || ROUTE_TITLES[route];
  const routeTitle = route === "cuentas" && subTab === "movimientos"
    ? { ...baseRouteTitle, subtitle: isSharedProfile ? "Entradas y salidas de la cuenta de la casa." : "Entradas, salidas y transferencias entre tus cuentas." }
    : baseRouteTitle;

  if (profileHubOpen) return (
    <MotionConfig reducedMotion="user" skipAnimations={!motion}>
      <ProfileSelectionHub
        /* Sin los perfiles ajenos: existen para que el libro de la casa pueda
           decir «esto lo pagó Gonzalo», no para que puedas abrir su libro —que
           además está vacío aquí, porque vive en su teléfono. */
        profiles={snapshot.registry.profiles.filter((profile) => !profile.remote)}
        activeProfileId={snapshot.registry.activeProfileId}
        onSelect={(profileId) => store.switchProfile(profileId)}
        onExit={closeProfileHub}
      />
    </MotionConfig>
  );

  /* Un solo mapa de rutas para las dos navegaciones. El riel y la barra táctil
     nunca se muestran a la vez —el riel se oculta por debajo de 760px— así que
     no duplican nada: son la misma lista dicha en dos composiciones. */
  /* En la casa la lista la declara SHARED_NAVIGATION, en su propio orden; en un
     perfil personal siguen siendo los ocho de siempre. */
  /* Identidad 4.1.0: el riel lista los cuatro destinos diarios y, bajo «Más»,
     lo que en el teléfono vive en el panel del avatar. Análisis sigue siendo
     una ruta —transitoria hasta F7— pero ya no es un destino. */
  const railOrder: readonly RouteId[] = isSharedProfile
    ? SHARED_NAVIGATION.map((shape) => shape.id).filter((id) => id !== "analisis")
    : [...BAR_DESTINATIONS, ...DRAWER_DESTINATIONS];
  const availableNavItems = railOrder
    .map((id) => navItems.find((item) => item.id === id))
    .filter((item): item is typeof navItems[number] => Boolean(item))
    .map((item) => ({
      ...item,
      label: isSharedProfile ? sharedLabelFor(item.id, item.label) : item.label,
      href: serializeNavigation(item.id, tabMemory.current[item.id]),
      tabs: visibleSectionTabs(item.id),
      panelId: sectionPanelIds[item.id]
    }));

  /* La barra táctil: cuatro destinos. En la casa, uno de ellos es una pestaña
     de Casa (Aportes) promovida a destino; Casa está activa en sus demás
     pestañas. */
  const touchItems: TouchBarItem[] = isSharedProfile
    ? SHARED_BAR.map((entry) => {
      const current = entry.route === route && (entry.tab ? subTab === entry.tab : !(route === "hogar" && subTab === "aportes"));
      return {
        key: `${entry.route}-${entry.tab ?? ""}`,
        label: entry.label,
        href: serializeNavigation(entry.route, entry.tab ?? (entry.route === "hogar" && tabMemory.current.hogar === "aportes" ? "resumen" : tabMemory.current[entry.route])),
        icon: entry.tab === "aportes" ? IconWallet : routeIcons[entry.route],
        current,
        onSelect: () => navigate(entry.route, entry.tab ?? (entry.route === "hogar" && tabMemory.current.hogar === "aportes" ? "resumen" : undefined))
      };
    })
    : BAR_DESTINATIONS.map((id) => ({
      key: id,
      label: navItems.find((item) => item.id === id)?.label ?? id,
      href: serializeNavigation(id, tabMemory.current[id]),
      icon: routeIcons[id],
      current: route === id,
      onSelect: () => navigate(id)
    }));

  /* El panel del avatar: lo ocasional. Casa, desde un perfil personal, cambia
     de espacio (la casa es otro libro); Exportar abre el reporte hasta que F6
     lo mude aquí. */
  const drawerRoute = (id: RouteId, detail?: string, tab?: string, label?: string, icon?: typeof IconOverview): DrawerItem => ({
    key: tab ? `${id}-${tab}` : id,
    label: label ?? (isSharedProfile ? sharedLabelFor(id, navItems.find((item) => item.id === id)?.label ?? id) : navItems.find((item) => item.id === id)?.label ?? id),
    icon: icon ?? routeIcons[id],
    detail,
    href: serializeNavigation(id, tab ?? tabMemory.current[id]),
    current: route === id && (!tab || subTab === tab),
    onSelect: () => navigate(id, tab)
  });
  /* El panel se veía vacío con dos filas (Gonzalo, 2026-09-22). Como el de
     X: bajo el nombre, dos cifras tuyas; luego grupos con su dato en cada
     fila —cuántas cuentas y cuánto hay, cuántas reglas—, y el tema al pie. */
  const drawerAccounts = accountViews(doc);
  const drawerBase = activeProfileCurrency;
  const drawerCash = drawerAccounts.filter((account) => account.currency === drawerBase).reduce((sum, account) => sum + account.balanceMinor, 0);
  const drawerDebt = debtReading(doc).byCurrency.find((entry) => entry.currency === drawerBase)?.totalMinor ?? 0;
  const liveCount = <T extends { deletedAt?: number; archived?: boolean }>(rows: readonly T[] | undefined) => (rows ?? []).filter((row) => row.deletedAt == null && !row.archived).length;
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const exportItem: DrawerItem = { key: "exportar", label: "Exportar", detail: "CSV del ciclo", icon: IconExport, current: exportOpen, onSelect: () => setExportOpen(true) };
  const backupItem = drawerRoute("settings", "Copia para restaurar en otro teléfono", "datos-respaldo", "Respaldo y teléfono", IconPhone);
  const drawerStats = isSharedProfile ? [] : [
    { value: formatMoney(drawerCash, drawerBase), label: "en cuentas" },
    { value: formatMoney(drawerDebt, drawerBase), label: "debes" }
  ];
  const drawerGroups: { title?: string; items: DrawerItem[] }[] = isSharedProfile
    ? [
      { items: SHARED_DRAWER.filter((id) => id !== "settings").map((id) => drawerRoute(id)) },
      { title: "Tus datos", items: [exportItem, backupItem] }
    ]
    : [
      { title: "Tu dinero", items: [
        drawerRoute("cuentas", `${plural(drawerAccounts.length, "cuenta", "cuentas")} · ${formatMoney(drawerCash, drawerBase)}`, "resumen", "Cuentas", IconBalance),
        drawerRoute("cuentas", plural(liveCount(doc.paymentInstruments), "medio", "medios"), "medios", "Medios de pago", IconCard),
        ...(ownHousehold ? [{ key: "casa", label: "Casa", detail: ownHousehold.name, icon: IconHousingCategory, onSelect: () => store.switchProfile(ownHousehold.id) }] : []),
        drawerRoute("plan", liveCount(doc.savingsGoals) ? plural(liveCount(doc.savingsGoals), "meta", "metas") : "Aparta para algo", "metas", "Metas", IconWallet)
      ] },
      { title: "Ordenar", items: [
        drawerRoute("plan", plural(liveCount(doc.categories), "categoría", "categorías"), "categorias", "Categorías", IconFilter),
        drawerRoute("plan", `${plural(doc.recurringRules.filter((rule) => rule.deletedAt == null && rule.type === "expense").length, "gasto", "gastos")} · ${plural(doc.recurringRules.filter((rule) => rule.deletedAt == null && rule.type === "income").length, "ingreso", "ingresos")}`, "fijos", "Gastos e ingresos fijos", IconRecurring),
        { key: "buscar", label: "Buscar movimientos", detail: "Por nombre, monto o categoría", icon: IconSearch, onSelect: openSearch }
      ] },
      { title: "Tus datos", items: [exportItem, backupItem] }
    ];
  const drawerSpaces = snapshot.registry.profiles
    .filter((profile) => !profile.remote)
    .filter((profile) => profile.id === activeProfile?.id || profile.kind === "shared" || (isSharedProfile && (activeProfile?.linkedProfileIds ?? []).includes(profile.id)))
    .map((profile) => ({ id: profile.id, name: profile.kind === "shared" ? "Casa" : (profile.name.trim() || "Personal"), active: profile.id === activeProfile?.id }));

  return (
    <MotionConfig reducedMotion="user" skipAnimations={!motion}>
      <div className={`app-shell ${railCollapsed ? "rail-collapsed" : ""}`} data-domain={route} data-subtabs={visibleSectionTabs(route)?.length ? "true" : undefined}>
      <DesktopRail
        items={availableNavItems}
        activeId={route}
        activeTab={subTab}
        collapsed={railCollapsed}
        homeHref={serializeNavigation(isSharedProfile ? SHARED_HOME : "overview", isSharedProfile ? undefined : "tarjetas")}
        profileName={activeProfileName}
        profileInitials={activeProfileInitials} profileAvatar={activeProfile?.avatar}
        onNavigate={navigate}
        onTabChange={navigateSectionTab}
        onToggle={toggleRail}
        onAdd={() => openMovement("expense")}
        onSearch={openSearch}
        onOpenProfiles={openProfileHub}
      />

      <DesktopAccessibilityToolbar profileInitials={activeProfileInitials} profileAvatar={activeProfile?.avatar} profileName={activeProfileName} onHome={() => navigate(isSharedProfile ? SHARED_HOME : "overview")} onOpenCommand={() => setCmdOpen(true)} onAdd={() => openMovement("expense")} onOpenProfiles={openProfileHub} onOpenMenu={() => setDrawerOpen(true)} />
      <MobileTabBar items={touchItems} />
      {!dialogOpen && <FloatingAdd onAdd={() => openMovement("expense")} />}
      <NavDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} profileName={activeProfileName} profileInitials={activeProfileInitials} profileAvatar={activeProfile?.avatar}
        spaces={drawerSpaces} onSwitchSpace={(id) => store.switchProfile(id)} onManageSpaces={openProfileHub}
        groups={drawerGroups} stats={drawerStats} theme={{ value: theme, onChange: setTheme }} footer={[drawerRoute("settings")]} />

      <main className="main-content" id="main-content">
        {snapshot.notice && (
          <StatusBanner
            tone={snapshot.notice.kind === "quota" || snapshot.notice.kind === "blocked" ? "error" : "info"}
            role={snapshot.notice.kind === "blocked" ? "alert" : "status"}
            action={{ label: "Cerrar", onAction: () => store.clearNotice() }}
          >{snapshot.notice.message}</StatusBanner>
        )}
        {queryState === "offline" && <StatusBanner tone="info" icon={IconOffline}>Sin conexión. Estás viendo los datos guardados en este navegador.</StatusBanner>}
        {queryState === "error" && <StatusBanner tone="error" action={{ label: "Reintentar", onAction: recoverFromFixtureError }}>No pudimos actualizar una fuente. Tus datos guardados siguen disponibles.</StatusBanner>}
        <PageIntro {...routeTitle} monthScoped={isMonthScoped(route, subTab)} monthKey={monthKey} onMonth={setMonthKey} cycleStartDay={doc.preferences.startDayOfMonth ?? 1} />
        {visibleSectionTabs(route) && <SectionTabs tabs={visibleSectionTabs(route)!} value={subTab} onChange={navigateSectionTab} panelId={sectionPanelIds[route] ?? `${route}-panel`} ariaLabel={`Vistas de ${NAVIGATION.find((item) => item.id === route)?.label ?? route}`} />}
        {isLoading ? <LoadingView /> : (
          <fx.div
            className="page-frame-body"
            key={route}
            initial={routeMotionReduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={routeMotionReduced ? { duration: 0 } : { duration: MOTION_DURATION.routeBody, ease: EASE_OUT }}
          >
            {route === "hogar" && <Household tab={subTab} doc={doc} monthKey={monthKey} members={householdMembers} />}
            {route === "overview" && subTab === "resumen" && <HomeSummary doc={doc} monthKey={monthKey} categories={categories} onNavigate={navigate} onAdd={openMovement} />}
            {route === "overview" && subTab !== "resumen" && (subTab === "calendario"
              ? <Overview tab="calendario" doc={doc} monthKey={monthKey} transactions={visibleTransactions} categories={categories} totals={totals} household={ownHousehold} onAdd={openMovement} onNavigate={navigate} isSharedProfile={householdMembers.length > 0} members={householdMembers} />
              : <Home lens={subTab === "ingreso" ? "ingreso" : "gasto"} doc={doc} monthKey={monthKey} transactions={visibleTransactions} categories={categories} onNavigate={navigate} onEdit={editMovement} onDelete={deleteMovement} onAdd={openMovement} />)}
            {route === "movimientos" && <MovementsView tab={subTab} transactions={visibleTransactions} categories={categories} onAdd={openMovement} onEdit={editMovement} onDelete={deleteMovement} searchRequest={expenseSearchRequest} shared={householdMembers.length > 0} />}
            {route === "plan" && (
              subTab === "categorias" ? (
                <div className="plan-stack" id="plan-panel" role="tabpanel" aria-label="Categorías">
                  <FlowTaxonomyWorkspace domain="Gastos"><ExpenseCategories doc={doc} /></FlowTaxonomyWorkspace>
                  {!isSharedProfile && <IncomeView tab="categorias" doc={doc} monthKey={monthKey} transactions={visibleTransactions} categories={categories} onAdd={openMovement} onEdit={editMovement} onDelete={deleteMovement} />}
                </div>
              ) : subTab === "fijos" ? (
                <div className="plan-stack" id="plan-panel" role="tabpanel" aria-label="Fijos">
                  <RecurrencesView doc={doc} type="expense" />
                  <RecurrencesView doc={doc} type="income" />
                </div>
              ) : subTab === "metas" ? <SavingsView doc={doc} shared={householdMembers.length > 0} />
                : <PlanBudget doc={doc} monthKey={monthKey} />
            )}
            {route === "cuentas" && <AccountsView tab={subTab} doc={doc} profile={snapshot.registry.profiles.find((profile) => profile.id === snapshot.registry.activeProfileId)} profiles={snapshot.registry.profiles} household={ownHousehold} />}
            {route === "tarjetas" && <CreditView doc={doc} tab={CREDIT_TAB[subTab] ?? "resumen"} shared={householdMembers.length > 0} monthKey={monthKey} members={householdMembers} />}
            {route === "analisis" && <AnalysisView tab={subTab} doc={doc} monthKey={monthKey} transactions={visibleTransactions} categories={categories} netWorth={netWorth} accrual={accrual} baseCurrency={activeProfileCurrency} isSharedProfile={householdMembers.length > 0} />}
            {route === "settings" && <SettingsView tab={subTab} document={doc} motion={motion} compact={compact} theme={theme} startDayOfMonth={startDayOfMonth} manualFxRate={doc.preferences.manualFxRate} setManualFxRate={setManualFxRate} currencies={activeCurrencies(doc)} currencyView={doc.preferences.combinedCurrencyView ? "__combined__" : doc.preferences.preferredCurrency ?? activeProfileCurrency} setCurrencyView={setCurrencyView} canCombine={Boolean(doc.preferences.manualFxRate)} setTheme={setTheme} setMotion={setMotion} setCompact={setCompact} setStartDayOfMonth={setStartDayOfMonth} onExport={exportBackup} onExportEverything={exportEverything} onRestoreEverything={restoreEverything} onRestore={restoreBackup} onReset={() => { const reset = store.resetActiveToSeed(); setToast({ message: reset ? "Datos y preferencias restablecidos al conjunto inicial." : store.getSnapshot().notice?.message ?? "No se pudieron restablecer los datos.", tone: reset ? "success" : "error" }); return reset; }} profiles={snapshot.registry.profiles} activeProfileId={snapshot.registry.activeProfileId} />}
          </fx.div>
        )}
      </main>

      <ExportSheet open={exportOpen} onClose={() => setExportOpen(false)} transactions={visibleTransactions} categories={categories} monthKey={monthKey} onMonth={setMonthKey} cycleStartDay={startDayOfMonth}
        onBackup={() => { setExportOpen(false); navigate("settings", "datos-respaldo"); }} />
      <CommandPalette open={cmdOpen} onOpenChange={handleCommandOpenChange} onNavigate={navigate} onAdd={openMovement} onSearch={openSearch} onOpenKit={() => { window.location.hash = "lab"; }} />
      <TransactionDialog open={dialogOpen} categories={categories} householdCategories={householdCategoryOptions} householdCategoryGroups={householdCategoryGroupOptions} categoryGroups={categoryGroups} accounts={accountOpts} cards={cardOpts} instruments={instrumentOpts} household={ownHousehold} initialType={dialogType} initialMovement={editing}
        onCreateCategory={(name, groupId) => {
          /* El id se decide AQUÍ para poder devolverlo y dejar seleccionada
             la categoría recién creada; `upsertCategory` sólo dice si pudo. */
          const id = `cat-${Date.now().toString(36)}`;
          if (!store.upsertCategory({ id, name, groupId })) {
            setToast({ message: store.getSnapshot().notice?.message ?? "No se pudo crear la categoría.", tone: "error" });
            return null;
          }
          return id;
        }}
        onCreateSource={(name) => {
          const id = `src-${Date.now().toString(36)}`;
          if (!store.upsertIncomeSource({ id, name })) {
            setToast({ message: store.getSnapshot().notice?.message ?? "No se pudo crear la fuente.", tone: "error" });
            return null;
          }
          return id;
        }}
        onDelete={editing ? () => deleteMovement(editing.id) : undefined}
        onClose={closeMovement} onSubmit={submitMovement} />
      {toast && (
        <ToastNotice
          message={toast.message}
          tone={toast.tone}
          action={toast.action ? { label: toast.action.label, onAction: () => { toast.action?.run(); setToast(null); } } : undefined}
          onDismiss={() => setToast(null)}
        />
      )}
      </div>
    </MotionConfig>
  );
}

// The rule in force, said in words. A cap is a ceiling and not a quota, so the sentence
// has to say "hasta" — reading it as a fixed quota is exactly the misunderstanding this
// household asked us to avoid.
function splitRuleLabel(doc: ProfileDocument, members: { id: string; name: string }[], currency: string): string {
  if (members.length === 0) return "Este perfil todavía no tiene miembros.";
  const rule = householdAgreementsOf(doc);
  const capped = rule.filter((entry) => entry.capMinor != null);
  if (capped.length === 0) return "Sin tope acordado: el gasto de la casa se divide en partes iguales.";
  const nameOf = new Map(members.map((member) => [member.id, member.name]));
  const parts = capped.map((entry) => `${nameOf.get(entry.profileId) ?? "Perfil"} aporta hasta ${formatMoney(entry.capMinor ?? 0, currency)}`);
  const rest = members.filter((member) => !capped.some((entry) => entry.profileId === member.id)).map((member) => member.name);
  return rest.length ? `${parts.join(" y ")}; ${rest.join(" y ")} cubre el resto.` : `${parts.join(" y ")}.`;
}

// Harmony contract v3.2 §V3.13. Three tabs, one rank-1 region each: Resumen carries the
// month's cost, Reparto the per-member ledger, Aportes the record. Every figure comes
// from a selector — a number recomputed here could disagree with Crédito.
function Household({ tab, doc, monthKey, members }: { tab: string; doc: ProfileDocument; monthKey: string; members: { id: string; name: string }[] }) {
  const ids = members.map((member) => member.id);
  const month = householdMonth(doc, monthKey, ids);
  const coverage = householdSettlementCoverage(doc, ids);
  const positions = householdPositions(doc, ids);
  const contributions = householdContributions(doc, monthKey, ids);
  const dues = upcomingDues(doc);
  /* Horizonte de un mes entero, no de una semana. Un pago fijo se avisa cuando
     se acerca; un abono acordado es el ACUERDO, y se quiere ver desde el día 1
     aunque caiga el 30. Con siete días sólo aparecía la última semana, que es
     cuando ya no sirve para organizarse. */
  const depositDues = householdContributionDues(doc, ids, todayISO(), 31);
  const houseIncome = houseIncomeNotice(doc, monthKey);
  const categoryName = new Map(doc.categories.map((category) => [category.id, category.name]));
  const composition = byCategory(doc, monthKey)
    .filter((slice) => slice.currency === month.currency && slice.amountMinor > 0)
    .sort((a, b) => b.amountMinor - a.amountMinor);
  const compositionTotal = composition.reduce((sum, slice) => sum + slice.amountMinor, 0);
  const nameOf = new Map(members.map((member) => [member.id, member.name]));
  const funding = householdFunding(doc, monthKey, ids, month.currency);
  const cardChannels = householdCardChannels(doc, ids, todayISO(), month.currency);
  const fund = householdFund(doc, monthKey, ids, todayISO(), month.currency);
  const active = tab === "plan" || tab === "reparto" || tab === "aportes" || tab === "acuerdos" ? tab : "resumen";

  return (
    <div className="household-view" id="household-panel" role="tabpanel" aria-label={`${active === "plan" ? "Plan" : active === "reparto" ? "Reparto" : active === "aportes" ? "Aportes" : active === "acuerdos" ? "Acuerdos" : "Resumen"} del hogar`}>
      {active === "reparto" && (
        <div className="overview-grid route-grid">
          <div className="span-12">
            <HouseholdSplit
              ruleLabel={splitRuleLabel(doc, members, month.currency)}
              targetLabel={factOr(funding.targetMinor > 0, formatMoney(funding.targetMinor, month.currency))}
              /* La decisión vive en `cycleFigureNaming`, pura y probada: la
                 sonda de navegador no puede sembrar los tres estados. */
              targetTitle={cycleFigureNaming(funding.plannedMinor, funding.actualMinor, (minor: number) => formatMoney(minor, month.currency), fund.fundMinor).title}
              targetNote={cycleFigureNaming(funding.plannedMinor, funding.actualMinor, (minor: number) => formatMoney(minor, month.currency), fund.fundMinor).note}
              missingLabel={funding.missingMinor > 0 ? formatMoney(funding.missingMinor, month.currency) : "nada"}
              fundLabel={fund.fundMinor > 0 ? formatMoney(fund.fundMinor, month.currency) : undefined}
              unassignedLabel={houseIncome.amountMinor > 0 && funding.missingMinor > 0 ? formatMoney(houseIncome.amountMinor, houseIncome.currency) : undefined}
              rows={funding.members.map((row) => ({
                id: row.profileId,
                name: nameOf.get(row.profileId) ?? "Perfil",
                dueLabel: formatMoney(row.dueMinor, month.currency),
                depositedLabel: formatMoney(row.depositedMinor, month.currency),
                missingLabel: formatMoney(row.missingMinor, month.currency),
                missingMinor: row.missingMinor
              }))}
            />
          </div>
        </div>
      )}

      {active === "aportes" && (
        <div className="overview-grid route-grid">
          <div className="span-12">
            <HouseholdContributions
              incomeNotice={houseIncome.amountMinor > 0 ? formatMoney(houseIncome.amountMinor, houseIncome.currency) : undefined}
              incomeRows={houseIncome.items.map((item) => ({
                id: item.id,
                amountLabel: formatMoney(item.amountMinor, houseIncome.currency),
                dateLabel: dayMonthLabel(item.date)
              }))}
              members={members}
              onReclassify={(movementId, profileId) => store.reclassifyHouseIncomeAsContribution({ movementId, fromProfileId: profileId })}
              totalLabel={formatMoney(contributions.reduce((sum, item) => sum + item.amountMinor, 0), month.currency)}
              rows={contributions.map((item) => ({
                id: item.movementId,
                dateLabel: dayMonthLabel(item.date),
                name: nameOf.get(item.profileId) ?? "Perfil",
                amountLabel: formatMoney(item.amountMinor, month.currency)
              }))}
            />
          </div>
        </div>
      )}

      {active === "plan" && (
        <div className="overview-grid route-grid">
          <div className="span-12">
            <HouseholdPlanSurface
              plan={householdCyclePlan(doc, monthKey, month.currency)}
              currency={month.currency}
              rangeLabel={financialMonthLabel(monthKey, doc.preferences.startDayOfMonth ?? 1)}
              /* El plan cierra su propio círculo: decidir qué entra sirve para
                 saber cuánto poner en la común, y eso vivía en otra pestaña.
                 «poder definir el abono a la cuenta mancomunada de este mes». */
              funding={funding}
              memberName={(id) => members.find((m) => m.id === id)?.name ?? "Integrante"}
            />
          </div>
        </div>
      )}

      {active === "acuerdos" && (
        <div className="overview-grid route-grid">
          <div className="span-12">
            <HouseholdAgreements doc={doc} members={members} currency={month.currency} />
          </div>
        </div>
      )}

      {active === "resumen" && (
        <div className="overview-grid route-grid">
          <div className="span-12">
            <HouseholdBand
              /* El titular es lo que la CASA gastó, no sólo lo que sus miembros
                 adelantaron. Con `sharedMinor` a secas la cifra grande decía 334
                 mientras la composición justo debajo sumaba 1.834, porque lo
                 pagado desde la cuenta común no lleva `paidBy` y caía fuera. Dos
                 números para la misma pregunta en una pantalla. */
              emptyReason={month.sharedMinor + month.unattributedMinor + month.fromCommonMinor === 0 && positions.every((position) => position.advancedMinor === 0 && position.contributedMinor === 0)
                ? "Cuando alguno registre un gasto de la casa, aquí aparecerá cuánto costó, quién lo puso y cómo queda el reparto."
                : undefined}
              costLabel={formatMoney(month.sharedMinor + month.unattributedMinor + month.fromCommonMinor, month.currency)}
              unattributedLabel={month.unattributedMinor > 0 ? formatMoney(month.unattributedMinor, month.currency) : undefined}
              fromCommonLabel={month.fromCommonMinor > 0 ? formatMoney(month.fromCommonMinor, month.currency) : undefined}
              /* La misma fuente que la pestaña «Quién pone»: `householdFunding`
                 sobre el plan del ciclo. Con `householdPositions` esta banda
                 respondía con la posición ACUMULADA entre personas —el modelo
                 que él rechazó— y daba otra cifra que la pestaña de al lado
                 para la misma pregunta: «le toca poner 622,50» aquí y 872,50
                 allá, el mismo ciclo y la misma gente. */
              members={funding.members.map((row) => ({
                id: row.profileId,
                name: nameOf.get(row.profileId) ?? "Perfil",
                paidLabel: formatMoney(row.depositedMinor, month.currency),
                paidMinor: row.depositedMinor,
                shareLabel: formatMoney(row.dueMinor, month.currency),
                netLabel: formatMoney(Math.abs(row.depositedMinor - row.dueMinor), month.currency),
                netMinor: row.depositedMinor - row.dueMinor
              }))}
              coverage={coverage.owedMinor > 0 ? {
                owedLabel: formatMoney(coverage.owedMinor, coverage.currency),
                availableLabel: formatMoney(coverage.availableMinor, coverage.currency),
                shortfallLabel: formatMoney(coverage.shortfallMinor, coverage.currency),
                covered: coverage.covered
              } : undefined}
            />
          </div>
          {/* The wrapper follows its content. `UpcomingDues` renders nothing without
              due dates — §V3.12 asks for exactly that at cardinality 0 — but the cell
              used to render anyway, reserving a seven-column row of nothing and
              pushing its neighbour onto a rail nobody else uses. */}
          {cardChannels.some((channel) => channel.pendingMinor > 0) && (
            <div className="span-7">
              <HouseholdCardChannels
                rows={cardChannels.map((channel) => ({
                  id: channel.key,
                  label: channel.label,
                  ownerName: nameOf.get(channel.ownerProfileId) ?? "un integrante",
                  pendingLabel: formatMoney(channel.pendingMinor, month.currency),
                  spentLabel: formatMoney(channel.spentMinor, month.currency),
                  pendingMinor: channel.pendingMinor
                }))}
              />
            </div>
          )}

          {depositDues.length > 0 && (
            <div className="span-5">
              <HouseholdDeposits rows={depositDues.map((due) => ({
                id: due.profileId,
                name: nameOf.get(due.profileId) ?? "Perfil",
                amountLabel: due.expectedMinor != null ? formatMoney(due.expectedMinor, month.currency) : undefined,
                state: due.state,
                whenLabel: due.state === "llegó"
                  ? `ya entró ${formatMoney(due.arrivedMinor, month.currency)} este mes`
                  : due.state === "no llegó"
                    ? `se esperaba el ${dayMonthLabel(due.dueOn)} y todavía no ha entrado nada`
                    : `se espera el ${dayMonthLabel(due.dueOn)}`
              }))} />
            </div>
          )}

          {dues.length > 0 && (
          <div className="span-7">
            <UpcomingDues
              ariaLabel="Pagos de la casa"
              /* Nada se postea solo. Lo que vence es una PROPUESTA con su botón y su
                 monto editable — la decisión de Gonzalo del 2026-09-19 sobre el punto 5:
                 se gana el círculo cerrado sin ganar un libro que se escribe solo. */
              onPost={(ruleId, amount) => {
                const due = dues.find((candidate) => candidate.ruleId === ruleId);
                if (!due) return "Ese vencimiento ya no está en la lista.";
                const minor = parseMoneyToMinor(amount, month.currency);
                if (!minor || minor <= 0) return "Escribe un monto mayor que cero.";
                if (store.postRecurrence({ ruleId, date: due.dueOn, amountMinor: minor })) return undefined;
                return store.getSnapshot().notice?.message ?? "No se pudo registrar el gasto.";
              }}
              rows={dues.map((due) => {
                const rule = doc.recurringRules.find((candidate) => candidate.id === due.ruleId);
                return {
                  id: due.ruleId,
                  label: due.label,
                  amountLabel: formatMoney(due.amountMinor, month.currency),
                  amountDraft: (due.amountMinor / 100).toFixed(2),
                  // `postRecurrence` rechaza una regla sin categoría o sin medio de pago.
                  // El botón no aparece para prometer algo que el store va a negar.
                  postable: Boolean(rule?.categoryId && rule?.paymentMethod),
                  whenLabel: due.overdue
                    ? `venció el ${dayMonthLabel(due.dueOn)} y no hay nada registrado`
                    : due.daysAway === 0 ? "vence hoy" : due.daysAway === 1 ? "vence mañana" : `vence en ${due.daysAway} días · ${dayMonthLabel(due.dueOn)}`,
                  overdue: due.overdue
                };
              })}
            />
          </div>
          )}
          {/* When its pair is absent the survivor takes the row. A secondary region
              left at its narrow span with five columns of nothing beside it is an
              exterior void nobody owns — and it reads worse than the empty cell this
              replaced. Capacity, not decoration: the composition follows the data. */}
          <aside className={dues.length > 0 ? "span-5" : "span-12"}>
            <HouseholdComposition
              emptyLabel="Todavía no hay gastos de la casa registrados este mes."
              rows={composition.map((slice) => ({
                id: slice.categoryId,
                name: categoryName.get(slice.categoryId) ?? "Otros",
                amountLabel: formatMoney(slice.amountMinor, slice.currency),
                percent: compositionTotal > 0 ? Math.round((slice.amountMinor / compositionTotal) * 100) : 0,
                color: colorVar(doc.categories.find((category) => category.id === slice.categoryId)?.colorRole ?? "other")
              }))}
            />
          </aside>
        </div>
      )}
    </div>
  );
}

function Overview({ tab, doc, monthKey, transactions, categories, totals, household, members = [], onAdd, onNavigate, isSharedProfile = false }: { tab: string; doc: ProfileDocument; monthKey: string; transactions: DisplayTx[]; categories: DisplayCategory[]; totals: Totals; household?: OwnHousehold; members?: { id: string; name: string }[]; onAdd: (type: MovementType) => void; onNavigate: (route: RouteId) => void; isSharedProfile?: boolean }) {
  const active = tab || "tarjetas";
  const groups = new Map(doc.categoryGroups.filter((group) => group.deletedAt == null).map((group) => [group.id, group]));
  const budgetRows = budgetPulseByGroup(doc, monthKey).slice(0, 3).map((line) => {
    const group = groups.get(line.id);
    const color = group ? `var(--color-data-${group.colorRole})` : "var(--color-data-other)";
    return {
      id: line.id,
      label: group?.name ?? "Categoría",
      /* Con presupuesto puesto, un gasto de cero es un hecho y se imprime.
         Ver la excepción de §V3.16 y el mismo arreglo en `BudgetRow`. */
      usedLabel: factOr(line.usedMinor !== 0 || line.budgetMinor !== 0, formatMoney(line.usedMinor, "PEN")),
      budgetLabel: formatMoney(line.budgetMinor, "PEN"),
      percent: line.percent,
      color,
      status: line.over ? "Sobre el presupuesto" : `${formatMoney(line.budgetMinor - line.usedMinor, "PEN")} restantes`,
      valueText: `${line.percent}% utilizado${line.over ? ", sobre el presupuesto" : ""}`
    };
  });
  // Only worth showing to somebody who shares a house: without a household the salary
  // already reads true, and a band restating it would be noise.
  const marginBand = (() => {
    if (!household) return null;
    const margin = personalMargin(doc, monthKey);
    // Nothing entered and nothing left: there is no margin to report, and a band
    // announcing "te queda S/ 0.00" would be a claim about a month that has not
    // happened yet. It does not render, as cardinality 0 requires.
    if (margin.incomeMinor === 0 && margin.toHouseholdMinor === 0 && margin.otherCashOutMinor === 0) return null;
    return (
      <PersonalMarginBand
        householdName={household.name}
        incomeLabel={factOr(margin.incomeMinor !== 0, formatMoney(margin.incomeMinor, margin.currency))}
        toHouseholdLabel={factOr(margin.toHouseholdMinor !== 0, formatMoney(margin.toHouseholdMinor, margin.currency))}
        otherLabel={factOr(margin.otherCashOutMinor !== 0, formatMoney(margin.otherCashOutMinor, margin.currency))}
        marginLabel={formatMoney(margin.marginMinor, margin.currency)}
        negative={margin.marginMinor < 0}
      />
    );
  })();

  const calendarMetrics = (
    <section className="metrics-strip" aria-label="Resumen del mes">
      <MoneyMetric label="Ingresos" value={totals.income} direction="up" detail={totals.income ? "ingresos del periodo" : "sin fuentes todavía"} formatValue={(value) => currency.format(value)} />
      <MoneyMetric label="Gastos" value={totals.expense} direction="down" detail={totals.expense ? (totals.income > 0 ? `${sharePercentLabel((totals.expense / totals.income) * 100)} de los ingresos` : "sin ingresos este mes") : "sin gastos todavía"} formatValue={(value) => currency.format(value)} />
      {/* Con gasto registrado, «cuánto de eso es fijo» es un hecho que
          existe, y su valor puede ser cero: ahí el cero se imprime. Sin
          ningún gasto no hay reparto del que hablar y vuelve el «—». */}
      <MoneyMetric label="Fijo" value={totals.fixed} zeroIsReal={totals.expense > 0} detail={totals.expense ? `${sharePercentLabel((totals.fixed / Math.max(totals.expense, 1)) * 100)} del gasto` : "sin compromisos"} formatValue={(value) => currency.format(value)} />
      <MoneyMetric label="Variable" value={totals.flexible} zeroIsReal={totals.expense > 0} detail={totals.flexible ? "aún en movimiento" : "sin gasto variable"} formatValue={(value) => currency.format(value)} />
    </section>
  );
  return (
    <div className="home-view" id="home-panel" role="tabpanel" aria-label={`${active === "calendario" ? "Calendario" : "Tarjetas"} de Inicio`}>
      {active === "tarjetas" && (
        <div className="overview-grid route-grid">
          {marginBand && <div className="span-12">{marginBand}</div>}
          <div className="span-12">
            {/* §V3.15, regla de protagonista: en un perfil compartido la región
                dominante responde una pregunta SOBRE LA RELACIÓN, no sobre un
                instrumento. Medido el 2026-09-19, el carrusel mostraba aquí un solo
                elemento —«1 / 1», con flechas que no llevaban a ninguna parte— y
                vestía la cuenta común de tarjeta de plástico. Una casa tiene UNA
                cuenta como fondo; no hay cartera que hojear. Lo que sí tiene, y es
                lo que abre la app, es cómo están entre ellos. */}
            {isSharedProfile
              ? (() => {
                  const memberIds = members.map((member) => member.id);
                  const homeMonth = householdMonth(doc, monthKey, memberIds);
                  const homePositions = householdPositions(doc, memberIds);
                  const homeFunding = householdFunding(doc, monthKey, memberIds, "PEN");
                  return <HouseholdBand
                    emptyReason={homeMonth.sharedMinor + homeMonth.unattributedMinor + homeMonth.fromCommonMinor === 0 && homePositions.every((position) => position.advancedMinor === 0 && position.contributedMinor === 0)
                      ? "Cuando alguno registre un gasto de la casa, aquí aparecerá cuánto costó, quién lo puso y cómo queda el reparto."
                      : undefined}
                    costLabel={formatMoney(homeMonth.sharedMinor + homeMonth.unattributedMinor + homeMonth.fromCommonMinor, "PEN")}
                    fromCommonLabel={homeMonth.fromCommonMinor > 0 ? formatMoney(homeMonth.fromCommonMinor, "PEN") : undefined}
                    unattributedLabel={homeMonth.unattributedMinor > 0 ? formatMoney(homeMonth.unattributedMinor, "PEN") : undefined}
                    members={homeFunding.members.map((row) => ({
                      id: row.profileId,
                      name: members.find((member) => member.id === row.profileId)?.name ?? "Perfil",
                      paidLabel: formatMoney(row.depositedMinor, "PEN"),
                      paidMinor: row.depositedMinor,
                      shareLabel: formatMoney(row.dueMinor, "PEN"),
                      netLabel: formatMoney(Math.abs(row.depositedMinor - row.dueMinor), "PEN"),
                      netMinor: row.depositedMinor - row.dueMinor
                    }))}
                  />;
                })()
              : <CardCarousel doc={doc} onAdd={onAdd} shared={isSharedProfile} />}
          </div>
          <div className="overview-main span-7">
            <OverviewRecentActivity transactions={transactions} categories={categories} onOpenExpenses={() => onNavigate("movimientos")} onAddExpense={() => onAdd("expense")} />
          </div>
          <aside className="analysis-stack span-5">
            <OverviewBudgetInstrument rows={budgetRows} />
          </aside>
        </div>
      )}

      {active === "calendario" && (
        <div className="home-calendar-view">
          {calendarMetrics}
          <FinancialCalendarInstrument doc={doc} monthKey={monthKey} movementCount={transactions.length} />
        </div>
      )}
    </div>
  );
}

function composicionSegments(transactions: DisplayTx[], categories: DisplayCategory[]): Array<{ label: string; value: number; color: string }> {
  const byCat = new Map<string, number>();
  transactions.filter((t) => t.type === "expense" && t.currency === "PEN").forEach((t) => byCat.set(t.categoryId, (byCat.get(t.categoryId) ?? 0) + expenseEffect(t)));
  const sorted = [...byCat.entries()]
    .map(([id, value]) => { const c = categories.find((x) => x.id === id); return { label: c?.name ?? "Otros", value, color: c?.color ?? "var(--color-data-other)" }; })
    .filter((segment) => segment.value > 0)
    .sort((a, b) => b.value - a.value);
  if (sorted.length <= 5) return sorted;
  return [...sorted.slice(0, 4), { label: "Otros", value: sorted.slice(4).reduce((sum, segment) => sum + segment.value, 0), color: "var(--color-data-other)" }];
}

const MEDIUM_CHART_COLORS = KIT_MEDIUM_CHART_COLORS;

function AnalysisView({ tab, doc, monthKey, transactions, categories, netWorth, accrual, baseCurrency, isSharedProfile }: { tab: string; doc: ProfileDocument; monthKey: string; transactions: DisplayTx[]; categories: DisplayCategory[]; netWorth: CurrencyAmount[]; accrual: AccrualCashView[]; baseCurrency: string; isSharedProfile: boolean }) {
  const [trendHorizon, setTrendHorizon] = useState<TrendHorizon>("month");
  // Análisis reads ONE currency at a time: mixing PEN and USD into a single figure
  // would need an exchange rate the app refuses to invent (ADR-0003).
  const currencies = activeCurrencies(doc);
  // "Todo en {base}" restates the whole document at the declared rate, so the answer to
  // "¿cuánto gasté?" covers every currency at once. Offered only when a rate exists and
  // it can convert everything — a partial conversion would be worse than none.
  const combinedDoc = currencies.length > 1 ? convertDocumentTo(doc, baseCurrency) : null;
  // How money reads is a SETTING, not a per-visit choice: you decide once in Ajustes
  // that your dollars should show up in soles, and every screen honours it.
  const isCombined = doc.preferences.combinedCurrencyView === true && combinedDoc != null;
  const preferred = doc.preferences.preferredCurrency;
  const analysisCurrency = isCombined
    ? baseCurrency
    : preferred && currencies.includes(preferred) ? preferred : currencies[0] ?? "PEN";
  // Every selector below reads THIS document; combining is a property of the source,
  // not something each reading has to know about.
  const doc_ = isCombined ? combinedDoc! : doc;
  // Props arriving from the shell were derived from the ORIGINAL document, so in
  // combined mode they must be re-derived — otherwise the page would mix converted
  // figures with unconverted ones.
  const netWorth_ = isCombined ? netWorthView(doc_) : netWorth;
  const accrual_ = isCombined ? accrualVsCash(doc_, monthKey) : accrual;
  const period_ = financialMonthRange(monthKey, doc_.preferences.startDayOfMonth ?? 1);
  const transactions_ = isCombined
    ? displayTransactions(doc_).filter((movement) => isWithinRange(movement.date, period_))
    : transactions;
  const guidanceItems = guidance(doc_, monthKey, analysisCurrency, isSharedProfile);
  const netWorthForCurrency = netWorth_.find((amount) => amount.currency === analysisCurrency);
  // A balance sheet only exists once something is on it. With no account, card or
  // loan there is no zero to report — there is nothing to report.
  const hasHoldings = doc_.accounts.length > 0 || doc_.creditCards.length > 0 || doc_.loans.length > 0;
  /* «Lo que tienes» y «lo que debes» son dos hechos distintos y se condicionan por
     separado. Con cuentas y sin tarjetas, `hasHoldings` era cierto y la deuda
     imprimía S/ 0.00: un cero afirmado sobre algo que no existe (§V3.16). El
     patrimonio neto sí se queda con `hasHoldings`: basta con que exista uno de
     los dos lados para que la resta sea un hecho. */
  const hasAccounts = doc_.accounts.length > 0;
  const hasDebtInstruments = doc_.creditCards.length > 0 || doc_.loans.length > 0;
  const unitSymbol = analysisCurrency === "USD" ? "$" : analysisCurrency === "PEN" ? "S/" : analysisCurrency;
  const baseFormat = useMemo(() => new Intl.NumberFormat("es-PE", { style: "currency", currency: baseCurrency }), [baseCurrency]);
  const analysisFormat = useMemo(() => new Intl.NumberFormat("es-PE", { style: "currency", currency: analysisCurrency }), [analysisCurrency]);
  const trendWindow = displayTrendWindow(doc_, monthKey, trendHorizon, undefined, analysisCurrency);
  const rangeTrend = trendWindow.points;
  const rangeTransactions = rangeTrend.length === 0 ? [] : displayTransactions(doc_).filter((transaction) => transaction.currency === analysisCurrency && transaction.date >= trendWindow.startDate && transaction.date <= trendWindow.endDate);
  const rangeIncome = rangeTrend.reduce((sum, point) => sum + point.income, 0);
  const rangeExpense = rangeTrend.reduce((sum, point) => sum + point.expense, 0);
  const rangeMargin = rangeIncome - rangeExpense;
  const rangeSavingsRate = rangeIncome > 0 ? sharePercentLabel((rangeMargin / rangeIncome) * 100) : NO_FIGURE;
  const peakExpense = rangeTrend.reduce<TrendPoint | null>((peak, point) => !peak || point.expense > peak.expense ? point : peak, null);
  const cumulativeMargin = rangeTrend.reduce<number[]>((series, point) => {
    series.push((series.at(-1) ?? 0) + point.income - point.expense);
    return series;
  }, []);
  const cashHistory = cashTrajectory(doc_, monthKey, analysisCurrency);
  const cashOpening = cashHistory.openingBalanceMinor / 100;
  const cashClosing = (cashHistory.points.at(-1)?.liquidBalanceMinor ?? cashHistory.openingBalanceMinor) / 100;
  const cashExpense = (cashHistory.points.at(-1)?.cumulativeExpenseMinor ?? 0) / 100;
  const cashDelta = cashClosing - cashOpening;
  const cashBalanceSeries = [cashOpening, ...cashHistory.points.map((point) => point.liquidBalanceMinor / 100)];
  const cashExpenseSeries = [0, ...cashHistory.points.map((point) => point.cumulativeExpenseMinor / 100)];
  const cashDateLabels = ["Inicio", ...cashHistory.points.map((point) => String(Number(point.date.slice(8, 10))))];
  const horizonLabel = trendHorizon === "month" ? "MES" : trendHorizon === "semester" ? "SEMESTRE" : "AÑO";
  const grainLabel = trendWindow.grain === "day" ? "día" : "mes";
  const nwTrend = netWorthTrend(doc_, 6, analysisCurrency);
  const analysisToday = todayISO();
  const netWorthHistory = netWorthCompositionTrend(doc_, monthKey, 12, analysisCurrency, analysisToday);
  const currentNetWorth = netWorthHistory.at(-1) ?? { holdingsMinor: 0, debtMinor: 0, netWorthMinor: 0 };
  const coverageHistory = expenseCoverageTrend(doc_, monthKey, 12, analysisCurrency, analysisToday);
  const currentCoverage = coverageHistory.at(-1);
  const cashForecast = knownCashForecast(doc_, analysisToday, 30, analysisCurrency);
  const cashForecastClosing = cashForecast.points.at(-1)?.balanceMinor ?? cashForecast.openingBalanceMinor;
  const cards = cardViews(doc_, analysisToday);
  const pace = spendingPace(doc_, monthKey, analysisCurrency);
  const cmp = monthComparison(doc_, monthKey, analysisCurrency);
  const selectedMonthTotals = ledgerTotals(doc_, monthKey);
  const indicatorIncomeMinor = selectedMonthTotals.incomeMinor[analysisCurrency] ?? 0;
  const indicatorExpenseMinor = selectedMonthTotals.expenseAccrualMinor[analysisCurrency] ?? 0;
  const indicatorAvailableMinor = indicatorIncomeMinor - indicatorExpenseMinor;
  // A margin is the difference between two things that happened. With neither, there
  // is no margin of zero — there is no margin.
  const hasMonthFlow = indicatorIncomeMinor > 0 || indicatorExpenseMinor > 0;
  // A hoy, por lo mismo que en Cuentas: lo fechado adelante todavía no está.
  const indicatorBalanceMinor = liquidBalancesByCurrency(doc_, todayISO())[analysisCurrency] ?? 0;
  const indicatorAverageMinor = averageMonthlyExpense(doc_)[analysisCurrency] ?? 0;
  const indicatorExpensePercent = indicatorIncomeMinor > 0 ? Math.round((indicatorExpenseMinor / indicatorIncomeMinor) * 100) : 0;
  const indicatorSavingsPercent = indicatorIncomeMinor > 0 ? Math.round((Math.max(0, indicatorAvailableMinor) / indicatorIncomeMinor) * 100) : 0;
  /* La cobertura de la casilla es la MISMA que la del panel de liquidez, y
     ahora sale del mismo sitio. Se calculaba aparte contra
     `averageMonthlyExpense`, que promedia sobre los meses CON datos —incluido
     el mes en curso, a medio transcurrir—. Con el libro de prueba de la demo, un
     único gasto de S/ 6.70 en el único mes registrado daba un «promedio
     mensual» de S/ 6.70, y la pantalla anunciaba «Tu saldo cubre 92.9 meses ·
     ≈ 2786 días» mientras dos paneles más abajo decía «Cobertura actual · Sin
     base». `expenseCoverageTrend` ya excluye el mes incompleto de su propia
     base —está escrito en su comentario— y ésa es la regla que manda. */
  const indicatorCoverageMonths = currentCoverage?.coverageMonths ?? null;
  const indicatorCoverageDays = indicatorCoverageMonths == null ? null : Math.floor(indicatorCoverageMonths * 30);
  const hourBuckets = expensesByHour(doc_, monthKey, analysisCurrency);
  const groupBudgets = budgetPulseByGroup(doc_, monthKey, baseCurrency);
  const budgetTotalMinor = doc.preferences.monthlyExpenseBudgetMinor ?? 0;
  const budgetUsedMinor = selectedMonthTotals.expenseAccrualMinor[baseCurrency] ?? 0;
  const budgetRemainingMinor = budgetTotalMinor - budgetUsedMinor;
  const budgetPercent = budgetTotalMinor > 0 ? Math.round((budgetUsedMinor / budgetTotalMinor) * 100) : 0;
  const budgetsOver = groupBudgets.filter((budget) => budget.over).length;
  const groupName = new Map(doc.categoryGroups.map((g) => [g.id, g.name]));
  const fixed = fixedCommitments(doc_, monthKey, analysisCurrency);
  const fixedMonthlyTotal = fixed.reduce((s, f) => s + f.monthlyMinor, 0);
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const catColor = new Map(categories.map((c) => [c.id, c.color]));
  const byMedium = spendingByMedium(doc_, monthKey, analysisCurrency);
  const expenseStructure = monthlyExpenseStructure(doc_, monthKey, 6, analysisCurrency);
  const incomeStructure = monthlyIncomeStructure(doc_, monthKey, 12, analysisCurrency);
  const spendingDeviation = monthlySpendingDeviation(doc_, monthKey, 12, analysisCurrency, analysisToday);
  const expenseActivity = monthlyExpenseActivity(doc_, monthKey, 12, analysisCurrency, analysisToday);
  const concentration = categoryConcentration(doc_, monthKey, 6, analysisCurrency);
  const commitmentBurden = monthlyCommitmentBurden(doc_, monthKey, 12, analysisCurrency, analysisToday);
  const marginHistory = monthlyMarginTrend(doc_, monthKey, 12, analysisCurrency, analysisToday);
  const incomeSources = incomeSourceConcentration(doc_, monthKey, 12, analysisCurrency);
  const incomeTiming = incomeTimingProfile(doc_, monthKey, 6, analysisCurrency, analysisToday);
  const sourceName = new Map(doc.incomeSources.map((source) => [source.id, source.name]));
  const pressureMatrix = spendingPressureMatrix(doc_, monthKey, 6, analysisCurrency, analysisToday);
  const weeklyCashFlow = weeklyCashFlowProfile(doc_, monthKey, 6, analysisCurrency, analysisToday);
  const highSpendDays = spendingDayConcentration(doc_, monthKey, 6, analysisCurrency, 7, analysisToday);
  const cardFlowHistory = monthlyCardFlow(doc_, monthKey, 12, analysisCurrency, analysisToday);
  const lastDebt = cardFlowHistory.at(-1);
  const debtSplitDetail = (lastDebt?.loanDebtMinor ?? 0) > 0
    ? `${formatMoney(lastDebt!.debtMinor, analysisCurrency)} en tarjetas · ${formatMoney(lastDebt!.loanDebtMinor, analysisCurrency)} en préstamos`
    : "tarjetas y préstamos al cierre visible";
  const goalFundingHistory = monthlyGoalFunding(doc_, monthKey, 12, analysisCurrency, analysisToday);
  /* Las metas VENCIDAS salen de la comparación de ritmo. «Necesario al mes»
     sale de repartir lo que falta entre los meses que quedan, y para una
     fecha pasada ese divisor está recortado a uno: el gráfico pedía S/
     2,500.00 al mes para una meta cuyo plazo terminó en julio. El selector
     ya marca `overdue`; sólo faltaba hacerle caso. Se cuentan aparte para
     que ninguna desaparezca en silencio. */
  const goalPacesTodos = goalFundingPace(doc_, analysisToday, analysisCurrency, 3);
  const goalPaces = goalPacesTodos.filter((point) => !point.overdue);
  const goalPacesVencidas = goalPacesTodos.length - goalPaces.length;
  const cashLowHistory = monthlyCashLowPoints(doc_, monthKey, 12, analysisCurrency, analysisToday);
  const goalName = new Map(doc.savingsGoals.map((goal) => [goal.id, goal.name]));
  const positiveByMedium = byMedium.filter((medium) => medium.amountMinor > 0);
  const byMediumTotal = positiveByMedium.reduce((sum, medium) => sum + medium.amountMinor, 0);
  const mediumRefundOffsets = Math.abs(byMedium.filter((medium) => medium.amountMinor < 0).reduce((sum, medium) => sum + medium.amountMinor, 0));
  const mediumSegments = positiveByMedium.map((medium, index) => ({ label: mediumKeyLabel(medium.key, medium.label), value: medium.amountMinor / 100, color: MEDIUM_CHART_COLORS[index % MEDIUM_CHART_COLORS.length] }));
  const leadMedium = positiveByMedium[0];
  const leadMediumShare = leadMedium && byMediumTotal > 0 ? sharePercentLabel((leadMedium.amountMinor / byMediumTotal) * 100) : NO_FIGURE;
  const peakHourAmount = Math.max(...hourBuckets, 0);
  const peakHour = peakHourAmount > 0 ? hourBuckets.indexOf(peakHourAmount) : -1;
  const hourBands = Array.from({ length: 8 }, (_, index) => hourBuckets.slice(index * 3, index * 3 + 3).reduce((sum, amount) => sum + amount, 0));
  const hourBandLabels = Array.from({ length: 8 }, (_, index) => `${String(index * 3).padStart(2, "0")}h`);
  const expenseMovements = transactions_.filter((transaction) => transaction.type === "expense").length;
  const nwFirst = nwTrend[0]?.minor ?? 0;
  const nwLast = nwTrend[nwTrend.length - 1]?.minor ?? 0;
  const nwUp = nwLast >= nwFirst;
  // `netWorthTrend` always returns six months, so a brand-new profile has six zeros
  // and `nwLast >= nwFirst` reads "en alza" over a flat nothing. Measured on an empty
  // profile: «PATRIMONIO NETO · en alza · S/ 0.00». Same defect I fixed in the pace
  // and the month comparison, in a third place I had not looked: a claim stated with
  // confidence on no evidence. A trend needs two points that actually differ.
  const nwHasTrend = nwTrend.some((point) => point.minor !== nwFirst);
  const paceOver = pace.pacePercent > 110;
  // The report lists the currency being read; mixing currencies in one table would
  // stack amounts that cannot be added.
  const reportTransactions = transactions_.filter((transaction) => transaction.currency === analysisCurrency);
  const reportIncome = transactions_.filter((transaction) => transaction.type === "income" && transaction.currency === analysisCurrency).reduce((sum, transaction) => sum + transaction.amount, 0);
  const reportExpense = transactions_.filter((transaction) => transaction.type === "expense" && transaction.currency === analysisCurrency).reduce((sum, transaction) => sum + expenseEffect(transaction), 0);
  const reportBalance = reportIncome - reportExpense;
  /* Cómo se NOMBRA el tipo de un movimiento, en un solo sitio.
     El CSV escribía `expense` e `income` —las claves internas del modelo— en
     un archivo que se abre en Excel, mientras la vista previa de la MISMA
     pantalla decía «Gasto» e «Ingreso». Y dentro de la misma celda una rama
     estaba traducida y la otra no: `refund ? "reembolso" : transaction.type`.
     El archivo exportado es lo único que sale de la app; que hable en las
     claves del código es una fuga del modelo, no un formato. */
  const exportCsv = () => downloadMovementsCsv(transactions, categories, monthKey);
  const active = tab || "indicadores";
  return (
    <div
      className="domain-view"
      id="analysis-panel"
      role="tabpanel"
      aria-label={`${ANALYSIS_TABS.find((item) => item.id === active)?.label ?? "Indicadores"} de Análisis`}
    >
      {isCombined && (
        <p className="analysis-combined-note" role="note">
          Cifras convertidas a {baseCurrency} con tu tipo de cambio del {dateLong(doc.preferences.manualFxRate?.asOf ?? "")}. Es una estimación: aplica una tasa de hoy a meses anteriores.
        </p>
      )}
      {active === "indicadores" && (
        <AnalysisIndicatorsInstrument
          kpis={<>
            <KpiTile
              label={isSharedProfile ? "Lo que la casa tiene" : "Patrimonio neto"}
              value={factOr(hasHoldings, netWorthForCurrency?.label ?? analysisFormat.format(0))}
              detail={!hasHoldings ? (isSharedProfile ? "La casa aún no registra ninguna cuenta" : "Aún no registras ninguna cuenta, tarjeta ni préstamo") : isSharedProfile ? "Pertenece a sus integrantes" : undefined}
              trend={!isSharedProfile && nwTrend.length >= 2 && nwHasTrend ? { direction: nwUp ? "up" : "down", text: nwUp ? "en alza" : "a la baja", status: nwUp ? "success" : "danger" } : undefined}
              spark={isSharedProfile ? undefined : nwTrend.map((t) => t.minor)}
              sparkSummary="Patrimonio neto de los últimos 6 meses"
            />
            <KpiTile
              label="Ritmo de gasto"
              value={pace.comparable ? `${pace.pacePercent}%` : "—"}
              trend={pace.comparable ? { direction: paceOver ? "up" : "down", text: paceOver ? (isSharedProfile ? "sobre el ritmo de la casa" : "sobre tu ritmo") : (isSharedProfile ? "bajo el ritmo de la casa" : "bajo tu ritmo"), status: paceOver ? "danger" : "success" } : undefined}
              detail={pace.comparable
                ? `Proyección de cierre ${formatMoney(pace.projectedMinor, analysisCurrency)} · promedio ${formatMoney(pace.averageMinor, analysisCurrency)}`
                : `${isSharedProfile ? "La casa necesita" : "Hace falta"} un mes cerrado para tener con qué comparar el ritmo`}
            />
            <KpiTile
              label="Gasto vs. mes pasado"
              value={!cmp.hasPreviousMonth || cmp.deltaPercent === 0 ? "—" : `${cmp.deltaPercent > 0 ? "+" : ""}${cmp.deltaPercent}%`}
              trend={cmp.hasPreviousMonth && cmp.lastMonthMinor > 0 ? { direction: cmp.deltaPercent > 0 ? "up" : "down", text: cmp.deltaPercent > 0 ? "más que el mes pasado" : "menos que el mes pasado", status: cmp.deltaPercent <= 0 ? "success" : "danger" } : undefined}
              detail={cmp.hasPreviousMonth
                ? `Mes pasado ${formatMoney(cmp.lastMonthMinor, analysisCurrency)} · promedio ${formatMoney(cmp.averageMinor, analysisCurrency)}`
                : "Este es el primer mes registrado, así que todavía no hay un mes pasado con qué compararlo"}
            />
            {accrual_.map((a) => (
              <KpiTile key={`ac-${a.currency}`} label={`Devengado vs. caja ${a.currency}`} value={a.accrualLabel} detail={`Caja: ${a.cashLabel} · ingreso: ${a.incomeLabel}`} />
            ))}
          </>}
          disclaimer={disclaimerFor(isSharedProfile)}
          shared={isSharedProfile}
          items={guidanceItems}
          snapshot={{
            incomeLabel: factOr(indicatorIncomeMinor > 0, formatMoney(indicatorIncomeMinor, analysisCurrency)),
            expenseLabel: factOr(indicatorExpenseMinor !== 0, formatMoney(indicatorExpenseMinor, analysisCurrency)),
            availableLabel: factOr(hasMonthFlow, formatMoney(indicatorAvailableMinor, analysisCurrency)),
            liquidBalanceLabel: factOr(hasHoldings, formatMoney(indicatorBalanceMinor, analysisCurrency)),
            averageExpenseLabel: factOr(indicatorAverageMinor > 0, formatMoney(indicatorAverageMinor, analysisCurrency)),
            expensePercent: indicatorExpensePercent,
            savingsPercent: indicatorSavingsPercent,
            coverageMonths: indicatorCoverageMonths,
            coverageDays: indicatorCoverageDays
          }}
          analytics={(
            <Suspense fallback={<ChartLoading label="Cargando panorama financiero…" />}>
              <AnalysisFinancialHealthInstrument
              shared={isSharedProfile}
                netWorthChart={<NetWorthHistoryChart
                unit={unitSymbol}
                  holdings={netWorthHistory.map((point) => point.observed ? point.holdingsMinor / 100 : null)}
                  debt={netWorthHistory.map((point) => point.observed ? point.debtMinor / 100 : null)}
                  netWorth={netWorthHistory.map((point) => point.observed ? point.netWorthMinor / 100 : null)}
                  labels={netWorthHistory.map((point) => monthLabelShort(point.month))}
                  shared={isSharedProfile}
                />}
                holdingsLabel={factOr(hasAccounts, formatMoney(currentNetWorth.holdingsMinor, analysisCurrency))}
                debtLabel={factOr(hasDebtInstruments, formatMoney(currentNetWorth.debtMinor, analysisCurrency))}
                netWorthLabel={factOr(hasHoldings, formatMoney(currentNetWorth.netWorthMinor, analysisCurrency))}
                coverageChart={<CoverageHistoryChart
                  values={coverageHistory.map((point) => point.coverageMonths)}
                  labels={coverageHistory.map((point) => monthLabelShort(point.month))}
                />}
                coverageLabel={currentCoverage?.coverageMonths == null ? "Sin base" : `${currentCoverage.coverageMonths.toLocaleString("es-PE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} meses`}
                coverageBasis={currentCoverage?.baselineMonths ? `${formatMoney(currentCoverage.averageExpenseMinor, analysisCurrency)}/mes · ${currentCoverage.baselineMonths} meses observados` : "Aún sin meses completos con gasto"}
                debtChart={<DebtUtilizationChart
                  values={cards.map((card) => card.utilizationPercent)}
                  labels={cards.map((card) => card.name)}
                  debtLabels={cards.map((card) => card.lineDebtMinor == null ? "Falta tipo de cambio" : formatMoney(card.lineDebtMinor, card.lineCurrency))}
                  limitLabels={cards.map((card) => card.limitLabel)}
                />}
                debtRows={cards.map((card) => ({
                  id: card.id,
                  label: card.name,
                  utilizationLabel: card.utilizationPercent == null ? "Sin conversión" : `${card.utilizationPercent}%`,
                  debtLabel: card.lineDebtMinor == null ? "Falta tipo de cambio" : formatMoney(card.lineDebtMinor, card.lineCurrency),
                  limitLabel: card.limitLabel,
                  dueLabel: card.currentMinor > 0
                    ? `${card.dueDate ? `Vence ${dayMonthLabel(card.dueDate)} · ` : ""}pago actual ${card.currentLabel}`
                    : `${card.dueDate ? `Próxima fecha ${dayMonthLabel(card.dueDate)} · ` : ""}sin pago cerrado`,
                  unavailable: card.utilizationPercent == null
                }))}
                forecastChart={<KnownCashForecastChart
                unit={unitSymbol}
                  values={cashForecast.points.map((point) => point.balanceMinor / 100)}
                  labels={cashForecast.points.map((point, index) => index === 0 ? "Hoy" : dayMonthLabel(point.date))}
                />}
                forecastRows={cashForecast.events.map((event) => ({
                  id: event.id,
                  dateLabel: dayMonthLabel(event.date),
                  label: event.label,
                  kindLabel: knownCashEventKindLabel(event.kind),
                  amountLabel: formatMoney(event.amountMinor, analysisCurrency),
                  income: event.kind === "income"
                }))}
                forecastOpeningLabel={factOr(hasHoldings, formatMoney(cashForecast.openingBalanceMinor, analysisCurrency))}
                forecastClosingLabel={factOr(hasHoldings, formatMoney(cashForecastClosing, analysisCurrency))}
              />
            </Suspense>
          )}
        />
      )}

      {active === "tendencias" && (
        <Suspense fallback={<ChartLoading label="Cargando gráficos…" />}>
        <AnalysisTrendsInstrument
          mainEyebrow={`${horizonLabel} · POR ${grainLabel.toUpperCase()}`}
          mainTitle={trendHorizon === "month" ? "Saldo líquido y gasto acumulado" : "Ingresos y gastos"}
          rangeControl={<TrendRangeControl value={trendHorizon} onChange={setTrendHorizon} />}
          primaryChart={<Suspense fallback={<ChartLoading label="Cargando recorrido…" />}>
            {trendHorizon === "month" ? <>
              <BalanceTrajectoryChart
                unit={unitSymbol}
                balance={cashBalanceSeries}
                expense={cashExpenseSeries}
                labels={cashDateLabels}
                description={`Saldo líquido desde ${analysisFormat.format(cashOpening)} hasta ${analysisFormat.format(cashClosing)} y gasto acumulado de ${analysisFormat.format(cashExpense)}.`}
              />
              <p className="chart-note">El saldo refleja cuentas líquidas. El gasto incluye compras con tarjeta desde el día de compra; por eso ambas líneas pueden moverse en fechas distintas.</p>
            </> : <LineDuo
                unit={unitSymbol}
              a={rangeTrend.map((point) => point.income)}
              b={rangeTrend.map((point) => point.expense)}
              labels={rangeTrend.map((point) => point.month)}
              aLabel="Ingresos"
              bLabel="Gastos"
            />}
          </Suspense>}
          insightAriaLabel={trendHorizon === "month" ? "Recorrido financiero del mes" : `Resumen del ${horizonLabel.toLowerCase()}`}
          insightItems={trendHorizon === "month" ? [
            { id: "opening-cash", icon: IconWallet, label: "Saldo inicial", value: factOr(hasHoldings, <AnimatedNumber value={cashOpening} format={(value) => analysisFormat.format(value)} />), detail: hasHoldings ? "cuentas líquidas al iniciar el periodo" : "aún no registras ninguna cuenta", negative: cashOpening < 0 },
            { id: "closing-cash", icon: IconBalance, label: "Saldo al cierre", value: factOr(hasHoldings, <AnimatedNumber value={cashClosing} format={(value) => analysisFormat.format(value)} />), detail: hasHoldings ? `${cashDelta >= 0 ? "+" : ""}${analysisFormat.format(cashDelta)} durante el periodo` : "sin cuentas no hay saldo que seguir", negative: cashClosing < 0 },
            { id: "spent", icon: IconOutflow, label: "Gasto acumulado", value: factOr(cashExpense !== 0, <AnimatedNumber value={cashExpense} format={(value) => analysisFormat.format(value)} />), detail: cashExpense === 0 ? "sin gastos registrados en el periodo" : rangeIncome > 0 ? `${sharePercentLabel((cashExpense / rangeIncome) * 100)} de los ingresos` : "incluye débito y crédito" }
          ] : [
            { id: "income", icon: IconInflow, label: "Ingresos", value: factOr(rangeIncome > 0, <AnimatedNumber value={rangeIncome} format={(value) => analysisFormat.format(value)} />), detail: rangeIncome === 0 ? "sin ingresos en el periodo" : rangeExpense > 0 ? `${sharePercentLabel((rangeIncome / rangeExpense) * 100)} de los gastos` : "sin gastos en el periodo" },
            { id: "margin", icon: IconBalance, label: "Margen", value: factOr(rangeIncome > 0 || rangeExpense > 0, <AnimatedNumber value={rangeMargin} format={(value) => analysisFormat.format(value)} />), detail: rangeIncome > 0 ? `${rangeSavingsRate} de los ingresos` : rangeExpense > 0 ? "aún sin ingresos" : "sin movimientos en el periodo", negative: rangeMargin < 0 },
            { id: "peak-expense", icon: IconOutflow, label: "Pico de gasto", value: factOr(Boolean(peakExpense?.expense), <AnimatedNumber value={peakExpense?.expense ?? 0} format={(value) => analysisFormat.format(value)} />), detail: peakExpense?.expense ? `${grainLabel} ${peakExpense.detail ?? peakExpense.month}` : "sin gastos en el periodo" }
          ]}
          cumulativeEyebrow={`${trendHorizon === "month" ? "RECORRIDO" : "MARGEN"} · ${horizonLabel}`}
          cumulativeTitle={trendHorizon === "month" ? "Variación neta del mes" : "Cómo se acumula"}
          cumulativeChart={<AreaChart
                unit={unitSymbol} values={cumulativeMargin} labels={rangeTrend.map((point) => point.month)} label={trendHorizon === "month" ? "Saldo acumulado por día" : "Margen acumulado"} color={rangeMargin < 0 ? "var(--color-data-outflow)" : "var(--color-data-inicio)"} curve={trendHorizon === "month" ? "step" : "smooth"} description={trendHorizon === "month" ? `Saldo acumulado del mes. Empieza en ${analysisFormat.format(cumulativeMargin[0] ?? 0)} y termina en ${analysisFormat.format(rangeMargin)}.` : undefined} />}
          compositionEyebrow={`COMPOSICIÓN · ${horizonLabel}`}
          compositionTitle="En qué se fue"
          compositionChart={<DonutKit label={`En qué se fue · ${horizonLabel.toLowerCase()}`} segments={composicionSegments(rangeTransactions, categories)} />}
          detailPanelLabel={trendHorizon === "month" ? "Detalle del recorrido mensual" : `Detalle por ${grainLabel}`}
          detailEyebrow={`DATOS EXACTOS · ${horizonLabel}`}
          detailTitle={trendHorizon === "month" ? "Saldo líquido día a día" : `Detalle por ${grainLabel}`}
          detailCount={`${rangeTrend.length} ${trendWindow.grain === "day" ? "días" : "meses"}`}
          detailTableLabel={trendHorizon === "month" ? "Ingresos, gastos y saldo líquido por día" : `Ingresos, gastos y margen por ${grainLabel}`}
          periodLabel={trendWindow.grain === "day" ? "Día" : "Mes"}
          resultLabel={trendHorizon === "month" ? "Saldo" : "Margen"}
          detailRows={rangeTrend.map((point, index) => {
            const result = trendHorizon === "month" ? (cashHistory.points[index]?.liquidBalanceMinor ?? 0) / 100 : point.income - point.expense;
            // Nothing came in is not "zero came in": the cell dashes. The result keeps
            // its number, because a balance carried through a quiet day is still a fact.
            return { id: point.detail ?? point.month, period: point.detail ?? point.month, income: factOr(point.income !== 0, analysisFormat.format(point.income)), outflow: factOr(point.expense !== 0, analysisFormat.format(point.expense)), result: factOr(point.income !== 0 || point.expense !== 0 || result !== 0, analysisFormat.format(result)), negative: result < 0, empty: point.income === 0 && point.expense === 0 && result === 0 };
          })}
        />
        <AnalysisCashLowInstrument
              currency={analysisCurrency}
          minimumChart={<AreaChart
                unit={unitSymbol}
            /* Un mes sin cuenta todavía no aporta un punto: ver `observed`. */
            values={cashLowHistory.map((point) => point.observed ? point.minimumMinor / 100 : null)}
            labels={cashLowHistory.map((point) => monthLabelShort(point.month))}
            label="Saldo mínimo"
            color="var(--color-data-inicio)"
            curve="step"
            description="Menor saldo líquido diario registrado dentro de cada mes financiero."
          />}
          openingLowChart={<BarDuo
                unit={unitSymbol}
            a={cashLowHistory.map((point) => point.observed ? point.openingMinor / 100 : null)}
            b={cashLowHistory.map((point) => point.observed ? point.minimumMinor / 100 : null)}
            labels={cashLowHistory.map((point) => monthLabelShort(point.month))}
            aLabel="Saldo inicial"
            bLabel="Saldo mínimo"
            aColor="var(--color-data-income)"
            bColor="var(--color-data-inicio)"
            aClass="lg-weekly-income"
            bClass="lg-plan"
          />}
          drawdownChart={<BarChart
                unit={unitSymbol}
            values={cashLowHistory.map((point) => point.observed ? point.maxDrawdownMinor / 100 : null)}
            labels={cashLowHistory.map((point) => monthLabelShort(point.month))}
            label="Caída máxima intrames"
            color="var(--color-data-outflow)"
          />}
          pressureDaysChart={<BarDuo
            a={cashLowHistory.map((point) => point.observed ? point.daysBelowOpening : null)}
            b={cashLowHistory.map((point) => point.observed ? point.negativeDays : null)}
            labels={cashLowHistory.map((point) => monthLabelShort(point.month))}
            aLabel="Bajo saldo inicial"
            bLabel="En negativo"
            unit=""
            aColor="var(--color-data-other)"
            bColor="var(--color-data-outflow)"
            aClass="lg-fixed"
            bClass="lg-weekly-expense"
          />}
        />
        </Suspense>
      )}

      {active === "ingresos-margen" && (
        <AnalysisKpiWorkspace
          ariaLabel="Ingresos, margen y procedencia registrada"
          className="analysis-income-workspace"
          kpis={<>
            <KpiTile label="Ingresos del mes" value={factOr(indicatorIncomeMinor > 0, formatMoney(indicatorIncomeMinor, analysisCurrency))} detail={indicatorIncomeMinor > 0 ? monthLabelLong(monthKey) : `Sin ingresos registrados en ${monthLabelLong(monthKey)}`} />
            <KpiTile label="Margen del mes" value={factOr(hasMonthFlow, formatMoney(indicatorAvailableMinor, analysisCurrency))} trend={hasMonthFlow ? { direction: indicatorAvailableMinor < 0 ? "down" : "up", text: indicatorAvailableMinor < 0 ? "margen negativo" : "margen positivo", status: indicatorAvailableMinor >= 0 ? "success" : "danger" } : undefined} detail={hasMonthFlow ? undefined : "Aún no hay ingresos ni gastos este mes"} />
            <KpiTile label="Parte disponible" value={indicatorIncomeMinor > 0 ? `${Math.round((indicatorAvailableMinor / indicatorIncomeMinor) * 100)}%` : "—"} detail="ingreso menos gasto registrado" />
          </>}
        >
          <Suspense fallback={<ChartLoading label="Cargando historial de ingresos…" />}>
            <AnalysisIncomeMarginInstrument
              marginChart={<MarginHistoryChart
                unit={unitSymbol}
                values={marginHistory.map((point) => point.marginMinor == null ? null : point.marginMinor / 100)}
                labels={marginHistory.map((point) => monthLabelShort(point.month))}
                incomeLabels={marginHistory.map((point) => point.incomeMinor == null ? "—" : formatMoney(point.incomeMinor, analysisCurrency))}
                expenseLabels={marginHistory.map((point) => point.expenseMinor == null ? "—" : formatMoney(point.expenseMinor, analysisCurrency))}
              />}
              rateChart={<MarginRateChart values={marginHistory.map((point) => point.marginPercent)} labels={marginHistory.map((point) => monthLabelShort(point.month))} />}
              sourceChart={<CategoryConcentrationChart
                shares={incomeSources.map((point) => point.sharePercent)}
                cumulative={incomeSources.map((point) => point.cumulativePercent)}
                labels={incomeSources.map((point) => point.sourceId === "__other__" ? "Otros" : sourceName.get(point.sourceId) ?? "Fuente")}
                amountLabels={incomeSources.map((point) => formatMoney(point.amountMinor, analysisCurrency))}
                caption="Concentración por fuente de ingreso"
                itemLabel="Fuente"
                description="Participación y participación acumulada del ingreso por fuente registrada."
                shareLabel="Parte del ingreso"
              />}
              timingChart={<IncomeTimingChart
                values={incomeTiming.map((point) => point.cumulativePercent)}
                labels={incomeTiming.map((point) => `Día ${point.cycleDay}`)}
                amountLabels={incomeTiming.map((point) => formatMoney(point.incomeMinor, analysisCurrency))}
              />}
            />
            <AnalysisIncomeStructurePanel chart={<StackedBarDuo
                unit={unitSymbol}
              a={incomeStructure.map((point) => point.habitualMinor / 100)}
              b={incomeStructure.map((point) => point.extraordinaryMinor / 100)}
              labels={incomeStructure.map((point) => monthLabelLong(point.month).slice(0, 3))}
              aLabel="Habitual registrado"
              bLabel="Extraordinario marcado"
              aColor="var(--color-data-income)"
              bColor="var(--color-data-leisure)"
              aClass="lg-habitual"
              bClass="lg-extraordinary"
            />} />
          </Suspense>
        </AnalysisKpiWorkspace>
      )}

      {active === "plan" && (
        <AnalysisKpiWorkspace
          ariaLabel="Presupuesto mensual y comparación real"
          className="analysis-plan-workspace"
          kpis={<>
            <KpiTile label="Presupuesto mensual" value={factOr(groupBudgets.length > 0, formatMoney(budgetTotalMinor, baseCurrency))} detail={groupBudgets.length > 0 ? `${groupBudgets.length} categoría${groupBudgets.length === 1 ? "" : "s"} con presupuesto` : "Aún no asignas presupuesto a ninguna categoría"} />
            <KpiTile label="Consumido" value={factOr(groupBudgets.length > 0, `${budgetPercent}%`)} trend={budgetTotalMinor > 0 ? { direction: budgetPercent > 100 ? "up" : "flat", text: budgetsOver ? `${budgetsOver} sobre el presupuesto` : "dentro del presupuesto", status: budgetsOver === 0 ? "success" : "danger" } : undefined} detail={groupBudgets.length > 0 ? formatMoney(budgetUsedMinor, baseCurrency) : "Sin presupuesto no hay nada que consumir"} />
            <KpiTile label="Disponible" value={factOr(groupBudgets.length > 0, formatMoney(budgetRemainingMinor, baseCurrency))} trend={budgetTotalMinor > 0 ? { direction: budgetRemainingMinor < 0 ? "down" : "flat", text: budgetRemainingMinor < 0 ? "exceso acumulado" : "por asignar", status: budgetRemainingMinor >= 0 ? "success" : "danger" } : undefined} />
          </>}
        >
          <div className="domain-cols with-rail">
            <AnalysisBudgetInstrument
              rows={groupBudgets.map((budget) => ({
                id: budget.id,
                label: groupName.get(budget.id) ?? "Grupo",
                usedLabel: factOr(budget.usedMinor !== 0, formatMoney(budget.usedMinor, baseCurrency)),
                budgetLabel: formatMoney(budget.budgetMinor, baseCurrency),
                percent: budget.percent,
                over: budget.over,
                status: budget.over ? `${formatMoney(budget.usedMinor - budget.budgetMinor, baseCurrency)} sobre el presupuesto` : `${budget.percent}% utilizado · ${formatMoney(budget.budgetMinor - budget.usedMinor, baseCurrency)} disponible`
              }))}
              chart={groupBudgets.length ? (
                <Suspense fallback={<ChartLoading label="Cargando comparación…" />}>
                  <BarDuo
                unit={unitSymbol} a={groupBudgets.map((budget) => budget.usedMinor / 100)} b={groupBudgets.map((budget) => budget.budgetMinor / 100)} labels={groupBudgets.map((budget) => groupName.get(budget.id) ?? "Grupo")} />
                </Suspense>
              ) : undefined}
            />
            <div className="domain-rail">
              <AnalysisFixedCommitments
                rows={fixed.map((commitment) => {
                  const label = catName.get(commitment.categoryId) ?? "Categoría";
                  const share = fixedMonthlyTotal > 0 ? Math.max(0, Math.round((commitment.monthlyMinor / fixedMonthlyTotal) * 100)) : 0;
                  return {
                    id: commitment.categoryId,
                    label,
                    monthlyLabel: formatMoney(commitment.monthlyMinor, baseCurrency),
                    annualLabel: formatMoney(commitment.monthlyMinor * 12, baseCurrency),
                    share,
                    color: catColor.get(commitment.categoryId) ?? "var(--color-data-other)"
                  };
                })}
                monthlyTotal={formatMoney(fixedMonthlyTotal, baseCurrency)}
                annualTotal={formatMoney(fixedMonthlyTotal * 12, baseCurrency)}
              />
            </div>
          </div>
          <Suspense fallback={<ChartLoading label="Cargando peso de compromisos…" />}>
            <AnalysisCommitmentBurdenPanel chart={<CommitmentBurdenChart
              values={commitmentBurden.map((point) => point.burdenPercent)}
              labels={commitmentBurden.map((point) => monthLabelLong(point.month).slice(0, 3))}
              fixedLabels={commitmentBurden.map((point) => point.fixedMinor == null ? "—" : formatMoney(point.fixedMinor, baseCurrency))}
              incomeLabels={commitmentBurden.map((point) => point.incomeMinor == null ? "—" : formatMoney(point.incomeMinor, baseCurrency))}
            />} />
          </Suspense>
        </AnalysisKpiWorkspace>
      )}

      {active === "patrones-gasto" && (
        <AnalysisKpiWorkspace
          ariaLabel="Patrones de gasto y hallazgos principales"
          className="analysis-patterns-workspace"
          kpis={<>
            {/* «Mayor» y «principal» son RANKINGS, y un ranking necesita al
                menos dos cosas que ordenar. Con un solo gasto en el mes, esta
                pantalla declaraba «HORA DE MAYOR GASTO 18:00» y «MEDIO
                PRINCIPAL Débito · 100%» a partir de esa única compra, con la
                casilla de al lado diciendo «MOVIMIENTOS DE GASTO 1»: la
                evidencia de que no había patrón estaba en la misma fila. El
                panel «VARIACIÓN · 12 MESES» de esta misma pantalla ya sabe
                negarse cuando no hay base; estas dos no.

                El umbral es DOS y no un número elegido a ojo: por debajo no
                hay nada que comparar, y cualquier corte mayor sería una
                opinión sobre cuántas compras hacen un hábito. */}
            <KpiTile label="Hora de mayor gasto"
              value={expenseMovements >= 2 && peakHour >= 0 ? `${String(peakHour).padStart(2, "0")}:00` : "—"}
              detail={expenseMovements === 0 ? "Aún sin horas registradas"
                : expenseMovements < 2 ? "Con un solo gasto no hay horas que comparar"
                : peakHour >= 0 ? formatMoney(peakHourAmount, analysisCurrency) : "Aún sin horas registradas"} />
            <KpiTile label="Medio principal"
              value={expenseMovements >= 2 && leadMedium ? mediumKeyLabel(leadMedium.key, leadMedium.label) : "—"}
              detail={expenseMovements === 0 ? "Aún sin medios registrados"
                : expenseMovements < 2 ? "Con un solo gasto no hay medios que comparar"
                : leadMedium ? `${leadMediumShare} · ${formatMoney(leadMedium.amountMinor, analysisCurrency)}` : "Aún sin medios registrados"} />
            <KpiTile label="Movimientos de gasto" value={String(expenseMovements)} detail={`en ${monthLabelLong(monthKey)}`} />
          </>}
        >
          <AnalysisPatternsInstrument
            hourChart={(
                <Suspense fallback={<ChartLoading label="Cargando ritmo diario…" />}>
                  <BarChart
                unit={unitSymbol} values={hourBands.map((amount) => amount / 100)} labels={hourBandLabels} highlight={peakHour >= 0 ? Math.floor(peakHour / 3) : undefined} label="Gasto por franja horaria" color="var(--color-data-outflow)"
                /* La hora es un campo OPCIONAL al registrar, así que 24 franjas
                   en cero no significan que no se gastó: significan que nadie
                   anotó la hora. El renglón dice eso, que es lo accionable. */
                emptyMessage="Ningún gasto de este ciclo tiene hora anotada. La hora es opcional al registrar; con ella, aquí aparece a qué horas se gasta." />
                </Suspense>
            )}
            hourBuckets={hourBuckets}
            mediumChart={positiveByMedium.length ? (
              <Suspense fallback={<ChartLoading label="Cargando distribución…" />}>
                <DonutKit label="Gasto neto positivo por medio de pago" segments={mediumSegments} />
              </Suspense>
            ) : undefined}
            mediumNote={mediumRefundOffsets > 0 ? <>Devoluciones netas descontadas antes de componer la dona: {formatMoney(mediumRefundOffsets, analysisCurrency)}.</> : undefined}
            structureChart={(
              <Suspense fallback={<ChartLoading label="Cargando estructura mensual…" />}>
                <StackedBarDuo
                unit={unitSymbol}
                  a={expenseStructure.map((point) => point.fixedMinor / 100)}
                  b={expenseStructure.map((point) => point.flexibleMinor / 100)}
                  labels={expenseStructure.map((point) => monthLabelLong(point.month).slice(0, 3))}
                />
              </Suspense>
            )}
            spendingDeviationChart={(
              <Suspense fallback={<ChartLoading label="Cargando desviación mensual…" />}>
                <SpendingDeviationChart
                unit={unitSymbol}
                  values={spendingDeviation.map((point) => point.deviationMinor == null ? null : point.deviationMinor / 100)}
                  labels={spendingDeviation.map((point) => monthLabelLong(point.month).slice(0, 3))}
                />
              </Suspense>
            )}
            concentrationChart={(
              <Suspense fallback={<ChartLoading label="Cargando concentración…" />}>
                <CategoryConcentrationChart
                  shares={concentration.map((point) => point.sharePercent)}
                  cumulative={concentration.map((point) => point.cumulativePercent)}
                  labels={concentration.map((point) => point.categoryId === "__other__" ? "Otros" : catName.get(point.categoryId) ?? "Categoría")}
                  amountLabels={concentration.map((point) => formatMoney(point.amountMinor, analysisCurrency))}
                />
              </Suspense>
            )}
          />
        </AnalysisKpiWorkspace>
      )}

      {active === "actividad-compras" && (
        <AnalysisKpiWorkspace
          ariaLabel="Frecuencia e importe de compras registradas"
          className="analysis-purchases-workspace"
          kpis={<>
            {(() => {
              const mes = expenseActivity.at(-1);
              const compras = mes?.purchaseCount ?? 0;
              const dias = mes?.activeDays ?? 0;
              return <>
                <KpiTile label="Compras del mes" value={String(compras)} detail={`${dias} ${dias === 1 ? "día" : "días"} con gasto`} />
                {/* Una mediana PARTE un conjunto en dos, y con una sola compra
                    no hay nada a cada lado: la frase «la mitad quedó por debajo
                    y la mitad por encima» era falsa de plano. La cifra sí es
                    cierta —esa compra es la única— así que se conserva y lo que
                    cambia es la explicación, que pasa a decir sobre qué se
                    calculó. Dos es el mínimo para que una mediana parta algo,
                    igual que en «hora de mayor gasto». */}
                <KpiTile label="Compra mediana"
                  value={factOr(compras > 0, formatMoney(mes?.medianPurchaseMinor ?? 0, analysisCurrency))}
                  detail={compras === 0 ? "Aún no hay compras registradas este mes"
                    : compras === 1 ? "es tu única compra del mes: no hay mitades que partir"
                    : "la mitad quedó por debajo y la mitad por encima"} />
              </>;
            })()}
            <KpiTile label="Devoluciones" value={factOr((expenseActivity.at(-1)?.refundMinor ?? 0) > 0, formatMoney(expenseActivity.at(-1)?.refundMinor ?? 0, analysisCurrency))} detail={(expenseActivity.at(-1)?.refundMinor ?? 0) > 0 ? "dinero devuelto registrado en el mes" : "No registraste devoluciones este mes"} />
          </>}
        >
          <AnalysisExpenseActivityInstrument
              currency={analysisCurrency}
            /* Un mes anterior a la primera noticia del libro no aporta un
               punto: ver `observed`. Sin esto la serie dibujaba cinco meses
               de «0 compras» de cuando la app no existía para él. */
            frequencyChart={<Suspense fallback={<ChartLoading label="Cargando frecuencia de compras…" />}><BarDuo
              a={expenseActivity.map((point) => point.observed ? point.purchaseCount : null)}
              b={expenseActivity.map((point) => point.observed ? point.activeDays : null)}
              labels={expenseActivity.map((point) => monthLabelShort(point.month))}
              aLabel="Compras"
              bLabel="Días con gasto"
              unit=""
              aColor="var(--color-data-outflow)"
              bColor="var(--color-data-other)"
              aClass="lg-weekly-expense"
              bClass="lg-fixed"
            /></Suspense>}
            ticketChart={<Suspense fallback={<ChartLoading label="Cargando importe típico…" />}><BarDuo
                unit={unitSymbol}
              a={expenseActivity.map((point) => point.observed ? point.averagePurchaseMinor / 100 : null)}
              b={expenseActivity.map((point) => point.observed ? point.medianPurchaseMinor / 100 : null)}
              labels={expenseActivity.map((point) => monthLabelShort(point.month))}
              aLabel="Promedio"
              bLabel="Mediana"
              aColor="var(--color-data-outflow)"
              bColor="var(--color-data-inicio)"
              aClass="lg-weekly-expense"
              bClass="lg-plan"
            /></Suspense>}
            refundsChart={<Suspense fallback={<ChartLoading label="Cargando compras y devoluciones…" />}><BarDuo
                unit={unitSymbol}
              a={expenseActivity.map((point) => point.observed ? point.grossPurchaseMinor / 100 : null)}
              b={expenseActivity.map((point) => point.observed ? point.refundMinor / 100 : null)}
              labels={expenseActivity.map((point) => monthLabelShort(point.month))}
              aLabel="Compras brutas"
              bLabel="Devuelto"
              aColor="var(--color-data-outflow)"
              bColor="var(--color-data-income)"
              aClass="lg-weekly-expense"
              bClass="lg-weekly-income"
            /></Suspense>}
            upperRangeChart={<Suspense fallback={<ChartLoading label="Cargando rango alto…" />}><BarDuo
                unit={unitSymbol}
              a={expenseActivity.map((point) => point.observed ? point.percentile90Minor / 100 : null)}
              b={expenseActivity.map((point) => point.observed ? point.largestPurchaseMinor / 100 : null)}
              labels={expenseActivity.map((point) => monthLabelShort(point.month))}
              aLabel="Percentil 90"
              bLabel="Compra mayor"
              aColor="var(--color-data-inicio)"
              bColor="var(--color-data-outflow)"
              aClass="lg-plan"
              bClass="lg-weekly-expense"
            /></Suspense>}
          />
        </AnalysisKpiWorkspace>
      )}

      {active === "ritmo-fechas" && (
        <AnalysisKpiWorkspace
          ariaLabel="Ritmo temporal y fechas financieras conocidas"
          className="analysis-temporal-workspace"
          kpis={<>
            <KpiTile label="Ciclos observados" value={String(pressureMatrix[0]?.observedMonths ?? 0)} detail="ciclos completos en el mapa" />
            {(() => {
              const outflowEvents = cashForecast.events.filter((event) => event.kind !== "income");
              const outflowMinor = outflowEvents.reduce((sum, event) => sum + event.amountMinor, 0);
              return <KpiTile label="Próximas salidas" value={factOr(outflowEvents.length > 0, formatMoney(outflowMinor, analysisCurrency))} detail={outflowEvents.length > 0 ? "fechas conocidas en 30 días" : "No hay salidas con fecha conocida en 30 días"} />;
            })()}
            {/* Contaba las FILAS QUE EL GRÁFICO decidió dibujar, no algo de su
                dinero: `spendingDayConcentration` corta en siete y mete el
                resto en un cajón, así que con siete o más días de gasto esta
                casilla habría dicho «6» para siempre, y con el libro de prueba de
                la demo decía «1». Una cifra que depende de la configuración
                del gráfico de abajo no es un hecho sobre nadie.

                En su lugar, el hecho que el panel existe para dar: cuál fue
                el día más caro y qué parte del gasto se fue ahí. Y la misma
                regla que en «hora de mayor gasto»: con un solo día no hay
                días que comparar. */}
            {(() => {
              const diasConGasto = highSpendDays.filter((point) => point.date !== "__other__");
              const masCaro = diasConGasto[0];
              return <KpiTile label="Día de mayor gasto"
                value={diasConGasto.length >= 2 && masCaro ? dayMonthLabel(masCaro.date) : "—"}
                detail={diasConGasto.length === 0 ? "Aún no hay días con gasto en el periodo"
                  : diasConGasto.length < 2 ? "Con un solo día de gasto no hay días que comparar"
                  : `${formatMoney(masCaro.amountMinor, analysisCurrency)} · ${sharePercentLabel(masCaro.sharePercent)} del gasto de 6 meses`} />;
            })()}
          </>}
        >
          <AnalysisTemporalPressureInstrument
            pressureMap={(
              <Suspense fallback={<ChartLoading label="Cargando mapa temporal…" />}>
                <SpendingPressureHeatmap
                  observedMonths={pressureMatrix[0]?.observedMonths ?? 0}
                  cells={pressureMatrix.map((cell) => ({ ...cell, value: cell.amountMinor / 100, amountLabel: formatMoney(cell.amountMinor, analysisCurrency) }))}
                />
              </Suspense>
            )}
            weeklyChart={(
              <Suspense fallback={<ChartLoading label="Cargando flujo semanal…" />}>
                <BarDuo
                unit={unitSymbol}
                  a={weeklyCashFlow.map((point) => point.averageIncomeMinor / 100)}
                  b={weeklyCashFlow.map((point) => point.averageExpenseMinor / 100)}
                  labels={weeklyCashFlow.map((point) => `S${point.weekIndex + 1}`)}
                  aLabel="Ingreso promedio"
                  bLabel="Gasto promedio"
                  aColor="var(--color-data-income)"
                  bColor="var(--color-data-outflow)"
                  aClass="lg-weekly-income"
                  bClass="lg-weekly-expense"
                />
              </Suspense>
            )}
            upcomingChart={(
              <Suspense fallback={<ChartLoading label="Cargando próximos pagos…" />}>
                <UpcomingOutflowChart
                unit={unitSymbol}
                  values={cashForecast.points.map((point) => point.outflowMinor / 100)}
                  labels={cashForecast.points.map((point, index) => index === 0 ? "Hoy" : dayMonthLabel(point.date))}
                />
              </Suspense>
            )}
            spendingDaysChart={(
              <Suspense fallback={<ChartLoading label="Cargando días de mayor gasto…" />}>
                <CategoryConcentrationChart
                  shares={highSpendDays.map((point) => point.sharePercent)}
                  cumulative={highSpendDays.map((point) => point.cumulativePercent)}
                  labels={highSpendDays.map((point) => point.date === "__other__" ? "Otros días" : dayMonthLabel(point.date))}
                  amountLabels={highSpendDays.map((point) => formatMoney(point.amountMinor, analysisCurrency))}
                  caption="Concentración del gasto por fecha"
                  itemLabel="Fecha"
                  description="Participación y participación acumulada del gasto por fecha registrada."
                />
              </Suspense>
            )}
          />
        </AnalysisKpiWorkspace>
      )}

      {active === "credito-metas" && (
        <AnalysisKpiWorkspace
          ariaLabel="Evolución de deuda y financiación de metas"
          className="analysis-debt-savings-workspace"
          kpis={<>
            <KpiTile label="Deuda registrada" value={factOr(doc_.creditCards.length > 0 || doc_.loans.length > 0, formatMoney(cardFlowHistory.at(-1)?.totalDebtMinor ?? 0, analysisCurrency))} detail={doc_.creditCards.length > 0 || doc_.loans.length > 0 ? debtSplitDetail : "Sin tarjetas ni préstamos registrados"} />
            <KpiTile label="Reservado en metas" value={factOr(doc_.savingsGoals.length > 0, formatMoney(goalFundingHistory.at(-1)?.reservedMinor ?? 0, analysisCurrency))} detail={doc_.savingsGoals.length > 0 ? "saldo explícitamente reservado" : "Aún no defines ninguna meta"} />
            <KpiTile label="Metas con ritmo" value={String(goalPaces.length)} detail="con fecha y monto objetivo comparables" />
          </>}
        >
          <Suspense fallback={<ChartLoading label="Cargando historial de crédito y metas…" />}>
            <AnalysisDebtSavingsInstrument
              currency={analysisCurrency}
              debtChart={<AreaChart
                unit={unitSymbol}
                values={cardFlowHistory.map((point) => point.totalDebtMinor / 100)}
                labels={cardFlowHistory.map((point) => monthLabelShort(point.month))}
                label="Deuda total"
                color="var(--color-data-outflow)"
                curve="step"
                description="Saldo total registrado de tarjetas y préstamos al cierre visible de cada mes."
              />}
              cardFlowChart={<BarDuo
                unit={unitSymbol}
                a={cardFlowHistory.map((point) => point.chargesMinor / 100)}
                b={cardFlowHistory.map((point) => point.paymentsMinor / 100)}
                labels={cardFlowHistory.map((point) => monthLabelShort(point.month))}
                aLabel="Consumos nuevos"
                bLabel="Pagos de deuda"
                aColor="var(--color-data-outflow)"
                bColor="var(--color-data-income)"
                aClass="lg-weekly-expense"
                bClass="lg-weekly-income"
                /* Nombra la causa real de que esto salga vacío teniendo deuda:
                   una deuda declarada como saldo inicial de la tarjeta no es
                   un consumo registrado, así que no tiene barra aquí aunque
                   el gráfico de arriba la muestre subir. */
                emptyMessage="No hay consumos ni pagos registrados en estos meses. Una deuda declarada como saldo inicial de una tarjeta no es un consumo registrado y no aparece aquí."
              />}
              goalHistoryChart={<GoalFundingHistoryChart
                unit={unitSymbol}
                contributions={goalFundingHistory.map((point) => point.contributedMinor / 100)}
                releases={goalFundingHistory.map((point) => point.releasedMinor / 100)}
                reserved={goalFundingHistory.map((point) => point.reservedMinor / 100)}
                labels={goalFundingHistory.map((point) => monthLabelShort(point.month))}
              />}
              goalPaceChart={<BarDuo
                unit={unitSymbol}
                a={goalPaces.map((point) => point.recentAverageMinor / 100)}
                b={goalPaces.map((point) => point.requiredMonthlyMinor / 100)}
                labels={goalPaces.map((point) => goalName.get(point.goalId) ?? "Meta")}
                aLabel="Ritmo reciente"
                bLabel="Necesario al mes"
                aColor="var(--color-data-income)"
                bColor="var(--color-data-inicio)"
                aClass="lg-weekly-income"
                bClass="lg-plan"
                emptyMessage={goalPacesVencidas > 0
                  ? `${goalPacesVencidas === 1 ? "La única meta fechada venció" : `Las ${goalPacesVencidas} metas fechadas vencieron`} sin completarse: no hay meses por delante entre los que repartir lo que falta.`
                  : "Agrega una fecha y un monto objetivo para comparar el ritmo de una meta."}
              />}
            />
          </Suspense>
        </AnalysisKpiWorkspace>
      )}

      {active === "reportes" && (
        <AnalysisKpiWorkspace
          ariaLabel="Reporte mensual y resumen del periodo"
          className="analysis-report-workspace"
          kpis={<>
            <KpiTile label="Periodo" value={monthLabelLong(monthKey)} detail={`${reportTransactions.length} movimiento${reportTransactions.length === 1 ? "" : "s"} en el reporte`} />
            <KpiTile label="Ingresos" value={factOr(reportIncome > 0, analysisFormat.format(reportIncome))} detail={reportIncome > 0 ? "Ingresos del mes seleccionado" : "Sin ingresos en el mes seleccionado"} />
            <KpiTile label="Gastos" value={factOr(reportExpense !== 0, analysisFormat.format(reportExpense))} detail={reportExpense !== 0 ? "Gastos netos del mes seleccionado" : "Sin gastos en el mes seleccionado"} />
            <KpiTile label="Balance" value={factOr(reportTransactions.length > 0, analysisFormat.format(reportBalance))} trend={reportTransactions.length > 0 ? { direction: reportBalance < 0 ? "down" : "up", text: reportBalance < 0 ? "saldo negativo" : "saldo positivo", status: reportBalance >= 0 ? "success" : "danger" } : undefined} detail={reportTransactions.length > 0 ? undefined : "No hay movimientos que balancear"} />
          </>}
        >
          <AnalysisReportInstrument
            ariaLabel={`Vista previa del reporte de ${monthLabelLong(monthKey)}`}
            scope={<>Incluye los ingresos y gastos visibles de {monthLabelLong(monthKey)}. Los KPIs permanecen en PEN; las filas y el CSV conservan su moneda original. Las columnas exportadas son fecha, descripción, tipo, categoría, comportamiento, moneda e importe neto.</>}
            rows={reportTransactions.map((transaction) => ({
              id: transaction.id,
              date: transaction.date,
              description: transaction.description,
              type: nombreDelTipo(transaction),
              category: categories.find((category) => category.id === transaction.categoryId)?.name ?? "Otros",
              amount: formatMoney(Math.round((transaction.type === "expense" ? expenseEffect(transaction) : transaction.amount) * 100), transaction.currency)
            }))}
            onExport={exportCsv}
          />
        </AnalysisKpiWorkspace>
      )}
    </div>
  );
}

// Manual, dated exchange rate (ADR-0003). The app NEVER fetches a rate: the user
// states what they are using, and every figure derived from it is labelled estimated
// with its date, so a stale rate can never pass for a fact.
function ExchangeRateRow({ rate, onChange }: { rate?: ManualFxRate; onChange: (rate: ManualFxRate | undefined) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(rate?.rates.USD != null ? String(rate.rates.USD) : "");
  const [asOf, setAsOf] = useState(rate?.asOf ?? todayISO());
  const [error, setError] = useState<string | undefined>(undefined);

  const save = () => {
    const parsed = Number(value.replace(",", "."));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError("Ingresa un tipo de cambio mayor que cero, por ejemplo 3.75.");
      return;
    }
    onChange({ base: "PEN", rates: { USD: parsed }, asOf });
    setError(undefined);
    setEditing(false);
  };

  /* La tasa se escribía interpolando el número crudo y la fecha en ISO:
     «1 USD = S/ 3.5 · declarado el 2026-09-20». Dos fugas en una línea. El
     precio lleva al menos dos decimales, como todo importe de la app, y
     hasta cuatro, que es como se cotiza una tasa; la fecha se dice en el
     mismo idioma que el resto. */
  const tasa = new Intl.NumberFormat("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  const detail = rate?.rates.USD != null
    ? `1 USD = S/ ${tasa.format(rate.rates.USD)} · declarado el ${dateLong(rate.asOf)}`
    : "Sin definir: los totales en dólares no se convierten";

  return (
    <>
      <SettingRow icon={IconBalance} title="Tipo de cambio manual" detail={detail}>
        <button className="button-secondary" type="button" onClick={() => setEditing(true)} aria-haspopup="dialog">
          {rate ? "Cambiar" : "Definir"}
        </button>
      </SettingRow>
      <DetailSheet open={editing} title="Tipo de cambio" onClose={() => setEditing(false)}>
        <form
          className="inline-category-form panel-form fx-form"
          onSubmit={(event) => { event.preventDefault(); save(); }}
        >
          <label className={`field ${error ? "is-error" : ""}`}>
            <span>1 USD equivale a</span>
            <span className="input-affix">
              <b>S/</b>
              <input
                inputMode="decimal"
                value={value}
                onChange={(event) => { setValue(event.target.value); setError(undefined); }}
                placeholder="3.75"
                aria-label="Soles por cada dólar"
                aria-invalid={Boolean(error)}
              />
            </span>
            <FieldError id="fx-rate-error">{error}</FieldError>
          </label>
          <div className="field">
            <span>Vigente desde</span>
            <DateField value={asOf} onChange={setAsOf} ariaLabel="Fecha del tipo de cambio" />
          </div>
          <button className="button-primary" type="submit">Guardar tipo de cambio</button>
          {rate && (
            <button
              className="button-secondary"
              type="button"
              onClick={() => { onChange(undefined); setValue(""); setEditing(false); }}
            >Quitar</button>
          )}
        </form>
      </DetailSheet>
    </>
  );
}

function SettingsView({ tab, document, motion, compact, theme, startDayOfMonth, manualFxRate, setManualFxRate, currencies, currencyView, setCurrencyView, canCombine, setTheme, setMotion, setCompact, setStartDayOfMonth, onExport, onExportEverything, onRestoreEverything, onRestore, onReset, profiles, activeProfileId }: { tab: string; document: ProfileDocument; motion: boolean; compact: boolean; theme: "light" | "dark"; startDayOfMonth: number; manualFxRate?: ManualFxRate; setManualFxRate: (rate: ManualFxRate | undefined) => void; currencies: string[]; currencyView: string; setCurrencyView: (value: string) => void; canCombine: boolean; setTheme: (value: "light" | "dark") => void; setMotion: (value: boolean) => void; setCompact: (value: boolean) => void; setStartDayOfMonth: (value: number) => void; onExport: () => void; onExportEverything: () => void; onRestoreEverything: (file: File) => void; onRestore: (data: ProfileDocument) => boolean; onReset: () => boolean; profiles: Profile[]; activeProfileId: string }) {
  /* Con cuenta hay dónde alojar un espacio compartido; sin ella, invitar no
     tendría a qué apuntar, así que el botón ni siquiera aparece. */
  const estadoCuenta = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot);
  const cuentaActiva = estadoCuenta.phase !== "anonymous";
  /* La preferencia del SISTEMA, en vivo: `useMotionReduced` ya la respeta en
     todo el árbol, y esta pantalla necesita saberla para no afirmar lo
     contrario. Se escucha el cambio porque se puede activar sin recargar. */
  const systemReducedMotion = useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia("(prefers-reduced-motion: reduce)");
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false
  );
  const previewKey = financialMonthKeyOf(todayISO(), startDayOfMonth);
  const previewRange = financialMonthRange(previewKey, startDayOfMonth);
  /* El mismo rango que dibuja el selector de mes, con el mismo formato. Aquí
     salía «septiembre 2026: 26-ago. – 25-set.» y arriba «26 ago – 25 sep»: dos
     maneras de escribir la misma fecha en la misma pantalla. */
  const preview = `${monthLabelLong(previewKey)}: ${financialMonthLabel(previewKey, startDayOfMonth)}`;
  return (
    <div className="settings-grid" id="settings-panel" role="tabpanel" aria-label={`${tabsForRoute("settings").find((item) => item.id === tab)?.label ?? "Apariencia"} de Ajustes`}>
      {tab === "cuenta" && <div className="settings-main"><AccountSettings /></div>}
      {tab === "apariencia" && <div className="settings-main">
        <section className="paper-section route-surface settings-section">
          <SectionHeading eyebrow="EXPERIENCIA" title="Vista y movimiento" />
          <SettingRow icon={IconOverview} title="Tema oscuro" detail="Cambia entre claro y oscuro"><Toggle checked={theme === "dark"} onChange={(v) => setTheme(v ? "dark" : "light")} label="Activar tema oscuro" /></SettingRow>
          {/* La descripción decía «Reduce trazos y transiciones si lo
              necesitas», que es lo que pasa al APAGAR el interruptor, no al
              encenderlo: el control está encendido cuando hay movimiento. Su
              vecina de abajo describe el estado encendido —«Muestra más
              movimientos por pantalla»— y su vecina de arriba es neutral, así
              que ésta era la única que explicaba la posición contraria a la
              que el interruptor muestra. Se dice lo que da encendido y, en la
              misma frase, qué se gana apagándolo. */}
          {/* Cuando el SISTEMA pide menos movimiento, manda el sistema:
              `useMotionReduced` devuelve true pase lo que pase con este
              interruptor, así que la app no anima. Y la fila seguía diciendo
              «encendido · anima los cambios de pantalla»: un interruptor
              afirmando algo que no está pasando. Se enseña apagado, se
              deshabilita y se dice por qué; la preferencia guardada no se
              toca, para que vuelva sola al quitar la del sistema. */}
          <SettingRow
            icon={IconSettings}
            title="Movimiento funcional"
            detail={systemReducedMotion
              ? "Tu sistema pide menos movimiento, así que la app no anima. Manda esa preferencia."
              : "Anima los cambios de pantalla; apágalo para una interfaz quieta"}
          >
            <Toggle checked={motion && !systemReducedMotion} onChange={setMotion} disabled={systemReducedMotion} label="Activar movimiento" />
          </SettingRow>
          <SettingRow icon={IconFilter} title="Densidad compacta" detail="Muestra más movimientos por pantalla"><Toggle checked={compact} onChange={setCompact} label="Activar vista compacta" /></SettingRow>
        </section>
      </div>}
      {tab === "perfiles" && <div className="settings-main">
        <ProfilesInstrument
          profiles={profiles}
          activeProfileId={activeProfileId}
          onCreate={(name, kind, linkedProfileIds) => Boolean(store.createProfile(name, kind, linkedProfileIds))}
          onSwitch={(profileId) => store.switchProfile(profileId)}
          onRename={(profileId, name) => store.upsertProfile({ id: profileId, name })}
          onSetAvatar={(profileId, avatar) => store.setProfileAvatar(profileId, avatar)}
          onInvite={cuentaActiva ? (profileId, name) => account.invite(profileId, name).then((r) => r.enlace) : undefined}
        />
        <section className="paper-section route-surface settings-section">
          <SectionHeading eyebrow="FORMATO LOCAL" title="Reglas del perfil" />
          <SettingRow icon={IconBalance} title="Moneda" detail="Sol peruano, configuración local del producto"><span className="setting-value">PEN</span></SettingRow>
          <ExchangeRateRow rate={manualFxRate} onChange={setManualFxRate} />
          {currencies.length > 1 && (
            <SettingRow
              icon={IconBalance}
              title="Cómo ver tus montos"
              detail={currencyView === "__combined__"
                ? `Todo convertido a ${manualFxRate?.base ?? "PEN"} con tu tipo de cambio`
                : `Solo los movimientos en ${currencyView}; las otras monedas se leen aparte`}
            >
              <div className="setting-period-select">
                <Select
                  value={currencyView}
                  onChange={setCurrencyView}
                  ariaLabel="Cómo ver tus montos"
                  options={[
                    ...(canCombine ? [{ value: "__combined__", label: `Todo en ${manualFxRate?.base ?? "PEN"}` }] : []),
                    ...currencies.map((code) => ({ value: code, label: `Solo ${code}` }))
                  ]}
                />
              </div>
            </SettingRow>
          )}
          <SettingRow icon={IconPeriod} title="Inicio del mes financiero" detail={preview}>
            <div className="setting-period-select">
              <Select
                value={String(startDayOfMonth)}
                onChange={(value) => setStartDayOfMonth(Number(value))}
                ariaLabel="Día de inicio del mes financiero"
                options={Array.from({ length: 31 }, (_, index) => ({ value: String(index + 1), label: `Día ${String(index + 1).padStart(2, "0")}` }))}
              />
            </div>
          </SettingRow>
        </section>
      </div>}
      {tab === "datos-respaldo" && (
        <>
          <PersonalSyncSettings profile={profiles.find((profile) => profile.id === activeProfileId)} document={document} />
          {/* Debajo de la personal y sólo con la casa activa: son dos espacios
              con dos claves distintas, y verlos juntos es lo que deja clara la
              diferencia entre conectar TU teléfono y compartir el libro. */}
          <HouseholdSyncSettings profile={profiles.find((profile) => profile.id === activeProfileId)} document={document} profiles={profiles} />
          <DataResilienceWorkspace
            onExport={onExport}
            onExportEverything={onExportEverything}
            onRestoreEverything={onRestoreEverything}
            onInspectBackup={async (file) => {
              const data = await readBackupFile(file);
              return { data, movementCount: data.movements.filter((movement) => movement.deletedAt == null).length };
            }}
            onRestore={onRestore}
            onReset={onReset}
            profileCount={profiles.length}
            movementCount={document.movements.filter((movement) => movement.deletedAt == null).length}
          />
        </>
      )}
    </div>
  );
}

function LabDataTools() {
  const [pendingDemo, setPendingDemo] = useState(false);
  const [status, setStatus] = useState("");
  const cancel = () => {
    setPendingDemo(false);
    window.requestAnimationFrame(() => document.getElementById("load-demo-data")?.focus());
  };
  const confirm = () => {
    if (!store.loadDemoData()) {
      setStatus(store.getSnapshot().notice?.message ?? "No se pudo cargar la demo.");
      return;
    }
    setPendingDemo(false);
    setStatus("Demo completa cargada en el perfil activo.");
    window.requestAnimationFrame(() => document.getElementById("load-demo-data")?.focus());
  };
  return (
    <main className="lab-data-page">
    <section className="lab-data-tools" aria-label="Herramientas de datos del laboratorio">
      <div><span className="eyebrow">LABORATORIO</span><h1>Datos de prueba</h1><small>Esta herramienta no forma parte de los ajustes del producto.</small><a href="#lab">Volver al Kit Visual</a></div>
      <button id="load-demo-data" className="button-primary demo-row" onClick={() => setPendingDemo(true)} aria-expanded={pendingDemo}><IconInflow /><span><strong>Cargar demo completa</strong><small>Reemplaza este perfil con datos ficticios</small></span></button>
      {pendingDemo && <InlineDeleteConfirmation ariaLabel="Confirmar carga de la demo" title="¿Reemplazar este perfil con la demo?" detail="Se sustituirán sus datos y preferencias por un escenario ficticio." confirmLabel="Cargar demo" onCancel={cancel} onConfirm={confirm} />}
      {status && <span role="status">{status}</span>}
    </section>
    <section className="identity-card lab-identity-card" data-identity-version={KIT_IDENTITY_VERSION} aria-label="Estado interno de identidad">
      <FtMark className="identity-mark" />
      <span className="eyebrow light">IDENTIDAD {KIT_IDENTITY_VERSION} ACTIVA</span>
      <h2>FlowTracker</h2>
      <p>App Identity OS y el Kit Visual gobiernan esta interfaz local-first desde una sola fuente versionada.</p>
    </section>
    </main>
  );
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
