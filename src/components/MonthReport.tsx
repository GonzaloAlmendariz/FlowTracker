/* Informe del mes (plan 2027, fase 5): una sola página que se lee de arriba
 * abajo y se imprime o guarda como PDF tal cual. Sin gráficos: cifras y
 * tablas, porque en papel un gráfico pierde la escala y la tabla no. Lee el
 * mismo contexto que las Lecturas (una sola lente de moneda), así que cada
 * cifra coincide con la que muestra Análisis. */
import { useMemo } from "react";
import { formatMoney } from "../data/money";
import { FIGURES } from "../data/figures";
import { dayMonthLabel, monthLabelLong } from "../data/format";
import { Glifo } from "./Glifo";
import { addMonths, financialMonthRange, isWithinRange, sameDayWindows } from "../data/dates";
import { displayTransactions, type DisplayTx } from "../state/display";
import { isCompleteCycle } from "../data/selectors";
import { comparisonHolds } from "../data/readings";
import { netWorthView } from "../state/views";
import { spreadAsQuotas } from "../data/houseSpending";
import type { ReadingContext } from "./Readings";

const toMinor = (major: number) => Math.round(major * 100);
/* Una devolución resta de su categoría, igual que en Movimientos. */
const signed = (t: DisplayTx) => (t.refund ? -1 : 1) * toMinor(t.amount);
/* Un gasto dividido va a cada una de sus categorías, como en Análisis: entero
   en la primera, la tabla y el gráfico del mismo ciclo decían cosas distintas. */
const parts = (t: DisplayTx) => (t.splits?.length ? t.splits.map((part) => ({ id: part.categoryId, minor: (t.refund ? -1 : 1) * part.amountMinor })) : [{ id: t.categoryId, minor: signed(t) }]);

