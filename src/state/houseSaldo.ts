/* El destino del saldo de un ciclo de la casa, sobre un documento y sin estado (CAS-70). */
import { todayISO } from "../data/dates";
import { idDerivado } from "../data/derivedId";
import { monthName } from "../data/format";
import type { HouseSaldo, SaldoDestino } from "../data/houseSaldo";
import type { Account, HouseholdAgreement, ProfileDocument, TransferMovement } from "../data/model";
import { isLive } from "../data/selectors";

const SAVINGS_NAME = "Ahorro de la casa";

/** El libro con el saldo en su destino. Se quita primero el anterior, así que
 *  cambiar de idea no deja un descuento ni un movimiento sueltos. */
export function withSaldoDestino(doc: ProfileDocument, saldo: HouseSaldo, members: string[], destino: SaldoDestino, t: number): ProfileDocument {
  const agreements = (doc.householdAgreements ?? []).map((row): HouseholdAgreement => {
    if (!row.saldoCredit?.[saldo.cycle]) return row;
    const { [saldo.cycle]: _anterior, ...rest } = row.saldoCredit;
    return { ...row, saldoCredit: Object.keys(rest).length ? rest : undefined, updatedAt: t };
  });
  const movements = doc.movements.map((m) => (isLive(m) && m.kind === "transfer" && m.saldoOf === saldo.cycle ? { ...m, deletedAt: t, updatedAt: t } : m));
  const next = { ...doc, householdAgreements: agreements, movements };

  if (destino === "descontar") {
    const rows = [...agreements];
    for (const part of saldo.parts) {
      if (part.amountMinor <= 0) continue;
      const credit = { [saldo.cycle]: { cycle: saldo.discountCycle, amountMinor: part.amountMinor } };
      const index = rows.findIndex((row) => isLive(row) && row.profileId === part.profileId);
      if (index >= 0) rows[index] = { ...rows[index]!, saldoCredit: { ...rows[index]!.saldoCredit, ...credit }, updatedAt: t };
      else rows.push({ id: idDerivado("agree", [doc.profileId, part.profileId], (id) => rows.some((row) => row.id === id)), profileId: part.profileId, saldoCredit: credit, updatedAt: t });
    }
    return { ...next, householdAgreements: rows };
  }
  if (destino === "ahorro") {
    const common = doc.accounts.find((account) => account.id === saldo.accountId)!;
    const date = todayISO();
    // El mismo id en los dos teléfonos: si ambos la crean a la vez, queda una.
    const savings: Account = saldo.savings ?? {
      id: idDerivado("ahorro", [doc.profileId], (id) => doc.accounts.some((account) => account.id === id)),
      name: SAVINGS_NAME, kind: "bank", liquidity: "ahorro", currency: common.currency, openingBalanceMinor: 0, openingAsOf: date,
      holderProfileIds: members, colorRole: "savings", iconKey: "bank", updatedAt: t
    };
    const transfer: TransferMovement = {
      id: idDerivado("saldo", [doc.profileId, saldo.cycle], (id) => movements.some((m) => m.id === id)),
      kind: "transfer", amountMinor: saldo.amountMinor, date, note: `Saldo de ${monthName(saldo.cycle)}`, saldoOf: saldo.cycle,
      from: { kind: "account", id: common.id }, to: { kind: "account", id: savings.id }, createdAt: t, updatedAt: t
    };
    return { ...next, accounts: saldo.savings ? doc.accounts : [...doc.accounts, savings], movements: [transfer, ...movements] };
  }
  return next;
}
