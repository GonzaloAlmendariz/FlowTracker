import { Fragment, useEffect, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useAtras } from "../lib/atras";
import { useAnotarHoja } from "../lib/hojaAbierta";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { loadSession } from "../account/session";
import { IconAdd, IconClose, IconDelete, IconDisclosure, IconInflow, IconMore, IconOutflow, IconRecurring, IconRefund, IconTransfer } from "../visual-kit/icons";
import { refundNoticeState } from "../data/refundNotices";
import { store } from "../state/useStore";
import { addDays, nowTimeStep, todayISO } from "../data/dates";
import { guardarPendiente, olvidarPendiente } from "../lib/registroPendiente";
import { buildCategorySplits, INCOME_KIND_OPTIONS, customSplit, aportanteValido, tipoDeIngresoInicial, filaDeReparto, hayAlgoEscrito, notaPropia, restoDelReparto, type FilaDeReparto, isExtraordinaryKind, type DisplayCategory, type DisplayCategoryGroup, type DisplayTx, type LedgerOption, type MovementForm } from "../state/display";
import type { ExpenseMovement, IncomeKind, PaymentMedium, ProfileDocument, Split } from "../data/model";
import type { Refundable } from "../data/selectors";
import { PurchasePicker } from "./PurchasePicker";
import { Select, type SelectGroup } from "./Select";
import { AttachmentField } from "./AttachmentField";
import { ToqueIPhone } from "./ProductPrimitives";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { useFocoPerdido } from "./focoPerdido";
import { DateField } from "./DateField";
import { TimeField } from "./TimeField";
import { SALIDA_MS, sinMovimiento, useEsperaAlConfirmar, useToquesDeLaHoja } from "../lib/salida";
import { AfterExpense } from "./SpendLimits";
import { FranjaDelGasto, type CifraDespues } from "./FranjaDelGasto";
import type { afterExpense, PlannedExpense } from "../data/afterExpense";
import type { EfectoEnCasa, Franja, GastoEnCurso } from "../data/franja";
import { FIGURES } from "../data/figures";
import type { HouseTransfer } from "../state/store";
import { errorDeMonto, formatMoney, montoEditable, parseMoneyToMinor, simboloDeMoneda, tipoDeCambioResultante } from "../data/money";
import { categoriasALaVista, conMoneda, medioAlGuardar, opcionesDeCuotas, paymentChoices, sugerirNombres, type GastoRepetido, type NombreUsado, type PaymentChoice } from "../state/paymentChoices";
import { Glifo } from "./Glifo";
import { MarcaCategoria } from "./MarcaCategoria";
import { esMedioPropio, idDelMedioPropio, type MediosPropios } from "../state/mediosPropios";
import { horaDelSaldo, horasDistintas, marcaDelSaldo, savedAccountFor } from "../state/savedBalance";
import { deviceOwnerId } from "../data/ownership";
import { horaDe } from "../lib/cuando";
import type { DepositChange } from "../data/houseCycle";
import { dayMonthLabel, sinPuntoFinal } from "../data/format";
import { primeraLetra } from "../lib/letras";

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
  /** Sólo en el libro de la CASA: los medios de quien registra, además de la cuenta
   *  común. El gasto se guarda en los dos libros sin salir de la casa. */
  ownSources?: MediosPropios & { members: { id: string; name: string }[] };
  /** Cuánto cambia el depósito a la casa si el gasto se paga con lo propio. */
  depositChange?: (expense: { amountMinor: number; date: string; categoryId?: string; split?: Split; installmentCount?: number }) => DepositChange | undefined;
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
  suggestCategory?: (description: string, type: "income" | "expense", enLaCasa: boolean) => { categoryId: string; porque: string } | undefined;
  /** Cómo quedan el límite de la categoría y lo disponible con el gasto que se
   *  está escribiendo. Sólo en el perfil personal. */
  afterExpense?: (expense: PlannedExpense) => ReturnType<typeof afterExpense>;
  /** Lo que el libro dice del gasto que se escribe, para la franja sobre «Guardar gasto». */
  lectura?: {
    franja: (gasto: GastoEnCurso, descartados: ReadonlySet<string>) => Franja | null;
    /** Cómo quedan el plan de la casa y su cuenta. Sin casa, nada. */
    enCasa?: (gasto: GastoEnCurso) => EfectoEnCasa | null;
    /** Cuántas compras seguidas con ese nombre fueron de la casa. */
    comprasDeLaCasa: (nombre: string) => number;
  };
  /** Las categorías de gasto que más usas, la primera la más usada: el registro
   *  rápido las pone a la vista bajo el monto, sin pasar por el grupo. */
  frequentCategoryIds?: string[];
  /** Los gastos que más repites, para anotarlos otra vez de un toque. */
  repeated?: GastoRepetido[];
  /** Los nombres que ya usaste: al escribir la descripción se ofrecen con su categoría. */
  usedNames?: NombreUsado[];
  /** Con qué pagas más (y a qué cuenta te entra más), para ordenar la fila de la forma de pago. */
  frequentPaymentKeys?: { expense: string[]; income: string[] };
  initialType: "income" | "expense";
  /** Abrir en «Reembolso», si hay algún gasto que lo admita. */
  initialRefund?: boolean;
  /** Los gastos que admiten un reembolso, con su libro. Sin ninguno no se ofrece. */
  refunds?: { doc: ProfileDocument; items: Refundable[] };
  /** Quién puede devolver un reembolso: a un contacto además se le avisa. */
  refundPeople?: { contacts: { id: string; name: string }[]; others: string[] };
  onSubmitRefund?: (form: RefundForm) => string | null;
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
  /** Al editar: abrir uno nuevo, de hoy, con lo mismo. */
  onRepeat?: () => void;
  /** Pasar dinero entre dos cuentas propias. Sin esto no se ofrece «Transferencia». */
  onSubmitTransfer?: (form: TransferForm) => string | null;
  /** La cuenta común de tu casa: origen o destino de una transferencia. */
  houseTransfer?: HouseTransfer;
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

/** Opción de la lista de gastos por devolver que no apunta a ninguno. */
const SIN_GASTO = "sin-gasto";

export interface TransferForm { amountMinor: number; amountToMinor?: number; fromId: string; toId: string; date: string; time?: string; note?: string; /** El gasto de la casa que se devuelve. */ returnOf?: string; /** El saldo guardado ese día ya la incluye. Ausente: no se preguntó. */ inBalance?: boolean; inBalanceFrom?: number }

/** `accountId` ausente: vuelve a la tarjeta con que se pagó. */
export interface RefundForm { movementId: string; accountId?: string; amountMinor: number; date: string; time?: string; note?: string; /** Quién lo devolvió. */ refundBy?: string; /** El contacto a quien se le avisa. */ noticeTo?: string; /** El gasto de la casa que devuelve la cuenta común. */ returnOf?: string }
/** El destino «la misma tarjeta», entre las cuentas. */
const A_LA_TARJETA = "a-la-tarjeta";
/** El reembolso no viene de una persona registrada. */
const OTRO_ORIGEN = "";

type FieldErrorKey = "refundOf" | "transferTo" | "amountTo" | "description" | "amount" | "date" | "category" | "funding" | "installments" | "householdInstallments" | "owedBy" | "returnedTo";
type FormErrors = Partial<Record<FieldErrorKey, string>>;
/** De quién es el gasto: tuyo, de la casa o a medias con la otra persona. */
type Alcance = "personal" | "casa" | "medias";
type CategoryTransition = "none" | "pointer" | "keyboard";

const UNGROUPED_CATEGORY_GROUP_ID = "__ungrouped";
// Plans issuers actually offer here; "sin intereses" promos are usually 3, 6 or 12.
const FORMAS_A_LA_VISTA = 5;
/** Lo que tarda en leerse el gasto después de la última tecla. */
const REPOSO_MS = 350;

/** El saldo guardado ese día en las cuentas del movimiento, si hay algo que
 *  preguntar. Desde la casa se busca en el perfil de quien usa este aparato. */
const saldoDelDia = (accountIds: readonly string[], date: string, movementId?: string): { horas: number[]; desde: number | null } | undefined => {
  const { document: abierto, registry } = store.getSnapshot();
  const previo = movementId ? abierto.movements.find((movement) => movement.id === movementId) : undefined;
  const horas = horasDistintas(accountIds.flatMap((accountId) => {
    const book = esMedioPropio(accountId) ? store.documentOf(deviceOwnerId(registry) ?? "") : abierto;
    const saved = book && savedAccountFor(book, idDelMedioPropio(accountId), date, previo && !previo.inBalance ? previo.createdAt : undefined);
    return saved?.sameDay ? [saved.at] : [];
  }));
  return horas.length ? { horas, desde: previo?.inBalance ? previo.inBalanceFrom ?? 0 : null } : undefined;
};

export interface MovementDraft {
  type: "income" | "expense";
  description?: string;
  amount?: string;
  categoryId?: string;
  accountId?: string;
  cardId?: string;
  cardCurrency?: string;
  /** En cuántas cuotas, y sus intereses si los tiene. Sólo con tarjeta. */
  installments?: { count: number; interest?: string };
  instrumentId?: string;
  behavior?: "fixed" | "flexible";
  /** AAAA-MM-DD. Sin ella, hoy. */
  date?: string;
  /** HH:MM, sólo si la persona la eligió. */
  time?: string;
  /** Desde qué saldo guardado ese día ya estaba incluido, si se respondió; `null`, en ninguno. */
  incluido?: number | null;
  tags?: string;
  /** Gasto propio, de la casa o a medias. Sin él, personal. */
  alcance?: Alcance;
  /** Entre dos cuentas propias, o con la de la casa: `type` no cuenta. */
  transfer?: { fromId: string; toId: string; amountTo?: string };
}

interface LecturaHecha { after: ReturnType<typeof afterExpense> | null; franja: Franja | null; fijoEncendido: boolean; cifras: CifraDespues[] }
const SIN_LECTURA: LecturaHecha = { after: null, franja: null, fijoEncendido: false, cifras: [] };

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
  /* Cada apertura cuenta: quien vuelve a abrir mientras la hoja sale la encuentra
     vacía, no con lo que acaba de guardar. */
  const [vez, setVez] = useState(0);
  if (abiertoAntes !== props.open) {
    setAbiertoAntes(props.open);
    if (props.open) setVez(vez + 1);
    setSaliendo(!props.open && !sinMovimiento());
  }
  useEffect(() => {
    if (!saliendo) return;
    const t = window.setTimeout(() => setSaliendo(false), SALIDA_MS);
    return () => window.clearTimeout(t);
  }, [saliendo]);
  if (saliendo && !props.open) return <TransactionDialogBody {...ultimo.current} vez={vez} leaving />;
  return <TransactionDialogBody {...props} vez={vez} />;
}

