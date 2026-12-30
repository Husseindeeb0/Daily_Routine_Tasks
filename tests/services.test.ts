/// <reference types="node" />
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, it } from 'node:test';

import { migrate } from '../src/db/migrations';
import type { Db } from '../src/db/types';
import { createRepositories } from '../src/services/container';
import { BackupService } from '../src/services/backupService';
import { BlockerService } from '../src/services/blockerService';
import { noopReminders, type BlockerPort } from '../src/services/ports';
import { StatsService } from '../src/services/statsService';
import { TaskService } from '../src/services/taskService';
import { resolveIcon, sameIcon, TASK_ICONS, withEmoji } from '../src/domain/icons';
import type { TaskInput } from '../src/domain/types';
import { createTestDb } from './nodeDb';

const base: TaskInput = {
  title: 'Exercise',
  notes: '',
  icon: '🏃',
  color: '#22C55E',
  categoryId: null,
  repeatType: 'daily',
  repeatDays: 127,
  onceDate: null,
  targetCount: 1,
  reminderTime: null,
};

let db: Db;
let tasks: TaskService;
let stats: StatsService;

beforeEach(async () => {
  db = createTestDb();
  await migrate(db);
  const r = createRepositories(db);
  tasks = new TaskService(r.tasks, r.completions, r.categories, noopReminders);
  stats = new StatsService(r.tasks, r.completions);
});

describe('daily reset', () => {
  it('a task checked today is unchecked tomorrow, and history is kept', async () => {
    const id = await tasks.create(base, '2026-12-12');
    const task = (await tasks.get(id))!;
    await tasks.tap(task, '2026-12-12');
    assert.equal((await tasks.getToday('2026-12-12'))[0].done, true);

    const tomorrow = await tasks.getToday('2026-12-13');
    assert.equal(tomorrow.length, 1);
    assert.equal(tomorrow[0].done, false);
    assert.equal(tomorrow[0].streak, 1);

    const o = await stats.overview('2026-12-13');
    assert.equal(o.totalCompletions, 1);
  });

  it('statistics keep long-term tasks apart from the daily routine', async () => {
    const routine = await tasks.create(base, '2026-12-12');
    const todo = await tasks.create({ ...base, title: 'Buy gift', repeatType: 'once' }, '2026-12-12');
    await tasks.create({ ...base, title: 'Renew card', repeatType: 'once' }, '2026-12-12');
    await tasks.tap((await tasks.get(routine))!, '2026-12-12');
    await tasks.end(todo, '2026-12-12');
    const o = await stats.overview('2026-12-12');
    assert.equal(o.activeTasks, 1);
    assert.equal(o.today.due, 1);
    assert.equal(o.today.done, 1);
    assert.deepEqual(o.longTerm, { open: 1, done7: 1, doneTotal: 1 });
  });

  it('counted tasks add up and start over after the target', async () => {
    const id = await tasks.create({ ...base, title: 'Water', targetCount: 3 }, '2026-12-12');
    const task = (await tasks.get(id))!;
    assert.equal(await tasks.tap(task, '2026-12-12'), 1);
    assert.equal(await tasks.tap(task, '2026-12-12'), 2);
    assert.equal(await tasks.tap(task, '2026-12-12'), 3);
    assert.equal((await tasks.getToday('2026-12-12'))[0].done, true);
    assert.equal(await tasks.decrement(task, '2026-12-12'), 2);
    assert.equal(await tasks.tap(task, '2026-12-12'), 3);
    assert.equal(await tasks.tap(task, '2026-12-12'), 0);
  });

  it('a long-term task with a due date shows as upcoming, then overdue, until it is ended', async () => {
    const id = await tasks.create({ ...base, title: 'Pay bill', repeatType: 'once', onceDate: '2026-12-12' }, '2026-12-10');
    const early = await tasks.getToday('2026-12-11');
    assert.equal(early.length, 1);
    assert.equal(early[0].upcoming, true);
    assert.equal(early[0].overdue, false);
    assert.equal((await tasks.getToday('2026-12-13'))[0].overdue, true);
    await tasks.end(id, '2026-12-13');
    assert.equal((await tasks.getToday('2026-12-13')).length, 0);
    assert.equal((await tasks.getToday('2026-12-14')).length, 0);
  });

  it('a daily task never gets a due date', async () => {
    const id = await tasks.create({ ...base, onceDate: '2026-12-12' }, '2026-12-10');
    assert.equal((await tasks.get(id))!.onceDate, null);
  });

  it('rejects a badly formed due date', async () => {
    await assert.rejects(tasks.create({ ...base, repeatType: 'once', onceDate: '12/12/2026' }, '2026-12-12'));
  });

  it('reorders just the dragged section and keeps the rest in place', async () => {
    const ids: number[] = [];
    for (const title of ['A', 'B', 'C', 'D']) ids.push(await tasks.create({ ...base, title }, '2026-12-12'));
    // The visible section is B, D (say A and C are filtered out). Drag D above B.
    await tasks.reorderPart([ids[3], ids[1]]);
    assert.deepEqual((await tasks.list()).map((t) => t.title), ['A', 'D', 'C', 'B']);
  });

  it('rejects bad input', async () => {
    await assert.rejects(tasks.create({ ...base, title: '  ' }, '2026-12-12'));
    await assert.rejects(tasks.create({ ...base, repeatType: 'weekly', repeatDays: 0 }, '2026-12-12'));
  });

  it('reorders', async () => {
    const a = await tasks.create({ ...base, title: 'A' }, '2026-12-12');
    await tasks.create({ ...base, title: 'B' }, '2026-12-12');
    await tasks.move(a, 1);
    assert.deepEqual((await tasks.list()).map((t) => t.title), ['B', 'A']);
  });
});

