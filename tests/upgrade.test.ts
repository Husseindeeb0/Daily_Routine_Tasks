/// <reference types="node" />
/**
 * Installing a new version over the old one keeps the phone's database file, and the new
 * code then runs migrate() on it. These tests build a database exactly as version 1 left it
 * (its shipped schema, saved in fixtures/v1-schema.sql) and check that nothing is lost.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { MIGRATIONS, migrate } from '../src/db/migrations';
import type { Db } from '../src/db/types';
import { BackupService } from '../src/services/backupService';
import { createRepositories } from '../src/services/container';
import { noopReminders } from '../src/services/ports';
import { StatsService } from '../src/services/statsService';
import { TaskService } from '../src/services/taskService';
import { createTestDb } from './nodeDb';

const V1_SCHEMA = readFileSync(join(__dirname, 'fixtures', 'v1-schema.sql'), 'utf8');

const TABLES = ['categories', 'tasks', 'completions', 'settings', 'blocked_sites', 'site_unlocks', 'block_events'];

async function v1Database(): Promise<Db> {
  const db = createTestDb();
  await db.execAsync('PRAGMA foreign_keys = ON;');
  await db.execAsync(V1_SCHEMA);
  await db.execAsync('PRAGMA user_version = 1');
  // Data the way version 1 wrote it.
  await db.execAsync(`
    INSERT INTO categories (id, name, color, sort_order) VALUES (1, 'Health', '#22C55E', 0), (2, 'Work', '#3B82F6', 1);
    INSERT INTO tasks (id, title, notes, icon, color, category_id, repeat_type, repeat_days, once_date, target_count, reminder_time, archived, sort_order, start_day, created_at) VALUES
      (1, 'Drink water', '', '💧', '#38BDF8', 1, 'daily', 127, NULL, 8, '09:00', 0, 0, '2026-12-13', '2026-12-13T08:00:00.000Z'),
      (2, 'Gym', 'legs', '🏋️', '#22C55E', 1, 'weekly', 42, NULL, 1, '18:30', 0, 1, '2026-12-13', '2026-12-13T08:00:00.000Z'),
      (3, 'Pay rent', '', '🏠', '#F59E0B', 2, 'once', 127, '2026-12-20', 1, NULL, 0, 2, '2026-12-13', '2026-12-13T08:00:00.000Z'),
      (4, 'Old habit', '', '✅', '#4F7CFF', NULL, 'daily', 127, NULL, 1, NULL, 1, 3, '2026-12-13', '2026-12-13T08:00:00.000Z');
    INSERT INTO completions (task_id, day, count, completed_at) VALUES
      (1, '2026-12-14', 8, '2026-12-14T20:00:00.000Z'),
      (1, '2026-12-15', 5, '2026-12-15T20:00:00.000Z'),
      (2, '2026-12-14', 1, '2026-12-14T18:40:00.000Z');
    INSERT INTO settings (key, value) VALUES ('dayStartHour', '2'), ('remindersEnabled', 'true'), ('hideCompleted', 'true');
    INSERT INTO blocked_sites (id, domain, enabled, mode, schedule_days, start_minute, end_minute, daily_limit_minutes, allow_until, created_at) VALUES
      (1, 'youtube.com', 1, 'limit', 127, 540, 1020, 30, 0, '2026-12-13T09:00:00.000Z'),
      (2, 'instagram.com', 1, 'schedule', 62, 540, 1020, 15, 0, '2026-12-13T09:00:00.000Z');
    INSERT INTO site_unlocks (site_id, day, started_at, minutes) VALUES (1, '2026-12-15', 1765800000000, 15);
    INSERT INTO block_events (day, domain, count) VALUES ('2026-12-15', 'instagram.com', 4), ('2026-12-16', 'youtube.com', 2);
  `);
  return db;
}

async function dump(db: Db): Promise<Record<string, unknown[]>> {
  const out: Record<string, unknown[]> = {};
  for (const t of TABLES) out[t] = await db.getAllAsync(`SELECT * FROM ${t} ORDER BY rowid`, []);
  return out;
}

describe('upgrading from version 1', () => {
  it('never changes the migration version 1 shipped with', () => {
    assert.equal(MIGRATIONS[0], V1_SCHEMA);
  });

  it('keeps every row of a version 1 database', async () => {
    const db = await v1Database();
    const before = await dump(db);
    await migrate(db);
    const after = await dump(db);
    for (const t of TABLES) assert.deepEqual(after[t], before[t], `table ${t} changed`);
    const v = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []);
    assert.equal(v?.user_version, MIGRATIONS.length);
  });

  it('migrating twice is harmless (every app start runs it)', async () => {
    const db = await v1Database();
    await migrate(db);
    const once = await dump(db);
    await migrate(db);
    assert.deepEqual(await dump(db), once);
  });

  it('the new version reads the old data correctly', async () => {
    const db = await v1Database();
    await migrate(db);
    const r = createRepositories(db);
    const tasks = new TaskService(r.tasks, r.completions, r.categories, noopReminders);

    // Existing repeating tasks stay daily routine tasks; the dated one-time task keeps its date.
    const today = await tasks.getToday('2026-12-15'); // a Tuesday: Gym is Mon/Wed/Fri (mask 42)
    const byTitle = new Map(today.map((i) => [i.task.title, i]));
    assert.equal(byTitle.get('Drink water')?.count, 5);
    assert.equal(byTitle.get('Drink water')?.done, false);
    assert.equal(byTitle.has('Gym'), false);
    assert.equal(byTitle.get('Pay rent')?.upcoming, true);
    assert.equal(byTitle.has('Old habit'), false);

    const settings = await r.settings.getAll();
    assert.equal(settings.dayStartHour, 2);
    assert.equal(settings.hideCompleted, true);

    const stats = await new StatsService(r.tasks, r.completions).overview('2026-12-15');
    assert.equal(stats.totalCompletions, 2);
    assert.equal(stats.oneTime.open, 1);

    // A backup taken right after the upgrade holds everything.
    const json = await new BackupService(r.backup).exportJson();
    const parsed = JSON.parse(json);
    assert.equal(parsed.data.tasks.length, 4);
    assert.equal(parsed.data.completions.length, 3);
    assert.equal(parsed.data.block_events.length, 2);
  });
});

describe('installing over the existing app', () => {
  const app = JSON.parse(readFileSync(join(__dirname, '..', 'app.json'), 'utf8')).expo;

  it('keeps the same Android package, so the phone treats it as the same app', () => {
    assert.equal(app.android.package, 'com.husseindeeb.dailyroutine');
  });

  it('has a higher version code than the first release (1)', () => {
    assert.ok(Number.isInteger(app.android.versionCode) && app.android.versionCode >= 2);
  });

  it('keeps the same database file name', () => {
    const layout = readFileSync(join(__dirname, '..', 'src', 'app', '_layout.tsx'), 'utf8');
    assert.match(layout, /databaseName="routine\.db"/);
  });
});
