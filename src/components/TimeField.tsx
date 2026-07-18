// On-brand time picker (optional field) built from two custom Selects — hour and
// minute — so the control matches the app instead of the native <input type="time">.
// Value is "HH:MM" or "" when unset. Picking one part auto-fills the other to "00".

import { Select, type SelectOption } from "./Select";

const pad = (n: number) => String(n).padStart(2, "0");
const HOURS: SelectOption[] = Array.from({ length: 24 }, (_, h) => ({ value: pad(h), label: pad(h) }));
const MINUTES: SelectOption[] = Array.from({ length: 12 }, (_, i) => ({ value: pad(i * 5), label: pad(i * 5) }));

export function TimeField({ value, onChange, ariaLabel }: { value: string; onChange: (time: string) => void; ariaLabel?: string }) {
  const [hh = "", mm = ""] = value ? value.split(":") : [];
  // Keep an off-step minute (e.g. from an imported movement) selectable.
  const minuteOptions = mm && !MINUTES.some((m) => m.value === mm) ? [...MINUTES, { value: mm, label: mm }].sort((a, b) => a.value.localeCompare(b.value)) : MINUTES;

  const setHour = (h: string) => onChange(h ? `${h}:${mm || "00"}` : "");
  const setMinute = (m: string) => onChange(m ? `${hh || "00"}:${m}` : "");

  return (
    <div className="timefield">
      <Select value={hh} onChange={setHour} ariaLabel={`${ariaLabel ?? "Hora"} · horas`} placeholder="--" options={HOURS} />
      <span className="timefield-colon" aria-hidden="true">:</span>
      <Select value={mm} onChange={setMinute} ariaLabel={`${ariaLabel ?? "Hora"} · minutos`} placeholder="--" options={minuteOptions} />
    </div>
  );
}
