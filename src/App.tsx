import { useSyncExternalStore, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  IconBalance,
  IconCard,
  IconDebt,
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
const Gallery = lazy(() => import("./visual-kit/gallery").then((m) => ({ default: m.Gallery })));
import {
  FtMark, TransactionDialog, DesktopRail, DesktopAccessibilityToolbar, MobileTabBar,
  motion as fx, EASE_OUT, MOTION_DURATION, MotionConfig, useMotionReduced,
  CardCarousel, CommandPalette, FinancialCalendarInstrument,
  ANALYSIS_TABS, SectionTabs, Select,
  InlineDeleteConfirmation, AccountsView, CreditView, SavingsView, IncomeView,
  ExpenseCategories, FlowTaxonomyWorkspace,
  PageIntro, LoadingView, MoneyMetric, SectionHeading, SettingRow, Toggle,
  StatusBanner, ToastNotice, ProfileSelectionHub, ProfilesInstrument, DataResilienceWorkspace,
  HouseholdAgreements, HouseholdBand, HouseholdCardChannels, HouseholdPlanSurface, HouseholdComposition, HouseholdContributions, HouseholdDeposits, UpcomingDues, HouseholdSplit, PersonalMarginBand, OverviewBudgetInstrument, OverviewRecentActivity,
  KIT_IDENTITY_VERSION,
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
  displayCategories,
  displayCategoryGroups,
  displayTransactions,
  type DisplayCategory,
  type DisplayTx,
  type LedgerOption,
  type MovementForm,
  cycleFigureNaming,
  householdOf,
  installmentPlanOf,
  type OwnHousehold
} from "./state/display";
import { accountViews } from "./state/views";
import { activeCurrencies, budgetPulseByGroup } from "./data/selectors";
import { factOr, formatMoney, parseMoneyToMinor } from "./data/money";
import { colorVar } from "./visual-kit/categoryVisual";
import { byCategory, houseIncomeNotice, householdAgreementsOf, householdContributions, householdCardChannels, householdContributionDues, householdCyclePlan, householdFund, householdFunding, personalMargin, upcomingDues, householdMonth, householdPositions, householdSettlementCoverage } from "./data/selectors";
import { financialMonthKeyOf, financialMonthRange, isWithinRange, todayISO } from "./data/dates";
import { ExportSheet } from "./components/ExportSheet";
import { AccountReadings, BudgetReadings, CalendarReadings, DebtReadings, GoalReadings, MovementReadings, useReadingContext } from "./components/Readings";
import { debtReading } from "./data/readings";
import { expenseEffect } from "./lib/exportCsv";
import { dateLong, dayMonthLabel, financialMonthLabel, monthLabelLong, sharePercentLabel } from "./data/format";
import type { Installments, ManualFxRate, Profile, ProfileDocument } from "./data/model";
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
    ? { ...baseRouteTitle, subtitle: isSharedProfile ? "Ingresos y salidas de la cuenta de la casa." : "Ingresos, salidas y transferencias entre tus cuentas." }
    : baseRouteTitle;

  /* Revamp F7: los gráficos de Análisis viven ahora en la pantalla de su
     pregunta, y todos leen la misma moneda y el mismo ciclo. */
  const readingCtx = useReadingContext(doc, monthKey, activeProfileCurrency, categories, householdMembers.length > 0);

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
              ? <><Overview tab="calendario" doc={doc} monthKey={monthKey} transactions={visibleTransactions} categories={categories} totals={totals} household={ownHousehold} onAdd={openMovement} onNavigate={navigate} isSharedProfile={householdMembers.length > 0} members={householdMembers} /><CalendarReadings ctx={readingCtx} /></>
              : <Home lens={subTab === "ingreso" ? "ingreso" : "gasto"} doc={doc} monthKey={monthKey} transactions={visibleTransactions} categories={categories} onNavigate={navigate} onEdit={editMovement} onDelete={deleteMovement} onAdd={openMovement} />)}
            {route === "movimientos" && <><MovementsView tab={subTab} transactions={visibleTransactions} categories={categories} onAdd={openMovement} onEdit={editMovement} onDelete={deleteMovement} searchRequest={expenseSearchRequest} shared={householdMembers.length > 0} /><MovementReadings ctx={readingCtx} scope={subTab === "gastos" ? "gastos" : subTab === "ingresos" ? "ingresos" : "todos"} /></>}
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
              ) : subTab === "metas" ? <><SavingsView doc={doc} shared={householdMembers.length > 0} /><GoalReadings ctx={readingCtx} /></>
                : <><PlanBudget doc={doc} monthKey={monthKey} /><BudgetReadings ctx={readingCtx} /></>
            )}
            {route === "cuentas" && <><AccountsView tab={subTab} doc={doc} profile={snapshot.registry.profiles.find((profile) => profile.id === snapshot.registry.activeProfileId)} profiles={snapshot.registry.profiles} household={ownHousehold} />{subTab !== "medios" && <AccountReadings ctx={readingCtx} />}</>}
            {route === "tarjetas" && subTab === "evolucion" && <DebtReadings ctx={readingCtx} />}
            {route === "tarjetas" && subTab !== "evolucion" && <CreditView doc={doc} tab={CREDIT_TAB[subTab] ?? "resumen"} shared={householdMembers.length > 0} monthKey={monthKey} members={householdMembers} />}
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
      <MoneyMetric label="Variable" value={totals.flexible} zeroIsReal={totals.expense > 0} detail={totals.flexible ? `${sharePercentLabel((totals.flexible / Math.max(totals.expense, 1)) * 100)} del gasto` : "sin gasto variable"} formatValue={(value) => currency.format(value)} />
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
            title="Animaciones"
            detail={systemReducedMotion
              ? "Tu sistema pide menos movimiento, así que la app no anima. Manda esa preferencia."
              : "Anima los cambios de pantalla; apágalo para una interfaz quieta"}
          >
            <Toggle checked={motion && !systemReducedMotion} onChange={setMotion} disabled={systemReducedMotion} label="Activar movimiento" />
          </SettingRow>
          <SettingRow icon={IconFilter} title="Vista compacta" detail="Muestra más movimientos por pantalla"><Toggle checked={compact} onChange={setCompact} label="Activar vista compacta" /></SettingRow>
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
          <SectionHeading eyebrow="PERFIL" title="Reglas del perfil" />
          <SettingRow icon={IconBalance} title="Moneda" detail="Sol peruano"><span className="setting-value">PEN</span></SettingRow>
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
          <SettingRow icon={IconPeriod} title="Inicio del ciclo mensual" detail={preview}>
            <div className="setting-period-select">
              <Select
                value={String(startDayOfMonth)}
                onChange={(value) => setStartDayOfMonth(Number(value))}
                ariaLabel="Día de inicio del ciclo mensual"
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
