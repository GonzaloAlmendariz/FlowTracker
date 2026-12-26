/* El mismo gasto, anotado por los dos.
 *
 * Pasa en toda casa con dos teléfonos: vuelven del mercado, los dos lo anotan y
 * la casa «gastó» el doble. La app no puede saber si es el mismo —dos taxis de
 * S/ 12 el mismo día existen—, así que pregunta, una vez, y sólo cuando se
 * parecen de verdad: mismo monto, con un día de diferencia a lo más, anotados
 * por personas distintas y en la misma categoría o con la misma nota. */
import { daysBetween, isWithinRange, type FinancialMonthRange } from "./dates";
import type { ExpenseMovement, ProfileDocument, TransferMovement } from "./model";
import { isLive, movementCurrency } from "./selectors";

export interface GastoRepetido { primero: ExpenseMovement; segundo: ExpenseMovement }

const nota = (m: ExpenseMovement) => m.note?.trim().toLocaleLowerCase("es-PE") ?? "";
/** Un fijo ya no se registra dos veces, y una cuota no es un gasto suelto. */
const suelto = (m: ExpenseMovement) => !m.refundOf && !m.householdSpread && !m.installments && !m.recurringRuleId;

export function gastosRepetidos(doc: ProfileDocument, range: Pick<FinancialMonthRange, "startDate" | "endDate">): GastoRepetido[] {
  const devueltos = new Set(doc.movements.filter((m) => isLive(m) && m.kind === "expense" && m.refundOf).map((m) => (m as ExpenseMovement).refundOf));
  const porMonto = new Map<string, ExpenseMovement[]>();
  for (const m of doc.movements) {
    if (!isLive(m) || m.kind !== "expense" || !suelto(m) || devueltos.has(m.id) || !isWithinRange(m.date, range)) continue;
    const clave = `${movementCurrency(doc, m)}·${m.amountMinor}`;
    porMonto.set(clave, [...(porMonto.get(clave) ?? []), m]);
  }
  const pares: GastoRepetido[] = [];
  const usados = new Set<string>();
  for (const iguales of porMonto.values()) {
    if (iguales.length < 2) continue;
    const orden = [...iguales].sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
    for (const [i, primero] of orden.entries()) {
      if (usados.has(primero.id)) continue;
      const segundo = orden.slice(i + 1).find((m) => !usados.has(m.id)
        && m.paidBy !== primero.paidBy
        && Math.abs(daysBetween(primero.date, m.date)) <= 1
        && (m.categoryId === primero.categoryId || (nota(m) !== "" && nota(m) === nota(primero)))
        && !m.distinctFrom?.includes(primero.id) && !primero.distinctFrom?.includes(m.id));
      if (!segundo) continue;
      usados.add(primero.id); usados.add(segundo.id);
      pares.push({ primero, segundo });
    }
  }
  return pares.sort((a, b) => (a.primero.date < b.primero.date ? 1 : -1));
}

export interface AporteRepetido { primero: TransferMovement; segundo: TransferMovement }

/** El mismo aporte, anotado por quien lo hizo y por la otra persona: misma
 *  persona, mismo monto y un día de diferencia a lo más. La casa no sabe quién
 *  anotó cada uno, así que también aparecen dos aportes iguales de verdad: se
 *  pregunta una vez y ninguno se retira solo. */
export function aportesRepetidos(doc: ProfileDocument, range: Pick<FinancialMonthRange, "startDate" | "endDate">, commonId: string | undefined, profileId: string | undefined): AporteRepetido[] {
  if (!commonId || !profileId) return [];
  const suyos = doc.movements
    .filter((m): m is TransferMovement => m.kind === "transfer" && isLive(m) && m.to.id === commonId && m.from.profileId === profileId && isWithinRange(m.date, range))
    .sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
  const usados = new Set<string>();
  return suyos.flatMap((primero, i) => {
    if (usados.has(primero.id)) return [];
    const segundo = suyos.slice(i + 1).find((m) => !usados.has(m.id) && m.amountMinor === primero.amountMinor && Math.abs(daysBetween(primero.date, m.date)) <= 1
      && !m.distinctFrom?.includes(primero.id) && !primero.distinctFrom?.includes(m.id));
    if (!segundo) return [];
    usados.add(primero.id); usados.add(segundo.id);
    return [{ primero, segundo }];
  });
}
