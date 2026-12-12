/* Plan del perfil personal (Gonzalo, 2026-09-26).
 *
 * «Este ciclo» es un reparto que hace ÉL: lo que hay para el ciclo, y cada
 * categoría con − / + (o su monto escrito) hasta que cuadra. La barra se llena
 * con el color de cada categoría; lo que falta repartir va rayado; si se pasa,
 * la barra lo dice. La app no propone montos.
 *
 * «Próximos» muestra el sueldo de los ciclos que vienen contra lo que ya tiene
 * dueño: la parte de la casa (con las cuotas de la lavadora) y los fijos. */
import { useCallback, useMemo, useState } from "react";
import type { ProfileDocument } from "../data/model";
import { formatMoney, parseMoneyToMinor, simboloDeMoneda } from "../data/money";
import { financialMonthRange, todayISO } from "../data/dates";
import { groupAmount, groupPlan, UNGROUPED_ID, type PlanCategory, type PlanGroup } from "../data/groupPlan";
import { colorVar } from "../visual-kit/categoryVisual";
import type { PersonalCycleView } from "../data/personalCycle";
import { store } from "../state/useStore";
import { DetailSheet } from "./TaskPrimitives";
import { FieldError } from "./FormFeedback";
import { Cifra } from "./Cifra";

const live = <T extends { deletedAt?: number; archived?: boolean }>(item: T) => item.deletedAt == null && !item.archived;
const pct = (part: number, whole: number) => (whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0);


type Editing = { kind: "group"; id: string } | { kind: "category"; id: string; groupId: string };

