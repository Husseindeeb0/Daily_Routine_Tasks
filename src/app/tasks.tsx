import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DragHandle, type DragHandleProps, SortableList } from '@/components/SortableList';
import { Button, Card, EmptyState, Screen, SectionTitle, T } from '@/components/ui';
import { Space, useTheme } from '@/constants/theme';
import { formatTimeOfDay, prettyDay } from '@/domain/date';
import { describeRepeat } from '@/domain/schedule';
import type { Task } from '@/domain/types';
import { notifyDataChanged, useData } from '@/hooks/dataBus';
import { useApp } from '@/services/AppServices';

export default function AllTasksScreen() {
  const t = useTheme();
  const { services, today } = useApp();
  const { data } = useData(
    async () => ({ all: await services.tasks.list(true), finished: await services.tasks.finishedOneTime(today) }),
    [today],
  );
  const all = data?.all ?? [];
  const finished = data?.finished ?? [];
  const finishedIds = new Set(finished.map((f) => f.task.id));
  const active = all.filter((x) => !x.archived);
  const routine = active.filter((x) => x.repeatType !== 'once');
  const todo = active.filter((x) => x.repeatType === 'once' && !finishedIds.has(x.id));
  const archived = all.filter((x) => x.archived);

  async function reorder(part: Task[]) {
    await services.tasks.reorderPart(part.map((x) => x.id));
    notifyDataChanged();
  }

  const details = (task: Task) =>
    [
      describeRepeat(task),
      task.targetCount > 1 ? `${task.targetCount}× a day` : '',
      task.reminderTime ? `⏰ ${formatTimeOfDay(task.reminderTime)}` : '',
    ]
      .filter(Boolean)
      .join(' · ');

  const row = (task: Task, first: boolean, opts: { handle?: DragHandleProps; right?: ReactNode; sub?: string }) => (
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
        <Text style={{ fontSize: 22, marginHorizontal: Space.sm }}>{task.icon}</Text>
        <View style={{ flex: 1 }}>
          <T weight="600" numberOfLines={1}>
            {task.title}
          </T>
          <T tone="muted" size={12} numberOfLines={2}>
            {opts.sub ?? details(task)}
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
        renderItem={(task, handle) => row(task, list[0]?.id === task.id, { handle })}
      />
    </Card>
  );

  return (
    <Screen>
      {data && all.length === 0 ? (
        <EmptyState emoji="📝" title="No tasks yet" action={<Button title="Add a task" onPress={() => router.push('/task/new')} />} />
      ) : null}

      {routine.length > 0 ? (
        <>
          <SectionTitle right={<Button kind="ghost" small title="+ New" onPress={() => router.push('/task/new')} />}>
            Daily routine ({routine.length})
          </SectionTitle>
          {sortable(routine)}
        </>
      ) : null}

      {todo.length > 0 ? (
        <>
          <SectionTitle right={routine.length === 0 ? <Button kind="ghost" small title="+ New" onPress={() => router.push('/task/new')} /> : undefined}>
            One-time to-dos ({todo.length})
          </SectionTitle>
          {sortable(todo)}
        </>
      ) : null}

      {routine.length > 0 || todo.length > 0 ? (
        <T tone="muted" size={12} style={{ marginTop: Space.sm }}>
          Hold ≡ and drag to set the order on your Today list.
        </T>
      ) : null}

      {finished.length > 0 ? (
        <>
          <SectionTitle>Finished one-time tasks ({finished.length})</SectionTitle>
          <Card style={{ paddingVertical: Space.xs, paddingHorizontal: Space.sm }}>
            {finished.map((f, i) =>
              row(f.task, i === 0, {
                sub: `Done ${prettyDay(f.doneOn)}`,
                right: (
                  <Button kind="ghost" small title="Reopen" onPress={() => services.tasks.reopen(f.task).then(notifyDataChanged)} />
                ),
              }),
            )}
          </Card>
        </>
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