describe('ending a task', () => {
  it('a long-term task stays for a week, is ended once, and never comes back', async () => {
    const id = await tasks.create({ ...base, title: 'Finish the website', repeatType: 'once' }, '2026-12-22');
    for (const day of ['2026-12-22', '2026-12-23', '2026-12-28']) {
      const items = await tasks.getToday(day);
      assert.deepEqual(items.map((i) => [i.task.title, i.done, i.overdue, i.upcoming]), [['Finish the website', false, false, false]]);
    }
    await tasks.end(id, '2026-12-28');
    for (const day of ['2026-12-28', '2026-12-29', '2027-01-15']) assert.equal((await tasks.getToday(day)).length, 0);
    assert.equal((await tasks.list(true)).length, 0);
    const h = await tasks.history();
    assert.deepEqual(h.map((e) => [e.task.title, e.endedOn, e.daysActive]), [['Finish the website', '2026-12-28', 7]]);
  });

  it('a daily task can be ended: it stops repeating and keeps its check marks', async () => {
    const id = await tasks.create({ ...base, title: 'Exam revision' }, '2026-12-10');
    const other = await tasks.create({ ...base, title: 'Walk' }, '2026-12-10');
    for (const d of ['2026-12-10', '2026-12-11', '2026-12-12']) {
      await tasks.tap((await tasks.get(id))!, d);
      await tasks.tap((await tasks.get(other))!, d);
    }
    await tasks.end(id, '2026-12-13'); // ended on a day it wasn't checked
    await tasks.tap((await tasks.get(other))!, '2026-12-13');
    assert.deepEqual((await tasks.getToday('2026-12-14')).map((i) => i.task.title), ['Walk']);
    const [e] = await tasks.history();
    assert.deepEqual([e.task.title, e.endedOn, e.timesDone, e.daysActive], ['Exam revision', '2026-12-13', 3, 4]);

    // Neither its last day nor the days after count as missed, and its old days still count.
    const o = await stats.overview('2026-12-14');
    assert.equal(o.perfectStreak, 4);
    assert.equal(o.totalCompletions, 7);
    assert.deepEqual(o.perTask.map((p) => p.task.title), ['Walk']);
    assert.deepEqual(o.last84.slice(-5).map((d) => [d.due, d.done]), [[2, 2], [2, 2], [2, 2], [1, 1], [1, 0]]);
  });

  it('lists the most recently ended first, also within a day, and ending twice changes nothing', async () => {
    const ids: number[] = [];
    for (const title of ['A', 'B', 'C']) ids.push(await tasks.create({ ...base, title }, '2026-12-01'));
    await tasks.end(ids[1], '2026-12-05', new Date('2026-12-05T10:00:00Z'));
    await tasks.end(ids[0], '2026-12-05', new Date('2026-12-05T12:00:00Z'));
    await tasks.end(ids[2], '2026-12-04', new Date('2026-12-04T12:00:00Z'));
    await tasks.end(ids[2], '2026-12-20');
    assert.deepEqual((await tasks.history()).map((e) => [e.task.title, e.endedOn]), [
      ['A', '2026-12-05'],
      ['B', '2026-12-05'],
      ['C', '2026-12-04'],
    ]);
  });

  it('brought back the same day, a daily task carries on with its streak', async () => {
    const id = await tasks.create(base, '2026-12-10');
    for (const d of ['2026-12-10', '2026-12-11', '2026-12-12']) await tasks.tap((await tasks.get(id))!, d);
    await tasks.end(id, '2026-12-12');
    await tasks.bringBack(id, '2026-12-12');
    const [item] = await tasks.getToday('2026-12-12');
    assert.equal(item.done, true);
    assert.equal(item.streak, 3);
    assert.equal((await tasks.history()).length, 0);
  });

  it('brought back later, the days in between do not count as missed', async () => {
    const id = await tasks.create(base, '2026-12-10');
    await tasks.tap((await tasks.get(id))!, '2026-12-10');
    await tasks.end(id, '2026-12-10');
    await tasks.bringBack(id, '2026-12-20');
    await tasks.tap((await tasks.get(id))!, '2026-12-20');
    const o = await stats.overview('2026-12-20');
    assert.equal(o.rate30, 1);
    assert.equal(o.totalCompletions, 2); // the old check mark is still there
  });

  it('a long-term task brought back is open again and keeps its first day', async () => {
    const id = await tasks.create({ ...base, repeatType: 'once' }, '2026-12-10');
    await tasks.end(id, '2026-12-12');
    await tasks.bringBack(id, '2026-12-20');
    assert.equal((await tasks.getToday('2026-12-20')).length, 1);
    await tasks.end(id, '2026-12-21');
    assert.equal((await tasks.history())[0].daysActive, 12);
  });

  it('editing an ended task leaves it ended, and an archived task can be ended', async () => {
    const id = await tasks.create(base, '2026-12-10');
    await tasks.setArchived(id, true);
    await tasks.end(id, '2026-12-12');
    await tasks.update(id, { ...base, title: 'Renamed' });
    assert.deepEqual((await tasks.history()).map((e) => [e.task.title, e.endedOn]), [['Renamed', '2026-12-12']]);
    assert.equal((await tasks.getToday('2026-12-13')).length, 0);
    await tasks.bringBack(id, '2026-12-13');
    assert.equal((await tasks.getToday('2026-12-13')).length, 1);
  });
});

