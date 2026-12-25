// Accessible custom date picker — replaces the native <input type="date"> so the
// calendar matches the app. Button + popover calendar (grid of day buttons, prev/
// next month, Hoy/Ayer chips). Keyboard: arrows move day, PageUp/Down move month,
// Enter/Space select, Escape close; roving tabindex on the focused day.

import { useEffect, useId, useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { IconBack, IconDisclosure, IconOpen, IconPeriod } from "../visual-kit/icons";
import { addDays, addMonths, dayOfMonth, isValidISODate, localNoon, monthKeyOf, todayISO, toISODate } from "../data/dates";

const WEEKDAYS = ["L", "M", "M", "J", "V", "S", "D"]; // Monday-first
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"];
const monthLabel = (iso: string) => { const d = localNoon(iso); return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
const dateFmt = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "short", year: "numeric" });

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

export function DateField({ value, onChange, ariaLabel, invalid, describedBy, abrirAlMontar = false }: { value: string; onChange: (iso: string) => void; ariaLabel?: string; invalid?: boolean; describedBy?: string; /** Nace con el calendario abierto: quien lo pidió ya dijo que quiere elegir. */ abrirAlMontar?: boolean }) {
  const [open, setOpen] = useState(abrirAlMontar);
  const [view, setView] = useState(value || todayISO());
  const [focusDate, setFocusDate] = useState(value || todayISO());
  const gridRef = useRef<HTMLDivElement>(null);
  const focusGridAfterChange = useRef(false);
  const monthLabelId = useId();

  useEffect(() => {
    if (!open || !focusGridAfterChange.current) return;
    focusGridAfterChange.current = false;
    (gridRef.current?.querySelector(`[data-date="${focusDate}"]`) as HTMLElement | null)?.focus();
  }, [focusDate, open, view]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      const initial = isValidISODate(value) ? value : todayISO();
      setView(initial);
      setFocusDate(initial);
    }
    setOpen(nextOpen);
  };

  const commit = (iso: string) => { onChange(iso); setOpen(false); };

  const onGridKey = (e: React.KeyboardEvent) => {
    let next = focusDate;
    if (e.key === "ArrowRight") next = addDays(focusDate, 1);
    else if (e.key === "ArrowLeft") next = addDays(focusDate, -1);
    else if (e.key === "ArrowDown") next = addDays(focusDate, 7);
    else if (e.key === "ArrowUp") next = addDays(focusDate, -7);
    else if (e.key === "PageDown") next = addMonths(focusDate, 1);
    else if (e.key === "PageUp") next = addMonths(focusDate, -1);
    else if (e.key === "Home") next = addDays(focusDate, -((localNoon(focusDate).getDay() + 6) % 7));
    else if (e.key === "End") next = addDays(focusDate, 6 - ((localNoon(focusDate).getDay() + 6) % 7));
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); commit(focusDate); return; }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); return; }
    else return;
    e.preventDefault();
    if (e.shiftKey && (e.key === "PageDown" || e.key === "PageUp")) next = addMonths(focusDate, e.key === "PageDown" ? 12 : -12);
    focusGridAfterChange.current = true;
    setFocusDate(next);
    if (monthKeyOf(next) !== monthKeyOf(view)) setView(next);
  };

  const navigateMonth = (months: number) => {
    const next = addMonths(focusDate, months);
    setView(next);
    setFocusDate(next);
  };

  const label = isValidISODate(value) ? dateFmt.format(localNoon(value)) : "Elegir fecha";
  const grid = monthGrid(view);
  const today = todayISO();
  const viewMonth = monthKeyOf(view);

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <div className="datefield">
        <Popover.Trigger asChild>
          <button type="button" className="select-button" data-valor={value} aria-label={ariaLabel && `${ariaLabel}: ${label}`} aria-invalid={invalid || undefined} aria-describedby={describedBy}>
            <span className="select-value"><IconPeriod size={15} aria-hidden="true" /> {label}</span>
            <IconDisclosure size={16} aria-hidden="true" />
          </button>
        </Popover.Trigger>
      </div>
      <Popover.Portal>
        <Popover.Content
          className="datefield-pop"
          role="dialog"
          aria-label={ariaLabel ?? "Elegir fecha"}
          align="start"
          sideOffset={4}
          collisionPadding={12}
          sticky="always"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (gridRef.current?.querySelector(`[data-date="${focusDate}"]`) as HTMLElement | null)?.focus();
          }}
        >
          <div className="datefield-head">
            <button type="button" className="row-action" aria-label={`Mes anterior: ${monthLabel(addMonths(view, -1))}`} onClick={() => navigateMonth(-1)}><IconBack size={16} aria-hidden="true" /></button>
            <strong id={monthLabelId} aria-live="polite">{monthLabel(view)}</strong>
            <button type="button" className="row-action" aria-label={`Mes siguiente: ${monthLabel(addMonths(view, 1))}`} onClick={() => navigateMonth(1)}><IconOpen size={16} aria-hidden="true" /></button>
          </div>
          <div className="datefield-weekdays" aria-hidden="true">{WEEKDAYS.map((w, i) => <span key={i}>{w}</span>)}</div>
          <div className="datefield-grid" role="grid" aria-labelledby={monthLabelId} ref={gridRef} onKeyDown={onGridKey}>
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
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
