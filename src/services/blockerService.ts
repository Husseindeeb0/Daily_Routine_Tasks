import { addDays, dayKeyFor, type DayKey } from '../domain/date';
import { isRuleBlocking, isValidDomain, type NativeConfig, normalizeDomain, siteToRule } from '../domain/blockRules';
import type { BlockedSite, BlockedSiteInput } from '../domain/types';
import type { SettingsRepository } from '../repositories/settingsRepository';
import type { SiteRepository } from '../repositories/siteRepository';
import type { BlockerPort } from './ports';
import { ValidationError } from './taskService';

export interface SiteView extends BlockedSite {
  blockedNow: boolean;
  /** Minutes the site has actually been open today (an open window counts only the time so far). */
  usedMinutesToday: number;
  /** Minutes still free to open today, after any window that's open now. */
  remainingMinutesToday: number;
}

export interface BlockStats {
  /** Blocked visits: an app or browser tried to open a blocked site. */
  blockedToday: number;
  blocked7: number;
  blockedAllTime: number;
  /** Blocked visits per day, oldest first, ending today. */
  last7: { day: DayKey; count: number }[];
  /** Blocked visits per website over the last 7 days, most first. */
  perDomain7: { domain: string; count: number }[];
  /** Daily-allowance sites: minutes actually used today against the allowance. */
  allowance: { domain: string; usedMinutes: number; limitMinutes: number }[];
  minutesUsedToday: number;
}

const MINUTE = 60_000;

export class BlockerService {
  constructor(
    private sites: SiteRepository,
    private settings: SettingsRepository,
    private native: BlockerPort,
    private clock: () => Date = () => new Date(),
  ) {}

  isSupported(): boolean {
    return this.native.isSupported();
  }

  openVpnSettings(): void {
    if (this.native.isSupported()) this.native.openVpnSettings();
  }

  isRunning(): boolean {
    return this.native.isSupported() && this.native.isRunning();
  }

  /** Blocking stats use calendar days (midnight), not the tasks' "day starts at" hour. */
  private today(): DayKey {
    return dayKeyFor(this.clock(), 0);
  }

  /**
   * Minutes each site was open today. An unlock books its whole window up front (so the allowance
   * can't be spent twice), but "used" only counts the part of that window that has passed.
   */
  private async usedToday(): Promise<{ used: Map<number, number>; reserved: Map<number, number> }> {
    const now = this.clock().getTime();
    const used = new Map<number, number>();
    const reserved = new Map<number, number>();
    for (const u of await this.sites.unlocksOn(this.today())) {
      const elapsed = Math.min(u.minutes, Math.max(0, Math.ceil((now - u.startedAt) / MINUTE)));
      used.set(u.siteId, (used.get(u.siteId) ?? 0) + elapsed);
      reserved.set(u.siteId, (reserved.get(u.siteId) ?? 0) + u.minutes);
    }
    return { used, reserved };
  }

  async list(): Promise<SiteView[]> {
    const [sites, settings, usage] = await Promise.all([this.sites.list(), this.settings.getAll(), this.usedToday()]);
    const now = this.clock();
    return sites.map((s) => ({
      ...s,
      blockedNow: s.enabled && settings.blockerEnabled && isRuleBlocking(siteToRule(s), settings.focusUntil, now),
      usedMinutesToday: usage.used.get(s.id) ?? 0,
      remainingMinutesToday: Math.max(0, s.dailyLimitMinutes - (usage.reserved.get(s.id) ?? 0)),
    }));
  }

  get(id: number): Promise<BlockedSite | null> {
    return this.sites.get(id);
  }

  private async validate(input: BlockedSiteInput, existingId?: number): Promise<BlockedSiteInput> {
    const domain = normalizeDomain(input.domain);
    if (!isValidDomain(domain)) throw new ValidationError('Enter a website like youtube.com');
    const clash = await this.sites.findByDomain(domain);
    if (clash && clash.id !== existingId) throw new ValidationError(`${domain} is already in your list.`);
    if (input.mode === 'schedule' && (input.scheduleDays & 127) === 0) {
      throw new ValidationError('Pick at least one day for the schedule.');
    }
    const limit = Math.floor(input.dailyLimitMinutes);
    if (input.mode === 'limit' && !(limit >= 1 && limit <= 720)) {
      throw new ValidationError('The daily time must be between 1 and 720 minutes.');
    }
    return { ...input, domain, dailyLimitMinutes: Math.max(1, Math.min(720, limit || 15)) };
  }

  async add(input: BlockedSiteInput): Promise<number> {
    const clean = await this.validate(input);
    const id = await this.sites.create(clean);
    await this.sync();
    return id;
  }

  async update(id: number, input: BlockedSiteInput): Promise<void> {
    const clean = await this.validate(input, id);
    await this.sites.update(id, clean);
    await this.sync();
  }

  async setEnabled(id: number, enabled: boolean): Promise<void> {
    await this.sites.setEnabled(id, enabled);
    await this.sync();
  }

  async delete(id: number): Promise<void> {
    await this.sites.delete(id);
    await this.sync();
  }

