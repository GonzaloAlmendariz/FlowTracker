/* Cómo quedan la cuenta y la deuda cuando ya se guardó un saldo del banco de
 * ese día o de después (DEU-60). */
import { formatMoney } from "../data/money";
import { dayMonthLabel } from "../data/format";
import { horaDe } from "../lib/cuando";
import type { SavedBalance } from "../state/savedBalance";
import { SwitchRow } from "./ProductPrimitives";

export function SaldosDelPago({ saved, inBalance, onInBalance, account, leftMinor, debt, paidMinor }: {
  saved: SavedBalance; inBalance: boolean; onInBalance: (value: boolean) => void;
  account?: { name: string; balanceMinor: number; currency: string }; leftMinor: number;
  debt: { name: string; minor: number; currency: string }; paidMinor: number;
}) {
  if (!saved.date || saved.at == null) return null;
  const fila = (name: string, minor: number, currency: string, movedMinor: number, kept: boolean, today: string) => {
    const after = kept ? minor : minor - movedMinor;
    return <div><dt>{name}<small>{after === minor ? "Sin cambio" : `${today}: ${formatMoney(minor, currency)}`}</small></dt><dd>{formatMoney(after, currency)}</dd></div>;
  };
  return (
    <section className="hoja-bloque saldos-del-pago">
      <p className="detail-note">Saldos guardados el {dayMonthLabel(saved.date)}, {horaDe(saved.at)}</p>
      {saved.sameDay && <SwitchRow className="retake-check" checked={inBalance} onChange={onInBalance} label="Incluido en los saldos" detail="El banco ya había descontado el pago" />}
      <h3>Después del pago</h3>
      <dl className="cost-figures">
        {account && fila(account.name, account.balanceMinor, account.currency, leftMinor, saved.accountKept, "Saldo de hoy")}
        {fila(debt.name, debt.minor, debt.currency, paidMinor, saved.debtKept, "Deuda de hoy")}
      </dl>
    </section>
  );
}
