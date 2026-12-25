/* Retomar desde hoy (Gonzalo, 2026-12-12): «estuve meses sin llenar y si
 * ahora quiero llenar tengo que hacer trucos matemáticos».
 *
 * Un punto de partida declara lo que HAY. Desde ahí el saldo y la deuda
 * cuentan desde lo declarado; lo de antes sigue en el libro y en su fecha,
 * no se borra ni se cuenta como gasto o ingreso de nadie. */
import { describe, expect, it } from "vitest";
import { FlowStore } from "../../state/store";
import { MemoryAdapter } from "../repository";
import {
  accountBalance,
  accountCheckpointViews,
  cardCheckpointViews,
  cardDebt,
  cardDebtBreakdown,
  currentStatementBalance,
  futureInstallmentBalance,
  installmentOutlook,
  missedDuesBefore,
  monthlyTrend,
  netWorthByCurrency,
  nextStatementAccruing,
  registrationPause,
  upcomingDues
} from "../selectors";
import { T0, account, card, emptyDoc, expense, ref, transfer } from "./helpers";

const HOY = "2026-12-12";
const CP_AT = T0 + 10_000;

describe("una cuenta retomada desde hoy", () => {
  const base = () => emptyDoc({
    accounts: [{ ...account("bcp", "PEN", 100_000), checkpoints: [{ id: "cp1", date: HOY, at: CP_AT, balanceMinor: 35_000 }] }],
    movements: [expense({ amountMinor: 20_000, date: "2026-09-25", accountId: "bcp" })]
  });

  it("hoy vale lo declarado, y la historia sigue intacta", () => {
    const doc = base();
    expect(accountBalance(doc, "bcp", HOY)).toBe(35_000);
    expect(accountBalance(doc, "bcp")).toBe(35_000);
    // Antes del punto de partida, el saldo es el de siempre.
    expect(accountBalance(doc, "bcp", "2026-10-01")).toBe(80_000);
  });

  it("lo registrado después se suma o resta; lo de antes del mismo día ya estaba dentro", () => {
    const doc = base();
    doc.movements.push(
      { ...expense({ amountMinor: 1_000, date: HOY, accountId: "bcp" }), createdAt: CP_AT - 1 },
      { ...expense({ amountMinor: 5_000, date: HOY, accountId: "bcp" }), createdAt: CP_AT + 1 }
    );
    expect(accountBalance(doc, "bcp")).toBe(30_000);
  });

  it("la diferencia es lo que no se registró, y se achica si después anotas un gasto olvidado", () => {
    expect(accountCheckpointViews(base(), "bcp")[0]).toMatchObject({ computedMinor: 80_000, gapMinor: -45_000 });
    // Las lecturas se recuerdan por documento: el libro con el gasto olvidado es otro.
    const doc = base();
    doc.movements.push({ ...expense({ amountMinor: 15_000, date: "2026-10-15", accountId: "bcp" }), createdAt: CP_AT + 5 });
    expect(accountCheckpointViews(doc, "bcp")[0]).toMatchObject({ computedMinor: 65_000, gapMinor: -30_000 });
    // El saldo de hoy no se mueve: lo dijo el banco.
    expect(accountBalance(doc, "bcp")).toBe(35_000);
    // Y el gasto olvidado sí entra en su mes.
    const octubre = monthlyTrend(doc, 12).find((p) => p.month === "2026-10" && p.currency === "PEN");
    expect(octubre?.expenseMinor).toBe(15_000);
  });

  it("la diferencia no es un gasto ni un ingreso en ningún análisis", () => {
    const doc = base();
    const diciembre = monthlyTrend(doc, 12).find((p) => p.month === "2026-12");
    expect(diciembre?.expenseMinor ?? 0).toBe(0);
    expect(diciembre?.incomeMinor ?? 0).toBe(0);
    expect(netWorthByCurrency(doc, HOY).PEN).toBe(35_000);
  });

  it("una transferencia después del punto de partida conserva el dinero", () => {
    const doc = base();
    doc.accounts.push(account("caja"));
    doc.movements.push({ ...transfer({ amountMinor: 10_000, date: HOY, from: ref("account", "bcp"), to: ref("account", "caja") }), createdAt: CP_AT + 1 });
    expect(accountBalance(doc, "bcp") + accountBalance(doc, "caja")).toBe(35_000);
  });
});