export function MonthReport({ ctx }: { ctx: ReadingContext }) {
  const report = useMemo(() => {
    const startDay = ctx.doc.preferences.startDayOfMonth ?? 1;
    const range = financialMonthRange(ctx.monthKey, startDay);
    /* Un ciclo a medias se compara con el anterior HASTA EL MISMO DÍA, como en
       Inicio: contra el mes entero, el día 5 siempre parecía un gran ahorro. */
    const windows = sameDayWindows(ctx.monthKey, startDay, ctx.today);
    const running = range.endDate >= ctx.today;
    const previousKey = addMonths(`${ctx.monthKey}-01`, -1).slice(0, 7);
    /* Contra un ciclo que no se registró entero, cada fila decía «nuevo». */
    const comparable = isCompleteCycle(ctx.doc, previousKey) && comparisonHolds(ctx.doc, ctx.monthKey, ctx.today);
    /* Una compra repartida de la casa pesa su cuota en cada ciclo, como en las demás pestañas. */
    const all = displayTransactions(spreadAsQuotas(ctx.doc)).filter((t) => t.currency === ctx.cur);
    /* Un gasto de la casa pagado de su bolsillo entra también como aporte por la caja:
       se cuenta una vez, igual que en Movimientos. Una devolución de la casa no está en esa lista. */
    const cajas = new Set(ctx.shared ? ctx.doc.accounts.filter((a) => a.liquidity === "caja").map((a) => a.id) : []);
    const count = displayTransactions(ctx.doc).filter((t) => t.currency === ctx.cur && isWithinRange(t.date, range) && !(t.type === "income" && (t.amount < 0 || (t.accountId && cajas.has(t.accountId))))).length;
    const now = all.filter((t) => isWithinRange(t.date, range));
    const before = windows.daysElapsed > 0 ? all.filter((t) => isWithinRange(t.date, windows.previous)) : [];
    const sum = (rows: DisplayTx[], type: DisplayTx["type"]) => rows.filter((t) => t.type === type).reduce((acc, t) => acc + signed(t), 0);
    const income = sum(now, "income");
    const expense = sum(now, "expense");
    const fixed = now.filter((t) => t.type === "expense" && t.behavior === "fixed").reduce((acc, t) => acc + signed(t), 0);
    const byCategory = new Map<string, { name: string; now: number; ahead: number; before: number }>();
    const nameOf = (id: string) => ctx.categories.find((c) => c.id === id)?.name ?? "Sin categoría";
    const add = (rows: DisplayTx[], key: "now" | "ahead" | "before") => {
      for (const t of rows) if (t.type === "expense") for (const part of parts(t)) {
        const row = byCategory.get(part.id) ?? { name: nameOf(part.id), now: 0, ahead: 0, before: 0 };
        row[key] += part.minor; byCategory.set(part.id, row);
      }
    };
    /* Lo anotado con fecha posterior a hoy está en el total, pero no se compara:
       el ciclo anterior se lee hasta el mismo día. */
    const ahead = running && windows.daysElapsed > 0 ? now.filter((t) => t.date > ctx.today) : [];
    add(now, "now"); add(ahead, "ahead"); add(before, "before");
    // También la que sólo tuvo devoluciones (en negativo): sin ella, la tabla no suma su total.
    const categories = [...byCategory.entries()].map(([id, row]) => ({ id, ...row })).filter((row) => row.now !== 0 || (comparable && row.before !== 0)).sort((a, b) => b.now - a.now || b.before - a.before);
    const largest = now.filter((t) => t.type === "expense" && !t.refund).sort((a, b) => b.amount - a.amount).slice(0, 5);
    const worth = netWorthView(ctx.doc, range.endDate < ctx.today ? range.endDate : ctx.today).find((row) => row.currency === ctx.cur);
    return { range, running, previousEnd: windows.previous.endDate, previousKey, income, expense, fixed, categories, largest, worth, count, comparable, aheadExpense: sum(ahead, "expense"), previousExpense: sum(before, "expense") };
  }, [ctx]);

  const m = (minor: number) => formatMoney(minor, ctx.cur);
  const diff = report.income - report.expense;
  const change = (now: number, before: number) => {
    // Contra cero o contra una devolución no hay porcentaje que signifique algo.
    if (before <= 0 || now < 0) return now > 0 && before === 0 ? "nuevo" : "—";
    const delta = Math.round(((now - before) / before) * 100);
    return delta === 0 ? "igual" : `${delta > 0 ? "+" : "−"}${Math.abs(delta)}%`;
  };

  return (
    <article className="month-report" aria-label="Informe del mes">
      <header className="month-report-head">
        <div>
          <p className="month-report-kicker">Informe del mes</p>
          <h2>{monthLabelLong(ctx.monthKey)}</h2>
          {report.running && report.range.startDate <= ctx.today && <p className="month-report-cut">Registros al {dayMonthLabel(ctx.today)}</p>}
          <p className="month-report-range">Del {dayMonthLabel(report.range.startDate)} al {dayMonthLabel(report.range.endDate)}, {report.count} {report.count === 1 ? "movimiento" : "movimientos"}{ctx.estimate ? `. ${ctx.estimate}` : ""}</p>
        </div>
        <button type="button" className="pill-button month-report-print" onClick={() => window.print()}>Imprimir o guardar PDF</button>
      </header>

      <dl className="month-report-figures">
        <div><dt>Ingresos</dt><dd>{m(report.income)}</dd></div>
        <div><dt>Gastos</dt><dd>{m(report.expense)}</dd>{report.comparable && change(report.expense - report.aheadExpense, report.previousExpense) !== "—" && <small>{change(report.expense - report.aheadExpense, report.previousExpense)} respecto {report.running ? `al ${dayMonthLabel(report.previousEnd)}` : `a ${monthLabelLong(report.previousKey).split(" ")[0]}`}</small>}</div>
        <div><dt>{FIGURES.diferencia.label}</dt><dd className={diff > 0 ? "is-in" : undefined}>{diff > 0 ? "+" : diff < 0 ? "−" : ""}{m(Math.abs(diff))}</dd></div>
        {report.worth && <div><dt>{FIGURES.patrimonioNeto.label}</dt><dd>{report.worth.label}</dd><small>al {dayMonthLabel(report.range.endDate < ctx.today ? report.range.endDate : ctx.today)}</small></div>}
      </dl>

      <section className="month-report-section" aria-label="Gasto por subcategoría">
        <h3>Gasto por subcategoría</h3>
        <p className="month-report-note">Fijos {m(report.fixed)}, variables {m(report.expense - report.fixed)}{report.comparable && report.aheadExpense !== 0 ? `. El cambio no incluye ${m(report.aheadExpense)} con fecha posterior al ${dayMonthLabel(ctx.today)}` : ""}</p>
        {report.categories.length === 0
          ? <p className="month-report-empty">Sin gastos en este ciclo.</p>
          : (
            <table className="month-report-table">
              <thead><tr><th scope="col">Subcategoría</th><th scope="col">Este ciclo</th><th scope="col">Parte</th>{report.comparable && <><th scope="col">{report.running ? `Al ${dayMonthLabel(report.previousEnd)}` : "Ciclo anterior"}</th><th scope="col">Cambio</th></>}</tr></thead>
              <tbody>
                {report.categories.map((row) => (
                  <tr key={row.id}>
                    <th scope="row"><Glifo emoji={ctx.categories.find((c) => c.id === row.id)?.emoji} antes />{row.name}</th>
                    <td>{row.now === 0 ? "—" : m(row.now)}</td>
                    <td>{report.expense > 0 && row.now > 0 ? `${Math.round((row.now / report.expense) * 100)}%` : "—"}</td>
                    {report.comparable && <><td>{row.before === 0 ? "—" : m(row.before)}</td><td>{change(row.now - row.ahead, row.before)}</td></>}
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><th scope="row">Total</th><td>{m(report.expense)}</td><td>100%</td>{report.comparable && <><td>{m(report.previousExpense)}</td><td>{change(report.expense - report.aheadExpense, report.previousExpense)}</td></>}</tr></tfoot>
            </table>
          )}
      </section>

      {report.largest.length > 0 && (
        <section className="month-report-section" aria-label="Gastos de mayor monto">
          <h3>Gastos de mayor monto</h3>
          <table className="month-report-table is-list">
            <thead><tr><th scope="col">Fecha</th><th scope="col">Descripción</th><th scope="col">Subcategoría</th><th scope="col">Monto</th></tr></thead>
            <tbody>
              {report.largest.map((t) => (
                <tr key={t.id}><td>{dayMonthLabel(t.date)}</td><th scope="row">{t.description}</th><td>{t.splits?.length ? "Repartido" : t.categoryName ?? ctx.categories.find((c) => c.id === t.categoryId)?.name ?? "—"}</td><td>{m(toMinor(t.amount))}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <p className="month-report-foot">Generado por FlowTracker con tus registros. No es asesoría financiera.</p>
    </article>
  );
}
