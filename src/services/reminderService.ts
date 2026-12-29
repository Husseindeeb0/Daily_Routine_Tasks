import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

import { addDays, dayKeyFor, type DayKey, parseDayKey } from '../domain/date';
import { withEmoji } from '../domain/icons';
import { isDueOn } from '../domain/schedule';
import type { Task } from '../domain/types';
import type { CompletionRepository } from '../repositories/completionRepository';
import type { SettingsRepository } from '../repositories/settingsRepository';
import type { TaskRepository } from '../repositories/taskRepository';
import type { ReminderPort } from './ports';

const CHANNEL_ID = 'task-reminders';
/** Reminders are scheduled one by one for the next days, so a finished task's reminder can be skipped. */
const DAYS_AHEAD = 14;
const PREFIX = 'task-';

function identifier(taskId: number, day: DayKey): string {
  return `${PREFIX}${taskId}-${day}`;
}

function triggerDate(task: Task, day: DayKey): Date | null {
  if (!task.reminderTime) return null;
  const [h, m] = task.reminderTime.split(':').map(Number);
  const d = parseDayKey(day);
  d.setHours(h, m, 0, 0);
  return d;
}

let handlerSet = false;

export function configureNotificationHandler(): void {
  if (handlerSet) return;
  handlerSet = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function ensureNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Task reminders',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

export class ReminderService implements ReminderPort {
  private syncing: Promise<void> | null = null;
  private again = false;

  constructor(
    private tasks: TaskRepository,
    private completions: CompletionRepository,
    private settings: SettingsRepository,
  ) {}

  async syncAll(): Promise<void> {
    // Coalesce overlapping calls. A change made while a sync is running needs one more pass,
    // or a task that was just ended could keep a reminder.
    if (this.syncing) {
      this.again = true;
      return this.syncing;
    }
    this.syncing = (async () => {
      do {
        this.again = false;
        await this.doSync();
      } while (this.again);
    })().finally(() => {
      this.syncing = null;
    });
    return this.syncing;
  }

  private async doSync(): Promise<void> {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const n of scheduled) {
      if (n.identifier.startsWith(PREFIX)) await Notifications.cancelScheduledNotificationAsync(n.identifier);
    }
    const settings = await this.settings.getAll();
    if (!settings.remindersEnabled) return;
    const tasks = (await this.tasks.list()).filter((t) => t.reminderTime);
    if (tasks.length === 0) return;
    const permitted = (await Notifications.getPermissionsAsync()).granted;
    if (!permitted) return;

    const now = new Date();
    const today = dayKeyFor(now, settings.dayStartHour);
    const todays = new Map((await this.completions.forDay(today)).map((c) => [c.taskId, c.count]));
    for (const task of tasks) {
      // A long-term task reminds every day from its due date (or from today) until it's ended.
      for (let i = 0; i < DAYS_AHEAD; i++) {
        const day = addDays(today, i);
        const due = task.repeatType === 'once' ? day >= (task.onceDate ?? today) : isDueOn(task, day);
        if (!due) continue;
        if (task.repeatType !== 'once' && day === today && (todays.get(task.id) ?? 0) >= task.targetCount) continue;
        await this.schedule(task, day, now);
      }
    }
  }

  private async schedule(task: Task, day: DayKey, now: Date): Promise<void> {
    const date = triggerDate(task, day);
    if (!date || date.getTime() <= now.getTime() + 5_000) return;
    await Notifications.scheduleNotificationAsync({
      identifier: identifier(task.id, day),
      content: {
        title: withEmoji(task.icon, task.title),
        body:
          task.repeatType === 'once'
            ? 'Still on your long-term list'
            : task.targetCount > 1
              ? `Time for your routine (${task.targetCount} times today)`
              : 'Time for your routine',
        data: { taskId: task.id },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date,
        channelId: CHANNEL_ID,
      },
    });
  }

  async onCompletionChanged(task: Task, day: DayKey, done: boolean): Promise<void> {
    if (!task.reminderTime) return;
    if (done) {
      await Notifications.cancelScheduledNotificationAsync(identifier(task.id, day));
      return;
    }
    const settings = await this.settings.getAll();
    if (!settings.remindersEnabled) return;
    if (!(await Notifications.getPermissionsAsync()).granted) return;
    await this.schedule(task, day, new Date());
  }
}
