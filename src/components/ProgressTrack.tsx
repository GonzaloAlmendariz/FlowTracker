interface ProgressTrackProps {
  label: string;
  percent: number;
  color: string;
  valueText?: string;
  over?: boolean;
}

export function ProgressTrack({ label, percent, color, valueText, over = false }: ProgressTrackProps) {
  const safePercent = Number.isFinite(percent) ? Math.max(0, percent) : 0;
  const visualPercent = Math.min(safePercent, 100);
  const roundedPercent = Math.round(safePercent);

  return (
    <div
      className="budget-track"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(visualPercent)}
      aria-valuetext={valueText ?? `${roundedPercent}%`}
      data-over={over || safePercent > 100 ? "true" : undefined}
    >
      <span aria-hidden="true" style={{ width: `${visualPercent}%`, background: color }} />
    </div>
  );
}
