// In-memory stand-in for the parts of expo-file-system the app uses.
export const files = new Map<string, string>();
export const disk = { full: false };

const join = (parts: (string | { uri: string })[]) =>
  parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/');

export class File {
  uri: string;
  constructor(...parts: (string | { uri: string })[]) {
    this.uri = join(parts);
  }
  get name() {
    return this.uri.split('/').pop() ?? '';
  }
  get exists() {
    return files.has(this.uri);
  }
  async write(content: string) {
    if (disk.full) throw new Error('ENOSPC');
    files.set(this.uri, content);
  }
  async text() {
    const content = files.get(this.uri);
    if (content === undefined) throw new Error('missing');
    return content;
  }
  async move(target: File, options?: { overwrite?: boolean }) {
    if (target.exists && !options?.overwrite) throw new Error('exists');
    files.set(target.uri, await this.text());
    files.delete(this.uri);
    this.uri = target.uri;
  }
  delete() {
    if (!files.delete(this.uri)) throw new Error('missing');
  }
}

export class Directory {
  uri: string;
  constructor(...parts: (string | { uri: string })[]) {
    this.uri = join(parts);
  }
  get exists() {
    return this.list().length > 0;
  }
  create() {}
  list() {
    return [...files.keys()].filter((uri) => uri.startsWith(`${this.uri}/`)).map((uri) => new File(uri));
  }
  delete() {
    this.list().forEach((file) => file.delete());
  }
}

export const Paths = { document: new Directory('file://doc'), cache: new Directory('file://cache') };
