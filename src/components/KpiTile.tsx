// Accessible visualization primitives (brand-independent: tokens only, hand-drawn
// SVG, never color as the sole signal). KpiTile pairs a headline number with an
// optional trend (icon + text) and sparkline (+ sr-only table). HourHeatMap and
// Sparkline carry text alternatives so meaning never depends on color alone.

import { IconInflow, IconOutflow } from "../visual-kit/icons";
import type { CSSProperties } from "react";
import { formatMoney } from "../data/money";
import { Cifra } from "./Cifra";

export interface KpiTrend {
  direction: "up" | "down" | "flat";
  text: string;
  status?: "success" | "danger" | "neutral";
}

interface KpiTileProps {
  label: string;
  value: string;
  detail?: string;
  trend?: KpiTrend;
  spark?: number[];
  sparkSummary?: string;
}

export function KpiTile({ label, value, detail, trend, spark, sparkSummary }: KpiTileProps) {
  return (
    <article className="kpi-tile">
      <header className="kpi-head">
        <span className="kpi-label">{label}</span>
        {trend && (
          <span className={`kpi-trend ${trend.status ?? "neutral"}`}>
            {trend.direction === "up" ? <IconInflow size={12} aria-hidden="true" /> : trend.direction === "down" ? <IconOutflow size={12} aria-hidden="true" /> : null}
            {trend.text}
          </span>
        )}
      </header>
      {/* El largo de la cifra viaja a CSS: en el teléfono el recuadro mide media
          pantalla y el tamaño se topa con lo que cabe (ver `--cifra-largo`). */}
      <strong className="kpi-value" style={{ ["--cifra-largo" as string]: value.length } as CSSProperties}><Cifra texto={value} /></strong>
      {spark && spark.length >= 2 && <Sparkline values={spark} label={sparkSummary} />}
      {detail && <small className="kpi-detail">{detail}</small>}
    </article>
  );
}

export function Sparkline({ values, width = 132, height = 34, label }: { values: number[]; width?: number; height?: number; label?: string }) {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const xy = (v: number, i: number) => {
    const x = (i / (values.length - 1)) * width;
    const y = height - 2 - ((v - min) / range) * (height - 4);
    return [x, y] as const;
  };
  const points = values.map((v, i) => xy(v, i).map((n) => n.toFixed(1)).join(",")).join(" ");
  const [lastX, lastY] = xy(values[values.length - 1], values.length - 1);
  const area = `M0,${height} ${values.map((v, i) => xy(v, i).map((n) => n.toFixed(1)).join(",")).join(" ")} L${width},${height} Z`;
  return (
    <span className="sparkline-wrap">
      <svg className="sparkline" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label ?? "Tendencia reciente"} preserveAspectRatio="none">
        <path className="sparkline-area" d={area} />
        <polyline className="sparkline-line" points={points} fill="none" />
      </svg>
      <span className="sparkline-dot" style={{ left: `${(lastX / width) * 100}%`, top: `${(lastY / height) * 100}%` }} />
    </span>
  );
}

export function ProgressRing({ percent, size = 46, color = "var(--color-accent-primary)", label }: { percent: number; size?: number; color?: string; label?: string }) {
  const r = size / 2 - 4;
  const circumference = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, percent));
  const dash = (p / 100) * circumference;
  return (
    <svg className="progress-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label ?? `${p} por ciento`}>
      <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} fill="none" />
      <circle
        className="ring-value"
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeDasharray={`${dash} ${circumference}`}
        strokeLinecap="round"
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      {/* «100%» tocaba el anillo: con tres cifras la letra baja un paso. */}
      <text className={`ring-text ${p >= 100 ? "is-full" : ""}`.trim()} x="50%" y="50%" textAnchor="middle" dominantBaseline="central">{p}%</text>
    </svg>
  );
}

export function HourHeatMap({ buckets, currency = "PEN" }: { buckets: number[]; currency?: string }) {
  const max = Math.max(...buckets, 1);
  const total = buckets.reduce((a, b) => a + b, 0);
  if (total === 0) {
    return (
      <div className="chart-empty">
        <div className="empty-orbit" aria-hidden="true" />
        <p>Aún sin horas registradas.</p>
        <span>Se calcula con la hora de tus gastos.</span>
      </div>
    );
  }
  const peakHour = buckets.indexOf(Math.max(...buckets));
  return (
    <div className="hour-heatmap">
      <div className="heat-cells" role="img" aria-label={`Gasto por hora del día. La hora con más gasto es las ${peakHour}:00.`}>
        {buckets.map((v, h) => (
          <span key={h} className="heat-cell" style={{ opacity: 0.1 + 0.9 * (v / max) }} title={`${String(h).padStart(2, "0")}:00 — ${formatMoney(v, currency)}`} />
        ))}
      </div>
      <div className="heat-axis" aria-hidden="true"><span>0h</span><span>6h</span><span>12h</span><span>18h</span><span>23h</span></div>
      <div className="sr-only"><table>
        <caption>Gasto por hora del día</caption>
        <thead><tr><th>Hora</th><th>Gasto</th></tr></thead>
        <tbody>{buckets.map((v, h) => <tr key={h}><th>{String(h).padStart(2, "0")}:00</th><td>{formatMoney(v, currency)}</td></tr>)}</tbody>
      </table></div>
    </div>
  );
}
