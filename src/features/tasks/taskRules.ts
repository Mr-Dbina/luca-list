import { copy, fmt } from '@/lib/copy';
import { addDays, addMonths, isValidDateString, isValidTimeString, parseLocalDate, WEEKDAYS } from '@/lib/dates';
import type { ThemeColors } from '@/theme/tokens';
import type { RepeatPreset, RepeatUnit, Subtask, Task, TaskInput, TaskPriority, TaskRepeat } from '@/types/domain';

export const MAX_SUBTASKS = 30;
export const AI_MIN_SUBTASKS = 3;
export const AI_MAX_SUBTASKS = 7;
export const AI_MIN_ESTIMATE = 5;
export const AI_MAX_ESTIMATE = 240;
export const MANUAL_MIN_ESTIMATE = 5;
export const MANUAL_MAX_ESTIMATE = 480;

export const PRIORITY_RANK: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };

export function priorityBar({ priority }: Pick<Task, 'priority'>, colors: ThemeColors): string {
  return { high: colors.danger, medium: colors.warning, low: colors.success }[priority];
}

export const REPEATS: RepeatPreset[] = ['daily', 'weekly', 'monthly', 'quarterly', 'halfYearly', 'yearly'];

export type RepeatRule = { count: number; unit: RepeatUnit } | { days: number[] };

const PRESET_RULES: Record<RepeatPreset, { count: number; unit: RepeatUnit }> = {
  daily: { count: 1, unit: 'day' },
  weekly: { count: 1, unit: 'week' },
  monthly: { count: 1, unit: 'month' },
  quarterly: { count: 3, unit: 'month' },
  halfYearly: { count: 6, unit: 'month' },
  yearly: { count: 1, unit: 'year' },
};
const SINGLE: Record<RepeatUnit, RepeatPreset> = { day: 'daily', week: 'weekly', month: 'monthly', year: 'yearly' };

const isPreset = (value: unknown): value is RepeatPreset => REPEATS.includes(value as RepeatPreset);

// Null for anything this version does not understand.
export function parseRepeat(value: unknown): RepeatRule | null {
  if (isPreset(value)) return PRESET_RULES[value];
  if (typeof value !== 'string') return null;
  const every = /^every:([1-9]\d?):(day|week|month|year)$/.exec(value);
  if (every) return { count: Number(every[1]), unit: every[2] as RepeatUnit };
  if (!/^days:[0-6](,[0-6])*$/.test(value)) return null;
  const days = value.slice(5).split(',').map(Number);
  return new Set(days).size === days.length ? { days } : null;
}

export function isTaskRepeat(value: unknown): value is TaskRepeat {
  return parseRepeat(value) !== null;
}

export function isCustomRepeat(repeat: TaskRepeat | null): boolean {
  return repeat !== null && !isPreset(repeat);
}

// A custom choice that matches a simple one is saved as that, so both behave the same.
export function toRepeat(rule: RepeatRule): TaskRepeat {
  if ('days' in rule) return rule.days.length === 7 ? 'daily' : `days:${[...rule.days].sort().join(',')}`;
  return rule.count === 1 ? SINGLE[rule.unit] : `every:${rule.count}:${rule.unit}`;
}

// Weekday numbers in the order the app shows a week.
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const weekdayLabel = (day: number) => WEEKDAYS[WEEK_ORDER.indexOf(day)];

export function repeatLabel(repeat: TaskRepeat | null): string {
  if (isPreset(repeat)) return copy.task.repeat[repeat];
  const rule = parseRepeat(repeat);
  if (!rule) return copy.task.repeatNone;
  if ('days' in rule)
    return WEEK_ORDER.filter((day) => rule.days.includes(day))
      .map(weekdayLabel)
      .join(', ');
  return fmt(copy.task.repeatEvery[rule.unit], { count: rule.count });
}

export function isTaskPriority(value: unknown): value is TaskPriority {
  return value === 'high' || value === 'medium' || value === 'low';
}

export function sortSubtasks(subtasks: Subtask[]): Subtask[] {
  return [...subtasks].sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
}

export function placeSubtask(subtasks: Subtask[], item: Subtask): Subtask[] {
  const rank = PRIORITY_RANK[item.priority];
  let insertAt = subtasks.length;
  for (let index = subtasks.length - 1; index >= 0; index -= 1) {
    if (PRIORITY_RANK[subtasks[index].priority] <= rank) {
      insertAt = index + 1;
      break;
    }
  }
  if (insertAt === subtasks.length && subtasks.length > 0 && PRIORITY_RANK[subtasks[0].priority] > rank) {
    insertAt = 0;
  }
  return [...subtasks.slice(0, insertAt), item, ...subtasks.slice(insertAt)];
}

