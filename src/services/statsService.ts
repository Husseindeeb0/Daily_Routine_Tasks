import { addDays, type DayKey } from '../domain/date';
import { bestStreak, completionRate, currentStreak, type DaySummary, perfectDayStreak, summarizeDays } from '../domain/streaks';
import type { Task } from '../domain/types';
import type { CompletionRepository } from '../repositories/completionRepository';
import type { TaskRepository } from '../repositories/taskRepository';

export interface TaskStats {
  task: Task;
  currentStreak: number;
  bestStreak: number;
  rate7: number | null;
  rate30: number | null;
  totalDone: number;
}

export interface StatsOverview {
  today: DaySummary;
  perfectStreak: number;
  bestPerfectStreak: number;
  last7: DaySummary[];
  /** 12 weeks for the heatmap, oldest first */
  last84: DaySummary[];
  rate7: number | null;
  rate30: number | null;
  totalCompletions: number;
  activeTasks: number;
  perTask: TaskStats[];
  /** One-time tasks: still open, finished in the last 7 days, finished in all. */
  oneTime: { open: number; done7: number; doneTotal: number };
}

function rateOf(days: DaySummary[], today: DayKey): number | null {
  let due = 0;
  let done = 0;
  for (const d of days) {
    // Today only counts once it's complete, so the morning doesn't drag the rate down.
    if (d.day === today && d.done < d.due) {
      due += d.done;
      done += d.done;
      continue;
    }
    due += d.due;
    done += Math.min(d.done, d.due);
  }
  return due === 0 ? null : done / due;
}

export class StatsService {
  constructor(
    private tasks: TaskRepository,
    private completions: CompletionRepository,
  ) {}

  async overview(today: DayKey): Promise<StatsOverview> {
    const [allTasks, doneRows] = await Promise.all([this.tasks.list({ includeArchived: true }), this.completions.doneDays()]);
    const routineIds = new Set(allTasks.filter((t) => t.repeatType !== 'once').map((t) => t.id));
    // Times a daily-routine task was done; one-time tasks are counted in `oneTime`.
    const total = doneRows.filter((r) => routineIds.has(r.taskId)).length;
    const doneByTask = new Map<number, Set<DayKey>>();
    for (const r of doneRows) {
      let set = doneByTask.get(r.taskId);
      if (!set) doneByTask.set(r.taskId, (set = new Set()));
      set.add(r.day);
    }

    const earliest = allTasks.reduce<DayKey>((min, t) => (t.startDay < min ? t.startDay : min), today);
    const from = earliest < addDays(today, -365) ? addDays(today, -365) : earliest;
    const heatFrom = addDays(today, -83);
    const rangeFrom = from < heatFrom ? from : heatFrom;
    const summaries = summarizeDays(allTasks, doneByTask, rangeFrom, today);
    const streak = perfectDayStreak(summaries.filter((s) => s.day >= from), today);

    const last7 = summaries.slice(-7);
    const last30 = summaries.slice(-30);
    const active = allTasks.filter((t) => !t.archived);

    const perTask: TaskStats[] = active
      .filter((t) => t.repeatType !== 'once')
      .map((task) => {
        const done = doneByTask.get(task.id) ?? new Set<DayKey>();
        return {
          task,
          currentStreak: currentStreak(task, done, today),
          bestStreak: bestStreak(task, done, today),
          rate7: completionRate(task, done, today, 7),
          rate30: completionRate(task, done, today, 30),
          totalDone: done.size,
        };
      });

    const weekAgo = addDays(today, -6);
    const oneTime = { open: 0, done7: 0, doneTotal: 0 };
    for (const t of allTasks) {
      if (t.repeatType !== 'once') continue;
      const days = doneByTask.get(t.id);
      if (days && days.size > 0) {
        oneTime.doneTotal++;
        if ([...days].some((d) => d >= weekAgo && d <= today)) oneTime.done7++;
      } else if (!t.archived) {
        oneTime.open++;
      }
    }

    return {
      oneTime,
      today: summaries[summaries.length - 1],
      perfectStreak: streak.current,
      bestPerfectStreak: streak.best,
      last7,
      last84: summaries.slice(-84),
      rate7: rateOf(last7, today),
      rate30: rateOf(last30, today),
      totalCompletions: total,
      activeTasks: active.filter((t) => t.repeatType !== 'once').length,
      perTask,
    };
  }

  /** Done days for one task, for its own history calendar. */
  async taskHistory(taskId: number): Promise<Set<DayKey>> {
    const task = await this.tasks.get(taskId);
    if (!task) return new Set();
    const rows = await this.completions.forTask(taskId);
    return new Set(rows.filter((c) => c.count >= task.targetCount).map((c) => c.day));
  }
}