function TransactionDialogBody({ leaving: closing = false, vez, draft, open, categories, categoryGroups, accounts: bookAccounts, cards: bookCards, instruments: bookInstruments, household, ownSources, depositChange, receivableNames = [], householdCategories, householdCategoryGroups, onCreateCategory, onCreateSource, suggestCategory, afterExpense: previewExpense, lectura, profileId, onAttachPending, initialType, initialRefund = false, refunds, refundPeople, onSubmitRefund, initialMovement, onClose, onDelete, onSubmit, houseMembers, contributionAccounts, fixedIncomeSourceIds, onSubmitContribution, onSubmitTransfer, houseTransfer, onRepeat, frequentCategoryIds = [], repeated = [], usedNames = [], frequentPaymentKeys }: TransactionDialogProps & { leaving?: boolean; /** Qué apertura es: una nueva vuelve a los valores iniciales. */ vez: number }) {
  /* Guardado: la hoja empieza a irse en el acto, sin esperar a que las
     pantallas de atrás se recalculen, y con lo escrito a la vista: se vacía al
     volver a abrir. En cuanto el cierre de verdad llega, se
     limpia, o la hoja siguiente nacería yéndose. */
  const [saved, setSaved] = useState(false);
  const leaving = closing || saved;
  if (saved && (closing || !open)) setSaved(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const esperaAlEliminar = useEsperaAlConfirmar();
  const toquesDeLaHoja = useToquesDeLaHoja(open);
  const [confirmandoDescartar, setConfirmandoDescartar] = useState(false);
  useEffect(() => { setConfirmingDelete(false); setConfirmandoDescartar(false); }, [open, initialMovement]);
  const members = household?.members ?? ownSources?.members ?? [];
  const propios = initialMovement ? undefined : ownSources;
  const accounts = propios ? [...bookAccounts.map((account) => ({ ...account, emoji: account.emoji ?? "🏠" })), ...propios.accounts] : bookAccounts;
  const cards = propios ? [...bookCards, ...propios.cards] : bookCards;
  const instruments = propios ? [...bookInstruments, ...propios.instruments] : bookInstruments;
  /* «A medias» es entre dos: con más integrantes no se sabría con quién. */
  const losDemas = members.filter((member) => member.id !== profileId);
  const otro = losDemas.length === 1 && members.length === 2 ? losDemas[0] : undefined;
  const titleId = useId();
  const [sitioDelAviso, setSitioDelAviso] = useState<HTMLElement | null>(null);
  useAnotarHoja(titleId, open && !leaving, sitioDelAviso);
  /* El alta en línea: un campo que aparece donde estaba el botón, crea y deja
     seleccionado lo creado. Sin diálogo encima de diálogo. */
  const [creando, setCreando] = useState(false);
  const [nombreNuevo, setNombreNuevo] = useState("");
  const [errorNuevo, setErrorNuevo] = useState<string | undefined>(undefined);
  const descriptionRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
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
  /* Transferencia: el tercer tipo. Comparte monto, descripción y fecha con los
     otros dos; lo suyo es de dónde sale y adónde llega. */
  const editsTransfer = initialMovement?.type === "transfer";
  const [transferOn, setTransferOn] = useState(false);
  /* Reembolso: el cuarto tipo. Usa la misma hoja corta que Transferencia
     (`transferOn` va encendido con él) y lo suyo es qué gasto y adónde llega. */
  const [refundOn, setRefundOn] = useState(false);
  const [refundOf, setRefundOf] = useState("");
  const [parcial, setParcial] = useState(false);
  const [origen, setOrigen] = useState(OTRO_ORIGEN);
  const [origenOtro, setOrigenOtro] = useState("");
  const [avisar, setAvisar] = useState(true);
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [amountTo, setAmountTo] = useState("");
  const [returnOf, setReturnOf] = useState("");
  const [behavior, setBehavior] = useState<"fixed" | "flexible">("flexible");
  const [paymentMethod, setPaymentMethod] = useState<"debit" | "credit">("debit");
  /* Fase 5 · registro rápido: un movimiento NUEVO abre con el monto primero,
     la categoría después y lo demás bajo «Más detalles». */
  const [showMore, setShowMore] = useState(false);
  /* El formulario corto (2026-12-12, «registrar en tres toques»): monto,
     categoría, guardar. La lista completa de categorías se abre con «Otra». */
  const [allCategories, setAllCategories] = useState(false);
  /* Primero la categoría y después sus subcategorías (Gonzalo, 2026-12-24): las
     segundas aparecen al elegir la primera. */
  const [categoriaAbierta, setCategoriaAbierta] = useState(false);
  /* Con muchas formas de pago se ven las que más usas; el resto, a un toque. */
  const [allPayments, setAllPayments] = useState(false);
  const [otroDia, setOtroDia] = useState(false);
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
  /** Los vouchers ya guardados que se quitarán al guardar. */
  const [removedVouchers, setRemovedVouchers] = useState<string[]>([]);
  /* Repartir UNA línea entre categorías: «el mercado fueron S/ 235 de comida y
     S/ 49 de recibos». El modelo lo soportaba desde ADR-0003 y los selectores
     de análisis lo repartían, pero nadie podía crear uno: llegaban sólo por la
     demo y por el importador de extractos. */
  const [categorySplits, setCategorySplits] = useState<FilaDeReparto[]>([]);
  const [alcance, setAlcance] = useState<Alcance>("personal");
  const forHousehold = alcance === "casa";
  /* Tocar el control manda sobre lo que proponga la descripción. */
  const [alcanceElegido, setAlcanceElegido] = useState(false);
  /* Cuántas compras con ese nombre fueron de la casa, mientras lo propone él. */
  const [porNombre, setPorNombre] = useState(0);
  /* La casa y lo tuyo se clasifican en libros distintos: cada lado recuerda la suya. */
  const deEsteLado = useRef<Partial<Record<"casa" | "propio", { categoryId: string; elegida: boolean; regla: string | null }>>>({});
  const alcanceRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [recibida, setRecibida] = useState(false);
  const [cuentaDevolucion, setCuentaDevolucion] = useState("");
  /* La franja: qué fijo se enlaza y qué repetido ya se descartó. */
  const [fijo, setFijo] = useState<{ ruleId: string; encendido: boolean } | null>(null);
  const fijosVistos = useRef(new Set<string>());
  const [descartados, setDescartados] = useState<ReadonlySet<string>>(new Set());
  /* Con el teclado abierto no hay sitio para la franja. */
  const [escribiendo, setEscribiendo] = useState(false);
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
  /** Si el saldo guardado ese día ya lo incluía; sin tocar, lo dice la hora. */
  /* Desde qué saldo guardado ya estaba incluido. `null`: en ninguno. */
  const [incluido, setIncluido] = useState<number | null>();
  /* La forma de pago se elige cada vez (Gonzalo, 2026-12-13: «La elijo cada
     vez»): un movimiento nuevo no la trae puesta y no se guarda sin un toque. */
  const [paymentChosen, setPaymentChosen] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const selectedAccountId = accounts.some((account) => account.id === accountId) ? accountId : accounts[0]?.id ?? "";
  const selectedCard = cards.find((card) => card.id === cardId && card.currency === cardCurrency) ?? cards[0];
  const selectedCardId = selectedCard?.id ?? "";
  const selectedCardCurrency = selectedCard?.currency ?? "PEN";
  const houseAccount = editsTransfer || initialMovement ? undefined : houseTransfer?.account;
  const cuentasParaMover: Pick<LedgerOption, "id" | "currency">[] = houseAccount ? [...accounts, houseAccount] : accounts;
  const fromAccount = cuentasParaMover.find((account) => account.id === fromId);
  const toAccount = cuentasParaMover.find((account) => account.id === toId);
  const desdeLaCasa = Boolean(houseAccount && fromId === houseAccount.id);
  const conLaCasa = Boolean(houseAccount && (desdeLaCasa || toId === houseAccount.id));
  const porDevolver = desdeLaCasa ? houseTransfer!.returns : [];
  const devuelto = porDevolver.find((item) => item.linkId === returnOf);
  const conReembolso = Boolean(onSubmitRefund && refunds?.items.length) && !initialMovement;
  const gastosReembolsables = useMemo(() => {
    const porId = new Map(refunds?.doc.movements.map((m) => [m.id, m]));
    return (refunds?.items ?? []).flatMap((item) => { const m = porId.get(item.movementId); return m ? [m as ExpenseMovement]
      : item.house ? [{ id: item.movementId, kind: "expense", amountMinor: item.leftMinor, date: item.date, note: item.house.label, categoryId: "", paymentMethod: "debit", behavior: "flexible", createdAt: 0, updatedAt: 0 } as ExpenseMovement] : []; });
  }, [refunds]);
  const carasDeLaCasa = useMemo(() => new Map((refunds?.items ?? []).flatMap((item) => item.house ? [[item.movementId, { currency: item.currency, emoji: item.house.emoji, paidWith: item.house.paidWith }] as const] : [])), [refunds]);
  const reembolsado = refundOn ? refunds?.items.find((item) => item.movementId === refundOf) : undefined;
  const crossCurrency = Boolean(!refundOn && !conLaCasa && fromAccount && toAccount && fromAccount.currency !== toAccount.currency);
  const selectedCurrency = refundOn ? reembolsado?.currency ?? "PEN" : transferOn ? fromAccount?.currency ?? "PEN" : type === "expense" && paymentMethod === "credit"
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
    paymentMethod === "credit" ? [cardId, cardCurrency, installmentCount, installmentInterest.trim()] : accountId, instrumentId, incomeKindChosen ? incomeKind : "", date, time, String(incluido),
    tags.trim(), reimbursable, owedBy.trim(), alcance, recibida, cuentaDevolucion, categorySplits.map((row) => [row.categoryId, row.amount.trim()]), splitMode, splitAmounts, transferOn ? [fromId, toId, amountTo.trim(), returnOf, refundOn, refundOf, parcial, origen, origenOtro.trim(), avisar] : ""]);
  /* El efecto del gasto se lee cuando la persona deja de escribir. */
  const [asentada, setAsentada] = useState("");
  useEffect(() => {
    const t = window.setTimeout(() => setAsentada(huella), REPOSO_MS);
    return () => window.clearTimeout(t);
  }, [huella]);
  const lecturaHecha = useRef<{ clave: string; de: unknown[]; valor: LecturaHecha } | null>(null);
  const [apertura, setApertura] = useState(0);
  const huellaInicial = useRef("");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { huellaInicial.current = huella; }, [apertura]);
  /* Lo escrito en un registro nuevo sigue aquí si la app se recarga, el sistema la
     cierra o la sesión vence. Cerrar el formulario, guardando o no, lo retira. */
  const conPendiente = useRef(false);
  useEffect(() => {
    if (!open || leaving) {
      if (conPendiente.current) { conPendiente.current = false; olvidarPendiente(); }
      return;
    }
    if (initialMovement || !profileId || asContribution || refundOn || !hayAlgoEscrito(null, { description, amount })) {
      if (conPendiente.current) { conPendiente.current = false; olvidarPendiente(); }
      return;
    }
    conPendiente.current = true;
    guardarPendiente(profileId, {
      type, description, amount, alcance, behavior, tags,
      ...(categoryId ? { categoryId } : {}),
      ...(!paymentChosen ? {} : paymentMethod === "credit"
        ? { cardId, cardCurrency, ...(installmentCount > 1 ? { installments: { count: installmentCount, interest: installmentInterest } } : {}) }
        : { accountId }),
      ...(instrumentId ? { instrumentId } : {}),
      // Con su día: retomado mañana, un gasto de hoy no pasa a ser de mañana.
      date, ...(time && !timeProposed ? { time } : {}), ...(incluido !== undefined ? { incluido } : {}),
      ...(transferOn ? { transfer: { fromId, toId, amountTo } } : {})
    });
    // `submissionError`: si no se pudo guardar, lo escrito vuelve a quedar aquí.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, leaving, huella, paymentChosen, submissionError]);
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
      initialMovement?.type === "household" || initialMovement?.type === "transfer" ? "expense" : initialMovement?.type ?? initialType;
    setType(startType);
    const traslado = initialMovement?.transferEdit;
    const abreReembolso = initialRefund && conReembolso && !draft;
    setTransferOn(Boolean(traslado) || abreReembolso);
    setRefundOn(abreReembolso);
    setRefundOf("");
    setParcial(false);
    setOrigen(OTRO_ORIGEN);
    setOrigenOtro("");
    setAvisar(true);
    setFromId(traslado?.fromId ?? "");
    setToId(traslado?.toId ?? "");
    setReturnOf("");
    setAmountTo(traslado?.amountToMinor != null ? montoEditable(traslado.amountToMinor / 100) : "");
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
    setOtroDia(false);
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
    /* Lo que es a medias lo dice su control: con «Por cobrar» también encendido,
       pasarlo a Personal dejaba a la otra persona debiendo el gasto entero. */
    const aMedias = Boolean(otro && initialMovement?.reimbursable && initialMovement.owedMinor != null);
    setReimbursable(!aMedias && (initialMovement?.reimbursable ?? false));
    setOwedBy(aMedias ? "" : initialMovement?.owedBy ?? "");
    setTags(initialMovement?.tags?.join(", ") ?? "");
    setPendingFiles([]);
    setCategorySplits((initialMovement?.splits ?? []).map((split) => filaDeReparto(split.categoryId, montoEditable(split.amountMinor / 100))));
    setAlcance(aMedias ? "medias" : "personal");
    setAlcanceElegido(Boolean(initialMovement));
    setPorNombre(0);
    deEsteLado.current = {};
    setRecibida(false);
    setCuentaDevolucion("");
    setFijo(null);
    fijosVistos.current = new Set();
    setDescartados(new Set());
    setEscribiendo(false);
    lecturaHecha.current = null;
    setSplitMode("even");
    setSplitAmounts({});
    setIncomeKind(initialMovement?.incomeKind ?? "otro");
    setIncomeKindChosen(Boolean(initialMovement));
    setDate(initialMovement?.date ?? todayISO());
    setTime(initialMovement ? initialMovement.time ?? "" : nowTimeStep());
    setTimeProposed(!initialMovement);
    setIncluido(undefined);
    if (!initialMovement && draft) {
      setType(draft.type);
      setDescription(draft.description ?? "");
      setAmount(draft.amount ?? "");
      setIncluido(draft.incluido);
      if (draft.alcance && alcances.some(([value]) => value === draft.alcance)) { setAlcance(draft.alcance); setAlcanceElegido(true); }
      if (draft.categoryId) {
        setCategoryId(draft.categoryId);
        setCategoryGroupId(groupIdForCategory(draft.categoryId) || selectableCategoryGroups[0]?.id || "");
        setCategoryChosen(true);
      } else if (draft.description && draft.type === "expense") {
        /* La línea rápida trae el nombre y no la subcategoría. */
        const hit = suggestCategory?.(draft.description, "expense", false);
        if (hit) { setCategoryId(hit.categoryId); setCategoryGroupId(""); setRuleHint(hit.porque); }
      }
      if (draft.cardId && cards.some((card) => card.id === draft.cardId)) {
        setPaymentMethod("credit");
        setCardId(draft.cardId);
        setCardCurrency(draft.cardCurrency ?? cards.find((card) => card.id === draft.cardId)?.currency ?? "PEN");
        if (draft.installments) { setInstallmentCount(draft.installments.count); setInstallmentInterest(draft.installments.interest ?? ""); }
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
      if (draft.transfer) { setTransferOn(true); setFromId(draft.transfer.fromId); setToId(draft.transfer.toId); setAmountTo(draft.transfer.amountTo ?? ""); }
    }
    setErrors({});
    setSubmissionError(null);
    setApertura((n) => n + 1);
    const previous = document.activeElement as HTMLElement | null;
    /* Corregir con el dedo: el foco va al título, no a un campo. El teclado
       tapaba media hoja antes de poder leer el movimiento. */
    const conDedo = Boolean(window.matchMedia?.("(pointer: coarse)").matches);
    const frame = requestAnimationFrame(() => (initialMovement ? (conDedo ? titleRef : descriptionRef) : amountRef).current?.focus());
    const handleKey = (event: KeyboardEvent) => {
      // Mientras la hoja sale (200 ms) ya no escucha: está cerrada.
      if (closeRef.current?.closest(".is-leaving")) return;
      const target = event.target instanceof Element ? event.target : null;
      const isFieldOverlay = Boolean(target?.closest(".datefield-pop, .select-list"));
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
  }, [open, vez, initialType, initialRefund, initialMovement, draft]);
  useFocoPerdido(open, () => closeRef.current?.closest<HTMLElement>('[role="dialog"]'), titleRef);
  useAtras(open, () => { if (!closeRef.current?.closest(".is-leaving")) pedirCierreRef.current(); });

  if (!open) return null;
  /* U8.9: con algo escrito no se descarta sin preguntar. Vale para todas las
     salidas: tocar fuera, arrastrar, la ✕ y Escape. Un Escape sobre la pregunta
     la cierra y deja el formulario como estaba. */
  // Se mira al cerrar, no al dibujar: la huella inicial se guarda después del dibujo.
  const sePerderiaAlgo = () => initialMovement
    ? huella !== huellaInicial.current || removedVouchers.length > 0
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
  /* Un gasto tuyo lleva el control; una devolución o algo que ya es de la casa, no. */
  const conAlcance = Boolean(household) && type === "expense" && !transferOn && !houseMembers && !initialMovement?.refundOf && !initialMovement?.householdLabel;
  const alcances: readonly (readonly [Alcance, string])[] = [["personal", "Personal"], ["casa", "La casa"], ...(otro ? [["medias", "A medias"] as const] : [])];
  const paymentSourceGroups: SelectGroup[] = [
    { label: "Cuentas (débito)", options: accounts.map((o) => ({ value: `acc:${o.id}`, label: conMoneda(o.name, o.currency), emoji: o.emoji })) },
    ...(cards.length ? [{ label: "Tarjetas (crédito)", options: cards.map((o) => ({ value: `card:${encodeURIComponent(o.id)}:${o.currency}`, label: conMoneda(o.name, o.currency), emoji: o.emoji })) }] : [])
  ];

  const applyRule = (text: string, forType: "income" | "expense" = type, elegida = categoryChosen, enLaCasa = forHousehold) => {
    if (elegida || !suggestCategory) return;
    const deLaCasa = forType === "expense" && enLaCasa;
    const hit = suggestCategory(text, forType, deLaCasa);
    const pool = forType === "income" ? incomeCategories : ((deLaCasa && householdCategories?.length ? householdCategories : categories) ?? []).filter((category) => !category.isIncome);
    if (!hit || !pool.some((item) => item.id === hit.categoryId)) {
      /* La puso la regla y el texto ya no la cumple: se va con ella. Quedaba
         marcada una categoría que nadie había elegido. */
      if (ruleHint && forType === type) { setRuleHint(null); setCategoryId(forType === "expense" ? "" : firstIncomeId); }
      return;
    }
    // Siempre se pone: al cambiar de libro, el mismo id se acababa de vaciar.
    setCategoryId(hit.categoryId);
    // Vacío, el grupo se resuelve al dibujar: el de la casa es de su libro.
    if (forType === "expense") setCategoryGroupId("");
    clearError("category");
    setRuleHint(hit.porque);
  };

  const cambiarAlcance = (next: Alcance, texto = description) => {
    if (next === alcance) return;
    setAlcance(next);
    setRecibida(false);
    clearError("returnedTo");
    clearError("householdInstallments");
    if ((next === "casa") === forHousehold) return;
    deEsteLado.current[forHousehold ? "casa" : "propio"] = { categoryId, elegida: categoryChosen, regla: ruleHint };
    const antes = deEsteLado.current[next === "casa" ? "casa" : "propio"];
    setCategoryId(antes?.categoryId ?? "");
    setCategoryChosen(antes?.elegida ?? false);
    setRuleHint(antes?.regla ?? null);
    // El grupo es de cada libro: se resuelve al dibujar, por la subcategoría.
    setCategoryGroupId("");
    setCategoriaAbierta(false);
    setCategoryTransition("none");
    if (short) setAllCategories(false);
    clearError("category");
    if (!antes?.elegida) applyRule(texto, "expense", false, next === "casa");
  };
  /* Un nombre cuyas últimas compras fueron todas de la casa la propone, y el
     rótulo dice por qué. Si el texto cambia y nadie tocó el control, se va. */
  const proponerAlcance = (texto: string): boolean => {
    if (alcanceElegido || !conAlcance || initialMovement) return false;
    const compras = lectura?.comprasDeLaCasa(texto) ?? 0;
    if (compras) {
      setPorNombre(compras);
      if (forHousehold) applyRule(texto); else cambiarAlcance("casa", texto);
      return true;
    }
    if (porNombre) { setPorNombre(0); cambiarAlcance("personal", texto); }
    return false;
  };
  const elegirAlcance = (next: Alcance) => { setAlcanceElegido(true); setPorNombre(0); cambiarAlcance(next); };

  const switchType = (next: "income" | "expense" | "transfer" | "refund") => {
    if (next === "transfer" || next === "refund") {
      if (transferOn && refundOn === (next === "refund")) return;
      setTransferOn(true);
      setRefundOn(next === "refund");
      setToId("");
      setErrors({});
      setSubmissionError(null);
      return;
    }
    if (transferOn) { setTransferOn(false); setRefundOn(false); setErrors({}); setSubmissionError(null); }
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
    if (!nombre) { setErrorNuevo("Escribe un nombre."); return; }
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
        aria-label={type === "income" ? "Nombre de la fuente nueva" : "Nombre de la subcategoría nueva"}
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
  ) : null;
  /* Crear es una ficha más de la cuadrícula, la última. */
  const fichaNueva = puedeCrear && !creando && (
    <button type="button" className="category-new" aria-label={type === "income" ? "Nueva fuente" : "Nueva subcategoría"} onClick={() => { setCreando(true); setErrorNuevo(undefined); }}>
      <span className="category-icon" aria-hidden="true"><IconAdd /></span>
      <span>Nueva</span>
    </button>
  );
  /* Seis fichas van de a tres y las demás de a cuatro. Cinco se reparten en
     tres y dos, a lo ancho: la cuadrícula nunca deja un hueco. */
  const fichas = availableCategories.length + (fichaNueva ? 1 : 0);
  const columnasDeFichas = fichas === 3 || fichas === 6 ? 3 : 4;
  const columnasDeCategorias = selectableCategoryGroups.length === 2 ? 2 : [3, 6, 9].includes(selectableCategoryGroups.length) ? 3 : 4;

  const chooseCategoryGroup = (index: number, focus = false, transition: CategoryTransition = "pointer") => {
    const group = selectableCategoryGroups[index];
    if (!group) return;
    setCategoriaAbierta(true);
    if (group.id !== activeCategoryGroupId) {
      setCategoryGroupId(group.id);
      setCategoryId("");
      setRuleHint(null);
      setCategoryTransition(transition);
    }
    if (focus) categoryGroupRefs.current[index]?.focus();
    else window.requestAnimationFrame(() => formRef.current?.querySelector(".subcategory-panel")?.scrollIntoView({ block: "nearest" }));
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
  const quickCategories = type === "expense"
    ? (houseCategoriesOn
      ? expenseCategories.slice(0, 7)
      : categoriasALaVista(expenseCategories, frequentCategoryIds))
    : [];
  /* La que ya viene puesta (un gasto repetido, la línea rápida, uno que llega
     del libro de la casa) se ve marcada aunque no sea de las de siempre. */
  const puesta = !allCategories && quickCategories.length >= 3 && !quickCategories.some((category) => category.id === categoryId)
    ? expenseCategories.find((category) => category.id === categoryId) : undefined;
  // Ocupa el sitio de la última: con «Otra», la cuadrícula queda siempre pareja.
  if (puesta) quickCategories.splice(quickCategories.length >= 7 ? 6 : quickCategories.length, 1, puesta);
  const conOtra = puedeCrear || expenseCategories.length > quickCategories.length;
  const fichasRapidas = quickCategories.length + (conOtra ? 1 : 0);
  /* El formulario corto: un gasto nuevo, sin «Más detalles». Lo demás —fecha,
     cuenta, descripción, cuotas, reparto— toma lo de siempre y se completa
     después en Inicio › Por revisar. */
  const short = !initialMovement && !asContribution && !transferOn && type === "expense" && !showMore;
  /* Por qué está marcado, en la línea del rótulo: debajo empujaba el resto del
     formulario mientras se escribía. */
  const motivo = porNombre > 0 && forHousehold ? `${porNombre} compras anteriores` : ruleHint;
  const showTaxonomy = type === "expense" && (allCategories || quickCategories.length < 3);
  const variasCategorias = selectableCategoryGroups.length > 1;
  // Con una subcategoría puesta, su categoría ya está abierta.
  const verSubcategorias = !variasCategorias || categoriaAbierta || selectedCategory !== "";
  const abrirCategorias = () => {
    setCategoriaAbierta(false);
    setAllCategories(true);
    window.requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>(".expense-taxonomy-field [role='radio'][tabindex='0']")?.focus());
  };
  const nombreDeCategoria = variasCategorias && selectedCategory && activeCategoryGroup
    ? <small className="registro-categoria"><MarcaCategoria color={activeCategoryGroup.color} antes />{activeCategoryGroup.name}</small> : null;
  /* Todo movimiento nuevo sin «Más detalles» lleva la fecha en una fila: Hoy,
     Ayer u Otro día, que abre el calendario ahí mismo. */
  const fechaCorta = !initialMovement && (transferOn || !showMore);
  const hoy = todayISO();
  const ayer = addDays(hoy, -1);
  const eligeDia = otroDia || (date !== hoy && date !== ayer);
  const cambiarFecha = (value: string) => {
    setDate(value);
    clearError("date");
    // Una hora inventada para otro día sería peor que ninguna.
    if (timeProposed) setTime(value === todayISO() ? nowTimeStep() : "");
  };
  /* La fila de la forma de pago: en todo movimiento NUEVO (corto o entero),
     gasto o ingreso. Al editar sigue el selector, que ya trae la suya. */
  const showPaymentChoices = !initialMovement && !asContribution;
  const choices = showPaymentChoices
    ? paymentChoices({ type, accounts, cards, instruments, frequent: propios ? [...bookAccounts.map((account) => `acc:${account.id}`), ...propios.frequent] : frequentPaymentKeys?.[type] })
    : [];
  const paymentRow = showPaymentChoices && choices.length > 0;
  // Con una sola cuenta y nada más no hay qué elegir: ya está elegida.
  const unicaForma = choices.length === 1 && choices[0]!.kind === "account";
  // Venir elegida vale lo mismo que tocarla: también trae su medio (Efectivo).
  const medioElegido = medioAlGuardar(instrumentId, unicaForma && !paymentChosen ? choices[0] : undefined);
  const paymentMissing = paymentRow && !paymentChosen && !unicaForma;
  /* Con el saldo de la cuenta guardado ese mismo día, un movimiento anterior a él
     ya está contado (T-111). Solo se ofrece si pudo ocurrir antes: la hora puesta
     sola no lo dice, la que elige la persona sí. Es opcional y no pide un paso. */
  const cuentasDelMovimiento = refundOn || asContribution ? [] : transferOn ? [fromId, toId]
    : type === "income" ? [selectedAccountId] : paymentMethod === "debit" ? [selectedAccountId] : [];
  const guardado = open && (transferOn || !paymentMissing) ? saldoDelDia(cuentasDelMovimiento, date, initialMovement?.id) : undefined;
  const horaDicha = time && !timeProposed && time !== initialMovement?.time ? time : undefined;
  const saldosPosibles = guardado?.horas.filter((at) => !horaDicha || horaDicha <= horaDelSaldo(at)) ?? [];
  const desdeSaldo = incluido !== undefined ? incluido : horaDicha ? saldosPosibles[0] ?? null : guardado?.desde ?? null;
  const primerSaldo = saldosPosibles.find((at) => desdeSaldo != null && at >= desdeSaldo);
  const enElSaldo = primerSaldo != null;
  const marcaDeSaldo = guardado ? marcaDelSaldo(guardado.horas, primerSaldo) : {};
  /* La hora puesta sola, o una posterior al saldo que la persona acaba de marcar, lo
     contradice y no se guarda. La que ya tenía el movimiento se conserva. */
  const horaAGuardar = enElSaldo && (timeProposed || (incluido != null && time > horaDelSaldo(primerSaldo))) ? undefined : time || undefined;
  const selectedPaymentKey = paymentMissing ? ""
    : type === "expense" && paymentMethod === "credit" ? `card:${selectedCardId}:${selectedCardCurrency}`
    : type === "expense" && instrumentId && choices.some((choice) => choice.key === `medio:${instrumentId}`) ? `medio:${instrumentId}`
    : `acc:${selectedAccountId}`;
  /* Un gasto de la casa pagado con lo propio: desde tu perfil lo dice el
     interruptor y, desde la casa, el medio elegido. */
  const conMedioPropio = type === "expense" && !transferOn && !paymentMissing && Boolean(propios) && esMedioPropio(paymentMethod === "credit" ? selectedCardId : selectedAccountId);
  const pagoPropio = forHousehold || conMedioPropio;
  /* Las preguntas de sí o no del formulario entero, juntas en una tarjeta. */
  const conAjustes = type === "expense" && !short && (pagoPropio || (alcance === "personal" && !houseMembers));
  /* Con muchas formas de pago se ven las cinco más usadas y «Otra»: seis fichas
     iguales, tres filas en el teléfono y dos en el escritorio. La elegida
     siempre está, en el sitio de la última si no era de las más usadas. */
  const elegidaFuera = choices.findIndex((choice) => choice.key === selectedPaymentKey) >= FORMAS_A_LA_VISTA;
  const choicesALaVista = allPayments || choices.length <= FORMAS_A_LA_VISTA + 1
    ? choices
    : choices.filter((choice, index) => index < FORMAS_A_LA_VISTA - (elegidaFuera ? 1 : 0) || choice.key === selectedPaymentKey);
  const fichasDePago = choicesALaVista.length + (choicesALaVista.length < choices.length ? 1 : 0);
  const columnasDePago = fichasDePago < 5 ? fichasDePago : fichasDePago % 4 === 0 ? 4 : 3;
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
    /* Desde «Otra», elegir con el dedo vuelve a las de siempre con ella puesta:
       el registro corto sigue corto. Con el teclado se queda, para recorrerlas. */
    if (allCategories && !focus && quickCategories.length >= 3) {
      setAllCategories(false);
      window.requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>(".quick-category-grid [aria-pressed='true']")?.focus());
      return;
    }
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
    const tipos = ["income", "expense", ...(conTransferencia ? ["transfer"] as const : []), ...(conReembolso ? ["refund"] as const : [])] as const;
    const total = tipos.length;
    let nextIndex: number | undefined;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") nextIndex = (index + 1) % total;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") nextIndex = (index + total - 1) % total;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = total - 1;
    if (nextIndex === undefined) return;
    event.preventDefault();
    switchType(tipos[nextIndex]!);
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

  /* La devolución: la casa repone lo que pagaste, o la otra persona su mitad.
     En cuotas la casa la repone cuota por cuota, así que ahí no se pregunta. */
  const typedMinor = parseMoneyToMinor(amount, selectedCurrency);
  /* Entre soles y dólares, el cambio que resulta de los dos montos: se compara
     con el del banco antes de guardar. */
  const cambio = crossCurrency ? tipoDeCambioResultante(
    { minor: typedMinor, currency: fromAccount!.currency },
    { minor: parseMoneyToMinor(amountTo, toAccount!.currency), currency: toAccount!.currency }
  ) : undefined;
  const parteDelOtro = Math.floor((typedMinor ?? 0) / 2) || undefined;
  const cuentasDeDevolucion = accounts.filter((account) => !account.archived && account.currency === selectedCurrency);
  const enCuotas = paymentMethod === "credit" && installmentCount >= 2;
  const conDevolucion = conAlcance && !initialMovement && cuentasDeDevolucion.length > 0
    && (alcance === "medias" || (forHousehold && !enCuotas && houseTransfer?.account.currency === selectedCurrency));
  const cuentaRecibida = cuentasDeDevolucion.some((account) => account.id === cuentaDevolucion) ? cuentaDevolucion
    : cuentasDeDevolucion.length === 1 ? cuentasDeDevolucion[0]!.id : "";
  /* Antes de guardar, el efecto del gasto (Gonzalo, 2026-12-22 y 23). Uno que se
     corrige ya está contado, así que ahí no va. */
  const gasto: GastoEnCurso | null = type === "expense" && !transferOn && typedMinor != null && typedMinor > 0 ? {
    amountMinor: typedMinor, currency: selectedCurrency, note: description.trim(), categoryId: selectedCategory || undefined, date, forHousehold: pagoPropio,
    source: paymentMissing ? undefined : paymentMethod === "credit" ? { kind: "card", id: selectedCardId } : { kind: "account", id: selectedAccountId }
  } : null;
  const estaEncendido = (franja: Extract<Franja, { tipo: "fijo" }>) => (fijo?.ruleId === franja.ruleId ? fijo.encendido : franja.encendido);
  const leerGasto = (): LecturaHecha => {
    if (!gasto || initialMovement) return SIN_LECTURA;
    const franja = lectura?.franja(gasto, descartados) ?? null;
    const fijoEncendido = franja?.tipo === "fijo" && estaEncendido(franja);
    /* Repartido, cada categoría recibe su parte. A medio llenar todavía no se
       sabe cuánto va a cada una, y no se muestra ningún límite. */
    const reparto = !pagoPropio && categorySplits.length > 0 ? buildCategorySplits({ categorySplits }, gasto.amountMinor, selectedCurrency) : undefined;
    const parts = !reparto ? undefined : "error" in reparto ? [] : reparto.map((parte) => ({ groupId: categories.find((category) => category.id === parte.categoryId)?.groupId, amountMinor: parte.amountMinor }));
    const after = previewExpense && (forHousehold || selectedCategory) ? previewExpense({
      amountMinor: gasto.amountMinor, currency: selectedCurrency, date, forHousehold, behavior: fijoEncendido ? "fixed" : behavior, note: gasto.note || undefined,
      split: forHousehold && splitMode === "custom" ? customSplit(splitAmounts, selectedCurrency) : undefined,
      categoryId: gasto.categoryId, groupId: activeCategoryGroupId, parts, source: gasto.source, inBalance: enElSaldo,
      installments: paymentMethod === "credit" ? installmentCount : 1,
      interestMinor: parseMoneyToMinor(installmentInterest, selectedCurrency) ?? 0,
      ...(franja?.tipo === "fijo" && fijoEncendido ? { recurringRuleId: franja.ruleId } : {}),
      ...(conDevolucion && recibida && cuentaRecibida ? { returned: { accountId: cuentaRecibida, amountMinor: forHousehold ? gasto.amountMinor : parteDelOtro ?? 0 } } : {})
    }) : null;
    const casa = lectura?.enCasa?.(gasto);
    /* La franja tiene lugar para un límite: el que queda con menos. */
    const limite = [after?.limit, ...(after?.moreLimits ?? [])].reduce((menor, uno) => (uno && (!menor || uno.leftMinor < menor.leftMinor) ? uno : menor), undefined);
    const cifras: CifraDespues[] = [
      ...(limite ? [{ key: "limite", label: limite.name, leftMinor: limite.leftMinor, totalMinor: limite.limitMinor }] : []),
      ...(casa?.partida ? [{ key: "partida", label: casa.partida.name, leftMinor: casa.partida.leftMinor, totalMinor: casa.partida.plannedMinor }] : []),
      ...(casa?.comun ? [{ key: "comun", label: "Cuenta común", leftMinor: casa.comun.leftMinor, totalMinor: casa.comun.beforeMinor }] : []),
      ...(after?.available ? [{ key: "disponible", label: FIGURES.disponible.label, leftMinor: after.available.leftMinor, totalMinor: after.available.availableMinor }] : [])
    ];
    return { after, franja, fijoEncendido, cifras };
  };
  /* Se calcula una vez por pausa: con cada tecla, los ciclos se leerían enteros. */
  const depende = [previewExpense, lectura, fijo, descartados];
  if (asentada === huella && (lecturaHecha.current?.clave !== huella || depende.some((parte, index) => parte !== lecturaHecha.current!.de[index]))) {
    lecturaHecha.current = { clave: huella, de: depende, valor: leerGasto() };
  }
  const { after, franja, fijoEncendido, cifras } = (gasto && lecturaHecha.current?.valor) || SIN_LECTURA;
  const showsAfter = Boolean(after && (after.limit || after.capacity || after.available));

  const destinosDelReembolso = reembolsado ? [
    ...(reembolsado.cardId ? [{ value: A_LA_TARJETA, label: refunds!.doc.creditCards.find((card) => card.id === reembolsado.cardId)?.name ?? "Tarjeta", emoji: "💳" }] : []),
    ...accounts.filter((account) => !account.archived && account.currency === reembolsado.currency).map((account) => ({ value: account.id, label: conMoneda(account.name, account.currency), emoji: account.emoji }))
  ] : [];
  const avisoEnviado = initialMovement?.refundNoticeId ? store.refundNotice(initialMovement.refundNoticeId) : undefined;
  const avisable = otro && refundPeople?.contacts.find((contact) => contact.id === otro.id);
  const contacto = refundOn ? refundPeople?.contacts.find((contact) => contact.name === origen) : undefined;
  // Con un solo destino no hay qué elegir.
  const destinoDelReembolso = destinosDelReembolso.some((option) => option.value === toId) ? toId : destinosDelReembolso.length === 1 ? destinosDelReembolso[0]!.value : "";
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    // Una hoja que sale ya se descartó: un Enter tardío no la guarda.
    if (leaving) return;
    if (refundOn) {
      const faltas: FormErrors = {};
      const minor = parseMoneyToMinor(amount, selectedCurrency);
      const montoMalo = errorDeMonto(amount, selectedCurrency);
      if (montoMalo) faltas.amount = montoMalo;
      else if (reembolsado && minor! > reembolsado.leftMinor) faltas.amount = `El máximo es ${formatMoney(reembolsado.leftMinor, reembolsado.currency)}.`;
      if (!reembolsado) faltas.refundOf = "Elige un gasto de la lista.";
      else if (!destinoDelReembolso) faltas.transferTo = "Elige la cuenta de destino.";
      if (!date) faltas.date = "Elige una fecha.";
      else if (reembolsado && date < reembolsado.date) faltas.date = `El gasto es del ${sinPuntoFinal(dayMonthLabel(reembolsado.date))}. Elige esa fecha o una posterior.`;
      setErrors(faltas);
      if (faltas.date) setOtroDia(true);
      if (Object.keys(faltas).length) { window.requestAnimationFrame(() => focusFirstInvalid(formRef.current)); return; }
      const failure = onSubmitRefund!({ movementId: refundOf, accountId: destinoDelReembolso === A_LA_TARJETA ? undefined : destinoDelReembolso, amountMinor: minor!, date, time: time || undefined, note: description.trim() || undefined,
        ...(reembolsado!.house ? { returnOf: reembolsado!.house.linkId } : { refundBy: (origen === OTRO_ORIGEN ? origenOtro.trim() : origen) || undefined, noticeTo: avisar ? contacto?.id : undefined }) });
      if (failure) { setSubmissionError(failure); window.requestAnimationFrame(() => submissionErrorRef.current?.focus()); return; }
      setErrors({}); setSubmissionError(null);
      setSaved(true);
      return;
    }
    if (transferOn) {
      const faltas: FormErrors = {};
      const minor = parseMoneyToMinor(amount, selectedCurrency);
      const received = crossCurrency ? parseMoneyToMinor(amountTo, toAccount!.currency) : undefined;
      const montoMalo = errorDeMonto(amount, selectedCurrency);
      if (montoMalo) faltas.amount = montoMalo;
      if (!fromAccount) faltas.funding = "Elige la cuenta de origen.";
      if (!toAccount) faltas.transferTo = "Elige la cuenta de destino.";
      else if (toId === fromId) faltas.transferTo = "Elige una cuenta distinta a la de origen.";
      else if (conLaCasa && fromAccount && toAccount.currency !== fromAccount.currency) faltas.transferTo = "La cuenta de la casa y la tuya deben tener la misma moneda.";
      if (!montoMalo && devuelto && minor! > devuelto.amountMinor) faltas.amount = `Supera el monto por devolver, ${formatMoney(devuelto.amountMinor, selectedCurrency)}.`;
      if (crossCurrency) { const recibidoMalo = errorDeMonto(amountTo, toAccount!.currency); if (recibidoMalo) faltas.amountTo = recibidoMalo; }
      if (!date) faltas.date = "Elige una fecha.";
      setErrors(faltas);
      if (Object.keys(faltas).length) { focusFirstInvalid(formRef.current); return; }
      olvidarPendiente();
      const failure = onSubmitTransfer!({ amountMinor: minor!, amountToMinor: received ?? undefined, fromId, toId, date, time: horaAGuardar, ...marcaDeSaldo, note: description.trim() || undefined, returnOf: devuelto?.linkId });
      if (failure) { setSubmissionError(failure); window.requestAnimationFrame(() => submissionErrorRef.current?.focus()); return; }
      setErrors({}); setSubmissionError(null);
      setSaved(true);
      return;
    }
    if (asContribution) {
      const contributionErrors: FormErrors = {};
      const minor = parseMoneyToMinor(amount, selectedCurrency);
      const montoMalo = errorDeMonto(amount, selectedCurrency);
      if (montoMalo) contributionErrors.amount = montoMalo;
      if (!date) contributionErrors.date = "Elige una fecha.";
      if (!contributor || aportanteValido(houseMembers, contributor) !== contributor) contributionErrors.category = "Elige quién aporta.";
      if (contributionAccounts && !selectedContributionAccountId) contributionErrors.funding = "Tu perfil personal no tiene una cuenta en esta moneda.";
      setErrors(contributionErrors);
      if (Object.keys(contributionErrors).length) { focusFirstInvalid(formRef.current); return; }
      const failure = onSubmitContribution!({ fromProfileId: contributor, amountMinor: minor!, date, note: description.trim() || undefined, fromAccountId: selectedContributionAccountId || undefined });
      if (failure) { setSubmissionError(failure); window.requestAnimationFrame(() => submissionErrorRef.current?.focus()); return; }
      setErrors({}); setSubmissionError(null);
      setSaved(true);
      return;
    }
    const nextErrors: FormErrors = {};
    /* La descripción es opcional (Gonzalo, 2026-12-12, investigación de
       microinteracciones): vacía, el movimiento se llama como su categoría. Se
       guarda vacía: cada pantalla ya pone el nombre de la categoría de HOY. */
    const montoMalo = errorDeMonto(amount, selectedCurrency);
    if (montoMalo) nextErrors.amount = montoMalo;
    if (!date) nextErrors.date = "Elige una fecha.";
    if (!selectedCategory) nextErrors.category = type === "income" ? "Elige una fuente de ingreso." : "Elige una subcategoría.";
    if (type === "income" && !selectedAccountId) nextErrors.funding = "Elige la cuenta de destino.";
    if (type === "expense" && paymentMethod === "debit" && !selectedAccountId) nextErrors.funding = "Elige la cuenta de débito.";
    if (type === "expense" && paymentMethod === "credit" && !selectedCardId) nextErrors.funding = "Elige la tarjeta de crédito.";
    if (paymentMissing) nextErrors.funding = type === "income" ? "Elige la cuenta de destino." : "Elige el medio de pago.";
    /* Los «por cobrar» de antes no guardaban a quién: corregirles otra cosa no
       lo exige ahora. Marcarlo hoy, sí. */
    const cobroSinNombre = Boolean(initialMovement?.reimbursable && !initialMovement.owedBy);
    if (type === "expense" && reimbursable && alcance === "personal" && !owedBy.trim() && !cobroSinNombre) nextErrors.owedBy = "Escribe el nombre del deudor.";
    if (type === "expense" && paymentMethod === "credit" && installmentCount >= 2 && installmentInterest.trim()) {
      // Empty stays valid on purpose — that is how "sin intereses" is expressed.
      const parsedInterest = parseMoneyToMinor(installmentInterest, selectedCurrency);
      if (parsedInterest == null || parsedInterest < 0) nextErrors.installments = "Ingresa un interés válido. Vacío equivale a sin intereses.";
    }
    if (conDevolucion && recibida && !cuentaRecibida) nextErrors.returnedTo = "Elige la cuenta de destino.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      /* Un error en algo que el corto no muestra abre el formulario entero.
         La forma de pago ya está a la vista en el corto. */
      if (nextErrors.funding && !paymentRow) { setShowMore(true); window.requestAnimationFrame(() => focusFirstInvalid(formRef.current)); return; }
      focusFirstInvalid(formRef.current);
      return;
    }
    /* Se lee el gasto como quedó, no como estaba en la última pausa; y un fijo
       sólo se enlaza si la franja llegó a decirlo. */
    const cumple = gasto && !initialMovement ? lectura?.franja(gasto, descartados) : undefined;
    const paga = cumple?.tipo === "fijo" && fijosVistos.current.has(cumple.ruleId) && estaEncendido(cumple) ? cumple.ruleId : undefined;
    const aMedias = type === "expense" && alcance === "medias" && otro;
    /* A medias con alguien que ya no está en la casa: su parte se conserva. */
    const parteSuelta = !otro && initialMovement?.owedMinor != null ? Math.min(initialMovement.owedMinor, typedMinor ?? 0) : undefined;
    /* Antes de guardar: cerrarse justo después no puede ofrecer lo ya registrado. */
    olvidarPendiente();
    const saveError = onSubmit({ ...(removedVouchers.length ? { removedVouchers } : {}), description: description.trim(), amount, type, behavior: paga ? "fixed" : behavior, categoryId: selectedCategory, date, time: horaAGuardar, ...marcaDeSaldo, paymentMethod, accountId: selectedAccountId, cardId: selectedCardId, cardCurrency: paymentMethod === "credit" ? selectedCardCurrency : undefined, medium: medium || undefined, instrumentId: medioElegido || undefined, incomeKind: type === "income" ? incomeKind : undefined, extraordinary: type === "income" ? isExtraordinaryKind(incomeKind) : undefined, refundOf: initialMovement?.refundOf, recurrence: "none", recurringRuleId: initialMovement?.recurringRuleId ?? paga, installmentCount: type === "expense" && paymentMethod === "credit" ? installmentCount : undefined, installmentInterest: type === "expense" && paymentMethod === "credit" ? installmentInterest : undefined, ...(aMedias
      ? { reimbursable: true, owedBy: aMedias.name, owedMinor: parteDelOtro }
      : { reimbursable: type === "expense" && !pagoPropio ? reimbursable : undefined, owedBy: type === "expense" && !pagoPropio && reimbursable ? owedBy.trim() : undefined, owedMinor: type === "expense" && !pagoPropio && reimbursable ? parteSuelta : undefined }), returnedTo: conDevolucion && recibida ? cuentaRecibida : undefined, returnNoticeTo: aMedias && conDevolucion && recibida && avisar ? avisable?.id : undefined, categorySplits: type === "expense" && !pagoPropio && categorySplits.length ? categorySplits : undefined, forHousehold: type === "expense" ? pagoPropio : undefined, shareMedium: type === "expense" && pagoPropio ? shareMedium : undefined, splitMode: type === "expense" && pagoPropio ? splitMode : undefined, splitAmounts: type === "expense" && pagoPropio && splitMode === "custom" ? splitAmounts : undefined, tags, quickCapture: short && !pagoPropio && !description.trim() });
    if (saveError) {
      setSubmissionError(saveError);
      window.requestAnimationFrame(() => submissionErrorRef.current?.focus());
      return;
    }
    if (!initialMovement && pendingFiles.length) onAttachPending?.(pendingFiles);
    setPendingFiles([]);
    setRemovedVouchers([]);
    setErrors({});
    setSubmissionError(null);
    setSaved(true);
  };

  const descripcion = (
    <label className={`field ${errors.description ? "is-error" : ""}`.trim()}>
      <span className={initialMovement ? undefined : "sr-only"}>{asContribution ? "Nota" : "Descripción"} <small>opcional</small></span>
      <input ref={descriptionRef} value={description} onChange={(event) => { setDescription(event.target.value); clearError("description"); if (!proponerAlcance(event.target.value) && !porNombre) applyRule(event.target.value); }} placeholder={initialMovement ? "Ej. mercado semanal" : asContribution ? "Nota (opcional)" : "Descripción (opcional)"} maxLength={72} aria-invalid={Boolean(errors.description)} aria-describedby={errors.description ? `${titleId}-description-error` : undefined} />
      <FieldError id={`${titleId}-description-error`}>{errors.description}</FieldError>
    </label>
  );
  /* Escribir «ube» ofrece «Uber al trabajo» con su categoría: un toque deja las
     dos cosas puestas. El monto y la forma de pago se siguen poniendo a mano. */
  const sugeridos = initialMovement || transferOn || asContribution || forHousehold ? [] : sugerirNombres(usedNames, description, type)
    .map((name) => (type === "expense" ? { ...name, categoryId: suggestCategory?.(name.label, "expense", false)?.categoryId ?? name.categoryId } : name))
    .map((name) => ({ ...name, category: categories.find((category) => category.id === name.categoryId && Boolean(category.isIncome) === (type === "income")) }))
    .filter((name) => name.category);
  const nombresSugeridos = sugeridos.length > 0 && (
    <div className="registro-sugeridos" role="group" aria-label="Descripciones anteriores">
      {sugeridos.map((name) => (
        <button key={name.label} type="button" className="registro-opcion" onClick={() => {
          setDescription(name.label);
          if (proponerAlcance(name.label)) return;
          if (type === "income") { setCategoryChosen(true); setRuleHint(null); setCategoryId(name.categoryId); clearError("category"); }
          else pickQuickCategory(name.categoryId);
        }}>
          {name.category!.emoji && <span className="registro-opcion-emoji" aria-hidden="true"><Glifo emoji={name.category!.emoji} /></span>}
          <span>{name.label}</span>
          <small>{name.category!.name}</small>
        </button>
      ))}
    </div>
  );
  /* La ficha de una categoría o una fuente: el emoji sobre un disco de su
     color y el nombre debajo. La misma en las de siempre, en el grupo abierto
     y en los ingresos. */
  const disco = (category: DisplayCategory) => {
    const Icon = category.icon;
    return <span className="category-icon" aria-hidden="true" style={{ "--tono": category.color } as React.CSSProperties}><Glifo emoji={category.emoji} fallback={<Icon />} /></span>;
  };
  /* Con tarjeta, en cuántas cuotas: un campo en el formulario entero y una fila
     más de la tarjeta de abajo en el corto. */
  // Un reembolso no se paga en cuotas; si ya las tenía, se siguen viendo.
  const conCuotas = type === "expense" && paymentMethod === "credit" && !paymentMissing && (!initialMovement?.refund || (initialMovement.installmentCount ?? 1) >= 2);
  const campoDeCuotas = conCuotas && (
            <div className={`field ${installmentCount >= 2 ? "es-media" : ""} ${errors.householdInstallments ? "is-error" : ""}`}>
              <span>Cuotas</span>
              <Select
                value={String(installmentCount)}
                onChange={(value) => { setInstallmentCount(Number(value)); clearError("installments"); clearError("householdInstallments"); }}
                ariaLabel="Número de cuotas"
                options={opcionesDeCuotas(initialMovement?.installmentCount)}
              />
              <FieldError id={`${titleId}-household-installments-error`}>{errors.householdInstallments}</FieldError>
            </div>
          
  );
  const campoDeInteres = conCuotas && installmentCount >= 2 && (
            <div className={`field es-media ${errors.installments ? "is-error" : ""}`}>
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
          
  );
  /* Elegir el gasto pone su monto y la cuenta desde la que se paga la tarjeta
     con que se hizo: devolverlo es elegir la cuenta de la casa y guardar. */
  const elegirDevolucion = (linkId: string) => {
    const item = houseTransfer?.returns.find((entry) => entry.linkId === linkId);
    const propuesto = devuelto ? montoEditable(devuelto.amountMinor / 100) : "";
    setReturnOf(item?.linkId ?? "");
    if (!amount.trim() || amount === propuesto) setAmount(item ? montoEditable(item.amountMinor / 100) : "");
    if (item?.accountId && (!toId || toId === houseAccount?.id)) setToId(item.accountId);
    clearError("amount"); clearError("transferTo");
  };
  const elegirCuenta = (cual: "from" | "to", id: string) => {
    if (cual === "from") setFromId(id); else setToId(id);
    if (houseAccount) {
      const otra = cual === "from" ? toId : fromId;
      if (otra === id) { if (cual === "from") setToId(""); else setFromId(""); }
      else if (cual === "from" && !toId && id !== houseAccount.id && accounts.filter((account) => !account.archived).length === 2) setToId(accounts.find((account) => !account.archived && account.id !== id)!.id);
      const sale = cual === "from" ? id : otra === id ? "" : fromId;
      if (sale !== houseAccount.id) { if (returnOf) elegirDevolucion(""); }
      else if (fromId !== houseAccount.id && houseTransfer!.returns[0]) elegirDevolucion(houseTransfer!.returns[0].linkId);
      clearError("funding"); clearError("transferTo");
      return;
    }
    /* Con dos cuentas, elegir una ya dice la otra; y la misma en los dos lados se cruza. */
    const [otra, setOtra] = cual === "from" ? [toId, setToId] as const : [fromId, setFromId] as const;
    const vivas = accounts.filter((account) => !account.archived);
    if (vivas.length === 2) setOtra(vivas.find((account) => account.id !== id)?.id ?? otra);
    else if (otra === id) setOtra("");
    clearError("funding"); clearError("transferTo");
  };
  const opcionesDeCuenta = [
    ...accounts.map((account) => ({ value: account.id, label: conMoneda(account.name, account.currency), emoji: account.emoji })),
    ...(houseAccount ? [{ value: houseAccount.id, label: conMoneda(houseAccount.name, houseAccount.currency), emoji: "🏠" }] : [])
  ];
  const transferencia = (
    <>
      <div className={`field ${errors.funding ? "is-error" : ""}`.trim()}>
        <span>Cuenta de origen</span>
        <Select value={fromId} onChange={(id) => elegirCuenta("from", id)} ariaLabel="Cuenta de origen" placeholder="Elegir" options={opcionesDeCuenta} invalid={Boolean(errors.funding)} describedBy={errors.funding ? `${titleId}-from-error` : undefined} />
        <FieldError id={`${titleId}-from-error`}>{errors.funding}</FieldError>
      </div>
      {porDevolver.length > 0 && (
        <div className="field">
          <span>Gasto por devolver</span>
          <Select value={returnOf || SIN_GASTO} onChange={(id) => elegirDevolucion(id === SIN_GASTO ? "" : id)} ariaLabel="Gasto por devolver"
            options={[...porDevolver.map((item) => ({ value: item.linkId, label: `${item.label}, ${formatMoney(item.amountMinor, houseAccount!.currency)}` })), { value: SIN_GASTO, label: "Otro concepto" }]} />
        </div>
      )}
      <div className={`field ${errors.transferTo ? "is-error" : ""}`.trim()}>
        <span>Cuenta de destino</span>
        <Select value={toId} onChange={(id) => elegirCuenta("to", id)} ariaLabel="Cuenta de destino" placeholder="Elegir" options={opcionesDeCuenta} invalid={Boolean(errors.transferTo)} describedBy={errors.transferTo ? `${titleId}-to-error` : undefined} />
        <FieldError id={`${titleId}-to-error`}>{errors.transferTo}</FieldError>
      </div>
      {crossCurrency && (
        <label className={`field ${errors.amountTo ? "is-error" : ""}`.trim()}>
          <span>Monto recibido</span>
          <span className="input-affix"><b>{simboloDeMoneda(toAccount!.currency)}</b><input inputMode="decimal" value={amountTo} onChange={(event) => { setAmountTo(event.target.value); clearError("amountTo"); }} placeholder="0.00" aria-invalid={Boolean(errors.amountTo)} aria-describedby={errors.amountTo ? `${titleId}-amount-to-error` : undefined} /></span>
          {cambio && <small className="field-hint">{cambio}</small>}
          <FieldError id={`${titleId}-amount-to-error`}>{errors.amountTo}</FieldError>
        </label>
      )}
    </>
  );
  const montoDelReembolso = (item?: Refundable) => item ? montoEditable((item.pendingMinor ?? item.leftMinor) / 100) : "";
  const shared = Boolean(houseMembers);
  const origenes = refundPeople ? [...refundPeople.contacts.map((contact) => contact.name), ...refundPeople.others] : [];
  // El gasto va primero: al elegirlo se completa el monto.
  const gastoReembolsado = refundOn && (
    <div className={`field registro-reembolso ${errors.refundOf ? "is-error" : ""}`.trim()} role="group" aria-labelledby={`${titleId}-refund-label`} tabIndex={errors.refundOf ? -1 : undefined} aria-invalid={Boolean(errors.refundOf) || undefined}
      // Enter en el buscador busca; no guarda el formulario.
      onKeyDown={(event) => { if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault(); }}>
      <span id={`${titleId}-refund-label`}>Gasto reembolsado</span>
      <FieldError id={`${titleId}-refund-error`}>{errors.refundOf}</FieldError>
      {/* Al pasar de guardar uno a editar otro, el primer dibujo todavía trae `refundOn` y ya no trae `refunds`. */}
      {refunds && <PurchasePicker de="gasto" doc={refunds.doc} purchases={gastosReembolsables} houseFaces={carasDeLaCasa} value={refundOf} onChange={(id) => {
        /* Elegir el gasto propone su monto; uno escrito a mano se respeta. */
        if (!amount.trim() || amount === montoDelReembolso(reembolsado)) setAmount(montoDelReembolso(refunds.items.find((item) => item.movementId === id)));
        const item = refunds.items.find((entry) => entry.movementId === id);
        setRefundOf(id);
        setParcial(Boolean(item?.pendingMinor && item.pendingMinor < item.leftMinor));
        setOrigen(origenes.find((name) => name.toLocaleLowerCase("es-PE") === item?.owedBy?.toLocaleLowerCase("es-PE")) ?? OTRO_ORIGEN);
        setOrigenOtro("");
        setToId(item?.house?.accountId ?? "");
        clearError("refundOf"); clearError("amount"); clearError("transferTo"); clearError("date");
      }} />}
    </div>
  );
  /* Una pregunta de sí o no: la fila entera se aprieta y el interruptor de la
     app dice cómo quedó. */
  const interruptor = (texto: string, on: boolean, cambiar: () => void, describedBy?: string) => (
    <button type="button" role="switch" className="registro-fila" aria-checked={on} aria-describedby={describedBy} onClick={cambiar}>
      <span>{texto}</span>
      <span className={`toggle ${on ? "on" : ""}`.trim()} aria-hidden="true"><span /></span>
      <ToqueIPhone />
    </button>
  );
  const filaDelSaldo = saldosPosibles.length > 0 && saldosPosibles.map((at, i) => {
    const puesto = enElSaldo && at >= primerSaldo;
    return <Fragment key={at}>{interruptor(`Incluido en el saldo ${/^1:/.test(horaDe(at)) ? "de la" : "de las"} ${horaDe(at)}`, puesto, () => setIncluido(puesto ? saldosPosibles[i + 1] ?? null : at))}</Fragment>;
  });
  /* Total o parcial y de quién viene. Escribir un monto menor también lo hace parcial. */
  const alcanceReembolso = reembolsado && (
    <div className="registro-lista">
      <div className="registro-fila es-segmento">
        <span id={`${titleId}-parcial`}>Reembolso</span>
        <div className="registro-dias" role="group" aria-labelledby={`${titleId}-parcial`}>
          {([["Total", false], ["Parcial", true]] as const).map(([label, value]) => (
            <button key={label} type="button" aria-pressed={parcial === value} className={parcial === value ? "selected" : ""} onClick={() => {
              setParcial(value);
              const total = montoEditable(reembolsado.leftMinor / 100);
              if (!value) setAmount(total);
              else if (amount === total) { setAmount(""); amountRef.current?.focus(); }
              clearError("amount");
            }}><span>{label}</span></button>
          ))}
        </div>
      </div>
    </div>
  );
  const origenReembolso = reembolsado && (reembolsado.house
    ? <div className="registro-lista"><div className="registro-fila"><span>Origen</span><strong>{houseTransfer?.account.name ?? "La casa"}</strong></div></div>
    : <>
      {!shared && <div className="field">
        <span>Origen</span>
        <Select value={origen} onChange={setOrigen} ariaLabel="Origen del reembolso" groups={[
          ...(refundPeople?.contacts.length ? [{ label: "Contactos", options: refundPeople.contacts.map(({ name }) => ({ value: name, label: name })) }] : []),
          { label: "Otros", options: [...(refundPeople?.others ?? []).map((name) => ({ value: name, label: name })), { value: OTRO_ORIGEN, label: "Otra persona o comercio" }] }
        ]} />
      </div>}
      {origen === OTRO_ORIGEN && <label className="field">
        <span>{shared ? "Origen" : "Nombre"} <small>opcional</small></span>
        <input value={origenOtro} onChange={(event) => setOrigenOtro(event.target.value)} maxLength={40} autoComplete="off" />
      </label>}
      {contacto && <div className="registro-lista">{interruptor(`Aviso a ${contacto.name}`, avisar, () => setAvisar(!avisar), avisar ? `${titleId}-aviso` : undefined)}</div>}
      {contacto && avisar && <p id={`${titleId}-aviso`} className="field-hint">Incluye el gasto, el monto y la fecha.</p>}
    </>);
  const destinoReembolso = reembolsado && (
        <div className={`field ${errors.transferTo ? "is-error" : ""}`.trim()}>
          <span>{reembolsado.cardId ? "Cuenta o tarjeta de destino" : "Cuenta de destino"}</span>
          <Select value={destinoDelReembolso} onChange={(id) => { setToId(id); clearError("transferTo"); }} ariaLabel="Destino del reembolso" placeholder="Elegir" options={destinosDelReembolso} invalid={Boolean(errors.transferTo)} describedBy={errors.transferTo ? `${titleId}-refund-to-error` : undefined} />
          <FieldError id={`${titleId}-refund-to-error`}>{errors.transferTo}</FieldError>
        </div>
  );
  /* Un gasto de la casa pagado con lo propio baja el próximo depósito: se ve
     antes de guardar. Con la devolución ya recibida, el depósito no cambia. */
  const entrePersonas = splitMode === "custom" ? customSplit(splitAmounts, selectedCurrency) : undefined;
  const entrePersonasCompleto = splitMode !== "custom" || Object.values(entrePersonas?.shares ?? {}).reduce((sum, share) => sum + share, 0) === typedMinor;
  const deposito = !initialMovement && pagoPropio && !(conDevolucion && recibida) && entrePersonasCompleto && type === "expense" && !transferOn && typedMinor != null && typedMinor > 0
    ? depositChange?.({ amountMinor: typedMinor, date, categoryId: selectedCategory || undefined, split: entrePersonas, installmentCount: paymentMethod === "credit" ? installmentCount : 1 }) : undefined;
  const conTransferencia = Boolean(onSubmitTransfer) && accounts.filter((account) => !account.archived).length >= (houseAccount ? 1 : 2) && !initialMovement && !houseMembers;
  const nombreDelTipo = refundOn || initialMovement?.refund ? "reembolso" : transferOn ? "transferencia" : type === "income" ? (asContribution ? "aporte" : "ingreso") : "gasto";

  return (
    <div className={`dialog-backdrop${leaving ? " is-leaving" : ""}`} inert={leaving || undefined} onMouseDownCapture={toquesDeLaHoja} onClickCapture={toquesDeLaHoja} onMouseDown={(event) => {
      if (event.target !== event.currentTarget || leaving) return;
      /* U8.9: rozar fuera con algo escrito ya no lo descarta: se pregunta. */
      pedirCierre();
    }}>
      <section className={`movement-dialog registro${leaving ? " is-leaving" : ""}`} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-hidden={leaving || undefined}>
        <span className="dialog-grabber" aria-hidden="true" onPointerDown={empezarArrastre}><i /></span>
        <header className="dialog-header" onPointerDown={empezarArrastre}>
          <h2 id={titleId} ref={titleRef} tabIndex={-1}>{`${initialMovement ? "Editar" : transferOn && !refundOn ? "Nueva" : "Nuevo"} ${nombreDelTipo}`}</h2>
          <button ref={closeRef} className="icon-button" onClick={pedirCierre} aria-label="Cerrar formulario"><IconClose size={19} /></button>
        </header>
        <form ref={formRef} className="dialog-form" onSubmit={submit} noValidate
          onFocus={(event) => setEscribiendo(event.target instanceof HTMLInputElement && Boolean(window.matchMedia?.("(pointer: coarse)").matches))}
          onBlur={() => setEscribiendo(false)}
          onClick={(event) => {
            /* Safari deja el teclado abierto al tocar una ficha: se cierra, y con él
               vuelve la franja. */
            const activo = document.activeElement;
            if (escribiendo && activo instanceof HTMLInputElement && (event.target as HTMLElement).closest("button")) activo.blur();
          }}>
          <div className={`dialog-body ${initialMovement || showMore || errors.owedBy || errors.installments ? "show-more" : ""}`.trim()}>
          {/* Gasto o ingreso, siempre: el formulario corto lo escondía y el «+»
              quedaba sólo para gastos, y si se abría como ingreso, tocar Gasto
              hacía desaparecer el selector (Gonzalo, 2026-12-12: «asegúrate que
              el más sea para gasto o para ingreso»). */}
          {!editsTransfer && !initialMovement?.refund && <div className={`movement-switch ${conTransferencia && conReembolso ? "con-cuatro" : conTransferencia || conReembolso ? "con-tres" : ""}`.trim()} role="radiogroup" aria-label="Tipo de movimiento">
            <button ref={(node) => { movementTypeRefs.current[0] = node; }} type="button" role="radio" tabIndex={!transferOn && type === "income" ? 0 : -1} className={!transferOn && type === "income" ? "selected" : ""} onClick={() => switchType("income")} onKeyDown={(event) => handleMovementTypeKeyDown(event, 0)} aria-checked={!transferOn && type === "income"}><IconInflow /> {houseMembers?.length && onSubmitContribution && !initialMovement ? "Aporte" : "Ingreso"}</button>
            <button ref={(node) => { movementTypeRefs.current[1] = node; }} type="button" role="radio" tabIndex={!transferOn && type === "expense" ? 0 : -1} className={!transferOn && type === "expense" ? "selected expense" : ""} onClick={() => switchType("expense")} onKeyDown={(event) => handleMovementTypeKeyDown(event, 1)} aria-checked={!transferOn && type === "expense"}><IconOutflow /> Gasto</button>
            {conTransferencia && <button ref={(node) => { movementTypeRefs.current[2] = node; }} type="button" role="radio" tabIndex={transferOn && !refundOn ? 0 : -1} className={transferOn && !refundOn ? "selected" : ""} onClick={() => switchType("transfer")} onKeyDown={(event) => handleMovementTypeKeyDown(event, 2)} aria-checked={transferOn && !refundOn}><IconTransfer /> Transferencia</button>}
            {conReembolso && <button ref={(node) => { movementTypeRefs.current[conTransferencia ? 3 : 2] = node; }} type="button" role="radio" tabIndex={refundOn ? 0 : -1} className={refundOn ? "selected" : ""} onClick={() => switchType("refund")} onKeyDown={(event) => handleMovementTypeKeyDown(event, conTransferencia ? 3 : 2)} aria-checked={refundOn}><IconRefund /> Reembolso</button>}
          </div>}

          {submissionError && (
            <div ref={submissionErrorRef} className="form-error submission-error" role="alert" tabIndex={-1}>
              <strong>No se pudo guardar el movimiento.</strong>
              <p>{submissionError} Los datos siguen en el formulario.</p>
            </div>
          )}
          {/* Cada falta se dice al lado de su campo; el resumen queda para el lector de pantalla. */}
          {Object.keys(errors).length > 0 && (
            <div className="form-error sr-only" role="alert">
              <strong>Revisa {Object.keys(errors).length === 1 ? "este detalle" : "estos detalles"}:</strong>
              <ul>{Object.values(errors).map((error) => <li key={error}>{error}</li>)}</ul>
            </div>
          )}

          {gastoReembolsado}
          {refundOn && alcanceReembolso}
          {initialMovement?.refundOfLabel && <div className="registro-lista"><div className="registro-fila"><span>Gasto reembolsado</span><strong>{initialMovement.refundOfLabel}</strong></div>
            {initialMovement.refundBy && <div className="registro-fila"><span>Origen</span><strong>{initialMovement.refundBy}</strong></div>}
            {avisoEnviado && <div className="registro-fila"><span>Aviso</span><strong>{refundNoticeState(avisoEnviado)}</strong></div>}</div>}
            <label className={`field registro-monto ${errors.amount ? "is-error" : ""}`}>
              <span>Monto</span>
              <span className="input-affix"><b>{currencySymbol}</b><input ref={amountRef} value={amount} onChange={(event) => { setAmount(event.target.value); if (reembolsado) setParcial(parseMoneyToMinor(event.target.value, selectedCurrency) !== reembolsado.leftMinor); clearError("amount"); }} inputMode="decimal" placeholder="0.00" style={{ "--ancho": `${Math.max(4, amount.length)}ch` } as React.CSSProperties} aria-label={selectedCurrency === "PEN" ? "Monto en soles" : `Monto en ${selectedCurrency}`} aria-invalid={Boolean(errors.amount)} aria-describedby={errors.amount ? `${titleId}-amount-error` : undefined} /></span>
              <FieldError id={`${titleId}-amount-error`}>{errors.amount}</FieldError>
            </label>
          {descripcion}
          {nombresSugeridos}
          {refundOn ? <>{origenReembolso}{destinoReembolso}</> : transferOn && transferencia}
          {conAlcance && (
            <div className="registro-lista">
              <div className="registro-fila es-segmento">
                <span id={`${titleId}-alcance`}>Tipo</span>
                <div className="registro-dias" role="radiogroup" aria-labelledby={`${titleId}-alcance`}>
                  {alcances.map(([value, label], index) => (
                    <button key={value} ref={(node) => { alcanceRefs.current[index] = node; }} type="button" role="radio" aria-checked={alcance === value} tabIndex={alcance === value ? 0 : -1} className={alcance === value ? "selected" : ""}
                      onClick={() => elegirAlcance(value)}
                      onKeyDown={(event) => {
                        const paso = ["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : ["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 0;
                        if (!paso) return;
                        event.preventDefault();
                        const next = (index + paso + alcances.length) % alcances.length;
                        elegirAlcance(alcances[next]![0]);
                        alcanceRefs.current[next]?.focus();
                      }}><span>{label}</span></button>
                  ))}
                </div>
              </div>
            </div>
          )}
          {!transferOn && <>
            {/* Sólo con el formulario en blanco: al escribir un monto ya no hace falta.
                La forma de pago se sigue eligiendo cada vez. */}
            {short && !forHousehold && !amount.trim() && !description.trim() && repeated.length > 0 && (
              <div className="field quick-repeat">
                <span id={`${titleId}-repeat-label`}>Frecuentes</span>
                <div className="quick-repeat-row" role="group" aria-labelledby={`${titleId}-repeat-label`}>
                  {repeated.map((gasto) => (
                    <button key={gasto.label} type="button" className="registro-opcion" onClick={() => {
                      setAmount(montoEditable(gasto.amountMinor / 100));
                      setDescription(notaPropia(gasto.label, categories.find((category) => category.id === gasto.categoryId && !category.isIncome)?.name));
                      pickQuickCategory(gasto.categoryId);
                      clearError("amount");
                    }}>
                      {gasto.emoji && <span className="registro-opcion-emoji" aria-hidden="true"><Glifo emoji={gasto.emoji} /></span>}
                      <span>{gasto.label}</span>
                      <small>{formatMoney(gasto.amountMinor, "PEN")}</small>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {type === "expense" && !showTaxonomy && (
              <div className={`field quick-categories ${errors.category ? "is-error" : ""}`.trim()}>
                <span id={`${titleId}-quick-label`}>{houseCategoriesOn ? `Subcategoría de ${household?.name ?? "la casa"}` : "Subcategoría"}{motivo && <small className="registro-porque" aria-live="polite">{motivo}</small>}{nombreDeCategoria}</span>
                <div className={`category-grid quick-category-grid ${fichasRapidas === 5 ? "van-cinco" : ""}`.trim()} role="group" aria-labelledby={`${titleId}-quick-label`} style={{ "--columnas": fichasRapidas === 3 || fichasRapidas === 6 ? 3 : 4 } as React.CSSProperties}>
                  {quickCategories.map((category, index) => {
                    const on = selectedCategory === category.id;
                    return (
                      <button type="button" key={category.id} aria-pressed={on} aria-invalid={index === 0 && errors.category ? true : undefined} aria-describedby={errors.category ? `${titleId}-category-error` : undefined} className={on ? "selected" : ""} title={category.name} onClick={() => pickQuickCategory(category.id)}>
                        {disco(category)}
                        <span>{category.name}</span>
                      </button>
                    );
                  })}
                  {conOtra && (
                    <button type="button" className="quick-category-more" aria-expanded={false} onClick={abrirCategorias}>
                      <span className="category-icon" aria-hidden="true"><IconMore /></span>
                      <span>Otra</span>
                    </button>
                  )}
                </div>
                <FieldError id={`${titleId}-category-error`}>{errors.category}</FieldError>
              </div>
            )}
            {ruleHint && (type === "income" || showTaxonomy) && <p className="field-hint rule-hint" aria-live="polite">{ruleHint}</p>}
          {asContribution ? null : type === "income" ? (
            <fieldset className={`category-field ${errors.category ? "is-error" : ""}`} aria-invalid={Boolean(errors.category)} aria-describedby={errors.category ? `${titleId}-category-error` : undefined}>
              <legend id={`${titleId}-category-label`}>Fuente</legend>
              <div className={`category-grid ${fichas === 5 ? "van-cinco" : ""}`.trim()} role="radiogroup" aria-labelledby={`${titleId}-category-label`} style={{ "--columnas": columnasDeFichas } as React.CSSProperties}>
                {availableCategories.map((category, index) => {
                  const selected = selectedCategory === category.id;
                  return (
                    <button type="button" role="radio" key={category.id} ref={(node) => { categoryRefs.current[index] = node; }} tabIndex={selected ? 0 : -1} className={selected ? "selected" : ""} onClick={() => chooseCategory(index)} onKeyDown={(event) => handleCategoryKeyDown(event, index)} aria-checked={selected}>
                      {disco(category)}
                      <span>{category.name}</span>
                    </button>
                  );
                })}
                  {fichaNueva}
              </div>
              {altaEnLinea}
              <FieldError id={`${titleId}-category-error`}>{errors.category}</FieldError>
            </fieldset>
          ) : !showTaxonomy ? null : (
            <fieldset className={`category-field expense-taxonomy-field ${errors.category ? "is-error" : ""}`} aria-invalid={Boolean(errors.category)} aria-describedby={errors.category ? `${titleId}-category-error` : undefined}>
              <legend className="sr-only" id={`${titleId}-category-label`}>Clasificación</legend>
              {/* Con un solo grupo no hay nada que elegir. */}
              {variasCategorias && <section className="taxonomy-level taxonomy-groups" aria-labelledby={`${titleId}-category-group-label`}>
                <header className="taxonomy-level-head">
                  <span id={`${titleId}-category-group-label`}>Categoría</span>
                </header>
                <div className={`category-group-grid ${selectableCategoryGroups.length === 5 ? "van-cinco" : ""}`.trim()} style={{ "--columnas": columnasDeCategorias, "--ultima": columnasDeCategorias - (selectableCategoryGroups.length - 1) % columnasDeCategorias } as React.CSSProperties} role="radiogroup" aria-labelledby={`${titleId}-category-group-label`}>
                  {selectableCategoryGroups.map((group, index) => {
                    const selected = verSubcategorias && activeCategoryGroupId === group.id;
                    const count = expenseCategories.filter((category) => group.id === UNGROUPED_CATEGORY_GROUP_ID
                      ? !category.groupId || !declaredGroupIds.has(category.groupId)
                      : category.groupId === group.id).length;
                    return (
                      <button
                        type="button"
                        role="radio"
                        key={group.id}
                        ref={(node) => { categoryGroupRefs.current[index] = node; }}
                        tabIndex={selected || (!verSubcategorias && index === 0) ? 0 : -1}
                        className={selected ? "selected" : ""}
                        style={{ "--category-accent": group.color } as React.CSSProperties}
                        onClick={() => chooseCategoryGroup(index)}
                        onKeyDown={(event) => handleCategoryGroupKeyDown(event, index)}
                        aria-label={`${group.name}, ${count} ${count === 1 ? "subcategoría" : "subcategorías"}`}
                        aria-checked={selected}
                      >
                        <span className="category-group-icon" aria-hidden="true"><MarcaCategoria color={group.color} /></span>
                        <span>{group.name}</span>
                      </button>
                    );
                  })}
                </div>
              </section>}

              {verSubcategorias && <section
                key={activeCategoryGroupId}
                className="taxonomy-level subcategory-panel"
                data-transition={categoryTransition}
                data-category-group={activeCategoryGroupId}
                style={{ "--category-accent": activeCategoryGroup?.color } as React.CSSProperties}
                aria-labelledby={`${titleId}-subcategory-label`}
                aria-live="polite"
              >
                <header className="taxonomy-level-head">
                  <span id={`${titleId}-subcategory-label`}>Subcategoría</span>
                  {variasCategorias && activeCategoryGroup && <small><MarcaCategoria color={activeCategoryGroup.color} antes />{activeCategoryGroup.name}</small>}
                </header>
                <div className={`category-grid subcategory-grid ${fichas === 5 ? "van-cinco" : ""}`.trim()} style={{ "--columnas": columnasDeFichas } as React.CSSProperties} role="radiogroup" aria-labelledby={`${titleId}-subcategory-label`} tabIndex={errors.category ? -1 : undefined}>
                  {availableCategories.map((category, index) => {
                    const selected = selectedCategory === category.id;
                    return (
                      <button type="button" role="radio" key={category.id} ref={(node) => { categoryRefs.current[index] = node; }} tabIndex={selected || (!selectedCategory && index === 0) ? 0 : -1} className={selected ? "selected" : ""} onClick={() => chooseCategory(index)} onKeyDown={(event) => handleCategoryKeyDown(event, index)} aria-checked={selected}>
                        {disco(category)}
                        <span>{category.name}</span>
                      </button>
                    );
                  })}
                  {fichaNueva}
                </div>
                {altaEnLinea}
              </section>}
              <FieldError id={`${titleId}-category-error`}>{errors.category}</FieldError>
            </fieldset>
          )}
          {asContribution && houseMembers!.length > 1 && (
            <fieldset className={`category-field ${errors.category ? "is-error" : ""}`}>
              <legend id={`${titleId}-contributor-label`}>Aportante</legend>
              <div className="category-grid" role="radiogroup" aria-labelledby={`${titleId}-contributor-label`}>
                {houseMembers!.map((member) => (
                  <button type="button" role="radio" key={member.id} aria-checked={contributor === member.id} className={contributor === member.id ? "selected" : ""} onClick={() => { setContributor(member.id); clearError("category"); }}>
                    <span className="category-icon" aria-hidden="true">{primeraLetra(member.name).toUpperCase()}</span>
                    <span>{member.name}</span>
                  </button>
                ))}
              </div>
              <FieldError id={`${titleId}-category-error`}>{errors.category}</FieldError>
            </fieldset>
          )}
          {asContribution && contributionAccounts && (
            <div className={`field ${errors.funding ? "is-error" : ""}`}>
              <span>Cuenta de origen</span>
              {contributorAccounts.length > 0 && <Select value={selectedContributionAccountId} onChange={(value) => { setContributionAccountId(value); clearError("funding"); }} ariaLabel="Cuenta de la que sale el aporte" options={contributorAccounts.map((o) => ({ value: o.id, label: o.name, emoji: o.emoji }))} invalid={Boolean(errors.funding)} describedBy={errors.funding ? `${titleId}-funding-error` : undefined} />}
              <p className="field-hint">De tu perfil personal.</p>
              <FieldError id={`${titleId}-funding-error`}>{errors.funding}</FieldError>
            </div>
          )}
          {paymentRow && (
            <div className={`field payment-choices ${errors.funding ? "is-error" : ""}`}>
              <span id={`${titleId}-payment-label`}>{type === "income" ? "Cuenta de destino" : "Pagado con"}</span>
              <div className="payment-choice-row" data-fichas={fichasDePago} role="group" aria-labelledby={`${titleId}-payment-label`} style={{ "--columnas": columnasDePago } as React.CSSProperties}>
                {choicesALaVista.map((choice, index) => {
                  const on = selectedPaymentKey === choice.key;
                  /* «Cuenta sueldo · BCP» en dos renglones: el nombre y de quién es. */
                  const [nombre, ...resto] = choice.label.split(" · ");
                  const detalle = resto.join(" ") || (choice.kind === "card" ? "Crédito" : choice.kind === "medio" ? accounts.find((account) => account.id === choice.accountId)?.name.split(" · ")[0] : propios && choice.kind === "account" ? "De la casa" : "");
                  return (
                    <button
                      type="button"
                      key={choice.key}
                      className={`registro-opcion ${on ? "is-on" : ""}`.trim()}
                      title={choice.label}
                      aria-pressed={on}
                      aria-invalid={index === 0 && errors.funding ? true : undefined}
                      aria-describedby={errors.funding ? `${titleId}-funding-error` : undefined}
                      onClick={() => choosePayment(choice)}
                    >{choice.emoji && <span className="registro-opcion-emoji" aria-hidden="true"><Glifo emoji={choice.emoji} /></span>}<span>{nombre}</span>{detalle && <small>{detalle}</small>}</button>
                  );
                })}
                {choicesALaVista.length < choices.length && (
                  <button type="button" className="registro-opcion es-otra" aria-label={type === "income" ? "Otra cuenta" : "Otra forma de pago"} aria-expanded={false} onClick={() => setAllPayments(true)}><span>Otra</span></button>
                )}
              </div>
              <FieldError id={`${titleId}-funding-error`}>{errors.funding}</FieldError>
            </div>
          )}
          {type === "income" && !asContribution && !paymentRow && (
            <div className={`field ${errors.funding ? "is-error" : ""}`}>
              <span>Cuenta de destino</span>
              <Select value={selectedAccountId} onChange={(value) => { setAccountId(value); clearError("funding"); }} ariaLabel="Cuenta de destino" options={accounts.map((o) => ({ value: o.id, label: conMoneda(o.name, o.currency), emoji: o.emoji }))} invalid={Boolean(errors.funding)} describedBy={errors.funding ? `${titleId}-funding-error` : undefined} />
              <FieldError id={`${titleId}-funding-error`}>{errors.funding}</FieldError>
            </div>
          )}
          {type === "expense" && !paymentRow && (!short || showPaymentChoices) && (
            <div className={`field ${errors.funding ? "is-error" : ""}`}>
              <span>{initialMovement?.refund ? "Cuenta o tarjeta de destino" : "Pagado con"}</span>
              <Select
                value={paymentMethod === "credit" ? `card:${encodeURIComponent(selectedCardId)}:${selectedCardCurrency}` : `acc:${selectedAccountId}`}
                onChange={(value) => { clearError("funding"); if (value.startsWith("card:")) { const separator = value.lastIndexOf(":"); setPaymentMethod("credit"); setCardId(decodeURIComponent(value.slice(5, separator))); setCardCurrency(value.slice(separator + 1)); } else { setPaymentMethod("debit"); setAccountId(value.slice(4)); setInstrumentId((actual) => medioQueSigue(actual, value.slice(4), true)); if (instrumentId) setMedium(""); /* Debit money leaves the account once: drop any plan picked while a card was selected. */ setInstallmentCount(1); setInstallmentInterest(""); clearError("installments"); } }}
                ariaLabel={initialMovement?.refund ? "Cuenta o tarjeta de destino" : "Pagado con"}
                groups={paymentSourceGroups}
                invalid={Boolean(errors.funding)}
                describedBy={errors.funding ? `${titleId}-funding-error` : undefined}
              />
              <FieldError id={`${titleId}-funding-error`}>{errors.funding}</FieldError>
            </div>
          )}
          {(conDevolucion || (alcance === "medias" && otro)) && (
            <div className="registro-abre"><div className="registro-lista">
              {conDevolucion && <div className="registro-fila es-segmento">
                <span id={`${titleId}-devolucion`}>Devolución</span>
                <div className="registro-dias" role="group" aria-labelledby={`${titleId}-devolucion`}>
                  {([[false, forHousehold ? "En depósito" : "Pendiente"], [true, "Recibida"]] as const).map(([value, label]) => (
                    <button key={label} type="button" aria-pressed={recibida === value} className={recibida === value ? "selected" : ""} onClick={() => { setRecibida(value); clearError("returnedTo"); }}><span>{label}</span></button>
                  ))}
                </div>
              </div>}
              {alcance === "medias" && otro && <div className="registro-fila"><span>Parte de {otro.name}</span><b className="registro-cifra">{formatMoney(parteDelOtro ?? 0, selectedCurrency)}</b></div>}
              {conDevolucion && recibida && (
                <div className={`field ${errors.returnedTo ? "is-error" : ""}`.trim()}>
                  <span>Cuenta de destino</span>
                  <Select value={cuentaRecibida} onChange={(value) => { setCuentaDevolucion(value); clearError("returnedTo"); }} ariaLabel="Cuenta de destino" placeholder="Elegir"
                    options={cuentasDeDevolucion.map((account) => ({ value: account.id, label: conMoneda(account.name, account.currency), emoji: account.emoji }))} invalid={Boolean(errors.returnedTo)} describedBy={errors.returnedTo ? `${titleId}-returned-error` : undefined} />
                  <FieldError id={`${titleId}-returned-error`}>{errors.returnedTo}</FieldError>
                </div>
              )}
              {conDevolucion && recibida && alcance === "medias" && avisable && interruptor(`Aviso a ${avisable.name}`, avisar, () => setAvisar(!avisar))}
            </div></div>
          )}
          {!short && campoDeCuotas}
          {!short && campoDeInteres}
          {deposito && (
            <p className="registro-deposito" aria-live="polite">
              <span>{`Tu depósito${deposito.dueOn ? ` del ${dayMonthLabel(deposito.dueOn)}` : ""}`}</span>
              <span className="registro-deposito-cambio"><span className="sr-only">De </span>{formatMoney(deposito.beforeMinor, selectedCurrency)}<span aria-hidden="true"> → </span><span className="sr-only"> a </span><b>{formatMoney(deposito.afterMinor, selectedCurrency)}</b></span>
            </p>
          )}
          {after && showsAfter && <AfterExpense result={after} currency="PEN" />}
          </>}
          {!fechaCorta && <div className={`field ${transferOn ? "" : "es-media"} ${errors.date ? "is-error" : ""}`.trim()}>
            <span>Fecha</span>
            <DateField value={date} onChange={cambiarFecha} ariaLabel="Fecha del movimiento" invalid={Boolean(errors.date)} describedBy={errors.date ? `${titleId}-date-error` : undefined} />
            <FieldError id={`${titleId}-date-error`}>{errors.date}</FieldError>
          </div>}
          {!fechaCorta && transferOn && filaDelSaldo}
          {!transferOn && <>
          <div className="field es-media is-extra">
            <span>Hora <small>opcional</small></span>
            <TimeField value={time} onChange={(value) => { setTime(value); setTimeProposed(false); }} ariaLabel="Hora del movimiento" />
          </div>
          {!fechaCorta && filaDelSaldo && <div className="is-extra">{filaDelSaldo}</div>}
          {type === "income" && !asContribution && (
            <div className="field">
              <span>Tipo de ingreso {isExtraordinaryKind(incomeKind) && <small className="extra-flag">extraordinario</small>}</span>
              <Select value={incomeKind} onChange={(v) => { setIncomeKind(v as IncomeKind); setIncomeKindChosen(true); }} ariaLabel="Tipo de ingreso" options={INCOME_KIND_OPTIONS.map((o) => ({ value: o.value, label: o.label }))} />
            </div>
          )}
          {((type === "income" && !asContribution) || (type === "expense" && paymentMethod === "debit")) && (
            <div className={`field is-extra ${type === "expense" ? "es-media" : ""}`.trim()}>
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
          {type === "expense" && !initialMovement?.refund && (
            <fieldset className={`behavior-field is-extra ${paymentMethod === "debit" ? "es-media" : ""}`.trim()}>
              <legend id={`${titleId}-behavior-label`}>Tipo de gasto</legend>
              <div className="behavior-options" role="radiogroup" aria-labelledby={`${titleId}-behavior-label`}>
                {(["fixed", "flexible"] as const).map((value, index) => (
                  <button ref={(node) => { behaviorRefs.current[index] = node; }} type="button" role="radio" tabIndex={behavior === value ? 0 : -1} key={value} className={behavior === value ? "selected" : ""} onClick={() => chooseBehavior(value)} onKeyDown={(event) => handleBehaviorKeyDown(event, index)} aria-checked={behavior === value}>
                    {value === "fixed" ? "Fijo" : "Variable"}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          {/* El reparto entre categorías. Se abre a mano y sólo cuenta con dos
              filas o más: con una, el gasto va entero a su categoría como
              siempre. La resta en vivo evita el único error posible —que no
              sumen el total—, que si no sólo se descubre al guardar. */}
          {type === "expense" && !pagoPropio && (
            <div className="field category-split-field is-extra">
              <span>Varias subcategorías <small>opcional</small></span>
              {categorySplits.length === 0 ? (
                <button type="button" className="button-secondary" onClick={() => setCategorySplits([
                  filaDeReparto(selectedCategory, ""),
                  filaDeReparto("", "")
                ])}>Dividir monto</button>
              ) : (
                <div className="category-split-rows">
                  {categorySplits.map((row, index) => (
                    <div className="category-split-row" key={row.key}>
                      <Select
                        value={row.categoryId}
                        onChange={(value) => setCategorySplits((rows) => rows.map((current, i) => i === index ? { ...current, categoryId: value } : current))}
                        ariaLabel={`Subcategoría del reparto ${index + 1}`}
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
                    <button type="button" className="button-secondary" onClick={() => setCategorySplits((rows) => [...rows, filaDeReparto("", "")])}>Añadir subcategoría</button>
                    <button type="button" className="button-secondary" onClick={() => setCategorySplits([])}>No dividir</button>
                    <span className="category-split-rest">{splitRestLabel}</span>
                  </div>
                </div>
              )}
            </div>
          )}
          {!asContribution && !(type === "expense" && pagoPropio) && (
            <label className="field is-extra">
              <span>Etiquetas <small>opcional</small></span>
              <input value={tags} maxLength={120} placeholder="Ej. viaje cusco, cumpleaños" onChange={(event) => setTags(event.target.value)} aria-describedby={`${titleId}-tags-hint`} />
              <small id={`${titleId}-tags-hint`}>Separadas por comas.</small>
            </label>
          )}
          {profileId && !asContribution && (
            <div className="is-extra"><AttachmentField profileId={profileId} movementId={initialMovement?.id} pending={pendingFiles} onPendingChange={setPendingFiles} removed={removedVouchers} onRemove={(id) => setRemovedVouchers((ids) => [...ids, id])} /></div>
          )}
          {conAjustes && <div className="registro-lista">
          {pagoPropio && !short && (
            <fieldset className="behavior-field household-field">
              <legend className="sr-only" id={`${titleId}-household-label`}>Gasto de {household?.name ?? "la casa"}</legend>
                  {interruptor("Mostrar medio de pago a la casa", shareMedium, () => setShareMedium((current) => !current), `${titleId}-medium-note`)}
                  {/* The disclosure ADR-0005 Enmienda 1 demands, shown where the choice
                      is made rather than once at the start: the shared book stops being
                      opaque about each person's instruments, and rotating a key does not
                      retract what somebody already downloaded. */}
                  <small id={`${titleId}-medium-note`} className="field-note">{shareMedium ? "Se ve el nombre de la tarjeta o cuenta." : "No se ve la tarjeta ni la cuenta."}</small>
                  <span className="reparto-rotulo" aria-hidden="true">Reparto</span>
                  <div className="behavior-options" role="radiogroup" aria-label="Reparto">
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
                        {mode === "even" ? "Regla de la casa" : "Por montos"}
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
                            placeholder="0.00"
                            value={splitAmounts[member.id] ?? ""}
                            onChange={(event) => setSplitAmounts((current) => ({ ...current, [member.id]: event.target.value }))}
                          />
                        </label>
                      ))}
                    </div>
                  ) : null}
            </fieldset>
          )}
          {/* Algo que pagaste por otra persona y te van a devolver. Decía «¿Te lo
              deben? · Me lo deben», pegado a «¿Es un gasto de la casa?»: dos
              preguntas de deuda seguidas, y la primera no decía a quién ni qué
              pasaba después (Gonzalo, 2026-09-26: «me suena fatal»). No se ofrece
              para la casa: ahí lo que pusiste ya lo lleva la casa, y marcarlo
              también aquí lo contaría dos veces. */}
          {type === "expense" && alcance === "personal" && !houseMembers && (
            <div className="is-extra">
              {interruptor("Por cobrar", reimbursable, () => { setReimbursable((current) => !current); clearError("owedBy"); })}
            </div>
          )}
          {type === "expense" && alcance === "personal" && !houseMembers && reimbursable && (
            <label className={`field is-extra ${errors.owedBy ? "is-error" : ""}`}>
              <span>Deudor</span>
              <input value={owedBy} maxLength={60} list={`${titleId}-owed-names`} placeholder="Nombre" autoComplete="off"
                onChange={(event) => { setOwedBy(event.target.value); clearError("owedBy"); }}
                aria-invalid={Boolean(errors.owedBy)} aria-describedby={errors.owedBy ? `${titleId}-owed-error` : undefined} />
              <datalist id={`${titleId}-owed-names`}>{receivableNames.map((name) => <option key={name} value={name} />)}</datalist>
              <FieldError id={`${titleId}-owed-error`}>{errors.owedBy}</FieldError>
            </label>
          )}
          </div>}
          </>}
          {fechaCorta && (
            <div className="registro-lista">
              <div className="registro-fila es-fecha">
                <span id={`${titleId}-short-date`}>Fecha</span>
                <div className="registro-dias" role="group" aria-labelledby={`${titleId}-short-date`}>
                  {([["Hoy", hoy], ["Ayer", ayer]] as const).map(([label, value]) => (
                    <button key={label} type="button" className={!eligeDia && date === value ? "selected" : ""} aria-pressed={!eligeDia && date === value} onClick={() => { setOtroDia(false); cambiarFecha(value); }}><span>{label}</span></button>
                  ))}
                  <button type="button" className={eligeDia ? "selected" : ""} aria-pressed={eligeDia} onClick={() => setOtroDia(true)}><span>Otro día</span></button>
                </div>
              </div>
              {eligeDia && (
                <div className="registro-otro-dia">
                  <DateField value={date} onChange={cambiarFecha} ariaLabel="Fecha del movimiento" abrirAlMontar={otroDia} invalid={Boolean(errors.date)} describedBy={errors.date ? `${titleId}-date-error` : undefined} />
                  <FieldError id={`${titleId}-date-error`}>{errors.date}</FieldError>
                </div>
              )}
              {filaDelSaldo}
              {short && conCuotas && <div className="registro-fila es-cuotas">
                <span>Cuotas</span>
                <Select quiet value={String(installmentCount)} onChange={(value) => { setInstallmentCount(Number(value)); clearError("installments"); }} ariaLabel="Número de cuotas" options={opcionesDeCuotas()} />
              </div>}
              {short && campoDeInteres}
              {/* Desde la casa el medio se ve al elegirlo: se dice aquí, antes de guardar. */}
              {short && conMedioPropio && interruptor("Mostrar medio de pago a la casa", shareMedium, () => setShareMedium((current) => !current))}
              {!asContribution && !transferOn && (
                <button type="button" className="registro-fila es-mas" onClick={() => setShowMore(true)} aria-expanded={false}>
                  <span>Más detalles</span>
                  <small>{type === "income" ? "Hora, medio, etiquetas" : pagoPropio ? "Hora, reparto, voucher" : "Hora, etiquetas, voucher"}</small>
                  <IconDisclosure size={16} aria-hidden="true" />
                </button>
              )}
            </div>
          )}
          </div>

          {!confirmandoDescartar && !escribiendo && gasto && !initialMovement && (
            <FranjaDelGasto franja={franja} cifras={cifras} currency={franja ? selectedCurrency : "PEN"} fijoEncendido={fijoEncendido}
              onFijo={(encendido) => { if (franja?.tipo === "fijo") { fijosVistos.current.add(franja.ruleId); setFijo({ ruleId: franja.ruleId, encendido }); } }}
              onFijoVisto={(ruleId) => fijosVistos.current.add(ruleId)}
              onOtroGasto={(id) => setDescartados((antes) => new Set([...antes, id]))}
              onUsarMonto={(minor) => { setAmount(montoEditable(minor / 100)); clearError("amount"); }} />
          )}
          <div ref={setSitioDelAviso} className="detail-aviso" />
          {confirmandoDescartar ? (
            /* La pregunta toma el sitio de los botones: siempre a la vista, y nada
               del formulario se mueve. */
            <footer className="dialog-actions registro-descartar">
              <InlineDeleteConfirmation
                ariaLabel="Confirmar descartar lo escrito"
                title={initialMovement ? "¿Descartar los cambios?" : refundOn ? "¿Descartar el reembolso?" : transferOn ? "¿Descartar la transferencia?" : type === "income" ? "¿Descartar el ingreso?" : "¿Descartar el gasto?"}
                detail={initialMovement ? "No se guardarán." : "No se guardará."}
                confirmLabel="Descartar"
                onCancel={() => setConfirmandoDescartar(false)}
                onConfirm={() => { setConfirmandoDescartar(false); onClose(); }}
              />
            </footer>
          ) : (
          <footer className={`dialog-actions ${!initialMovement && showsAfter ? "con-no-comprar" : ""}`.trim()}>
            {initialMovement && onDelete
              ? <button type="button" className={`button-danger dialog-delete ${confirmingDelete ? "is-confirming" : ""}`.trim()}
                  onClick={() => { if (!confirmingDelete) { esperaAlEliminar.pedir(); setConfirmingDelete(true); return; } if (!esperaAlEliminar.lista()) return; if (onDelete()) onClose(); }}>
                  {confirmingDelete ? "Confirmar eliminación" : "Eliminar"}
                </button>
              /* Con cuenta (ADR-0010) lo guardado viaja a la cuenta: sólo se
                 avisa cuando no hay una. */
              /* No comprarlo es una respuesta, no un descarte: cierra sin preguntar. */
              : showsAfter ? <button type="button" className="button-secondary" onClick={onClose}>No comprar</button>
              : !loadSession() && <span>Solo en este navegador</span>}
            {initialMovement && onRepeat && !confirmingDelete && <button type="button" className="button-secondary dialog-repeat" onClick={onRepeat}><IconRecurring size={16} aria-hidden="true" /> Repetir hoy</button>}
            {/* Una sola salida (HIG de hojas, investigación 2): la ✕ de arriba y
                Escape ya cierran; «Cancelar» abajo era la segunda puerta. */}
            <button type="submit" className={`button-primary ${type === "expense" ? "expense" : ""}`}>{initialMovement ? "Guardar cambios" : `Guardar ${nombreDelTipo}`}</button>
          </footer>
          )}
        </form>
      </section>
    </div>
  );
}