import { Block, DetailSheet, type FigureReference } from "./TaskPrimitives";
/* El plan del ciclo: qué esperamos que cueste la casa, cosa por cosa.
 *
 * El catálogo de fijos ya existe —las reglas recurrentes de la casa— y aquí no
 * se duplica: lo que se decide es QUÉ TOCA este ciclo. «La comida de Antonia
 * dura mes y medio o dos meses», así que una cadencia mensual mentiría la mitad
 * de las veces y la selección tiene que ser un acto, no un cálculo.
 *
 * Nada se escribe al abrir. Lo que se ve es un borrador heredado del ciclo
 * anterior; sólo al tocar una línea se guarda esa línea. Es la misma regla que
 * ya gobierna los vencimientos: la app propone, la persona confirma.
 */

import { useState } from "react";
import { store } from "../state/useStore";
import { formatMoney, parseMoneyToMinor, NO_FIGURE, simboloDeMoneda } from "../data/money";
import { dayMonthLabel } from "../data/format";
import { DomainPanel, PanelHeading, Toggle } from "./ProductPrimitives";
import { FieldError, focusFirstInvalid } from "./FormFeedback";
import type { HouseholdCyclePlan, HouseholdFunding, HouseholdPlanReading } from "../data/selectors";
import type { ProfileDocument } from "../data/model";
import { categoryReading, type CategoryReadingRow } from "../data/readings";
import { CategoryRow } from "./TaskPrimitives";
import { TransactionList } from "./TransactionList";
import { displayCategories, displayTransactions } from "../state/display";
import { isWithinRange } from "../data/dates";
import { RuleForm } from "./Recurrences";
import { IconAdd, IconCard } from "../visual-kit/icons";
import { Glifo } from "./Glifo";
import { subcategoryColor } from "../visual-kit/categoryVisual";
import { primeraLetra } from "../lib/letras";
import { HojaPie } from "./HojaPie";

export interface HouseholdPlanProps {
  plan: HouseholdCyclePlan;
  currency: string;
  rangeLabel: string;
  /** El plan cierra su propio círculo: de decidir qué entra sale cuánto hay
   *  que poner en la común, y eso vivía en otra pestaña. «Poder definir el
   *  abono a la cuenta mancomunada de este mes» (2026-09-22). */
  funding?: HouseholdFunding;
  memberName?: (profileId: string) => string;
}

/** Cómo cierra el ciclo: lo que hay más lo que falta aportar, menos lo que
 *  falta pagar del plan. «Ver si sobra o falta» (Gonzalo, 2026-09-22). */
export const cycleClose = (plan: HouseholdCyclePlan, funding: HouseholdFunding | undefined, availableMinor: number) => {
  const pendingPlanMinor = plan.lines.filter((line) => line.included && line.kind !== "cuota")
    .reduce((total, line) => total + Math.max(0, line.plannedMinor - line.actualMinor), 0);
  const missingMinor = funding?.missingMinor ?? 0;
  return { availableMinor, missingMinor, pendingPlanMinor, resultMinor: availableMinor + missingMinor - pendingPlanMinor };
};

export function CycleClosePanel({ close, currency }: { close: ReturnType<typeof cycleClose>; currency: string }) {
  const m = (minor: number) => formatMoney(minor, currency);
  return (
    <DomainPanel className="household-close">
      <PanelHeading title="Cierre del ciclo" />
      <div className="panel-body">
        <dl className="cost-figures household-close-figures">
          <div><dt>En la cuenta común hoy</dt><dd>{m(close.availableMinor)}</dd></div>
          {close.missingMinor > 0 && <div><dt>+ Falta aportar</dt><dd>{m(close.missingMinor)}</dd></div>}
          <div><dt>− Falta pagar del plan</dt><dd>{m(close.pendingPlanMinor)}</dd></div>
          <div className={`household-close-result ${close.resultMinor >= 0 ? "tone-good" : "tone-bad"}`}><dt>{close.resultMinor >= 0 ? "Sobrará al cierre" : "Faltará al cierre"}</dt><dd>{m(Math.abs(close.resultMinor))}</dd></div>
        </dl>
        <p className="detail-note">Con lo aportado y lo que falta pagar de las partidas. Lo que se gaste fuera del plan lo cambia.</p>
      </div>
    </DomainPanel>
  );
}

