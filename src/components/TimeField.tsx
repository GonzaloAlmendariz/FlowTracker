// On-brand time picker (optional field) built from custom Selects — hour, minute
// and a. m./p. m. — so the control matches the app instead of the native
// <input type="time">. Value is "HH:MM" (24 h) or "" when unset.
//
// Con horas de 00 a 23, Gonzalo elegía «04» para las 4 de la tarde: el helado
// de las 4:30 p. m. quedó a las 04:30 de la madrugada (2026-10-03). En Perú la
// hora se dice con a. m. y p. m., así que el control también; lo guardado sigue
// en 24 h y nada se migra.

import { nowTimeHM } from "../data/dates";
import { Select, type SelectOption } from "./Select";
import { IconClose } from "../visual-kit/icons";
import { useRef } from "react";

export type Periodo = "am" | "pm";

const pad = (n: number) => String(n).padStart(2, "0");
const HOURS: SelectOption[] = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }));
const MINUTES: SelectOption[] = Array.from({ length: 12 }, (_, i) => ({ value: pad(i * 5), label: pad(i * 5) }));
const PERIODS: SelectOption[] = [{ value: "am", label: "a. m." }, { value: "pm", label: "p. m." }];

/** «16» → 4 p. m.; «00» → 12 a. m.; «12» → 12 p. m. */
export const aDoce = (hh: string): { hora: number; periodo: Periodo } => {
  const h = Number(hh);
  return { hora: h % 12 || 12, periodo: h >= 12 ? "pm" : "am" };
};

/** 4 p. m. → «16»; 12 a. m. → «00»; 12 p. m. → «12». */
export const aVeinticuatro = (hora: number, periodo: Periodo): string =>
  pad((hora % 12) + (periodo === "pm" ? 12 : 0));

/** La hora como se dice: «16:30» → «4:30 p. m.». */
export const horaLegible = (time: string): string => {
  const [hh = "", mm = "00"] = time.split(":");
  const { hora, periodo } = aDoce(hh);
  return `${hora}:${mm} ${periodo === "pm" ? "p. m." : "a. m."}`;
};

export function TimeField({ value, onChange, ariaLabel }: { value: string; onChange: (time: string) => void; ariaLabel?: string }) {
  const hourTriggerRef = useRef<HTMLButtonElement>(null);
  const [hh = "", mm = ""] = value ? value.split(":") : [];
  const actual = hh ? aDoce(hh) : null;
  // Sin hora todavía, el periodo propuesto es el de ahora: quien registra a las
  // 5 p. m. y elige «4» casi siempre habla de la tarde. Se ve, y se cambia.
  const periodo: Periodo = actual?.periodo ?? (Number(nowTimeHM().slice(0, 2)) >= 12 ? "pm" : "am");
  // Keep an off-step minute (e.g. from an imported movement) selectable.
  const minuteOptions = mm && !MINUTES.some((m) => m.value === mm) ? [...MINUTES, { value: mm, label: mm }].sort((a, b) => a.value.localeCompare(b.value)) : MINUTES;

  const setHour = (h: string) => onChange(h ? `${aVeinticuatro(Number(h), periodo)}:${mm || "00"}` : "");
  const setMinute = (m: string) => onChange(m ? `${hh || aVeinticuatro(12, periodo)}:${m}` : "");
  const setPeriod = (p: string) => onChange(`${aVeinticuatro(actual?.hora ?? 12, p as Periodo)}:${mm || "00"}`);
  const clearTime = () => {
    onChange("");
    requestAnimationFrame(() => hourTriggerRef.current?.focus());
  };

  return (
    <div className="timefield" role="group" aria-label={ariaLabel ?? "Hora"}>
      <Select triggerRef={hourTriggerRef} value={actual ? String(actual.hora) : ""} onChange={setHour} ariaLabel={`${ariaLabel ?? "Hora"}, horas`} placeholder="--" options={HOURS} />
      <span className="timefield-colon" aria-hidden="true">:</span>
      <Select value={mm} onChange={setMinute} ariaLabel={`${ariaLabel ?? "Hora"}, minutos`} placeholder="--" options={minuteOptions} />
      <Select value={value ? periodo : ""} onChange={setPeriod} ariaLabel={`${ariaLabel ?? "Hora"} · a. m. o p. m.`} placeholder={periodo === "pm" ? "p. m." : "a. m."} options={PERIODS} />
      <button
        type="button"
        className="timefield-clear"
        onClick={clearTime}
        disabled={!value}
        aria-hidden={!value}
        tabIndex={value ? 0 : -1}
        aria-label={`Quitar hora ${value ? horaLegible(value) : "seleccionada"}`}
      >
        <IconClose size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
