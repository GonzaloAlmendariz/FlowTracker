import { useRef } from "react";
import type { TrendHorizon } from "../state/display";

const OPTIONS: Array<{ value: TrendHorizon; label: string; detail: string }> = [
  { value: "month", label: "Ciclo mensual", detail: "Vista diaria del ciclo mensual seleccionado" },
  { value: "semester", label: "Semestre", detail: "Seis meses hasta el mes seleccionado" },
  { value: "year", label: "Año", detail: "Doce meses hasta el mes seleccionado" }
];

export function TrendRangeControl({ value, onChange }: { value: TrendHorizon; onChange: (value: TrendHorizon) => void }) {
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | undefined;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") nextIndex = (index + 1) % OPTIONS.length;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") nextIndex = (index - 1 + OPTIONS.length) % OPTIONS.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = OPTIONS.length - 1;
    if (nextIndex === undefined) return;
    event.preventDefault();
    onChange(OPTIONS[nextIndex].value);
    optionRefs.current[nextIndex]?.focus();
  };

  return (
    <div className="trend-range" role="radiogroup" aria-label="Horizonte del análisis">
      {OPTIONS.map((option, index) => (
        <button
          key={option.value}
          ref={(node) => { optionRefs.current[index] = node; }}
          type="button"
          role="radio"
          tabIndex={value === option.value ? 0 : -1}
          className={value === option.value ? "is-on" : ""}
          aria-checked={value === option.value}
          aria-label={`${option.label}. ${option.detail}`}
          onClick={() => onChange(option.value)}
          onKeyDown={(event) => handleKeyDown(event, index)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
