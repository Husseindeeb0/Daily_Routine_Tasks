/**
 * Website blocking rules. The same logic runs in Kotlin inside the VPN service
 * (modules/site-blocker/android/.../BlockRules.kt) so blocking keeps working while the app is closed.
 * Keep the two in sync.
 */
import { hasDay } from './schedule';
import type { BlockedSite } from './types';

export interface NativeRule {
  domain: string;
  mode: BlockedSite['mode'];
  days: number;
  start: number;
  end: number;
  allowUntil: number;
}

export interface NativeConfig {
  focusUntil: number;
  rules: NativeRule[];
}

/** "https://www.YouTube.com/watch?v=1" -> "youtube.com" */
export function normalizeDomain(input: string): string {
  let s = input.trim().toLowerCase();
  s = s.replace(/^[a-z]+:\/\//, '');
  s = s.split(/[/?#]/)[0];
  s = s.split('@').pop() ?? s;
  s = s.split(':')[0];
  s = s.replace(/^\*\./, '').replace(/^www\./, '').replace(/\.$/, '');
  return s;
}

export function isValidDomain(domain: string): boolean {
  return /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}$/.test(domain);
}

/** Does a looked-up host name fall under a blocked domain (the domain itself or any subdomain)? */
export function hostMatches(host: string, domain: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '');
  return h === domain || h.endsWith(`.${domain}`);
}

/** Is the schedule window active at this moment? Windows may cross midnight (e.g. 22:00-06:00). */
export function inScheduleWindow(days: number, start: number, end: number, now: Date): boolean {
  const minute = now.getHours() * 60 + now.getMinutes();
  const dow = now.getDay();
  const prevDow = (dow + 6) % 7;
  if (start === end) return hasDay(days, dow);
  if (start < end) return hasDay(days, dow) && minute >= start && minute < end;
  // Overnight: the part after `start` belongs to today, the part before `end` to yesterday's window.
  return (hasDay(days, dow) && minute >= start) || (hasDay(days, prevDow) && minute < end);
}

export function isRuleBlocking(rule: NativeRule, focusUntil: number, now: Date): boolean {
  const t = now.getTime();
  if (focusUntil > t) return true;
  switch (rule.mode) {
    case 'always':
      return true;
    case 'schedule':
      return inScheduleWindow(rule.days, rule.start, rule.end, now);
    case 'limit':
      return t >= rule.allowUntil;
    default:
      return false;
  }
}

/** Which blocked domain (if any) blocks this host right now. */
export function blockingDomainFor(host: string, config: NativeConfig, now: Date): string | null {
  for (const rule of config.rules) {
    if (hostMatches(host, rule.domain) && isRuleBlocking(rule, config.focusUntil, now)) return rule.domain;
  }
  return null;
}

export function siteToRule(site: BlockedSite): NativeRule {
  return {
    domain: site.domain,
    mode: site.mode,
    days: site.scheduleDays,
    start: site.startMinute,
    end: site.endMinute,
    allowUntil: site.allowUntil,
  };
}
