/* La casa con el mismo lenguaje que el perfil personal (revamp F10).
 *
 * Resumen y Aportes eran fichas de cifras, párrafos que explicaban cada una y
 * botones grises desplegados en línea («Fue aporte de…» por cada integrante y
 * cada ingreso). Ahora: un bloque con su cifra y su referencia, LISTAS donde
 * lo comparable se compara, y cada fila abre su propia pantalla.
 *
 * La voz sigue siendo la de la casa: la plata compartida se cuenta como APORTE,
 * nunca como deuda entre ellos («falta aportar», no «debe»). */
import { useState } from "react";
import type { ProfileDocument } from "../data/model";
import { formatMoney, parseMoneyToMinor } from "../data/money";
import { dayMonthLabel } from "../data/format";
import { financialMonthRange, isWithinRange, todayISO } from "../data/dates";
import { categoryReading } from "../data/readings";
import type { HouseholdContributionDue, HouseholdFunding } from "../data/selectors";
import { displayCategories, displayTransactions } from "../state/display";
import { store } from "../state/useStore";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { Block, CategoryRow, DetailSheet, ProgressRow, type FigureReference } from "./TaskPrimitives";
import { TransactionList } from "./TransactionList";
import { FieldError } from "./FormFeedback";
import { IncomeVsExpenseReading, useReadingContext } from "./Readings";
import { IconOpen } from "../visual-kit/icons";
import { CycleClosePanel, type cycleClose } from "./HouseholdPlan";

type Member = { id: string; name: string };

const inCycle = (doc: ProfileDocument, monthKey: string, date: string) => isWithinRange(date, financialMonthRange(monthKey, doc.preferences.startDayOfMonth ?? 1));
const initials = (name: string) => name.trim().split(/\s+/).map((part) => part[0] ?? "").join("").slice(0, 2).toUpperCase() || "·";

export interface HouseholdDueRow { id: string; label: string; amountMinor: number; dueOn: string; overdue: boolean; daysAway: number; postable: boolean }
export interface HouseholdChannelRow { id: string; label: string; ownerName: string; pendingMinor: number; spentMinor: number }

export interface HouseholdSummaryProps {
  doc: ProfileDocument;
  monthKey: string;
  members: Member[];
  currency: string;
  costMinor: number;
  /** Lo gastado que ninguna partida del plan reclama. */
  unplannedMinor: number;
  fromCommonMinor: number;
  advancedMinor: number;
  unattributedMinor: number;
  fundMinor: number;
  funding: HouseholdFunding;
  deposits: HouseholdContributionDue[];
  contributions: Array<{ movementId: string; profileId: string; date: string; amountMinor: number }>;
  coverage?: { owedMinor: number; availableMinor: number; covered: boolean };
  /** Cómo cierra el ciclo: si sobra o falta (ver `cycleClose`). */
  close?: ReturnType<typeof cycleClose>;
  unassignedMinor: number;
  dues: HouseholdDueRow[];
  channels: HouseholdChannelRow[];
  onNavigateTab: (tab: string) => void;
  /** Registrar desde la casa: un gasto, o un aporte (el diálogo lo llama «Aporte»). */
  onAdd: (type: "income" | "expense") => void;
  /** Los aportes de un ciclo: son transferencias, y el gráfico los cuenta como entradas de la casa. */
  contributionsFor?: (monthKey: string) => Array<{ date: string; amountMinor: number }>;
  /** La regla de reparto dicha en palabras («Sin tope acordado: …»). */
  ruleLabel?: string;
}

/** «al día», «falta aportar S/ X» o «aportó S/ Y de más». */
const memberState = (row: HouseholdFunding["members"][number], m: (minor: number) => string) =>
  row.missingMinor > 0 ? `falta aportar ${m(row.missingMinor)}`
    : row.depositedMinor > row.dueMinor ? `aportó ${m(row.depositedMinor - row.dueMinor)} de más`
    : "al día";

