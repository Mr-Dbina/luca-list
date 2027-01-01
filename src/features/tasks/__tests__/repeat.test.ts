import { addMonths } from '@/lib/dates';
import type { Task } from '@/types/domain';

import {
  isTaskRepeat,
  nextOccurrence,
  parseRepeat,
  repeatDates,
  repeatLabel,
  toRepeat,
  type RepeatRule,
} from '../taskRules';
import { createTask, deleteTask, saveChecklist, toggleAllSubtasks, updateTask } from '../taskService';

const mockSync = jest.fn();
const mockCancel = jest.fn();
jest.mock('@/features/notifications/reminders', () => ({
  syncReminder: (...args: unknown[]) => mockSync(...args),
  cancelReminder: (...args: unknown[]) => mockCancel(...args),
}));

// The saved copy on the phone, and every batch of changes written to it.
let mockSaved: Record<string, unknown>;
const mockWrite = jest.fn();
jest.mock('@/lib/offlineStore', () => ({
  writeOffline: async (_uid: string, plan: (read: unknown) => { changes: unknown; result: unknown }) => {
    const { changes, result } = plan({ get: () => mockSaved });
    await mockWrite(changes);
    return result;
  },
}));
jest.mock('firebase/firestore', () => ({ doc: () => ({ id: 'next' }) }));
jest.mock('@/lib/paths', () => ({ tasksCol: () => 'tasks' }));

const NOW = new Date(2026, 10, 30, 9);

function task(patch: Partial<Task> = {}): Task {
  return {
    id: 't1',
    title: 'Deworm',
    notes: 'With food',
    dueDate: '2026-11-20',
    dueTime: '08:00',
    priority: 'high',
    projectId: 'p1',
    subtasks: [{ id: 's1', title: 'Buy tablet', priority: 'high', estimateMinutes: 5, isDone: false }],
    status: 'todo',
    completedAt: null,
    repeat: 'quarterly',
    createdAt: null,
    updatedAt: null,
    ...patch,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockSaved = { repeat: 'quarterly' };
});

it('saves a repeat without a due date, and dates the next task from the finish day', async () => {
  await createTask('alice', { title: 'Bins', repeat: 'weekly' });
  expect(mockWrite.mock.lastCall?.[0]).toMatchObject([{ data: { dueDate: null, repeat: 'weekly' } }]);
  await updateTask('alice', task({ dueDate: null, dueTime: null }));
  expect(mockWrite.mock.lastCall?.[0]).toMatchObject([{ data: { dueDate: null, repeat: 'quarterly' } }]);
  const { created } = await toggleAllSubtasks('alice', task({ dueDate: null, dueTime: null, repeat: 'weekly' }), NOW);
  expect(created).toMatchObject({ dueDate: '2026-12-07', dueTime: null, repeat: 'weekly' });
});

// 2026-12-30 is a Wednesday. `due` is the finished task's own date.
it.each([
  ['daily', null, '2026-12-31', '2027-01-01'],
  ['daily', '2026-12-25', '2026-12-30', '2026-12-31'],
  ['daily', '2026-12-31', '2026-12-30', '2027-01-01'],
  ['every:3:day', '2026-12-30', '2026-12-30', '2027-01-02'],
  ['every:2:week', null, '2026-12-30', '2027-01-13'],
  ['every:2:month', null, '2026-12-31', '2027-02-28'],
  ['every:2:year', null, '2026-12-30', '2028-12-30'],
  ['days:1,3,5', '2026-12-30', '2026-12-30', '2027-01-01'],
  ['days:1,3,5', '2026-12-30', '2026-12-29', '2027-01-01'],
  ['days:1,3,5', '2026-12-23', '2026-12-29', '2026-12-30'],
  ['days:3', null, '2026-12-30', '2027-01-06'],
  ['days:0', null, '2026-12-30', '2027-01-03'],
] as const)('%s, due %s and finished %s, is next due %s', (repeat, dueDate, finishedOn, expected) => {
  expect(nextOccurrence(task({ repeat, dueDate }), finishedOn)).toMatchObject({ dueDate: expected, repeat });
});

it.each([
  ['daily', '2026-12-30', ['2026-12-30', '2026-12-31', '2027-01-01']],
  ['every:3:day', '2026-12-30', ['2026-12-30', '2027-01-02', '2027-01-05']],
  ['every:2:week', '2026-12-30', ['2026-12-30', '2027-01-13', '2027-01-27']],
  ['monthly', '2027-01-31', ['2027-01-31', '2027-02-28', '2027-03-31']],
  ['yearly', '2028-02-29', ['2028-02-29', '2029-02-28', '2030-02-28']],
  ['days:1,3,5', '2026-12-31', ['2027-01-01', '2027-01-04', '2027-01-06']],
])('%s from %s falls on %s', (repeat, start, expected) => {
  const dates = repeatDates(parseRepeat(repeat) as RepeatRule, start);
  expect(expected.map(() => dates.next().value)).toEqual(expected);
});

it('saves the day a repeating task was finished for', async () => {
  await toggleAllSubtasks('alice', task(), NOW);
  expect(mockWrite.mock.calls[0][0][0].data).toMatchObject({ dueDate: '2026-11-20', repeat: null });
});

