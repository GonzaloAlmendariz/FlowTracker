/* La casa, rediseñada desde cómo la usan (Gonzalo, 2026-09-26).
 *
 * Cuatro lugares: Ciclo, Movimientos, Presupuesto y Aportes. La claridad no
 * viene de explicar sino de un código visual que se repite en toda la casa:
 *
 *   - lleno es lo que ya pasó, rayado es lo que falta;
 *   - la barra de una partida es lo que QUEDA: empieza llena y se vacía;
 *   - cada persona lleva su color, siempre junto a su cara o su inicial;
 *   - el tipo de partida se ve por su ícono: bolsa (se va gastando),
 *     calendario (tiene fecha) y flechas (cuota). Lo estimado lleva «~».
 *
 * La regla del abono vive en `houseCycle`: lo adelantado se descuenta del
 * abono y la casa nunca paga tarjetas. */
import { useCallback, useId, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import type { Category, CategoryGroup, ProfileDocument, Split } from "../data/model";
import { formatMoney, parseMoneyToMinor, parsePercent, simboloDeMoneda, splitMinor } from "../data/money";
import { monthLabelShort, dayMonthLabel, financialMonthLabel, monthLabelLong, monthName } from "../data/format";
import { figureLabel } from "../data/figures";
import { addDays, addMonths, daysBetween, financialMonthKeyOf, financialMonthRange, todayISO } from "../data/dates";
import { aportesRepetidos, gastosRepetidos } from "../data/gastoRepetido";
import { Cifra } from "./Cifra";
import { HouseDuplicates } from "./HouseDuplicates";
import { HOUSE_UPCOMING_DAYS, ciclosDelAbono, houseCycle, houseFund, houseUpcoming, nextDeposits, unrecordedDeposit, type NextDeposit, type HouseUpcoming, type HouseUpcomingRow, type CuotaCycle, type CycleEvent, type HouseCycle, type Partida } from "../data/houseCycle";
import { accountOptions, displayCategories, displayTransactions, type DisplayTx } from "../state/display";
import { store } from "../state/useStore";
import { accountBalance, householdAgreementsOf, householdCommonAccountId, houseJoinsOf, inheritedPlanAmount, quotaInDepositOn } from "../data/selectors";
import { publishAviso } from "../account/session";
import { DetailSheet } from "./TaskPrimitives";
import { SwitchRow, Toggle } from "./ProductPrimitives";
import { TransactionList } from "./TransactionList";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { RuleForm } from "./Recurrences";
import { HouseCycleStart } from "./HouseCycleStart";
import { MemberAgreement } from "./HouseholdAgreements";
import { MemberAvatar, type HouseMember } from "./HouseholdHome";
import { Select } from "./Select";
import { DateField } from "./DateField";
import { useEnElSaldo } from "./EnElSaldo";
import { InlineDeleteConfirmation } from "./InlineDeleteConfirmation";
import { cycleChartScale } from "./CycleChart";
import { HouseFlowChart } from "./HouseFlowChart";
import { houseFlow } from "../data/houseFlow";
import { houseRoute } from "../data/houseRoute";
import { HouseRoute } from "./HouseRoute";
import { houseSaldo } from "../data/houseSaldo";
import { SaldoForm, SaldoLine } from "./HouseSaldo";
import { houseAvailable, houseCategories, type HouseAvailable } from "../data/houseInsight";
import { subcategoryColor } from "../visual-kit/categoryVisual";
import { IconOpen } from "../visual-kit/icons";
import { Glifo } from "./Glifo";
import { Vacio } from "./Vacio";
import { HojaPie } from "./HojaPie";

const money = (minor: number, currency: string) => formatMoney(minor, currency);
const pct = (part: number, whole: number) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);

/** El color de una persona dentro de la casa: el mismo en cada pantalla. */
const personStyle = (tone?: number): CSSProperties | undefined => (tone == null ? undefined : ({ "--person": `var(--house-person-${tone % 4})` } as CSSProperties));

/* ─────────────────────────── íconos del tipo de partida ─────────────────────────── */

function KindIcon({ kind }: { kind: Partida["kind"] }) {
  const common = { width: 14, height: 14, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (kind === "bolsa") return <svg {...common}><path d="M5 8h14l-1 12H6z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></svg>;
  if (kind === "fecha") return <svg {...common}><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M8 3v4M16 3v4M4 10h16" /></svg>;
  return <svg {...common}><path d="M17 3l3 3-3 3" /><path d="M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3" /><path d="M20 13v2a3 3 0 0 1-3 3H4" /></svg>;
}

function CheckIcon() {
  return <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
}

/* Con las palabras de la casa: lo que se va gastando es su PRESUPUESTO; lo que
   se paga en un día, un GASTO FIJO. */
const KIND_LABEL: Record<Partida["kind"], string> = { bolsa: "Presupuesto", fecha: "Gastos fijos", cuota: "Cuotas" };
const KIND_ORDER: Partida["kind"][] = ["bolsa", "fecha", "cuota"];

function OtherIcon() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" /><path d="M9 8h6M9 12h6" /></svg>;
}

/* ─────────────────────────────── la línea del ciclo ─────────────────────────────── */

export interface TimelineEvent { key: string; date: string; label: string; glyph?: string; tone?: "person" | "category" | "neutral"; style?: CSSProperties; done?: boolean }

/** Un ciclo de principio a fin, con «hoy» y lo que viene. Pieza reutilizable:
 *  la casa la usa para el abono y los pagos; el perfil personal podrá usarla
 *  para el sueldo, la tarjeta y los fijos. */
export function CycleTimeline({ startDate, endDate, today, days, events, label }: { startDate: string; endDate: string; today: string; days: number; events: TimelineEvent[]; label: string }) {
  const position = (date: string) => {
    const offset = (Date.parse(`${date}T12:00:00`) - Date.parse(`${startDate}T12:00:00`)) / 86_400_000;
    return pct(offset, Math.max(1, days - 1));
  };
  const now = position(today);
  // Un ciclo que ya cerró, o que no empezó, no tiene «hoy».
  const inside = today >= startDate && today <= endDate;
  const endDay = Number(endDate.slice(8, 10));
  const sinPunto = (text: string) => text.replace(/\.+$/, "");
  /* Dos fechas a menos de ~7% (dos días en un ciclo de 30) no caben lado a
     lado en un teléfono: se juntan en una sola marca «4–5» con sus íconos. */
  const clusters: { events: TimelineEvent[]; at: number }[] = [];
  for (const event of [...events].sort((a, b) => position(a.date) - position(b.date))) {
    const at = position(event.date);
    const last = clusters.at(-1);
    if (last && at - last.at < 7) last.events.push(event);
    else clusters.push({ events: [event], at });
  }
  return (
    <figure className="cycle-timeline" aria-label={[label, `Hoy, ${dayMonthLabel(today)}`, ...events.map((event) => `${dayMonthLabel(event.date)}: ${event.label}${event.done ? " (hecho)" : ""}`)].map(sinPunto).join(". ") + "."}>
      <div className="cycle-timeline-track" aria-hidden="true">
        <span className="cycle-timeline-rail" />
        {(now > 6 || today > endDate) && <span className="cycle-timeline-done" style={{ width: `${today > endDate ? 100 : now}%` }} />}
        {inside && <span className="cycle-timeline-event is-today" style={{ left: `${now}%` }}><b>Hoy</b><i /></span>}
        {clusters.map(({ events: group, at }, index) => {
          const first = group[0];
          const lastDay = Number(group.at(-1)!.date.slice(8, 10));
          const firstDay = Number(first.date.slice(8, 10));
          const done = group.every((event) => event.done);
          const tone = group.some((event) => event.tone === "person") ? "person" : first.tone;
          const style = group.find((event) => event.tone === "person")?.style ?? first.style;
          // Junto a «Hoy» el número no cabe: la marca de hoy ya dice dónde está.
          const nearToday = inside && Math.abs(at - now) < 7;
          /* Los dibujos no se repiten, y con otra marca pegada cabe uno solo. */
          const vecina = Math.min(at - (clusters[index - 1]?.at ?? -100), (clusters[index + 1]?.at ?? 200) - at) < 14;
          const glyphs = [...new Set(group.map((event) => event.glyph ?? "•"))].slice(0, vecina ? 1 : 3);
          // Un punto pegado al de «Hoy» se corre lo justo para que se vean los dos.
          const left = inside && at !== now && Math.abs(at - now) < 5 ? now + Math.sign(at - now) * 5 : at;
          return (
            <span key={first.key} className={`cycle-timeline-event ${done ? "is-done" : ""}`.trim()} data-tone={tone} style={{ left: `${left}%`, ...style }}>
              <b>{nearToday ? "\u00a0" : firstDay === lastDay ? firstDay : `${firstDay}–${lastDay}`}</b>
              <i>{done && <CheckIcon />}</i>
              <em>{glyphs.map((glyph) => <Glifo key={glyph} emoji={glyph} />)}</em>
            </span>
          );
        })}
        {/* El número del cierre calla si «Hoy» o una fecha le caen encima: un
            pago el último día ponía «24» sobre «24». */}
        {!(inside && now > 92) && !clusters.some(({ at }) => at > 88) && <span className="cycle-timeline-event is-end" style={{ left: "100%" }}><b>{endDay}</b><i /></span>}
      </div>
    </figure>
  );
}

/* ─────────────────────────────── piezas compartidas ─────────────────────────────── */

/** Una barra: lo lleno ya pasó, lo rayado falta, y la raya es «hoy». */
function Bar({ segments, rest, today, label, thick = false }: { segments: { value: number; style?: CSSProperties; className?: string }[]; rest?: boolean; today?: number; label: string; thick?: boolean }) {
  return (
    <span className={`house-bar ${thick ? "is-thick" : ""}`.trim()} role="img" aria-label={label}>
      {segments.filter((segment) => segment.value > 0).map((segment, index) => <i key={index} className={segment.className} style={{ width: `${segment.value}%`, ...segment.style }} />)}
      {rest && <i className="is-due" />}
      {today != null && <b className="house-bar-today" style={{ left: `${today}%` }} />}
    </span>
  );
}

/* El avatar es `aria-hidden`: donde el punto es lo ÚNICO que dice quién fue
   —quién pagó un gasto variable, una partida, una cuota—, `dice` lo pone en
   palabras para quien no ve la inicial (F3: «Mercado S/ 245, 27 set.» se leía
   sin pagador). Donde el nombre ya va escrito al lado, no se repite. */
function PersonDot({ member, small = false, dice }: { member?: HouseMember; small?: boolean; dice?: string }) {
  if (!member) return null;
  return <span className={`house-person ${small ? "is-small" : ""}`.trim()} style={personStyle(member.tone)}><MemberAvatar member={member} />{dice && <span className="sr-only">{dice}</span>}</span>;
}

/* En qué y quién, en una sola pieza: el dibujo de la categoría con su color y,
   en la esquina, la inicial de quien pagó. Antes la misma lista mezclaba caras
   y dibujos según el gasto. */
function HouseGlyph({ category, groups, member, fallback, dice }: { category?: Category; groups: readonly CategoryGroup[]; member?: HouseMember; fallback: ReactNode; dice?: string }) {
  return (
    <span className="house-glyph has-person" style={category ? ({ "--partida": subcategoryColor(category, groups) } as CSSProperties) : undefined}>
      <span aria-hidden="true"><Glifo emoji={category?.emoji} fallback={fallback} /></span>
      {member && <PersonDot member={member} small dice={dice} />}
    </span>
  );
}

const pagadoPor = (member?: HouseMember) => member ? (member.you ? "pagado por ti" : `pagado por ${member.name}`) : undefined;

const memberOf = (members: HouseMember[], id?: string) => members.find((member) => member.id === id);
const peopleOf = (members: HouseMember[]) => new Map(members.map((member) => [member.id, member.you ? "Tú" : member.name]));

/* ─────────────────────────────────── 1 · Ciclo ─────────────────────────────────── */

