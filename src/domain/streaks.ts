import { addDays, type DayKey, daysBetween } from './date';
import { isDueOn } from './schedule';
import type { Task } from './types';

type StreakTask = Pick<Task, 'repeatType' | 'repeatDays' | 'onceDate' | 'startDay' | 'archived'> & { endedOn?: DayKey | null };

const MAX_LOOKBACK = 3650;

/**
 * Current streak: consecutive scheduled days completed, ending today.
 * If today isn't done yet the streak isn't broken: counting starts from yesterday.
 */
export function currentStreak(task: StreakTask, doneDays: Set<DayKey>, today: DayKey): number {
  const t = { ...task, archived: false };
  let day = today;
  if (isDueOn(t, today) && !doneDays.has(today)) day = addDays(today, -1);
  let streak = 0;
  for (let i = 0; i < MAX_LOOKBACK && day >= task.startDay; i++) {
    if (isDueOn(t, day)) {
      if (doneDays.has(day)) streak++;
      else break;
    }
    day = addDays(day, -1);
  }
  return streak;
}

export function bestStreak(task: StreakTask, doneDays: Set<DayKey>, today: DayKey): number {
  const t = { ...task, archived: false };
  let best = 0;
  let run = 0;
  const span = Math.min(MAX_LOOKBACK, daysBetween(task.startDay, today));
  let day = addDays(today, -span);
  for (let i = 0; i <= span; i++) {
    if (isDueOn(t, day)) {
      if (doneDays.has(day)) {
        run++;
        best = Math.max(best, run);
      } else if (day !== today) {
        run = 0;
      }
    }
    day = addDays(day, 1);
  }
  return best;
}

/**
 * Completion rate over the last `days` days (0..1), or null if nothing was scheduled.
 * Today only counts once it's done, so an unfinished morning doesn't lower the rate.
 */
export function completionRate(task: StreakTask, doneDays: Set<DayKey>, today: DayKey, days: number): number | null {
  const t = { ...task, archived: false };
  let due = 0;
  let done = 0;
  for (let i = 0; i < days; i++) {
    const day = addDays(today, -i);
    if (day < task.startDay) break;
    if (!isDueOn(t, day)) continue;
    const isDone = doneDays.has(day);
    if (day === today && !isDone) continue;
    due++;
    if (isDone) done++;
  }
  return due === 0 ? null : done / due;
}

export interface DaySummary {
  day: DayKey;
  due: number;
  done: number;
}

/**
 * Per-day totals across tasks. `doneByTask` maps task id -> set of completed day keys.
 * An ended task counts up to the day it was ended.
 * Archived tasks still count for the days they were active (we use their schedule as-is).
 */
export function summarizeDays(
  tasks: (StreakTask & { id: number })[],
  doneByTask: Map<number, Set<DayKey>>,
  from: DayKey,
  to: DayKey,
): DaySummary[] {
  const out: DaySummary[] = [];
  const n = daysBetween(from, to);
  for (let i = 0; i <= n; i++) {
    const day = addDays(from, i);
    let due = 0;
    let done = 0;
    for (const task of tasks) {
      const t = { ...task, archived: false };
      const isDone = doneByTask.get(task.id)?.has(day) ?? false;
      // Routine stats cover repeating tasks only; long-term tasks are counted separately.
      if (task.repeatType === 'once') continue;
      // Ending a task isn't missing it: its last day only counts if it was done.
      if (task.endedOn === day && !isDone) continue;
      if (isDueOn(t, day)) {
        due++;
        if (isDone) done++;
      }
    }
    out.push({ day, due, done });
  }
  return out;
}

/** Consecutive "perfect days" (everything scheduled done) ending today/yesterday. */
export function perfectDayStreak(summaries: DaySummary[], today: DayKey): { current: number; best: number } {
  let best = 0;
  let run = 0;
  for (const s of summaries) {
    if (s.due === 0) continue; // rest days don't break streaks
    if (s.done >= s.due) {
      run++;
      best = Math.max(best, run);
    } else if (s.day !== today) {
      run = 0;
    }
  }
  // current: walk back from the end
  let current = 0;
  for (let i = summaries.length - 1; i >= 0; i--) {
    const s = summaries[i];
    if (s.due === 0) continue;
    if (s.done >= s.due) current++;
    else if (s.day === today) continue;
    else break;
  }
  return { current, best };
}