describe('icons', () => {
  const glyphs = JSON.parse(
    readFileSync(
      join(__dirname, '..', 'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/MaterialCommunityIcons.json'),
      'utf8',
    ),
  );
  // The emoji versions 1.0 and 1.1 offered.
  const OLD = '✅ 💧 🏃 🏋️ 🧘 🚶 🚴 🏊 🥗 🍎 💊 😴 📚 📖 ✍️ 📝 💻 🧠 🎯 🗣️ 🎸 🎨 📷 🧹 🧺 🍳 🛏️ 🪴 🐶 🙏 🕌 ☀️ 🌙 📞 💰 🦷'.split(' ');

  it('every icon on offer, and every old emoji, has a drawn icon that exists', () => {
    assert.equal(OLD.length, 36);
    for (const value of [...TASK_ICONS, ...OLD]) {
      const r = resolveIcon(value);
      assert.ok(r.kind === 'glyph' && r.name in glyphs, value);
    }
    assert.equal(new Set(TASK_ICONS).size, TASK_ICONS.length);
  });

  it('an emoji typed by hand still shows as itself', () => {
    assert.deepEqual(resolveIcon('🦄'), { kind: 'emoji', text: '🦄' });
    assert.equal(withEmoji('🦄', 'Ride'), '🦄 Ride');
    assert.equal(withEmoji('mci:run', 'Run'), 'Run');
    assert.equal(sameIcon('🏃', 'mci:run'), true);
  });
});