describe("una tarjeta retomada desde hoy", () => {
  // Cierra el 4 y paga el 1, como la Visa Oro.
  const base = () => emptyDoc({
    creditCards: [{
      ...card("visa", { closingDay: 4, dueDay: 1 }),
      checkpoints: [{ id: "cp1", date: HOY, at: CP_AT, debtMinorByCurrency: { PEN: 25_000 }, statementMinorByCurrency: { PEN: 9_000 } }]
    }],
    movements: [
      expense({ amountMinor: 30_000, date: "2026-09-02", paymentMethod: "credit", cardId: "visa" }),
      // Doce cuotas de 10.00 desde octubre: ocho se facturan después del 4 de enero.
      expense({ amountMinor: 12_000, date: "2026-09-20", paymentMethod: "credit", cardId: "visa", installments: { count: 12, startMonth: "2026-10" } })
    ]
  });

  it("la deuda es la declarada y se reparte: estado cerrado, abierto y cuotas que ya conocía", () => {
    const doc = base();
    expect(cardDebt(doc, "visa")).toBe(25_000);
    expect(currentStatementBalance(doc, "visa", HOY)).toBe(9_000);
    expect(futureInstallmentBalance(doc, "visa", HOY)).toBe(8_000);
    expect(nextStatementAccruing(doc, "visa", HOY)).toBe(8_000);
    const parts = cardDebtBreakdown(doc, "visa", HOY)!.parts;
    for (const part of parts) expect(part.lines.reduce((sum, line) => sum + line.amountMinor, 0)).toBe(part.amountMinor);
  });

  it("lo nuevo se suma y los pagos nuevos descuentan; los viejos ya estaban dentro", () => {
    const doc = base();
    doc.accounts.push(account("bcp", "PEN", 100_000));
    doc.movements.push(
      transfer({ amountMinor: 30_000, date: "2026-10-01", from: ref("account", "bcp"), to: ref("card", "visa") }),
      { ...expense({ amountMinor: 500, date: "2026-12-13", paymentMethod: "credit", cardId: "visa" }), createdAt: CP_AT + 1 },
      { ...transfer({ amountMinor: 9_000, date: "2026-12-20", from: ref("account", "bcp"), to: ref("card", "visa") }), createdAt: CP_AT + 2 }
    );
    expect(cardDebt(doc, "visa")).toBe(16_500);
    expect(currentStatementBalance(doc, "visa", "2026-12-20")).toBe(0);
    expect(nextStatementAccruing(doc, "visa", "2026-12-20")).toBe(8_500);
  });

  it("el plan de cuotas sigue entero para Compromisos", () => {
    const doc = base();
    const plan = installmentOutlook(doc, "2026-12", 12, HOY).plans.find((p) => p.cardId === "visa")!;
    expect(plan).toMatchObject({ count: 12, financedMinor: 12_000, paidCount: 3, remainingMinor: 9_000 });
  });

  it("dice cuánto no se había registrado", () => {
    const view = cardCheckpointViews(base(), "visa")[0]!;
    expect(view).toMatchObject({ currency: "PEN", computedMinor: 42_000, debtMinor: 25_000, gapMinor: -17_000 });
  });
});

