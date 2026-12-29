import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, Switch, View } from 'react-native';

import { DayBars } from '@/components/Charts';
import { Icon } from '@/components/Icon';
import { Button, Card, Chip, Divider, EmptyState, ProgressBar, Screen, SectionTitle, T, ToggleRow } from '@/components/ui';
import { Space, useTheme } from '@/constants/theme';
import { formatClock, formatClockMs } from '@/domain/date';
import { describeRepeat } from '@/domain/schedule';
import { notifyDataChanged, useData } from '@/hooks/dataBus';
import { useApp } from '@/services/AppServices';
import type { SiteView } from '@/services/blockerService';
import { ValidationError } from '@/services/taskService';

const clock = formatClockMs;

function describeSite(s: SiteView): string {
  if (s.mode === 'always') return 'Always blocked';
  if (s.mode === 'schedule') {
    const days = describeRepeat({ repeatType: 'weekly', repeatDays: s.scheduleDays, onceDate: null });
    const span = s.startMinute === s.endMinute ? 'all day' : `${formatClock(s.startMinute)} to ${formatClock(s.endMinute)}`;
    return `Blocked ${days.toLowerCase()}, ${span}`;
  }
  return `${s.dailyLimitMinutes} min a day · used ${s.usedMinutesToday} min today`;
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
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Space.sm }}>
              <Icon name="target" size={24} color={t.accent} />
              <T size={18} weight="700">
                Focusing until {clock(settings.focusUntil)}
              </T>
            </View>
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
            icon="shield-lock-outline"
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
                        {s.blockedNow
                          ? 'Blocked now'
                          : s.mode === 'limit' && s.allowUntil > now
                            ? `Open until ${clock(s.allowUntil)} · ${s.remainingMinutesToday} min left after that`
                            : s.mode === 'limit'
                              ? `${s.remainingMinutesToday} min left today`
                              : 'Allowed now'}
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
          <SectionTitle>Blocked visits</SectionTitle>
          <Card>
            <T tone="secondary" size={13} style={{ marginBottom: Space.md }}>
              Times an app or browser tried to open a website while it was blocked.
            </T>
            <View style={{ flexDirection: 'row', marginBottom: Space.lg }}>
              {[
                { label: 'Today', value: stats.blockedToday },
                { label: 'Last 7 days', value: stats.blocked7 },
                { label: 'All time', value: stats.blockedAllTime },
              ].map((x) => (
                <View key={x.label} style={{ flex: 1 }}>
                  <T size={24} weight="800">
                    {x.value}
                  </T>
                  <T tone="secondary" size={12} weight="600">
                    {x.label}
                  </T>
                </View>
              ))}
            </View>
            <T tone="secondary" size={12} weight="600" style={{ marginBottom: Space.xs }}>
              Per day, last 7 days
            </T>
            <DayBars data={stats.last7.map((d) => ({ day: d.day, value: d.count }))} height={90} color={t.danger} />
            {stats.perDomain7.length > 0 ? (
              <View style={{ marginTop: Space.lg }}>
                <T tone="secondary" size={12} weight="600" style={{ marginBottom: Space.xs }}>
                  By website, last 7 days
                </T>
                {stats.perDomain7.slice(0, 6).map((d) => (
                  <View key={d.domain} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 }}>
                    <T tone="secondary" numberOfLines={1} style={{ flex: 1, marginRight: Space.md }}>
                      {d.domain}
                    </T>
                    <T weight="700">{d.count}</T>
                  </View>
                ))}
              </View>
            ) : null}
            <T tone="muted" size={12} style={{ marginTop: Space.md }}>
              Repeats within 10 seconds count once. Counts update when you open this screen.
            </T>
          </Card>

          {stats.allowance.length > 0 ? (
            <>
              <SectionTitle>Daily time used</SectionTitle>
              <Card>
                <T tone="secondary" size={13} style={{ marginBottom: Space.md }}>
                  Time each website with a daily limit has been open today. It starts over at midnight.
                </T>
                {stats.allowance.map((a, i) => (
                  <View key={a.domain} style={{ marginTop: i > 0 ? Space.md : 0 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                      <T numberOfLines={1} style={{ flex: 1, marginRight: Space.md }}>
                        {a.domain}
                      </T>
                      <T weight="700">
                        {a.usedMinutes} of {a.limitMinutes} min
                      </T>
                    </View>
                    <ProgressBar value={a.usedMinutes / a.limitMinutes} color={a.usedMinutes >= a.limitMinutes ? t.danger : t.accent} height={8} />
                  </View>
                ))}
              </Card>
            </>
          ) : null}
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

