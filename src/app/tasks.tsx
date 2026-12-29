import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { confirmEnd } from '@/components/confirmEnd';
import { TaskIcon } from '@/components/Icon';
import { DragHandle, type DragHandleProps, SortableList } from '@/components/SortableList';
import { Button, Card, EmptyState, NavRow, Screen, SectionTitle, T } from '@/components/ui';
import { Space, useTheme } from '@/constants/theme';
import { formatTimeOfDay } from '@/domain/date';
import { describeRepeat } from '@/domain/schedule';
import type { Task } from '@/domain/types';
import { notifyDataChanged, useData } from '@/hooks/dataBus';
import { useApp } from '@/services/AppServices';

export default function AllTasksScreen() {
  const t = useTheme();
  const { services, today } = useApp();
  const { data } = useData(
    () => services.tasks.list(true),
    [],
  );
  const all = data ?? [];
  const active = all.filter((x) => !x.archived);
  const routine = active.filter((x) => x.repeatType !== 'once');
  const longTerm = active.filter((x) => x.repeatType === 'once');
  const archived = all.filter((x) => x.archived);

  function openHistory() {
    router.dismissAll(); // back to the tabs
    router.navigate('/history');
  }

  async function reorder(part: Task[]) {
    await services.tasks.reorderPart(part.map((x) => x.id));
    notifyDataChanged();
  }

  const details = (task: Task) =>
    [
      describeRepeat(task),
      task.repeatType !== 'once' && task.targetCount > 1 ? `${task.targetCount}× a day` : '',
      task.reminderTime ? `Reminder ${formatTimeOfDay(task.reminderTime)}` : '',
    ]
      .filter(Boolean)
      .join(' · ');

  const row = (task: Task, first: boolean, opts: { handle?: DragHandleProps; right?: ReactNode }) => (
    <View
      key={task.id}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: Space.md,
        borderTopWidth: first ? 0 : StyleSheet.hairlineWidth,
        borderTopColor: t.border,
        backgroundColor: t.card,
      }}>
      {opts.handle ? <DragHandle handle={opts.handle} label={`Hold and drag to move ${task.title}`} /> : null}
      <Pressable style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }} onPress={() => router.push(`/task/${task.id}`)}>
        <View style={{ marginHorizontal: Space.sm }}>
          <TaskIcon icon={task.icon} color={task.color} size={36} muted={task.archived} />
        </View>
        <View style={{ flex: 1 }}>
          <T weight="600" numberOfLines={1}>
            {task.title}
          </T>
          <T tone="muted" size={12} numberOfLines={2}>
            {details(task)}
          </T>
        </View>
      </Pressable>
      {opts.right}
    </View>
  );

  const sortable = (list: Task[]) => (
    <Card style={{ paddingVertical: Space.xs, paddingHorizontal: Space.sm }}>
      <SortableList
        items={list}
        keyOf={(x) => x.id}
        onReorder={reorder}
        renderItem={(task, handle) => row(task, list[0]?.id === task.id, {
            handle,
            right: (
              <Button
                kind="ghost"
                small
                icon="flag-checkered"
                title="End"
                onPress={() => confirmEnd(task, () => services.tasks.end(task.id, today).then(notifyDataChanged))}
              />
            ),
          })}
      />
    </Card>
  );

  return (
    <Screen>
      {data && all.length === 0 ? (
        <EmptyState icon="clipboard-text-outline" title="No tasks yet" action={<Button title="Add a task" onPress={() => router.push('/task/new')} />} />
      ) : null}

      {routine.length > 0 ? (
        <>
          <SectionTitle right={<Button kind="ghost" small title="+ New" onPress={() => router.push('/task/new')} />}>
            Daily routine ({routine.length})
          </SectionTitle>
          {sortable(routine)}
        </>
      ) : null}

      {longTerm.length > 0 ? (
        <>
          <SectionTitle right={routine.length === 0 ? <Button kind="ghost" small title="+ New" onPress={() => router.push('/task/new')} /> : undefined}>
            Long-term tasks ({longTerm.length})
          </SectionTitle>
          {sortable(longTerm)}
        </>
      ) : null}

      {routine.length > 0 || longTerm.length > 0 ? (
        <T tone="muted" size={12} style={{ marginTop: Space.sm }}>
          Hold the dots and drag to set the order on your Today list.
        </T>
      ) : null}

      {data && all.length > 0 ? (
        <Card style={{ marginTop: Space.lg, paddingVertical: Space.xs }}>
          <NavRow icon="flag-checkered" label="Ended tasks are in History" onPress={openHistory} />
        </Card>
      ) : null}

      {archived.length > 0 ? (
        <>
          <SectionTitle>Archived ({archived.length})</SectionTitle>
          <Card style={{ paddingVertical: Space.xs, paddingHorizontal: Space.sm }}>
            {archived.map((task, i) =>
              row(task, i === 0, {
                right: <Button kind="ghost" small title="Restore" onPress={() => services.tasks.setArchived(task.id, false).then(notifyDataChanged)} />,
              }),
            )}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
