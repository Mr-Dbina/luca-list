import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';

export const PAPERS = ['blank', 'lined', 'grid', 'dotted'] as const;
export type Paper = (typeof PAPERS)[number];

export interface Recording {
  // File name only: iOS moves the app's folder on every update.
  file: string;
  seconds: number;
}

export interface Note {
  id: string;
  title: string;
  folder: string;
  paper: Paper;
  // The words without formatting, for search and the list.
  text: string;
  recordings: Recording[];
  updatedAt: string;
}

// ADR-12: notes stay on this phone, one folder per account: <id>.json, <id>.html, and the recordings.
// shortcut: pictures live inside the HTML, so each save rewrites them; split them out if notes reach dozens of photos.
const folderOf = (uid: string) => new Directory(Paths.document, 'notes', encodeURIComponent(uid));

// Written beside the old file and then swapped in, so a crash never leaves half a note.
async function replaceFile(dir: Directory, name: string, content: string): Promise<void> {
  const draft = new File(dir, `${name}.tmp`);
  await draft.write(content);
  await draft.move(new File(dir, name), { overwrite: true });
}

export async function saveNote(uid: string, note: Note, html: string): Promise<void> {
  const dir = folderOf(uid);
  dir.create({ intermediates: true, idempotent: true });
  await replaceFile(dir, `${note.id}.html`, html);
  await replaceFile(dir, `${note.id}.json`, JSON.stringify(note));
}

export async function createNote(
  uid: string,
  start: Pick<Note, 'title' | 'folder' | 'paper' | 'text'>,
  html: string,
): Promise<string> {
  const id = randomUUID();
  await saveNote(uid, { ...start, id, recordings: [], updatedAt: new Date().toISOString() }, html);
  return id;
}

export async function listNotes(uid: string): Promise<Note[]> {
  const dir = folderOf(uid);
  if (!dir.exists) return [];
  const files = dir.list().filter((item): item is File => item instanceof File && item.name.endsWith('.json'));
  const notes = await Promise.all(
    files.map(async (file) => {
      try {
        return JSON.parse(await file.text()) as Note;
      } catch {
        // One damaged file must not hide every other note.
        return null;
      }
    }),
  );
  return notes.filter((note): note is Note => note !== null).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getNote(uid: string, id: string): Promise<{ note: Note; html: string } | null> {
  const dir = folderOf(uid);
  const meta = new File(dir, `${id}.json`);
  if (!meta.exists) return null;
  return { note: JSON.parse(await meta.text()) as Note, html: await new File(dir, `${id}.html`).text() };
}

export function recordingUri(uid: string, file: string): string {
  return new File(folderOf(uid), file).uri;
}

// Moves a finished recording out of the cache, which the phone may clear.
export async function keepRecording(uid: string, noteId: string, uri: string): Promise<string> {
  const name = `${noteId}-${randomUUID()}.m4a`;
  await new File(uri).move(new File(folderOf(uid), name));
  return name;
}

function removeFile(uid: string, name: string): void {
  const file = new File(folderOf(uid), name);
  if (file.exists) file.delete();
}

export function deleteRecording(uid: string, file: string): void {
  removeFile(uid, file);
}

export function deleteNote(uid: string, note: Note): void {
  note.recordings.forEach((recording) => removeFile(uid, recording.file));
  removeFile(uid, `${note.id}.html`);
  // Last, so a failure part way leaves the note listed and deletable.
  removeFile(uid, `${note.id}.json`);
}

export function deleteAllNotes(uid: string): void {
  const dir = folderOf(uid);
  if (dir.exists) dir.delete();
}

export function folderNames(notes: Note[]): string[] {
  return [...new Set(notes.map((note) => note.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

export function findNotes(notes: Note[], query: string, folder: string | null): Note[] {
  const words = query.trim().toLowerCase();
  return notes.filter(
    (note) =>
      (folder === null || note.folder === folder) && `${note.title}\n${note.text}`.toLowerCase().includes(words),
  );
}
