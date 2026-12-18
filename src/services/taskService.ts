import type { DayKey } from '../domain/date';
import { addDays } from '../domain/date';
import { mergeOrder } from '../domain/order';
import { isDueOn } from '../domain/schedule';
import { currentStreak } from '../domain/streaks';
import type { Task, TaskInput, TodayItem } from '../domain/types';
import type { CategoryRepository } from '../repositories/categoryRepository';
import type { CompletionRepository } from '../repositories/completionRepository';
import type { TaskRepository } from '../repositories/taskRepository';
import type { ReminderPort } from './ports';

export class ValidationError extends Error {}

export const DEFAULT_CATEGORIES: { name: string; color: string }[] = [
  { name: 'Health', color: '#22C55E' },
  { name: 'Work', color: '#3B82F6' },
  { name: 'Learning', color: '#A855F7' },
  { name: 'Home', color: '#F59E0B' },
];

export const EXAMPLE_ROUTINE: Omit<TaskInput, 'categoryId'>[] = [
  { title: 'Drink water', notes: '', icon: '💧', color: '#38BDF8', repeatType: 'daily', repeatDays: 127, onceDate: null, targetCount: 8, reminderTime: null },
  { title: 'Morning exercise', notes: '', icon: '🏃', color: '#22C55E', repeatType: 'daily', repeatDays: 127, onceDate: null, targetCount: 1, reminderTime: null },
  { title: 'Read 20 minutes', notes: '', icon: '📚', color: '#A855F7', repeatType: 'daily', repeatDays: 127, onceDate: null, targetCount: 1, reminderTime: null },
  { title: 'Plan tomorrow', notes: '', icon: '📝', color: '#F59E0B', repeatType: 'daily', repeatDays: 127, onceDate: null, targetCount: 1, reminderTime: null },
];

export function validateTaskInput(input: TaskInput): TaskInput {
  const title = input.title.trim();
  if (!title) throw new ValidationError('Please give the task a name.');
  if (title.length > 120) throw new ValidationError('The name is too long (120 characters at most).');
  if (input.repeatType === 'weekly' && (input.repeatDays & 127) === 0) {
    throw new ValidationError('Pick at least one day of the week.');
  }
  if (input.onceDate != null && !/^\d{4}-\d{2}-\d{2}$/.test(input.onceDate)) throw new ValidationError('Invalid due date.');
  const target = Math.floor(input.targetCount);
  if (!(target >= 1 && target <= 99)) throw new ValidationError('Times per day must be between 1 and 99.');
  if (input.reminderTime && !/^\d{2}:\d{2}$/.test(input.reminderTime)) throw new ValidationError('Invalid reminder time.');
  return {
    ...input,
    title,
    notes: input.notes.trim(),
    targetCount: target,
    // Only one-time tasks have a due date; only weekly tasks pick days.
    onceDate: input.repeatType === 'once' ? input.onceDate : null,
    repeatDays: input.repeatType === 'weekly' ? input.repeatDays : 127,
  };
}

export class TaskService {
  constructor(
    private tasks: TaskRepository,
    private completions: CompletionRepository,
    private categories: CategoryRepository,
    private reminders: ReminderPort,
  ) {}

  /** The Today list. A new day has no completions yet, so everything starts unchecked. */
  async getToday(today: DayKey): Promise<TodayItem[]> {
    const [tasks, todays, doneRows] = await Promise.all([
      this.tasks.list(),
      this.completions.forDay(today),
      this.completions.doneDays(),
    ]);
    const countByTask = new Map(todays.map((c) => [c.taskId, c.count]));
    const doneByTask = new Map<number, Set<DayKey>>();
    for (const r of doneRows) {
      let set = doneByTask.get(r.taskId);
      if (!set) doneByTask.set(r.taskId, (set = new Set()));
      set.add(r.day);
    }

    const items: TodayItem[] = [];
    for (const task of tasks) {
      const count = countByTask.get(task.id) ?? 0;
      const done = count >= task.targetCount;
      const doneDays = doneByTask.get(task.id) ?? new Set<DayKey>();
      if (task.repeatType === 'once') {
        // A one-time task stays on the list until it's done, then leaves it the next day.
        const finishedEarlier = [...doneDays].some((d) => d < today);
        if (finishedEarlier) continue;
        const upcoming = !done && !!task.onceDate && task.onceDate > today;
        const overdue = !done && !!task.onceDate && task.onceDate < today;
        items.push({ task, count, done, overdue, upcoming, streak: 0 });
        continue;
      }
      if (!isDueOn(task, today)) continue;
      items.push({ task, count, done, overdue: false, upcoming: false, streak: currentStreak(task, doneDays, today) });
    }
    return items;
  }

  /**
   * Tap on a task: a plain task toggles; a counted task (e.g. 8 glasses) adds one,
   * and a tap on a finished counted task starts it over.
   */
  async tap(task: Task, day: DayKey): Promise<number> {
    const current = await this.completions.getCount(task.id, day);
    let next: number;
    if (task.targetCount <= 1) next = current >= 1 ? 0 : 1;
    else next = current >= task.targetCount ? 0 : current + 1;
    await this.setCount(task, day, next, current);
    return next;
  }