it('reads only repeats it understands', () => {
  for (const value of ['daily', 'every:99:week', 'days:0,6']) expect(isTaskRepeat(value)).toBe(true);
  for (const value of [
    'every:0:day',
    'every:100:day',
    'every:2:hour',
    'days:',
    'days:7',
    'days:1,1',
    'toString',
    3,
    null,
  ]) {
    expect(isTaskRepeat(value)).toBe(false);
  }
});

it('names custom repeats and saves simple ones as the simple choice', () => {
  expect(repeatLabel('every:3:day')).toBe('Every 3 days');
  expect(repeatLabel('days:0,1,5')).toBe('Mon, Fri, Sun');
  expect(toRepeat({ count: 1, unit: 'day' })).toBe('daily');
  expect(toRepeat({ count: 1, unit: 'year' })).toBe('yearly');
  expect(toRepeat({ days: [6, 5, 4, 3, 2, 1, 0] })).toBe('daily');
  expect(toRepeat({ days: [5, 1, 3] })).toBe('days:1,3,5');
});

it('saves and carries on a custom repeat', async () => {
  await createTask('alice', { title: 'Gym', repeat: 'days:1,3,5' });
  expect(mockWrite.mock.lastCall?.[0]).toMatchObject([{ data: { repeat: 'days:1,3,5' } }]);
  mockSaved = { repeat: 'days:1,3,5' };
  const { created } = await toggleAllSubtasks('alice', task({ repeat: 'days:1,3,5' }), NOW);
  expect(created).toMatchObject({ dueDate: '2026-12-02', repeat: 'days:1,3,5' });
});

it('clamps month ends, including leap years', () => {
  expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
  expect(addMonths('2027-11-30', 3)).toBe('2028-02-29');
  expect(addMonths('2028-02-29', 12)).toBe('2029-02-28');
  expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
});

it('builds the next task from the finish date with a fresh checklist', () => {
  const next = nextOccurrence(task(), '2026-12-22');
  expect(next).toMatchObject({
    title: 'Deworm',
    dueDate: '2027-03-22',
    dueTime: '08:00',
    repeat: 'quarterly',
    status: 'todo',
  });
  expect(next?.subtasks[0].isDone).toBe(false);
  expect(nextOccurrence(task({ repeat: 'weekly' }), '2026-12-28')?.dueDate).toBe('2027-01-04');
  expect(nextOccurrence(task({ repeat: null }), '2026-12-22')).toBeNull();
});

it.each([
  ['list tick', () => toggleAllSubtasks('alice', task(), NOW)],
  [
    'task detail',
    () =>
      saveChecklist(
        'alice',
        task({ status: 'done', completedAt: NOW, subtasks: [{ ...task().subtasks[0], isDone: true }] }),
        NOW,
      ),
  ],
])('%s finishes the task and creates the next one in one write', async (_name, finish) => {
  const result = await finish();
  expect(mockWrite).toHaveBeenCalledTimes(1);
  expect(mockWrite.mock.calls[0][0]).toMatchObject([
    { type: 'update', id: 't1', data: { status: 'done', repeat: null } },
    { type: 'create', id: 'next', repeatOf: 't1', data: { dueDate: '2027-02-28', status: 'todo' } },
  ]);
  expect(result.task.repeat).toBeNull();
  expect(result.created).toMatchObject({ id: 'next', dueDate: '2027-02-28' });
  // The finished task loses its reminder and the next one gets its own.
  expect(mockSync.mock.calls.map(([item]) => [item.id, item.status])).toEqual([
    ['t1', 'done'],
    ['next', 'todo'],
  ]);
});

it('updates the reminder on create, edit, completion, and delete, but not when the save fails', async () => {
  await createTask('alice', { title: 'New', dueDate: '2026-12-24', dueTime: '09:00' });
  expect(mockSync).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'next', dueTime: '09:00' }));
  await updateTask('alice', task({ dueTime: '10:00' }));
  expect(mockSync).toHaveBeenLastCalledWith(expect.objectContaining({ id: 't1', dueTime: '10:00' }));
  await toggleAllSubtasks('alice', task({ repeat: null }), NOW);
  expect(mockSync).toHaveBeenLastCalledWith(expect.objectContaining({ id: 't1', status: 'done' }));
  await deleteTask('alice', 't1');
  expect(mockCancel).toHaveBeenCalledWith('t1');
  mockSync.mockClear();
  mockWrite.mockRejectedValueOnce(new Error('disk full'));
  await expect(updateTask('alice', task())).rejects.toThrow('disk full');
  expect(mockSync).not.toHaveBeenCalled();
});

it('never creates a second task from a stale screen or a retry', async () => {
  mockSaved = { repeat: null };
  const result = await toggleAllSubtasks('alice', task(), NOW);
  expect(mockWrite.mock.calls[0][0]).toHaveLength(1);
  expect(result).toMatchObject({ task: { status: 'done' }, created: null });
});

it('writes once and creates nothing when reopening or when the task does not repeat', async () => {
  await toggleAllSubtasks('alice', task({ status: 'done', repeat: null }), NOW);
  await toggleAllSubtasks('alice', task({ repeat: null }), NOW);
  expect(mockWrite.mock.calls.map(([changes]) => changes.length)).toEqual([1, 1]);
});
