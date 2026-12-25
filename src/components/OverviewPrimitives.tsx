import { DayTile, PartialBar } from "./FixedPieces";
import { useId, useRef, useState } from "react";
import { parseMoneyToMinor } from "../data/money";
import type { DisplayCategory, DisplayTx } from "../state/display";
import { ProgressTrack } from "./ProgressTrack";
import { SectionHeading, SwitchRow } from "./ProductPrimitives";
import { IconConfirmed, IconEdit } from "../visual-kit/icons";
import { TransactionList } from "./TransactionList";

export interface OverviewBudgetRow {
  id: string;
  label: string;
  usedLabel: string;
  budgetLabel: string;
  percent: number;
  color: string;
  status: string;
  valueText: string;
}

interface OverviewBudgetInstrumentProps {
  rows: readonly OverviewBudgetRow[];
}

export function OverviewBudgetInstrument({ rows }: OverviewBudgetInstrumentProps) {
  return (
    <section className="paper-section budget-pulse" aria-label="Consumo del mes">
      <SectionHeading eyebrow="PRESUPUESTO" title="Consumo del mes" />
      <div className="budget-items">
        {rows.length ? rows.map((row) => (
          <div className="budget-item" key={row.id}>
            <div><strong>{row.label}</strong><span>{row.usedLabel} / {row.budgetLabel}</span></div>
            <ProgressTrack label={`Uso de ${row.label}`} percent={row.percent} color={row.color} valueText={row.valueText} />
            <small>{row.status}</small>
          </div>
        )) : <p className="kit-instrument-empty">Aún no hay categorías con presupuesto mensual.</p>}
      </div>
    </section>
  );
}

interface OverviewRecentActivityProps {
  transactions: DisplayTx[];
  categories: DisplayCategory[];
  onOpenExpenses: () => void;
  onAddExpense: () => void;
  limit?: number;
}

export function OverviewRecentActivity({ transactions, categories, onOpenExpenses, onAddExpense, limit = 5 }: OverviewRecentActivityProps) {
  return (
    <section className="paper-section recent-section" aria-label="Actividad reciente">
      <SectionHeading eyebrow="MOVIMIENTOS" title="Actividad reciente" action="Ver gastos" onAction={onOpenExpenses} />
      <TransactionList transactions={transactions.slice(0, limit)} categories={categories} emptyAction={onAddExpense} emptyActionLabel="Añadir gasto" />
    </section>
  );
}

export interface HouseholdMemberReading {
  id: string;
  name: string;
  paidLabel: string;
  /** Lo puesto, en crudo: decide si la línea del saldo aporta algo o repite. */
  paidMinor: number;
  shareLabel: string;
  netLabel: string;
  /** Positive: they put in more than their share. This household asked for the whole
   *  reading to be about contributing, never about debt — «nuestro ambiente es tranqui
   *  y pacífico» — so the sign is phrased as ahead/still to give, not owed/owing. */
  netMinor: number;
}

export interface HouseholdBandProps {
  costLabel: string;
  members: readonly HouseholdMemberReading[];
  /** Money nobody attributed. Its own line, never folded into a member's share. */
  unattributedLabel?: string;
  /** Lo que pagó la casa desde su propia cuenta. No es un hueco. */
  fromCommonLabel?: string;
  /** What the house owes its members against what the joint account holds. Not a card
   *  statement: cash, Yape and Plin are most of this household's spending. */
  coverage?: { owedLabel: string; availableLabel: string; shortfallLabel: string; covered: boolean };
  /** The house has spent nothing and nobody has put anything in. Members at
   *  "S/ 0.00 · al día" would be a settlement of an account that was never opened,
   *  so the band keeps its place and says what is missing instead. */
  emptyReason?: string;
}

