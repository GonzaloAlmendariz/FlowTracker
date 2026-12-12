/* ¿Cuánto podrías ahorrar? (Gonzalo, 2026-12-12). Números de tu propio
   libro, sin recomendar dónde ponerlos (ADR-0004). Ver `data/savingsRoom.ts`. */
import { formatMoney } from "../data/money";
import type { SavingsRoom } from "../data/savingsRoom";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";

const monthYear = (iso: string) => new Intl.DateTimeFormat("es-PE", { month: "short", year: "numeric" }).format(new Date(`${iso}T12:00:00`)).replace(".", "");
const monthsText = (months: number) => (months <= 1 ? "en 1 mes" : months < 12 ? `en ${months} meses` : `en ${Math.floor(months / 12)} ${Math.floor(months / 12) === 1 ? "año" : "años"}${months % 12 ? ` y ${months % 12} ${months % 12 === 1 ? "mes" : "meses"}` : ""}`);

export function SavingsRoomPanel({ room, onOpenGoals }: { room: SavingsRoom; onOpenGoals: () => void }) {
  const m = (minor: number) => formatMoney(minor, room.currency);
  const committed = Math.max(0, room.salaryMinor - room.freeMinor);
  return (
    <DomainPanel className="savings-room">
      <PanelHeading title="Cuánto podrías ahorrar">
        <button type="button" className="panel-link" onClick={onOpenGoals}>Metas</button>
      </PanelHeading>
      <div className="panel-body">
        <p className="savings-room-figure">
          <strong>{m(room.roomMinor)}</strong>
          <span>{room.roomMinor > 0 ? `al ciclo · ${Math.round(room.roomShare * 100)} % de tu sueldo` : "al ciclo: lo libre se va en tu gasto de siempre"}</span>
        </p>
        <dl className="savings-room-steps">
          <div><dt>Tu sueldo</dt><dd>{m(room.salaryMinor)}</dd></div>
          <div><dt>Casa, fijos y tarjetas</dt><dd>−{m(committed)}</dd></div>
          <div><dt>{room.habitualCycleMinor != null ? "Tu gasto del día a día" : "Tu gasto del día a día (aún sin historia)"}</dt><dd>−{m(room.habitualCycleMinor ?? 0)}</dd></div>
          <div className="is-total"><dt>Podrías apartar</dt><dd>{m(room.roomMinor)}</dd></div>
        </dl>
        {room.goals.length > 0 ? (
          <ul className="savings-room-goals">
            {room.goals.map((goal) => (
              <li key={goal.goalId}>
                <span>{goal.emoji ? `${goal.emoji} ` : ""}{goal.name}<small>faltan {m(goal.remainingMinor)}</small></span>
                <span>
                  {goal.monthsAtRoom != null ? `Sola, ${monthsText(goal.monthsAtRoom)}` : "Sin margen este ciclo"}
                  {goal.requiredMonthlyMinor != null && goal.targetDate && <small>{`Para ${monthYear(goal.targetDate)}: ${m(goal.requiredMonthlyMinor)} al mes`}</small>}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        {(() => {
          const dated = room.goals.filter((goal) => goal.requiredMonthlyMinor != null);
          if (dated.length < 2) return null;
          const need = dated.reduce((sum, goal) => sum + (goal.requiredMonthlyMinor ?? 0), 0);
          return <p className="household-rule">{`Llegar a tiempo a las ${dated.length} metas con fecha pide ${m(need)} al mes: ${need <= room.roomMinor ? `cabe, y quedan ${m(room.roomMinor - need)}` : `faltan ${m(need - room.roomMinor)}`}.`}</p>;
        })()}
        {room.goals.length === 0 && (
          <p className="household-rule">Crea una meta en Plan › Metas y aquí verás en cuánto tiempo llegas.</p>
        )}
        <small className="field-hint">«Sola»: si todo lo que podrías apartar fuera a esa meta. Cuentas hechas con tu propio libro: el gasto del día a día es tu promedio reciente con débito y efectivo. No es una recomendación.</small>
      </div>
    </DomainPanel>
  );
}