export function validateTaskInput(
  input: {
    title: string;
    notes?: string | null;
    dueDate?: string | null;
    dueTime?: string | null;
    priority?: string;
  },
  requireTitle = true,
): string | null {
  const title = input.title.trim();
  if (requireTitle && title.length === 0) return 'task.titleRequired';
  if (title.length > 120) return 'task.titleOverLimit';
  if ((input.notes ?? '').length > 1000) return 'task.notesOverLimit';
  if (input.dueDate != null && !isValidDateString(input.dueDate)) return 'task.dueDateInvalid';
  if (input.dueTime != null) {
    if (input.dueDate == null) return 'task.field.timeNeedsDate';
    if (!isValidTimeString(input.dueTime)) return 'task.dueTimeInvalid';
  }
  if (input.priority !== undefined && !isTaskPriority(input.priority)) return 'task.priorityInvalid';
  return null;
}

export function validateSubtaskInput(input: { title: string; estimateMinutes: number }): string | null {
  const title = input.title.trim();
  if (title.length === 0) return 'subtask.titleRequired';
  if (title.length > 120) return 'subtask.titleOverLimit';
  if (
    !Number.isInteger(input.estimateMinutes) ||
    input.estimateMinutes < MANUAL_MIN_ESTIMATE ||
    input.estimateMinutes > MANUAL_MAX_ESTIMATE
  ) {
    return 'subtask.estimateRange';
  }
  return null;
}

export function deriveStatus(subtasks: Subtask[]): Task['status'] {
  if (subtasks.length === 0) return 'todo';
  const doneCount = subtasks.filter((item) => item.isDone).length;
  if (doneCount === 0) return 'todo';
  if (doneCount < subtasks.length) return 'in_progress';
  return 'done';
}

export function withSubtasks(task: Task, subtasks: Subtask[], now: Date = new Date()): Task {
  const status = deriveStatus(subtasks);
  let completedAt: Date | null = null;
  if (status === 'done') {
    completedAt = task.status === 'done' && task.completedAt ? task.completedAt : now;
  }
  return { ...task, subtasks, status, completedAt };
}

export function withCompletion(task: Task, done: boolean, now: Date = new Date()): Task {
  if (!done) return { ...task, status: 'todo', completedAt: null };
  return { ...task, status: 'done', completedAt: task.completedAt ?? now };
}

export function toggleAllSubtasks(task: Task, now: Date = new Date()): Task {
  if (task.subtasks.length === 0) return withCompletion(task, task.status !== 'done', now);
  const allDone = task.subtasks.every((item) => item.isDone);
  if (task.status === 'done' || allDone) {
    return {
      ...task,
      subtasks: task.subtasks.map((item) => ({ ...item, isDone: false })),
      status: 'todo',
      completedAt: null,
    };
  }
  return {
    ...task,
    subtasks: task.subtasks.map((item) => ({ ...item, isDone: true })),
    status: 'done',
    completedAt: now,
  };
}

export function toggleSubtask(task: Task, subtaskId: string, now: Date = new Date()): Task {
  const next = task.subtasks.map((item) => (item.id === subtaskId ? { ...item, isDone: !item.isDone } : item));
  return withSubtasks(task, next, now);
}

export function addSubtask(
  task: Task,
  input: { title: string; priority: TaskPriority; estimateMinutes: number },
  id: string,
  now: Date = new Date(),
): Task {
  if (task.subtasks.length >= MAX_SUBTASKS) throw new Error('task.detail.subtaskLimit');
  const error = validateSubtaskInput(input);
  if (error) throw new Error(error);
  if (!isTaskPriority(input.priority)) throw new Error('subtask.priorityInvalid');
  const item: Subtask = {
    id,
    title: input.title.trim(),
    priority: input.priority,
    estimateMinutes: input.estimateMinutes,
    isDone: false,
  };
  return withSubtasks(task, placeSubtask(task.subtasks, item), now);
}

export function editSubtask(
  task: Task,
  subtaskId: string,
  patch: { title?: string; estimateMinutes?: number },
  now: Date = new Date(),
): Task {
  const current = task.subtasks.find((item) => item.id === subtaskId);
  if (!current) throw new Error('subtask.notFound');
  const nextInput = {
    title: patch.title ?? current.title,
    estimateMinutes: patch.estimateMinutes ?? current.estimateMinutes,
  };
  const error = validateSubtaskInput(nextInput);
  if (error) throw new Error(error);
  const next = task.subtasks.map((item) =>
    item.id === subtaskId
      ? { ...item, title: nextInput.title.trim(), estimateMinutes: nextInput.estimateMinutes }
      : item,
  );
  return withSubtasks(task, next, now);
}

export function changeSubtaskPriority(
  task: Task,
  subtaskId: string,
  priority: TaskPriority,
  now: Date = new Date(),
): Task {
  const current = task.subtasks.find((item) => item.id === subtaskId);
  if (!current) throw new Error('subtask.notFound');
  if (!isTaskPriority(priority)) throw new Error('subtask.priorityInvalid');
  const rest = task.subtasks.filter((item) => item.id !== subtaskId);
  const moved = { ...current, priority };
  return withSubtasks(task, placeSubtask(rest, moved), now);
}

