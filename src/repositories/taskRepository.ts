import type { Db } from '../db/types';
import type { DayKey } from '../domain/date';
import type { RepeatType, Task, TaskInput } from '../domain/types';

interface TaskRow {
  id: number;
  title: string;
  notes: string;
  icon: string;
  color: string;
  category_id: number | null;
  repeat_type: RepeatType;
  repeat_days: number;
  once_date: string | null;
  target_count: number;
  reminder_time: string | null;
  archived: number;
  sort_order: number;
  start_day: string;
  created_at: string;
}

function toTask(r: TaskRow): Task {
  return {
    id: r.id,
    title: r.title,
    notes: r.notes,
    icon: r.icon,
    color: r.color,
    categoryId: r.category_id,
    repeatType: r.repeat_type,
    repeatDays: r.repeat_days,
    onceDate: r.once_date,
    targetCount: r.target_count,
    reminderTime: r.reminder_time,
    archived: r.archived === 1,
    sortOrder: r.sort_order,
    startDay: r.start_day,
    createdAt: r.created_at,
  };
}

export class TaskRepository {
  constructor(private db: Db) {}

  async list(opts: { includeArchived?: boolean } = {}): Promise<Task[]> {
    const rows = await this.db.getAllAsync<TaskRow>(
      opts.includeArchived
        ? 'SELECT * FROM tasks ORDER BY archived, sort_order, id'
        : 'SELECT * FROM tasks WHERE archived = 0 ORDER BY sort_order, id',
      [],
    );
    return rows.map(toTask);
  }

  async get(id: number): Promise<Task | null> {
    const row = await this.db.getFirstAsync<TaskRow>('SELECT * FROM tasks WHERE id = ?', [id]);
    return row ? toTask(row) : null;
  }

  async create(input: TaskInput, startDay: DayKey, now = new Date()): Promise<number> {
    const max = await this.db.getFirstAsync<{ m: number | null }>('SELECT MAX(sort_order) AS m FROM tasks', []);
    const res = await this.db.runAsync(
      `INSERT INTO tasks (title, notes, icon, color, category_id, repeat_type, repeat_days, once_date,
        target_count, reminder_time, archived, sort_order, start_day, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.title,
        input.notes,
        input.icon,
        input.color,
        input.categoryId,
        input.repeatType,
        input.repeatDays,
        input.onceDate,
        input.targetCount,
        input.reminderTime,
        input.archived ? 1 : 0,
        (max?.m ?? -1) + 1,
        startDay,
        now.toISOString(),
      ],
    );
    return res.lastInsertRowId;
  }

  async update(id: number, input: TaskInput): Promise<void> {
    await this.db.runAsync(
      `UPDATE tasks SET title = ?, notes = ?, icon = ?, color = ?, category_id = ?, repeat_type = ?,
        repeat_days = ?, once_date = ?, target_count = ?, reminder_time = ?, archived = ?
       WHERE id = ?`,
      [
        input.title,
        input.notes,
        input.icon,
        input.color,
        input.categoryId,
        input.repeatType,
        input.repeatDays,
        input.onceDate,
        input.targetCount,
        input.reminderTime,
        input.archived ? 1 : 0,
        id,
      ],
    );
  }

  async setArchived(id: number, archived: boolean): Promise<void> {
    await this.db.runAsync('UPDATE tasks SET archived = ? WHERE id = ?', [archived ? 1 : 0, id]);
  }

  async delete(id: number): Promise<void> {
    await this.db.runAsync('DELETE FROM tasks WHERE id = ?', [id]);
  }

  /** Persist a new order: ids in their new sequence. */
  async reorder(ids: number[]): Promise<void> {
    await this.db.withTransactionAsync(async () => {
      for (let i = 0; i < ids.length; i++) {
        await this.db.runAsync('UPDATE tasks SET sort_order = ? WHERE id = ?', [i, ids[i]]);
      }
    });
  }
}