// The first thing a shared profile has to answer: what the house cost, who put it in,
// and whether the card is covered. Ranked so the three readings cannot tie — the cost
// is the only figure at the headline step, the net the only signed one.
export function HouseholdBand({ costLabel, members, unattributedLabel, fromCommonLabel, coverage, emptyReason }: HouseholdBandProps) {
  if (emptyReason) {
    return (
      <section className="paper-section household-band is-empty" aria-label="La casa este mes">
        <SectionHeading eyebrow="LA CASA" title="Este mes" />
        <div className="panel-empty"><strong>La casa aún no gastó nada este mes</strong><span>{emptyReason}</span></div>
      </section>
    );
  }
  return (
    <section className="paper-section household-band" aria-label="La casa este mes">
      <SectionHeading eyebrow="LA CASA" title="Este mes" />
      <p className="household-cost">{costLabel}</p>
      {/* Dos hechos distintos, y confundirlos hacía que lo normal pareciera un
          error: lo que sale de la cuenta común lo pagó la casa —y en el modelo
          de plan y fondeo ése es el caso corriente—; lo que no dice de dónde
          salió sí es un dato que falta. */}
      {fromCommonLabel && <p className="household-unattributed">de eso, {fromCommonLabel} salió de la cuenta común</p>}
      {unattributedLabel && <p className="household-unattributed">y {unattributedLabel} no dice por dónde se pagó</p>}
      <ul className="household-members">
        {members.map((member) => (
          <li key={member.id}>
            <strong>{member.name}</strong>
            <span className="household-paid">{member.paidLabel}</span>
            <small>Le toca poner {member.shareLabel}</small>
            {/* Cuando todavía no ha puesto nada, «le falta poner X» repite
                palabra por palabra el «le toca poner X» de la línea de arriba.
                Dos veces la misma cifra no informa: informa el cero de al lado. */}
            {!(member.netMinor < 0 && member.paidMinor === 0) && (
              <span className={`household-net ${member.netMinor > 0 ? "is-owed" : member.netMinor < 0 ? "is-owing" : ""}`}>
                {member.netMinor === 0 ? "Ya puso su parte" : member.netMinor > 0 ? `Puso ${member.netLabel} de más` : `Le falta poner ${member.netLabel}`}
              </span>
            )}
          </li>
        ))}
      </ul>
      {coverage && (
        <p className="household-coverage">
          {coverage.covered
            ? `Queda por pagar ${coverage.owedLabel}, y la cuenta común dispone de ${coverage.availableLabel}: alcanza.`
            : `Queda por pagar ${coverage.owedLabel}, y la cuenta común dispone de ${coverage.availableLabel}: faltan ${coverage.shortfallLabel}.`}
        </p>
      )}
    </section>
  );
}

export interface HouseholdSplitRow {
  id: string;
  name: string;
  /** Lo que le corresponde aportar este ciclo, ya con su tope aplicado. */
  dueLabel: string;
  depositedLabel: string;
  missingLabel: string;
  missingMinor: number;
}

/** Fondeo: de dónde sale «Rocco pone 500 y yo el resto».
 *
 *  Antes esta pantalla se llamaba «Reparto» y respondía quién le debe a quién:
 *  «adelantó X», «por aportar X», una posición entre personas. Ese no es el
 *  modelo — «eso de que la casa me debe o Rocco me debe no me gusta ese
 *  concepto». Ahora dice lo único que hace falta saber: cuánto le toca poner a
 *  cada uno según el plan, cuánto lleva puesto, y cuánto falta. Nadie debe: hay
 *  un número que falta. */
