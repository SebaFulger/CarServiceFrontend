import { inject, Injectable, signal } from '@angular/core';
import { Folders } from './folders';
import { EMPTY, find, Queue, resume } from './outbox-rules';
import { PersonFolder } from './person-folder';
import { Entry } from './waiting-work';

const ENTRY = 'entry-';
const PHOTO = 'photo-';
const REPLACED = 'replaced';
const ARRIVED = 'arrived';
/** What somebody has left who does not come back. */
const KEPT_MS = 30 * 24 * 60 * 60_000;

/** The phone has not taken a file. Nearly always it is full. */
export class NoRoom extends Error {}

/**
 * The queue of one person as it lies in their folder. One change comes after the other, and each is in the files before
 * it counts, so the phone may stop the app between any two of them.
 */
export class OutboxFiles {
  private readonly state = signal(EMPTY);
  private last: Promise<unknown> = Promise.resolve();

  readonly queue = this.state.asReadonly();

  private constructor(private readonly folder: PersonFolder) {}

  static async open(folder: PersonFolder): Promise<OutboxFiles> {
    const files = new OutboxFiles(folder);
    await files.load();
    return files;
  }

  /**
   * @param rule Gets the queue as it is when its turn comes.
   * @param photo The file of an entry that the rule adds.
   */
  change(
    rule: (queue: Queue) => Queue | Promise<Queue>,
    photo?: { id: string; file: Blob },
  ): Promise<Queue> {
    const result = this.last.then(async () => {
      const next = await rule(this.state());
      if (photo !== undefined && find(next, photo.id) !== undefined) {
        await this.put(PHOTO + photo.id, photo.file);
      }
      return this.replaceWith(next);
    });
    this.last = result.catch(() => undefined);
    return result;
  }

  /** Everything that somebody has asked for by now is written. */
  async settled(): Promise<void> {
    await this.last;
  }

  photo(id: string): Promise<ArrayBuffer | undefined> {
    return this.folder.read(PHOTO + id);
  }

  /**
   * What the next steps rest on is written first, and what they make superfluous is deleted last: a job that has arrived
   * is known before its entry goes, and two entries that became one are never both missing.
   */
  private async replaceWith(next: Queue): Promise<Queue> {
    const { entries, notes, arrived } = this.state();
    if (next.arrived !== arrived) {
      await this.write(ARRIVED, [...next.arrived]);
    }
    if (next.notes !== notes) {
      await this.write(REPLACED, next.notes);
    }
    for (const entry of next.entries.filter((entry) => !entries.includes(entry))) {
      await this.write(ENTRY + entry.id, entry);
    }
    for (const { id, kind } of entries.filter((old) =>
      next.entries.every((e) => e.id !== old.id),
    )) {
      await this.folder.delete(ENTRY + id);
      if (kind === 'photo') {
        await this.folder.delete(PHOTO + id);
      }
    }
    this.state.set(next);
    return next;
  }

  private async load(): Promise<void> {
    const names = () => this.folder.names();
    const entries: Entry[] = [];
    for (const name of names().filter((name) => name.startsWith(ENTRY))) {
      const entry = await this.read<Entry>(name);
      if (entry !== undefined) {
        entries.push(entry);
      } else if (this.folder.isUnfinished(name)) {
        await this.folder.delete(name);
      }
    }
    const isKept = (id: string) => names().includes(ENTRY + id);
    // A photo is written before its entry and deleted after it. Alone, it belongs to nothing that anybody can see.
    for (const name of names().filter((name) => name.startsWith(PHOTO))) {
      if (!isKept(name.slice(PHOTO.length))) {
        await this.folder.delete(name);
      }
    }
    const kept: Queue = {
      ...EMPTY,
      entries: entries.sort((one, other) => one.order - other.order),
      notes: (await this.read(REPLACED)) ?? [],
      arrived: new Map(await this.read<[string, string][]>(ARRIVED)),
    };
    this.state.set(kept);
    await this.replaceWith(resume(kept, isKept));
  }

  private async read<Content>(name: string): Promise<Content | undefined> {
    const file = await this.folder.read(name);
    return file && (JSON.parse(new TextDecoder().decode(file)) as Content);
  }

  private write(name: string, content: object): Promise<void> {
    return this.put(name, new Blob([JSON.stringify(content)]));
  }

  private put(name: string, file: Blob): Promise<void> {
    return this.folder.write(name, file).catch((cause: unknown) => {
      throw new NoRoom('The phone has not written a file', { cause });
    });
  }
}

/** Whoever comes back finds their queue as they have left it, also while something of theirs is still being written. */
@Injectable({ providedIn: 'root' })
export class OutboxFolders {
  private readonly folders = inject(Folders);
  private readonly opened = new WeakMap<PersonFolder, Promise<OutboxFiles>>();

  async of(userId: string): Promise<OutboxFiles> {
    const folder = await this.folders.of(userId);
    const files = this.opened.get(folder) ?? OutboxFiles.open(folder);
    this.opened.set(folder, files);
    // The next time it may work.
    files.catch(() => this.opened.delete(folder));
    return files;
  }

  /**
   * Counts what other people have left on this phone, and deletes what nobody has touched for 30 days.
   *
   * @param now By the clock that says less. One that somebody has turned ahead must not cost anybody their work.
   */
  async lookAfterOthers(me: string | undefined, now: number): Promise<number> {
    let count = 0;
    for (const userId of await this.otherPeople(me)) {
      const traces = await PersonFolder.traces(userId, ENTRY);
      if (now - traces.lastWritten > KEPT_MS) {
        await this.folders.delete(userId);
      } else {
        count += traces.count;
      }
    }
    return count;
  }

  async deleteOthers(me: string | undefined): Promise<void> {
    for (const userId of await this.otherPeople(me)) {
      await this.folders.delete(userId);
    }
  }

  private async otherPeople(me: string | undefined): Promise<string[]> {
    return (await PersonFolder.people()).filter((userId) => userId !== me);
  }
}
