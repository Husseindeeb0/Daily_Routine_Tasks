import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { TaskIcon } from '@/components/Icon';
import { Button, Card, EmptyState, Screen, SectionTitle, Segmented, T } from '@/components/ui';
import { Space, useTheme } from '@/constants/theme';
import { monthTitle, prettyDay } from '@/domain/date';
import { isRoutine } from '@/domain/schedule';
import type { EndedTask } from '@/domain/types';
import { notifyDataChanged, useData } from '@/hooks/dataBus';
import { useApp } from '@/services/AppServices';

type Filter = 'all' | 'long' | 'daily';

function summary(e: EndedTask): string {
  const days = `${e.daysActive} day${e.daysActive === 1 ? '' : 's'}`;
  if (!isRoutine(e.task)) return `Long-term · took ${days}`;
  return `Daily · ${days} · done ${e.timesDone} time${e.timesDone === 1 ? '' : 's'}`;
}

/** Every task that was ended for good, newest first, by month. */
export default function HistoryScreen() {
  const t = useTheme();
  const { services, today } = useApp();
  const [filter, setFilter] = useState<Filter>('all');
  const { data } = useData(() => services.tasks.history(), []);

  const all = data ?? [];
  const shown = all.filter((e) => filter === 'all' || isRoutine(e.task) === (filter === 'daily'));
  const months: { title: string; items: EndedTask[] }[] = [];
  for (const e of shown) {
    const title = monthTitle(e.endedOn);
    const last = months[months.length - 1];
    if (last?.title === title) last.items.push(e);
    else months.push({ title, items: [e] });
  }

  function bringBack(e: EndedTask) {
    Alert.alert('Bring this task back?', `"${e.task.title}" leaves History and is active again.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Bring back', onPress: () => services.tasks.bringBack(e.task.id, today).then(notifyDataChanged) },
    ]);
  }

  return (
    <Screen>
      <T size={28} weight="800">
        History
      </T>
      <T tone="secondary" style={{ marginTop: 4 }}>
        {all.length === 0 ? 'The tasks you end are kept here.' : `${all.length} task${all.length === 1 ? '' : 's'} ended.`}
      </T>

      {data && all.length === 0 ? (
        <EmptyState
          icon="flag-checkered"
          title="Nothing ended yet"
          body="When you finish something for good, tap its flag on Today. It stops repeating and is saved here."
        />
      ) : null}

      {all.length > 0 ? (
        <View style={{ marginTop: Space.lg }}>
          <Segmented<Filter>
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'All' },
              { value: 'long', label: 'Long-term' },
              { value: 'daily', label: 'Daily' },
            ]}
          />
          {shown.length === 0 ? (
            <T tone="muted" style={{ textAlign: 'center', marginTop: Space.lg }}>
              None of these ended yet.
            </T>
          ) : null}
        </View>
      ) : null}

      {months.map((m) => (
        <View key={m.title}>
          <SectionTitle>{m.title}</SectionTitle>
          <Card style={{ paddingVertical: Space.xs, paddingHorizontal: Space.md }}>
            {m.items.map((e, i) => (
              <View
                key={e.task.id}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingVertical: Space.md,
                  borderTopWidth: i === 0 ? 0 : StyleSheet.hairlineWidth,
                  borderTopColor: t.border,
                }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityHint="Opens the task's details"
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}
                  onPress={() => router.push(`/task/${e.task.id}`)}>
                  <TaskIcon icon={e.task.icon} color={e.task.color} size={40} muted />
                  <View style={{ flex: 1, marginLeft: Space.md }}>
                    <T weight="600" numberOfLines={2}>
                      {e.task.title}
                    </T>
                    <T tone="secondary" size={12} style={{ marginTop: 2 }}>
                      Ended {prettyDay(e.endedOn)}
                    </T>
                    <T tone="muted" size={12}>
                      {summary(e)}
                    </T>
                  </View>
                </Pressable>
                <Button kind="ghost" small title="Bring back" onPress={() => bringBack(e)} />
              </View>
            ))}
          </Card>
        </View>
      ))}
    </Screen>
  );
}