export function HouseholdSplit({ rows, ruleLabel, targetLabel, targetTitle, targetNote, missingLabel, fundLabel, unassignedLabel }: {
  rows: readonly HouseholdSplitRow[];
  ruleLabel: string;
  targetLabel: string;
  /** Cómo se llama la cifra que se reparte, porque NO siempre es un plan.
   *  El objetivo es `max(planeado, gastado)`: cuando no hay plan, o cuando el
   *  ciclo se pasó, quien manda es el gasto real. Llamarlo «Presupuesto del
   *  ciclo» en ese caso nombra un plan que no gobierna la cifra — y planear
   *  el gasto de la casa es justo lo que Gonzalo pidió y todavía no existe. */
  targetTitle: string;
  targetNote?: string;
  missingLabel: string;
  /** Lo que la casa ha ahorrado. Se queda ahí a propósito. */
  fundLabel?: string;
  /** Plata que entró a la común como ingreso y no como aporte de nadie. */
  unassignedLabel?: string;
}) {
  return (
    <section className="paper-section household-split" aria-label="Reparto del hogar">
      <SectionHeading eyebrow="REPARTO" title="Reparto del ciclo" />
      <p className="household-rule">{ruleLabel}</p>
      {/* Sin esto la pantalla dice «falta poner S/ 1.745» mientras 500 de ese
          dinero ya están en la cuenta común, sólo que entraron como ingreso y
          nadie ha dicho de quién eran. El aviso vivía en la pestaña Aportes,
          que es justo donde no estás mirando cuando lees lo que falta. */}
      {unassignedLabel && (
        <p className="household-rule is-pending">
          Hay {unassignedLabel} en la cuenta común sin aportante declarado. Mientras siga así no
          reduce el pendiente de nadie; se declara en Aportes.
        </p>
      )}
      <dl className="household-funding-totals">
        <div><dt>{targetTitle}</dt><dd>{targetLabel}{targetNote && <small className="household-target-note">{targetNote}</small>}</dd></div>
        <div><dt>Pendiente de aportar</dt><dd>{missingLabel}</dd></div>
        {/* «La casa ha ahorrado» junto a «falta poner S/ 1,745» se lee como una
            contradicción: la plata estaba ahí de antes, nadie ahorró nada este
            ciclo. Se dice el hecho y ya. */}
        {fundLabel && <div><dt>Saldo de la cuenta común</dt><dd>{fundLabel}</dd></div>}
      </dl>
      <table className="household-table">
        <thead>
          <tr><th scope="col">Quién</th><th scope="col">Le toca</th><th scope="col">Puso</th><th scope="col">Le falta</th></tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            /* `data-col` no es decorativo: a 320 px la tabla mide 308 dentro
               de un panel de 288 con `overflow: hidden`, así que la columna
               «Pendiente» —la cifra que más importa— quedaba recortada y sin
               manera de alcanzarla. En el teléfono cada fila se apila y estos
               rótulos son los que sustituyen a los encabezados. */
            <tr key={row.id}>
              <th scope="row">{row.name}</th>
              <td data-col="Le toca">{row.dueLabel}</td>
              <td data-col="Puso">{row.depositedLabel}</td>
              <td data-col="Le falta" className={row.missingMinor > 0 ? "is-owing" : ""}>
                {row.missingMinor === 0 ? "Nada" : row.missingLabel}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export interface HouseholdContributionRow {
  id: string;
  dateLabel: string;
  name: string;
  amountLabel: string;
}

// Aportes: what actually arrived from each member's own profile. With nothing recorded
// the section says so in words (§V3.13): an empty table frame, or a zero drawn as if it
// had been measured, would both read as "nobody put anything in" — which is a claim.
export interface HouseIncomeRow {
  id: string;
  amountLabel: string;
  dateLabel: string;
}

/** Naming the problem and leaving the person to solve it elsewhere is half a feature.
 *  The fix is offered here, per deposit and per member, because the app cannot know
 *  whose money it was — and a single "convert it" over the month's total would be
 *  deciding that for them. */
export function HouseholdContributions({
  rows,
  totalLabel,
  incomeNotice,
  incomeRows = [],
  members = [],
  onReclassify
}: {
  rows: readonly HouseholdContributionRow[];
  totalLabel: string;
  incomeNotice?: string;
  incomeRows?: readonly HouseIncomeRow[];
  members?: readonly { id: string; name: string }[];
  onReclassify?: (movementId: string, profileId: string) => void;
}) {
  return (
    <section className="paper-section household-contributions" aria-label="Aportes del hogar">
      <SectionHeading eyebrow="APORTES" title="Lo que entró a la cuenta común" />
      {incomeNotice && (
        <div className="household-notice">
          <p>
            Este mes entraron {incomeNotice} a la cuenta común registrados como ingreso de la
            casa. Si fue el abono de alguno de ustedes, conviene declararlo como aporte suyo:
            mientras siga registrado así, reduce el pendiente de todos por igual.
          </p>
          {onReclassify && members.length > 0 && incomeRows.length > 0 && (
            <ul className="household-income-fix">
              {incomeRows.map((item) => (
                <li key={item.id}>
                  <span className="household-income-fix-label">{item.dateLabel} · {item.amountLabel}</span>
                  {members.map((member) => (
                    <button
                      key={member.id}
                      type="button"
                      className="ghost-button"
                      // Two deposits in a month would otherwise give four buttons with
                      // the same name, and a screen reader would read them as the same
                      // choice offered twice.
                      aria-label={`Registrar el ingreso del ${item.dateLabel} por ${item.amountLabel} como aporte de ${member.name}`}
                      onClick={() => onReclassify(item.id, member.id)}
                    >
                      Fue aporte de {member.name}
                    </button>
                  ))}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {rows.length === 0 ? (
        <p className="household-empty">
          Todavía no hay ningún aporte registrado este mes. Un aporte es el dinero que sale
          de la cuenta de alguien y entra a la cuenta común; hasta que se registre, la casa
          no sabe que llegó.
        </p>
      ) : (
        <>
          <p className="household-cost">{totalLabel}</p>
          <ul className="household-contribution-list">
            {rows.map((row) => (
              <li key={row.id}>
                <strong>{row.name}</strong>
                <span>{row.amountLabel}</span>
                <small>{row.dateLabel}</small>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export interface HouseholdCategoryRow {
  id: string;
  name: string;
  amountLabel: string;
  percent: number;
  color: string;
}

// What the house spent on, not just how much. Their categories are their own — the cat,
// the cleaning, the rent — because a shared profile keeps its own editable set.
export function HouseholdComposition({ rows, emptyLabel }: { rows: readonly HouseholdCategoryRow[]; emptyLabel: string }) {
  return (
    <section className="paper-section household-composition" aria-label="En qué gastó la casa">
      <SectionHeading eyebrow="EN QUÉ" title="El gasto de la casa" />
      {rows.length === 0 ? <p className="household-empty">{emptyLabel}</p> : (
        <ul className="household-categories">
          {rows.map((row) => (
            <li key={row.id}>
              <div><strong>{row.name}</strong><span>{row.amountLabel}</span></div>
              <ProgressTrack label={`Parte de ${row.name}`} percent={row.percent} color={row.color} valueText={`${row.percent}% del gasto de la casa`} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export interface PersonalMarginProps {
  householdName: string;
  incomeLabel: string;
  toHouseholdLabel: string;
  otherLabel: string;
  marginLabel: string;
  negative: boolean;
}

// What is actually left of your month. The salary alone reads higher than the truth:
// the contribution to the house and your own quotas both leave, and neither is
// consumption, so neither shows up as spending. This says the three parts out loud.
export function PersonalMarginBand({ householdName, incomeLabel, toHouseholdLabel, otherLabel, marginLabel, negative }: PersonalMarginProps) {
  return (
    <section className="paper-section personal-margin" aria-label="Saldo del ciclo">
      <SectionHeading eyebrow="TU MES" title="Saldo del ciclo" />
      <p className={`household-cost ${negative ? "is-negative" : ""}`}>{marginLabel}</p>
      <ul className="margin-parts">
        <li><span>Ingresos</span><strong>{incomeLabel}</strong></li>
        <li><span>Aporte a {householdName}</span><strong>{toHouseholdLabel}</strong></li>
        <li><span>Otras salidas</span><strong>{otherLabel}</strong></li>
      </ul>
    </section>
  );
}

export interface DueRow {
  id: string;
  label: string;
  amountLabel: string;
  whenLabel: string;
  overdue: boolean;
  /** The expected amount, as a plain editable string ("320.00"). A recurring rule
   *  states what usually repeats, not what was actually charged: the water bill is
   *  never the same twice. */
  amountDraft: string;
  /** Present only when this due CAN be recorded from here: the rule must name a
   *  category and a payment method, or `postRecurrence` refuses it. */
  postable: boolean;
  /** El símbolo del campo: un fijo en dólares se pedía con «S/». */
  currencySymbol?: string;
  /** Cuántas fechas atrasadas junta la fila, para omitirlas juntas. */
  skipAll?: number;
  /** Con el monto escrito, lo que quedaría por pagar («S/ 750.00»); nada si lo
   *  cubre o si el fijo no viene siempre igual. */
  leftAfter?: (amount: string) => string | undefined;
  /** El monto es una estimación (luz, agua): se escribe antes de registrarlo. */
  estimate?: boolean;
  /** La fecha que se confirma, para dibujar su hoja de calendario. */
  day?: string;
  /** El saldo de su cuenta se guardó ese mismo día: el nombre de la cuenta y la hora. */
  savedBalance?: { account: string; detail: string };
}

// What is about to fall due, and what passed with nothing recorded. The voice is
// factual on purpose (see src/lib/guidance.ts): it says what and when, and does not
// advise, scold or dramatise. The limit is stated out loud rather than implied — an
// alert that only exists while the app is open has to admit it.
//
/** Dos toques más juntos que esto son uno solo. */
const DOUBLE_TAP_MS = 700;

// Named for what it shows and not for who owns it: a recurring rule is not a
// household idea. The same list answers "what does the house owe this week" and
// "what do I owe this week", and the label is the only difference.
//
// Un pago a la vez (Gonzalo, 2026-12-23): sólo la fila abierta lleva el monto, y su
// botón es el único principal de la tarjeta. Las demás se registran con el visto por
// el monto que muestran, o se abren tocando su nombre. Antes cada fila repetía campo,
// «Registrar» y «Omitir»: once botones iguales con cinco pagos.
export function UpcomingDues({ rows, ariaLabel, title, active = true, onOpen, onPost, onSkip, onSkipAll, postLabel = "Registrar", footnote }: {
  rows: readonly DueRow[];
  /** Esta lista tiene la fila abierta. Con dos en una tarjeta, sólo una a la vez. */
  active?: boolean;
  /** Se abrió una fila de esta lista: quien tenga dos cierra la otra. */
  onOpen?: () => void;
  /** El título; sin él, «Por confirmar» o «Próximos pagos» según haya atrasos. */
  title?: string;
  /** El límite honesto de este aviso. En el libro de la casa no hay avisos del
   *  sistema; en el personal se pueden encender en Ajustes. */
  footnote?: string;
  /** Lo que dice el botón que confirma la fecha: un gasto se registra, un
   *  ingreso «llegó». */
  postLabel?: string;
  /** Whose payments these are, said in full ("Pagos de la casa", "Tus pagos"):
   *  "Pagos de " + a name does not compose in Spanish for the first person. */
  ariaLabel: string;
  /** Records the due and returns nothing, or returns why it could not — the amount
   *  did not parse, or the store refused it. The message belongs beside the field
   *  that produced it, not in a notice somewhere else on the page. */
  onPost?: (ruleId: string, amount: string, partial?: boolean, inBalance?: boolean) => string | undefined;
  /** Da la fecha por cerrada sin registrar gasto («no tocaba», «se pagó por
   *  fuera»). Mismo contrato que `onPost`: nada, o por qué no se pudo. */
  onSkip?: (ruleId: string) => string | undefined;
  /** Omite de una vez todas las fechas atrasadas de la fila (`skipAll`). */
  onSkipAll?: (ruleId: string) => string | undefined;
}) {
  /* Drafts live here and not in the row, because a row is recomputed from the
   * document on every keystroke: keeping the typed amount in the data would make it
   * vanish as you type. Keyed by rule id, and only the edited ones are held. */
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  /* Registrar menos de lo previsto pregunta antes: ¿es una parte o ya está? */
  const [asking, setAsking] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  /* El fijo que la persona dijo ya incluido en el saldo de ese día. */
  const [included, setIncluded] = useState<string | null>(null);
  const listId = useId();
  const postedAt = useRef(-Infinity);
  if (rows.length === 0) return null;
  /* La elegida puede haberse registrado ya: entonces se abre la primera que queda. */
  const openId = !active ? null : rows.some((row) => row.id === chosen) ? chosen : rows[0].id;
  const open = (id: string) => { setChosen(id); setAsking(null); onOpen?.(); };
  const drop = (id: string) => (current: Record<string, string>) => { const next = { ...current }; delete next[id]; return next; };
  const draftOf = (row: DueRow) => drafts[row.id] ?? row.amountDraft;
  const isAsking = (row: DueRow) => asking === row.id && Boolean(row.leftAfter?.(draftOf(row)));
  const fail = (row: DueRow, failure: string) => {
    setErrors((current) => ({ ...current, [row.id]: failure }));
    open(row.id);
  };
  const post = (row: DueRow, partial?: boolean) => {
    /* Al registrar u omitir, la fila siguiente sube y queda bajo el mismo dedo: un
       doble toque alcanzaría dos pagos distintos. */
    if (!onPost || performance.now() - postedAt.current < DOUBLE_TAP_MS) return;
    const failure = onPost(row.id, draftOf(row), partial, row.savedBalance != null && included === `${row.id} ${row.day}`);
    setAsking(null);
    if (failure) { fail(row, failure); return; }
    postedAt.current = performance.now();
    setErrors(drop(row.id));
    setDrafts(drop(row.id));
    /* Un fijo mensual reaparece con su fecha siguiente: se abre el primero de la
       lista, no ese mismo otra vez. */
    setChosen(null);
  };
  const skip = (row: DueRow, act: (ruleId: string) => string | undefined) => {
    if (performance.now() - postedAt.current < DOUBLE_TAP_MS) return;
    const failure = act(row.id);
    if (failure) { fail(row, failure); return; }
    postedAt.current = performance.now();
    setChosen(null);
  };
  return (
    <section className="paper-section confirmar" aria-label={ariaLabel}>
      {/* Con algo atrasado, «Próximos pagos» describía mal lo primero de la lista. */}
      <SectionHeading title={title ?? (rows.some((row) => row.overdue) ? "Por confirmar" : "Próximos pagos")} />
      <ul className="confirmar-lista">
        {rows.map((row) => {
          const isOpen = row.id === openId;
          const canPost = Boolean(onPost) && row.postable;
          /* El monto ya editado se ve también con la fila cerrada: el visto
             registra lo que la fila muestra, nunca otra cifra. */
          const edited = row.id in drafts && drafts[row.id] !== row.amountDraft;
          return (
            <li key={row.id} className={[isOpen ? "is-open" : "", row.overdue ? "is-overdue" : ""].join(" ").trim()}>
              <button type="button" className="confirmar-fila" aria-expanded={isOpen} aria-controls={isOpen ? `${listId}-${row.id}` : undefined} onClick={() => open(row.id)}>
                <DayTile date={row.day} tone={row.overdue ? "late" : "due"} />
                <span className="confirmar-nombre"><strong>{row.label}</strong><small>{row.whenLabel}</small></span>
                {!(isOpen && canPost) && <b>{row.estimate ? "~" : ""}{row.amountLabel}</b>}
              </button>
              {/* Un fijo que no viene siempre igual, o un monto a medio escribir, no se
                  registra a ciegas: ese botón abre la fila para ver la cifra. */}
              {!isOpen && canPost && (row.estimate || edited
                ? <button type="button" className="round-button" aria-label={`Escribir el monto de ${row.label}`} title="Escribir el monto" onClick={() => open(row.id)}><IconEdit size={17} /></button>
                : <button type="button" className="round-button" aria-label={`${postLabel}: ${row.label}, ${row.amountLabel}`} title={postLabel} onClick={() => post(row)}><IconConfirmed size={18} /></button>)}
              {isOpen && (
                <div className="confirmar-acciones" id={`${listId}-${row.id}`}>
                  {canPost && row.savedBalance && <div className="confirmar-saldo"><SwitchRow className="retake-check" checked={included === `${row.id} ${row.day}`} onChange={(on) => setIncluded(on ? `${row.id} ${row.day}` : null)}
                    label={`Incluido en el saldo de ${row.savedBalance.account}`} detail={row.savedBalance.detail} /></div>}
                  {/* The amount is editable because a rule states what REPEATS, not what
                      was charged. Posting the expected figure when the bill came in
                      higher would put a number nobody saw into the ledger. */}
                  {canPost && (
                    <label className="field confirmar-monto">
                      <span className="sr-only">Monto de {row.label}</span>
                      <span className="input-affix">
                        <b>{row.currencySymbol ?? "S/"}</b>
                        <input
                          inputMode="decimal"
                          value={draftOf(row)}
                          onChange={(event) => { setDrafts((current) => ({ ...current, [row.id]: event.target.value })); setErrors(drop(row.id)); setAsking(null); }}
                          placeholder="0.00"
                          aria-invalid={Boolean(errors[row.id])}
                        />
                      </span>
                    </label>
                  )}
                  {!isAsking(row) && <>
                    {onSkip && onSkipAll && row.skipAll != null && row.skipAll > 1 && (
                      <button type="button" className="button-secondary confirmar-omitir-todas" aria-label={`Omitir las ${row.skipAll} fechas atrasadas de ${row.label}`} onClick={() => skip(row, onSkipAll)}>Omitir las {row.skipAll}</button>
                    )}
                    {onSkip && <button type="button" className="button-secondary" aria-label={`Omitir esta fecha de ${row.label}`} onClick={() => skip(row, onSkip)}>Omitir</button>}
                    {canPost && <button type="button" className="button-primary" onClick={() => { if (row.leftAfter?.(draftOf(row))) setAsking(row.id); else post(row); }}>{postLabel}</button>}
                  </>}
                  {errors[row.id] && <small className="due-post-error" role="alert">{errors[row.id]}</small>}
                </div>
              )}
              {isAsking(row) && isOpen && (
                <div className="due-partial" role="group" aria-label={`Pago parcial de ${row.label}`}>
                  <p><b>Monto menor al previsto.</b> Pendiente: {row.leftAfter?.(draftOf(row))}</p>
                  <PartialBar paidMinor={parseMoneyToMinor(draftOf(row), "PEN") ?? 0} totalMinor={parseMoneyToMinor(row.amountDraft, "PEN") ?? 0} />
                  <button type="button" className="button-secondary" onClick={() => post(row, true)}>Mantener pendiente</button>
                  <button type="button" className="button-secondary" onClick={() => post(row)}>Marcar como pagado</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {footnote && <p className="household-empty">{footnote}</p>}
    </section>
  );
}

export interface HouseholdDepositRow {
  id: string;
  name: string;
  amountLabel?: string;
  whenLabel: string;
  state: "pendiente" | "llegó" | "no llegó";
}

/** Los abonos que la casa espera.
 *
 *  Se dice como un hecho con su fecha, nunca como un juicio sobre quien debe:
 *  «no ha entrado nada» describe la cuenta, «Rocco no pagó» acusa a una persona,
 *  y esta app se lee entre dos que viven juntos. Es condición de la decisión que
 *  creó esta pestaña, no una preferencia de redacción. */
export function HouseholdDeposits({ rows }: { rows: HouseholdDepositRow[] }) {
  if (!rows.length) return null;
  return (
    <section className="paper-section household-deposits" aria-label="Abonos esperados">
      <SectionHeading eyebrow="ABONOS" title="Lo que la casa espera" />
      <ul className="household-deposit-list">
        {rows.map((row) => (
          <li key={row.id} data-state={row.state}>
            <strong>{row.name}</strong>
            {row.amountLabel && <span className="household-deposit-amount">{row.amountLabel}</span>}
            <small>{row.whenLabel}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

export interface HouseholdCardChannelRow {
  id: string;
  label: string;
  ownerName: string;
  pendingLabel: string;
  spentLabel: string;
  pendingMinor: number;
}

/** Lo que la casa tiene pendiente en cada tarjeta.
 *
 *  La tarjeta no es un préstamo de una persona a la casa: es un canal de pago
 *  de la casa que pasa por un plástico personal. Por eso esto no dice «le debes
 *  a Gonzalo» sino «la casa tiene esto pendiente en su Visa», y se cierra
 *  pagándola desde la cuenta común. Nadie debe: hay una tarjeta por pagar. */
export function HouseholdCardChannels({ rows, onPay }: {
  rows: readonly HouseholdCardChannelRow[];
  onPay?: (id: string) => void;
}) {
  const pendientes = rows.filter((row) => row.pendingMinor > 0);
  if (pendientes.length === 0) return null;
  return (
    <section className="paper-section household-channels" aria-label="Tarjetas por pagar">
      <SectionHeading eyebrow="POR PAGAR" title="Lo que la casa gastó por tarjeta" />
      <ul className="household-channel-list">
        {pendientes.map((row) => (
          <li key={row.id}>
            <div className="household-channel-head">
              <strong>{row.label}</strong>
              <span className="household-channel-owner">de {row.ownerName}</span>
              <span className="household-channel-amount">{row.pendingLabel}</span>
            </div>
            <p>La casa gastó {row.spentLabel} por ahí. Se cierra cuando la cuenta común paga esa tarjeta.</p>
            {onPay && (
              <button type="button" className="button-secondary" onClick={() => onPay(row.id)}>
                Pagar desde la cuenta común
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
