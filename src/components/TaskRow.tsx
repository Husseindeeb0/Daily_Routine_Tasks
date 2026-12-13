import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Radius, Space, useTheme } from '../constants/theme';
import type { Category, TodayItem } from '../domain/types';
import { T } from './ui';

export function TaskRow({
  item,
  category,
  onTap,
  onLongPress,
}: {
  item: TodayItem;
  category?: Category;
  onTap: () => void;
  onLongPress: () => void;
}) {
  const t = useTheme();
  const { task, count, done, overdue, streak } = item;
  const counted = task.targetCount > 1;
  const meta: string[] = [];
  if (category) meta.push(category.name);
  if (counted) meta.push(`${count}/${task.targetCount}`);
  if (task.reminderTime) meta.push(`⏰ ${task.reminderTime}`);
  if (overdue) meta.push('Overdue');

  return (
    <Pressable
      onPress={onTap}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: done }}
      accessibilityLabel={task.title}
      accessibilityHint={counted ? 'Tap to add one, long press for more options' : 'Tap to check or uncheck, long press for more options'}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: t.card, borderColor: t.border, opacity: pressed ? 0.85 : 1 },
      ]}>
      <View style={[styles.icon, { backgroundColor: `${task.color}22` }]}>
        <Text style={{ fontSize: 22 }}>{task.icon}</Text>
      </View>
      <View style={{ flex: 1, marginLeft: Space.md }}>
        <T
          size={16}
          weight="600"
          numberOfLines={2}
          style={done ? { textDecorationLine: 'line-through', color: t.textMuted } : undefined}>
          {task.title}
        </T>
        {meta.length > 0 || streak > 0 ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 3, flexWrap: 'wrap' }}>
            {streak > 0 ? (
              <T size={13} weight="600" style={{ color: t.warning, marginRight: 8 }}>
                🔥 {streak}
              </T>
            ) : null}
            <T tone={overdue ? 'danger' : 'muted'} size={13}>
              {meta.join(' · ')}
            </T>
          </View>
        ) : null}
        {counted && !done ? (
          <View style={{ flexDirection: 'row', marginTop: 6 }}>
            {Array.from({ length: Math.min(task.targetCount, 12) }, (_, i) => (
              <View
                key={i}
                style={{
                  flex: 1,
                  height: 4,
                  borderRadius: 2,
                  marginRight: 3,
                  backgroundColor: i < Math.round((count / task.targetCount) * Math.min(task.targetCount, 12)) ? task.color : t.cardAlt,
                }}
              />
            ))}
          </View>
        ) : null}
      </View>
      <View
        style={[
          styles.check,
          done
            ? { backgroundColor: task.color, borderColor: task.color }
            : { borderColor: t.border, backgroundColor: 'transparent' },
        ]}>
        {done ? (
          <Text style={styles.checkMark}>✓</Text>
        ) : counted && count > 0 ? (
          <Text style={{ color: task.color, fontWeight: '800', fontSize: 13 }}>{count}</Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Space.md,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: Space.sm,
  },
  icon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  check: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: Space.md,
  },
  checkMark: { color: '#FFFFFF', fontWeight: '900', fontSize: 17 },
});
