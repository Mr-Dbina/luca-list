import AsyncStorage from '@react-native-async-storage/async-storage';

import { isOverdue } from '@/lib/dates';
import type { Task } from '@/types/domain';

// The widget draws without the app open, so the app leaves it a small copy of the open tasks.
const WIDGET_KEY = 'syncore.widget';

export type WidgetTask = Pick<Task, 'id' | 'title' | 'dueDate' | 'dueTime' | 'priority'>;

export async function saveWidgetTasks(tasks: Task[]): Promise<void> {
  const copied = tasks
    .filter((task) => task.status !== 'done')
    .map(({ id, title, dueDate, dueTime, priority }): WidgetTask => ({ id, title, dueDate, dueTime, priority }));
  await AsyncStorage.setItem(WIDGET_KEY, JSON.stringify(copied));
}

// Null means nobody is signed in.
export async function readWidgetTasks(): Promise<WidgetTask[] | null> {
  const raw = await AsyncStorage.getItem(WIDGET_KEY);
  return raw ? (JSON.parse(raw) as WidgetTask[]) : null;
}

export async function clearWidgetTasks(): Promise<void> {
  await AsyncStorage.removeItem(WIDGET_KEY);
}

const overdue = (task: WidgetTask, today: string) => isOverdue({ dueDate: task.dueDate, status: 'todo' }, today);

// Tasks without a time come last in their day, and tasks without a date ("null") after every date.
const dueKey = (task: WidgetTask) => `${task.dueDate} ${task.dueTime ?? '99:99'}`;

// Overdue tasks count as today's, because they still need doing. They come first.
// Tasks without a date end the list of what is next.
export function splitWidgetTasks(tasks: WidgetTask[], today: string) {
  const sorted = [...tasks].sort((a, b) => dueKey(a).localeCompare(dueKey(b)));
  return {
    today: sorted
      .filter((task) => task.dueDate !== null && task.dueDate <= today)
      .map((task) => ({ ...task, overdue: overdue(task, today) })),
    next: sorted
      .filter((task) => task.dueDate === null || task.dueDate > today)
      .map((task) => ({ ...task, overdue: false })),
  };
}

export type WidgetRow = ReturnType<typeof splitWidgetTasks>['today'][number];

export const WIDGET = { padding: 12, header: 36, headerGap: 8, gap: 4, compactPadding: 10, maxCompact: 3 };

export interface WidgetLayout {
  compact: boolean;
  // Room for the due date or time on the right.
  wide: boolean;
  rowHeight: number;
  labelHeight: number;
  today: WidgetRow[];
  next: WidgetRow[];
}

// Today's tasks get the room, but one row stays for what is due next.
function share(today: WidgetRow[], next: WidgetRow[], rows: number) {
  const nextRows = Math.min(next.length, Math.max(rows > 1 ? 1 : 0, rows - today.length));
  return { today: today.slice(0, rows - nextRows), next: next.slice(0, nextRows) };
}

// Picks the shape and how many rows fit, in dp. Text grows with the phone's font size, so rows do too.
export function layoutWidget(
  tasks: WidgetTask[],
  day: string,
  { width, height, fontScale }: { width: number; height: number; fontScale: number },
): WidgetLayout {
  const { today, next } = splitWidgetTasks(tasks, day);
  const compact = height < 120;
  const textHeight = Math.ceil(20 * fontScale);
  const rowHeight = compact ? textHeight : textHeight + 12;
  const labelHeight = Math.ceil(18 * fontScale);
  const fits = (room: number) => Math.max(1, Math.floor((room + WIDGET.gap) / (rowHeight + WIDGET.gap)));
  const shape = { compact, wide: width >= 250, rowHeight, labelHeight };

  if (compact) {
    return { ...shape, ...share(today, next, Math.min(WIDGET.maxCompact, fits(height - 2 * WIDGET.compactPadding))) };
  }
  const room = height - 2 * WIDGET.padding - WIDGET.header - WIDGET.headerGap;
  // With nothing due today, "Up next" becomes the heading and needs no label of its own.
  if (today.length === 0) return { ...shape, today, next: next.slice(0, fits(room)) };
  const labelled = fits(room - labelHeight - WIDGET.gap);
  if (next.length === 0 || labelled < 2) return { ...shape, today: today.slice(0, fits(room)), next: [] };
  return { ...shape, ...share(today, next, labelled) };
}
