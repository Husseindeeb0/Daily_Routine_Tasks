import * as Haptics from 'expo-haptics';
import { Alert } from 'react-native';

import type { Task } from '../domain/types';

/** Ask before ending a task, then run `onEnd`. */
export function confirmEnd(task: Pick<Task, 'title' | 'repeatType'>, onEnd: () => Promise<void> | void): void {
  Alert.alert(
    'End this task?',
    task.repeatType === 'once'
      ? `"${task.title}" is finished and moves to your History.`
      : `"${task.title}" stops repeating and moves to your History. It won't come back tomorrow.`,
    [
      { text: 'Not yet', style: 'cancel' },
      {
        text: 'End task',
        onPress: async () => {
          await onEnd();
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        },
      },
    ],
  );
}