  async decrement(task: Task, day: DayKey): Promise<number> {
    const current = await this.completions.getCount(task.id, day);
    const next = Math.max(0, current - 1);
    await this.setCount(task, day, next, current);
    return next;
  }

  async markDone(task: Task, day: DayKey): Promise<void> {
    const current = await this.completions.getCount(task.id, day);
    await this.setCount(task, day, task.targetCount, current);
  }

  async reset(task: Task, day: DayKey): Promise<void> {
    const current = await this.completions.getCount(task.id, day);
    await this.setCount(task, day, 0, current);
  }

  private async setCount(task: Task, day: DayKey, next: number, previous: number): Promise<void> {
    await this.completions.setCount(task.id, day, next);
    const wasDone = previous >= task.targetCount;
    const isDone = next >= task.targetCount;
    if (wasDone !== isDone) {
      await this.reminders.onCompletionChanged(task, day, isDone).catch(() => {});
    }
  }

  // ---- managing tasks ----

  list(includeArchived = false): Promise<Task[]> {
    return this.tasks.list({ includeArchived });
  }

  get(id: number): Promise<Task | null> {
    return this.tasks.get(id);
  }

  async create(input: TaskInput, today: DayKey): Promise<number> {
    const clean = validateTaskInput(input);
    const id = await this.tasks.create(clean, today);
    await this.reminders.syncAll().catch(() => {});
    return id;
  }

  async update(id: number, input: TaskInput): Promise<void> {
    const clean = validateTaskInput(input);
    await this.tasks.update(id, clean);
    await this.reminders.syncAll().catch(() => {});
  }

  async setArchived(id: number, archived: boolean): Promise<void> {
    await this.tasks.setArchived(id, archived);
    await this.reminders.syncAll().catch(() => {});
  }

  async delete(id: number): Promise<void> {
    await this.tasks.delete(id);
    await this.reminders.syncAll().catch(() => {});
  }

  async move(id: number, direction: -1 | 1): Promise<void> {
    const list = await this.tasks.list();
    const i = list.findIndex((t) => t.id === id);
    const j = i + direction;
    if (i < 0 || j < 0 || j >= list.length) return;
    const ids = list.map((t) => t.id);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    await this.tasks.reorder(ids);
  }

  async reorder(ids: number[]): Promise<void> {
    await this.tasks.reorder(ids);
  }

  /**
   * Save a drag and drop: `partIds` is one list on screen (a section, maybe filtered)
   * in its new order. Everything else keeps its place.
   */
  async reorderPart(partIds: number[]): Promise<void> {
    const all = (await this.tasks.list({ includeArchived: true })).filter((t) => !t.archived).map((t) => t.id);
    await this.tasks.reorder(mergeOrder(all, partIds));
  }

  /** One-time tasks that were finished before `today`, newest first, with the day they were done. */
  async finishedOneTime(today: DayKey): Promise<{ task: Task; doneOn: DayKey }[]> {
    const [tasks, doneRows] = await Promise.all([this.tasks.list(), this.completions.doneDays()]);
    const lastDone = new Map<number, DayKey>();
    for (const r of doneRows) {
      const prev = lastDone.get(r.taskId);
      if (!prev || r.day > prev) lastDone.set(r.taskId, r.day);
    }
    return tasks
      .filter((t) => t.repeatType === 'once')
      .map((t) => ({ task: t, doneOn: lastDone.get(t.id) }))
      .filter((x): x is { task: Task; doneOn: DayKey } => !!x.doneOn && x.doneOn < today)
      .sort((a, b) => (a.doneOn < b.doneOn ? 1 : a.doneOn > b.doneOn ? -1 : 0));
  }

  /** Put a finished one-time task back on the list, unchecked. */
  async reopen(task: Task): Promise<void> {
    await this.completions.clearTask(task.id);
    await this.reminders.syncAll().catch(() => {});
  }

  /** First run: add starter categories. */
  async ensureDefaults(): Promise<void> {
    if ((await this.categories.count()) > 0) return;
    for (const c of DEFAULT_CATEGORIES) await this.categories.create(c.name, c.color);
  }

  async addExampleRoutine(today: DayKey): Promise<void> {
    const cats = await this.categories.list();
    const health = cats.find((c) => c.name === 'Health')?.id ?? null;
    const learning = cats.find((c) => c.name === 'Learning')?.id ?? null;
    const byTitle: Record<string, number | null> = {
      'Drink water': health,
      'Morning exercise': health,
      'Read 20 minutes': learning,
      'Plan tomorrow': null,
    };
    for (const t of EXAMPLE_ROUTINE) {
      await this.tasks.create({ ...t, categoryId: byTitle[t.title] ?? null }, today);
    }
    await this.reminders.syncAll().catch(() => {});
  }

  /** Yesterday's key, for "you missed" style hints. */
  static yesterday(today: DayKey): DayKey {
    return addDays(today, -1);
  }
}
