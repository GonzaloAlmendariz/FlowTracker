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
  IconTheme,
  IconMotion,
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
import { CategoryRulesPanel } from "./components/CategoryRules";
import { AssetsPanel } from "./components/Assets";
import { RemindersSetting } from "./components/RemindersSetting";
import { buildReminders, syncReminders } from "./lib/reminders";
import { useAttachedIds } from "./components/AttachmentField";
import { addAttachment } from "./data/attachments";
import { ExportSheet, ProfilesPanel, HouseholdContributionsView, HouseholdSummary, memberNames, type HouseMember, cycleClose, AccountReadings, BudgetReadings, CalendarReadings, DebtReadings, GoalReadings, MovementReadings, useReadingContext } from "./visual-kit/components";
const Gallery = lazy(() => import("./visual-kit/gallery").then((m) => ({ default: m.Gallery })));
import {
  FtMark, TransactionDialog, DesktopRail, DesktopAccessibilityToolbar, MobileTabBar,
  motion as fx, EASE_OUT, MOTION_DURATION, MotionConfig, useMotionReduced,
  CardCarousel, CommandPalette, FinancialCalendarInstrument,
  ANALYSIS_TABS, SectionTabs, Select,
  InlineDeleteConfirmation, AccountsView, CreditView, SavingsView, IncomeView,
  ExpenseCategories, FlowTaxonomyWorkspace,
  PageIntro, LoadingView, MoneyMetric, SectionHeading, SettingRow, Toggle,
  StatusBanner, ToastNotice, ProfileSelectionHub, DataResilienceWorkspace,
  HouseholdAgreements, HouseholdBand, HouseholdPlanSurface, PersonalMarginBand, OverviewBudgetInstrument, OverviewRecentActivity,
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
  
  householdOf,
  installmentPlanOf,
  type OwnHousehold
} from "./state/display";
import { accountViews } from "./state/views";
import { liquidBalancesByCurrency, activeCurrencies, budgetPulseByGroup } from "./data/selectors";
import { factOr, formatMoney, parseMoneyToMinor } from "./data/money";
import { categoryRuleFor, houseIncomeNotice, householdAgreementsOf, householdContributions, householdCardChannels, householdContributionDues, householdCyclePlan, householdFund, householdFunding, personalMargin, upcomingDues, householdMonth, householdPositions, householdSettlementCoverage } from "./data/selectors";
import { financialMonthKeyOf, financialMonthRange, isWithinRange, todayISO } from "./data/dates";
import { deviceOwnerId, housemateIds, openableProfiles } from "./data/ownership";
import { debtReading } from "./data/readings";
import { expenseEffect } from "./lib/exportCsv";
import { dateLong, dayMonthLabel, financialMonthLabel, monthLabelLong, sharePercentLabel } from "./data/format";
import type { Installments, ManualFxRate, Profile, ProfileDocument } from "./data/model";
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
import { AVISO_EVENT, peekAviso, publishAviso, takeAviso, takeInvitationToken } from "./account/session";
import { reminderItems, reminderMessage } from "./lib/dueReminder";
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
  /* El esquema (zod) se carga al restaurar, no con la app: es la frontera de lo
     que entra desde un archivo, y un archivo se elige pocas veces. */
  const { parseBackup } = await import("./data/schema");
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
  /* Qué movimientos tienen voucher en ESTE dispositivo (ver data/attachments).
     Arriba de todo: un hook no vive detrás de un return temprano. */
  const attachedIds = useAttachedIds(doc.profileId);
  const initialLocation = useMemo(() => parseNavigationHash(window.location.hash), []);
  const [route, setRoute] = useState<RouteId>(initialLocation.route);
  const [subTab, setSubTab] = useState<string>(initialLocation.subTab);
  const tabMemory = useRef<Partial<Record<RouteId, string>>>({ [initialLocation.route]: initialLocation.subTab });
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogType, setDialogType] = useState<MovementType>("expense");
  const [editing, setEditing] = useState<DisplayTx | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  useEffect(() => {
    const alAviso = () => {
      const aviso = takeAviso();
      if (!aviso) return;
      if (aviso.enterProfile) setProfileHubOpen(false);
      setToast(aviso.tone ? { message: aviso.message, tone: aviso.tone } : { message: aviso.message });
    };
    alAviso();
    window.addEventListener(AVISO_EVENT, alAviso);
    return () => window.removeEventListener(AVISO_EVENT, alAviso);
  }, []);
  /* Quien llega por una invitación va directo a la casa: el selector de
     perfiles en medio sólo le hacía elegir lo que ya eligió al aceptar. */
  const [profileHubOpen, setProfileHubOpen] = useState(() => openableProfiles(snapshot.registry).length > 1 && !takeInvitationToken() && !peekAviso()?.enterProfile);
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
  /* El abono acordado a la casa entra a TU proyección de caja (Inicio ›
     Calendario): el acuerdo vive en el libro compartido, la plata sale del tuyo. */
  const householdCashEvents = useMemo(
    /* 75 días: la proyección de Inicio mira hasta el sueldo del mes que viene.
       Cada pantalla recorta a su propia ventana. */
    () => (sharedProfileForCategories ? store.householdCashEvents(todayISO(), 75, "PEN") : []),
    [sharedProfileForCategories, doc]
  );
  /* Avisos: con cada cambio del libro (y al encenderlos) se recalcula la agenda
     y se entrega lo que ya toca. Sólo en un libro personal: la casa no cobra
     sueldo ni tiene tarjetas propias. */
  const [reminderTick, setReminderTick] = useState(0);
  useEffect(() => {
    const bump = () => setReminderTick((n) => n + 1);
    window.addEventListener("flowtracker:reminders", bump);
    document.addEventListener("visibilitychange", bump);
    return () => { window.removeEventListener("flowtracker:reminders", bump); document.removeEventListener("visibilitychange", bump); };
  }, []);
  useEffect(() => {
    if (document.visibilityState === "hidden") return;
    const active = snapshot.registry.profiles.find((profile) => profile.id === snapshot.registry.activeProfileId);
    if (active?.kind === "shared") return;
    const today = todayISO();
    void syncReminders(buildReminders(doc, today, "PEN", householdCashEvents, doc.preferences.dueReminderDays ?? 3), today);
  }, [doc, householdCashEvents, reminderTick, snapshot.registry]);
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
  /* Ajustes › Avisos: al abrir la app, UNA vez, si un gasto fijo o el abono a
     la casa vence dentro de lo pedido (o quedó sin registrar), un aviso lo
     dice. No hay notificaciones del sistema en una app web: el aviso llega
     cuando la abres, que es cuando puedes hacer algo con él. */
  const reminderShown = useRef(false);
  useEffect(() => {
    if (reminderShown.current || isLoading) return;
    reminderShown.current = true;
    const today = todayISO();
    const days = doc.preferences.dueReminderDays ?? 3;
    const items = reminderItems(upcomingDues(doc, today, Math.max(days, 0)), householdCashEvents, today, days);
    const currency = doc.accounts.find((account) => !account.deletedAt)?.currency ?? "PEN";
    const message = reminderMessage(items, today, (minor) => formatMoney(minor, currency), dayMonthLabel);
    if (message) publishAviso({ message, tone: "info" });
  }, [doc, isLoading, householdCashEvents]);

  /* Gonzalo, 2026-09-25: Apariencia se queda sólo con el tema («el único que
     veo realmente relevante»). Las animaciones siguen a la preferencia de
     «reducir movimiento» del sistema y nada más; una preferencia vieja
     guardada en «apagado» ya no tiene interruptor que la devuelva, así que
     no se lee. Lo mismo la vista compacta. */
  const motion = true;
  const routeMotionReduced = systemMotionReduced || !motion;
  /* Cambiar de pestaña dentro de una ruta (Resumen ⇄ Acuerdos, Gastos ⇄
     Ingresos) era un salto seco: la ruta se anima al montarse, la pestaña no.
     Aquí el cuerpo se desliza desde el lado de la pestaña elegida, sin
     remontarlo, así que búsquedas y formularios a medias se conservan
     (Gonzalo, 2026-09-25: «más elegancia y fluidez en el movimiento»). */
  const lastTabRef = useRef<{ route: string; subTab: string; index: number }>({ route: "", subTab: "", index: -1 });
  useEffect(() => {
    const tabs = [...document.querySelectorAll<HTMLElement>('.main-content > .compact-subtabs [role="tab"]')];
    const index = tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true");
    const previous = lastTabRef.current;
    lastTabRef.current = { route, subTab, index };
    if (routeMotionReduced || previous.route !== route || previous.subTab === subTab) return;
    const direction = index >= 0 && previous.index >= 0 && index < previous.index ? -1 : 1;
    document.querySelector<HTMLElement>(".page-frame-body")?.animate?.(
      [{ opacity: 0, transform: `translate3d(${direction * 16}px, 0, 0)` }, { opacity: 1, transform: "translate3d(0, 0, 0)" }],
      { duration: 280, easing: "cubic-bezier(.22, 1, .36, 1)" }
    );
  }, [route, subTab, routeMotionReduced]);
  const compact = false;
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
  const setDueReminderDays = useCallback((value: number) => savePreference("dueReminderDays", value), [savePreference]);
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
  /* Con el almacenamiento bloqueado (ventana privada de Safari, sitio sin
     permiso) `getItem` LANZA, y dentro del `useState` inicial eso tumbaba la app
     entera hasta el ErrorBoundary. La barra lateral es un adorno: sin almacén,
     arranca expandida. */
  const [railCollapsed, setRailCollapsed] = useState(() => {
    try { return localStorage.getItem("ft.rail-collapsed") === "1"; } catch { return false; }
  });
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

  /* Abrir el diálogo retira el aviso anterior: un aviso con «Deshacer» no se
     va solo, y quedaba encima del botón de guardar del diálogo siguiente.
     Deshacer sigue a mano con ⌘Z / Ctrl+Z o desde la paleta. */
  const openMovement = useCallback((type: MovementType = "expense") => {
    setToast(null);
    setEditing(null);
    setDialogType(type);
    setDialogOpen(true);
  }, []);

  const editMovement = useCallback((transaction: DisplayTx) => {
    // A household leg is one third of a single act that spans two books. Opening it in
    // the ordinary dialog would let somebody change this side alone and leave the
    // house's side saying something else.
    if (transaction.type === "household") return;
    setToast(null);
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
        : `${form.type === "income" ? "Ingreso" : "Gasto"} agregado. Tu vista está actualizada.`,
        action: { label: "Deshacer", run: () => undoLast() } });
      return null;
    }
    return store.getSnapshot().notice?.message ?? "No se pudo guardar el movimiento.";
  }, [doc, editing]);

  /* Deshacer es uno solo para toda la app: lo que el store guardó como último
     acto —un gasto guardado, una edición, varios recategorizados, una regla
     borrada— vuelve con el mismo gesto (el botón del aviso o ⌘Z / Ctrl+Z). */
  const undoLast = useCallback(() => {
    const undone = store.undo();
    setToast(undone
      ? { message: "Se deshizo el último cambio." }
      : { message: store.getSnapshot().notice?.message ?? "No hay nada que deshacer.", tone: "info" });
    return undone;
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "z") return;
      /* Dentro de un campo, ⌘Z es del campo: deshace lo tecleado, no el libro. */
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (document.querySelector(".dialog-backdrop")) return;
      if (!store.getSnapshot().canUndo) return;
      e.preventDefault();
      undoLast();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undoLast]);

  const bulkRecategorize = useCallback((ids: string[], categoryId: string) => {
    const result = store.recategorizeMovements(ids, categoryId);
    setToast(result
      ? { message: `${result.changed} ${result.changed === 1 ? "movimiento cambió" : "movimientos cambiaron"} de categoría${result.skipped ? `; ${result.skipped} no se ${result.skipped === 1 ? "tocó" : "tocaron"} (repartidos, de la casa o ingresos)` : ""}.`, action: { label: "Deshacer", run: () => undoLast() } }
      : { message: store.getSnapshot().notice?.message ?? "No se pudo cambiar la categoría.", tone: "error" });
    return Boolean(result);
  }, [undoLast]);

  const bulkTag = useCallback((ids: string[], tag: string) => {
    const result = store.tagMovements(ids, tag);
    setToast(result
      ? { message: `${result.changed} ${result.changed === 1 ? "movimiento etiquetado" : "movimientos etiquetados"}.`, action: { label: "Deshacer", run: () => undoLast() } }
      : { message: store.getSnapshot().notice?.message ?? "No se pudo etiquetar.", tone: "error" });
    return Boolean(result);
  }, [undoLast]);

  const bulkDelete = useCallback((ids: string[]) => {
    const result = store.removeMovements(ids);
    setToast(result
      ? { message: `${result.changed} ${result.changed === 1 ? "movimiento eliminado" : "movimientos eliminados"}${result.skipped ? `; ${result.skipped} de la casa o con reembolsos se retiran uno por uno` : ""}.`, action: { label: "Deshacer", run: () => undoLast() } }
      : { message: store.getSnapshot().notice?.message ?? "No se pudieron retirar.", tone: "error" });
    return Boolean(result);
  }, [undoLast]);

  const deleteMovement = useCallback((id: string) => {
    const removed = store.removeMovement(id);
    setToast(removed
      ? { message: "Movimiento eliminado. El balance y los reportes fueron recalculados.", action: { label: "Deshacer", run: () => undoLast() } }
      : { message: store.getSnapshot().notice?.message ?? "No se pudo retirar el movimiento.", tone: "error" });
    return removed;
  }, [undoLast]);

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
    /* El mismo tope que el respaldo de un perfil, ajustado a varios: más que esto
       no cabe en el almacenamiento del navegador, y leerlo entero sólo para
       rechazarlo después congela la pantalla. */
    if (file.size > 8_000_000) {
      setToast({ message: "El respaldo supera el límite local de 8 MB.", tone: "error" });
      return;
    }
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
      .map((profile, tone) => profile ? { id: profile.id, name: profile.name.trim() || "Perfil", avatar: profile.avatar, remote: profile.remote, you: profile.id === deviceOwnerId(snapshot.registry), tone } : undefined)
      .filter((member): member is NonNullable<typeof member> => Boolean(member));
  })();
  /* Revamp F7: los gráficos de Análisis viven ahora en la pantalla de su
     pregunta, y todos leen la misma moneda y el mismo ciclo. Es un HOOK, así
     que va antes de los `return` tempranos de #captura y #lab: debajo, pasar
     de #lab/data a la app sumaba un hook entre dos renders y React tiraba la
     pantalla entera («Rendered more hooks than during the previous render»). */
  const readingCtx = useReadingContext(doc, monthKey, activeProfileCurrency, categories, householdMembers.length > 0);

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
    // Aportes es destino propio de la barra de la casa: sin pestañas encima.
    if (isSharedProfile && id === "hogar" && subTab === "aportes") return undefined;
    // «Plan del ciclo» es sólo de la casa.
    return isSharedProfile ? sharedTabsFor(id, tabs) : tabs.filter((tab) => !(id === "plan" && tab.id === "ciclo"));
  };
  const baseRouteTitle = isSharedProfile && route === "hogar" && subTab === "aportes"
    ? { eyebrow: "APORTES", title: "Aportes", subtitle: "Lo que cada integrante puso en la cuenta común." }
    : (isSharedProfile && SHARED_ROUTE_TITLES[route]) || ROUTE_TITLES[route];
  const routeTitle = route === "cuentas" && subTab === "movimientos"
    ? { ...baseRouteTitle, subtitle: isSharedProfile ? "Ingresos y salidas de la cuenta de la casa." : "Ingresos, salidas y transferencias entre tus cuentas." }
    : baseRouteTitle;

  /* A dónde lleva cada acto de la casa: el plan vive en Plan › Plan del
     ciclo, los aportes y acuerdos en la ruta de la casa. */
  const householdNavigate = (next: string) => next === "plan" ? navigate("plan", "ciclo") : navigate("hogar", next);

  if (profileHubOpen) return (
    <MotionConfig reducedMotion="user" skipAnimations={!motion}>
      <ProfileSelectionHub
        /* Sin los perfiles ajenos: existen para que el libro de la casa pueda
           decir «esto lo pagó Gonzalo», no para que puedas abrir su libro —que
           además está vacío aquí, porque vive en su teléfono. */
        /* Sin los perfiles ajenos: ni los remotos ni los de las otras personas
           de tu casa que viven en este aparato («me deja entrar a la cuenta
           personal de Renzo»). */
        profiles={openableProfiles(snapshot.registry)}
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
      /* Casa y Aportes comparten ruta (hogar); Plan cae en «Plan del ciclo»
         salvo que la última pestaña vista haya sido Categorías. */
      const current = entry.route === route && (entry.route === "hogar" ? (entry.tab ? subTab === entry.tab : subTab !== "aportes") : true);
      const remembered = tabMemory.current[entry.route];
      const tab = entry.route === "hogar"
        ? entry.tab ?? (remembered === "aportes" || remembered === "plan" ? "resumen" : remembered)
        : entry.route === "plan" ? (remembered === "categorias" ? "categorias" : "ciclo") : entry.tab ?? remembered;
      return {
        key: `${entry.route}-${entry.tab ?? ""}`,
        label: entry.label,
        href: serializeNavigation(entry.route, tab),
        icon: entry.tab === "aportes" ? IconWallet : routeIcons[entry.route],
        current,
        onSelect: () => navigate(entry.route, tab)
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
  /* La casa también dice sus dos cifras bajo el nombre: lo que hay en la
     cuenta común y lo que falta aportar este ciclo. */
  const houseFunding = isSharedProfile ? householdFunding(doc, monthKey, householdMembers.map((member) => member.id), drawerBase) : null;
  const drawerStats = isSharedProfile ? [
    { value: formatMoney(liquidBalancesByCurrency(doc, todayISO())[drawerBase] ?? 0, drawerBase), label: "en la cuenta común" },
    { value: houseFunding && houseFunding.missingMinor > 0 ? formatMoney(houseFunding.missingMinor, drawerBase) : "nada", label: "falta aportar" }
  ] : [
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
  /* Los espacios del panel: tu perfil personal y tus casas. Nunca el libro
     personal de otra persona de la casa (ver `data/ownership.ts`). */
  const deviceOwner = deviceOwnerId(snapshot.registry);
  const drawerSpaces = openableProfiles(snapshot.registry)
    .filter((profile) => profile.id === activeProfile?.id || profile.kind === "shared" || profile.id === deviceOwner)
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
        onExport={() => setExportOpen(true)}
        onOpenProfiles={openProfileHub}
      />

      <DesktopAccessibilityToolbar faces={householdMembers} profileInitials={activeProfileInitials} profileAvatar={activeProfile?.avatar} profileName={activeProfileName} onHome={() => navigate(isSharedProfile ? SHARED_HOME : "overview")} onOpenCommand={() => setCmdOpen(true)} onAdd={() => openMovement("expense")} onOpenProfiles={openProfileHub} onOpenMenu={() => setDrawerOpen(true)} />
      <MobileTabBar items={touchItems} />
      {/* El «+» abre en lo que la pantalla pide: en Aportes de la casa, un
          aporte; en el resto, un gasto (el diálogo deja cambiar). */}
      {!dialogOpen && <FloatingAdd onAdd={() => openMovement(isSharedProfile && route === "hogar" && subTab === "aportes" ? "income" : "expense")} />}
      <NavDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} profileName={activeProfileName} profileInitials={activeProfileInitials} profileAvatar={activeProfile?.avatar}
        spaces={drawerSpaces} onSwitchSpace={(id) => store.switchProfile(id)} onManageSpaces={openProfileHub}
        groups={drawerGroups} stats={drawerStats} theme={{ value: theme, onChange: setTheme }} footer={[drawerRoute("settings")]}
        people={householdMembers.length > 0 ? { names: memberNames(householdMembers), faces: [...householdMembers].sort((a, b) => Number(Boolean(b.you)) - Number(Boolean(a.you))) } : undefined} />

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
        {/* En la casa, #plan abre con la pestaña por defecto de la ruta
             («presupuesto»), que la casa no ofrece: el contenido era el del
             plan del ciclo pero ninguna pestaña se veía activa. */}
        {visibleSectionTabs(route) && <SectionTabs tabs={visibleSectionTabs(route)!} value={visibleSectionTabs(route)!.some((tab) => tab.id === subTab) ? subTab : visibleSectionTabs(route)![0].id} onChange={navigateSectionTab} panelId={sectionPanelIds[route] ?? `${route}-panel`} ariaLabel={`Vistas de ${NAVIGATION.find((item) => item.id === route)?.label ?? route}`} />}
        {isLoading ? <LoadingView /> : (
          <fx.div
            className="page-frame-body"
            key={route}
            initial={routeMotionReduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={routeMotionReduced ? { duration: 0 } : { duration: MOTION_DURATION.routeBody, ease: EASE_OUT }}
          >
            {route === "hogar" && <Household tab={subTab} doc={doc} monthKey={monthKey} members={householdMembers} houseName={activeProfileName} onNavigateTab={householdNavigate} onAdd={openMovement} />}
            {route === "overview" && subTab === "resumen" && <HomeSummary doc={doc} monthKey={monthKey} categories={categories} onNavigate={navigate} onAdd={openMovement} outlookEvents={isSharedProfile ? undefined : householdCashEvents} />}
            {route === "overview" && subTab !== "resumen" && (subTab === "calendario"
              ? <><Overview tab="calendario" doc={doc} monthKey={monthKey} transactions={visibleTransactions} categories={categories} totals={totals} household={ownHousehold} onAdd={openMovement} onNavigate={navigate} isSharedProfile={householdMembers.length > 0} members={householdMembers} /><CalendarReadings ctx={readingCtx} extraEvents={readingCtx.cur === "PEN" ? householdCashEvents : []} /></>
              : <Home lens={subTab === "ingreso" ? "ingreso" : "gasto"} doc={doc} monthKey={monthKey} transactions={visibleTransactions} categories={categories} onNavigate={navigate} onEdit={editMovement} onDelete={deleteMovement} onAdd={openMovement} />)}
            {route === "movimientos" && <><MovementsView tab={subTab} transactions={visibleTransactions} allTransactions={queryState === "empty" ? [] : transactions} categories={categories} onAdd={openMovement} onEdit={editMovement} onDelete={deleteMovement} onBulkRecategorize={bulkRecategorize} onBulkDelete={bulkDelete} onBulkTag={bulkTag} attachedIds={attachedIds} searchRequest={expenseSearchRequest} shared={householdMembers.length > 0} /><MovementReadings ctx={readingCtx} scope={subTab === "gastos" ? "gastos" : subTab === "ingresos" ? "ingresos" : "todos"} /></>}
            {route === "plan" && isSharedProfile && subTab !== "categorias" && (
              <Household tab="plan" doc={doc} monthKey={monthKey} members={householdMembers} onNavigateTab={householdNavigate} onAdd={openMovement} />
            )}
            {route === "plan" && !(isSharedProfile && subTab !== "categorias") && (
              subTab === "categorias" ? (
                <div className="plan-stack" id="plan-panel" role="tabpanel" aria-label="Categorías">
                  <FlowTaxonomyWorkspace domain="Gastos"><ExpenseCategories doc={doc} /></FlowTaxonomyWorkspace>
                  {!isSharedProfile && <IncomeView tab="categorias" doc={doc} monthKey={monthKey} transactions={visibleTransactions} categories={categories} onAdd={openMovement} onEdit={editMovement} onDelete={deleteMovement} />}
                  <CategoryRulesPanel doc={doc} onNotify={(message, undo) => setToast(undo ? { message, action: { label: "Deshacer", run: () => undoLast() } } : { message })} />
                </div>
              ) : subTab === "fijos" ? (
                <div className="plan-stack" id="plan-panel" role="tabpanel" aria-label="Fijos">
                  <RecurrencesView doc={doc} type="expense" />
                  <RecurrencesView doc={doc} type="income" />
                </div>
              ) : subTab === "metas" ? <><SavingsView doc={doc} shared={householdMembers.length > 0} /><GoalReadings ctx={readingCtx} /></>
                : <><PlanBudget doc={doc} monthKey={monthKey} /><BudgetReadings ctx={readingCtx} /></>
            )}
            {route === "cuentas" && <><AccountsView tab={subTab} doc={doc} profile={snapshot.registry.profiles.find((profile) => profile.id === snapshot.registry.activeProfileId)} profiles={snapshot.registry.profiles} household={ownHousehold} />{subTab !== "medios" && !isSharedProfile && <AssetsPanel doc={doc} onNotify={(message, undo) => setToast(undo ? { message, action: { label: "Deshacer", run: () => undoLast() } } : { message })} />}{subTab !== "medios" && <AccountReadings ctx={readingCtx} />}</>}
            {route === "tarjetas" && subTab === "evolucion" && <DebtReadings ctx={readingCtx} />}
            {route === "tarjetas" && subTab !== "evolucion" && <CreditView doc={doc} tab={CREDIT_TAB[subTab] ?? "resumen"} shared={householdMembers.length > 0} monthKey={monthKey} members={householdMembers} />}
            {route === "settings" && <SettingsView tab={subTab} document={doc} motion={motion} compact={compact} theme={theme} startDayOfMonth={startDayOfMonth} manualFxRate={doc.preferences.manualFxRate} setManualFxRate={setManualFxRate} currencies={activeCurrencies(doc)} currencyView={doc.preferences.combinedCurrencyView ? "__combined__" : doc.preferences.preferredCurrency ?? activeProfileCurrency} setCurrencyView={setCurrencyView} canCombine={Boolean(doc.preferences.manualFxRate)} setTheme={setTheme} setMotion={setMotion} setCompact={setCompact} dueReminderDays={doc.preferences.dueReminderDays ?? 3} setDueReminderDays={setDueReminderDays} setStartDayOfMonth={setStartDayOfMonth} onExport={exportBackup} onExportEverything={exportEverything} onRestoreEverything={restoreEverything} onRestore={restoreBackup} onReset={() => { const reset = store.resetActiveToSeed(); setToast({ message: reset ? "Datos y preferencias restablecidos al conjunto inicial." : store.getSnapshot().notice?.message ?? "No se pudieron restablecer los datos.", tone: reset ? "success" : "error" }); return reset; }} profiles={snapshot.registry.profiles} activeProfileId={snapshot.registry.activeProfileId} />}
          </fx.div>
        )}
      </main>

      <ExportSheet open={exportOpen} onClose={() => setExportOpen(false)} transactions={visibleTransactions} categories={categories} monthKey={monthKey} onMonth={setMonthKey} cycleStartDay={startDayOfMonth}
        onBackup={() => { setExportOpen(false); navigate("settings", "datos-respaldo"); }} />
      <CommandPalette open={cmdOpen} onOpenChange={handleCommandOpenChange} onNavigate={navigate} onAdd={openMovement} onSearch={openSearch} onExport={() => setExportOpen(true)} onOpenKit={() => { window.location.hash = "lab"; }} onUndo={snapshot.canUndo ? () => { undoLast(); } : undefined} />
      <TransactionDialog open={dialogOpen} categories={categories} householdCategories={householdCategoryOptions} householdCategoryGroups={householdCategoryGroupOptions} categoryGroups={categoryGroups} accounts={accountOpts} cards={cardOpts} instruments={instrumentOpts} household={ownHousehold} initialType={dialogType} initialMovement={editing}
        profileId={doc.profileId}
        onAttachPending={(files) => {
          /* El movimiento recién guardado es el primero del libro (`addMovement`
             lo antepone). Se guarda su voucher con ese id. */
          const created = store.getSnapshot().document.movements[0];
          if (!created) return;
          void Promise.all(files.map((file) => addAttachment(doc.profileId, created.id, file))).then((results) => {
            const failed = results.find((result) => !result.ok);
            if (failed && !failed.ok) setToast({ message: `El movimiento se guardó, pero el voucher no: ${failed.error}`, tone: "error" });
          });
        }}
        suggestCategory={(description, type) => { const rule = categoryRuleFor(doc, description, type); return rule ? { categoryId: rule.categoryId, match: rule.match } : undefined; }}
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
        onClose={closeMovement} onSubmit={submitMovement}
        /* En la casa lo que entra es un APORTE de alguien, no un ingreso; en el
           perfil personal sigue siendo un ingreso. */
        houseMembers={isSharedProfile ? householdMembers : undefined}
        onSubmitContribution={isSharedProfile ? (input) => {
          if (!store.recordHouseholdContribution(input)) return store.getSnapshot().notice?.message ?? "No se pudo registrar el aporte.";
          setDialogOpen(false);
          setEditing(null);
          setToast({ message: `Aporte de ${householdMembers.find((member) => member.id === input.fromProfileId)?.name ?? "un integrante"} registrado en la cuenta común.` });
          return null;
        } : undefined} />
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

// Revamp F10: four tabs —Resumen, Plan, Aportes, Acuerdos— with the personal
// profile's pieces (Block, lists, a screen per row). Every figure still comes from a
// selector — a number recomputed here could disagree with Crédito.
function Household({ tab, doc, monthKey, members, houseName, onNavigateTab, onAdd }: { tab: string; doc: ProfileDocument; monthKey: string; members: HouseMember[]; houseName?: string; onNavigateTab: (tab: string) => void; onAdd: (type: MovementType) => void }) {
  const ids = members.map((member) => member.id);
  const month = householdMonth(doc, monthKey, ids);
  const coverage = householdSettlementCoverage(doc, ids);
  const contributions = householdContributions(doc, monthKey, ids);
  const dues = upcomingDues(doc);
  /* Horizonte de un mes entero: un abono acordado es el ACUERDO, y se quiere
     ver desde el día 1 aunque caiga el 30. */
  const depositDues = householdContributionDues(doc, ids, todayISO(), 31);
  const houseIncome = houseIncomeNotice(doc, monthKey);
  const nameOf = new Map(members.map((member) => [member.id, member.name]));
  const funding = householdFunding(doc, monthKey, ids, month.currency);
  const cardChannels = householdCardChannels(doc, ids, todayISO(), month.currency);
  const fund = householdFund(doc, monthKey, ids, todayISO(), month.currency);
  const plan = householdCyclePlan(doc, monthKey, month.currency);
  // Lo que hay hoy en las cuentas de la casa (la caja de adelantos vale 0).
  const available = liquidBalancesByCurrency(doc, todayISO())[month.currency] ?? 0;
  // Revamp F10: «Reparto» repetía el Resumen; su hash lleva al Resumen.
  const active = tab === "plan" || tab === "aportes" || tab === "acuerdos" ? tab : "resumen";

  if (active === "aportes") return (
    <HouseholdContributionsView members={members} currency={month.currency} funding={funding} contributions={contributions}
      onOpenAgreements={() => onNavigateTab("acuerdos")}
      unassigned={houseIncome.items.map((item) => ({ id: item.id, amountMinor: item.amountMinor, date: item.date }))} />
  );
  if (active === "plan") return (
    <div className="domain-view household-home" id="household-panel" role="tabpanel" aria-label="Plan de la casa">
      <HouseholdPlanSurface
        doc={doc}
        availableMinor={available}
        plan={plan}
        currency={month.currency}
        rangeLabel={financialMonthLabel(monthKey, doc.preferences.startDayOfMonth ?? 1)}
        funding={funding}
        memberName={(id) => members.find((m) => m.id === id)?.name ?? "Integrante"}
        onGoToAgreements={() => onNavigateTab("acuerdos")}
      />
    </div>
  );
  if (active === "acuerdos") return (
    <div className="domain-view household-home" id="household-panel" role="tabpanel" aria-label="Acuerdos de la casa">
      <HouseholdAgreements doc={doc} members={members} currency={month.currency} />
    </div>
  );
  return (
    <HouseholdSummary
      doc={doc} monthKey={monthKey} members={members} currency={month.currency}
      /* El titular es lo que la CASA gastó, no sólo lo que sus miembros
         adelantaron: lo pagado desde la cuenta común no lleva `paidBy`. */
      /* El gasto del ciclo, con lo repartido por SU cuota: la misma cifra que
         el Plan. `householdMonth` sumaba la lavadora entera el día que entró. */
      costMinor={plan.actualMinor}
      unplannedMinor={plan.unplannedMinor}
      fromCommonMinor={month.fromCommonMinor} advancedMinor={month.sharedMinor} unattributedMinor={month.unattributedMinor}
      fundMinor={fund.fundMinor}
      funding={funding}
      deposits={depositDues}
      contributions={contributions}
      coverage={coverage.owedMinor > 0 ? { owedMinor: coverage.owedMinor, availableMinor: coverage.availableMinor, covered: coverage.covered } : undefined}
      close={cycleClose(plan, funding, available)}
      unassignedMinor={houseIncome.amountMinor}
      /* Una partida apagada este ciclo («este mes no vamos a gastar internet»)
         no se avisa como vencida. */
      dues={dues.filter((due) => !plan.lines.some((line) => line.ruleId === due.ruleId && !line.included)).map((due) => {
        const rule = doc.recurringRules.find((candidate) => candidate.id === due.ruleId);
        return { id: due.ruleId, label: due.label, amountMinor: due.amountMinor, dueOn: due.dueOn, overdue: due.overdue, daysAway: due.daysAway, missedCount: due.missedCount, postable: Boolean(rule?.categoryId && rule?.paymentMethod) };
      })}
      channels={cardChannels.map((channel) => ({ id: channel.key, label: channel.label, ownerName: nameOf.get(channel.ownerProfileId) ?? "un integrante", pendingMinor: channel.pendingMinor, spentMinor: channel.spentMinor }))}
      onNavigateTab={onNavigateTab}
      onAdd={onAdd}
      ruleLabel={splitRuleLabel(doc, members, month.currency)}
      houseName={houseName}
      contributionsFor={(key) => householdContributions(doc, key, ids)}
    />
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
    <div className="home-view" id="home-panel" role="tabpanel" aria-label={`Inicio · ${active === "calendario" ? "Calendario" : "Tarjetas"}`}>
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

function SettingsView({ tab, document, motion, compact, theme, startDayOfMonth, manualFxRate, setManualFxRate, currencies, currencyView, setCurrencyView, canCombine, setTheme, setMotion, setCompact, dueReminderDays, setDueReminderDays, setStartDayOfMonth, onExport, onExportEverything, onRestoreEverything, onRestore, onReset, profiles, activeProfileId }: { tab: string; document: ProfileDocument; motion: boolean; compact: boolean; theme: "light" | "dark"; startDayOfMonth: number; manualFxRate?: ManualFxRate; setManualFxRate: (rate: ManualFxRate | undefined) => void; currencies: string[]; currencyView: string; setCurrencyView: (value: string) => void; canCombine: boolean; setTheme: (value: "light" | "dark") => void; setMotion: (value: boolean) => void; setCompact: (value: boolean) => void; dueReminderDays: number; setDueReminderDays: (value: number) => void; setStartDayOfMonth: (value: number) => void; onExport: () => void; onExportEverything: () => void; onRestoreEverything: (file: File) => void; onRestore: (data: ProfileDocument) => boolean; onReset: () => boolean; profiles: Profile[]; activeProfileId: string }) {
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
     maneras de escribir la misma fecha en la misma pantalla. Y el rango va
     SIEMPRE: con inicio el día 1 la etiqueta del ciclo es el nombre del mes y
     la fila decía «septiembre 2026: septiembre 2026». */
  const preview = `${monthLabelLong(previewKey)}: ${dayMonthLabel(previewRange.startDate)} – ${dayMonthLabel(previewRange.endDate)}`;
  return (
    <div className="settings-grid" id="settings-panel" role="tabpanel" aria-label={`${tabsForRoute("settings").find((item) => item.id === tab)?.label ?? "Apariencia"} de Ajustes`}>
      {tab === "cuenta" && <div className="settings-main"><AccountSettings /></div>}
      {tab === "apariencia" && <div className="settings-main">
        <section className="paper-section route-surface settings-section">
          <SectionHeading eyebrow="APARIENCIA" title="Tema" />
          <SettingRow icon={IconTheme} title="Tema oscuro" detail="Cambia entre claro y oscuro"><Toggle checked={theme === "dark"} onChange={(v) => setTheme(v ? "dark" : "light")} label="Activar tema oscuro" /></SettingRow>
        </section>
        {/* «Animaciones» y «Vista compacta» salieron (Gonzalo, 2026-09-25): el
            movimiento sigue a la opción de «reducir movimiento» del teléfono.
            En su lugar, algo que sí sirve a diario: cuándo avisar de lo fijo. */}
        <section className="paper-section route-surface settings-section">
          <SectionHeading eyebrow="AVISOS" title="Pagos fijos" />
          <SettingRow icon={IconRecurring} title="Avisarme de un pago fijo" detail="Al abrir la app, si un gasto fijo o tu abono a la casa vence pronto o quedó sin registrar">
            <Select value={String(dueReminderDays)} onChange={(value) => setDueReminderDays(Number(value))} ariaLabel="Cuándo avisar de un pago fijo"
              options={[{ value: "0", label: "El mismo día" }, { value: "1", label: "1 día antes" }, { value: "3", label: "3 días antes" }, { value: "7", label: "1 semana antes" }, { value: "-1", label: "No avisar" }]} />
          </SettingRow>
          {/* Lo mismo, también con la app CERRADA: notificaciones del sistema
              en este aparato (el permiso es del navegador, no del perfil).
              Sólo en un libro personal: la casa no cobra sueldo ni tiene tarjetas. */}
          {profiles.find((profile) => profile.id === activeProfileId)?.kind !== "shared" && (
            <RemindersSetting disabled={dueReminderDays < 0} onChanged={() => window.dispatchEvent(new Event("flowtracker:reminders"))} />
          )}
        </section>
      </div>}
      {tab === "perfiles" && <div className="settings-main">
        <ProfilesPanel
          profiles={profiles.filter((profile) => !profile.remote)}
          people={profiles.map((profile) => ({ id: profile.id, name: profile.name, remote: profile.remote }))}
          activeProfileId={activeProfileId}
          ownerId={deviceOwnerId(store.getSnapshot().registry)}
          housemates={housemateIds(store.getSnapshot().registry)}
          onSetOwner={(profileId) => store.setDeviceOwner(profileId)}
          onCreate={(name, kind, linkedProfileIds) => Boolean(store.createProfile(name, kind, linkedProfileIds))}
          onSwitch={(profileId) => store.switchProfile(profileId)}
          onRename={(profileId, name) => store.upsertProfile({ id: profileId, name })}
          onSetAvatar={(profileId, avatar) => store.setProfileAvatar(profileId, avatar)}
          onInvite={cuentaActiva ? (datos) => account.invite(datos) : undefined}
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
