import { IconInflow, IconOutflow } from "../visual-kit/icons";
import { compactCurrency, currency, type DisplayCategory, type DisplayTx, type TrendPoint } from "../state/display";
import { sharePercentLabel } from "../data/format";

interface DonutChartProps {
  transactions: DisplayTx[];
  categories: DisplayCategory[];
}

export function DonutChart({ transactions, categories }: DonutChartProps) {
  const expenseTransactions = transactions.filter((item) => item.type === "expense");
  const total = expenseTransactions.reduce((sum, item) => sum + (item.refund ? -item.amount : item.amount), 0);
  const segments = categories
    .filter((category) => !category.isIncome)
    .map((category) => ({
      ...category,
      value: expenseTransactions
        .filter((item) => item.categoryId === category.id)
        .reduce((sum, item) => sum + (item.refund ? -item.amount : item.amount), 0)
    }))
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 5);

  if (!total) {
    return (
      <div className="chart-empty">
        <div className="empty-orbit" aria-hidden="true" />
        <p>El mes está limpio.</p>
        <span>Agrega un gasto para ver su composición.</span>
      </div>
    );
  }

  const radius = 47;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const leading = segments[0];

  return (
    <div className="donut-layout">
      <div className="donut-wrap">
        <svg
          className="donut"
          viewBox="0 0 120 120"
          role="img"
          aria-label={`Gasto por categoría. Total ${currency.format(total)}. La categoría principal es ${leading.name} con ${Math.round((leading.value / total) * 100)} por ciento.`}
        >
          <circle className="donut-track" cx="60" cy="60" r={radius} />
          {segments.map((segment) => {
            const portion = segment.value / total;
            const dash = portion * circumference;
            const circle = (
              <circle
                key={segment.id}
                className="donut-segment"
                cx="60"
                cy="60"
                r={radius}
                style={{
                  stroke: segment.color,
                  strokeDasharray: `${Math.max(0, dash - 2)} ${circumference - Math.max(0, dash - 2)}`,
                  strokeDashoffset: -offset
                }}
              />
            );
            offset += dash;
            return circle;
          })}
        </svg>
        <div className="donut-total" aria-hidden="true">
          <span>gastos</span>
          <strong>{compactCurrency.format(total)}</strong>
        </div>
      </div>
      <ol className="chart-legend">
        {segments.map((segment) => (
          <li key={segment.id}>
            <span className="legend-line" style={{ background: segment.color }} aria-hidden="true" />
            <span>{segment.name}</span>
            <strong>{currency.format(segment.value)}</strong>
            <small>{sharePercentLabel((segment.value / total) * 100)}</small>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function TrendChart({ points }: { points: TrendPoint[] }) {
  if (!points.length) {
    return (
      <div className="chart-empty">
        <div className="empty-orbit" aria-hidden="true" />
        <p>Aún no hay meses para comparar.</p>
        <span>Registra movimientos en distintos meses para ver la tendencia.</span>
      </div>
    );
  }

  const width = 620;
  const height = 220;
  const padding = 28;
  const max = Math.max(...points.flatMap((point) => [point.income, point.expense]), 1) * 1.08;
  const span = Math.max(1, points.length - 1);
  const x = (index: number) => padding + (index * (width - padding * 2)) / span;
  const y = (value: number) => height - padding - (value / max) * (height - padding * 2);
  const pathFor = (key: "income" | "expense") =>
    points.map((point, index) => `${index === 0 ? "M" : "L"}${x(index)} ${y(point[key])}`).join(" ");

  return (
    <div className="trend-chart-wrap">
      <div className="chart-key" aria-hidden="true">
        <span><IconInflow size={15} /> entra</span>
        <span><IconOutflow size={15} /> sale</span>
      </div>
      <svg className="trend-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Tendencia de ingresos y gastos por mes.">
        {[0.25, 0.5, 0.75].map((level) => (
          <line key={level} className="chart-grid" x1={padding} y1={y(max * level)} x2={width - padding} y2={y(max * level)} />
        ))}
        <path className="trend-income" d={pathFor("income")} />
        <path className="trend-expense" d={pathFor("expense")} />
        {points.map((point, index) => (
          <g key={point.month}>
            <circle className="trend-dot income-dot" cx={x(index)} cy={y(point.income)} r="4" />
            <rect className="trend-dot expense-dot" x={x(index) - 3.5} y={y(point.expense) - 3.5} width="7" height="7" />
            <text className="trend-label" x={x(index)} y={height - 5} textAnchor="middle">{point.month}</text>
          </g>
        ))}
      </svg>
      <div className="sr-only"><table>
        <caption>Ingresos y gastos por mes</caption>
        <thead><tr><th>Mes</th><th>Ingresos</th><th>Gastos</th></tr></thead>
        <tbody>{points.map((point) => <tr key={point.month}><th>{point.month}</th><td>{currency.format(point.income)}</td><td>{currency.format(point.expense)}</td></tr>)}</tbody>
      </table></div>
    </div>
  );
}
