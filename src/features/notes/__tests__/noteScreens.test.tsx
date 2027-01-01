import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import NoteScreen from '@/app/note/[id]';
import NotesScreen from '@/app/notes';
import { ToastProvider } from '@/components/overlays';
import { copy } from '@/lib/copy';
import * as fake from '@/lib/testing/fakeFileSystem';
import { ThemeProvider } from '@/theme';

import { createNote, getNote, listNotes } from '../noteStore';

jest.mock('expo-file-system', () => jest.requireActual('@/lib/testing/fakeFileSystem'));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
let mockId = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `id${++mockId}` }));
jest.mock('@/lib/offlineStore', () => ({ onOfflineChange: () => () => {} }));
jest.mock('@/features/auth/AuthProvider', () => ({ useAuth: () => ({ user: { uid: 'alice' } }) }));
const mockAsk = jest.fn();
jest.mock('@/features/notes/noteAi', () => ({
  ...jest.requireActual('@/features/notes/noteAi'),
  askNoteAi: (...args: unknown[]) => mockAsk(...args),
}));
jest.mock('@/features/tasks/taskService', () => ({}));
jest.mock('@/lib/worker', () => ({ callWorker: jest.fn() }));
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
const mockPrint = jest.fn(async (_options: { html: string }) => ({ uri: 'file://cache/note.pdf' }));
jest.mock('expo-print', () => ({ printToFileAsync: (options: { html: string }) => mockPrint(options) }));
const mockShare = jest.fn(async (..._args: unknown[]) => {});
jest.mock('expo-sharing', () => ({ shareAsync: (...args: unknown[]) => mockShare(...args) }));
jest.mock('expo-audio', () => ({}));

const mockRouter = { push: jest.fn(), back: jest.fn() };
let mockParams = { id: '' };
let mockPrevent: { on: boolean; run: (event: { repeat: () => void }) => void } = { on: false, run: () => {} };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
  useIsFocused: () => true,
  useFocusEffect: (callback: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories cannot close over imports
    require('react').useEffect(callback, [callback]);
  },
  usePreventRemove: (on: boolean, run: never) => {
    mockPrevent = { on, run };
    return () => {};
  },
}));

// Stands in for the page: records calls and lets a test answer like the real one.
const mockInject = jest.fn();
let mockSend: (message: object) => void = () => {};
jest.mock('react-native-webview', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factories cannot close over imports
  const React = require('react');
  return {
    WebView: ({ ref, onMessage }: { ref: unknown; onMessage: (event: object) => void }) => {
      React.useImperativeHandle(ref, () => ({ injectJavaScript: mockInject }));
      mockSend = (message) => onMessage({ nativeEvent: { data: JSON.stringify(message) } });
      return null;
    },
  };
});

const text = copy.notes;
const show = (ui: ReactElement) =>
  render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 360, height: 640 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>
        <ToastProvider>{ui}</ToastProvider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );
const send = (message: object) => act(async () => mockSend(message));
const blank = { title: '', folder: '', paper: 'blank' as const, text: '' };

async function openNote(start: Partial<typeof blank> = {}, html = '') {
  mockParams = { id: await createNote('alice', { ...blank, ...start }, html) };
  await show(<NoteScreen />);
  await screen.findByLabelText(text.titleField);
  return mockParams.id;
}

beforeEach(() => {
  jest.clearAllMocks();
  fake.files.clear();
  fake.disk.full = false;
});

it('creates a note from a template and opens it', async () => {
  await show(<NotesScreen />);
  await fireEvent.press(await screen.findByText(text.add));
  await fireEvent.press(screen.getByText(text.template.meeting.name));
  await waitFor(() => expect(mockRouter.push).toHaveBeenCalled());
  const [note] = await listNotes('alice');
  expect(note).toMatchObject({ title: text.template.meeting.title, paper: 'lined' });
  expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/note/[id]', params: { id: note.id } });
});

it('searches and filters by folder', async () => {
  await createNote('alice', { ...blank, title: 'Trip', folder: 'Home', text: 'bags' }, '');
  await createNote('alice', { ...blank, title: 'Exam', folder: 'School' }, '');
  await show(<NotesScreen />);
  expect(await screen.findByText('Trip')).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText(text.search), 'bags');
  expect(screen.queryByText('Exam')).toBeNull();
  await fireEvent.changeText(screen.getByLabelText(text.search), '');
  await fireEvent.press(screen.getByText('School'));
  expect(screen.queryByText('Trip')).toBeNull();
  expect(screen.getByText('Exam')).toBeOnTheScreen();
});

