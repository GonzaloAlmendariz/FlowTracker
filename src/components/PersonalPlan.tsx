/* Plan del perfil personal (Gonzalo, 2026-09-26).
 *
 * «Este ciclo» es un reparto que hace ÉL: lo que hay para el ciclo, y cada
 * categoría con − / + (o su monto escrito) hasta que cuadra. La barra se llena
 * con el color de cada categoría; lo que falta repartir va rayado; si se pasa,
 * la barra lo dice. La app no propone montos.
 *
 * «Próximos» muestra el sueldo de los ciclos que vienen contra lo que ya tiene
 * dueño: la parte de la casa (con las cuotas de la lavadora) y los fijos. */
import { useEffect, useMemo, useRef, useState } from "react";
import type { ProfileDocument } from "../data/model";
import { formatMoney, parseMoneyToMinor } from "../data/money";
import { dayMonthLabel } from "../data/format";
import { financialMonthRange, todayISO } from "../data/dates";
import { categoryReading } from "../data/readings";
import type { PersonalCycleView } from "../data/personalCycle";
import { store } from "../state/useStore";
import { DetailSheet } from "./TaskPrimitives";
import { FieldError } from "./FormFeedback";

const STEP = 1000; // S/ 10
const HOUSE_GROUP = "pg-casa";
const live = <T extends { deletedAt?: number; archived?: boolean }>(item: T) => item.deletedAt == null && !item.archived;
const pct = (part: number, whole: number) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);
const TONES = ["var(--color-data-food)", "var(--color-data-transport)", "var(--color-data-leisure)", "var(--color-data-housing-fill)", "var(--color-data-income)", "var(--color-data-other)", "var(--color-accent-primary)", "var(--color-data-outflow)"];

