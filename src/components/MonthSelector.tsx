// Month period selector. Flow views (Inicio · Ingresos · Gastos · Análisis) are
// scoped to the selected month; this steps ‹ prev / next › and jumps via a Radix
// popover grid. "Hoy" returns to the current Peru month. Token-styled.

import { useEffect, useId, useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { IconBack, IconContinue, IconOpen, IconPeriod } from "../visual-kit/icons";
import { addMonths, financialMonthKeyOf, monthKeyOf, todayISO } from "../data/dates";
import { financialMonthLabel, monthLabelLong, monthLabelShort, sinPuntoFinal } from "../data/format";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const MONTHS_ABBR = Array.from({ length: 12 }, (_, i) => cap(monthLabelShort(`2000-${String(i + 1).padStart(2, "0")}`)));
const label = (key: string) => cap(monthLabelLong(key));

/* `cycleStartDay` no es cosmético: cuando el ciclo empieza el 26, «octubre» es
   del 26 de setiembre al 25 de octubre. Decir «octubre» a secas es cierto y
   engañoso a la vez, y quien lee la cifra del mes necesita saber qué mes es. */
export function MonthSelector({ monthKey, onChange, cycleStartDay = 1 }: { monthKey: string; onChange: (key: string) => void; cycleStartDay?: number }) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(Number(monthKey.slice(0, 4)));
  const [focusMonth, setFocusMonth] = useState(Number(monthKey.slice(5, 7)));
  const gridRef = useRef<HTMLDivElement>(null);
  const focusGridAfterChange = useRef(false);
  const yearLabelId = useId();
  /* El ciclo de hoy, no el mes del calendario: con el ciclo desde el 25, el 26
     de diciembre ya es enero y «Hoy» llevaba al que acababa de cerrar. */
  const nowMonth = financialMonthKeyOf(todayISO(), cycleStartDay);
  const [selY, selM] = [monthKey.slice(0, 4), Number(monthKey.slice(5, 7))];
  const previousMonth = monthKeyOf(addMonths(`${monthKey}-01`, -1));
  const nextMonth = monthKeyOf(addMonths(`${monthKey}-01`, 1));
  const step = (delta: number) => onChange(delta < 0 ? previousMonth : nextMonth);
  const pick = (m: number) => { onChange(`${year}-${String(m).padStart(2, "0")}`); setOpen(false); };

  useEffect(() => {
    if (!open || !focusGridAfterChange.current) return;
    focusGridAfterChange.current = false;
    (gridRef.current?.querySelector(`[data-month="${focusMonth}"]`) as HTMLElement | null)?.focus();
  }, [focusMonth, open, year]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setYear(Number(selY));
      setFocusMonth(selM);
    }
    setOpen(nextOpen);
  };

  const moveGridFocus = (delta: number) => {
    let nextFocus = focusMonth + delta;
    let nextYear = year;
    while (nextFocus < 1) { nextFocus += 12; nextYear -= 1; }
    while (nextFocus > 12) { nextFocus -= 12; nextYear += 1; }
    focusGridAfterChange.current = true;
    setYear(nextYear);
    setFocusMonth(nextFocus);
  };

  const onGridKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowRight") moveGridFocus(1);
    else if (event.key === "ArrowLeft") moveGridFocus(-1);
    else if (event.key === "ArrowDown") moveGridFocus(4);
    else if (event.key === "ArrowUp") moveGridFocus(-4);
    else if (event.key === "Home") moveGridFocus(-((focusMonth - 1) % 4));
    else if (event.key === "End") moveGridFocus(3 - ((focusMonth - 1) % 4));
    else if (event.key === "PageDown") {
      focusGridAfterChange.current = true;
      setYear((current) => current + 1);
    } else if (event.key === "PageUp") {
      focusGridAfterChange.current = true;
      setYear((current) => current - 1);
    } else if (event.key === "Enter" || event.key === " ") pick(focusMonth);
    else if (event.key === "Escape") setOpen(false);
    else return;
    event.preventDefault();
  };

  return (
    <div className="month-selector" role="group" aria-label="Periodo">
      <button type="button" className="month-step" aria-label={`Mes anterior: ${label(previousMonth)}`} onClick={() => step(-1)}>
        <IconContinue size={15} style={{ transform: "rotate(180deg)" }} aria-hidden="true" />
      </button>
      <Popover.Root open={open} onOpenChange={handleOpenChange}>
        <Popover.Trigger asChild>
          <button type="button" className="month-label" aria-label={`${cycleStartDay === 1 ? "Mes" : "Ciclo"}: ${cycleStartDay === 1 ? label(monthKey) : sinPuntoFinal(financialMonthLabel(monthKey, cycleStartDay))}. Elegir otro`}>
            <IconPeriod size={15} aria-hidden="true" />
            {/* Apilados, no uno al lado del otro: el botón es un flex y el rango se
                sentaba junto al nombre, que entonces se cortaba en «Septie…». El
                nombre es el asa con la que reconoces el periodo; el rango, la
                precisión de cuándo empieza y acaba. */}
            <span className="month-label-text">
              <span className="month-name">{label(monthKey)}</span>
              {cycleStartDay !== 1 && <small className="month-label-range">{financialMonthLabel(monthKey, cycleStartDay)}</small>}
            </span>
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            className="month-pop"
            align="center"
            sideOffset={6}
            collisionPadding={16}
            role="dialog"
            aria-label="Elegir mes"
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              (gridRef.current?.querySelector(`[data-month="${focusMonth}"]`) as HTMLElement | null)?.focus();
            }}
          >
            <div className="month-pop-head">
              <button type="button" className="row-action" aria-label={`Año anterior: ${year - 1}`} onClick={() => setYear((current) => current - 1)}><IconBack size={16} aria-hidden="true" /></button>
              <strong id={yearLabelId} aria-live="polite">{year}</strong>
              <button type="button" className="row-action" aria-label={`Año siguiente: ${year + 1}`} onClick={() => setYear((current) => current + 1)}><IconOpen size={16} aria-hidden="true" /></button>
            </div>
            <div className="month-grid" role="grid" aria-labelledby={yearLabelId} ref={gridRef} onKeyDown={onGridKeyDown}>
              {MONTHS_ABBR.map((mn, i) => {
                const m = i + 1;
                const key = `${year}-${String(m).padStart(2, "0")}`;
                const isSel = String(year) === selY && m === selM;
                const isNow = key === nowMonth;
                return (
                  <button
                    key={mn}
                    type="button"
                    role="gridcell"
                    data-month={m}
                    tabIndex={m === focusMonth ? 0 : -1}
                    className={`month-cell ${isSel ? "selected" : ""} ${isNow ? "now" : ""}`}
                    aria-label={label(key)}
                    aria-selected={isSel}
                    aria-current={isNow ? "date" : undefined}
                    onClick={() => pick(m)}
                  >
                    {mn}
                  </button>
                );
              })}
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <button type="button" className="month-step" aria-label={`Mes siguiente: ${label(nextMonth)}`} onClick={() => step(1)}>
        <IconContinue size={15} aria-hidden="true" />
      </button>
      {monthKey !== nowMonth && (
        <button type="button" className="month-today" aria-label={`Ir a ${label(nowMonth)}`} onClick={() => onChange(nowMonth)}>Hoy</button>
      )}
    </div>
  );
}
