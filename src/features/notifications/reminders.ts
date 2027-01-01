import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';

import { copy } from '@/lib/copy';
import { dueDateTime, isValidTimeString } from '@/lib/dates';
import type { Task } from '@/types/domain';

export type ReminderTask = Pick<Task, 'id' | 'title' | 'dueDate' | 'dueTime' | 'status'>;

export interface ReminderStatus {
  enabled: boolean;
  permission: 'granted' | 'denied' | 'undetermined';
  // False on Android 12+ until the user allows exact alarms; reminders can then arrive late.
  exact: boolean;
  lead: Lead;
  checkIn: string | null;
}

export const REMINDERS_KEY = 'syncore.reminders';
export const LEAD_KEY = 'syncore.reminderLead';
// Holds the time as HH:mm; missing means off.
export const CHECK_IN_KEY = 'syncore.checkIn';
const CHECK_IN_ID = 'luca-check-in';

// Minutes before the due time.
export const LEADS = [0, 10, 60] as const;
export type Lead = (typeof LEADS)[number];
const CHANNEL = 'task-reminders';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

// One change at a time, in call order, so an older reschedule can never overwrite a newer edit.
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(work: () => Promise<T>): Promise<T> {
  const result = queue.then(work);
  queue = result.catch(() => {});
  return result;
}

export function reminderDate(task: ReminderTask, now: Date = new Date(), lead: Lead = 0): Date | null {
  if (task.status === 'done' || !task.dueDate || !task.dueTime) return null;
  const due = dueDateTime(task.dueDate, task.dueTime);
  const early = new Date(due.getTime() - lead * 60_000);
  // Too late for the early reminder: still remind on time.
  return early > now ? early : due > now ? due : null;
}

async function getLead(): Promise<Lead> {
  const saved = Number(await AsyncStorage.getItem(LEAD_KEY));
  return LEADS.find((lead) => lead === saved) ?? 0;
}

async function isEnabled(): Promise<boolean> {
  return (await AsyncStorage.getItem(REMINDERS_KEY)) !== 'off';
}

// Android 13+ only shows its permission prompt once a channel exists. Does nothing on iOS.
async function prepareChannel(): Promise<void> {
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: copy.settings.notifications.channel,
    importance: AndroidImportance.HIGH,
  });
}

async function schedule(task: ReminderTask, lead: Lead): Promise<void> {
  const date = reminderDate(task, new Date(), lead);
  if (!date || !task.dueDate || !task.dueTime) return;
  const early = lead !== 0 && date < dueDateTime(task.dueDate, task.dueTime);
  await Notifications.scheduleNotificationAsync({
    // The task id is the notification id, so a task never has two reminders.
    identifier: task.id,
    content: {
      title: task.title,
      body: early ? copy.settings.notifications.dueSoon[lead] : copy.settings.notifications.due,
      data: { taskId: task.id },
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL },
  });
}

// Luca's daily nudge. Part of the same switch as task reminders.
async function scheduleCheckIn(): Promise<void> {
  const time = await AsyncStorage.getItem(CHECK_IN_KEY);
  if (!time || !isValidTimeString(time)) return;
  const [hour, minute] = time.split(':').map(Number);
  await Notifications.scheduleNotificationAsync({
    identifier: CHECK_IN_ID,
    content: { title: copy.settings.notifications.checkInTitle, body: copy.settings.notifications.checkInBody },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute, channelId: CHANNEL },
  });
}

// Call after a task is saved. Never rejects: a reminder problem must not look like a failed save.
export function syncReminder(task: ReminderTask): Promise<void> {
  return enqueue(async () => {
    await Notifications.cancelScheduledNotificationAsync(task.id);
    if (!reminderDate(task) || !(await isEnabled())) return;
    await prepareChannel();
    const { status } = await Notifications.getPermissionsAsync();
    if (status === 'undetermined') await Notifications.requestPermissionsAsync();
    await schedule(task, await getLead());
  }).catch(() => {});
}

export function cancelReminder(taskId: string): Promise<void> {
  return enqueue(() => Notifications.cancelScheduledNotificationAsync(taskId)).catch(() => {});
}

// Sign-out: the next person on this phone must not see these tasks.
export function clearReminders(): Promise<void> {
  return enqueue(async () => {
    await Notifications.cancelAllScheduledNotificationsAsync();
    await Notifications.dismissAllNotificationsAsync();
  }).catch(() => {});
}

// Rebuilds every reminder, which also picks up edits made on another device. If loading fails, the reminders already
// on the phone stay.
export function restoreReminders(load: () => Promise<ReminderTask[]>): Promise<void> {
  return enqueue(async () => {
    if (!(await isEnabled())) return;
    const tasks = await load();
    await prepareChannel();
    await Notifications.cancelAllScheduledNotificationsAsync();
    await scheduleCheckIn();
    const lead = await getLead();
    for (const task of tasks) await schedule(task, lead);
  }).catch(() => {});
}

export async function getReminderStatus(): Promise<ReminderStatus> {
  const [enabled, permission, exact, lead, checkIn] = await Promise.all([
    isEnabled(),
    Notifications.getPermissionsAsync(),
    Notifications.getExactAlarmPermissionsAsync(),
    getLead(),
    AsyncStorage.getItem(CHECK_IN_KEY),
  ]);
  return {
    enabled,
    permission: permission.granted ? 'granted' : permission.status,
    exact: exact.granted,
    lead,
    checkIn,
  };
}

export async function setRemindersEnabled(enabled: boolean, load: () => Promise<ReminderTask[]>): Promise<void> {
  await AsyncStorage.setItem(REMINDERS_KEY, enabled ? 'on' : 'off');
  if (!enabled) {
    await enqueue(() => Notifications.cancelAllScheduledNotificationsAsync());
    return;
  }
  await prepareChannel();
  await Notifications.requestPermissionsAsync();
  void restoreReminders(load);
}

export async function setReminderLead(lead: Lead, load: () => Promise<ReminderTask[]>): Promise<void> {
  await AsyncStorage.setItem(LEAD_KEY, String(lead));
  await restoreReminders(load);
}

export async function setCheckIn(time: string | null): Promise<void> {
  if (time) await AsyncStorage.setItem(CHECK_IN_KEY, time);
  else await AsyncStorage.removeItem(CHECK_IN_KEY);
  await enqueue(async () => {
    await Notifications.cancelScheduledNotificationAsync(CHECK_IN_ID);
    if (!time || !(await isEnabled())) return;
    await prepareChannel();
    await scheduleCheckIn();
  });
}

export async function sendTestReminder(): Promise<void> {
  await prepareChannel();
  await Notifications.scheduleNotificationAsync({
    content: { title: copy.settings.notifications.testTitle, body: copy.settings.notifications.testBody },
    trigger: { channelId: CHANNEL },
  });
}
