import type { DayKey } from './date';

export type RepeatType = 'daily' | 'weekly' | 'once';

export interface Category {
  id: number;
  name: string;
  color: string;
  sortOrder: number;
}

export interface Task {
  id: number;
  title: string;
  notes: string;
  icon: string;
  color: string;
  categoryId: number | null;
  repeatType: RepeatType;
  /** Bitmask of weekdays for 'weekly' (bit 0 = Sunday ... bit 6 = Saturday). */
  repeatDays: number;
  /** Optional due date for 'once' (one-time) tasks; null means no date. */
  onceDate: DayKey | null;
  /** How many times per day (e.g. 8 glasses of water). 1 = a plain checkbox. */
  targetCount: number;
  /** "HH:MM" or null */
  reminderTime: string | null;
  archived: boolean;
  sortOrder: number;
  /** First day the task exists (stats never count days before it). */
  startDay: DayKey;
  createdAt: string;
}

export type TaskInput = Omit<Task, 'id' | 'sortOrder' | 'createdAt' | 'startDay' | 'archived'> & {
  archived?: boolean;
};

export interface Completion {
  taskId: number;
  day: DayKey;
  count: number;
  completedAt: string;
}

export interface TodayItem {
  task: Task;
  count: number;
  done: boolean;
  /** A one-time task whose due date has passed and isn't done. */
  overdue: boolean;
  /** A one-time task due on a later day (shown under "Coming up", not counted today). */
  upcoming: boolean;
  streak: number;
}

export type BlockMode = 'always' | 'schedule' | 'limit';

export interface BlockedSite {
  id: number;
  domain: string;
  enabled: boolean;
  mode: BlockMode;
  /** Weekday bitmask for 'schedule' */
  scheduleDays: number;
  /** Minutes after midnight */
  startMinute: number;
  endMinute: number;
  /** Daily allowance in minutes for 'limit' */
  dailyLimitMinutes: number;
  /** Epoch ms until which a 'limit' site is unlocked */
  allowUntil: number;
  createdAt: string;
}

export type BlockedSiteInput = Pick<
  BlockedSite,
  'domain' | 'enabled' | 'mode' | 'scheduleDays' | 'startMinute' | 'endMinute' | 'dailyLimitMinutes'
>;

export const ALL_DAYS_MASK = 0b1111111;
export const WEEKDAYS_MASK = 0b0111110;