export function moveSubtask(
  task: Task,
  subtaskId: string,
  direction: 'up' | 'down',
  now: Date = new Date(),
): { task: Task; moved: boolean; error?: string } {
  const index = task.subtasks.findIndex((item) => item.id === subtaskId);
  if (index === -1) return { task, moved: false, error: 'subtask.notFound' };
  const target = direction === 'up' ? index - 1 : index + 1;
  const current = task.subtasks[index];
  if (target < 0 || target >= task.subtasks.length || task.subtasks[target].priority !== current.priority) {
    return {
      task,
      moved: false,
      error: direction === 'up' ? 'subtask.moveBlockedTop' : 'subtask.moveBlockedBottom',
    };
  }
  const next = [...task.subtasks];
  [next[index], next[target]] = [next[target], next[index]];
  return { task: { ...task, subtasks: next, updatedAt: now }, moved: true };
}

export function deleteSubtask(task: Task, subtaskId: string, now: Date = new Date()): Task {
  const next = task.subtasks.filter((item) => item.id !== subtaskId);
  if (next.length === task.subtasks.length) return task;
  if (next.length === 0) {
    const wasDone = task.status === 'done';
    return { ...task, subtasks: [], status: wasDone ? 'done' : 'todo', completedAt: wasDone ? task.completedAt : null };
  }
  return withSubtasks(task, next, now);
}

export interface AiSubtaskInput {
  title: string;
  priority: string;
  estimateMinutes: number;
}

export function normalizeAiSubtasks(items: AiSubtaskInput[], makeId: () => string): Subtask[] {
  if (!Array.isArray(items) || items.length < AI_MIN_SUBTASKS || items.length > AI_MAX_SUBTASKS) {
    throw new Error('ai.invalidCount');
  }
  const normalized: Subtask[] = items.map((item) => {
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    if (title.length === 0 || title.length > 120) throw new Error('ai.invalidTitle');
    if (!isTaskPriority(item.priority)) throw new Error('ai.invalidPriority');
    if (
      typeof item.estimateMinutes !== 'number' ||
      !Number.isInteger(item.estimateMinutes) ||
      item.estimateMinutes < AI_MIN_ESTIMATE ||
      item.estimateMinutes > AI_MAX_ESTIMATE
    ) {
      throw new Error('ai.invalidEstimate');
    }
    return {
      id: makeId(),
      title,
      priority: item.priority,
      estimateMinutes: item.estimateMinutes,
      isDone: false,
    };
  });
  return sortSubtasks(normalized);
}

export function taskToNewFields(input: TaskInput): {
  title: string;
  notes: string;
  dueDate: string | null;
  dueTime: string | null;
  priority: TaskPriority;
  projectId: string | null;
  subtasks: Subtask[];
  status: Task['status'];
  completedAt: null;
  repeat: TaskRepeat | null;
} {
  const error = validateTaskInput(input);
  if (error) throw new Error(error);
  return {
    title: input.title.trim(),
    notes: input.notes ?? '',
    dueDate: input.dueDate ?? null,
    dueTime: input.dueDate ? (input.dueTime ?? null) : null,
    priority: input.priority ?? 'medium',
    projectId: input.projectId ?? null,
    subtasks: [],
    status: 'todo',
    completedAt: null,
    repeat: input.repeat ?? null,
  };
}

// Every day a repeat falls on, without end. Counts from `start` each time, so Jan 31 gives Feb 28 and then Mar 31.
export function* repeatDates(rule: RepeatRule, start: string): Generator<string, never> {
  for (let step = 0; ; step += 1) {
    if ('days' in rule) {
      const date = addDays(start, step);
      if (rule.days.includes(parseLocalDate(date).getDay())) yield date;
      continue;
    }
    const count = step * rule.count;
    if (rule.unit === 'day') yield addDays(start, count);
    else if (rule.unit === 'week') yield addDays(start, count * 7);
    else yield addMonths(start, rule.unit === 'year' ? count * 12 : count);
  }
}

function nextDueDate(rule: RepeatRule, dueDate: string | null, finishedOn: string): string {
  // Finishing early must not bring back the same day, so day-by-day repeats also pass the old due date.
  const after = dueDate && dueDate > finishedOn ? dueDate : finishedOn;
  if ('days' in rule) {
    let next = addDays(after, 1);
    while (!rule.days.includes(parseLocalDate(next).getDay())) next = addDays(next, 1);
    return next;
  }
  const { count, unit } = rule;
  if (unit === 'day') return addDays(count === 1 ? after : finishedOn, count);
  if (unit === 'week') return addDays(finishedOn, count * 7);
  return addMonths(finishedOn, unit === 'year' ? count * 12 : count);
}

// The next date counts from the day the task was finished, so late care moves the following one.
export function nextOccurrence(task: Task, finishedOn: string): ReturnType<typeof taskToNewFields> | null {
  const rule = parseRepeat(task.repeat);
  if (!rule) return null;
  const dueDate = nextDueDate(rule, task.dueDate, finishedOn);
  return {
    ...taskToNewFields({ ...task, dueDate }),
    subtasks: task.subtasks.map((item) => ({ ...item, isDone: false })),
  };
}
