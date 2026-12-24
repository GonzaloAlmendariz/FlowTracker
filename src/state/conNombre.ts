/* Lo que tiene nombre propio en un perfil —cuentas, tarjetas, fijos y ahorros—
 * con su dato principal, para el buscador (INT-09). */
import { todayISO } from "../data/dates";
import { dayMonthLabel } from "../data/format";
import type { ProfileDocument } from "../data/model";
import { formatMoney } from "../data/money";
import { accountBalance, goalProgress, goalUsedOn, recurringRuleCurrency, ruleState } from "../data/selectors";
import type { RouteId } from "../navigation";
import { cardViews } from "./views";

export interface ConNombre {
  id: string;
  kind: "cuenta" | "tarjeta" | "fijo" | "ahorro";
  nombre: string;
  /** Otras palabras con que se busca: el banco de la cuenta o de la tarjeta. */
  claves?: string;
  detalle: string;
  monto?: string;
  route: RouteId;
  tab?: string;
}

export function conNombre(doc: ProfileDocument, compartido = false, today = todayISO()): ConNombre[] {
  const vivo = (item: { deletedAt?: number; archived?: boolean }) => item.deletedAt == null && !item.archived;
  return [
    ...doc.accounts.filter((account) => vivo(account) && account.liquidity !== "caja").map((account): ConNombre => ({
      id: account.id, kind: "cuenta", nombre: account.name, claves: account.bankName, detalle: "Saldo",
      monto: formatMoney(accountBalance(doc, account.id, today), account.currency), route: "cuentas", tab: "resumen"
    })),
    ...cardViews(doc).map((card): ConNombre => {
      const linea = card.currencyLanes.find((lane) => lane.currentMinor > 0);
      return {
        id: card.id, kind: "tarjeta", nombre: card.name, claves: card.issuerName,
        detalle: card.overdue ? "Pago vencido" : linea ? `Pago del ${dayMonthLabel(card.dueOfCurrent)}` : "Sin pagos pendientes",
        monto: linea ? formatMoney(linea.currentMinor, linea.currency) : undefined, route: "tarjetas", tab: "tarjetas"
      };
    }),
    ...doc.recurringRules.filter((rule) => rule.deletedAt == null).flatMap((rule): ConNombre[] => {
      const estado = ruleState(doc, rule, today);
      if (estado.kind === "terminado") return [];
      const fecha = estado.kind === "pagado" || estado.kind === "omitido" ? estado.next : estado.date;
      return [{
        id: rule.id, kind: "fijo", nombre: rule.label,
        detalle: [rule.type === "income" ? "Ingreso fijo" : "Gasto fijo", fecha && dayMonthLabel(fecha)].filter(Boolean).join(", "),
        monto: `${rule.amountVaries ? "~" : ""}${formatMoney(rule.amountMinor, recurringRuleCurrency(doc, rule) ?? "PEN")}`,
        route: "plan", tab: compartido ? "ciclo" : "fijos"
      }];
    }),
    ...doc.savingsGoals.filter(vivo).map((goal): ConNombre => {
      const avance = goalProgress(doc, goal.id);
      return {
        id: goal.id, kind: "ahorro", nombre: goal.name, detalle: goalUsedOn(doc, goal) ? "Ahorro usado" : avance && avance.targetMinor > 0 ? `Ahorro, ${avance.percent} %` : "Ahorro",
        monto: avance ? formatMoney(avance.reservedMinor, avance.currency) : undefined, route: "plan", tab: "metas"
      };
    })
  ];
}