it('saves the title and the text by itself', async () => {
  const id = await openNote();
  await fireEvent.changeText(screen.getByLabelText(text.titleField), 'Plan');
  await send({ type: 'dirty' });
  await send({ type: 'change', html: '<div>hi</div>', text: 'hi' });
  expect(await screen.findByText(text.saved)).toBeOnTheScreen();
  expect(await getNote('alice', id)).toMatchObject({ html: '<div>hi</div>', note: { title: 'Plan', text: 'hi' } });
  expect(mockPrevent.on).toBe(false);
});

it('stores the last letters before it closes', async () => {
  const id = await openNote();
  await send({ type: 'dirty' });
  expect(mockPrevent.on).toBe(true);
  const repeat = jest.fn();
  await act(async () => mockPrevent.run({ repeat }));
  expect(repeat).not.toHaveBeenCalled();
  await send({ type: 'change', html: 'last', text: 'last' });
  await waitFor(() => expect(repeat).toHaveBeenCalledTimes(1));
  expect((await getNote('alice', id))!.html).toBe('last');
});

it('warns before closing when the phone cannot store the note', async () => {
  await openNote();
  fake.disk.full = true;
  await send({ type: 'dirty' });
  const repeat = jest.fn();
  await act(async () => mockPrevent.run({ repeat }));
  await send({ type: 'change', html: 'x', text: 'x' });
  expect(await screen.findByText(text.leaveTitle)).toBeOnTheScreen();
  expect(repeat).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText(text.leave));
  await waitFor(() => expect(repeat).toHaveBeenCalledTimes(1));
});

it('lets Back close an open drawing first', async () => {
  await openNote();
  await fireEvent.press(screen.getByLabelText(copy.action.back));
  await send({ type: 'back', handled: true });
  expect(mockRouter.back).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByLabelText(copy.action.back));
  await send({ type: 'back', handled: false });
  expect(mockRouter.back).toHaveBeenCalledTimes(1);
});

it('puts an AI suggestion in place of the selection', async () => {
  mockAsk.mockResolvedValue('- short');
  await openNote();
  await send({ type: 'ask', selection: 'long part', text: 'all', media: false });
  const buttons = screen.getAllByText(text.ai.action.summarize);
  await fireEvent.press(buttons[buttons.length - 1]);
  expect(mockAsk).toHaveBeenCalledWith('summarize', 'long part', expect.anything());
  await fireEvent.press(await screen.findByText(text.ai.replaceSelection));
  expect(mockInject).toHaveBeenLastCalledWith(expect.stringContaining('"<ul><li>short</li></ul>","selection"'));
});

it('never offers to replace a note that has pictures', async () => {
  mockAsk.mockResolvedValue('short');
  await openNote();
  await send({ type: 'ask', selection: '', text: 'all', media: true });
  const buttons = screen.getAllByText(text.ai.action.summarize);
  await fireEvent.press(buttons[buttons.length - 1]);
  expect(await screen.findByText(text.ai.add)).toBeOnTheScreen();
  expect(screen.queryByText(text.ai.replaceNote)).toBeNull();
});

it('exports the newest text as a PDF', async () => {
  await openNote({ title: 'Plan' }, 'old');
  await fireEvent.press(screen.getByLabelText(text.options));
  await fireEvent.press(screen.getByText(text.exportPdf));
  await send({ type: 'change', html: '<div>new</div>', text: 'new' });
  await waitFor(() => expect(mockShare).toHaveBeenCalled());
  expect(mockPrint.mock.calls[0][0].html).toContain('<h1>Plan</h1><div>new</div>');
});

it('deletes the note after a confirmation', async () => {
  await openNote();
  await fireEvent.press(screen.getByLabelText(text.options));
  await fireEvent.press(screen.getByText(text.delete));
  expect(screen.getByText(text.deleteTitle)).toBeOnTheScreen();
  await fireEvent.press(screen.getByText(copy.action.delete));
  await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  expect(await listNotes('alice')).toEqual([]);
});

it('says so when the note is gone', async () => {
  mockParams = { id: 'nope' };
  await show(<NoteScreen />);
  expect(await screen.findByText(text.missingTitle)).toBeOnTheScreen();
});
