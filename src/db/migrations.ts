import type { Db } from './types';

/**
 * Schema migrations, applied in order. The schema version lives in PRAGMA user_version.
 * Never edit a migration that has shipped: add a new one instead.
 */
export const MIGRATIONS: string[] = [
  // 1: initial schema
  `
  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    icon TEXT NOT NULL DEFAULT '✅',
    color TEXT NOT NULL DEFAULT '#4F7CFF',
    category_id INTEGER NULL REFERENCES categories(id) ON DELETE SET NULL,
    repeat_type TEXT NOT NULL DEFAULT 'daily' CHECK (repeat_type IN ('daily','weekly','once')),
    repeat_days INTEGER NOT NULL DEFAULT 127,
    once_date TEXT NULL,
    target_count INTEGER NOT NULL DEFAULT 1 CHECK (target_count >= 1),
    reminder_time TEXT NULL,
    archived INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    start_day TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_tasks_archived_order ON tasks(archived, sort_order);

  CREATE TABLE IF NOT EXISTS completions (
    task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 1,
    completed_at TEXT NOT NULL,
    PRIMARY KEY (task_id, day)
  );
  CREATE INDEX IF NOT EXISTS idx_completions_day ON completions(day);

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS blocked_sites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    domain TEXT NOT NULL UNIQUE,
    enabled INTEGER NOT NULL DEFAULT 1,
    mode TEXT NOT NULL DEFAULT 'always' CHECK (mode IN ('always','schedule','limit')),
    schedule_days INTEGER NOT NULL DEFAULT 127,
    start_minute INTEGER NOT NULL DEFAULT 540,
    end_minute INTEGER NOT NULL DEFAULT 1020,
    daily_limit_minutes INTEGER NOT NULL DEFAULT 15,
    allow_until INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS site_unlocks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    site_id INTEGER NOT NULL REFERENCES blocked_sites(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    minutes INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_site_unlocks_day ON site_unlocks(site_id, day);

  CREATE TABLE IF NOT EXISTS block_events (
    day TEXT NOT NULL,
    domain TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, domain)
  );
  `,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

export async function migrate(db: Db): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []);
  let version = row?.user_version ?? 0;
  while (version < MIGRATIONS.length) {
    const sql = MIGRATIONS[version];
    const next = version + 1;
    await db.withTransactionAsync(async () => {
      await db.execAsync(sql);
      await db.execAsync(`PRAGMA user_version = ${next}`);
    });
    version = next;
  }
}
