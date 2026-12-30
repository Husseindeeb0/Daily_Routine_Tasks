import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Radius, Space, useTheme } from '../constants/theme';
import { formatTimeOfDay, prettyDay } from '../domain/date';
import type { Category, TodayItem } from '../domain/types';
import { Icon, TaskIcon } from './Icon';
import { DragHandle, type DragHandleProps } from './SortableList';
import { T } from './ui';

export function TaskRow({
  item,
  category,
  onTap,
  onLongPress,
  onEnd,
  handle,
}: {
  item: TodayItem;
  category?: Category;
  onTap: () => void;
  onLongPress: () => void;
  /** The task's End button. */
  onEnd: () => void;
  /** Show a drag grip on the left. */
  handle?: DragHandleProps;
}) {
  const t = useTheme();
  const { task, count, done, overdue, upcoming, streak } = item;
  const longTerm = task.repeatType === 'once';
  const counted = !longTerm && task.targetCount > 1;
  const meta: string[] = [];
  if (category) meta.push(category.name);
  if (counted) meta.push(`${count}/${task.targetCount}`);
  if (longTerm && task.onceDate) {
    meta.push(overdue ? `Overdue, was due ${prettyDay(task.onceDate)}` : upcoming ? `Due ${prettyDay(task.onceDate)}` : 'Due today');
  }

  return (
    <Pressable
      onPress={onTap}
      onLongPress={onLongPress}
      delayLongPress={350}
      accessibilityRole={longTerm ? 'button' : 'checkbox'}
      accessibilityState={longTerm ? undefined : { checked: done }}
      accessibilityLabel={task.title}
      accessibilityHint={
        longTerm
          ? 'Opens the options for this long-term task'
          : counted
            ? 'Tap to add one, long press for more options'
            : 'Tap to check or uncheck, long press for more options'
      }
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: t.card, borderColor: t.border, opacity: pressed ? 0.85 : 1 },
        handle ? { paddingLeft: Space.xs } : null,
      ]}>
      {handle ? <DragHandle handle={handle} label={`Hold and drag to move ${task.title}`} /> : null}
      <TaskIcon icon={task.icon} color={task.color} muted={done} />
      <View style={{ flex: 1, marginLeft: Space.md }}>
        <T
          size={16}
          weight="600"
          numberOfLines={2}
          style={done ? { textDecorationLine: 'line-through', color: t.textMuted } : undefined}>
          {task.title}
        </T>
        {meta.length > 0 || streak > 0 || task.reminderTime ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 3, flexWrap: 'wrap' }}>
            {streak > 0 ? (
              <View style={styles.meta}>
                <Icon name="fire" size={15} color={t.warning} />
                <T size={13} weight="600" style={{ color: t.warning }}>
                  {streak}
                </T>
              </View>
            ) : null}
            {task.reminderTime ? (
              <View style={styles.meta}>
                <Icon name="alarm" size={14} color={t.textMuted} />
                <T tone="muted" size={13}>
                  {formatTimeOfDay(task.reminderTime)}
                </T>
              </View>
            ) : null}
            {meta.length > 0 ? (
              <T tone={overdue ? 'danger' : 'muted'} size={13} style={{ flexShrink: 1 }}>
                {meta.join(' · ')}
              </T>
            ) : null}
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
      <Pressable
        onPress={onEnd}
        accessibilityRole="button"
        accessibilityLabel={`End ${task.title}`}
        accessibilityHint="Finishes this task for good and moves it to History"
        hitSlop={{ top: 8, bottom: 8, left: 6, right: longTerm ? 8 : 4 }}
        style={({ pressed }) => [
          longTerm ? styles.endPill : styles.endIcon,
          { backgroundColor: longTerm ? t.accentSoft : t.cardAlt, opacity: pressed ? 0.6 : 1 },
        ]}>
        <Icon name="flag-checkered" size={19} color={longTerm ? t.accent : t.textSecondary} />
        {longTerm ? (
          <T tone="accent" size={14} weight="700">
            End
          </T>
        ) : null}
      </Pressable>
      {longTerm ? null : (
        <View
          style={[
            styles.check,
            done
              ? { backgroundColor: task.color, borderColor: task.color }
              : { borderColor: t.border, backgroundColor: 'transparent' },
          ]}>
          {done ? (
            <Icon name="check-bold" size={18} color="#FFFFFF" />
          ) : counted && count > 0 ? (
            <Text style={{ color: task.color, fontWeight: '800', fontSize: 13 }}>{count}</Text>
          ) : null}
        </View>
      )}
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
  meta: { flexDirection: 'row', alignItems: 'center', gap: 2, marginRight: 8 },
  endIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginLeft: Space.sm },
  endPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    marginLeft: Space.sm,
  },
  check: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: Space.md,
  },
});
