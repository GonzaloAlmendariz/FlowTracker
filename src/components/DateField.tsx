// Accessible custom date picker — replaces the native <input type="date"> so the
// calendar matches the app. Button + popover calendar (grid of day buttons, prev/
// next month, Hoy/Ayer chips). Keyboard: arrows move day, PageUp/Down move month,
// Enter/Space select, Escape close; roving tabindex on the focused day.

import { useEffect, useRef, useState } from "react";
import { IconDisclosure, IconPeriod } from "../lib/icons";
import { addDays, addMonths, dayOfMonth, isValidISODate, localNoon, monthKeyOf, todayISO, toISODate } from "../data/dates";

const WEEKDAYS = ["L", "M", "M", "J", "V", "S", "D"]; // Monday-first
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const monthLabel = (iso: string) => { const d = localNoon(iso); return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
const dateFmt = new Intl.DateTimeFormat("es-PE", { day: "2-digit", month: "short", year: "numeric" });

// The 6×7 grid of ISO dates for the month containing `iso` (Monday-first).
function monthGrid(iso: string): string[] {
  const d = localNoon(iso);
  d.setDate(1);
  const firstWeekday = (d.getDay() + 6) % 7; // Mon = 0
  const start = new Date(d);
  start.setDate(1 - firstWeekday);
  const grid: string[] = [];
  for (let i = 0; i < 42; i++) {
    const c = new Date(start);
    c.setDate(start.getDate() + i);
    grid.push(toISODate(c));
  }
  return grid;
}

export function DateField({ value, onChange, ariaLabel }: { value: string; onChange: (iso: string) => void; ariaLabel?: string }) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(value || todayISO());
  const [focusDate, setFocusDate] = useState(value || todayISO());
  const rootRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) { setView(value || todayISO()); setFocusDate(value || todayISO()); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    if (open) (gridRef.current?.querySelector(`[data-date="${focusDate}"]`) as HTMLElement | null)?.focus();
  }, [focusDate, open, view]);

  const commit = (iso: string) => { onChange(iso); setOpen(false); };

  const onGridKey = (e: React.KeyboardEvent) => {
    let next = focusDate;
    if (e.key === "ArrowRight") next = addDays(focusDate, 1);
    else if (e.key === "ArrowLeft") next = addDays(focusDate, -1);
    else if (e.key === "ArrowDown") next = addDays(focusDate, 7);
    else if (e.key === "ArrowUp") next = addDays(focusDate, -7);
    else if (e.key === "PageDown") next = addMonths(focusDate, 1);
    else if (e.key === "PageUp") next = addMonths(focusDate, -1);
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); commit(focusDate); return; }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); return; }
    else return;
    e.preventDefault();
    setFocusDate(next);
    if (monthKeyOf(next) !== monthKeyOf(view)) setView(next);
  };

  const label = isValidISODate(value) ? dateFmt.format(localNoon(value)) : "Elegir fecha";
  const grid = monthGrid(view);
  const today = todayISO();
  const viewMonth = monthKeyOf(view);

  return (
    <div className="datefield" ref={rootRef}>
      <button type="button" className="select-button" aria-haspopup="dialog" aria-expanded={open} aria-label={ariaLabel} onClick={() => setOpen((o) => !o)}>
        <span className="select-value"><IconPeriod size={15} aria-hidden="true" /> {label}</span>
        <IconDisclosure size={16} aria-hidden="true" />
      </button>
      {open && (
        <div className="datefield-pop" role="dialog" aria-label={ariaLabel ?? "Elegir fecha"}>
          <div className="datefield-head">
            <button type="button" className="row-action" aria-label="Mes anterior" onClick={() => setView(addMonths(view, -1))}>‹</button>
            <strong>{monthLabel(view)}</strong>
            <button type="button" className="row-action" aria-label="Mes siguiente" onClick={() => setView(addMonths(view, 1))}>›</button>
          </div>
          <div className="datefield-weekdays" aria-hidden="true">{WEEKDAYS.map((w, i) => <span key={i}>{w}</span>)}</div>
          <div className="datefield-grid" role="grid" ref={gridRef} onKeyDown={onGridKey}>
            {grid.map((iso) => (
              <button
                key={iso}
                type="button"
                role="gridcell"
                data-date={iso}
                tabIndex={iso === focusDate ? 0 : -1}
                aria-selected={iso === value}
                aria-current={iso === today ? "date" : undefined}
                aria-label={dateFmt.format(localNoon(iso))}
                className={`datefield-day ${monthKeyOf(iso) === viewMonth ? "" : "muted"} ${iso === value ? "selected" : ""} ${iso === today ? "today" : ""}`}
                onClick={() => commit(iso)}
              >
                {dayOfMonth(iso)}
              </button>
            ))}
          </div>
          <div className="datefield-foot">
            <button type="button" className="chip" onClick={() => commit(today)}>Hoy</button>
            <button type="button" className="chip" onClick={() => commit(addDays(today, -1))}>Ayer</button>
          </div>
        </div>
      )}
    </div>
  );
}
