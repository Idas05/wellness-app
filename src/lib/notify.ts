// Phone (iOS/Android): notifications are scheduled on the device itself,
// so they fire even when the app is closed and cost nothing.
import * as Notifications from 'expo-notifications';
import { getCategory } from './categories';
import { mayNotify } from './prefs';
import type { Reminder } from './reminders';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function requestPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

export async function checkPermission(): Promise<boolean | null> {
  const current = await Notifications.getPermissionsAsync();
  return current.granted ? true : current.canAskAgain ? null : false;
}

/** iPhone keeps at most 64 scheduled notifications per app; anything past that never fires. */
export const NOTIFICATION_LIMIT = 64;

export async function cancelReminder(reminder: Reminder): Promise<void> {
  for (const id of reminder.notificationIds ?? []) {
    await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
  }
}

/** Cancels any old notifications for this reminder and schedules new ones. Returns their ids. */
export async function scheduleReminder(reminder: Reminder): Promise<string[]> {
  await cancelReminder(reminder);
  // Settings can turn a section off or hold notifications during quiet hours.
  if (!reminder.enabled || reminder.days.length === 0 || !mayNotify(reminder)) return [];

  const cat = getCategory(reminder.category);
  const content = {
    title: `${cat.emoji} ${cat.label}`,
    body: reminder.title || `Time for ${cat.label.toLowerCase()}`,
    sound: true,
  };
  const { hour, minute } = reminder;

  if (reminder.days.length === 7) {
    const id = await Notifications.scheduleNotificationAsync({
      content,
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute },
    });
    return [id];
  }

  const ids: string[] = [];
  for (const weekday of reminder.days) {
    ids.push(
      await Notifications.scheduleNotificationAsync({
        content,
        trigger: { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday, hour, minute },
      }),
    );
  }
  return ids;
}

/** Clears every scheduled notification and schedules the given reminders again. */
export async function rescheduleAll(reminders: Reminder[]): Promise<Reminder[]> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  const out: Reminder[] = [];
  for (const r of reminders) {
    const notificationIds = await scheduleReminder({ ...r, notificationIds: [] }).catch(() => []);
    out.push({ ...r, notificationIds });
  }
  return out;
}

/** Website-only reminder checking; phones don't need it. */
export function startWebChecker(_getReminders: () => Reminder[]): () => void {
  return () => {};
}
