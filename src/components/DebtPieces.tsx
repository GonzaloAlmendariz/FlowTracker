/* Dos recorridos cortos de Deudas (Gonzalo, 2026-12-25), hechos solo con CSS:
 *   - una deuda con una persona se llena con cada pago, como un ahorro;
 *   - un acuerdo toma la deuda de la tarjeta y la parte en sus pagos.
 * Una pieza nueva entra al montarse; las que ya estaban no se repiten. */
import { useMemo, type CSSProperties } from "react";

export interface DebtPayment { id: string; amountMinor: number }

/** Lo pagado, pieza por pieza, sobre el total de la deuda. */
export function DebtFill({ name, totalMinor, paidMinor, payments, percent }: {
  name: string; totalMinor: number; paidMinor: number;
  /** Del más antiguo al más reciente. */
  payments: DebtPayment[]; percent: number;
}) {
  const pieces = useMemo(() => {
    /* Un ajuste del saldo cambia lo pagado sin ser un pago: la diferencia va en
       una pieza propia, y las piezas suman siempre lo pagado. */
    const recorded = payments.reduce((sum, payment) => sum + payment.amountMinor, 0);
    const list = recorded < paidMinor ? [{ id: "previo", amountMinor: paidMinor - recorded }, ...payments] : payments;
    let left = paidMinor;
    return list.flatMap((payment) => { const amountMinor = Math.min(payment.amountMinor, left); left -= amountMinor; return amountMinor > 0 ? [{ id: payment.id, amountMinor }] : []; });
  }, [payments, paidMinor]);
  let start = 0;
  return (
    <div className="deuda-vaso" role="progressbar" aria-label={`Avance de ${name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${percent}% pagado`}>
      {pieces.map((piece, index) => {
        const left = start;
        start += piece.amountMinor;
        return <i key={piece.id} style={{ left: `${(left / totalMinor) * 100}%`, width: `${(piece.amountMinor / totalMinor) * 100}%`, "--orden": Math.min(index, 8) } as CSSProperties} />;
      })}
    </div>
  );
}

/** La deuda de la tarjeta pasa al acuerdo y se parte en sus pagos. */
export function AgreementRoute({ fromLabel, owedMinor, dues, m }: {
  fromLabel: string; owedMinor: number; dues: { amountMinor: number; paid?: boolean }[]; m: (minor: number) => string;
}) {
  const totalMinor = dues.reduce((sum, due) => sum + due.amountMinor, 0);
  const scale = Math.max(owedMinor, totalMinor);
  if (owedMinor <= 0 || totalMinor <= 0) return null;
  const share = (minor: number) => `${(minor / scale) * 100}%`;
  let start = 0;
  const paid = dues.some((due) => due.paid);
  return (
    <figure className="acuerdo-ruta" key={`${dues.length}:${owedMinor}`} data-muchos={dues.length > 40 || undefined}>
      <figcaption><span>{fromLabel}</span><b>{m(owedMinor)}</b></figcaption>
      <div className="acuerdo-bandeja is-antes" aria-hidden="true"><i style={{ left: 0, width: share(owedMinor) }} />{totalMinor > owedMinor && <i className="is-interes" style={{ left: share(owedMinor), width: share(totalMinor - owedMinor) }} />}</div>
      <p><span>{dues.length === 1 ? "Pago único" : `${dues.length} pagos`}</span><b>{m(totalMinor)}</b></p>
      <div className="acuerdo-bandeja" aria-hidden="true">
        {dues.map((due, index) => {
          const left = start;
          start += due.amountMinor;
          return <i key={index} className={due.paid ? "is-paid" : undefined} style={{ left: share(left), width: share(due.amountMinor), "--orden": Math.min(index, 14) } as CSSProperties} />;
        })}
        {totalMinor < owedMinor && <i className="is-descuento" style={{ left: share(totalMinor), width: share(owedMinor - totalMinor) }} />}
      </div>
      <p className="ruta-leyenda">
        {paid && <span><i className="is-pagado" />Pagado</span>}
        <span><i className="is-debe" />Por pagar</span>
        {totalMinor > owedMinor && <span><i className="is-interes" />Intereses y cargos {m(totalMinor - owedMinor)}</span>}
        {totalMinor < owedMinor && <span><i className="is-descuento" />Descuento</span>}
      </p>
    </figure>
  );
}
