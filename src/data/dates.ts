// Dates are ISO `YYYY-MM-DD` strings everywhere. Date objects are built at LOCAL
// NOON so a date never slips a day under a negative UTC offset (es-PE is UTC-5):
// `new Date('2026-07-18')` parses as UTC midnight → renders 2026-07-17 locally.
// Always go through `localNoon`, never `new Date(iso)` directly (ADR-0003 §5).

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

export const localNoon = (iso: string): Date => new Date(`${iso}T12:00:00`);

export const toISODate = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

// Format-valid AND calendar-valid: rejects 2026-02-31 via a round-trip (JS would
// roll it to March, so the round-tripped string won't match the input).
export const isValidISODate = (iso: unknown): iso is string => {
  if (typeof iso !== "string" || !ISO_RE.test(iso)) return false;
  const d = localNoon(iso);
  return !Number.isNaN(d.getTime()) && toISODate(d) === iso;
};

export const todayISO = (): string => toISODate(new Date());

export const monthKeyOf = (iso: string): string => iso.slice(0, 7); // YYYY-MM

export const dayOfMonth = (iso: string): number => Number(iso.slice(8, 10));

export const addDays = (iso: string, days: number): string => {
  const d = localNoon(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
};

// Add months, clamping the day to the target month's length (Jan 31 + 1mo → Feb 28/29).
export const addMonths = (iso: string, months: number): string => {
  const d = localNoon(iso);
  const targetDay = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(targetDay, lastDay));
  return toISODate(d);
};

// The dated occurrence of a billing/pay day in the month of `iso`, clamped to month length.
export const dayInMonthOf = (iso: string, day: number): string => {
  const d = localNoon(iso);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(Math.max(day, 1), lastDay));
  return toISODate(d);
};

export const compareISO = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
