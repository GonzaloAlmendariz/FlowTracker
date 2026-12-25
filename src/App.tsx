import { settingsLabel } from "./routes/SettingsIndex";
import { flushSync } from "react-dom";
import { lazy, Suspense, useCallback, useEffect, useInsertionEffect, useMemo, useRef, useState } from "react";
import {
  IconBalance,
  IconCard,
  IconConfirmed,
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
  IconWallet, IconHousingCategory, IconExport, IconRefund
} from "./visual-kit/icons";
import { Home, HomeSummary, CategoryBoard, PlanCycle, PlanUpcoming, type UpcomingCycleRow, MovementsView, NavDrawer, FloatingAdd, RecurrencesView, type TouchBarItem, type DrawerItem } from "./visual-kit/components";
import { CategoryRulesPanel } from "./routes/CategoryRules";
import { AssetsPanel } from "./routes/Assets";
import { descargarArchivo } from "./lib/download";
import { useMaterial } from "./lib/material";
import { NAVEGACION_DE_TELEFONO, TABLETA_VERTICAL, useCoincide } from "./lib/viewport";
import { buildReminders, syncReminders } from "./lib/reminders";
import { sitioDelVoucher } from "./components/voucherDatos";
import { useAttachedIds } from "./state/useAttachedIds";
import { addAttachment, copyAttachments, putAttachments, takeOutAttachments, type Attachment } from "./data/attachments";
import { despuesDePintar } from "./lib/pintar";
import { ErrorBoundary, ExportSheet, AccountReadings, BudgetReadings, CalendarReadings, DebtReadings, GoalReadings, MovementReadings, useReadingContext, AnalysisSummaryView } from "./visual-kit/components";
const VidrioLab = lazy(() => import("./routes/VidrioLab").then((m) => ({ default: m.VidrioLab })));
const Gallery = lazy(() => import("./visual-kit/gallery").then((m) => ({ default: m.Gallery })));
import {
  TransactionDialog,
  HouseAdvanceSheet,
  DesktopRail,
  DesktopAccessibilityToolbar,
  MobileTabBar,
  motion as fx,
  EASE_OUT,
  MOTION_DURATION,
  MotionConfig,
  useMotionReduced,
  CommandPalette,
  ANALYSIS_TABS,
  SectionTabs,
  AccountsView,
  CreditView,
  SavingsView,
  IncomeView,
  PageIntro,
  LoadingView,
  StatusBanner,
  ProfileSelectionHub
} from "./visual-kit/components";
import type { SectionTabDefinition } from "./visual-kit/components";
import { store, useStore } from "./state/useStore";
import type { RestorePlan } from "./state/store";
import { savePreviousState } from "./state/previousState";
import {
  accountOptions, fuentesDeIngresoFijo, instrumentOptions,
  buildMovementInput,
  cardOptions,
  categoriasQueUsa,
  displayCategories,
  displayCategoryGroups,
  displayTransactions,
  houseDepositTransactions,
  type DisplayTx,
  type LedgerOption,
  type MovementForm,
  
  householdOf,
  notaPropia,
  installmentPlanOf,
  cambioDeCiclo,
  mesTrasCambioDeDia,
  displayCategoriesForReading,
  customSplit
} from "./state/display";
import { accountViews } from "./state/views";
import { savingsRoom } from "./data/savingsRoom";
import { liquidBalancesByCurrency, activeCurrencies, convertDocumentTo } from "./data/selectors";
import { formatMoney, montoEditable, parseMoneyToMinor } from "./data/money";
import { DeviceNotices } from "./components/DeviceNotices";
import { Apertura } from "./components/Apertura";
import { houseFixedExpenses } from "./data/firstSteps";
import { olvidarBorrador, PrimerosPasos, usePrimerosPasos, type CasaEnLaGuia } from "./components/PrimerosPasos";
import { EnlaceDeAtajosVivo } from "./account/EnlaceDeAtajosVivo";
import { LockGate } from "./components/PasskeyLock";
import { markBackup } from "./lib/deviceSafety";
import { PorAnotarAviso, PorAnotarView } from "./components/PorAnotar";
import { RefundNotices } from "./components/RefundNotices";
import { HouseDepartures } from "./components/HouseDepartures";
import { PorResolver } from "./components/PorResolver";
import { DebtPlanner } from "./components/DebtPlanner";
import { MonthReport } from "./components/MonthReport";
import type { MovementsFilter } from "./components/Movements";
import { LecturasLink } from "./components/LecturasLink";
import { tecladoOcupado, useGlobalShortcuts, ShortcutsHelp } from "./components/Shortcuts";
import type { MovementDraft, RefundForm, TransferForm } from "./components/TransactionDialog";
import { AvisoDeLaApp, type Aviso } from "./components/AvisoDeLaApp";
import { categoriasFrecuentes, frequentPaymentKeys, gastosQueRepites, nombresUsados } from "./state/paymentChoices";
import { depositAfterExpense, houseCycle, nextDeposits } from "./data/houseCycle";
import { idDelMedioPropio, mediosPropios } from "./state/mediosPropios";
import { useHoy } from "./state/useHoy";
import { conNombre } from "./state/conNombre";
import { pedirFicha } from "./state/fichaPedida";
import { houseSpendTotal } from "./data/houseInsight";
import { proponerSubcategoria } from "./data/subcategoria";
import { categoryRuleFor, isHouseAdvanceLeg, refundables, upcomingDues, type Refundable } from "./data/selectors";
import { avisoDeArchivadas } from "./data/archivadas";
import { compareISO, addMonths, financialMonthKeyOf, financialMonthRange, isWithinRange, nowTimeHM, todayISO } from "./data/dates";
import { enOtraVentana, leerPendiente, olvidarPendiente } from "./lib/registroPendiente";
import { OUTLOOK_EVENT_DAYS, outlookEvents, paydayOutlook, salaryRulesOf } from "./data/outlook";
import { personalCycleView } from "./data/personalCycle";
import { cyclePlan, groupAmount, groupPlan } from "./data/groupPlan";
import { upcomingCycles } from "./data/upcomingCycles";
import { bookWithExpense, afterExpense, type PlannedExpense } from "./data/afterExpense";
import { claveDeCompra, comprasDeLaCasa, efectoEnCasa, franjaDelGasto, type GastoEnCurso } from "./data/franja";
import { limitMessage, limitsCrossed, limitUses } from "./data/limits";
import { deviceOwnerId, houseOf } from "./data/ownership";
import { debtReading } from "./data/readings";
import { mustChooseProfile } from "./data/startProfile";
import { activeChoice, profileChoices } from "./state/profileChoices";
import { dayMonthLabel, enFrase, monthName, sinPuntoFinal } from "./data/format";
import type { Installments, ManualFxRate, ProfileDocument } from "./data/model";
import {
  NAVIGATION,
  BAR_DESTINATIONS,
  DRAWER_DESTINATIONS,
  SHARED_BAR,
  SHARED_PROFILE_ROUTES,
  rutasDelPerfil, destinosDelPerfil,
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
import { AVISO_EVENT, peekAviso, takeAviso, takeInvitationToken } from "./account/session";
import { avisosPorServidor, useAvisosDelServidor } from "./account/avisos";
import { useBuzonDeAtajos } from "./account/buzon";
import { reminderItems, reminderMessage } from "./lib/dueReminder";
import { alertAmount, debtAlerts, markAlertsSeen, unseenAlerts, type DebtAlert } from "./state/debtAlerts";
import { PagosPorVencer } from "./components/PagosPorVencer";
import { usePersonalSync } from "./sync/personal/usePersonalSync";
import { MobileCapture } from "./sync/personal/surfaces";
import { type MovementType } from "./routes/appShared";
import { Household } from "./routes/HouseholdRoute";
import { Overview } from "./routes/OverviewRoute";
import { SettingsView } from "./routes/SettingsView";
import { LabDataTools } from "./routes/LabDataTools";
import { FluidezMeter } from "./components/FluidezMeter";
import { GlassAutoSlot } from "./components/GlassAutoSlot";
import { VISTA_PREVIA, VISTA_PREVIA_RAMA } from "./lib/preview";
import { anchoDeBarra } from "./lib/raiz";
import { conTransicion } from "./lib/transicionPestana";

const routeIcons: Record<RouteId, typeof IconOverview> = {
  overview: IconOverview,
  movimientos: IconTransactions,
  plan: IconPlan,
  tarjetas: IconDebt,
  cuentas: IconBalance,
  hogar: IconHousingCategory,
  analisis: IconReports,
  categorias: IconFilter,
  settings: IconSettings
};

const navItems = NAVIGATION.map((item) => ({ ...item, icon: routeIcons[item.id] }));
const withIcons = (route: RouteId, icons: readonly (typeof IconOverview)[]) => tabsForRoute(route).map((tab, index) => ({ ...tab, icon: icons[index] ?? IconOverview }));
const sectionTabs: Partial<Record<RouteId, readonly SectionTabDefinition[]>> = {
  overview: withIcons("overview", [IconCard, IconOutflow, IconInflow, IconPeriod]),
  movimientos: withIcons("movimientos", [IconTransactions, IconOutflow, IconInflow, IconRefund, IconConfirmed]),
  plan: withIcons("plan", [IconPlan, IconFilter, IconRecurring, IconWallet]),
  tarjetas: withIcons("tarjetas", [IconCard, IconPeriod, IconDebt]),
  cuentas: withIcons("cuentas", [IconBalance, IconWallet]),
  hogar: withIcons("hogar", [IconOverview, IconPlan, IconBalance, IconInflow, IconRecurring]),
  analisis: ANALYSIS_TABS,
};
const sectionPanelIds: Partial<Record<RouteId, string>> = {
  overview: "home-panel",
  movimientos: "movements-panel",
  plan: "plan-panel",
  tarjetas: "credit-panel",
  cuentas: "accounts-panel",
  hogar: "household-panel",
  analisis: "analysis-panel",
  categorias: "categories-panel",
  settings: "settings-panel"
};

/* Deudas conserva las vistas de Crédito, que hablan con los ids de antes. */
const CREDIT_TAB: Record<string, string> = { tarjetas: "resumen", cuotas: "compromisos", prestamos: "prestamos" };


/** `ms`: cuánto queda a la vista. Con acción y sin `ms`, hasta que se cierre. */


/* El aviso nombra la subcategoría: una propuesta marcada se puede guardar sin mirarla. */
const enSubcategoria = (categorias: readonly { id: string; name: string }[], form: { categoryId: string; categorySplits?: readonly unknown[] }) => {
  const nombre = form.categorySplits?.length ? undefined : categorias.find((categoria) => categoria.id === form.categoryId)?.name;
  return nombre ? ` en ${nombre}` : "";
};

export default function App() {
  useLargeTextMode();
  const personalSyncState = usePersonalSync();
  const systemMotionReduced = useMotionReduced();
  const snapshot = useStore();
  const doc = snapshot.document;
  const hoy = useHoy();
  /* Los dólares se leen en soles por defecto (Gonzalo, 2026-09-26), salvo que
     se apague en Ajustes › Moneda. Sólo para leer el GASTO: las deudas no se
     mezclan y lo que se edita sigue siendo el libro original. */
  /* La casa sin movimientos en su cuenta común no tiene evolución que leer:
     los seis gráficos salían en cero (Gonzalo, 2026-09-26). Aparecen con el
     primer peso que entra o sale. */
  const houseAccountHasMovements = useMemo(() => {
    const common = doc.accounts.find((account) => account.deletedAt == null && account.liquidity !== "caja");
    return Boolean(common) && doc.movements.some((movement) => movement.deletedAt == null && (movement.kind === "transfer"
      ? (movement.from.kind === "account" && movement.from.id === common!.id) || (movement.to.kind === "account" && movement.to.id === common!.id)
      : movement.accountId === common!.id));
  }, [doc]);
  const spendDoc = useMemo(() => (doc.preferences.combinedCurrencyView !== false && doc.preferences.manualFxRate ? convertDocumentTo(doc, "PEN") ?? doc : doc), [doc]);
  /* Qué movimientos tienen voucher en ESTE dispositivo (ver data/attachments).
     Arriba de todo: un hook no vive detrás de un return temprano. */
  const attachedIds = useAttachedIds(doc.profileId, doc);
  const initialLocation = useMemo(() => parseNavigationHash(window.location.hash), []);
  const [route, setRoute] = useState<RouteId>(initialLocation.route);
  const [subTab, setSubTab] = useState<string>(initialLocation.subTab);
  const primeraRuta = useRef(true);
  const tabMemory = useRef<Partial<Record<RouteId, string>>>({ [initialLocation.route]: initialLocation.subTab });
  const [dialogOpen, setDialogOpen] = useState(false);
  const [houseAdvanceId, setHouseAdvanceId] = useState<string | null>(null);
  const [dialogType, setDialogType] = useState<MovementType>("expense");
  /** El diálogo se abrió desde Por revisar para completar ese gasto. */
  const [completando, setCompletando] = useState(false);
  const [editing, setEditing] = useState<DisplayTx | null>(null);
  const [toast, setToast] = useState<Aviso | null>(null);
  /* Se abre en el último perfil. El selector queda sólo para cuando el último ya
     no se puede abrir (cambiar de perfil está en la foto); quien llega por una
     invitación ya eligió, así que va directo a la casa. */
  const [profileHubOpen, setProfileHubOpen] = useState(() => mustChooseProfile(snapshot.registry) && !takeInvitationToken() && !peekAviso()?.enterProfile);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [dialogDraft, setDialogDraft] = useState<MovementDraft | null>(null);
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
        if (target?.isConnected && !document.querySelector(".dialog-backdrop:not(.is-leaving)")) target.focus();
      });
    }
  }, []);
  const [expenseSearchRequest, setExpenseSearchRequest] = useState(0);
  const [movementsFilter, setMovementsFilter] = useState<MovementsFilter & { id: number }>();
  const [labHash, setLabHash] = useState(() => window.location.hash); // dev-only #lab kit route
  const openMovementRef = useRef<(type?: MovementType) => void>(() => {});

  const transactions = useMemo(() => displayTransactions(doc), [doc]);
  const categories = useMemo(() => displayCategories(doc), [doc]);
  const everyCategory = useMemo(() => displayCategoriesForReading(doc), [doc]);
  /* Las categorías con las que se clasifica un gasto de la casa viven en SU libro.
   * Va aquí arriba y no junto a `ownHousehold`, que es donde lo puse primero: allí
   * queda por debajo de tres `return` tempranos (captura, lab/data, lab), así que
   * el hook se ejecutaba en unos renders y no en otros y React tumbaba la app
   * entera con el error #300. Un hook no vive detrás de un return.
   *
   * Sólo categorías: ningún saldo ni cuenta ajena cruza, así que no abre nada
   * que ADR-0005 cierre. */
  const casaPropia = houseOf(snapshot.registry, snapshot.registry.activeProfileId);
  const sharedProfileForCategories = casaPropia?.id;
  const nombreDeLaCasa = casaPropia ? casaPropia.name.trim() || "La casa" : undefined;
  /* El abono acordado a la casa entra a TU proyección de caja (Inicio ›
     Calendario): el acuerdo vive en el libro compartido, la plata sale del tuyo. */
  const householdCashEvents = useMemo(
    /* Hasta los sueldos que pagan lo que se compre ahora con tarjeta. Cada
       pantalla recorta a su propia ventana. */
    () => (sharedProfileForCategories ? store.householdCashEvents(hoy, OUTLOOK_EVENT_DAYS, "PEN") : []),
    [sharedProfileForCategories, doc, hoy]
  );
  /* Plan del perfil personal (2026-09-26): lo disponible del ciclo, para
     repartirlo, y el sueldo de los ciclos que vienen contra la casa y los
     fijos. En la casa no aplica: no cobra sueldo. */
  const personalActive = snapshot.registry.profiles.find((profile) => profile.id === snapshot.registry.activeProfileId)?.kind !== "shared";
  /* Lo que se paga en dólares (el estado en US$ de la Visa Oro) también sale
     de la cuenta en soles: con un tipo de cambio declarado entra convertido,
     para que lo disponible no lo ignore (Gonzalo, 2026-09-26). */
  const outlookEventsOf = useCallback((book: ProfileDocument) => outlookEvents(book, hoy, householdCashEvents, "PEN"), [householdCashEvents, hoy]);
  const personalOutlookEvents = useMemo(() => (personalActive ? outlookEventsOf(doc) : householdCashEvents), [personalActive, doc, outlookEventsOf, householdCashEvents]);
  const personalOutlook = useMemo(() => (personalActive ? paydayOutlook(doc, hoy, "PEN", personalOutlookEvents) : null), [personalActive, doc, personalOutlookEvents, hoy]);
  const houseTransfer = useMemo(() => (personalActive ? store.houseTransfer(doc.profileId) : undefined), [personalActive, doc, snapshot.registry]);
  const personalCycle = useMemo(() => (personalOutlook ? personalCycleView(doc, personalOutlook) : null), [doc, personalOutlook]);
  const cyclesAhead = useCallback((count: number, /** Con este gasto encima, antes de guardarlo. */ expense?: PlannedExpense): UpcomingCycleRow[] => {
    if (!personalCycle) return [];
    const con = expense ? bookWithExpense(doc, expense) : { book: doc, house: undefined };
    const from = personalCycle.range.startDate;
    return upcomingCycles(con.book, {
      salaryRules: salaryRulesOf(doc, "PEN", todayISO()),
      from, today: todayISO(),
      shares: sharedProfileForCategories ? store.householdShareByCycle(personalCycle.range.monthKey, count, "PEN", todayISO(), con.house) : [],
      count,
      groups: groupPlan(spendDoc, financialMonthKeyOf(todayISO(), doc.preferences.startDayOfMonth ?? 1), "PEN")
    });
  }, [doc, spendDoc, personalCycle, sharedProfileForCategories, hoy]);
  // Desde el ciclo en curso: seis ciclos, del que vives al que viene.
  const cycleRows = useMemo(() => cyclesAhead(6), [cyclesAhead]);
  /* Avisos: con cada cambio del libro (y al encenderlos) se recalcula la agenda
     y se entrega lo que ya toca. Sólo en un libro personal: la casa no cobra
     sueldo ni tiene tarjetas propias. */
  useAvisosDelServidor();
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
    const reminders = buildReminders(doc, today, "PEN", householdCashEvents, doc.preferences.dueReminderDays ?? 3);
    // Los pagos los avisa el servidor: aquí queda sólo lo demás, para no repetirlos.
    void syncReminders(avisosPorServidor() ? reminders.filter((reminder) => !reminder.pago) : reminders, today);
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
  /* Las del diálogo: al corregir entran las que el movimiento ya usa aunque estén archivadas. */
  const dialogCategories = useMemo(() => (editing ? displayCategories(doc, categoriasQueUsa(editing)) : categories), [doc, editing, categories]);
  const editingAccountId = editing?.accountId;
  const editingTransfer = editing?.transferEdit;
  const editingCardId = editing?.cardId;
  const accountOpts = useMemo<LedgerOption[]>(() => accountOptions(doc, { accountId: editingAccountId, transferEdit: editingTransfer }), [doc, editingAccountId, editingTransfer]);
  const fixedIncomeSources = useMemo(() => fuentesDeIngresoFijo(doc), [doc]);
  /* Las categorías de gasto que más usas en los últimos cuatro meses, para el registro rápido. */
  const frequentCategoryIds = useMemo(() => categoriasFrecuentes(doc.movements, addMonths(todayISO(), -4)), [doc.movements]);
  const usedNames = useMemo(() => nombresUsados(doc.movements), [doc.movements]);
  /* La hora se lee al abrir el formulario: con él abierto, nada cambia de lugar. */
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const horaAlAbrir = useMemo(() => nowTimeHM(), [dialogOpen]);
  const repetidos = useMemo(() => gastosQueRepites(doc, todayISO(), horaAlAbrir), [doc, horaAlAbrir]);
  /* Con qué pagas más y a qué cuenta te entra más, en los mismos 120 días: ordena la fila de la forma de pago. */
  const frequentPayments = useMemo(() => {
    const since = addMonths(todayISO(), -4);
    return { expense: frequentPaymentKeys(doc.movements, "expense", since), income: frequentPaymentKeys(doc.movements, "income", since) };
  }, [doc.movements]);
  const instrumentOpts = useMemo(() => instrumentOptions(doc), [doc]);
  const cardOpts = useMemo<LedgerOption[]>(() => cardOptions(doc, { cardId: editingCardId }), [doc, editingCardId]);
  const startDayOfMonth = doc.preferences.startDayOfMonth ?? 1;
  const [monthKey, setMonthKey] = useState(() => financialMonthKeyOf(todayISO(), startDayOfMonth));
  /* U8.6: cuando cambia el día en que abre el ciclo —desde Ajustes, desde la
     casa o por sync—, el mes visible pasa al ciclo de hoy con el día nuevo. */
  const diaVisto = useRef(startDayOfMonth);
  useEffect(() => {
    const anterior = diaVisto.current;
    if (anterior === startDayOfMonth) return;
    diaVisto.current = startDayOfMonth;
    setMonthKey((actual) => mesTrasCambioDeDia(actual, anterior, startDayOfMonth, todayISO()));
  }, [startDayOfMonth]);
  /* Al volver en otro ciclo, quien miraba el ciclo en curso pasa al nuevo. Un mes
     elegido a mano no se toca. */
  const hoyVisto = useRef(hoy);
  useEffect(() => {
    const cambio = cambioDeCiclo(monthKey, hoyVisto.current, hoy, startDayOfMonth);
    hoyVisto.current = hoy;
    if (!cambio) return;
    setMonthKey(cambio.nuevo);
    const aviso: Aviso = {
      message: `Ciclo de ${monthName(cambio.nuevo)}, desde el ${dayMonthLabel(financialMonthRange(cambio.nuevo, startDayOfMonth).startDate)}`, tone: "info", ms: 8000,
      action: { label: `Ver ${monthName(cambio.anterior)}`, run: () => { setToast(null); setMonthKey(cambio.anterior); } }
    };
    // Un «Deshacer» a la vista no se reemplaza: el encabezado ya muestra el ciclo nuevo.
    setToast((actual) => (actual?.action?.label === "Deshacer" ? actual : aviso));
  }, [hoy, monthKey, startDayOfMonth]);
  /* Cada grupo contra su plan en el ciclo de HOY: lo leen el registro y
     Simular un gasto. Sólo el perfil personal reparte por grupo. */
  const groupPulse = useMemo(() => {
    if (snapshot.registry.profiles.find((profile) => profile.id === snapshot.registry.activeProfileId)?.kind === "shared") return undefined;
    const todayKey = financialMonthKeyOf(hoy, startDayOfMonth);
    return new Map(cyclePlan(spendDoc, todayKey, personalCycle, "PEN", hoy).groups.map((group) => [group.id, { amountMinor: groupAmount(group), spentMinor: group.spentMinor, pendingFixedMinor: group.pendingFixedMinor, name: group.name, emoji: group.emoji, colorRole: group.colorRole }]));
  }, [spendDoc, startDayOfMonth, snapshot.registry, hoy, personalCycle]);

  /* «Después de este gasto», en el registro: el límite de la categoría y lo
     disponible, con el gasto que se está escribiendo encima. */
  const limits = useMemo(() => (personalActive ? limitUses(spendDoc, "PEN", hoy) : []), [personalActive, spendDoc, hoy]);
  const previewExpense = useCallback((expense: PlannedExpense) => afterExpense({ doc, view: personalCycle, limits, groups: groupPulse, today: hoy, cycleOf: (book, house) => personalCycleView(book, paydayOutlook(book, hoy, "PEN",
    house ? outlookEvents(book, hoy, store.householdCashEvents(hoy, OUTLOOK_EVENT_DAYS, "PEN", house), "PEN") : outlookEventsOf(book))) }, expense), [doc, personalCycle, limits, groupPulse, outlookEventsOf, hoy]);

  /* La franja sobre «Guardar gasto». En tu perfil, una compra de la casa se lee
     contra el libro compartido; en el de la casa, contra el abierto. */
  const lecturaDelGasto = useMemo(() => {
    const shared = snapshot.registry.profiles.find((profile) => profile.id === (personalActive ? sharedProfileForCategories : snapshot.registry.activeProfileId));
    const members = [...new Set(shared?.linkedProfileIds ?? [])];
    const compras = personalActive && shared ? comprasDeLaCasa(doc) : undefined;
    return {
      franja: (gasto: GastoEnCurso, descartados: ReadonlySet<string>) => franjaDelGasto(doc, gasto, hoy, descartados),
      enCasa: shared?.kind === "shared" ? (gasto: GastoEnCurso) => {
        if (personalActive && !gasto.forHousehold) return null;
        const casa = personalActive ? store.documentOf(shared.id) : doc;
        return casa ? efectoEnCasa(casa, members, gasto, hoy) : null;
      } : undefined,
      comprasDeLaCasa: (nombre: string) => compras?.get(claveDeCompra(nombre)) ?? 0
    };
  }, [doc, snapshot.registry, personalActive, sharedProfileForCategories, hoy]);

  /* Lo que llega del iPhone también puede ser de la casa o a medias. */
  const casaPorAnotar = useMemo(() => {
    const casa = personalActive && sharedProfileForCategories ? householdOf(snapshot.registry) : undefined;
    const libro = casa && store.documentOf(casa.id);
    if (!casa || !libro || !householdCategoryOptions) return undefined;
    const demas = casa.members.filter((member) => member.id !== doc.profileId);
    return { id: casa.id, name: casa.name, doc: libro, categories: householdCategoryOptions, otro: casa.members.length === 2 && demas.length === 1 ? demas[0]!.name : undefined };
  }, [personalActive, sharedProfileForCategories, snapshot.registry, householdCategoryOptions, doc.profileId]);

  /* La misma propuesta que «Por anotar» y los pagos fijos, leída del libro donde
     se clasifica: un gasto de la casa, con lo que registraron en ella. */
  const sugerirSubcategoria = useCallback((texto: string, type: "income" | "expense", enLaCasa: boolean) => {
    const libro = enLaCasa && sharedProfileForCategories ? store.documentOf(sharedProfileForCategories) : doc;
    if (!libro) return undefined;
    if (type === "income") {
      const regla = categoryRuleFor(libro, texto, type);
      return regla && { categoryId: regla.categoryId, porque: `Regla "${regla.match}"` };
    }
    const propuesta = proponerSubcategoria(libro, texto, hoy);
    return propuesta && {
      categoryId: propuesta.categoryId,
      porque: propuesta.porque === "regla" ? `Regla "${propuesta.regla}"` : propuesta.porque === "historial" ? "Últimos registros" : "Comercio conocido"
    };
  }, [doc, sharedProfileForCategories, hoy]);

  const queryState = new URLSearchParams(window.location.search).get("state");
  const primerosPasos = usePrimerosPasos(doc, personalActive && route === "overview" && queryState == null, Boolean(takeInvitationToken() || peekAviso()?.enterProfile));
  const casaDeLaGuia = useMemo((): CasaEnLaGuia | undefined => {
    const libro = primerosPasos === "guia" && sharedProfileForCategories ? store.documentOf(sharedProfileForCategories) : null;
    if (!libro || !nombreDeLaCasa) return undefined;
    const aporte = householdCashEvents.find((event) => event.kind === "houseContribution");
    return { nombre: nombreDeLaCasa, fijos: houseFixedExpenses(libro, hoy), aporte: aporte && { fecha: aporte.dueOn ?? aporte.date, montoMinor: aporte.amountMinor, moneda: "PEN" } };
  }, [primerosPasos, sharedProfileForCategories, nombreDeLaCasa, householdCashEvents, hoy]);
  // Flow views share the selected financial month and never treat future days as actuals.
  const selectedPeriod = useMemo(() => financialMonthRange(monthKey, startDayOfMonth), [monthKey, startDayOfMonth]);
  const monthTransactions = useMemo(() => transactions.filter((transaction) => isWithinRange(transaction.date, selectedPeriod)), [transactions, selectedPeriod]);
  /* Movimientos › Todos sí muestra las transferencias; los totales y las demás
     pantallas siguen leyendo sólo gastos e ingresos. */
  const ledgerRows = useMemo(() => (personalActive ? displayTransactions(doc, { transfers: true }) : transactions), [doc, personalActive, transactions]);
  const visibleTransactions = queryState === "empty" ? [] : monthTransactions;
  const isLoading = queryState === "loading";
  /* Ajustes › Avisos: al abrir la app, UNA vez, si un gasto fijo o el abono a
     la casa vence dentro de lo pedido (o quedó sin registrar), un aviso lo
     dice. Con la app cerrada avisa el servidor, a quien lo activó (ADR-0015). */
  const reminderShown = useRef(false);
  const navigateRef = useRef<(id: RouteId, tab?: string) => void>(() => {});
  /* Los pagos por vencer de hoy, y el aviso corto que espera a que se cierren. */
  const [dueAlerts, setDueAlerts] = useState<{ items: DebtAlert[]; after: Aviso | null } | null>(null);
  const [debtToPay, setDebtToPay] = useState<{ kind: "card" | "loan"; id: string } | undefined>();
  const payDebtRef = useRef<(alert: Pick<DebtAlert, "kind" | "id">) => void>(() => {});
  payDebtRef.current = (alert) => { setDebtToPay({ kind: alert.kind, id: alert.id }); navigateRef.current("tarjetas", alert.kind === "loan" ? "prestamos" : "tarjetas"); };
  useEffect(() => { if (route !== "tarjetas") setDebtToPay(undefined); }, [route]);
  useEffect(() => {
    if (reminderShown.current || isLoading) return;
    reminderShown.current = true;
    const today = todayISO();
    const days = doc.preferences.dueReminderDays ?? 3;
    const shared = snapshot.registry.profiles.find((profile) => profile.id === snapshot.registry.activeProfileId)?.kind === "shared";
    const debts = debtAlerts(doc, today, days);
    const asItem = (alert: DebtAlert) => ({ label: alert.name, dueOn: alert.date, amountMinor: alert.amounts[0]!.amountMinor, amountLabel: alertAmount(alert), partlyPaid: alert.partlyPaid, kind: alert.kind === "loan" ? "prestamo" as const : "tarjeta" as const });
    // Dos veces por pago: al empezar la anticipación y el día en que vence.
    const due = unseenAlerts(debts.due);
    /* Varios pagos por vencer entran en una hoja, salvo que ya haya otra abierta. */
    const inSheet = due.length > 1 && !document.querySelector('[role="dialog"], [role="alertdialog"]');
    // Lo que la casa te DEVUELVE no vence: no es un pago que avisar.
    const items = reminderItems(upcomingDues(doc, today, Math.max(days, 0)), householdCashEvents.filter((event) => event.kind !== "income"), today, days, debts.late.map(asItem), inSheet ? [] : due.map(asItem));
    const message = reminderMessage(items, today, (minor) => formatMoney(minor, "PEN"), dayMonthLabel);
    /* Corto y con a dónde ir: tapaba media pantalla con seis renglones y no
       había qué tocar. Se va solo, porque Próximos lo sigue diciendo. */
    const only = items.length === 1 && due.length === 1 && !inSheet ? due[0]! : undefined;
    const notice: Aviso | null = message ? { message, tone: "info", ms: 8000, action: only
      ? { label: "Pagar", run: () => { setToast(null); payDebtRef.current(only); } }
      : { label: "Ver", run: () => { setToast(null); navigateRef.current("plan", shared ? "ciclo" : "proximos"); } } } : null;
    markAlertsSeen(due);
    if (inSheet) setDueAlerts({ items: due, after: notice });
    else if (notice) setToast(notice);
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
  const material = useMaterial();
  const savePreference = useCallback(<K extends keyof Omit<ProfileDocument["preferences"], "updatedAt">>(key: K, value: ProfileDocument["preferences"][K]) => {
    const saved = store.setPreference(key, value);
    if (!saved) setToast({ message: store.getSnapshot().notice?.message ?? "No se pudo guardar la preferencia.", tone: "error" });
    return saved;
  }, []);
  const setDueReminderDays = useCallback((value: number) => savePreference("dueReminderDays", value), [savePreference]);
  const setTheme = useCallback((value: "light" | "dark" | undefined) => savePreference("theme", value), [savePreference]);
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
  /* El mes visible se recalcula en el efecto de abajo, que atrapa el cambio
     venga de Ajustes, de la casa o del otro teléfono (U8.6). */
  const setStartDayOfMonth = useCallback((value: number) => {
    savePreference("startDayOfMonth", value);
  }, [savePreference]);
  // Rail collapse is device-local UI chrome (not synced) — a deliberate toggle, not hover.
  /* Con el almacenamiento bloqueado (ventana privada de Safari, sitio sin
     permiso) `getItem` LANZA, y dentro del `useState` inicial eso tumbaba la app
     entera hasta el ErrorBoundary. La barra lateral es un adorno: sin almacén,
     arranca expandida. */
  const [railCollapsed, setRailCollapsed] = useState(() => {
    try { return localStorage.getItem("ft.rail-collapsed") === "1"; } catch { return false; }
  });
  /* Tableta en vertical (iPad, 761-1100 px): el riel completo se comía un
     cuarto de la pantalla y dejaba el contenido en columnas de 270 px. Ahí
     el riel arranca plegado (sólo íconos) y el botón lo abre para esta
     visita, sin tocar la preferencia guardada del escritorio. */
  const esTableta = useCoincide(TABLETA_VERTICAL);
  const esTelefono = useCoincide(NAVEGACION_DE_TELEFONO);
  const [railTableta, setRailTableta] = useState(false);
  const railEfectivo = esTableta ? !railTableta : railCollapsed;
  const toggleRail = useCallback(() => esTableta ? setRailTableta((v) => !v) : setRailCollapsed((v) => {
    const next = !v;
    try {
      localStorage.setItem("ft.rail-collapsed", next ? "1" : "0");
      return next;
    } catch {
      setToast({ message: "No se pudo guardar el estado de la barra lateral.", tone: "error" });
      return v;
    }
  }), [esTableta]);

  /* Antes de medir nada: escribir en <html> después de medir obliga a recalcular
     toda la página otra vez (ver lib/raiz.ts). */
  useInsertionEffect(() => { document.documentElement.dataset.motion = motion ? "on" : "off"; }, [motion]);
  useInsertionEffect(() => { document.documentElement.dataset.density = compact ? "compact" : "comfortable"; }, [compact]);
  useInsertionEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => {
    /* Para que la próxima apertura ya empiece en este tema (public/apertura.js). */
    try { localStorage.setItem("flowtracker.tema", theme); } catch { /* sin almacenamiento */ }
    /* La franja de la barra de estado. Instalada en la pantalla de inicio, el
       sistema pinta esa franja con `theme-color`, que estaba escrito a mano en
       el HTML con el color claro: en tema oscuro quedaba una banda clara
       encima de una app oscura. El tema es una preferencia de la APP, no del
       sistema, así que una meta con `media` no bastaría: hay que seguir a lo
       que la app tiene puesto. */
    const meta = document.querySelector('meta[name="theme-color"]');
    /* Con el vidrio el lienzo es piedra y grafito, no crema: la franja sigue
       al material (investigación 2: quedaba una banda crema sobre la piedra). */
    const conVidrio = material !== "actual";
    if (meta) meta.setAttribute("content", theme === "dark" ? (conVidrio ? "#0F0F0E" : "#14161A") : (conVidrio ? "#E8E6E0" : "#F3EBD7"));
  }, [theme, material]);

  /* Con muchas pestañas (Análisis) la franja del teléfono se desplaza de lado:
     la pestaña elegida se centra para que no quede fuera de la vista. También al
     cambiar de ancho: tras girar el teléfono y volver, quedaba corrida. */
  useEffect(() => {
    const strip = document.querySelector<HTMLElement>(".main-content > .compact-subtabs");
    const current = strip?.querySelector<HTMLElement>(".current, [aria-selected=\"true\"]");
    if (!strip || !current) return;
    const center = () => {
      if (strip.scrollWidth > strip.clientWidth) strip.scrollLeft = current.offsetLeft - (strip.clientWidth - current.offsetWidth) / 2;
    };
    center();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(center);
    observer.observe(strip);
    observer.observe(current);
    return () => observer.disconnect();
  }, [route, subTab]);

  /* Borde de desplazamiento (vidrio): marca cuándo las pestañas del teléfono
     ya se pegaron bajo la cabecera, para desvanecer lo que pasa por detrás. */
  useEffect(() => {
    const root = document.documentElement;
    let frame = 0;
    const check = () => {
      frame = 0;
      const tabs = document.querySelector<HTMLElement>(".main-content > .compact-subtabs");
      const stuck = tabs
        ? window.scrollY > 0 && tabs.getBoundingClientRect().top <= parseFloat(getComputedStyle(tabs).top) + 1
        : window.scrollY > 4;
      if (stuck) root.dataset.bordeScroll = "";
      else delete root.dataset.bordeScroll;
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(check); };
    window.addEventListener("scroll", onScroll, { passive: true });
    check();
    return () => { window.removeEventListener("scroll", onScroll); if (frame) cancelAnimationFrame(frame); };
  }, []);

  useEffect(() => {
    const onHash = () => {
      setLabHash(window.location.hash);
      if (window.location.hash.startsWith("#lab") || window.location.hash.startsWith("#captura")) return;
      /* «#registrar»: el atajo del iPhone (o del ícono en Android) abre directo
         el formulario corto de gasto, sobre Inicio. */
      if (window.location.hash === "#registrar") {
        const home = parseNavigationHash("");
        window.history.replaceState(null, "", home.canonicalHash);
        setRoute(home.route);
        setSubTab(home.subTab);
        window.requestAnimationFrame(() => openMovementRef.current("expense"));
        return;
      }
      const location = parseNavigationHash(window.location.hash);
      const aplicar = () => {
        setRoute(location.route);
        setSubTab(location.subTab);
      };
      /* Microinteracciones P1 (aprobada 2026-12-12): cambiar de pestaña funde
         el contenido. Sólo se anima el área principal; el riel, la barra y el
         «+» quedan quietos y vivos (ver `conTransicion`). */
      if (primeraRuta.current) { primeraRuta.current = false; aplicar(); }
      else conTransicion(() => flushSync(aplicar));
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
    /* Con `replace`, no con `hash =`: el redirect reemplaza la entrada que no
       se podía mostrar. Empujar una nueva dejaba el botón Atrás atrapado —volvía
       a la ruta vedada y ésta volvía a redirigir (E11). */
    if (shared && !isSharedDestination(route)) {
      window.location.replace(serializeNavigation(SHARED_HOME, tabMemory.current[SHARED_HOME]));
      return;
    }
    if (!shared && SHARED_PROFILE_ROUTES.includes(route)) {
      window.location.replace(serializeNavigation("overview", tabMemory.current.overview));
    }
  }, [route, snapshot.registry]);

  /* La cabecera y las tarjetas terminan en la misma línea también donde la
     barra de desplazamiento ocupa sitio (Windows, Mac con ratón). Se mide con
     una caja de prueba para no depender de qué ruta está montada. */
  useEffect(() => {
    document.documentElement.style.setProperty("--barra-ancho", `${anchoDeBarra()}px`);
  }, []);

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
        if (document.querySelector(".dialog-backdrop:not(.is-leaving)")) return;
        handleCommandOpenChange(!cmdOpenRef.current);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleCommandOpenChange]);

  useEffect(() => {
  }, []);

  /* El aviso anterior no se retira: espera a que se cierre el formulario
     (AvisoDeLaApp), y «Deshacer» sigue ahí. */
  const openMovement = useCallback((type: MovementType = "expense") => {
    setEditing(null);
    setCompletando(false);
    setDialogDraft(null);
    setDialogType(type);
    setDialogOpen(true);
  }, []);
  openMovementRef.current = openMovement;

  /* Desde el libro de la casa: el gasto que alguien pagó con plata suya se
     registra en SU perfil (ADR-0009). Se cambia de perfil y se abre ahí el
     gasto con «Sí, es de la casa» ya encendido. El diálogo se reabre en el
     cuadro siguiente para que arranque de cero con los datos del otro libro. */
  /* A quién ya se le cobró algo, para sugerirlo al escribir: «Rocco» una vez, no
     «Rocco», «rocco» y «Rocco » como tres personas en Por cobrar. */
  const receivableNames = useMemo(() => {
    const seen = new Map<string, string>();
    for (const m of doc.movements) {
      const name = m.kind === "expense" && m.deletedAt == null ? m.owedBy?.trim() : undefined;
      if (name && !seen.has(name.toLocaleLowerCase("es-PE"))) seen.set(name.toLocaleLowerCase("es-PE"), name);
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b, "es"));
  }, [doc]);

  const editMovement = useCallback((transaction: DisplayTx) => {
    // A household leg is one third of a single act that spans two books. Opening it in
    // the ordinary dialog would let somebody change this side alone and leave the
    // house's side saying something else. Un adelanto abre su propia ventana, que
    // edita las tres piernas (2026-10-03); un abono se corrige en Aportes.
    const current = store.getSnapshot().document;
    const movement = current.movements.find((candidate) => candidate.id === transaction.id);
    if (movement && isHouseAdvanceLeg(current, movement)) {
      const enCuotas = movement.kind === "expense" && (movement.installments || movement.householdSpread || (movement.splits?.length ?? 0) > 0);
      if (enCuotas) { setToast({ message: "Este gasto de la casa va en cuotas o repartido: elimínalo y vuelve a registrarlo.", tone: "info" }); return; }
      setHouseAdvanceId(movement.id); return;
    }
    if (transaction.type === "household") return;
    if (transaction.type === "transfer" && !transaction.transferEdit) return;
    setCompletando(false);
    setEditing(transaction);
    setDialogType(transaction.type === "income" ? "income" : "expense");
    setDialogOpen(true);
  }, []);

  /* «Completar» desde Por revisar: abrir el gasto, ponerle lo que falta y
     guardarlo ES revisarlo. Pedía además volver a la lista y tocar «Listo». */
  const completeMovement = useCallback((transaction: DisplayTx) => {
    editMovement(transaction);
    setCompletando(true);
  }, [editMovement]);

  const closeMovement = useCallback(() => {
    setDialogOpen(false);
    setEditing(null);
  }, []);

  const closeProfileHub = useCallback(() => setProfileHubOpen(false), []);
  /* Cambiar de perfil desde la foto: lo nuevo entra con la misma animación que
     un cambio de sección, y si no se puede abrir, se dice. */
  const openProfile = useCallback((id: string) => {
    let opened = false;
    conTransicion(() => flushSync(() => {
      opened = store.switchProfile(id);
      if (!opened) return;
      /* La ruta que no existe en ese perfil cambia en el MISMO dibujo. Si se
         corrige después, se dibuja dos veces la pantalla. */
      const { registry } = store.getSnapshot();
      const compartido = registry.profiles.find((profile) => profile.id === registry.activeProfileId)?.kind === "shared";
      const actual = parseNavigationHash(window.location.hash).route;
      const destino = compartido
        ? (isSharedDestination(actual) ? null : SHARED_HOME)
        : (SHARED_PROFILE_ROUTES.includes(actual) ? "overview" as const : null);
      if (!destino) return;
      const location = parseNavigationHash(serializeNavigation(destino, tabMemory.current[destino]));
      window.history.replaceState(null, "", location.canonicalHash);
      setLabHash(location.canonicalHash);
      setRoute(location.route);
      setSubTab(location.subTab);
      tabMemory.current[location.route] = location.subTab;
    }));
    if (!opened) setToast({ message: store.getSnapshot().notice?.message ?? "No se pudo abrir ese perfil.", tone: "error" });
  }, []);

  /* El «Deshacer» de un aviso deshace SU acción: guarda la marca de lo que
     acaba de pasar y sólo actúa si sigue siendo lo último. Antes deshacía lo
     que hubiera arriba —un «revisado», una fecha omitida— y el gasto que el
     aviso nombraba seguía ahí (E7). ⌘Z sigue siendo «lo más reciente». */
  /* Un voucher no vive en el libro: si guardar quitó alguno, vuelve al deshacer
     ese mismo guardado, desde el aviso o con ⌘Z. */
  const vouchersQuitados = useRef<{ token: number | null; rows: Promise<Attachment[]> } | null>(null);
  const quitarVouchers = useCallback((ids?: readonly string[]) => {
    if (ids?.length) vouchersQuitados.current = { token: store.undoToken(), rows: takeOutAttachments(ids) };
  }, []);
  const reponerVouchers = useCallback((token: number | null) => {
    const quitados = vouchersQuitados.current;
    if (!quitados || token == null || quitados.token !== token) return;
    vouchersQuitados.current = null;
    void quitados.rows.then(putAttachments);
  }, []);
  const deshacerAccion = useCallback(() => {
    const token = store.undoToken();
    return {
      token,
      label: "Deshacer",
      run: () => {
        const undone = store.undoIf(token);
        if (undone) reponerVouchers(token);
        setToast(undone
          ? { message: "Se deshizo." }
          : { message: store.getSnapshot().notice?.message ?? "No hay nada que deshacer.", tone: "info" as const });
        return undone;
      }
    };
  }, [reponerVouchers]);

  /* Con un cambio más reciente, el «Deshacer» del aviso anterior ya no puede actuar:
     se retira, para que no parezca el del cambio nuevo. */
  const undoable = store.undoToken();
  useEffect(() => {
    setToast((aviso) => (aviso?.action && aviso.action.token !== undefined && aviso.action.token !== store.undoToken() ? null : aviso));
  }, [undoable, toast]);

  /* Guardar desde la hoja de registro: se escribe YA, la hoja empieza a irse y
     recién después se recalculan las pantallas, en un solo dibujo. Si no se
     pudo escribir, la hoja se queda y dice por qué. */
  const guardarDesdeLaHoja = useCallback((escribir: () => boolean, aviso: () => string, conDeshacer = true): boolean => {
    if (!store.holdScreens(escribir)) { store.releaseScreens(); return false; }
    const action = conDeshacer ? deshacerAccion() : undefined;
    despuesDePintar(() => flushSync(() => {
      store.releaseScreens();
      setDialogOpen(false);
      setEditing(null);
      setToast({ message: aviso(), action });
    }));
    return true;
  }, [deshacerAccion]);

  useEffect(() => {
    const alAviso = () => {
      const aviso = takeAviso();
      if (!aviso) return;
      if (aviso.enterProfile) setProfileHubOpen(false);
      setToast({ message: aviso.message, ...(aviso.tone ? { tone: aviso.tone } : {}), ...(aviso.undo ? { action: deshacerAccion() } : {}), ...(aviso.onUndo ? { action: { label: "Deshacer", run: () => { aviso.onUndo!(); setToast({ message: "Se deshizo." }); return true; } } } : {}) });
    };
    alAviso();
    window.addEventListener(AVISO_EVENT, alAviso);
    return () => window.removeEventListener(AVISO_EVENT, alAviso);
  }, [deshacerAccion]);

  const submitMovement = useCallback((form: MovementForm) => {
    // A house expense paid with your own money is not an ordinary movement: it is one
    // act with three legs (ADR-0005 case 3), so it goes to its own writer.
    const registry = store.getSnapshot().registry;
    const active = registry.profiles.find((profile) => profile.id === registry.activeProfileId);
    /* Desde la casa paga la persona de este aparato, con un medio de su libro. */
    const household = active?.kind === "shared" ? { id: active.id, name: active.name.trim() || "la casa" } : householdOf(registry);
    const payerProfileId = active?.kind === "shared" ? deviceOwnerId(registry) : registry.activeProfileId;
    if (form.type === "expense" && form.forHousehold && household && payerProfileId) {
      const currency = active?.currency ?? "PEN";
      /* Un gasto ya guardado que pasa a la casa: las piernas nuevas lo reemplazan
         en el mismo acto, y sus vouchers van con él. */
      const original = editing ? store.getSnapshot().document.movements.find((movement) => movement.id === editing.id) : undefined;
      if (editing && !original) return "Ese gasto ya no existe. Pudo eliminarse en otro aparato.";
      const amountMinor = parseMoneyToMinor(form.amount, currency);
      if (amountMinor == null || amountMinor <= 0) return "Ingresa un monto mayor que cero.";
      /* La lavadora de la casa se paga en doce igual que cualquier compra.
         El plan se arma con la misma función que un gasto ordinario, contra
         la tarjeta de SU libro: es su banco el que reparte los cargos. */
      let planCuotas: Installments | undefined;
      if (form.paymentMethod === "credit") {
        const tarjeta = store.documentOf(payerProfileId)?.creditCards.find((card) => card.id === idDelMedioPropio(form.cardId));
        const planeado = installmentPlanOf(form, tarjeta, form.cardCurrency ?? tarjeta?.currency ?? currency);
        if (planeado && "error" in planeado) return planeado.error;
        planCuotas = planeado;
      }
      const advanced = guardarDesdeLaHoja(() => Boolean(store.addHouseholdAdvance({
        sharedProfileId: household.id,
        payerProfileId,
        amountMinor,
        date: form.date,
        time: form.time,
        note: form.description.trim() || undefined,
        sharedCategoryId: form.categoryId,
        behavior: form.behavior,
        split: form.splitMode === "custom" ? customSplit(form.splitAmounts, currency) : undefined,
        shareMedium: form.shareMedium,
        installments: planCuotas,
        instrument: form.paymentMethod === "credit"
          ? { method: "credit", cardId: idDelMedioPropio(form.cardId), cardCurrency: form.cardCurrency }
          // The instrument the person picked travels too. Without it the medium
          // resolves to the account behind it: «BCP» where they said «Yape», and the
          // private leg loses which rail the money actually took.
          : { method: "debit", accountId: idDelMedioPropio(form.accountId), instrumentId: form.instrumentId && idDelMedioPropio(form.instrumentId) },
        returnedTo: form.returnedTo,
        replaces: original ? { movementId: original.id, createdAt: original.createdAt } : undefined
      })), () => {
        if (original) return `Gasto registrado en ${household.name}.`;
        const house = store.documentOf(household.id);
        const members = registry.profiles.find((profile) => profile.id === household.id)?.linkedProfileIds ?? [];
        const next = house && !form.returnedTo ? nextDeposits(house, members, todayISO(), currency).find((entry) => entry.row.profileId === payerProfileId) : undefined;
        return `Gasto de ${household.name} guardado${enSubcategoria(store.householdCategories(household.id), form)}.${next?.row.dueOn ? ` Tu depósito del ${dayMonthLabel(next.row.dueOn)}: ${formatMoney(next.amountMinor, currency)}` : ""}`;
      });
      if (!advanced) return store.getSnapshot().notice?.message ?? "No se pudo guardar el gasto de la casa.";
      if (original) {
        const { document: libro } = store.getSnapshot();
        const nuevo = libro.movements[0]!.id;
        /* Copia y no traslado: «Deshacer» devuelve el gasto con lo suyo. */
        void copyAttachments(libro.profileId, [original.id], nuevo, form.removedVouchers)
          .then((copied) => { if (!copied) despuesDePintar(() => setToast({ message: "El gasto se guardó, pero su voucher no se copió.", tone: "error" })); });
      }
      return null;
    }
    const input = buildMovementInput(form, doc, editing?.id);
    if ("error" in input) return input.error;
    const revisado = Boolean(editing && completando);
    const ok = guardarDesdeLaHoja(() => editing ? store.editMovement(editing.id, revisado && input.kind === "expense" ? { ...input, reviewedAt: Date.now() } : input) : store.addMovement(input, { returnedTo: form.returnedTo }), () => {
      /* El aviso del 80 %: se dice al cruzarlo, no cada vez. */
      const saved = store.getSnapshot().document;
      const crossed = personalActive && form.type === "expense" ? limitsCrossed(limits, limitUses(saved.preferences.combinedCurrencyView !== false && saved.preferences.manualFxRate ? convertDocumentTo(saved, "PEN") ?? saved : saved, "PEN", todayISO()))[0] : undefined;
      const limitText = crossed ? ` ${limitMessage(crossed, (minor) => formatMoney(minor, "PEN"))}` : "";
      return (editing
        ? revisado ? "Gasto completo y revisado." : "Movimiento actualizado."
        /* Con otra fecha puede no salir en la lista que se está viendo: se dice. */
        : `${form.type === "income" ? "Ingreso" : "Gasto"} guardado${form.type === "expense" ? enSubcategoria(saved.categories, form) : ""}${form.date === todayISO() ? "" : ` con fecha ${sinPuntoFinal(dayMonthLabel(form.date))}`}.`) + (editing ? avisoDeArchivadas(doc, saved) : "") + limitText;
    });
    if (ok) quitarVouchers(form.removedVouchers);
    return ok ? null : store.getSnapshot().notice?.message ?? "No se pudo guardar el movimiento.";
  }, [doc, editing, quitarVouchers, completando, guardarDesdeLaHoja, personalActive, limits]);

  /* Deshacer es uno solo para toda la app: lo que el store guardó como último
     acto —un gasto guardado, una edición, varios recategorizados, una regla
     borrada— vuelve con el mismo gesto (el botón del aviso o ⌘Z / Ctrl+Z). */
  const undoLast = useCallback(() => {
    const token = store.undoToken();
    const undone = store.undo();
    if (undone) reponerVouchers(token);
    setToast(undone
      ? { message: "Se deshizo el último cambio." }
      : { message: store.getSnapshot().notice?.message ?? "No hay nada que deshacer.", tone: "info" });
    return undone;
  }, [reponerVouchers]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "z") return;
      /* Dentro de un campo, ⌘Z es del campo: deshace lo tecleado, no el libro. Con una
         hoja abierta, deshacía un registro que no estaba a la vista. */
      if (tecladoOcupado(e.target)) return;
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
      ? { message: `${result.changed} ${result.changed === 1 ? "movimiento cambió" : "movimientos cambiaron"} de subcategoría${result.skipped ? `. ${result.skipped} no se ${result.skipped === 1 ? "modificó" : "modificaron"}: repartidos, de la casa o ingresos` : ""}.`, action: deshacerAccion() }
      : { message: store.getSnapshot().notice?.message ?? "No se pudo cambiar la subcategoría.", tone: "error" });
    return Boolean(result);
  }, [deshacerAccion]);

  const bulkTag = useCallback((ids: string[], tag: string) => {
    const result = store.tagMovements(ids, tag);
    setToast(result
      ? { message: `${result.changed} ${result.changed === 1 ? "movimiento etiquetado" : "movimientos etiquetados"}.`, action: deshacerAccion() }
      : { message: store.getSnapshot().notice?.message ?? "No se pudo etiquetar.", tone: "error" });
    return Boolean(result);
  }, [deshacerAccion]);

  const bulkMerge = useCallback((ids: string[], note: string) => {
    const profileId = store.getSnapshot().document.profileId;
    const result = store.mergeMovements(ids, note);
    /* Se copian, no se mudan: al deshacer, cada gasto vuelve con la suya. */
    if (result) void copyAttachments(profileId, ids, result.id).then((copied) => {
      if (!copied) setToast({ message: "Gastos fusionados. No se pudieron copiar los vouchers: están en los gastos originales, y \"Deshacer\" los devuelve.", action: deshacerAccion() });
    });
    setToast(result
      ? { message: `${result.merged} gastos fusionados en uno.`, action: deshacerAccion() }
      : { message: store.getSnapshot().notice?.message ?? "No se pudieron fusionar.", tone: "error" });
    return Boolean(result);
  }, [deshacerAccion]);

  const bulkDelete = useCallback((ids: string[]) => {
    const antes = store.getSnapshot().document;
    const result = store.removeMovements(ids);
    setToast(result
      ? { message: `${result.changed} ${result.changed === 1 ? "movimiento eliminado" : "movimientos eliminados"}${result.skipped ? `. ${result.skipped} de la casa o con reembolsos se eliminan uno por uno` : ""}.${avisoDeArchivadas(antes, store.getSnapshot().document)}`, action: deshacerAccion() }
      : { message: store.getSnapshot().notice?.message ?? "No se pudieron eliminar.", tone: "error" });
    return Boolean(result);
  }, [deshacerAccion]);

  const deleteMovement = useCallback((id: string) => {
    const antes = store.getSnapshot().document;
    const removed = store.removeMovement(id);
    setToast(removed
      ? { message: `Movimiento eliminado.${avisoDeArchivadas(antes, store.getSnapshot().document)}`, action: deshacerAccion() }
      : { message: store.getSnapshot().notice?.message ?? "No se pudo eliminar el movimiento.", tone: "error" });
    return removed;
  }, [deshacerAccion]);

  const submitTransfer = useCallback((form: TransferForm) => {
    const input = {
      kind: "transfer" as const, amountMinor: form.amountMinor, amountToMinor: form.amountToMinor, date: form.date, time: form.time, note: form.note,
      from: { kind: "account" as const, id: form.fromId }, to: { kind: "account" as const, id: form.toId }
    };
    const casa = editing ? undefined : store.houseTransfer(store.getSnapshot().document.profileId);
    const devolucion = casa && form.fromId === casa.account.id;
    const aporte = casa && form.toId === casa.account.id;
    const gasto = devolucion ? casa.returns.find((item) => item.linkId === form.returnOf) : undefined;
    const ok = guardarDesdeLaHoja(() => Boolean(editing ? store.editMovement(editing.id, input)
      : devolucion ? store.addHouseholdSettlement({ sharedProfileId: casa.houseId, memberProfileId: store.getSnapshot().document.profileId, amountMinor: form.amountMinor, date: form.date,
        note: form.note ?? (gasto ? `Devolución de ${gasto.label}` : `Devolución de ${casa.houseName}`), target: { kind: "account", id: form.toId }, returnOf: gasto?.linkId })
      : aporte ? store.addContribution({ amountMinor: form.amountMinor, date: form.date, fromAccountId: form.fromId, toProfileId: casa.houseId, toAccountId: casa.account.id, note: form.note ?? `Aporte a ${enFrase(casa.houseName)}` })
      : store.addMovement(input)),
    () => editing ? "Transferencia actualizada." : devolucion ? "Devolución registrada en tu perfil y en la casa." : aporte ? "Aporte registrado en tu perfil y en la casa." : "Transferencia guardada.");
    return ok ? null : store.getSnapshot().notice?.message ?? "No se pudo guardar la transferencia.";
  }, [editing, guardarDesdeLaHoja]);

  /* Los propios y los que pagó para la casa, que devuelve la cuenta común. */
  const reembolsables = useMemo(() => {
    if (!dialogOpen || editing) return undefined;
    const deLaCasa = (houseTransfer?.returns ?? []).map((item): Refundable => ({ movementId: `casa:${item.linkId}`, date: item.date, currency: houseTransfer!.account.currency, leftMinor: item.amountMinor,
      house: { linkId: item.linkId, label: item.label, emoji: item.emoji, paidWith: item.paidWith, accountId: item.accountId } }));
    return { doc, items: [...refundables(doc, todayISO()), ...deLaCasa].sort((a, b) => compareISO(b.date, a.date)) };
  }, [dialogOpen, editing, doc, houseTransfer]);
  const submitRefund = useCallback((form: RefundForm) => {
    const { movementId, returnOf, ...input } = form;
    const casa = returnOf ? store.houseTransfer(store.getSnapshot().document.profileId) : undefined;
    if (returnOf) {
      const gasto = casa?.returns.find((item) => item.linkId === returnOf);
      if (!casa || !gasto || !input.accountId) return "Ese gasto ya no está pendiente de devolución.";
      return guardarDesdeLaHoja(() => store.addHouseholdSettlement({ sharedProfileId: casa.houseId, memberProfileId: store.getSnapshot().document.profileId, amountMinor: input.amountMinor, date: input.date,
        note: input.note ?? `Devolución de ${gasto.label}`, target: { kind: "account", id: input.accountId! }, returnOf }), () => "Reembolso registrado en tu perfil y en la casa.")
        ? null : store.getSnapshot().notice?.message ?? "No se pudo guardar el reembolso.";
    }
    return guardarDesdeLaHoja(() => store.registerRefund(movementId, input), () => input.noticeTo ? "Reembolso guardado y aviso enviado." : "Reembolso guardado.")
      ? null : store.getSnapshot().notice?.message ?? "No se pudo guardar el reembolso.";
  }, [guardarDesdeLaHoja]);

  const exportBackup = useCallback(() => {
    const backup = { schema: "flowtracker.local-backup", schemaVersion: 3, exportedAt: new Date().toISOString(), data: doc };
    descargarArchivo(`${JSON.stringify(backup, null, 2)}\n`, "flowtracker-respaldo.json", "application/json");
    markBackup();
  }, [doc]);

  /* Mudarse de navegador necesita los TRES perfiles y cómo se enlazan, no sólo
     el abierto. Los dos actos ya vivían en el store, probados, y no tenían
     botón: sin ellos, abrir la URL publicada obligaba a rehacer los perfiles a
     mano y la casa llegaba sin sus integrantes. */
  const exportEverything = useCallback(() => {
    const texto = `${JSON.stringify(store.exportEverything(), null, 2)}\n`;
    descargarArchivo(texto, "flowtracker-todos-los-perfiles.json", "application/json");
    /* Se lee como se leerá al restaurar: un archivo que no se puede usar se dice hoy. */
    const revisado = store.planRestore(JSON.parse(texto));
    if ("error" in revisado) {
      setToast({ message: `El archivo se guardó, pero no se podrá restaurar. ${revisado.error}`, tone: "error" });
      return;
    }
    markBackup();
  }, []);

  const restoreEverything = useCallback((plan: RestorePlan) => {
    const restored = store.restorePlan(plan);
    if (restored) setToast({ message: restored.message, tone: restored.partial ? "info" : "success" });
    return Boolean(restored);
  }, []);

  const restoreBackup = useCallback((data: ProfileDocument) => {
    const antes = store.exportEverything();
    const restored = store.restoreActive(data);
    /* Aquí basta con el «Deshacer»; la copia cubre los días siguientes. */
    if (restored) void savePreviousState(antes).catch(() => undefined);
    setToast({ ...(restored ? { action: deshacerAccion() } : {}), message: restored ? `Respaldo restaurado: ${plural(data.movements.filter((m) => m.deletedAt == null).length, "movimiento", "movimientos")}.` : store.getSnapshot().notice?.message ?? "El respaldo no cumple las reglas de integridad.", tone: restored ? "success" : "error" });
    return restored;
  }, [deshacerAccion]);

  /* Volver a un día anterior es un cambio más: el aviso trae su «Deshacer». */
  const returnToDay = useCallback((data: ProfileDocument, message: string) => {
    const restored = store.restoreActive(data);
    if (restored) setToast({ message, action: deshacerAccion() });
    return restored;
  }, [deshacerAccion]);

  /* Plan › Próximos lee el gasto como Análisis: con los dólares en soles, si hay
     tipo de cambio. En soles sueltos, la suscripción en dólares no aparecía. */
  const spendTransactions = useMemo(() => (spendDoc === doc ? visibleTransactions : queryState === "empty" ? [] : displayTransactions(spendDoc).filter((item) => isWithinRange(item.date, selectedPeriod))),
    [spendDoc, doc, visibleTransactions, queryState, selectedPeriod]);

  const navigate = (id: RouteId, requestedTab?: string) => {
    const nextHash = serializeNavigation(id, requestedTab ?? tabMemory.current[id] ?? defaultTabForRoute(id));
    const location = parseNavigationHash(nextHash);
    tabMemory.current[id] = location.subTab;
    if (window.location.hash !== nextHash) window.location.hash = nextHash;
    setRoute(id);
    setSubTab(location.subTab);
  };

  navigateRef.current = navigate;

  const navigateSectionTab = (id: string) => {
    tabMemory.current[route] = id;
    setSubTab(id);
    window.location.hash = serializeNavigation(route, id);
  };

  const seeMovements = (filter: MovementsFilter) => {
    setMovementsFilter((current) => ({ ...filter, id: (current?.id ?? 0) + 1 }));
    navigate("movimientos", "todos");
  };

  const openSearch = () => {
    navigate("movimientos", "todos");
    setExpenseSearchRequest((request) => request + 1);
  };

  /* Un registro que llega a medio llenar (fase 3: la línea rápida de ⌘K y
     «Repetir el último»). */
  const openDraft = (draft: MovementDraft) => {
    setEditing(null);
    setDialogType(draft.type);
    setDialogDraft(draft);
    setDialogOpen(true);
  };
  /* Cerrar el formulario, guardando o no, retira lo escrito. Que la app entera se
     desmonte con él abierto (la sesión venció) lo conserva. */
  const formularioAbierto = useRef(false);
  useEffect(() => {
    if (formularioAbierto.current && !dialogOpen) olvidarPendiente();
    formularioAbierto.current = dialogOpen;
  }, [dialogOpen]);
  /* Al volver, el registro que quedó a medio escribir se abre como estaba. */
  const abrirPendiente = useRef(openDraft);
  abrirPendiente.current = openDraft;
  useEffect(() => {
    let vigente = true;
    if (!leerPendiente(doc.profileId)) return;
    void enOtraVentana().then((ocupado) => {
      const draft = vigente && !ocupado && !document.querySelector('[aria-modal="true"]') ? leerPendiente(doc.profileId) : undefined;
      if (draft) abrirPendiente.current(draft);
    });
    return () => { vigente = false; };
  }, [doc.profileId]);
  const lastExpense = useMemo(() => {
    let best: DisplayTx | undefined;
    for (const tx of transactions) {
      // Un gasto con fecha futura todavía no es «el último».
      if (tx.type !== "expense" || tx.refund || tx.householdLabel || tx.date > hoy) continue;
      if (!best || `${tx.date}${tx.time ?? ""}` > `${best.date}${best.time ?? ""}`) best = tx;
    }
    return best;
  }, [transactions, hoy]);
  /* Lo mismo que ese movimiento, para anotarlo otra vez hoy. */
  const draftOf = (tx: DisplayTx): MovementDraft => ({
    type: tx.type === "income" ? "income" : "expense", description: notaPropia(tx.note, tx.categoryName) || undefined, amount: montoEditable(tx.amount), categoryId: tx.splits?.length ? undefined : tx.categoryId,
    ...(tx.paymentMethod === "credit" ? { cardId: tx.cardId, cardCurrency: tx.currency } : { accountId: tx.accountId }),
    instrumentId: tx.instrumentId, behavior: tx.behavior
  });
  const canRepeat = (tx: DisplayTx) => (tx.type === "income" || tx.type === "expense") && !tx.refund && !tx.householdLabel;
  const repeatLast = lastExpense ? {
    label: `${lastExpense.description}, ${formatMoney(Math.round(lastExpense.amount * 100), lastExpense.currency)}`,
    draft: draftOf(lastExpense)
  } : undefined;
  const leerConNombre = useCallback(() => conNombre(doc, !personalActive), [doc, personalActive]);
  const quickContext = useMemo(() => ({
    categories: categories.map((c) => ({ id: c.id, name: c.name, isIncome: c.isIncome })),
    instruments: instrumentOpts,
    accounts: accountOpts,
    cards: cardOpts
  }), [categories, instrumentOpts, accountOpts, cardOpts]);
  useGlobalShortcuts({
    onExpense: () => openMovement("expense"),
    onIncome: () => openMovement("income"),
    onSearch: openSearch,
    onHelp: () => setShortcutsOpen(true),
    onGo: (id) => navigate(id),
    routes: rutasDelPerfil(snapshot.registry.profiles.find((profile) => profile.id === snapshot.registry.activeProfileId)?.kind === "shared")
  });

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
  const libroDeLaCasa = ownHousehold && personalActive ? store.documentOf(ownHousehold.id) : undefined;
  const casaParaSimular = ownHousehold && libroDeLaCasa ? { doc: libroDeLaCasa, me: doc.profileId, members: ownHousehold.members } : undefined;
  /* Quién puede devolver un reembolso: los contactos, con quienes se comparte la casa, y a quien ya se le cobró. */
  const contacts = personalActive ? (snapshot.registry.profiles.find((profile) => profile.id === ownHousehold?.id)?.linkedProfileIds ?? [])
    .flatMap((id) => { const profile = id === doc.profileId ? undefined : snapshot.registry.profiles.find((candidate) => candidate.id === id); return profile?.name.trim() ? [{ id, name: profile.name.trim() }] : []; }) : [];
  const refundPeople = personalActive ? { contacts, others: receivableNames.filter((name) => !contacts.some((contact) => contact.name.toLocaleLowerCase("es-PE") === name.toLocaleLowerCase("es-PE"))) } : undefined;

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
  /* Categorías lee en la moneda del perfil, la misma de sus límites: `spendDoc`
     va siempre en soles y dejaría sin gasto a un perfil en dólares. */
  const categoryDoc = useMemo(() => activeProfileCurrency === "PEN" ? spendDoc
    : doc.preferences.combinedCurrencyView !== false && doc.preferences.manualFxRate ? convertDocumentTo(doc, activeProfileCurrency) ?? doc : doc, [doc, spendDoc, activeProfileCurrency]);
  const houseShareMinor = useMemo(() => (sharedProfileForCategories ? store.householdShareByCycle(monthKey, 1, "PEN")[0]?.shareMinor ?? 0 : 0), [sharedProfileForCategories, monthKey, doc, hoy]);
  const readingCtx = useReadingContext(doc, monthKey, activeProfileCurrency, categories, householdMembers.length > 0, householdCashEvents, houseShareMinor);
  /* El buzón de Atajos (ADR-0012): lo que dejó un atajo del iPhone, en
     Inicio. También es un hook: va antes de los `return` tempranos. */
  const buzonDeAtajos = useBuzonDeAtajos(doc, activeProfile?.kind !== "shared");
  /* Los gastos del iPhone se anotan en el perfil personal: desde la casa, Inicio
     sólo avisa que esperan allá y lleva con un toque. */
  const perfilPersonalId = snapshot.registry.profiles.find((profile) => profile.kind !== "shared")?.id;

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

  if (labHash.startsWith("#lab/vidrio")) return (
    <MotionConfig reducedMotion="user" skipAnimations={!motion}>
      <Suspense fallback={<div className="lab" />}><VidrioLab theme={theme} setTheme={setTheme} /></Suspense>
      <FluidezMeter />
      <GlassAutoSlot />
    </MotionConfig>
  );

  if (labHash.startsWith("#lab")) return (
    <MotionConfig reducedMotion="user" skipAnimations={!motion}>
      <Suspense fallback={<div className="lab" />}><Gallery doc={doc} /></Suspense>
    </MotionConfig>
  );

  const isSharedProfile = activeProfile?.kind === "shared";
  /* «Añadir» abre en lo que la pantalla pide: un ingreso en Aportes de la casa
     y en Movimientos › Ingresos; un gasto en el resto. */
  const addsIncome = (route === "movimientos" && subTab === "ingresos") || (isSharedProfile && route === "hogar" && subTab === "aportes");
  const addType: MovementType = addsIncome ? "income" : route === "movimientos" && subTab === "reembolsos" ? "refund" : "expense";
  /* La pestaña «Reembolsos» aparece con el primero: vacía no filtra nada. */
  const sinReembolsos = !(route === "movimientos" && subTab === "reembolsos") && !ledgerRows.some((tx) => tx.refund);
  const visibleSectionTabs = (id: RouteId) => {
    const tabs = sectionTabs[id];
    if (!tabs) return tabs;
    // Aportes es destino propio de la barra de la casa: sin pestañas encima.
    if (isSharedProfile && id === "hogar" && subTab === "aportes") return undefined;
    // «Plan del ciclo» es sólo de la casa.
    if (isSharedProfile) {
      // Una sola pestaña no es una elección: la casa no dibuja la franja.
      const shared = sharedTabsFor(id, tabs).filter((tab) => !(id === "movimientos" && tab.id === "reembolsos" && sinReembolsos));
      return shared.length > 1 ? shared : undefined;
    }
    /* En el perfil personal, Plan son tres pestañas; Categorías es su propia
       sección. «Fijos» sólo aparece estando en ella: sin su pestaña, la franja
       marcaba «Este ciclo» sobre otra pantalla. */
    const personal = tabs.filter((tab) => !(id === "movimientos" && tab.id === "reembolsos" && sinReembolsos) && !(id === "plan" && (tab.id === "ciclo" || (tab.id === "fijos" && !(route === "plan" && subTab === "fijos")))))
      .map((tab) => tab.id === "por-anotar" ? { ...tab, count: buzonDeAtajos.items.length } : tab);
    // Una sola pestaña no es una elección (Inicio, desde el 2026-12-12).
    return personal.length > 1 ? personal : undefined;
  };
  /* Sin nada anotado no hay ciclo que leer: el título lo dice y el selector de
     mes, que sólo llevaría a otros meses vacíos, espera al primer registro. */
  const primerDia = route === "overview" && !isSharedProfile && transactions.length === 0 && !doc.recurringRules.some((rule) => rule.deletedAt == null);
  const baseRouteTitle = isSharedProfile && route === "hogar" && subTab === "aportes"
    ? { eyebrow: "APORTES", title: "Aportes", subtitle: "" }
    : (isSharedProfile && SHARED_ROUTE_TITLES[route]) || ROUTE_TITLES[route];
  const routeTitle = route === "cuentas" && subTab === "movimientos"
    ? { ...baseRouteTitle, subtitle: isSharedProfile ? "" : "Ingresos, salidas y transferencias entre tus cuentas." }
    : route === "settings" && esTelefono ? { ...baseRouteTitle, title: settingsLabel(subTab) }
    : primerDia ? { ...baseRouteTitle, title: "Primeros pasos", subtitle: "" }
    : baseRouteTitle;

  /* A dónde lleva cada acto de la casa: el plan vive en Plan › Plan del
     ciclo, los aportes y acuerdos en la ruta de la casa. */
  const householdNavigate = (next: string) => next === "plan" ? navigate("plan", "ciclo") : next === "categorias" ? navigate("categorias") : navigate("hogar", next);

  const choices = profileChoices(snapshot.registry);
  const openChoice = activeChoice(snapshot.registry, choices);

  if (primerosPasos && !profileHubOpen) return primerosPasos === "espera" ? <Apertura /> : (
    // El aviso también va aquí: al empezar de nuevo, «Deshacer» sigue a mano.
    <MotionConfig reducedMotion="user" skipAnimations={!motion}><PrimerosPasos key={doc.profileId} doc={doc} nombrePerfil={activeProfileName} casa={casaDeLaGuia} onAvance={() => setToast(null)} /><AvisoDeLaApp aviso={toast} onClose={() => setToast(null)} /></MotionConfig>
  );
  if (profileHubOpen) return (
    <MotionConfig reducedMotion="user" skipAnimations={!motion}>
      <ProfileSelectionHub
        /* Sin los perfiles ajenos: existen para que el libro de la casa pueda
           decir «esto lo pagó Gonzalo», no para que puedas abrir su libro —que
           además está vacío aquí, porque vive en su teléfono. */
        /* Sin los perfiles ajenos: ni los remotos ni los de las otras personas
           de tu casa que viven en este aparato («me deja entrar a la cuenta
           personal de Rocco»). */
        profiles={choices}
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
  /* Aportes es destino propio también en escritorio: sólo estaba en la barra del
     teléfono, y en el riel se veía «Ciclo» marcado estando en Aportes. */
  const railItems: (Omit<typeof availableNavItems[number], "id"> & { id: RouteId | "aportes" })[] = isSharedProfile
    ? availableNavItems.flatMap((item) => item.id === "plan"
      ? [item, { ...item, id: "aportes" as const, label: "Aportes", icon: IconWallet, href: serializeNavigation("hogar", "aportes"), tabs: undefined, panelId: undefined }]
      : item.id === "hogar" ? [{ ...item, href: serializeNavigation("hogar", "resumen"), tabs: undefined }] : [item])
    : availableNavItems;

  /* El libro de la casa con sus depósitos. Se corrigen en Aportes, que mueve
     también la pierna de tu perfil personal. */
  const deposits = isSharedProfile && queryState !== "empty" ? houseDepositTransactions(doc, householdMembers) : [];
  const houseBook = deposits.length > 0 ? [...transactions, ...deposits].sort((a, b) => b.date.localeCompare(a.date)) : undefined;
  const openDeposit = (id: string) => {
    if (!deposits.some((tx) => tx.id === id)) return false;
    setToast({ message: "Los depósitos se corrigen en Aportes.", tone: "info" });
    navigate("hogar", "aportes");
    return true;
  };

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
        : entry.route === "plan" ? "ciclo" : entry.tab ?? remembered;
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
  // La misma cifra de «En tus cuentas»: sin CTS ni detracciones.
  const drawerCash = liquidBalancesByCurrency(doc, todayISO())[drawerBase] ?? 0;
  const drawerDebt = debtReading(doc).byCurrency.find((entry) => entry.currency === drawerBase)?.totalMinor ?? 0;
  const liveCount = <T extends { deletedAt?: number; archived?: boolean }>(rows: readonly T[] | undefined) => (rows ?? []).filter((row) => row.deletedAt == null && !row.archived).length;
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const exportItem: DrawerItem = { key: "exportar", label: "Exportar", detail: "CSV del ciclo", icon: IconExport, current: exportOpen, onSelect: () => setExportOpen(true) };
  const backupItem = drawerRoute("settings", "Copias y archivos", "datos-respaldo", "Respaldo", IconRestore);
  /* La casa también dice sus dos cifras bajo el nombre: lo que hay en la
     cuenta común y lo que falta aportar este ciclo. */
  const houseTotal = isSharedProfile && route === "movimientos" ? houseSpendTotal(doc, houseCycle(doc, monthKey, householdMembers.map((member) => member.id))) : undefined;
  /* Tu depósito, el mismo monto de Ciclo y siempre el de hoy: sumaba a los dos,
     no descontaba lo pagado y cambiaba con el mes que se miraba. */
  const houseDeposit = isSharedProfile ? nextDeposits(doc, householdMembers.map((member) => member.id), todayISO(), drawerBase).find((entry) => entry.row.profileId === deviceOwnerId(snapshot.registry)) : undefined;
  const drawerStats = isSharedProfile ? [
    { value: formatMoney(drawerCash, drawerBase), label: "En la cuenta común" },
    { value: houseDeposit ? formatMoney(houseDeposit.amountMinor, drawerBase) : "Sin definir", label: houseDeposit?.row.dueOn ? `Depósito previsto, ${dayMonthLabel(houseDeposit.row.dueOn)}` : "Depósito previsto" }
  ] : [
    { value: formatMoney(drawerCash, drawerBase), label: "En cuentas" },
    { value: formatMoney(drawerDebt, drawerBase), label: "Debes" }
  ];
  const drawerGroups: { title?: string; items: DrawerItem[] }[] = isSharedProfile
    ? [
      /* Con su dato debajo, como en el perfil personal: en la casa la lista
         salía desnuda y Categorías pasaba de largo (Gonzalo, 2026-09-26). */
      { title: "La casa", items: [
        drawerRoute("cuentas", "Saldo y movimientos", "resumen", "Cuenta común", IconBalance),
        drawerRoute("categorias", `${plural(liveCount(doc.categoryGroups), "categoría", "categorías")} y ${plural(liveCount(doc.categories), "subcategoría", "subcategorías")}`, undefined, "Categorías", IconFilter)
      ] },
      { title: "Tus datos", items: [exportItem, backupItem] }
    ]
    : [
      { title: "Tu dinero", items: [
        drawerRoute("cuentas", plural(drawerAccounts.length, "cuenta", "cuentas"), "resumen", "Cuentas", IconBalance),
        drawerRoute("cuentas", plural(liveCount(doc.paymentInstruments), "medio", "medios"), "medios", "Medios de pago", IconCard),
        drawerRoute("plan", liveCount(doc.savingsGoals) ? plural(liveCount(doc.savingsGoals), "ahorro", "ahorros") : "Sin ahorros", "metas", "Ahorro", IconWallet)
      ] },
      { title: "Ordenar", items: [
        drawerRoute("analisis", "Tendencias y proyección", undefined, "Análisis", IconReports),
        drawerRoute("categorias", `${plural(liveCount(doc.categoryGroups), "categoría", "categorías")} y ${plural(liveCount(doc.categories), "subcategoría", "subcategorías")}`, undefined, "Categorías", IconFilter),
        drawerRoute("plan", `${plural(doc.recurringRules.filter((rule) => rule.deletedAt == null && rule.type === "expense").length, "gasto", "gastos")} y ${plural(doc.recurringRules.filter((rule) => rule.deletedAt == null && rule.type === "income").length, "ingreso", "ingresos")}`, "fijos", "Gastos e ingresos fijos", IconRecurring)
      ] },
      { title: "Tus datos", items: [exportItem, backupItem] }
    ];
  /* Los espacios del panel: tu perfil personal y tus casas. Nunca el libro
     personal de otra persona de la casa (ver `data/ownership.ts`). */
  const deviceOwner = deviceOwnerId(snapshot.registry);
  /* En el libro de la casa, el perfil personal de ESTE aparato si es miembro de
     ella: es a donde se va a registrar un gasto de la casa pagado con plata propia. */
  const houseMemberPersonalId = isSharedProfile && deviceOwner && (activeProfile?.linkedProfileIds ?? []).includes(deviceOwner) ? deviceOwner : undefined;
  /* El aporte que se registra desde la casa es SIEMPRE el tuyo: el de tu
     pareja lo registra ella en su teléfono, y la casa no conoce sus cuentas
     (Gonzalo, 2026-10-03). Por eso pregunta de cuál de TUS cuentas salió y el
     acto escribe los dos libros. Se lee sólo con el diálogo abierto: tu libro
     es una lectura del disco. */
  const contributors = householdMembers.filter((member) => member.id === houseMemberPersonalId);
  const ownBook = dialogOpen && !editing && houseMemberPersonalId ? store.documentOf(houseMemberPersonalId) : undefined;
  const contributionAccounts = dialogOpen && houseMemberPersonalId
    ? { [houseMemberPersonalId]: ownBook ? accountOptions(ownBook).filter((option) => option.currency === activeProfileCurrency) : [] }
    : undefined;
  /* Y un gasto de la casa se paga con la cuenta común o con lo tuyo, sin salir de ella (CAS-71). */
  const ownSources = ownBook && houseMemberPersonalId
    ? { ...mediosPropios(ownBook, contributors[0]?.name ?? "ti", activeProfileCurrency, addMonths(todayISO(), -4)), members: householdMembers.map(({ id, name }) => ({ id, name })) }
    : undefined;
  const houseOfDeposit = !dialogOpen || editing ? undefined
    : houseMemberPersonalId ? { doc, payer: houseMemberPersonalId, members: householdMembers.map((member) => member.id), currency: activeProfileCurrency }
      : ownHousehold ? { doc: store.documentOf(ownHousehold.id), payer: doc.profileId, members: ownHousehold.members.map((member) => member.id), currency: activeProfileCurrency } : undefined;
  const depositChange = houseOfDeposit?.doc
    ? (expense: Parameters<typeof depositAfterExpense>[3]) => depositAfterExpense(houseOfDeposit.doc!, houseOfDeposit.payer, houseOfDeposit.members, expense, todayISO(), houseOfDeposit.currency)
    : undefined;

  return (
    <MotionConfig reducedMotion="user" skipAnimations={!motion}>
      <div className={`app-shell ${railEfectivo ? "rail-collapsed" : ""}`} data-domain={route} data-subtabs={visibleSectionTabs(route)?.length ? "true" : undefined}>
      <DesktopRail
        items={railItems}
        activeId={isSharedProfile && route === "hogar" && subTab === "aportes" ? "aportes" : route}
        activeTab={subTab}
        collapsed={railEfectivo}
        homeHref={serializeNavigation(isSharedProfile ? SHARED_HOME : "overview", isSharedProfile ? undefined : "tarjetas")}
        profiles={choices}
        profile={openChoice}
        onNavigate={(id) => id === "aportes" ? navigate("hogar", "aportes") : isSharedProfile && id === "hogar" ? navigate("hogar", "resumen") : navigate(id)}
        onTabChange={navigateSectionTab}
        onToggle={toggleRail}
        onAdd={() => openMovement(addType)}
        onSearch={() => handleCommandOpenChange(true)}
        onSwitchProfile={openProfile}
        onManageProfiles={() => navigate("settings", "perfiles")}
      />

      <DesktopAccessibilityToolbar profile={openChoice} onHome={() => navigate(isSharedProfile ? SHARED_HOME : "overview")} onOpenCommand={() => handleCommandOpenChange(true)} onAdd={() => openMovement(addType)} onOpenMenu={() => setDrawerOpen(true)} />
      <MobileTabBar items={touchItems} />
      {!dialogOpen && <FloatingAdd onAdd={() => openMovement(addType)} />}
      <NavDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} profile={openChoice} profiles={choices} onSwitchProfile={openProfile} onManageProfiles={() => navigate("settings", "perfiles")}
        groups={drawerGroups} stats={drawerStats} theme={{ value: theme, onChange: setTheme }} footer={[drawerRoute("settings", undefined, "menu")]} />

      <main className="main-content" id="main-content">
        {VISTA_PREVIA && (
          <p className="vista-previa-strip" role="note">
            <strong>Vista previa{VISTA_PREVIA_RAMA ? ` · ${VISTA_PREVIA_RAMA}` : ""}</strong>
            <span>Datos de demostración, separados de tu app.</span>
            <a href="#lab/vidrio">Laboratorio de vidrio</a>
          </p>
        )}
        {snapshot.notice && (
          <StatusBanner
            tone={snapshot.notice.kind === "quota" || snapshot.notice.kind === "blocked" ? "error" : "info"}
            role={snapshot.notice.kind === "blocked" ? "alert" : "status"}
            action={{ label: "Cerrar", onAction: () => store.clearNotice() }}
          >{snapshot.notice.message}</StatusBanner>
        )}
        {activeProfile?.detachedAt != null && <StatusBanner tone="info" action={{ label: "Ver opciones", onAction: () => navigate("settings", "perfiles") }}>Ya no formas parte de {activeProfileName}. Lo registrado hasta tu salida queda en modo de solo lectura.</StatusBanner>}
        {queryState === "offline" && <StatusBanner tone="info" icon={IconOffline}>Sin conexión. Estás viendo los datos guardados en este navegador.</StatusBanner>}
        {queryState === "error" && <StatusBanner tone="error" action={{ label: "Reintentar", onAction: recoverFromFixtureError }}>No se pudo actualizar una parte de los datos. Lo guardado sigue disponible.</StatusBanner>}
        <PageIntro {...routeTitle} back={route === "settings" && esTelefono && subTab !== "menu" ? { label: "Ajustes", onBack: () => navigate("settings", "menu") } : undefined} monthScoped={isMonthScoped(route, subTab) && !primerDia} monthKey={monthKey} onMonth={setMonthKey} cycleStartDay={doc.preferences.startDayOfMonth ?? 1} />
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
            {/* U6: un fallo en esta pantalla se queda en ella: la navegación sigue viva y, al
                cambiar de ruta, el guardián se reinicia (key). */}
            <ErrorBoundary alcance="ruta" key={`${route}/${subTab}`}>
            {route === "hogar" && subTab !== "aportes" && <div className="inicio-avisos is-casa"><HouseDepartures houseId={doc.profileId} /><RefundNotices onNotify={(message) => setToast({ message, action: deshacerAccion() })} /></div>}
            {route === "hogar" && <Household tab={subTab} doc={doc} monthKey={monthKey} members={householdMembers} houseName={activeProfileName} onNavigateTab={householdNavigate} onAdd={openMovement}
              onDraft={openDraft} onEdit={editMovement} onNotify={(message) => setToast({ message, action: deshacerAccion() })} />}
            {route === "overview" && <EnlaceDeAtajosVivo onRevisar={() => navigate("settings", "iphone")} />}
            {route === "overview" && <DeviceNotices movements={doc.movements.length} onBackup={exportEverything} />}
            {route === "overview" && <HomeSummary doc={doc} monthKey={monthKey} categories={categories} onNavigate={navigate} onAdd={openMovement} onNotify={(message) => setToast({ message, action: deshacerAccion() })} outlookEvents={isSharedProfile ? undefined : personalOutlookEvents} planGroups={groupPulse ? [...groupPulse.entries()].map(([id, group]) => ({ id, ...group })) : undefined}
              simulation={personalCycle ? { cycles: cycleRows, cyclesAhead, houseShareMinor, onRegister: openDraft, preview: previewExpense, house: casaParaSimular, depositChange: (expense) => casaParaSimular && depositAfterExpense(casaParaSimular.doc, casaParaSimular.me, casaParaSimular.members.map((member) => member.id), expense, hoy) } : undefined}
              spendDoc={spendDoc} captures={buzonDeAtajos.items}
              porAnotar={isSharedProfile ? undefined : <><HouseDepartures /><RefundNotices onNotify={(message) => setToast({ message, action: deshacerAccion() })} onOpenRefund={(id) => { const tx = transactions.find((candidate) => candidate.id === id); if (tx) editMovement(tx); }} /><PorAnotarAviso doc={doc} estado={buzonDeAtajos} onOpen={() => navigate("movimientos", "por-anotar")} /></>}
              resolver={(parte) => <PorResolver parte={parte} doc={doc} canRetake={!isSharedProfile} onNavigate={navigate} onNotify={(message) => setToast({ message, action: deshacerAccion() })}
                revisar={{
                  categories,
                  household: ownHousehold && sharedProfileForCategories && householdCategoryOptions ? { id: ownHousehold.id, name: ownHousehold.name, categories: householdCategoryOptions } : undefined,
                  onEdit: (movementId) => { const tx = transactions.find((candidate) => candidate.id === movementId); if (tx) completeMovement(tx); },
                  onNotify: (message, undoable) => setToast(undoable ? { message, action: deshacerAccion() } : { message })
                }}
                atajosEnOtroPerfil={isSharedProfile && buzonDeAtajos.items.length > 0 && perfilPersonalId ? {
                  cantidad: buzonDeAtajos.items.length,
                  onIr: () => { if (store.switchProfile(perfilPersonalId)) navigate("movimientos", "por-anotar"); else setToast({ message: store.getSnapshot().notice?.message ?? "No se pudo abrir tu perfil personal.", tone: "error" }); }
                } : undefined} />}
              transactions={queryState === "empty" ? [] : transactions} onEdit={editMovement} onDelete={deleteMovement}
              renderTask={(scopeKey, parte) => <Home parte={parte} houseEvents={isSharedProfile ? undefined : householdCashEvents} lens="gasto" shared={isSharedProfile} scopeKey={scopeKey} hideRecent={scopeKey === "all"} doc={doc} spendDoc={spendDoc} monthKey={monthKey} transactions={visibleTransactions} categories={categories} onNavigate={navigate} onSeeMovements={seeMovements} onEdit={editMovement} onDelete={deleteMovement} onAdd={openMovement} />} />}
            {/* La casa no tiene buzón: con ella abierta, ese hash muestra todos. */}
            {route === "movimientos" && subTab === "por-anotar" && !isSharedProfile && <PorAnotarView doc={doc} casa={casaPorAnotar} categories={categories} estado={buzonDeAtajos} transactions={transactions} onEdit={editMovement}
              onNotify={(message, undoable) => setToast(undoable ? { message, action: deshacerAccion() } : { message })} />}
            {route === "movimientos" && (subTab !== "por-anotar" || isSharedProfile) && <><MovementsView tab={subTab === "por-anotar" ? "todos" : subTab} transactions={queryState === "empty" ? [] : (houseBook ?? ledgerRows).filter((transaction) => isWithinRange(transaction.date, selectedPeriod))} allTransactions={queryState === "empty" ? [] : houseBook ?? ledgerRows} categories={categories} archivedToo={everyCategory} categoryGroups={categoryGroups} onEdit={(tx) => { if (!openDeposit(tx.id)) editMovement(tx); }} onDelete={(id) => !openDeposit(id) && deleteMovement(id)} onRepeat={(tx) => openDraft(draftOf(tx))} canRepeat={(tx) => canRepeat(tx) && !deposits.some((entry) => entry.id === tx.id)} onBulkRecategorize={bulkRecategorize} onBulkDelete={(ids) => { const own = ids.filter((id) => !deposits.some((tx) => tx.id === id)); return own.length > 0 ? bulkDelete(own) : !openDeposit(ids[0]); }} onBulkTag={bulkTag} onBulkMerge={bulkMerge} attachedIds={attachedIds} searchRequest={expenseSearchRequest} filterRequest={movementsFilter} shared={householdMembers.length > 0} houseTotal={houseTotal}
              people={householdMembers.length > 0 ? new Map(householdMembers.map((member) => [member.id, member.you ? "Tú" : member.name])) : undefined} /><LecturasLink to={subTab === "ingresos" ? "ingresos" : subTab === "gastos" || subTab === "reembolsos" ? "gastos" : "flujo"} onNavigate={navigate} /></>}
            {route === "plan" && isSharedProfile && (
              <Household tab="plan" doc={doc} monthKey={monthKey} members={householdMembers} onNavigateTab={householdNavigate} onAdd={openMovement} />
            )}
            {route === "plan" && !isSharedProfile && (
              subTab === "fijos" ? (
                <div className="plan-stack" id="plan-panel" role="tabpanel" aria-label="Fijos">
                  <RecurrencesView doc={doc} type="expense" onNotify={(message) => setToast({ message, action: deshacerAccion() })} />
                  <RecurrencesView doc={doc} type="income" onNotify={(message) => setToast({ message, action: deshacerAccion() })} />
                </div>
              ) : subTab === "metas" ? <><SavingsView doc={doc} room={personalOutlook ? savingsRoom(doc, personalOutlook) : null} houseShareMinor={houseShareMinor} onDraft={openDraft} />{liveCount(doc.savingsGoals) > 0 && <LecturasLink to="metas" onNavigate={navigate} />}</>
                : subTab === "proximos" ? <><PlanUpcoming rows={cycleRows} currency="PEN" startDay={startDayOfMonth} doc={doc} onNotify={(message) => setToast({ message, action: deshacerAccion() })} />
                  {/* El Calendario de Inicio vive aquí desde el 2026-12-12: «qué viene» es una sola pregunta. */}
                  <Overview tab="calendario" calendarEvents={isSharedProfile ? undefined : householdCashEvents.map((event) => ({ date: event.date, label: event.label, kind: event.kind === "income" ? "cobro" as const : "casa" as const, amountMinor: event.amountMinor }))} doc={spendDoc} monthKey={monthKey} transactions={spendTransactions} categories={categories} household={ownHousehold} onAdd={openMovement} onNavigate={navigate} isSharedProfile={householdMembers.length > 0} members={householdMembers} />
                  <LecturasLink to="fechas" onNavigate={navigate} /></>
                : <><PlanCycle doc={spendDoc} book={doc} monthKey={monthKey} view={personalCycle} transactions={transactions} onEdit={editMovement} onManageFixed={() => navigate("plan", "fijos")} onManageGroups={() => navigate("categorias")} onNotify={(message) => setToast({ message, action: deshacerAccion() })} /><LecturasLink to="presupuesto" onNavigate={navigate} /></>
            )}
            {route === "cuentas" && <><AccountsView tab={subTab} doc={doc} profile={snapshot.registry.profiles.find((profile) => profile.id === snapshot.registry.activeProfileId)} profiles={snapshot.registry.profiles} household={ownHousehold}
              houseMembers={isSharedProfile ? householdMembers : undefined} onNavigate={navigate}
              assets={isSharedProfile ? undefined : <AssetsPanel doc={doc} onNotify={(message, undo) => setToast(undo ? { message, action: deshacerAccion() } : { message })} />} />{subTab !== "medios" && !(isSharedProfile && !houseAccountHasMovements) && <LecturasLink to="patrimonio" onNavigate={navigate} />}</>}
            {route === "tarjetas" && <CreditView doc={doc} tab={CREDIT_TAB[subTab] ?? "resumen"} shared={householdMembers.length > 0} monthKey={monthKey} members={householdMembers} pay={debtToPay} onNotify={(message, undo) => setToast(undo ? { message, action: deshacerAccion() } : { message })} />}
            {/* Análisis (2026-12-12): las lecturas de cada pantalla, juntas y una
                pregunta por pestaña. */}
            {route === "analisis" && (
              <div className="analysis-stack" id="analysis-panel" role="tabpanel" aria-label={`Análisis, ${tabsForRoute("analisis").find((tab) => tab.id === subTab)?.label ?? ""}`}>
                {subTab === "resumen" && <AnalysisSummaryView ctx={readingCtx} onEdit={editMovement} onNotify={(message) => setToast({ message, action: deshacerAccion() })} />}
                {subTab === "gastos" && <MovementReadings ctx={readingCtx} scope="gastos" onEdit={editMovement} onNotify={(message) => setToast({ message, action: deshacerAccion() })} />}
                {subTab === "ingresos" && <MovementReadings ctx={readingCtx} scope="ingresos" />}
                {subTab === "flujo" && <MovementReadings ctx={readingCtx} scope="todos" />}
                {subTab === "presupuesto" && <BudgetReadings ctx={readingCtx} />}
                {subTab === "patrimonio" && <AccountReadings ctx={readingCtx} />}
                {subTab === "deudas" && <><DebtReadings ctx={readingCtx} /><DebtPlanner ctx={readingCtx} /></>}
                {subTab === "metas" && <GoalReadings ctx={readingCtx} onCreate={() => navigate("plan", "metas")} />}
                {subTab === "informe" && <MonthReport ctx={readingCtx} />}
                {subTab === "fechas" && <CalendarReadings ctx={readingCtx} extraEvents={readingCtx.cur === "PEN" ? (isSharedProfile ? householdCashEvents : readingCtx.combined ? outlookEventsOf(readingCtx.doc) : personalOutlookEvents) : []} />}
              </div>
            )}
            {/* Categorías: su propia sección (Gonzalo, 2026-09-26). */}
            {route === "categorias" && (
              <div className="plan-stack" id="categories-panel" role="region" aria-label="Categorías">
                <CategoryBoard doc={doc} readDoc={categoryDoc} currency={activeProfileCurrency} transactions={transactions} onEdit={editMovement} onNotify={(message, undo) => setToast(undo ? { message, action: deshacerAccion() } : { message })} />
                {!isSharedProfile && <IncomeView tab="categorias" doc={doc} monthKey={monthKey} transactions={visibleTransactions} categories={categories} onAdd={openMovement} onEdit={editMovement} onDelete={deleteMovement} />}
                <CategoryRulesPanel doc={doc} onNotify={(message, undo) => setToast(undo ? { message, action: deshacerAccion() } : { message })} />
              </div>
            )}
            {route === "settings" && <SettingsView tab={subTab} onTab={(tab) => navigate("settings", tab)} document={doc} theme={doc.preferences.theme} setTheme={setTheme} startDayOfMonth={startDayOfMonth} setStartDayOfMonth={setStartDayOfMonth} manualFxRate={doc.preferences.manualFxRate} setManualFxRate={setManualFxRate} currencies={activeCurrencies(doc)} currencyView={doc.preferences.combinedCurrencyView !== false && doc.preferences.manualFxRate ? "__combined__" : doc.preferences.preferredCurrency ?? activeProfileCurrency} setCurrencyView={setCurrencyView} dueReminderDays={doc.preferences.dueReminderDays ?? 3} setDueReminderDays={setDueReminderDays} onExportCsv={() => setExportOpen(true)} onExport={exportBackup} onExportEverything={exportEverything} onRestoreEverything={restoreEverything} onRestore={restoreBackup} onReturnToDay={returnToDay} onReset={() => { const reset = store.startOver(); if (reset) olvidarBorrador(); setToast(reset ? { message: "Movimientos eliminados.", action: deshacerAccion() } : { message: store.getSnapshot().notice?.message ?? "No se pudo empezar de nuevo.", tone: "error" }); if (reset) navigate("overview"); return reset; }} onAskReset={() => setToast(null)} houseName={nombreDeLaCasa} profiles={snapshot.registry.profiles} activeProfileId={snapshot.registry.activeProfileId} houseMemberIds={isSharedProfile ? householdMembers.map((member) => member.id) : undefined} />}
            </ErrorBoundary>
          </fx.div>
        )}
      </main>

      <ExportSheet open={exportOpen} onClose={() => setExportOpen(false)} transactions={visibleTransactions} categories={categories} archivedToo={everyCategory} monthKey={monthKey} onMonth={setMonthKey} cycleStartDay={startDayOfMonth}
        onBackup={() => { setExportOpen(false); navigate("settings", "datos-respaldo"); }} />
      <CommandPalette conNombre={leerConNombre} tituloConNombre={isSharedProfile ? `En ${snapshot.registry.profiles.find((profile) => profile.id === doc.profileId)?.name.trim() || "la casa"}` : undefined}
        onOpenConNombre={(item) => { navigate(item.route, item.tab); pedirFicha(item.id); }} destinations={destinosDelPerfil(isSharedProfile)} transactions={ledgerRows} categories={categories} onOpenMovement={editMovement} onSeeMovements={(query) => seeMovements({ query, history: true })} open={cmdOpen} onOpenChange={handleCommandOpenChange} onNavigate={navigate} onAdd={openMovement} onSearch={openSearch} onExport={() => setExportOpen(true)} onOpenKit={() => { window.location.hash = "lab"; }} onUndo={snapshot.canUndo ? () => { undoLast(); } : undefined}
        quickContext={quickContext} onDraft={openDraft} repeatLast={isSharedProfile ? undefined : repeatLast} onPayCards={isSharedProfile ? undefined : () => navigate("tarjetas", "tarjetas")} onShortcuts={() => setShortcutsOpen(true)} />
      <LockGate />
      <ShortcutsHelp open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      <TransactionDialog open={dialogOpen} afterExpense={isSharedProfile ? undefined : previewExpense} lectura={lecturaDelGasto} repeated={repetidos} usedNames={usedNames} frequentCategoryIds={frequentCategoryIds} frequentPaymentKeys={frequentPayments} categories={dialogCategories} householdCategories={householdCategoryOptions} householdCategoryGroups={householdCategoryGroupOptions} categoryGroups={categoryGroups} accounts={accountOpts} cards={cardOpts} instruments={instrumentOpts} household={ownHousehold} receivableNames={receivableNames} ownSources={ownSources} depositChange={depositChange} initialType={dialogType === "refund" ? "expense" : dialogType} initialRefund={dialogType === "refund"} refunds={reembolsables} refundPeople={refundPeople} onSubmitRefund={submitRefund} initialMovement={editing} draft={dialogDraft}
        profileId={doc.profileId}
        onAttachPending={(files) => {
          /* El movimiento recién guardado es el primero del libro (`addMovement`
             lo antepone). El de la casa se guarda con la salida de quien pagó. */
          const created = store.getSnapshot().document.movements[0];
          if (!created) return;
          const sitio = sitioDelVoucher(doc.profileId, created.id);
          void Promise.all(files.map((file) => addAttachment(sitio.profileId, sitio.movementId, file))).then((results) => {
            const failed = results.find((result) => !result.ok);
            // Después del «Gasto guardado», que también espera al dibujo: si no, lo taparía.
            if (failed && !failed.ok) despuesDePintar(() => setToast({ message: `El movimiento se guardó, pero el voucher no: ${failed.error}`, tone: "error" }));
          });
        }}
        suggestCategory={sugerirSubcategoria}
        onCreateCategory={(name, groupId) => {
          /* El id se decide AQUÍ para poder devolverlo y dejar seleccionada
             la categoría recién creada; `upsertCategory` sólo dice si pudo. */
          const id = `cat-${Date.now().toString(36)}`;
          if (!store.upsertCategory({ id, name, groupId })) {
            setToast({ message: store.getSnapshot().notice?.message ?? "No se pudo crear la subcategoría.", tone: "error" });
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
        onRepeat={editing && canRepeat(editing) ? () => openDraft(draftOf(editing)) : undefined}
        onSubmitTransfer={isSharedProfile ? undefined : submitTransfer} houseTransfer={houseTransfer}
        onClose={closeMovement} onSubmit={submitMovement}
        /* En la casa lo que entra es un APORTE de alguien, no un ingreso; en el
           perfil personal sigue siendo un ingreso. */
        houseMembers={isSharedProfile ? contributors : undefined}
        contributionAccounts={contributionAccounts}
        fixedIncomeSourceIds={fixedIncomeSources}
        onSubmitContribution={isSharedProfile ? (input) => {
          const origin = input.fromAccountId ? contributionAccounts?.[input.fromProfileId]?.find((option) => option.id === input.fromAccountId)?.name : undefined;
          return guardarDesdeLaHoja(() => Boolean(store.recordHouseholdContribution(input)), () => `Aporte registrado en la cuenta común${origin ? ` desde ${origin}` : ""}.`, false)
            ? null : store.getSnapshot().notice?.message ?? "No se pudo registrar el aporte.";
        } : undefined} />
      <HouseAdvanceSheet movementId={houseAdvanceId} currency={activeProfileCurrency} onClose={() => setHouseAdvanceId(null)}
        onDone={(message, removedVouchers) => { setHouseAdvanceId(null); quitarVouchers(removedVouchers); setToast({ message, action: deshacerAccion() }); }} />
      <FluidezMeter />
      <GlassAutoSlot />
      <PagosPorVencer alerts={dueAlerts?.items ?? []}
        onPay={(alert) => { setDueAlerts(null); payDebtRef.current(alert); }}
        onSeeAll={() => { setDueAlerts(null); navigate("plan", "proximos"); }}
        onClose={() => { setToast(dueAlerts?.after ?? null); setDueAlerts(null); }} />
      {/* Siempre montado: sin aviso no dibuja nada, y con «motor» la pila de
          vidrio sigue en su sitio para que el aviso se vaya con su animación. */}
      <AvisoDeLaApp aviso={toast} onClose={() => setToast(null)} />
      </div>
    </MotionConfig>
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
