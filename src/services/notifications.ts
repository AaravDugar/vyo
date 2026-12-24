import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { NOTIFICATION_ACTIONS, NOTIFICATION_CATEGORIES } from '../constants/presets';
import { Reminder } from '../types';

// Configure foreground presentation behavior (SDK 58 API)
try {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
} catch {
  // Ignore on unsupported environments
}

export async function configureNotificationCategories(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await Notifications.setNotificationCategoryAsync(NOTIFICATION_CATEGORIES.REMINDER, [
      {
        identifier: NOTIFICATION_ACTIONS.START_FOCUS,
        buttonTitle: 'Start 25m',
        options: { opensAppToForeground: true },
      },
      {
        identifier: NOTIFICATION_ACTIONS.SNOOZE_15,
        buttonTitle: 'Snooze 15m',
        options: { opensAppToForeground: false },
      },
      {
        identifier: NOTIFICATION_ACTIONS.MARK_DONE,
        buttonTitle: 'Mark Done',
        options: { opensAppToForeground: false },
      },
      {
        identifier: NOTIFICATION_ACTIONS.OPEN_CHAT,
        buttonTitle: 'Open Chat',
        options: { opensAppToForeground: true },
      },
    ]);
  } catch {
    // Non-fatal in Expo Go / simulators if categories aren't supported
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('vyo-reminders', {
      name: 'vyo Reminders',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 100, 200],
      lightColor: '#5B5BD6',
    }).catch(() => {});
  }
}

export async function getNotificationPermissionGranted(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const perm = await Notifications.getPermissionsAsync();
    return (
      perm.granted ||
      perm.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL ||
      perm.ios?.status === Notifications.IosAuthorizationStatus.AUTHORIZED
    );
  } catch {
    return false;
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const existing = await Notifications.getPermissionsAsync();
    if (
      existing.granted ||
      existing.ios?.status === Notifications.IosAuthorizationStatus.AUTHORIZED
    ) {
      return true;
    }
    const requested = await Notifications.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowBadge: true,
        allowSound: true,
      },
    });
    return (
      requested.granted ||
      requested.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL ||
      requested.ios?.status === Notifications.IosAuthorizationStatus.AUTHORIZED
    );
  } catch {
    return false;
  }
}

export async function scheduleReminderNotification(
  reminder: Reminder,
): Promise<string | undefined> {
  if (Platform.OS === 'web') return undefined;
  const target = new Date(reminder.scheduledFor);
  if (Number.isNaN(target.getTime()) || target.getTime() <= Date.now() + 5000) {
    return undefined;
  }
  try {
    const notificationId = await Notifications.scheduleNotificationAsync({
      content: {
        title: reminder.title,
        body: reminder.body,
        sound: true,
        categoryIdentifier: NOTIFICATION_CATEGORIES.REMINDER,
        data: {
          reminderId: reminder.id,
          goalId: reminder.goalId ?? null,
          goalTitle: reminder.goalTitle ?? null,
          suggestedMinutes: reminder.suggestedMinutes,
          slot: reminder.slot,
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: target,
        channelId: Platform.OS === 'android' ? 'vyo-reminders' : undefined,
      },
    });
    return notificationId;
  } catch {
    return undefined;
  }
}

export async function cancelScheduledNotification(notificationId?: string): Promise<void> {
  if (!notificationId || Platform.OS === 'web') return;
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch {
    // Already fired or removed
  }
}

export async function cancelAllScheduledNotifications(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch {
    // Ignore
  }
}

export async function sendTestNotificationNow(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const granted = await requestNotificationPermission();
    if (!granted) return false;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'vyo is ready ✨',
        body: 'Hold this notification to try Start 25m, Snooze 15m, Mark Done, or Open Chat.',
        sound: true,
        categoryIdentifier: NOTIFICATION_CATEGORIES.REMINDER,
        data: { reminderId: 'test', suggestedMinutes: 25 },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 3,
      },
    });
    return true;
  } catch {
    return false;
  }
}
