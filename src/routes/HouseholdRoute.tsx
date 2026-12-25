/* La ruta de la casa. Las pantallas viven en components/HouseCycle.tsx y leen
   una sola lectura del ciclo (data/houseCycle.ts). */
import { type HouseMember, HouseholdAgreements, HouseAportes, HouseBudget, HouseCycleHome } from "../visual-kit/components";
import { houseCuotas, houseCycle } from "../data/houseCycle";
import { houseIncomeNotice, householdContributions } from "../data/selectors";
import { todayISO } from "../data/dates";
import { montoEditable } from "../data/money";
import type { ProfileDocument } from "../data/model";
import type { DisplayTx } from "../state/display";
import type { MovementDraft } from "../components/TransactionDialog";
import { useSyncExternalStore } from "react";
import { account } from "../account/controller";
import { store } from "../state/useStore";
import { pedirInvitacion } from "../lib/invitarAhora";
import { type MovementType } from "./appShared";

/* Rediseño del 2026-09-26: la casa son cuatro lugares —Ciclo, Movimientos,
   Presupuesto y Aportes—. Ciclo es la pestaña «resumen» de esta ruta; Aportes es
   su pestaña «aportes», promovida a la barra; Presupuesto es Plan › ciclo. Los
   Acuerdos se fundieron en el Presupuesto (el reparto y el día del abono), y su
   hash sigue abriendo la pantalla vieja para quien lo tenga guardado. */
export function Household({ tab, doc, monthKey, members, onNavigateTab, onAdd, onOpenCategories, onDraft, onEdit, onNotify }: { tab: string; doc: ProfileDocument; monthKey: string; members: HouseMember[]; houseName?: string; onNavigateTab: (tab: string) => void; onAdd: (type: MovementType) => void; onOpenCategories?: () => void; onDraft?: (draft: MovementDraft) => void; onEdit?: (transaction: DisplayTx) => void; onNotify?: (message: string) => void }) {
  const conCuenta = useSyncExternalStore(account.subscribe, account.getSnapshot, account.getSnapshot).phase !== "anonymous";
  const casa = store.getSnapshot().registry.profiles.find((profile) => profile.id === doc.profileId);
  const puedeInvitar = conCuenta && casa?.kind === "shared" && !casa.sharedFrom && casa.detachedAt == null;
  const ids = members.map((member) => member.id);
  const view = houseCycle(doc, monthKey, ids, todayISO());
  const active = tab === "plan" || tab === "aportes" || tab === "acuerdos" ? tab : "resumen";

  const register = (amountMinor?: number, date?: string) => amountMinor && onDraft ? onDraft({ type: "income", amount: montoEditable(amountMinor / 100), ...(date ? { date } : {}) }) : onAdd("income");

  /* La caja no es una cuenta de donde salga dinero: el formulario ya no la ofrece. */
  const paidWith = (ruleId?: string): Partial<MovementDraft> => {
    const rule = doc.recurringRules.find((item) => item.id === ruleId);
    return rule?.cardId ? { cardId: rule.cardId, cardCurrency: rule.cardCurrency } : rule?.accountId ? { accountId: rule.accountId } : {};
  };

  if (active === "aportes") {
    const houseIncome = houseIncomeNotice(doc, monthKey);
    return (
      <HouseAportes doc={doc} view={view} members={members}
        contributions={householdContributions(doc, monthKey, ids)}
        unassigned={houseIncome.items.map((item) => ({ id: item.id, amountMinor: item.amountMinor, date: item.date }))}
        onRegister={register} onNotify={onNotify} />
    );
  }
  if (active === "plan") return (
    <HouseBudget doc={doc} view={view} cuotas={houseCuotas(doc, monthKey, 6, view.currency)} members={members}
      onOpenCategories={onOpenCategories ?? (() => onNavigateTab("categorias"))} />
  );
  if (active === "acuerdos") return (
    <div className="domain-view household-home" id="household-panel" role="tabpanel" aria-label="Acuerdos de la casa">
      <HouseholdAgreements doc={doc} members={members} currency={view.currency} />
    </div>
  );
  return (
    <HouseCycleHome doc={doc} view={view} members={members}
      onInvite={puedeInvitar ? () => { pedirInvitacion(doc.profileId); window.location.hash = "settings/perfiles"; } : undefined}
      onOpenBudget={() => onNavigateTab("plan")} onOpenAportes={() => onNavigateTab("aportes")} onEdit={onEdit} onRegister={register} onNotify={onNotify}
      /* Un pago de la partida ya se sabe cuál es: sólo falta el monto si es
         estimado (lo dice el recibo). La cuenta es la que se escogió al crearla. */
      onAdd={(partida) => partida && onDraft ? onDraft({
        type: "expense", categoryId: partida.categoryId,
        ...(partida.kind === "fecha" ? { ...paidWith(partida.line.ruleId), description: partida.label, behavior: "fixed" as const, amount: partida.estimated ? undefined : montoEditable(partida.remainingMinor / 100) } : {})
      }) : onAdd("expense")} />
  );
}
