/* Informe del mes (plan 2027, fase 5): una sola página que se lee de arriba
 * abajo y se imprime o guarda como PDF tal cual. Sin gráficos: cifras y
 * tablas, porque en papel un gráfico pierde la escala y la tabla no. Lee el
 * mismo contexto que las Lecturas (una sola lente de moneda), así que cada
 * cifra coincide con la que muestra Análisis. */
import { useMemo } from "react";
import { formatMoney } from "../data/money";
import { FIGURES } from "../data/figures";
import { dayMonthLabel, monthLabelLong } from "../data/format";
import { addMonths, financialMonthRange, isWithinRange } from "../data/dates";
import { displayTransactions, type DisplayTx } from "../state/display";
import { netWorthView } from "../state/views";
import type { ReadingContext } from "./Readings";

const toMinor = (major: number) => Math.round(major * 100);
/* Una devolución resta de su categoría, igual que en Movimientos. */
const signed = (t: DisplayTx) => (t.refund ? -1 : 1) * toMinor(t.amount);

function cycleOf(ctx: ReadingContext, monthKey: string): DisplayTx[] {
  const range = financialMonthRange(monthKey, ctx.doc.preferences.startDayOfMonth ?? 1);
  return displayTransactions(ctx.doc).filter((t) => t.currency === ctx.cur && isWithinRange(t.date, range));
}

export function MonthReport({ ctx }: { ctx: ReadingContext }) {
  const report = useMemo(() => {
    const range = financialMonthRange(ctx.monthKey, ctx.doc.preferences.startDayOfMonth ?? 1);
    const previousKey = addMonths(`${ctx.monthKey}-01`, -1).slice(0, 7);
    const now = cycleOf(ctx, ctx.monthKey);
    const before = cycleOf(ctx, previousKey);
    const sum = (rows: DisplayTx[], type: DisplayTx["type"]) => rows.filter((t) => t.type === type).reduce((acc, t) => acc + signed(t), 0);
    const income = sum(now, "income");
    const expense = sum(now, "expense");
    const fixed = now.filter((t) => t.type === "expense" && t.behavior === "fixed").reduce((acc, t) => acc + signed(t), 0);
    const byCategory = new Map<string, { name: string; now: number; before: number }>();
    const nameOf = (t: DisplayTx) => t.categoryName ?? ctx.categories.find((c) => c.id === t.categoryId)?.name ?? "Sin categoría";
    for (const t of now) if (t.type === "expense") {
      const row = byCategory.get(t.categoryId) ?? { name: nameOf(t), now: 0, before: 0 };
      row.now += signed(t); byCategory.set(t.categoryId, row);
    }
    for (const t of before) if (t.type === "expense") {
      const row = byCategory.get(t.categoryId) ?? { name: nameOf(t), now: 0, before: 0 };
      row.before += signed(t); byCategory.set(t.categoryId, row);
    }
    const categories = [...byCategory.values()].filter((row) => row.now > 0 || row.before > 0).sort((a, b) => b.now - a.now || b.before - a.before);
    const largest = now.filter((t) => t.type === "expense" && !t.refund).sort((a, b) => b.amount - a.amount).slice(0, 5);
    const worth = netWorthView(ctx.doc, range.endDate < ctx.today ? range.endDate : ctx.today).find((row) => row.currency === ctx.cur);
    return { range, previousKey, income, expense, fixed, categories, largest, worth, count: now.length, previousExpense: sum(before, "expense") };
  }, [ctx]);

  const m = (minor: number) => formatMoney(minor, ctx.cur);
  const diff = report.income - report.expense;
  const change = (now: number, before: number) => {
    if (before === 0) return now === 0 ? "—" : "nuevo";
    const delta = Math.round(((now - before) / before) * 100);
    return delta === 0 ? "igual" : `${delta > 0 ? "+" : "−"}${Math.abs(delta)} %`;
  };

  return (
    <article className="month-report" aria-label="Informe del mes">
      <header className="month-report-head">
        <div>
          <p className="month-report-kicker">Informe del mes</p>
          <h2>{monthLabelLong(ctx.monthKey)}</h2>
          <p className="month-report-range">Del {dayMonthLabel(report.range.startDate)} al {dayMonthLabel(report.range.endDate)} · {report.count} {report.count === 1 ? "movimiento" : "movimientos"}{ctx.estimate ? ` · ${ctx.estimate}` : ""}</p>
        </div>
        <button type="button" className="pill-button month-report-print" onClick={() => window.print()}>Imprimir o guardar PDF</button>
      </header>

      <dl className="month-report-figures">
        <div><dt>Entró</dt><dd>{m(report.income)}</dd></div>
        <div><dt>Salió</dt><dd>{m(report.expense)}</dd><small>{change(report.expense, report.previousExpense)} frente a {monthLabelLong(report.previousKey).split(" ")[0]}</small></div>
        <div><dt>{FIGURES.diferencia.label}</dt><dd className={diff > 0 ? "is-in" : undefined}>{diff > 0 ? "+" : diff < 0 ? "−" : ""}{m(Math.abs(diff))}</dd></div>
        {report.worth && <div><dt>{FIGURES.patrimonioNeto.label}</dt><dd>{report.worth.label}</dd><small>al {dayMonthLabel(report.range.endDate < ctx.today ? report.range.endDate : ctx.today)}</small></div>}
      </dl>

      <section className="month-report-section" aria-label="Gasto por categoría">
        <h3>Gasto por categoría</h3>
        <p className="month-report-note">Fijos {m(report.fixed)} · variables {m(report.expense - report.fixed)}</p>
        {report.categories.length === 0
          ? <p className="month-report-empty">Sin gastos en este ciclo.</p>
          : (
            <table className="month-report-table">
              <thead><tr><th scope="col">Categoría</th><th scope="col">Este ciclo</th><th scope="col">Parte</th><th scope="col">Ciclo anterior</th><th scope="col">Cambio</th></tr></thead>
              <tbody>
                {report.categories.map((row) => (
                  <tr key={row.name}>
                    <th scope="row">{row.name}</th>
                    <td>{m(row.now)}</td>
                    <td>{report.expense > 0 ? `${Math.round((row.now / report.expense) * 100)} %` : "—"}</td>
                    <td>{m(row.before)}</td>
                    <td>{change(row.now, row.before)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><th scope="row">Total</th><td>{m(report.expense)}</td><td>100 %</td><td>{m(report.previousExpense)}</td><td>{change(report.expense, report.previousExpense)}</td></tr></tfoot>
            </table>
          )}
      </section>

      {report.largest.length > 0 && (
        <section className="month-report-section" aria-label="Los gastos más grandes">
          <h3>Los gastos más grandes</h3>
          <table className="month-report-table is-list">
            <thead><tr><th scope="col">Fecha</th><th scope="col">Descripción</th><th scope="col">Categoría</th><th scope="col">Monto</th></tr></thead>
            <tbody>
              {report.largest.map((t) => (
                <tr key={t.id}><td>{dayMonthLabel(t.date)}</td><th scope="row">{t.description}</th><td>{t.categoryName ?? ctx.categories.find((c) => c.id === t.categoryId)?.name ?? "—"}</td><td>{m(toMinor(t.amount))}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <p className="month-report-foot">FlowTracker · informe informativo, no es asesoría financiera.</p>
    </article>
  );
}
