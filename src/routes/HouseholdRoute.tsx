/* Movido desde App.tsx (antes vivía dentro del mismo archivo, que llegó a
   1 460 líneas). Sin cambios de comportamiento. */
import {
  HouseholdContributionsView,
  HouseholdSummary,
  type HouseMember,
  cycleClose,
  HouseholdAgreements,
  HouseholdPlanSurface
} from "../visual-kit/components";
import {
  liquidBalancesByCurrency,
  houseIncomeNotice,
  householdAgreementsOf,
  householdContributions,
  householdCardChannels,
  householdContributionDues,
  householdCyclePlan,
  householdFund,
  householdFunding,
  upcomingDues,
  householdMonth,
  householdSettlementCoverage
} from "../data/selectors";
import { formatMoney } from "../data/money";
import { todayISO } from "../data/dates";
import { financialMonthLabel } from "../data/format";
import type { ProfileDocument } from "../data/model";
import { type MovementType } from "./appShared";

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
export function Household({ tab, doc, monthKey, members, houseName, onNavigateTab, onAdd }: { tab: string; doc: ProfileDocument; monthKey: string; members: HouseMember[]; houseName?: string; onNavigateTab: (tab: string) => void; onAdd: (type: MovementType) => void }) {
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
