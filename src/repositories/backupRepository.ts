import { END_FINISHED_ONE_TIME_SQL } from '../db/migrations';
import type { Db, SqlValue } from '../db/types';

/** Raw table dump/restore for backups. Table and column names are fixed here, never taken from input. */
const TABLES = {
  categories: ['id', 'name', 'color', 'sort_order'],
  tasks: [
    'id', 'title', 'notes', 'icon', 'color', 'category_id', 'repeat_type', 'repeat_days', 'once_date',
    'target_count', 'reminder_time', 'archived', 'sort_order', 'start_day', 'created_at',
    'ended_on', 'ended_at',
  ],
  completions: ['task_id', 'day', 'count', 'completed_at'],
  blocked_sites: [
    'id', 'domain', 'enabled', 'mode', 'schedule_days', 'start_minute', 'end_minute',
    'daily_limit_minutes', 'allow_until', 'created_at',
  ],
  site_unlocks: ['id', 'site_id', 'day', 'started_at', 'minutes'],
  block_events: ['day', 'domain', 'count'],
  settings: ['key', 'value'],
} as const;

export type TableName = keyof typeof TABLES;
export type Dump = Record<TableName, Record<string, SqlValue>[]>;

/** Restore order respects foreign keys. */
const ORDER: TableName[] = ['categories', 'tasks', 'completions', 'blocked_sites', 'site_unlocks', 'block_events', 'settings'];

export class BackupRepository {
  constructor(private db: Db) {}

  async dump(): Promise<Dump> {
    const out = {} as Dump;
    for (const table of ORDER) {
      const cols = TABLES[table].join(', ');
      out[table] = await this.db.getAllAsync<Record<string, SqlValue>>(`SELECT ${cols} FROM ${table}`, []);
    }
    return out;
  }

  async restore(dump: Partial<Dump>): Promise<void> {
    await this.db.withTransactionAsync(async () => {
      for (const table of [...ORDER].reverse()) {
        await this.db.runAsync(`DELETE FROM ${table}`, []);
      }
      for (const table of ORDER) {
        const rows = dump[table];
        if (!Array.isArray(rows)) continue;
        const cols = TABLES[table];
        const sql = `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
        for (const row of rows) {
          if (!row || typeof row !== 'object') continue;
          const values = cols.map((c) => {
            const v = (row as Record<string, unknown>)[c];
            return typeof v === 'string' || typeof v === 'number' ? v : null;
          });
          await this.db.runAsync(sql, values);
        }
      }
      // A backup from before version 1.2 doesn't know about ending tasks.
      const tasks = Array.isArray(dump.tasks) ? dump.tasks : [];
      if (!tasks.some((row) => row && typeof row === 'object' && 'ended_on' in row)) {
        await this.db.runAsync(END_FINISHED_ONE_TIME_SQL, []);
      }
    });
  }
}
