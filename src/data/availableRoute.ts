/* De lo que hay hoy en las cuentas a lo disponible, pago por pago (Gonzalo,
 * 2026-12-25). Es la resta que dibuja `AvailableRoute`: cada pago ocupa su parte
 * y lo que no ocupa ninguno es «Disponible».
 *
 * La cifra no se calcula aquí. Se parte de la que ya muestra Inicio
 * (`availableMinor`, o `shortfallMinor` cuando falta) y se reparte la diferencia,
 * así que los pasos siempre cierran con ella. */
import { compareISO } from "./dates";
import type { Minor } from "./money";
import type { PersonalCycleView } from "./personalCycle";

export interface RouteStep {
  /** El mismo id de la fila en `view.path`, para señalarla en la lista. */
  id: string;
  kind: "house" | "card" | "fixed" | "reserved";
  label: string;
  amountMinor: Minor;
  /** Sin fecha: lo reservado para pagos posteriores. */
  date?: string;
  overdue?: boolean;
}

export interface AvailableRouteData {
  openingMinor: Minor;
  /** La parte de los pagos que cubren ingresos que aún no llegan. */
  incomeMinor: Minor;
  steps: RouteStep[];
  /** Lo disponible, o en negativo lo que falta. */
  endMinor: Minor;
}

export const availableRoute = (view: PersonalCycleView): AvailableRouteData => {
  const short = view.shortfallMinor > 0;
  const endMinor = short ? -view.shortfallMinor : view.availableMinor;
  /* Hasta registrar el sueldo solo se resta lo vencido y lo de hoy: lo demás lo
     paga ese sueldo. Si ni con él alcanza, el faltante es hasta la fecha y van todos. */
  const onlyDueNow = view.salaryToConfirm != null && (!short || view.shortfallUntil === view.today);
  const steps: RouteStep[] = view.path
    .filter((row) => row.sign < 0 && row.amountMinor > 0 && (!onlyDueNow || compareISO(row.date, view.today) <= 0))
    .map((row) => ({
      id: row.id, kind: row.kind === "house" || row.kind === "card" ? row.kind : "fixed", label: row.label.replace(/ \(vencido\)$/, ""),
      amountMinor: row.amountMinor, date: row.dueOn ?? row.date, ...(row.overdue ? { overdue: true } : {})
    }));
  /* Lo comprado con tarjeta que se paga después, sin la parte que ya espera al
     próximo sueldo: esa se muestra aparte y no baja lo disponible. */
  if (!short) {
    let covered = view.laterCardsMinor - view.uncoveredCardsMinor;
    for (const card of view.laterCards) {
      const amountMinor = Math.min(card.amountMinor, covered);
      covered -= amountMinor;
      if (amountMinor > 0) steps.push({ id: card.id, kind: "card", label: card.label, amountMinor, date: card.date });
    }
  }
  const rest = view.openingMinor - steps.reduce((sum, step) => sum + step.amountMinor, 0) - endMinor;
  if (rest > 0) steps.push({ id: "reserved", kind: "reserved", label: "Reservado para pagos posteriores", amountMinor: rest });
  return { openingMinor: view.openingMinor, incomeMinor: Math.max(0, -rest), steps, endMinor };
};