export function PlanCycle({ doc, monthKey, view, onManageFixed }: { doc: ProfileDocument; monthKey: string; view: PersonalCycleView | null; onManageFixed: () => void }) {
  const today = todayISO();
  const currency = view?.currency ?? "PEN";
  const m = (minor: number) => formatMoney(minor, currency);
  const groups = useMemo(() => groupPlan(doc, monthKey, currency, today), [doc, monthKey, currency, today]);
  const spentTotal = groups.reduce((total, group) => total + group.spentMinor, 0);
  /* Lo que hay para el ciclo: lo disponible hasta el sueldo más lo que ya se
     gastó en estos grupos en el ciclo (sigue siendo del mismo reparto). */
  const base = (view?.availableMinor ?? 0) + spentTotal;
  const assigned = groups.reduce((total, group) => total + groupAmount(group), 0);
  const free = base - assigned;
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [resetting, setResetting] = useState(false);
  const selected = groups.find((group) => group.id === open);
  const daysLeft = view?.daysLeft ?? 1;
  const fixedRules = doc.recurringRules.filter(live).filter((rule) => rule.type === "expense");

  const saveGroup = (id: string, minor: number) => {
    const group = doc.categoryGroups.find((candidate) => candidate.id === id);
    if (group) store.upsertCategoryGroup({ id, name: group.name, budgetMinor: minor > 0 ? minor : undefined });
  };
  const saveCategory = (id: string, minor: number) => {
    const category = doc.categories.find((candidate) => candidate.id === id);
    if (category) store.upsertCategory({ id, name: category.name, budgetMinor: minor > 0 ? minor : undefined });
  };
  const editTarget = editing?.kind === "group" ? groups.find((group) => group.id === editing.id)
    : editing ? groups.find((group) => group.id === editing.groupId)?.categories.find((category) => category.id === editing.id) : undefined;

  return (
    <div className="domain-view personal-plan" id="plan-panel" role="tabpanel" aria-label="Plan · Este ciclo">
      <section className="house-card plan-reparto-head">
        <div className="plan-reparto-top">
          <div className={`plan-reparto-headline ${free < 0 ? "is-over" : free === 0 && assigned > 0 ? "is-done" : ""}`.trim()}>
            <strong>{free === 0 && assigned > 0 ? "Cuadra" : <Cifra texto={m(Math.abs(free))} />}</strong>
            <span>{free < 0 ? `asignado de más · de ${m(base)}` : assigned === 0 ? `para repartir entre tus grupos` : free > 0 ? `por asignar · de ${m(base)}` : "todo asignado"}</span>
          </div>
          {assigned > 0 && <button type="button" className="pill-button" onClick={() => setResetting(true)} aria-haspopup="dialog">Empezar de cero</button>}
        </div>
        <span className="plan-reparto-bar" role="img"
          aria-label={`${groups.filter((group) => groupAmount(group) > 0).map((group) => `${group.name} ${m(groupAmount(group))}`).join(", ")}${free < 0 ? `; ${m(-free)} más de lo que hay` : `; por asignar ${m(free)}`}`}>
          {groups.map((group) => groupAmount(group) > 0 && (
            <i key={group.id} style={{ width: `${pct(groupAmount(group), Math.max(base, assigned))}%`, background: colorVar(group.colorRole as never) }} />
          ))}
          {free > 0 && <i className="is-free" />}
          {free < 0 && <b className="plan-reparto-over" style={{ left: `${pct(base, assigned)}%` }} />}
        </span>
        {assigned > 0 && (
          <span className="house-legend">
            {groups.filter((group) => groupAmount(group) > 0).map((group) => (
              <span key={group.id}><i style={{ background: colorVar(group.colorRole as never) }} />{group.name} {Math.round(groupAmount(group) / 100).toLocaleString("es-PE")}</span>
            ))}
          </span>
        )}
        {view && (
          <div className="plan-reparto-source">
            <span className="house-chip">Disponible {m(view.availableMinor)}</span>
            <span aria-hidden="true">+</span>
            <span className="house-chip">Ya gastado {m(spentTotal)}</span>
          </div>
        )}
      </section>

      <section className="house-section" aria-label="Grupos">
        <header className="house-section-head"><h2>Grupos</h2></header>
        <ul className="house-card house-list plan-groups">
          {groups.map((group) => {
            const amount = groupAmount(group);
            const left = amount - group.spentMinor;
            const color = colorVar(group.colorRole as never);
            return (
              <li key={group.id}>
                <button type="button" className="plan-group-row" onClick={() => setOpen(group.id)} aria-haspopup="dialog">
                  <span className="house-glyph" style={{ background: `color-mix(in srgb, ${color} 20%, var(--color-surface-paper))` }} aria-hidden="true">{group.emoji ?? "•"}</span>
                  <span className="plan-group-name"><b>{group.name}</b><small>{group.categories.map((category) => category.name).join(" · ")}</small></span>
                  <span className="plan-group-figure">
                    {amount > 0
                      ? left >= amount
                        // Sin gasto neto (o con reembolsos que lo superan): mostrar «quedan S/ 3,502.50 de 3,500» confundía.
                        ? <><strong>{m(amount)}</strong><small>todo libre · sin gastos aún</small></>
                        : <><strong className={left < 0 ? "is-over" : undefined}>{m(Math.abs(left))}</strong><small>{left < 0 ? "pasado de" : "quedan de"} {Math.round(amount / 100).toLocaleString("es-PE")}</small></>
                      : <><strong className="is-empty">Sin asignar</strong><small>{group.previousMinor > 0 ? `ciclo pasado ${m(group.previousMinor)}` : "\u00a0"}</small></>}
                  </span>
                  <span className="house-bar plan-group-bar" aria-hidden="true"><i style={{ width: `${amount > 0 ? pct(Math.max(0, left), amount) : 0}%`, background: color }} /></span>
                  <span className="plan-group-chev" aria-hidden="true">›</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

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

      <DetailSheet open={Boolean(selected) && !editing} title={selected?.name ?? ""} onClose={() => setOpen(null)}>
        {selected && <GroupDetail group={selected} currency={currency} daysLeft={daysLeft}
          onEditGroup={selected.id === UNGROUPED_ID ? undefined : () => setEditing({ kind: "group", id: selected.id })}
          onEditCategory={(id) => setEditing({ kind: "category", id, groupId: selected.id })} />}
      </DetailSheet>
      <DetailSheet open={Boolean(editing && editTarget)} title={editTarget ? (editing?.kind === "group" ? `Monto de ${editTarget.name}` : `Monto de ${editTarget.name}`) : ""} onClose={() => setEditing(null)}>
        {editing && editTarget && (
          <AmountForm initial={editing.kind === "group" ? (editTarget as PlanGroup).amountMinor || groupAmount(editTarget as PlanGroup) : (editTarget as PlanCategory).budgetMinor ?? 0} currency={currency}
            free={editing.kind === "group" ? free + groupAmount(editTarget as PlanGroup) : undefined}
            onSave={(minor) => { if (editing.kind === "group") saveGroup(editing.id, minor); else saveCategory(editing.id, minor); setEditing(null); }} />
        )}
      </DetailSheet>
      <DetailSheet open={resetting} title="Empezar de cero" onClose={() => setResetting(false)}>
        <section className="house-detail">
          <p className="house-quiet">Los grupos y sus categorías vuelven a 0. Lo gastado no cambia.</p>
          <div className="house-actions">
            <button type="button" className="button-secondary" onClick={() => setResetting(false)}>Cancelar</button>
            <button type="button" className="button-primary" onClick={() => {
              for (const group of groups) {
                if (group.id !== UNGROUPED_ID && group.amountMinor > 0) saveGroup(group.id, 0);
                for (const category of group.categories) if ((category.budgetMinor ?? 0) > 0) saveCategory(category.id, 0);
              }
              setResetting(false);
            }}>Poner todo en 0</button>
          </div>
        </section>
      </DetailSheet>
    </div>
  );
}

/** El detalle de un grupo: cuánto le queda, su monto, el ciclo pasado y sus
 *  categorías con su monto opcional. */
function GroupDetail({ group, currency, daysLeft, onEditGroup, onEditCategory }: { group: PlanGroup; currency: string; daysLeft: number; onEditGroup?: () => void; onEditCategory: (id: string) => void }) {
  const m = (minor: number) => formatMoney(minor, currency);
  const amount = groupAmount(group);
  const left = amount - group.spentMinor;
  const color = colorVar(group.colorRole as never);
  const inside = group.categoriesAssignedMinor;
  return (
    <section className="house-detail plan-group-detail">
      <div className="plan-group-ring-row">
        <div className="house-ring plan-group-ring" style={{ "--ring": color } as React.CSSProperties}>
          <svg viewBox="0 0 36 36" aria-hidden="true">
            <circle cx="18" cy="18" r="15.9" pathLength={100} className="house-ring-track" />
            <circle cx="18" cy="18" r="15.9" pathLength={100} className="house-ring-value" style={{ stroke: left < 0 ? "var(--color-data-outflow)" : color }} strokeDasharray={`${amount > 0 ? pct(Math.max(0, left), amount) : 0} 100`} />
          </svg>
          <div className="house-ring-center"><strong>{amount > 0 ? m(Math.abs(left)) : "—"}</strong><small>{amount === 0 ? "sin asignar" : left < 0 ? "pasado" : "quedan"}</small></div>
        </div>
        <dl className="plan-group-side">
          <div><dt>Asignado al grupo</dt><dd>{onEditGroup ? <button type="button" className="plan-edit" onClick={onEditGroup} aria-haspopup="dialog">{amount > 0 ? m(amount) : "Asignar"}</button> : m(amount)}</dd></div>
          <div><dt>Ciclo pasado</dt><dd>{m(group.previousMinor)}</dd></div>
          {amount > 0 && <div><dt>Por día</dt><dd>{m(Math.max(0, Math.floor(left / Math.max(1, daysLeft))))}</dd></div>}
        </dl>
      </div>
      <header className="house-section-head"><h2>Categorías del grupo</h2><span className="house-eyebrow">Monto opcional</span></header>
      <ul className="house-card house-list">
        {group.categories.map((category) => (
          <li key={category.id} className="plan-cat-row">
            <span className="plan-cat-name">{category.emoji ? `${category.emoji} ` : ""}{category.name}<small>{category.spentMinor > 0 ? `gastado ${m(category.spentMinor)}` : `ciclo pasado ${m(category.previousMinor)}`}</small></span>
            <button type="button" className={`plan-edit ${category.budgetMinor ? "" : "is-empty"}`.trim()} onClick={() => onEditCategory(category.id)} aria-haspopup="dialog"
              aria-label={`${category.name}: ${category.budgetMinor ? m(category.budgetMinor) : "sin monto"}. Escribir el monto`}>
              {category.budgetMinor ? Math.round(category.budgetMinor / 100).toLocaleString("es-PE") : "—"}
            </button>
          </li>
        ))}
      </ul>
      {group.amountMinor > 0 && inside > 0 && (
        <p className={`plan-reparto-sentence ${inside > group.amountMinor ? "is-over" : ""}`.trim()}>
          {inside > group.amountMinor ? `Las categorías suman ${m(inside)}: ${m(inside - group.amountMinor)} más que el grupo.`
            : `${m(inside)} repartidos en categorías · ${m(group.amountMinor - inside)} libres dentro del grupo`}
        </p>
      )}
    </section>
  );
}

function AmountForm({ initial, currency, free, onSave }: { initial: number; currency: string; free?: number; onSave: (minor: number) => void }) {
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
        <span className="input-affix"><b>{simboloDeMoneda(currency)}</b><input autoFocus inputMode="decimal" value={value} placeholder="0.00" onChange={(event) => { setValue(event.target.value); setError(undefined); }} aria-invalid={Boolean(error)} /></span>
        <FieldError id="plan-amount-error">{error}</FieldError>
        {free != null && <small className="field-hint">Libre para repartir: {formatMoney(Math.max(0, free - (minor ?? 0)), currency)}</small>}
      </label>
      <button className="button-primary" type="submit">Guardar</button>
    </form>
  );
}

/* ───────────────────────────── Próximos ciclos ───────────────────────────── */

export interface UpcomingCycleRow {
  cycle: string;
  salaryMinor: number;
  houseMinor: number;
  cuotasMinor: number;
  fixedMinor: number;
  /** Los fijos con nombre (convertidos a soles), para el detalle del mes. */
  fixedItems?: { label: string; amountMinor: number; note?: string }[];
}

const monthName = (cycle: string, startDay: number, style: "short" | "long" = "short") =>
  new Intl.DateTimeFormat("es-PE", { month: style }).format(new Date(`${financialMonthRange(cycle, startDay).endDate}T12:00:00`));

const HOUSE_CUOTAS = "color-mix(in srgb, var(--color-data-housing) 55%, var(--color-surface-paper))";

/** Lo que queda del sueldo, mes a mes: barras apiladas (casa, cuotas de la
 *  casa, fijos, lo que queda) con la línea del sueldo; cada mes se abre en su
 *  cuenta, cifra por cifra. */
export function PlanUpcoming({ rows, currency, startDay, assignedMinor }: { rows: UpcomingCycleRow[]; currency: string; startDay: number; assignedMinor?: number }) {
  const [open, setOpen] = useState<string | null>(null);
  /* Como «Tu ciclo»: el dibujo mide lo que su caja, así los rótulos tienen el
     mismo tamaño en el Mac y en el iPhone (investigación: con el viewBox fijo
     de 320 crecían ×2,1 en escritorio). */
  const [boxWidth, setBoxWidth] = useState(320);
  const measure = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const read = () => { const next = Math.round(node.clientWidth); if (next > 0) setBoxWidth(next); };
    read();
    if (typeof ResizeObserver === "undefined") return;
    new ResizeObserver(read).observe(node);
  }, []);
  const m = (minor: number) => formatMoney(minor, currency);
  if (rows.length === 0) return <p className="house-quiet">Sin sueldo fijo declarado: no hay ciclos que proyectar.</p>;
  const selected = rows.find((row) => row.cycle === open);
  const W = Math.max(280, boxWidth - 6), H = W > 520 ? 240 : 190, L = 32;
  const salary = Math.max(...rows.map((row) => row.salaryMinor));
  // El techo cubre también lo comprometido cuando pasa el sueldo (si no, la barra se cortaba arriba).
  const top = Math.ceil((Math.max(salary * 1.08, ...rows.map((row) => row.houseMinor + row.fixedMinor)) * 1.02) / 100000) * 100000;
  const y = (minor: number) => H - (minor / top) * H;
  const slot = (W - L) / rows.length;
  const bw = Math.min(56, slot * 0.58);
  const ticks: number[] = [];
  for (let value = 0; value <= top; value += 100000) ticks.push(value);
  const free = (row: UpcomingCycleRow) => row.salaryMinor - row.houseMinor - row.fixedMinor;
  const lowest = Math.min(...rows.map(free));
  /* Sin casa compartida la columna «Casa» era una fila de ceros: no se muestra. */
  const hasHouse = rows.some((row) => row.houseMinor > 0);
  const segments = (row: UpcomingCycleRow) => [
    { value: row.houseMinor - row.cuotasMinor, color: "var(--color-data-housing)" },
    // Las cuotas SON de la casa (Gonzalo, 2026-09-26): el mismo amarillo, más claro.
    { value: row.cuotasMinor, color: HOUSE_CUOTAS },
    { value: row.fixedMinor, color: "var(--color-data-leisure)" },
    { value: Math.max(0, free(row)), color: "var(--color-data-income)" }
  ];
  return (
    <div className="domain-view personal-plan" id="plan-panel" role="tabpanel" aria-label="Plan · Próximos">
      <section className="house-card">
        <div className="house-section-head"><h2>Lo que queda de tu sueldo</h2><span className="house-chip">Mínimo {m(lowest)}</span></div>
        <div ref={measure} className="personal-chart-box">
        <svg viewBox={`-2 -10 ${W + 6} ${H + 32}`} width={W + 6} height={H + 32} className="personal-chart plan-upcoming-chart" role="img"
          aria-label={rows.map((row) => `${monthName(row.cycle, startDay, "long")}: queda ${m(free(row))}`).join(". ")}>
          <defs>
            <pattern id="plan-falta-rayas" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" className="plan-falta-fondo" /><rect width="3" height="6" className="plan-falta-raya" />
            </pattern>
          </defs>
          {ticks.map((value) => (
            <g key={value}>
              <line x1={L} x2={W} y1={y(value)} y2={y(value)} className={value === 0 ? "personal-chart-base" : "personal-chart-grid"} />
              <text x={L - 6} y={y(value) + 3} textAnchor="end" className="personal-chart-axis">{value === 0 ? "0" : `${value / 100000}k`}</text>
            </g>
          ))}
          {rows.map((row, index) => {
            const bx = L + index * slot + (slot - bw) / 2;
            let acc = 0;
            const q = free(row);
            return (
              <g key={row.cycle} className="plan-upcoming-col" onClick={() => setOpen(row.cycle)}>
                <rect x={bx - 4} y={-6} width={bw + 8} height={H + 26} rx={8} className={`plan-upcoming-hit ${open === row.cycle ? "is-on" : ""}`.trim()} />
                {segments(row).map((segment, segmentIndex) => {
                  if (segment.value <= 0) return null;
                  const y0 = y(acc + segment.value);
                  const height = y(acc) - y0;
                  acc += segment.value;
                  return <rect key={segmentIndex} x={bx} y={y0} width={bw} height={Math.max(0, height - 1.5)} rx={4} fill={segment.color} />;
                })}
                {q < 0 && <rect x={bx} y={y(row.salaryMinor - q)} width={bw} height={Math.max(0, y(row.salaryMinor) - y(row.salaryMinor - q))} rx={4} className="plan-falta-svg" />}
                {/* Con barras angostas (teléfono) la cifra no cabe: la dice la tabla de abajo. */}
                {bw >= 40 && <text x={bx + bw / 2} y={q > 0 ? y(row.salaryMinor - q / 2) + 4 : y(row.houseMinor + row.fixedMinor) - 6} textAnchor="middle" className={`plan-upcoming-value ${q === lowest ? "is-low" : ""} ${q <= 0 ? "is-neg" : ""}`.trim()}>
                  {Math.round(q / 100).toLocaleString("es-PE")}
                </text>}
                <text x={bx + bw / 2} y={H + 16} textAnchor="middle" className="personal-chart-axis">{monthName(row.cycle, startDay)}</text>
              </g>
            );
          })}
          {/* El sueldo va encima de las barras: si lo comprometido lo pasa, la raya y su cifra siguen a la vista. */}
          <line x1={L} x2={W} y1={y(salary)} y2={y(salary)} className="plan-upcoming-salary" />
          <text x={W} y={y(salary) - 5} textAnchor="end" className="plan-upcoming-salary-label plan-halo">Sueldo {Math.round(salary / 100).toLocaleString("es-PE")}</text>
        </svg>
        </div>
        <span className="house-legend">
          {hasHouse && <span><i style={{ background: "var(--color-data-housing)" }} />Casa</span>}
          {rows.some((row) => row.cuotasMinor > 0) && <span><i style={{ background: HOUSE_CUOTAS }} />Casa · cuotas</span>}
          {rows.some((row) => row.fixedMinor > 0) && <span><i style={{ background: "var(--color-data-leisure)" }} />Fijos</span>}
          {rows.some((row) => free(row) > 0) && <span><i style={{ background: "var(--color-data-income)" }} />Queda</span>}
          {rows.some((row) => free(row) < 0) && <span><i className="plan-falta-chip" />Falta</span>}
        </span>
      </section>

      <div className={`house-card plan-month-table ${hasHouse ? "" : "no-house"}`.trim()}>
        {/* Una tabla, no una frase: cada cifra en su columna y con su nombre. */}
        <div className="plan-month-head" aria-hidden="true"><span>Mes</span>
          {hasHouse && <span><i style={{ background: "var(--color-data-housing)" }} />Casa</span>}
          <span><i style={{ background: "var(--color-data-leisure)" }} />Fijos</span>
          <span><i style={{ background: "var(--color-data-income)" }} />Queda</span><span /></div>
        <ul className="house-list">
        {rows.map((row) => {
          const q = free(row);
          return (
            <li key={row.cycle}>
              <button type="button" className="plan-month-row" onClick={() => setOpen(row.cycle)} aria-haspopup="dialog"
                aria-label={`${monthName(row.cycle, startDay, "long")}: casa ${m(row.houseMinor)}, fijos ${m(row.fixedMinor)}, te queda ${m(q)}`}>
                <b>{monthName(row.cycle, startDay)}</b>
                {hasHouse && <span className="plan-month-num">{Math.round(row.houseMinor / 100).toLocaleString("es-PE")}</span>}
                <span className="plan-month-num">{Math.round(row.fixedMinor / 100).toLocaleString("es-PE")}</span>
                <strong className={`${q === lowest ? "is-low" : ""} ${q < 0 ? "is-neg" : ""}`.trim() || undefined}>{Math.round(q / 100).toLocaleString("es-PE")}</strong>
                <span className="plan-month-chev" aria-hidden="true">›</span>
                {/* Los mismos colores que el gráfico: de un vistazo, qué parte del sueldo se va. */}
                {/* Si lo comprometido pasa el sueldo, la barra mide lo comprometido y
                    lo que pasa del sueldo se raya en óxido: «Falta». */}
                <span className="plan-month-bar" aria-hidden="true">
                  <i style={{ width: `${pct(row.houseMinor - row.cuotasMinor, Math.max(row.salaryMinor, row.salaryMinor - q))}%`, background: "var(--color-data-housing)" }} />
                  {row.cuotasMinor > 0 && <i style={{ width: `${pct(row.cuotasMinor, Math.max(row.salaryMinor, row.salaryMinor - q))}%`, background: HOUSE_CUOTAS }} />}
                  <i style={{ width: `${pct(row.fixedMinor, Math.max(row.salaryMinor, row.salaryMinor - q))}%`, background: "var(--color-data-leisure)" }} />
                  {q > 0 && <i style={{ width: `${pct(q, row.salaryMinor)}%`, background: "var(--color-data-income)" }} />}
                  {q < 0 && <b className="plan-falta" style={{ left: `${pct(row.salaryMinor, row.salaryMinor - q)}%`, width: `${pct(-q, row.salaryMinor - q)}%` }} />}
                </span>
              </button>
            </li>
          );
        })}
        </ul>
      </div>

      <DetailSheet open={Boolean(selected)} title={selected ? monthName(selected.cycle, startDay, "long").replace(/^./, (c) => c.toUpperCase()) : ""} onClose={() => setOpen(null)}>
        {selected && (() => {
          const range = financialMonthRange(selected.cycle, startDay);
          const q = free(selected);
          return (
            <section className="house-detail">
              <span className="house-chip">{`${range.startDate.slice(8)}/${range.startDate.slice(5, 7)} – ${range.endDate.slice(8)}/${range.endDate.slice(5, 7)}`}</span>
              <ul className="house-card house-list plan-month-lines">
                <li><span>💼 Sueldo</span><strong className="is-in">+{m(selected.salaryMinor)}</strong></li>
                <li><span>🏡 Casa · tu parte</span><strong>−{m(selected.houseMinor - selected.cuotasMinor)}</strong></li>
                {selected.cuotasMinor > 0 && <li><span>🏡 Casa · cuotas</span><strong>−{m(selected.cuotasMinor)}</strong></li>}
                {(selected.fixedItems ?? []).map((item) => <li key={item.label}><span>🧾 {item.label}{item.note ? ` · ${item.note}` : ""}</span><strong>−{m(item.amountMinor)}</strong></li>)}
                <li className="is-total"><span>Queda para tus grupos</span><strong className={q < 0 ? "is-neg" : undefined}>{m(q)}</strong></li>
              </ul>
              <span className="personal-stack is-gauge" aria-hidden="true">
                {segments(selected).map((segment, index) => segment.value > 0 && <i key={index} style={{ width: `${pct(segment.value, selected.salaryMinor)}%`, background: segment.color }} />)}
              </span>
              {assignedMinor != null && assignedMinor > 0 && (
                <p className={`plan-reparto-sentence ${assignedMinor > q ? "is-over" : ""}`.trim()}>
                  Tus grupos este ciclo suman {m(assignedMinor)}: {assignedMinor > q ? `en ${monthName(selected.cycle, startDay, "long")} caben ${m(Math.max(0, q))}` : "caben"}.
                </p>
              )}
            </section>
          );
        })()}
      </DetailSheet>
    </div>
  );
}
