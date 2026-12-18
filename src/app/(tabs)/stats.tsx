import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { DayBars, Heatmap, Legend } from '@/components/Charts';
import { Card, Divider, EmptyState, ProgressBar, Screen, SectionTitle, Stat, T } from '@/components/ui';
import { Space, useTheme } from '@/constants/theme';
import { describeRepeat } from '@/domain/schedule';
import { useData } from '@/hooks/dataBus';
import { useApp } from '@/services/AppServices';

const pct = (r: number | null) => (r === null ? '–' : `${Math.round(r * 100)}%`);

export default function StatsScreen() {
  const t = useTheme();
  const { services, today } = useApp();
  const { data } = useData(() => services.stats.overview(today), [today]);

  if (!data) return <Screen>{null}</Screen>;

  if (data.activeTasks === 0 && data.totalCompletions === 0 && data.oneTime.open + data.oneTime.doneTotal === 0) {
    return (
      <Screen>
        <T size={28} weight="800">
          Statistics
        </T>
        <EmptyState emoji="📊" title="No history yet" body="Check off a few tasks and your streaks and progress show up here." />
      </Screen>
    );
  }

  const perTask = [...data.perTask].sort((a, b) => (b.rate30 ?? -1) - (a.rate30 ?? -1));

  return (
    <Screen>
      <T size={28} weight="800">
        Statistics
      </T>

      <Card style={{ marginTop: Space.lg }}>
        <View style={{ flexDirection: 'row' }}>
          <Stat label="Perfect-day streak" value={`🔥 ${data.perfectStreak}`} sub={`Best ${data.bestPerfectStreak}`} />
          <Stat label="Last 7 days" value={pct(data.rate7)} sub="tasks done" />
          <Stat label="Last 30 days" value={pct(data.rate30)} sub={`${data.totalCompletions} done in all`} />
        </View>
        <T tone="muted" size={12} style={{ marginTop: Space.md }}>
          These cover your daily routine. A perfect day means every routine task scheduled that day was done. Days with nothing
          scheduled don&apos;t break a streak.
        </T>
      </Card>

      {data.oneTime.open + data.oneTime.doneTotal > 0 ? (
        <>
          <SectionTitle>One-time to-dos</SectionTitle>
          <Card>
            <View style={{ flexDirection: 'row' }}>
              <Stat label="Still open" value={String(data.oneTime.open)} />
              <Stat label="Done, last 7 days" value={String(data.oneTime.done7)} />
              <Stat label="Done in all" value={String(data.oneTime.doneTotal)} />
            </View>
          </Card>
        </>
      ) : null}

      <SectionTitle>Routine done per day, last 7 days</SectionTitle>
      <Card>
        <DayBars
          data={data.last7.map((d) => ({ day: d.day, value: d.due === 0 ? 0 : d.done / d.due }))}
          max={1}
          formatValue={(v) => `${Math.round(v * 100)}%`}
          color={t.accent}
        />
      </Card>

      <SectionTitle>Last 12 weeks</SectionTitle>
      <Card>
        <Heatmap data={data.last84.map((d) => ({ day: d.day, ratio: d.due === 0 ? null : d.done / d.due }))} />
        <Legend />
      </Card>

      {perTask.length > 0 ? (
        <>
          <SectionTitle>By routine task, last 30 days</SectionTitle>
          <Card style={{ paddingVertical: Space.sm }}>
            {perTask.map((s, i) => (
              <View key={s.task.id}>
                {i > 0 ? <Divider /> : null}
                <Pressable onPress={() => router.push(`/task/${s.task.id}`)} style={{ paddingVertical: Space.md }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={{ fontSize: 20, marginRight: Space.sm }}>{s.task.icon}</Text>
                    <View style={{ flex: 1 }}>
                      <T weight="600" numberOfLines={1}>
                        {s.task.title}
                      </T>
                      <T tone="muted" size={12}>
                        {describeRepeat(s.task)} · streak {s.currentStreak} · best {s.bestStreak} · {s.totalDone} done
                      </T>
                    </View>
                    <T weight="800" style={{ marginLeft: Space.sm }}>
                      {pct(s.rate30)}
                    </T>
                  </View>
                  <View style={{ marginTop: Space.sm }}>
                    <ProgressBar value={s.rate30 ?? 0} color={s.task.color} height={6} />
                  </View>
                </Pressable>
              </View>
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