export function HouseholdPlanSurface({ doc, plan, currency, rangeLabel, funding, memberName, onGoToAgreements, availableMinor = 0 }: HouseholdPlanProps & { doc: ProfileDocument; onGoToAgreements?: () => void; availableMinor?: number }) {
  const m = (minor: number) => formatMoney(minor, currency);
  const category = new Map(doc.categories.filter((c) => c.deletedAt == null).map((c) => [c.id, c]));
  /* En qué se gasta más y en qué menos (Gonzalo: «falta las categorías»):
     lo planeado por categoría frente a lo gastado, con lo repartido por su
     cuota. Ordenado por lo gastado. */
  const reading = categoryReading(doc, plan.cycle, "expense", currency);
  const plannedBy = new Map<string, number>();
  for (const line of plan.lines) if (line.included && line.categoryId) plannedBy.set(line.categoryId, (plannedBy.get(line.categoryId) ?? 0) + line.plannedMinor);
  const categoryIds = [...new Set([...reading.rows.filter((r) => r.amountMinor > 0).map((r) => r.id), ...plannedBy.keys()])];
  const byCategory: CategoryReadingRow[] = categoryIds.map((id) => {
    const actual = reading.rows.find((r) => r.id === id)?.amountMinor ?? 0;
    const planned = plannedBy.get(id) ?? 0;
    return { id, amountMinor: actual, previousToDateMinor: 0, budgetMinor: planned > 0 ? planned : null, projectedMinor: actual, pendingMinor: 0,
      pace: planned <= 0 ? "sin-presupuesto" as const : actual > planned ? "pasado" as const : "bien" as const };
  }).sort((a, b) => b.amountMinor - a.amountMinor);
  const scale = Math.max(1, ...byCategory.map((r) => Math.max(r.amountMinor, r.budgetMinor ?? 0)));
  const top = byCategory[0];
  const least = byCategory.filter((r) => r.amountMinor > 0).at(-1);
  const incluidas = plan.lines.filter((line) => line.included).length;
  const [depositOpen, setDepositOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState<string | null>(null);
  /* Revamp F10: el plan era un bloque de cuatro cifras sin referencia y tres
     párrafos. Ahora el bloque dice lo planeado frente a lo gastado, las
     partidas son una lista con su interruptor, y el abono abre su pantalla. */
  const reference: FigureReference = plan.plannedMinor > 0
    ? plan.varianceMinor > 0
      ? { direction: "up", tone: "bad", text: `va gastado ${m(plan.actualMinor)}: ${m(plan.varianceMinor)} por encima` }
      : { direction: "flat", tone: "good", text: `va gastado ${m(plan.actualMinor)} · ${incluidas} de ${plan.lines.length} partidas` }
    : { missing: "sin partidas marcadas: marca lo que entra este ciclo" };
  return (
    <>
      <Block label={`Plan del ciclo mensual · ${rangeLabel}`} value={plan.plannedMinor > 0 ? m(plan.plannedMinor) : NO_FIGURE} reference={reference}
        openLabel="Ver el abono" onOpen={() => setDepositOpen(true)} />

      <CycleClosePanel close={cycleClose(plan, funding, availableMinor)} currency={currency} />

      <DomainPanel className="household-plan">
        <PanelHeading title="Partidas del ciclo">
          <div className="panel-actions">
            <button type="button" className="pill-button primary" onClick={() => setAdding(true)} aria-haspopup="dialog"><IconAdd size={15} /> Nueva partida</button>
          </div>
        </PanelHeading>
        <div className="panel-body">
          {plan.lines.length === 0 ? (
            <div className="panel-empty">
              <strong>La casa todavía no declaró ningún gasto fijo</strong>
              <span>Los gastos fijos de la casa —alquiler, luz, agua— aparecen aquí para decidir si entran en cada ciclo.</span>
              {onGoToAgreements && <button type="button" className="button-secondary" onClick={onGoToAgreements}>Declarar gastos fijos</button>}
            </div>
          ) : (
            <ul className="task-row-list household-plan-list">
              {plan.lines.map((line) => <PlanLine key={line.lineId ?? line.ruleId ?? line.movementId ?? line.label} line={line} cycle={plan.cycle} currency={currency} memberName={memberName}
                categoryName={line.categoryId ? category.get(line.categoryId)?.name : undefined} glyph={line.categoryId ? category.get(line.categoryId)?.emoji : undefined} />)}
            </ul>
          )}
          <p className="detail-note">Con día de pago: un recibo (alquiler, luz). Sin día: un monto asignado (alimentación). Lo que marques se hereda al ciclo siguiente.</p>
        </div>
      </DomainPanel>

      {/* Lo que pasó sin estar previsto, con nombre y fecha: sale de lo que ya
          está en la cuenta común, sin que nadie le deba nada a nadie. */}
      <DomainPanel className="household-plan-categories">
        <PanelHeading title="Por subcategoría" />
        <div className="panel-body">
          {byCategory.length ? (
            <>
              <p className="household-rule">{top && top.amountMinor > 0
                ? `Se gasta más en ${category.get(top.id)?.name ?? "Otros"} (${m(top.amountMinor)})${least && least.id !== top.id ? ` y menos en ${category.get(least.id)?.name ?? "Otros"} (${m(least.amountMinor)})` : ""}.`
                : "Todavía no hay gastos en este ciclo mensual."}</p>
              <ul className="task-row-list">
                {byCategory.map((row) => (
                  <CategoryRow key={row.id} row={row} name={category.get(row.id)?.name ?? "Otros"} glyph={<Glifo emoji={category.get(row.id)?.emoji} fallback="•" />} color={category.has(row.id) ? subcategoryColor(category.get(row.id)!, doc.categoryGroups) : undefined} currency={currency} scaleMinor={scale}
                    comparable={false} previousLabel="" hideComparison onOpen={() => setCategoryOpen(row.id)} />
                ))}
              </ul>
              <p className="detail-note">La barra compara lo gastado con lo planeado en las partidas de esa subcategoría.</p>
            </>
          ) : <p className="detail-note">Sin gastos ni partidas en este ciclo mensual.</p>}
        </div>
      </DomainPanel>

      {/* Lo que pasó sin estar previsto, con nombre, categoría y fecha: sale de
          lo que ya está en la cuenta común, sin que nadie le deba nada a nadie. */}
      <DomainPanel className="household-plan-unplanned">
        <PanelHeading title="Fuera del plan" />
        <div className="panel-body">
          {plan.unplanned.length > 0 ? (
            <>
              <p className="household-rule">{m(plan.unplannedMinor)} sin estar previsto; sale de la cuenta común.</p>
              <ul className="task-row-list">
                {plan.unplanned.map((row) => (
                  <li key={row.movementId} className="task-row-item">
                    <div className="task-row account-move-row">
                      <span className="task-row-glyph" aria-hidden="true"><Glifo emoji={row.categoryId ? category.get(row.categoryId)?.emoji : undefined} fallback="•" /></span>
                      <span className="task-row-name">{row.label}<small>{[row.categoryId && category.get(row.categoryId)?.name !== row.label ? category.get(row.categoryId)?.name : undefined, dayMonthLabel(row.date)].filter(Boolean).join(" · ")}{row.spread && ` · cuota ${row.spread.index} de ${row.spread.count}`}</small></span>
                      <strong className="task-row-amount">{m(row.amountMinor)}</strong>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          ) : <p className="detail-note">Nada fuera del plan en este ciclo mensual.</p>}
        </div>
      </DomainPanel>

      <DetailSheet open={Boolean(categoryOpen)} title={categoryOpen ? category.get(categoryOpen)?.name ?? "Otros" : ""} onClose={() => setCategoryOpen(null)}>
        {categoryOpen && (
          <TransactionList
            transactions={displayTransactions(doc).filter((t) => t.type === "expense" && t.categoryId === categoryOpen && isWithinRange(t.date, plan.range))}
            categories={displayCategories(doc)} emptyLabel="Sin gastos en este ciclo mensual" emptyDetail="Lo que la casa registre en esta subcategoría aparece aquí." showDate />
        )}
      </DetailSheet>

      <DetailSheet open={adding} title="Nueva partida" onClose={() => setAdding(false)}>
        <RuleForm doc={doc} type="expense" onDone={() => setAdding(false)} />
      </DetailSheet>

      {/* El plan termina donde empieza el acto: de lo que entra sale cuánto
          poner en la cuenta común. */}
      <DetailSheet open={depositOpen} title="El abono del ciclo" onClose={() => setDepositOpen(false)}>
        {funding && (
          <section className="cost-detail">
            <dl className="cost-figures">
              <div><dt>Para este ciclo</dt><dd>{funding.targetMinor > 0 ? m(funding.targetMinor) : NO_FIGURE}</dd></div>
              <div><dt>Ya está puesto</dt><dd>{m(funding.depositedMinor)}</dd></div>
              <div><dt>Falta aportar</dt><dd>{funding.missingMinor > 0 ? m(funding.missingMinor) : "nada"}</dd></div>
            </dl>
            <ul className="task-row-list">
              {funding.members.map((row) => (
                <li key={row.profileId} className="task-row-item">
                  <div className="task-row account-move-row">
                    <span className="task-row-glyph" aria-hidden="true"><span className="member-initials">{primeraLetra(memberName?.(row.profileId) ?? "·").toUpperCase()}</span></span>
                    <span className="task-row-name">{memberName?.(row.profileId) ?? row.profileId}<small className={row.missingMinor > 0 ? "tone-bad" : undefined}>{row.missingMinor > 0 ? `falta aportar ${m(row.missingMinor)}` : "al día"}</small></span>
                    <strong className="task-row-amount">{m(row.dueMinor)}</strong>
                  </div>
                </li>
              ))}
            </ul>
            <p className="detail-note">Sale del plan: lo que se marque cambia esta cifra. Se pone al abrir el ciclo y de ahí salen los gastos del mes.</p>
          </section>
        )}
      </DetailSheet>
    </>
  );
}

function PlanLine({ line, cycle, currency, memberName, categoryName, glyph }: { line: HouseholdPlanReading; cycle: string; currency: string; memberName?: (profileId: string) => string; categoryName?: string; glyph?: string }) {
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState(String(line.plannedMinor / 100));
  const [error, setError] = useState<string>();

  const guardar = (over: Partial<{ plannedMinor: number; included: boolean }>) => store.setPlanLine({
    id: line.lineId, cycle, ruleId: line.ruleId, label: line.label, categoryId: line.categoryId,
    plannedMinor: over.plannedMinor ?? line.plannedMinor,
    included: over.included ?? line.included
  });

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const minor = parseMoneyToMinor(amount, currency);
    if (minor == null || minor < 0) { setError("Escribe un monto válido."); focusFirstInvalid(event.currentTarget); return; }
    if (!guardar({ plannedMinor: minor })) { setError(store.getSnapshot().notice?.message ?? "No se guardó el cambio. Inténtalo otra vez."); return; }
    setError(undefined); setEditing(false);
  };

  if (line.kind === "cuota") return (
    <li className="task-row-item household-plan-line" data-included="true">
      <div className="task-row account-move-row">
        <span className="task-row-glyph" aria-hidden="true"><Glifo emoji={glyph} fallback={<IconCard size={16} />} /></span>
        <span className="task-row-name">{line.label}<small>
          {categoryName ? `${categoryName} · ` : ""}{`cuota ${line.spread?.index} de ${line.spread?.count}`}
          {line.payerProfileId && memberName ? ` · adelantada por ${memberName(line.payerProfileId)}` : ""}
          {" · fija mientras dure"}
        </small></span>
        <strong className="task-row-amount">{formatMoney(line.plannedMinor, currency)}</strong>
      </div>
    </li>
  );
  return (
    <li className="task-row-item household-plan-line" data-included={line.included ? "true" : "false"} data-draft={line.draft ? "true" : undefined}>
      <div className="household-plan-row">
        {/* La fila abre su pantalla para ajustar el monto; el interruptor, a la
            derecha, decide si entra este ciclo («switch elegante», pedido). */}
        <button type="button" className="task-row household-plan-open" onClick={() => setEditing(true)} aria-haspopup="dialog">
          <span className="task-row-glyph" aria-hidden="true"><Glifo emoji={glyph} fallback="•" /></span>
          <span className="task-row-name">{line.label}<small>
            {categoryName ? `${categoryName} · ` : ""}
            {line.kind === "asignado" ? "monto asignado" : line.dueOn ? `se paga el ${dayMonthLabel(line.dueOn)}` : "sin fecha declarada"}
            {" · "}
            {!line.included ? "no entra este ciclo" : line.actualMinor > 0 ? `va gastado ${formatMoney(line.actualMinor, currency)}${line.kind === "asignado" ? ` de ${formatMoney(line.plannedMinor, currency)}` : ""}` : "todavía sin registrar"}
            {line.draft && " · propuesto"}
          </small></span>
          <strong className="task-row-amount">{formatMoney(line.plannedMinor, currency)}</strong>
        </button>
        <Toggle
          checked={line.included}
          onChange={(value) => guardar({ included: value })}
          label={`${line.label}: ${line.included ? "entra este ciclo" : "no entra este ciclo"}`}
        />
      </div>
      <DetailSheet open={editing} title={`Ajustar ${line.label}`} onClose={() => setEditing(false)}>
        <form className="household-plan-line-form panel-form" onSubmit={submit}>
          <label className={`field ${error ? "is-error" : ""}`}>
            <span>Monto de este ciclo</span>
            <span className="input-affix"><b>{simboloDeMoneda(currency)}</b><input autoFocus inputMode="decimal" value={amount} onChange={(event) => { setAmount(event.target.value); setError(undefined); }} aria-invalid={Boolean(error)} /></span>
            <FieldError id={`plan-${line.lineId ?? line.ruleId}-error`}>{error}</FieldError>
          </label>
          <HojaPie><button className="button-primary" type="submit">Guardar</button></HojaPie>
        </form>
      </DetailSheet>
    </li>
  );
}
