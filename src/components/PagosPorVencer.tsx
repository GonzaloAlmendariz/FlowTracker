/* Pagos por vencer, al abrir la app (DEU-01). Con uno solo basta el aviso
 * corto; con varios se ven juntos, por fecha, y se paga el primero desde aquí. */
import { formatMoney } from "../data/money";
import { dayMonthLabel } from "../data/format";
import type { DebtAlert } from "../state/debtAlerts";
import { DetailSheet } from "./TaskPrimitives";
import { HojaPie } from "./HojaPie";

const when = (alert: DebtAlert) => `Vence ${alert.daysAway === 0 ? "hoy" : alert.daysAway === 1 ? "mañana" : `en ${alert.daysAway} días`}, ${dayMonthLabel(alert.date)}`;

export function PagosPorVencer({ alerts, onPay, onSeeAll, onClose }: { alerts: DebtAlert[]; onPay: (alert: DebtAlert) => void; onSeeAll: () => void; onClose: () => void }) {
  const first = alerts[0];
  return (
    <DetailSheet open={first != null} title="Pagos por vencer" onClose={onClose}>
      <div className="pagos-por-vencer">
        <ul>
          {alerts.map((alert) => (
            <li key={`${alert.id}:${alert.date}`} className="saldos-tarjeta saldos-dato">
              <span>{alert.name}<small>{when(alert)}</small></span>
              <strong>{alert.amounts.map((one) => <span key={one.currency}>{formatMoney(one.amountMinor, one.currency)}</span>)}</strong>
            </li>
          ))}
        </ul>
        <HojaPie>
          <button type="button" className="button-secondary" onClick={onSeeAll}>Ver todos</button>
          {first && <button type="button" className="button-primary" onClick={() => onPay(first)}>Pagar {first.name}</button>}
        </HojaPie>
      </div>
    </DetailSheet>
  );
}
