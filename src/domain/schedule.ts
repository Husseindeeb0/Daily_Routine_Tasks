import { type DayKey, prettyDay, weekdayOf } from './date';
import type { Task } from './types';

export function hasDay(mask: number, weekday: number): boolean {
  return (mask & (1 << weekday)) !== 0;
}

export function toggleDay(mask: number, weekday: number): number {
  return mask ^ (1 << weekday);
}

/** Is the task scheduled on this day (ignoring whether it's done)? */
export function isDueOn(task: Pick<Task, 'repeatType' | 'repeatDays' | 'onceDate' | 'startDay' | 'archived'> & { endedOn?: DayKey | null }, day: DayKey): boolean {
  if (task.archived) return false;
  if (task.endedOn && day > task.endedOn) return false;
  switch (task.repeatType) {
    case 'daily':
      return day >= task.startDay;
    case 'weekly':
      return day >= task.startDay && hasDay(task.repeatDays, weekdayOf(day));
    case 'once':
      return task.onceDate === day;
    default:
      return false;
  }
}

/** Daily routine tasks repeat (every day or on chosen weekdays); long-term tasks stay until they're ended. */
export function isRoutine(task: Pick<Task, 'repeatType'>): boolean {
  return task.repeatType !== 'once';
}

export function describeRepeat(task: Pick<Task, 'repeatType' | 'repeatDays' | 'onceDate'>): string {
  if (task.repeatType === 'daily') return 'Every day';
  if (task.repeatType === 'once') return task.onceDate ? `Due ${prettyDay(task.onceDate)}` : 'Long-term';
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  if (task.repeatDays === 0b0111110) return 'Weekdays';
  if (task.repeatDays === 0b1000001) return 'Weekends';
  if (task.repeatDays === 0b1111111) return 'Every day';
  return names.filter((_, i) => hasDay(task.repeatDays, i)).join(', ') || 'No days';
}
