/* ¿Capacidad de ahorro? (Gonzalo, 2026-12-12). Números de tu propio
   libro, sin recomendar dónde ponerlos (ADR-0004). Ver `data/savingsRoom.ts`.
   «Se ve como un bloque de texto»: el sueldo se dibuja en una barra de tres
   tramos y cada meta va en su propia tarjeta. */
import type { CSSProperties } from "react";
import { formatMoney } from "../data/money";
import type { SavingsRoom } from "../data/savingsRoom";
import { DomainPanel, PanelHeading } from "./ProductPrimitives";
import { Glifo } from "./Glifo";

const monthYear = (iso: string) => new Intl.DateTimeFormat("es-PE", { month: "short", year: "numeric" }).format(new Date(`${iso}T12:00:00`)).replace(".", "");
const monthsText = (months: number) => (months <= 1 ? "1 mes" : months < 12 ? `${months} meses` : `${Math.floor(months / 12)} ${Math.floor(months / 12) === 1 ? "año" : "años"}${months % 12 ? ` y ${months % 12} ${months % 12 === 1 ? "mes" : "meses"}` : ""}`);

const TONES = {
  committed: "var(--color-data-housing)",
  daily: "var(--color-data-leisure)",
  room: "var(--color-data-income)"
} as const;

export function SavingsRoomPanel({ room, onOpenGoals }: { room: SavingsRoom; onOpenGoals: () => void }) {
  const m = (minor: number) => formatMoney(minor, room.currency);
  const committed = Math.max(0, room.salaryMinor - room.freeMinor);
  const daily = room.habitualCycleMinor ?? 0;
  const whole = Math.max(1, committed + daily + room.roomMinor);
  const pct = (part: number) => `${(Math.max(0, part) / whole) * 100}%`;
  const slices = [
    { key: "committed", label: "Casa, fijos y tarjetas", amount: committed, tone: TONES.committed },
    { key: "daily", label: room.habitualCycleMinor != null ? "Gasto diario" : "Gasto diario (sin historial)", amount: daily, tone: TONES.daily },
    { key: "room", label: "Disponible para ahorrar", amount: room.roomMinor, tone: TONES.room }
  ];
  const dated = room.goals.filter((goal) => goal.requiredMonthlyMinor != null);
  const need = dated.reduce((sum, goal) => sum + (goal.requiredMonthlyMinor ?? 0), 0);

  return (
    <DomainPanel className="savings-room">
      <PanelHeading title="Capacidad de ahorro">
        <button type="button" className="pill-button" onClick={onOpenGoals}>Ver ahorro</button>
      </PanelHeading>
      <div className="panel-body savings-room-body">
        <section className="savings-room-card">
          <p className="savings-room-figure">
            <strong>{m(room.roomMinor)}</strong>
            <span>{room.roomMinor > 0 ? `${Math.round(room.roomShare * 100)}% de tu sueldo de ${m(room.salaryMinor)}` : "al ciclo, después del gasto diario"}</span>
          </p>
          <span className="savings-room-bar" role="img" aria-label={slices.map((slice) => `${slice.label}: ${m(slice.amount)}`).join(", ")}>
            {slices.map((slice) => slice.amount > 0 && <i key={slice.key} style={{ width: pct(slice.amount), background: slice.tone }} />)}
          </span>
          <ul className="savings-room-legend">
            {slices.map((slice) => (
              <li key={slice.key} className={slice.key === "room" ? "is-room" : undefined}>
                <span className="savings-room-dot" style={{ "--dot": slice.tone } as CSSProperties} aria-hidden="true" />
                <span>{slice.label}</span>
                <strong>{m(slice.amount)}</strong>
              </li>
            ))}
          </ul>
        </section>

        {room.goals.length > 0 ? (
          <>
            <ul className="savings-room-goals">
              {room.goals.map((goal) => {
                const fits = goal.requiredMonthlyMinor == null || goal.requiredMonthlyMinor <= room.roomMinor;
                return (
                  <li key={goal.goalId} className="savings-room-card">
                    <div className="savings-goal-head">
                      <strong><Glifo emoji={goal.emoji} antes />{goal.name}</strong>
                      <span>Pendiente: {m(goal.remainingMinor)}</span>
                    </div>
                    <div className="savings-goal-facts">
                      <span>{goal.monthsAtRoom != null ? `Con toda la capacidad de ahorro: ${monthsText(goal.monthsAtRoom)}` : "Sin capacidad de ahorro este ciclo"}</span>
                      {goal.requiredMonthlyMinor != null && goal.targetDate && (
                        <span className={fits ? undefined : "is-over"}>{`Para ${monthYear(goal.targetDate)}: ${m(goal.requiredMonthlyMinor)} al mes`}</span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            {dated.length >= 2 && (
              <div className={`savings-room-fit ${need <= room.roomMinor ? "is-ok" : "is-over"}`}>
                <span>{`Aporte para ${dated.length} ahorros`}</span>
                <strong>{`${m(need)} al mes`}</strong>
                <small>{need <= room.roomMinor ? `Margen restante: ${m(room.roomMinor - need)}` : `Faltante: ${m(need - room.roomMinor)} al mes`}</small>
              </div>
            )}
          </>
        ) : (
          <button type="button" className="savings-room-card savings-room-empty" onClick={onOpenGoals}>Crea un ahorro para calcular su plazo.</button>
        )}
        <small className="savings-room-note">Gasto diario: promedio reciente con débito y efectivo. No es una recomendación.</small>
      </div>
    </DomainPanel>
  );
}
