import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderHook, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { requestWidgetUpdate } from 'react-native-android-widget';
import { buildWidgetTree } from 'react-native-android-widget/src/api/build-widget-tree';

import { listHome } from '@/features/tasks/taskService';
import { copy } from '@/lib/copy';
import { darkColors, lightColors, ThemeProvider } from '@/theme';
import type { Task } from '@/types/domain';

import { TasksWidget } from '../TasksWidget';
import { useTaskWidget } from '../useTaskWidget';
import { layoutWidget, readWidgetTasks, saveWidgetTasks, WIDGET, type WidgetTask } from '../widgetData';
import { widgetTaskHandler } from '../widgetTask';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native-android-widget', () => ({
  ...jest.requireActual('react-native-android-widget'),
  requestWidgetUpdate: jest.fn(async () => {}),
}));
let mockSaved = () => {};
const mockStop = jest.fn();
jest.mock('@/lib/offlineStore', () => ({
  onTasksSaved: (watcher: () => void) => {
    mockSaved = watcher;
    return mockStop;
  },
}));
jest.mock('@/features/tasks/taskService', () => ({ listHome: jest.fn() }));
const mockRouter = { push: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, usePathname: () => '/today' }));

const TODAY = '2027-01-04';
const task = (id: string, dueDate: string | null, dueTime: string | null = null): WidgetTask => ({
  id,
  title: `Task ${id}`,
  dueDate,
  dueTime,
  priority: 'medium',
});
const TASKS = [
  task('later', '2027-01-20'),
  task('untimed', TODAY),
  task('soon', '2027-01-05', '09:00'),
  task('timed', TODAY, '08:00'),
  task('late', '2027-01-01'),
];
const size = (width: number, height: number, fontScale = 1) => ({ width, height, fontScale });
const ids = ({ today, next }: { today: WidgetTask[]; next: WidgetTask[] }) => [
  today.map((item) => item.id),
  next.map((item) => item.id),
];

interface Node {
  props: { text?: string; backgroundColor?: string; clickActionData?: { uri?: string }; accessibilityLabel?: string };
  children?: Node[];
}
const flatten = (node: Node): Node[] => [node, ...(node.children ?? []).flatMap(flatten)];
const draw = (width: number, height: number, tasks: WidgetTask[] | null = TASKS, colors = lightColors) =>
  flatten(
    buildWidgetTree(
      <TasksWidget
        tasks={tasks}
        info={{ width, height, screenInfo: { fontScale: 1 } as never }}
        colors={colors}
        today={TODAY}
      />,
    ) as Node,
  );
const texts = (nodes: Node[]) => nodes.flatMap((node) => node.props.text ?? []);

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

describe('layout', () => {
  it('puts overdue first, then today by time, then what is due next', () => {
    expect(ids(layoutWidget(TASKS, TODAY, size(320, 500)))).toEqual([
      ['late', 'timed', 'untimed'],
      ['soon', 'later'],
    ]);
  });

  it('lists tasks without a date last, in the order they came', () => {
    const tasks = [task('someday', null), task('idea', null), ...TASKS];
    expect(ids(layoutWidget(tasks, TODAY, size(320, 500)))).toEqual([
      ['late', 'timed', 'untimed'],
      ['soon', 'later', 'someday', 'idea'],
    ]);
  });

  it('moves tasks to today when the day changes', () => {
    expect(ids(layoutWidget(TASKS, '2027-01-05', size(320, 500)))).toEqual([
      ['late', 'timed', 'untimed', 'soon'],
      ['later'],
    ]);
  });

  it('changes shape with the size and keeps a row for what is next', () => {
    expect(layoutWidget(TASKS, TODAY, size(150, 90))).toMatchObject({ compact: true, wide: false });
    expect(layoutWidget(TASKS, TODAY, size(150, 180))).toMatchObject({ compact: false, wide: false });
    expect(layoutWidget(TASKS, TODAY, size(320, 180))).toMatchObject({ compact: false, wide: true });
    expect(ids(layoutWidget(TASKS, TODAY, size(150, 180)))).toEqual([['late'], ['soon']]);
  });

  it.each([1, 1.3, 2])('never draws past the edge at font scale %s', (fontScale) => {
    const many = Array.from({ length: 30 }, (_, index) => task(String(index), index % 2 ? TODAY : '2027-01-09'));
    for (const tasks of [many, many.filter((item) => item.dueDate === TODAY)]) {
      for (let height = 40; height <= 700; height += 5) {
        const layout = layoutWidget(tasks, TODAY, size(300, height, fontScale));
        const rows = layout.today.length + layout.next.length;
        const labels =
          !layout.compact && layout.today.length && layout.next.length ? layout.labelHeight + WIDGET.gap : 0;
        const edges = layout.compact
          ? 2 * WIDGET.compactPadding
          : 2 * WIDGET.padding + WIDGET.header + WIDGET.headerGap;
        const used = edges + labels + rows * (layout.rowHeight + WIDGET.gap) - WIDGET.gap;
        // One row is always drawn, even in a slot too small for it.
        if (rows > 1) expect(used).toBeLessThanOrEqual(height);
        expect(rows).toBeGreaterThan(0);
      }
    }
  });
});

