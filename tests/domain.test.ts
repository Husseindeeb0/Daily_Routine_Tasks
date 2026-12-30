/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { blockingDomainFor, hostMatches, inScheduleWindow, isValidDomain, normalizeDomain } from '../src/domain/blockRules';
import { addDays, dayKeyFor, formatClock, formatClockMs, formatTimeOfDay, daysBetween, msUntilNextDay, nextDayBoundary } from '../src/domain/date';
import { dropIndex, mergeOrder, moveItem } from '../src/domain/order';
import { describeRepeat, isDueOn, isRoutine } from '../src/domain/schedule';
import { bestStreak, completionRate, currentStreak, perfectDayStreak, summarizeDays } from '../src/domain/streaks';

const daily = { repeatType: 'daily' as const, repeatDays: 127, onceDate: null, startDay: '2026-01-01', archived: false };

describe('day keys', () => {
  it('uses local midnight by default', () => {
    assert.equal(dayKeyFor(new Date(2026, 11, 13, 0, 0, 1)), '2026-12-13');
    assert.equal(dayKeyFor(new Date(2026, 11, 12, 23, 59, 59)), '2026-12-12');
  });
  it('honours a later day start', () => {
    assert.equal(dayKeyFor(new Date(2026, 11, 13, 2, 30), 3), '2026-12-12');
    assert.equal(dayKeyFor(new Date(2026, 11, 13, 3, 0), 3), '2026-12-13');
  });
  it('finds the next boundary', () => {
    const b = nextDayBoundary(new Date(2026, 11, 13, 22, 0), 0);
    assert.deepEqual([b.getDate(), b.getHours()], [14, 0]);
    const b3 = nextDayBoundary(new Date(2026, 11, 13, 1, 0), 3);
    assert.deepEqual([b3.getDate(), b3.getHours()], [13, 3]);
    assert.equal(msUntilNextDay(new Date(2026, 11, 13, 23, 59, 0), 0), 60_000);
  });
  it('does date arithmetic across months and years', () => {
    assert.equal(addDays('2026-12-31', 1), '2027-01-01');
    assert.equal(addDays('2026-03-01', -1), '2026-02-28');
    assert.equal(daysBetween('2026-12-01', '2027-01-01'), 31);
  });
});

describe('schedule', () => {
  it('weekly tasks follow the weekday mask', () => {
    const t = { ...daily, repeatType: 'weekly' as const, repeatDays: 1 << 1 }; // Mondays
    assert.equal(isDueOn(t, '2026-12-14'), true); // Monday
    assert.equal(isDueOn(t, '2026-12-15'), false);
  });
  it('no task is due before it was created or when archived', () => {
    assert.equal(isDueOn(daily, '2025-12-31'), false);
    assert.equal(isDueOn({ ...daily, archived: true }, '2026-02-01'), false);
  });
});

describe('streaks', () => {
  const done = new Set(['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-05', '2026-01-06']);
  it("doesn't break the current streak while today is still open", () => {
    assert.equal(currentStreak(daily, done, '2026-01-07'), 2);
    assert.equal(currentStreak(daily, new Set([...done, '2026-01-07']), '2026-01-07'), 3);
  });
  it('a missed day breaks it', () => {
    assert.equal(currentStreak(daily, done, '2026-01-08'), 0);
  });
  it('best streak', () => {
    assert.equal(bestStreak(daily, done, '2026-01-08'), 3);
  });
  it('skips days a weekly task is not scheduled', () => {
    const mwf = { ...daily, repeatType: 'weekly' as const, repeatDays: (1 << 1) | (1 << 3) | (1 << 5) };
    // 2026-01-05 Mon, 07 Wed, 09 Fri
    const d = new Set(['2026-01-05', '2026-01-07', '2026-01-09']);
    assert.equal(currentStreak(mwf, d, '2026-01-11'), 3);
  });
  it('completion rate ignores an unfinished today', () => {
    assert.equal(completionRate(daily, new Set(['2026-01-01']), '2026-01-02', 7), 1);
    assert.equal(completionRate(daily, new Set(['2026-01-01']), '2026-01-03', 7), 0.5);
  });
  it('perfect days', () => {
    const tasks = [{ ...daily, id: 1 }, { ...daily, id: 2 }];
    const byTask = new Map([
      [1, new Set(['2026-01-01', '2026-01-02', '2026-01-03'])],
      [2, new Set(['2026-01-01', '2026-01-03'])],
    ]);
    const s = summarizeDays(tasks, byTask, '2026-01-01', '2026-01-04');
    assert.deepEqual(s.map((x) => x.done), [2, 1, 2, 0]);
    assert.deepEqual(perfectDayStreak(s, '2026-01-04'), { current: 1, best: 1 });
  });
});

