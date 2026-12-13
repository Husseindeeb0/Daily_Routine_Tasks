import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { Button, Card, Divider, EmptyState, Screen, SectionTitle, T } from '@/components/ui';
import { Space, useTheme } from '@/constants/theme';
import { describeRepeat } from '@/domain/schedule';
import type { Task } from '@/domain/types';
import { notifyDataChanged, useData } from '@/hooks/dataBus';
import { useApp } from '@/services/AppServices';

export default function AllTasksScreen() {
  const t = useTheme();
  const { services } = useApp();
  const { data } = useData(() => services.tasks.list(true), []);
  const active = (data ?? []).filter((x) => !x.archived);
  const archived = (data ?? []).filter((x) => x.archived);

  const move = (id: number, dir: -1 | 1) => services.tasks.move(id, dir).then(notifyDataChanged);

  const arrow = (label: string, onPress: () => void, disabled: boolean) => (
    <Pressable
      accessibilityLabel={label === '↑' ? 'Move up' : 'Move down'}
      disabled={disabled}
      onPress={onPress}
      style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center', marginLeft: 6, opacity: disabled ? 0.3 : 1 }}>
      <Text style={{ color: t.text, fontSize: 16, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );

  const row = (task: Task, i: number, list: Task[], reorder: boolean) => (
    <View key={task.id}>
      {i > 0 ? <Divider /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: Space.md }}>
        <Pressable style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }} onPress={() => router.push(`/task/${task.id}`)}>
          <Text style={{ fontSize: 22, marginRight: Space.md }}>{task.icon}</Text>
          <View style={{ flex: 1 }}>
            <T weight="600" numberOfLines={1}>
              {task.title}
            </T>
            <T tone="muted" size={12}>
              {describeRepeat(task)}
              {task.targetCount > 1 ? ` · ${task.targetCount}× a day` : ''}
              {task.reminderTime ? ` · ⏰ ${task.reminderTime}` : ''}
            </T>
          </View>
        </Pressable>
        {reorder ? (
          <>
            {arrow('↑', () => move(task.id, -1), i === 0)}
            {arrow('↓', () => move(task.id, 1), i === list.length - 1)}
          </>
        ) : (
          <Button kind="ghost" small title="Restore" onPress={() => services.tasks.setArchived(task.id, false).then(notifyDataChanged)} />
        )}
      </View>
    </View>
  );

  return (
    <Screen>
      {data && data.length === 0 ? (
        <EmptyState emoji="📝" title="No tasks yet" action={<Button title="Add a task" onPress={() => router.push('/task/new')} />} />
      ) : null}
      {active.length > 0 ? (
        <>
          <SectionTitle right={<Button kind="ghost" small title="+ New" onPress={() => router.push('/task/new')} />}>Active ({active.length})</SectionTitle>
          <Card style={{ paddingVertical: Space.xs }}>{active.map((task, i) => row(task, i, active, true))}</Card>
          <T tone="muted" size={12} style={{ marginTop: Space.sm }}>
            Use the arrows to set the order on your Today list.
          </T>
        </>
      ) : null}
      {archived.length > 0 ? (
        <>
          <SectionTitle>Archived ({archived.length})</SectionTitle>
          <Card style={{ paddingVertical: Space.xs }}>{archived.map((task, i) => row(task, i, archived, false))}</Card>
        </>
      ) : null}
    </Screen>
  );
}