export function HouseCycleHome({ doc, view, members, onOpenBudget, onOpenAportes, onAdd, onEdit, onRegister, onNotify, onInvite }: {
  doc: ProfileDocument; view: HouseCycle; members: HouseMember[];
  onOpenBudget: () => void; onOpenAportes: () => void;
  /** Sin dato no se puede invitar: no hay cuenta, o la casa es de otra persona. */
  onInvite?: () => void;
  /** Con la partida, el registro abre con su nombre, su categoría y su monto. */
  onAdd: (partida?: Partida) => void; onEdit?: (transaction: DisplayTx) => void;
  onRegister: (amountMinor?: number, date?: string) => void; onNotify?: (message: string) => void;
}) {
  const [open, setOpenKey] = useState<string | null>(null);
  /* Un pago pendiente puede ser de un ciclo ya cerrado: su hoja se lee en el suyo. */
  const [openCycle, setOpenCycle] = useState<string | undefined>();
  const setOpen = (key: string | null, cycle?: string) => { setOpenKey(key); setOpenCycle(cycle); };
  const [outside, setOutside] = useState<string | null>(null);
  const [person, setPerson] = useState<string | null>(null);
  const [ahead, setAhead] = useState(false);
  const [settingDays, setSettingDays] = useState(false);
  const [returning, setReturning] = useState(false);
  const you = members.find((member) => member.you && !member.remote);
  const deposits = depositsOf(doc, view);
  const personRow = view.members.find((row) => row.profileId === person);
  const m = (minor: number) => money(minor, view.currency);
  const partidas = view.partidas.filter((partida) => partida.included);
  const categoryOf = new Map(doc.categories.map((category) => [category.id, category]));
  const partidaColor = (partida: Partida) => partida.categoryId && categoryOf.has(partida.categoryId) ? subcategoryColor(categoryOf.get(partida.categoryId)!, doc.categoryGroups) : undefined;
  const timelineEvents: TimelineEvent[] = view.events.map((event, index) => ({
    key: `${event.kind}-${event.date}-${index}`,
    date: event.date,
    label: event.kind === "abono" ? "Aporte a la cuenta común" : event.label,
    glyph: event.glyph,
    done: event.done,
    tone: event.kind === "abono" ? "person" : "category",
    style: event.kind === "abono" ? personStyle(memberOf(members, event.profileId)?.tone ?? 0) : undefined
  }));

  /* Al final del ciclo no queda nada por delante: pasada la mitad se abre en los
     próximos días, como «Tu ciclo» en Inicio (Gonzalo, 2026-12-23). */
  const [chosen, setChosen] = useState<HouseSpan | null>(null);
  const memberIds = members.map((member) => member.id);
  const inside = view.today >= view.range.startDate && view.today <= view.range.endDate;
  const openView = open && openCycle && openCycle !== view.cycle ? houseCycle(doc, openCycle, memberIds, view.today, view.currency) : view;
  const selected = openView.partidas.find((partida) => partida.key === open);
  const commonId = householdCommonAccountId(doc, memberIds);
  const upcoming = inside && commonId ? houseUpcoming(doc, memberIds, view.today, view.currency) : undefined;
  const saldo = upcoming ? houseSaldo(doc, memberIds, view.today, view.currency) : undefined;
  const [saldoOpen, setSaldoOpen] = useState(false);
  const span: HouseSpan = !upcoming || upcoming.rows.length === 0 ? "ciclo" : chosen ?? (daysBetween(view.today, view.range.endDate) < view.days / 2 ? "proximos" : "ciclo");
  const selector = upcoming && upcoming.rows.length > 0 ? <SpanSelector span={span} onChange={setChosen} /> : undefined;

  /* Lo que falta pagar va primero, por fecha; lo pagado queda debajo. */
  const lista = (kind: Partida["kind"]) => {
    const rows = partidas.filter((partida) => partida.kind === kind)
      .sort((a, b) => (kind === "fecha" ? Number(a.paid) - Number(b.paid) || (a.dueOn ?? "9").localeCompare(b.dueOn ?? "9") : 0));
    if (rows.length === 0) return null;
    return (
      <ul className="house-list">
        {rows.map((partida) => (
          <li key={partida.key}>
            <PartidaRow partida={partida} members={members} currency={view.currency} onOpen={() => setOpen(partida.key)} color={partidaColor(partida)} />
          </li>
        ))}
      </ul>
    );
  };
  const variables = view.plan.unplanned.length > 0 && (
    <ul className="house-list">
      {view.plan.unplanned.map((row) => {
        const movement = doc.movements.find((candidate) => candidate.id === row.movementId);
        const payer = movement?.kind === "expense" ? memberOf(members, movement.paidBy) : undefined;
        const category = row.categoryId ? doc.categories.find((c) => c.id === row.categoryId) : undefined;
        return (
          <li key={row.movementId}>
            <button type="button" className="house-row" data-kind="otro" onClick={() => setOutside(row.movementId)} aria-haspopup="dialog">
              <HouseGlyph groups={doc.categoryGroups} category={category} member={payer} fallback={<OtherIcon />} dice={pagadoPor(payer)} />
              <span className="house-row-name">{row.label}</span>
              <span className="house-row-figure"><strong>{m(row.amountMinor)}</strong></span>
              <span className="house-row-meta"><span className="house-chip">{dayMonthLabel(row.date)}</span></span>
            </button>
          </li>
        );
      })}
    </ul>
  );

  const calendario = (
    <CycleTimeline startDate={view.range.startDate} endDate={view.range.endDate} today={view.today} days={view.days}
      events={timelineEvents} label={`Ciclo del ${financialMonthLabel(view.cycle, doc.preferences.startDayOfMonth ?? 1)}`} />
  );
  const vacia = partidas.length === 0 && view.plan.unplanned.length === 0;
  /* Mientras la casa está por armarse y vives en ella sin nadie más. Con
     presupuesto ya no sale: también se puede llevar una casa por tu cuenta. */
  const invitar = vacia && members.length === 1 ? onInvite : undefined;
  const conAportes = view.targetMinor > 0 || view.members.some((row) => row.dueOn);
  const upcomingColor = (id?: string) => (id && categoryOf.has(id) ? subcategoryColor(categoryOf.get(id)!, doc.categoryGroups) : undefined);

  /* Cuatro tarjetas que cambian al tocarlas, en vez de diez apiladas (Gonzalo,
     2026-12-23: «no tantos bloques uno debajo de otro, como en el personal»). */
  const tarjetas = [upcoming, conAportes, invitar, !vacia, !vacia || selector].filter(Boolean).length;
  return (
    <div className="domain-view house-cycle" data-tarjetas={tarjetas} id="household-panel" role="tabpanel" aria-label="Ciclo de la casa">
      <HouseDuplicates doc={doc} pares={gastosRepetidos(doc, view.range)} members={members} />
      <HouseDuplicates doc={doc} pares={aportesRepetidos(doc, view.range, commonId, you && store.documentOf(you.id) ? you.id : undefined)} members={members} />
      {upcoming && <HouseAvailableCard view={view} available={houseAvailable(upcoming)} hasBudget={partidas.some((partida) => partida.kind === "bolsa")} onOpenUpcoming={upcoming.rows.length > 0 ? () => setAhead(true) : undefined}>
        {saldo && <SaldoLine saldo={saldo} currency={view.currency} onOpen={() => setSaldoOpen(true)} />}
      </HouseAvailableCard>}
      {conAportes && <AbonoCard view={view} members={members} deposits={deposits} onPerson={setPerson} onOpen={onOpenAportes} onSetup={() => setSettingDays(true)}>
        <DepositoSinRegistrar doc={doc} view={view} you={you} onRegister={onRegister} onNotify={onNotify} />
      </AbonoCard>}
      {invitar && (
        <section className="house-card house-aviso" aria-label="Integrantes">
          <div><h2>Integrantes</h2><p>Solo tú tienes acceso</p></div>
          <button type="button" className="button-secondary" onClick={invitar}>Invitar a alguien</button>
        </section>
      )}
      {vacia ? (
        <section className="house-card house-aviso" aria-label="Sin presupuesto">
          <div><h2>Sin presupuesto</h2><p>Alquiler, comida y servicios del ciclo</p></div>
          <button type="button" className="button-primary" onClick={onOpenBudget}>Crear presupuesto</button>
        </section>
      ) : (
        <MonthCard doc={doc} view={view} partidas={partidas} cycleName={monthLabelLong(view.cycle).split(" ")[0]}
          lists={{ bolsa: lista("bolsa"), fecha: lista("fecha"), otro: variables, cuota: lista("cuota") }} />
      )}
      {span === "proximos" && upcoming && commonId ? (
        <HouseBalanceChart doc={doc} accountId={commonId} upcoming={upcoming} members={members} selector={selector} hasBudget={partidas.some((partida) => partida.kind === "bolsa")} currency={view.currency}
          colorOf={upcomingColor} onOpenPartida={setOpen} onOpenPerson={setPerson} />
      ) : partidas.length > 0 ? (
        <HouseFlowChart flow={houseFlow(doc, view, commonId, upcoming?.rows)} targetMinor={partidas.reduce((sum, partida) => sum + partida.plannedMinor, 0)} money={m} selector={selector}
          eventLabel={(event) => {
            const name = memberOf(members, event.profileId)?.name;
            return event.kind === "gasto" || !name ? event.label : event.kind === "deposito" ? `Depósito de ${name}` : `Devolución a ${name}`;
          }}>{calendario}</HouseFlowChart>
      ) : (!vacia || selector) && (
        <section className="house-card house-spend-chart" aria-label="Calendario">
          <header className="house-section-head"><h2>Calendario</h2></header>
          {selector}
          {calendario}
        </section>
      )}

      <DetailSheet open={saldoOpen && Boolean(saldo)} title={saldo ? `Saldo de ${monthName(saldo.cycle)}` : ""} onClose={() => setSaldoOpen(false)}>
        {saldo && <SaldoForm saldo={saldo} members={members} currency={view.currency} onDone={() => setSaldoOpen(false)} />}
      </DetailSheet>

      <DetailSheet open={ahead && Boolean(upcoming)} title="Pagos y depósitos" onClose={() => setAhead(false)}>
        {upcoming && (
          <ul className="house-list house-upcoming">
            {upcoming.rows.map((row) => <UpcomingRow key={row.id} row={row} today={upcoming.fromDate} members={members} currency={view.currency} color={upcomingColor(row.categoryId)}
              onOpenPartida={(key, cycle) => { setAhead(false); setOpen(key, cycle); }} onOpenPerson={(id) => { setAhead(false); setPerson(id); }} />)}
          </ul>
        )}
      </DetailSheet>

      <DetailSheet open={Boolean(personRow)} title={memberOf(members, person ?? undefined)?.name ?? "Integrante"} onClose={() => setPerson(null)}>
        {personRow && <AportePersona doc={doc} view={view} row={personRow} deposit={deposits.find((entry) => entry.row.profileId === person)} members={members}
          onReturn={puedeDevolverse(personRow.profileId, you, deposits) ? () => { setPerson(null); setReturning(true); } : undefined} />}
      </DetailSheet>

      <DetailSheet open={settingDays} title="Día de depósito" onClose={() => setSettingDays(false)}>
        {settingDays && <DepositDaysForm doc={doc} members={members} onDone={() => { setSettingDays(false); onNotify?.("Día de depósito guardado."); }} />}
      </DetailSheet>

      <DetailSheet open={returning && Boolean(you)} title="Devolución de la casa" onClose={() => setReturning(false)}>
        {returning && you && <ReturnForm houseId={doc.profileId} profileId={you.id} currency={view.currency} amountMinor={0} largest
          onDone={(message) => { setReturning(false); publishAviso({ message, undo: true }); }} />}
      </DetailSheet>

      <DetailSheet open={Boolean(selected)} title={selected?.label ?? ""} onClose={() => setOpen(null)}>
        {selected && <PartidaDetail doc={doc} partida={selected} view={openView} members={members} onAdd={() => { setOpen(null); onAdd(selected); }} onEdit={onEdit && ((tx) => { setOpen(null); onEdit(tx); })} color={partidaColor(selected)} />}
      </DetailSheet>

      <DetailSheet open={Boolean(outside)} title="Gasto variable" onClose={() => setOutside(null)}>
        <TransactionList
          transactions={displayTransactions(doc).filter((t) => t.id === outside)}
          people={peopleOf(members)} categories={displayCategories(doc)} emptyLabel="Sin gasto" showDate
          onEdit={onEdit && ((tx) => { setOutside(null); onEdit(tx); })} />
      </DetailSheet>
    </div>
  );
}

/* Aportes (Gonzalo, 2026-12-12: «el porcentaje de aporte de cada
 * uno»). Era tres tarjetas —cuánto puso, cuánto le toca y cuánto le falta— con
 * las mismas dos personas en cada una; ahora es una fila por persona. Lo puesto
 * es lo depositado más lo que pagó de su bolsillo para la casa. */
/** Lo puesto, siempre en las mismas tres partes. */
const putOf = (row: HouseCycle["members"][number]) => Math.max(0, row.aporteMinor + row.cuotasPutMinor + row.gastosMinor);

/* La barra compara contra lo acordado sólo mientras el depósito está por llegar.
   Después reparte lo puesto: el hueco final se leía como deuda (Gonzalo,
   2026-12-23). */
function AporteBar({ row, name = "Integrante", currency }: { row: HouseCycle["members"][number]; name?: string; currency: string }) {
  const put = putOf(row);
  const total = row.pendingMinor > 0 ? put + row.pendingMinor : put;
  return (
    <span className="house-abono-bar">
      <Bar thick label={`${name}: aporte de ${money(put, currency)}, acuerdo de ${money(row.shareMinor, currency)}, depósito previsto de ${money(row.pendingMinor, currency)}`}
        segments={[
          { value: pct(row.aporteMinor, total), className: "is-person" },
          { value: pct(row.cuotasPutMinor, total), className: "is-person-soft" },
          { value: pct(Math.max(0, row.gastosMinor), total), className: "is-person-pale" }
        ]} />
    </span>
  );
}

/** Los próximos depósitos, sólo mirando el ciclo de hoy: uno cerrado o por abrir ya dice los suyos. */
const depositsOf = (doc: ProfileDocument, view: HouseCycle): NextDeposit[] =>
  view.today >= view.range.startDate && view.today <= view.range.endDate ? nextDeposits(doc, view.members.map((row) => row.profileId), view.today, view.currency) : [];

/** El excedente se descuenta solo de los próximos depósitos. Quien lo pagó puede
 *  preferir la devolución: entra a una de SUS cuentas, así que pide su libro aquí. */
const puedeDevolverse = (profileId: string, you: HouseMember | undefined, deposits: NextDeposit[]): boolean =>
  profileId === you?.id && Boolean(store.documentOf(profileId)) && deposits.some(({ row }) => row.profileId === profileId && row.carriedMinor > 0);

/** El aporte a la casa y las cuotas de la casa, cada cosa en su fila. Con el
 *  depósito del ciclo hecho, la última fila es el siguiente. */
function AporteDesglose({ row, next, currency }: { row: HouseCycle["members"][number]; next?: NextDeposit; currency: string }) {
  const previsto = row.pendingMinor > 0 || !next ? { row, amountMinor: row.pendingMinor } : next;
  const lines = [
    { key: "aporte", tone: "is-person", name: "Aporte a la casa", note: "", minor: row.aporteMinor },
    ...row.cuotas.map((cuota) => ({ key: cuota.key, tone: "is-person-soft", name: `Cuota de ${cuota.label}`, note: cuota.via === "directo" ? "Pago directo" : "En el depósito", minor: cuota.putMinor })),
    { key: "gastos", tone: "is-person-pale", name: row.gastosMinor < 0 ? "Devoluciones" : "Gastos pagados", note: "", minor: row.gastosMinor },
    { key: "previsto", tone: "is-expected", name: "Depósito previsto", note: previsto.row.dueOn ? dayMonthLabel(previsto.row.dueOn) : "", minor: previsto.amountMinor }
    // Un depósito en cero por su excedente se dice: sin la fila parecía que no había.
  ].filter((line) => line.minor !== 0 || (line.key === "previsto" && previsto.row.carriedMinor + previsto.row.saldoMinor > 0));
  return (
    <span className="house-abono-lines">
      {lines.length === 0 && <span className="is-empty">Sin aportes</span>}
      {lines.map((line) => (
        <span key={line.key}>
          <i className={line.tone} aria-hidden="true" />
          <span>{line.name}{line.note && <small>{line.note}</small>}</span>
          <b>{line.minor < 0 ? "−" : ""}{money(Math.abs(line.minor), currency)}</b>
        </span>
      ))}
    </span>
  );
}

/** Cómo sale el próximo depósito de cada persona, renglón por renglón. */
interface DepositLine { key: string; label: string; minors: number[]; total?: boolean }
const depositLines = (deposits: NextDeposit[]): DepositLine[] => {
  const cuotas = (row: NextDeposit["row"]) => row.cuotas.filter((cuota) => cuota.via === "directo").reduce((sum, cuota) => sum + cuota.putMinor, 0);
  const cycle = new Set(deposits.map((entry) => entry.cycle)).size === 1 ? deposits[0]!.cycle : undefined;
  const saldos = new Set(deposits.flatMap(({ row }) => row.saldoFrom));
  const parts: DepositLine[] = [
    { key: "parte", label: cycle ? `Parte de ${monthName(cycle)}` : "Parte del ciclo", minors: deposits.map(({ row }) => row.shareMinor) },
    { key: "anterior", label: cycle ? `Excedente de ${monthName(addMonths(`${cycle}-01`, -1).slice(0, 7))}` : "Excedente anterior", minors: deposits.map(({ row }) => -row.carriedMinor) },
    { key: "saldo", label: saldos.size === 1 ? `Saldo de ${monthName([...saldos][0]!)}` : "Saldo de ciclos anteriores", minors: deposits.map(({ row }) => -row.saldoMinor) },
    { key: "cuotas", label: "Cuotas pagadas", minors: deposits.map(({ row }) => -cuotas(row)) },
    { key: "gastos", label: "Gastos por descontar", minors: deposits.map(({ row }) => cuotas(row) - row.advancedMinor) },
    { key: "devoluciones", label: "Devoluciones", minors: deposits.map(({ row }) => row.returnedMinor) },
    { key: "depositado", label: "Depositado", minors: deposits.map(({ row }) => -row.depositedMinor) },
    // Lo pagado por encima de su parte: sin este renglón la resta no daría cero.
    { key: "excedente", label: cycle ? `Excedente de ${monthName(cycle)}` : "Excedente", minors: deposits.map(({ row }) => row.overMinor) }
  ];
  return [
    ...parts.filter((line) => line.key === "parte" || line.key === "gastos" || line.minors.some((minor) => minor !== 0)),
    { key: "previsto", label: "Depósito previsto", minors: deposits.map((entry) => entry.amountMinor), total: true }
  ];
};
const conSigno = (minor: number, currency: string) => `${minor < 0 ? "−" : ""}${money(Math.abs(minor), currency)}`;

function ProximoDeposito({ doc, deposits, members, currency }: { doc: ProfileDocument; deposits: NextDeposit[]; members: HouseMember[]; currency: string }) {
  const dates = [...new Set(deposits.map(({ row }) => row.dueOn).filter((date): date is string => Boolean(date)))].sort();
  const [showing, setShowing] = useState(false);
  /* Con depósitos de dos ciclos distintos no hay un solo reparto que mostrar. */
  const cycle = deposits.every((entry) => entry.cycle === deposits[0]!.cycle) ? deposits[0]!.cycle : undefined;
  const route = useMemo(() => {
    if (!cycle) return null;
    // Con todos los integrantes: quien no tiene depósito también cuenta en el reparto.
    const ids = members.map((member) => member.id);
    const view = houseCycle(doc, cycle, ids, todayISO(), currency);
    /* En el ciclo en que alguien se une, cada gasto se reparte según su fecha. */
    const joining = [...houseJoinsOf(doc, ids).values()].some((join) => join.on >= view.range.startDate);
    return joining ? null : houseRoute(view);
  }, [doc, cycle, members, currency]);
  return (
    <section className="house-card house-proximo" aria-label="Próximo depósito">
      <header className="house-section-head"><h2>Próximo depósito</h2>{dates.length > 0 && <span className="house-figure"><small>{dates.map(dayMonthLabel).join(" y ")}</small></span>}</header>
      <table className="house-tabla">
        <thead><tr><th scope="col"><span className="sr-only">Concepto</span></th>{deposits.map(({ row }) => <th key={row.profileId} scope="col">{memberOf(members, row.profileId)?.name ?? "Integrante"}</th>)}</tr></thead>
        <tbody>
          {depositLines(deposits).map((line) => (
            <tr key={line.key} className={line.total ? "is-total" : undefined}><th scope="row">{line.label}</th>{line.minors.map((minor, index) => <td key={deposits[index]!.row.profileId}>{conSigno(minor, currency)}</td>)}</tr>
          ))}
        </tbody>
      </table>
      {route && <button type="button" className="button-secondary house-card-action" onClick={() => setShowing(true)} aria-haspopup="dialog">Ver reparto</button>}
      {route && (
        <DetailSheet open={showing} title={`Reparto de ${monthName(route.cycle)}`} onClose={() => setShowing(false)}>
          <HouseRoute route={route} m={(minor) => money(minor, currency)}
            people={route.members.map((row) => { const member = memberOf(members, row.profileId); return { name: member?.name ?? "Integrante", style: personStyle(member?.tone ?? 0) }; })} />
        </DetailSheet>
      )}
    </section>
  );
}

/** El depósito de un ciclo que cerró sin registrarse, preguntado una sola vez. */
function DepositoSinRegistrar({ doc, view, you, onRegister, onNotify }: { doc: ProfileDocument; view: HouseCycle; you?: HouseMember; onRegister: (amountMinor: number, date: string) => void; onNotify?: (message: string) => void }) {
  const inside = view.today >= view.range.startDate && view.today <= view.range.endDate;
  const falta = you && inside ? unrecordedDeposit(doc, you.id, view.members.map((row) => row.profileId), view.today, view.currency) : undefined;
  if (!falta) return null;
  const mes = monthName(falta.cycle);
  return (
    <div className="house-sin-registrar" role="group" aria-label={`Depósito de ${mes} sin registrar`}>
      <span><strong>Depósito de {mes} sin registrar</strong><small>{you!.name}, {dayMonthLabel(falta.dueOn)}, {money(falta.amountMinor, view.currency)}</small></span>
      <span className="house-actions is-split">
        <button type="button" className="button-secondary" onClick={() => { if (store.skipHouseDeposit(you!.id, falta.cycle)) onNotify?.(`Se guardó que no hubo depósito en ${mes}.`); }}>No se hizo</button>
        <button type="button" className="button-primary" onClick={() => onRegister(falta.amountMinor, falta.dueOn)} aria-haspopup="dialog">Registrar</button>
      </span>
    </div>
  );
}

