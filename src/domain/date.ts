/**
 * Local "day key" helpers.
 *
 * Every completion is stored against a day key (YYYY-MM-DD in the phone's local time).
 * "Checked today" means "there is a completion for today's key", so when the day changes
 * every task is automatically unchecked, while the history stays for statistics.
 *
 * `dayStartHour` lets the day end later than midnight (for example at 3 AM for night owls).
 */

export type DayKey = string; // YYYY-MM-DD

const HOUR = 60 * 60 * 1000;

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function formatDayKey(d: Date): DayKey {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseDayKey(key: DayKey): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** The day key for a moment, taking the "day starts at" hour into account. */
export function dayKeyFor(now: Date | number, dayStartHour = 0): DayKey {
  const t = typeof now === 'number' ? now : now.getTime();
  const shifted = new Date(t);
  if (dayStartHour > 0) {
    // Use local wall clock hours so DST changes don't move the boundary.
    if (shifted.getHours() < dayStartHour) {
      shifted.setDate(shifted.getDate() - 1);
    }
  }
  return formatDayKey(shifted);
}

export function addDays(key: DayKey, n: number): DayKey {
  const d = parseDayKey(key);
  d.setDate(d.getDate() + n);
  return formatDayKey(d);
}

/** 0 = Sunday ... 6 = Saturday */
export function weekdayOf(key: DayKey): number {
  return parseDayKey(key).getDay();
}

/** Number of days from a to b (b - a). */
export function daysBetween(a: DayKey, b: DayKey): number {
  const da = parseDayKey(a);
  const db = parseDayKey(b);
  // Round to absorb DST hour shifts.
  return Math.round((db.getTime() - da.getTime()) / (24 * HOUR));
}

/** The exact moment the current day ends (when tasks become unchecked). */
export function nextDayBoundary(now: Date | number, dayStartHour = 0): Date {
  const key = dayKeyFor(now, dayStartHour);
  const next = parseDayKey(addDays(key, 1));
  next.setHours(dayStartHour, 0, 0, 0);
  return next;
}

export function msUntilNextDay(now: Date | number, dayStartHour = 0): number {
  const t = typeof now === 'number' ? now : now.getTime();
  return Math.max(0, nextDayBoundary(t, dayStartHour).getTime() - t);
}

/** Inclusive list of day keys from `from` to `to`. */
export function dayRange(from: DayKey, to: DayKey): DayKey[] {
  const out: DayKey[] = [];
  const n = daysBetween(from, to);
  for (let i = 0; i <= n; i++) out.push(addDays(from, i));
  return out;
}

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAY_LETTER = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const MONTH_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function prettyDay(key: DayKey): string {
  const d = parseDayKey(key);
  return `${WEEKDAY_SHORT[d.getDay()]}, ${MONTH_SHORT[d.getMonth()]} ${d.getDate()}`;
}

/** "December 2026" */
export function monthTitle(key: DayKey): string {
  const d = parseDayKey(key);
  return `${MONTH_LONG[d.getMonth()]} ${d.getFullYear()}`;
}

/** "HH:MM" <-> minutes after midnight */
export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** Minutes after midnight as a 12-hour clock time, e.g. 0 -> "12:00 AM", 1290 -> "9:30 PM". */
export function formatClock(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  const h24 = Math.floor(m / 60);
  const suffix = h24 < 12 ? 'AM' : 'PM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${pad(m % 60)} ${suffix}`;
}

/** A stored "HH:MM" (24-hour) time shown with AM/PM. */
export function formatTimeOfDay(hhmm: string): string {
  return formatClock(timeToMinutes(hhmm));
}

/** An epoch-ms moment shown as a 12-hour clock time in local time. */
export function formatClockMs(ms: number): string {
  const d = new Date(ms);
  return formatClock(d.getHours() * 60 + d.getMinutes());
}
