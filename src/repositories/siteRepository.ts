import type { Db } from '../db/types';
import type { DayKey } from '../domain/date';
import type { BlockedSite, BlockedSiteInput, BlockMode } from '../domain/types';

interface SiteRow {
  id: number;
  domain: string;
  enabled: number;
  mode: BlockMode;
  schedule_days: number;
  start_minute: number;
  end_minute: number;
  daily_limit_minutes: number;
  allow_until: number;
  created_at: string;
}

const toSite = (r: SiteRow): BlockedSite => ({
  id: r.id,
  domain: r.domain,
  enabled: r.enabled === 1,
  mode: r.mode,
  scheduleDays: r.schedule_days,
  startMinute: r.start_minute,
  endMinute: r.end_minute,
  dailyLimitMinutes: r.daily_limit_minutes,
  allowUntil: r.allow_until,
  createdAt: r.created_at,
});

export class SiteRepository {
  constructor(private db: Db) {}

  async list(): Promise<BlockedSite[]> {
    const rows = await this.db.getAllAsync<SiteRow>('SELECT * FROM blocked_sites ORDER BY domain', []);
    return rows.map(toSite);
  }

  async get(id: number): Promise<BlockedSite | null> {
    const row = await this.db.getFirstAsync<SiteRow>('SELECT * FROM blocked_sites WHERE id = ?', [id]);
    return row ? toSite(row) : null;
  }

  async findByDomain(domain: string): Promise<BlockedSite | null> {
    const row = await this.db.getFirstAsync<SiteRow>('SELECT * FROM blocked_sites WHERE domain = ?', [domain]);
    return row ? toSite(row) : null;
  }

  async create(input: BlockedSiteInput, now = new Date()): Promise<number> {
    const res = await this.db.runAsync(
      `INSERT INTO blocked_sites (domain, enabled, mode, schedule_days, start_minute, end_minute,
        daily_limit_minutes, allow_until, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      [
        input.domain,
        input.enabled ? 1 : 0,
        input.mode,
        input.scheduleDays,
        input.startMinute,
        input.endMinute,
        input.dailyLimitMinutes,
        now.toISOString(),
      ],
    );
    return res.lastInsertRowId;
  }

  async update(id: number, input: BlockedSiteInput): Promise<void> {
    await this.db.runAsync(
      `UPDATE blocked_sites SET domain = ?, enabled = ?, mode = ?, schedule_days = ?, start_minute = ?,
        end_minute = ?, daily_limit_minutes = ? WHERE id = ?`,
      [
        input.domain,
        input.enabled ? 1 : 0,
        input.mode,
        input.scheduleDays,
        input.startMinute,
        input.endMinute,
        input.dailyLimitMinutes,
        id,
      ],
    );
  }

  async setEnabled(id: number, enabled: boolean): Promise<void> {
    await this.db.runAsync('UPDATE blocked_sites SET enabled = ? WHERE id = ?', [enabled ? 1 : 0, id]);
  }

  async setAllowUntil(id: number, allowUntil: number): Promise<void> {
    await this.db.runAsync('UPDATE blocked_sites SET allow_until = ? WHERE id = ?', [allowUntil, id]);
  }

  async delete(id: number): Promise<void> {
    await this.db.runAsync('DELETE FROM site_unlocks WHERE site_id = ?', [id]);
    await this.db.runAsync('DELETE FROM blocked_sites WHERE id = ?', [id]);
  }

  // ---- daily allowance usage ----

  async addUnlock(siteId: number, day: DayKey, startedAt: number, minutes: number): Promise<number> {
    const res = await this.db.runAsync(
      'INSERT INTO site_unlocks (site_id, day, started_at, minutes) VALUES (?, ?, ?, ?)',
      [siteId, day, startedAt, minutes],
    );
    return res.lastInsertRowId;
  }

  async latestUnlock(siteId: number): Promise<{ id: number; startedAt: number; minutes: number } | null> {
    const row = await this.db.getFirstAsync<{ id: number; started_at: number; minutes: number }>(
      'SELECT id, started_at, minutes FROM site_unlocks WHERE site_id = ? ORDER BY started_at DESC LIMIT 1',
      [siteId],
    );
    return row ? { id: row.id, startedAt: row.started_at, minutes: row.minutes } : null;
  }

  async setUnlockMinutes(unlockId: number, minutes: number): Promise<void> {
    await this.db.runAsync('UPDATE site_unlocks SET minutes = ? WHERE id = ?', [minutes, unlockId]);
  }

  async usedMinutes(siteId: number, day: DayKey): Promise<number> {
    const row = await this.db.getFirstAsync<{ m: number | null }>(
      'SELECT SUM(minutes) AS m FROM site_unlocks WHERE site_id = ? AND day = ?',
      [siteId, day],
    );
    return row?.m ?? 0;
  }

  /** Each unlock on a day, with when it started, so time actually used can be worked out. */
  async unlocksOn(day: DayKey): Promise<{ siteId: number; startedAt: number; minutes: number }[]> {
    const rows = await this.db.getAllAsync<{ site_id: number; started_at: number; minutes: number }>(
      'SELECT site_id, started_at, minutes FROM site_unlocks WHERE day = ? ORDER BY started_at',
      [day],
    );
    return rows.map((r) => ({ siteId: r.site_id, startedAt: r.started_at, minutes: r.minutes }));
  }

  async usageBetween(from: DayKey, to: DayKey): Promise<{ siteId: number; day: DayKey; minutes: number }[]> {
    const rows = await this.db.getAllAsync<{ site_id: number; day: string; m: number }>(
      'SELECT site_id, day, SUM(minutes) AS m FROM site_unlocks WHERE day >= ? AND day <= ? GROUP BY site_id, day',
      [from, to],
    );
    return rows.map((r) => ({ siteId: r.site_id, day: r.day, minutes: r.m }));
  }

  // ---- blocked attempt statistics ----

  async addBlockEvents(day: DayKey, domain: string, count: number): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO block_events (day, domain, count) VALUES (?, ?, ?)
       ON CONFLICT(day, domain) DO UPDATE SET count = count + excluded.count`,
      [day, domain, count],
    );
  }

  async blockEventsBetween(from: DayKey, to: DayKey): Promise<{ day: DayKey; domain: string; count: number }[]> {
    return this.db.getAllAsync<{ day: string; domain: string; count: number }>(
      'SELECT day, domain, count FROM block_events WHERE day >= ? AND day <= ? ORDER BY day',
      [from, to],
    );
  }

  async blockEventTotals(): Promise<{ domain: string; count: number }[]> {
    return this.db.getAllAsync<{ domain: string; count: number }>(
      'SELECT domain, SUM(count) AS count FROM block_events GROUP BY domain ORDER BY count DESC',
      [],
    );
  }
}
