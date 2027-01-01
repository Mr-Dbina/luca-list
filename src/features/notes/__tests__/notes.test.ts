import { lightColors } from '@/theme/tokens';

import * as fake from '@/lib/testing/fakeFileSystem';

import { editorCall, editorPage } from '../editorPage';
import { askNoteAi } from '../noteAi';
import { pdfPage, TEMPLATES, textToHtml } from '../noteFormat';
import {
  createNote,
  deleteAllNotes,
  deleteNote,
  findNotes,
  folderNames,
  getNote,
  keepRecording,
  listNotes,
  saveNote,
} from '../noteStore';
import { AppError } from '@/lib/errors';
import { copy } from '@/lib/copy';

jest.mock('expo-file-system', () => jest.requireActual('@/lib/testing/fakeFileSystem'));
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
let mockId = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `id${++mockId}` }));
const mockCallWorker = jest.fn();
jest.mock('@/lib/worker', () => ({ callWorker: (...args: unknown[]) => mockCallWorker(...args) }));

const blank = { title: '', folder: '', paper: 'blank' as const, text: '' };

beforeEach(() => {
  fake.files.clear();
  fake.disk.full = false;
});

describe('storage', () => {
  it('saves, lists newest first, and reads a note back', async () => {
    const first = await createNote('alice', { ...blank, title: 'First' }, '<div>a</div>');
    const second = await createNote('alice', { ...blank, title: 'Second' }, '');
    const saved = (await getNote('alice', first))!;
    expect(saved.html).toBe('<div>a</div>');
    await saveNote('alice', { ...saved.note, updatedAt: '2999-01-01T00:00:00.000Z' }, '<div>b</div>');
    expect((await listNotes('alice')).map((note) => note.id)).toEqual([first, second]);
    expect((await getNote('alice', first))!.html).toBe('<div>b</div>');
    expect([...fake.files.keys()].filter((name) => name.endsWith('.tmp'))).toEqual([]);
  });

  it('keeps accounts apart, and deletes only one account', async () => {
    await createNote('alice', blank, '');
    await createNote('bob', blank, '');
    deleteAllNotes('alice');
    expect(await listNotes('alice')).toEqual([]);
    expect(await listNotes('bob')).toHaveLength(1);
    expect(() => deleteAllNotes('alice')).not.toThrow();
  });

  it('keeps the old note when the phone is full', async () => {
    const id = await createNote('alice', blank, 'old');
    const { note } = (await getNote('alice', id))!;
    fake.disk.full = true;
    await expect(saveNote('alice', note, 'new')).rejects.toThrow();
    expect((await getNote('alice', id))!.html).toBe('old');
  });

  it('still lists the others when one file is damaged', async () => {
    await createNote('alice', blank, '');
    fake.files.set('file://doc/notes/alice/broken.json', '{');
    expect(await listNotes('alice')).toHaveLength(1);
  });

  it('deletes a note with its recordings', async () => {
    const id = await createNote('alice', blank, '');
    fake.files.set('file://cache/rec.m4a', 'sound');
    const file = await keepRecording('alice', id, 'file://cache/rec.m4a');
    deleteNote('alice', { ...(await getNote('alice', id))!.note, recordings: [{ file, seconds: 3 }] });
    expect(fake.files.size).toBe(0);
  });

  it('finds by title, text, and folder', async () => {
    await createNote('alice', { ...blank, title: 'Trip', folder: 'Home', text: 'Pack bags' }, '');
    await createNote('alice', { ...blank, title: 'Exam', folder: 'School', text: 'Chapter 2' }, '');
    const notes = await listNotes('alice');
    expect(folderNames(notes)).toEqual(['Home', 'School']);
    expect(findNotes(notes, ' pack ', null).map((note) => note.title)).toEqual(['Trip']);
    expect(findNotes(notes, 'pack', 'School')).toEqual([]);
    expect(findNotes(notes, '', 'School')).toHaveLength(1);
  });
});

describe('format', () => {
  it('turns plain lines into headings, lists, and checklists', () => {
    expect(textToHtml('# A\n## B\n- x\n- y\n1. z\n[ ] do\n- [x] did\nend')).toBe(
      '<h1>A</h1><h2>B</h2><ul><li>x</li><li>y</li></ul><ol><li>z</li></ol>' +
        '<ul class="check"><li role="checkbox" aria-checked="false">do</li>' +
        '<li role="checkbox" aria-checked="true">did</li></ul><div>end</div>',
    );
  });

  it('never lets text become markup', () => {
    const html = textToHtml('<img src=x onerror=alert(1)>\n- <script>x</script>\n# "a" & b');
    expect(html).not.toMatch(/<(img|script)/);
    expect(pdfPage('<script>x</script>', 'blank', '')).not.toContain('<script>');
  });

  it('only lets its own script run in the editor', () => {
    const page = editorPage('<script>bad()</script>', 'lined', lightColors, 'abc');
    expect(page).toContain("script-src 'nonce-abc'");
    expect(page.match(/nonce="abc"/g)).toHaveLength(1);
  });

  it('passes any text into the page as data', () => {
    const value = '");alert(1);//\u2028\n</script>';
    const script = editorCall('insert', value, 'end');
    const insert = jest.fn();
    new Function('window', script)({ note: { insert } });
    expect(insert).toHaveBeenCalledWith(value, 'end');
  });

  it('has a name for every template', () => {
    TEMPLATES.forEach((template) => expect(copy.notes.template[template].name).toBeTruthy());
  });
});

describe('AI', () => {
  it('sends only the action and the text', async () => {
    mockCallWorker.mockResolvedValue({ text: 'Short.' });
    await expect(askNoteAi('summarize', 'Long')).resolves.toBe('Short.');
    expect(mockCallWorker).toHaveBeenCalledWith(
      '/v1/ai/note',
      expect.objectContaining({ body: { action: 'summarize', text: 'Long' } }),
    );
  });

  it('talks about the note when AI fails, and keeps the daily limit message', async () => {
    mockCallWorker.mockRejectedValueOnce(new AppError('AI_UNAVAILABLE', 'Your task is unchanged.', true));
    await expect(askNoteAi('explain', 'x')).rejects.toThrow(copy.notes.ai.failed);
    mockCallWorker.mockResolvedValueOnce({ text: ' ' });
    await expect(askNoteAi('explain', 'x')).rejects.toThrow(copy.notes.ai.failed);
    mockCallWorker.mockRejectedValueOnce(new AppError('AI_DAILY_LIMIT_REACHED', 'Limit', false));
    await expect(askNoteAi('explain', 'x')).rejects.toThrow('Limit');
  });
});