describe('backup', () => {
  it('keeps ended and brought-back tasks as they are', async () => {
    const r = createRepositories(db);
    const ended = await tasks.create({ ...base, title: 'Ended', repeatType: 'once' }, '2026-12-10');
    await tasks.end(ended, '2026-12-12');
    // Has a check mark from when it was a daily task, but it's an open long-term task now.
    const open = await tasks.create({ ...base, title: 'Open' }, '2026-12-10');
    await tasks.tap((await tasks.get(open))!, '2026-12-10');
    await tasks.update(open, { ...base, title: 'Open', repeatType: 'once' });
    const json = await new BackupService(r.backup).exportJson();
    await new BackupService(r.backup).importJson(json);
    assert.deepEqual((await tasks.history()).map((e) => e.task.title), ['Ended']);
    assert.deepEqual((await tasks.getToday('2026-12-13')).map((i) => i.task.title), ['Open']);
  });

  it('round-trips everything', async () => {
    const r = createRepositories(db);
    const id = await tasks.create(base, '2026-12-12');
    await tasks.tap((await tasks.get(id))!, '2026-12-12');
    const backup = new BackupService(r.backup);
    const json = await backup.exportJson();

    const db2 = createTestDb();
    await migrate(db2);
    const r2 = createRepositories(db2);
    await new BackupService(r2.backup).importJson(json);
    const t2 = new TaskService(r2.tasks, r2.completions, r2.categories, noopReminders);
    assert.equal((await t2.getToday('2026-12-12'))[0].done, true);
    await assert.rejects(new BackupService(r2.backup).importJson('{"hello":1}'));
  });
});

describe('website blocker', () => {
  function fakeNative() {
    const state = { config: '', running: false, stats: {} as Record<string, number> };
    const port: BlockerPort = {
      isSupported: () => true,
      prepare: async () => true,
      hasPermission: () => true,
      start: async () => {
        state.running = true;
      },
      stop: async () => {
        state.running = false;
      },
      isRunning: () => state.running,
      setConfig: (json) => {
        state.config = json;
      },
      takeStats: () => {
        const s = state.stats;
        state.stats = {};
        return s;
      },
      openVpnSettings: () => {},
    };
    return { state, port };
  }

  it('pushes rules, spends the daily allowance and records stats', async () => {
    const r = createRepositories(db);
    let now = new Date(2026, 11, 13, 12, 0);
    const native = fakeNative();
    const blocker = new BlockerService(r.sites, r.settings, native.port, () => now);
    await blocker.setBlockingEnabled(true);
    assert.equal(native.state.running, true);

    const id = await blocker.add({
      domain: 'https://www.YouTube.com/feed',
      enabled: true,
      mode: 'limit',
      scheduleDays: 127,
      startMinute: 0,
      endMinute: 0,
      dailyLimitMinutes: 30,
    });
    let cfg = JSON.parse(native.state.config);
    assert.equal(cfg.rules[0].domain, 'youtube.com');
    assert.equal((await blocker.list())[0].blockedNow, true);

    assert.equal(await blocker.unlock(id, 20), 20);
    assert.equal((await blocker.list())[0].blockedNow, false);
    now = new Date(now.getTime() + 3 * 60_000);
    // Three minutes into a 20 minute window: 3 used, and 10 left to open later.
    const open = (await blocker.list())[0];
    assert.equal(open.usedMinutesToday, 3);
    assert.equal(open.remainingMinutesToday, 10);
    assert.equal((await blocker.stats()).minutesUsedToday, 3);
    now = new Date(now.getTime() + 2 * 60_000);
    await blocker.lockNow(id);
    const site = (await blocker.list())[0];
    assert.equal(site.usedMinutesToday, 5);
    assert.equal(site.remainingMinutesToday, 25);
    await assert.rejects(blocker.unlock(id, 0));
    assert.equal(await blocker.unlock(id, 60), 25);

    await blocker.startFocus(30);
    cfg = JSON.parse(native.state.config);
    assert.ok(cfg.focusUntil > now.getTime());

    native.state.stats = { '2026-12-13|youtube.com': 4, '2026-12-12|instagram.com': 2, '2026-11-01|instagram.com': 9 };
    const s = await blocker.stats();
    assert.equal(s.blockedToday, 4);
    assert.equal(s.blocked7, 6);
    assert.equal(s.blockedAllTime, 15);
    assert.deepEqual(s.perDomain7, [
      { domain: 'youtube.com', count: 4 },
      { domain: 'instagram.com', count: 2 },
    ]);
    assert.equal(s.last7.length, 7);
    assert.equal(s.last7[6].day, '2026-12-13');
    assert.equal(s.last7[6].count, 4);
    // 5 minutes used earlier, plus the 25 minute window opened just now (nothing of it used yet).
    assert.deepEqual(s.allowance, [{ domain: 'youtube.com', usedMinutes: 5, limitMinutes: 30 }]);

    await assert.rejects(blocker.add({ ...(await blocker.get(id))!, domain: 'youtube.com' }));
  });
});
