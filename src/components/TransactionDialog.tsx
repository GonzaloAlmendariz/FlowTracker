import { useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { loadSession } from "../account/session";
import { IconClose, IconConfirmed, IconDelete, IconInflow, IconOutflow } from "../visual-kit/icons";
import { addDays, todayISO } from "../data/dates";
import { dayMonthLabel } from "../data/format";
import { INCOME_KIND_OPTIONS, aportanteValido, tipoDeIngresoInicial, filaDeReparto, hayAlgoEscrito, notaPropia, restoDelReparto, type FilaDeReparto, isExtraordinaryKind, type DisplayCategory, type DisplayCategoryGroup, type DisplayTx, type LedgerOption, type MovementForm } from "../state/display";
import type { IncomeKind, PaymentMedium } from "../data/model";
import { Select, type SelectGroup } from "./Select";
import { AttachmentField } from "./AttachmentField";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { DateField } from "./DateField";
import { TimeField } from "./TimeField";
import { SALIDA_MS, sinMovimiento } from "../lib/salida";
import { errorDeMonto, formatMoney, montoEditable, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { categoriasALaVista, medioAlGuardar, paymentChoices, type GastoRepetido, type PaymentChoice } from "../state/paymentChoices";

interface TransactionDialogProps {
  open: boolean;
  categories: DisplayCategory[];
  categoryGroups: DisplayCategoryGroup[];
  accounts: LedgerOption[];
  cards: LedgerOption[];
  instruments: { value: string; label: string; emoji?: string; accountId?: string }[];
  /** The household this person belongs to, or nothing. Present only on a PERSONAL
   *  profile: you record a house expense from your own book, with your own account or
   *  card, because that is the only book that knows them. */
  household?: { id: string; name: string; members: { id: string; name: string }[] };
  /** Abrir un gasto NUEVO con «Sí, es de la casa» ya encendido: llega así cuando
   *  la persona venía del libro de la casa y pidió registrarlo desde el suyo. */
  startForHousehold?: boolean;
  /** Sólo en el libro de la CASA. Ahí «Pagado con» ofrece únicamente la cuenta
   *  común, porque el libro compartido nunca guarda las cuentas ni las tarjetas
   *  de nadie. Un gasto de la casa pagado con plata propia —el gas con la
   *  Scotiabank— se registra desde el perfil personal, y la pantalla no lo
   *  decía (Gonzalo, 2026-09-26: «no me queda claro cuál es el procedimiento»).
   *  Con esto lo dice, y ofrece el camino. */
  paidByMember?: { houseName: string; onRecordFromPersonal: (draft: MovementDraft) => void };
  /** Los nombres a los que ya se les cobró algo: se sugieren al escribir. */
  receivableNames?: string[];
  /** Las categorías del libro de la CASA. Un gasto de la casa se clasifica allí, no
   *  aquí: ofrecer las personales mandaba al libro compartido un id que no existe
   *  en él, y el adelanto se rechazaba entero. Se piden sólo cuando hacen falta. */
  householdCategories?: DisplayCategory[];
  householdCategoryGroups?: DisplayCategoryGroup[];
  /** Crear una subcategoría (o una fuente, en un ingreso) SIN salir de aquí.
   *
   *  Registrar y clasificar son el mismo acto: darse cuenta a mitad del
   *  registro de que falta la categoría y tener que irse a otra pantalla
   *  —perdiendo lo escrito— es el motivo de la queja. Devuelve el id de lo
   *  creado, o `null` si no se pudo, para poder dejarlo seleccionado.
   *
   *  NO se ofrece para un gasto de la casa: esa categoría vive en el libro
   *  compartido, no en éste, y crearla desde aquí sería escribir en el libro
   *  de otra persona. Ésa se crea en Hogar. */
  onCreateCategory?: (name: string, groupId?: string) => string | null;
  onCreateSource?: (name: string) => string | null;
  /** Reglas de autocategorización: la categoría (o fuente) que corresponde a una
   *  descripción, y el texto de la regla que la decidió. */
  suggestCategory?: (description: string, type: "income" | "expense") => { categoryId: string; match: string } | undefined;
  /** Lo asignado y lo gastado de cada grupo en el ciclo de hoy, en soles: al
   *  elegir el grupo se ve cuánto le queda y cómo queda con este gasto. */
  groupPulse?: ReadonlyMap<string, { amountMinor: number; spentMinor: number }>;
  /** Las categorías de gasto que más usas, la primera la más usada: el registro
   *  rápido las pone a la vista bajo el monto, sin pasar por el grupo. */
  frequentCategoryIds?: string[];
  /** Los gastos que más repites, para anotarlos otra vez de un toque. */
  repeated?: GastoRepetido[];
  /** Con qué pagas más (y a qué cuenta te entra más), para ordenar la fila de la forma de pago. */
  frequentPaymentKeys?: { expense: string[]; income: string[] };
  /** Soles por dólar, para leer un gasto en dólares contra su grupo. */
  usdRate?: number;
  initialType: "income" | "expense";
  initialMovement?: DisplayTx | null;
  /** Un registro nuevo que llega a medio llenar: la línea rápida de ⌘K
   *  («taxi 12.50 yape») o «Repetir el último». Sólo cuenta sin initialMovement. */
  draft?: MovementDraft | null;
  /** El perfil abierto: el voucher se guarda llaveado por perfil y movimiento. */
  profileId?: string;
  /** Para un movimiento NUEVO: los archivos elegidos, que se guardan cuando el
   *  movimiento ya tiene id (después de guardar). */
  onAttachPending?: (files: File[]) => void;
  onClose: () => void;
  /** Al editar: retirar el movimiento desde aquí. En el teléfono la fila ya no
   *  lleva sus botones —tocarla abre esta edición—, así que borrar vive aquí. */
  onDelete?: () => boolean;
  /** Returns a user-facing error when the movement was not durably saved. */
  onSubmit: (form: MovementForm) => string | null;
  /** En el libro de la CASA lo que entra no es un ingreso: es el aporte de
   *  alguien (Gonzalo, 2026-09-22: «aquí no es un ingreso, es un aporte»).
   *  Con esto, la opción de la izquierda dice «Aporte» y pregunta quién. */
  houseMembers?: { id: string; name: string }[];
  /** Tus cuentas personales, por integrante. El aporte pregunta de cuál salió
   *  y la descuenta en el mismo acto: sin eso la casa veía llegar la plata y
   *  la cuenta de origen seguía con ella. */
  contributionAccounts?: Record<string, LedgerOption[]>;
  /** Las fuentes de los ingresos fijos: un ingreso de ellas nace «Sueldo»; los demás, «Otro». */
  fixedIncomeSourceIds?: ReadonlySet<string>;
  onSubmitContribution?: (input: { fromProfileId: string; amountMinor: number; date: string; note?: string; fromAccountId?: string }) => string | null;
}

type FieldErrorKey = "description" | "amount" | "date" | "category" | "funding" | "installments" | "householdInstallments" | "owedBy";
type FormErrors = Partial<Record<FieldErrorKey, string>>;
type CategoryTransition = "none" | "pointer" | "keyboard";

const UNGROUPED_CATEGORY_GROUP_ID = "__ungrouped";
/** La hora de ahora en pasos de 5 minutos, como la ofrece el selector. */
const horaDeAhora = (): string => {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(Math.floor(now.getMinutes() / 5) * 5).padStart(2, "0")}`;
};
// Plans issuers actually offer here; "sin intereses" promos are usually 3, 6 or 12.
const FORMAS_A_LA_VISTA = 7;
const INSTALLMENT_CHOICES = [2, 3, 6, 9, 12, 18, 24, 36] as const;

export interface MovementDraft {
  type: "income" | "expense";
  description?: string;
  amount?: string;
  categoryId?: string;
  accountId?: string;
  cardId?: string;
  cardCurrency?: string;
  instrumentId?: string;
  behavior?: "fixed" | "flexible";
  /** AAAA-MM-DD. Sin ella, hoy. */
  date?: string;
  /** HH:MM, sólo si la persona la eligió. */
  time?: string;
  tags?: string;
}

/* Microinteracciones (investigación 5, P0, aprobada 2026-12-12): la hoja de
   registro ya no se desmonta de golpe. Al cerrarse se sigue dibujando con los
   MISMOS props del último cuadro abierto durante la salida (200 ms), así el
   título y los campos no cambian mientras baja, y ningún efecto se vuelve a
   disparar. En el teléfono, además, se cierra arrastrándola hacia abajo. */
/* `SALIDA_MS` y `sinMovimiento` viven en lib/salida: la misma vara para todas
   las capas, y «Movimiento» apagado en Ajustes también cuenta. */

export function TransactionDialog(props: TransactionDialogProps) {
  const ultimo = useRef(props);
  if (props.open) ultimo.current = props;
  const [abiertoAntes, setAbiertoAntes] = useState(props.open);
  const [saliendo, setSaliendo] = useState(false);
  if (abiertoAntes !== props.open) {
    setAbiertoAntes(props.open);
    setSaliendo(!props.open && !sinMovimiento());
  }
  useEffect(() => {
    if (!saliendo) return;
    const t = window.setTimeout(() => setSaliendo(false), SALIDA_MS);
    return () => window.clearTimeout(t);
  }, [saliendo]);
  if (saliendo && !props.open) return <TransactionDialogBody {...ultimo.current} leaving />;
  return <TransactionDialogBody {...props} />;
}

function TransactionDialogBody({ leaving = false, draft, open, categories, categoryGroups, accounts, cards, instruments, household, startForHousehold, paidByMember, receivableNames = [], householdCategories, householdCategoryGroups, onCreateCategory, onCreateSource, suggestCategory, groupPulse, usdRate, profileId, onAttachPending, initialType, initialMovement, onClose, onDelete, onSubmit, houseMembers, contributionAccounts, fixedIncomeSourceIds, onSubmitContribution, frequentCategoryIds = [], repeated = [], frequentPaymentKeys }: TransactionDialogProps & { leaving?: boolean }) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [confirmandoDescartar, setConfirmandoDescartar] = useState(false);
  useEffect(() => { if (!open) { setConfirmingDelete(false); setConfirmandoDescartar(false); } }, [open]);
  const members = household?.members ?? [];
  const titleId = useId();
  /* El alta en línea: un campo que aparece donde estaba el botón, crea y deja
     seleccionado lo creado. Sin diálogo encima de diálogo. */
  const [creando, setCreando] = useState(false);
  const [nombreNuevo, setNombreNuevo] = useState("");
  const [errorNuevo, setErrorNuevo] = useState<string | undefined>(undefined);
  const descriptionRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const submissionErrorRef = useRef<HTMLDivElement>(null);
  const categoryGroupRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const categoryRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const movementTypeRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const behaviorRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [type, setType] = useState<"income" | "expense">(initialType);
  const [contributor, setContributor] = useState(houseMembers?.[0]?.id ?? "");
  const asContribution = type === "income" && Boolean(houseMembers?.length && onSubmitContribution) && !initialMovement;
  const [contributionAccountId, setContributionAccountId] = useState("");
  const contributorAccounts = contributionAccounts?.[contributor] ?? [];
  const selectedContributionAccountId = contributorAccounts.some((account) => account.id === contributionAccountId)
    ? contributionAccountId
    : contributorAccounts[0]?.id ?? "";
  const [behavior, setBehavior] = useState<"fixed" | "flexible">("flexible");
  const [paymentMethod, setPaymentMethod] = useState<"debit" | "credit">("debit");
  /* Fase 5 · registro rápido: un movimiento NUEVO abre con el monto primero,
     la categoría después y lo demás bajo «Más detalles». */
  const [showMore, setShowMore] = useState(false);
  /* El formulario corto (2026-12-12, «registrar en tres toques»): monto,
     categoría, guardar. La lista completa de categorías se abre con «Otra». */
  const [allCategories, setAllCategories] = useState(false);
  /* Con muchas formas de pago se ven las que más usas; el resto, a un toque. */
  const [allPayments, setAllPayments] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  /* La regla sólo propone mientras nadie eligió a mano: tocar una categoría
     manda sobre cualquier regla, y un movimiento que se edita ya tiene la suya. */
  const [categoryChosen, setCategoryChosen] = useState(false);
  const [ruleHint, setRuleHint] = useState<string | null>(null);
  const [categoryGroupId, setCategoryGroupId] = useState("");
  const [categoryTransition, setCategoryTransition] = useState<CategoryTransition>("none");
  const [accountId, setAccountId] = useState("");
  const [cardId, setCardId] = useState("");
  const [cardCurrency, setCardCurrency] = useState("");
  const [medium, setMedium] = useState<PaymentMedium | "">("");
  const [instrumentId, setInstrumentId] = useState("");
  const [installmentCount, setInstallmentCount] = useState(1);
  const [installmentInterest, setInstallmentInterest] = useState("");
  const [reimbursable, setReimbursable] = useState(false);
  const [owedBy, setOwedBy] = useState("");
  const [tags, setTags] = useState("");
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  /* Repartir UNA línea entre categorías: «el mercado fueron S/ 235 de comida y
     S/ 49 de recibos». El modelo lo soportaba desde ADR-0003 y los selectores
     de análisis lo repartían, pero nadie podía crear uno: llegaban sólo por la
     demo y por el importador de extractos. */
  const [categorySplits, setCategorySplits] = useState<FilaDeReparto[]>([]);
  const [forHousehold, setForHousehold] = useState(false);
  /* Encendido por defecto. Sin el medio, la casa no puede decir QUÉ tarjeta
     tiene pendiente y la única lectura posible vuelve a ser «Gonzalo adelantó»
     — el modelo que su dueño rechazó. La divulgación que exige ADR-0005
     Enmienda 1 se mantiene intacta: se dice aquí mismo, antes de guardar, y se
     puede apagar. Lo que cambia es el valor inicial, no el consentimiento. */
  const [shareMedium, setShareMedium] = useState(true);
  const [splitMode, setSplitMode] = useState<"even" | "custom">("even");
  const [splitAmounts, setSplitAmounts] = useState<Record<string, string>>({});

  const splitModeRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [incomeKind, setIncomeKind] = useState<IncomeKind>("otro");
  /* El tipo sigue a la fuente hasta que él lo elige a mano. */
  const [incomeKindChosen, setIncomeKindChosen] = useState(false);
  const [date, setDate] = useState(todayISO());
  const [time, setTime] = useState("");
  /* La hora que la app PROPONE (la de ahora) frente a la que él eligió. Si se
     pone al día con gastos de otros días, una hora inventada sería peor que
     ninguna: al cambiar la fecha, la propuesta se va. */
  const [timeProposed, setTimeProposed] = useState(false);
  /* La forma de pago se elige cada vez (Gonzalo, 2026-12-13: «La elijo cada
     vez»): un movimiento nuevo no la trae puesta y no se guarda sin un toque. */
  const [paymentChosen, setPaymentChosen] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const selectedAccountId = accounts.some((account) => account.id === accountId) ? accountId : accounts[0]?.id ?? "";
  const selectedCard = cards.find((card) => card.id === cardId && card.currency === cardCurrency) ?? cards[0];
  const selectedCardId = selectedCard?.id ?? "";
  const selectedCardCurrency = selectedCard?.currency ?? "PEN";
  const selectedCurrency = type === "expense" && paymentMethod === "credit"
    ? selectedCardCurrency
    : accounts.find((account) => account.id === selectedAccountId)?.currency ?? "PEN";
  const currencySymbol = simboloDeMoneda(selectedCurrency);

  const splitRestLabel = restoDelReparto(categorySplits, amount, selectedCurrency ?? "PEN", (id) => categories.find((category) => category.id === id)?.name);
  const incomeCategories = categories.filter((category) => category.isIncome);
  /* Un gasto de la casa se clasifica en el libro de la casa: mientras el conmutador
   * esté encendido, las categorías que se ofrecen son las de ella. Sin esto la
   * pantalla mandaba un id del libro personal y el adelanto entero se rechazaba. */
  const houseCategoriesOn = forHousehold && (householdCategories?.length ?? 0) > 0;
  const expenseCategories = (houseCategoriesOn ? householdCategories! : categories).filter((category) => !category.isIncome);
  /* Y los MACROGRUPOS también son los de la casa. Ofrecer sus categorías bajo
   * los grupos del libro personal funcionaba de milagro, porque los dos libros
   * nacían con los mismos ids semilla; en cuanto uno se renombrara, todas las
   * categorías de la casa caerían al cajón «Otros». Es el mismo fallo que se
   * arregló un nivel más abajo, vivo un nivel más arriba. */
  const selectableGroupSource = houseCategoriesOn && (householdCategoryGroups?.length ?? 0) > 0
    ? householdCategoryGroups!
    : categoryGroups;
  const declaredGroupIds = new Set(selectableGroupSource.map((group) => group.id));
  const ungroupedCategories = expenseCategories.filter((category) => !category.groupId || !declaredGroupIds.has(category.groupId));
  const selectableCategoryGroups: DisplayCategoryGroup[] = [
    ...selectableGroupSource.filter((group) => expenseCategories.some((category) => category.groupId === group.id)),
    ...(ungroupedCategories.length > 0
      ? [{ id: UNGROUPED_CATEGORY_GROUP_ID, name: "Otros", color: ungroupedCategories[0]?.color ?? "var(--color-data-other)", emoji: "📦" }]
      : [])
  ];
  const groupIdForCategory = (id: string): string => {
    const category = expenseCategories.find((item) => item.id === id);
    if (!category) return "";
    return category.groupId && selectableCategoryGroups.some((group) => group.id === category.groupId)
      ? category.groupId
      : UNGROUPED_CATEGORY_GROUP_ID;
  };
  const firstIncomeId = incomeCategories[0]?.id ?? "";
  const firstExpenseId = expenseCategories.find((category) => category.id === "food")?.id ?? expenseCategories[0]?.id ?? "";
  const defaultCategoryFor = (t: "income" | "expense") => (t === "income" ? firstIncomeId : firstExpenseId);
  const activeCategoryGroupId = selectableCategoryGroups.some((group) => group.id === categoryGroupId)
    ? categoryGroupId
    : groupIdForCategory(categoryId) || selectableCategoryGroups[0]?.id || "";
  const activeCategoryGroup = selectableCategoryGroups.find((group) => group.id === activeCategoryGroupId);
  /* El grupo contra su plan (Gonzalo, 2026-09-26): al elegirlo se ve cuánto le
     queda en este ciclo y, con el monto escrito, cómo queda después. Sólo con
     monto asignado, y nunca para un gasto de la casa (sus grupos son otros). */
  const pulse = (() => {
    if (type !== "expense" || forHousehold || !groupPulse) return null;
    const entry = groupPulse.get(activeCategoryGroupId);
    if (!entry || entry.amountMinor <= 0) return null;
    const typed = parseMoneyToMinor(amount, selectedCurrency);
    const inSoles = typed != null && typed > 0 && !initialMovement
      ? selectedCurrency === "PEN" ? typed : selectedCurrency === "USD" && usdRate ? Math.round(typed * usdRate) : null
      : null;
    /* Un reembolso no deja «quedan 3,502.50 de 3,500»: lo gastado neto no baja de cero. */
    const left = entry.amountMinor - Math.max(0, entry.spentMinor);
    const scale = Math.max(entry.amountMinor, entry.spentMinor + (inSoles ?? 0));
    return {
      amount: entry.amountMinor,
      left,
      after: inSoles == null ? null : left - inSoles,
      spentPct: Math.max(0, Math.min(100, (entry.spentMinor / scale) * 100)),
      thisPct: inSoles == null ? 0 : Math.min(100, (inSoles / scale) * 100)
    };
  })();
  const availableCategories = type === "income"
    ? incomeCategories
    : expenseCategories.filter((category) => activeCategoryGroupId === UNGROUPED_CATEGORY_GROUP_ID
      ? !category.groupId || !declaredGroupIds.has(category.groupId)
      : category.groupId === activeCategoryGroupId);
  const selectedCategory = availableCategories.some((item) => item.id === categoryId)
    ? categoryId
    : type === "income" ? availableCategories[0]?.id ?? "" : "";
  useEffect(() => {
    if (!open || initialMovement || incomeKindChosen || type !== "income") return;
    setIncomeKind(tipoDeIngresoInicial(selectedCategory, fixedIncomeSourceIds ?? new Set()));
  }, [open, initialMovement, incomeKindChosen, type, selectedCategory, fixedIncomeSourceIds]);

  /* Lo que hay en el formulario, para saber si cerrar perdería algo. Se compara
     con cómo abrió: al editar, cambiar la categoría, la fecha o la cuenta y
     rozar fuera cerraba sin preguntar, porque sólo se miraban la descripción y
     el monto. `apertura` cambia en el mismo cuadro en que el formulario queda
     con sus valores iniciales, y ahí se guarda la huella. */
  const huella = JSON.stringify([type, description.trim(), parseMoneyToMinor(amount, selectedCurrency) ?? amount.trim(), categoryId, behavior, paymentMethod,
    paymentMethod === "credit" ? [cardId, cardCurrency, installmentCount, installmentInterest.trim()] : accountId, instrumentId, incomeKindChosen ? incomeKind : "", date, time,
    tags.trim(), reimbursable, owedBy.trim(), categorySplits.map((row) => [row.categoryId, row.amount.trim()])]);
  const [apertura, setApertura] = useState(0);
  const huellaInicial = useRef("");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { huellaInicial.current = huella; }, [apertura]);
  /* El cierre se lee por referencia: quien abre el diálogo suele pasar una
     función nueva en cada dibujo, y con ella en las dependencias el formulario
     volvía a cero en plena escritura (en la captura del teléfono bastaba con
     que terminara una sincronización). */
  const alCerrar = useRef(onClose);
  alCerrar.current = onClose;
  const pedirCierreRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (!open) return;
    // A household leg never reaches this dialog (App refuses to open it), but the type
    // is widened now and the fallback has to be honest rather than a cast: if one ever
    // did, it opens as the expense it economically is.
    const startType: "income" | "expense" =
      initialMovement?.type === "household" ? "expense" : initialMovement?.type ?? initialType;
    setType(startType);
    setBehavior(initialMovement?.behavior ?? "flexible");
    setPaymentMethod(initialMovement?.paymentMethod ?? "debit");
    setPaymentChosen(Boolean(initialMovement));
    setShowMore(Boolean(initialMovement));
    setDescription(initialMovement ? notaPropia(initialMovement.note, initialMovement.categoryName) : "");
    setAmount(montoEditable(initialMovement?.amount));
    /* Un gasto NUEVO no trae categoría puesta: con «Alimentación» marcada de
       antemano, monto y guardar mandaba todo a comida sin que nadie lo eligiera. */
    const startCategoryId = initialMovement?.categoryId ?? (startType === "expense" ? "" : defaultCategoryFor(startType));
    setCategoryId(startCategoryId);
    setCategoryGroupId(groupIdForCategory(startCategoryId || defaultCategoryFor(startType)) || selectableCategoryGroups[0]?.id || "");
    setAllCategories(false);
    setAllPayments(false);
    setCategoryTransition("none");
    setCategoryChosen(Boolean(initialMovement));
    setRuleHint(null);
    // U4: al abrir, quién aporta vuelve a ser alguien de ESTA casa.
    setContributor((actual) => aportanteValido(houseMembers, actual));
    setAccountId(initialMovement?.accountId ?? accounts[0]?.id ?? "");
    setCardId(initialMovement?.cardId ?? cards[0]?.id ?? "");
    setCardCurrency(initialMovement?.currency ?? cards[0]?.currency ?? "PEN");
    setMedium(initialMovement?.medium ?? "");
    setInstrumentId(initialMovement?.instrumentId ?? "");
    setInstallmentCount(initialMovement?.installmentCount ?? 1);
    setInstallmentInterest(initialMovement?.installmentInterestAmount != null ? montoEditable(initialMovement.installmentInterestAmount) : "");
    setReimbursable(initialMovement?.reimbursable ?? false);
    setOwedBy(initialMovement?.owedBy ?? "");
    setTags(initialMovement?.tags?.join(", ") ?? "");
    setPendingFiles([]);
    setCategorySplits((initialMovement?.splits ?? []).map((split) => filaDeReparto(split.categoryId, montoEditable(split.amountMinor / 100))));
    const abreParaLaCasa = Boolean(startForHousehold && household && !initialMovement && startType === "expense");
    setForHousehold(abreParaLaCasa);
    setSplitMode("even");
    setSplitAmounts({});
    setIncomeKind(initialMovement?.incomeKind ?? "otro");
    setIncomeKindChosen(Boolean(initialMovement));
    setDate(initialMovement?.date ?? todayISO());
    setTime(initialMovement ? initialMovement.time ?? "" : horaDeAhora());
    setTimeProposed(!initialMovement);
    if (!initialMovement && draft) {
      setType(draft.type);
      setDescription(draft.description ?? "");
      setAmount(draft.amount ?? "");
      if (draft.categoryId) {
        setCategoryId(draft.categoryId);
        // De la casa, el grupo es de su libro: se resuelve al dibujar, por la categoría.
        setCategoryGroupId(abreParaLaCasa ? "" : groupIdForCategory(draft.categoryId) || selectableCategoryGroups[0]?.id || "");
        setCategoryChosen(true);
      }
      if (draft.cardId && cards.some((card) => card.id === draft.cardId)) {
        setPaymentMethod("credit");
        setCardId(draft.cardId);
        setCardCurrency(draft.cardCurrency ?? cards.find((card) => card.id === draft.cardId)?.currency ?? "PEN");
        setPaymentChosen(true);
      } else if (draft.accountId && accounts.some((account) => account.id === draft.accountId)) {
        setAccountId(draft.accountId);
        setPaymentChosen(true);
      }
      if (draft.instrumentId) setInstrumentId(draft.instrumentId);
      if (draft.behavior) setBehavior(draft.behavior);
      if (draft.date && draft.date !== todayISO()) { setDate(draft.date); setTime(""); }
      if (draft.time) { setTime(draft.time); setTimeProposed(false); }
      if (draft.tags) setTags(draft.tags);
    }
    setErrors({});
    setSubmissionError(null);
    setApertura((n) => n + 1);
    const previous = document.activeElement as HTMLElement | null;
    const frame = requestAnimationFrame(() => (initialMovement || asContribution ? descriptionRef : amountRef).current?.focus());
    const handleKey = (event: KeyboardEvent) => {
      // Mientras la hoja sale (200 ms) ya no escucha: está cerrada.
      if (closeRef.current?.closest(".is-leaving")) return;
      const target = event.target instanceof Element ? event.target : null;
      const isFieldOverlay = Boolean(target?.closest(".datefield-pop, .select-list, .emoji-pop"));
      // Portaled field controls own the first Escape. Closing the parent in the same
      // key event would discard the user's in-progress movement and break focus return.
      if (event.key === "Escape" && !event.defaultPrevented && !isFieldOverlay) pedirCierreRef.current();
      if (event.key === "Tab") {
        const dialog = closeRef.current?.closest('[role="dialog"]');
        const focusable = dialog?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]');
        if (!focusable?.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", handleKey);
    document.body.classList.add("dialog-open");
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", handleKey);
      document.body.classList.remove("dialog-open");
      previous?.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialType, initialMovement, draft]);

  if (!open) return null;
  /* U8.9: con algo escrito no se descarta sin preguntar. Vale para todas las
     salidas: tocar fuera, arrastrar, la ✕ y Escape. Un Escape sobre la pregunta
     la cierra y deja el formulario como estaba. */
  // Se mira al cerrar, no al dibujar: la huella inicial se guarda después del dibujo.
  const sePerderiaAlgo = () => initialMovement
    ? huella !== huellaInicial.current
    : hayAlgoEscrito(null, { description, amount }) || tags.trim() !== "" || pendingFiles.length > 0 || categorySplits.length > 0;
  const pedirCierre = () => {
    if (sePerderiaAlgo()) setConfirmandoDescartar(true);
    else alCerrar.current();
  };
  pedirCierreRef.current = () => { if (confirmandoDescartar) setConfirmandoDescartar(false); else pedirCierre(); };
  const empezarArrastre = (event: ReactPointerEvent<HTMLElement>) => {
    if (leaving || event.button !== 0 || !window.matchMedia?.("(max-width: 760px)").matches) return;
    if ((event.target as HTMLElement).closest("button, a, input, select, textarea, [role='radio']")) return;
    const hoja = (event.currentTarget as HTMLElement).closest<HTMLElement>(".movement-dialog");
    if (!hoja) return;
    const inicio = { y: event.clientY, t: performance.now() };
    let ultimo = { y: event.clientY, t: inicio.t };
    let previo = ultimo;
    hoja.classList.add("is-dragging");
    const mover = (e: PointerEvent) => {
      previo = ultimo;
      ultimo = { y: e.clientY, t: performance.now() };
      const dy = e.clientY - inicio.y;
      /* Hacia arriba resiste (la hoja ya está entera); hacia abajo sigue al dedo. */
      hoja.style.setProperty("--drag-y", `${dy > 0 ? dy : dy / 6}px`);
    };
    const soltar = () => {
      document.removeEventListener("pointermove", mover);
      document.removeEventListener("pointerup", soltar);
      document.removeEventListener("pointercancel", soltar);
      hoja.classList.remove("is-dragging");
      const dy = ultimo.y - inicio.y;
      const velocidad = (ultimo.y - previo.y) / Math.max(1, ultimo.t - previo.t);
      if (dy > 110 || (dy > 24 && velocidad > 0.6)) {
        if (sePerderiaAlgo()) hoja.style.setProperty("--drag-y", "0px");
        pedirCierre();
        return;
      }
      hoja.style.setProperty("--drag-y", "0px");
    };
    document.addEventListener("pointermove", mover);
    document.addEventListener("pointerup", soltar);
    document.addEventListener("pointercancel", soltar);
  };
  const paymentSourceGroups: SelectGroup[] = [
    { label: "Cuentas · débito", options: accounts.map((o) => ({ value: `acc:${o.id}`, label: `${o.name} · ${o.currency}`, emoji: o.emoji })) },
    ...(cards.length ? [{ label: "Tarjetas · crédito", options: cards.map((o) => ({ value: `card:${encodeURIComponent(o.id)}:${o.currency}`, label: `${o.name} · ${o.currency}`, emoji: o.emoji })) }] : [])
  ];

  const applyRule = (text: string, forType: "income" | "expense" = type, elegida = categoryChosen) => {
    if (elegida || !suggestCategory || (forType === "expense" && forHousehold)) return;
    const hit = suggestCategory(text, forType);
    const pool = forType === "income" ? incomeCategories : expenseCategories;
    if (!hit || !pool.some((item) => item.id === hit.categoryId)) {
      /* La puso la regla y el texto ya no la cumple: se va con ella. Quedaba
         marcada una categoría que nadie había elegido. */
      if (ruleHint && forType === type) { setRuleHint(null); setCategoryId(forType === "expense" ? "" : firstIncomeId); }
      return;
    }
    if (hit.categoryId !== categoryId) {
      setCategoryId(hit.categoryId);
      if (forType === "expense") setCategoryGroupId(groupIdForCategory(hit.categoryId) || selectableCategoryGroups[0]?.id || "");
      clearError("category");
    }
    setRuleHint(hit.match);
  };

  const switchType = (next: "income" | "expense") => {
    if (next === type) return; // tocar el que ya está no borra lo elegido
    setType(next);
    /* Al corregir, volver al tipo que tenía devuelve su categoría; pasar un
       ingreso a gasto la pide, en vez de poner «Alimentación» sola. */
    const suya = initialMovement?.type === next ? initialMovement.categoryId : undefined;
    const nextCategoryId = suya ?? defaultCategoryFor(next);
    setCategoryId(suya ?? (next === "expense" ? "" : nextCategoryId));
    setCategoryGroupId(groupIdForCategory(nextCategoryId) || selectableCategoryGroups[0]?.id || "");
    setCategoryTransition("none");
    setRuleHint(null);
    if (!initialMovement) {
      /* Lo que se eligió para un gasto no dice a qué cuenta entró un ingreso, ni
         de qué fuente vino: se vuelve a elegir, y la regla de ese tipo propone. */
      setPaymentChosen(false);
      setInstrumentId("");
      setCategoryChosen(false);
      applyRule(description, next, false);
    }
    setErrors({});
    setSubmissionError(null);
  };

  const chooseBehavior = (next: "fixed" | "flexible") => {
    setBehavior(next);
  };

  const clearError = (key: FieldErrorKey) => setErrors((current) => {
    if (!current[key]) return current;
    const next = { ...current };
    delete next[key];
    return next;
  });

  /* Un gasto de la casa se clasifica en el libro compartido, así que aquí no
     se ofrece crear: sería escribir en el libro de otra persona. */
  const puedeCrear = type === "income"
    ? Boolean(onCreateSource)
    : Boolean(onCreateCategory) && !forHousehold;

  const crearYSeleccionar = () => {
    const nombre = nombreNuevo.trim();
    if (!nombre) { setErrorNuevo("Ponle un nombre."); return; }
    const yaExiste = availableCategories.some((c) => c.name.localeCompare(nombre, "es", { sensitivity: "base" }) === 0);
    if (yaExiste) { setErrorNuevo("Ya existe una con ese nombre."); return; }
    const id = type === "income"
      ? onCreateSource?.(nombre)
      : onCreateCategory?.(nombre, activeCategoryGroupId === UNGROUPED_CATEGORY_GROUP_ID ? undefined : activeCategoryGroupId);
    if (!id) { setErrorNuevo("No se pudo crear."); return; }
    setCategoryId(id);
    /* Crearla es elegirla: una regla ya no la cambia al seguir escribiendo. */
    setCategoryChosen(true);
    setRuleHint(null);
    clearError("category");
    setNombreNuevo(""); setErrorNuevo(undefined); setCreando(false);
  };

  const altaEnLinea = !puedeCrear ? null : creando ? (
    <div className="category-inline-new">
      <input
        autoFocus
        value={nombreNuevo}
        placeholder={type === "income" ? "Ej. Freelance" : "Ej. Mascota"}
        aria-label={type === "income" ? "Nombre de la fuente nueva" : "Nombre de la categoría nueva"}
        onChange={(event) => { setNombreNuevo(event.target.value); setErrorNuevo(undefined); }}
        onKeyDown={(event) => {
          // Enter crea; no envía el formulario, que guardaría el movimiento a medias.
          if (event.key === "Enter") { event.preventDefault(); crearYSeleccionar(); }
          if (event.key === "Escape") { event.preventDefault(); setCreando(false); setNombreNuevo(""); setErrorNuevo(undefined); }
        }}
      />
      <button type="button" className="button-primary" onClick={crearYSeleccionar}>Crear</button>
      <button type="button" className="row-action" aria-label="Cancelar" onClick={() => { setCreando(false); setNombreNuevo(""); setErrorNuevo(undefined); }}><IconClose size={14} /></button>
      <FieldError id={`${titleId}-nueva-error`}>{errorNuevo}</FieldError>
    </div>
  ) : (
    <button type="button" className="category-add" onClick={() => { setCreando(true); setErrorNuevo(undefined); }}>
      + {type === "income" ? "Nueva fuente" : "Nueva categoría"}
    </button>
  );

  const chooseCategoryGroup = (index: number, focus = false, transition: CategoryTransition = "pointer") => {
    const group = selectableCategoryGroups[index];
    if (!group) return;
    if (group.id !== activeCategoryGroupId) {
      setCategoryGroupId(group.id);
      setCategoryId("");
      setRuleHint(null);
      setCategoryTransition(transition);
    }
    if (focus) categoryGroupRefs.current[index]?.focus();
  };

  const handleCategoryGroupKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const cells = categoryGroupRefs.current.filter((cell): cell is HTMLButtonElement => Boolean(cell));
    const firstTop = cells[0]?.offsetTop;
    const firstNextRow = cells.findIndex((cell) => Math.abs(cell.offsetTop - firstTop) > 1);
    const columns = firstNextRow > 0 ? firstNextRow : Math.max(1, cells.length);
    const rowStart = Math.floor(index / columns) * columns;
    const rowEnd = Math.min(rowStart + columns - 1, selectableCategoryGroups.length - 1);
    let nextIndex: number | undefined;

    if (event.key === "ArrowRight") nextIndex = Math.min(index + 1, selectableCategoryGroups.length - 1);
    if (event.key === "ArrowLeft") nextIndex = Math.max(index - 1, 0);
    if (event.key === "ArrowDown") nextIndex = Math.min(index + columns, selectableCategoryGroups.length - 1);
    if (event.key === "ArrowUp") nextIndex = Math.max(index - columns, 0);
    if (event.key === "Home") nextIndex = event.ctrlKey ? 0 : rowStart;
    if (event.key === "End") nextIndex = event.ctrlKey ? selectableCategoryGroups.length - 1 : rowEnd;
    if (nextIndex === undefined) return;
    event.preventDefault();
    chooseCategoryGroup(nextIndex, true, "keyboard");
  };

  /* Registro rápido (2026-12-12): las más usadas, a un toque y sin el paso del
     grupo. De 42 gastos reales, la categoría quedaba a ~1 550 px en el teléfono. */
  /* Con pocas en el historial se completan con las primeras de cada grupo, para
     que un libro recién abierto también registre a un toque. */
  /* Con «Es de la casa» encendido las de siempre son las de la casa: son
     pocas y ninguna es tuya, así que van las primeras en su orden. */
  const quickCategories = !initialMovement && type === "expense"
    ? (houseCategoriesOn
      ? expenseCategories.slice(0, 7)
      : categoriasALaVista(expenseCategories, frequentCategoryIds))
    : [];
  /* La que ya viene puesta (un gasto repetido, la línea rápida, uno que llega
     del libro de la casa) se ve marcada aunque no sea de las de siempre. */
  const puesta = !showMore && !allCategories && quickCategories.length >= 3 && !quickCategories.some((category) => category.id === categoryId)
    ? expenseCategories.find((category) => category.id === categoryId) : undefined;
  if (puesta) quickCategories.push(puesta);
  /* El formulario corto: un gasto nuevo, sin «Más detalles». Lo demás —fecha,
     cuenta, descripción, cuotas, reparto— toma lo de siempre y se completa
     después en Inicio › Por revisar. */
  const short = !initialMovement && !asContribution && type === "expense" && !showMore;
  const showTaxonomy = !short || allCategories || quickCategories.length < 3;
  const hoy = todayISO();
  const ayer = addDays(hoy, -1);
  const cambiarFecha = (value: string) => {
    setDate(value);
    clearError("date");
    // Una hora inventada para otro día sería peor que ninguna.
    if (timeProposed) setTime(value === todayISO() ? horaDeAhora() : "");
  };
  /* La fila de la forma de pago: en todo movimiento NUEVO (corto o entero),
     gasto o ingreso. Al editar sigue el selector, que ya trae la suya. */
  const showPaymentChoices = !initialMovement && !asContribution;
  const choices = showPaymentChoices
    ? paymentChoices({ type, accounts, cards, instruments, frequent: frequentPaymentKeys?.[type] })
    : [];
  const paymentRow = showPaymentChoices && choices.length > 0;
  /* Con una sola cuenta y nada más no hay qué elegir: ya está elegida. En el
     libro de la casa sí se toca: ahí la otra respuesta es «lo pagué yo». */
  const unicaForma = choices.length === 1 && choices[0]!.kind === "account" && !paidByMember;
  // Venir elegida vale lo mismo que tocarla: también trae su medio (Efectivo).
  const medioElegido = medioAlGuardar(instrumentId, unicaForma && !paymentChosen ? choices[0] : undefined);
  const paymentMissing = paymentRow && !paymentChosen && !unicaForma;
  const selectedPaymentKey = paymentMissing ? ""
    : type === "expense" && paymentMethod === "credit" ? `card:${selectedCardId}:${selectedCardCurrency}`
    : type === "expense" && instrumentId && choices.some((choice) => choice.key === `medio:${instrumentId}`) ? `medio:${instrumentId}`
    : `acc:${selectedAccountId}`;
  /* Más de ocho cápsulas eran cuatro filas en el teléfono: se ven las siete más
     usadas y la elegida, aunque no esté entre ellas. */
  const choicesALaVista = allPayments || choices.length <= FORMAS_A_LA_VISTA + 1
    ? choices
    : choices.filter((choice, index) => index < FORMAS_A_LA_VISTA || choice.key === selectedPaymentKey);
  /* Un medio que sale de una cuenta no acompaña a otra: «Yape» quedaba escrito
     en un gasto que salió de Interbank. Los que no declaran cuenta (una
     transferencia) sí siguen valiendo; y tocar la cuenta misma es decir que
     salió de ella, sin el medio. */
  const medioQueSigue = (id: string, cuenta: string, alEditar = false): string => {
    const suya = instruments.find((option) => option.value === id)?.accountId;
    return !suya || (alEditar && suya === cuenta) ? id : "";
  };
  const choosePayment = (choice: PaymentChoice) => {
    clearError("funding");
    setPaymentChosen(true);
    if (choice.kind === "card") {
      setPaymentMethod("credit");
      setCardId(choice.id);
      setCardCurrency(choice.currency ?? "PEN");
      setInstrumentId("");
      return;
    }
    setPaymentMethod("debit");
    setAccountId(choice.accountId ?? choice.id);
    setInstrumentId((actual) => choice.kind === "medio" ? choice.id : choice.instrumentId ?? medioQueSigue(actual, choice.accountId ?? choice.id));
    /* Débito sale una sola vez: un plan de cuotas elegido con tarjeta se va. */
    setInstallmentCount(1); setInstallmentInterest(""); clearError("installments");
  };
  const pickQuickCategory = (id: string) => {
    const groupId = groupIdForCategory(id);
    if (groupId && groupId !== activeCategoryGroupId) { setCategoryGroupId(groupId); setCategoryTransition("none"); }
    setCategoryChosen(true);
    setRuleHint(null);
    setCategoryId(id);
    clearError("category");
  };

  const chooseCategory = (index: number, focus = false) => {
    const category = availableCategories[index];
    if (!category) return;
    setCategoryChosen(true);
    setRuleHint(null);
    setCategoryId(category.id);
    clearError("category");
    if (focus) categoryRefs.current[index]?.focus();
  };

  const handleCategoryKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const cells = categoryRefs.current.filter((cell): cell is HTMLButtonElement => Boolean(cell));
    const firstTop = cells[0]?.offsetTop;
    const firstNextRow = cells.findIndex((cell) => Math.abs(cell.offsetTop - firstTop) > 1);
    const columns = firstNextRow > 0 ? firstNextRow : Math.max(1, cells.length);
    const rowStart = Math.floor(index / columns) * columns;
    const rowEnd = Math.min(rowStart + columns - 1, availableCategories.length - 1);
    let nextIndex: number | undefined;

    if (event.key === "ArrowRight") nextIndex = Math.min(index + 1, availableCategories.length - 1);
    if (event.key === "ArrowLeft") nextIndex = Math.max(index - 1, 0);
    if (event.key === "ArrowDown") nextIndex = Math.min(index + columns, availableCategories.length - 1);
    if (event.key === "ArrowUp") nextIndex = Math.max(index - columns, 0);
    if (event.key === "Home") nextIndex = event.ctrlKey ? 0 : rowStart;
    if (event.key === "End") nextIndex = event.ctrlKey ? availableCategories.length - 1 : rowEnd;
    if (nextIndex === undefined) return;
    event.preventDefault();
    chooseCategory(nextIndex, true);
  };

  const handleMovementTypeKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | undefined;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") nextIndex = (index + 1) % 2;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") nextIndex = (index + 1) % 2;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = 1;
    if (nextIndex === undefined) return;
    event.preventDefault();
    switchType(nextIndex === 0 ? "income" : "expense");
    movementTypeRefs.current[nextIndex]?.focus();
  };

  const handleBehaviorKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | undefined;
    if (["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(event.key)) nextIndex = (index + 1) % 2;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = 1;
    if (nextIndex === undefined) return;
    event.preventDefault();
    chooseBehavior(nextIndex === 0 ? "fixed" : "flexible");
    behaviorRefs.current[nextIndex]?.focus();
  };

  const handleSplitModeKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | undefined;
    if (["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(event.key)) nextIndex = (index + 1) % 2;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = 1;
    if (nextIndex === undefined) return;
    event.preventDefault();
    setSplitMode(nextIndex === 0 ? "even" : "custom");
    splitModeRefs.current[nextIndex]?.focus();
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    // Una hoja que sale ya se descartó: un Enter tardío no la guarda.
    if (leaving) return;
    if (asContribution) {
      const contributionErrors: FormErrors = {};
      const minor = parseMoneyToMinor(amount, selectedCurrency);
      const montoMalo = errorDeMonto(amount, selectedCurrency);
      if (montoMalo) contributionErrors.amount = montoMalo;
      if (!date) contributionErrors.date = "Elige una fecha.";
      if (!contributor || aportanteValido(houseMembers, contributor) !== contributor) contributionErrors.category = "Elige quién aporta.";
      if (contributionAccounts && !selectedContributionAccountId) contributionErrors.funding = "Tu perfil personal no tiene una cuenta en esta moneda de la que pueda salir el aporte.";
      setErrors(contributionErrors);
      if (Object.keys(contributionErrors).length) { focusFirstInvalid(formRef.current); return; }
      const failure = onSubmitContribution!({ fromProfileId: contributor, amountMinor: minor!, date, note: description.trim() || undefined, fromAccountId: selectedContributionAccountId || undefined });
      if (failure) { setSubmissionError(failure); window.requestAnimationFrame(() => submissionErrorRef.current?.focus()); return; }
      setDescription(""); setAmount(""); setErrors({}); setSubmissionError(null);
      return;
    }
    const nextErrors: FormErrors = {};
    /* La descripción es opcional (Gonzalo, 2026-12-12, investigación de
       microinteracciones): vacía, el movimiento se llama como su categoría. Se
       guarda vacía: cada pantalla ya pone el nombre de la categoría de HOY. */
    const montoMalo = errorDeMonto(amount, selectedCurrency);
    if (montoMalo) nextErrors.amount = montoMalo;
    if (!date) nextErrors.date = "Elige una fecha.";
    if (!selectedCategory) nextErrors.category = type === "income" ? "Elige una fuente de ingreso." : "Elige una categoría.";
    if (type === "income" && !selectedAccountId) nextErrors.funding = "Elige la cuenta de destino.";
    if (type === "expense" && paymentMethod === "debit" && !selectedAccountId) nextErrors.funding = "Elige la cuenta de débito.";
    if (type === "expense" && paymentMethod === "credit" && !selectedCardId) nextErrors.funding = "Elige la tarjeta de crédito.";
    if (paymentMissing) nextErrors.funding = type === "income" ? "Elige a qué cuenta entró." : "Elige con qué pagaste.";
    /* Los «por cobrar» de antes no guardaban a quién: corregirles otra cosa no
       lo exige ahora. Marcarlo hoy, sí. */
    const cobroSinNombre = Boolean(initialMovement?.reimbursable && !initialMovement.owedBy);
    if (type === "expense" && reimbursable && !forHousehold && !owedBy.trim() && !cobroSinNombre) nextErrors.owedBy = "Escribe a quién se lo cobras.";
    if (type === "expense" && paymentMethod === "credit" && installmentCount >= 2 && installmentInterest.trim()) {
      // Empty stays valid on purpose — that is how "sin intereses" is expressed.
      const parsedInterest = parseMoneyToMinor(installmentInterest, selectedCurrency);
      if (parsedInterest == null || parsedInterest < 0) nextErrors.installments = "Ingresa un interés válido, o déjalo vacío si son cuotas sin intereses.";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      /* Un error en algo que el corto no muestra abre el formulario entero.
         La forma de pago ya está a la vista en el corto. */
      if (nextErrors.date || (nextErrors.funding && !paymentRow)) { setShowMore(true); window.requestAnimationFrame(() => focusFirstInvalid(formRef.current)); return; }
      focusFirstInvalid(formRef.current);
      return;
    }
    const saveError = onSubmit({ description: description.trim(), amount, type, behavior, categoryId: selectedCategory, date, time: time || undefined, paymentMethod, accountId: selectedAccountId, cardId: selectedCardId, cardCurrency: paymentMethod === "credit" ? selectedCardCurrency : undefined, medium: medium || undefined, instrumentId: medioElegido || undefined, incomeKind: type === "income" ? incomeKind : undefined, extraordinary: type === "income" ? isExtraordinaryKind(incomeKind) : undefined, refundOf: initialMovement?.refundOf, recurrence: "none", recurringRuleId: initialMovement?.recurringRuleId, installmentCount: type === "expense" && paymentMethod === "credit" ? installmentCount : undefined, installmentInterest: type === "expense" && paymentMethod === "credit" ? installmentInterest : undefined, reimbursable: type === "expense" && !forHousehold ? reimbursable : undefined, owedBy: type === "expense" && !forHousehold && reimbursable ? owedBy.trim() : undefined, categorySplits: type === "expense" && !forHousehold && categorySplits.length ? categorySplits : undefined, forHousehold: type === "expense" ? forHousehold : undefined, shareMedium: type === "expense" && forHousehold ? shareMedium : undefined, splitMode: type === "expense" && forHousehold ? splitMode : undefined, splitAmounts: type === "expense" && forHousehold && splitMode === "custom" ? splitAmounts : undefined, tags, quickCapture: short && !forHousehold });
    if (saveError) {
      setSubmissionError(saveError);
      window.requestAnimationFrame(() => submissionErrorRef.current?.focus());
      return;
    }
    if (!initialMovement && pendingFiles.length && !(type === "expense" && forHousehold)) onAttachPending?.(pendingFiles);
    setPendingFiles([]);
    setDescription("");
    setAmount("");
    setErrors({});
    setSubmissionError(null);
  };

  return (
    <div className={`dialog-backdrop${leaving ? " is-leaving" : ""}`} inert={leaving || undefined} onMouseDown={(event) => {
      if (event.target !== event.currentTarget || leaving) return;
      /* U8.9: rozar fuera con algo escrito ya no lo descarta: se pregunta. */
      pedirCierre();
    }}>
      <section className={`movement-dialog${leaving ? " is-leaving" : ""}`} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-hidden={leaving || undefined}>
        <span className="dialog-grabber" aria-hidden="true" onPointerDown={empezarArrastre}><i /></span>
        <header className="dialog-header" onPointerDown={empezarArrastre}>
          <div>
            <span className="eyebrow">{initialMovement ? "CORREGIR MOVIMIENTO" : "REGISTRAR MOVIMIENTO"}</span>
            <h2 id={titleId}>{initialMovement ? `Editar ${type === "income" ? "ingreso" : "gasto"}` : type === "income" ? (asContribution ? "Nuevo aporte" : "Nuevo ingreso") : "Nuevo gasto"}</h2>
          </div>
          <button ref={closeRef} className="icon-button" onClick={pedirCierre} aria-label="Cerrar formulario"><IconClose size={19} /></button>
        </header>
        <form ref={formRef} className="dialog-form" onSubmit={submit} noValidate>
          <div className={`dialog-body ${initialMovement ? "" : "is-quick"} ${showMore || errors.owedBy || errors.installments ? "show-more" : ""}`.replace(/\s+/g, " ").trim()}>
          {/* U8.9: arriba del cuerpo, que es lo que se desplaza: fuera de él quedaba recortada. */}
          {confirmandoDescartar && (
            <InlineDeleteConfirmation
              ariaLabel="Confirmar descartar lo escrito"
              title={initialMovement ? "¿Descartar los cambios?" : "¿Descartar lo escrito?"}
              detail={initialMovement ? "El movimiento queda como estaba." : "Si lo descartas, no se guarda nada."}
              confirmLabel="Descartar"
              onCancel={() => setConfirmandoDescartar(false)}
              onConfirm={() => { setConfirmandoDescartar(false); onClose(); }}
            />
          )}
          {/* Gasto o ingreso, siempre: el formulario corto lo escondía y el «+»
              quedaba sólo para gastos, y si se abría como ingreso, tocar Gasto
              hacía desaparecer el selector (Gonzalo, 2026-12-12: «asegúrate que
              el más sea para gasto o para ingreso»). */}
          <div className="movement-switch" role="radiogroup" aria-label="Tipo de movimiento">
            <button ref={(node) => { movementTypeRefs.current[0] = node; }} type="button" role="radio" tabIndex={type === "income" ? 0 : -1} className={type === "income" ? "selected" : ""} onClick={() => switchType("income")} onKeyDown={(event) => handleMovementTypeKeyDown(event, 0)} aria-checked={type === "income"}><IconInflow /> {houseMembers?.length && onSubmitContribution && !initialMovement ? "Aporte" : "Ingreso"}</button>
            <button ref={(node) => { movementTypeRefs.current[1] = node; }} type="button" role="radio" tabIndex={type === "expense" ? 0 : -1} className={type === "expense" ? "selected expense" : ""} onClick={() => switchType("expense")} onKeyDown={(event) => handleMovementTypeKeyDown(event, 1)} aria-checked={type === "expense"}><IconOutflow /> Gasto</button>
          </div>

          {submissionError && (
            <div ref={submissionErrorRef} className="form-error submission-error" role="alert" tabIndex={-1}>
              <strong>No pudimos guardar el movimiento.</strong>
              <p>{submissionError} Tus datos siguen en el formulario para que puedas volver a intentarlo.</p>
            </div>
          )}

          {Object.keys(errors).length > 0 && (
            <div className="form-error" role="alert">
              <strong>Revisa {Object.keys(errors).length === 1 ? "este detalle" : "estos detalles"}:</strong>
              <ul>{Object.values(errors).map((error) => <li key={error}>{error}</li>)}</ul>
            </div>
          )}

          <div className="form-grid">
            {!short && <label className={`field field-wide ${errors.description ? "is-error" : ""}`}>
              <span>{asContribution ? <>Nota <small>opcional</small></> : <>Descripción <small>opcional</small></>}</span>
              <input ref={descriptionRef} value={description} onChange={(event) => { setDescription(event.target.value); clearError("description"); applyRule(event.target.value); }} placeholder={asContribution ? "Ej. abono del 30" : "Ej. mercado semanal"} maxLength={72} aria-invalid={Boolean(errors.description)} aria-describedby={errors.description ? `${titleId}-description-error` : undefined} />
              <FieldError id={`${titleId}-description-error`}>{errors.description}</FieldError>
            </label>}
            {ruleHint && <p className="field-hint field-wide rule-hint" aria-live="polite">{type === "income" ? "Fuente" : "Categoría"} según tu regla "{ruleHint}".</p>}
            <label className={`field money-input ${errors.amount ? "is-error" : ""}`}>
              <span>Monto</span>
              <span className="input-affix"><b>{currencySymbol}</b><input ref={amountRef} value={amount} onChange={(event) => { setAmount(event.target.value); clearError("amount"); }} inputMode="decimal" placeholder="0.00" aria-label={selectedCurrency === "PEN" ? "Monto en soles" : `Monto en ${selectedCurrency}`} aria-invalid={Boolean(errors.amount)} aria-describedby={errors.amount ? `${titleId}-amount-error` : undefined} /></span>
              <FieldError id={`${titleId}-amount-error`}>{errors.amount}</FieldError>
            </label>
            {/* Sólo con el formulario en blanco: al escribir un monto ya no hace falta.
                La forma de pago se sigue eligiendo cada vez. */}
            {short && !forHousehold && !amount.trim() && !description.trim() && repeated.length > 0 && (
              <div className="field field-wide payment-choices quick-repeat">
                <span id={`${titleId}-repeat-label`}>Lo que más repites</span>
                <div className="payment-choice-row" role="group" aria-labelledby={`${titleId}-repeat-label`}>
                  {repeated.map((gasto) => (
                    <button key={gasto.label} type="button" className="chip payment-choice" onClick={() => {
                      setAmount(montoEditable(gasto.amountMinor / 100));
                      setDescription(notaPropia(gasto.label, categories.find((category) => category.id === gasto.categoryId && !category.isIncome)?.name));
                      pickQuickCategory(gasto.categoryId);
                      clearError("amount");
                    }}>
                      {gasto.emoji && <span aria-hidden="true">{gasto.emoji}</span>}
                      <span className="quick-repeat-name">{gasto.label}</span>
                      <b>{formatMoney(gasto.amountMinor, "PEN")}</b>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {/* Lo que puso «Lo que más repites» se ve: el corto no muestra la descripción. */}
            {short && description.trim() && <p className="field-note quick-repeat">{description.trim()}</p>}
            {quickCategories.length >= 3 && (
              <div className="field field-wide quick-categories">
                <span id={`${titleId}-quick-label`}>{houseCategoriesOn ? `Categorías de ${household?.name ?? "la casa"}` : frequentCategoryIds.length >= 3 ? "Tus categorías de siempre" : "Categoría"}</span>
                <div className="category-grid quick-category-grid" role="group" aria-labelledby={`${titleId}-quick-label`}>
                  {quickCategories.map((category) => {
                    const Icon = category.icon;
                    const on = selectedCategory === category.id;
                    return (
                      <button type="button" key={category.id} aria-pressed={on} className={on ? "selected" : ""} onClick={() => pickQuickCategory(category.id)}>
                        <span className="category-icon" aria-hidden="true">{category.emoji ? category.emoji : <Icon />}</span>
                        <span>{category.name}</span>
                      </button>
                    );
                  })}
                  {short && !showTaxonomy && (
                    <button type="button" className="quick-category-more" aria-expanded={false} onClick={() => setAllCategories(true)}>
                      <span className="category-icon" aria-hidden="true">⋯</span>
                      <span>Otra</span>
                    </button>
                  )}
                </div>
              </div>
            )}
            {!short && <div className={`field ${errors.date ? "is-error" : ""}`}>
              <span>Fecha</span>
              <DateField value={date} onChange={cambiarFecha} ariaLabel="Fecha del movimiento" invalid={Boolean(errors.date)} describedBy={errors.date ? `${titleId}-date-error` : undefined} />
              <FieldError id={`${titleId}-date-error`}>{errors.date}</FieldError>
            </div>}
            <div className="field is-extra">
              <span>Hora <small>opcional</small></span>
              <TimeField value={time} onChange={(value) => { setTime(value); setTimeProposed(false); }} ariaLabel="Hora del movimiento" />
            </div>
          </div>

          {asContribution && houseMembers!.length > 1 && (
            <fieldset className={`category-field ${errors.category ? "is-error" : ""}`}>
              <legend id={`${titleId}-contributor-label`}>¿Quién aporta?</legend>
              <div className="category-grid" role="radiogroup" aria-labelledby={`${titleId}-contributor-label`}>
                {houseMembers!.map((member) => (
                  <button type="button" role="radio" key={member.id} aria-checked={contributor === member.id} className={contributor === member.id ? "selected" : ""} onClick={() => { setContributor(member.id); clearError("category"); }}>
                    <span className="category-icon"><span aria-hidden="true">{member.name.slice(0, 1).toUpperCase()}</span></span>
                    <span>{member.name}</span>
                    {contributor === member.id && <IconConfirmed className="category-check" size={14} />}
                  </button>
                ))}
              </div>
              <p className="field-hint">Suma a su aporte del ciclo.</p>
              <FieldError id={`${titleId}-category-error`}>{errors.category}</FieldError>
            </fieldset>
          )}
          {asContribution && contributionAccounts && (
            <div className={`field ${errors.funding ? "is-error" : ""}`}>
              <span>Sale de</span>
              {contributorAccounts.length > 0 && <Select value={selectedContributionAccountId} onChange={(value) => { setContributionAccountId(value); clearError("funding"); }} ariaLabel="Cuenta de la que sale el aporte" options={contributorAccounts.map((o) => ({ value: o.id, label: o.name, emoji: o.emoji }))} invalid={Boolean(errors.funding)} describedBy={errors.funding ? `${titleId}-funding-error` : undefined} />}
              <p className="field-hint">Se descuenta de esa cuenta en tu perfil personal.</p>
              <FieldError id={`${titleId}-funding-error`}>{errors.funding}</FieldError>
            </div>
          )}
          {paymentRow && (
            <div className={`field field-wide payment-choices ${errors.funding ? "is-error" : ""}`}>
              <span id={`${titleId}-payment-label`}>{type === "income" ? "Cuenta de destino" : "Pagado con"}</span>
              <div className="payment-choice-row" role="group" aria-labelledby={`${titleId}-payment-label`}>
                {choicesALaVista.map((choice, index) => {
                  const on = selectedPaymentKey === choice.key;
                  return (
                    <button
                      type="button"
                      key={choice.key}
                      className={`chip payment-choice ${on ? "is-on" : ""}`.trim()}
                      aria-pressed={on}
                      aria-invalid={index === 0 && errors.funding ? true : undefined}
                      aria-describedby={errors.funding ? `${titleId}-funding-error` : undefined}
                      onClick={() => choosePayment(choice)}
                    >
                      {choice.emoji && <span aria-hidden="true">{choice.emoji}</span>}
                      <span>{choice.label}</span>
                    </button>
                  );
                })}
                {choicesALaVista.length < choices.length && (
                  <button type="button" className="chip payment-choice" aria-label={type === "income" ? "Otra cuenta" : "Otra forma de pago"} aria-expanded={false} onClick={() => setAllPayments(true)}><span>Otra</span></button>
                )}
              </div>
              <FieldError id={`${titleId}-funding-error`}>{errors.funding}</FieldError>
            </div>
          )}
          {type === "income" && !asContribution && !paymentRow && (
            <div className={`field ${errors.funding ? "is-error" : ""}`}>
              <span>Cuenta de destino</span>
              <Select value={selectedAccountId} onChange={(value) => { setAccountId(value); clearError("funding"); }} ariaLabel="Cuenta de destino" options={accounts.map((o) => ({ value: o.id, label: `${o.name} · ${o.currency}`, emoji: o.emoji }))} invalid={Boolean(errors.funding)} describedBy={errors.funding ? `${titleId}-funding-error` : undefined} />
              <FieldError id={`${titleId}-funding-error`}>{errors.funding}</FieldError>
            </div>
          )}
          {type === "income" && !asContribution && (
            <div className="field">
              <span>Tipo de ingreso {isExtraordinaryKind(incomeKind) && <small className="extra-flag">extraordinario · se lee aparte de lo habitual</small>}</span>
              <Select value={incomeKind} onChange={(v) => { setIncomeKind(v as IncomeKind); setIncomeKindChosen(true); }} ariaLabel="Tipo de ingreso" options={INCOME_KIND_OPTIONS.map((o) => ({ value: o.value, label: o.label }))} />
            </div>
          )}
          {type === "expense" && !paymentRow && (!short || showPaymentChoices) && (
            <div className={`field ${errors.funding ? "is-error" : ""}`}>
              <span>Pagado con</span>
              <Select
                value={paymentMethod === "credit" ? `card:${encodeURIComponent(selectedCardId)}:${selectedCardCurrency}` : `acc:${selectedAccountId}`}
                onChange={(value) => { clearError("funding"); if (value.startsWith("card:")) { const separator = value.lastIndexOf(":"); setPaymentMethod("credit"); setCardId(decodeURIComponent(value.slice(5, separator))); setCardCurrency(value.slice(separator + 1)); } else { setPaymentMethod("debit"); setAccountId(value.slice(4)); setInstrumentId((actual) => medioQueSigue(actual, value.slice(4), true)); if (instrumentId) setMedium(""); /* Debit money leaves the account once: drop any plan picked while a card was selected. */ setInstallmentCount(1); setInstallmentInterest(""); clearError("installments"); } }}
                ariaLabel="Pagado con"
                groups={paymentSourceGroups}
                invalid={Boolean(errors.funding)}
                describedBy={errors.funding ? `${titleId}-funding-error` : undefined}
              />
              <FieldError id={`${titleId}-funding-error`}>{errors.funding}</FieldError>
            </div>
          )}
          {type === "expense" && !initialMovement && paidByMember && (
            <div className="field-note paid-by-member">
              ¿Lo pagaste con tu tarjeta o tu cuenta?
              {/* Lo escrito va con él: antes se empezaba de cero en el otro perfil. */}
              <button type="button" className="button-secondary" onClick={() => paidByMember.onRecordFromPersonal({ type: "expense", description: description.trim() || undefined, amount: amount.trim() || undefined, categoryId: selectedCategory || undefined, date, behavior, tags: tags.trim() || undefined, time: timeProposed ? undefined : time || undefined })}>Registrarlo desde tu perfil</button>
            </div>
          )}

          {type === "expense" && paymentMethod === "credit" && !paymentMissing && !short && (
            <div className={`field ${errors.householdInstallments ? "is-error" : ""}`}>
              <span>Cuotas</span>
              <Select
                value={String(installmentCount)}
                onChange={(value) => { setInstallmentCount(Number(value)); clearError("installments"); clearError("householdInstallments"); }}
                ariaLabel="Número de cuotas"
                options={[{ value: "1", label: "Sin cuotas (un solo cargo)" }, ...INSTALLMENT_CHOICES.map((count) => ({ value: String(count), label: `${count} cuotas` }))]}
              />
              <FieldError id={`${titleId}-household-installments-error`}>{errors.householdInstallments}</FieldError>
            </div>
          )}

          {type === "expense" && paymentMethod === "credit" && installmentCount >= 2 && !short && (
            <div className={`field ${errors.installments ? "is-error" : ""}`}>
              <span>Interés total <small>opcional</small></span>
              <span className="input-affix">
                <b>{simboloDeMoneda(selectedCurrency)}</b>
                <input
                  inputMode="decimal"
                  value={installmentInterest}
                  onChange={(event) => { setInstallmentInterest(event.target.value); clearError("installments"); }}
                  placeholder="0.00"
                  aria-label="Interés total del financiamiento en cuotas"
                  aria-invalid={Boolean(errors.installments)}
                  aria-describedby={errors.installments ? `${titleId}-installments-error` : undefined}
                />
              </span>
              <FieldError id={`${titleId}-installments-error`}>{errors.installments}</FieldError>
            </div>
          )}

          {((type === "income" && !asContribution) || (type === "expense" && paymentMethod === "debit")) && (
            <div className="field is-extra">
              {/* Elegir el medio MUEVE la cuenta a la que ese medio declara.
                  Cuentas › Medios existe para que «Yape sale de mi cuenta
                  BCP» sea un dato y no una suposición, `instrumentAccount`
                  resuelve esa relación y estaba probada… y no la llamaba
                  ninguna pantalla: al registrar, el diálogo pedía la cuenta
                  aparte y el rótulo llegaba a decir que el medio era
                  «independiente de la cuenta». El dato no alcanzaba al único
                  acto para el que se declaró.

                  Sólo mueve la cuenta cuando el medio declara una; los que
                  no la declaran —transferencia, efectivo, «otro»— dejan la
                  elección como estaba. */}
              <span>Medio de pago <small>opcional</small></span>
              <Select
                value={medioElegido}
                onChange={(value) => {
                  setInstrumentId(value);
                  if (unicaForma) setPaymentChosen(true);
                  /* El medio antiguo (una clave suelta) se resolvía aunque aquí se
                     eligiera otro o ninguno: elegir manda sobre él. */
                  setMedium("");
                  const cuenta = instruments.find((opcion) => opcion.value === value)?.accountId;
                  const existe = cuenta && accounts.some((opcion) => opcion.id === cuenta);
                  if (existe) { clearError("funding"); setPaymentMethod("debit"); setAccountId(cuenta); setPaymentChosen(true); }
                }}
                ariaLabel="Medio de pago"
                options={[{ value: "", label: "Sin especificar" }, ...instruments]}
              />
            </div>
          )}

          {type === "expense" && (
            <fieldset className="behavior-field is-extra">
              <legend id={`${titleId}-behavior-label`}>Tipo de gasto</legend>
              <div className="behavior-options" role="radiogroup" aria-labelledby={`${titleId}-behavior-label`}>
                {(["fixed", "flexible"] as const).map((value, index) => (
                  <button ref={(node) => { behaviorRefs.current[index] = node; }} type="button" role="radio" tabIndex={behavior === value ? 0 : -1} key={value} className={behavior === value ? "selected" : ""} onClick={() => chooseBehavior(value)} onKeyDown={(event) => handleBehaviorKeyDown(event, index)} aria-checked={behavior === value}>
                    {behavior === value && <IconConfirmed size={14} />} {value === "fixed" ? "Fijo" : "Variable"}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          {profileId && !asContribution && !(type === "expense" && forHousehold) && (
            <div className="is-extra"><AttachmentField profileId={profileId} movementId={initialMovement?.id} pending={pendingFiles} onPendingChange={setPendingFiles} /></div>
          )}

          {!asContribution && !(type === "expense" && forHousehold) && (
            <label className="field field-wide is-extra">
              <span>Etiquetas <small>(opcional)</small></span>
              <input value={tags} maxLength={120} placeholder="Ej. viaje cusco, cumpleaños" onChange={(event) => setTags(event.target.value)} aria-describedby={`${titleId}-tags-hint`} />
              <small id={`${titleId}-tags-hint`}>Separadas por comas.</small>
            </label>
          )}


          {/* En el corto, la casa es UN interruptor: el reparto «como siempre» y el
              medio visible son los valores de fábrica; cambiarlos es «Más detalles». */}
          {type === "expense" && household && short && (
            <div className="field reimbursable-field short-house">
              <span>¿Es de {household.name}?</span>
              <button
                type="button"
                role="switch"
                aria-checked={forHousehold}
                className={`reimbursable-toggle ${forHousehold ? "is-on" : ""}`}
                onClick={() => { setForHousehold((current) => !current); setCategoryId(""); setAllCategories(false); clearError("category"); clearError("householdInstallments"); }}
              >
                {forHousehold && <IconConfirmed size={14} />} Es de la casa
              </button>
            </div>
          )}
          {type === "expense" && household && !short && (
            <fieldset className="behavior-field household-field">
              <legend id={`${titleId}-household-label`}>¿Es un gasto de {household.name}?</legend>
              <div className="field reimbursable-field">
                <span>Lo pagaste tú</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={forHousehold}
                  className={`reimbursable-toggle ${forHousehold ? "is-on" : ""}`}
                  onClick={() => { setForHousehold((current) => !current); clearError("householdInstallments"); }}
                >
                  {forHousehold && <IconConfirmed size={14} />} Sí, es de la casa
                </button>
              </div>
              {forHousehold && (
                <>
                  <div className="field reimbursable-field">
                    <span>Con qué pagaste</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={shareMedium}
                      aria-describedby={`${titleId}-medium-note`}
                      className={`reimbursable-toggle ${shareMedium ? "is-on" : ""}`}
                      onClick={() => setShareMedium((current) => !current)}
                    >
                      {shareMedium && <IconConfirmed size={14} />} Visible para la casa
                    </button>
                  </div>
                  {/* The disclosure ADR-0005 Enmienda 1 demands, shown where the choice
                      is made rather than once at the start: the shared book stops being
                      opaque about each person's instruments, and rotating a key does not
                      retract what somebody already downloaded. */}
                  <small id={`${titleId}-medium-note`} className="field-note">{shareMedium ? "La casa ve con qué tarjeta o cuenta pagaste." : "La casa no sabrá qué tarjeta pagar."}</small>
                  <div className="behavior-options" role="radiogroup" aria-label="Cómo se reparte">
                    {(["even", "custom"] as const).map((mode, index) => (
                      <button
                        ref={(node) => { splitModeRefs.current[index] = node; }}
                        type="button"
                        role="radio"
                        key={mode}
                        tabIndex={splitMode === mode ? 0 : -1}
                        className={splitMode === mode ? "selected" : ""}
                        aria-checked={splitMode === mode}
                        onClick={() => setSplitMode(mode)}
                        onKeyDown={(event) => handleSplitModeKeyDown(event, index)}
                      >
                        {splitMode === mode && <IconConfirmed size={14} />} {mode === "even" ? "Como siempre" : "Solo este, por montos"}
                      </button>
                    ))}
                  </div>
                  {splitMode === "custom" ? (
                    <div className="household-shares">
                      {members.map((member) => (
                        <label className="field" key={member.id}>
                          <span>{member.name}</span>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={splitAmounts[member.id] ?? ""}
                            onChange={(event) => setSplitAmounts((current) => ({ ...current, [member.id]: event.target.value }))}
                          />
                        </label>
                      ))}
                    </div>
                  ) : (
                    <p className="field-note">Se reparte con la regla de la casa.</p>
                  )}
                </>
              )}
            </fieldset>
          )}

          {/* Algo que pagaste por otra persona y te van a devolver. Decía «¿Te lo
              deben? · Me lo deben», pegado a «¿Es un gasto de la casa?»: dos
              preguntas de deuda seguidas, y la primera no decía a quién ni qué
              pasaba después (Gonzalo, 2026-09-26: «me suena fatal»). No se ofrece
              para la casa: ahí lo que pusiste ya lo lleva la casa, y marcarlo
              también aquí lo contaría dos veces. */}
          {type === "expense" && !forHousehold && !houseMembers && (
            <div className="field reimbursable-field is-extra">
              <span>¿Lo pagaste por otra persona?</span>
              <button
                type="button"
                role="switch"
                aria-checked={reimbursable}
                className={`reimbursable-toggle ${reimbursable ? "is-on" : ""}`}
                onClick={() => { setReimbursable((current) => !current); clearError("owedBy"); }}
              >
                {reimbursable && <IconConfirmed size={14} />} Sí, me lo devuelve
              </button>
            </div>
          )}
          {type === "expense" && !forHousehold && !houseMembers && reimbursable && (
            <label className={`field is-extra ${errors.owedBy ? "is-error" : ""}`}>
              <span>¿Quién?</span>
              <input value={owedBy} maxLength={60} list={`${titleId}-owed-names`} placeholder="Nombre" autoComplete="off"
                onChange={(event) => { setOwedBy(event.target.value); clearError("owedBy"); }}
                aria-invalid={Boolean(errors.owedBy)} aria-describedby={errors.owedBy ? `${titleId}-owed-error` : undefined} />
              <datalist id={`${titleId}-owed-names`}>{receivableNames.map((name) => <option key={name} value={name} />)}</datalist>
              <FieldError id={`${titleId}-owed-error`}>{errors.owedBy}</FieldError>
            </label>
          )}

          {asContribution ? null : type === "income" ? (
            <fieldset className={`category-field ${errors.category ? "is-error" : ""}`} aria-invalid={Boolean(errors.category)} aria-describedby={errors.category ? `${titleId}-category-error` : undefined}>
              <legend id={`${titleId}-category-label`}>Fuente</legend>
              <div className="category-grid" role="radiogroup" aria-labelledby={`${titleId}-category-label`}>
                {availableCategories.map((category, index) => {
                  const Icon = category.icon;
                  const selected = selectedCategory === category.id;
                  return (
                    <button type="button" role="radio" key={category.id} ref={(node) => { categoryRefs.current[index] = node; }} tabIndex={selected ? 0 : -1} className={selected ? "selected" : ""} onClick={() => chooseCategory(index)} onKeyDown={(event) => handleCategoryKeyDown(event, index)} aria-checked={selected}>
                      <span className="category-icon" style={{ color: category.color }}>{category.emoji ? <span aria-hidden="true">{category.emoji}</span> : <Icon aria-hidden="true" />}</span>
                      <span>{category.name}</span>
                      {selected && <IconConfirmed className="category-check" size={14} />}
                    </button>
                  );
                })}
              </div>
              {altaEnLinea}
              <FieldError id={`${titleId}-category-error`}>{errors.category}</FieldError>
            </fieldset>
          ) : !showTaxonomy ? null : (
            <fieldset className={`category-field expense-taxonomy-field ${errors.category ? "is-error" : ""}`} aria-invalid={Boolean(errors.category)} aria-describedby={errors.category ? `${titleId}-category-error` : undefined}>
              <legend id={`${titleId}-category-label`}>Clasificación</legend>
              <section className="taxonomy-level taxonomy-groups" aria-labelledby={`${titleId}-category-group-label`}>
                <header className="taxonomy-level-head">
                  <span id={`${titleId}-category-group-label`}><b aria-hidden="true">1</b> Grupo</span>
                  <small>El mismo mapa que tu plan</small>
                </header>
                <div className="category-group-grid" role="radiogroup" aria-labelledby={`${titleId}-category-group-label`}>
                  {selectableCategoryGroups.map((group, index) => {
                    const selected = activeCategoryGroupId === group.id;
                    const count = expenseCategories.filter((category) => group.id === UNGROUPED_CATEGORY_GROUP_ID
                      ? !category.groupId || !declaredGroupIds.has(category.groupId)
                      : category.groupId === group.id).length;
                    return (
                      <button
                        type="button"
                        role="radio"
                        key={group.id}
                        ref={(node) => { categoryGroupRefs.current[index] = node; }}
                        tabIndex={selected ? 0 : -1}
                        className={selected ? "selected" : ""}
                        style={{ "--category-accent": group.color } as React.CSSProperties}
                        onClick={() => chooseCategoryGroup(index)}
                        onKeyDown={(event) => handleCategoryGroupKeyDown(event, index)}
                        aria-label={`${group.name}, ${count} ${count === 1 ? "categoría" : "categorías"}`}
                        aria-checked={selected}
                      >
                        <span className="category-group-icon" aria-hidden="true">{group.emoji ?? "•"}</span>
                        <span className="category-group-copy"><strong>{group.name}</strong><small>{count} {count === 1 ? "categoría" : "categorías"}</small></span>
                        {selected && <IconConfirmed className="category-check" size={14} />}
                      </button>
                    );
                  })}
                </div>
              </section>

              <section
                key={activeCategoryGroupId}
                className="taxonomy-level subcategory-panel"
                data-transition={categoryTransition}
                data-category-group={activeCategoryGroupId}
                style={{ "--category-accent": activeCategoryGroup?.color } as React.CSSProperties}
                aria-labelledby={`${titleId}-subcategory-label`}
                aria-live="polite"
              >
                <header className="taxonomy-level-head">
                  <span id={`${titleId}-subcategory-label`}><b aria-hidden="true">2</b> Categoría</span>
                  <small>{activeCategoryGroup?.emoji} {activeCategoryGroup?.name}</small>
                </header>
                {pulse && (
                  <div className={`group-pulse ${pulse.after != null && pulse.after < 0 ? "is-over" : ""}`.trim()}>
                    <span className="group-pulse-bar" aria-hidden="true">
                      <i style={{ width: `${pulse.spentPct}%` }} />
                      {pulse.thisPct > 0 && <b style={{ left: `${pulse.spentPct}%`, width: `${pulse.thisPct}%` }} />}
                    </span>
                    <span className="group-pulse-text">
                      {pulse.after == null
                        ? pulse.left >= 0 ? <>Quedan <strong>{formatMoney(pulse.left, "PEN")}</strong> de {formatMoney(pulse.amount, "PEN")} en este ciclo</> : <>Pasado por <strong>{formatMoney(-pulse.left, "PEN")}</strong> de {formatMoney(pulse.amount, "PEN")}</>
                        : pulse.after >= 0 ? <>Con este gasto quedan <strong>{formatMoney(pulse.after, "PEN")}</strong> de {formatMoney(pulse.amount, "PEN")}</> : <>Con este gasto te pasas por <strong>{formatMoney(-pulse.after, "PEN")}</strong> de {formatMoney(pulse.amount, "PEN")}</>}
                    </span>
                  </div>
                )}
                <div className="category-grid subcategory-grid" role="radiogroup" aria-labelledby={`${titleId}-subcategory-label`} tabIndex={errors.category ? -1 : undefined}>
                  {availableCategories.map((category, index) => {
                    const Icon = category.icon;
                    const selected = selectedCategory === category.id;
                    return (
                      <button type="button" role="radio" key={category.id} ref={(node) => { categoryRefs.current[index] = node; }} tabIndex={selected ? 0 : -1} className={selected ? "selected" : ""} onClick={() => chooseCategory(index)} onKeyDown={(event) => handleCategoryKeyDown(event, index)} aria-checked={selected}>
                        <span className="category-icon" style={{ color: category.color }}>{category.emoji ? <span aria-hidden="true">{category.emoji}</span> : <Icon aria-hidden="true" />}</span>
                        <span>{category.name}</span>
                        {selected && <IconConfirmed className="category-check" size={14} />}
                      </button>
                    );
                  })}
                </div>
                {altaEnLinea}
              </section>
              <FieldError id={`${titleId}-category-error`}>{errors.category}</FieldError>
            </fieldset>
          )}

          {/* El reparto entre categorías. Se abre a mano y sólo cuenta con dos
              filas o más: con una, el gasto va entero a su categoría como
              siempre. La resta en vivo evita el único error posible —que no
              sumen el total—, que si no sólo se descubre al guardar. */}
          {type === "expense" && !forHousehold && (
            <div className="field category-split-field is-extra">
              <span>¿Se reparte entre categorías?</span>
              {categorySplits.length === 0 ? (
                <button type="button" className="button-secondary" onClick={() => setCategorySplits([
                  filaDeReparto(selectedCategory, ""),
                  filaDeReparto("", "")
                ])}>Repartirlo</button>
              ) : (
                <div className="category-split-rows">
                  {categorySplits.map((row, index) => (
                    <div className="category-split-row" key={row.key}>
                      <Select
                        value={row.categoryId}
                        onChange={(value) => setCategorySplits((rows) => rows.map((current, i) => i === index ? { ...current, categoryId: value } : current))}
                        ariaLabel={`Categoría del reparto ${index + 1}`}
                        options={expenseCategories.map((category) => ({ value: category.id, label: category.name }))}
                      />
                      <span className="input-affix">
                        <b>{currencySymbol}</b>
                        <input
                          inputMode="decimal"
                          value={row.amount}
                          onChange={(event) => setCategorySplits((rows) => rows.map((current, i) => i === index ? { ...current, amount: event.target.value } : current))}
                          placeholder="0.00"
                          aria-label={`Monto del reparto ${index + 1}`}
                        />
                      </span>
                      <button type="button" className="row-action danger" aria-label={`Quitar el reparto ${index + 1}`}
                        onClick={() => setCategorySplits((rows) => rows.filter((_, i) => i !== index))}><IconDelete /></button>
                    </div>
                  ))}
                  <div className="category-split-actions">
                    <button type="button" className="button-secondary" onClick={() => setCategorySplits((rows) => [...rows, filaDeReparto("", "")])}>Añadir categoría</button>
                    <button type="button" className="button-secondary" onClick={() => setCategorySplits([])}>Quitar el reparto</button>
                    <span className="category-split-rest">{splitRestLabel}</span>
                  </div>
                </div>
              )}
            </div>
          )}
            {/* Ponerse al día con lo de ayer es lo más común después de lo de hoy,
                y pedía abrir el formulario entero y luego el calendario. */}
            {short && (
              <div className="field field-wide payment-choices short-date">
                <span id={`${titleId}-short-date`}>Fecha</span>
                <div className="payment-choice-row" role="group" aria-labelledby={`${titleId}-short-date`}>
                  {([["Hoy", hoy], ["Ayer", ayer]] as const).map(([label, value]) => (
                    <button key={label} type="button" className={`chip payment-choice ${date === value ? "is-on" : ""}`.trim()} aria-pressed={date === value} onClick={() => cambiarFecha(value)}><span>{label}</span></button>
                  ))}
                  <button type="button" className={`chip payment-choice ${date !== hoy && date !== ayer ? "is-on" : ""}`.trim()} aria-pressed={date !== hoy && date !== ayer} onClick={() => setShowMore(true)}><span>{date !== hoy && date !== ayer ? dayMonthLabel(date) : "Otro día"}</span></button>
                </div>
              </div>
            )}
            {short && (
              <button type="button" className="more-details short-summary" onClick={() => setShowMore(true)} aria-expanded={false}>
                Más detalles
                <small>descripción, cuotas, hora, reparto o voucher</small>
              </button>
            )}
            {!initialMovement && !showMore && !short && (
              <button type="button" className="more-details" onClick={() => setShowMore(true)} aria-expanded={false}>
                Más detalles <small>hora, medio, fijo o variable, voucher, etiquetas</small>
              </button>
            )}
          </div>

          <footer className="dialog-actions">
            {initialMovement && onDelete
              ? <button type="button" className={`button-danger dialog-delete ${confirmingDelete ? "is-confirming" : ""}`.trim()}
                  onClick={() => { if (!confirmingDelete) { setConfirmingDelete(true); return; } if (onDelete()) onClose(); }}>
                  {confirmingDelete ? "Confirmar eliminación" : "Eliminar"}
                </button>
              : <span>{initialMovement ? "El balance se recalculará al guardar."
                  /* Con cuenta (ADR-0010) lo guardado viaja a la cuenta: «sólo en
                     este navegador» era falso desde que entrar exige sesión. */
                  : short && !forHousehold ? "Lo completas luego en Por revisar."
                  : loadSession() ? "Se guarda en tu cuenta." : "Se guardará sólo en este navegador."}</span>}
            {/* Una sola salida (HIG de hojas, investigación 2): la ✕ de arriba y
                Escape ya cierran; «Cancelar» abajo era la segunda puerta. */}
            <button type="submit" className={`button-primary ${type === "expense" ? "expense" : ""}`}>{initialMovement ? "Guardar cambios" : `Guardar ${type === "income" ? (asContribution ? "aporte" : "ingreso") : "gasto"}`}</button>
          </footer>
        </form>
      </section>
    </div>
  );
}
