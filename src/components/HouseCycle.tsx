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
import { useId, useState, type CSSProperties, type ReactNode } from "react";
import type { ProfileDocument } from "../data/model";
import { formatMoney, parseMoneyToMinor } from "../data/money";
import { dayMonthLabel, financialMonthLabel, monthLabelLong } from "../data/format";
import { financialMonthKeyOf, financialMonthRange, todayISO } from "../data/dates";
import type { CuotaCycle, CycleEvent, HouseCycle, Partida } from "../data/houseCycle";
import { displayCategories, displayTransactions } from "../state/display";
import { store } from "../state/useStore";
import { householdAgreementsOf } from "../data/selectors";
import { DetailSheet } from "./TaskPrimitives";
import { Toggle } from "./ProductPrimitives";
import { TransactionList } from "./TransactionList";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import { RuleForm } from "./Recurrences";
import { MemberAgreement } from "./HouseholdAgreements";
import { MemberAvatar, type HouseMember } from "./HouseholdHome";
import { Select } from "./Select";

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
        {clusters.map(({ events: group, at }) => {
          const first = group[0];
          const lastDay = Number(group.at(-1)!.date.slice(8, 10));
          const firstDay = Number(first.date.slice(8, 10));
          const done = group.every((event) => event.done);
          const tone = group.some((event) => event.tone === "person") ? "person" : first.tone;
          const style = group.find((event) => event.tone === "person")?.style ?? first.style;
          // Junto a «Hoy» el número no cabe: la marca de hoy ya dice dónde está.
          const nearToday = inside && Math.abs(at - now) < 7;
          return (
            <span key={first.key} className={`cycle-timeline-event ${done ? "is-done" : ""}`.trim()} data-tone={tone} style={{ left: `${at}%`, ...style }}>
              <b>{nearToday ? "\u00a0" : firstDay === lastDay ? firstDay : `${firstDay}–${lastDay}`}</b>
              <i>{done && <CheckIcon />}</i>
              <em>{group.map((event) => event.glyph ?? "•").join("")}</em>
            </span>
          );
        })}
        {!(inside && now > 92) && <span className="cycle-timeline-event is-end" style={{ left: "100%" }}><b>{endDay}</b><i /></span>}
      </div>
    </figure>
  );
}

/* ─────────────────────────────── piezas compartidas ─────────────────────────────── */

/** Una barra: lo lleno ya pasó, lo rayado falta, y la raya es «hoy». */
function Bar({ segments, rest, today, label, thick = false }: { segments: { value: number; style?: CSSProperties; className?: string }[]; rest?: boolean; today?: number; label: string; thick?: boolean }) {
  return (
    <span className={`house-bar ${thick ? "is-thick" : ""}`.trim()} role="img" aria-label={label}>
      {segments.map((segment, index) => <i key={index} className={segment.className} style={{ width: `${segment.value}%`, ...segment.style }} />)}
      {rest && <i className="is-due" />}
      {today != null && <b className="house-bar-today" style={{ left: `${today}%` }} />}
    </span>
  );
}

function PersonDot({ member, small = false }: { member?: HouseMember; small?: boolean }) {
  if (!member) return null;
  return <span className={`house-person ${small ? "is-small" : ""}`.trim()} style={personStyle(member.tone)}><MemberAvatar member={member} /></span>;
}

const memberOf = (members: HouseMember[], id?: string) => members.find((member) => member.id === id);
const peopleOf = (members: HouseMember[]) => new Map(members.map((member) => [member.id, member.you ? "Tú" : member.name]));

/* ─────────────────────────────────── 1 · Ciclo ─────────────────────────────────── */

