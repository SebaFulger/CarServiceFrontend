import { Directory, FileInfo, Filesystem } from '@capacitor/filesystem';
import { fromBase64, toBase64 } from './base64';

/** Outside of every backup: `Library/NoCloud` on iOS, the app's own files on Android (ADR 0017). */
const directory = Directory.LibraryNoCloud;
const PEOPLE = 'people';
const NONCE_BYTES = 12;

/**
 * What the phone keeps for one person, encrypted with a key of theirs that lies in the vault. Without the key it is
 * noise, so deleting that one small entry deletes everything.
 *
 * A file is never written over. The new one stands next to the old one until it is complete, because the phone may stop
 * the app at any moment.
 */
export class PersonFolder {
  /** The number of the newest file under each name. */
  private readonly newest = new Map<string, number>();
  /** The names that were read and make no sense. */
  private readonly unfinished = new Set<string>();
  private readonly gone = new AbortController();
  private readonly closed = new AbortController();

  private constructor(
    private readonly path: string,
    private readonly key: CryptoKey,
  ) {}

  static async open(userId: string, secret: string): Promise<PersonFolder> {
    const key = await crypto.subtle.importKey('raw', fromBase64(secret), 'AES-GCM', false, [
      'encrypt',
      'decrypt',
    ]);
    const folder = new PersonFolder(pathOf(userId), key);
    for (const { name, number } of await folder.files()) {
      folder.newest.set(name, Math.max(number, folder.newest.get(name) ?? 0));
    }
    return folder;
  }

  static newSecret(): Promise<string> {
    return toBase64(new Blob([crypto.getRandomValues(new Uint8Array(32))]));
  }

  static async delete(userId: string): Promise<void> {
    await remove(pathOf(userId));
  }

  /** The ids of everybody who has left something on this phone. */
  static async people(): Promise<string[]> {
    return (await list(PEOPLE)).map(({ name }) => name);
  }

  /** How many files somebody has whose name begins like this, and when the last one was written. Needs no key. */
  static async traces(userId: string, start: string) {
    const files = await list(pathOf(userId));
    return {
      count: new Set(
        files.filter(({ name }) => name.startsWith(start)).map(({ name }) => name.split('.')[0]),
      ).size,
      lastWritten: Math.max(0, ...files.map(({ mtime }) => mtime)),
    };
  }

  /** The app ends. Nothing is written or deleted any more, as when the phone stops it, and everything stays. */
  close(): void {
    this.closed.abort();
  }

  /** Whoever is still writing leaves nothing behind. */
  async deleteAll(): Promise<void> {
    this.gone.abort();
    await remove(this.path);
  }

  names(): string[] {
    return [...this.newest.keys()];
  }

  /**
   * The phone stopped the app while it wrote the first file of this name, so nobody was told that it was kept. A file
   * that the phone does not hand out at the moment is not one of them. Ask after `read`.
   */
  isUnfinished(name: string): boolean {
    return this.unfinished.has(name);
  }

  async write(name: string, content: Blob): Promise<void> {
    const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
    const sealed = await crypto.subtle.encrypt(
      this.lock(name, nonce),
      this.key,
      await content.arrayBuffer(),
    );
    const before = this.newest.get(name) ?? 0;
    const path = `${this.path}/${name}.${before + 1}`;
    const data = await toBase64(new Blob([nonce, sealed]));
    if (this.isGone() || this.closed.signal.aborted) {
      return;
    }
    await Filesystem.writeFile({ path, directory, data, recursive: true });
    if (this.isGone()) {
      await Filesystem.deleteFile({ path, directory }).catch(() => undefined);
      return;
    }
    this.newest.set(name, before + 1);
    this.unfinished.delete(name);
    await this.deleteOlder(name, before);
  }

  /** Nothing if there is no such file, or if none of its versions can be read. */
  async read(name: string): Promise<ArrayBuffer | undefined> {
    for (let number = this.newest.get(name) ?? 0; number > 0; number--) {
      const content = await this.readVersion(name, number);
      if (content !== undefined) {
        this.unfinished.delete(name);
        return content;
      }
    }
    return undefined;
  }

  async delete(name: string): Promise<void> {
    const newest = this.newest.get(name) ?? 0;
    this.newest.delete(name);
    this.unfinished.delete(name);
    await this.deleteOlder(name, newest);
  }

  /** It may become true during any wait. */
  private isGone(): boolean {
    return this.gone.signal.aborted;
  }

  private async readVersion(name: string, number: number): Promise<ArrayBuffer | undefined> {
    let data: string;
    try {
      const file = await Filesystem.readFile({ path: `${this.path}/${name}.${number}`, directory });
      data = file.data as string;
    } catch {
      // An older one is gone already.
      return undefined;
    }
    try {
      const bytes = fromBase64(data);
      const nonce = bytes.slice(0, NONCE_BYTES);
      return await crypto.subtle.decrypt(
        this.lock(name, nonce),
        this.key,
        bytes.slice(NONCE_BYTES),
      );
    } catch {
      this.unfinished.add(name);
      return undefined;
    }
  }

  private async deleteOlder(name: string, last: number): Promise<void> {
    const old = (await this.files()).filter((file) => file.name === name && file.number <= last);
    if (this.closed.signal.aborted) {
      return;
    }
    await Promise.all(
      old.map(({ file }) =>
        Filesystem.deleteFile({ path: `${this.path}/${file}`, directory }).catch(() => undefined),
      ),
    );
  }

  private async files() {
    return (await list(this.path)).flatMap(({ name: file }) => {
      const parts = /^(.+)\.(\d+)$/.exec(file);
      return parts === null ? [] : [{ file, name: parts[1], number: Number(parts[2]) }];
    });
  }

  /** The name is sealed with the content, so that no file can be passed off as another. */
  private lock(name: string, iv: Uint8Array<ArrayBuffer>): AesGcmParams {
    return { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(name) };
  }
}

const pathOf = (userId: string) => `${PEOPLE}/${userId}`;

async function list(path: string): Promise<readonly FileInfo[]> {
  try {
    return (await Filesystem.readdir({ path, directory })).files;
  } catch {
    // Nobody has kept anything there yet.
    return [];
  }
}

async function remove(path: string): Promise<void> {
  await Filesystem.rmdir({ path, directory, recursive: true }).catch(() => undefined);
}
