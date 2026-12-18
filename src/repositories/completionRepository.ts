import type { Db } from '../db/types';
import type { DayKey } from '../domain/date';
import type { Completion } from '../domain/types';

interface CompletionRow {
  task_id: number;
  day: string;
  count: number;
  completed_at: string;
}

const toCompletion = (r: CompletionRow): Completion => ({
  taskId: r.task_id,
  day: r.day,
  count: r.count,
  completedAt: r.completed_at,
});

export class CompletionRepository {
  constructor(private db: Db) {}

  async forDay(day: DayKey): Promise<Completion[]> {
    const rows = await this.db.getAllAsync<CompletionRow>('SELECT * FROM completions WHERE day = ?', [day]);
    return rows.map(toCompletion);
  }

  async between(from: DayKey, to: DayKey): Promise<Completion[]> {
    const rows = await this.db.getAllAsync<CompletionRow>(
      'SELECT * FROM completions WHERE day >= ? AND day <= ? ORDER BY day',
      [from, to],
    );
    return rows.map(toCompletion);
  }

  async all(): Promise<Completion[]> {
    const rows = await this.db.getAllAsync<CompletionRow>('SELECT * FROM completions ORDER BY day', []);
    return rows.map(toCompletion);
  }

  async forTask(taskId: number): Promise<Completion[]> {
    const rows = await this.db.getAllAsync<CompletionRow>(
      'SELECT * FROM completions WHERE task_id = ? ORDER BY day',
      [taskId],
    );
    return rows.map(toCompletion);
  }

  /** Days on which a task reached its target. */
  async doneDays(): Promise<{ taskId: number; day: DayKey }[]> {
    return this.db
      .getAllAsync<{ task_id: number; day: string }>(
        `SELECT c.task_id, c.day FROM completions c JOIN tasks t ON t.id = c.task_id
         WHERE c.count >= t.target_count`,
        [],
      )
      .then((rows) => rows.map((r) => ({ taskId: r.task_id, day: r.day })));
  }

  async setCount(taskId: number, day: DayKey, count: number, now = new Date()): Promise<void> {
    if (count <= 0) {
      await this.db.runAsync('DELETE FROM completions WHERE task_id = ? AND day = ?', [taskId, day]);
      return;
    }
    await this.db.runAsync(
      `INSERT INTO completions (task_id, day, count, completed_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(task_id, day) DO UPDATE SET count = excluded.count, completed_at = excluded.completed_at`,
      [taskId, day, count, now.toISOString()],
    );
  }

  /** Remove every check mark of one task (used to reopen a finished one-time task). */
  async clearTask(taskId: number): Promise<void> {
    await this.db.runAsync('DELETE FROM completions WHERE task_id = ?', [taskId]);
  }

  async getCount(taskId: number, day: DayKey): Promise<number> {
    const row = await this.db.getFirstAsync<{ count: number }>(
      'SELECT count FROM completions WHERE task_id = ? AND day = ?',
      [taskId, day],
    );
    return row?.count ?? 0;
  }

  /** For one-off tasks: was it ever finished (on any day)? */
  async everDone(taskId: number, target: number): Promise<boolean> {
    const row = await this.db.getFirstAsync<{ n: number }>(
      'SELECT COUNT(*) AS n FROM completions WHERE task_id = ? AND count >= ?',
      [taskId, target],
    );
    return (row?.n ?? 0) > 0;
  }

  async totalDone(): Promise<number> {
    const row = await this.db.getFirstAsync<{ n: number }>(
      `SELECT COUNT(*) AS n FROM completions c JOIN tasks t ON t.id = c.task_id WHERE c.count >= t.target_count`,
      [],
    );
    return row?.n ?? 0;
  }
}
