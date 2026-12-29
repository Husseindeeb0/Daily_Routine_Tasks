import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { Alert, View } from 'react-native';

import { Card, Chip, Divider, NavRow, Screen, SectionTitle, T, ToggleRow } from '@/components/ui';
import { Space } from '@/constants/theme';
import { notifyDataChanged } from '@/hooks/dataBus';
import { useApp } from '@/services/AppServices';
import { ensureNotificationPermission } from '@/services/reminderService';
import { ValidationError } from '@/services/taskService';

const DAY_START_OPTIONS = [0, 1, 2, 3, 4, 5];

export default function SettingsScreen() {
  const { services, settings, updateSetting, reloadSettings } = useApp();

  async function setReminders(on: boolean) {
    if (on) {
      const ok = await ensureNotificationPermission().catch(() => false);
      if (!ok) {
        Alert.alert('Notifications are blocked', 'Allow notifications for this app in Android settings to get reminders.');
        return;
      }
    }
    await updateSetting('remindersEnabled', on);
    await services.reminders.syncAll().catch(() => {});
  }

  async function setDayStart(hour: number) {
    await updateSetting('dayStartHour', hour);
    await services.reminders.syncAll().catch(() => {});
  }

  async function exportBackup() {
    try {
      const json = await services.backup.exportJson();
      const stamp = new Date().toISOString().slice(0, 10);
      const file = new File(Paths.cache, `daily-routine-backup-${stamp}.json`);
      if (file.exists) file.delete();
      file.create();
      await file.write(json);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Save your backup' });
      } else {
        Alert.alert('Backup created', 'Sharing isn\'t available on this device.');
      }
    } catch (e) {
      Alert.alert('Backup failed', String(e));
    }
  }

  function importBackup() {
    Alert.alert('Restore a backup?', 'This replaces all your tasks, history and blocked websites with the backup\'s.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Choose file',
        style: 'destructive',
        onPress: async () => {
          try {
            const picked = await DocumentPicker.getDocumentAsync({ type: ['application/json', '*/*'], copyToCacheDirectory: true });
            if (picked.canceled || !picked.assets?.[0]) return;
            const text = await new File(picked.assets[0].uri).text();
            await services.backup.importJson(text);
            await reloadSettings();
            await services.reminders.syncAll().catch(() => {});
            await services.blocker.sync().catch(() => {});
            notifyDataChanged();
            Alert.alert('Restored', 'Your backup is back in place.');
          } catch (e) {
            Alert.alert('Restore failed', e instanceof ValidationError ? e.message : String(e));
          }
        },
      },
    ]);
  }

  const label = (h: number) => (h === 0 ? 'Midnight' : `${h}:00 AM`);

  return (
    <Screen>
      <T size={28} weight="800">
        Settings
      </T>

      <SectionTitle>New day</SectionTitle>
      <Card>
        <T tone="secondary" style={{ marginBottom: Space.md }}>
          Your tasks uncheck themselves when a new day starts. If you often stay up late, start the new day a bit later.
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {DAY_START_OPTIONS.map((h) => (
            <Chip key={h} label={label(h)} selected={settings.dayStartHour === h} onPress={() => setDayStart(h)} />
          ))}
        </View>
      </Card>

      <SectionTitle>Today list</SectionTitle>
      <Card style={{ paddingVertical: Space.xs }}>
        <ToggleRow label="Hide finished tasks" value={settings.hideCompleted} onChange={(v) => updateSetting('hideCompleted', v)} />
        <Divider />
        <ToggleRow
          label="Reminders"
          hint="Each task can have its own reminder time. A task that's already done doesn't ring."
          value={settings.remindersEnabled}
          onChange={setReminders}
        />
      </Card>

      <SectionTitle>Organize</SectionTitle>
      <Card style={{ paddingVertical: Space.xs }}>
        <NavRow icon="format-list-checks" label="All tasks, order and archive" onPress={() => router.push('/tasks')} />
        <Divider />
        <NavRow icon="tag-multiple-outline" label="Categories" onPress={() => router.push('/categories')} />
      </Card>

      <SectionTitle>Your data</SectionTitle>
      <Card style={{ paddingVertical: Space.xs }}>
        <NavRow icon="upload-outline" label="Export a backup" onPress={exportBackup} />
        <Divider />
        <NavRow icon="backup-restore" label="Restore from a backup" onPress={importBackup} danger />
      </Card>
      <T tone="muted" size={12} style={{ marginTop: Space.sm, paddingHorizontal: 2 }}>
        Everything is stored only on this phone, in a local database. Nothing is sent anywhere. Uninstalling the app deletes it,
        so export a backup first if you want to keep your history.
      </T>
    </Screen>
  );
}