describe('website rules', () => {
  it('normalizes what people type', () => {
    assert.equal(normalizeDomain(' https://www.YouTube.com/watch?v=1 '), 'youtube.com');
    assert.equal(normalizeDomain('m.facebook.com:443'), 'm.facebook.com');
    assert.equal(isValidDomain('youtube.com'), true);
    assert.equal(isValidDomain('youtube'), false);
  });
  it('matches subdomains but not look-alikes', () => {
    assert.equal(hostMatches('m.youtube.com', 'youtube.com'), true);
    assert.equal(hostMatches('notyoutube.com', 'youtube.com'), false);
  });
  it('schedules can cross midnight', () => {
    const allDays = 127;
    const start = 22 * 60;
    const end = 6 * 60;
    assert.equal(inScheduleWindow(allDays, start, end, new Date(2026, 0, 5, 23, 0)), true);
    assert.equal(inScheduleWindow(allDays, start, end, new Date(2026, 0, 5, 5, 0)), true);
    assert.equal(inScheduleWindow(allDays, start, end, new Date(2026, 0, 5, 12, 0)), false);
    // Only Monday nights: Tuesday 05:00 is still inside Monday's window.
    const monday = 1 << 1;
    assert.equal(inScheduleWindow(monday, start, end, new Date(2026, 0, 6, 5, 0)), true);
    assert.equal(inScheduleWindow(monday, start, end, new Date(2026, 0, 5, 5, 0)), false);
  });
  it('limit sites open only while unlocked; focus blocks everything', () => {
    const now = new Date(2026, 0, 5, 12, 0);
    const rule = { domain: 'youtube.com', mode: 'limit' as const, days: 127, start: 0, end: 0, allowUntil: now.getTime() + 60_000 };
    assert.equal(blockingDomainFor('www.youtube.com', { focusUntil: 0, rules: [rule] }, now), null);
    assert.equal(blockingDomainFor('www.youtube.com', { focusUntil: now.getTime() + 1, rules: [rule] }, now), 'youtube.com');
    assert.equal(blockingDomainFor('www.youtube.com', { focusUntil: 0, rules: [{ ...rule, allowUntil: 0 }] }, now), 'youtube.com');
  });
});

describe('12-hour clock', () => {
  it('formats AM and PM', () => {
    assert.equal(formatClock(0), '12:00 AM');
    assert.equal(formatClock(9 * 60 + 5), '9:05 AM');
    assert.equal(formatClock(12 * 60), '12:00 PM');
    assert.equal(formatClock(21 * 60 + 30), '9:30 PM');
    assert.equal(formatClock(23 * 60 + 59), '11:59 PM');
    assert.equal(formatTimeOfDay('18:45'), '6:45 PM');
    assert.equal(formatTimeOfDay('00:15'), '12:15 AM');
    assert.equal(formatClockMs(new Date(2026, 11, 18, 13, 7).getTime()), '1:07 PM');
  });
});

describe('drag and drop order', () => {
  it('moves an item', () => {
    assert.deepEqual(moveItem(['a', 'b', 'c', 'd'], 3, 0), ['d', 'a', 'b', 'c']);
    assert.deepEqual(moveItem(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd']);
    assert.deepEqual(moveItem(['a', 'b'], 1, 1), ['a', 'b']);
  });

  it('merges a reordered section into the full order', () => {
    assert.deepEqual(mergeOrder([1, 2, 3, 4, 5], [4, 2]), [1, 4, 3, 2, 5]);
    assert.deepEqual(mergeOrder([1, 2, 3], [3, 2, 1]), [3, 2, 1]);
    assert.deepEqual(mergeOrder([1, 2, 3], []), [1, 2, 3]);
  });

  it('finds the drop position from row centres', () => {
    const centers = [25, 75, 125, 175];
    assert.equal(dropIndex(centers, 3, 10), 0);
    assert.equal(dropIndex(centers, 0, 130), 2);
    assert.equal(dropIndex(centers, 0, 400), 3);
    assert.equal(dropIndex(centers, 1, 70), 1);
  });
});

describe('one-time tasks', () => {
  it('are not part of the routine', () => {
    assert.equal(isRoutine({ repeatType: 'once' }), false);
    assert.equal(isRoutine({ repeatType: 'daily' }), true);
    assert.equal(isRoutine({ repeatType: 'weekly' }), true);
    assert.equal(describeRepeat({ repeatType: 'once', repeatDays: 127, onceDate: null }), 'Long-term');
  });
});