describe('drawing', () => {
  it('shows only titles in the small shape', () => {
    expect(texts(draw(150, 96))).toEqual(['Task late', 'Task timed', 'Task soon']);
  });

  it('adds the heading, the add button, and the due text as it grows', () => {
    const narrow = draw(150, 250);
    expect(texts(narrow)).toEqual(expect.arrayContaining([copy.widget.today, '3', '+', copy.widget.next]));
    expect(texts(narrow)).not.toContain(copy.tasks.overdueMarker);
    expect(texts(draw(320, 320))).toEqual(expect.arrayContaining([copy.tasks.overdueMarker, copy.calendar.anytime]));
  });

  it('shows a task without a date, even when it is the only one', () => {
    expect(texts(draw(320, 180, [task('someday', null)]))).toEqual([
      copy.widget.next,
      '+',
      'Task someday',
      copy.tasks.group.noDate,
    ]);
  });

  it('links each row to its task and the button to a new one', () => {
    const links = draw(320, 400).flatMap((node) => node.props.clickActionData?.uri ?? []);
    expect(links).toEqual(expect.arrayContaining(['syncore://new-task', 'syncore://task/late', 'syncore://task/soon']));
  });

  it('says when nothing is due or nobody is signed in', () => {
    expect(texts(draw(320, 180, []))).toEqual([copy.widget.empty]);
    expect(texts(draw(150, 60, null))).toEqual([copy.widget.signedOut]);
  });

  it.each([
    ['light', lightColors],
    ['dark', darkColors],
  ])('uses the %s palette', (_name, colors) => {
    expect(draw(320, 180, TASKS, colors)[0].props.backgroundColor?.toLowerCase()).toContain(colors.bg.toLowerCase());
  });
});

describe('updates', () => {
  const info = { widgetName: 'Tasks', widgetId: 1, ...size(320, 180), screenInfo: { fontScale: 1 } } as never;
  const run = async () => {
    const renderWidget = jest.fn();
    await widgetTaskHandler({ widgetInfo: info, widgetAction: 'WIDGET_RESIZED', renderWidget });
    return renderWidget.mock.lastCall?.[0];
  };

  it("follows the phone's theme, or the one picked in the app", async () => {
    expect(await run()).toMatchObject({ light: {}, dark: {} });
    await AsyncStorage.setItem('syncore.theme', 'dark');
    expect((await run()).props.colors).toBe(darkColors);
  });

  it('copies open tasks after each change and forgets them at sign-out', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const open = [
      { ...task('a', TODAY), status: 'todo', notes: 'private' },
      { ...task('b', null), status: 'todo' },
      { ...task('c', TODAY), status: 'done' },
    ];
    jest.mocked(listHome).mockResolvedValue({ open: open as Task[], scheduled: [] });
    const { rerender } = await renderHook(
      ({ status }: { status: 'signedIn' | 'signedOut' }) => useTaskWidget(status, 'alice', true),
      { initialProps: { status: 'signedIn' }, wrapper: ThemeProvider },
    );
    await waitFor(async () => expect(await readWidgetTasks()).toEqual([task('a', TODAY), task('b', null)]));
    jest.mocked(listHome).mockResolvedValue({ open: [], scheduled: [] });
    mockSaved();
    await waitFor(async () => expect(await readWidgetTasks()).toEqual([]));
    await saveWidgetTasks(open as Task[]);
    jest.mocked(requestWidgetUpdate).mockClear();
    await rerender({ status: 'signedOut' });
    await waitFor(() => expect(requestWidgetUpdate).toHaveBeenCalled());
    expect(await readWidgetTasks()).toBeNull();
    expect(mockStop).toHaveBeenCalled();
  });
});