describe("el acto en la app", () => {
  it("retoma varias cuentas y tarjetas de una vez, y un deshacer lo devuelve entero", () => {
    const store = new FlowStore(new MemoryAdapter());
    const doc0 = store.getSnapshot().document;
    const cuenta = doc0.accounts.find((a) => a.deletedAt == null)!.id;
    expect(store.upsertCard({ name: "Visa", currency: "PEN", creditLimitMinor: 500_000, closingDay: 4, dueDay: 1 })).toBe(true);
    const tarjeta = store.getSnapshot().document.creditCards[0]!.id;
    expect(store.retakeFrom({
      accounts: [{ id: cuenta, balanceMinor: 123_400 }],
      cards: [{ id: tarjeta, debtMinorByCurrency: { PEN: 50_000 }, statementMinorByCurrency: { PEN: 20_000 } }]
    })).toBe(true);
    const doc = store.getSnapshot().document;
    expect(accountBalance(doc, cuenta)).toBe(123_400);
    expect(cardDebt(doc, tarjeta)).toBe(50_000);
    expect(doc.movements.filter((m) => m.deletedAt == null)).toHaveLength(0);
    expect(store.undo()).toBe(true);
    expect(accountBalance(store.getSnapshot().document, cuenta)).toBe(0);
    expect(cardDebt(store.getSnapshot().document, tarjeta)).toBe(0);
  });

  it("no acepta un pago del mes mayor que la deuda ni una fecha futura", () => {
    const store = new FlowStore(new MemoryAdapter());
    expect(store.upsertCard({ name: "Visa", currency: "PEN", creditLimitMinor: 500_000, closingDay: 4, dueDay: 1 })).toBe(true);
    const tarjeta = store.getSnapshot().document.creditCards[0]!.id;
    expect(store.retakeFrom({ cards: [{ id: tarjeta, debtMinorByCurrency: { PEN: 100 }, statementMinorByCurrency: { PEN: 200 } }] })).toBe(false);
    expect(store.retakeFrom({ date: "2999-01-01", cards: [{ id: tarjeta, debtMinorByCurrency: { PEN: 100 } }] })).toBe(false);
  });

  /* Gonzalo, 2026-12-12: «la casa también está empezando de 0». La cuenta común
     arranca de lo que dice el banco; tarjetas, la casa no tiene. */
  it("la casa retoma su cuenta común desde el saldo del banco", () => {
    const store = new FlowStore(new MemoryAdapter());
    const personal = store.getSnapshot().registry.activeProfileId;
    const casa = store.createProfile("Casa", "shared", [personal]);
    expect(casa).not.toBeNull();
    expect(store.switchProfile(casa!.id)).toBe(true);
    expect(store.upsertAccount({ name: "Cuenta común", currency: "PEN", kind: "bank", openingBalanceMinor: 165_040, openingAsOf: "2026-09-23", holderProfileIds: [personal] })).toBe(true);
    const comun = store.getSnapshot().document.accounts.find((a) => a.deletedAt == null && a.name === "Cuenta común")!;
    expect(store.retakeFrom({ accounts: [{ id: comun.id, balanceMinor: 54_020 }] })).toBe(true);
    expect(store.getSnapshot().document.accounts.find((a) => a.id === comun.id)!.checkpoints!.at(-1)!.adjust).toBe(true);
    expect(accountBalance(store.getSnapshot().document, comun.id)).toBe(54_020);
    expect(store.retakeFrom({ cards: [{ id: "cualquiera", debtMinorByCurrency: { PEN: 1 } }] })).toBe(false);
    expect(store.getSnapshot().notice?.message).toMatch(/casa/);
  });

  it("quitar el punto de partida vuelve a contar como antes", () => {
    const store = new FlowStore(new MemoryAdapter());
    const cuenta = store.getSnapshot().document.accounts.find((a) => a.deletedAt == null)!.id;
    expect(store.retakeFrom({ accounts: [{ id: cuenta, balanceMinor: 9_900 }] })).toBe(true);
    const cp = store.getSnapshot().document.accounts.find((a) => a.id === cuenta)!.checkpoints![0]!.id;
    expect(store.removeCheckpoint(cp)).toBe(true);
    expect(accountBalance(store.getSnapshot().document, cuenta)).toBe(0);
  });
});

describe("volver después de una pausa", () => {
  const alquiler = { id: "r1", label: "Alquiler", type: "expense" as const, amountMinor: 150_000, cadence: "monthly" as const, dueDay: 5, categoryId: "food", paymentMethod: "debit" as const, accountId: "bcp", startDate: "2026-01-01", updatedAt: T0 };

  it("reconoce la pausa desde lo último registrado", () => {
    const doc = emptyDoc({ accounts: [account("bcp")], movements: [expense({ amountMinor: 100, date: "2026-10-03", accountId: "bcp" })] });
    expect(registrationPause(doc, HOY)).toEqual({ lastDate: "2026-10-03", days: 70 });
    expect(registrationPause(doc, "2026-10-10")).toBeNull();
    // Un libro sin nada no está en pausa: está nuevo.
    expect(registrationPause(emptyDoc(), HOY)).toBeNull();
    // Después de retomar, la pausa se acaba aunque todavía no registres nada.
    const retomado = emptyDoc({ ...doc, accounts: [{ ...account("bcp"), checkpoints: [{ id: "c", date: HOY, at: CP_AT, balanceMinor: 0 }] }] });
    expect(registrationPause(retomado, HOY)).toBeNull();
  });

  it("lista los fijos sin confirmar de la pausa, y omitirlos los quita de «por confirmar»", () => {
    const doc = emptyDoc({ accounts: [account("bcp")], recurringRules: [alquiler] });
    // La misma ventana que «Por confirmar»: dos ciclos hacia atrás.
    expect(missedDuesBefore(doc, HOY)).toEqual([{ ruleId: "r1", label: "Alquiler", type: "expense", dates: ["2026-11-05", "2026-12-05"], amountMinor: 2 * alquiler.amountMinor, currency: "PEN" }]);
    const omitido = emptyDoc({ ...doc, recurringRules: [{ ...alquiler, skippedDates: ["2026-11-05", "2026-12-05"] }] });
    expect(missedDuesBefore(omitido, HOY)).toEqual([]);
    expect(upcomingDues(omitido, HOY, 0).filter((due) => due.overdue)).toEqual([]);
  });
});
