import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';

import { confirmEnd } from '@/components/confirmEnd';
import { Icon } from '@/components/Icon';
import { SortableList } from '@/components/SortableList';
import { TaskRow } from '@/components/TaskRow';
import { ActionSheet, Button, Card, Chip, EmptyState, ProgressBar, Screen, SectionTitle, type SheetAction, T } from '@/components/ui';
import { Space, useTheme } from '@/constants/theme';
import { msUntilNextDay, prettyDay } from '@/domain/date';
import type { TodayItem } from '@/domain/types';
import { notifyDataChanged, useData } from '@/hooks/dataBus';
import { useApp } from '@/services/AppServices';

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return 'Good night';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

function useResetCountdown(dayStartHour: number): string {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  const ms = msUntilNextDay(now, dayStartHour);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export default function TodayScreen() {
  const t = useTheme();
  const { services, today, settings, updateSetting } = useApp();
  const [filter, setFilter] = useState<number | 'all'>('all');
  const [sheetFor, setSheetFor] = useState<TodayItem | null>(null);
  const countdown = useResetCountdown(settings.dayStartHour);

  const { data } = useData(
    async () => ({
      items: await services.tasks.getToday(today),
      categories: await services.repos.categories.list(),
      ended: (await services.tasks.history()).length,
      anyTasks: (await services.tasks.list(true)).length > 0,
    }),
    [today],
  );

  const items = useMemo(() => data?.items ?? [], [data]);
  const categories = useMemo(() => data?.categories ?? [], [data]);
  const catById = new Map(categories.map((c) => [c.id, c]));

  // Today's list in three parts: the daily routine, long-term tasks, and those due later.
  const sections = useMemo(() => {
    const visible = items.filter((i) => filter === 'all' || i.task.categoryId === filter);
    const routine = visible.filter((i) => i.task.repeatType !== 'once');
    const longTerm = visible.filter((i) => i.task.repeatType === 'once');
    return {
      routinePending: routine.filter((i) => !i.done),
      longTerm: longTerm.filter((i) => !i.upcoming),
      upcoming: longTerm
        .filter((i) => i.upcoming)
        .sort((a, b) => (a.task.onceDate ?? '').localeCompare(b.task.onceDate ?? '')),
      done: visible.filter((i) => i.done),
    };
  }, [items, filter]);

  // The progress card counts the daily routine only; long-term tasks are counted separately.
  const routineItems = items.filter((i) => i.task.repeatType !== 'once');
  const total = routineItems.length;
  const doneCount = routineItems.filter((i) => i.done).length;
  const longTermOpen = items.filter((i) => i.task.repeatType === 'once' && !i.upcoming).length;
  const usedCategories = categories.filter((c) => items.some((i) => i.task.categoryId === c.id));

  async function reorder(part: TodayItem[]) {
    await services.tasks.reorderPart(part.map((i) => i.task.id));
    notifyDataChanged();
  }

  const row = (item: TodayItem, handle?: Parameters<typeof TaskRow>[0]['handle']) => (
    <TaskRow
      key={item.task.id}
      item={item}
      category={item.task.categoryId != null ? catById.get(item.task.categoryId) : undefined}
      // A long-term task has nothing to check each day, so a tap opens its options.
      onTap={() => (item.task.repeatType === 'once' ? setSheetFor(item) : tap(item))}
      onLongPress={() => setSheetFor(item)}
      onEnd={() => end(item)}
      handle={handle}
    />
  );

  function end(item: TodayItem) {
    confirmEnd(item.task, () => services.tasks.end(item.task.id, today).then(notifyDataChanged));
  }

  async function tap(item: TodayItem) {
    const next = await services.tasks.tap(item.task, today);
    const finished = next >= item.task.targetCount;
    Haptics.impactAsync(finished ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (finished && doneCount + 1 === total && !item.done) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    notifyDataChanged();
  }

  function actionsFor(item: TodayItem): SheetAction[] {
    const { task } = item;
    const list: SheetAction[] = [
      { icon: 'flag-checkered', label: 'End task (moves to History)', onPress: () => end(item) },
      { icon: 'pencil-outline', label: 'Edit', onPress: () => router.push(`/task/${task.id}`) },
    ];
    if (task.targetCount > 1) {
      if (!item.done) list.push({ icon: 'check-all', label: 'Mark as done', onPress: () => services.tasks.markDone(task, today).then(notifyDataChanged) });
      if (item.count > 0) list.push({ icon: 'undo-variant', label: 'Undo one', onPress: () => services.tasks.decrement(task, today).then(notifyDataChanged) });
    }
    if (item.count > 0) {
      list.push({
        icon: 'checkbox-blank-circle-outline',
        label: 'Uncheck for today',
        onPress: () => services.tasks.reset(task, today).then(notifyDataChanged),
      });
    }
    list.push({ icon: 'archive-outline', label: 'Archive', onPress: () => services.tasks.setArchived(task.id, true).then(notifyDataChanged) });
    list.push({
      icon: 'trash-can-outline',
      label: 'Delete',
      danger: true,
      onPress: () =>
        Alert.alert('Delete task?', `"${task.title}" and its history will be removed. Archive keeps the history.`, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete', style: 'destructive', onPress: () => services.tasks.delete(task.id).then(notifyDataChanged) },
        ]),
    });
    return list;
  }

  const allDone = total > 0 && doneCount === total;

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <T tone="secondary" weight="600">
            {prettyDay(today)}
          </T>
          <T size={28} weight="800" style={{ marginTop: 2 }}>
            {greeting()}
          </T>
        </View>
        <Pressable
          accessibilityLabel="Add a task"
          onPress={() => router.push('/task/new')}
          style={{ backgroundColor: t.accent, width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="plus" size={28} color="#FFFFFF" />
        </Pressable>
      </View>

      {total > 0 ? (
        <Card style={{ marginTop: Space.lg }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <T size={22} weight="800">
              {doneCount} of {total} daily tasks done
            </T>
            <T tone="accent" size={18} weight="800">
              {Math.round((doneCount / total) * 100)}%
            </T>
          </View>
          <View style={{ marginTop: Space.md }}>
            <ProgressBar value={doneCount / total} color={allDone ? t.success : t.accent} />
          </View>
          <T tone="muted" size={13} style={{ marginTop: Space.sm }}>
            {allDone ? 'Your routine is done for today. ' : ''}Daily tasks uncheck themselves in {countdown}.
            {longTermOpen > 0 ? ` ${longTermOpen} long-term task${longTermOpen === 1 ? '' : 's'} open.` : ''}
          </T>
        </Card>
      ) : null}

      {usedCategories.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: Space.lg }}>
          <Chip label="All" selected={filter === 'all'} onPress={() => setFilter('all')} />
          {usedCategories.map((c) => (
            <Chip key={c.id} label={c.name} color={c.color} selected={filter === c.id} onPress={() => setFilter(c.id)} />
          ))}
        </ScrollView>
      ) : null}

      <View style={{ marginTop: Space.md }}>
        {sections.routinePending.length > 0 ? (
          <>
            <SectionTitle>Daily routine</SectionTitle>
            <SortableList
              items={sections.routinePending}
              keyOf={(i) => i.task.id}
              onReorder={reorder}
              renderItem={(item, handle) => row(item, handle)}
            />
          </>
        ) : null}

        {sections.longTerm.length > 0 ? (
          <>
            <SectionTitle>Long-term tasks</SectionTitle>
            <SortableList
              items={sections.longTerm}
              keyOf={(i) => i.task.id}
              onReorder={reorder}
              renderItem={(item, handle) => row(item, handle)}
            />
          </>
        ) : null}

        {sections.done.length > 0 ? (
          <Pressable
            onPress={() => updateSetting('hideCompleted', !settings.hideCompleted)}
            style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: Space.md, marginBottom: Space.sm }}>
            <T tone="secondary" size={13} weight="600" style={{ textTransform: 'uppercase', letterSpacing: 0.6 }}>
              Done today ({sections.done.length})
            </T>
            <T tone="accent" size={13} weight="600">
              {settings.hideCompleted ? 'Show' : 'Hide'}
            </T>
          </Pressable>
        ) : null}
        {!settings.hideCompleted ? sections.done.map((item) => row(item)) : null}

        {sections.upcoming.length > 0 ? (
          <>
            <SectionTitle>Coming up</SectionTitle>
            {sections.upcoming.map((item) => row(item))}
          </>
        ) : null}
      </View>

      {data && items.length === 0 ? (
        data.anyTasks || data.ended > 0 ? (
          <EmptyState icon="weather-partly-cloudy" title="Nothing scheduled today" body="Enjoy the free day, or add a task." />
        ) : (
          <EmptyState
            icon="calendar-check"
            title="Build your daily routine"
            body="Add the things you do every day. Check them off, and tomorrow they come back unchecked on their own."
            action={
              <View style={{ gap: Space.sm }}>
                <Button title="Add my first task" onPress={() => router.push('/task/new')} />
                <Button
                  kind="secondary"
                  title="Start with an example routine"
                  onPress={() => services.tasks.addExampleRoutine(today).then(notifyDataChanged)}
                />
              </View>
            }
          />
        )
      ) : null}

      {items.length > 0 ? (
        <T tone="muted" size={12} style={{ textAlign: 'center', marginTop: Space.lg }}>
          Tap to check. The flag ends a task for good. Long press for more, hold the dots to reorder.
        </T>
      ) : null}

      <ActionSheet
        visible={sheetFor !== null}
        title={sheetFor?.task.title}
        actions={sheetFor ? actionsFor(sheetFor) : []}
        onClose={() => setSheetFor(null)}
      />
    </Screen>
  );
}