export function HouseholdSummary(props: HouseholdSummaryProps) {
  const { doc, monthKey, members, currency, funding } = props;
  const m = (minor: number) => formatMoney(minor, currency);
  const today = todayISO();
  const nameOf = new Map(members.map((member) => [member.id, member.name]));
  const [costOpen, setCostOpen] = useState(false);
  const [memberOpen, setMemberOpen] = useState<string | null>(null);
  const [dueOpen, setDueOpen] = useState<string | null>(null);
  const [channelOpen, setChannelOpen] = useState<string | null>(null);
  const [categoryOpen, setCategoryOpen] = useState<string | null>(null);
  const categories = displayCategories(doc);
  const ctx = useReadingContext(doc, monthKey, currency, categories, true);

  const reference: FigureReference = funding.plannedMinor > 0
    ? funding.actualMinor > funding.plannedMinor
      ? { direction: "up", tone: "bad", text: `${m(funding.actualMinor - funding.plannedMinor)} por encima del plan de ${m(funding.plannedMinor)}` }
      : { direction: "flat", tone: "good", text: `de ${m(funding.plannedMinor)} planeados` }
    : { missing: "sin plan del ciclo: se reparte lo que costó" };

  const reading = categoryReading(doc, monthKey, "expense", currency, today);
  const scale = Math.max(1, ...reading.rows.map((row) => Math.max(row.amountMinor, row.budgetMinor ?? 0)));
  const byId = new Map(categories.map((category) => [category.id, category]));
  const activeRows = reading.rows.filter((row) => row.amountMinor > 0 || (row.budgetMinor ?? 0) > 0);

  const payRows = [
    ...props.dues.map((due) => ({ key: `due:${due.id}`, date: due.dueOn, label: due.label, detail: due.overdue ? "vencido, sin registrar" : due.daysAway === 0 ? "vence hoy" : `en ${due.daysAway} ${due.daysAway === 1 ? "día" : "días"}`, amountMinor: due.amountMinor, late: due.overdue, open: () => setDueOpen(due.id) })),
    ...props.channels.filter((channel) => channel.pendingMinor > 0).map((channel) => ({ key: `card:${channel.id}`, date: "", label: channel.label, detail: `tarjeta de ${channel.ownerName}`, amountMinor: channel.pendingMinor, late: false, open: () => setChannelOpen(channel.id) }))
  ];

  const selectedMember = funding.members.find((row) => row.profileId === memberOpen);
  const selectedDue = props.dues.find((due) => due.id === dueOpen);
  const selectedChannel = props.channels.find((channel) => channel.id === channelOpen);
  const selectedCategory = categories.find((category) => category.id === categoryOpen);

  return (
    <div className="domain-view household-home" id="household-panel" role="tabpanel" aria-label="Resumen de la casa">
      <Block label="Gasto de la casa · ciclo mensual" value={m(props.costMinor)} reference={reference} onOpen={() => setCostOpen(true)} />

      {/* Los actos del mes, a la vista (Gonzalo: «no está claro dónde poner los
          aportes de cada uno este mes, los topes, los aportes o gastos no
          planificados»). */}
      <div className="money-actions" role="group" aria-label="Registrar en la casa">
        <button type="button" className="pill-button" onClick={() => props.onAdd("income")}>Registrar aporte</button>
        <button type="button" className="pill-button" onClick={() => props.onAdd("expense")}>Registrar gasto</button>
        <button type="button" className="pill-button" onClick={() => props.onNavigateTab("acuerdos")}>Topes y acuerdos</button>
      </div>

      <DomainPanel className="household-members">
        <PanelHeading title="Quién aporta" />
        <div className="panel-body">
          {props.ruleLabel && <p className="household-rule">{props.ruleLabel}</p>}
          <ul className="task-row-list">
            {funding.members.map((row) => {
              const name = nameOf.get(row.profileId) ?? "Integrante";
              const deposit = props.deposits.find((due) => due.profileId === row.profileId);
              return (
                <ProgressRow key={row.profileId}
                  glyph={<span className="member-initials">{initials(name)}</span>}
                  name={name}
                  detail={`le corresponde ${m(row.dueMinor)}`}
                  amount={m(row.depositedMinor)}
                  percent={row.dueMinor > 0 ? (row.depositedMinor / row.dueMinor) * 100 : row.depositedMinor > 0 ? 100 : 0}
                  barLabel={`${name}: aportó ${m(row.depositedMinor)} de ${m(row.dueMinor)}`}
                  meta={[
                    <span className={row.missingMinor > 0 ? "tone-bad" : undefined}>{memberState(row, m)}</span>,
                    ...(deposit && deposit.state !== "llegó" ? [deposit.state === "no llegó" ? `se esperaba el ${dayMonthLabel(deposit.dueOn)}` : `se espera el ${dayMonthLabel(deposit.dueOn)}`] : [])
                  ]}
                  onOpen={() => setMemberOpen(row.profileId)} />
              );
            })}
          </ul>
          {props.coverage && !props.close && (
            <p className={`household-coverage ${props.coverage.covered ? "" : "tone-bad"}`.trim()}>
              {props.coverage.covered
                ? `Queda por pagar ${m(props.coverage.owedMinor)} y la cuenta común tiene ${m(props.coverage.availableMinor)}: alcanza.`
                : `Queda por pagar ${m(props.coverage.owedMinor)} y la cuenta común tiene ${m(props.coverage.availableMinor)}: no alcanza.`}
            </p>
          )}
          {props.unassignedMinor > 0 && (
            <button type="button" className="household-inline-action" onClick={() => props.onNavigateTab("aportes")}>
              <span>{m(props.unassignedMinor)} entraron sin aportante declarado</span>
              <strong>Declarar en Aportes <IconOpen size={14} aria-hidden="true" /></strong>
            </button>
          )}
        </div>
      </DomainPanel>

      {props.close && <CycleClosePanel close={props.close} currency={currency} />}

      {payRows.length > 0 && (
        <DomainPanel className="household-dues">
          <PanelHeading title="Por pagar" />
          <div className="panel-body">
            <ul className="task-row-list">
              {payRows.map((row) => (
                <li key={row.key} className="task-row-item">
                  <button type="button" className={`task-row payment-row ${row.late ? "is-late" : ""}`.trim()} onClick={row.open}>
                    <span className="payment-date"><strong>{row.date ? dayMonthLabel(row.date) : "—"}</strong><small className={row.late ? "tone-bad" : undefined}>{row.late ? "vencido" : row.date ? "" : "tarjeta"}</small></span>
                    <span className="task-row-name">{row.label}<small>{row.detail}</small></span>
                    <strong className="task-row-amount">{m(row.amountMinor)}</strong>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </DomainPanel>
      )}

      <DomainPanel className="household-categories">
        <PanelHeading title="En qué se gastó" />
        <div className="panel-body">
          {activeRows.length ? (
            <ul className="task-row-list">
              {activeRows.map((row) => {
                const category = byId.get(row.id);
                return (
                  <CategoryRow key={row.id} row={row} name={category?.name ?? "Otros"} glyph={category?.emoji ?? "•"} currency={currency} scaleMinor={scale}
                    comparable={reading.comparable} previousLabel={`al ${dayMonthLabel(reading.previousWindow.endDate)}`} onOpen={() => setCategoryOpen(row.id)} />
                );
              })}
            </ul>
          ) : <p className="detail-note">Todavía no hay gastos de la casa en este ciclo mensual.</p>}
        </div>
      </DomainPanel>

      <div className="readings household-readings"><div className="readings-grid"><IncomeVsExpenseReading ctx={ctx} upLabel="Entradas" contributionsFor={props.contributionsFor} /></div></div>

      <DetailSheet open={costOpen} title="Gasto de la casa" onClose={() => setCostOpen(false)}>
        <section className="cost-detail">
          <dl className="cost-figures">
            <div><dt>Total del ciclo mensual</dt><dd>{m(props.costMinor)}</dd></div>
            <div><dt>Partidas del plan</dt><dd>{m(props.costMinor - props.unplannedMinor)}</dd></div>
            <div><dt>Fuera del plan</dt><dd>{m(props.unplannedMinor)}</dd></div>
            <div><dt>Plan del ciclo</dt><dd>{funding.plannedMinor > 0 ? m(funding.plannedMinor) : "sin plan"}</dd></div>
            {props.unattributedMinor > 0 && <div><dt>Sin pagador declarado</dt><dd>{m(props.unattributedMinor)}</dd></div>}
            {props.fundMinor > 0 && <div><dt>Reserva de la casa</dt><dd>{m(props.fundMinor)}</dd></div>}
          </dl>
          <button type="button" className="button-secondary" onClick={() => { setCostOpen(false); props.onNavigateTab("plan"); }}>Ver el plan del ciclo</button>
        </section>
      </DetailSheet>

      <DetailSheet open={Boolean(selectedMember)} title={selectedMember ? nameOf.get(selectedMember.profileId) ?? "Integrante" : ""} onClose={() => setMemberOpen(null)}>
        {selectedMember && (
          <section className="cost-detail">
            <dl className="cost-figures">
              <div><dt>Le corresponde</dt><dd>{m(selectedMember.dueMinor)}</dd></div>
              <div><dt>Aportado</dt><dd>{m(selectedMember.depositedMinor)}</dd></div>
              <div><dt>Estado</dt><dd className={selectedMember.missingMinor > 0 ? "tone-bad" : undefined}>{memberState(selectedMember, m)}</dd></div>
            </dl>
            <h3 className="task-block-label">Aportes del ciclo mensual</h3>
            {props.contributions.filter((item) => item.profileId === selectedMember.profileId).length ? (
              <ul className="task-row-list">
                {props.contributions.filter((item) => item.profileId === selectedMember.profileId).map((item) => (
                  <li key={item.movementId} className="task-row-item"><div className="task-row account-move-row"><span className="task-row-glyph" aria-hidden="true">+</span><span className="task-row-name">Aporte<small>{dayMonthLabel(item.date)}</small></span><strong className="task-row-amount">{m(item.amountMinor)}</strong></div></li>
                ))}
              </ul>
            ) : <p className="detail-note">Sin aportes registrados en este ciclo mensual.</p>}
            <div className="detail-actions">
              <button type="button" className="button-primary" onClick={() => { setMemberOpen(null); props.onAdd("income"); }}>Registrar un aporte</button>
              <button type="button" className="button-secondary" onClick={() => { setMemberOpen(null); props.onNavigateTab("acuerdos"); }}>Cambiar su tope o su día</button>
            </div>
          </section>
        )}
      </DetailSheet>

      <DetailSheet open={Boolean(selectedDue)} title={selectedDue?.label ?? ""} onClose={() => setDueOpen(null)}>
        {selectedDue && <PostDue due={selectedDue} currency={currency} onDone={() => setDueOpen(null)} />}
      </DetailSheet>

      <DetailSheet open={Boolean(selectedChannel)} title={selectedChannel?.label ?? ""} onClose={() => setChannelOpen(null)}>
        {selectedChannel && (
          <section className="cost-detail">
            <dl className="cost-figures">
              <div><dt>Pendiente</dt><dd>{m(selectedChannel.pendingMinor)}</dd></div>
              <div><dt>Gastado por la casa</dt><dd>{m(selectedChannel.spentMinor)}</dd></div>
              <div><dt>Tarjeta de</dt><dd>{selectedChannel.ownerName}</dd></div>
            </dl>
            <p className="detail-note">Es un medio de pago de la casa: se cierra cuando la cuenta común paga esa tarjeta.</p>
          </section>
        )}
      </DetailSheet>

      <DetailSheet open={Boolean(selectedCategory)} title={selectedCategory?.name ?? ""} onClose={() => setCategoryOpen(null)}>
        {selectedCategory && (
          <TransactionList
            transactions={displayTransactions(doc).filter((t) => t.categoryId === selectedCategory.id && t.type === "expense" && inCycle(doc, monthKey, t.date))}
            categories={categories} emptyLabel="Sin gastos en este ciclo mensual" emptyDetail={`Lo que la casa registre en ${selectedCategory.name} aparece aquí.`} showDate />
        )}
      </DetailSheet>
    </div>
  );
}


function PostDue({ due, currency, onDone }: { due: HouseholdDueRow; currency: string; onDone: () => void }) {
  const [amount, setAmount] = useState((due.amountMinor / 100).toFixed(2));
  const [error, setError] = useState<string>();
  return (
    <section className="cost-detail">
      <dl className="cost-figures">
        <div><dt>Monto previsto</dt><dd>{formatMoney(due.amountMinor, currency)}</dd></div>
        <div><dt>Vence</dt><dd className={due.overdue ? "tone-bad" : undefined}>{dayMonthLabel(due.dueOn)}{due.overdue ? " · vencido" : ""}</dd></div>
      </dl>
      {due.postable ? (
        <form className="panel-form" onSubmit={(event) => {
          event.preventDefault();
          const minor = parseMoneyToMinor(amount, currency);
          if (!minor || minor <= 0) { setError("Escribe un monto mayor que cero."); return; }
          if (!store.postRecurrence({ ruleId: due.id, date: due.dueOn, amountMinor: minor })) { setError(store.getSnapshot().notice?.message ?? "No se pudo registrar el gasto."); return; }
          onDone();
        }}>
          {/* El monto se puede cambiar: el gasto fijo dice lo que se REPITE, no lo
              que llegó en el recibo de este ciclo. */}
          <label className={`field ${error ? "is-error" : ""}`}>
            <span>Monto de este ciclo</span>
            <span className="input-affix"><b>{currency === "USD" ? "$" : "S/"}</b><input inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setError(undefined); }} aria-invalid={Boolean(error)} /></span>
            <FieldError id={`due-${due.id}-error`}>{error}</FieldError>
          </label>
          <button type="submit" className="button-primary">Registrar este gasto</button>
        </form>
      ) : <p className="detail-note">Para registrarlo desde aquí, el gasto fijo necesita su categoría y su medio de pago (en Acuerdos).</p>}
    </section>
  );
}

// ---- Aportes ------------------------------------------------------------------------

export function HouseholdContributionsView({ members, currency, funding, contributions, unassigned, onAddContribution, onOpenAgreements }: {
  onAddContribution: () => void;
  onOpenAgreements: () => void;
  members: Member[];
  currency: string;
  funding: HouseholdFunding;
  contributions: Array<{ movementId: string; profileId: string; date: string; amountMinor: number }>;
  unassigned: Array<{ id: string; amountMinor: number; date: string }>;
}) {
  const m = (minor: number) => formatMoney(minor, currency);
  const nameOf = new Map(members.map((member) => [member.id, member.name]));
  const [declaring, setDeclaring] = useState<string | null>(null);
  const [split, setSplit] = useState(false);
  const total = contributions.reduce((sum, item) => sum + item.amountMinor, 0);
  const reference: FigureReference = funding.targetMinor > 0
    ? funding.missingMinor > 0
      ? { direction: "flat", tone: "neutral", text: `de ${m(funding.targetMinor)} del abono · falta aportar ${m(funding.missingMinor)}` }
      : { direction: "flat", tone: "good", text: `el abono de ${m(funding.targetMinor)} está completo` }
    : { missing: "sin abono calculado para este ciclo mensual" };
  const item = unassigned.find((entry) => entry.id === declaring);

  return (
    <div className="domain-view household-home" id="household-panel" role="tabpanel" aria-label="Aportes de la casa">
      <Block label="Aportado este ciclo mensual" value={m(total)} reference={reference} openLabel="Ver por integrante" onOpen={() => setSplit(true)} />

      {unassigned.length > 0 && (
        <DomainPanel className="household-unassigned">
          <PanelHeading title="Por declarar" />
          <div className="panel-body">
            <ul className="task-row-list">
              {unassigned.map((entry) => (
                <li key={entry.id} className="task-row-item">
                  <button type="button" className="task-row payment-row" onClick={() => setDeclaring(entry.id)}>
                    <span className="payment-date"><strong>{dayMonthLabel(entry.date)}</strong></span>
                    <span className="task-row-name">Ingreso a la cuenta común<small className="tone-bad">sin aportante: tócalo para declararlo</small></span>
                    <strong className="task-row-amount">{m(entry.amountMinor)}</strong>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </DomainPanel>
      )}

      <DomainPanel className="household-contributions-list">
        <PanelHeading title="Aportes del ciclo mensual">
          <div className="panel-actions">
            <button type="button" className="pill-button primary" onClick={onAddContribution}>Registrar aporte</button>
          </div>
        </PanelHeading>
        <div className="panel-body">
          {contributions.length ? (
            <ul className="task-row-list">
              {contributions.map((entry) => {
                const name = nameOf.get(entry.profileId) ?? "Integrante";
                return (
                  <li key={entry.movementId} className="task-row-item">
                    <div className="task-row account-move-row">
                      <span className="task-row-glyph" aria-hidden="true"><span className="member-initials">{initials(name)}</span></span>
                      <span className="task-row-name">{name}<small>{dayMonthLabel(entry.date)}</small></span>
                      <strong className="task-row-amount">{m(entry.amountMinor)}</strong>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : <p className="detail-note">Todavía no hay aportes en este ciclo mensual.</p>}
        </div>
      </DomainPanel>

      <DetailSheet open={Boolean(item)} title="¿De quién fue este aporte?" onClose={() => setDeclaring(null)}>
        {item && (
          <section className="cost-detail">
            <dl className="cost-figures">
              <div><dt>Fecha</dt><dd>{dayMonthLabel(item.date)}</dd></div>
              <div><dt>Monto</dt><dd>{m(item.amountMinor)}</dd></div>
            </dl>
            <nav className="action-list" aria-label="Elegir integrante">
              {members.map((member) => (
                <button key={member.id} type="button" className="drawer-row"
                  aria-label={`Registrar el ingreso del ${dayMonthLabel(item.date)} por ${m(item.amountMinor)} como aporte de ${member.name}`}
                  onClick={() => { if (store.reclassifyHouseIncomeAsContribution({ movementId: item.id, fromProfileId: member.id })) setDeclaring(null); }}>
                  <span className="member-initials" aria-hidden="true">{initials(member.name)}</span>
                  <span><strong>Fue aporte de {member.name}</strong><small>Reduce lo que le falta aportar</small></span>
                </button>
              ))}
            </nav>
            <p className="detail-note">Mientras no se declare, cuenta como ingreso de la casa y reduce lo que falta de todos por igual.</p>
          </section>
        )}
      </DetailSheet>

      <DetailSheet open={split} title="Aportes por integrante" onClose={() => setSplit(false)}>
        <p className="detail-note">Tocar a un integrante lleva a su tope y su día de abono, en Acuerdos.</p>
        <ul className="task-row-list">
          {funding.members.map((row) => {
            const name = nameOf.get(row.profileId) ?? "Integrante";
            return (
              <ProgressRow key={row.profileId} glyph={<span className="member-initials">{initials(name)}</span>} name={name} detail={`le corresponde ${m(row.dueMinor)}`}
                amount={m(row.depositedMinor)} percent={row.dueMinor > 0 ? (row.depositedMinor / row.dueMinor) * 100 : 0}
                barLabel={`${name}: aportó ${m(row.depositedMinor)} de ${m(row.dueMinor)}`} meta={[memberState(row, m)]} onOpen={() => { setSplit(false); onOpenAgreements(); }} />
            );
          })}
        </ul>
      </DetailSheet>
    </div>
  );
}