  /**
   * Use part of a site's daily time: it opens for `minutes` (or what's left today).
   * Returns the minutes granted.
   */
  async unlock(id: number, minutes: number): Promise<number> {
    const site = await this.sites.get(id);
    if (!site || site.mode !== 'limit') throw new ValidationError('Only sites with a daily time limit can be opened.');
    const settings = await this.settings.getAll();
    const now = this.clock().getTime();
    if (settings.focusUntil > now) throw new ValidationError('A focus session is running, so everything stays blocked.');
    if (site.allowUntil > now) return 0;
    if (!(minutes >= 1)) throw new ValidationError('Pick how many minutes to open it for.');
    const day = this.today();
    const used = await this.sites.usedMinutes(id, day);
    const grant = Math.min(Math.floor(minutes), site.dailyLimitMinutes - used);
    if (grant <= 0) throw new ValidationError(`You've used all ${site.dailyLimitMinutes} minutes for today.`);
    // Don't let an unlock run past midnight into tomorrow's allowance.
    const midnight = new Date(this.clock());
    midnight.setHours(24, 0, 0, 0);
    const until = Math.min(now + grant * MINUTE, midnight.getTime());
    const granted = Math.ceil((until - now) / MINUTE);
    await this.sites.addUnlock(id, day, now, granted);
    await this.sites.setAllowUntil(id, until);
    await this.sync();
    return granted;
  }

  /** Close an open site early; only the minutes actually used are counted. */
  async lockNow(id: number): Promise<void> {
    const now = this.clock().getTime();
    const site = await this.sites.get(id);
    if (!site) return;
    if (site.allowUntil > now) {
      const last = await this.sites.latestUnlock(id);
      if (last) {
        const usedMin = Math.max(1, Math.ceil((now - last.startedAt) / MINUTE));
        await this.sites.setUnlockMinutes(last.id, Math.min(usedMin, last.minutes));
      }
    }
    await this.sites.setAllowUntil(id, 0);
    await this.sync();
  }

  async startFocus(minutes: number): Promise<number> {
    const until = this.clock().getTime() + Math.max(1, Math.floor(minutes)) * MINUTE;
    await this.settings.set('focusUntil', until);
    await this.sync();
    return until;
  }

  async stopFocus(): Promise<void> {
    await this.settings.set('focusUntil', 0);
    await this.sync();
  }

  /** Turn blocking on (asks for Android's VPN permission the first time) or off. */
  async setBlockingEnabled(enabled: boolean): Promise<boolean> {
    if (!this.native.isSupported()) return false;
    if (enabled) {
      const granted = await this.native.prepare();
      if (!granted) return false;
      await this.settings.set('blockerEnabled', true);
      await this.sync();
      await this.native.start();
      return true;
    }
    await this.settings.set('blockerEnabled', false);
    await this.native.stop();
    return true;
  }

  async buildConfig(): Promise<NativeConfig> {
    const [sites, settings] = await Promise.all([this.sites.list(), this.settings.getAll()]);
    return {
      focusUntil: settings.focusUntil,
      rules: sites.filter((s) => s.enabled).map(siteToRule),
    };
  }

  /** Push the current rules to the native blocker. Safe to call often. */
  async sync(): Promise<void> {
    if (!this.native.isSupported()) return;
    const config = await this.buildConfig();
    this.native.setConfig(JSON.stringify(config));
  }

  /** On app start: push rules and restart the blocker if it should be on. */
  async resume(): Promise<void> {
    if (!this.native.isSupported()) return;
    await this.sync();
    const settings = await this.settings.getAll();
    if (settings.blockerEnabled && !this.native.isRunning()) {
      if (this.native.hasPermission()) {
        try {
          await this.native.start();
        } catch {
          // the screen shows blocking as off
        }
      } else {
        // Permission was taken away (another VPN or Android settings): show blocking as off
        // rather than asking again every time the app opens.
        await this.settings.set('blockerEnabled', false);
      }
    }
    await this.importStats();
  }

  /** Move blocked-attempt counts from the native side into SQLite. */
  async importStats(): Promise<void> {
    if (!this.native.isSupported()) return;
    const stats = this.native.takeStats();
    for (const [key, count] of Object.entries(stats)) {
      const [day, domain] = key.split('|');
      if (!day || !domain || !(count > 0)) continue;
      await this.sites.addBlockEvents(day, domain, count);
    }
  }

  async stats(): Promise<BlockStats> {
    await this.importStats();
    const today = this.today();
    const from = addDays(today, -6);
    const [events, totals, usage, sites] = await Promise.all([
      this.sites.blockEventsBetween(from, today),
      this.sites.blockEventTotals(),
      this.usedToday(),
      this.sites.list(),
    ]);
    const byDay = new Map<DayKey, number>();
    const byDomain = new Map<string, number>();
    for (const e of events) {
      byDay.set(e.day, (byDay.get(e.day) ?? 0) + e.count);
      byDomain.set(e.domain, (byDomain.get(e.domain) ?? 0) + e.count);
    }
    const last7 = Array.from({ length: 7 }, (_, i) => {
      const day = addDays(from, i);
      return { day, count: byDay.get(day) ?? 0 };
    });
    const allowance = sites
      .filter((s) => s.mode === 'limit')
      .map((s) => ({ domain: s.domain, usedMinutes: usage.used.get(s.id) ?? 0, limitMinutes: s.dailyLimitMinutes }));
    return {
      blockedToday: byDay.get(today) ?? 0,
      blocked7: last7.reduce((a, d) => a + d.count, 0),
      blockedAllTime: totals.reduce((a, d) => a + d.count, 0),
      last7,
      perDomain7: [...byDomain.entries()]
        .map(([domain, count]) => ({ domain, count }))
        .sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain)),
      allowance,
      minutesUsedToday: allowance.reduce((a, s) => a + s.usedMinutes, 0),
    };
  }
}
