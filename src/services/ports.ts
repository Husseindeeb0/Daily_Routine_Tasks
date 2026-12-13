/**
 * Interfaces for things outside the app's own logic (the phone's notifications and the native
 * website blocker). Services depend on these, so the logic can be tested without a phone.
 */
import type { DayKey } from '../domain/date';
import type { Task } from '../domain/types';

export interface ReminderPort {
  /** Rebuild every scheduled reminder from the database. */
  syncAll(): Promise<void>;
  /** A task was checked or unchecked for a day: drop or restore that day's reminder. */
  onCompletionChanged(task: Task, day: DayKey, done: boolean): Promise<void>;
}

export interface BlockerPort {
  isSupported(): boolean;
  /** Ask Android for VPN permission if needed. Resolves true when granted. */
  prepare(): Promise<boolean>;
  /** True when VPN permission was already given (no dialog). */
  hasPermission(): boolean;
  start(): Promise<void>;
  stop(): Promise<void>;
  isRunning(): boolean;
  setConfig(json: string): void;
  /** Returns blocked lookups since the last call ({"YYYY-MM-DD|domain": count}) and clears them. */
  takeStats(): Record<string, number>;
  openVpnSettings(): void;
}

export const noopReminders: ReminderPort = {
  async syncAll() {},
  async onCompletionChanged() {},
};
