import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';

import { Button, Card, Chip, DayPicker, Field, Screen, SectionTitle, Segmented, T, ToggleRow } from '@/components/ui';
import { Space } from '@/constants/theme';
import { formatClock } from '@/domain/date';
import { ALL_DAYS_MASK, type BlockedSiteInput, type BlockMode, WEEKDAYS_MASK } from '@/domain/types';
import { notifyDataChanged } from '@/hooks/dataBus';
import { useApp } from '@/services/AppServices';
import { ValidationError } from '@/services/taskService';

const EMPTY: BlockedSiteInput = {
  domain: '',
  enabled: true,
  mode: 'always',
  scheduleDays: WEEKDAYS_MASK,
  startMinute: 9 * 60,
  endMinute: 17 * 60,
  dailyLimitMinutes: 15,
};

const SUGGESTIONS = ['youtube.com', 'instagram.com', 'tiktok.com', 'facebook.com', 'x.com', 'reddit.com', 'netflix.com', 'twitch.tv'];

export default function SiteEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const siteId = isNew ? null : Number(id);
  const { services } = useApp();
  const [form, setForm] = useState<BlockedSiteInput>(EMPTY);
  const [limitText, setLimitText] = useState('15');
  const [picker, setPicker] = useState<'start' | 'end' | null>(null);
  const [existing, setExisting] = useState<string[]>([]);

  useEffect(() => {
    services.blocker.list().then((all) => setExisting(all.map((s) => s.domain)));
    if (siteId != null) {
      services.blocker.get(siteId).then((s) => {
        if (!s) return;
        setForm({
          domain: s.domain,
          enabled: s.enabled,
          mode: s.mode,
          scheduleDays: s.scheduleDays,
          startMinute: s.startMinute,
          endMinute: s.endMinute,
          dailyLimitMinutes: s.dailyLimitMinutes,
        });
        setLimitText(String(s.dailyLimitMinutes));
      });
    }
  }, [services, siteId]);

  const set = <K extends keyof BlockedSiteInput>(k: K, v: BlockedSiteInput[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    try {
      const input = { ...form, dailyLimitMinutes: Number(limitText) || 0 };
      if (siteId == null) await services.blocker.add(input);
      else await services.blocker.update(siteId, input);
      notifyDataChanged();
      router.back();
    } catch (e) {
      Alert.alert("Can't save yet", e instanceof ValidationError ? e.message : String(e));
    }
  }

  function onPicked(event: DateTimePickerEvent, date?: Date) {
    const which = picker;
    setPicker(null);
    if (event.type !== 'set' || !date || !which) return;
    const minutes = date.getHours() * 60 + date.getMinutes();
    set(which === 'start' ? 'startMinute' : 'endMinute', minutes);
  }

  function pickerDate(): Date {
    const d = new Date();
    const m = picker === 'end' ? form.endMinute : form.startMinute;
    d.setHours(Math.floor(m / 60), m % 60, 0, 0);
    return d;
  }

  const overnight = form.startMinute > form.endMinute;

  return (
    <Screen>
      <Stack.Screen options={{ title: isNew ? 'Block a website' : 'Edit website' }} />
      <Field
        label="Website"
        placeholder="youtube.com"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        value={form.domain}
        onChangeText={(v) => set('domain', v)}
        autoFocus={isNew}
      />
      {isNew ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: -Space.sm, marginBottom: Space.md }}>
          {SUGGESTIONS.filter((d) => !existing.includes(d)).map((d) => (
            <Chip key={d} label={d} selected={form.domain === d} onPress={() => set('domain', d)} />
          ))}
        </View>
      ) : null}

      <SectionTitle>When to block</SectionTitle>
      <Segmented<BlockMode>
        value={form.mode}
        onChange={(v) => set('mode', v)}
        options={[
          { value: 'always', label: 'Always' },
          { value: 'schedule', label: 'Schedule' },
          { value: 'limit', label: 'Time limit' },
        ]}
      />

      {form.mode === 'always' ? (
        <T tone="secondary" style={{ marginBottom: Space.lg }}>
          Blocked all the time while blocking is on.
        </T>
      ) : null}

      {form.mode === 'schedule' ? (
        <>
          <T tone="secondary" style={{ marginBottom: Space.md }}>
            Blocked on these days between these times.
          </T>
          <DayPicker mask={form.scheduleDays} onChange={(m) => set('scheduleDays', m)} />
          <View style={{ flexDirection: 'row', gap: Space.sm, marginBottom: Space.sm }}>
            <Button kind="secondary" title={`From ${formatClock(form.startMinute)}`} onPress={() => setPicker('start')} style={{ flex: 1 }} />
            <Button kind="secondary" title={`To ${formatClock(form.endMinute)}`} onPress={() => setPicker('end')} style={{ flex: 1 }} />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: Space.sm }}>
            <Chip label="Work hours" onPress={() => setForm((f) => ({ ...f, scheduleDays: WEEKDAYS_MASK, startMinute: 540, endMinute: 1020 }))} />
            <Chip label="Night 22–07" onPress={() => setForm((f) => ({ ...f, scheduleDays: ALL_DAYS_MASK, startMinute: 1320, endMinute: 420 }))} />
            <Chip label="All day" onPress={() => setForm((f) => ({ ...f, startMinute: 0, endMinute: 0 }))} />
          </View>
          <T tone="muted" size={13} style={{ marginBottom: Space.lg }}>
            {form.startMinute === form.endMinute
              ? 'Blocked all day on the chosen days.'
              : overnight
                ? 'This window runs past midnight into the next morning.'
                : ' '}
          </T>
        </>
      ) : null}

      {form.mode === 'limit' ? (
        <>
          <T tone="secondary" style={{ marginBottom: Space.md }}>
            Blocked by default. When you need it, open it from the Focus tab for a few minutes at a time, up to this much per
            day. The allowance resets at midnight.
          </T>
          <Field label="Minutes per day" keyboardType="number-pad" value={limitText} onChangeText={setLimitText} maxLength={3} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: -Space.sm, marginBottom: Space.md }}>
            {[10, 15, 30, 60].map((m) => (
              <Chip key={m} label={`${m} min`} selected={limitText === String(m)} onPress={() => setLimitText(String(m))} />
            ))}
          </View>
        </>
      ) : null}

      <Card style={{ paddingVertical: Space.xs, marginBottom: Space.lg }}>
        <ToggleRow label="Active" hint="Turn off to keep the site in your list without blocking it" value={form.enabled} onChange={(v) => set('enabled', v)} />
      </Card>

      <Button title={isNew ? 'Add website' : 'Save changes'} onPress={save} />
      {siteId != null ? (
        <Button
          kind="danger"
          title="Remove from list"
          style={{ marginTop: Space.md }}
          onPress={() =>
            Alert.alert('Remove website?', `${form.domain} will no longer be blocked.`, [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Remove',
                style: 'destructive',
                onPress: async () => {
                  await services.blocker.delete(siteId);
                  notifyDataChanged();
                  router.back();
                },
              },
            ])
          }
        />
      ) : null}

      {picker ? <DateTimePicker value={pickerDate()} mode="time" is24Hour={false} onChange={onPicked} /> : null}
    </Screen>
  );
}
