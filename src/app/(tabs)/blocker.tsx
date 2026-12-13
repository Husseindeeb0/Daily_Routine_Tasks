import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, Switch, View } from 'react-native';

import { DayBars } from '@/components/Charts';
import { Button, Card, Chip, Divider, EmptyState, Screen, SectionTitle, T, ToggleRow } from '@/components/ui';
import { Space, useTheme } from '@/constants/theme';
import { minutesToTime } from '@/domain/date';
import { describeRepeat } from '@/domain/schedule';
import { notifyDataChanged, useData } from '@/hooks/dataBus';
import { useApp } from '@/services/AppServices';
import type { SiteView } from '@/services/blockerService';
import { ValidationError } from '@/services/taskService';

function clock(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function describeSite(s: SiteView): string {
  if (s.mode === 'always') return 'Always blocked';
  if (s.mode === 'schedule') {
    const days = describeRepeat({ repeatType: 'weekly', repeatDays: s.scheduleDays, onceDate: null });
    const span = s.startMinute === s.endMinute ? 'all day' : `${minutesToTime(s.startMinute)}–${minutesToTime(s.endMinute)}`;
    return `Blocked ${days.toLowerCase()}, ${span}`;
  }
  return `${s.dailyLimitMinutes} min a day · ${s.remainingMinutesToday} min left today`;
}

function useTick(ms: number) {
  const [, set] = useState(0);
  useEffect(() => {
    const id = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
}

export default function BlockerScreen() {
  const t = useTheme();
  const { services, settings, reloadSettings } = useApp();
  const blocker = services.blocker;
  const supported = blocker.isSupported();
  const [busy, setBusy] = useState(false);
  useTick(20_000);

  const { data } = useData(async () => ({ sites: await blocker.list(), stats: await blocker.stats(), running: blocker.isRunning() }), []);
  const now = Date.now();
  const focusOn = settings.focusUntil > now;

  const fail = (e: unknown) => Alert.alert('Not now', e instanceof ValidationError ? e.message : String(e));

  async function toggleBlocking(on: boolean) {
    setBusy(true);
    try {
      const ok = await blocker.setBlockingEnabled(on);
      if (on && !ok) {
        Alert.alert('Permission needed', 'Blocking works through a small on-phone VPN, and Android needs your OK to start it. Nothing leaves your phone through it.');
      }
      await reloadSettings();
      notifyDataChanged();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function startFocus(minutes: number) {
    try {
      await blocker.startFocus(minutes);
      if (!settings.blockerEnabled) await blocker.setBlockingEnabled(true);
      await reloadSettings();
      notifyDataChanged();
    } catch (e) {
      fail(e);
    }
  }

  function stopFocus() {
    Alert.alert('End focus early?', 'Your sites go back to their normal rules.', [
      { text: 'Keep focusing', style: 'cancel' },
      {
        text: 'End focus',
        style: 'destructive',
        onPress: async () => {
          await blocker.stopFocus();
          await reloadSettings();
          notifyDataChanged();
        },
      },
    ]);
  }

  async function unlock(site: SiteView, minutes: number) {
    try {
      const granted = await blocker.unlock(site.id, minutes);
      notifyDataChanged();
      if (granted > 0 && granted < minutes) Alert.alert('Opened', `Only ${granted} minutes were left for today.`);
    } catch (e) {
      fail(e);
    }
  }

  const sites = data?.sites ?? [];
  const stats = data?.stats;

  return (
    <Screen>
      <T size={28} weight="800">
        Focus
      </T>
      <T tone="secondary" style={{ marginTop: 4 }}>
        Block distracting websites, on a schedule or with a daily time limit.
      </T>

      {!supported ? (
        <Card style={{ marginTop: Space.lg }}>
          <T weight="600">Blocking needs the installed Android app</T>
          <T tone="secondary" style={{ marginTop: 4 }}>
            It uses Android&apos;s VPN feature, which isn&apos;t available in this preview. Your list is still saved.
          </T>
        </Card>
      ) : null}

      <Card style={{ marginTop: Space.lg, paddingVertical: Space.xs }}>
        <ToggleRow
          label="Block websites"
          hint={
            settings.blockerEnabled
              ? data?.running
                ? 'On. A key icon in the status bar shows it is working.'
                : 'Starting… If it stays off, turn it off and on again.'
              : 'Off'
          }
          value={settings.blockerEnabled}
          onChange={(v) => {
            if (!busy && supported) toggleBlocking(v);
          }}
        />
      </Card>

      <SectionTitle>Focus session</SectionTitle>
      <Card>
        {focusOn ? (
          <>
            <T size={18} weight="700">
              🎯 Focusing until {clock(settings.focusUntil)}
            </T>
            <T tone="secondary" style={{ marginTop: 4, marginBottom: Space.md }}>
              Every website on your list is blocked, including ones with time left.
            </T>
            <Button kind="secondary" title="End focus" onPress={stopFocus} />
          </>
        ) : (
          <>
            <T tone="secondary" style={{ marginBottom: Space.md }}>
              Block every website on your list for a while, whatever its usual rule.
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {[25, 50, 90, 180].map((m) => (
                <Chip key={m} label={m < 60 ? `${m} min` : `${m / 60 >= 2 ? m / 60 : 1.5} h`} onPress={() => startFocus(m)} />
              ))}
            </View>
          </>
        )}
      </Card>

      <SectionTitle right={<Button kind="ghost" small title="+ Add" onPress={() => router.push('/site/new')} />}>Blocked websites</SectionTitle>
      {sites.length === 0 ? (
        <Card>
          <EmptyState
            emoji="🛡️"
            title="No websites yet"
            body="Add sites like youtube.com or instagram.com. Subdomains (m., www.) are covered too."
            action={<Button title="Add a website" onPress={() => router.push('/site/new')} />}
          />
        </Card>
      ) : (
        <Card style={{ paddingVertical: Space.xs }}>
          {sites.map((s, i) => (
            <View key={s.id}>
              {i > 0 ? <Divider /> : null}
              <Pressable onPress={() => router.push(`/site/${s.id}`)} style={{ paddingVertical: Space.md }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <View style={{ flex: 1 }}>
                    <T size={16} weight="600">
                      {s.domain}
                    </T>
                    <T tone="muted" size={13} style={{ marginTop: 2 }}>
                      {describeSite(s)}
                    </T>
                    {s.enabled && settings.blockerEnabled ? (
                      <T size={13} weight="600" style={{ marginTop: 2, color: s.blockedNow ? t.danger : t.success }}>
                        {s.blockedNow ? 'Blocked now' : s.mode === 'limit' && s.allowUntil > now ? `Open until ${clock(s.allowUntil)}` : 'Allowed now'}
                      </T>
                    ) : null}
                  </View>
                  <Switch
                    value={s.enabled}
                    onValueChange={(v) => blocker.setEnabled(s.id, v).then(notifyDataChanged)}
                    trackColor={{ true: t.accent, false: t.border }}
                    thumbColor="#FFFFFF"
                  />
                </View>
                {s.enabled && s.mode === 'limit' && !focusOn ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: Space.sm }}>
                    {s.allowUntil > now ? (
                      <Button kind="secondary" small title="Block again now" onPress={() => blocker.lockNow(s.id).then(notifyDataChanged)} />
                    ) : s.remainingMinutesToday > 0 ? (
                      [5, 15, 30]
                        .filter((m, idx) => idx === 0 || m <= s.remainingMinutesToday)
                        .map((m) => <Chip key={m} label={`Open ${Math.min(m, s.remainingMinutesToday)} min`} onPress={() => unlock(s, m)} />)
                    ) : (
                      <T tone="muted" size={13}>
                        No time left today. It resets at midnight.
                      </T>
                    )}
                  </View>
                ) : null}
              </Pressable>
            </View>
          ))}
        </Card>
      )}

      {stats ? (
        <>
          <SectionTitle>Blocked attempts</SectionTitle>
          <Card>
            <View style={{ flexDirection: 'row', marginBottom: Space.md }}>
              <View style={{ flex: 1 }}>
                <T size={24} weight="800">
                  {stats.todayTotal}
                </T>
                <T tone="secondary" size={12} weight="600">
                  Today
                </T>
              </View>
              <View style={{ flex: 1 }}>
                <T size={24} weight="800">
                  {stats.last7.reduce((a, d) => a + d.count, 0)}
                </T>
                <T tone="secondary" size={12} weight="600">
                  Last 7 days
                </T>
              </View>
              <View style={{ flex: 1 }}>
                <T size={24} weight="800">
                  {stats.minutesUsedToday}m
                </T>
                <T tone="secondary" size={12} weight="600">
                  Allowed time used today
                </T>
              </View>
            </View>
            <DayBars data={stats.last7.map((d) => ({ day: d.day, value: d.count }))} height={90} color={t.danger} />
            {stats.perDomain.length > 0 ? (
              <View style={{ marginTop: Space.md }}>
                {stats.perDomain.slice(0, 6).map((d) => (
                  <View key={d.domain} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
                    <T tone="secondary">{d.domain}</T>
                    <T weight="700">{d.count}</T>
                  </View>
                ))}
              </View>
            ) : null}
            <T tone="muted" size={12} style={{ marginTop: Space.md }}>
              Counted when an app or browser tries to open a blocked site (repeats within 10 seconds count once).
            </T>
          </Card>
        </>
      ) : null}

      {supported ? (
        <>
          <SectionTitle>Make it stick</SectionTitle>
          <Card>
            <T tone="secondary" style={{ lineHeight: 21 }}>
              • To keep blocking on after a restart, open VPN settings, tap the gear next to Daily Routine and turn on
              &quot;Always-on VPN&quot;.{'\n'}• If a site still opens, set Android&apos;s Private DNS to Off or Automatic, and turn off
              &quot;Secure DNS&quot; in Chrome&apos;s settings. Those bypass the blocker.{'\n'}• Only one VPN can run at a time.
            </T>
            <Button kind="secondary" title="Open VPN settings" onPress={() => blocker.openVpnSettings()} style={{ marginTop: Space.md }} />
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

