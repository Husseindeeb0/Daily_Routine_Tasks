import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';

import { Button, Card, Chip, DayPicker, Field, Screen, SectionTitle, Segmented, T, ToggleRow } from '@/components/ui';
import { Radius, Space, TASK_COLORS, TASK_ICONS, useTheme } from '@/constants/theme';
import { formatDayKey, parseDayKey, prettyDay } from '@/domain/date';
import { ALL_DAYS_MASK, type Category, type RepeatType, type TaskInput, WEEKDAYS_MASK } from '@/domain/types';
import { notifyDataChanged } from '@/hooks/dataBus';
import { ensureNotificationPermission } from '@/services/reminderService';
import { useApp } from '@/services/AppServices';
import { ValidationError } from '@/services/taskService';

const EMPTY: TaskInput = {
  title: '',
  notes: '',
  icon: '✅',
  color: TASK_COLORS[0],
  categoryId: null,
  repeatType: 'daily',
  repeatDays: ALL_DAYS_MASK,
  onceDate: null,
  targetCount: 1,
  reminderTime: null,
  archived: false,
};

export default function TaskEditor() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const taskId = isNew ? null : Number(id);
  const { services, today } = useApp();
  const [form, setForm] = useState<TaskInput>({ ...EMPTY, onceDate: today });
  const [categories, setCategories] = useState<Category[]>([]);
  const [loaded, setLoaded] = useState(isNew);
  const [picker, setPicker] = useState<'time' | 'date' | null>(null);
  const [customIcon, setCustomIcon] = useState('');

  useEffect(() => {
    services.repos.categories.list().then(setCategories);
    if (taskId != null) {
      services.tasks.get(taskId).then((task) => {
        if (task) {
          setForm({
            title: task.title,
            notes: task.notes,
            icon: task.icon,
            color: task.color,
            categoryId: task.categoryId,
            repeatType: task.repeatType,
            repeatDays: task.repeatDays,
            onceDate: task.onceDate ?? today,
            targetCount: task.targetCount,
            reminderTime: task.reminderTime,
            archived: task.archived,
          });
        }
        setLoaded(true);
      });
    }
  }, [services, taskId, today]);

  const set = <K extends keyof TaskInput>(key: K, value: TaskInput[K]) => setForm((f) => ({ ...f, [key]: value }));

  async function save() {
    try {
      const input: TaskInput = {
        ...form,
        onceDate: form.repeatType === 'once' ? form.onceDate : null,
        repeatDays: form.repeatType === 'weekly' ? form.repeatDays : ALL_DAYS_MASK,
      };
      if (input.reminderTime) {
        const ok = await ensureNotificationPermission().catch(() => false);
        if (!ok) {
          Alert.alert('Reminders are off', 'Android notifications are blocked for this app, so the reminder won\'t ring. You can allow them in Android settings.');
        }
      }
      if (taskId == null) await services.tasks.create(input, today);
      else await services.tasks.update(taskId, input);
      notifyDataChanged();
      router.back();
    } catch (e) {
      Alert.alert('Can\'t save yet', e instanceof ValidationError ? e.message : String(e));
    }
  }

  function onPicked(event: DateTimePickerEvent, date?: Date) {
    const mode = picker;
    setPicker(null);
    if (event.type !== 'set' || !date) return;
    if (mode === 'time') {
      const hh = String(date.getHours()).padStart(2, '0');
      const mm = String(date.getMinutes()).padStart(2, '0');
      set('reminderTime', `${hh}:${mm}`);
    } else if (mode === 'date') {
      set('onceDate', formatDayKey(date));
    }
  }

  function pickerValue(): Date {
    if (picker === 'date') return parseDayKey(form.onceDate ?? today);
    const d = new Date();
    const [h, m] = (form.reminderTime ?? '08:00').split(':').map(Number);
    d.setHours(h, m, 0, 0);
    return d;
  }

  if (!loaded) return <Screen>{null}</Screen>;

  return (
    <Screen>
      <Stack.Screen options={{ title: isNew ? 'New task' : 'Edit task' }} />

      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: Space.lg }}>
        <View style={{ width: 64, height: 64, borderRadius: 20, backgroundColor: `${form.color}22`, alignItems: 'center', justifyContent: 'center', marginRight: Space.md }}>
          <Text style={{ fontSize: 32 }}>{form.icon}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Field
            placeholder="e.g. Drink water"
            value={form.title}
            onChangeText={(v) => set('title', v)}
            autoFocus={isNew}
            maxLength={120}
            returnKeyType="done"
            style={{ fontSize: 18, fontWeight: '600' }}
          />
        </View>
      </View>

      <SectionTitle>Repeat</SectionTitle>
      <Segmented<RepeatType>
        value={form.repeatType}
        onChange={(v) => {
          set('repeatType', v);
          if (v === 'weekly' && form.repeatDays === ALL_DAYS_MASK) set('repeatDays', WEEKDAYS_MASK);
        }}
        options={[
          { value: 'daily', label: 'Every day' },
          { value: 'weekly', label: 'Some days' },
          { value: 'once', label: 'Once' },
        ]}
      />
      {form.repeatType === 'weekly' ? <DayPicker mask={form.repeatDays} onChange={(m) => set('repeatDays', m)} /> : null}
      {form.repeatType === 'once' ? (
        <Button kind="secondary" title={`On ${prettyDay(form.onceDate ?? today)}`} onPress={() => setPicker('date')} style={{ marginBottom: Space.lg }} />
      ) : null}

      <SectionTitle>Times per day</SectionTitle>
      <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: Space.md }}>
        <T tone="secondary" style={{ flex: 1 }}>
          {form.targetCount === 1 ? 'Once (a simple checkbox)' : `${form.targetCount} times, each tap adds one`}
        </T>
        <Stepper value={form.targetCount} onChange={(v) => set('targetCount', v)} />
      </Card>

      <SectionTitle>Reminder</SectionTitle>
      <Card style={{ paddingVertical: Space.xs }}>
        <ToggleRow
          label="Remind me"
          hint={form.reminderTime ? `Every scheduled day at ${form.reminderTime}, unless it's already done` : 'No reminder'}
          value={form.reminderTime != null}
          onChange={(on) => {
            if (on) {
              set('reminderTime', form.reminderTime ?? '08:00');
              setPicker('time');
            } else set('reminderTime', null);
          }}
        />
        {form.reminderTime ? <Button kind="ghost" small title={`Change time (${form.reminderTime})`} onPress={() => setPicker('time')} /> : null}
      </Card>

      <SectionTitle>Category</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        <Chip label="None" selected={form.categoryId == null} onPress={() => set('categoryId', null)} />
        {categories.map((c) => (
          <Chip key={c.id} label={c.name} color={c.color} selected={form.categoryId === c.id} onPress={() => set('categoryId', c.id)} />
        ))}
        <Chip label="+ Manage" onPress={() => router.push('/categories')} />
      </View>

      <SectionTitle>Icon</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {TASK_ICONS.map((ic) => (
          <Pressable
            key={ic}
            onPress={() => set('icon', ic)}
            style={{
              width: 44,
              height: 44,
              margin: 3,
              borderRadius: Radius.md,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: form.icon === ic ? `${form.color}33` : t.cardAlt,
              borderWidth: form.icon === ic ? 2 : 0,
              borderColor: form.color,
            }}>
            <Text style={{ fontSize: 22 }}>{ic}</Text>
          </Pressable>
        ))}
      </View>
      <Field
        placeholder="Or type any emoji"
        value={customIcon}
        onChangeText={(v) => {
          setCustomIcon(v);
          const first = Array.from(v.trim())[0];
          if (first) set('icon', Array.from(v.trim()).slice(0, 2).join(''));
        }}
        style={{ marginTop: Space.sm }}
      />

      <SectionTitle>Color</SectionTitle>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: Space.lg }}>
        {TASK_COLORS.map((c) => (
          <Pressable
            key={c}
            accessibilityLabel={`Color ${c}`}
            onPress={() => set('color', c)}
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: c,
              marginRight: 10,
              borderWidth: form.color === c ? 3 : 0,
              borderColor: t.text,
            }}
          />
        ))}
      </ScrollView>

      <Field label="Notes" placeholder="Optional" value={form.notes} onChangeText={(v) => set('notes', v)} multiline style={{ minHeight: 70, textAlignVertical: 'top' }} />

      <Button title={isNew ? 'Add task' : 'Save changes'} onPress={save} />
      {!isNew && taskId != null ? (
        <View style={{ marginTop: Space.md, gap: Space.sm }}>
          <Button
            kind="secondary"
            title={form.archived ? 'Restore from archive' : 'Archive (keeps history)'}
            onPress={async () => {
              await services.tasks.setArchived(taskId, !form.archived);
              notifyDataChanged();
              router.back();
            }}
          />
          <Button
            kind="danger"
            title="Delete task"
            onPress={() =>
              Alert.alert('Delete task?', 'Its history will be removed too.', [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete',
                  style: 'destructive',
                  onPress: async () => {
                    await services.tasks.delete(taskId);
                    notifyDataChanged();
                    router.back();
                  },
                },
              ])
            }
          />
        </View>
      ) : null}

      {picker ? (
        <DateTimePicker value={pickerValue()} mode={picker} is24Hour onChange={onPicked} minimumDate={picker === 'date' ? new Date() : undefined} />
      ) : null}
    </Screen>
  );
}

function Stepper({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const t = useTheme();
  const btn = (label: string, next: number, disabled: boolean) => (
    <Pressable
      accessibilityLabel={label === '−' ? 'Fewer' : 'More'}
      disabled={disabled}
      onPress={() => onChange(next)}
      style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: t.cardAlt, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : 1 }}>
      <Text style={{ color: t.text, fontSize: 20, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {btn('−', value - 1, value <= 1)}
      <T size={18} weight="800" style={{ width: 40, textAlign: 'center' }}>
        {value}
      </T>
      {btn('+', value + 1, value >= 99)}
    </View>
  );
}