/** El día del mes en que deposita cada persona. */
function DepositDaysForm({ doc, members, onDone }: { doc: ProfileDocument; members: HouseMember[]; onDone: () => void }) {
  const agreed = householdAgreementsOf(doc);
  const [days, setDays] = useState<Record<string, string>>(() => Object.fromEntries(members.map((member) => [member.id, String(agreed.find((row) => row.profileId === member.id)?.contributionDay ?? "")])));
  const [error, setError] = useState<string>();
  const formId = useId();
  const valid = (day: string) => /^\d{1,2}$/.test(day.trim()) && Number(day) >= 1 && Number(day) <= 31;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const written = Object.entries(days).filter(([, day]) => day.trim());
    if (written.length === 0 || written.some(([, day]) => !valid(day))) { setError("Usa un día del 1 al 31."); focusFirstInvalid(event.currentTarget); return; }
    if (store.setDepositDays(Object.fromEntries(written.map(([id, day]) => [id, Number(day)])))) onDone();
    else setError(store.getSnapshot().notice?.message ?? "No se pudo guardar. Inténtalo de nuevo.");
  };
  return (
    <form className="house-detail take-out-form" onSubmit={submit}>
      {members.map((member) => {
        const bad = Boolean(error) && (days[member.id]!.trim() ? !valid(days[member.id]!) : !Object.values(days).some((day) => day.trim()));
        return (
          <label key={member.id} className={`field ${bad ? "is-error" : ""}`.trim()}>
            <span>{member.name}</span>
            <input inputMode="numeric" autoComplete="off" maxLength={2} placeholder="1 a 31" value={days[member.id]} aria-invalid={bad} aria-describedby={error ? `${formId}-error` : undefined}
              onChange={(event) => { setDays((current) => ({ ...current, [member.id]: event.target.value })); setError(undefined); }} />
          </label>
        );
      })}
      <FieldError id={`${formId}-error`}>{error}</FieldError>
      <HojaPie><button type="submit" className="button-primary">Guardar</button></HojaPie>
    </form>
  );
}

function AbonoCard({ view, members, deposits, children, onPerson, onOpen, onSetup }: { view: HouseCycle; members: HouseMember[]; deposits: NextDeposit[]; children?: ReactNode; onPerson: (id: string) => void; onOpen: () => void; onSetup: () => void }) {
  const m = (minor: number) => money(minor, view.currency);
  const due = view.members.map((row) => row.dueOn).filter(Boolean).sort()[0];
  const daysAway = due ? Math.round((Date.parse(`${due}T12:00:00`) - Date.parse(`${view.today}T12:00:00`)) / 86_400_000) : undefined;
  if (!due && view.targetMinor === 0) return null;
  const totalPut = view.members.reduce((sum, row) => sum + putOf(row), 0);
  const cuando = daysAway == null ? null : daysAway === 0 ? "Vence hoy" : daysAway > 0 ? `Vence en ${daysAway} ${daysAway === 1 ? "día" : "días"}` : null;
  /* Pasado el día, o con todo depositado, sólo se nombra: «Vencido» convertía el
     aporte en una deuda con la casa, y no lo es (Gonzalo, 2026-12-22). */
  /* Un ciclo cerrado no reclama: quien puso menos de lo previsto no le debe a la
     casa (Gonzalo, 2026-12-22). Queda lo que puso cada quien. */
  const cerrado = view.range.endDate < view.today;
  const pendiente = !cerrado && view.members.some((row) => row.pendingMinor > 0);
  return (
    <section className="house-card house-abono" aria-label="Aportes">
      <header className="house-section-head">
        <h2>Aportes</h2>
        <span className={`house-chip is-date ${due ? "" : "is-estimate"}`.trim()}><KindIcon kind="fecha" />{due ? `${pendiente && cuando ? cuando : "Depósito"}, ${dayMonthLabel(due)}` : "Sin día de depósito"}</span>
      </header>
      {/* La misma placa que «Capacidad de pago» en Inicio, con el color de cada quien. */}
      <div className="house-plates">
        {view.members.map((row) => {
          const member = memberOf(members, row.profileId);
          const put = putOf(row);
          return (
            <button type="button" key={row.profileId} className="capacity-plate house-plate" style={personStyle(member?.tone)} onClick={() => onPerson(row.profileId)} aria-haspopup="dialog">
              <span className="capacity-plate-band"><span>{member?.name ?? "Integrante"}</span>{totalPut > 0 && <b>{Math.round((put / totalPut) * 100)}%</b>}<IconOpen aria-hidden="true" /></span>
              <span className="capacity-plate-sum">
                <strong className="capacity-plate-figure">{m(put)}</strong>
                <AporteBar row={row} name={member?.name} currency={view.currency} />
                <AporteDesglose row={row} next={deposits.find((entry) => entry.row.profileId === row.profileId)} currency={view.currency} />
              </span>
            </button>
          );
        })}
      </div>
      {children}
      <button type="button" className="button-secondary house-card-action" onClick={due ? onOpen : onSetup} aria-haspopup={due ? undefined : "dialog"}>{due ? "Ver aportes" : "Definir día de depósito"}</button>
    </section>
  );
}

/** Lo que resta de la compra después de la cuota de este ciclo. */
const cuotaBalance = (partida: Partida): number => partida.purchase && partida.spread
  ? splitMinor(partida.purchase.amountMinor, partida.spread.count).slice(partida.spread.index).reduce((sum, quota) => sum + quota, 0) : 0;

function PartidaRow({ partida, members, currency, onOpen, color }: { partida: Partida; members: HouseMember[]; currency: string; onOpen: () => void; color?: string }) {
  const m = (minor: number) => money(minor, currency);
  const over = partida.kind === "bolsa" && partida.remainingMinor < 0;
  return (
    <button type="button" className="house-row" onClick={onOpen} aria-haspopup="dialog" data-kind={partida.kind}
      /* El color de su categoría (Gonzalo, 2026-09-26: «sin color»): el glifo y la barra lo llevan. */
      style={color ? ({ "--partida": color } as CSSProperties) : undefined}>
      <span className="house-glyph" aria-hidden="true"><Glifo emoji={partida.glyph} fallback={<KindIcon kind={partida.kind} />} /></span>
      <span className="house-row-name">{partida.label}</span>
      <span className="house-row-figure">
        {partida.kind === "bolsa" ? (
          <><strong className={over ? "is-over" : undefined}>{m(Math.abs(partida.remainingMinor))}</strong><small>{over ? "pasado de " : "de "}{m(partida.plannedMinor)}</small></>
        ) : partida.paid ? (
          <strong className="is-done">{m(partida.spentMinor)}</strong>
        ) : (
          <strong className={partida.estimated ? "is-estimate" : undefined}>{partida.estimated ? "~" : ""}{m(partida.plannedMinor)}</strong>
        )}
      </span>
      <span className="house-row-meta">
        {partida.kind === "bolsa" ? (
          /* La barra es lo que QUEDA: empieza llena y se vacía con cada gasto
             (Gonzalo, 2026-09-26: la raya de «hoy» junto al largo no se leía). */
          <Bar label={`${partida.label}: saldo de ${m(Math.max(0, partida.remainingMinor))} de ${m(partida.plannedMinor)}`}
            segments={[{ value: pct(Math.max(0, partida.remainingMinor), partida.plannedMinor), className: "is-left" }]} />
        ) : partida.kind === "cuota" ? (
          <span className="house-chip"><KindIcon kind="cuota" />{partida.spread ? `${partida.spread.index} de ${partida.spread.count}` : "Cuota"}{cuotaBalance(partida) > 0 ? ` · Saldo ${m(cuotaBalance(partida))}` : ""}</span>
        ) : partida.paid ? (
          <span className="house-chip is-done"><CheckIcon />{partida.paidOn ? dayMonthLabel(partida.paidOn) : "Pagado"}{partida.payers.map((id) => <PersonDot key={id} member={memberOf(members, id)} small dice={pagadoPor(memberOf(members, id))} />)}</span>
        ) : (
          <span className={`house-chip is-date ${partida.estimated ? "is-estimate" : ""}`.trim()}><KindIcon kind="fecha" />{partida.dueOn ? dayMonthLabel(partida.dueOn) : "Sin fecha"}</span>
        )}
      </span>
    </button>
  );
}

/* La hoja de una partida (Gonzalo, 2026-09-26: «se pueden ver algo mejor»).
 * El número se salía del anillo, el anillo era ocre para todo, el gasto fijo
 * no tenía nada que mirar y el vacío ocupaba media pantalla. Ahora lleva el
 * color de su categoría; la bolsa dice cuánto queda en un anillo que le cabe
 * y tres cifras al pie; el gasto fijo, dónde cae su fecha en el ciclo. */
function PartidaDetail({ doc, partida, view, members, onAdd, onEdit, color }: { doc: ProfileDocument; partida: Partida; view: HouseCycle; members: HouseMember[]; onAdd: () => void; onEdit?: (transaction: DisplayTx) => void; color?: string }) {
  const m = (minor: number) => money(minor, view.currency);
  const daysLeft = Math.max(1, view.days - view.day + 1);
  const categories = displayCategories(doc);
  const group = partida.categoryId ? doc.categories.find((c) => c.id === partida.categoryId)?.groupId : undefined;
  const covered = partida.kind === "bolsa" && group
    ? doc.categories.filter((c) => c.deletedAt == null && c.groupId === group)
    : doc.categories.filter((c) => c.id === partida.categoryId);
  const transactions = displayTransactions(doc).filter((t) => partida.movementIds.includes(t.id));
  const dayOf = (date: string) => Math.round((Date.parse(`${date}T12:00:00`) - Date.parse(`${view.range.startDate}T12:00:00`)) / 86400000);
  const dueIn = partida.dueOn ? dayOf(partida.dueOn) - dayOf(view.today) : null;
  /* Una cuota no tiene fecha de pago en el ciclo: su gasto es la compra, de
     otro ciclo. Se lee como «Cuota 3 de 5», no como «Pagado el 17 oct.». */
  const cuota = partida.kind === "cuota" ? partida.spread : undefined;
  const parts = view.members.flatMap((row) => {
    const member = memberOf(members, row.profileId);
    const part = row.cuotas.find((entry) => entry.key === partida.key);
    return member && part ? [{ member, part }] : [];
  });
  /* Sólo quien pagó la compra decide si su parte va en su depósito, y vale desde
     el ciclo que abre: lo de éste ya se depositó. */
  const bought = partida.line.movementId ? doc.movements.find((movement) => movement.id === partida.line.movementId) : undefined;
  const payer = memberOf(members, partida.line.payerProfileId);
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const nextCycle = financialMonthKeyOf(addDays(financialMonthRange(financialMonthKeyOf(view.today, startDay), startDay).endDate, 1), startDay);
  const canDeposit = bought?.kind === "expense" && Boolean(payer?.you && !payer.remote) && Boolean(cuota && cuota.index < cuota.count);
  const inDeposit = bought?.kind === "expense" && quotaInDepositOn(bought, "9999-12");
  const depositFrom = inDeposit ? bought.quotaInDeposit!.at(-1)!.from : nextCycle;
  const status = partida.kind === "bolsa" || partida.kind === "cuota" ? null
    : partida.paid ? `Pagado${partida.paidOn ? ` el ${dayMonthLabel(partida.paidOn)}` : ""}`
    : dueIn == null ? "Sin fecha" : dueIn < 0 ? `Venció hace ${-dueIn} ${dueIn === -1 ? "día" : "días"}` : dueIn === 0 ? "Vence hoy" : `Vence en ${dueIn} ${dueIn === 1 ? "día" : "días"}`;
  const mark = partida.paidOn ?? partida.dueOn;
  const line = partidaTimelineLayout({ start: view.range.startDate, end: view.range.endDate, today: view.today, mark });
  const payers = partida.payers.map((id) => memberOf(members, id)).filter((member): member is HouseMember => Boolean(member));
  return (
    <section className="house-detail partida-detail" style={color ? ({ "--partida": color } as CSSProperties) : undefined}>
      <header className="partida-detail-head">
        <span className="house-glyph" aria-hidden="true"><Glifo emoji={partida.glyph} fallback={<KindIcon kind={partida.kind} />} /></span>
        <span className="house-chip"><KindIcon kind={partida.kind} />{cuota ? `Cuota ${cuota.index} de ${cuota.count}` : KIND_LABEL[partida.kind]}{partida.estimated ? ", estimado" : ""}</span>
        {status && <span className={`house-chip ${partida.paid ? "is-done" : dueIn != null && dueIn <= 3 ? "is-soon" : ""}`.trim()}>{status}</span>}
      </header>
      {partida.kind === "bolsa" ? (
        <>
          <div className="partida-detail-figure">
            <strong className={partida.remainingMinor < 0 ? "is-over" : undefined}><Cifra texto={m(Math.abs(partida.remainingMinor))} /></strong>
            <small>{partida.remainingMinor < 0 ? "sobre el presupuesto de" : "disponible de"} {m(partida.plannedMinor)}</small>
          </div>
          <Bar thick label={`${partida.label}: ${m(partida.spentMinor)} gastados de ${m(partida.plannedMinor)}`}
            segments={[{ value: pct(Math.max(0, partida.remainingMinor), partida.plannedMinor), className: "is-left" }]} />
          <dl className="house-trio">
            <div><dt>Gastado</dt><dd>{m(partida.spentMinor)}</dd></div>
            {/* Una bolsa que baja con cada compra, sin monto por día (Gonzalo, 2026-12-22). */}
            <div><dt>Compras</dt><dd>{partida.movementIds.length}</dd></div>
            <div><dt>Días restantes</dt><dd>{daysLeft}</dd></div>
          </dl>
        </>
      ) : cuota ? (
        <>
          <div className="partida-detail-figure">
            <strong><Cifra texto={m(partida.spentMinor)} /></strong>
            <small>cuota del ciclo</small>
          </div>
          {/* Cuántas van: lleno lo ya cobrado, la de este ciclo marcada. */}
          <div className="partida-cuotas">
            <span className="partida-cuotas-steps" role="img" aria-label={`Cuota ${cuota.index} de ${cuota.count}`}>
              {Array.from({ length: cuota.count }, (_, k) => (
                <i key={k} className={k + 1 < cuota.index ? "is-past" : k + 1 === cuota.index ? "is-now" : undefined} />
              ))}
            </span>
          </div>
          {partida.purchase && (
            <dl className="house-trio">
              <div><dt>Compra</dt><dd>{m(partida.purchase.amountMinor)}</dd></div>
              <div><dt>Fecha</dt><dd>{dayMonthLabel(partida.purchase.date)}</dd></div>
              <div><dt>Saldo</dt><dd>{m(cuotaBalance(partida))}</dd></div>
            </dl>
          )}
          {parts.length > 0 && (
            <dl className="house-datos">
              {parts.map(({ member, part }) => (
                <div key={part.key + member.id}><dt>{member.name}<small>{part.via === "directo" ? "Pago directo" : "En el depósito"}</small></dt><dd>{m(part.amountMinor)}</dd></div>
              ))}
            </dl>
          )}
          {canDeposit && (
            <SwitchRow checked={inDeposit} onChange={(on) => store.setQuotaInDeposit(partida.line.movementId!, nextCycle, on)}
              label="Incluir mi parte en el depósito"
              detail={`Desde ${monthLabelLong(depositFrom).split(" ")[0]}. Devolución de la casa: la cuota entera`} />
          )}
        </>
      ) : (
        <>
          <div className="partida-detail-figure">
            <strong>{partida.estimated && !partida.paid ? "~" : ""}<Cifra texto={m(partida.paid ? partida.spentMinor : partida.plannedMinor)} /></strong>
            <small>{partida.paid ? "pagado" : partida.estimated ? "estimado" : "a pagar"}</small>
          </div>
          {/* Dónde cae la fecha en el ciclo, y dónde está hoy. */}
          <div className="partida-timeline" aria-hidden="true">
            <span className="partida-timeline-track" />
            <span className="partida-timeline-past" style={{ width: `${line.todayPct}%` }} />
            <span className="partida-timeline-today" style={{ left: `${line.todayPct}%` }}><b>Hoy</b></span>
            {mark && line.markPct != null && (
              <span className={`partida-timeline-due ${partida.paid ? "is-done" : ""}`.trim()} style={{ left: `${line.markPct}%` }}>
                <i><Glifo emoji={partida.glyph} fallback="•" /></i><b>{dayMonthLabel(mark)}</b>
              </span>
            )}
            {line.showStart && <span className="partida-timeline-edge is-start">{dayMonthLabel(view.range.startDate)}</span>}
            {line.showEnd && <span className="partida-timeline-edge is-end">{dayMonthLabel(view.range.endDate)}</span>}
          </div>
        </>
      )}
      {/* Una sola categoría ya la dice el dibujo de la cabecera. */}
      {covered.length > 1 && (
        <ul className="house-chips" aria-label="Subcategorías incluidas">
          {covered.map((c) => <li key={c.id} className="house-chip"><Glifo emoji={c.emoji} antes />{c.name}</li>)}
        </ul>
      )}
      {transactions.length > 0
        ? <TransactionList transactions={transactions} people={peopleOf(members)} categories={categories} showDate={partida.kind === "bolsa" || transactions.length > 1} onEdit={onEdit} />
        : <p className="house-quiet partida-detail-empty">Sin gastos en el ciclo</p>}
      {/* Quién pagó, dicho con palabras: la cara sola, suelta bajo la lista,
          no se entendía (Gonzalo, 2026-12-12). */}
      {/* En una bolsa cada compra ya dice quién la pagó: resumirlo atribuía a una
          persona también lo que salió de la cuenta común. */}
      {partida.kind !== "bolsa" && payers.length > 0 && (
        <p className="house-payers">
          {payers.map((member) => <PersonDot key={member.id} member={member} small />)}
          <span>{`Pagado por ${payers.map((member) => (member.you ? "ti" : member.name)).join(" y ")}`}</span>
        </p>
      )}
      {/* Lo pagado y las cuotas ya están registrados: ofrecerlo invitaba a anotarlo dos veces. */}
      {!partida.paid && !cuota && (
        <div className="house-actions">
          <button type="button" className="button-primary" onClick={onAdd}>{partida.kind === "bolsa" ? "Registrar gasto" : "Registrar pago"}</button>
        </div>
      )}
    </section>
  );
}

/** Dónde va cada cosa en la línea del ciclo de una partida, en porcentaje.
 *  La fecha marcada sólo se dibuja si cae DENTRO del ciclo: una fuera de él
 *  se pegaba al borde y tapaba la fecha de inicio («17 oct.» sobre «25 nov.»).
 *  Y un extremo calla cuando «Hoy» o la fecha marcada le caen encima. */
