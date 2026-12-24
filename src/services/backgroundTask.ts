import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { BACKGROUND_TASK_NAME } from '../constants/presets';
import { refreshRemindersIfLow } from './reminderEngine';

// Must be called at module top-level (no-op safely on web / unsupported clients)
try {
  if (Platform.OS !== 'web' && !TaskManager.isTaskDefined(BACKGROUND_TASK_NAME)) {
    TaskManager.defineTask(BACKGROUND_TASK_NAME, async () => {
      try {
        await refreshRemindersIfLow();
        return BackgroundTask.BackgroundTaskResult.Success;
      } catch {
        return BackgroundTask.BackgroundTaskResult.Failed;
      }
    });
  }
} catch {
  // Ignore inside environments where TaskManager isn't initialized
}

export async function registerBackgroundRefresh(): Promise<'registered' | 'unavailable'> {
  if (Platform.OS === 'web') return 'unavailable';
  try {
    const status = await BackgroundTask.getStatusAsync();
    if (status !== BackgroundTask.BackgroundTaskStatus.Available) {
      return 'unavailable';
    }
    const registered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_TASK_NAME);
    if (!registered) {
      await BackgroundTask.registerTaskAsync(BACKGROUND_TASK_NAME, {
        minimumInterval: 60 * 6, // Hint to OS: every ~6 hours (iOS schedules opportunistically)
      });
    }
    return 'registered';
  } catch {
    // Expected in Expo Go where background tasks may be restricted
    return 'unavailable';
  }
}
