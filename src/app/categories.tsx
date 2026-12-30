import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import { DragHandle, SortableList } from '@/components/SortableList';

import { Button, Card, Field, Screen, SectionTitle, T } from '@/components/ui';
import { Space, TASK_COLORS, useTheme } from '@/constants/theme';
import type { Category } from '@/domain/types';
import { notifyDataChanged, useData } from '@/hooks/dataBus';
import { useApp } from '@/services/AppServices';

export default function CategoriesScreen() {
  const t = useTheme();
  const { services } = useApp();
  const repo = services.repos.categories;
  const { data } = useData(() => repo.list(), []);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState(TASK_COLORS[0]);

  function startEdit(c: Category | null) {
    setEditing(c);
    setName(c?.name ?? '');
    setColor(c?.color ?? TASK_COLORS[(data?.length ?? 0) % TASK_COLORS.length]);
  }

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) {
      Alert.alert('Name needed', 'Give the category a name.');
      return;
    }
    if (editing) await repo.update(editing.id, trimmed.slice(0, 40), color);
    else await repo.create(trimmed.slice(0, 40), color);
    setEditing(null);
    setName('');
    notifyDataChanged();
  }

  function remove(c: Category) {
    Alert.alert('Delete category?', `Tasks in "${c.name}" stay, just without a category.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await repo.delete(c.id);
          if (editing?.id === c.id) setEditing(null);
          notifyDataChanged();
        },
      },
    ]);
  }

  return (
    <Screen>
      <SectionTitle>{editing ? `Edit "${editing.name}"` : 'New category'}</SectionTitle>
      <Card>
        <Field placeholder="e.g. Health" value={name} onChangeText={setName} maxLength={40} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: Space.md }}>
          {TASK_COLORS.map((c) => (
            <Pressable
              key={c}
              accessibilityLabel={`Color ${c}`}
              onPress={() => setColor(c)}
              style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: c, margin: 4, borderWidth: color === c ? 3 : 0, borderColor: t.text }}
            />
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: Space.sm }}>
          <Button title={editing ? 'Save' : 'Add category'} onPress={save} style={{ flex: 1 }} />
          {editing ? <Button kind="secondary" title="Cancel" onPress={() => startEdit(null)} /> : null}
        </View>
      </Card>

      <SectionTitle>Your categories</SectionTitle>
      <Card style={{ paddingVertical: Space.xs, paddingHorizontal: Space.sm }}>
        {(data ?? []).length === 0 ? (
          <T tone="muted" style={{ paddingVertical: Space.md }}>
            No categories yet.
          </T>
        ) : null}
        <SortableList
          items={data ?? []}
          keyOf={(c) => c.id}
          onReorder={async (list) => {
            await repo.reorder(list.map((c) => c.id));
            notifyDataChanged();
          }}
          renderItem={(c, handle) => (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingVertical: Space.sm,
                backgroundColor: t.card,
                borderTopWidth: data?.[0]?.id === c.id ? 0 : StyleSheet.hairlineWidth,
                borderTopColor: t.border,
              }}>
              <DragHandle handle={handle} label={`Hold and drag to move ${c.name}`} />
              <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: c.color, marginHorizontal: Space.sm }} />
              <T style={{ flex: 1 }} numberOfLines={1}>
                {c.name}
              </T>
              <Button kind="ghost" small title="Edit" onPress={() => startEdit(c)} />
              <Button kind="ghost" small title="Delete" onPress={() => remove(c)} />
            </View>
          )}
        />
      </Card>
      {(data ?? []).length > 1 ? (
        <T tone="muted" size={12} style={{ marginTop: Space.sm }}>
          Hold the dots and drag to reorder. The order shows everywhere you pick a category.
        </T>
      ) : null}
    </Screen>
  );
}