export function HouseCycleHome({ doc, view, members, onOpenBudget, onOpenAportes, onAdd }: {
  doc: ProfileDocument; view: HouseCycle; members: HouseMember[];
  onOpenBudget: () => void; onOpenAportes: () => void; onAdd: () => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [outside, setOutside] = useState<string | null>(null);
  const m = (minor: number) => money(minor, view.currency);
  const partidas = view.partidas.filter((partida) => partida.included);
  const selected = view.partidas.find((partida) => partida.key === open);
  const timelineEvents: TimelineEvent[] = view.events.map((event, index) => ({
    key: `${event.kind}-${event.date}-${index}`,
    date: event.date,
    label: event.kind === "abono" ? "Abono a la cuenta común" : event.label,
    glyph: event.glyph,
    done: event.done,
    tone: event.kind === "abono" ? "person" : "category",
    style: event.kind === "abono" ? personStyle(memberOf(members, event.profileId)?.tone ?? 0) : undefined
  }));

  return (
    <div className="domain-view house-cycle" id="household-panel" role="tabpanel" aria-label="Ciclo de la casa">
      <section className="house-card house-card-timeline">
        <CycleTimeline startDate={view.range.startDate} endDate={view.range.endDate} today={view.today} days={view.days}
          events={timelineEvents} label={`Ciclo del ${financialMonthLabel(view.cycle, doc.preferences.startDayOfMonth ?? 1)}`} />
      </section>

      {partidas.length > 0 && <NeedCard view={view} members={members} partidas={partidas} cycleName={monthLabelLong(view.cycle).split(" ")[0]} />}

      <AbonoCard view={view} members={members} onOpen={onOpenAportes} onSetup={onOpenBudget} />

      {partidas.length === 0 && view.plan.unplanned.length === 0 ? (
        <button type="button" className="house-card house-empty" onClick={onOpenBudget}>
          <strong>Arma el presupuesto del ciclo</strong>
          <span>Alquiler, comida, servicios: de ahí sale el abono de cada uno.</span>
        </button>
      ) : (
        <>
          {/* Tres cosas distintas, tres grupos (Gonzalo, 2026-09-26): lo que se
              va gastando, lo que se paga en un día, y lo que pasó este mes sin
              estar previsto. */}
          {KIND_ORDER.map((kind) => {
            const rows = partidas.filter((partida) => partida.kind === kind);
            if (rows.length === 0) return null;
            const planned = rows.reduce((sum, partida) => sum + partida.plannedMinor, 0);
            const figure = kind === "bolsa"
              ? <>{m(rows.reduce((sum, partida) => sum + Math.max(0, partida.remainingMinor), 0))} <small>quedan de {m(planned)}</small></>
              : kind === "fecha"
                ? <>{m(rows.filter((partida) => partida.paid).reduce((sum, partida) => sum + partida.spentMinor, 0))} <small>pagado de {m(planned)}</small></>
                : <>{m(planned)}</>;
            return (
              <section key={kind} className="house-section" aria-label={KIND_LABEL[kind]}>
                <header className="house-section-head">
                  <h2><KindIcon kind={kind} />{KIND_LABEL[kind]}</h2>
                  <span className="house-figure">{figure}</span>
                </header>
                <ul className="house-card house-list">
                  {rows.map((partida) => (
                    <li key={partida.key}>
                      <PartidaRow partida={partida} members={members} currency={view.currency} onOpen={() => setOpen(partida.key)} />
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          {view.plan.unplanned.length > 0 && (
            <section className="house-section" aria-label="Otros gastos del ciclo">
              <header className="house-section-head">
                <h2><OtherIcon />Otros gastos del ciclo</h2>
                <span className="house-figure">{m(view.unplannedMinor)}</span>
              </header>
              <ul className="house-card house-list">
                {view.plan.unplanned.map((row) => {
                  const movement = doc.movements.find((candidate) => candidate.id === row.movementId);
                  const payer = movement?.kind === "expense" ? memberOf(members, movement.paidBy) : undefined;
                  const glyph = row.categoryId ? doc.categories.find((c) => c.id === row.categoryId)?.emoji : undefined;
                  return (
                    <li key={row.movementId}>
                      <button type="button" className="house-row" data-kind="otro" onClick={() => setOutside(row.movementId)} aria-haspopup="dialog">
                        <span className="house-glyph" aria-hidden="true">{glyph ?? <OtherIcon />}</span>
                        <span className="house-row-name">{row.label}</span>
                        <span className="house-row-figure"><strong>{m(row.amountMinor)}</strong></span>
                        <span className="house-row-meta"><span className="house-chip">{dayMonthLabel(row.date)}{payer && <PersonDot member={payer} small />}</span></span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}

      <DetailSheet open={Boolean(selected)} title={selected?.label ?? ""} onClose={() => setOpen(null)}>
        {selected && <PartidaDetail doc={doc} partida={selected} view={view} members={members} onAdd={() => { setOpen(null); onAdd(); }} />}
      </DetailSheet>

      <DetailSheet open={Boolean(outside)} title="Otro gasto del ciclo" onClose={() => setOutside(null)}>
        <TransactionList
          transactions={displayTransactions(doc).filter((t) => t.id === outside)}
          people={peopleOf(members)} categories={displayCategories(doc)} emptyLabel="Sin gasto" showDate />
      </DetailSheet>
    </div>
  );
}

function AbonoCard({ view, members, onOpen, onSetup }: { view: HouseCycle; members: HouseMember[]; onOpen: () => void; onSetup: () => void }) {
  const m = (minor: number) => money(minor, view.currency);
  const due = view.members.map((row) => row.dueOn).filter(Boolean).sort()[0];
  const daysAway = due ? Math.round((Date.parse(`${due}T12:00:00`) - Date.parse(`${view.today}T12:00:00`)) / 86_400_000) : undefined;
  const share = view.members[0]?.shareMinor ?? 0;
  const even = view.members.every((row) => row.shareMinor === share);
  if (!due && view.targetMinor === 0) return null;
  return (
    <button type="button" className="house-card house-abono" onClick={due ? onOpen : onSetup}>
      <span className="house-abono-head">
        <span className={`house-chip is-date ${due ? "" : "is-estimate"}`.trim()}><KindIcon kind="fecha" />{due ? dayMonthLabel(due) : "Día del abono"}</span>
        {due && <span className="house-eyebrow">{`Abono · ${daysAway === 0 ? "hoy" : daysAway != null && daysAway > 0 ? `en ${daysAway} ${daysAway === 1 ? "día" : "días"}` : "pasó"}`}</span>}
        {even && share > 0 && <span className="house-eyebrow is-end">Parte {m(share)}</span>}
      </span>
      {view.members.map((row) => {
        const member = memberOf(members, row.profileId);
        const settled = row.advancedMinor + row.depositedMinor - row.returnedMinor;
        return (
          <span key={row.profileId} className="house-abono-row" style={personStyle(member?.tone)}>
            <PersonDot member={member} />
            <span className="house-abono-bar">
              <Bar thick label={`${member?.name ?? "Integrante"}: puso ${m(settled)} de ${m(row.shareMinor)}; falta ${m(row.toDepositMinor)}`}
                segments={[
                  { value: pct(row.advancedMinor - row.returnedMinor, row.shareMinor), className: "is-person-soft" },
                  { value: pct(row.depositedMinor, row.shareMinor), className: "is-person" }
                ]} rest={row.toDepositMinor > 0} />
              {(row.advancedMinor > 0 || row.depositedMinor > 0) && (
                <small>{row.advancedMinor > 0 && <><b>{m(row.advancedMinor)}</b> de su bolsillo</>}{row.advancedMinor > 0 && row.depositedMinor > 0 && " · "}{row.depositedMinor > 0 && <><b>{m(row.depositedMinor)}</b> depositado</>}</small>
              )}
            </span>
            <strong className={row.toDepositMinor === 0 ? "is-done" : undefined}>{row.toDepositMinor === 0 ? <><CheckIcon /> Al día</> : m(row.toDepositMinor)}</strong>
          </span>
        );
      })}
    </button>
  );
}

function PartidaRow({ partida, members, currency, onOpen }: { partida: Partida; members: HouseMember[]; currency: string; onOpen: () => void }) {
  const m = (minor: number) => money(minor, currency);
  const over = partida.kind === "bolsa" && partida.remainingMinor < 0;
  return (
    <button type="button" className="house-row" onClick={onOpen} aria-haspopup="dialog" data-kind={partida.kind}>
      <span className="house-glyph" aria-hidden="true">{partida.glyph ?? <KindIcon kind={partida.kind} />}</span>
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
          <Bar label={`${partida.label}: quedan ${m(Math.max(0, partida.remainingMinor))} de ${m(partida.plannedMinor)}`}
            segments={[{ value: pct(Math.max(0, partida.remainingMinor), partida.plannedMinor), className: "is-left" }]} />
        ) : partida.kind === "cuota" ? (
          <span className="house-chip"><KindIcon kind="cuota" />{partida.spread ? `${partida.spread.index} de ${partida.spread.count}` : "Cuota"}</span>
        ) : partida.paid ? (
          <span className="house-chip is-done"><CheckIcon />{partida.paidOn ? dayMonthLabel(partida.paidOn) : "Pagado"}{partida.payers.map((id) => <PersonDot key={id} member={memberOf(members, id)} small />)}</span>
        ) : (
          <span className={`house-chip is-date ${partida.estimated ? "is-estimate" : ""}`.trim()}><KindIcon kind="fecha" />{partida.dueOn ? dayMonthLabel(partida.dueOn) : "Sin fecha"}</span>
        )}
      </span>
    </button>
  );
}

function Ring({ value, over = false, children }: { value: number; over?: boolean; children: ReactNode }) {
  return (
    <div className="house-ring">
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r="15.9" pathLength={100} className="house-ring-track" />
        <circle cx="18" cy="18" r="15.9" pathLength={100} className={`house-ring-value ${over ? "is-over" : ""}`.trim()} strokeDasharray={`${Math.min(100, value)} 100`} />
      </svg>
      <div className="house-ring-center">{children}</div>
    </div>
  );
}

function PartidaDetail({ doc, partida, view, members, onAdd }: { doc: ProfileDocument; partida: Partida; view: HouseCycle; members: HouseMember[]; onAdd: () => void }) {
  const m = (minor: number) => money(minor, view.currency);
  const daysLeft = Math.max(1, view.days - view.day + 1);
  const categories = displayCategories(doc);
  const group = partida.categoryId ? doc.categories.find((c) => c.id === partida.categoryId)?.groupId : undefined;
  const covered = partida.kind === "bolsa" && group
    ? doc.categories.filter((c) => c.deletedAt == null && c.groupId === group)
    : doc.categories.filter((c) => c.id === partida.categoryId);
  return (
    <section className="house-detail">
      <span className="house-chip"><KindIcon kind={partida.kind} />{KIND_LABEL[partida.kind]}{partida.estimated ? " · estimado" : ""}</span>
      {partida.kind === "bolsa" ? (
        <>
          <Ring value={partida.plannedMinor > 0 ? (Math.max(0, partida.remainingMinor) / partida.plannedMinor) * 100 : 0} over={partida.remainingMinor < 0}>
            <strong>{m(Math.abs(partida.remainingMinor))}</strong>
            <small>{partida.remainingMinor < 0 ? "pasado de" : "quedan de"} {m(partida.plannedMinor)}</small>
          </Ring>
          <dl className="house-pair">
            <div><dt>Por día</dt><dd>{m(Math.max(0, Math.floor(partida.remainingMinor / daysLeft)))}</dd></div>
            <div><dt>Días</dt><dd>{daysLeft}</dd></div>
          </dl>
        </>
      ) : (
        <dl className="house-pair">
          <div><dt>{partida.paid ? "Pagado" : partida.estimated ? "Estimado" : "Monto"}</dt><dd>{m(partida.paid ? partida.spentMinor : partida.plannedMinor)}</dd></div>
          <div><dt>{partida.paid ? "El" : "Vence"}</dt><dd>{partida.paid && partida.paidOn ? dayMonthLabel(partida.paidOn) : partida.dueOn ? dayMonthLabel(partida.dueOn) : "—"}</dd></div>
        </dl>
      )}
      {covered.length > 0 && (
        <ul className="house-chips" aria-label="Categorías que cuenta">
          {covered.map((c) => <li key={c.id} className="house-chip">{c.emoji ? `${c.emoji} ` : ""}{c.name}</li>)}
        </ul>
      )}
      <TransactionList
        transactions={displayTransactions(doc).filter((t) => partida.movementIds.includes(t.id))}
        people={peopleOf(members)} categories={categories} emptyLabel="Sin gastos todavía" emptyDetail="Lo que se registre en esta partida aparece aquí, con quién lo pagó." showDate />
      {partida.payers.length > 0 && (
        <p className="house-payers">{partida.payers.map((id) => <PersonDot key={id} member={memberOf(members, id)} small />)}</p>
      )}
      <div className="house-actions">
        <button type="button" className="button-primary" onClick={onAdd}>Registrar gasto</button>
      </div>
    </section>
  );
}

/* ─────────────────────────────── 3 · Presupuesto ─────────────────────────────── */

export function HouseBudget({ doc, view, cuotas, members, onOpenCategories }: {
  doc: ProfileDocument; view: HouseCycle; cuotas: CuotaCycle[]; members: HouseMember[]; onOpenCategories: () => void;
}) {
  const [tab, setTab] = useState<"partidas" | "cuotas">("partidas");
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [split, setSplit] = useState(false);
  const m = (minor: number) => money(minor, view.currency);
  const groups: Partida["kind"][] = ["bolsa", "fecha", "cuota"];
  const selected = view.partidas.find((partida) => partida.key === editing);
  // El acuerdo vigente, venga del arreglo nuevo o del campo viejo de preferencias.
  const capped = householdAgreementsOf(doc).some((entry) => entry.capMinor != null && members.some((member) => member.id === entry.profileId));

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
            <span className="house-total-head"><span className="house-eyebrow">{view.plannedMinor > 0 ? "Total del ciclo" : "Gastado, sin presupuesto"}</span><strong>{m(view.targetMinor)}</strong></span>
            <Bar thick label={view.members.map((row) => `${memberOf(members, row.profileId)?.name ?? "Integrante"}: ${m(row.shareMinor)}`).join(", ")}
              segments={view.members.map((row) => ({ value: pct(row.shareMinor, view.targetMinor), className: "is-person", style: personStyle(memberOf(members, row.profileId)?.tone) }))} />
            <span className="house-total-split">
              {view.members.map((row) => (
                <span key={row.profileId} style={personStyle(memberOf(members, row.profileId)?.tone)}><PersonDot member={memberOf(members, row.profileId)} small /><b>{m(row.shareMinor)}</b></span>
              ))}
              <span className="house-chip">{capped ? "Con tope" : "½ · ½"}</span>
            </span>
          </button>
          {groups.map((kind) => {
            const rows = view.partidas.filter((partida) => partida.kind === kind);
            if (kind === "cuota" && rows.length === 0) return null;
            const total = rows.filter((partida) => partida.included).reduce((sum, partida) => sum + partida.plannedMinor, 0);
            return (
              <section key={kind} className="house-section" aria-label={KIND_LABEL[kind]}>
                <header className="house-section-head">
                  <h2><KindIcon kind={kind} />{KIND_LABEL[kind]}</h2>
                  <span className="house-figure">{m(total)}</span>
                </header>
                {rows.length === 0 ? (
                  <button type="button" className="house-card house-empty is-small" onClick={() => setAdding(true)} aria-haspopup="dialog">
                    <span>+ {kind === "bolsa" ? "Comida, arena, limpieza" : "Alquiler, luz, agua"}</span>
                  </button>
                ) : (
                  <ul className="house-card house-list">
                    {rows.map((partida) => (
                      <li key={partida.key} className="house-budget-row" data-included={partida.included}>
                        <button type="button" className="house-row" onClick={() => setEditing(partida.key)} aria-haspopup="dialog" disabled={partida.kind === "cuota"}>
                          <span className="house-glyph" aria-hidden="true">{partida.glyph ?? <KindIcon kind={partida.kind} />}</span>
                          <span className="house-row-name">{partida.label}
                            <small>{partida.kind === "fecha" ? (partida.dueOn ? `Día ${Number(partida.dueOn.slice(8, 10))}` : "Sin día") : partida.kind === "cuota" && partida.spread ? `${partida.spread.index} de ${partida.spread.count}` : null}</small>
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
            <button type="button" className="pill-button primary" onClick={() => setAdding(true)} aria-haspopup="dialog">+ Nueva partida</button>
            <button type="button" className="pill-button" onClick={onOpenCategories}>Categorías</button>
          </div>

        </>
      ) : (
        <HouseCuotas doc={doc} cuotas={cuotas} members={members} currency={view.currency} />
      )}

      <DetailSheet open={Boolean(selected)} title={selected?.label ?? ""} onClose={() => setEditing(null)}>
        {selected && <PartidaEditor doc={doc} partida={selected} cycle={view.cycle} currency={view.currency} onDone={() => setEditing(null)} />}
      </DetailSheet>
      <DetailSheet open={adding} title="Nueva partida" onClose={() => setAdding(false)}>
        <RuleForm doc={doc} type="expense" onDone={() => setAdding(false)} />
      </DetailSheet>
      <DetailSheet open={split} title="Reparto" onClose={() => setSplit(false)}>
        <HouseSplit doc={doc} members={members} currency={view.currency} />
      </DetailSheet>
    </div>
  );
}

function PartidaEditor({ doc, partida, cycle, currency, onDone }: { doc: ProfileDocument; partida: Partida; cycle: string; currency: string; onDone: () => void }) {
  const [amount, setAmount] = useState((partida.plannedMinor / 100).toFixed(2));
  const [error, setError] = useState<string>();
  const [full, setFull] = useState(false);
  const formId = useId();
  const rule = partida.line.ruleId ? doc.recurringRules.find((r) => r.id === partida.line.ruleId) : undefined;
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minor = parseMoneyToMinor(amount, currency);
    if (minor == null || minor < 0) { setError("Escribe un monto válido."); focusFirstInvalid(event.currentTarget); return; }
    if (!store.setPlanLine({ id: partida.line.lineId, cycle, ruleId: partida.line.ruleId, label: partida.label, categoryId: partida.categoryId, plannedMinor: minor, included: partida.included })) {
      setError(store.getSnapshot().notice?.message ?? "No se pudo guardar."); return;
    }
    onDone();
  };
  if (full && rule) return <RuleForm doc={doc} type="expense" rule={rule} onDone={onDone} />;
  return (
    <section className="house-detail">
      <form className="panel-form" onSubmit={submit}>
        <label className={`field ${error ? "is-error" : ""}`}>
          <span>Monto de este ciclo</span>
          <span className="input-affix"><b>{currency === "USD" ? "$" : "S/"}</b><input autoFocus inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); setError(undefined); }} aria-invalid={Boolean(error)} aria-describedby={error ? `${formId}-error` : undefined} /></span>
          <FieldError id={`${formId}-error`}>{error}</FieldError>
        </label>
        <button className="button-primary" type="submit">Guardar</button>
      </form>
      {rule && (
        <button type="button" className="house-row is-link" onClick={() => setFull(true)}>
          <span className="house-glyph" aria-hidden="true"><KindIcon kind={partida.kind} /></span>
          <span className="house-row-name">Tipo, día y categoría<small>{KIND_LABEL[partida.kind]}{partida.estimated ? " · estimado" : ""}</small></span>
          <span className="house-row-figure" aria-hidden="true">›</span>
        </button>
      )}
    </section>
  );
}

function HouseSplit({ doc, members, currency }: { doc: ProfileDocument; members: HouseMember[]; currency: string }) {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const current = financialMonthKeyOf(todayISO(), startDay);
  const range = financialMonthRange(current, startDay);
  return (
    <section className="house-detail">
      <label className="field">
        <span>El ciclo abre el día</span>
        <Select value={String(startDay)} onChange={(value) => store.setPreference("startDayOfMonth", Number(value))} ariaLabel="Día en que abre el ciclo de la casa"
          options={Array.from({ length: 31 }, (_, index) => ({ value: String(index + 1), label: `Día ${index + 1}` }))} />
        <small className="field-hint">Este ciclo: {dayMonthLabel(range.startDate)} – {dayMonthLabel(range.endDate)}</small>
      </label>
      <ul className="task-row-list house-split-list">
        {members.map((member) => <MemberAgreement key={member.id} doc={doc} member={member} currency={currency} />)}
      </ul>
    </section>
  );
}

/* ──────────────────────────────────── cuotas ──────────────────────────────────── */

function HouseCuotas({ doc, cuotas, members, currency }: { doc: ProfileDocument; cuotas: CuotaCycle[]; members: HouseMember[]; currency: string }) {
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
  const monthShort = (cycle: string) => new Intl.DateTimeFormat("es-PE", { month: "short" }).format(new Date(`${financialMonthRange(cycle, startDay).endDate}T12:00:00`)).replace(".", "");
  const over = cuotas.filter((c) => cap != null && c.totalMinor > cap).length;
  const any = cuotas.some((c) => c.totalMinor > 0);
  return (
    <>
      {any && <section className="house-card house-cuotas-chart">
        <header className="house-section-head">
          <span className="house-eyebrow">Cuotas por ciclo</span>
          {cap != null && <span className={`house-chip ${over ? "is-over" : "is-done"}`.trim()}>{over ? `${over} sobre el tope` : <><CheckIcon /> Bajo el tope</>}</span>}
        </header>
        <div className="house-chart" role="img" aria-label={cuotas.map((c) => `${monthShort(c.cycle)}: ${m(c.totalMinor)}`).join(", ")}>
          {cap != null && <span className="house-chart-cap" style={{ bottom: `${pct(cap, top)}%` }}><b>Tope {m(cap)}</b></span>}
          {cuotas.map((c) => (
            <span key={c.cycle} className="house-chart-col">
              <small>{c.totalMinor > 0 ? m(c.totalMinor).replace(/\.00$/, "") : "0"}</small>
              <i className={cap != null && c.totalMinor > cap ? "is-over" : c.totalMinor === 0 ? "is-zero" : undefined} style={{ height: `${pct(c.totalMinor, top)}%` }} />
              <em>{monthShort(c.cycle)}</em>
            </span>
          ))}
        </div>
      </section>}

      {items.size > 0 ? (
        <ul className="house-card house-list">
          {[...items.values()].map((item) => (
            <li key={item.movementId} className="house-row is-static">
              <span className="house-glyph" aria-hidden="true"><KindIcon kind="cuota" /></span>
              <span className="house-row-name">{item.label}<small><PersonDot member={memberOf(members, item.payerProfileId)} small /> {item.count} cuotas</small></span>
              <span className="house-row-figure"><strong>{m(item.amountMinor)}</strong><small>× {item.count}</small></span>
              <span className="house-row-meta house-cuota-steps" aria-hidden="true">
                {Array.from({ length: item.count }, (_, index) => <i key={index} className={index < item.index - 1 ? "is-done" : undefined} />)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="house-quiet">Sin cuotas en los próximos {cuotas.length} ciclos.</p>
      )}

      <button type="button" className="house-card house-row" onClick={() => setCapOpen(true)} aria-haspopup="dialog">
        <span className="house-glyph" aria-hidden="true"><KindIcon kind="cuota" /></span>
        <span className="house-row-name">Tope de cuotas</span>
        <span className="house-row-figure"><strong>{cap != null ? m(cap) : "Sin tope"}</strong></span>
      </button>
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
    if (value.trim() && (minor == null || minor < 0)) { setError("Escribe un monto válido, o déjalo vacío si no hay tope."); focusFirstInvalid(event.currentTarget); return; }
    store.setPreference("householdCuotaCapMinor", minor ?? undefined);
    onDone();
  };
  return (
    <form className="panel-form house-detail" onSubmit={submit}>
      <label className={`field ${error ? "is-error" : ""}`}>
        <span>Máximo en cuotas por ciclo</span>
        <span className="input-affix"><b>{currency === "USD" ? "$" : "S/"}</b><input autoFocus inputMode="decimal" value={value} placeholder="sin tope" onChange={(event) => { setValue(event.target.value); setError(undefined); }} aria-invalid={Boolean(error)} aria-describedby={error ? `${formId}-error` : undefined} /></span>
        <FieldError id={`${formId}-error`}>{error}</FieldError>
      </label>
      <button className="button-primary" type="submit">Guardar</button>
    </form>
  );
}

/* ──────────────────────────────────── 4 · Aportes ──────────────────────────────────── */

export function HouseAportes({ view, members, contributions, unassigned, onRegister, onReturned }: {
  view: HouseCycle; members: HouseMember[];
  contributions: Array<{ movementId: string; profileId: string; date: string; amountMinor: number }>;
  unassigned: Array<{ id: string; amountMinor: number; date: string }>;
  onRegister: () => void; onReturned?: () => void;
}) {
  const [declaring, setDeclaring] = useState<string | null>(null);
  const m = (minor: number) => money(minor, view.currency);
  const item = unassigned.find((entry) => entry.id === declaring);
  const due = view.members.map((row) => row.dueOn).filter(Boolean).sort()[0];
  const share = view.members[0]?.shareMinor ?? 0;
  const even = view.members.every((row) => row.shareMinor === share);
  return (
    <div className="domain-view house-aportes" id="household-panel" role="tabpanel" aria-label="Aportes de la casa">
      <div className="house-tiles">
        <div className="house-tile">
          <span className="house-eyebrow">Cuenta común</span>
          <strong>{m(view.commonBalanceMinor)}</strong>
        </div>
        <div className="house-tile">
          <span className="house-eyebrow">Fondo de la casa</span>
          <strong>{m(view.fundMinor)}</strong>
        </div>
      </div>

      <section className="house-card house-aporte">
        <header className="house-section-head">
          <span className="house-eyebrow">Aporte del ciclo{due ? ` · abono ${dayMonthLabel(due)}` : ""}</span>
          {even && share > 0 && <span className="house-eyebrow">Parte {m(share)} c/u</span>}
        </header>
        {view.members.map((row) => {
          const member = memberOf(members, row.profileId);
          const put = row.advancedMinor - row.returnedMinor + row.depositedMinor;
          return (
            <div key={row.profileId} className="house-aporte-row" style={personStyle(member?.tone)}>
              <span className="house-aporte-who"><PersonDot member={member} /><strong>{member?.name ?? "Integrante"}</strong><b>{m(put)}</b></span>
              <Bar thick label={`${member?.name ?? "Integrante"}: puso ${m(row.advancedMinor)} de su bolsillo y depositó ${m(row.depositedMinor)}, de una parte de ${m(row.shareMinor)}`}
                segments={[
                  { value: pct(row.advancedMinor - row.returnedMinor, row.shareMinor), className: "is-person-soft" },
                  { value: pct(row.depositedMinor, row.shareMinor), className: "is-person" }
                ]} rest={row.toDepositMinor > 0} />
              <span className="house-legend">
                {row.advancedMinor > 0 && <span><i className="is-person-soft" />De su bolsillo {m(row.advancedMinor)}</span>}
                {row.depositedMinor > 0 && <span><i className="is-person" />Depositado {m(row.depositedMinor)}</span>}
                {row.toDepositMinor > 0 && <span><i className="is-due" />Falta {m(row.toDepositMinor)}</span>}
              </span>
            </div>
          );
        })}
      </section>

      {view.members.some((row) => row.dueOn) && (
        <section className="house-section" aria-label="A favor para el próximo abono">
          <header className="house-section-head"><h2>A favor para el próximo abono</h2></header>
          <ul className="house-card house-list">
            {view.members.map((row) => {
              const member = memberOf(members, row.profileId);
              return (
                <li key={row.profileId} className="house-row is-static" style={personStyle(member?.tone)}>
                  <PersonDot member={member} />
                  <span className="house-row-name">{member?.name ?? "Integrante"}<small>{row.dueOn ? `Desde el ${dayMonthLabel(row.dueOn)}` : ""}</small></span>
                  <span className="house-row-figure"><strong>{m(row.nextCreditMinor)}</strong></span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {unassigned.length > 0 && (
        <section className="house-section" aria-label="Por declarar">
          <header className="house-section-head"><h2>¿De quién fue?</h2></header>
          <ul className="house-card house-list">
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
        <section className="house-section" aria-label="Abonos del ciclo">
          <header className="house-section-head"><h2>Abonos del ciclo</h2></header>
          <ul className="house-card house-list">
            {contributions.map((entry) => {
              const member = memberOf(members, entry.profileId);
              return (
                <li key={entry.movementId} className="house-row is-static" style={personStyle(member?.tone)}>
                  <PersonDot member={member} />
                  <span className="house-row-name">{member?.name ?? "Integrante"}<small>{dayMonthLabel(entry.date)}</small></span>
                  <span className="house-row-figure"><strong>{m(entry.amountMinor)}</strong></span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="house-actions is-split">
        <button type="button" className="button-primary" onClick={onRegister}>Registrar abono</button>
        {onReturned && <button type="button" className="button-secondary" onClick={onReturned}>La casa me devolvió</button>}
      </div>

      <DetailSheet open={Boolean(item)} title="¿De quién fue este ingreso?" onClose={() => setDeclaring(null)}>
        {item && (
          <nav className="action-list house-detail" aria-label="Elegir integrante">
            <p className="house-figure">{m(item.amountMinor)} · {dayMonthLabel(item.date)}</p>
            {members.map((member) => (
              <button key={member.id} type="button" className="drawer-row"
                onClick={() => { if (store.reclassifyHouseIncomeAsContribution({ movementId: item.id, fromProfileId: member.id })) setDeclaring(null); }}>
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

export type { CycleEvent };

/* Cuenta común › la cuenta de la casa (Gonzalo, 2026-09-26: «la cuenta común
 * no tiene información visual»). Era un «S/ 0.00 · pertenece a sus
 * integrantes», un botón grande para crear cuentas que la casa no necesita, la
 * caja con un aviso rojo que no le toca, y seis gráficos en cero. Ahora habla
 * de LA cuenta: cuánto hay, qué entró y qué salió en el ciclo, qué viene, y
 * sus últimos movimientos con quién los hizo. La caja se dice en una línea:
 * por ahí pasa lo que cada uno paga de su bolsillo, y siempre vuelve a cero.
 * Lo que puso cada integrante vive en Aportes, y no se repite aquí. */
export function HouseAccount({ doc, view, members, onMove, onAddAccount, onOpenAccount, onOpenMovements, onOpenAportes }: {
  doc: ProfileDocument; view: HouseCycle; members: HouseMember[];
  onMove?: () => void; onAddAccount: () => void; onOpenAccount: (id: string) => void; onOpenMovements: () => void; onOpenAportes: () => void;
}) {
  const m = (minor: number) => money(minor, view.currency);
  const live = doc.accounts.filter((account) => account.deletedAt == null && !account.archived);
  const common = live.find((account) => account.liquidity !== "caja");
  const caja = live.find((account) => account.liquidity === "caja");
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
  const expected = view.members.reduce((sum, row) => sum + Math.max(0, row.toDepositMinor), 0);
  const due = view.members.map((row) => row.dueOn).filter((date): date is string => Boolean(date)).sort()[0];
  const scale = Math.max(inMinor + expected, outMinor, 1);
  // Lo último de la cuenta y de la caja, sin la pierna espejo de un adelanto.
  const recent = doc.movements
    .filter((movement) => movement.deletedAt == null && (touches(movement, common?.id) || (movement.kind === "expense" && touches(movement, caja?.id))))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    .slice(0, 6);
  const categoryName = new Map(doc.categories.map((category) => [category.id, category]));

  if (!common) return (
    <div className="domain-view house-account" id="accounts-panel" aria-label="La cuenta de la casa">
      <section className="house-card house-account-empty">
        <span className="house-glyph" aria-hidden="true">🏦</span>
        <strong>La casa aún no tiene cuenta común</strong>
        <span>Es donde entran los aportes y de donde salen los pagos de la casa.</span>
        <button id="new-account" type="button" className="button-primary" onClick={onAddAccount} aria-haspopup="dialog">Nueva cuenta</button>
      </section>
    </div>
  );

  return (
    <div className="domain-view house-account" id="accounts-panel" aria-label="La cuenta de la casa">
      <section className="house-card house-account-hero">
        <button type="button" className="house-account-head" onClick={() => common && onOpenAccount(common.id)} disabled={!common} aria-haspopup="dialog">
          <span className="house-eyebrow">{common ? `${common.name}${common.bankName ? ` · ${common.bankName}` : ""}` : "Cuenta común"}</span>
          <strong>{m(view.commonBalanceMinor)}</strong>
          <small>saldo hoy</small>
        </button>
        <div className="house-account-flow" role="img" aria-label={`En el ciclo entró ${m(inMinor)}${expected > 0 ? ` y faltan entrar ${m(expected)}` : ""}; salió ${m(outMinor)}.`}>
          <span className="house-account-flow-row">
            <span>Entró</span>
            <span className="house-bar is-thick">
              <i style={{ width: `${pct(inMinor, scale)}%`, background: "var(--color-data-income)" }} />
              {expected > 0 && <i className="is-due" style={{ width: `${pct(expected, scale)}%` }} />}
            </span>
            <b>{m(inMinor)}</b>
          </span>
          <span className="house-account-flow-row">
            <span>Salió</span>
            <span className="house-bar is-thick"><i style={{ width: `${pct(outMinor, scale)}%`, background: "var(--color-data-outflow)" }} /></span>
            <b>{m(outMinor)}</b>
          </span>
          <span className={`house-account-net ${inMinor - outMinor >= 0 ? "is-in" : "is-out"}`}><span>Neto del ciclo</span><b>{inMinor - outMinor >= 0 ? "+" : "−"}{m(Math.abs(inMinor - outMinor))}</b></span>
        </div>
        <span className="house-legend">
          <span><i style={{ background: "var(--color-data-income)" }} />Entró en el ciclo</span>
          {expected > 0 && <span><i className="is-due" />Falta entrar {m(expected)}{due ? ` · abono ${dayMonthLabel(due)}` : ""}</span>}
          <span><i style={{ background: "var(--color-data-outflow)" }} />Salió</span>
        </span>
        <div className="house-actions">
          <button type="button" className="button-secondary" onClick={onOpenAportes}>Ver aportes</button>
          {onMove && <button type="button" className="button-secondary" onClick={onMove} aria-haspopup="dialog">Mover dinero</button>}
        </div>
      </section>

      <section className="house-section" aria-label="Movimientos de la cuenta">
        <header className="house-section-head"><h2>Movimientos de la cuenta</h2><button type="button" className="panel-link" onClick={onOpenMovements}>Ver todos</button></header>
        {recent.length ? (
          <ul className="house-card house-list">
            {recent.map((movement) => {
              const incoming = movement.kind === "income" || (movement.kind === "transfer" && movement.to.kind === "account" && movement.to.id === common?.id);
              const pocket = movement.kind === "expense" && movement.accountId === caja?.id;
              // Un aporte es una transferencia desde el libro de quien lo puso.
              const who = memberOf(members, movement.kind === "expense" ? movement.paidBy : movement.kind === "transfer" ? movement.from.profileId : undefined);
              const category = movement.kind === "expense" ? categoryName.get(movement.categoryId) : undefined;
              const label = movement.note?.trim() || (incoming ? "Ingreso a la cuenta" : category?.name ?? "Movimiento");
              return (
                <li key={movement.id} className="house-row is-static" style={personStyle(who?.tone)} title={who ? `${pocket ? "Pagó" : "Movió"} ${who.name}` : undefined}>
                  {who ? <PersonDot member={who} /> : <span className="house-glyph" aria-hidden="true">{category?.emoji ?? (incoming ? "↘" : "↗")}</span>}
                  <span className="house-row-name">{label}<small>{[dayMonthLabel(movement.date), pocket ? "de su bolsillo" : null, category?.name && category.name !== label ? category.name : null].filter(Boolean).join(" · ")}</small></span>
                  <span className="house-row-figure"><strong className={incoming ? "is-in" : undefined}>{incoming ? "+" : "−"}{m(movement.amountMinor)}</strong></span>
                </li>
              );
            })}
          </ul>
        ) : <p className="house-quiet">Todavía no hay movimientos en la cuenta.</p>}
      </section>

      {caja && (
        <button type="button" className="house-card house-account-caja" onClick={() => onOpenAccount(caja.id)} aria-haspopup="dialog">
          <span className="house-glyph" aria-hidden="true">👛</span>
          <span className="house-row-name">{caja.name}<small>Lo que cada uno paga de su bolsillo pasa por aquí y se descuenta de su abono; siempre vuelve a cero.</small></span>
          <span className="plan-group-chev" aria-hidden="true">›</span>
        </button>
      )}

      <div className="house-budget-tools"><button type="button" className="text-button" onClick={onAddAccount} aria-haspopup="dialog">Agregar otra cuenta</button></div>
    </div>
  );
}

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
  const due = view.members.map((row) => row.dueOn).filter((date): date is string => Boolean(date)).sort()[0];
  return (
    <div className="house-detail house-caja">
      <div className="house-tiles">
        {view.members.map((row) => {
          const member = memberOf(members, row.profileId);
          return (
            <div key={row.profileId} className="house-tile" style={personStyle(member?.tone)}>
              <span className="house-eyebrow"><PersonDot member={member} small /> {member?.name ?? "Integrante"}</span>
              <strong>{m(row.advancedMinor)}</strong>
              <small>de su bolsillo{due ? ` · se descuenta del abono del ${dayMonthLabel(due)}` : ""}</small>
            </div>
          );
        })}
      </div>
      <p className="house-quiet">Cada gasto pagado de su bolsillo entra y sale de la caja a la vez: por eso su saldo es siempre {m(0)}.</p>
      {paid.length ? (
        <ul className="house-card house-list">
          {paid.map((movement) => {
            const who = memberOf(members, movement.paidBy);
            const category = categories.get(movement.categoryId);
            return (
              <li key={movement.id} className="house-row is-static" style={personStyle(who?.tone)}>
                {who ? <PersonDot member={who} /> : <span className="house-glyph" aria-hidden="true">{category?.emoji ?? "•"}</span>}
                <span className="house-row-name">{movement.note?.trim() || category?.name || "Gasto de la casa"}<small>{[dayMonthLabel(movement.date), who ? `pagó ${who.name}` : null, category?.name,
                  // Repartido en cuotas: cuenta en esos ciclos, no en éste.
                  movement.householdSpread && movement.householdSpread.count > 1 ? `${movement.householdSpread.count} cuotas de ${m(Math.round(movement.amountMinor / movement.householdSpread.count))} desde ${monthLabelLong(movement.householdSpread.startCycle).split(" ")[0]}` : null].filter(Boolean).join(" · ")}</small></span>
                <span className="house-row-figure"><strong>{m(movement.refundOf ? -movement.amountMinor : movement.amountMinor)}</strong></span>
              </li>
            );
          })}
        </ul>
      ) : <p className="house-quiet">Nadie ha pagado nada de su bolsillo todavía.</p>}
    </div>
  );
}

/* Cuánto necesita la casa este ciclo (Gonzalo, 2026-09-26: «no se entiende
 * cuánto es el presupuesto de la casa este mes, no está clara la totalidad»).
 * El total va primero, partido en lo que se va gastando, lo que tiene fecha y
 * las cuotas —los mismos colores que sus secciones—, con lo ya gastado lleno y
 * lo pendiente rayado; debajo, cómo se cubre: la parte de cada uno. */
const KIND_COLOR: Record<Partida["kind"], string> = { bolsa: "var(--color-data-food)", fecha: "var(--color-data-housing)", cuota: "var(--color-data-transport)" };
function NeedCard({ view, members, partidas, cycleName }: { view: HouseCycle; members: HouseMember[]; partidas: Partida[]; cycleName: string }) {
  const m = (minor: number) => money(minor, view.currency);
  const byKind = KIND_ORDER.map((kind) => {
    const rows = partidas.filter((partida) => partida.kind === kind);
    return { kind, planned: rows.reduce((sum, partida) => sum + partida.plannedMinor, 0), spent: rows.reduce((sum, partida) => sum + Math.min(partida.spentMinor, partida.plannedMinor), 0) };
  }).filter((entry) => entry.planned > 0);
  const total = byKind.reduce((sum, entry) => sum + entry.planned, 0) + view.unplannedMinor;
  const spent = byKind.reduce((sum, entry) => sum + entry.spent, 0) + view.unplannedMinor;
  if (total <= 0) return null;
  return (
    <section className="house-card house-need" aria-label={`La casa necesita ${m(total)} en ${cycleName}`}>
      <span className="house-eyebrow">La casa necesita en {cycleName}</span>
      <div className="house-need-figure"><strong>{m(total)}</strong><span className="house-chip">{m(spent)} ya gastado</span></div>
      <span className="house-need-bar" role="img" aria-label={byKind.map((entry) => `${KIND_LABEL[entry.kind]} ${m(entry.planned)}, gastado ${m(entry.spent)}`).join("; ")}>
        {byKind.map((entry) => (
          <span key={entry.kind} className="house-need-seg" style={{ flexGrow: entry.planned, ["--seg" as string]: KIND_COLOR[entry.kind] } as CSSProperties}>
            <i style={{ width: `${pct(entry.spent, entry.planned)}%` }} />
          </span>
        ))}
        {view.unplannedMinor > 0 && <span className="house-need-seg is-other" style={{ flexGrow: view.unplannedMinor, ["--seg" as string]: "var(--color-data-other)" } as CSSProperties}><i style={{ width: "100%" }} /></span>}
      </span>
      <span className="house-legend">
        {byKind.map((entry) => <span key={entry.kind}><i style={{ background: KIND_COLOR[entry.kind] }} />{KIND_LABEL[entry.kind]} {m(entry.planned)}</span>)}
        {view.unplannedMinor > 0 && <span><i style={{ background: "var(--color-data-other)" }} />Otros {m(view.unplannedMinor)}</span>}
      </span>
      {view.members.length > 0 && (
        <div className="house-need-split">
          <span className="house-eyebrow">Se cubre con</span>
          <span className="house-need-people">
            {view.members.map((row) => {
              const member = memberOf(members, row.profileId);
              return <span key={row.profileId} className="house-chip" style={personStyle(member?.tone)}><PersonDot member={member} small /> {member?.name ?? "Integrante"} <b>{m(row.shareMinor)}</b></span>;
            })}
          </span>
        </div>
      )}
    </section>
  );
}