export function partidaTimelineLayout({ start, end, today, mark }: { start: string; end: string; today: string; mark?: string }) {
  const day = (date: string) => Math.round(Date.parse(`${date}T12:00:00Z`) / 86_400_000);
  const span = Math.max(1, day(end) - day(start));
  const at = (date: string) => pct(day(date) - day(start), span);
  const todayPct = at(today);
  const markPct = mark && mark >= start && mark <= end ? at(mark) : undefined;
  /* «Hoy» va arriba de la línea y sólo choca si está casi en el borde; la
     fecha marcada va abajo, en la misma fila que los extremos, y su rótulo
     («17 oct.») necesita más aire. */
  const near = (value: number | undefined, edge: number, room: number) => value != null && Math.abs(value - edge) < room;
  return {
    todayPct,
    markPct,
    showStart: !near(todayPct, 0, 16) && !near(markPct, 0, 24),
    showEnd: !near(todayPct, 100, 16) && !near(markPct, 100, 24)
  };
}

/* ─────────────────────────────── 3 · Presupuesto ─────────────────────────────── */

export function HouseBudget({ doc, view, cuotas, members, onOpenCategories }: {
  doc: ProfileDocument; view: HouseCycle; cuotas: CuotaCycle[]; members: HouseMember[]; onOpenCategories: () => void;
}) {
  const [tab, setTab] = useState<"partidas" | "cuotas">("partidas");
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState<Partida["kind"] | "nueva" | null>(null);
  const [split, setSplit] = useState(false);
  const m = (minor: number) => money(minor, view.currency);
  const groups: Partida["kind"][] = ["bolsa", "fecha", "cuota"];
  const selected = view.partidas.find((partida) => partida.key === editing);
  // El acuerdo vigente, venga del arreglo nuevo o del campo viejo de preferencias.
  const capped = householdAgreementsOf(doc, view.cycle).some((entry) => entry.capMinor != null && members.some((member) => member.id === entry.profileId));
  /* Cómo se reparte, en una ficha: «50 · 50 %» parejo, o los porcentajes del
     ciclo («60 · 40 %») cuando alguien declaró el suyo. */
  const declaredPct = householdAgreementsOf(doc, view.cycle).some((entry) => entry.sharePercent != null && members.some((member) => member.id === entry.profileId));
  const joining = [...houseJoinsOf(doc, members.map((member) => member.id)).values()].some((join) => join.on >= view.range.startDate);
  const splitChip = (declaredPct || joining) && view.targetMinor > 0
    ? `${view.members.map((row) => Math.round((row.shareMinor / view.targetMinor) * 100)).join("% y ")}%`
    : "50% y 50%";

  const categoryOf = new Map(doc.categories.map((category) => [category.id, category]));
  const colorOf = (partida: Partida) => {
    const category = partida.categoryId ? categoryOf.get(partida.categoryId) : undefined;
    return category ? ({ "--partida": subcategoryColor(category, doc.categoryGroups) } as CSSProperties) : undefined;
  };
  const filasDe = (kind: Partida["kind"]) => view.partidas.filter((partida) => partida.kind === kind).length;
  const larga = filasDe("cuota") > 0 ? [...groups].sort((a, b) => filasDe(b) - filasDe(a))[0] : undefined;

  return (
    <div className="domain-view house-budget" id="household-panel" role="tabpanel" aria-label="Presupuesto de la casa">
      <div className="house-seg" role="tablist" aria-label="Presupuesto">
        <button type="button" role="tab" aria-selected={tab === "partidas"} onClick={() => setTab("partidas")}>Partidas</button>
        <button type="button" role="tab" aria-selected={tab === "cuotas"} onClick={() => setTab("cuotas")}>Cuotas</button>
      </div>

      {tab === "partidas" ? (
        <>
          <button type="button" className="house-card house-total" onClick={() => setSplit(true)} aria-haspopup="dialog">
            {/* Sin presupuesto se reparte lo gastado: la cifra dice cuál de las dos es. */}
            <span className="house-total-head"><span className="house-eyebrow">{view.plannedMinor > 0 ? "Total del ciclo" : "Gastado en el ciclo"}</span><strong><Cifra texto={m(view.targetMinor)} /></strong><IconOpen className="house-go" aria-hidden="true" /></span>
            <Bar thick label={view.members.map((row) => `${memberOf(members, row.profileId)?.name ?? "Integrante"}: ${m(row.shareMinor)}`).join(", ")}
              segments={view.members.map((row) => ({ value: pct(row.shareMinor, view.targetMinor), className: "is-person", style: personStyle(memberOf(members, row.profileId)?.tone) }))} />
            <span className="house-total-split">
              {view.members.map((row) => (
                <span key={row.profileId} style={personStyle(memberOf(members, row.profileId)?.tone)}><PersonDot member={memberOf(members, row.profileId)} small /><span className="house-total-who">{memberOf(members, row.profileId)?.name ?? "Integrante"}</span><b>{m(row.shareMinor)}</b></span>
              ))}
              <span className="house-chip">{capped ? "Con tope" : splitChip}</span>
            </span>
          </button>
          {groups.map((kind) => {
            const rows = view.partidas.filter((partida) => partida.kind === kind);
            if (kind === "cuota" && rows.length === 0) return null;
            const total = rows.filter((partida) => partida.included).reduce((sum, partida) => sum + partida.plannedMinor, 0);
            return (
              <section key={kind} className="house-card house-section" data-larga={larga === kind || undefined} aria-label={KIND_LABEL[kind]}>
                <header className="house-section-head">
                  <h2><KindIcon kind={kind} />{KIND_LABEL[kind]}</h2>
                  <span className="house-figure">{m(total)}</span>
                </header>
                {rows.length === 0 ? (
                  <button type="button" className="button-secondary house-add" onClick={() => setAdding(kind)} aria-haspopup="dialog">
                    {kind === "bolsa" ? "Añadir partida" : "Añadir gasto fijo"}
                  </button>
                ) : (
                  <ul className="house-list">
                    {rows.map((partida) => (
                      <li key={partida.key} className="house-budget-row" data-included={partida.included}>
                        <button type="button" className="house-row" onClick={() => setEditing(partida.key)} aria-haspopup="dialog" data-kind={partida.kind} style={colorOf(partida)}>
                          <span className="house-glyph" aria-hidden="true"><Glifo emoji={partida.glyph} fallback={<KindIcon kind={partida.kind} />} /></span>
                          <span className="house-row-name">{partida.label}
                            <small>{[partida.kind === "fecha" ? (partida.dueOn ? `Día ${Number(partida.dueOn.slice(8, 10))}` : "Sin día") : partida.kind === "cuota" && partida.spread ? `${partida.spread.index} de ${partida.spread.count}` : null, splitLabel(partida.line.split, members)].filter(Boolean).join(" · ") || null}</small>
                          </span>
                          <span className="house-row-figure"><strong className={partida.estimated ? "is-estimate" : undefined}>{partida.estimated ? "~" : ""}{m(partida.plannedMinor)}</strong></span>
                        </button>
                        {partida.kind !== "cuota" && (
                          <Toggle checked={partida.included} label={`${partida.label}: ${partida.included ? "entra este ciclo" : "no entra este ciclo"}`}
                            onChange={(value) => store.setPlanLine({ id: partida.line.lineId, cycle: view.cycle, ruleId: partida.line.ruleId, label: partida.label, categoryId: partida.categoryId, plannedMinor: partida.plannedMinor, included: value })} />
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
          <div className="house-budget-tools">
            <button type="button" className="pill-button primary" onClick={() => setAdding("nueva")} aria-haspopup="dialog">Nueva partida</button>
            <button type="button" className="pill-button" onClick={onOpenCategories}>Categorías</button>
          </div>

        </>
      ) : (
        <HouseCuotas doc={doc} cuotas={cuotas} members={members} currency={view.currency}
          openable={(movementId) => view.partidas.find((partida) => partida.kind === "cuota" && partida.line.movementId === movementId)?.key}
          onOpen={setEditing} />
      )}

      <DetailSheet open={Boolean(selected)} title={selected?.label ?? ""} onClose={() => setEditing(null)}>
        {selected && <PartidaEditor doc={doc} partida={selected} cycle={view.cycle} currency={view.currency} members={members} onDone={() => setEditing(null)} />}
      </DetailSheet>
      <DetailSheet open={adding != null} title={adding === "fecha" ? "Nuevo gasto fijo" : "Nueva partida"} onClose={() => setAdding(null)}>
        {adding && <RuleForm key={adding} doc={doc} type="expense" onDone={() => setAdding(null)}
          house={{ kind: adding === "bolsa" || adding === "fecha" ? adding : undefined, taken: new Map(view.partidas.filter((partida) => partida.kind === "bolsa" && partida.categoryId).map((partida) => [partida.categoryId!, m(partida.plannedMinor)])) }} />}
      </DetailSheet>
      <DetailSheet open={split} title="Reparto" onClose={() => setSplit(false)}>
        <HouseSplit doc={doc} members={members} currency={view.currency} cycle={view.cycle} />
      </DetailSheet>
    </div>
  );
}

/** El reparto propio de una partida, dicho corto: «50 · 50 %» o «70 · 30 %». */
const splitLabel = (split: Split | undefined, members: HouseMember[]): string | null => {
  if (!split) return null;
  if (split.mode !== "custom" || !split.shares) return "50% y 50%";
  const weights = members.map((member) => Math.max(0, split.shares?.[member.id] ?? 0));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return total > 0 ? `${weights.map((weight) => Math.round((weight / total) * 100)).join("% y ")}%` : "50% y 50%";
};

function PartidaEditor({ doc, partida, cycle, currency, members, onDone }: { doc: ProfileDocument; partida: Partida; cycle: string; currency: string; members: HouseMember[]; onDone: () => void }) {
  const [amount, setAmount] = useState((partida.plannedMinor / 100).toFixed(2));
  const [error, setError] = useState<string>();
  const [full, setFull] = useState(false);
  const current = partida.line.split;
  /* Cómo se reparte ESTA partida (Gonzalo, 2026-12-12: «una cuota puede ser
     50-50 aunque el aporte sea 60-40»). */
  const [mode, setMode] = useState<"acuerdo" | "mitad" | "otro">(!current ? "acuerdo" : current.mode === "custom" ? "otro" : "mitad");
  const first = members[0];
  const [firstPct, setFirstPct] = useState(() => {
    if (current?.mode !== "custom" || !current.shares || !first) return "";
    const total = Object.values(current.shares).reduce((sum, value) => sum + value, 0);
    return total > 0 ? String(Math.round(((current.shares[first.id] ?? 0) / total) * 1000) / 10) : "";
  });
  const formId = useId();
  const rule = partida.line.ruleId ? doc.recurringRules.find((r) => r.id === partida.line.ruleId) : undefined;
  const isCuota = partida.kind === "cuota";
  /* Desde qué ciclo vale el monto. Uno cerrado sólo se corrige a sí mismo. */
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const open = cycle >= financialMonthKeyOf(todayISO(), startDay);
  const mes = monthName(cycle);
  const saved = doc.householdPlan?.find((line) => line.id === partida.line.lineId);
  const savedScope = !open || (rule && saved?.onlyThisCycle && saved.plannedMinor !== inheritedPlanAmount(doc, rule, cycle)) ? "solo" : "desde";
  const [scope, setScope] = useState<"desde" | "solo">(savedScope);
  const [retiring, setRetiring] = useState(false);
  /* Lo ya gastado en el ciclo se queda en su partida: se retira desde el siguiente. */
  const nextCycle = financialMonthKeyOf(addDays(financialMonthRange(cycle, startDay).endDate, 1), startDay);
  const retireFrom = rule && partida.spentMinor > 0 ? nextCycle : cycle;
  const target = { ruleId: partida.line.ruleId, movementId: isCuota ? partida.line.movementId : undefined, lineId: partida.line.ruleId ? undefined : partida.line.lineId };
  const canSplit = members.length === 2 && Boolean(target.ruleId || target.movementId || target.lineId);

  const nextSplit = (): Split | undefined | null => {
    if (mode === "acuerdo") return undefined;
    if (mode === "mitad") return { mode: "even" };
    const value = parsePercent(firstPct);
    if (value == null) return null;
    return { mode: "custom", shares: { [members[0].id]: value, [members[1].id]: Math.round((100 - value) * 10) / 10 } };
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const split = canSplit ? nextSplit() : undefined;
    if (split === null) { setError(`Escribe el % de ${first?.name ?? "la primera persona"}, del 0 al 100.`); focusFirstInvalid(event.currentTarget); return; }
    if (!isCuota) {
      const minor = parseMoneyToMinor(amount, currency);
      if (minor == null || minor < 0) { setError("Escribe un monto válido."); focusFirstInvalid(event.currentTarget); return; }
      const edited = minor !== partida.plannedMinor || scope !== savedScope;
      if (edited && !store.setPlanLine({ id: partida.line.lineId, cycle, ruleId: partida.line.ruleId, label: partida.label, categoryId: partida.categoryId, plannedMinor: minor, included: partida.included }, scope)) {
        setError(store.getSnapshot().notice?.message ?? "No se guardó el cambio. Inténtalo otra vez."); return;
      }
    }
    const changed = JSON.stringify(split ?? null) !== JSON.stringify(current ?? null);
    if (canSplit && changed) {
      /* Una línea suelta recién guardada no tenía id: se busca la que acaba de crearse. */
      const lineId = target.lineId ?? (!target.ruleId && !target.movementId
        ? store.getSnapshot().document.householdPlan?.find((line) => line.cycle === cycle && line.label === partida.label && line.deletedAt == null)?.id
        : undefined);
      if (!store.setPartidaSplit({ ...target, lineId }, split ?? undefined)) { setError(store.getSnapshot().notice?.message ?? "No se guardó el cambio. Inténtalo otra vez."); return; }
    }
    onDone();
  };
  if (full && rule) return <RuleForm doc={doc} type="expense" rule={rule} onDone={onDone} withoutAmount />;
  return (
    <section className="house-detail">
      <form className="panel-form" onSubmit={submit}>
        {!isCuota && (
          <label className={`field ${error && mode !== "otro" ? "is-error" : ""}`}>
            <span>Monto del ciclo</span>
            <span className="input-affix"><b>{simboloDeMoneda(currency)}</b><input autoFocus inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); setError(undefined); }} aria-invalid={Boolean(error)} aria-describedby={error ? `${formId}-error` : undefined} /></span>
          </label>
        )}
        {rule && !isCuota && open && (
          <div className="field">
            <span id={`${formId}-scope`}>Vigencia</span>
            <span className="house-seg household-part-mode" role="group" aria-labelledby={`${formId}-scope`}>
              <button type="button" aria-pressed={scope === "desde"} onClick={() => setScope("desde")}>Desde {mes}</button>
              <button type="button" aria-pressed={scope === "solo"} onClick={() => setScope("solo")}>Solo {mes}</button>
            </span>
          </div>
        )}
        {canSplit && (
          <div className="field">
            <span>Reparto</span>
            <span className="house-seg household-part-mode" role="group" aria-label="Reparto de la partida">
              <button type="button" aria-pressed={mode === "acuerdo"} onClick={() => { setMode("acuerdo"); setError(undefined); }}>General</button>
              <button type="button" aria-pressed={mode === "mitad"} onClick={() => { setMode("mitad"); setError(undefined); }}>50% y 50%</button>
              <button type="button" aria-pressed={mode === "otro"} onClick={() => { setMode("otro"); setError(undefined); }}>Otro %</button>
            </span>
            {mode === "otro" && first && (
              <label className={`field ${error ? "is-error" : ""}`}>
                <span>{first.name}</span>
                <span className="input-affix"><b>%</b><input inputMode="decimal" value={firstPct} placeholder="50" onChange={(event) => { setFirstPct(event.target.value); setError(undefined); }} aria-invalid={Boolean(error)} /></span>
                <small className="field-hint">{(() => { const v = parsePercent(firstPct); return v != null ? `${members[1].name}: ${Math.round((100 - v) * 10) / 10}%` : `${members[1].name}: el resto`; })()}</small>
              </label>
            )}
            {mode !== "acuerdo" && (rule || isCuota) && <small className="field-hint">{rule ? "Se aplica a todos los ciclos" : "Se aplica a todas las cuotas"}</small>}
          </div>
        )}
        <FieldError id={`${formId}-error`}>{error}</FieldError>
        <HojaPie><button className="button-primary" type="submit">Guardar</button></HojaPie>
      </form>
      {isCuota && partida.line.movementId && (
        <div className="house-cuota-finish">
          <button type="button" className="button-secondary" onClick={() => { if (store.finishHouseCuotas(partida.line.movementId!, cycle)) { onDone(); publishAviso({ message: `${partida.label}: marcada como pagada.`, undo: true }); } }}>Marcar como pagada</button>
          <small className="field-hint">Deja de contar en el presupuesto y los aportes desde este ciclo</small>
        </div>
      )}
      {rule && (
        <button type="button" className="house-row is-link" onClick={() => setFull(true)}>
          <span className="house-glyph" aria-hidden="true"><KindIcon kind={partida.kind} /></span>
          <span className="house-row-name">Tipo, día y subcategoría<small>{KIND_LABEL[partida.kind]}{partida.estimated ? ", estimado" : ""}</small></span>
          <span className="house-row-figure" aria-hidden="true"><IconOpen size={14} /></span>
        </button>
      )}
      {!isCuota && open && (target.ruleId || target.lineId) && (retiring ? (
        <InlineDeleteConfirmation ariaLabel={`Confirmar retiro de ${partida.label}`} title="¿Retirar esta partida?"
          detail={rule ? `Sale del presupuesto desde ${monthName(retireFrom)}. Los ciclos anteriores no cambian.` : `Sale del presupuesto de ${mes}.`}
          confirmLabel="Retirar" onCancel={() => setRetiring(false)}
          onConfirm={() => {
            if (!store.retirePartida(target, retireFrom)) { setError(store.getSnapshot().notice?.message ?? "No se pudo retirar."); setRetiring(false); return; }
            publishAviso({ message: `${partida.label}: ${rule ? `retirada desde ${monthName(retireFrom)}` : "retirada"}.`, undo: true });
            onDone();
          }} />
      ) : (
        <div className="house-actions"><button type="button" className="button-danger" onClick={() => setRetiring(true)}>Retirar partida</button></div>
      ))}
    </section>
  );
}

function HouseSplit({ doc, members, currency, cycle }: { doc: ProfileDocument; members: HouseMember[]; currency: string; cycle?: string }) {
  return (
    <section className="house-detail">
      <HouseCycleStart doc={doc} members={members} currency={currency} />
      <ul className="task-row-list house-split-list">
        {members.map((member) => <MemberAgreement key={`${member.id}:${cycle}`} doc={doc} member={member} memberIds={members.map((entry) => entry.id)} others={members} currency={currency} cycle={cycle} />)}
      </ul>
    </section>
  );
}

/* ──────────────────────────────────── cuotas ──────────────────────────────────── */

/* «No me deja cliquearlo» (Gonzalo, 2026-12-12): la lista de cuotas era de
   sólo lectura y el reparto de la cama (mitad y mitad) se elegía en Partidas.
   Ahora cada compra abre la misma hoja, si tiene cuota en el ciclo que se ve. */
function HouseCuotas({ doc, cuotas, members, currency, openable, onOpen }: { doc: ProfileDocument; cuotas: CuotaCycle[]; members: HouseMember[]; currency: string; openable?: (movementId: string) => string | undefined; onOpen?: (key: string) => void }) {
  const [capOpen, setCapOpen] = useState(false);
  const m = (minor: number) => money(minor, currency);
  const cap = doc.preferences.householdCuotaCapMinor;
  const top = Math.max(1, cap ?? 0, ...cuotas.map((c) => c.totalMinor)) * 1.15;
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const items = new Map<string, CuotaCycle["items"][number] & { cycles: string[] }>();
  for (const c of cuotas) for (const item of c.items) {
    const seen = items.get(item.movementId);
    if (seen) seen.cycles.push(c.cycle); else items.set(item.movementId, { ...item, cycles: [c.cycle] });
  }
  const monthShort = (cycle: string) => monthLabelShort(financialMonthRange(cycle, startDay).endDate.slice(0, 7));
  const over = cuotas.filter((c) => cap != null && c.totalMinor > cap).length;
  const any = cuotas.some((c) => c.totalMinor > 0);
  const categoriaDe = (movementId: string) => {
    const compra = doc.movements.find((movement) => movement.id === movementId);
    return compra?.kind === "expense" ? doc.categories.find((category) => category.id === compra.categoryId) : undefined;
  };
  const colorDe = (movementId: string) => {
    const category = categoriaDe(movementId);
    return category ? ({ "--partida": subcategoryColor(category, doc.categoryGroups) } as CSSProperties) : undefined;
  };
  return (
    <>
      {any && <section className="house-card house-cuotas-chart">
        <header className="house-section-head">
          <h2>Cuotas por ciclo</h2>
          {cap != null && over > 0 && <span className="house-chip is-over">{over === 1 ? "1 ciclo con el tope superado" : `${over} ciclos con el tope superado`}</span>}
          <button type="button" className="button-secondary house-cap" onClick={() => setCapOpen(true)} aria-haspopup="dialog" aria-label={`Tope de cuotas: ${cap != null ? m(cap) : "sin tope"}`}>{cap != null ? `Tope ${m(cap)}` : "Añadir tope"}</button>
        </header>
        <div className="house-chart" role="img" aria-label={cuotas.map((c) => `${monthShort(c.cycle)}: ${m(c.totalMinor)}`).join(", ")}>
          {cap != null && <span className="house-chart-cap" style={{ bottom: `${pct(cap, top)}%` }}><b>Tope {m(cap)}</b></span>}
          {cuotas.map((c) => (
            <span key={c.cycle} className="house-chart-col">
              <small>{c.totalMinor > 0 ? m(Math.round(c.totalMinor / 100) * 100).replace(/\.00$/, "") : "0"}</small>
              <i className={cap != null && c.totalMinor > cap ? "is-over" : c.totalMinor === 0 ? "is-zero" : undefined} style={{ height: `${pct(c.totalMinor, top)}%` }} />
              <em>{monthShort(c.cycle)}</em>
            </span>
          ))}
        </div>
      </section>}

      {items.size > 0 ? (
        <section className="house-card house-section" aria-label="Compras en cuotas">
        <header className="house-section-head"><h2><KindIcon kind="cuota" />Compras en cuotas</h2><span className="house-figure"><small>Restante</small> {m([...items.values()].reduce((sum, item) => sum + item.amountMinor * Math.max(0, item.count - item.index), 0))}</span></header>
        <ul className="house-list">
          {[...items.values()].map((item) => (
            <li key={item.movementId} style={colorDe(item.movementId)}>
              {(() => {
                const key = openable?.(item.movementId);
                const body = (
                  <>
                    <HouseGlyph groups={doc.categoryGroups} category={categoriaDe(item.movementId)} member={memberOf(members, item.payerProfileId)} fallback={<KindIcon kind="cuota" />} dice={pagadoPor(memberOf(members, item.payerProfileId))} />
                    <span className="house-row-name">{item.label}<small>{[`${item.count} ${item.count === 1 ? "cuota" : "cuotas"}`, splitLabel(doc.movements.find((mv) => mv.id === item.movementId && mv.kind === "expense")?.split, members)].filter(Boolean).join(" · ")}</small></span>
                    <span className="house-row-figure"><strong>{m(item.amountMinor)}</strong><small>× {item.count}</small></span>
                    <span className="house-row-meta house-cuota-steps" aria-hidden="true">
                      {Array.from({ length: item.count }, (_, index) => <i key={index} className={index < item.index - 1 ? "is-done" : index === item.index - 1 ? "is-now" : undefined} />)}
                    </span>
                  </>
                );
                return key && onOpen
                  ? <button type="button" className="house-row" onClick={() => onOpen(key)} aria-haspopup="dialog">{body}</button>
                  : <div className="house-row is-static">{body}</div>;
              })()}
            </li>
          ))}
        </ul>
        </section>
      ) : (
        <section className="house-card house-section" aria-label="Cuotas por ciclo"><header className="house-section-head"><h2>Cuotas por ciclo</h2><button type="button" className="button-secondary house-cap" onClick={() => setCapOpen(true)} aria-haspopup="dialog">{cap != null ? `Tope ${m(cap)}` : "Añadir tope"}</button></header><p className="house-quiet">Sin cuotas en los próximos {cuotas.length} ciclos</p></section>
      )}

      <DetailSheet open={capOpen} title="Tope de cuotas" onClose={() => setCapOpen(false)}>
        <CapForm cap={cap} currency={currency} onDone={() => setCapOpen(false)} />
      </DetailSheet>
    </>
  );
}

function CapForm({ cap, currency, onDone }: { cap?: number; currency: string; onDone: () => void }) {
  const [value, setValue] = useState(cap != null ? (cap / 100).toFixed(2) : "");
  const [error, setError] = useState<string>();
  const formId = useId();
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minor = value.trim() ? parseMoneyToMinor(value, currency) : undefined;
    if (value.trim() && (minor == null || minor < 0)) { setError("Escribe un monto válido. Vacío equivale a sin tope."); focusFirstInvalid(event.currentTarget); return; }
    store.setPreference("householdCuotaCapMinor", minor ?? undefined);
    onDone();
  };
  return (
    <form className="panel-form house-detail" onSubmit={submit}>
      <label className={`field ${error ? "is-error" : ""}`}>
        <span>Máximo en cuotas por ciclo</span>
        <span className="input-affix"><b>{simboloDeMoneda(currency)}</b><input autoFocus inputMode="decimal" value={value} placeholder="sin tope" onChange={(event) => { setValue(event.target.value); setError(undefined); }} aria-invalid={Boolean(error)} aria-describedby={error ? `${formId}-error` : undefined} /></span>
        <FieldError id={`${formId}-error`}>{error}</FieldError>
      </label>
      <HojaPie><button className="button-primary" type="submit">Guardar</button></HojaPie>
    </form>
  );
}

/* ──────────────────────────────────── 4 · Aportes ──────────────────────────────────── */

export function HouseAportes({ doc, view, members, contributions, unassigned, onRegister, onNotify }: {
  doc: ProfileDocument; view: HouseCycle; members: HouseMember[];
  contributions: Array<{ movementId: string; profileId: string; date: string; amountMinor: number; early?: boolean }>;
  unassigned: Array<{ id: string; amountMinor: number; date: string }>;
  /** Con el monto acordado, si todavía no depositaste en el ciclo. */
  onRegister: (amountMinor?: number, date?: string) => void; onNotify?: (message: string) => void;
}) {
  const [declaring, setDeclaring] = useState<string | null>(null);
  const [editingAporte, setEditingAporte] = useState<string | null>(null);
  const m = (minor: number) => money(minor, view.currency);
  const item = unassigned.find((entry) => entry.id === declaring);
  /* Tus abonos se abren y se corrigen: monto, fecha, nota y de cuál de TUS
     cuentas salió. Los que quedaron sólo en la casa dicen que les falta la
     cuenta. Los de la otra persona no se tocan: su perfil está en su teléfono. */
  const you = members.find((member) => member.you && !member.remote);
  const withoutOrigin = you ? store.contributionsWithoutOrigin(you.id) : new Set<string>();
  const aporte = contributions.find((entry) => entry.movementId === editingAporte);
  const due = view.members.map((row) => row.dueOn).filter(Boolean).sort()[0];
  const share = view.members[0]?.shareMinor ?? 0;
  const even = view.members.every((row) => row.shareMinor === share);
  const [person, setPerson] = useState<string | null>(null);
  const [returning, setReturning] = useState<number | "excedente" | null>(null);
  const mine = you ? view.members.find((row) => row.profileId === you.id) : undefined;
  const register = () => onRegister(mine && mine.depositedMinor === 0 && mine.toDepositMinor > 0 ? mine.toDepositMinor : undefined);
  // La devolución entra a una de TUS cuentas: sin tu libro aquí no hay a cuál.
  /* Fuera de la casa su libro es solo de lectura: sin registrar ni devolver. */
  const closed = store.getSnapshot().registry.profiles.find((profile) => profile.id === doc.profileId)?.detachedAt != null;
  const canReturn = Boolean(!closed && you && store.documentOf(you.id));
  const opened = view.members.find((row) => row.profileId === person);
  const deposits = depositsOf(doc, view);
  const fundMinor = houseFund(doc, members.map((member) => member.id), view.today, view.currency);
  const listas = [
    view.members.some((row) => row.owedBackMinor > 0 || row.owedBackPendingMinor > 0),
    unassigned.length > 0,
    contributions.length > 0
  ].filter(Boolean).length;
  return (
    <div className="domain-view house-aportes" data-listas={listas} id="household-panel" role="tabpanel" aria-label="Aportes de la casa">
      <div className="house-tiles">
        <div className="house-card house-tile">
          <span className="house-eyebrow">Cuenta común</span>
          <strong><Cifra texto={m(view.commonBalanceMinor)} /></strong>
        </div>
        <div className="house-card house-tile">
          <span className="house-eyebrow">Saldo de ciclos anteriores</span>
          <strong><Cifra texto={m(fundMinor)} /></strong>
        </div>
      {!closed && <div className="house-actions is-split house-aportes-actions">
        <button type="button" className="button-primary" onClick={register}>Registrar aporte</button>
        {canReturn && !mine?.owedBackPendingMinor && <button type="button" className="button-secondary" onClick={() => setReturning(0)} aria-haspopup="dialog">Registrar devolución</button>}
      </div>}
      </div>

      <section className="house-card house-aporte">
        <header className="house-section-head">
          <h2>Aportes por persona</h2>
          <span className="house-figure"><small>{[due && deposits.length === 0 ? `Depósito: ${dayMonthLabel(due)}` : null, even && members.length > 1 && share > 0 ? `${m(share)} cada uno` : null].filter(Boolean).join(" · ")}</small></span>
        </header>
        {view.members.map((row) => {
          const member = memberOf(members, row.profileId);
          return (
            <button type="button" key={row.profileId} className="house-aporte-row" style={personStyle(member?.tone)} onClick={() => setPerson(row.profileId)} aria-haspopup="dialog">
              <span className="house-aporte-who"><PersonDot member={member} /><strong>{member?.name ?? "Integrante"}</strong><b>{m(putOf(row))}</b><IconOpen className="house-go" aria-hidden="true" /></span>
              <AporteBar row={row} name={member?.name} currency={view.currency} />
              <AporteDesglose row={row} next={deposits.find((entry) => entry.row.profileId === row.profileId)} currency={view.currency} />
            </button>
          );
        })}
        <DepositoSinRegistrar doc={doc} view={view} you={you} onRegister={onRegister} onNotify={onNotify} />
      </section>

      {deposits.length > 0 && <ProximoDeposito doc={doc} deposits={deposits} members={members} currency={view.currency} />}

      {/* B, Gonzalo 2026-12-12: la parte de Rocco de la cuota de la cama la
          pone Rocco en la cuenta común y la casa se la devuelve a quien pagó
          con su tarjeta. No baja su abono: se saca de la cuenta. */}
      {view.members.some((row) => row.owedBackMinor > 0 || row.owedBackPendingMinor > 0) && (
        <section className="house-card house-section" aria-label="Por devolver">
          <header className="house-section-head"><h2>Por devolver</h2></header>
          <ul className="house-list">
            {view.members.filter((row) => row.owedBackMinor > 0 || row.owedBackPendingMinor > 0).map((row) => {
              const member = memberOf(members, row.profileId);
              const pending = row.owedBackPendingMinor;
              return (
                <li key={row.profileId} className="house-row is-static has-action" style={personStyle(member?.tone)}>
                  <PersonDot member={member} />
                  <span className="house-row-name">{member?.name ?? "Integrante"}<small>{row.owedBackItems.map((item) => `Cuota de ${item.label}${row.owedBackItems.length > 1 ? ` ${m(item.amountMinor)}` : ""}`).join(" · ")}</small></span>
                  <span className="house-row-figure"><strong className={pending === 0 ? "is-done" : undefined}>{pending === 0 ? <><CheckIcon /> Devuelto</> : m(pending)}</strong></span>
                  {pending > 0 && canReturn && row.profileId === you?.id && <button type="button" className="button-secondary house-cap" onClick={() => setReturning(pending)} aria-haspopup="dialog">Registrar devolución</button>}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {unassigned.length > 0 && (
        <section className="house-card house-section" aria-label="Por asignar">
          <header className="house-section-head"><h2>Ingresos sin asignar</h2></header>
          <ul className="house-list">
            {unassigned.map((entry) => (
              <li key={entry.id}>
                <button type="button" className="house-row" onClick={() => setDeclaring(entry.id)} aria-haspopup="dialog">
                  <span className="house-glyph is-outside" aria-hidden="true">?</span>
                  <span className="house-row-name">Ingreso a la cuenta común<small>{dayMonthLabel(entry.date)}</small></span>
                  <span className="house-row-figure"><strong>{m(entry.amountMinor)}</strong></span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {contributions.length > 0 && (
        <section className="house-card house-section" aria-label="Depósitos del ciclo">
          <header className="house-section-head"><h2>Depósitos del ciclo</h2></header>
          <ul className="house-list">
            {contributions.map((entry) => {
              const member = memberOf(members, entry.profileId);
              if (you && entry.profileId === you.id) return (
                <li key={entry.movementId} style={personStyle(member?.tone)}>
                  <button type="button" className="house-row" onClick={() => setEditingAporte(entry.movementId)} aria-haspopup="dialog">
                    <PersonDot member={member} />
                    <span className="house-row-name">{member?.name ?? "Integrante"}<small>{dayMonthLabel(entry.date)}{entry.early ? ", por adelantado" : ""}{withoutOrigin.has(entry.movementId) ? ", sin cuenta" : ""}</small></span>
                    <span className="house-row-figure"><strong>{m(entry.amountMinor)}</strong></span>
                  </button>
                </li>
              );
              return (
                <li key={entry.movementId} className="house-row is-static" style={personStyle(member?.tone)}>
                  <PersonDot member={member} />
                  <span className="house-row-name">{member?.name ?? "Integrante"}<small>{dayMonthLabel(entry.date)}{entry.early ? ", por adelantado" : ""}</small></span>
                  <span className="house-row-figure"><strong>{m(entry.amountMinor)}</strong></span>
                </li>
              );
            })}
          </ul>
        </section>
      )}


      <DetailSheet open={Boolean(aporte && you)} title="Depósito" onClose={() => setEditingAporte(null)}>
        {aporte && you && <AporteForm key={aporte.movementId} movementId={aporte.movementId} profileId={you.id} currency={view.currency} onDone={() => setEditingAporte(null)} />}
      </DetailSheet>

      <DetailSheet open={Boolean(opened)} title={memberOf(members, person ?? undefined)?.name ?? "Integrante"} onClose={() => setPerson(null)}>
        {opened && <AportePersona doc={doc} view={view} row={opened} deposit={deposits.find((entry) => entry.row.profileId === person)} members={members}
          onReturn={!closed && puedeDevolverse(opened.profileId, you, deposits) ? () => { setPerson(null); setReturning("excedente"); } : undefined}
          onRegister={!closed && opened.profileId === you?.id ? () => { setPerson(null); register(); } : undefined} />}
      </DetailSheet>

      <DetailSheet open={returning != null && Boolean(you)} title="Devolución de la casa" onClose={() => setReturning(null)}>
        {returning != null && you && <ReturnForm houseId={doc.profileId} profileId={you.id} currency={view.currency} amountMinor={returning === "excedente" ? 0 : returning} largest={returning === "excedente"}
          onDone={(message) => { setReturning(null); publishAviso({ message, undo: true }); }} />}
      </DetailSheet>

      <DetailSheet open={Boolean(item)} title="Asignar ingreso" onClose={() => setDeclaring(null)}>
        {item && (
          <nav className="action-list house-detail" aria-label="Elegir integrante">
            <p className="house-figure">{m(item.amountMinor)} · {dayMonthLabel(item.date)}</p>
            {members.map((member) => (
              <button key={member.id} type="button" className="drawer-row"
                onClick={() => { if (store.reclassifyHouseIncomeAsContribution({ movementId: item.id, fromProfileId: member.id })) { setDeclaring(null); publishAviso({ message: `Ingreso registrado como aporte de ${member.name}.`, undo: true }); } }}>
                <MemberAvatar member={member} />
                <span><strong>Aporte de {member.name}</strong></span>
              </button>
            ))}
          </nav>
        )}
      </DetailSheet>
    </div>
  );
}

/* Todo lo de una persona en un sitio: lo que puso, lo que falta, lo que se le
   descuenta la próxima vez y su acuerdo, que antes sólo se alcanzaba desde
   Presupuesto › Total del ciclo › Reparto. */
function AportePersona({ doc, view, row, deposit, members, onRegister, onReturn }: { doc: ProfileDocument; view: HouseCycle; row: HouseCycle["members"][number]; deposit?: NextDeposit; members: HouseMember[]; onRegister?: () => void; onReturn?: () => void }) {
  const m = (minor: number) => money(minor, view.currency);
  /* Lo depositado por encima de lo previsto no se descuenta: se queda en la casa. */
  const extra = row.overMinor - row.carryOutMinor;
  const member = memberOf(members, row.profileId);
  return (
    <section className="house-detail partida-detail" style={personStyle(member?.tone)}>
      <div className="partida-detail-figure">
        <strong><Cifra texto={m(putOf(row))} /></strong>
        <small>aportado en el ciclo</small>
      </div>
      <AporteBar row={row} name={member?.name} currency={view.currency} />
      {/* El depósito va abajo, con su cuenta: aquí sólo lo que ya se puso. */}
      <AporteDesglose row={deposit ? { ...row, pendingMinor: 0 } : row} currency={view.currency} />
      {deposit && (
        <dl className="house-datos house-cuenta" aria-label="Próximo depósito">
          {depositLines([deposit]).map((line) => <div key={line.key} className={line.total ? "is-total" : undefined}><dt>{line.label}{line.total && deposit.row.dueOn && <small>{dayMonthLabel(deposit.row.dueOn)}</small>}</dt><dd>{conSigno(line.minors[0]!, view.currency)}</dd></div>)}
        </dl>
      )}
      {onReturn && <div className="house-actions"><button type="button" className="button-secondary" onClick={onReturn} aria-haspopup="dialog">Registrar devolución</button></div>}
      {deposit?.cycle !== view.cycle && (extra > 0 || (!deposit && row.carryOutMinor > 0)) && (
        <dl className="house-datos">
          {!deposit && row.carryOutMinor > 0 && <div><dt>Excedente de {monthName(view.cycle)}</dt><dd>{m(row.carryOutMinor)}</dd></div>}
          {extra > 0 && <div><dt>Depósito adicional<small>En la cuenta común</small></dt><dd>{m(extra)}</dd></div>}
        </dl>
      )}
      {(row.owedBackPendingMinor > 0 || (!deposit && row.nextCreditMinor !== 0)) && (
        <dl className="house-datos">
          {row.owedBackPendingMinor > 0 && <div><dt>Por devolver{row.owedBackItems.length > 0 && <small>{row.owedBackItems.map((item) => `Cuota de ${item.label}`).join(" y ")}</small>}</dt><dd>{m(row.owedBackPendingMinor)}</dd></div>}
          {!deposit && row.nextCreditMinor !== 0 && <div><dt>Descuento del próximo depósito{row.dueOn && <small>Gastos desde el {dayMonthLabel(row.dueOn)}</small>}</dt><dd>{m(row.nextCreditMinor)}</dd></div>}
        </dl>
      )}
      {member && (
        <ul className="task-row-list house-split-list">
          <MemberAgreement doc={doc} member={member} memberIds={members.map((entry) => entry.id)} others={members} currency={view.currency} cycle={view.cycle} title="Acuerdo" />
        </ul>
      )}
      {onRegister && <HojaPie><button type="button" className="button-primary" onClick={onRegister}>Registrar aporte</button></HojaPie>}
    </section>
  );
}

/* Lo que la casa te devolvió, anotado aquí mismo. El botón cambiaba de perfil y
   dejaba a la persona en Cuentas, sin formulario: cruzar de un libro al otro es
   trabajo de la app, no suyo (Gonzalo, 2026-12-12). Escribe las dos piernas.
   Va a una CUENTA, nunca a una tarjeta: «la casa nunca paga tarjetas; cada quien
   paga la suya» (Gonzalo, 2026-09-26). */
export function ReturnForm({ houseId, profileId, currency, amountMinor, largest = false, onDone }: { houseId: string; profileId: string; currency: string; amountMinor: number; largest?: boolean; onDone: (message: string) => void }) {
  const formId = useId();
  const book = store.documentOf(profileId);
  const accounts = book ? accountOptions(book).filter((option) => option.currency === currency) : [];
  /* «Por devolver» abre con el monto de las cuotas; el del excedente, con la compra
     más grande, que es la que lo causó; el botón general, con la última. */
  const [returns] = useState(() => store.houseTransfer(profileId)?.returns ?? []);
  const [returnOf, setReturnOf] = useState(() => (amountMinor > 0 ? returns.find((item) => item.kind === "cuota" && item.amountMinor === amountMinor) : largest ? [...returns].sort((a, b) => b.amountMinor - a.amountMinor)[0] : returns[0])?.linkId ?? "");
  const chosen = returns.find((item) => item.linkId === returnOf);
  const [amount, setAmount] = useState(amountMinor > 0 ? (amountMinor / 100).toFixed(2) : chosen ? (chosen.amountMinor / 100).toFixed(2) : "");
  const [date, setDate] = useState(todayISO());
  const [to, setTo] = useState(accounts.find((option) => option.id === chosen?.accountId)?.id ?? accounts[0]?.id ?? "");
  const [error, setError] = useState<string>();
  const enSaldo = useEnElSaldo(book, to, date);
  const choose = (linkId: string) => {
    const item = returns.find((entry) => entry.linkId === linkId);
    setReturnOf(item?.linkId ?? ""); setError(undefined);
    setAmount(item ? (item.amountMinor / 100).toFixed(2) : "");
    if (accounts.some((option) => option.id === item?.accountId)) setTo(item!.accountId!);
  };
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minor = parseMoneyToMinor(amount, currency);
    if (!minor || minor <= 0) { setError("Ingresa un monto mayor que cero."); focusFirstInvalid(event.currentTarget); return; }
    if (chosen && minor > chosen.amountMinor) { setError(`Supera el monto por devolver, ${money(chosen.amountMinor, currency)}.`); focusFirstInvalid(event.currentTarget); return; }
    if (!to) { setError("Tu perfil personal no tiene una cuenta en esta moneda."); return; }
    const name = store.getSnapshot().registry.profiles.find((profile) => profile.id === houseId)?.name ?? "la casa";
    if (!store.addHouseholdSettlement({ sharedProfileId: houseId, memberProfileId: profileId, amountMinor: minor, date, note: `Devolución de ${chosen?.label ?? name}`, target: { kind: "account", id: to }, returnOf: chosen?.linkId, inBalance: enSaldo.inBalance })) {
      setError(store.getSnapshot().notice?.message ?? "No se pudo registrar la devolución."); return;
    }
    onDone(`Devolución de ${money(minor, currency)} registrada en ${accounts.find((option) => option.id === to)?.name ?? "tu cuenta"}.`);
  };
  return (
    <form className="panel-form house-detail" onSubmit={submit}>
      {returns.length > 0 && (
        <div className="field">
          <span>Gasto por devolver</span>
          <Select value={returnOf || "sin-gasto"} onChange={(value) => choose(value === "sin-gasto" ? "" : value)} ariaLabel="Gasto por devolver"
            options={[...returns.map((item) => ({ value: item.linkId, label: `${item.label}, ${money(item.amountMinor, currency)}` })), { value: "sin-gasto", label: "Otro concepto" }]} />
        </div>
      )}
      <label className={`field ${error ? "is-error" : ""}`}>
        <span>Monto</span>
        <span className="input-affix"><b>{simboloDeMoneda(currency)}</b><input autoFocus inputMode="decimal" value={amount} placeholder="0.00" onChange={(event) => { setAmount(event.target.value); setError(undefined); }} aria-invalid={Boolean(error)} aria-describedby={error ? `${formId}-error` : undefined} /></span>
      </label>
      <div className="field">
        <span>Fecha</span>
        <DateField value={date} onChange={setDate} ariaLabel="Fecha de la devolución" />
      </div>
      <div className="field">
        <span>Cuenta de destino</span>
        {accounts.length > 0 && <Select value={to} onChange={(value) => { setTo(value); setError(undefined); }} ariaLabel="Cuenta a la que entra la devolución" options={accounts.map((option) => ({ value: option.id, label: option.name, emoji: option.emoji }))} />}
        <small className="field-hint">Sale de la cuenta común</small>
      </div>
      {enSaldo.campo}
      <FieldError id={`${formId}-error`}>{error}</FieldError>
      <HojaPie><button className="button-primary" type="submit">Guardar</button></HojaPie>
    </form>
  );
}

/* Tu abono, editable en los dos libros. Sale de una de TUS cuentas; la casa
   sólo guarda que aportaste, cuánto y cuándo. Borrarlo retira las dos piernas. */
function AporteForm({ movementId, profileId, currency, onDone }: { movementId: string; profileId: string; currency: string; onDone: () => void }) {
  const formId = useId();
  const leg = store.getSnapshot().document.movements.find((movement) => movement.id === movementId);
  const book = store.documentOf(profileId);
  const accounts = book ? accountOptions(book).filter((option) => option.currency === currency) : [];
  const origin = store.contributionOrigin(movementId);
  const [amount, setAmount] = useState(leg ? (leg.amountMinor / 100).toFixed(2) : "");
  const [date, setDate] = useState(leg?.date ?? todayISO());
  const [note, setNote] = useState(leg?.note ?? "");
  const [from, setFrom] = useState(origin ?? accounts[0]?.id ?? "");
  const [error, setError] = useState<string>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const casa = store.getSnapshot().document;
  const enLosDos = store.houseIsOpen(movementId);
  const startDay = casa.preferences.startDayOfMonth ?? 1;
  const ciclos = ciclosDelAbono(casa, date);
  const [ciclo, setCiclo] = useState(leg?.kind === "transfer" ? leg.houseCycle : undefined);
  const cicloActual = ciclo && ciclos.includes(ciclo) ? ciclo : ciclos[0];
  if (!leg) return null;

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minor = parseMoneyToMinor(amount, currency);
    if (!minor || minor <= 0) { setError("Ingresa un monto mayor que cero."); focusFirstInvalid(event.currentTarget); return; }
    if (!from) { setError("Tu perfil personal no tiene una cuenta en esta moneda."); return; }
    if (store.editHouseholdContribution({ movementId, fromAccountId: from, amountMinor: minor, date, note, houseCycle: cicloActual })) { publishAviso({ message: `Aporte actualizado${enLosDos ? " en los dos perfiles" : " en tu perfil"}.`, undo: true }); onDone(); }
    else setError(store.getSnapshot().notice?.message ?? "No se pudo guardar el aporte.");
  };

  return (
    <form className="panel-form house-detail" onSubmit={submit}>
      <label className={`field ${error ? "is-error" : ""}`}>
        <span>Monto</span>
        <span className="input-affix"><b>{simboloDeMoneda(currency)}</b><input inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); setError(undefined); }} aria-invalid={Boolean(error)} aria-describedby={error ? `${formId}-error` : undefined} /></span>
      </label>
      <div className="field">
        <span>Fecha</span>
        <DateField value={date} onChange={setDate} ariaLabel="Fecha del aporte" />
      </div>
      {ciclos.length > 1 && (
        <div className="field">
          <span id={`${formId}-ciclo`}>Cuenta para el ciclo</span>
          <div className="scope-chips" role="radiogroup" aria-labelledby={`${formId}-ciclo`}>
            {ciclos.map((cycle) => (
              <button key={cycle} type="button" role="radio" aria-checked={cycle === cicloActual} className={`scope-chip ${cycle === cicloActual ? "is-on" : ""}`.trim()} onClick={() => setCiclo(cycle)}>{financialMonthLabel(cycle, startDay)}</button>
            ))}
          </div>
        </div>
      )}
      <label className="field">
        <span>Nota <small>opcional</small></span>
        <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={72} placeholder="Ej. aporte del 30" />
      </label>
      <div className="field">
        <span>Cuenta de origen</span>
        {accounts.length > 0 && <Select value={from} onChange={(value) => { setFrom(value); setError(undefined); }} ariaLabel="Cuenta de la que sale el aporte" options={accounts.map((option) => ({ value: option.id, label: option.name, emoji: option.emoji }))} />}
        {!origin && <p className="field-hint">Se descuenta de esta cuenta al guardar</p>}
      </div>
      <FieldError id={`${formId}-error`}>{error}</FieldError>
      {confirmDelete ? (
        <InlineDeleteConfirmation ariaLabel="Confirmar eliminación del aporte" title="¿Eliminar este aporte?" detail="Sale de la casa y de tu perfil personal."
          confirmLabel="Eliminar" onCancel={() => setConfirmDelete(false)}
          onConfirm={() => { if (store.removeMovement(movementId)) { publishAviso({ message: `Aporte eliminado${enLosDos ? " de los dos perfiles" : " de tu perfil"}.`, undo: true }); onDone(); } else setError(store.getSnapshot().notice?.message ?? "No se pudo eliminar el aporte."); }} />
      ) : (
        <>
          <div className="house-actions"><button type="button" className="button-danger" onClick={() => setConfirmDelete(true)}>Eliminar aporte</button></div>
          <HojaPie><button className="button-primary" type="submit">Guardar</button></HojaPie>
        </>
      )}
    </form>
  );
}

export type { CycleEvent };

/* Cuenta común › la cuenta de la casa (Gonzalo, 2026-09-26: «la cuenta común
 * no tiene información visual»). Era un «S/ 0.00 · pertenece a sus
 * integrantes», un botón grande para crear cuentas que la casa no necesita, la
 * caja con un aviso rojo que no le toca, y seis gráficos en cero. Ahora habla
 * de LA cuenta: cuánto hay, qué entró y qué salió en el ciclo, qué viene, y
 * sus últimos movimientos con quién los hizo. La caja se dice en una línea:
 * por ahí pasa lo que cada uno paga de su bolsillo, y siempre vuelve a cero.
 * Lo que puso cada integrante vive en Aportes, y no se repite aquí. */
export function HouseAccount({ doc, view, members, onAdjust, onMove, onAddAccount, onOpenAccount, onOpenMovements, onOpenAportes }: {
  doc: ProfileDocument; view: HouseCycle; members: HouseMember[];
  onAdjust: (id: string) => void; onMove?: () => void; onAddAccount: () => void; onOpenAccount: (id: string) => void; onOpenMovements: () => void; onOpenAportes: () => void;
}) {
  const m = (minor: number) => money(minor, view.currency);
  const live = doc.accounts.filter((account) => account.deletedAt == null && !account.archived);
  const commonId = householdCommonAccountId(doc, members.map((member) => member.id));
  const common = live.find((account) => account.id === commonId) ?? live.find((account) => account.liquidity !== "caja");
  const caja = live.find((account) => account.liquidity === "caja");
  const others = live.filter((account) => account.liquidity !== "caja" && account.id !== common?.id);
  const touches = (movement: ProfileDocument["movements"][number], id?: string) => {
    if (!id) return false;
    if (movement.kind === "transfer") return (movement.from.kind === "account" && movement.from.id === id) || (movement.to.kind === "account" && movement.to.id === id);
    return movement.accountId === id && !(movement.kind === "expense" && movement.paymentMethod === "credit");
  };
  const inRange = (date: string) => date >= view.range.startDate && date <= view.range.endDate;
  let inMinor = 0;
  let outMinor = 0;
  for (const movement of doc.movements) {
    if (movement.deletedAt != null || !common || !inRange(movement.date) || movement.date > view.today) continue;
    if (movement.kind === "income" && movement.accountId === common.id) inMinor += movement.amountMinor;
    else if (movement.kind === "expense" && touches(movement, common.id)) outMinor += movement.refundOf ? -movement.amountMinor : movement.amountMinor;
    else if (movement.kind === "transfer") {
      if (movement.to.kind === "account" && movement.to.id === common.id) inMinor += movement.amountMinor;
      if (movement.from.kind === "account" && movement.from.id === common.id) outMinor += movement.amountMinor;
    }
  }
  const expected = view.members.reduce((sum, row) => sum + row.pendingMinor, 0);
  const scale = Math.max(inMinor + expected, outMinor, 1);
  // Lo último de la cuenta y de la caja, sin la pierna espejo de un adelanto.
  const recent = doc.movements
    .filter((movement) => movement.deletedAt == null && movement.date <= view.today && (touches(movement, common?.id) || (movement.kind === "expense" && touches(movement, caja?.id))))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    .slice(0, 5);
  const categoryName = new Map(doc.categories.map((category) => [category.id, category]));
  const advanced = view.members.reduce((sum, row) => sum + porDescontar(row, view.today), 0);

  if (!common) return (
    <div className="domain-view house-account" id="accounts-panel" aria-label="La cuenta de la casa">
      <section className="house-card">
        <Vacio title="Sin cuenta común" detail="Para los aportes y los pagos de la casa" actionId="new-account" actionLabel="Nueva cuenta" onAction={onAddAccount} popup />
      </section>
    </div>
  );

  return (
    <div className="domain-view house-account" id="accounts-panel" aria-label="La cuenta de la casa">
      <section className="house-card house-account-hero">
        <button type="button" className="house-account-head" onClick={() => common && onOpenAccount(common.id)} disabled={!common} aria-haspopup="dialog">
          <span className="house-account-name">{common ? `${common.name}${common.bankName ? ` · ${common.bankName}` : ""}` : "Cuenta común"}</span>
          <strong><Cifra texto={m(view.commonBalanceMinor)} /></strong>
        </button>
        <div className="house-account-flow" role="img" aria-label={`Entradas del ciclo: ${m(inMinor)}${expected > 0 ? `, aportes pendientes: ${m(expected)}` : ""}, salidas: ${m(outMinor)}.`}>
          <span className="house-account-flow-row">
            <span>Entradas</span>
            <span className="house-bar is-thick">
              <i style={{ width: `${pct(inMinor, scale)}%`, background: "var(--color-data-income)" }} />
              {expected > 0 && <i className="is-due" style={{ width: `${pct(expected, scale)}%` }} />}
            </span>
            <b>{m(inMinor)}</b>
          </span>
          <span className="house-account-flow-row">
            <span>Salidas</span>
            <span className="house-bar is-thick"><i style={{ width: `${pct(outMinor, scale)}%`, background: "var(--color-data-outflow)" }} /></span>
            <b>{m(outMinor)}</b>
          </span>
          <span className={`house-account-net ${inMinor - outMinor >= 0 ? "is-in" : "is-out"}`}><span>{figureLabel("diferencia")}</span><b>{inMinor === outMinor ? "" : inMinor > outMinor ? "+" : "−"}{m(Math.abs(inMinor - outMinor))}</b></span>
          {expected > 0 && <span className="house-legend"><span><i className="is-due" />Aportes pendientes {m(expected)}</span></span>}
        </div>
        <div className="house-actions">
          <button type="button" className="button-secondary" onClick={onOpenAportes}>Ver aportes</button>
          {onMove && <button type="button" className="button-secondary" onClick={onMove} aria-haspopup="dialog">Mover dinero</button>}
          {common && <button type="button" className="button-secondary" onClick={() => onAdjust(common.id)} aria-haspopup="dialog">Ajustar saldo</button>}
          <button type="button" className="button-secondary" onClick={onAddAccount} aria-haspopup="dialog">Nueva cuenta</button>
        </div>
      </section>

      <section className="house-card house-section" aria-label="Movimientos de la cuenta">
        <header className="house-section-head"><h2>Últimos movimientos</h2>{recent.length > 0 && <button type="button" className="button-secondary house-cap" onClick={onOpenMovements}>Ver todos</button>}</header>
        {recent.length ? (
          <ul className="house-list">
            {recent.map((movement) => {
              // Una devolución de una compra entra a la cuenta, aunque se guarde como gasto.
              const incoming = movement.kind === "income" || (movement.kind === "expense" && Boolean(movement.refundOf)) || (movement.kind === "transfer" && movement.to.kind === "account" && movement.to.id === common?.id);
              const pocket = movement.kind === "expense" && movement.accountId === caja?.id;
              // Un aporte es una transferencia desde el libro de quien lo puso.
              const who = memberOf(members, movement.kind === "expense" ? movement.paidBy : movement.kind === "transfer" ? movement.from.profileId : undefined);
              const category = movement.kind === "expense" ? categoryName.get(movement.categoryId) : undefined;
              const label = movement.note?.trim() || (incoming ? "Ingreso a la cuenta" : category?.name ?? "Movimiento");
              return (
                <li key={movement.id} className="house-row is-static" style={personStyle(who?.tone)} title={who ? `${pocket ? "Pagado por" : "Transferido por"} ${who.name}` : undefined}>
                  {who && !category ? <PersonDot member={who} dice={`transferido por ${who.name}`} /> : <HouseGlyph groups={doc.categoryGroups} category={category} member={who} fallback={incoming ? "↘" : "↗"} dice={who ? `${pocket ? "pagó" : "movió"} ${who.name}` : undefined} />}
                  <span className="house-row-name">{label}<small>{[dayMonthLabel(movement.date), pocket ? who?.name ?? null : null, category?.name && category.name !== label ? category.name : null].filter(Boolean).join(" · ")}</small></span>
                  <span className="house-row-figure"><strong className={incoming ? "is-in" : undefined}>{incoming ? "+" : "−"}{m(movement.amountMinor)}</strong></span>
                </li>
              );
            })}
          </ul>
        ) : <p className="house-quiet">Sin movimientos</p>}
      </section>

      {caja && (
        <section className="house-card house-section house-adelantos" aria-label={caja.name}>
          <header className="house-section-head"><h2>{caja.name}</h2><button type="button" className="button-secondary house-cap" onClick={() => onOpenAccount(caja.id)} aria-haspopup="dialog">Ver gastos</button></header>
          <p className="house-mes-figure"><strong><Cifra texto={m(advanced)} /></strong><span>por descontar</span></p>
          <Bar thick label={view.members.map((row) => `${memberOf(members, row.profileId)?.name ?? "Integrante"}: ${m(porDescontar(row, view.today))}`).join(", ")}
            segments={view.members.map((row) => ({ value: pct(porDescontar(row, view.today), advanced), className: "is-person", style: personStyle(memberOf(members, row.profileId)?.tone) }))} />
          <ul className="house-list">
            {view.members.map((row) => {
              const member = memberOf(members, row.profileId);
              return (
                <li key={row.profileId} className="house-row is-static" style={personStyle(member?.tone)}>
                  <PersonDot member={member} />
                  <span className="house-row-name">{member?.name ?? "Integrante"}{row.dueOn && row.dueOn < view.today && row.advancedMinor > 0 && <small>Descontado {m(row.advancedMinor)}</small>}</span>
                  <span className="house-row-figure"><strong>{m(porDescontar(row, view.today))}</strong></span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {others.length > 0 && (
        <section className="house-card house-section" aria-label="Otras cuentas de la casa">
          <header className="house-section-head"><h2>Otras cuentas</h2></header>
          <ul className="house-list">
            {others.map((account) => (
              <li key={account.id}>
                <button type="button" className="house-row" onClick={() => onOpenAccount(account.id)} aria-haspopup="dialog">
                  <span className="house-glyph" aria-hidden="true"><Glifo emoji={account.emoji} fallback={<OtherIcon />} /></span>
                  <span className="house-row-name">{account.name}{account.bankName && <small>{account.bankName}</small>}</span>
                  <span className="house-row-figure"><strong>{formatMoney(accountBalance(doc, account.id, view.today), account.currency)}</strong></span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Lo que cada uno pagó y todavía no se le descuenta: pasado su día de depósito,
 *  lo de después; antes de ese día, lo que lleva menos lo que la casa ya le
 *  devolvió. */
const porDescontar = (row: HouseCycle["members"][number], today: string) => (row.dueOn && row.dueOn < today ? row.nextCreditMinor + row.carryOutMinor : Math.max(0, row.carriedMinor + row.advancedMinor - row.returnedMinor));

/* La caja, abierta (Gonzalo, 2026-09-26: «no sé si soy yo pero no entiendo
 * esto»). La hoja genérica de una cuenta mostraba cada gasto dos veces —la
 * pierna que entra y la que sale—, decía «Cuenta archivada» donde iba quién
 * pagó (esa cuenta vive en SU libro, no en el de la casa), un aviso rojo de
 * fechas y los botones de mover y archivar. La caja no es una cuenta: es por
 * dónde pasa lo que cada uno pone de su bolsillo. Así que dice eso: cuánto
 * puso cada uno para este abono, y la lista de lo que pagó, una vez cada cosa. */
export function HouseCajaDetail({ doc, cajaId, view, members }: { doc: ProfileDocument; cajaId: string; view: HouseCycle; members: HouseMember[] }) {
  const m = (minor: number) => money(minor, view.currency);
  const categories = new Map(doc.categories.map((category) => [category.id, category]));
  const paid = doc.movements
    .filter((movement): movement is Extract<ProfileDocument["movements"][number], { kind: "expense" }> => movement.deletedAt == null && movement.kind === "expense" && movement.accountId === cajaId)
    .sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div className="house-detail house-caja">
      <div className="house-tiles">
        {view.members.map((row) => {
          const member = memberOf(members, row.profileId);
          return (
            <div key={row.profileId} className="house-tile" style={personStyle(member?.tone)}>
              <span className="house-account-name"><PersonDot member={member} small /> {member?.name ?? "Integrante"}</span>
              <strong><Cifra texto={m(porDescontar(row, view.today))} /></strong>
              <small>Por descontar</small>
            </div>
          );
        })}
      </div>
      {paid.length ? (
        <ul className="house-card house-list">
          {paid.map((movement) => {
            const who = memberOf(members, movement.paidBy);
            const category = categories.get(movement.categoryId);
            return (
              <li key={movement.id} className="house-row is-static" style={personStyle(who?.tone)}>
                <HouseGlyph groups={doc.categoryGroups} category={category} member={who} fallback="•" />
                <span className="house-row-name">{movement.note?.trim() || category?.name || "Gasto de la casa"}<small>{[dayMonthLabel(movement.date), who?.name ?? null, category?.name,
                  // Repartido en cuotas: cuenta en esos ciclos, no en éste.
                  movement.householdSpread && movement.householdSpread.count > 1 ? `${movement.householdSpread.count} cuotas de ${m(Math.round(movement.amountMinor / movement.householdSpread.count))} desde ${monthLabelLong(movement.householdSpread.startCycle).split(" ")[0]}` : null].filter(Boolean).join(" · ")}</small></span>
                <span className="house-row-figure"><strong>{m(movement.refundOf ? -movement.amountMinor : movement.amountMinor)}</strong></span>
              </li>
            );
          })}
        </ul>
      ) : <p className="house-quiet">Sin gastos</p>}
    </div>
  );
}

/* Cuánto necesita la casa este ciclo (Gonzalo, 2026-09-26: «no se entiende
 * cuánto es el presupuesto de la casa este mes, no está clara la totalidad»).
 * El total va primero, partido en lo que se va gastando, lo que tiene fecha y
 * las cuotas —los mismos colores que sus secciones—, con lo ya gastado lleno y
 * lo pendiente rayado; debajo, cómo se cubre: la parte de cada uno. */
const KIND_COLOR: Record<Partida["kind"], string> = { bolsa: "var(--color-data-food)", fecha: "var(--color-data-housing)", cuota: "var(--color-data-transport)" };
/* Sin anotar nada en la cuenta común por días, sus cifras dejan de ser las
 * del banco (Gonzalo, 2026-12-12: la app decía S/ 1,650.40 y el BCP S/ 540.20).
 * Se dice junto al saldo, con la acción que lo arregla. */
const STALE_DAYS = 10;
const staleDays = (view: HouseCycle): number => {
  const days = view.commonLastActivity ? daysBetween(view.commonLastActivity, view.today) : 0;
  return days >= STALE_DAYS ? days : 0;
};

/* La casa este ciclo, en una sola cifra (Gonzalo, 2026-12-12: «tiene que poder
 * verse el gasto total de la casa del mes»; 2026-09-26: «no está clara la
 * totalidad»). Lo gastado y lo que la casa necesita iban en dos tarjetas con
 * totales que no coincidían: la primera sumaba dos veces los gastos variables.
 * `spentMinor` ya los incluye. Cada tipo lleva su color, lleno lo gastado y
 * rayado lo que falta. */
type MonthTab = Partida["kind"] | "otro";

function MonthCard({ doc, view, partidas, cycleName, lists }: { doc: ProfileDocument; view: HouseCycle; partidas: Partida[]; cycleName: string; lists: Record<MonthTab, ReactNode> }) {
  const [by, setBy] = useState<"tipo" | "categoria">("tipo");
  const [tab, setTab] = useState<MonthTab | null>(null);
  const m = (minor: number) => money(minor, view.currency);
  const byKind = KIND_ORDER.map((kind) => {
    const rows = partidas.filter((partida) => partida.kind === kind);
    return { key: kind as string, label: KIND_LABEL[kind], color: KIND_COLOR[kind], planned: rows.reduce((sum, partida) => sum + partida.plannedMinor, 0), spent: rows.reduce((sum, partida) => sum + partida.spentMinor, 0) };
  }).filter((entry) => entry.planned > 0);
  /* El mismo total que Presupuesto. Sumarle los gastos variables lo movía con
     cada compra: decía S/ 2,514.50 aquí y S/ 2,380.00 allá, y nunca se pasaba. */
  const need = byKind.reduce((sum, entry) => sum + entry.planned, 0);
  const spent = view.spentMinor;
  if (need <= 0 && spent <= 0) return null;
  const parts = view.unplannedMinor > 0
    ? [...byKind, { key: "otro", label: "Variables", color: "var(--color-data-other)", planned: view.unplannedMinor, spent: view.unplannedMinor }]
    : byKind;
  const inside = view.today >= view.range.startDate && view.today <= view.range.endDate;
  /* Se abre en el tipo con más filas: es donde hay más que ver. */
  const rowsOf = (key: string) => (key === "otro" ? view.plan.unplanned.length : partidas.filter((partida) => partida.kind === key).length);
  const current = parts.find((entry) => entry.key === tab) ?? [...parts].sort((a, b) => rowsOf(b.key) - rowsOf(a.key))[0];
  return (
    <section className="house-card house-mes" aria-label={`Gasto de la casa: ${m(spent)}${need > 0 ? ` de ${m(need)}` : ""} en ${cycleName}`}>
      <header className="house-section-head">
        <h2>Gasto total de {cycleName}</h2>
        {inside && <span className="house-chip">Día {view.day} de {view.days}</span>}
      </header>
      <p className="house-mes-figure"><strong><Cifra rueda="gasto" texto={m(spent)} /></strong>{byKind.length > 0 && <span>de {m(need)}{spent > need ? `, ${m(spent - need)} de exceso` : ""}</span>}</p>
      {parts.length > 0 && (
        <>
          <span className="house-need-bar" role="img" aria-label={parts.map((entry) => `${entry.label} ${m(entry.planned)}, gastado ${m(entry.spent)}`).join("; ")}>
            {/* Un tipo pasado de lo previsto ocupa lo que gastó: con lo previsto,
                S/ 3,550 se veían más cortos que S/ 1,871. */}
            {parts.map((entry) => (
              <span key={entry.key} className="house-need-seg" style={{ flexGrow: Math.max(entry.planned, entry.spent), ["--seg" as string]: entry.color } as CSSProperties}>
                <i style={{ width: `${pct(entry.spent, Math.max(entry.planned, entry.spent))}%` }} />
              </span>
            ))}
          </span>
          <span className="house-seg personal-chart-range" role="group" aria-label="Orden del gasto">
            <button type="button" aria-pressed={by === "tipo"} onClick={() => setBy("tipo")}>Por tipo</button>
            <button type="button" aria-pressed={by === "categoria"} onClick={() => setBy("categoria")}>Por subcategoría</button>
          </span>
          {by === "categoria" ? <HouseCategories doc={doc} view={view} /> : (
            <>
              <div className="house-mes-kinds" data-count={parts.length} role="group" aria-label="Tipo de gasto">
                {parts.map((entry) => (
                  <button type="button" key={entry.key} aria-pressed={entry.key === current.key} onClick={() => setTab(entry.key as MonthTab)} style={{ ["--seg" as string]: entry.color } as CSSProperties}>
                    <span>{entry.label}</span><b>{m(entry.spent)}</b><small>{entry.key === "otro" ? "Sin presupuesto" : `de ${m(entry.planned)}`}</small>
                  </button>
                ))}
              </div>
              <section className="house-section house-mes-list" aria-label={current.key === "otro" ? "Gastos variables" : KIND_LABEL[current.key as Partida["kind"]]}>
                {lists[current.key as MonthTab]}
              </section>
            </>
          )}
        </>
      )}
    </section>
  );
}

/* ───────────────────────────── próximos 30 días ───────────────────────────── */

type HouseSpan = "ciclo" | "proximos";

function SpanSelector({ span, onChange }: { span: HouseSpan; onChange: (span: HouseSpan) => void }) {
  return (
    <span className="house-seg personal-chart-range" role="group" aria-label="Días del gráfico">
      <button type="button" aria-pressed={span === "ciclo"} onClick={() => onChange("ciclo")}>Este ciclo</button>
      <button type="button" aria-pressed={span === "proximos"} onClick={() => onChange("proximos")}>Próximos {HOUSE_UPCOMING_DAYS} días</button>
    </span>
  );
}

const upcomingLabel = (row: HouseUpcomingRow, members: HouseMember[]) => {
  const name = memberOf(members, row.profileId)?.name ?? "Integrante";
  return row.kind === "deposito" ? `Depósito de ${name}` : row.kind === "devolucion" ? `Devolución a ${name}` : row.label;
};
const signedMoney = (minor: number, currency: string) => `${minor >= 0 ? "+" : "−"}${money(Math.abs(minor), currency)}`;

/** Un pago o un depósito que viene: la misma fila en el gráfico y en la hoja. */
function UpcomingRow({ row, today, members, currency, color, onOpenPartida, onOpenPerson }: {
  row: HouseUpcomingRow; today: string; members: HouseMember[]; currency: string; color?: string;
  onOpenPartida: (key: string, cycle?: string) => void; onOpenPerson: (id: string) => void;
}) {
  const member = memberOf(members, row.profileId);
  const body = (
    <>
      {row.kind === "pago" ? <span className="house-glyph" aria-hidden="true"><Glifo emoji={row.glyph} fallback={<KindIcon kind="fecha" />} /></span> : <PersonDot member={member} />}
      <span className="house-row-name">{upcomingLabel(row, members)}</span>
      <span className="house-row-figure"><strong className={row.kind === "deposito" ? "is-in" : row.estimated ? "is-estimate" : undefined}>{signedMoney(row.amountMinor, currency)}</strong></span>
      <span className="house-row-meta"><span className="house-chip">{row.overdueSince ? `Pendiente, ${dayMonthLabel(row.overdueSince)}` : row.date === today ? "Hoy" : dayMonthLabel(row.date)}{row.estimated && !row.overdueSince ? ", estimado" : ""}</span></span>
    </>
  );
  const style = row.kind === "pago" ? (color ? ({ "--partida": color } as CSSProperties) : undefined) : personStyle(member?.tone);
  const open = row.partidaKey ? () => onOpenPartida(row.partidaKey!, row.cycle) : row.profileId ? () => onOpenPerson(row.profileId!) : undefined;
  return (
    <li>
      {open
        ? <button type="button" className="house-row" data-kind="fecha" style={style} onClick={open} aria-haspopup="dialog">{body}</button>
        : <div className="house-row is-static" data-kind="fecha" style={style}>{body}</div>}
    </li>
  );
}

/** Días ya pasados que el gráfico enseña antes de hoy, para dar contexto. */
const LOOKBACK_DAYS = 3;

/** El saldo de la cuenta común, de hace tres días a los próximos treinta: sube
 *  con cada depósito y baja con cada pago. */
function HouseBalanceChart({ doc, accountId, upcoming, members, selector, hasBudget, currency, colorOf, onOpenPartida, onOpenPerson }: {
  doc: ProfileDocument; accountId: string; upcoming: HouseUpcoming; members: HouseMember[]; selector?: ReactNode; hasBudget: boolean; currency: string;
  colorOf: (categoryId?: string) => string | undefined; onOpenPartida: (key: string, cycle?: string) => void; onOpenPerson: (id: string) => void;
}) {
  const uid = useId().replace(/:/g, "");
  const [width, setWidth] = useState(320);
  const measure = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const read = () => setWidth(Math.max(260, Math.round(node.clientWidth)));
    read();
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(read).observe(node);
  }, []);
  const m = (minor: number) => money(minor, currency);
  const first = addDays(upcoming.fromDate, -LOOKBACK_DAYS);
  const span = daysBetween(first, upcoming.toDate);
  const past = Array.from({ length: LOOKBACK_DAYS }, (_, i) => ({ i, v: accountBalance(doc, accountId, addDays(first, i)) }));
  let balance = upcoming.openingMinor;
  const marks = [...new Set(upcoming.rows.map((row) => row.date))].map((date) => {
    const rows = upcoming.rows.filter((row) => row.date === date);
    const net = rows.reduce((sum, row) => sum + row.amountMinor, 0);
    balance += net;
    return { date, i: daysBetween(first, date), net, rows, v: balance };
  });
  const today = { i: LOOKBACK_DAYS, v: upcoming.openingMinor };
  /* Se recorre de fecha en fecha con movimiento, no día por día: entre un pago y
     el siguiente el saldo no cambia. */
  const [picked, setPicked] = useState(0);
  const stop = Math.min(picked, marks.length - 1);
  const mark = marks[stop];

  const W = width - 6, H = width > 420 ? 220 : 160, L = 38;
  const { top, bottom, ticks } = cycleChartScale([...past, today, ...marks].map((point) => point.v));
  const x = (i: number) => L + (i / span) * (W - L);
  const y = (v: number) => H * (1 - (v - bottom) / (top - bottom || 1));
  const steps = (points: { i: number; v: number }[]) => points.map((point) => `H${x(point.i).toFixed(1)} V${y(point.v).toFixed(1)}`).join(" ");
  const from = (point: { i: number; v: number }) => `M${x(point.i).toFixed(1)},${y(point.v).toFixed(1)}`;
  const pastPath = `${from(past[0])} ${steps([...past.slice(1), today])}`;
  const aheadSteps = `${steps(marks)} H${x(span).toFixed(1)}`;
  const k = (v: number) => (v === 0 ? "0" : Math.abs(v) >= 100_000_000 ? `${Number((v / 100_000_000).toFixed(1))}M` : Math.abs(v) >= 100000 ? `${Number((v / 100000).toFixed(1))}k` : String(Math.round(v / 100))).replace("-", "−");
  const colorOfDay = (rows: HouseUpcomingRow[]) => UPCOMING_COLOR[[...rows].sort((a, b) => Math.abs(b.amountMinor) - Math.abs(a.amountMinor))[0].kind];
  /* Un monto se escribe sólo si no pisa a otro monto ni a un punto; de los sitios
     libres se prefiere el que tampoco cruza la línea. La lista de al lado los tiene todos. */
  type Box = { x0: number; x1: number; y0: number; y1: number };
  const hits = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const amountOf = (net: number) => `${net > 0 ? "+" : "−"}${Math.round(Math.abs(net) / 100).toLocaleString("es-PE")}`;
  const dots: Box[] = marks.map((entry) => ({ x0: x(entry.i) - 6, x1: x(entry.i) + 6, y0: y(entry.v) - 6, y1: y(entry.v) + 6 }));
  const risers: Box[] = marks.map((entry, index) => {
    const before = y(index ? marks[index - 1].v : today.v), after = y(entry.v);
    return { x0: x(entry.i) - 1, x1: x(entry.i) + 1, y0: Math.min(before, after), y1: Math.max(before, after) };
  });
  const placed: Box[] = [];
  const labelled = marks.map((mark) => {
    const cx = x(mark.i), cy = y(mark.v), right = cx > W - 56, lx = right ? cx - 8 : cx + 8;
    const wide = amountOf(mark.net).length * 7;
    const boxAt = (ly: number): Box => ({ x0: right ? lx - wide : lx, x1: right ? lx : lx + wide, y0: ly - 10, y1: ly + 2 });
    const free = mark.net === 0 ? [] : (right && mark.net < 0 ? [cy + 16, cy - 8] : [cy - 8, cy + 16])
      .filter((ly) => ly < H - 4 && ![...placed, ...dots].some((other) => hits(boxAt(ly), other)));
    const ly = free.find((candidate) => !risers.some((riser) => hits(boxAt(candidate), riser))) ?? free[0];
    if (ly !== undefined) placed.push(boxAt(ly));
    return { ...mark, cx, cy, right, lx, ly };
  });
  const parts = width < 270 ? 3 : 4;
  const svg = useRef<SVGSVGElement>(null);
  const pick = (clientX: number) => {
    const box = svg.current?.getBoundingClientRect();
    if (!box) return;
    const at = ((clientX - box.left) / box.width) * (W + 6) - 2;
    setPicked(marks.reduce((best, entry, index) => (Math.abs(x(entry.i) - at) < Math.abs(x(marks[best].i) - at) ? index : best), 0));
  };
  const dates = Array.from({ length: parts + 1 }, (_, n) => Math.round((n * span) / parts));

  return (
    <section className="house-card house-spend-chart" aria-label="Saldo de la cuenta común en los próximos días">
      <div className="house-section-head"><h2>Saldo previsto</h2><span className="house-figure">{m(upcoming.openingMinor)} <small>→ {m(upcoming.closingMinor)}</small></span></div>
      {selector}
      <div ref={measure} className="personal-chart-box">
        <svg ref={svg} viewBox={`-2 -24 ${W + 6} ${H + 42}`} className="personal-chart house-chart-pick" role="img"
          onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); pick(event.clientX); }}
          onPointerMove={(event) => { if (event.buttons > 0 || event.pointerType === "touch") pick(event.clientX); }}
          aria-label={`Saldo de la cuenta común: hoy ${m(upcoming.openingMinor)}; al ${dayMonthLabel(upcoming.toDate)}, ${m(upcoming.closingMinor)}. ${marks.map((entry) => `${dayMonthLabel(entry.date)}: ${entry.rows.map((row) => `${upcomingLabel(row, members)} ${signedMoney(row.amountMinor, currency)}`).join(", ")}`).join(". ")}.`}>
          <defs>
            <linearGradient id={`hb-${uid}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--color-data-housing)" stopOpacity="0.28" />
              <stop offset="100%" stopColor="var(--color-data-housing)" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={L} x2={W} y1={y(v)} y2={y(v)} className={v === 0 ? "personal-chart-base" : "personal-chart-grid"} />
              <text x={L - 6} y={y(v) + 3} textAnchor="end" className="personal-chart-axis">{k(v)}</text>
            </g>
          ))}
          <path d={`${pastPath} ${aheadSteps} V${y(0).toFixed(1)} H${x(0).toFixed(1)} Z`} fill={`url(#hb-${uid})`} />
          <path d={pastPath} className="house-spend-line" />
          <path d={`${from(today)} ${aheadSteps}`} className="house-spend-line is-ahead" />
          <line x1={x(today.i)} x2={x(today.i)} y1={-4} y2={H} className="personal-chart-today" />
          <g transform={`translate(${Math.max(x(today.i), L + 16)} -13)`}>
            <rect x={-15} y={-8} width={30} height={16} rx={8} className="personal-chart-today-pill" />
            <text y={4} textAnchor="middle" className="personal-chart-today-label">Hoy</text>
          </g>
          <line x1={x(mark.i)} x2={x(mark.i)} y1={y(mark.v)} y2={H} className="house-chart-picked" />
          {labelled.map((entry, index) => (
            <g key={entry.date}>
              <circle cx={entry.cx} cy={entry.cy} r={index === stop ? 6 : 4.5} fill={index === stop ? colorOfDay(entry.rows) : "var(--color-surface-paper)"} stroke={colorOfDay(entry.rows)} strokeWidth={2.2} />
              {entry.ly !== undefined && <text x={entry.lx} y={entry.ly} textAnchor={entry.right ? "end" : "start"} className={`personal-chart-drop ${entry.net > 0 ? "is-in" : ""}`.trim()}>{amountOf(entry.net)}</text>}
            </g>
          ))}
          {dates.map((i, n) => (
            <g key={i}>
              <line x1={x(i)} x2={x(i)} y1={H} y2={H + 4} className="personal-chart-tick" />
              <text x={x(i)} y={H + 15} textAnchor={n === 0 ? "start" : n === dates.length - 1 ? "end" : "middle"} className="personal-chart-axis">{dayMonthLabel(addDays(first, i))}</text>
            </g>
          ))}
        </svg>
      </div>
      <span className="house-legend">
        {(Object.keys(UPCOMING_COLOR) as HouseUpcomingRow["kind"][]).filter((kind) => upcoming.rows.some((row) => row.kind === kind))
          .map((kind) => <span key={kind}><i className="is-dot" style={{ background: UPCOMING_COLOR[kind] }} />{UPCOMING_NAME[kind]}</span>)}
      </span>
      <div className="cycle-day house-day" aria-live="polite">
        <div className="cycle-day-head">
          <button type="button" className="cycle-day-step" onClick={() => setPicked(stop - 1)} disabled={stop === 0} aria-label="Fecha anterior"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg></button>
          <strong>{mark.date === upcoming.fromDate ? "Hoy" : dayMonthLabel(mark.date)}<small className="cycle-day-hint">Saldo previsto {m(mark.v)}</small></strong>
          <button type="button" className="cycle-day-step" onClick={() => setPicked(stop + 1)} disabled={stop === marks.length - 1} aria-label="Fecha siguiente"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg></button>
        </div>
        <ul className="house-list house-upcoming">
          {mark.rows.map((row) => <UpcomingRow key={row.id} row={row} today={upcoming.fromDate} members={members} currency={currency} color={colorOf(row.categoryId)} onOpenPartida={onOpenPartida} onOpenPerson={onOpenPerson} />)}
        </ul>
      </div>
      {hasBudget && <p className="house-quiet house-balance-note">Saldo estimado, sin los gastos de Presupuesto</p>}
    </section>
  );
}

const UPCOMING_COLOR: Record<HouseUpcomingRow["kind"], string> = { deposito: "var(--color-data-income)", pago: "var(--color-data-housing)", devolucion: "var(--color-data-leisure)" };
const UPCOMING_NAME: Record<HouseUpcomingRow["kind"], string> = { deposito: "Depósitos", pago: "Pagos", devolucion: "Devoluciones" };

/** Cuánto de la cuenta común está libre: el saldo menos lo que sale antes de que
 *  vuelva a entrar dinero. */
function HouseAvailableCard({ view, available, hasBudget, children, onOpenUpcoming }: { view: HouseCycle; available: HouseAvailable; hasBudget: boolean; children?: ReactNode; onOpenUpcoming?: () => void }) {
  const m = (minor: number) => money(minor, view.currency);
  const until = available.nextDepositOn;
  const over = available.availableMinor < 0;
  const stale = staleDays(view);
  const total = Math.max(available.balanceMinor, available.paymentsMinor + available.returnsMinor, 1);
  return (
    <section className="house-card house-available" aria-label="Disponible en la cuenta común">
      <header className="house-section-head">
        <h2>Disponible en la cuenta común</h2>
        {until && <span className="house-chip is-date"><KindIcon kind="fecha" />Hasta el {dayMonthLabel(until)}</span>}
      </header>
      <p className="house-mes-figure"><strong className={over ? "is-over" : undefined}><Cifra rueda="disponible" texto={`${over ? "−" : ""}${m(Math.abs(available.availableMinor))}`} /></strong></p>
      <Bar thick label={`Saldo de ${m(available.balanceMinor)}: ${m(available.paymentsMinor)} en pagos y ${m(available.returnsMinor)} en devoluciones pendientes`}
        segments={[
          { value: pct(Math.max(0, available.availableMinor), total), style: { background: UPCOMING_COLOR.deposito } },
          { value: pct(available.paymentsMinor, total), style: { background: UPCOMING_COLOR.pago } },
          { value: pct(available.returnsMinor, total), style: { background: UPCOMING_COLOR.devolucion } }
        ]} />
      <dl className="house-resta">
        <div><dt>Saldo{stale > 0 && <small>{stale} días sin movimientos</small>}</dt><dd>{m(available.balanceMinor)}</dd></div>
        <div><dt><i style={{ background: UPCOMING_COLOR.pago }} />Pagos pendientes</dt><dd>{available.paymentsMinor > 0 ? "−" : ""}{m(available.paymentsMinor)}</dd></div>
        <div><dt><i style={{ background: UPCOMING_COLOR.devolucion }} />Devoluciones pendientes</dt><dd>{available.returnsMinor > 0 ? "−" : ""}{m(available.returnsMinor)}</dd></div>
      </dl>
      {hasBudget && <p className="house-quiet house-balance-note">No descuenta los gastos de Presupuesto</p>}
      {children}
      <div className="house-card-actions">
        <a className="button-secondary" href="#cuentas/resumen">Actualizar saldo</a>
        {onOpenUpcoming && <button type="button" className="button-secondary" onClick={onOpenUpcoming} aria-haspopup="dialog">Ver pagos</button>}
      </div>
    </section>
  );
}

const CATEGORY_ROWS = 6;

/** En qué gasta la casa, con el ciclo anterior al mismo día si se registró entero. */
function HouseCategories({ doc, view }: { doc: ProfileDocument; view: HouseCycle }) {
  const reading = houseCategories(doc, view);
  if (reading.rows.length === 0) return null;
  const m = (minor: number) => money(minor, view.currency);
  const shown = reading.rows.length > CATEGORY_ROWS ? reading.rows.slice(0, CATEGORY_ROWS - 1) : reading.rows;
  const others = reading.rows.slice(shown.length);
  const top = Math.max(...reading.rows.flatMap((row) => [row.nowMinor, row.beforeMinor ?? 0]), 1);
  const rows = [
    ...shown.map((row) => {
      const category = doc.categories.find((entry) => entry.id === row.categoryId);
      return { key: row.categoryId, emoji: category?.emoji, name: category?.name ?? "Sin categoría", color: category ? subcategoryColor(category, doc.categoryGroups) : "var(--color-data-other)", now: row.nowMinor, before: row.beforeMinor };
    }),
    ...(others.length ? [{ key: "resto", emoji: undefined, name: "Otras subcategorías", color: "var(--color-data-other)", now: others.reduce((sum, row) => sum + row.nowMinor, 0), before: reading.previousKey ? others.reduce((sum, row) => sum + (row.beforeMinor ?? 0), 0) : undefined }] : [])
  ];
  return (
    <section className="house-categories" aria-label="Gasto por subcategoría">
      {reading.previousKey && <p className="house-quiet house-balance-note">Comparación con el ciclo anterior al día {view.day}</p>}
      <ul>
        {rows.map((row) => (
          <li key={row.key} style={{ "--partida": row.color } as CSSProperties}>
            <span className="house-glyph" aria-hidden="true"><Glifo emoji={row.emoji} fallback={<OtherIcon />} /></span>
            <span className="house-row-name">{row.name}</span>
            <strong>{m(row.now)}</strong>
            <span className="house-categories-bar" role="img" aria-label={`${pct(row.now, reading.totalMinor).toFixed(0)}% del gasto${row.before === undefined ? "" : `, ciclo anterior ${m(row.before)}`}`}>
              <i style={{ width: `${pct(row.now, top)}%` }} />
              {row.before !== undefined && row.before > 0 && <b style={{ left: `${pct(row.before, top)}%` }} />}
            </span>
            <small>{row.before === undefined ? `${pct(row.now, reading.totalMinor).toFixed(0)}%` : row.before === 0 ? "Sin gasto anterior" : `Anterior ${m(row.before)}`}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}