export function PlanCycle({ doc, monthKey, view, onManageFixed }: { doc: ProfileDocument; monthKey: string; view: PersonalCycleView | null; onManageFixed: () => void }) {
  const today = todayISO();
  const currency = view?.currency ?? "PEN";
  const m = (minor: number) => formatMoney(minor, currency);
  const reading = useMemo(() => categoryReading(doc, monthKey, "expense", currency, today), [doc, monthKey, currency, today]);
  const spentOf = new Map(reading.rows.map((row) => [row.id, row.amountMinor]));
  const groupOrder = new Map(doc.categoryGroups.filter(live).map((group) => [group.id, group.sortOrder ?? 0]));
  const categories = doc.categories.filter(live).filter((category) => category.groupId !== HOUSE_GROUP)
    .sort((a, b) => (groupOrder.get(a.groupId ?? "") ?? 99) - (groupOrder.get(b.groupId ?? "") ?? 99) || (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

  /* Lo que hay para el ciclo: lo disponible hasta el sueldo más lo que ya se
     gastó en estas categorías en el ciclo (sigue siendo del mismo reparto). */
  const spentPersonal = categories.reduce((total, category) => total + (spentOf.get(category.id) ?? 0), 0);
  const base = (view?.availableMinor ?? 0) + spentPersonal;

  // Montos locales para que − / + respondan al instante; se guardan al soltar.
  const [amounts, setAmounts] = useState<Record<string, number>>(() => Object.fromEntries(categories.map((category) => [category.id, category.budgetMinor ?? 0])));
  useEffect(() => { setAmounts(Object.fromEntries(categories.map((category) => [category.id, category.budgetMinor ?? 0]))); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);
  const timers = useRef(new Map<string, number>());
  const save = (id: string, minor: number) => {
    const category = doc.categories.find((candidate) => candidate.id === id);
    if (!category) return;
    window.clearTimeout(timers.current.get(id));
    timers.current.set(id, window.setTimeout(() => store.upsertCategory({ id, name: category.name, budgetMinor: minor > 0 ? minor : undefined }), 600));
  };
  const setAmount = (id: string, minor: number) => {
    const next = Math.max(0, minor);
    setAmounts((current) => ({ ...current, [id]: next }));
    save(id, next);
  };

  const assigned = categories.reduce((total, category) => total + (amounts[category.id] ?? 0), 0);
  const free = base - assigned;
  const [typing, setTyping] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const typed = categories.find((category) => category.id === typing);
  const fixedRules = doc.recurringRules.filter(live).filter((rule) => rule.type === "expense");

  return (
    <div className="domain-view personal-plan" id="plan-panel" role="tabpanel" aria-label="Plan · Este ciclo">
      <section className="house-card plan-reparto-head">
        <div className="house-section-head"><span className="house-eyebrow">Para este ciclo</span><strong className="plan-reparto-base">{m(base)}</strong></div>
        <span className={`plan-reparto-bar ${free < 0 ? "is-over" : ""}`.trim()} role="img"
          aria-label={`Repartido ${m(assigned)} de ${m(base)}${free < 0 ? `; excedido por ${m(-free)}` : `; por repartir ${m(free)}`}`}>
          {categories.map((category, index) => (amounts[category.id] ?? 0) > 0 && (
            <i key={category.id} style={{ width: `${pct(amounts[category.id], Math.max(base, assigned))}%`, background: TONES[index % TONES.length] }} />
          ))}
          {free > 0 && <i className="is-free" />}
        </span>
        <div className="plan-reparto-state">
          <span className={free < 0 ? "is-over" : assigned > 0 && free === 0 ? "is-done" : undefined}>
            {free < 0 ? "Excedido" : assigned === 0 ? "Sin repartir" : free === 0 ? "Repartido" : "Por repartir"}
          </span>
          <strong className={free < 0 ? "is-over" : undefined}>{m(Math.abs(free))}</strong>
        </div>
        {view && <span className="house-legend"><span>Disponible hasta el {dayMonthLabel(view.untilDate)}: {m(view.availableMinor)}</span>{spentPersonal > 0 && <span>Ya gastado en el ciclo: {m(spentPersonal)}</span>}</span>}
      </section>

      <ul className="house-card house-list plan-reparto-list">
        {categories.map((category, index) => {
          const amount = amounts[category.id] ?? 0;
          const spent = spentOf.get(category.id) ?? 0;
          const left = amount - spent;
          return (
            <li key={category.id} className="plan-reparto-row">
              <span className="house-glyph" aria-hidden="true">{category.emoji ?? "•"}</span>
              <span className="plan-reparto-name">
                <b>{category.name}</b>
                <span className="house-bar" aria-hidden="true"><i style={{ width: `${amount > 0 ? pct(Math.max(0, left), amount) : 0}%`, background: TONES[index % TONES.length] }} /></span>
                <small>{amount > 0 ? (left >= 0 ? `quedan ${m(left)}` : `pasado por ${m(-left)}`) : spent > 0 ? `gastado ${m(spent)}` : " "}</small>
              </span>
              <button type="button" className="plan-step" aria-label={`Quitar S/ 10 a ${category.name}`} onClick={() => setAmount(category.id, amount - STEP)} disabled={amount === 0}>−</button>
              <button type="button" className="plan-amount" onClick={() => setTyping(category.id)} aria-label={`${category.name}: ${m(amount)}. Escribir el monto`} aria-haspopup="dialog">{Math.round(amount / 100).toLocaleString("es-PE")}</button>
              <button type="button" className="plan-step" aria-label={`Sumar S/ 10 a ${category.name}`} onClick={() => setAmount(category.id, amount + STEP)}>+</button>
            </li>
          );
        })}
      </ul>

      {assigned > 0 && (
        <div className="house-budget-tools"><button type="button" className="pill-button" onClick={() => setResetting(true)} aria-haspopup="dialog">Empezar de cero</button></div>
      )}

      {fixedRules.length > 0 && (
        <section className="house-section" aria-label="Gastos fijos">
          <header className="house-section-head"><h2>Gastos fijos</h2><button type="button" className="panel-link" onClick={onManageFixed}>Gestionar</button></header>
          <ul className="house-card house-list">
            {fixedRules.map((rule) => {
              const card = rule.cardId ? doc.creditCards.find((candidate) => candidate.id === rule.cardId) : undefined;
              return (
                <li key={rule.id} className="house-row is-static" data-kind="fecha">
                  <span className="house-glyph" aria-hidden="true">{doc.categories.find((c) => c.id === rule.categoryId)?.emoji ?? "🧾"}</span>
                  <span className="house-row-name">{rule.label}<small>{[rule.dueDay ? `Día ${rule.dueDay}` : "Sin día", card?.name].filter(Boolean).join(" · ")}</small></span>
                  <span className="house-row-figure"><strong>{formatMoney(rule.amountMinor, rule.cardCurrency ?? currency)}</strong></span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <DetailSheet open={Boolean(typed)} title={typed?.name ?? ""} onClose={() => setTyping(null)}>
        {typed && <AmountForm initial={amounts[typed.id] ?? 0} currency={currency} free={free + (amounts[typed.id] ?? 0)} onSave={(minor) => { setAmount(typed.id, minor); setTyping(null); }} />}
      </DetailSheet>
      <DetailSheet open={resetting} title="Empezar de cero" onClose={() => setResetting(false)}>
        <section className="house-detail">
          <p className="house-quiet">Todas las categorías vuelven a 0. Lo gastado no cambia.</p>
          <div className="house-actions">
            <button type="button" className="button-secondary" onClick={() => setResetting(false)}>Cancelar</button>
            <button type="button" className="button-primary" onClick={() => { for (const category of categories) setAmount(category.id, 0); setResetting(false); }}>Poner todo en 0</button>
          </div>
        </section>
      </DetailSheet>
    </div>
  );
}

function AmountForm({ initial, currency, free, onSave }: { initial: number; currency: string; free: number; onSave: (minor: number) => void }) {
  const [value, setValue] = useState(initial > 0 ? (initial / 100).toFixed(2) : "");
  const [error, setError] = useState<string>();
  const minor = value.trim() ? parseMoneyToMinor(value, currency) : 0;
  return (
    <form className="panel-form house-detail" onSubmit={(event) => {
      event.preventDefault();
      if (minor == null || minor < 0) { setError("Escribe un monto válido."); return; }
      onSave(minor);
    }}>
      <label className={`field ${error ? "is-error" : ""}`}>
        <span>Monto del ciclo</span>
        <span className="input-affix"><b>{currency === "USD" ? "$" : "S/"}</b><input autoFocus inputMode="decimal" value={value} placeholder="0.00" onChange={(event) => { setValue(event.target.value); setError(undefined); }} aria-invalid={Boolean(error)} /></span>
        <FieldError id="plan-amount-error">{error}</FieldError>
        <small className="field-hint">Libre para repartir: {formatMoney(Math.max(0, free - (minor ?? 0)), currency)}</small>
      </label>
      <button className="button-primary" type="submit">Guardar</button>
    </form>
  );
}

/* ───────────────────────────── Próximos ciclos ───────────────────────────── */

export interface UpcomingCycleRow { cycle: string; salaryMinor: number; houseMinor: number; cuotasMinor: number; fixedMinor: number }

export function PlanUpcoming({ rows, currency, startDay }: { rows: UpcomingCycleRow[]; currency: string; startDay: number }) {
  const m = (minor: number) => formatMoney(minor, currency);
  if (rows.length === 0) return <p className="house-quiet">Sin sueldo fijo declarado: no hay ciclos que proyectar.</p>;
  const label = (cycle: string) => new Intl.DateTimeFormat("es-PE", { month: "short" }).format(new Date(`${financialMonthRange(cycle, startDay).endDate}T12:00:00`)).replace(".", "");
  const lowest = rows.reduce((min, row) => Math.min(min, row.salaryMinor - row.houseMinor - row.fixedMinor), Number.POSITIVE_INFINITY);
  return (
    <div className="domain-view personal-plan" id="plan-panel" role="tabpanel" aria-label="Plan · Próximos">
      <section className="house-card">
        <div className="house-section-head"><span className="house-eyebrow">Sueldo {m(rows[0].salaryMinor)}</span>{Number.isFinite(lowest) && <span className="house-chip">Mínimo {m(lowest)}</span>}</div>
        <div className="plan-cycles">
          {rows.map((row) => {
            const house = row.houseMinor - row.cuotasMinor;
            const free = row.salaryMinor - row.houseMinor - row.fixedMinor;
            return (
              <div key={row.cycle} className="plan-cycle">
                <span className="plan-cycle-month">{label(row.cycle)}</span>
                <span className="personal-stack" role="img" aria-label={`${label(row.cycle)}: casa ${m(house)}, cuotas ${m(row.cuotasMinor)}, fijos ${m(row.fixedMinor)}, queda ${m(free)}`}>
                  <i style={{ width: `${pct(house, row.salaryMinor)}%`, background: "var(--color-data-housing-fill)" }} />
                  {row.cuotasMinor > 0 && <i style={{ width: `${pct(row.cuotasMinor, row.salaryMinor)}%`, background: "var(--color-data-transport)" }} />}
                  {row.fixedMinor > 0 && <i style={{ width: `${pct(row.fixedMinor, row.salaryMinor)}%`, background: "var(--color-data-leisure)" }} />}
                  <i style={{ flex: 1, background: free >= 0 ? "var(--color-data-income)" : "var(--color-data-outflow)" }} />
                </span>
                <strong className={free === lowest && rows.length > 1 ? "is-low" : undefined}>{m(free)}</strong>
              </div>
            );
          })}
        </div>
        <span className="house-legend">
          <span><i style={{ background: "var(--color-data-housing-fill)" }} />Casa</span>
          {rows.some((row) => row.cuotasMinor > 0) && <span><i style={{ background: "var(--color-data-transport)" }} />Cuotas de la casa</span>}
          {rows.some((row) => row.fixedMinor > 0) && <span><i style={{ background: "var(--color-data-leisure)" }} />Fijos</span>}
          <span><i style={{ background: "var(--color-data-income)" }} />Queda</span>
        </span>
      </section>
    </div>
  );
}
