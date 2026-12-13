import type { Db } from '../db/types';

export interface AppSettings {
  /** Hour (0-6) at which a new day starts and tasks become unchecked. */
  dayStartHour: number;
  remindersEnabled: boolean;
  hideCompleted: boolean;
  blockerEnabled: boolean;
  /** Epoch ms; while in the future, every blocked site is blocked. */
  focusUntil: number;
  seeded: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  dayStartHour: 0,
  remindersEnabled: true,
  hideCompleted: false,
  blockerEnabled: false,
  focusUntil: 0,
  seeded: false,
};

export class SettingsRepository {
  constructor(private db: Db) {}

  async getAll(): Promise<AppSettings> {
    const rows = await this.db.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings', []);
    const out: AppSettings = { ...DEFAULT_SETTINGS };
    const target = out as unknown as Record<string, unknown>;
    for (const { key, value } of rows) {
      if (!(key in DEFAULT_SETTINGS)) continue;
      try {
        target[key] = JSON.parse(value);
      } catch {
        // ignore a corrupt value and keep the default
      }
    }
    return out;
  }

  async set<K extends keyof AppSettings>(key: K, value: AppSettings[K]): Promise<void> {
    await this.db.runAsync(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      [key, JSON.stringify(value)],
    );
  }
}
